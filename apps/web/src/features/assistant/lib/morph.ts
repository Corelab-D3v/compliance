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
) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) {
    router.push(href);
    return;
  }
  document.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        router.push(href, { scroll: false });
        // requestAnimationFrame fica parado enquanto a transição espera; por isso o intervalo
        const t0 = performance.now();
        const timer = window.setInterval(() => {
          const el = document.querySelector<HTMLElement>(readySelector);
          if (
            (el && el.offsetParent !== null) ||
            performance.now() - t0 > 2500
          ) {
            window.clearInterval(timer);
            resolve();
          }
        }, 16);
      }),
  );
}
