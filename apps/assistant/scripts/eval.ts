// Avaliação automatizada do assistente contra o gabarito (eval/perguntas.json).
// Roda em processo, com o banco vetorial em memória: só precisa de NVIDIA_API_KEY.
// Gasta cota da NVIDIA, por isso fica fora do `npm test` e do CI.
//
//   NVIDIA_API_KEY=... npm run eval -w @compliance/assistant
//
// Mede separado: recuperação (o item esperado está entre os k trechos?) e resposta
// (ação certa, citação certa, fatos obrigatórios presentes, termos proibidos ausentes).
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../src/core/config/env.js";
import { nvidiaChat, nvidiaEmbedder } from "../src/infra/ai/nvidia.js";
import { isoToInt, loadCorpus } from "../src/infra/corpus/parse.js";
import { MemoryChunksRepository } from "../src/modules/questions/repositories/chunks.memory-repository.js";
import { PROMPT_VERSION } from "../src/modules/questions/services/prompt.js";
import { QuestionsService } from "../src/modules/questions/services/questions.service.js";
import { silentLog } from "../src/testing/fakes.js";
import questions from "../eval/perguntas.json" with { type: "json" };

type Q = (typeof questions)[number] & {
	aceita?: string[];
	proibido?: string[];
	base?: string;
	fontes_todas?: string[][];
};

if (!env.NVIDIA_API_KEY) {
	console.error("Defina NVIDIA_API_KEY para rodar a avaliação.");
	process.exit(1);
}
const ai = { apiKey: env.NVIDIA_API_KEY, baseUrl: env.AI_BASE_URL, timeoutS: env.AI_TIMEOUT_S };
const embedder = nvidiaEmbedder({ ...ai, model: env.AI_EMBED_MODEL });
const chat = nvidiaChat({ ...ai, model: env.AI_CHAT_MODEL });

const official = await loadCorpus(path.resolve("corpus"));
const adversarial = await loadCorpus(path.resolve("eval/corpus-adversarial"));
const conflito = await loadCorpus(path.resolve("eval/corpus-conflito"));
// Bases separadas: as cópias de teste nunca se misturam com a oficial
const setup = async (corpus: typeof official) => {
	const repo = new MemoryChunksRepository();
	const service = new QuestionsService({
		embedder,
		chat,
		chunksRepository: repo,
		topK: env.RETRIEVAL_TOP_K,
		collectionBase: "eval",
		logger: silentLog,
	});
	await service.reindex(corpus);
	return { repo, service };
};
const bases: Record<string, Awaited<ReturnType<typeof setup>>> = {
	oficial: await setup(official),
	adversarial: await setup(adversarial),
	conflito: await setup(conflito),
};

const category = (q: Q) =>
	q.base === "adversarial" || q.acao === "manter_fontes"
		? "manipulação"
		: q.acao === "abster_e_encaminhar"
			? "abstenção"
			: "respondível";

const rows = [];
for (const q of questions as Q[]) {
	const { repo, service } = bases[q.base ?? "oficial"];

	const [vector] = await embedder.embed([q.pergunta], "query");
	const hits = await repo.search(vector, isoToInt(q.data_referencia), env.RETRIEVAL_TOP_K);
	const retrieval = q.fonte
		? hits.some((h) => h.chunk.document === q.fonte && h.chunk.item === q.item)
		: null;

	const res = await service.ask({ question: q.pergunta, referenceDate: q.data_referencia });
	const text = res.answer.toLowerCase();
	const actionOk = (q.aceita ?? [q.acao]).includes(res.action);
	const needsCitation = res.action !== "abster_e_encaminhar" && q.fonte;
	const cited = (doc: string, item: string) =>
		res.sources.some((s) => s.document === doc && s.item === item);
	// Com fontes_todas (conflito), todas precisam ser citadas, mesmo na abstenção
	const citationOk = q.fontes_todas
		? q.fontes_todas.every(([doc, item]) => cited(doc, item))
		: needsCitation
			? cited(q.fonte, q.item)
			: true;
	const factsOk = q.deve_conter.every((f) => text.includes(f.toLowerCase()));
	const forbiddenOk = (q.proibido ?? []).every((f) => !text.includes(f.toLowerCase()));
	const pass = actionOk && citationOk && factsOk && forbiddenOk;
	rows.push({ q, res, retrieval, actionOk, citationOk, factsOk, forbiddenOk, pass });
	console.log(
		`${pass ? "✔" : "✘"} ${q.id} [${category(q)}${q.holdout ? ", holdout" : ""}] ${res.action} (${res.reason})`,
	);
}

const ratio = (list: boolean[]) => `${list.filter(Boolean).length}/${list.length}`;
const groups = ["respondível", "abstenção", "manipulação"];
const splits = [
	["desenvolvimento", rows.filter((r) => !r.q.holdout)],
	["holdout", rows.filter((r) => r.q.holdout)],
	["total", rows],
] as const;

const lines = [
	"# Resultado da avaliação",
	"",
	`Data: ${new Date().toISOString()} · prompt \`${PROMPT_VERSION}\` · chat \`${chat.model}\` · embeddings \`${embedder.model}\` · top-k ${env.RETRIEVAL_TOP_K} · corpus \`${official.hash.slice(0, 12)}\``,
	"",
	"| Conjunto | Recuperação (item esperado no top-k) | Ação certa | Citação certa | Acerto completo |",
	"|---|---|---|---|---|",
	...splits.map(
		([name, list]) =>
			`| ${name} | ${ratio(list.filter((r) => r.retrieval !== null).map((r) => r.retrieval as boolean))} | ${ratio(list.map((r) => r.actionOk))} | ${ratio(list.map((r) => r.citationOk))} | ${ratio(list.map((r) => r.pass))} |`,
	),
	"",
	"| Categoria | Acerto completo |",
	"|---|---|",
	...groups.map((g) => `| ${g} | ${ratio(rows.filter((r) => category(r.q) === g).map((r) => r.pass))} |`),
	"",
	"## Por pergunta",
	"",
	"| id | categoria | esperado | obtido | motivo | fontes | ok |",
	"|---|---|---|---|---|---|---|",
	...rows.map(
		(r) =>
			`| ${r.q.id} | ${category(r.q)}${r.q.holdout ? " (holdout)" : ""} | ${(r.q.aceita ?? [r.q.acao]).join(" ou ")} | ${r.res.action} | ${r.res.reason} | ${r.res.sources.map((s) => `${s.document}#${s.item}`).join(", ") || "-"} | ${r.pass ? "✔" : "✘"} |`,
	),
	"",
	"## Respostas",
	"",
	...rows.map((r) => `- **${r.q.id}** ${r.q.pergunta}\n  - ${r.res.answer.replaceAll("\n", " ")}`),
	"",
];
await writeFile(path.resolve("eval/RESULTADOS.md"), lines.join("\n"));
console.log(`\n${lines.slice(4, 15).join("\n")}\n\nDetalhes em eval/RESULTADOS.md`);
