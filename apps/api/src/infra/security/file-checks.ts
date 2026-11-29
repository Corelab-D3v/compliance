import { constants, inflateRawSync } from "node:zlib";
import webp from "@jimp/wasm-webp";
import { fileTypeFromBuffer } from "file-type";
import { Jimp } from "jimp";
import { getDocumentProxy } from "unpdf";
import { UnprocessableError } from "@/core/errors/index.js";

export type FileKind = "markdown" | "pdf" | "image";
type Ext = "md" | "pdf" | "png" | "jpg" | "webp";

export type CheckedFile = {
	kind: FileKind;
	ext: Ext;
	mime: string;
	/** O que deve ser gravado: a imagem regravada; os demais, iguais à entrada */
	buffer: Buffer;
};

export interface IFileChecker {
	check(input: {
		filename: string;
		buffer: Buffer;
		allowed: FileKind[];
		maxBytes: Partial<Record<FileKind, number>>;
	}): Promise<CheckedFile>;
}

export interface IMalwareScanner {
	scan(buffer: Buffer, filename: string): Promise<void>;
}

// Sem antivírus (ClamAV é GPL e pesado): a porta fica para um scanner futuro
export const noopMalwareScanner: IMalwareScanner = { async scan() {} };

const BY_EXT: Record<string, { kind: FileKind; ext: Ext; mime: string }> = {
	md: { kind: "markdown", ext: "md", mime: "text/markdown; charset=utf-8" },
	pdf: { kind: "pdf", ext: "pdf", mime: "application/pdf" },
	png: { kind: "image", ext: "png", mime: "image/png" },
	jpg: { kind: "image", ext: "jpg", mime: "image/jpeg" },
	jpeg: { kind: "image", ext: "jpg", mime: "image/jpeg" },
	webp: { kind: "image", ext: "webp", mime: "image/webp" },
};

const KIND_LABEL: Record<FileKind, string> = {
	markdown: ".md",
	pdf: ".pdf",
	image: "imagem PNG, JPG ou WebP",
};

const MAX_MEGAPIXELS = 16;

// Decodificar imagem ou abrir PDF ocupa a thread por segundos: no máximo 2 por vez no processo
const MAX_HEAVY = 2;
let heavyRunning = 0;
const heavyQueue: (() => void)[] = [];

async function heavy<T>(work: () => Promise<T>): Promise<T> {
	if (heavyRunning < MAX_HEAVY) heavyRunning++;
	else await new Promise<void>((resolve) => heavyQueue.push(resolve));
	try {
		return await work();
	} finally {
		// Passa a vaga direto para o próximo da fila
		const next = heavyQueue.shift();
		if (next) next();
		else heavyRunning--;
	}
}

// Nomes que fazem o PDF agir sozinho ao abrir (script, ação, executável, anexo, mídia)
const DANGEROUS_NAMES = new Set([
	"JavaScript",
	"JS",
	"AA",
	"Launch",
	"EmbeddedFile",
	"EmbeddedFiles",
	"FileAttachment",
	"RichMedia",
]);

const formatSize = (bytes: number) =>
	bytes >= 1024 * 1024
		? `${bytes / (1024 * 1024)} MB`
		: `${Math.round(bytes / 1024)} KB`;

// Curtos: aparecem por acaso no binário de um stream comprimido
const SHORT_NAMES = new Set(["JS", "AA"]);

function findName(text: string, skipShort: boolean) {
	for (const [, raw] of text.matchAll(/\/([^\s/[\]()<>{}%]+)/g)) {
		const name = raw.replace(/#([0-9a-fA-F]{2})/g, (_, h) =>
			String.fromCharCode(Number.parseInt(h, 16)),
		);
		if (DANGEROUS_NAMES.has(name) && !(skipShort && SHORT_NAMES.has(name)))
			return name;
	}
	return null;
}

/** Cada stream: o texto antes dele (onde está o dicionário) e o corpo, em tempo linear. */
function* streams(text: string) {
	let prev = 0;
	for (let i = text.indexOf("stream"); i !== -1; ) {
		const eol = text[i + 6] === "\r" ? i + 8 : i + 7;
		const isStart =
			text.slice(Math.max(0, i - 3), i) !== "end" &&
			(text[i + 6] === "\n" || text.slice(i + 6, i + 8) === "\r\n");
		if (!isStart) {
			i = text.indexOf("stream", i + 6);
			continue;
		}
		const end = text.indexOf("endstream", eol);
		if (end === -1) return;
		yield { before: text.slice(prev, i), start: eol, end };
		prev = end;
		i = text.indexOf("stream", end + 9);
	}
}

