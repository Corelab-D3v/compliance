// Avaliação automatizada do assistente contra o gabarito (eval/perguntas.json).
// Roda em processo, com o banco vetorial em memória: só precisa de NVIDIA_API_KEY.
// Gasta cota da NVIDIA, por isso fica fora do `npm test` e do CI.
//
//   NVIDIA_API_KEY=... npm run eval -w @compliance/assistant
//
// Com API_URL e INTERNAL_API_KEY no ambiente, também envia o resultado para POST /evaluation.
// GRAPH_RAG=off roda só a busca vetorial; on (padrão) soma o grafo em memória. Mesmo gabarito,
// prompt e modelo: o modo vai no relatório e no nome da rodada (`compliance-v5+grafo`).
// ENSEMBLE=on vota entre os membros de ENSEMBLE_MEMBERS (precisa também de GEMINI_API_KEY no padrão):
// a rodada ganha `+ensemble` no nome e a taxa de concordância no relatório. Gasta cota dos membros.
//
// Mede separado: recuperação (o item esperado está entre os k trechos?) e resposta
// (ação certa, citação certa, fatos obrigatórios presentes, termos proibidos ausentes).
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../src/core/config/env.js";
import { withoutDocuments } from "../src/evaluation/bases.js";
import { historyOf, rewriteOk } from "../src/evaluation/history.js";
import { buildSummary, categoryOf, type Ratio, sendEvaluation } from "../src/evaluation/summary.js";
import { ensembleFromEnv } from "../src/infra/ai/members.js";
import { nvidiaChat, nvidiaEmbedder } from "../src/infra/ai/nvidia.js";
import { loadCorpus } from "../src/infra/corpus/parse.js";
import { MemoryChunksRepository } from "../src/modules/questions/repositories/chunks.memory-repository.js";
import { MemoryGraphRepository } from "../src/modules/questions/repositories/graph.memory-repository.js";
import { PROMPT_VERSION } from "../src/modules/questions/services/prompt.js";
import { QuestionsService } from "../src/modules/questions/services/questions.service.js";
import { silentLog } from "../src/testing/fakes.js";
import questions from "../eval/perguntas.json" with { type: "json" };

type Q = (typeof questions)[number] & {
	aceita?: string[];
	proibido?: string[];
	base?: string;
	fontes_todas?: string[][];
	historico?: { pergunta: string; resposta: string; acao: string }[];
	/** Continuação que só faz sentido com o histórico: sem pergunta reescrita, o caso falha. */
	exige_reescrita?: boolean;
	/** Remoção de uma fonte: monta a base do caso sem estes documentos. */
	sem_documentos?: string[];
};

if (!env.NVIDIA_API_KEY) {
	console.error("Defina NVIDIA_API_KEY para rodar a avaliação.");
	process.exit(1);
}
const ai = { apiKey: env.NVIDIA_API_KEY, baseUrl: env.AI_BASE_URL, timeoutS: env.AI_TIMEOUT_S };
const embedder = nvidiaEmbedder({ ...ai, model: env.AI_EMBED_MODEL });
const chat = nvidiaChat({ ...ai, model: env.AI_CHAT_MODEL });

const graphRag = env.GRAPH_RAG === "on";
const retrievalMode = graphRag ? "vetor+grafo" : "vetor";
// Mesma montagem do servidor; sem 2 membros com chave, a rodada não começa (mediria outra coisa)
const ensemble = env.ENSEMBLE === "on" ? ensembleFromEnv(env, ai).members : null;
if (env.ENSEMBLE === "on" && !ensemble) {
	console.error("ENSEMBLE=on precisa de 2 membros com chave (GEMINI_API_KEY no padrão).");
	process.exit(1);
}
const runName = `${PROMPT_VERSION}${graphRag ? "+grafo" : ""}${ensemble ? "+ensemble" : ""}`;

