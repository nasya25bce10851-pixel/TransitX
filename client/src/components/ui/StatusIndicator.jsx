import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  OctagonAlert,
  PauseCircle,
} from 'lucide-react';

const STATUS_MAP = {
  nominal: {
    icon: CheckCircle2,
    textClass: 'text-[var(--tx-nominal)]',
    bgClass: 'bg-[var(--tx-nominal-soft)]',
    defaultLabel: 'Nominal',
  },
  warning: {
    icon: AlertTriangle,
    textClass: 'text-[var(--tx-warning)]',
    bgClass: 'bg-[var(--tx-warning-soft)]',
    defaultLabel: 'Delayed',
  },
  critical: {
    icon: OctagonAlert,
    textClass: 'text-[var(--tx-critical)]',
    bgClass: 'bg-[var(--tx-critical-soft)]',
    defaultLabel: 'Alert',
  },
  charging: {
    icon: BatteryCharging,
    textClass: 'text-[var(--tx-accent)]',
    bgClass: 'bg-[var(--tx-accent-soft)]',
    defaultLabel: 'Charging',
  },
  offline: {
    icon: PauseCircle,
    textClass: 'text-[var(--tx-text-muted)]',
    bgClass: 'bg-[var(--tx-surface-muted)]',
    defaultLabel: 'Standby',
  },
};

export default function StatusIndicator({ status = 'nominal', label, compact = false }) {
  const config = STATUS_MAP[status] || STATUS_MAP.nominal;
  const Icon = config.icon;
  const text = label || config.defaultLabel;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
      } ${config.bgClass} ${config.textClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