/** O texto sem os corpos de stream (`stream`…`endstream`). */
function withoutStreamBodies(text: string) {
	let out = "";
	let from = 0;
	for (const { start, end } of streams(text)) {
		out += text.slice(from, start);
		from = end;
	}
	return out + text.slice(from);
}

const decodeNames = (text: string) =>
	text.replace(/\/[^\s/[\]()<>{}%]+/g, (name) =>
		name.replace(/#([0-9a-fA-F]{2})/g, (_, h) =>
			String.fromCharCode(Number.parseInt(h, 16)),
		),
	);

const MAX_INFLATED_PER_STREAM = 20 * 1024 * 1024;
const MAX_INFLATED_TOTAL = 50 * 1024 * 1024;

/**
 * Texto de cada object stream Flate (onde o PDF 1.5 esconde dicionários comprimidos).
 * O pdf.js não exige /Type /ObjStm, só /N e /First. Inflate cru e tolerante: o pdf.js
 * ignora o checksum, então um checksum errado não pode esconder o conteúdo. Filtro
 * desconhecido ou dado corrompido: pula (o pdf.js segue checando).
 */
function objectStreams(buffer: Buffer, text: string) {
	const out: { text: string; first: number }[] = [];
	let total = 0;
	for (const { before, start, end } of streams(text)) {
		const dict = decodeNames(before.slice(before.lastIndexOf("obj")));
		if (
			!/\/N\s+\d/.test(dict) ||
			!/\/First\s+\d/.test(dict) ||
			!/\/Filter\s*(\[\s*)?\/FlateDecode\s*\]?\s*[/>]/.test(dict)
		)
			continue;
		// /Length direto, para um "endstream" falso no meio do binário não cortar o corpo
		const [, length, isRef] = dict.match(/\/Length\s+(\d+)(\s+\d+\s+R)?/) ?? [];
		const stop =
			length && !isRef ? Math.min(start + Number(length), buffer.length) : end;
		const max = Math.min(MAX_INFLATED_PER_STREAM, MAX_INFLATED_TOTAL - total);
		try {
			const data = inflateRawSync(buffer.subarray(start + 2, stop), {
				finishFlush: constants.Z_SYNC_FLUSH,
				maxOutputLength: max,
			});
			total += data.length;
			const first = Number(dict.match(/\/First\s+(\d+)/)?.[1]);
			out.push({ text: data.toString("latin1"), first });
		} catch (e) {
			if ((e as { code?: string }).code === "ERR_BUFFER_TOO_LARGE")
				throw new UnprocessableError(
					"PDF com conteúdo comprimido grande demais.",
				);
		}
	}
	return out;
}

/** O dicionário `<<…>>` que começa em `from`. */
function dictAt(text: string, from: number) {
	let depth = 0;
	for (let i = from; i < text.length - 1; i++) {
		const pair = text.slice(i, i + 2);
		if (pair !== "<<" && pair !== ">>") continue;
		depth += pair === "<<" ? 1 : -1;
		i++;
		if (depth === 0) return text.slice(from, i + 1);
	}
	return text.slice(from);
}

type ObjStm = { text: string; first: number };

/** Texto do objeto `num gen`: solto no arquivo ou dentro de um object stream. */
function findObject(plain: string, stms: ObjStm[], num: string, gen: string) {
	const at = plain.search(new RegExp(`(?<!\\d)${num}\\s+${gen}\\s+obj\\b`));
	if (at !== -1) {
		const end = plain.indexOf("endobj", at);
		return plain.slice(at, end === -1 ? undefined : end);
	}
	for (const { text, first } of stms) {
		const header = text.slice(0, first).trim().split(/\s+/);
		for (let i = 0; i < header.length; i += 2)
			if (header[i] === num)
				return text.slice(
					first + Number(header[i + 1]),
					i + 3 < header.length ? first + Number(header[i + 3]) : undefined,
				);
	}
	return "";
}

