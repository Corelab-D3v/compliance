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
	/** Ranking do grafo (pontos do grafo, não cosseno). */
	graph: z.array(Scored),
	/** Busca vetorial pura (cosseno). */
	vector: z.array(Scored),
	/** O que iria ao modelo, na ordem (rank 1 = S1). */
	fused: z.array(
		Scored.extend({ via: z.enum(["vetor", "grafo"]), rank: z.number() }),
	),
	/** on: o grafo participou; off: GRAPH_RAG=off, grafo não construído ou em falha. */
	mode: z.object({ graphRag: z.enum(["on", "off"]) }),
});

export type GraphNode = z.infer<typeof NodeSchema>;
export type TraceBody = z.infer<typeof TraceBodySchema>;
