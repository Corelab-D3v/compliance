import type { CSSProperties } from "react";

export const morph = (
  name: string,
  cls: "lina-morph" | "lina-part",
): CSSProperties =>
  ({ viewTransitionName: name, viewTransitionClass: cls }) as CSSProperties;

type Router = { push: (href: string, opts?: { scroll?: boolean }) => void };

export function navigateWithMorph(
  router: Router,
  href: string,
  readySelector: string,
  maxWait = 2500,
  onUpdate?: () => void,
) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) {
    router.push(href);
    return undefined;
  }
  const update = () =>
    new Promise<void>((resolve) => {
      onUpdate?.();
      router.push(href, { scroll: false });
      const t0 = performance.now();
      const timer = window.setInterval(() => {
        const el = document.querySelector<HTMLElement>(readySelector);
        if (
          (el && el.offsetParent !== null) ||
          performance.now() - t0 > maxWait
        ) {
          window.clearInterval(timer);
          resolve();
        }
      }, 16);
    });
  let vt: ViewTransition;
  try {
    vt = document.startViewTransition({ update, types: ["lina-morph"] });
  } catch {
    vt = document.startViewTransition(update);
  }
  holdOtherTransitions(vt);
  return vt;
}

function holdOtherTransitions(vt: ViewTransition) {
  const doc = document as Document & { startViewTransition: unknown };
  doc.startViewTransition = () => {
    throw new DOMException(
      "Transição da Lina em andamento",
      "InvalidStateError",
    );
  };
  vt.finished.finally(() => {
    delete (doc as Partial<typeof doc>).startViewTransition;
  });
}