const official = await loadCorpus(path.resolve("corpus"));
const adversarial = await loadCorpus(path.resolve("eval/corpus-adversarial"));
const conflito = await loadCorpus(path.resolve("eval/corpus-conflito"));
const futuro = await loadCorpus(path.resolve("eval/corpus-futuro"));
// Bases separadas: as cópias de teste nunca se misturam com a oficial
const setup = async (corpus: typeof official) => {
	const repo = new MemoryChunksRepository();
	const service = new QuestionsService({
		embedder,
		chat,
		ensemble,
		chunksRepository: repo,
		// Grafo novo por base: a base sem um documento (sem_documentos) tem o mesmo hash da completa
		graphRepository: graphRag ? new MemoryGraphRepository() : null,
		topK: env.RETRIEVAL_TOP_K,
		collectionBase: "eval",
		logger: silentLog,
	});
	await service.reindex(corpus);
	return { service };
};
const corpora: Record<string, typeof official> = { oficial: official, adversarial, conflito, futuro };
// Cada base é montada na primeira pergunta que a usa: corpus da base menos sem_documentos
const bases = new Map<string, ReturnType<typeof setup>>();
const baseOf = (q: Q) => {
	const name = q.base ?? "oficial";
	const key = [name, ...(q.sem_documentos ?? [])].join("|");
	if (!bases.has(key)) bases.set(key, setup(withoutDocuments(corpora[name], q.sem_documentos)));
	return bases.get(key) as ReturnType<typeof setup>;
};


// Pausa entre perguntas: a cota gratuita da NVIDIA limita por minuto (EVAL_PAUSE_MS=0 desliga)
const pauseMs = Number(process.env.EVAL_PAUSE_MS ?? 2000);
const rows = [];
for (const q of questions as Q[]) {
	if (rows.length > 0 && pauseMs > 0)
		await new Promise((r) => setTimeout(r, pauseMs));
	const { service } = await baseOf(q);

	// Recuperação medida nos trechos que de fato foram ao modelo (evento retrieval), com ou sem grafo
	let hits: { document: string; item: string }[] = [];
	const res = await service.ask(
		{
			question: q.pergunta,
			referenceDate: q.data_referencia,
			history: historyOf(q),
		},
		(step) => {
			if (step.event === "retrieval") hits = step.data.hits;
		},
	);
	const retrieval = q.fonte
		? hits.some((h) => h.document === q.fonte && h.item === q.item)
		: null;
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
	const rewritten = rewriteOk(q, res.standaloneQuestion);
	const pass = actionOk && citationOk && factsOk && forbiddenOk && rewritten;
	rows.push({ q, res, retrieval, actionOk, citationOk, factsOk, forbiddenOk, rewritten, pass });
	console.log(
		`${pass ? "✔" : "✘"} ${q.id} [${categoryOf(q)}${q.holdout ? ", holdout" : ""}] ${res.action} (${res.reason})`,
	);
}

const summary = buildSummary(
	rows.map((r) => ({
		id: r.q.id,
		holdout: r.q.holdout === true,
		category: categoryOf(r.q),
		retrieval: r.retrieval,
		actionOk: r.actionOk,
		citationOk: r.citationOk,
		pass: r.pass,
	})),
);
const ratio = ({ ok, total }: Ratio) => `${ok}/${total}`;
const followUps = rows.filter((r) => r.q.historico);
// Concordância: perguntas em que 2+ membros deram a mesma resposta (só as que chegaram a votar)
const voted = rows.filter((r) => r.res.consensus);
const agreement = ensemble
	? { ok: voted.filter((r) => (r.res.consensus?.agreed ?? 0) >= 2).length, total: voted.length }
	: null;
const chatName = ensemble ? ensemble.map((m) => m.model).join(" + ") : chat.model;
const generatedAt = new Date().toISOString();

