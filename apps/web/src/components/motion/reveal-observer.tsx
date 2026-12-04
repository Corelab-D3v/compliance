"use client";

import { useEffect } from "react";

const SELECTOR = "[data-reveal]:not([data-reveal-state])";

const hydrated = (el: Element) =>
  Object.keys(el).some((k) => k.startsWith("__reactFiber$"));

export function RevealObserver() {
  useEffect(() => {
    if (
      !("IntersectionObserver" in window) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    const show = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.dataset.revealState = "in";
          show.unobserve(el);
        }
      },
      { rootMargin: "100000px 0px -12% 0px" },
    );

    const first = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        first.unobserve(el);
        if (e.isIntersecting) {
          el.dataset.revealState = "in";
          continue;
        }
        if (el.dataset.reveal === "stagger")
          Array.from(el.children).forEach((c, i) => {
            (c as HTMLElement).style.setProperty("--i", String(i));
          });
        el.dataset.revealState = "wait";
        show.observe(el);
      }
    });

    let frame = 0;
    const t0 = performance.now();
    const scan = () => {
      let pending = false;
      for (const el of document.querySelectorAll<HTMLElement>(SELECTOR)) {
        if (!hydrated(el) && performance.now() - t0 < 3000) {
          pending = true;
          continue;
        }
        el.dataset.revealState = "check";
        first.observe(el);
      }
      if (pending) frame = requestAnimationFrame(scan);
    };
    scan();

    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      for (const el of document.querySelectorAll<HTMLElement>(
        '[data-reveal-state="check"], [data-reveal-state="wait"]',
      ))
        delete el.dataset.revealState;
      mo.disconnect();
      first.disconnect();
      show.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
