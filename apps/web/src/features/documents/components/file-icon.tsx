import { docKind } from "@/lib/documents";

const KIND_COLOR: Record<string, string> = {
  regulamento: "var(--file-doc)",
  taxas: "var(--file-xls)",
  kyc: "var(--file-md)",
  faq: "var(--file-pdf)",
  outro: "var(--ink-soft)",
};

/** Ícone de arquivo com o canto dobrado e o formato escrito, na cor do tipo de documento. */
export function FileIcon({
  filename,
  format,
  size = 40,
}: {
  filename: string;
  format: string;
  size?: number;
}) {
  const color =
    format === "pdf" ? "var(--file-pdf)" : KIND_COLOR[docKind(filename).clay];
  return (
    <svg
      width={size}
      height={size * 1.15}
      viewBox="0 0 40 46"
      aria-hidden="true"
    >
      <path
        d="M4 4a4 4 0 0 1 4-4h19l13 13v29a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"
        fill={color}
      />
      <path d="M27 0v9a4 4 0 0 0 4 4h9z" fill="var(--surface)" opacity="0.45" />
      <text
        x="22"
        y="35"
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        fill="var(--on-accent)"
        fontFamily="var(--font-inter)"
      >
        {format.toUpperCase()}
      </text>
    </svg>
  );
}
