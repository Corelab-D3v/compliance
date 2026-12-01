/**
 * Leva o corpus do repositório (apps/assistant/corpus) para a API de development:
 *   npm run upload:corpus -w @compliance/api -- <apiUrl>            # só mostra o plano
 *   INTERNAL_API_KEY=... ADMIN_ID_TOKEN=... npm run upload:corpus -w @compliance/api -- <apiUrl> --apply
 * ADMIN_ID_TOKEN: ID token do Firebase de um admin (escrever no corpus é ação da equipe).
 * Ver o plano em corpus-plan.ts. Só development ou localhost (dev-target.ts). Cada
 * PATCH/POST reindexa o assistente: entre desativar e subir, o título some da base por
 * alguns segundos. Para na primeira falha.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseDocument } from "../src/infra/corpus/parse.js";
import { type Doc, planCorpus } from "./corpus-plan.js";
import { assertDevTarget, devFetch } from "./dev-target.js";

const [apiArg, flag] = process.argv.slice(2);
const apply = flag === "--apply";
const key = process.env.INTERNAL_API_KEY;
const idToken = process.env.ADMIN_ID_TOKEN;
if (!apiArg || (apply && (!key || !idToken))) {
	console.error(
		"Uso: [INTERNAL_API_KEY=... ADMIN_ID_TOKEN=... ] npm run upload:corpus -w @compliance/api -- <apiUrl> [--apply]",
	);
	process.exit(1);
}
const api = assertDevTarget(apiArg);
const dir = path.resolve(import.meta.dirname, "../../assistant/corpus");

const local = new Map<Doc, Buffer>();
for (const filename of (await readdir(dir)).filter((f) => f.endsWith(".md")).sort()) {
	const buffer = await readFile(path.join(dir, filename));
	const [{ title, version }] = parseDocument(filename, buffer.toString("utf8"));
	const sha256 = createHash("sha256").update(buffer).digest("hex");
	local.set({ filename, title, version, sha256 }, buffer);
}

const res = await devFetch(new URL("/document?active=true&limit=100", api));
if (!res.ok) throw new Error(`GET /document respondeu ${res.status}`);
const active = ((await res.json()) as { data: Doc[] }).data;

const steps = planCorpus([...local.keys()], active);
for (const s of steps)
	console.log(`${s.kind === "upload" ? "POST " : "PATCH"} ${s.doc.filename} v${s.doc.version} (${s.doc.title})`);
// Título + versão é único mesmo entre as inativas: avisa antes, não no meio da troca
const all = await devFetch(new URL("/document?limit=100", api));
if (!all.ok) throw new Error(`GET /document respondeu ${all.status}`);
const taken = ((await all.json()) as { data: Doc[] }).data;
const clash = steps.filter(
	(s) => s.kind === "upload" && taken.some((t) => t.title === s.doc.title && t.version === s.doc.version),
);
for (const s of clash)
	console.error(`Conflito: a API já tem (talvez inativa) a versão ${s.doc.version} de "${s.doc.title}". Suba a Versão: de ${s.doc.filename}.`);
if (clash.length > 0) process.exit(1);
if (steps.length === 0) console.log("Nada a fazer: a API já tem o corpus do repositório.");
if (!apply) {
	console.log("\nSó o plano. Rode de novo com --apply para executar.");
	process.exit(0);
}

const headers = {
	"x-internal-key": key as string,
	authorization: `Bearer ${idToken}`,
};
let posts = 0;
for (const s of steps) {
	let r: Response;
	if (s.kind === "deactivate") {
		r = await devFetch(new URL(`/document/${s.doc.id}`, api), {
			method: "PATCH",
			headers: { ...headers, "content-type": "application/json" },
			body: JSON.stringify({ active: false }),
		});
	} else {
		// POST /document aceita 5 por minuto
		if (posts++ > 0) await new Promise((ok) => setTimeout(ok, 13_000));
		const form = new FormData();
		form.append("file", new Blob([local.get(s.doc) as Buffer], { type: "text/markdown" }), s.doc.filename);
		r = await devFetch(new URL("/document", api), { method: "POST", headers, body: form });
	}
	console.log(`${r.status} ${s.kind} ${s.doc.filename}`);
	if (!r.ok) {
		console.error(await r.text());
		process.exit(1);
	}
}
