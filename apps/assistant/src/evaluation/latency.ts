// Tempo de resposta da avaliação: estatísticas e medição por pergunta, sem contar a pausa entre elas.
import type { ChatModel } from "../infra/ai/nvidia.js";

export type LatencyStats = {
	meanMs: number;
	medianMs: number;
	p90Ms: number;
	maxMs: number;
};

/** Percentil pelo posto mais próximo (sem interpolação): o valor devolvido é sempre um tempo medido. */
const percentile = (sorted: number[], p: number) =>
	sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

/** null com a lista vazia (ex.: nenhuma pergunta chegou à geração). */
export function latencyStats(ms: number[]): LatencyStats | null {
	if (ms.length === 0) return null;
	const sorted = [...ms].sort((a, b) => a - b);
	const mid = sorted.length / 2;
	return {
		meanMs: Math.round(ms.reduce((a, b) => a + b, 0) / ms.length),
		medianMs: Math.round(
			sorted.length % 2
				? sorted[Math.floor(mid)]
				: (sorted[mid - 1] + sorted[mid]) / 2,
		),
		p90Ms: Math.round(percentile(sorted, 90)),
		maxMs: Math.round(sorted[sorted.length - 1]),
	};
}

export type Timed<T, R> = { item: T; result: R; latencyMs: number };

/**
 * Roda `fn` para cada item, em série, com `pauseMs` entre eles. `latencyMs` cobre só a chamada:
 * a pausa (cota da NVIDIA por minuto) fica fora da medida.
 */
export async function runPaced<T, R>(
	items: T[],
	pauseMs: number,
	fn: (item: T) => Promise<R>,
	{
		now = () => performance.now(),
		onEach,
	}: {
		now?: () => number;
		/** Chamado ao fim de cada item, antes da pausa (ex.: imprimir o ✔/✘ na hora). */
		onEach?: (done: Timed<T, R>) => void;
	} = {},
): Promise<Timed<T, R>[]> {
	const out: Timed<T, R>[] = [];
	for (const item of items) {
		if (out.length > 0 && pauseMs > 0)
			await new Promise((r) => setTimeout(r, pauseMs));
		const start = now();
		const result = await fn(item);
		const done = { item, result, latencyMs: Math.round(now() - start) };
		out.push(done);
		onEach?.(done);
	}
	return out;
}

/**
 * Decorator da porta ChatModel: avisa `onTime` quanto cada chamada levou (com ou sem erro).
 * Por callback e não por nome: dois membros podem ter o mesmo modelo (temperaturas diferentes).
 */
export const timedChat = (
	m: ChatModel,
	onTime: (ms: number) => void,
	now = () => performance.now(),
): ChatModel => ({
	model: m.model,
	async completeJson(system, user) {
		const start = now();
		try {
			return await m.completeJson(system, user);
		} finally {
			onTime(Math.round(now() - start));
		}
	},
});

/** Tempo de cada membro do ensemble e o mais lento (índice na ordem de ENSEMBLE_MEMBERS). */
export function memberLatency(models: string[], ms: (number | undefined)[]) {
	const members = models.flatMap((model, i) =>
		ms[i] === undefined ? [] : [{ index: i, model, latencyMs: ms[i] }],
	);
	if (members.length === 0) return null;
	const slowest = members.reduce((a, b) => (b.latencyMs > a.latencyMs ? b : a));
	return { members, slowest: { index: slowest.index, model: slowest.model } };
}
