import type { FastifyBaseLogger } from "fastify";
import type { ChatModel, Embedder } from "@/ai/nvidia.js";
import { isoToInt } from "@/corpus/parse.js";
import type { Hit, VectorStore } from "@/store/vector-store.js";
import {
	label,
	PROMPT_VERSION,
	renderUserMessage,
	SYSTEM_PROMPT,
} from "./prompt.js";
import { type Answer, ModelReplySchema } from "./schemas.js";

export type AssistantDeps = {
	embedder: Embedder | null;
	chat: ChatModel | null;
	store: VectorStore;
	topK: number;
	log: FastifyBaseLogger;
};

export const HANDOFF =
	"Não encontrei essa regra nos documentos oficiais do cenário. Vou encaminhar sua dúvida para uma pessoa da equipe.";

// Os rótulos [S1] são só para o modelo; a pessoa vê as fontes em `sources`
const LABELS = /\s*[([]S\d+(?:\s*[,;e]\s*S\d+)*[)\]]/g;
export const stripLabels = (text: string) => text.replace(LABELS, "").trim();

const toSource = ({ chunk }: Hit) => ({
	document: chunk.document,
	version: chunk.version,
	item: chunk.item,
	excerpt: chunk.excerpt,
});

/**
 * Pergunta → trechos vigentes na data → modelo → resposta citada.
 * As garantias ficam aqui, não no prompt: sem citação válida, ou com citação de um trecho
 * que não foi recuperado, a resposta vira "vou chamar alguém". Falha de IA também.
 */
export async function answerQuestion(
	deps: AssistantDeps,
	question: string,
	referenceDate: string,
): Promise<Answer & { reason: string }> {
	const abstain = (
		reason: string,
		answer = HANDOFF,
	): Answer & { reason: string } => ({
		action: "abster_e_encaminhar",
		answer,
		sources: [],
		reason,
	});

	if (!deps.embedder || !deps.chat) return abstain("ai_disabled");

	let hits: Hit[];
	let reply: unknown;
	try {
		const [vector] = await deps.embedder.embed([question], "query");
		hits = await deps.store.search(vector, isoToInt(referenceDate), deps.topK);
		if (hits.length === 0) return abstain("no_retrieval");
		reply = await deps.chat.completeJson(
			SYSTEM_PROMPT,
			renderUserMessage(question, referenceDate, hits),
		);
	} catch (error) {
		deps.log.error({ err: error }, "assistant: AI or vector store failed");
		return abstain("ai_error");
	}

	const parsed = ModelReplySchema.safeParse(reply);
	if (!parsed.success) return abstain("invalid_model_reply");
	const { acao, citacoes } = parsed.data;
	const resposta = stripLabels(parsed.data.resposta);

	const byLabel = new Map(hits.map((hit, i) => [label(i), hit]));
	const cited = [...new Set(citacoes)];
	if (cited.some((c) => !byLabel.has(c))) return abstain("unknown_citation");
	const sources = cited.map((c) => toSource(byLabel.get(c) as Hit));

	if (acao === "abster_e_encaminhar")
		return {
			action: acao,
			answer: resposta,
			sources,
			reason: "model_abstained",
		};
	if (sources.length === 0) return abstain("answer_without_citation");
	return { action: acao, answer: resposta, sources, reason: "answered" };
}

export { PROMPT_VERSION };
