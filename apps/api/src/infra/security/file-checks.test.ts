import webp from "@jimp/wasm-webp";
import { Jimp } from "jimp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
	minimalPdf,
	pdfWithJsInObjectStream,
	pdfWithObjectStream,
} from "@/testing/pdf-fixtures.js";
import {
	type FileKind,
	fileChecker,
	noopMalwareScanner,
} from "./file-checks.js";

const checker = fileChecker({ malwareScanner: noopMalwareScanner });
const ALL: FileKind[] = ["markdown", "pdf", "image"];
const LIMITS = {
	markdown: 200 * 1024,
	pdf: 10 * 1024 * 1024,
	image: 5 * 1024 * 1024,
};
const check = (
	filename: string,
	buffer: Buffer,
	allowed: FileKind[] = ALL,
	maxBytes: Partial<Record<FileKind, number>> = LIMITS,
) => checker.check({ filename, buffer, allowed, maxBytes });

let png: Buffer;
let jpg: Buffer;
let webpBuf: Buffer;
beforeAll(async () => {
	const img = new Jimp({ width: 8, height: 6, color: 0x3366ccff });
	png = await img.getBuffer("image/png");
	jpg = await img.getBuffer("image/jpeg");
	webpBuf = await webp().encode(img.bitmap);
});

const unprocessable = (message?: RegExp) =>
	expect.objectContaining({
		statusCode: 422,
		...(message ? { message: expect.stringMatching(message) } : {}),
	});

