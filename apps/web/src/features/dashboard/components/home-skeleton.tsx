export function HomeSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1560px] px-4 pt-2 pb-10 sm:px-7"
      aria-busy="true"
    >
      <div className="mt-1 grid gap-6 xl:grid-cols-[minmax(0,1fr)_390px]">
        <div className="space-y-5 pt-4">
          <div className="pt-3">
            <div className="h-4 w-44 animate-pulse rounded bg-surface-2" />
            <div className="mt-2 h-9 w-80 max-w-full animate-pulse rounded-[10px] bg-surface-3" />
            <div className="mt-2.5 h-4 w-[420px] max-w-full animate-pulse rounded bg-surface-2" />
          </div>
          <div className="card h-[132px] animate-pulse" />
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="card h-80 animate-pulse" />
            <div className="card h-80 animate-pulse" />
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="card h-64 animate-pulse" />
            <div className="card h-64 animate-pulse" />
          </div>
        </div>
        <div className="card mt-4 hidden h-[calc(100dvh/var(--zoom,1)-104px)] animate-pulse xl:block" />
      </div>
    </div>
  );
}
