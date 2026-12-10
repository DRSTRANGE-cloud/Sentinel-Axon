export function EmptyState({ title, description }: { title: string; description?: string }) {
  return <section className="border border-border bg-surface p-6"><h2 className="text-sm font-semibold">{title}</h2>{description ? <p className="mt-1 text-sm text-text-muted">{description}</p> : null}</section>;
}
