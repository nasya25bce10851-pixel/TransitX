import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Radio,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import Button from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { isRtdbConfigured, rtdbDatabaseUrl } from '../config/firebase';
import {
  SEED_DRIVERS,
  SEED_GPS_RECORDS,
  SEED_NOTIFICATIONS,
  SEED_ORGANIZATIONS,
  SEED_ROUTES,
  SEED_STOPS,
  SEED_TRIPS,
  SEED_VEHICLES,
} from '../data/seedDataset';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { fetchAllGpsRecords, subscribeToGpsLive } from '../services/gpsRealtimeService';
import {
  SEED_BUNDLE,
  fetchFirestoreCollectionSummary,
  runSafeSeedImport,
} from '../services/seedService';
import { validateSeedBundle } from '../utils/validators';

const COLLECTION_TARGETS = [
  { key: 'organizations', label: 'organizations', target: SEED_ORGANIZATIONS.length, roleNote: 'Public / Admin' },
  { key: 'routes', label: 'routes', target: SEED_ROUTES.length, roleNote: 'Public / Driver / Admin' },
  { key: 'stops', label: 'stops', target: SEED_STOPS.length, roleNote: 'Public / Driver / Admin' },
  { key: 'drivers', label: 'drivers', target: SEED_DRIVERS.length, roleNote: 'Admin / Linked UID' },
  { key: 'vehicles', label: 'vehicles', target: SEED_VEHICLES.length, roleNote: '10 Public · 10 Private' },
  { key: 'trips', label: 'trips', target: SEED_TRIPS.length, roleNote: 'Active & Scheduled' },
  { key: 'notifications', label: 'notifications', target: SEED_NOTIFICATIONS.length, roleNote: 'Role Broadcasts' },
  { key: 'users', label: 'users', target: null, roleNote: 'Auth Profiles' },
];

function formatTimestamp(ts) {
  if (!ts) return 'Preview (pending write)';
  if (typeof ts?.toDate === 'function') {
    return ts.toDate().toISOString().replace('T', ' ').slice(0, 19);
  }
  if (typeof ts === 'number') {
    return new Date(ts).toISOString().replace('T', ' ').slice(0, 19);
  }
  return String(ts);
}

function mapOperationalStatus(status) {
  if (status === 'in_service') return { tone: 'nominal', label: 'In Service' };
  if (status === 'delayed') return { tone: 'warning', label: 'Delayed' };
  if (status === 'charging') return { tone: 'charging', label: 'Charging' };
  if (status === 'maintenance') return { tone: 'critical', label: 'Maintenance' };
  return { tone: 'offline', label: 'Standby' };
}

