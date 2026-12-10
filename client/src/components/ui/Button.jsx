import { Loader2, Lock } from 'lucide-react';

const VARIANT_CLASSES = {
  primary:
    'bg-[var(--tx-accent)] text-white hover:bg-[var(--tx-accent-hover)] border border-transparent',
  secondary:
    'bg-[var(--tx-surface)] text-[var(--tx-text)] border border-[var(--tx-border-strong)] hover:bg-[var(--tx-surface-muted)]',
  ghost:
    'bg-transparent text-[var(--tx-text-muted)] border border-transparent hover:bg-[var(--tx-surface-muted)] hover:text-[var(--tx-text)]',
  danger:
    'bg-red-600 text-white hover:bg-red-700 border border-transparent',
  nominal:
    'bg-emerald-600 text-white hover:bg-emerald-700 border border-transparent',
};

const SIZE_CLASSES = {
  sm: 'min-h-9 px-3 py-1.5 text-xs gap-1.5',
  md: 'min-h-10 px-4 py-2 text-sm gap-2',
  lg: 'min-h-14 px-5 py-3.5 text-base gap-2.5',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  unavailable = false,
  unavailableLabel = 'Preview unavailable',
  disabled = false,
  icon: Icon,
  className = '',
  type = 'button',
  onClick,
  ...rest
}) {
  const isDisabled = disabled || loading || unavailable;

  return (
    <button
      type={type}
      disabled={isDisabled}
      onClick={isDisabled ? undefined : onClick}
      title={unavailable ? `${unavailableLabel} in Stage 2 frontend preview` : undefined}
      className={`inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tx-accent)] ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary
      } ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${
        isDisabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
      } ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : unavailable ? (
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : Icon ? (
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : null}
      <span>{children}</span>
      {unavailable && (
        <span className="ml-1 font-mono text-[11px] opacity-80">({unavailableLabel})</span>
      )}
    </button>
  );
}