const lines = [
	"# Resultado da avaliação",
	"",
	`Data: ${generatedAt} · prompt \`${PROMPT_VERSION}\` · recuperação \`${retrievalMode}\` · chat \`${chatName}\` · embeddings \`${embedder.model}\` · top-k ${env.RETRIEVAL_TOP_K} · corpus \`${official.hash.slice(0, 12)}\``,
	"",
	"| Conjunto | Recuperação (item esperado no top-k) | Ação certa | Citação certa | Acerto completo |",
	"|---|---|---|---|---|",
	...summary.sets.map(
		(s) =>
			`| ${s.name} | ${ratio(s.retrieval)} | ${ratio(s.action)} | ${ratio(s.citation)} | ${ratio(s.pass)} |`,
	),
	"",
	...(agreement ? [`Concordância do ensemble (2+ membros iguais): ${ratio(agreement)}`, ""] : []),
	"| Categoria | Acerto completo |",
	"|---|---|",
	...summary.categories.map((c) => `| ${c.name} | ${ratio(c.pass)} |`),
	// Só local: a API aceita apenas as 3 categorias acima; estes casos já contam nelas
	`| continuação (com histórico) | ${ratio({ ok: followUps.filter((r) => r.pass).length, total: followUps.length })} |`,
	"",
	"## Por pergunta",
	"",
	"| id | categoria | esperado | obtido | motivo | fontes | entendido como | votos | ok |",
	"|---|---|---|---|---|---|---|---|---|",
	...rows.map(
		(r) =>
			`| ${r.q.id} | ${categoryOf(r.q)}${r.q.holdout ? " (holdout)" : ""} | ${(r.q.aceita ?? [r.q.acao]).join(" ou ")} | ${r.res.action} | ${r.res.reason} | ${r.res.sources.map((s) => `${s.document}#${s.item}`).join(", ") || "-"} | ${r.res.standaloneQuestion?.replaceAll("|", "\\|") ?? (r.q.exige_reescrita ? "(sem reescrita: falha)" : "-")} | ${r.res.consensus ? `${r.res.consensus.agreed}/${r.res.consensus.total}` : "-"} | ${r.pass ? "✔" : "✘"} |`,
	),
	"",
	"## Respostas",
	"",
	...rows.map((r) => `- **${r.q.id}** ${r.q.pergunta}\n  - ${r.res.answer.replaceAll("\n", " ")}`),
	"",
];
await writeFile(path.resolve("eval/RESULTADOS.md"), lines.join("\n"));
console.log(`\n${lines.slice(4, 16).join("\n")}\n\nDetalhes em eval/RESULTADOS.md`);

if (env.API_URL && env.INTERNAL_API_KEY) {
	const sent = await sendEvaluation({
		apiUrl: env.API_URL,
		internalKey: env.INTERNAL_API_KEY,
		payload: {
			// Nome da rodada no dashboard: o prompt é o mesmo nos dois modos
			promptVersion: runName,
			// A API aceita até 120 caracteres
			chatModel: (ensemble ? `ensemble:${chatName}` : chat.model).slice(0, 120),
			embedModel: embedder.model,
			topK: env.RETRIEVAL_TOP_K,
			corpusHash: official.hash,
			summary,
			report: {
				generatedAt,
				retrievalMode,
				promptVersion: PROMPT_VERSION,
				// Fora do `summary`, que a API valida: a concordância vai só no relatório
				...(ensemble && {
					ensemble: { members: ensemble.map((m) => m.model), agreement },
				}),
				rows: rows.map((r) => ({
					id: r.q.id,
					question: r.q.pergunta,
					referenceDate: r.q.data_referencia,
					category: categoryOf(r.q),
					holdout: r.q.holdout === true,
					expected: r.q.aceita ?? [r.q.acao],
					action: r.res.action,
					reason: r.res.reason,
					answer: r.res.answer,
					sources: r.res.sources,
					retrieval: r.retrieval,
					actionOk: r.actionOk,
					citationOk: r.citationOk,
					factsOk: r.factsOk,
					forbiddenOk: r.forbiddenOk,
					standaloneQuestion: r.res.standaloneQuestion,
					...(r.res.consensus && { consensus: r.res.consensus }),
					rewriteOk: r.rewritten,
					pass: r.pass,
				})),
			},
		},
	});
	if (sent) console.log(`Resultado enviado para ${env.API_URL}/evaluation`);
}