describe("fileChecker", () => {
	it("aceita Markdown, PDF limpo e PNG/JPG/WebP", async () => {
		const md = Buffer.from("# Título\n\ntexto", "utf8");
		await expect(check("a.md", md)).resolves.toMatchObject({
			kind: "markdown",
			ext: "md",
			buffer: md,
		});
		const pdf = minimalPdf();
		await expect(check("a.pdf", pdf)).resolves.toMatchObject({
			kind: "pdf",
			ext: "pdf",
			mime: "application/pdf",
			buffer: pdf,
		});
		for (const [name, buf, ext, mime] of [
			["a.png", png, "png", "image/png"],
			["a.jpeg", jpg, "jpg", "image/jpeg"],
			["a.webp", webpBuf, "webp", "image/webp"],
		] as const) {
			const out = await check(name, buf);
			expect(out).toMatchObject({ kind: "image", ext, mime });
			// Regravada: decodifica de novo com as mesmas dimensões
			const again = await (ext === "webp"
				? webp().decode(out.buffer)
				: Jimp.fromBuffer(out.buffer).then((i) => i.bitmap));
			expect([again.width, again.height]).toEqual([8, 6]);
		}
	});

	// Cada fixture tem um único nome perigoso, para provar que foi ele que a varredura pegou
	it.each([
		["JavaScript", "/Names << /JavaScript << /Names [(x) 6 0 R] >> >>"],
		["AA", "/AA << /O 6 0 R >>"],
		["Launch", "/Foo << /S /Launch /F (cmd.exe) >>"],
		["EmbeddedFile", "/Foo << /Type /EmbeddedFile >>"],
		["EmbeddedFiles", "/Names << /EmbeddedFiles << /Names [] >> >>"],
		["RichMedia", "/Foo << /Subtype /RichMedia >>"],
	])("PDF com /%s é recusado", async (name, extra) => {
		await expect(check("a.pdf", minimalPdf("Ola", extra))).rejects.toEqual(
			unprocessable(new RegExp(`contém /${name} \\(`)),
		);
	});

	it("PDF com nome em hexadecimal (/Java#53cript) é recusado", async () => {
		const pdf = minimalPdf(
			"Ola",
			"/#4Fpen#41ction << /S /Java#53cript /J#53 (x) >>",
		);
		expect(pdf.includes("OpenAction")).toBe(false);
		expect(pdf.includes("JavaScript")).toBe(false);
		// Mensagem da varredura (com barra), não a do pdf.js
		await expect(check("a.pdf", pdf)).rejects.toEqual(
			unprocessable(/contém \/JavaScript \(/),
		);
	});

	it("PDF com JavaScript dentro de object stream comprimido é recusado", async () => {
		const pdf = pdfWithJsInObjectStream();
		// Nenhum nome perigoso visível nos bytes: a varredura infla o /ObjStm
		expect(pdf.includes("JavaScript")).toBe(false);
		expect(pdf.includes("OpenAction")).toBe(false);
		await expect(check("a.pdf", pdf)).rejects.toEqual(
			unprocessable(/contém \/JavaScript \(/),
		);
	});

	// O pdf.js não olha anotações nem /Launch: a varredura do /ObjStm inflado é quem pega
	const annot = (extra: string) =>
		`<< /Type /Annot /Rect [0 0 10 10] ${extra} >>`;
	it.each([
		[
			"Link com /JavaScript",
			"JavaScript",
			{
				pageExtra: "/Annots [6 0 R]",
				objects: [
					annot("/Subtype /Link /A << /S /JavaScript /JS (app.alert(1)) >>"),
				],
			},
		],
		[
			"Link com /Launch",
			"Launch",
			{
				pageExtra: "/Annots [6 0 R]",
				objects: [annot("/Subtype /Link /A << /S /Launch /F (cmd.exe) >>")],
			},
		],
		[
			"campo de formulário com /AA de JavaScript",
			"AA",
			{
				pageExtra: "/Annots [6 0 R]",
				objects: [
					annot(
						"/Subtype /Widget /FT /Tx /T (a) /AA << /K << /S /JavaScript /JS (x) >> >>",
					),
				],
			},
		],
		[
			"FileAttachment sem /Type /EmbeddedFile",
			"FileAttachment",
			{
				pageExtra: "/Annots [6 0 R]",
				objects: [
					annot(
						"/Subtype /FileAttachment /FS << /Type /Filespec /F (a.exe) >>",
					),
				],
			},
		],
		[
			"/RichMedia",
			"RichMedia",
			{ pageExtra: "/Annots [6 0 R]", objects: [annot("/Subtype /RichMedia")] },
		],
		[
			"/EmbeddedFiles",
			"EmbeddedFiles",
			{
				catalogExtra:
					"/Names << /EmbeddedFiles << /Names [(a.txt) 6 0 R] >> >>",
				objects: ["<< /Type /Filespec /F (a.txt) >>"],
			},
		],
		[
			"checksum zlib errado (o pdf.js não confere)",
			"Launch",
			{
				filter: "badChecksum" as const,
				pageExtra: "/Annots [6 0 R]",
				objects: [annot("/Subtype /Link /A << /S /Launch /F (cmd.exe) >>")],
			},
		],
	])(
		"PDF com %s dentro de /ObjStm comprimido é recusado",
		async (_, name, opts) => {
			const pdf = pdfWithObjectStream(opts);
			expect(pdf.includes(name)).toBe(false);
			await expect(check("a.pdf", pdf)).rejects.toEqual(
				unprocessable(new RegExp(`contém /${name} \\(`)),
			);
		},
	);

	it("PDF com nome em hexadecimal dentro de /ObjStm é recusado", async () => {
		const pdf = pdfWithObjectStream({
			pageExtra: "/Annots [6 0 R]",
			objects: [annot("/Subtype /Link /A << /S /Lau#6Ech /F (cmd.exe) >>")],
		});
		await expect(check("a.pdf", pdf)).rejects.toEqual(
			unprocessable(/contém \/Launch \(/),
		);
	});

	it("/ObjStm que infla além do limite é recusado", async () => {
		const pdf = pdfWithObjectStream({
			objects: [`<< /X (${"a".repeat(21 * 1024 * 1024)}) >>`],
		});
		expect(pdf.length).toBeLessThan(1024 * 1024);
		await expect(check("a.pdf", pdf)).rejects.toEqual(
			unprocessable(/PDF com conteúdo comprimido grande demais/),
		);
	});

	it("/ObjStm com filtro desconhecido não é recusado pela varredura; o pdf.js segue checando", async () => {
		// Limpo, em ASCIIHex (a varredura não decodifica) ou com checksum errado: aceito
		for (const filter of ["hex", "badChecksum"] as const)
			await expect(
				check("a.pdf", pdfWithObjectStream({ filter })),
			).resolves.toMatchObject({ kind: "pdf" });
		// JavaScript escondido em ASCIIHex: quem pega é o pdf.js (mensagem sem barra)
		const pdf = pdfWithObjectStream({
			filter: "hex",
			catalogExtra: "/OpenAction 6 0 R",
			objects: ["<< /S /JavaScript /JS (app.alert(1)) >>"],
		});
		await expect(check("a.pdf", pdf)).rejects.toEqual(
			unprocessable(/PDF recusado: contém JavaScript\./),
		);
	});

	// Destino (abrir na página 1) é o que o LaTeX/hyperref e muitos editores gravam
	it("PDF com /OpenAction de destino é aceito, solto ou em /ObjStm", async () => {
		for (const pdf of [
			minimalPdf("Ola", "/OpenAction [3 0 R /Fit]"),
			pdfWithObjectStream({ catalogExtra: "/OpenAction [3 0 R /Fit]" }),
		])
			await expect(check("a.pdf", pdf)).resolves.toMatchObject({
				kind: "pdf",
			});
	});

	const openAction = (action: string): [string, Buffer][] => [
		["solto", minimalPdf("Ola", `/OpenAction ${action}`)],
		[
			"em /ObjStm",
			pdfWithObjectStream({ catalogExtra: `/OpenAction ${action}` }),
		],
		[
			"em /ObjStm e indireto",
			pdfWithObjectStream({
				catalogExtra: "/OpenAction 6 0 R",
				objects: [action],
			}),
		],
	];
	it.each([
		["JavaScript", "<< /S /JavaScript /JS (x) >>"],
		["Launch", "<< /S /Launch /F (cmd.exe) >>"],
		["SubmitForm", "<< /S /SubmitForm /F (http://x.test) >>"],
		["ImportData", "<< /S /ImportData /F (a.fdf) >>"],
		["GoToR", "<< /S /GoToR /F (b.pdf) /D [0 /Fit] >>"],
		["GoToE", "<< /S /GoToE /D [0 /Fit] >>"],
		["URI", "<< /S /URI /URI ( JavaScript:app.alert(1)) >>"],
		["URI", "<< /S /URI /URI <6a6176617363726970743a78> >>"],
	])("/OpenAction com /S /%s é recusado", async (name, action) => {
		for (const [where, pdf] of openAction(action))
			await expect(check("a.pdf", pdf), where).rejects.toEqual(
				unprocessable(new RegExp(`contém /${name} \\(`)),
			);
	});

	it("/OpenAction com /URI comum ou /GoTo é aceito", async () => {
		for (const action of [
			"<< /S /URI /URI (https://exemplo.test) >>",
			"<< /S /GoTo /D [3 0 R /Fit] >>",
		])
			await expect(
				check(
					"a.pdf",
					pdfWithObjectStream({
						catalogExtra: "/OpenAction 6 0 R",
						objects: [action],
					}),
				),
			).resolves.toMatchObject({ kind: "pdf" });
	});

	it("PDF limpo com /JS e /AA por acaso nos bytes de um stream é aceito", async () => {
		// Dado comprimido é binário: sequências curtas de nome aparecem sem querer
		const pdf = minimalPdf("\xff\x9c/JS \x01\xfe/AA \x02x");
		expect(pdf.includes("/JS ")).toBe(true);
		expect(pdf.includes("/AA ")).toBe(true);
		await expect(check("a.pdf", pdf)).resolves.toMatchObject({ kind: "pdf" });
	});

	it("stream falso dentro de string não esconde nomes perigosos", async () => {
		// O corpo de stream só deixa passar /JS e /AA; os nomes longos continuam vistos
		const pdf = minimalPdf(
			"Ola",
			"/X (>> stream\n) /AA << /O << /S /JavaScript /JS (x) >> >> /Y (endstream)",
		);
		await expect(check("a.pdf", pdf)).rejects.toEqual(
			unprocessable(/contém \/JavaScript \(/),
		);
	});

	it("PDF que não abre é recusado", async () => {
		await expect(check("a.pdf", Buffer.from("%PDF-1.7 lixo"))).rejects.toEqual(
			unprocessable(/Não foi possível ler o PDF/),
		);
	});

	it("extensão trocada é recusada", async () => {
		await expect(check("a.png", minimalPdf())).rejects.toEqual(unprocessable());
		await expect(check("a.pdf", png)).rejects.toEqual(unprocessable());
		await expect(check("a.md", png)).rejects.toEqual(unprocessable());
		await expect(check("a.png", jpg)).rejects.toEqual(unprocessable());
	});

	it("tipo fora da lista permitida é recusado", async () => {
		await expect(check("a.png", png, ["markdown", "pdf"])).rejects.toEqual(
			unprocessable(),
		);
		await expect(check("virus.exe", Buffer.from("MZ"))).rejects.toEqual(
			unprocessable(),
		);
	});

	it("PNG com bytes extras depois do fim é gravado sem eles", async () => {
		const zip = Buffer.from("PK\x03\x04 conteúdo escondido", "latin1");
		const out = await check("a.png", Buffer.concat([png, zip]));
		expect(out.buffer.includes(Buffer.from("PK\x03\x04", "latin1"))).toBe(
			false,
		);
		expect(out.buffer.subarray(1, 4).toString()).toBe("PNG");
	});

	it("imagem que não decodifica é recusada", async () => {
		// Cabeçalho PNG válido, dados corrompidos
		const broken = Buffer.concat([png.subarray(0, 40), Buffer.alloc(30, 7)]);
		await expect(check("a.png", broken)).rejects.toEqual(unprocessable());
	});

	it("imagem acima de 16 megapixels é recusada sem decodificar", async () => {
		const bomb = Buffer.from(png);
		bomb.writeUInt32BE(50_000, 16); // IHDR: largura
		bomb.writeUInt32BE(50_000, 20); // IHDR: altura
		const decode = vi.spyOn(Jimp, "fromBuffer");
		await expect(check("bomba.png", bomb)).rejects.toEqual(
			unprocessable(/megapixels/),
		);
		expect(decode).not.toHaveBeenCalled();
		decode.mockRestore();
	});

	it("PNG de 20 megapixels (abaixo do antigo teto de 40) é recusado sem decodificar", async () => {
		const big = Buffer.from(png);
		big.writeUInt32BE(5_000, 16);
		big.writeUInt32BE(4_000, 20);
		const decode = vi.spyOn(Jimp, "fromBuffer");
		await expect(check("grande.png", big)).rejects.toEqual(
			unprocessable(/limite 16 megapixels/),
		);
		expect(decode).not.toHaveBeenCalled();
		decode.mockRestore();
	});

	it("no máximo 2 decodificações pesadas ao mesmo tempo, as demais em fila", async () => {
		let running = 0;
		let peak = 0;
		const decode = vi
			.spyOn(Jimp, "fromBuffer")
			.mockImplementation((async () => {
				running++;
				peak = Math.max(peak, running);
				await new Promise((r) => setTimeout(r, 20));
				running--;
				return { getBuffer: async () => png };
			}) as unknown as typeof Jimp.fromBuffer);
		const results = await Promise.all([1, 2, 3].map(() => check("a.png", png)));
		expect(decode).toHaveBeenCalledTimes(3);
		decode.mockRestore();
		expect(results.every((r) => r.buffer === png)).toBe(true);
		expect(peak).toBe(2);
	});

	// JPEG: SOF0 em FF C0 (altura em +5, largura em +7). WebP: cabeçalho VP8X montado à mão.
	it.each([
		[
			"bomba.jpg",
			() => {
				const b = Buffer.from(jpg);
				const sof = b.indexOf(Buffer.from([0xff, 0xc0]));
				b.writeUInt16BE(65_535, sof + 5);
				b.writeUInt16BE(65_535, sof + 7);
				return b;
			},
		],
		[
			"bomba.webp",
			() => {
				const b = Buffer.alloc(30);
				b.write("RIFF", 0, "latin1");
				b.writeUInt32LE(22, 4);
				b.write("WEBPVP8X", 8, "latin1");
				b.writeUInt32LE(10, 16);
				b.writeUIntLE(30_000 - 1, 24, 3); // largura - 1
				b.writeUIntLE(30_000 - 1, 27, 3); // altura - 1
				return b;
			},
		],
	])(
		"%s acima de 16 megapixels é recusado sem decodificar",
		async (name, make) => {
			const decode = vi.spyOn(Jimp, "fromBuffer");
			await expect(check(name, make())).rejects.toEqual(
				unprocessable(/megapixels/),
			);
			expect(decode).not.toHaveBeenCalled();
			decode.mockRestore();
		},
	);

	it("tipo permitido sem limite de tamanho é erro de programação, não 422", async () => {
		const error = await check("a.png", png, ["pdf", "image"], {
			pdf: 1024,
		}).catch((e) => e);
		expect(error).toBeInstanceOf(Error);
		expect(error.statusCode).toBeUndefined();
		expect(error.message).toMatch(/image/);
	});

	it("arquivo acima do limite do tipo é recusado", async () => {
		await expect(
			check("a.md", Buffer.alloc(200 * 1024 + 1, 0x61)),
		).rejects.toEqual(unprocessable(/200 KB/));
		await expect(
			check("a.png", png, ALL, { ...LIMITS, image: png.length - 1 }),
		).rejects.toEqual(unprocessable());
	});

	it("chama o scanner de malware por último, com o arquivo aprovado", async () => {
		const scan = vi.fn().mockResolvedValue(undefined);
		const out = await fileChecker({ malwareScanner: { scan } }).check({
			filename: "a.png",
			buffer: png,
			allowed: ALL,
			maxBytes: LIMITS,
		});
		expect(scan).toHaveBeenCalledWith(out.buffer, "a.png");
	});
});
