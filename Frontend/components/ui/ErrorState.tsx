export function ErrorState({
  title = "Request failed",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <section role="alert" className="min-w-0 border border-severity-critical/50 bg-surface p-4">
      <h2 className="text-sm font-semibold text-severity-critical">{title}</h2>
      <p className="mt-1 break-words text-sm text-text-muted">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex min-h-8 items-center border border-border px-3 py-1.5 text-xs font-medium text-accent transition-colors hover:border-accent"
        >
          Retry
        </button>
      ) : null}
    </section>
  );
}
