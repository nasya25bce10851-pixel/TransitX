import { useEffect } from 'react';
import { X } from 'lucide-react';
import Button from './Button';

export default function Modal({
  open,
  title,
  subtitle = '',
  onClose,
  children,
  maxWidth = 'max-w-xl',
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        className={`relative z-10 flex max-h-[90vh] w-full ${maxWidth} flex-col overflow-hidden rounded-xl border border-[var(--tx-border-strong)] bg-[var(--tx-surface)] shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--tx-border)] px-5 py-4">
          <div>
            <h2
              id="tx-modal-title"
              className="font-display text-lg font-bold tracking-tight text-[var(--tx-text)]"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--tx-text-muted)]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tx-border)] text-[var(--tx-text-muted)] transition-colors hover:bg-[var(--tx-surface-muted)] hover:text-[var(--tx-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDeleteModal({
  open,
  title,
  itemName,
  warningText,
  busy = false,
  errorMsg = '',
  onConfirm,
  onClose,
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-[var(--tx-text)]">
          Are you sure you want to permanently remove{' '}
          <span className="font-mono font-semibold text-[var(--tx-critical)]">{itemName}</span>?
        </p>
        {warningText && (
          <div className="rounded-lg border border-[var(--tx-critical)]/40 bg-[var(--tx-critical-soft)] px-3.5 py-2.5 text-xs text-[var(--tx-critical)]">
            {warningText}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg border border-[var(--tx-critical)]/40 bg-[var(--tx-critical-soft)] px-3.5 py-2.5 text-xs text-[var(--tx-critical)]">
            {errorMsg}
          </div>
        )}
        <div className="flex items-center justify-end gap-3 border-t border-[var(--tx-border)] pt-4">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={onConfirm} disabled={busy}>
            {busy ? 'Deleting...' : 'Confirm Delete'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
