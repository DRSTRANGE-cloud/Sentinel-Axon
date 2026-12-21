export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-label="Loading" className="space-y-2" role="status">
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="h-8 animate-pulse border border-border bg-surface-raised motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
