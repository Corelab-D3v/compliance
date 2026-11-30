export function HomeSkeleton() {
  return (
    <div
      className="mx-auto grid w-full max-w-[1500px] gap-6 px-4 pt-5 pb-10 sm:px-6 xl:grid-cols-[minmax(0,1fr)_380px]"
      aria-busy="true"
    >
      <div>
        <div className="h-11 max-w-[620px] animate-pulse rounded-full bg-surface-2" />
        <div className="mt-12 h-14 w-72 animate-pulse rounded-[12px] bg-surface-3" />
        <div className="mt-4 h-5 w-96 max-w-full animate-pulse rounded bg-surface-2" />
        <div className="mt-6 h-12 w-56 animate-pulse rounded-full bg-orange-soft" />
        <div className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["a", "b", "c", "d"].map((k) => (
            <div key={k} className="card h-[92px] animate-pulse" />
          ))}
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="card h-72 animate-pulse" />
          <div className="card h-72 animate-pulse" />
        </div>
      </div>
      <div className="card hidden h-[calc(100dvh/var(--zoom,1)-112px)] animate-pulse xl:block" />
    </div>
  );
}
