"use client";

import { useEffect, useRef } from "react";

const format = (n: number, decimals = 0) =>
  n.toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export function CountUp({
  value,
  duration = 1200,
  decimals = 0,
  className,
}: {
  value: number;
  duration?: number;
  /** Casas decimais ("3,8 s"); o padrão é inteiro. */
  decimals?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (
      !el ||
      value <= 0 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      el.getBoundingClientRect().top < window.innerHeight
    )
      return;
    el.textContent = format(0, decimals);
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / duration);
          el.textContent = format(value * (1 - (1 - p) ** 4), decimals);
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = format(value, decimals);
    };
  }, [value, duration, decimals]);

  return (
    <span ref={ref} className={className}>
      {format(value, decimals)}
    </span>
  );
}
