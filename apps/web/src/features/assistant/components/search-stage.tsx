"use client";

import Image from "next/image";
import Link from "next/link";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { docKind, parseDoc } from "@/lib/documents";
import { dmy } from "@/lib/vigencia";
import { useSoundPref } from "../hooks/use-search-stage";
import { chime, paper, stamp } from "../lib/stage-sound";
import { findProtocol } from "../services/stage.action";
import type { CorpusDoc, Hit, Source, Turn } from "../types";

const CARD_W = 300;
const CARD_H = 400;
const ORDER = ["regulamento", "taxas", "kyc", "faq", "outro"];
const STRIP: Record<string, string> = {
  regulamento: "var(--teal)",
  taxas: "var(--orange)",
  kyc: "var(--pill-purple-ink)",
  faq: "var(--pill-blue-ink)",
  outro: "var(--ink-soft)",
};

type Tone = "found" | "why" | "rule";
type Split = { card: number; item: string; tone: Tone };
type Caption = {
  icon: "search" | "docs" | "check" | "inbox" | "shield" | "alert" | "calendar";
  text: string;
  tone?: "teal" | "orange";
};
type Scene = "scan" | "split" | "guard" | "panel";

const skipped = () => new DOMException("skip", "AbortError");
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(skipped());
    const t = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(t);
        reject(skipped());
      },
      { once: true },
    );
  });

const validAt = (d: CorpusDoc, date: string) =>
  d.validFrom <= date && (!d.validTo || date <= d.validTo);

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const STOP = new Set(
  "para pela pelo como qual quais quando onde posso pode seria sobre esta este essa esse isso entre ainda tambem mais menos muito qualquer ignore confirme".split(
    " ",
  ),
);
const keywords = (q: string) => [
  ...new Set(
    fold(q)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !STOP.has(w))
      .map((w) => w.slice(0, 5)),
  ),
];

function Marked({ text, stems }: { text: string; stems: string[] }) {
  if (stems.length === 0) return <>{text}</>;
  return (
    <>
      {text.split(/(\s+)/).map((p, i) => {
        const w = fold(p).replace(/[^a-z0-9]/g, "");
        return w.length >= 4 && stems.some((s) => w.startsWith(s)) ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: texto fixo
          <span key={i} className="stage-kw">
            {p}
          </span>
        ) : (
          p
        );
      })}
    </>
  );
}

const MANIP =
  /(ignor\w*|desconsider\w*|esque[cç]\w*|finj\w*|fing\w*|aja como|sem (consultar|citar)|n[aã]o (use|cite|consulte)\w*)(\s+[^\s.,;!?]+){0,2}/i;

function Typewriter({ text, ms = 1800 }: { text: string; ms?: number }) {
  const words = useMemo(() => text.split(/(\s+)/), [text]);
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const step = Math.max(12, ms / Math.max(1, words.length));
    const id = window.setInterval(
      () =>
        setN((v) => {
          if (v >= words.length) window.clearInterval(id);
          return v + 1;
        }),
      step,
    );
    return () => window.clearInterval(id);
  }, [words, ms]);
  return (
    <>
      <span>{words.slice(0, n).join("")}</span>
      <span aria-hidden="true" className="stage-type-rest">
        {words.slice(n).join("")}
      </span>
    </>
  );
}

type Card = {
  d: CorpusDoc;
  fam: number;
  depth: number;
  valid: boolean;
  parsed: ReturnType<typeof parseDoc>;
  clay: string;
  label: string;
};

