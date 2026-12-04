import { createHash } from "node:crypto";
import { z } from "zod";
import type { EvaluationRow } from "@/infra/db/schema/index.js";
import {
	type ComparedRun,
	type CompareOption,
	type Comparison,
	type EvaluationSummary,
	FusionSchema,
} from "@/modules/evaluations/schemas/index.js";

// Funções puras: o service busca as linhas e os relatórios; aqui só se monta a resposta.

/**
 * Modo = nome da rodada + modelo de chat. `promptVersion` guarda o nome da rodada do eval
 * (`compliance-v5+grafo+claude-sonnet-5-5`); o chatModel separa ensembles com membros diferentes.
 */
export const modeKey = (
	row: Pick<EvaluationRow, "promptVersion" | "chatModel">,
) => `${row.promptVersion}|${row.chatModel}`;

/** Rodadas em ordem decrescente de data → a mais recente de cada modo, até `max`. */
export function latestPerMode<
	T extends Pick<EvaluationRow, "promptVersion" | "chatModel">,
>(rows: T[], max: number): T[] {
	const seen = new Set<string>();
	const picked: T[] = [];
	for (const row of rows) {
		if (picked.length === max) break;
		const key = modeKey(row);
		if (seen.has(key)) continue;
		seen.add(key);
		picked.push(row);
	}
	return picked;
}

// O relatório é JSON livre gravado pelo eval (formato mudou ao longo das rodadas): tudo opcional
const Stats = z
	.object({ medianMs: z.number(), p90Ms: z.number() })
	.nullish()
	.catch(null);
const ReportSchema = z.object({
	fusion: FusionSchema.optional().catch(undefined),
	retrievalMode: z.string().optional().catch(undefined),
	ensemble: z
		.object({ members: z.array(z.string()) })
		.optional()
		.catch(undefined),
	latency: z
		.object({ total: Stats, generation: Stats })
		.optional()
		.catch(undefined),
	rows: z.array(z.unknown()).optional().catch(undefined),
});
const ReportRowSchema = z.object({
	id: z.string(),
	pass: z.boolean(),
	question: z.string().optional(),
	category: z.string().optional(),
	action: z.string().optional(),
	reason: z.string().optional(),
	actionOk: z.boolean().optional(),
	citationOk: z.boolean().optional(),
	factsOk: z.boolean().optional(),
	forbiddenOk: z.boolean().optional(),
	rewriteOk: z.boolean().optional(),
});
type ReportRow = z.infer<typeof ReportRowSchema>;

const CHECKS = [
	["actionOk", "action"],
	["citationOk", "citation"],
	["factsOk", "facts"],
	["forbiddenOk", "forbidden"],
	["rewriteOk", "rewrite"],
] as const;

const pair = (s: { medianMs: number; p90Ms: number } | null | undefined) =>
	s ? { medianMs: Math.round(s.medianMs), p90Ms: Math.round(s.p90Ms) } : null;

/** Só o que a comparação usa do relatório; aplicar de novo na saída devolve o mesmo (dá para guardar em cache). */
export const parseReport = (report: unknown) => {
	const parsed = ReportSchema.safeParse(report);
	const data = parsed.success ? parsed.data : {};
	const rows = (data.rows ?? []).flatMap((r) => {
		const row = ReportRowSchema.safeParse(r);
		return row.success ? [row.data] : [];
	});
	return { ...data, rows };
};

/** Rodada com grafo e sem `fusion` é anterior à calibração (sem limite de inserções). */
const calibrationOf = (
	retrievalMode: string | null,
	fusion: ComparedRun["fusion"],
): ComparedRun["graphCalibration"] =>
	retrievalMode === "vetor"
		? "sem grafo"
		: fusion
			? fusion.maxInserts === null
				? "antes da calibração"
				: "calibrado"
			: retrievalMode === "vetor+grafo"
				? "antes da calibração"
				: null;

const runOf = (
	row: EvaluationRow,
	report: ReturnType<typeof parseReport>,
): ComparedRun => {
	const summary = row.summary as EvaluationSummary;
	const fusion = summary.fusion ?? report.fusion ?? null;
	const retrievalMode =
		// O grafo e o campo entraram no eval no mesmo commit: relatório sem o campo é só vetor
		report.retrievalMode ?? (report.rows.length > 0 ? "vetor" : null);
	const total = summary.sets.find((s) => s.name === "total") ?? summary.sets[0];
	const ids = [...new Set(report.rows.map((r) => r.id))].sort();
	return {
		id: row.id,
		createdAt: row.createdAt,
		name: row.promptVersion,
		chatModel: row.chatModel,
		embedModel: row.embedModel,
		topK: row.topK,
		retrievalMode,
		ensembleMembers: report.ensemble?.members ?? null,
		fusion,
		graphCalibration: calibrationOf(retrievalMode, fusion),
		totals: {
			pass: total.pass,
			action: total.action,
			citation: total.citation,
			retrieval: total.retrieval,
		},
		latency: {
			total: pair(report.latency?.total ?? summary.latency),
			generation: pair(report.latency?.generation),
		},
		categories: summary.categories,
		// Sem relatório não há ids: o total do summary conta as perguntas e o conjunto fica desconhecido
		questionCount: ids.length > 0 ? ids.length : total.pass.total,
		questionSet:
			ids.length > 0
				? createHash("sha1").update(ids.join(",")).digest("hex").slice(0, 8)
				: null,
		reportAvailable: report.rows.length > 0,
	};
};

