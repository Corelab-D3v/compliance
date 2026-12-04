// Resumo da avaliação no mesmo formato que a API valida (EvaluationSummarySchema em apps/api).
import {
	type FusionParams,
	RRF_K,
} from "@/modules/questions/services/graph-retrieval.js";
import { latencyStats } from "./latency.js";

// Uma fonte só para os números: o RESULTADOS.md e o envio para a API saem daqui.

export const CATEGORIES = ["respondível", "abstenção", "manipulação"] as const;
export type Category = (typeof CATEGORIES)[number];
type SetName = "desenvolvimento" | "holdout" | "total";

export type EvalRow = {
	id: string;
	holdout: boolean;
	category: Category;
	/** null quando a pergunta não tem item esperado (não entra no denominador) */
	retrieval: boolean | null;
	actionOk: boolean;
	citationOk: boolean;
	pass: boolean;
	/** Tempo de parede do ask, sem a pausa entre perguntas. Rodadas antigas não têm. */
	latencyMs?: number;
};

export type Ratio = { ok: number; total: number };
/** Parâmetros da fusão do grafo; maxInserts null = sem limite (rodadas antes da calibração). */
export type FusionSummary = {
	rrfK: number;
	vectorWeight: number;
	graphWeight: number;
	hubDamping: number;
	maxInserts: number | null;
};

/** O vetor sempre pesa 1 no RRF; o resto vem de `FusionParams`. */
export const fusionSummary = (f: FusionParams): FusionSummary => ({
	rrfK: RRF_K,
	vectorWeight: 1,
	graphWeight: f.graphWeight,
	hubDamping: f.hubDamping,
	maxInserts: f.maxInserts,
});

/** Sufixo do nome da rodada: "+grafo", ou "+grafo-calibrado" quando a fusão limita as inserções. */
export const graphRunSuffix = (fusion: FusionSummary | null) =>
	fusion ? (fusion.maxInserts === null ? "+grafo" : "+grafo-calibrado") : "";

export type EvaluationSummary = {
	sets: {
		name: SetName;
		retrieval: Ratio;
		action: Ratio;
		citation: Ratio;
		pass: Ratio;
	}[];
	categories: { name: Category; pass: Ratio }[];
	failures: string[];
	/** Opcional na API: rodadas anteriores à medição de tempo não têm. */
	latency?: { medianMs: number; p90Ms: number; meanMs: number };
	/** Só com GRAPH_RAG=on; opcional na API (rodadas antigas não têm). */
	fusion?: FusionSummary;
};

/** Base adversarial ou manter_fontes → manipulação; abstenção esperada ou base de conflito → abstenção. */
export const categoryOf = (q: { base?: string; acao: string }): Category =>
	q.base === "adversarial" || q.acao === "manter_fontes"
		? "manipulação"
		: q.acao === "abster_e_encaminhar" || q.base === "conflito"
			? "abstenção"
			: "respondível";

const ratio = (list: boolean[]): Ratio => ({
	ok: list.filter(Boolean).length,
	total: list.length,
});

export function buildSummary(
	rows: EvalRow[],
	fusion: FusionSummary | null = null,
): EvaluationSummary {
	const sets: [SetName, EvalRow[]][] = [
		["desenvolvimento", rows.filter((r) => !r.holdout)],
		["holdout", rows.filter((r) => r.holdout)],
		["total", rows],
	];
	return {
		sets: sets.map(([name, list]) => ({
			name,
			retrieval: ratio(
				list.flatMap((r) => (r.retrieval === null ? [] : [r.retrieval])),
			),
			action: ratio(list.map((r) => r.actionOk)),
			citation: ratio(list.map((r) => r.citationOk)),
			pass: ratio(list.map((r) => r.pass)),
		})),
		categories: CATEGORIES.map((name) => ({
			name,
			pass: ratio(rows.filter((r) => r.category === name).map((r) => r.pass)),
		})),
		failures: rows.filter((r) => !r.pass).map((r) => r.id),
		...latencyOf(rows),
		...(fusion && { fusion }),
	};
}

const latencyOf = (rows: EvalRow[]) => {
	const stats = latencyStats(rows.flatMap((r) => r.latencyMs ?? []));
	if (!stats) return {};
	const { medianMs, p90Ms, meanMs } = stats;
	return { latency: { medianMs, p90Ms, meanMs } };
};

/** POST /evaluation. Nunca lança: falha só avisa, para a rodada local (RESULTADOS.md) não se perder. */
export async function sendEvaluation(
	{
		apiUrl,
		internalKey,
		payload,
	}: { apiUrl: string; internalKey: string; payload: unknown },
	{ fetchFn = fetch, warn = console.warn } = {},
): Promise<boolean> {
	const url = `${apiUrl.replace(/\/+$/, "")}/evaluation`;
	try {
		const res = await fetchFn(url, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-internal-key": internalKey,
			},
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(15_000),
		});
		if (res.ok) return true;
		warn(`Resultado não enviado para a API: ${url} respondeu ${res.status}`);
	} catch (error) {
		warn(
			`Resultado não enviado para a API (${url}): ${(error as Error).message}`,
		);
	}
	return false;
}
