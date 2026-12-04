import type { PlacedGraph, VectorMap } from "../types";
import { fileRef } from "./fusion";

/**
 * Põe os trechos do mapa vetorial (PCA 2D) no mesmo quadro do grafo.
 * Quem também é nó do grafo ganha `sx/sy`; o resto vira `vectorOnly`.
 * Limites e afastamento usam todos os pontos, para os dois grupos dividirem a escala.
 */
export function placeMap(g: PlacedGraph, map: VectorMap | null): PlacedGraph {
  const pts = map?.points ?? [];
  if (!pts.length)
    return { ...g, hasMap: false, vectorOnly: [], vectorTotal: 0 };
  const W = g.width;
  const H = g.height;
  const index = new Map(g.nodes.map((n, i) => [n.id, i]));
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
  const vectorOnly: PlacedGraph["vectorOnly"] = [];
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
    const i = index.get(p.id);
    if (i != null) {
      nodes[i].sx = Math.round(x);
      nodes[i].sy = Math.round(y);
      continue;
    }
    // O documento do trecho é o id do nó de versão no grafo ("taxas-v1.md")
    const version = p.documento != null ? index.get(p.documento) : undefined;
    const v = version != null ? nodes[version] : undefined;
    const ref =
      p.documento && p.item ? fileRef(`${p.documento}#${p.item}`) : "";
    vectorOnly.push({
      id: p.id,
      x: Math.round(x),
      y: Math.round(y),
      doc: v?.doc,
      group: v?.group ?? -1,
      title: [ref, p.titulo].filter(Boolean).join(" · ") || p.id,
    });
  }
  return { ...g, nodes, hasMap: true, vectorOnly, vectorTotal: pts.length };
}
