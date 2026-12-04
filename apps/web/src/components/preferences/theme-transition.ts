type Origin = { x: number; y: number };

const FEATHER = 90;
const NEW_FROM_SCALE = 1.12;
const OLD_TO_SCALE = 1.05;
const OLD_BLUR = 12;
const OLD_DESATURATE = 0.4;
const MIN_SEGMENT = 0.35;
const DURATION = 1000;
const EASING = "cubic-bezier(0.16, 1, 0.3, 1)";

const NEW_LAYER = "::view-transition-new(root)";
const OLD_LAYER = "::view-transition-old(root)";
const GROUP = "::view-transition-group(root)";

let registered = false;
function registerRevealProperty() {
  if (registered || !("registerProperty" in CSS)) return;
  registered = true;
  try {
    CSS.registerProperty({
      name: "--reveal",
      syntax: "<length>",
      inherits: true,
      initialValue: "0px",
    });
  } catch {}
}

type Active = {
  end: number;
  from: number;
  to: number;
  enter: Animation | null;
  exit: Animation | null;
  hold: Animation | null;
  paint: () => void;
  done: Promise<void>;
};

let active: Active | null = null;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function frames(a: Active, p: number) {
  return {
    enter: {
      "--reveal": `${a.end * p}px`,
      transform: `scale(${lerp(NEW_FROM_SCALE, 1, p)})`,
    },
    exit: {
      transform: `scale(${lerp(1, OLD_TO_SCALE, p)})`,
      filter: `blur(${OLD_BLUR * p}px) saturate(${1 - OLD_DESATURATE * p})`,
    },
  };
}

function currentProgress(a: Active) {
  const t = a.enter?.effect?.getComputedTiming().progress;
  return t == null ? a.to : lerp(a.from, a.to, t);
}

function cleanup(a: Active) {
  const root = document.documentElement;
  root.classList.remove("theme-reveal");
  for (const p of ["--reveal-x", "--reveal-y", "--reveal-feather"])
    root.style.removeProperty(p);
  if (active === a) active = null;
}

function finish(a: Active) {
  a.paint();
  a.hold?.cancel();
  a.done.then(
    () => cleanup(a),
    () => cleanup(a),
  );
}

function segment(a: Active, to: number) {
  const root = document.documentElement;
  const from = a.enter ? currentProgress(a) : a.from;
  a.enter?.cancel();
  a.exit?.cancel();
  a.from = from;
  a.to = to;

  const timing = {
    duration: DURATION * Math.max(MIN_SEGMENT, Math.abs(to - from)),
    easing: EASING,
    fill: "forwards",
  } as const;
  const start = frames(a, from);
  const stop = frames(a, to);

  const enter = root.animate([start.enter, stop.enter], {
    ...timing,
    pseudoElement: NEW_LAYER,
  });
  a.exit = root.animate([start.exit, stop.exit], {
    ...timing,
    pseudoElement: OLD_LAYER,
  });
  a.enter = enter;
  enter.finished.then(
    () => {
      if (a.enter === enter) finish(a);
    },
    () => undefined,
  );
}

export function runThemeTransition(paint: () => void, origin?: Origin) {
  if (active) {
    active.paint = paint;
    const to = active.to === 1 ? 0 : 1;
    if (active.enter) segment(active, to);
    else active.to = to;
    return;
  }
  if (!document.startViewTransition) {
    paint();
    return;
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(paint);
    return;
  }
  registerRevealProperty();

  const root = document.documentElement;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const tapped = origin && (origin.x > 0 || origin.y > 0);
  const x = tapped ? origin.x : w / 2;
  const y = tapped ? origin.y : h / 2;

  const a: Active = {
    end: Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + FEATHER,
    from: 0,
    to: 1,
    enter: null,
    exit: null,
    hold: null,
    paint,
    done: Promise.resolve(),
  };
  active = a;

  root.style.setProperty("--reveal-x", `${x}px`);
  root.style.setProperty("--reveal-y", `${y}px`);
  root.style.setProperty("--reveal-feather", `${FEATHER}px`);
  root.classList.add("theme-reveal");

  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(paint);
  } catch {
    finish(a);
    return;
  }
  a.done = transition.finished;
  transition.ready
    .then(() => {
      a.hold = root.animate([{ opacity: 1 }, { opacity: 1 }], {
        duration: 60_000,
        pseudoElement: GROUP,
      });
      segment(a, a.to);
    })
    .catch(() => {
      finish(a);
    });
}
