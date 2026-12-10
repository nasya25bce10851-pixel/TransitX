import { ChevronDown } from 'lucide-react';

export default function SelectDropdown({
  id,
  label,
  value,
  onChange,
  options = [],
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
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={onChange}
          className="min-h-10 w-full appearance-none rounded-lg border border-[var(--tx-border-strong)] bg-[var(--tx-surface)] py-2 pl-3 pr-9 text-sm text-[var(--tx-text)] transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--tx-accent)] cursor-pointer"
          {...rest}
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tx-text-muted)]"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
