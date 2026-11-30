export function PageSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-14 sm:px-10 lg:pt-10"
      aria-busy="true"
    >
      <div className="h-9 w-56 animate-pulse rounded-[10px] bg-surface-3" />
      <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-surface-2" />
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {["a", "b", "c"].map((k) => (
          <div key={k} className="card h-32 animate-pulse" />
        ))}
      </div>
      <div className="card mt-6 h-72 animate-pulse" />
    </div>
  );
}