const DANGEROUS_OPEN_ACTIONS = new Set([
	"JavaScript",
	"Launch",
	"SubmitForm",
	"ImportData",
	"GoToR",
	"GoToE",
]);

/** O /S da ação, se for perigosa (`/URI` só com `javascript:`). */
function dangerousAction(dict: string) {
	const type = dict.match(/\/S\s*\/([^\s/[\]()<>{}%]+)/)?.[1];
	if (!type) return null;
	if (DANGEROUS_OPEN_ACTIONS.has(type)) return type;
	if (type !== "URI") return null;
	const [, literal, hex = ""] =
		dict.match(/\/URI\s*(?:\(([^)]*)\)|<([0-9a-fA-F\s]*)>)/) ?? [];
	const uri =
		literal ?? Buffer.from(hex.replace(/\s/g, ""), "hex").toString("latin1");
	return /^\s*javascript:/i.test(uri) ? "URI" : null;
}

/**
 * /OpenAction de destino (`[página /Fit]`, padrão do LaTeX) é inofensivo; só recusa
 * quando é um dicionário de ação (direto ou indireto) com /S perigoso.
 */
function dangerousOpenAction(plain: string, stms: ObjStm[]) {
	for (const text of [plain, ...stms.map((s) => s.text)]) {
		const decoded = decodeNames(text);
		for (const m of decoded.matchAll(/\/OpenAction\s*/g)) {
			const at = (m.index ?? 0) + m[0].length;
			const ref = decoded.slice(at, at + 40).match(/^(\d+)\s+(\d+)\s+R/);
			const target = ref
				? decodeNames(findObject(plain, stms, ref[1], ref[2]))
				: decoded.slice(at);
			const start = ref ? target.indexOf("<<") : 0;
			if (start === -1 || !target.startsWith("<<", start)) continue;
			const action = dangerousAction(dictAt(target, start));
			if (action) return action;
		}
	}
	return null;
}

/**
 * Varre os nomes PDF (`/Nome`) já decodificando `#xx` (ex. `/Java#53cript`).
 * Nomes longos em todo o arquivo; /JS e /AA só fora dos corpos de stream. Sozinhos eles
 * não fazem nada: precisam de um /S /JavaScript ou /Launch, que segue visto em todo lugar,
 * então um stream falso (dentro de uma string) não esconde um ataque. Dentro de um
 * object stream inflado só há dicionários, então ali todos os nomes contam.
 */
function dangerousNameInBytes(buffer: Buffer) {
	const text = buffer.toString("latin1");
	const plain = withoutStreamBodies(text);
	const found = findName(text, true) ?? findName(plain, false);
	if (found) return found;
	const stms = objectStreams(buffer, text);
	for (const { text } of stms) {
		const name = findName(text, false);
		if (name) return name;
	}
	return dangerousOpenAction(plain, stms);
}

// O pdf.js devolve Map (ou null) nas duas consultas
const hasContent = (v: Map<unknown, unknown> | null) => !!v && v.size > 0;

async function checkPdf(buffer: Buffer) {
	const name = dangerousNameInBytes(buffer);
	if (name)
		throw new UnprocessableError(
			`PDF recusado: contém /${name} (script, ação automática, arquivo embutido ou mídia).`,
		);
	// O pdf.js lê também object streams com filtro que a varredura não decodifica
	let found: string | null;
	try {
		found = await heavy(() => findWithPdfJs(buffer));
	} catch {
		throw new UnprocessableError("Não foi possível ler o PDF.");
	}
	if (found) throw new UnprocessableError(`PDF recusado: contém ${found}.`);
}

/** O que o pdf.js reporta: JavaScript (inclusive no /OpenAction) ou arquivo embutido. */
async function findWithPdfJs(buffer: Buffer) {
	const doc = await getDocumentProxy(new Uint8Array(buffer));
	try {
		if (hasContent(await doc.getJSActions())) return "JavaScript";
		if (hasContent(await doc.getAttachments())) return "arquivo embutido";
		for (let i = 1; i <= doc.numPages; i++) {
			const page = await doc.getPage(i);
			if (hasContent(await page.getJSActions())) return "JavaScript";
		}
		return null;
	} finally {
		await doc.loadingTask.destroy();
	}
}

