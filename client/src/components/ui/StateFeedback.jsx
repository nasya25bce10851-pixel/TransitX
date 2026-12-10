import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import Button from './Button';

export function LoadingState({ rows = 4, label = 'Loading transit telemetry...' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5"
    >
      <div className="mb-4 flex items-center gap-2 text-xs font-medium text-[var(--tx-text-muted)]">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-[var(--tx-accent)]" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="h-10 w-full rounded-lg bg-[var(--tx-surface-muted)] opacity-80"
          />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title = 'No matching records',
  description = 'Try clearing active search filters or switching corridors.',
  actionLabel,
  onAction,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface-muted)] text-[var(--tx-text-muted)]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-display text-base font-semibold text-[var(--tx-text)]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-[var(--tx-text-muted)]">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load preview data',
  description = 'A simulated feed interruption occurred. Retry to restore the placeholder stream.',
  onRetry,
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-xl border border-red-500/40 bg-[var(--tx-critical-soft)] p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--tx-critical)]" aria-hidden="true" />
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--tx-text)]">{title}</h3>
          <p className="mt-1 text-sm text-[var(--tx-text-muted)]">{description}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry}>
          Retry Feed
        </Button>
      )}
    </div>
  );
}