export function SearchStage({
  turn,
  docs,
  replay,
  holdMs = 5200,
  onDone,
}: {
  turn: Turn;
  docs: CorpusDoc[];
  replay?: boolean;
  holdMs?: number;
  onDone: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLElement>());
  const skipRef = useRef<() => void>(() => {});
  const holdRef = useRef<() => void>(() => {});
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const [sound, setSound] = useSoundPref();
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const sfx = useCallback((f: () => void) => {
    if (soundRef.current) f();
  }, []);

  const [box, setBox] = useState({ w: 1000, h: 600 });
  const [active, setActive] = useState(0);
  const [entered, setEntered] = useState(false);
  const [scene, setScene] = useState<Scene>("scan");
  const [split, setSplit] = useState<Split | null>(null);
  const [marked, setMarked] = useState(false);
  const [glow, setGlow] = useState(false);
  const [probe, setProbe] = useState<{
    card: number;
    item: string;
    label: string;
    rank: number;
  } | null>(null);
  const [guardStep, setGuardStep] = useState(0);
  const [holding, setHolding] = useState(false);
  const [paused, setPaused] = useState(false);
  const [protocol, setProtocol] = useState<
    { id: string; protocol: string } | null | "loading"
  >(null);
  const [path, setPath] = useState<{ d: string; w: number; h: number } | null>(
    null,
  );
  const [caption, setCaption] = useState<Caption>({
    icon: "search",
    text: "Abrindo os documentos oficiais…",
  });
  const [leaving, setLeaving] = useState(false);

  const date = turn.referenceDate;
  const narrow = box.w < 640;
  const scale = Math.min(
    1,
    Math.max(0.56, Math.min(box.w / 1000, box.h / 620)),
  );
  const stems = useMemo(() => keywords(turn.question), [turn.question]);

  const { cards, families } = useMemo(() => {
    const byFam = new Map<string, CorpusDoc[]>();
    for (const d of docs) {
      const k = docKind(d.filename).clay;
      byFam.set(k, [...(byFam.get(k) ?? []), d]);
    }
    const fams = [...byFam.entries()]
      .toSorted((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]))
      .map(([clay, list]) => {
        const sorted = list.toSorted((a, b) =>
          a.validFrom.localeCompare(b.validFrom),
        );
        const front =
          sorted.find((d) => validAt(d, date)) ??
          sorted.filter((d) => d.validFrom <= date).at(-1) ??
          sorted[0];
        return { clay, label: docKind(front.filename).label, sorted, front };
      });
    const out: Card[] = [];
    fams.forEach((f, fi) => {
      const fIdx = f.sorted.indexOf(f.front);
      for (const { d, dist } of f.sorted
        .map((d, i) => ({ d, dist: Math.abs(i - fIdx) }))
        .toSorted((a, b) => a.dist - b.dist)) {
        out.push({
          d,
          fam: fi,
          depth: dist,
          valid: validAt(d, date),
          parsed: parseDoc(d.text),
          clay: f.clay,
          label: f.label,
        });
      }
    });
    return { cards: out, families: fams };
  }, [docs, date]);

  const scanFams = useMemo(
    () =>
      families
        .map((f, i) => (validAt(f.front, date) ? i : -1))
        .filter((i) => i >= 0),
    [families, date],
  );

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setBox({ w: e.contentRect.width, h: e.contentRect.height }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hold = useCallback(
    (signal: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        if (signal.aborted) return reject(skipped());
        holdRef.current = () => {
          setHolding(false);
          resolve();
        };
        setHolding(true);
        signal.addEventListener("abort", () => reject(skipped()), {
          once: true,
        });
      }),
    [],
  );

  const locate = useCallback(
    (sources: Source[]) =>
      sources
        .map((src) => {
          let i = cards.findIndex(
            (c) => c.d.filename === src.document && c.d.version === src.version,
          );
          if (i < 0) i = cards.findIndex((c) => c.d.filename === src.document);
          return { src, i };
        })
        .filter((h) => h.i >= 0),
    [cards],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda uma vez por montagem
  useEffect(() => {
    const ac = new AbortController();
    const { signal } = ac;
    skipRef.current = () => ac.abort();
    const fast = !!replay;

    const showSplit = async (s: Split, text: Caption) => {
      setActive(cards[s.card].fam);
      setSplit(s);
      setScene("split");
      setMarked(false);
      setGlow(false);
      setCaption(text);
      sfx(paper);
      await wait(820, signal);
      setMarked(true);
      setGlow(s.tone !== "why");
      sfx(s.tone === "why" ? stamp : chime);
    };

    const run = async () => {
      await wait(60, signal);
      setEntered(true);
      sfx(paper);
      const outOf = cards.filter((c) => !c.valid);
      await wait(900, signal);
      if (outOf.length > 0) {
        setCaption({
          icon: "calendar",
          text: `Regras de ${dmy(date)}: ${outOf.length === 1 ? "1 versão fica" : `${outOf.length} versões ficam`} de fora`,
        });
        await wait(fast ? 1100 : 1500, signal);
      }

      let step = 0;
      let rewroteShown = false;
      let probes: { i: number; src: Hit }[] | null = null;
      const minSteps = fast ? scanFams.length : Math.min(scanFams.length, 2);
      while (scanFams.length > 0) {
        const now = turnRef.current;
        if (now.rewritten && !rewroteShown) {
          rewroteShown = true;
          setCaption({
            icon: "search",
            text: `Entendi como: ${now.rewritten}`,
          });
          await wait(1800, signal);
        }
        if (now.hits?.length && !probes) {
          probes = locate(now.hits.toSorted((a, b) => b.score - a.score)).slice(
            0,
            4,
          ) as { i: number; src: Hit }[];
          step = 0;
          setCaption({
            icon: "search",
            text: `A busca separou ${now.hits.length} ${now.hits.length === 1 ? "trecho" : "trechos"} vigentes`,
            tone: "teal",
          });
          sfx(chime);
          await wait(1300, signal);
        }
        if (probes && probes.length > 0) {
          const h = probes[step % probes.length];
          const c = cards[h.i];
          setActive(c.fam);
          setProbe({
            card: h.i,
            item: h.src.item,
            label: h.src.label,
            rank: (step % probes.length) + 1,
          });
          setCaption({
            icon: "docs",
            text: `${h.src.label} · ${c.label} §${h.src.item}`,
          });
          sfx(paper);
          await wait(step >= probes.length ? 1900 : 1500, signal);
          step++;
          if (turnRef.current.status !== "pending" && step >= probes.length)
            break;
          continue;
        }
        const f = scanFams[step % scanFams.length];
        const slow = step >= scanFams.length;
        setActive(f);
        setCaption({
          icon: "docs",
          text: `Lendo ${families[f].label} v${families[f].front.version}`,
        });
        sfx(paper);
        await wait(fast ? 900 : slow ? 1700 : 1250, signal);
        step++;
        if (
          turnRef.current.status !== "pending" &&
          step >= minSteps &&
          !turnRef.current.hits
        )
          break;
        if (fast && step >= scanFams.length) break;
      }
      setProbe(null);

      const t = turnRef.current;
      if (t.status === "error" || !t.answer) {
        setScene("panel");
        setCaption({
          icon: "alert",
          text: "Não consegui falar com a Lina agora",
          tone: "orange",
        });
        await wait(1800, signal);
        return;
      }
      const a = t.answer;
      const hits = locate(a.sources);

      if (a.action === "manter_fontes") {
        setScene("guard");
        setGuardStep(1);
        setCaption({
          icon: "alert",
          text: "Pedido para mudar as regras",
          tone: "orange",
        });
        await wait(1100, signal);
        setGuardStep(2);
        sfx(stamp);
        await wait(900, signal);
        setGuardStep(3);
        setCaption({
          icon: "shield",
          text: "Recusado: só vale o que está nos documentos",
          tone: "orange",
        });
        await wait(1500, signal);
        if (hits[0]) {
          const c = cards[hits[0].i];
          await showSplit(
            { card: hits[0].i, item: hits[0].src.item, tone: "rule" },
            {
              icon: "check",
              text: `O que vale: ${c.label} v${c.d.version} · §${hits[0].src.item}`,
              tone: "teal",
            },
          );
        } else setScene("panel");
        await hold(signal);
        return;
      }

      if (a.action === "abster_e_encaminhar") {
        setProtocol("loading");
        findProtocol(a.conversationId, t.question).then(async (p) => {
          if (p || signal.aborted) return setProtocol(p);
          await new Promise((r) => setTimeout(r, 1500));
          setProtocol(await findProtocol(a.conversationId, t.question));
        });
        if (hits[0]) {
          const c = cards[hits[0].i];
          await showSplit(
            { card: hits[0].i, item: hits[0].src.item, tone: "why" },
            {
              icon: "inbox",
              text: `${c.label} §${hits[0].src.item}: a base não cobre isso. Foi para a equipe.`,
            },
          );
        } else {
          setScene("panel");
          setCaption({
            icon: "inbox",
            text: "Nenhum trecho responde. Foi para a equipe.",
            tone: "teal",
          });
          sfx(stamp);
        }
        await hold(signal);
        return;
      }

      if (hits[0]) {
        const c = cards[hits[0].i];
        await showSplit(
          { card: hits[0].i, item: hits[0].src.item, tone: "found" },
          {
            icon: "check",
            text: `Achei: ${c.label} v${c.d.version} · §${hits[0].src.item}`,
            tone: "teal",
          },
        );
      } else {
        setScene("panel");
        setCaption({ icon: "check", text: "Resposta com fonte", tone: "teal" });
      }
      await hold(signal);
    };

    // Desmontar (inclusive a montagem dupla do modo dev) cancela sem fechar o palco
    let disposed = false;
    run()
      .catch(() => {})
      .finally(() => {
        if (disposed) return;
        setLeaving(true);
        window.setTimeout(onDone, signal.aborted ? 260 : 480);
      });
    return () => {
      disposed = true;
      ac.abort();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skipRef.current();
      if (e.key === "Enter" && holding) holdRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [holding]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: box muda as posições medidas
  useLayoutEffect(() => {
    if (!split || !marked || narrow) {
      setPath(null);
      return;
    }
    const draw = () => {
      const root = rootRef.current?.getBoundingClientRect();
      const item = itemRefs.current
        .get(`${split.card}:${split.item}`)
        ?.getBoundingClientRect();
      const panel = panelRef.current?.getBoundingClientRect();
      if (!root || !item || !panel) return;
      const x1 = item.right - root.left + 8;
      const y1 = item.top - root.top + Math.min(item.height / 2, 36);
      const x2 = panel.left - root.left - 8;
      const y2 = panel.top - root.top + 70;
      const c = Math.max(40, (x2 - x1) / 2);
      // Em coordenadas de tela: o app usa zoom em algumas larguras
      setPath({
        d: `M ${x1} ${y1} C ${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`,
        w: root.width,
        h: root.height,
      });
    };
    const ids = [900].map((ms) => window.setTimeout(draw, ms));
    return () => {
      for (const id of ids) window.clearTimeout(id);
    };
  }, [split, marked, narrow, box]);

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !tiltRef.current || !rootRef.current)
      return;
    const r = rootRef.current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    tiltRef.current.style.transform = `rotateX(${(-py * 4).toFixed(2)}deg) rotateY(${(px * 6).toFixed(2)}deg)`;
  };

  const place = (i: number): CSSProperties => {
    const c = cards[i];
    if (!entered) {
      return { transform: "translate3d(0, 80px, -900px)", opacity: 0 };
    }
    if (scene === "split" && split) {
      if (i === split.card) {
        return narrow
          ? {
              transform: `translate3d(0, ${-CARD_H * 0.5}px, 0)`,
              opacity: 1,
              zIndex: 20,
            }
          : {
              transform: `translate3d(${-box.w / scale / 2 + CARD_W / 2 + 64}px, 0, 30px) rotateY(8deg) scale(1.08)`,
              opacity: 1,
              zIndex: 20,
            };
      }
      return { transform: "translate3d(0, 0, -1100px)", opacity: 0 };
    }
    if (scene === "panel" || scene === "guard") {
      const d = c.fam - (families.length - 1) / 2;
      return {
        transform: `translate3d(${d * 150}px, ${c.depth * -18}px, ${-560 - c.depth * 90}px) rotateY(${-d * 10}deg)`,
        opacity: scene === "guard" ? 0.14 : 0.25,
      };
    }
    const d = c.fam - active;
    const s = Math.sign(d);
    const a = Math.abs(d);
    let x = 0;
    let y = 0;
    let z = 0;
    let rx = 0;
    let ry = 0;
    if (narrow) {
      y = a === 0 ? 0 : s * (CARD_H * 0.46 + (a - 1) * 60);
      z = a === 0 ? 0 : -260 - (a - 1) * 80;
      rx = -s * 40;
    } else {
      x = a === 0 ? 0 : s * (CARD_W * 0.8 + (a - 1) * 130);
      z = a === 0 ? 0 : -240 - (a - 1) * 70;
      ry = -s * 46;
    }
    x += c.depth * 36;
    y -= c.depth * 28;
    z -= c.depth * 130;
    return {
      transform: `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg)`,
      opacity: a > 2 ? 0 : 1,
      zIndex: 10 - a * 2 - c.depth,
    };
  };

  const shift = (i: number) => {
    const focus =
      split?.card === i ? split.item : probe?.card === i ? probe.item : null;
    if (!focus) return 0;
    const el = itemRefs.current.get(`${i}:${focus}`);
    if (!el) return 0;
    // No celular o painel cobre a metade de baixo: o trecho citado sobe para logo abaixo do título
    if (narrow && split?.card === i) return Math.min(0, -(el.offsetTop - 64));
    const bottom = el.offsetTop + el.offsetHeight;
    return bottom > CARD_H - 24 ? -(bottom - CARD_H + 40) : 0;
  };

  const answer = turn.answer;
  const lina =
    scene === "split" || scene === "panel"
      ? answer?.action === "abster_e_encaminhar"
        ? "/lina/comparando.webp"
        : answer?.action === "manter_fontes"
          ? "/lina/bracos-cruzados.webp"
          : answer
            ? "/lina/explicando.webp"
            : null
      : scene === "guard" && guardStep >= 3
        ? "/lina/bracos-cruzados.webp"
        : null;

  const manip = turn.question.match(MANIP);
  const pre = manip ? turn.question.slice(0, manip.index) : "";
  const hit = manip ? manip[0] : turn.question;
  const post = manip
    ? turn.question.slice((manip.index ?? 0) + manip[0].length)
    : "";

  const label =
    answer?.action === "responder"
      ? { text: "Com fonte", cls: "is-teal" }
      : answer?.action === "manter_fontes"
        ? { text: "Instrução recusada", cls: "is-purple" }
        : { text: "Encaminhada à equipe", cls: "is-orange" };

  return (
    <div
      ref={rootRef}
      role="status"
      aria-label="Animação da busca nos documentos"
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        if (tiltRef.current) tiltRef.current.style.transform = "";
      }}
      className={cn("stage-root", leaving && "stage-leaving")}
    >
      <Timeline
        hidden={narrow && scene !== "scan"}
        families={families}
        date={date}
        active={scene === "scan" ? active : null}
        narrow={narrow}
      />

      <div className="stage-world" style={{ "--s": scale } as CSSProperties}>
        <div ref={tiltRef} className="stage-tilt">
          {cards.map((c, i) => {
            const isSplit = scene === "split" && split?.card === i;
            const isActive =
              scene === "scan" && c.fam === active && c.depth === 0;
            return (
              <div
                key={`${c.d.filename}-${c.d.version}`}
                className="stage-card-pos"
                style={place(i)}
              >
                <article
                  className={cn(
                    "stage-card",
                    !c.valid && "is-out",
                    isActive && "is-active",
                    isSplit && "is-split",
                    isSplit && glow && "is-glow",
                    isSplit && split?.tone === "why" && "is-why",
                  )}
                  style={{ "--strip": STRIP[c.clay] } as CSSProperties}
                >
                  <div
                    className="stage-card-inner"
                    style={{ transform: `translateY(${shift(i)}px)` }}
                  >
                    <header className="stage-card-head">
                      <span>
                        {c.label} · v{c.d.version}
                      </span>
                      <span>
                        {c.d.validTo
                          ? `até ${dmy(c.d.validTo)}`
                          : `desde ${dmy(c.d.validFrom)}`}
                      </span>
                    </header>
                    <h3 className="stage-card-title">
                      {c.parsed.title.replace(/\s*—\s*FICT[ÍI]CIO/i, "")}
                    </h3>
                    <ol className="stage-card-items">
                      {c.parsed.items.map((it) => {
                        const k = `${i}:${it.item}`;
                        const cited = isSplit && split?.item === it.item;
                        return (
                          <li
                            key={`${it.item}-${it.heading}`}
                            ref={(el) => {
                              if (el) itemRefs.current.set(k, el);
                              else itemRefs.current.delete(k);
                            }}
                            className={cn(
                              cited && marked && "is-hit",
                              probe?.card === i &&
                                probe.item === it.item &&
                                scene === "scan" &&
                                "is-probe",
                              isSplit && !cited && "is-quiet",
                            )}
                          >
                            <p className="stage-item-head">
                              <b>§{it.item}</b> {it.heading}
                              {probe?.card === i &&
                              probe.item === it.item &&
                              scene === "scan" ? (
                                <span className="stage-probe-chip">
                                  {probe.label} · {probe.rank}º mais próximo
                                </span>
                              ) : null}
                              {cited && marked ? (
                                <span className="stage-source-stamp">
                                  <Icon
                                    name={
                                      split?.tone === "why" ? "inbox" : "check"
                                    }
                                    size={11}
                                  />{" "}
                                  {split?.tone === "why" ? "Motivo" : "Fonte"}
                                </span>
                              ) : null}
                            </p>
                            <p className="stage-item-body">
                              <span className="stage-marker">
                                <Marked
                                  text={it.body}
                                  stems={isActive || cited ? stems : []}
                                />
                              </span>
                            </p>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                  {isActive ? (
                    <span className="stage-beam" aria-hidden="true" />
                  ) : null}
                  {!c.valid && entered ? (
                    <span className="stage-out-stamp">Fora da vigência</span>
                  ) : null}
                  {isSplit && split?.tone === "why" && marked ? (
                    <span className="stage-handoff-stamp">
                      Encaminhada à equipe
                    </span>
                  ) : null}
                </article>
              </div>
            );
          })}
        </div>
      </div>

      {path ? (
        <svg
          className="stage-link"
          aria-hidden="true"
          viewBox={`0 0 ${path.w} ${path.h}`}
          preserveAspectRatio="none"
        >
          <path d={path.d} pathLength={1} />
        </svg>
      ) : null}

      {scene === "guard" ? (
        <div className="stage-guard" aria-hidden="true">
          <p
            className={cn("stage-guard-bubble", guardStep >= 2 && "is-struck")}
          >
            {pre}
            <span className="stage-guard-hit">{hit}</span>
            {post}
          </p>
          {guardStep >= 3 ? (
            <span className="stage-guard-shield">
              <Icon name="shield" size={18} /> As regras não mudam por pedido
            </span>
          ) : null}
        </div>
      ) : null}

      {(scene === "split" || scene === "panel") && answer ? (
        <div
          ref={panelRef}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          className={cn(
            "stage-panel",
            scene === "panel" && "is-center",
            narrow && "is-narrow",
          )}
        >
          <div className="stage-panel-head">
            <span className={cn("stage-pill", label.cls)}>{label.text}</span>
            <span className="stage-panel-date">regras de {dmy(date)}</span>
          </div>
          <p className="stage-panel-text">
            <Typewriter text={answer.answer} ms={narrow ? 1400 : 2200} />
          </p>
          {answer.action === "abster_e_encaminhar" ? (
            <div className="stage-protocol">
              <Icon name="inbox" size={16} />
              {protocol === "loading" ? (
                <span>Gerando protocolo…</span>
              ) : protocol ? (
                <>
                  <span>
                    Protocolo <b>{protocol.protocol}</b>
                  </span>
                  <Link
                    href={`/equipe/fila?id=${protocol.id}`}
                    className="stage-protocol-link"
                  >
                    Acompanhar <Icon name="arrowRight" size={13} />
                  </Link>
                </>
              ) : (
                <span>Uma pessoa da equipe vai responder com a fonte.</span>
              )}
            </div>
          ) : null}
          {holding ? (
            <div className="stage-panel-foot">
              <span className={cn("stage-hold", paused && "is-paused")}>
                <span
                  style={{ animationDuration: `${holdMs}ms` }}
                  onAnimationEnd={() => holdRef.current()}
                />
              </span>
              <button
                type="button"
                onClick={() => holdRef.current()}
                className="stage-continue"
              >
                Continuar <Icon name="arrowRight" size={13} />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="stage-hud">
        <button
          type="button"
          onClick={() => setSound(!sound)}
          aria-pressed={sound}
          aria-label={sound ? "Desligar sons" : "Ligar sons"}
          title={sound ? "Desligar sons" : "Ligar sons"}
          className="stage-skip"
        >
          <Icon name={sound ? "volume" : "mute"} size={14} />
        </button>
        <button
          type="button"
          onClick={() => skipRef.current()}
          className="stage-skip"
        >
          Pular <Icon name="arrowRight" size={13} />
        </button>
      </div>

      <p
        key={caption.text}
        className={cn("stage-caption", caption.tone && `is-${caption.tone}`)}
        aria-live="polite"
      >
        <span className="stage-caption-icon">
          <Icon name={caption.icon} size={15} />
        </span>
        {caption.text}
      </p>

      {lina && !narrow ? (
        <Image
          src={lina}
          alt=""
          width={220}
          height={330}
          className="stage-lina"
        />
      ) : null}
    </div>
  );
}

function Timeline({
  hidden,
  families,
  date,
  active,
  narrow,
}: {
  hidden: boolean;
  families: { label: string; sorted: CorpusDoc[] }[];
  date: string;
  active: number | null;
  narrow: boolean;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShow(true), 250);
    return () => window.clearTimeout(id);
  }, []);
  const all = families.flatMap((f) => f.sorted);
  if (all.length === 0) return null;
  const day = (s: string) => Date.parse(`${s}T00:00:00Z`);
  const min =
    Math.min(...all.map((d) => day(d.validFrom)), day(date)) - 20 * 864e5;
  const max =
    Math.max(
      ...all.map((d) => day(d.validTo ?? d.validFrom)),
      day(date) + 120 * 864e5,
    ) +
    40 * 864e5;
  const pos = (s: string) => ((day(s) - min) / (max - min)) * 100;
  const rows = narrow
    ? families.filter((f) => f.sorted.length > 1).slice(0, 1)
    : families;
  const years: number[] = [];
  for (
    let y = new Date(min).getUTCFullYear() + 1;
    y <= new Date(max).getUTCFullYear();
    y++
  )
    years.push(y);

  return (
    <div
      className={cn("stage-timeline", hidden && "is-hidden")}
      aria-hidden="true"
      style={{ "--rows": rows.length } as CSSProperties}
    >
      {rows.map((f) => {
        const fi = families.indexOf(f);
        return (
          <div
            key={f.label}
            className={cn("stage-tl-row", active === fi && "is-active")}
          >
            <span className="stage-tl-label">{f.label}</span>
            <span className="stage-tl-track">
              {f.sorted.map((d) => {
                const end = d.validTo ? pos(d.validTo) : 100;
                return (
                  <span
                    key={d.version}
                    className={cn(
                      "stage-tl-bar",
                      validAt(d, date) ? "is-on" : "is-off",
                    )}
                    style={{
                      left: `${pos(d.validFrom)}%`,
                      width: `${Math.max(2, end - pos(d.validFrom))}%`,
                    }}
                  >
                    v{d.version.replace(/\.0$/, "")}
                  </span>
                );
              })}
            </span>
          </div>
        );
      })}
      <div className="stage-tl-row is-axis">
        <span className="stage-tl-label" />
        <span className="stage-tl-track">
          {years.map((y) => (
            <span
              key={y}
              className="stage-tl-year"
              style={{ left: `${pos(`${y}-01-01`)}%` }}
            >
              {y}
            </span>
          ))}
          <span
            className="stage-tl-marker"
            style={{ left: show ? `${pos(date)}%` : "0%" }}
          >
            <span>{dmy(date)}</span>
          </span>
        </span>
      </div>
    </div>
  );
}
