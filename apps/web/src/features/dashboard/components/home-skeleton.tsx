const pulse = "animate-pulse rounded-[6px] bg-surface-3";

export function HomeSkeleton() {
  return (
    <div
      className="grid min-h-[calc(100dvh-60px)] lg:grid-cols-[minmax(0,1fr)_340px]"
      aria-busy="true"
    >
      <div className="px-4 pt-6 pb-14 sm:px-8 sm:pt-8">
        <div className="mx-auto max-w-[820px]">
          <div className={`h-3.5 w-40 ${pulse} bg-surface-2`} />
          <div className={`mt-3 h-8 w-[420px] max-w-full ${pulse}`} />
          <div className="mt-10 space-y-2.5">
            {["a", "b", "c", "d", "e"].map((k) => (
              <div
                key={k}
                className="h-[84px] animate-pulse rounded-[12px] border border-border bg-surface-2/60"
              />
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-6 border-border px-5 py-5 max-lg:hidden lg:border-l">
        {["a", "b", "c"].map((k) => (
          <div key={k} className="space-y-3">
            <div className={`h-4 w-28 ${pulse}`} />
            <div className={`h-3.5 w-full ${pulse} bg-surface-2`} />
            <div className={`h-3.5 w-4/5 ${pulse} bg-surface-2`} />
            <div className={`h-3.5 w-3/5 ${pulse} bg-surface-2`} />
          </div>
        ))}
      </div>
    </div>
  );
}
