import { describe, expect, it } from "vitest";
import type { PlacedGraph, PlacedNode } from "../types";
import { placeMap } from "./vector-map";

const node = (
  id: string,
  tipo: PlacedNode["tipo"],
  extra = {},
): PlacedNode => ({
  id,
  tipo,
  label: id,
  title: id,
  group: -1,
  x: 0,
  y: 0,
  r: 4,
  vigente: true,
  ...extra,
});

const graph: PlacedGraph = {
  date: "2026-12-04",
  width: 1000,
  height: 640,
  nodes: [
    node("taxas", "documento", { group: 1, doc: "taxas" }),
    node("taxas-v1.md", "versao", { group: 1, doc: "taxas" }),
    node("a", "item", { group: 1, doc: "taxas" }),
    node("b", "item", { group: 1, doc: "taxas" }),
  ],
  edges: [{ a: 2, b: 3, tipo: "CITA" }],
  docs: [{ id: "taxas", label: "Taxas", group: 1, items: 2 }],
  hasMap: false,
  vectorOnly: [],
  vectorTotal: 0,
};

const map = {
  collection: "c",
  points: [
    { id: "a", x: 0, y: 0 },
    { id: "b", x: 1, y: 1 },
    {
      id: "z",
      x: 2,
      y: 0,
      documento: "taxas-v1.md",
      item: "2.7",
      titulo: "Custos não listados",
    },
    { id: "w", x: 1, y: 0.5 },
  ],
};

describe("mapa vetorial junto do grafo", () => {
  it("separa quem está no grafo de quem só está no banco vetorial", () => {
    const g = placeMap(graph, map);
    expect(g.hasMap).toBe(true);
    expect(g.vectorTotal).toBe(4);
    expect(g.vectorOnly.map((p) => p.id)).toEqual(["z", "w"]);
    expect(g.nodes.filter((n) => n.sx != null).map((n) => n.id)).toEqual([
      "a",
      "b",
    ]);
    // nós continuam só os do grafo: contagens de itens não mudam
    expect(g.nodes).toHaveLength(4);
  });

  it("todos os pontos dividem o mesmo quadro", () => {
    const g = placeMap(graph, map);
    const a = g.nodes[2];
    const z = g.vectorOnly[0];
    // z tem o maior x do mapa e a o menor: ficam nas bordas opostas
    expect(z.x).toBeGreaterThan(a.sx ?? Infinity);
    for (const p of [...g.vectorOnly, ...g.nodes.filter((n) => n.sx != null)]) {
      const x = "sx" in p ? (p.sx ?? 0) : p.x;
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1000);
    }
  });

  it("ponto só do vetor herda documento, cor e rótulo da versão", () => {
    const [z, w] = placeMap(graph, map).vectorOnly;
    expect(z).toMatchObject({ doc: "taxas", group: 1 });
    expect(z.title).toBe("item 2.7 · Taxas v1 · Custos não listados");
    expect(w).toMatchObject({ doc: undefined, group: -1, title: "w" });
  });

  it("sem mapa não há modo do vetor", () => {
    expect(placeMap(graph, null)).toMatchObject({
      hasMap: false,
      vectorOnly: [],
      vectorTotal: 0,
    });
    expect(placeMap(graph, { collection: "c", points: [] }).hasMap).toBe(false);
  });
});
