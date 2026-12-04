import { z } from "zod";

// Telas de inspeção ("Como a Lina busca"): só leitura, nada aqui muda o que a Lina responde.
// `documento`, `versao` e `item` são os mesmos de `sources[]` do POST /question
// (documento = arquivo da versão, "regulamento-v2.md").

export const DateQuerySchema = z.object({
	/** Data da vigência (AAAA-MM-DD). Padrão: hoje em São Paulo. */
	date: z.iso.date().optional(),
});

export const ItemParamsSchema = z.object({ id: z.string().min(1).max(100) });

const RefSchema = z.object({
	documento: z.string(),
	versao: z.string(),
	item: z.string(),
	titulo: z.string(),
});

export const NodeSchema = z.object({
	id: z.string(),
	tipo: z.enum(["documento", "versao", "item", "conceito"]),
	rotulo: z.string(),
	documento: z.string().optional(),
	versao: z.string().optional(),
	item: z.string().optional(),
	/** Na data pedida. Documento: alguma versão vigente. Conceito: sempre. */
	vigente: z.boolean(),
	validFrom: z.iso.date().optional(),
	/** Ausente: sem fim. */
	validTo: z.iso.date().optional(),
});

export const EdgeSchema = z.object({
	de: z.string(),
	para: z.string(),
	tipo: z.enum([
		"TEM",
		"CONTEM",
		"SUBSTITUI",
		"ALTERA",
		"CITA",
		"PREVALECE_SOBRE",
		"TRATA_DE",
	]),
});

export const GraphResponseSchema = z.object({
	collection: z.string(),
	date: z.iso.date(),
	nodes: z.array(NodeSchema),
	edges: z.array(EdgeSchema),
});

export const ItemResponseSchema = NodeSchema.extend({
	texto: z.string(),
	/** Itens (ou documentos inteiros) que este item cita. */
	cita: z.array(NodeSchema),
	/** Itens que citam este. */
	citadoPor: z.array(NodeSchema),
});

export const VectorMapResponseSchema = z.object({
	collection: z.string(),
	points: z.array(
		RefSchema.extend({ id: z.string(), x: z.number(), y: z.number() }),
	),
});

export const TraceBodySchema = z.object({
	question: z.string().trim().min(3).max(500),
	referenceDate: z.iso.date().optional(),
	/** Aceito e ignorado: reescrever a continuação chamaria o modelo de chat. Mande a `rewrittenQuestion`. */
	conversationId: z.uuid().optional(),
});

const Scored = RefSchema.partial().extend({
	id: z.string(),
	score: z.number(),
});

/** O que deu pontos ao item no grafo. `de`: conceito, documento, número do item, data ou id do item de origem do salto (CITA/ALTERA); `rotulo`: o mesmo legível ("faq-v1.md#4.2"). */
const GraphReasonSchema = z.object({
	tipo: z.enum([
		"TRATA_DE",
		"DOCUMENTO",
		"ITEM",
		"DATA",
		"PREVALECE_SOBRE",
		"CITA",
		"ALTERA",
	]),
	de: z.string(),
	rotulo: z.string(),
	pontos: z.number(),
});

/** Grau = itens que citam este; `damping` = fator aplicado aos pontos (1 = nenhum). */
const GraphDetail = {
	degree: z.number(),
	damping: z.number(),
	reasons: z.array(GraphReasonSchema),
};

export const TraceResponseSchema = z.object({
	question: z.string(),
	referenceDate: z.iso.date(),
	mentions: z.object({
		concepts: z.array(z.string()),
		documents: z.array(z.string()),
		items: z.array(
			z.object({ numero: z.string(), documento: z.string().optional() }),
		),
		dates: z.array(z.iso.date()),
	}),
	/** Ranking do grafo (pontos do grafo já amortecidos, não cosseno). */
	graph: z.array(Scored.extend(GraphDetail)),
	/** Busca vetorial pura (cosseno). */
	vector: z.array(Scored),
	/** O que iria ao modelo, na ordem (rank 1 = S1). */
	fused: z.array(
		Scored.extend({
			via: z.enum(["vetor", "grafo"]),
			rank: z.number(),
			/** Quem trouxe: só o vetor, só o grafo ou os dois. */
			origin: z.enum(["vetor", "grafo", "ambos"]),
			/** Posição (1 = primeiro), cosseno e contribuição RRF na lista do vetor; null se o vetor não trouxe. */
			vector: z
				.object({ rank: z.number(), score: z.number(), rrf: z.number() })
				.nullable(),
			/** Posição, pontos, grau, amortecimento, motivos e contribuição RRF na lista do grafo; null se o grafo não trouxe. */
			graph: z
				.object({
					rank: z.number(),
					points: z.number(),
					rrf: z.number(),
					...GraphDetail,
				})
				.nullable(),
			/** Soma RRF que ordenou a fusão. */
			rrfScore: z.number(),
			/** Só o grafo trouxe e ocupou uma vaga do limite de inserções. */
			insertedByGraph: z.boolean(),
		}),
	),
	/** O que o grafo pontuou e não foi ao modelo: fora de vigência, abaixo de 25% do melhor, além do top-k do grafo, sem trecho no banco vetorial, cortado pelo limite de inserções ou pela fusão. */
	graphDropped: z.array(
		Scored.extend({
			...GraphDetail,
			reason: z.enum([
				"vigencia",
				"minimo",
				"top_k",
				"sem_trecho",
				"limite_de_insercoes",
				"fusao",
			]),
		}),
	),
	/** Parâmetros da fusão em vigor. `maxInserts` null = sem limite. */
	fusion: z.object({
		rrfK: z.number(),
		vectorWeight: z.number(),
		graphWeight: z.number(),
		hubDamping: z.number(),
		maxInserts: z.number().nullable(),
		graphRag: z.boolean(),
	}),
	/** on: o grafo participou; off: GRAPH_RAG=off, grafo não construído ou em falha. */
	mode: z.object({ graphRag: z.enum(["on", "off"]) }),
});

export type GraphNode = z.infer<typeof NodeSchema>;
export type TraceBody = z.infer<typeof TraceBodySchema>;
