import { X } from 'lucide-react';

export default function Input({
  id,
  label,
  value,
  onChange,
  placeholder = '',
  type = 'text',
  icon: Icon,
  error = '',
  helperText = '',
  onClear,
  className = '',
  ...rest
}) {
  return (
    <div className={`w-full ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className="mb-1.5 block text-xs font-medium text-[var(--tx-text-muted)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {Icon && (
          <Icon
            className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--tx-text-subtle)]"
            aria-hidden="true"
          />
        )}
        <input
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          className={`min-h-10 w-full rounded-lg border bg-[var(--tx-surface)] py-2 text-sm text-[var(--tx-text)] placeholder:text-[var(--tx-text-subtle)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--tx-accent)] ${
            Icon ? 'pl-9' : 'pl-3'
          } ${onClear && value ? 'pr-9' : 'pr-3'} ${
            error
              ? 'border-red-500 focus:ring-red-500'
              : 'border-[var(--tx-border-strong)]'
          }`}
          {...rest}
        />
        {onClear && value && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear input"
            className="absolute right-2 flex h-7 w-7 items-center justify-center rounded text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)] hover:text-[var(--tx-text)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      {error ? (
        <p className="mt-1 text-xs text-[var(--tx-critical)]">{error}</p>
      ) : helperText ? (
        <p className="mt-1 text-xs text-[var(--tx-text-subtle)]">{helperText}</p>
      ) : null}
    </div>
  );
}
