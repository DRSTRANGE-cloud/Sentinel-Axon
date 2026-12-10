export function ErrorState({ title = "Request failed", message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return <section role="alert" className="border border-severity-critical/50 bg-surface p-4"><h2 className="text-sm font-semibold text-severity-critical">{title}</h2><p className="mt-1 text-sm text-text-muted">{message}</p>{onRetry ? <button onClick={onRetry} className="mt-3 border border-border px-3 py-1.5 text-sm text-accent hover:border-accent">Retry</button> : null}</section>;
}
