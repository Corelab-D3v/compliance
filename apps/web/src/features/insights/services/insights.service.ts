import "server-only";
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from "d3-force";
import { cacheLife, cacheTag } from "next/cache";
import { apiFetch, apiGetCached } from "@/lib/api-client";
import { env } from "@/lib/env";
import { conceptLabel, docLabel, docOrder } from "../lib/labels";
import {
  type Graph,
  graphSchema,
  itemDetailSchema,
  type PlacedGraph,
  type PlacedNode,
  traceSchema,
  type VectorMap,
  vectorMapSchema,
} from "../types";

const W = 1000;
const H = 640;

export function getGraph(date?: string) {
  const q = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiGetCached(`/graph${q}`, graphSchema, {
    life: "hours",
    tags: ["graph"],
    baseUrl: env.ASSISTANT_URL,
  });
}

export async function getPlacedGraph(date?: string) {
  "use cache";
  cacheLife("hours");
  cacheTag("graph");
  const [graph, map] = await Promise.all([
    getGraph(date),
    getVectorMap().catch(() => null),
  ]);
  return placeMap(placeGraph(graph), map);
}

export function getVectorMap() {
  return apiGetCached("/vectors/map", vectorMapSchema, {
    life: "hours",
    tags: ["graph"],
    baseUrl: env.ASSISTANT_URL,
  });
}

export function placeMap(g: PlacedGraph, map: VectorMap | null): PlacedGraph {
  const index = new Map(g.nodes.map((n, i) => [n.id, i]));
  const pts = (map?.points ?? []).filter((p) => index.has(p.id));
  if (!pts.length) return { ...g, hasMap: false };
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const pad = 70;
  const bottom = 70;
  const k = Math.min(
    (W - pad * 2) / (x1 - x0 || 1),
    (H - pad - bottom) / (y1 - y0 || 1),
  );
  const ox = (W - (x1 - x0) * k) / 2;
  const oy = pad + (H - pad - bottom - (y1 - y0) * k) / 2;
  const placed: { x: number; y: number }[] = [];
  const nodes = g.nodes.map((n) => ({ ...n }));
  for (const p of pts) {
    const bx = (p.x - x0) * k + ox;
    const by = (y1 - p.y) * k + oy;
    let x = bx;
    let y = by;
    for (
      let turn = 1;
      turn < 200 && placed.some((q) => Math.hypot(q.x - x, q.y - y) < 9);
      turn++
    ) {
      x = bx + Math.cos(turn * 2.4) * 6 * Math.sqrt(turn);
      y = by + Math.sin(turn * 2.4) * 6 * Math.sqrt(turn);
    }
    placed.push({ x, y });
    const n = nodes[index.get(p.id) ?? 0];
    n.sx = Math.round(x);
    n.sy = Math.round(y);
  }
  return { ...g, nodes, hasMap: true };
}

export function getItem(id: string, date?: string) {
  const q = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiGetCached(
    `/graph/item/${encodeURIComponent(id)}${q}`,
    itemDetailSchema,
    {
      life: "hours",
      tags: ["graph"],
      baseUrl: env.ASSISTANT_URL,
    },
  );
}

export function traceQuestion(question: string, referenceDate?: string) {
  return apiFetch(
    "/retrieval/trace",
    traceSchema,
    {
      method: "POST",
      body: JSON.stringify({
        question,
        ...(referenceDate && { referenceDate }),
      }),
    },
    env.ASSISTANT_URL,
  );
}

const RADIUS = { documento: 13, versao: 6.5, item: 4.5, conceito: 5 } as const;
const CHARGE = { documento: -420, versao: -140, item: -45, conceito: -160 };

type SimNode = SimulationNodeDatum & { i: number };

