import { z } from "zod";

export const nodeKindSchema = z.enum([
  "documento",
  "versao",
  "item",
  "conceito",
]);

export const graphNodeSchema = z.object({
  id: z.string(),
  tipo: nodeKindSchema,
  rotulo: z.string(),
  documento: z.string().nullish(),
  versao: z.string().nullish(),
  item: z.string().nullish(),
  vigente: z.boolean(),
  validFrom: z.string().nullish(),
  validTo: z.string().nullish(),
});

export const graphSchema = z.object({
  collection: z.string(),
  date: z.string(),
  nodes: z.array(graphNodeSchema),
  edges: z.array(
    z.object({ de: z.string(), para: z.string(), tipo: z.string() }),
  ),
});

export const itemDetailSchema = graphNodeSchema.extend({
  texto: z.string(),
  cita: z.array(graphNodeSchema),
  citadoPor: z.array(graphNodeSchema),
});

const hitSchema = z.object({
  id: z.string(),
  score: z.number(),
  documento: z.string(),
  versao: z.string(),
  item: z.string(),
  titulo: z.string(),
});

// O grafo pode pontuar item sem trecho no banco vetorial: aí só o id é garantido
const refHitSchema = hitSchema.partial().required({ id: true, score: true });

export const graphReasonSchema = z.object({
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

const graphDetail = {
  degree: z.number(),
  damping: z.number(),
  reasons: z.array(graphReasonSchema),
};

export const traceSchema = z.object({
  question: z.string(),
  referenceDate: z.string(),
  mentions: z.object({
    concepts: z.array(z.string()),
    documents: z.array(z.string()),
    items: z.array(
      z.object({ numero: z.string(), documento: z.string().nullish() }),
    ),
    dates: z.array(z.string()),
  }),
  graph: z.array(refHitSchema.extend(graphDetail)),
  vector: z.array(hitSchema),
  fused: z.array(
    hitSchema.extend({
      via: z.enum(["vetor", "grafo"]),
      rank: z.number(),
      origin: z.enum(["vetor", "grafo", "ambos"]),
      vector: z
        .object({ rank: z.number(), score: z.number(), rrf: z.number() })
        .nullable(),
      graph: z
        .object({ rank: z.number(), points: z.number(), rrf: z.number() })
        .extend(graphDetail)
        .nullable(),
      rrfScore: z.number(),
      insertedByGraph: z.boolean(),
    }),
  ),
  graphDropped: z.array(
    refHitSchema.extend({
      ...graphDetail,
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
  fusion: z.object({
    rrfK: z.number(),
    vectorWeight: z.number(),
    graphWeight: z.number(),
    hubDamping: z.number(),
    maxInserts: z.number().nullable(),
    graphRag: z.boolean(),
  }),
  mode: z.object({ graphRag: z.enum(["on", "off"]) }),
});

export const vectorMapSchema = z.object({
  collection: z.string(),
  points: z.array(
    z.object({
      id: z.string(),
      x: z.number(),
      y: z.number(),
      documento: z.string().nullish(),
      versao: z.string().nullish(),
      item: z.string().nullish(),
      titulo: z.string().nullish(),
    }),
  ),
});

export type GraphNode = z.infer<typeof graphNodeSchema>;
export type VectorMap = z.infer<typeof vectorMapSchema>;
export type Graph = z.infer<typeof graphSchema>;
export type ItemDetail = z.infer<typeof itemDetailSchema>;
export type Trace = z.infer<typeof traceSchema>;
export type Hit = z.infer<typeof hitSchema>;
export type GraphReason = z.infer<typeof graphReasonSchema>;
export type FusedHit = Trace["fused"][number];
export type DroppedHit = Trace["graphDropped"][number];

export type PlacedNode = {
  id: string;
  tipo: GraphNode["tipo"];
  label: string;
  title: string;
  group: number;
  x: number;
  y: number;
  r: number;
  vigente: boolean;
  sx?: number;
  sy?: number;
  doc?: string;
  item?: string | null;
  version?: string | null;
  validFrom?: string | null;
  validTo?: string | null;
};

export type PlacedEdge = { a: number; b: number; tipo: string };

export type PlacedGraph = {
  date: string;
  width: number;
  height: number;
  nodes: PlacedNode[];
  edges: PlacedEdge[];
  docs: { id: string; label: string; group: number; items: number }[];
  hasMap: boolean;
  /** Trechos do banco vetorial que não são nós do grafo. */
  vectorOnly: PlacedPoint[];
  /** Todos os trechos do mapa vetorial (dentro e fora do grafo). */
  vectorTotal: number;
};

export type PlacedPoint = {
  id: string;
  x: number;
  y: number;
  doc?: string;
  group: number;
  title: string;
};
