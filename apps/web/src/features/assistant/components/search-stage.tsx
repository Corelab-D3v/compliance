"use client";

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
import type { CorpusDoc, Source, Turn } from "../types";

const ORDER = ["regulamento", "taxas", "kyc", "faq", "outro"];
const STRIP: Record<string, string> = {
  regulamento: "var(--teal)",
  taxas: "var(--orange)",
  kyc: "var(--pill-purple-ink)",
  faq: "var(--pill-blue-ink)",
  outro: "var(--ink-soft)",
};

type Tone = "found" | "why" | "rule";
type Act = 1 | 2 | 3;
type Box = { card: number; item: string; label: string };
type Rect = { x: number; y: number; w: number; h: number };
type Caption = {
  icon: "search" | "docs" | "check" | "inbox" | "shield" | "alert" | "calendar";
  text: string;
  tone?: "teal" | "orange";
};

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
const STOP_WORDS = new Set(
  "para pela pelo como qual quais quando onde posso pode seria sobre esta este essa esse isso entre ainda tambem mais menos muito qualquer ignore confirme diga".split(
    " ",
  ),
);
function stemsOf(q: string) {
  const out = new Set<string>();
  for (const word of q.split(/[^\p{L}\p{N}]+/u)) {
    const f = fold(word);
    if (f.length >= 4 && !STOP_WORDS.has(f)) out.add(f.slice(0, 5));
  }
  return [...out];
}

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
  valid: boolean;
  parsed: ReturnType<typeof parseDoc>;
  clay: string;
  label: string;
};