const resultOf = (r: ReportRow) => ({
	pass: r.pass,
	action: r.action ?? null,
	failure: r.pass
		? null
		: {
				reason: r.reason ?? null,
				checks: CHECKS.filter(([k]) => r[k] === false).map(([, name]) => name),
			},
});

/** Monta runs e questions; rodadas na ordem recebida, perguntas que diferem primeiro. */
export function buildComparison(
	inputs: { row: EvaluationRow; report: unknown }[],
): Comparison {
	const parsed = inputs.map(({ row, report }) => ({
		row,
		report: parseReport(report),
	}));
	// Ordem da primeira aparição, para o desempate seguir o gabarito
	const ids: string[] = [];
	const byRun = parsed.map(({ report }) => {
		const map = new Map<string, ReportRow>();
		for (const r of report.rows) {
			if (!map.has(r.id) && !ids.includes(r.id)) ids.push(r.id);
			map.set(r.id, r);
		}
		return map;
	});
	const questions = ids.map((id) => {
		const rows = byRun.map((m) => m.get(id) ?? null);
		const first = rows.find((r) => r !== null);
		const passes = new Set(rows.flatMap((r) => (r ? [r.pass] : [])));
		return {
			id,
			question: first?.question ?? null,
			category: first?.category ?? null,
			results: rows.map((r) => (r ? resultOf(r) : null)),
			differs: passes.size > 1,
		};
	});
	const runs = parsed.map(({ row, report }) => runOf(row, report));
	return {
		runs,
		// Conjunto desconhecido (sem relatório) não prova que a prova foi a mesma
		sameQuestionSet:
			runs[0]?.questionSet != null &&
			runs.every((x) => x.questionSet === runs[0].questionSet),
		// sort é estável: dentro de cada grupo fica a ordem do gabarito
		questions: questions.sort((a, b) => Number(b.differs) - Number(a.differs)),
	};
}

const MODEL_NAMES: [RegExp, string][] = [
	[/^claude-(\w+)-(\d+)-(\d+)$/, "Claude $1 $2.$3"],
	[/^gemini-([\d.]+)-(.+)$/, "Gemini $1 $2"],
	[/^nemotron-(\d+)-(\w+).*$/, "Nemotron $1 $2"],
];
const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** Nome legível do modelo: sem temperatura (`@0`) nem fornecedor (`nvidia/`); ensemble vira "Ensemble (N modelos)". */
export function modelLabel(chatModel: string): string {
	if (chatModel.startsWith("ensemble:"))
		return `Ensemble (${chatModel.slice(9).split(" + ").length} modelos)`;
	const id = chatModel.replace(/@.*$/, "").replace(/^[^/]+\//, "");
	for (const [re, out] of MODEL_NAMES)
		if (re.test(id)) return titleCase(id.replace(re, out));
	return id;
}

const MODE_LABEL = {
	"sem grafo": "vetor",
	"antes da calibração": "vetor + grafo",
	calibrado: "vetor + grafo calibrado",
} as const;

/** Uma linha do seletor: `Claude Sonnet 5.5 · v14 · vetor + grafo calibrado · 53/55`. Relatório null = rodada sem relatório. */
export function optionOf(row: EvaluationRow, report: unknown): CompareOption {
	const run = runOf(row, parseReport(report));
	const version = /v\d+/.exec(run.name)?.[0] ?? run.name;
	const model = modelLabel(run.chatModel);
	const { ok, total } = run.totals.pass;
	const mode = run.graphCalibration && MODE_LABEL[run.graphCalibration];
	return {
		id: run.id,
		createdAt: run.createdAt,
		label: [model, version, mode, `${ok}/${total}`].filter(Boolean).join(" · "),
		model,
		promptVersion: version,
		retrievalMode: run.retrievalMode,
		graphCalibration: run.graphCalibration,
		pass: run.totals.pass,
		questionCount: run.questionCount,
		questionSet: run.questionSet,
	};
}
