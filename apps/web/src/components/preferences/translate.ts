export type Lang = "pt" | "en";

type Dict = {
  exact: Map<string, string>;
  patterns: { re: RegExp; out: string }[];
};

const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP = "script,style,textarea,code,pre,[translate=no],.notranslate";
const SKIP_ATTRS = "[translate=no],.notranslate";

let dict: Dict | null = null;
let loading: Promise<Dict> | null = null;

const originals = new WeakMap<Text, string>();
const written = new WeakMap<Text, string>();
const attrOriginals = new WeakMap<Element, Map<string, string>>();
const attrWritten = new WeakMap<Element, Map<string, string>>();
const busy = new WeakSet<Text>();

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const escapeRe = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

function build(source: Record<string, string>): Dict {
  const exact = new Map<string, string>();
  const patterns: Dict["patterns"] = [];
  for (const [pt, en] of Object.entries(source)) {
    const key = norm(pt);
    if (/\{\d+\}/.test(key)) {
      const re = new RegExp(
        `^${escapeRe(key).replace(/\\?\{(\d+)\\?\}/g, "(.+?)")}$`,
      );
      patterns.push({ re, out: en });
    } else exact.set(key, en);
  }
  return { exact, patterns };
}

function loadDict() {
  loading ??= import("./dict-en").then((m) => {
    dict = build(m.EN);
    return dict;
  });
  return loading;
}

