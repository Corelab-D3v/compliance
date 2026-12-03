import { cn } from "@/lib/cn";

const Bar = ({ className }: { className: string }) => (
  <div className={cn("animate-pulse rounded-[6px] bg-surface-3", className)} />
);
const Box = ({ className }: { className: string }) => (
  <div
    className={cn(
      "animate-pulse rounded-[14px] border border-border bg-surface-2/60",
      className,
    )}
  />
);

export function PageSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1180px] px-4 pt-10 pb-20 sm:px-8 lg:pt-14"
      aria-busy="true"
    >
      <Bar className="h-10 w-72 max-w-full" />
      <Bar className="mt-4 h-4 w-[460px] max-w-full bg-surface-2" />
      <div className="mt-10 flex items-center justify-between border-border border-b pb-3">
        <Bar className="h-8 w-64 bg-surface-2" />
        <Bar className="h-9 w-[260px] bg-surface-2 max-sm:hidden" />
      </div>
      <div className="divide-y divide-border border-border border-b">
        {["a", "b", "c", "d", "e", "f"].map((k) => (
          <div key={k} className="flex items-center gap-3 px-3 py-4">
            <Bar className="size-8 shrink-0" />
            <div className="flex-1 space-y-2">
              <Bar className="h-3.5 w-1/3" />
              <Bar className="h-3 w-1/5 bg-surface-2" />
            </div>
            <Bar className="h-3.5 w-20 bg-surface-2 max-md:hidden" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DocumentSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-20 sm:px-8 lg:pt-10"
      aria-busy="true"
    >
      <Bar className="h-3.5 w-40 bg-surface-2" />
      <Bar className="mt-4 h-9 w-[520px] max-w-full" />
      <Bar className="mt-3 h-4 w-64 bg-surface-2" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
        <div className="space-y-2 max-lg:hidden">
          {["a", "b", "c", "d"].map((k) => (
            <Bar key={k} className="h-9 bg-surface-2" />
          ))}
        </div>
        <div>
          <Box className="h-40" />
          <div className="mt-8 space-y-6">
            {["a", "b", "c"].map((k) => (
              <div key={k} className="space-y-2">
                <Bar className="h-4 w-48" />
                <Bar className="h-3.5 w-full bg-surface-2" />
                <Bar className="h-3.5 w-4/5 bg-surface-2" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function HubSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-8"
      aria-busy="true"
    >
      <div className="mx-auto flex max-w-[760px] flex-col items-center pt-12 lg:pt-16">
        <Bar className="h-3.5 w-24 bg-surface-2" />
        <Bar className="mt-4 h-12 w-[460px] max-w-full" />
        <Bar className="mt-4 h-4 w-[380px] max-w-full bg-surface-2" />
        <div className="mt-10 grid w-full max-w-[760px] grid-cols-3 gap-6">
          <Bar className="h-14 bg-surface-2" />
          <Bar className="h-14 bg-surface-2" />
          <Bar className="h-14 bg-surface-2" />
        </div>
      </div>
      <div className="mt-12 grid gap-10 border-border border-t pt-10 lg:grid-cols-[200px_minmax(0,1fr)]">
        <div className="space-y-3 max-lg:hidden">
          {["a", "b", "c", "d"].map((k) => (
            <Bar key={k} className="h-4 w-32 bg-surface-2" />
          ))}
        </div>
        <div>
          <Bar className="h-6 w-48" />
          <Box className="mt-4 h-64" />
        </div>
      </div>
    </div>
  );
}

export function ConsoleSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-8 sm:pt-8"
      aria-busy="true"
    >
      <Bar className="h-3.5 w-28 bg-surface-2" />
      <Bar className="mt-2.5 h-9 w-[420px] max-w-full" />
      <Box className="mt-6 h-56" />
      <div className="mt-5 grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Box className="h-96" />
        <Box className="h-96 max-lg:hidden" />
      </div>
    </div>
  );
}
