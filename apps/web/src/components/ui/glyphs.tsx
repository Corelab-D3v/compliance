import { cn } from "@/lib/cn";

type GlyphProps = { className?: string; size?: number };

const svg = (
  size: number,
  className: string | undefined,
  children: React.ReactNode,
) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    aria-hidden="true"
    className={cn("shrink-0", className)}
  >
    {children}
  </svg>
);

/** Ícones cheios, como os dos cards da referência (os de contorno ficam em Icon). */
export const ShieldGlyph = ({ className, size = 30 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <path
        d="M12 2l8.5 3.2v6.3c0 5-3.5 9.2-8.5 10.5C7 20.7 3.5 16.5 3.5 11.5V5.2z"
        fill="currentColor"
      />
      <path
        d="M8.3 12l2.5 2.5 5-5"
        fill="none"
        stroke="var(--surface)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>,
  );

export const DocGlyph = ({ className, size = 30 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <path
        d="M6.5 2h8l5 5v13.5A1.5 1.5 0 0 1 18 22H6.5A1.5 1.5 0 0 1 5 20.5v-17A1.5 1.5 0 0 1 6.5 2z"
        fill="currentColor"
      />
      <path d="M14.5 2v5h5" fill="var(--surface)" opacity="0.45" />
      <path
        d="M8.5 12.5h7M8.5 16h7M8.5 9h3"
        stroke="var(--surface)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </>,
  );

export const ChatGlyph = ({ className, size = 30 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <path
        d="M12 3c5 0 9 3.4 9 7.7s-4 7.7-9 7.7c-1 0-2-.1-2.9-.4L4.5 21l1.1-4.3C4 15.3 3 13.1 3 10.7 3 6.4 7 3 12 3z"
        fill="currentColor"
      />
      <circle cx="8.3" cy="10.8" r="1.25" fill="var(--surface)" />
      <circle cx="12" cy="10.8" r="1.25" fill="var(--surface)" />
      <circle cx="15.7" cy="10.8" r="1.25" fill="var(--surface)" />
    </>,
  );

export const ClockGlyph = ({ className, size = 30 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M12 6.5V12l3.5 2.2"
        fill="none"
        stroke="var(--surface)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>,
  );

export const ChartGlyph = ({ className, size = 30 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <path
        d="M3 20.5h18"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M4 18v-5l4-3 4 3 4-6 4-2v13z" fill="currentColor" />
    </>,
  );

export const CheckGlyph = ({ className, size = 20 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M7.5 12.3l3 3 6-6"
        fill="none"
        stroke="var(--surface)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>,
  );

export const AlertGlyph = ({ className, size = 20 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M12 7v6"
        stroke="var(--surface)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16.6" r="1.3" fill="var(--surface)" />
    </>,
  );

export const BulbGlyph = ({ className, size = 30 }: GlyphProps) =>
  svg(
    size,
    className,
    <>
      <path
        d="M12 2.5a6.5 6.5 0 0 0-3.9 11.7c.6.5.9 1.1.9 1.8v.5h6V16c0-.7.3-1.3.9-1.8A6.5 6.5 0 0 0 12 2.5z"
        fill="var(--orange)"
        opacity="0.85"
      />
      <path
        d="M9.5 19h5M10.5 21.5h3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>,
  );