function lookup(text: string): string | null {
  if (!dict) return null;
  const core = norm(text);
  if (!core || !/[A-Za-zÀ-ú]/.test(core)) return null;
  const hit = dict.exact.get(core);
  if (hit != null) return keepSpaces(text, hit);
  for (const p of dict.patterns) {
    const m = core.match(p.re);
    if (m)
      return keepSpaces(
        text,
        p.out.replace(/\{(\d+)\}/g, (_, i) => {
          const part = m[Number(i) + 1] ?? "";
          return dict?.exact.get(norm(part)) ?? applyRules(part);
        }),
      );
  }
  const ruled = applyRules(core);
  return ruled === core ? null : keepSpaces(text, ruled);
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS: Record<string, string> = {
  domingo: "Sunday",
  "segunda-feira": "Monday",
  "terça-feira": "Tuesday",
  "quarta-feira": "Wednesday",
  "quinta-feira": "Thursday",
  "sexta-feira": "Friday",
  sábado: "Saturday",
};
const UNITS: Record<string, string> = {
  min: "min",
  h: "h",
  dia: "day",
  dias: "days",
};
const month = (m: string) => {
  const i = MONTHS.findIndex((x) =>
    x.startsWith(m.toLowerCase().replace(".", "")),
  );
  return i < 0 ? m : MONTHS_EN[i];
};

const RULES: [RegExp, (...m: string[]) => string][] = [
  [
    /^A mais antiga espera (\d+) (min|h|dias?)/,
    (_, n, u) => `The oldest has waited ${n} ${UNITS[u]}`,
  ],
  [/^há (\d+) (min|h|dias?)$/, (_, n, u) => `${n} ${UNITS[u]} ago`],
  [/^espera (\d+) (min|h|dias?)/, (_, n, u) => `waiting ${n} ${UNITS[u]}`],
  [/espera (\d+) (min|h|dias?)/, (_, n, u) => `${n} ${UNITS[u]}`],
  [/^(\d+) (dias?)$/, (_, n, u) => `${n} ${UNITS[u]}`],
  [
    /(domingo|segunda-feira|terça-feira|quarta-feira|quinta-feira|sexta-feira|sábado)/i,
    (w) => WEEKDAYS[w.toLowerCase()] ?? w,
  ],
  [
    /(\d{1,2}) de ([a-zç]+\.?)(?: de (\d{4}))?/i,
    (_, d, m, y) => `${month(m)} ${d}${y ? `, ${y}` : ""}`,
  ],
  [/^(\d+) de (\d+)$/, (_, a, b) => `${a} of ${b}`],
  [
    /o último há (\d+) (min|h|dias?)/,
    (_, n, u) => `the latest ${n} ${UNITS[u]} ago`,
  ],
  [/ · (\d+) (?:passou|passaram) de 24 h/, (_, n) => ` · ${n} over 24 h`],
  [/ · passou de 24 h/, () => " · over 24 h"],
];

function applyRules(text: string) {
  let out = text;
  for (const [re, fn] of RULES) out = out.replace(re, fn as never);
  return out;
}

function keepSpaces(source: string, value: string) {
  const lead = source.match(/^\s*/)?.[0] ?? "";
  const trail = source.match(/\s*$/)?.[0] ?? "";
  return lead + value + trail;
}

const hydrated = (el: Element | null) =>
  !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber$"));

let startedAt = 0;
const ready = (el: Element | null) =>
  hydrated(el) || performance.now() - startedAt > 3000;

const current = (): Lang =>
  document.documentElement.dataset.lang === "en" ? "en" : "pt";

function textTarget(t: Text, lang: Lang): string | null {
  if (busy.has(t)) return null;
  const value = t.nodeValue ?? "";
  const mine = written.get(t);
  if (mine !== undefined && mine !== value) {
    written.delete(t);
    originals.delete(t);
  }
  if (lang === "en") {
    if (written.has(t)) return null;
    const en = lookup(value);
    if (en == null || en === value) return null;
    originals.set(t, value);
    return en;
  }
  if (!written.has(t)) return null;
  return originals.get(t) ?? null;
}

function write(t: Text, value: string, lang: Lang) {
  if (lang === "en") written.set(t, value);
  else {
    written.delete(t);
    originals.delete(t);
  }
  t.nodeValue = value;
}

function translateAttrs(el: Element, lang: Lang) {
  for (const a of ATTRS) {
    const value = el.getAttribute(a);
    if (value == null) continue;
    let orig = attrOriginals.get(el);
    let mine = attrWritten.get(el);
    if (mine?.has(a) && mine.get(a) !== value) {
      mine.delete(a);
      orig?.delete(a);
    }
    if (lang === "en") {
      if (mine?.has(a)) continue;
      const en = lookup(value);
      if (en == null || en === value) continue;
      if (!orig) {
        orig = new Map();
        attrOriginals.set(el, orig);
      }
      if (!mine) {
        mine = new Map();
        attrWritten.set(el, mine);
      }
      orig.set(a, value);
      mine.set(a, en);
      el.setAttribute(a, en);
    } else if (mine?.has(a)) {
      const back = orig?.get(a);
      mine.delete(a);
      orig?.delete(a);
      if (back != null) el.setAttribute(a, back);
    }
  }
}

function eachText(root: Node, fn: (t: Text) => void) {
  if (root.nodeType === Node.TEXT_NODE) {
    fn(root as Text);
    return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) fn(n as Text);
}

function blocked(el: Element | null) {
  return !el || !!el.closest(SKIP);
}

let pending = false;
let queue = new Set<Node>();

function process(roots: Iterable<Node>, lang: Lang) {
  let waiting = false;
  for (const root of roots) {
    if (!root.isConnected) continue;
    const base = root instanceof Element ? root : root.parentElement;
    if (base && !base.closest(SKIP_ATTRS)) {
      if (!ready(base)) {
        queue.add(root);
        waiting = true;
        continue;
      }
      for (const el of [
        base,
        ...(root instanceof Element
          ? root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(","))
          : []),
      ]) {
        if (el.closest(SKIP_ATTRS)) continue;
        if (!ready(el)) {
          queue.add(el);
          waiting = true;
          continue;
        }
        translateAttrs(el, lang);
      }
    }
    eachText(root, (t) => {
      const parent = t.parentElement;
      if (blocked(parent)) return;
      if (!ready(parent)) {
        queue.add(t);
        waiting = true;
        return;
      }
      const next = textTarget(t, lang);
      if (next != null) write(t, next, lang);
    });
  }
  return waiting;
}

function flush() {
  pending = false;
  const roots = queue;
  queue = new Set();
  if (process(roots, current())) schedule();
  markReady();
}

function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(flush);
}