/** Raio-X da busca: os documentos vigentes, os trechos que a busca separou e o citado pousando no chat. */
export function SearchStage({
  turn,
  docs,
  replay,
  dock,
  holdMs = 5200,
  onDone,
}: {
  turn: Turn;
  docs: CorpusDoc[];
  replay?: boolean;
  dock?: boolean;
  holdMs?: number;
  onDone: (docked?: boolean) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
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
  const [world, setWorld] = useState({ w: 1, h: 1 });
  const [ready, setReady] = useState(false);
  const [act, setAct] = useState<Act>(1);
  const [shown, setShown] = useState(false);
  const [struck, setStruck] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [drawn, setDrawn] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [focus, setFocus] = useState<{
    card: number;
    item: string;
    tone: Tone;
  } | null>(null);
  const [marked, setMarked] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [guardStep, setGuardStep] = useState(0);
  const [holding, setHolding] = useState(false);
  const [paused, setPaused] = useState(false);
  const [protocol, setProtocol] = useState<
    { id: string; protocol: string } | null | "loading"
  >(null);
  const [flight, setFlight] = useState<{
    from: Rect;
    to: Rect;
    go: boolean;
    text: string;
    head: string;
  } | null>(null);
  const [caption, setCaption] = useState<Caption>({
    icon: "search",
    text: "Abrindo a base oficial…",
  });
  const [leaving, setLeaving] = useState<"" | "fade" | "dock">("");

  const date = turn.referenceDate;
  const narrow = box.w < 720;
  const stems = useMemo(() => stemsOf(turn.question), [turn.question]);

  const cards = useMemo(() => {
    const byFam = new Map<string, CorpusDoc[]>();
    for (const d of docs) {
      const k = docKind(d.filename).clay;
      byFam.set(k, [...(byFam.get(k) ?? []), d]);
    }
    const out: Card[] = [];
    for (const [clay, list] of [...byFam.entries()].toSorted(
      (a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]),
    )) {
      for (const d of list.toSorted((a, b) =>
        a.validFrom.localeCompare(b.validFrom),
      )) {
        out.push({
          d,
          valid: validAt(d, date),
          parsed: parseDoc(d.text),
          clay,
          label: docKind(d.filename).label,
        });
      }
    }
    return out;
  }, [docs, date]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const w = worldRef.current;
    if (!root || !w) return;
    let settle = 0;
    const measure = () => {
      setBox({ w: root.clientWidth, h: root.clientHeight });
      setWorld({ w: w.offsetWidth, h: w.offsetHeight });
      window.clearTimeout(settle);
      settle = window.setTimeout(() => setReady(true), 120);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    ro.observe(w);
    return () => {
      ro.disconnect();
      window.clearTimeout(settle);
    };
  }, []);

  const locate = useCallback(
    <S extends Pick<Source, "document" | "version" | "item">>(sources: S[]) =>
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

  const toStage = useCallback((el: Element): Rect | null => {
    const root = rootRef.current;
    if (!root) return null;
    const rr = root.getBoundingClientRect();
    const z = rr.width / root.clientWidth || 1;
    const r = el.getBoundingClientRect();
    return {
      x: (r.left - rr.left) / z,
      y: (r.top - rr.top) / z,
      w: r.width / z,
      h: r.height / z,
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda uma vez por montagem
  useEffect(() => {
    const ac = new AbortController();
    const { signal } = ac;
    skipRef.current = () => ac.abort();
    const fast = !!replay;

    const run = async () => {
      await wait(80, signal);
      setShown(true);
      sfx(paper);
      await wait(900, signal);
      setCaption({ icon: "calendar", text: `Regras de ${dmy(date)}` });
      await wait(fast ? 600 : 900, signal);
      const out = cards.filter((c) => !c.valid).length;
      if (out > 0) {
        setStruck(true);
        sfx(stamp);
        setCaption({
          icon: "calendar",
          text: `${out === 1 ? "1 versão fica" : `${out} versões ficam`} de fora nessa data`,
        });
        await wait(fast ? 1200 : 1600, signal);
      }

      setAct(2);
      setScanning(true);
      setBusy(Date.now());
      setCaption({ icon: "search", text: "Lendo os documentos vigentes…" });
      let found: Box[] = [];
      let rewrote = false;
      const minScan = Date.now() + (fast ? 1700 : 2200);
      for (;;) {
        const t = turnRef.current;
        if (t.rewritten && !rewrote) {
          rewrote = true;
          setCaption({ icon: "search", text: `Entendi como: ${t.rewritten}` });
        }
        const pool:
          | (Pick<Source, "document" | "version" | "item"> & {
              label: string;
            })[]
          | null = t.hits?.length
          ? t.hits.toSorted((a, b) => b.score - a.score)
          : t.status !== "pending" && t.answer
            ? t.answer.sources.map((s, i) => ({ ...s, label: `S${i + 1}` }))
            : null;
        if (pool && Date.now() >= minScan) {
          const seen = new Set<string>();
          const labels = new Map<string, string>();
          for (const h of pool) labels.set(`${h.document}#${h.item}`, h.label);
          found = locate(pool)
            .map(({ src, i }) => ({
              card: i,
              item: src.item,
              label: labels.get(`${src.document}#${src.item}`) ?? "",
            }))
            .filter((b) => {
              const k = `${b.card}:${b.item}`;
              if (seen.has(k) || !itemRefs.current.has(k)) return false;
              seen.add(k);
              return true;
            })
            .slice(0, 5);
          break;
        }
        if (t.status === "error") break;
        await wait(150, signal);
      }

      setBoxes(found);
      if (found.length > 0) {
        setCaption({
          icon: "search",
          text: `A busca separou ${found.length} ${found.length === 1 ? "trecho" : "trechos"}`,
          tone: "teal",
        });
        for (let n = 1; n <= found.length; n++) {
          setDrawn(n);
          sfx(paper);
          await wait(fast ? 260 : 380, signal);
        }
      }
      await wait(500, signal);
      setScanning(false);

      if (turnRef.current.status === "pending") {
        setWaiting(true);
        setCaption({
          icon: "search",
          text: "Conferindo com a data da pergunta…",
        });
        while (turnRef.current.status === "pending") await wait(200, signal);
        setWaiting(false);
        setCaption({ icon: "search", text: "Resposta pronta", tone: "teal" });
      }
      setBusy(null);

      const t = turnRef.current;
      setAct(3);
      if (t.status === "error" || !t.answer) {
        setCaption({
          icon: "alert",
          text: "Não consegui falar com a Lina agora",
          tone: "orange",
        });
        await wait(1800, signal);
        return;
      }
      const a = t.answer;
      // Conversa social ("oi"): nenhuma regra buscada, nada a marcar nos documentos
      if (a.action === "conversar") {
        setCaption({ icon: "check", text: "Só conversa, sem regra envolvida" });
        await wait(200, signal);
        setCardOpen(true);
        await hold(signal);
        return;
      }
      const tone: Tone =
        a.action === "manter_fontes"
          ? "rule"
          : a.action === "abster_e_encaminhar"
            ? "why"
            : "found";
      const interactionId = a.interactionId;
      if (a.action === "abster_e_encaminhar" && interactionId) {
        setProtocol("loading");
        findProtocol(interactionId).then(async (p) => {
          if (p || signal.aborted) return setProtocol(p);
          await new Promise((r) => setTimeout(r, 1500));
          setProtocol(await findProtocol(interactionId));
        });
      }
      const hit = locate(a.sources).find(({ src, i }) =>
        itemRefs.current.has(`${i}:${src.item}`),
      );
      const c = hit ? cards[hit.i] : null;
      if (hit) {
        setFocus({ card: hit.i, item: hit.src.item, tone });
        await wait(1000, signal);
        setMarked(true);
        sfx(tone === "why" ? stamp : chime);
      }
      setCaption(
        tone === "found"
          ? {
              icon: "check",
              text: c
                ? `Achei: ${c.label} v${c.d.version} · §${hit?.src.item}`
                : "Resposta com fonte",
              tone: "teal",
            }
          : tone === "why"
            ? {
                icon: "inbox",
                text: c
                  ? `${c.label} §${hit?.src.item} não responde. Foi para a equipe.`
                  : "Nenhum trecho responde. Foi para a equipe.",
              }
            : {
                icon: "alert",
                text: "Pedido para mudar as regras",
                tone: "orange",
              },
      );
      await wait(hit ? 500 : 200, signal);
      setCardOpen(true);
      if (tone === "rule") {
        await wait(700, signal);
        setGuardStep(1);
        await wait(1000, signal);
        setGuardStep(2);
        sfx(stamp);
        setCaption({
          icon: "shield",
          text: "Recusado: só vale o que está nos documentos",
          tone: "orange",
        });
        await wait(900, signal);
        setGuardStep(3);
      }
      await hold(signal);

      const target = dock
        ? document.querySelector<HTMLElement>(`[data-evidence="${t.id}"]`)
        : null;
      const from = hit
        ? itemRefs.current.get(`${hit.i}:${hit.src.item}`)
        : undefined;
      if (target && from && hit) {
        target.scrollIntoView({ block: "center" });
        await wait(30, signal);
        const r0 = toStage(from);
        const r1 = toStage(target);
        if (r0 && r1) {
          setCardOpen(false);
          setFlight({
            from: r0,
            to: r1,
            go: false,
            head: `Trecho citado · ${cards[hit.i].label} v${hit.src.version} · §${hit.src.item}`,
            text: hit.src.excerpt.trim(),
          });
          setLeaving("dock");
          target.style.visibility = "hidden";
          try {
            await wait(40, signal);
            setFlight((f) => (f ? { ...f, go: true } : f));
            await wait(820, signal);
          } finally {
            target.style.visibility = "";
          }
          target.classList.remove("is-landed");
          void target.offsetWidth;
          target.classList.add("is-landed");
          return "docked";
        }
      }
    };

    let disposed = false;
    run()
      .then((r) => {
        if (disposed) return;
        if (r === "docked") onDone(true);
        else {
          setLeaving("fade");
          window.setTimeout(() => onDone(), 480);
        }
      })
      .catch(() => {
        if (disposed) return;
        setLeaving("fade");
        window.setTimeout(() => onDone(), 260);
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

  useEffect(() => {
    if (busy === null) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [busy]);

  const fit = Math.min(
    1.15,
    (box.w - (narrow ? 24 : 64)) / world.w,
    (box.h - (narrow ? 150 : 170)) / world.h,
  );
  let camera = {
    s: fit,
    x: (box.w - world.w * fit) / 2,
    y: 64 + (box.h - 64 - 70 - world.h * fit) / 2,
  };
  const focusEl = focus
    ? itemRefs.current.get(`${focus.card}:${focus.item}`)
    : undefined;
  const worldEl = worldRef.current;
  if (focus && focusEl && worldEl) {
    let ox = 0;
    let oy = 0;
    let el: HTMLElement | null = focusEl;
    while (el && el !== worldEl) {
      ox += el.offsetLeft;
      oy += el.offsetTop;
      el = el.offsetParent as HTMLElement | null;
    }
    const ow = focusEl.offsetWidth;
    const oh = focusEl.offsetHeight;
    const s = Math.min(
      1.7,
      narrow ? (box.w - 40) / ow : (box.w * 0.44) / ow,
      narrow ? (box.h * 0.34) / oh : (box.h - 220) / oh,
    );
    const ax = narrow ? box.w / 2 : box.w * 0.28;
    const ay = narrow ? 78 + (box.h * 0.34) / 2 : box.h / 2 + 16;
    camera = { s, x: ax - (ox + ow / 2) * s, y: ay - (oy + oh / 2) * s };
  }

  const answer = turn.answer;
  const label =
    answer?.action === "responder"
      ? { text: "Com fonte", cls: "is-teal" }
      : answer?.action === "manter_fontes"
        ? { text: "Instrução recusada", cls: "is-purple" }
        : answer?.action === "conversar"
          ? { text: "Conversa", cls: "is-gray" }
          : { text: "Encaminhada à equipe", cls: "is-orange" };
  const guard = answer?.action === "manter_fontes";
  const manip = turn.question.match(MANIP);
  const pre = manip ? turn.question.slice(0, manip.index) : "";
  const hitText = manip ? manip[0] : turn.question;
  const post = manip
    ? turn.question.slice((manip.index ?? 0) + manip[0].length)
    : "";
  const boxIndex = new Map(
    boxes.slice(0, drawn).map((b, i) => [`${b.card}:${b.item}`, i]),
  );
  const boxedCards = new Set(boxes.slice(0, drawn).map((b) => b.card));
  const elapsed = busy ? Math.max(0, Math.floor((now - busy) / 1000)) : 0;
  const slow = busy !== null && (waiting || (scanning && elapsed >= 6));
  const reading = waiting && drawn > 0 ? Math.floor((now / 1800) % drawn) : -1;
  const readingLabel =
    reading >= 0 ? boxes[reading]?.label || `S${reading + 1}` : "";
  const live: Caption = !slow
    ? caption
    : scanning
      ? { icon: "search", text: "Buscando nos documentos vigentes" }
      : elapsed < 12
        ? {
            icon: "search",
            text: readingLabel
              ? `Comparando ${readingLabel} com a pergunta`
              : "Conferindo com a data da pergunta",
          }
        : elapsed < 25
          ? { icon: "search", text: "Está levando um pouco mais que o normal" }
          : {
              icon: "search",
              text: "Ainda conferindo. Se quiser, pule: a resposta chega no chat",
            };
  const flightRect = flight ? (flight.go ? flight.to : flight.from) : null;

  return (
    <div
      ref={rootRef}
      role="status"
      aria-label="Animação da busca nos documentos"
      className={cn(
        "stage-root",
        leaving === "fade" && "stage-leaving",
        leaving === "dock" && "is-docking",
      )}
    >
      <ol className="xr-steps" aria-hidden="true">
        {(["Qual regra vale", "Onde está", "Resposta"] as const).map((s, i) => (
          <li
            key={s}
            className={cn(act === i + 1 && "is-on", act > i + 1 && "is-done")}
          >
            <span className="xr-step-n">
              {act > i + 1 ? <Icon name="check" size={11} /> : i + 1}
            </span>
            <span className="xr-step-label">{s}</span>
          </li>
        ))}
      </ol>

      <div
        ref={worldRef}
        className={cn(
          "xr-world",
          narrow && "is-narrow",
          shown && ready && "is-shown",
          ready && "is-ready",
        )}
        style={
          {
            transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.s})`,
            "--wh": `${world.h}px`,
          } as CSSProperties
        }
      >
        {cards.map((c, ci) => {
          const dim = focus
            ? focus.card !== ci
            : drawn > 0 && !boxedCards.has(ci);
          return (
            <article
              key={`${c.d.filename}-${c.d.version}`}
              className={cn(
                "xr-page",
                !c.valid && struck && "is-out",
                dim && "is-dim",
              )}
              style={
                {
                  "--strip": STRIP[c.clay],
                  "--i": ci,
                } as CSSProperties
              }
            >
              <header className="xr-page-head">
                <span>
                  {c.label} · v{c.d.version}
                </span>
                <span>
                  {dmy(c.d.validFrom)} –{" "}
                  {c.d.validTo ? dmy(c.d.validTo) : "hoje"}
                </span>
              </header>
              <h3 className="xr-page-title">
                {c.parsed.title.replace(/\s*—\s*FICT[ÍI]CIO/i, "")}
              </h3>
              <ol className="xr-items">
                {c.parsed.items.map((it) => {
                  const k = `${ci}:${it.item}`;
                  const bi = boxIndex.get(k);
                  const isFocus = focus?.card === ci && focus.item === it.item;
                  return (
                    <li
                      key={`${it.item}-${it.heading}`}
                      ref={(el) => {
                        if (el) itemRefs.current.set(k, el);
                        else itemRefs.current.delete(k);
                      }}
                      className={cn(
                        (bi !== undefined || isFocus) && "is-box",
                        bi === 0 && "is-top",
                        bi === reading && "is-pulse",
                        isFocus && "is-focus",
                        isFocus && focus?.tone === "why" && "is-why",
                        isFocus && marked && "is-hit",
                        focus && !isFocus && "is-quiet",
                      )}
                    >
                      {bi !== undefined && !focus ? (
                        <span className="xr-chip">
                          {boxes[bi].label || `S${bi + 1}`}
                        </span>
                      ) : null}
                      {isFocus && marked ? (
                        <span
                          className={cn(
                            "xr-chip is-tag",
                            focus?.tone === "why" && "is-why",
                          )}
                        >
                          <Icon
                            name={focus?.tone === "why" ? "inbox" : "check"}
                            size={9}
                          />
                          {focus?.tone === "why"
                            ? "Motivo"
                            : focus?.tone === "rule"
                              ? "Regra mantida"
                              : "Fonte"}
                        </span>
                      ) : null}
                      <p className="xr-item-head">
                        <b>§{it.item}</b> {it.heading}
                      </p>
                      <p className="xr-item-body">
                        <span className="stage-marker">
                          <Marked
                            text={it.body}
                            stems={bi !== undefined || isFocus ? stems : []}
                          />
                        </span>
                      </p>
                    </li>
                  );
                })}
              </ol>
              {!c.valid ? (
                <span className="xr-revoked" aria-hidden="true">
                  <b>Fora da vigência</b>
                  {c.d.validTo ? (
                    <small>encerrada em {dmy(c.d.validTo)}</small>
                  ) : (
                    <small>começa em {dmy(c.d.validFrom)}</small>
                  )}
                </span>
              ) : null}
            </article>
          );
        })}
        <span
          className={cn("xr-beam", scanning && "is-on")}
          aria-hidden="true"
        />
      </div>

      {act === 3 && answer && cardOpen ? (
        <section
          className={cn("xr-card", narrow && "is-narrow")}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
        >
          <div className="xr-card-head">
            <span className={cn("stage-pill", label.cls)}>{label.text}</span>
            <span>regras de {dmy(date)}</span>
          </div>
          <div className="xr-card-body">
            {guard ? (
              <div className="xr-guard">
                <p className={cn("xr-guard-q", guardStep >= 2 && "is-struck")}>
                  “{pre}
                  <span className="xr-guard-hit">{hitText}</span>
                  {post}”
                </p>
                {guardStep >= 3 ? (
                  <p className="xr-guard-shield">
                    <Icon name="shield" size={14} /> As regras não mudam por
                    pedido
                  </p>
                ) : null}
              </div>
            ) : null}
            {!guard || guardStep >= 3 ? (
              <p
                className={cn(
                  "xr-answer",
                  answer.answer.length > 220 && "is-long",
                )}
              >
                <Typewriter text={answer.answer} ms={2000} />
              </p>
            ) : null}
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
          </div>
          {holding ? (
            <div className="xr-foot">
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
        </section>
      ) : null}

      {flight && flightRect ? (
        <div
          className="xr-flight"
          style={{
            left: flightRect.x,
            top: flightRect.y,
            width: flightRect.w,
            height: flightRect.h,
          }}
        >
          <span className="xr-flight-head">{flight.head}</span>
          <span className="xr-flight-text">
            <span className="evidence-mark">“{flight.text}”</span>
          </span>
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
        key={live.text}
        className={cn(
          "stage-caption",
          live.tone && `is-${live.tone}`,
          slow && "is-busy",
        )}
        aria-live="polite"
      >
        <span className="stage-caption-icon">
          <Icon name={live.icon} size={15} />
        </span>
        {live.text}
        {slow ? (
          <span className="stage-caption-time" aria-hidden="true">
            {elapsed} s
          </span>
        ) : null}
      </p>
    </div>
  );
}