export function placeGraph(g: Graph): PlacedGraph {
  const docIds = g.nodes
    .filter((n) => n.tipo === "documento")
    .map((n) => n.id)
    .sort((a, b) => docOrder(a) - docOrder(b));
  const groupOfDoc = new Map(docIds.map((id, i) => [id, i]));
  const docOfVersion = new Map<string, string>();
  for (const e of g.edges) if (e.tipo === "TEM") docOfVersion.set(e.para, e.de);

  const index = new Map(g.nodes.map((n, i) => [n.id, i]));
  const degree = new Array(g.nodes.length).fill(0);
  const edges = g.edges.flatMap((e) => {
    const a = index.get(e.de);
    const b = index.get(e.para);
    if (a == null || b == null || a === b) return [];
    degree[a]++;
    degree[b]++;
    return [{ a, b, tipo: e.tipo }];
  });

  const nodes: PlacedNode[] = g.nodes.map((n, i) => {
    const doc =
      n.tipo === "documento"
        ? n.id
        : n.tipo === "versao"
          ? docOfVersion.get(n.id)
          : n.tipo === "item" && n.documento
            ? docOfVersion.get(n.documento)
            : undefined;
    const group = doc != null ? (groupOfDoc.get(doc) ?? -1) : -1;
    const docTitle =
      g.nodes.find((d) => d.tipo === "documento" && d.id === doc)?.rotulo ?? "";
    const label =
      n.tipo === "documento"
        ? docLabel(n.id, n.rotulo)
        : n.tipo === "conceito"
          ? conceptLabel(n.id)
          : n.tipo === "versao"
            ? `${docLabel(doc ?? "", docTitle)} v${n.versao ?? ""}`
            : n.rotulo;
    const r =
      n.tipo === "conceito"
        ? RADIUS.conceito + Math.min(degree[i], 24) * 0.22
        : RADIUS[n.tipo];
    return {
      id: n.id,
      tipo: n.tipo,
      label,
      title: n.rotulo,
      group,
      x: 0,
      y: 0,
      r,
      vigente: n.vigente,
      doc,
      item: n.item,
      version: n.versao,
      validFrom: n.validFrom,
      validTo: n.validTo,
    };
  });

  const sim: SimNode[] = nodes.map((_, i) => ({ i }));
  const links = edges.map((e) => ({ source: e.a, target: e.b, tipo: e.tipo }));
  forceSimulation(sim)
    .force(
      "link",
      forceLink<SimNode, (typeof links)[number]>(links)
        .id((d) => d.i)
        .distance((l) =>
          l.tipo === "CONTEM"
            ? 26
            : l.tipo === "TEM"
              ? 34
              : l.tipo === "TRATA_DE"
                ? 110
                : 70,
        )
        .strength((l) =>
          l.tipo === "TRATA_DE"
            ? 0.02
            : l.tipo === "CITA"
              ? 0.06
              : l.tipo === "PREVALECE_SOBRE"
                ? 0.05
                : 0.9,
        ),
    )
    .force(
      "charge",
      forceManyBody<SimNode>().strength((d) => CHARGE[nodes[d.i].tipo]),
    )
    .force(
      "collide",
      forceCollide<SimNode>().radius((d) => nodes[d.i].r + 3),
    )
    .force("x", forceX<SimNode>(0).strength(0.045))
    .force("y", forceY<SimNode>(0).strength(0.07))
    .stop()
    .tick(420);

  const xs = sim.map((s) => s.x ?? 0);
  const ys = sim.map((s) => s.y ?? 0);
  const [x0, x1, y0, y1] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const pad = 48;
  const bottom = 64;
  const k = Math.min(
    (W - pad * 2) / (x1 - x0 || 1),
    (H - pad - bottom) / (y1 - y0 || 1),
  );
  const ox = (W - (x1 - x0) * k) / 2;
  const oy = pad + (H - pad - bottom - (y1 - y0) * k) / 2;
  for (const s of sim) {
    nodes[s.i].x = Math.round(((s.x ?? 0) - x0) * k + ox);
    nodes[s.i].y = Math.round(((s.y ?? 0) - y0) * k + oy);
  }

  const docs = docIds.map((id, group) => ({
    id,
    group,
    label: nodes[index.get(id) ?? 0].label,
    items: nodes.filter((n) => n.tipo === "item" && n.doc === id && n.vigente)
      .length,
  }));

  return {
    date: g.date,
    width: W,
    height: H,
    nodes,
    edges,
    docs,
    hasMap: false,
  };
}