export default function DatabaseSeedPage() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [validationResult, setValidationResult] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [seedReport, setSeedReport] = useState(null);
  const [seedError, setSeedError] = useState('');

  const [rtdbState, setRtdbState] = useState({
    configured: isRtdbConfigured(),
    records: {},
  });

  const [activeTab, setActiveTab] = useState('vehicles');

  const refreshCounts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [fsSummary, gpsResult] = await Promise.all([
        fetchFirestoreCollectionSummary(),
        fetchAllGpsRecords(),
      ]);
      setSummary(fsSummary);
      setRtdbState(gpsResult);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to inspect Firestore collections.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCounts();
    const unsubscribe = subscribeToGpsLive(
      (nextState) => setRtdbState(nextState),
      () => {
        // Ignore RTDB stream errors when unconfigured
      }
    );
    return () => unsubscribe();
  }, [refreshCounts]);

  const handleValidateOnly = () => {
    const res = validateSeedBundle(SEED_BUNDLE);
    setValidationResult(res);
  };

  const handleRunSeed = async () => {
    setSeeding(true);
    setSeedError('');
    setSeedReport(null);
    try {
      const check = validateSeedBundle(SEED_BUNDLE);
      setValidationResult(check);
      if (!check.valid) {
        throw new Error(`Validation failed: ${check.errors[0]}`);
      }
      const report = await runSafeSeedImport();
      setSeedReport(report);
      await refreshCounts();
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : 'Seed import failed.');
    } finally {
      setSeeding(false);
    }
  };

  const liveVehicles = useMemo(() => {
    const stored = summary?.vehicles?.docs || [];
    return stored.length > 0 ? stored : SEED_VEHICLES;
  }, [summary]);

  const vehiclesAreStored = (summary?.vehicles?.docs?.length || 0) > 0;

  const liveRoutes = useMemo(() => {
    const stored = summary?.routes?.docs || [];
    return stored.length > 0 ? stored : SEED_ROUTES;
  }, [summary]);

  const liveStops = useMemo(() => {
    const stored = summary?.stops?.docs || [];
    return stored.length > 0 ? stored : SEED_STOPS;
  }, [summary]);

  const liveDrivers = useMemo(() => {
    const stored = summary?.drivers?.docs || [];
    return stored.length > 0 ? stored : SEED_DRIVERS;
  }, [summary]);

  const liveTrips = useMemo(() => {
    const stored = summary?.trips?.docs || [];
    return stored.length > 0 ? stored : SEED_TRIPS;
  }, [summary]);

  const gpsDisplayEntries = useMemo(() => {
    const liveEntries = Object.entries(rtdbState.records || {});
    if (liveEntries.length > 0) {
      return { source: 'rtdb', rows: liveEntries };
    }
    return { source: 'preview', rows: Object.entries(SEED_GPS_RECORDS) };
  }, [rtdbState.records]);

  return (
    <ControlRoomLayout title="Database Architecture & Seed Console">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header & Safe Import Controls */}
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-warning)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Demonstration Sample Dataset · Never Represented as Live Transit Vehicles</span>
            </div>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Firestore Schema & Idempotent Seed Console
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              Validate schemas and safely import 10 public buses, 10 private/commercial vehicles, 5 routes, 20 stops, 10 drivers, and 5 trips without duplicate records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" icon={ShieldCheck} onClick={handleValidateOnly}>
              Validate Bundle
            </Button>
            <Button variant="secondary" icon={RefreshCw} onClick={refreshCounts} disabled={loading}>
              Refresh Counts
            </Button>
            <Button variant="primary" icon={Upload} onClick={handleRunSeed} disabled={seeding}>
              {seeding ? 'Validating & Importing...' : 'Run Safe Seed Import'}
            </Button>
          </div>
        </div>

        {/* Validation & Import Reports */}
        {validationResult && (
          <div
            className={`rounded-xl border p-4 text-xs ${
              validationResult.valid
                ? 'border-[var(--tx-nominal)]/40 bg-[var(--tx-nominal)]/10 text-[var(--tx-text)]'
                : 'border-[var(--tx-critical)]/40 bg-[var(--tx-critical)]/10 text-[var(--tx-text)]'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-[var(--tx-nominal)] shrink-0" aria-hidden="true" />
              <span>
                {validationResult.valid
                  ? 'Pre-write schema validation passed (all 68 Firestore documents + 20 simulated GPS packets verified).'
                  : `Validation blocked write (${validationResult.errors.length} error(s)).`}
              </span>
            </div>
            {!validationResult.valid && (
              <ul className="mt-2 list-disc pl-5 space-y-1 text-[var(--tx-critical)]">
                {validationResult.errors.slice(0, 6).map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {seedError && (
          <ErrorState title="Seed import halted" description={seedError} onRetry={handleRunSeed} />
        )}

        {seedReport && (
          <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tx-border)] pb-3">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[var(--tx-accent)]" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                  Idempotent Import Summary
                </h2>
              </div>
              <span className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                {seedReport.completedAt}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {seedReport.firestore.map((item) => (
                <div
                  key={item.collection}
                  className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3"
                >
                  <p className="font-mono text-xs font-semibold text-[var(--tx-text)]">
                    /{item.collection}
                  </p>
                  <p className="mt-1 font-mono text-xs text-[var(--tx-text-muted)] tabular-nums">
                    +{item.created} created · {item.skipped} existing skipped
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-3 text-xs text-[var(--tx-text-muted)]">
              Realtime Database: {seedReport.realtimeDb.message}
            </p>
          </section>
        )}

        {/* 8-Collection Status Overview */}
        {loading ? (
          <LoadingState rows={4} label="Inspecting Firestore collection counts..." />
        ) : loadError ? (
          <ErrorState title="Unable to query Firestore" description={loadError} onRetry={refreshCounts} />
        ) : (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {COLLECTION_TARGETS.map((col) => {
              const stat = summary?.[col.key] || { count: 0, sampleCount: 0 };
              return (
                <div
                  key={col.key}
                  className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[var(--tx-text)]">
                      /{col.label}
                    </span>
                    <span className="font-mono text-sm font-bold text-[var(--tx-accent)] tabular-nums">
                      {stat.count}
                      {col.target !== null ? ` / ${col.target}` : ''}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--tx-text-muted)]">{col.roleNote}</p>
                  {stat.error ? (
                    <p className="mt-1 text-[11px] text-[var(--tx-critical)]">{stat.error}</p>
                  ) : (
                    <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                      {stat.sampleCount > 0 ? `${stat.sampleCount} tagged sample` : 'No sample docs stored'}
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {/* Collection Inspector Tabs */}
        <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tx-border)] px-5 py-3.5">
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'vehicles', label: `Vehicles (${liveVehicles.length})` },
                { id: 'routes', label: `Routes & Stops (${liveRoutes.length} / ${liveStops.length})` },
                { id: 'drivers', label: `Drivers & Trips (${liveDrivers.length} / ${liveTrips.length})` },
                { id: 'gps', label: `Realtime GPS (${gpsDisplayEntries.rows.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[var(--tx-accent-soft)] text-[var(--tx-accent)]'
                      : 'text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)] hover:text-[var(--tx-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <span className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
              {vehiclesAreStored ? 'Firestore Live Records (isSampleData: true)' : 'Pre-Import Dataset Preview'}
            </span>
          </div>

          <div className="p-5">
            {activeTab === 'vehicles' && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                      <th className="py-2.5 pr-4">Vehicle ID</th>
                      <th className="py-2.5 pr-4">Registration</th>
                      <th className="py-2.5 pr-4">Type</th>
                      <th className="py-2.5 pr-4">Driver</th>
                      <th className="py-2.5 pr-4">Route</th>
                      <th className="py-2.5 pr-4">Organization</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tx-border)]">
                    {liveVehicles.map((v) => {
                      const mapped = mapOperationalStatus(v.operationalStatus);
                      return (
                        <tr key={v.id} className="hover:bg-[var(--tx-surface-muted)]/40">
                          <td className="py-2.5 pr-4 font-mono font-semibold text-[var(--tx-text)] whitespace-nowrap">
                            {v.id}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[var(--tx-text-muted)] whitespace-nowrap">
                            {v.registrationNumber}
                          </td>
                          <td className="py-2.5 pr-4 text-[var(--tx-text)] whitespace-nowrap">
                            {v.vehicleType} · {v.visibility}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[var(--tx-text-muted)] whitespace-nowrap">
                            {v.assignedDriverId || 'Unassigned'}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[var(--tx-text)] whitespace-nowrap">
                            {v.assignedRouteId}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[var(--tx-text-muted)] whitespace-nowrap">
                            {v.organizationId}
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <StatusIndicator status={mapped.tone} label={mapped.label} compact />
                          </td>
                          <td className="py-2.5 text-right font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums whitespace-nowrap">
                            {formatTimestamp(v.updatedAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'routes' && (
              <div className="space-y-6">
                <div className="overflow-x-auto">
                  <h3 className="mb-2 font-display text-sm font-semibold text-[var(--tx-text)]">
                    5 Sample Routes
                  </h3>
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                        <th className="py-2 pr-4">Route ID</th>
                        <th className="py-2 pr-4">Name</th>
                        <th className="py-2 pr-4">Organization</th>
                        <th className="py-2 pr-4">Mode</th>
                        <th className="py-2 pr-4">Visibility</th>
                        <th className="py-2 text-right">Stops</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--tx-border)]">
                      {liveRoutes.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pr-4 font-mono font-semibold text-[var(--tx-text)]">{r.id}</td>
                          <td className="py-2 pr-4 text-[var(--tx-text)]">{r.name}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)]">{r.organizationId}</td>
                          <td className="py-2 pr-4 text-[var(--tx-text-muted)]">{r.mode}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text)]">{r.visibility}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-[var(--tx-text)]">
                            {r.stopIds?.length || 0}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto">
                  <h3 className="mb-2 font-display text-sm font-semibold text-[var(--tx-text)]">
                    20 Sample Stops
                  </h3>
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                        <th className="py-2 pr-4">Stop ID</th>
                        <th className="py-2 pr-4">Code</th>
                        <th className="py-2 pr-4">Name</th>
                        <th className="py-2 pr-4">Routes</th>
                        <th className="py-2 pr-4">Coordinates</th>
                        <th className="py-2 text-right">Visibility</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--tx-border)]">
                      {liveStops.map((s) => (
                        <tr key={s.id}>
                          <td className="py-2 pr-4 font-mono font-semibold text-[var(--tx-text)]">{s.id}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)]">{s.code}</td>
                          <td className="py-2 pr-4 text-[var(--tx-text)]">{s.name}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)]">
                            {(s.routeIds || []).join(', ')}
                          </td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)] tabular-nums">
                            {s.latitude.toFixed(4)}, {s.longitude.toFixed(4)}
                          </td>
                          <td className="py-2 text-right font-mono text-[var(--tx-text)]">{s.visibility}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'drivers' && (
              <div className="space-y-6">
                <div className="overflow-x-auto">
                  <h3 className="mb-2 font-display text-sm font-semibold text-[var(--tx-text)]">
                    10 Driver Provisioning Records
                  </h3>
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                        <th className="py-2 pr-4">Driver ID</th>
                        <th className="py-2 pr-4">Name & Badge</th>
                        <th className="py-2 pr-4">Organization</th>
                        <th className="py-2 pr-4">Vehicle / Route</th>
                        <th className="py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--tx-border)]">
                      {liveDrivers.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2 pr-4 font-mono font-semibold text-[var(--tx-text)]">{d.id}</td>
                          <td className="py-2 pr-4 text-[var(--tx-text)]">
                            {d.displayName}{' '}
                            <span className="font-mono text-[var(--tx-text-subtle)]">({d.employeeCode})</span>
                          </td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)]">{d.organizationId}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text)]">
                            {d.assignedVehicleId} · {d.assignedRouteId}
                          </td>
                          <td className="py-2 text-right font-mono text-[var(--tx-text-muted)]">{d.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="overflow-x-auto">
                  <h3 className="mb-2 font-display text-sm font-semibold text-[var(--tx-text)]">
                    5 Sample Trips
                  </h3>
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                        <th className="py-2 pr-4">Trip ID</th>
                        <th className="py-2 pr-4">Vehicle</th>
                        <th className="py-2 pr-4">Route</th>
                        <th className="py-2 pr-4">Driver</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 text-right">Stop Index</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--tx-border)]">
                      {liveTrips.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2 pr-4 font-mono font-semibold text-[var(--tx-text)]">{t.id}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text)]">{t.vehicleId}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)]">{t.routeId}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)]">{t.driverId}</td>
                          <td className="py-2 pr-4 font-mono text-[var(--tx-text)]">{t.status}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-[var(--tx-text)]">
                            {t.currentStopIndex} (+{t.delayMinutes}m)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'gps' && (
              <div className="space-y-4">
                <div className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3.5 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-[var(--tx-text)]">
                    <Radio className="h-4 w-4 text-[var(--tx-accent)]" aria-hidden="true" />
                    <span>
                      {rtdbState.configured
                        ? `Realtime Database connected (${rtdbDatabaseUrl})`
                        : 'Realtime Database URL not configured yet — showing validated simulated GPS schema preview'}
                    </span>
                  </div>
                  {!rtdbState.configured && (
                    <p className="mt-1 text-[var(--tx-text-muted)]">
                      Enable Realtime Database in Firebase Console for project analog-partition-r1w5c, deploy database.rules.json, and set VITE_FIREBASE_DATABASE_URL to sync /gps_live packets.
                    </p>
                  )}
                </div>

                {gpsDisplayEntries.rows.length === 0 ? (
                  <EmptyState
                    title="No GPS records found"
                    description="Run Safe Seed Import to populate simulated vehicle telemetry."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                          <th className="py-2 pr-4">Vehicle ID</th>
                          <th className="py-2 pr-4">Coordinates</th>
                          <th className="py-2 pr-4 text-right">Speed</th>
                          <th className="py-2 pr-4 text-right">Heading</th>
                          <th className="py-2 pr-4 text-right">Accuracy</th>
                          <th className="py-2 pr-4">Active Trip</th>
                          <th className="py-2 text-right">GPS Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--tx-border)]">
                        {gpsDisplayEntries.rows.map(([vehicleId, pkt]) => (
                          <tr key={vehicleId}>
                            <td className="py-2 pr-4 font-mono font-semibold text-[var(--tx-text)]">
                              {vehicleId}
                            </td>
                            <td className="py-2 pr-4 font-mono text-[var(--tx-text-muted)] tabular-nums">
                              {Number(pkt.latitude).toFixed(4)}, {Number(pkt.longitude).toFixed(4)}
                            </td>
                            <td className="py-2 pr-4 text-right font-mono tabular-nums text-[var(--tx-text)]">
                              {pkt.speed} km/h
                            </td>
                            <td className="py-2 pr-4 text-right font-mono tabular-nums text-[var(--tx-text-muted)]">
                              {pkt.heading}°
                            </td>
                            <td className="py-2 pr-4 text-right font-mono tabular-nums text-[var(--tx-text-muted)]">
                              ±{pkt.accuracy}m
                            </td>
                            <td className="py-2 pr-4 font-mono text-[var(--tx-text)]">
                              {pkt.activeTripId || '—'}
                            </td>
                            <td className="py-2 text-right font-mono text-[var(--tx-warning)]">
                              {pkt.gpsSource}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </ControlRoomLayout>
  );
}
