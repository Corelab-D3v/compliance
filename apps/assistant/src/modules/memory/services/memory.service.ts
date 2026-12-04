import type { FastifyBaseLogger } from "fastify";
import type { Embedder } from "@/infra/ai/nvidia.js";
import type { IMemoryConsent } from "@/infra/api/memory-consent.js";
import type { IMemoryRepository } from "@/modules/memory/interfaces/memory.repository.interface.js";
import type { RecalledMemory } from "@/modules/memory/schemas/index.js";
import type { AnswerAction } from "@/modules/questions/schemas/index.js";

const MAX_QUESTION = 280;
const MAX_ANSWER = 320;
/** Até quantas memórias vão ao modelo por pergunta. */
export const RECALL_K = 3;

/**
 * Mascara CPF, e-mail e telefone. Telefone só com 10 ou 11 dígitos (com DDD; +55 opcional) e fora de
 * número maior, para não comer valores ("R$ 1.000.000,00"), datas ou itens ("7.2").
 */
export function maskPii(text: string) {
	return text
		.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail]")
		.replace(
			/(?<![\d.,/])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d/]|[.,]\d)/g,
			"[CPF]",
		)
		.replace(
			/(?<![\w.,/$])(?:\+?55[\s-]?)?\(?\d{2}\)?[\s-]?9?[\s-]?\d{4}[\s-]?\d{4}(?![\w/]|[.,]\d)/g,
			"[telefone]",
		);
}

const clean = (text: string) =>
	maskPii(text)
		// Nada de tag: é texto da pessoa e volta ao modelo dentro de <memoria_do_cliente>
		.replace(/[<>]/g, "")
		.replace(/\s+/g, " ")
		.trim();
const cut = (text: string, max: number) =>
	text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/** Resumo determinístico da troca (sem modelo), mascarado e cortado. */
export const memoryText = (question: string, answer: string) =>
	`Você perguntou: ${cut(clean(question), MAX_QUESTION)}; a Lina respondeu: ${cut(clean(answer), MAX_ANSWER)}`;

export type Exchange = {
	/** O que a pessoa escreveu (nunca a reescrita). */
	question: string;
	answer: string;
	action: AnswerAction;
	reason: string;
	/** Conversa com arquivo: nada é guardado (a resposta pode falar do conteúdo dele). */
	hasFiles: boolean;
	conversationId: string;
	interactionId: string;
};

/** Só troca respondida ou encaminhada; nunca conversa social, instrução suspeita ou arquivo. */
export const shouldRemember = (e: Exchange) =>
	!e.hasFiles &&
	(e.action === "responder" || e.action === "abster_e_encaminhar") &&
	!["conversa", "suspicious_file", "ai_busy"].includes(e.reason);

/**
 * Memória entre conversas da pessoa logada, só com consentimento (API). Gravar e lembrar nunca
 * lançam: falha aqui não muda a resposta. Do texto nada vai para o log.
 */
export class MemoryService {
	private embedder: Embedder | null;
	private repo: IMemoryRepository;
	private consent: IMemoryConsent;
	private minScore: number;
	private recent: number;
	private log: FastifyBaseLogger;

	constructor({
		embedder,
		memoryRepository,
		memoryConsent,
		memoryMinScore,
		memoryRecent = 3,
		logger,
	}: {
		embedder: Embedder | null;
		memoryRepository: IMemoryRepository;
		memoryConsent: IMemoryConsent;
		memoryMinScore: number;
		memoryRecent?: number;
		logger: FastifyBaseLogger;
	}) {
		this.embedder = embedder;
		this.repo = memoryRepository;
		this.consent = memoryConsent;
		this.minScore = memoryMinScore;
		this.recent = memoryRecent;
		this.log = logger;
	}

	async remember(uid: string, e: Exchange) {
		if (!this.embedder || !shouldRemember(e)) return;
		try {
			// Na hora, sem cache: quem acabou de desligar não ganha memória nova
			if (!(await this.consent.enabled(uid, { fresh: true }))) return;
			const text = memoryText(e.question, e.answer);
			const [vector] = await this.embedder.embed([text], "passage");
			await this.repo.add(
				uid,
				{
					id: e.interactionId,
					text,
					createdAt: new Date().toISOString(),
					conversationId: e.conversationId,
				},
				vector,
			);
			// Desligou enquanto gravava (o "apagar tudo" pode ter vindo antes desta gravação): desfaz
			if (!(await this.consent.enabled(uid, { fresh: true })))
				await this.repo.deleteOne(uid, e.interactionId);
		} catch (error) {
			this.log.warn(
				{ err: (error as Error).message },
				"memória: falha ao gravar",
			);
		}
	}

	/**
	 * Quem consentiu ganha um `recall` para o service usar com o vetor que ele já calculou (sem
	 * embedding extra); sem consentimento, undefined e nada é lido.
	 */
	async recallerFor(uid: string, conversationId: string) {
		if (!(await this.consent.enabled(uid))) return undefined;
		return {
			recall: async (vector: number[]): Promise<RecalledMemory[]> => {
				try {
					const near = await this.repo.search(uid, vector, {
						k: RECALL_K,
						exceptConversationId: conversationId,
					});
					const similar = near.filter((m) => m.score >= this.minScore);
					// Pergunta curta ("posso comprar cotas?") quase nunca passa do limiar: as mais recentes entram sempre.
					// shortcut: list() lê todas as memórias do uid (sem vetor); com milhares por pessoa, indexar createdAt e usar order_by.
					const latest = (await this.repo.list(uid))
						.filter((m) => m.conversationId !== conversationId)
						.slice(0, this.recent);
					const seen = new Set(similar.map((m) => m.createdAt + m.text));
					const byRecency = latest
						.filter((m) => !seen.has(m.createdAt + m.text))
						.map((m) => ({ text: m.text, createdAt: m.createdAt, score: 0 }));
					const found = [...similar, ...byRecency].slice(0, RECALL_K);
					// Quantas vieram por semelhança e por recência (no teto) e a melhor nota mesmo abaixo do limiar (calibrar MEMORY_MIN_SCORE), nunca o texto
					const bySimilarity = Math.min(similar.length, found.length);
					this.log.info(
						{
							event: "memory_recall",
							memories: found.length,
							similar: bySimilarity,
							recent: found.length - bySimilarity,
							top: near[0]?.score,
						},
						"memory",
					);
					return found;
				} catch (error) {
					this.log.warn(
						{ err: (error as Error).message },
						"memória: falha ao buscar",
					);
					return [];
				}
			},
		};
	}

	list(uid: string) {
		return this.repo.list(uid);
	}

	async deleteAll(uid: string) {
		this.consent.forget(uid);
		return this.repo.deleteAll(uid);
	}

	async deleteOne(uid: string, id: string) {
		this.consent.forget(uid);
		return this.repo.deleteOne(uid, id);
	}
}
