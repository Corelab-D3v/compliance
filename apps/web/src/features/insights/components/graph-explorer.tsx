"use client";

import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { Icon } from "@/components/ui/icon";
import { InfoPopover } from "@/components/ui/info-popover";
import { cn } from "@/lib/cn";
import {
  conceptLabel,
  docLabel,
  groupBg,
  groupFill,
  groupStroke,
} from "../lib/labels";
import { itemAction, traceAction } from "../services/insights.action";
import type { ItemDetail, PlacedGraph, PlacedNode, Trace } from "../types";
import { FusionView } from "./fusion-view";

const EXAMPLES = [
  "Quanto custa pedir um resgate?",
  "Qual o aporte mínimo hoje?",
  "Se a FAQ e o regulamento discordarem, qual vale?",
  "Qual a idade mínima para investir?",
];

const KIND: Record<PlacedNode["tipo"], string> = {
  documento: "Documento",
  versao: "Versão",
  item: "Item",
  conceito: "Conceito",
};

const ymd = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const ease = (t: number) => 1 - (1 - t) ** 3;

type View = { x: number; y: number; w: number; h: number };
type Mode = "grafo" | "texto";
type Layout = "ligacoes" | "sentido";

const LAYOUTS: [Layout, string][] = [
  ["ligacoes", "Como o grafo liga"],
  ["sentido", "Como o vetor aproxima"],
];

// Tempo do deslize dos nós entre os dois modos (transform 700ms)
const MOVE_MS = 700;

function reducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function useSize<T extends Element>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function fitBox(
  pts: { x: number; y: number }[],
  full: View,
  pad = 70,
  minW = 340,
): View {
  if (!pts.length) return full;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  let x0 = Math.min(...xs) - pad;
  let x1 = Math.max(...xs) + pad;
  let y0 = Math.min(...ys) - pad;
  let y1 = Math.max(...ys) + pad;
  const aspect = full.w / full.h;
  let w = Math.max(x1 - x0, minW);
  let h = Math.max(y1 - y0, minW / aspect);
  if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  w = Math.min(w, full.w * 1.05);
  h = Math.min(h, full.h * 1.05);
  x0 = cx - w / 2;
  y0 = cy - h / 2;
  x1 = x0 + w;
  y1 = y0 + h;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function GraphExplorer({ graph }: { graph: PlacedGraph }) {
  const router = useRouter();
  const { edges } = graph;
  const [layout, setLayout] = useState<Layout>("ligacoes");
  const sentido = layout === "sentido";
  const [showEdges, setShowEdges] = useState(true);
  // As linhas não deslizam com os nós: somem durante a troca de modo
  const [moving, setMoving] = useState(false);
  const moveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(moveTimer.current), []);
  const nodes = useMemo(
    () =>
      sentido
        ? graph.nodes.map((n) =>
            n.sx != null && n.sy != null ? { ...n, x: n.sx, y: n.sy } : n,
          )
        : graph.nodes,
    [graph.nodes, sentido],
  );
  const shown = (i: number) => !sentido || nodes[i].sx != null;
  const full = useMemo<View>(
    () => ({ x: 0, y: 0, w: graph.width, h: graph.height }),
    [graph.width, graph.height],
  );

  const [dating, startDating] = useTransition();
  const [tracing, startTracing] = useTransition();
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [focusDoc, setFocusDoc] = useState<string | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [phase, setPhase] = useState(0);
  const [mode, setMode] = useState<Mode>("grafo");
  const [question, setQuestion] = useState("");
  const [entered, setEntered] = useState(false);
  const [settled, setSettled] = useState(false);
  const [touched, setTouched] = useState(false);
  const [view, setView] = useState<View>(full);
  const viewRef = useRef(view);
  viewRef.current = view;
  const raf = useRef(0);
  const [svgRef, svg] = useSize<SVGSVGElement>();
  const sectionRef = useRef<HTMLDivElement>(null);

  const animateTo = useCallback((to: View, ms = 560) => {
    cancelAnimationFrame(raf.current);
    if (reducedMotion()) {
      setView(to);
      return;
    }
    const from = viewRef.current;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const k = ease(t);
      setView({
        x: from.x + (to.x - from.x) * k,
        y: from.y + (to.y - from.y) * k,
        w: from.w + (to.w - from.w) * k,
        h: from.h + (to.h - from.h) * k,
      });
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    const t = setTimeout(() => setSettled(true), 1300);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(t);
    };
  }, []);

  const narrow = svg.w > 0 && svg.w < 640;
  const home = useMemo<View>(() => {
    if (!narrow) return full;
    const w = full.w * 0.62;
    const h = full.h * 0.62;
    return { x: (full.w - w) / 2, y: (full.h - h) / 2, w, h };
  }, [narrow, full]);
  const homeRef = useRef(home);
  useEffect(() => {
    if (homeRef.current !== home && selected == null && !trace) setView(home);
    homeRef.current = home;
  }, [home, selected, trace]);

  const byId = useMemo(() => new Map(nodes.map((n, i) => [n.id, i])), [nodes]);
  const neighbors = useMemo(() => {
    const m = nodes.map(() => new Set<number>());
    for (const e of edges) {
      m[e.a].add(e.b);
      m[e.b].add(e.a);
    }
    return m;
  }, [nodes, edges]);

  const similar = useMemo(() => {
    const pts = graph.nodes.flatMap((n, i) =>
      n.sx != null && n.sy != null ? [{ i, x: n.sx, y: n.sy }] : [],
    );
    return graph.nodes.map((n) => {
      if (n.sx == null || n.sy == null) return new Set<number>();
      const x = n.sx;
      const y = n.sy;
      return new Set(
        pts
          .filter((p) => {
            const o = graph.nodes[p.i];
            return o !== n && !(o.doc === n.doc && o.item === n.item);
          })
          .map((p) => ({ i: p.i, d: Math.hypot(p.x - x, p.y - y) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 6)
          .map((p) => p.i),
      );
    });
  }, [graph.nodes]);
  // No modo do vetor, tocar num ponto acende os mais parecidos e, com as ligações à vista, os vizinhos no grafo
  const vectorLinks = useMemo(
    () =>
      similar.map((s, i) =>
        showEdges
          ? new Set([
              ...s,
              ...[...neighbors[i]].filter((j) => graph.nodes[j].sx != null),
            ])
          : s,
      ),
    [similar, neighbors, showEdges, graph.nodes],
  );
  const links = sentido ? vectorLinks : neighbors;

  // biome-ignore lint/correctness/useExhaustiveDependencies: shown depende só de nodes e sentido
  const hulls = useMemo(
    () =>
      graph.docs.map((d) => {
        const ms = [
          ...nodes.filter((n, i) => n.doc === d.id && shown(i)),
          ...(sentido
            ? graph.vectorOnly
                .filter((p) => p.doc === d.id)
                .map((p) => ({ ...p, r: 3 }))
            : []),
        ];
        const cx = ms.reduce((s, n) => s + n.x, 0) / (ms.length || 1);
        const cy = ms.reduce((s, n) => s + n.y, 0) / (ms.length || 1);
        const r = Math.max(
          ...ms.map((n) => Math.hypot(n.x - cx, n.y - cy) + n.r),
          20,
        );
        return { id: d.id, group: d.group, cx, cy, r: r + 16 };
      }),
    [graph.docs, nodes, sentido, graph.vectorOnly],
  );

  const center = useMemo(() => {
    const cx = graph.width / 2;
    const cy = graph.height / 2;
    const max = Math.hypot(cx, cy);
    return nodes.map((n) => Math.hypot(n.x - cx, n.y - cy) / max);
  }, [nodes, graph.width, graph.height]);

  const t = useMemo(() => {
    if (!trace) return null;
    const idx = (ids: string[]) =>
      ids.flatMap((id) => {
        const i = byId.get(id);
        return i == null ? [] : [i];
      });
    const k = trace.fused.length;
    const fused = new Map<number, number>();
    for (const f of trace.fused) {
      const i = byId.get(f.id);
      if (i != null) fused.set(i, f.rank);
    }
    const text = new Map<number, number>();
    trace.vector.slice(0, k).forEach((h, r) => {
      const i = byId.get(h.id);
      if (i != null) text.set(i, r + 1);
    });
    const mentions = new Set([
      ...idx(trace.mentions.concepts),
      ...idx(trace.mentions.documents),
    ]);
    const graphHits = new Set(idx(trace.graph.map((h) => h.id)));
    const onlyGraph = new Set([...fused.keys()].filter((i) => !text.has(i)));
    const dropped = [...text.keys()].filter((i) => !fused.has(i));
    return { fused, text, mentions, graphHits, onlyGraph, dropped };
  }, [trace, byId]);

  const ranks = useMemo(() => {
    if (!t || phase < 3) return new Map<number, number>();
    return mode === "grafo" ? t.fused : t.text;
  }, [t, phase, mode]);

  // shortcut: hoje todo trecho do vetor também é nó do grafo; o anel cobre o caso de não ser
  const vectorHits = useMemo(() => {
    if (!trace || phase < 3) return new Set<string>();
    const ids =
      mode === "grafo"
        ? trace.fused.map((f) => f.id)
        : trace.vector.slice(0, trace.fused.length).map((h) => h.id);
    return new Set(ids.filter((id) => !byId.has(id)));
  }, [trace, phase, mode, byId]);

  const active = hover ?? selected;
  const lit = useMemo(() => {
    if (active != null) return new Set([active, ...links[active]]);
    if (t && phase > 0) {
      const s = new Set<number>(mode === "grafo" ? t.mentions : []);
      if (phase >= 2)
        for (const i of mode === "grafo" ? t.graphHits : t.text.keys())
          s.add(i);
      if (phase >= 3) for (const i of ranks.keys()) s.add(i);
      return s;
    }
    if (focusDoc)
      return new Set(nodes.flatMap((n, i) => (n.doc === focusDoc ? [i] : [])));
    return null;
  }, [active, links, t, phase, mode, ranks, focusDoc, nodes]);

  const scale = svg.w ? svg.w / view.w : 0.8;
  const px = (v: number) => v / scale;
  const radius = (n: PlacedNode) => n.r * scale ** -0.6;

  // biome-ignore lint/correctness/useExhaustiveDependencies: enquadra só quando o caminho fecha ou o modo muda
  useEffect(() => {
    if (!t) return;
    const pts = [...(lit ?? [])].map((i) => nodes[i]);
    if (phase >= 3) animateTo(fitBox(pts, full, narrow ? 150 : 80, 420), 700);
  }, [phase, mode]);

  function clearAll() {
    setSelected(null);
    setTrace(null);
    setTraceError(null);
    setPhase(0);
    setFocusDoc(null);
    animateTo(home);
  }

  function ask(q: string) {
    setQuestion(q);
    setSelected(null);
    setFocusDoc(null);
    setTraceError(null);
    setPhase(0);
    setMode("grafo");
    startTracing(async () => {
      const r = await traceAction(q, graph.date);
      if (!r.ok) {
        setTrace(null);
        setTraceError(r.message);
        return;
      }
      setTrace(r.data);
      if (reducedMotion()) {
        setPhase(3);
        return;
      }
      setPhase(1);
      setTimeout(() => setPhase((p) => (p >= 1 ? 2 : p)), 550);
      setTimeout(() => setPhase((p) => (p >= 2 ? 3 : p)), 1150);
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: lê a pergunta vinda do chat uma vez só
  useEffect(() => {
    const q = sessionStorage.getItem("lina:trace");
    if (!q) return;
    sessionStorage.removeItem("lina:trace");
    sectionRef.current?.scrollIntoView({ block: "start" });
    ask(q);
  }, []);

  function switchLayout(next: Layout) {
    if (next === layout) return;
    setTouched(true);
    setFocusDoc(null);
    setLayout(next);
    clearTimeout(moveTimer.current);
    if (!reducedMotion()) {
      setMoving(true);
      moveTimer.current = setTimeout(() => setMoving(false), MOVE_MS);
    }
    const moved = graph.nodes.map((n) =>
      next === "sentido" && n.sx != null && n.sy != null
        ? { ...n, x: n.sx, y: n.sy }
        : n,
    );
    if (
      selected != null &&
      (next === "ligacoes" || moved[selected].sx != null)
    ) {
      const set = next === "sentido" ? vectorLinks : neighbors;
      animateTo(
        fitBox(
          [selected, ...set[selected]].map((k) => moved[k]),
          full,
          narrow ? 130 : 70,
          360,
        ),
        700,
      );
      return;
    }
    setSelected(null);
    if (t && phase >= 3) {
      const ids = [...ranks.keys()];
      animateTo(
        fitBox(
          ids.map((k) => moved[k]),
          full,
          narrow ? 150 : 80,
          420,
        ),
        700,
      );
      return;
    }
    animateTo(home, 700);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (question.trim().length >= 3) ask(question);
  }

  function pick(i: number | null) {
    setTouched(true);
    if (i == null || selected === i) {
      setSelected(null);
      animateTo(t && phase >= 3 ? viewRef.current : home);
      return;
    }
    setSelected(i);
    const pts = [i, ...links[i]].map((k) => nodes[k]);
    animateTo(fitBox(pts, full, narrow ? 130 : 70, 360));
  }

  const zoomBy = useCallback(
    (f: number, cx?: number, cy?: number) => {
      const v = viewRef.current;
      const w = Math.min(Math.max(v.w * f, full.w * 0.22), full.w * 1.2);
      const h = (w * full.h) / full.w;
      const ax = cx ?? v.x + v.w / 2;
      const ay = cy ?? v.y + v.h / 2;
      const rx = (ax - v.x) / v.w;
      const ry = (ay - v.y) / v.h;
      return { x: ax - rx * w, y: ay - ry * h, w, h };
    },
    [full],
  );

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setTouched(true);
      cancelAnimationFrame(raf.current);
      const b = el.getBoundingClientRect();
      const v = viewRef.current;
      const cx = v.x + ((e.clientX - b.left) / b.width) * v.w;
      const cy = v.y + ((e.clientY - b.top) / b.height) * v.h;
      setView(zoomBy(e.deltaY > 0 ? 1.12 : 1 / 1.12, cx, cy));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [svgRef, zoomBy]);

  const drag = useRef<{
    x: number;
    y: number;
    v: View;
    moved: boolean;
    id: number;
  } | null>(null);
  const suppressClick = useRef(false);

  function onPointerDown(e: ReactPointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    cancelAnimationFrame(raf.current);
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      v: viewRef.current,
      moved: false,
      id: e.pointerId,
    };
  }
  function onPointerMove(e: ReactPointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) {
      d.moved = true;
      setTouched(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const k = d.v.w / (svg.w || 1);
    setView({ ...d.v, x: d.v.x - dx * k, y: d.v.y - dy * k });
  }
  function onPointerUp(e: ReactPointerEvent<SVGSVGElement>) {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      suppressClick.current = true;
      e.currentTarget.releasePointerCapture(e.pointerId);
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: px e radius dependem só de scale
  const labels = useMemo(() => {
    type C = { i: number; p: number; text: string; rank?: number };
    const cands: C[] = [];
    nodes.forEach((n, i) => {
      if (!shown(i)) return;
      const on = lit?.has(i) ?? true;
      const rank = ranks.get(i);
      if (rank != null) cands.push({ i, p: 0, text: n.label, rank });
      else if (i === active) cands.push({ i, p: 1, text: n.label });
      else if (!on) return;
      else if (n.tipo === "documento") cands.push({ i, p: 2, text: n.label });
      else if (n.tipo === "conceito" && (lit || scale > 0.62))
        cands.push({ i, p: lit ? 2 : 4, text: n.label });
      else if (active != null && n.tipo !== "item")
        cands.push({ i, p: 3, text: n.label });
      else if (sentido && lit && n.tipo === "item" && n.vigente)
        cands.push({ i, p: 3, text: n.label });
      else if (
        n.tipo === "item" &&
        (sentido ? n.vigente && scale > 1.1 : scale > 1.6)
      )
        cands.push({ i, p: 5, text: n.item ?? "" });
    });
    cands.sort((a, b) => a.p - b.p);
    const boxes: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const out: (C & { y: number; size: number })[] = [];
    for (const c of cands) {
      const n = nodes[c.i];
      const size = px(
        n.tipo === "documento" ? 12.5 : n.tipo === "conceito" ? 11 : 11.5,
      );
      const text = c.rank != null ? `S${c.rank} · ${c.text}` : c.text;
      const w = text.length * size * 0.56;
      const h = size * 1.25;
      const r = radius(n);
      const tries = [r + size * 1.15, -r - size * 0.45];
      for (const dy of tries) {
        const b = {
          x0: n.x - w / 2,
          x1: n.x + w / 2,
          y0: n.y + dy - h * 0.8,
          y1: n.y + dy + h * 0.2,
        };
        if (
          c.p > 0 &&
          boxes.some(
            (o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0,
          )
        )
          continue;
        boxes.push(b);
        out.push({ ...c, y: dy, size });
        break;
      }
    }
    return out;
  }, [nodes, lit, ranks, active, scale, sentido]);

  const anything = selected != null || trace != null || focusDoc != null;

  return (
    <div ref={sectionRef}>
      <form
        onSubmit={onSubmit}
        className="flex h-14 items-center gap-2 rounded-full border border-border-strong bg-surface pr-2 pl-5 transition-[border-color,box-shadow] focus-within:border-teal focus-within:shadow-[0_0_0_3px_var(--teal-soft)]"
      >
        <Icon name="search" size={18} className="shrink-0 text-ink-faint" />
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          placeholder="Faça uma pergunta e veja quais itens ela junta"
          aria-label="Pergunta"
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-faint"
        />
        <button
          type="submit"
          disabled={tracing || question.trim().length < 3}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-teal px-4 font-medium text-[14px] text-on-accent transition-opacity disabled:opacity-50"
        >
          {tracing ? (
            <>
              <span className="size-3.5 animate-spin rounded-full border-2 border-on-accent/40 border-t-on-accent" />
              Buscando
            </>
          ) : (
            <>
              Ver o caminho
              <Icon name="arrowRight" size={16} className="max-sm:hidden" />
            </>
          )}
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {EXAMPLES.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => ask(q)}
            disabled={tracing}
            className={cn(
              "rounded-full border px-3 py-1.5 text-[13px] transition-colors disabled:opacity-60",
              trace?.question === q
                ? "border-ink text-ink"
                : "border-border text-ink-soft hover:border-border-strong hover:text-ink",
            )}
          >
            {q}
          </button>
        ))}
      </div>

      <div className="mt-6 overflow-hidden rounded-[14px] border border-border bg-surface lg:grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 border-border border-b px-4 py-3">
            <div className="-my-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1 [scrollbar-width:none]">
              {graph.docs.map((d) => {
                const on = focusDoc === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setTrace(null);
                      setPhase(0);
                      setSelected(null);
                      setFocusDoc(on ? null : d.id);
                      const h = hulls.find((x) => x.id === d.id);
                      animateTo(
                        on || !h
                          ? home
                          : fitBox(
                              [
                                { x: h.cx - h.r, y: h.cy - h.r },
                                { x: h.cx + h.r, y: h.cy + h.r },
                              ],
                              full,
                              30,
                              320,
                            ),
                      );
                    }}
                    className={cn(
                      "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[12.5px] transition-colors",
                      on
                        ? "border-ink bg-inverse text-on-inverse"
                        : "border-border text-ink-soft hover:border-border-strong hover:text-ink",
                    )}
                  >
                    <span
                      className={cn("size-2 rounded-full", groupBg(d.group))}
                    />
                    {d.label}
                  </button>
                );
              })}
            </div>
            {anything ? (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12.5px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
              >
                <Icon name="close" size={13} />
                Limpar
              </button>
            ) : null}
          </div>

          <div className="border-border border-b px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
              {graph.hasMap ? (
                <div
                  role="radiogroup"
                  aria-label="Como arrumar os pontos"
                  className="flex rounded-full border border-border bg-surface-2 p-0.5 text-[12.5px] max-sm:w-full"
                >
                  {LAYOUTS.map(([l, label]) => (
                    // biome-ignore lint/a11y/useSemanticElements: botões em grupo de rádio
                    <button
                      key={l}
                      type="button"
                      role="radio"
                      aria-checked={layout === l}
                      onClick={() => switchLayout(l)}
                      className={cn(
                        "h-7 whitespace-nowrap rounded-full px-3 transition-colors max-sm:flex-1 max-sm:px-2 pointer-coarse:h-9",
                        layout === l
                          ? "bg-inverse text-on-inverse"
                          : "text-ink-soft hover:text-ink",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="flex items-center gap-4 max-sm:w-full max-sm:justify-between">
                <button
                  type="button"
                  role="switch"
                  aria-checked={showEdges}
                  onClick={() => {
                    setTouched(true);
                    setShowEdges((v) => !v);
                  }}
                  className="inline-flex h-7 items-center gap-2 rounded-full text-[12.5px] text-ink-soft transition-colors hover:text-ink pointer-coarse:h-9"
                >
                  <span
                    className={cn(
                      "relative h-4.5 w-8 shrink-0 rounded-full transition-colors duration-200",
                      showEdges ? "bg-teal" : "bg-border-strong",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 left-0.5 size-3.5 rounded-full bg-surface shadow-sm transition-transform duration-200 ease-[var(--ease-out)]",
                        showEdges && "translate-x-3.5",
                      )}
                    />
                  </span>
                  Mostrar ligações
                </button>
                <InfoPopover
                  label="o que é isso?"
                  title="Grafo e banco vetorial"
                  className="shrink-0"
                >
                  <p>
                    <strong className="font-medium text-ink">Grafo:</strong>{" "}
                    liga os itens por regras tiradas do próprio texto. Um item
                    trata de um assunto, cita outro, altera a versão anterior ou
                    prevalece sobre outro documento.
                  </p>
                  <p className="mt-2">
                    <strong className="font-medium text-ink">
                      Banco vetorial:
                    </strong>{" "}
                    guarda cada trecho como um vetor de números que resume o
                    sentido. A busca pega os trechos com vetor mais perto do da
                    pergunta.
                  </p>
                  <p className="mt-2">
                    No modo do vetor, o mapa achata esses vetores em 2D e as
                    linhas são só as ligações entre trechos (citações e
                    alterações): assuntos, versões e documentos não têm vetor.
                  </p>
                </InfoPopover>
              </div>
            </div>
            <div className="mt-2.5">
              {/* As duas legendas ocupam a mesma célula: a altura é a da maior e nada pula ao trocar */}
              <div className="min-w-0 flex-1">
                <div className="grid text-[12.5px] text-ink-soft leading-snug">
                  <p
                    aria-hidden={sentido}
                    className={cn(
                      "col-start-1 row-start-1",
                      sentido && "invisible",
                    )}
                  >
                    <strong className="font-medium text-ink">
                      Posição e linhas:
                    </strong>{" "}
                    ligações do grafo (trata de, cita, altera, prevalece).
                  </p>
                  {graph.hasMap ? (
                    <div
                      aria-hidden={!sentido}
                      className={cn(
                        "col-start-1 row-start-1",
                        !sentido && "invisible",
                      )}
                    >
                      <p>
                        <strong className="font-medium text-ink">
                          Posição:
                        </strong>{" "}
                        semelhança do texto pelos vetores (projeção aproximada
                        em 2D: pontos perto têm sentido parecido; longe não quer
                        dizer diferente).{" "}
                        <strong className="font-medium text-ink">
                          Linhas:
                        </strong>{" "}
                        ligações do grafo.
                      </p>
                    </div>
                  ) : null}
                </div>
                {graph.hasMap ? (
                  <p className="mt-1 text-[12px] text-ink-faint tabular-nums">
                    {`${graph.vectorTotal} trechos no banco vetorial · ${graph.vectorTotal - graph.vectorOnly.length} também no grafo`}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <div
            className={cn(
              "relative overflow-hidden bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px] transition-opacity duration-300",
              dating && "opacity-50",
            )}
          >
            <svg
              ref={svgRef}
              viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
              className={cn(
                "block aspect-[1000/640] w-full touch-pan-y select-none max-sm:aspect-[4/5]",
                drag.current?.moved ? "cursor-grabbing" : "cursor-grab",
              )}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={
                sentido
                  ? "Mapa do banco vetorial: trechos arrumados pela semelhança do texto"
                  : "Grafo da base oficial: documentos, versões, itens e assuntos"
              }
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                drag.current = null;
              }}
              onClick={(e) => {
                if (suppressClick.current) return;
                if (e.target === e.currentTarget) pick(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") pick(null);
              }}
            >
              <g>
                {edges.map((e, k) => {
                  const a = nodes[e.a];
                  const b = nodes[e.b];
                  const touchesActive =
                    active != null && (e.a === active || e.b === active);
                  const on =
                    lit?.has(e.a) &&
                    lit.has(e.b) &&
                    (active == null || touchesActive || ranks.size > 0);
                  const subject = e.tipo === "TRATA_DE";
                  const visible =
                    entered && showEdges && !moving && shown(e.a) && shown(e.b);
                  const opacity = !visible
                    ? 0
                    : lit == null
                      ? subject
                        ? 0.55
                        : 0.9
                      : on
                        ? 0.9
                        : 0.08;
                  return (
                    <line
                      // biome-ignore lint/suspicious/noArrayIndexKey: arestas fixas da coleção
                      key={k}
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      className={cn(
                        "transition-opacity duration-300",
                        e.tipo === "ALTERA" || e.tipo === "PREVALECE_SOBRE"
                          ? "stroke-orange"
                          : on
                            ? "stroke-ink-soft"
                            : "stroke-graph-edge",
                      )}
                      style={{
                        transitionDuration: moving ? "0ms" : undefined,
                        transitionDelay: !settled
                          ? `${450 + center[e.a] * 500}ms`
                          : t && !moving
                            ? "550ms"
                            : "0ms",
                      }}
                      strokeWidth={px(on ? 1.3 : subject ? 0.6 : 0.9)}
                      strokeDasharray={
                        e.tipo === "CITA" ? `${px(3)} ${px(3)}` : undefined
                      }
                      opacity={opacity}
                    />
                  );
                })}
              </g>

              {graph.vectorOnly.length ? (
                <g
                  aria-hidden={!sentido}
                  style={{ pointerEvents: sentido ? undefined : "none" }}
                >
                  {graph.vectorOnly.map((p) => {
                    const hit = vectorHits.has(p.id);
                    const on =
                      hit ||
                      (focusDoc != null &&
                        active == null &&
                        p.doc === focusDoc);
                    const dim = lit != null && !on;
                    const r = 2.6 * scale ** -0.6;
                    return (
                      <g
                        key={p.id}
                        style={{
                          transform: `translate(${p.x}px, ${p.y}px)`,
                          opacity:
                            !entered || !sentido
                              ? 0
                              : hit
                                ? 1
                                : dim
                                  ? 0.1
                                  : 0.5,
                        }}
                        className="transition-opacity duration-500 ease-[var(--ease-out)]"
                      >
                        <title>{`Só no banco vetorial: ${p.title}`}</title>
                        <circle r={r + px(5)} className="fill-transparent" />
                        {hit ? (
                          <circle
                            r={r + px(4)}
                            className="fill-none stroke-ink"
                            strokeWidth={px(1.6)}
                          />
                        ) : null}
                        <circle
                          r={r}
                          className={
                            p.group < 0 ? "fill-ink-faint" : groupFill(p.group)
                          }
                        />
                      </g>
                    );
                  })}
                </g>
              ) : null}

              <g>
                {nodes.map((n, i) => {
                  const dim = lit != null && !lit.has(i);
                  const rank = ranks.get(i);
                  const isSel = selected === i;
                  const mention =
                    t?.mentions.has(i) && phase >= 1 && mode === "grafo";
                  const only =
                    mode === "grafo" && t?.onlyGraph.has(i) && rank != null;
                  const r = radius(n);
                  return (
                    // biome-ignore lint/a11y/useSemanticElements: nó de SVG não pode ser <button>
                    <g
                      key={n.id}
                      role="button"
                      tabIndex={n.tipo === "item" && rank == null ? -1 : 0}
                      aria-label={`${KIND[n.tipo]}: ${n.label}`}
                      aria-pressed={isSel}
                      style={{
                        transform: `translate(${n.x}px, ${n.y}px)`,
                        transition: settled
                          ? "transform 700ms var(--ease-out)"
                          : undefined,
                        pointerEvents: shown(i) ? undefined : "none",
                      }}
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!suppressClick.current) pick(i);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(i);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      <g
                        className="origin-center transition-[opacity,transform] duration-500 ease-[var(--ease-out)] [transform-box:fill-box]"
                        style={{
                          opacity:
                            !entered || !shown(i)
                              ? 0
                              : dim
                                ? 0.13
                                : n.vigente
                                  ? 1
                                  : 0.4,
                          transform: entered ? "scale(1)" : "scale(0.3)",
                          transitionDelay: settled
                            ? "0ms"
                            : `${center[i] * 520}ms`,
                        }}
                      >
                        <circle r={r + px(9)} className="fill-transparent" />
                        {mention ? (
                          <circle
                            r={r + px(7)}
                            className="animate-pulse fill-teal-soft"
                          />
                        ) : null}
                        {rank != null || isSel ? (
                          <circle
                            r={r + px(4)}
                            className={cn(
                              "fill-none",
                              only ? "stroke-teal" : "stroke-ink",
                            )}
                            strokeWidth={px(only ? 2.2 : 1.6)}
                          />
                        ) : null}
                        {n.tipo === "documento" ? (
                          <circle
                            r={r}
                            className={cn(groupFill(n.group), "stroke-surface")}
                            strokeWidth={px(3)}
                          />
                        ) : n.tipo === "versao" ? (
                          <circle
                            r={r}
                            className={cn("fill-surface", groupStroke(n.group))}
                            strokeWidth={px(2.2)}
                            strokeDasharray={
                              n.vigente ? undefined : `${px(2)} ${px(2)}`
                            }
                          />
                        ) : n.tipo === "conceito" ? (
                          <circle
                            r={r}
                            className={cn(
                              "fill-surface",
                              mention ? "stroke-teal" : "stroke-graph-concept",
                            )}
                            strokeWidth={px(mention ? 2.2 : 1.6)}
                          />
                        ) : (
                          <circle r={r} className={groupFill(n.group)} />
                        )}
                      </g>
                    </g>
                  );
                })}
              </g>

              <g className="pointer-events-none">
                {labels.map((l) => {
                  const n = nodes[l.i];
                  const only =
                    mode === "grafo" && l.rank != null && t?.onlyGraph.has(l.i);
                  return (
                    <text
                      key={`${layout}${n.id}`}
                      x={n.x}
                      y={n.y + l.y}
                      textAnchor="middle"
                      fontSize={l.size}
                      strokeWidth={px(4)}
                      className={cn(
                        "animate-[fade-in_300ms_var(--ease-out)] stroke-surface [paint-order:stroke]",
                        n.tipo === "documento"
                          ? "fill-ink font-semibold"
                          : n.tipo === "conceito"
                            ? "fill-ink-soft"
                            : "fill-ink font-medium",
                        !n.vigente && "opacity-60",
                      )}
                    >
                      {l.rank != null ? (
                        <tspan
                          className={cn(
                            "font-bold",
                            only ? "fill-teal" : "fill-ink",
                          )}
                        >
                          S{l.rank}
                          {" · "}
                        </tspan>
                      ) : null}
                      {l.text}
                    </text>
                  );
                })}
              </g>
            </svg>

            {!touched && !trace ? (
              <p className="pointer-events-none absolute top-3 left-3 rounded-full bg-surface/90 px-3 py-1 text-[12px] text-ink-faint backdrop-blur max-sm:hidden">
                Arraste para mover · Ctrl + roda para aproximar
              </p>
            ) : null}

            {t ? (
              <div
                role="radiogroup"
                aria-label="Comparar a busca"
                className="absolute top-3 right-3 flex rounded-full border border-border bg-surface/95 p-0.5 text-[12.5px] shadow-[var(--shadow-card)] backdrop-blur"
              >
                {(
                  [
                    ["grafo", "Com o grafo"],
                    ["texto", "Só o texto"],
                  ] as const
                ).map(([m, label]) => (
                  // biome-ignore lint/a11y/useSemanticElements: botões em grupo de rádio
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    onClick={() => {
                      setSelected(null);
                      setMode(m);
                    }}
                    className={cn(
                      "h-7 rounded-full px-3 transition-colors",
                      mode === m
                        ? "bg-inverse text-on-inverse"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}

            <label className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-border bg-surface/90 py-1 pr-1 pl-3 text-[12.5px] text-ink-faint shadow-[var(--shadow-card)] backdrop-blur">
              Valendo em
              <input
                type="date"
                defaultValue={graph.date}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  startDating(() =>
                    router.replace(`?data=${v}`, { scroll: false }),
                  );
                }}
                className="h-7 rounded-full bg-surface-2 px-2.5 text-[13px] text-ink"
              />
            </label>

            <div className="absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-[10px] border border-border bg-surface/95 shadow-[var(--shadow-card)] backdrop-blur">
              {(
                [
                  ["plus", "Aproximar", () => animateTo(zoomBy(1 / 1.4), 260)],
                  ["minus", "Afastar", () => animateTo(zoomBy(1.4), 260)],
                  ["refresh", "Ver tudo", () => animateTo(home)],
                ] as const
              ).map(([icon, label, fn]) => (
                <button
                  key={icon}
                  type="button"
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    setTouched(true);
                    fn();
                  }}
                  className="grid size-8 place-items-center text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink [&+&]:border-border [&+&]:border-t"
                >
                  <Icon name={icon} size={15} />
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside className="border-border max-lg:border-t lg:border-l">
          <Panel
            sentido={sentido}
            graph={graph}
            selected={selected}
            neighbors={neighbors}
            onPick={pick}
            trace={phase >= 3 ? trace : null}
            mode={mode}
            ranks={ranks}
            onlyGraph={t?.onlyGraph}
          />
        </aside>
      </div>

      <TraceView
        trace={trace}
        error={traceError}
        loading={tracing}
        phase={phase}
        nodes={nodes}
        byId={byId}
        onlyGraph={t?.onlyGraph}
        dropped={t?.dropped ?? []}
        onPick={(i) => {
          sectionRef.current?.scrollIntoView({ behavior: "smooth" });
          pick(i);
        }}
      />
    </div>
  );
}

function Legend() {
  const rows = [
    {
      mark: (
        <span className="size-3.5 rounded-full border-2 border-surface bg-graph-1 shadow-[0_0_0_1px_var(--border-strong)]" />
      ),
      t: "Documento",
      d: "Regulamento, FAQ, tabela de taxas…",
    },
    {
      mark: (
        <span className="size-2.5 rounded-full border-2 border-graph-1 bg-surface" />
      ),
      t: "Versão",
      d: "Cada versão publicada do documento",
    },
    {
      mark: <span className="size-2 rounded-full bg-graph-1" />,
      t: "Item",
      d: "Um trecho numerado, como o 7.2",
    },
    {
      mark: (
        <span className="size-3 rounded-full border-[1.5px] border-graph-concept bg-surface" />
      ),
      t: "Conceito",
      d: "Assunto que liga itens de documentos diferentes",
    },
  ];
  const lines = [
    { cls: "border-ink-faint", t: "trata do assunto / faz parte" },
    { cls: "border-ink-faint border-dashed", t: "um item cita outro" },
    { cls: "border-orange", t: "altera a versão anterior ou prevalece sobre" },
  ];
  return (
    <div className="space-y-5">
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.t} className="flex items-start gap-3">
            <span className="grid size-5 shrink-0 place-items-center">
              {r.mark}
            </span>
            <span className="text-[13px] leading-snug">
              <span className="block font-medium text-ink">{r.t}</span>
              <span className="text-ink-faint">{r.d}</span>
            </span>
          </li>
        ))}
      </ul>
      <ul className="space-y-2 border-border border-t pt-4">
        {lines.map((l) => (
          <li
            key={l.t}
            className="flex items-center gap-3 text-[12.5px] text-ink-soft"
          >
            <span className={cn("w-5 border-t-[1.5px]", l.cls)} />
            {l.t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NodeLink({
  n,
  onClick,
  lead,
  tag,
}: {
  n: PlacedNode;
  onClick: () => void;
  lead?: ReactNode;
  tag?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-[8px] px-2 py-1.5 text-left transition-colors hover:bg-surface-2"
    >
      {lead ?? (
        <span
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full",
            n.tipo === "conceito"
              ? "border border-graph-concept"
              : groupBg(n.group),
            !n.vigente && "opacity-40",
          )}
        />
      )}
      <span className="min-w-0 text-[13px] leading-snug">
        <span className={cn("block text-ink", !n.vigente && "text-ink-faint")}>
          {n.label}
        </span>
        {n.tipo === "item" ? (
          <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-ink-faint">
            {docLabel(n.doc ?? "", "")} v{n.version}
            {n.vigente ? "" : " · fora de vigência"}
            {tag}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function Panel({
  sentido,
  graph,
  selected,
  neighbors,
  onPick,
  trace,
  mode,
  ranks,
  onlyGraph,
}: {
  graph: PlacedGraph;
  selected: number | null;
  neighbors: Set<number>[];
  sentido: boolean;
  onPick: (i: number) => void;
  trace: Trace | null;
  mode: Mode;
  ranks: Map<number, number>;
  onlyGraph?: Set<number>;
}) {
  const n = selected != null ? graph.nodes[selected] : null;
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, start] = useTransition();
  const byId = useMemo(
    () => new Map(graph.nodes.map((x, i) => [x.id, i])),
    [graph.nodes],
  );

  useEffect(() => {
    setDetail(null);
    setError(null);
    if (n?.tipo !== "item") return;
    start(async () => {
      const r = await itemAction(n.id, graph.date);
      if (r.ok) setDetail(r.data);
      else setError(r.message);
    });
  }, [n, graph.date]);

  const link = (
    i: number | undefined,
    extra?: { lead?: ReactNode; tag?: ReactNode },
  ) =>
    i == null ? null : (
      <NodeLink
        key={graph.nodes[i].id}
        n={graph.nodes[i]}
        onClick={() => onPick(i)}
        {...extra}
      />
    );

  if (!n && trace) {
    const list = [...ranks.entries()].sort((a, b) => a[1] - b[1]);
    const extra = onlyGraph?.size ?? 0;
    return (
      <div
        key={`trace-${mode}`}
        className="animate-[fade-in_250ms_var(--ease-out)] p-5"
      >
        <p className="text-[12px] text-ink-faint">
          {mode === "grafo" ? "Com o grafo" : "Só pela semelhança do texto"}
        </p>
        <p className="mt-1 font-semibold text-[15px] text-ink leading-snug">
          Trechos que vão para a resposta
        </p>
        <p className="mt-1 mb-4 text-[13px] text-ink-soft leading-relaxed">
          {mode === "grafo"
            ? extra
              ? `${extra} ${extra === 1 ? "trecho só entrou" : "trechos só entraram"} por causa do grafo, marcados em azul.`
              : "Aqui o grafo confirmou o que a semelhança do texto já achava."
            : "Assim seria sem o grafo. Troque para “Com o grafo” e compare."}
        </p>
        <div className="-mx-2 space-y-0.5">
          {list.map(([i, rank]) =>
            link(i, {
              lead: (
                <span
                  className={cn(
                    "mt-px grid h-5 min-w-7 shrink-0 place-items-center rounded-[6px] font-semibold text-[11px] tabular-nums",
                    mode === "grafo" && onlyGraph?.has(i)
                      ? "bg-teal text-on-accent"
                      : "bg-inverse text-on-inverse",
                  )}
                >
                  S{rank}
                </span>
              ),
            }),
          )}
        </div>
      </div>
    );
  }

  if (!n && sentido)
    return (
      <div className="p-5">
        <p className="font-semibold text-[15px] text-ink">
          Como o vetor aproxima
        </p>
        <p className="mt-1 text-[13px] text-ink-soft leading-relaxed">
          Cada ponto é um trecho dos documentos. Quanto mais perto, mais
          parecido é o que eles dizem. É assim que a busca por semelhança
          enxerga a base: sem saber de citações, versões ou assuntos.
        </p>
        <p className="mt-3 text-[13px] text-ink-soft leading-relaxed">
          Toque num ponto para acender os 6 trechos mais parecidos e, com as
          ligações à vista, os que ele liga no grafo. Numa pergunta, os trechos
          que só o grafo achou costumam ficar longe dos outros: a semelhança
          sozinha não chegaria neles.
        </p>
      </div>
    );

  if (!n)
    return (
      <div className="p-5">
        <p className="font-semibold text-[15px] text-ink">Como ler o grafo</p>
        <p className="mt-1 mb-5 text-[13px] text-ink-soft leading-relaxed">
          Toque num ponto para ver o que ele é e com quem se liga. Pontos
          apagados não valem na data escolhida.
        </p>
        <Legend />
      </div>
    );

  const near = [...neighbors[selected ?? 0]].map((i) => graph.nodes[i]);
  const items = near.filter((x) => x.tipo === "item");
  const concepts = near.filter((x) => x.tipo === "conceito");

  return (
    <div
      key={n.id}
      className="flex max-h-[640px] animate-[fade-in_250ms_var(--ease-out)] flex-col"
    >
      <div className="border-border border-b p-5">
        <p className="flex items-center gap-2 text-[12px] text-ink-faint">
          <span
            className={cn(
              "size-2 rounded-full",
              n.tipo === "conceito"
                ? "border border-graph-concept"
                : groupBg(n.group),
            )}
          />
          {KIND[n.tipo]}
          {n.tipo === "item"
            ? ` · ${docLabel(n.doc ?? "", "")} v${n.version}`
            : ""}
        </p>
        <h3 className="mt-1.5 font-semibold text-[17px] text-ink leading-snug">
          {n.label}
        </h3>
        {n.validFrom ? (
          <p
            className={cn(
              "mt-1 text-[12.5px]",
              n.vigente ? "text-success" : "text-ink-faint",
            )}
          >
            {n.vigente ? "Vale" : "Não vale"} na data escolhida · desde{" "}
            {ymd(n.validFrom)}
            {n.validTo ? ` até ${ymd(n.validTo)}` : ""}
          </p>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
        {n.tipo === "item" ? (
          loading ? (
            <div className="space-y-2" aria-busy="true">
              {["a", "b", "c", "d"].map((k) => (
                <div
                  key={k}
                  className="h-3 animate-pulse rounded bg-surface-3 last:w-2/3"
                />
              ))}
            </div>
          ) : error ? (
            <p className="text-[13px] text-danger">{error}</p>
          ) : detail ? (
            <>
              <p className="animate-[fade-in_250ms_var(--ease-out)] whitespace-pre-line text-[13.5px] text-ink-soft leading-relaxed">
                {detail.texto}
              </p>
              {detail.cita.length ? (
                <Group title="Cita">
                  {detail.cita.map((c) => link(byId.get(c.id)))}
                </Group>
              ) : null}
              {detail.citadoPor.length ? (
                <Group title="Citado por">
                  {detail.citadoPor.map((c) => link(byId.get(c.id)))}
                </Group>
              ) : null}
            </>
          ) : null
        ) : null}
        {concepts.length && n.tipo !== "conceito" ? (
          <Group title="Assuntos">
            <div className="flex flex-wrap gap-1.5 px-2">
              {concepts.map((c) => {
                const i = byId.get(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => i != null && onPick(i)}
                    className="rounded-full border border-border px-2.5 py-1 text-[12.5px] text-ink-soft transition-colors hover:border-border-strong hover:text-ink"
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </Group>
        ) : null}
        {items.length && n.tipo !== "item" ? (
          <Group
            title={
              n.tipo === "conceito"
                ? `${items.length} itens tratam de ${conceptLabel(n.id)}`
                : `${items.length} itens`
            }
          >
            {items
              .toSorted(
                (a, b) =>
                  Number(b.vigente) - Number(a.vigente) ||
                  a.label.localeCompare(b.label, "pt-BR", { numeric: true }),
              )
              .map((x) => link(byId.get(x.id)))}
          </Group>
        ) : null}
        {n.tipo === "documento" ? (
          <Group title="Versões">
            {near
              .filter((x) => x.tipo === "versao")
              .map((x) => link(byId.get(x.id)))}
          </Group>
        ) : null}
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 px-2 font-medium text-[12px] text-ink-faint">
        {title}
      </p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function Step({
  n,
  title,
  hint,
  children,
  strong,
  shown,
}: {
  n: number;
  title: string;
  hint: string;
  children: ReactNode;
  strong?: boolean;
  shown: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-[14px] border bg-surface p-4 transition-[opacity,transform] duration-400 ease-[var(--ease-out)]",
        strong ? "border-ink" : "border-border",
        shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
      )}
    >
      <p className="flex items-center gap-2 text-[12px] text-ink-faint tabular-nums">
        <span className="grid size-5 place-items-center rounded-full bg-surface-3 font-medium text-[11px] text-ink-soft">
          {n}
        </span>
        {hint}
      </p>
      <p className="mt-2 font-semibold text-[15px] text-ink">{title}</p>
      {shown ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}

function TraceView({
  trace,
  error,
  loading,
  phase,
  nodes,
  byId,
  onlyGraph,
  dropped,
  onPick,
}: {
  trace: Trace | null;
  error: string | null;
  loading: boolean;
  phase: number;
  nodes: PlacedNode[];
  byId: Map<string, number>;
  onlyGraph?: Set<number>;
  dropped: number[];
  onPick: (i: number) => void;
}) {
  if (error)
    return (
      <p className="mt-6 rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[14px] text-ink-soft">
        {error}
      </p>
    );
  if (loading)
    return (
      <div className="mt-6 grid gap-3 lg:grid-cols-2" aria-busy="true">
        {["a", "b", "c"].map((k, i) => (
          <div
            key={k}
            className="h-56 animate-pulse rounded-[14px] border border-border bg-surface-2/60 last:lg:col-span-2"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </div>
    );
  if (!trace) return null;

  const m = trace.mentions;
  const chips = [
    ...m.concepts.map((c) => ({
      k: `c-${c}`,
      t: conceptLabel(c),
      kind: "assunto",
    })),
    ...m.documents.map((d) => ({
      k: `d-${d}`,
      t: docLabel(d, d),
      kind: "documento",
    })),
    ...m.items.map((x) => ({
      k: `i-${x.numero}-${x.documento ?? ""}`,
      t: `item ${x.numero}${x.documento ? ` · ${docLabel(x.documento, x.documento)}` : ""}`,
      kind: "item",
    })),
    ...m.dates.map((d) => ({ k: `t-${d}`, t: ymd(d), kind: "data" })),
  ];
  const extra = onlyGraph?.size ?? 0;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-[17px] text-ink">
          O caminho de “{trace.question}”
        </p>
        <p className="text-[13px] text-ink-faint">
          Regras válidas em {ymd(trace.referenceDate)} · {trace.fused.length}{" "}
          trechos vão para a resposta
          {extra
            ? `, ${extra} ${extra === 1 ? "achado" : "achados"} só pelo grafo`
            : ""}
        </p>
      </div>
      <div className="mt-4">
        <Step
          n={1}
          hint="Lê a pergunta"
          title="O que ela reconheceu"
          shown={phase >= 1}
        >
          {chips.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {chips.map((c, i) => (
                <li
                  key={c.k}
                  className="animate-[fade-in_300ms_var(--ease-out)_both] rounded-full bg-surface-2 px-2.5 py-1 text-[12.5px] text-ink"
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  {c.t}
                  <span className="ml-1 text-ink-faint">{c.kind}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-ink-soft leading-relaxed">
              Nada que o grafo conheça. A busca segue só pela semelhança do
              texto. Sem regra, a Lina encaminha à equipe.
            </p>
          )}
        </Step>
      </div>
      <FusionView
        trace={trace}
        phase={phase}
        nodes={nodes}
        byId={byId}
        dropped={dropped}
        onPick={onPick}
      />
    </div>
  );
}
