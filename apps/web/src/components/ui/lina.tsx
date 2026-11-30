import Image from "next/image";
import { cn } from "@/lib/cn";

export type LinaPose =
  | "ola"
  | "explicando"
  | "pensando"
  | "alerta"
  | "comparando"
  | "comemorando"
  | "prancheta"
  | "cofrinho"
  | "bracos-cruzados";

const ALT: Record<LinaPose, string> = {
  ola: "Lina acenando",
  explicando: "Lina apontando e explicando",
  pensando: "Lina pensativa",
  alerta: "Lina com as mãos abertas, em alerta",
  comparando: "Lina dando de ombros",
  comemorando: "Lina pulando de alegria",
  prancheta: "Lina com uma prancheta",
  cofrinho: "Lina segurando um cofrinho",
  "bracos-cruzados": "Lina de braços cruzados, sorrindo",
};

// Todas as poses têm proporção 2:3 (a de braços cruzados é quase igual)
type LinaProps = {
  pose: LinaPose;
  height: number;
  priority?: boolean;
  decorative?: boolean;
  className?: string;
};

export function Lina({
  pose,
  height,
  priority,
  decorative,
  className,
}: LinaProps) {
  return (
    <Image
      src={`/lina/${pose}.webp`}
      alt={decorative ? "" : ALT[pose]}
      width={Math.round((height * 2) / 3)}
      height={height}
      priority={priority}
      className={cn("pointer-events-none select-none", className)}
      style={{ height, width: "auto" }}
    />
  );
}

export function LinaFace({
  size = 36,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <Image
      src="/lina/rosto.webp"
      alt="Lina"
      width={size}
      height={size}
      className={cn(
        "shrink-0 rounded-full bg-peach object-cover object-top ring-2 ring-surface",
        className,
      )}
    />
  );
}
