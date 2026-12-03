import { cn } from "@/lib/cn";

export function BrandMark({
  className,
}: {
  dark?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "brand-mark grid size-7 shrink-0 place-items-center rounded-[8px] bg-teal font-semibold text-[15px] text-on-accent leading-none",
        className,
      )}
    >
      L
    </span>
  );
}

export function Wordmark({
  sub,
  className,
}: {
  dark?: boolean;
  sub?: string;
  className?: string;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="leading-none">
        <span className="block font-semibold text-[18px] tracking-[-0.02em]">
          Lina
        </span>
        {sub ? (
          <span className="mt-1 block whitespace-nowrap text-[11px] opacity-70">
            {sub}
          </span>
        ) : null}
      </span>
    </span>
  );
}
