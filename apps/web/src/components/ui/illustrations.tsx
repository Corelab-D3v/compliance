import { cn } from "@/lib/cn";

export function Sparks({ className }: { className?: string }) {
  return (
    <svg
      width="34"
      height="30"
      viewBox="0 0 34 30"
      aria-hidden="true"
      className={cn("text-orange", className)}
    >
      <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <path d="M6 22L13 4" />
        <path d="M17 26l13-7" />
      </g>
    </svg>
  );
}

/** Manchas orgânicas de fundo (pêssego e verde), atrás da Lina. */
export function Blobs({
  className,
  variant = "hero",
}: {
  className?: string;
  variant?: "hero" | "card";
}) {
  if (variant === "card") {
    return (
      <svg
        viewBox="0 0 260 260"
        aria-hidden="true"
        className={className}
        preserveAspectRatio="xMidYMid slice"
      >
        <path
          d="M30 150C10 96 52 34 120 30c62-4 116 40 118 104 2 70-48 110-114 108-50-2-80-38-94-92z"
          fill="var(--peach)"
          opacity="0.85"
        />
        <path
          d="M120 200c30-40 96-46 122-6 18 30-4 70-50 70h-60c-24 0-34-30-12-64z"
          fill="var(--teal-mist)"
        />
      </svg>
    );
  }
  // Aquarela: bordas irregulares e um leve desfoque, como no fundo da referência
  return (
    <svg
      viewBox="0 0 640 300"
      aria-hidden="true"
      className={className}
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <filter id="aquarela" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.018"
            numOctaves="2"
            seed="7"
          />
          <feDisplacementMap in="SourceGraphic" scale="18" />
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      <g filter="url(#aquarela)">
        <path
          d="M120 40c90-40 230-30 300 20 40 30 30 70-20 80-90 20-230-20-280-60-20-16-20-30 0-40z"
          fill="var(--teal-mist)"
          opacity="0.55"
        />
        <ellipse
          cx="300"
          cy="150"
          rx="150"
          ry="140"
          fill="var(--peach)"
          opacity="0.8"
        />
        <path
          d="M180 300c40-70 130-90 200-70 70 20 110-10 160-60 40-40 80-50 100-40V300z"
          fill="var(--teal-mist)"
          opacity="0.95"
        />
        <path
          d="M430 300c30-60 110-90 210-80V300z"
          fill="var(--teal-soft)"
          opacity="0.9"
        />
        <path
          d="M60 300c30-40 90-50 140-30l-20 30z"
          fill="var(--teal-mist)"
          opacity="0.6"
        />
      </g>
    </svg>
  );
}

/** Folha com linhas e o check verde: o documento validado ao lado da Lina. */
export function DocCheck({ className }: { className?: string }) {
  return (
    <svg
      width="132"
      height="150"
      viewBox="0 0 132 150"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="22"
        y="14"
        width="96"
        height="124"
        rx="10"
        fill="var(--surface-3)"
        transform="rotate(10 70 76)"
      />
      <rect
        x="14"
        y="8"
        width="96"
        height="124"
        rx="10"
        fill="var(--surface)"
        stroke="var(--border-strong)"
        transform="rotate(6 62 70)"
      />
      <g
        transform="rotate(6 62 70)"
        stroke="var(--ink-faint)"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.55"
      >
        <path d="M32 34h52M32 50h60M32 66h40M32 106h48" />
      </g>
      <circle cx="86" cy="88" r="20" fill="var(--teal)" />
      <path
        d="M77 88.5l6 6 12-13"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Pastas e papéis do rodapé da barra lateral. */
export function Folders({ className }: { className?: string }) {
  return (
    <svg
      width="170"
      height="118"
      viewBox="0 0 170 118"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="96"
        y="6"
        width="56"
        height="74"
        rx="6"
        fill="var(--surface)"
        transform="rotate(14 124 43)"
      />
      <g
        stroke="var(--ink-faint)"
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.6"
        transform="rotate(14 124 43)"
      >
        <path d="M106 22h34M106 34h30M106 46h36M106 58h22" />
      </g>
      <path d="M46 38l14-4 6 8 54-10 10 58-80 14z" fill="var(--teal-mist)" />
      <path d="M40 46l8-6 10 6h56l4 62H42z" fill="var(--teal)" opacity="0.92" />
      <path
        d="M80 72l6 6 3-10"
        stroke="var(--teal-strong)"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M6 54l22-6 8 8 40-4 2 62H8z" fill="var(--peach)" />
      <rect
        x="4"
        y="34"
        width="58"
        height="22"
        rx="4"
        fill="var(--orange)"
        transform="rotate(-14 33 45)"
      />
      <g
        stroke="var(--on-accent)"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.9"
        transform="rotate(-14 33 45)"
      >
        <path d="M12 42h30M12 49h22" />
      </g>
    </svg>
  );
}

/** Prancheta com checks, a ilustração da página de avaliações. */
export function Clipboard({ className }: { className?: string }) {
  return (
    <svg
      width="150"
      height="190"
      viewBox="0 0 150 190"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="18"
        y="22"
        width="114"
        height="156"
        rx="12"
        fill="var(--teal-strong)"
      />
      <rect
        x="28"
        y="34"
        width="94"
        height="134"
        rx="6"
        fill="var(--surface)"
      />
      <rect x="52" y="12" width="46" height="24" rx="8" fill="var(--teal)" />
      <circle cx="75" cy="18" r="5" fill="var(--surface)" />
      {[62, 96, 130].map((y) => (
        <g key={y}>
          <path
            d={`M40 ${y}l6 6 10-12`}
            fill="none"
            stroke="var(--teal)"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={`M66 ${y + 2}h44`}
            stroke="var(--ink-faint)"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.6"
          />
        </g>
      ))}
    </svg>
  );
}
