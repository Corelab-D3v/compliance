import type { ActiveModels } from "@/infra/ai/model-settings.js";
import type { Chunk } from "@/infra/corpus/parse.js";
import type { CorpusSnapshot } from "@/infra/corpus/source.js";
import type { ClientFile } from "@/modules/extractions/schemas/index.js";
import type { RecalledMemory } from "@/modules/memory/schemas/index.js";
import type {
	Answer,
	HandoffKind,
	OnStep,
	Quote,
	Turn,
} from "@/modules/questions/schemas/index.js";

export type AnswerWithReason = Answer & {
	/** Por que a resposta saiu assim (log e avaliação; não vai para a pessoa). */
	reason: string;
	referenceDate: string;
};

export type AskInput = {
	question: string;
	referenceDate?: string;
	/** Últimas trocas da conversa (da API). Vazio: a pergunta é tratada sozinha. */
	history?: Turn[];
	/** Mensagem que a pessoa citou (já conferida): contexto principal da reescrita, nunca fonte. */
	quoted?: Quote;
	/** O que foi lido dos arquivos que a pessoa enviou (da API): DADO dela, nunca fonte. */
	files?: ClientFile[];
	/**
	 * Só para quem está logado e consentiu: busca memórias de outras conversas com o vetor da
	 * pergunta (o mesmo da busca no corpus). Com ela o pedido nunca passa pelo cache de respostas.
	 */
	memory?: { recall(vector: number[]): Promise<RecalledMemory[]> };
	/** Modelos deste pedido (o cache tira o retrato antes de montar a chave); padrão: os ativos agora. */
	models?: ActiveModels;
};

/** Configuração que respondeu (log, gravação e resposta). */
export type AskConfig = {
	ensemble: boolean;
	graphRag: boolean;
	/** Modelo único ou `ensemble:<membros>`; null sem IA. */
	model: string | null;
};

export type AskResult = AnswerWithReason & {
	/** Pergunta completa usada na busca e na resposta; null quando foi a original. */
	standaloneQuestion: string | null;
	/** Só em abster_e_encaminhar: o motivo, decidido no código (vai só para a gravação, não para a pessoa). */
	handoffKind?: HandoffKind;
	/** Veio do cache de respostas validadas (só log; não vai para a pessoa nem para a API). */
	cached?: true;
	config: AskConfig;
};

export interface IQuestionsService {
	/** `onStep` recebe as etapas enquanto acontecem (stream); sem ele, nada muda. */
	ask(input: AskInput, onStep?: OnStep): Promise<AskResult>;
	/** Indexa esta versão do corpus (se ainda não estiver) e passa a responder com ela. */
	reindex(corpus: {
		chunks: Chunk[];
		hash: string;
	}): Promise<{ created: boolean; chunks: number; collection: string }>;
	/** Busca o corpus na fila de reindexação, logo antes de indexar (a fonte devolve o estado atual). */
	reindexFrom(source: () => Promise<CorpusSnapshot>): Promise<{
		created: boolean;
		chunks: number;
		collection: string;
		origin: CorpusSnapshot["origin"];
	}>;
	isIngested(): boolean;
	/** Modelos que um pedido que começa agora usaria (configuração do painel ou envs). */
	activeModels(): ActiveModels;
	readonly model: string | null;
	/** Coleção ativa (versionada pelo hash do corpus e do modelo de embedding); null antes de indexar. */
	readonly collection: string | null;
}
