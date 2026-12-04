"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/preferences/use-theme";
import { cn } from "@/lib/cn";

type Connection = { saveData?: boolean; effectiveType?: string };

export function HeroVideo({ className }: { className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [load, setLoad] = useState(false);
  const theme = useTheme();
  const [playing, setPlaying] = useState<string | null>(null);
  const clip = theme === "dark" ? "hero-night" : "hero";

  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: Connection })
      .connection;
    if (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      conn?.saveData ||
      conn?.effectiveType?.includes("2g")
    )
      return;
    const start = () => setLoad(true);
    if (document.readyState === "complete") {
      const id = requestIdleCallback?.(start, { timeout: 1500 });
      return () => cancelIdleCallback?.(id);
    }
    window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!load || !v || v.dataset.clip !== clip) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) v.play().catch(() => {});
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, [load, clip]);

  return (
    <>
      <Image
        src="/home/hero-poster.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        className={cn("hero-day object-cover", className)}
      />
      <Image
        src="/home/hero-night-poster.webp"
        alt=""
        fill
        priority
        sizes="100vw"
        className={cn("hero-night object-cover", className)}
      />
      {load ? (
        <video
          key={clip}
          ref={ref}
          data-clip={clip}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          onPlaying={() => setPlaying(clip)}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-1000 ease-out",
            playing === clip ? "opacity-100" : "opacity-0",
            className,
          )}
        >
          <source src={`/home/${clip}.webm`} type="video/webm" />
          <source src={`/home/${clip}.mp4`} type="video/mp4" />
        </video>
      ) : null}
    </>
  );
}
