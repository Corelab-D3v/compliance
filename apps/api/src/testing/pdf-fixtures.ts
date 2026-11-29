// Só para testes: monta PDFs pequenos com xref certo, para o pdf.js abrir sem reconstruir
import { deflateSync } from "node:zlib";

const page = (text: string) => `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;

/** PDF de uma página com `text`; `catalogExtra` entra no dicionário do catálogo. */
export function minimalPdf(text = "Ola", catalogExtra = "") {
	const content = page(text);
	const objects = [
		`<< /Type /Catalog /Pages 2 0 R ${catalogExtra} >>`,
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
		`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
	];
	let out = "%PDF-1.4\n";
	const offsets: number[] = [];
	objects.forEach((body, i) => {
		offsets.push(out.length);
		out += `${i + 1} 0 obj\n${body}\nendobj\n`;
	});
	const xref = out.length;
	out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
	out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(out, "latin1");
}

/**
 * PDF 1.5 em que o catálogo (com /OpenAction JavaScript) mora num object stream
 * comprimido: nenhum nome perigoso aparece nos bytes.
 */
export const pdfWithJsInObjectStream = () =>
	pdfWithObjectStream({
		catalogExtra: "/OpenAction 6 0 R",
		objects: ["<< /S /JavaScript /JS (app.alert(1)) >>"],
	});

/**
 * PDF 1.5 com catálogo (1), página (3) e `objects` (6, 7…) comprimidos num object stream.
 * `filter`: Flate normal, Flate com checksum errado (o pdf.js não confere) ou ASCIIHex.
 */
export function pdfWithObjectStream({
	catalogExtra = "",
	pageExtra = "",
	objects = [] as string[],
	filter = "flate" as "flate" | "badChecksum" | "hex",
} = {}) {
	const content = page("Ola");
	const inStream: [number, string][] = [
		[1, `<< /Type /Catalog /Pages 2 0 R ${catalogExtra} >>`],
		[
			3,
			`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> ${pageExtra} >>`,
		],
		...objects.map((o, i): [number, string] => [6 + i, o]),
	];
	const stmNum = 6 + objects.length;
	const xrefNum = stmNum + 1;
	let header = "";
	let body = "";
	for (const [num, obj] of inStream) {
		header += `${num} ${body.length} `;
		body += `${obj}\n`;
	}
	const raw = Buffer.from(header + body, "latin1");
	const objStmData =
		filter === "hex"
			? Buffer.from(`${raw.toString("hex")}>`)
			: Buffer.from(deflateSync(raw));
	if (filter === "badChecksum")
		objStmData.writeUInt32BE(0xdeadbeef, objStmData.length - 4);
	const filterName = filter === "hex" ? "ASCIIHexDecode" : "FlateDecode";

	const plain: [number, Buffer][] = [
		[2, Buffer.from("<< /Type /Pages /Kids [3 0 R] /Count 1 >>")],
		[
			4,
			Buffer.from(
				`<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
			),
		],
		[5, Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")],
		[
			stmNum,
			Buffer.concat([
				Buffer.from(
					`<< /Type /ObjStm /N ${inStream.length} /First ${header.length} /Length ${objStmData.length} /Filter /${filterName} >>\nstream\n`,
				),
				objStmData,
				Buffer.from("\nendstream"),
			]),
		],
	];

	const parts: Buffer[] = [Buffer.from("%PDF-1.5\n")];
	let size = parts[0].length;
	const offsets = new Map<number, number>();
	for (const [num, obj] of plain) {
		offsets.set(num, size);
		const chunk = Buffer.concat([
			Buffer.from(`${num} 0 obj\n`),
			obj,
			Buffer.from("\nendobj\n"),
		]);
		parts.push(chunk);
		size += chunk.length;
	}

	// xref stream: W [1 4 2]; tipo 2 = comprimido (num do ObjStm, índice)
	const xrefOffset = size;
	const compressed = new Map(inStream.map(([num], i) => [num, i]));
	const entries: number[][] = [];
	for (let n = 0; n <= xrefNum; n++) {
		const index = compressed.get(n);
		if (n === 0) entries.push([0, 0, 65535]);
		else if (index !== undefined) entries.push([2, stmNum, index]);
		else if (n === xrefNum) entries.push([1, xrefOffset, 0]);
		else entries.push([1, offsets.get(n) ?? 0, 0]);
	}
	const rows = Buffer.alloc(entries.length * 7);
	entries.forEach(([t, f2, f3], i) => {
		rows.writeUInt8(t, i * 7);
		rows.writeUInt32BE(f2, i * 7 + 1);
		rows.writeUInt16BE(f3, i * 7 + 5);
	});
	parts.push(
		Buffer.from(
			`${xrefNum} 0 obj\n<< /Type /XRef /Size ${xrefNum + 1} /W [1 4 2] /Root 1 0 R /Length ${rows.length} >>\nstream\n`,
		),
		rows,
		Buffer.from(`\nendstream\nendobj\nstartxref\n${xrefOffset}\n%%EOF\n`),
	);
	return Buffer.concat(parts);
}