/** Largura e altura lidas do cabeçalho, sem decodificar. */
function imageSize(
	ext: Ext,
	b: Buffer,
): { width: number; height: number } | null {
	if (ext === "png")
		return b.length >= 24
			? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
			: null;
	if (ext === "webp") {
		const chunk = b.toString("latin1", 12, 16);
		if (chunk === "VP8 " && b.length >= 30)
			return {
				width: b.readUInt16LE(26) & 0x3fff,
				height: b.readUInt16LE(28) & 0x3fff,
			};
		if (chunk === "VP8L" && b.length >= 25) {
			const bits = b.readUInt32LE(21);
			return {
				width: (bits & 0x3fff) + 1,
				height: ((bits >>> 14) & 0x3fff) + 1,
			};
		}
		if (chunk === "VP8X" && b.length >= 30)
			return {
				width: b.readUIntLE(24, 3) + 1,
				height: b.readUIntLE(27, 3) + 1,
			};
		return null;
	}
	// JPEG: percorre os segmentos até o SOFn (C0–CF, exceto C4 DHT, C8 JPG, CC DAC)
	let i = 2;
	while (i + 9 < b.length) {
		if (b[i] !== 0xff) return null;
		const marker = b[i + 1];
		if (marker === 0xff) {
			i++;
			continue;
		}
		if (
			marker >= 0xc0 &&
			marker <= 0xcf &&
			marker !== 0xc4 &&
			marker !== 0xc8 &&
			marker !== 0xcc
		)
			return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
		i += 2 + b.readUInt16BE(i + 2);
	}
	return null;
}

const webpFormat = webp();

/** Decodifica e regrava do zero: some metadado e qualquer byte depois do fim. */
async function reencodeImage(ext: Ext, buffer: Buffer) {
	const size = imageSize(ext, buffer);
	if (!size || size.width === 0 || size.height === 0)
		throw new UnprocessableError("Imagem sem dimensões legíveis.");
	if (size.width * size.height > MAX_MEGAPIXELS * 1_000_000)
		throw new UnprocessableError(
			`Imagem grande demais (${size.width}×${size.height}; limite ${MAX_MEGAPIXELS} megapixels).`,
		);
	try {
		return await heavy(async () => {
			if (ext === "webp")
				return await webpFormat.encode(await webpFormat.decode(buffer));
			const image = await Jimp.fromBuffer(buffer);
			// icc: false converte para sRGB e não grava o perfil (sem metadados)
			return ext === "png"
				? await image.getBuffer("image/png", { icc: false })
				: await image.getBuffer("image/jpeg", { icc: false });
		});
	} catch {
		throw new UnprocessableError("Não foi possível ler a imagem.");
	}
}

export function fileChecker({
	malwareScanner,
}: {
	malwareScanner: IMalwareScanner;
}): IFileChecker {
	return {
		async check({ filename, buffer, allowed, maxBytes }) {
			// Erro de quem chama, não do arquivo: todo tipo aceito precisa de limite
			for (const kind of allowed)
				if (maxBytes[kind] === undefined)
					throw new Error(`fileChecker: falta maxBytes para "${kind}"`);
			const type = BY_EXT[filename.toLowerCase().split(".").pop() ?? ""];
			if (!type || !allowed.includes(type.kind))
				throw new UnprocessableError(
					`Tipo de arquivo não aceito: envie ${allowed.map((k) => KIND_LABEL[k]).join(" ou ")}.`,
				);
			const max = maxBytes[type.kind] as number;
			if (buffer.length > max)
				throw new UnprocessableError(
					`Arquivo grande demais (limite ${formatSize(max)} para ${KIND_LABEL[type.kind]}).`,
				);

			// Tipo real pelos bytes; Markdown é texto, que o file-type não reconhece
			const real = await fileTypeFromBuffer(buffer);
			const expected = type.ext === "md" ? undefined : type.mime;
			if (real?.mime !== expected)
				throw new UnprocessableError(
					`O conteúdo não é ${KIND_LABEL[type.kind]}: a extensão não bate com o arquivo.`,
				);

			let out = buffer;
			if (type.kind === "pdf") await checkPdf(buffer);
			if (type.kind === "image") out = await reencodeImage(type.ext, buffer);

			await malwareScanner.scan(out, filename);
			return { ...type, buffer: out };
		},
	};
}
