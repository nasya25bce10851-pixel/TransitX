import { useMemo, useState } from 'react';
import { ArrowRight, Bell, Check, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import Button from '../components/ui/Button';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { usePassengerTransit } from '../hooks/usePassengerTransit';
import ControlRoomLayout from '../layouts/ControlRoomLayout';

function mapSeverityStatus(severity) {
  if (severity === 'critical') return { status: 'critical', label: 'Critical' };
  if (severity === 'warning') return { status: 'warning', label: 'Warning' };
  return { status: 'nominal', label: 'Service Info' };
}

export default function NotificationsPage() {
  const { loading, error, reload, snapshot, transit, markRead, markAllRead } =
    usePassengerTransit({ includePrivate: false });

  const [severityFilter, setSeverityFilter] = useState('all');
  const [readFilter, setReadFilter] = useState('all');

  const notifications = transit.notifications || [];

  const filteredNotifications = useMemo(() => {
    return notifications.filter((item) => {
      if (severityFilter !== 'all' && item.severity !== severityFilter) return false;
      if (readFilter === 'unread' && item.read) return false;
      if (readFilter === 'read' && !item.read) return false;
      return true;
    });
  }, [notifications, severityFilter, readFilter]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <ControlRoomLayout title="Service Notifications">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Service Alerts & Notifications
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              {snapshot?.firestoreSeeded
                ? 'Synced from Firestore /notifications'
                : 'Showing demonstration service notices (seed Firestore to persist live notices)'}{' '}
              · {unreadCount} unread
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={reload}>
              Refresh
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={Check}
              onClick={markAllRead}
              disabled={unreadCount === 0}
            >
              Mark All Read
            </Button>
          </div>
        </div>

        <div className="grid gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4 sm:grid-cols-2">
          <SelectDropdown
            id="notif-severity-filter"
            label="Severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Severities' },
              { value: 'critical', label: 'Critical Alerts' },
              { value: 'warning', label: 'Schedule Warnings' },
              { value: 'info', label: 'Service Information' },
            ]}
          />

          <SelectDropdown
            id="notif-read-filter"
            label="Status"
            value={readFilter}
            onChange={(e) => setReadFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All Notices' },
              { value: 'unread', label: 'Unread Only' },
              { value: 'read', label: 'Read Only' },
            ]}
          />
        </div>

        {loading ? (
          <LoadingState rows={4} label="Loading service notifications..." />
        ) : error ? (
          <ErrorState
            title="Unable to load notifications"
            description={error}
            onRetry={reload}
          />
        ) : filteredNotifications.length === 0 ? (
          <EmptyState
            title="No notifications in current filter"
            description="Switch severity or read filters to view other service notices."
            actionLabel="Show All Notices"
            onAction={() => {
              setSeverityFilter('all');
              setReadFilter('all');
            }}
          />
        ) : (
          <div className="space-y-3">
            {filteredNotifications.map((item) => {
              const meta = mapSeverityStatus(item.severity);
              return (
                <article
                  key={item.id}
                  className={`rounded-xl border p-5 transition-colors ${
                    item.read
                      ? 'border-[var(--tx-border)] bg-[var(--tx-surface)] opacity-85'
                      : 'border-[var(--tx-accent)]/50 bg-[var(--tx-surface)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <StatusIndicator status={meta.status} label={meta.label} compact />
                      <span className="font-mono text-xs text-[var(--tx-text-subtle)]">
                        {item.id} · {item.targetRole}
                        {item.isSampleData ? ' · Sample' : ''}
                      </span>
                    </div>

                    {!item.read ? (
                      <button
                        type="button"
                        onClick={() => markRead(item)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--tx-accent)] hover:underline cursor-pointer"
                      >
                        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mark read</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--tx-nominal)]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Read</span>
                      </span>
                    )}
                  </div>

                  <h2 className="mt-2.5 font-display text-base font-semibold text-[var(--tx-text)]">
                    {item.title}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--tx-text-muted)]">
                    {item.message}
                  </p>

                  {item.relatedVehicleId && (
                    <div className="mt-3 border-t border-[var(--tx-border)] pt-3 text-xs">
                      <Link
                        to={`/trips/vehicle/${item.relatedVehicleId}`}
                        className="inline-flex items-center gap-1 font-medium text-[var(--tx-accent)] hover:underline"
                      >
                        <span>View Vehicle {item.relatedVehicleId} Trip</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </ControlRoomLayout>
  );
}