function markReady() {
  const root = document.documentElement;
  if (!root.hasAttribute("data-i18n-ready"))
    root.setAttribute("data-i18n-ready", "");
}

function translateTitle(lang: Lang) {
  const el = document.querySelector("title");
  if (!el?.firstChild) return;
  const t = el.firstChild as Text;
  const next = textTarget(t, lang);
  if (next != null) write(t, next, lang);
}

let observer: MutationObserver | null = null;

export function startTranslator() {
  if (observer) return;
  startedAt = performance.now();
  observer = new MutationObserver((records) => {
    if (current() === "pt") return;
    for (const r of records) {
      if (r.type === "childList") {
        for (const n of r.addedNodes) queue.add(n);
      } else queue.add(r.target);
    }
    schedule();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRS],
  });
  if (current() === "en")
    loadDict().then(() => {
      queue.add(document.body);
      translateTitle("en");
      schedule();
    });
  else markReady();
}

function visible(t: Text) {
  const el = t.parentElement;
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.width > 0 && r.height > 0;
}

const OUT_MS = 180;
const IN_MS = 320;
const EASE_IN = "cubic-bezier(0.55, 0, 1, 0.45)";
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

type Swap = { t: Text; from: string; next: string };

function tick(el: HTMLElement, swaps: Swap[], delay: number, lang: Lang) {
  for (const { t } of swaps) busy.add(t);
  const inline = getComputedStyle(el).display === "inline";
  const lift =
    el.getBoundingClientRect().height < 240 &&
    (!inline || el.getClientRects().length === 1);
  const display = el.style.display;
  if (inline && lift) el.style.display = "inline-block";
  const at = (y: string) => (lift ? { transform: `translateY(${y})` } : {});
  const land = () => {
    for (const { t, from, next } of swaps) {
      busy.delete(t);
      if (t.isConnected && t.nodeValue === from) write(t, next, lang);
    }
  };
  const out = el.animate(
    [
      { opacity: 1, ...at("0") },
      { opacity: 0, ...at("-0.5em") },
    ],
    { duration: OUT_MS, delay, easing: EASE_IN, fill: "forwards" },
  );
  out.finished
    .then(() => {
      land();
      const enter = el.animate(
        [
          { opacity: 0, ...at("0.5em") },
          { opacity: 1, ...at("0") },
        ],
        { duration: IN_MS, easing: EASE_OUT },
      );
      out.cancel();
      return enter.finished;
    })
    .catch(land)
    .finally(() => {
      if (inline && lift) el.style.display = display;
    });
}

export async function switchLang(lang: Lang) {
  const root = document.documentElement;
  if (lang === "en") await loadDict();
  root.dataset.lang = lang;
  root.lang = lang === "en" ? "en" : "pt-BR";
  translateTitle(lang);

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const texts: Text[] = [];
  eachText(document.body, (t) => {
    if (!blocked(t.parentElement) && ready(t.parentElement)) texts.push(t);
  });
  for (const el of document.body.querySelectorAll(
    ATTRS.map((a) => `[${a}]`).join(","),
  ))
    if (!el.closest(SKIP_ATTRS)) translateAttrs(el, lang);

  const groups = new Map<HTMLElement, Swap[]>();
  for (const t of texts) {
    const next = textTarget(t, lang);
    if (next == null) continue;
    const parent = t.parentElement;
    if (calm || !parent || !visible(t)) {
      write(t, next, lang);
      continue;
    }
    const list = groups.get(parent) ?? [];
    list.push({ t, from: t.nodeValue ?? "", next });
    groups.set(parent, list);
  }
  for (const [el, swaps] of groups) {
    for (
      let up = el.parentElement;
      up && up !== document.body;
      up = up.parentElement
    ) {
      const outer = groups.get(up);
      if (outer) {
        outer.push(...swaps);
        groups.delete(el);
        break;
      }
    }
  }
  for (const [el, swaps] of groups) {
    const top = el.getBoundingClientRect().top;
    tick(
      el,
      swaps,
      Math.min(260, Math.max(0, (top / innerHeight) * 260)),
      lang,
    );
  }
}
