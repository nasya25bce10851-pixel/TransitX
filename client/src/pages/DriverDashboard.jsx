import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Battery,
  CheckCircle2,
  Clock,
  Compass,
  Gauge,
  History,
  Info,
  MapPin,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  Square,
} from 'lucide-react';
import MapCanvas from '../components/map/MapCanvas';
import Button from '../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { fetchDriverAssignment } from '../services/api';
import {
  DEFAULT_GPS_UPDATE_INTERVAL_MS,
  createBrowserGpsWatcher,
  createDevSimulatedGpsGenerator,
  queryGeolocationPermission,
} from '../services/browserGpsTracker';
import {
  endDriverTrip,
  loadDriverWorkspace,
  publishAuthorizedGpsUpdate,
  startDriverTrip,
  updateActiveTripProgress,
} from '../services/driverTripService';

function formatTimestamp(ts) {
  if (!ts) return '—';
  if (typeof ts?.toDate === 'function') {
    return ts.toDate().toISOString().replace('T', ' ').slice(0, 19);
  }
  if (typeof ts === 'number') {
    return new Date(ts).toISOString().replace('T', ' ').slice(0, 19);
  }
  if (typeof ts === 'string') {
    return ts.replace('T', ' ').slice(0, 19);
  }
  return '—';
}

export default function DriverDashboard() {
  const { firebaseUser, profile, role, getIdToken } = useAuth();
  const isDev = import.meta.env.DEV;

  const [serverAssignment, setServerAssignment] = useState(null);
  const [serverError, setServerError] = useState('');

  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  // GPS tracking & simulation state
  const [gpsMode, setGpsMode] = useState('real'); // 'real' | 'simulated'
  const [gpsSharingActive, setGpsSharingActive] = useState(false);
  const [permissionState, setPermissionState] = useState('checking');
  const [gpsStatus, setGpsStatus] = useState({
    state: 'idle',
    reconnectAttempts: 0,
    message: 'GPS sharing starts automatically when a trip begins.',
  });
  const [latestPosition, setLatestPosition] = useState(null);
  const [syncInfo, setSyncInfo] = useState({
    count: 0,
    lastSyncedAt: '',
    lastNote: '',
    lastError: '',
  });

  const watcherRef = useRef(null);
  const simulatorRef = useRef(null);

  const stopAllGpsTrackers = useCallback(() => {
    if (watcherRef.current) {
      watcherRef.current.stop();
      watcherRef.current = null;
    }
    if (simulatorRef.current) {
      simulatorRef.current.stop();
      simulatorRef.current = null;
    }
    setGpsSharingActive(false);
  }, []);

  // Cleanup GPS watchers reliably on unmount
  useEffect(() => {
    return () => {
      if (watcherRef.current) watcherRef.current.stop();
      if (simulatorRef.current) simulatorRef.current.stop();
    };
  }, []);

  useEffect(() => {
    queryGeolocationPermission().then(setPermissionState);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      let assignmentData = null;
      try {
        const token = await getIdToken();
        if (token) {
          assignmentData = await fetchDriverAssignment(token);
          setServerAssignment(assignmentData);
          setServerError('');
        }
      } catch (err) {
        setServerError(err instanceof Error ? err.message : 'Server assignment verification failed.');
      }

      const assignedVehicleId =
        assignmentData?.assignedVehicleId || profile?.assignedVehicleId || '';
      const assignedRouteId =
        assignmentData?.assignedRouteId || profile?.assignedRouteId || '';

      const ws = await loadDriverWorkspace({
        userUid: firebaseUser?.uid || null,
        role: role || 'driver',
        assignedVehicleId,
        assignedRouteId,
      });
      setWorkspace(ws);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load driver workspace.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, firebaseUser?.uid, role, profile?.assignedVehicleId, profile?.assignedRouteId]);

  useEffect(() => {
    refreshWorkspace();
  }, [refreshWorkspace]);

  const vehicle = workspace?.vehicle || null;
  const route = workspace?.route || null;
  const stops = workspace?.stops || [];
  const activeTrip = workspace?.activeTrip || null;
  const tripHistory = workspace?.tripHistory || [];
  const assignedVehicleId =
    serverAssignment?.assignedVehicleId || profile?.assignedVehicleId || '';

  const publishPosition = useCallback(
    async (pos) => {
      setLatestPosition(pos);
      if (!vehicle || !firebaseUser) return;

      try {
        const token = await getIdToken();
        if (!token) return;
        const result = await publishAuthorizedGpsUpdate({
          idToken: token,
          userUid: firebaseUser.uid,
          role: role || 'driver',
          assignedVehicleId,
          vehicle,
          activeTripId: activeTrip?.id || '',
          position: pos,
        });
        setSyncInfo((prev) => ({
          count: prev.count + 1,
          lastSyncedAt: new Date().toLocaleTimeString(),
          lastNote: result.rtdbNote,
          lastError: '',
        }));
      } catch (err) {
        setSyncInfo((prev) => ({
          ...prev,
          lastError: err instanceof Error ? err.message : 'Unable to authorize GPS update.',
        }));
      }
    },
    [vehicle, firebaseUser, getIdToken, role, assignedVehicleId, activeTrip?.id]
  );

  // Start or restart appropriate GPS source when gpsSharingActive is enabled
  useEffect(() => {
    if (!gpsSharingActive || !vehicle) {
      return undefined;
    }

    if (watcherRef.current) {
      watcherRef.current.stop();
      watcherRef.current = null;
    }
    if (simulatorRef.current) {
      simulatorRef.current.stop();
      simulatorRef.current = null;
    }

    if (gpsMode === 'simulated' && isDev) {
      setGpsStatus({
        state: 'simulated',
        reconnectAttempts: 0,
        message: 'Development-only simulated GPS active (gpsSource: simulated).',
      });
      const sim = createDevSimulatedGpsGenerator({
        routeStops: stops,
        intervalMs: DEFAULT_GPS_UPDATE_INTERVAL_MS,
        onPosition: (pos) => publishPosition(pos),
      });
      simulatorRef.current = sim;
      sim.start();
    } else {
      const watcher = createBrowserGpsWatcher({
        updateIntervalMs: DEFAULT_GPS_UPDATE_INTERVAL_MS,
        onStatusChange: (next) => {
          setGpsStatus(next);
          if (next.state === 'denied') setPermissionState('denied');
          else if (next.state === 'active') setPermissionState('granted');
        },
        onPosition: (pos) => publishPosition(pos),
        onError: () => {
          queryGeolocationPermission().then(setPermissionState);
        },
      });
      watcherRef.current = watcher;
      watcher.start();
    }

    return () => {
      if (watcherRef.current) {
        watcherRef.current.stop();
        watcherRef.current = null;
      }
      if (simulatorRef.current) {
        simulatorRef.current.stop();
        simulatorRef.current = null;
      }
    };
  }, [gpsSharingActive, gpsMode, isDev, vehicle, stops, publishPosition]);

  // If returning to dashboard while an active trip already exists in Firestore, resume foreground GPS option smoothly
  useEffect(() => {
    if (activeTrip && !gpsSharingActive) {
      setGpsSharingActive(true);
    }
  }, [activeTrip?.id]);

  const handleStartTrip = async () => {
    if (!vehicle || !route || !firebaseUser) return;
    setActionBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      const createdTrip = await startDriverTrip({
        userUid: firebaseUser.uid,
        role: role || 'driver',
        assignedVehicleId,
        vehicle,
        route,
        firestoreVehicleExists: workspace?.firestoreVehicleExists,
      });

      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              vehicle: { ...prev.vehicle, operationalStatus: 'in_service' },
              activeTrip: createdTrip,
            }
          : prev
      );
      setGpsSharingActive(true);
      setActionNotice(
        `Trip ${createdTrip.id} started on ${vehicle.id}. Foreground GPS sharing enabled.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start trip.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleEndTrip = async () => {
    if (!activeTrip || !vehicle) return;
    setActionBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      stopAllGpsTrackers();
      await endDriverTrip({
        tripId: activeTrip.id,
        vehicleId: vehicle.id,
        firestoreVehicleExists: workspace?.firestoreVehicleExists,
      });

      const completedCopy = {
        ...activeTrip,
        status: 'completed',
        endedAt: new Date().toISOString(),
      };

      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              vehicle: { ...prev.vehicle, operationalStatus: 'standby' },
              activeTrip: null,
              tripHistory: [completedCopy, ...(prev.tripHistory || [])],
            }
          : prev
      );
      setActionNotice(`Trip ${activeTrip.id} completed and GPS sharing stopped.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to end trip.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdvanceStop = async () => {
    if (!activeTrip || !stops.length) return;
    const nextIdx =
      activeTrip.currentStopIndex < stops.length - 1 ? activeTrip.currentStopIndex + 1 : 0;
    setActionBusy(true);
    setActionError('');
    try {
      await updateActiveTripProgress({
        tripId: activeTrip.id,
        currentStopIndex: nextIdx,
        delayMinutes: activeTrip.delayMinutes || 0,
        status: activeTrip.status,
        vehicleId: vehicle?.id,
        firestoreVehicleExists: workspace?.firestoreVehicleExists,
      });
      setWorkspace((prev) =>
        prev && prev.activeTrip
          ? { ...prev, activeTrip: { ...prev.activeTrip, currentStopIndex: nextIdx } }
          : prev
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update stop progress.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleDelay = async () => {
    if (!activeTrip) return;
    const nextDelay = activeTrip.delayMinutes > 0 ? 0 : 5;
    const nextStatus = nextDelay > 0 ? 'delayed' : 'in_progress';
    setActionBusy(true);
    setActionError('');
    try {
      await updateActiveTripProgress({
        tripId: activeTrip.id,
        currentStopIndex: activeTrip.currentStopIndex || 0,
        delayMinutes: nextDelay,
        status: nextStatus,
        vehicleId: vehicle?.id,
        firestoreVehicleExists: workspace?.firestoreVehicleExists,
      });
      setWorkspace((prev) =>
        prev && prev.activeTrip
          ? {
              ...prev,
              vehicle: {
                ...prev.vehicle,
                operationalStatus: nextStatus === 'delayed' ? 'delayed' : 'in_service',
              },
              activeTrip: {
                ...prev.activeTrip,
                delayMinutes: nextDelay,
                status: nextStatus,
              },
            }
          : prev
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update delay flag.');
    } finally {
      setActionBusy(false);
    }
  };

  const currentStopIdx = activeTrip?.currentStopIndex || 0;
  const currentStop = stops[currentStopIdx] || stops[0] || null;

  const mapVehicles = useMemo(() => {
    if (!vehicle || !latestPosition) return [];
    return [
      {
        ...vehicle,
        uiStatus: activeTrip?.status === 'delayed' ? 'warning' : 'nominal',
        gpsStatus: latestPosition.gpsSource === 'real' ? 'real' : 'simulated',
        coords: [latestPosition.latitude, latestPosition.longitude],
      },
    ];
  }, [vehicle, latestPosition, activeTrip?.status]);

  return (
    <ControlRoomLayout title="Driver Console">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* RBAC Verification Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--tx-text-muted)]">
            <ShieldCheck className="h-4 w-4 text-[var(--tx-accent)] shrink-0" aria-hidden="true" />
            <span>
              {serverError
                ? `Backend check notice: ${serverError}`
                : serverAssignment
                  ? `Driver authorization verified (${serverAssignment.role}) via /api/driver/assignment`
                  : 'Verifying driver vehicle assignment...'}
            </span>
          </div>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refreshWorkspace}>
            Refresh Shift Data
          </Button>
        </div>

        {loading ? (
          <LoadingState rows={5} label="Loading assigned vehicle, route, and trip history..." />
        ) : loadError ? (
          <ErrorState
            title="Unable to load driver workspace"
            description={loadError}
            onRetry={refreshWorkspace}
          />
        ) : !vehicle ? (
          <EmptyState
            title="No Vehicle Assigned"
            description="Your driver account does not have an assignedVehicleId yet. Ask an Administrator to assign your vehicle and route in the Admin Dashboard."
          />
        ) : (
          <>
            {!workspace?.firestoreVehicleExists && (
              <div className="rounded-xl border border-[var(--tx-warning)]/40 bg-[var(--tx-warning-soft)] p-3.5 text-xs text-[var(--tx-text)]">
                Vehicle <span className="font-mono font-semibold">{vehicle.id}</span> is currently a pre-seed preview. Have an Admin run <span className="font-semibold">Database Seed</span> so live trips persist to Firestore.
              </div>
            )}

            {actionError && (
              <div className="rounded-xl border border-red-500/40 bg-[var(--tx-critical-soft)] p-3.5 text-xs text-[var(--tx-text)]">
                {actionError}
              </div>
            )}

            {actionNotice && (
              <div className="rounded-xl border border-emerald-500/40 bg-[var(--tx-nominal-soft)] p-3.5 text-xs text-[var(--tx-text)]">
                {actionNotice}
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Column: Vehicle Summary, Large Start/End Controls, GPS Telemetry */}
              <div className="space-y-5 lg:col-span-6">
                {/* Assigned Vehicle & Route Card */}
                <section className="rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-[var(--tx-text-muted)]">
                        Assigned Vehicle · {vehicle.registrationNumber}
                      </p>
                      <h1 className="mt-1 font-display text-2xl font-bold text-[var(--tx-text)]">
                        {vehicle.id} · {vehicle.model}
                      </h1>
                      <p className="mt-1 text-sm font-medium text-[var(--tx-accent)]">
                        {route ? `${route.code} · ${route.name}` : 'No assigned route'}
                      </p>
                    </div>

                    <StatusIndicator
                      status={
                        !activeTrip
                          ? 'offline'
                          : activeTrip.status === 'delayed'
                            ? 'warning'
                            : 'nominal'
                      }
                      label={
                        !activeTrip
                          ? 'Standby'
                          : activeTrip.status === 'delayed'
                            ? `Delayed +${activeTrip.delayMinutes}m`
                            : 'Trip Active'
                      }
                    />
                  </div>

                  <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--tx-border)] pt-4">
                    <div>
                      <dt className="text-xs text-[var(--tx-text-muted)]">Current Trip</dt>
                      <dd className="mt-1 font-mono text-xs font-semibold text-[var(--tx-text)] truncate">
                        {activeTrip ? activeTrip.id : 'Not started'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--tx-text-muted)]">Next Stop</dt>
                      <dd className="mt-1 text-xs font-semibold text-[var(--tx-text)] truncate">
                        {currentStop ? currentStop.name : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="flex items-center gap-1 text-xs text-[var(--tx-text-muted)]">
                        <Battery className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Charge</span>
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                        {vehicle.batteryPct}%
                      </dd>
                    </div>
                  </dl>
                </section>

                {/* Mobile-First Large Trip Controls */}
                <section className="rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <h2 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                    Trip Dispatch & Cab Controls
                  </h2>
                  <p className="mt-1 text-xs text-[var(--tx-text-muted)]">
                    Starting a trip creates a Firestore trip record, marks {vehicle.id} in service, and begins authorized GPS sharing.
                  </p>

                  <div className="mt-4 grid gap-3">
                    {!activeTrip ? (
                      <Button
                        size="lg"
                        variant="nominal"
                        icon={Play}
                        loading={actionBusy}
                        onClick={handleStartTrip}
                        className="min-h-14 w-full text-base"
                      >
                        Start Trip & Begin GPS Sharing
                      </Button>
                    ) : (
                      <>
                        <Button
                          size="lg"
                          variant="primary"
                          icon={SkipForward}
                          disabled={actionBusy}
                          onClick={handleAdvanceStop}
                          className="min-h-13 w-full"
                        >
                          {currentStopIdx >= stops.length - 1
                            ? `Loop Complete (${currentStop?.name || 'End'})`
                            : `Confirm Arrival: ${currentStop?.name || 'Next Stop'}`}
                        </Button>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Button
                            size="lg"
                            variant="secondary"
                            icon={AlertTriangle}
                            disabled={actionBusy}
                            onClick={handleToggleDelay}
                            className="min-h-12 w-full"
                          >
                            {activeTrip.delayMinutes > 0 ? 'Clear +5m Delay' : 'Flag +5m Delay'}
                          </Button>

                          <Button
                            size="lg"
                            variant="critical"
                            icon={Square}
                            loading={actionBusy}
                            onClick={handleEndTrip}
                            className="min-h-12 w-full"
                          >
                            End Trip & Stop GPS
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </section>

                {/* GPS Sharing & Browser Limitation Card */}
                <section className="rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--tx-border)] pb-3">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                        GPS Telemetry Feed
                      </h2>
                      <p className="font-mono text-[11px] text-[var(--tx-text-muted)]">
                        Permission: {permissionState} · Interval: {DEFAULT_GPS_UPDATE_INTERVAL_MS / 1000}s
                      </p>
                    </div>
                    <StatusIndicator
                      status={
                        !gpsSharingActive
                          ? 'offline'
                          : gpsMode === 'simulated'
                            ? 'warning'
                            : gpsStatus.state === 'active'
                              ? 'nominal'
                              : gpsStatus.state === 'denied' || gpsStatus.state === 'unavailable'
                                ? 'critical'
                                : 'warning'
                      }
                      label={
                        !gpsSharingActive
                          ? 'GPS Stopped'
                          : gpsMode === 'simulated'
                            ? 'Dev Simulated GPS'
                            : gpsStatus.state === 'active'
                              ? 'Actual Browser GPS'
                              : gpsStatus.state
                      }
                    />
                  </div>

                  {/* Real Browser GPS vs Development-Only Simulated GPS Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGpsMode('real')}
                      className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                        gpsMode === 'real'
                          ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)] text-[var(--tx-accent)]'
                          : 'border-[var(--tx-border)] bg-[var(--tx-bg)] text-[var(--tx-text-muted)]'
                      }`}
                    >
                      Actual Browser GPS (Real)
                    </button>

                    {isDev && (
                      <button
                        type="button"
                        onClick={() => setGpsMode('simulated')}
                        className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                          gpsMode === 'simulated'
                            ? 'border-[var(--tx-warning)] bg-[var(--tx-warning-soft)] text-[var(--tx-warning)]'
                            : 'border-[var(--tx-border)] bg-[var(--tx-bg)] text-[var(--tx-text-muted)]'
                        }`}
                      >
                        Dev Simulated GPS (Test Only)
                      </button>
                    )}
                  </div>

                  <div className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-medium text-[var(--tx-text)]">
                        <Radio className="h-3.5 w-3.5 text-[var(--tx-accent)] shrink-0" aria-hidden="true" />
                        <span>{gpsStatus.message}</span>
                      </span>
                      {gpsSharingActive && gpsMode === 'real' && (
                        <button
                          type="button"
                          onClick={() => watcherRef.current?.retryNow()}
                          className="font-mono text-[11px] text-[var(--tx-accent)] hover:underline shrink-0 cursor-pointer"
                        >
                          Retry Watch
                        </button>
                      )}
                    </div>

                    {latestPosition && (
                      <dl className="grid grid-cols-2 gap-2 border-t border-[var(--tx-border)] pt-2 sm:grid-cols-4">
                        <div>
                          <dt className="text-[10px] text-[var(--tx-text-subtle)]">Coords</dt>
                          <dd className="font-mono text-[11px] text-[var(--tx-text)] tabular-nums">
                            {latestPosition.latitude.toFixed(4)}, {latestPosition.longitude.toFixed(4)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-[var(--tx-text-subtle)]">Speed / Hdg</dt>
                          <dd className="font-mono text-[11px] text-[var(--tx-text)] tabular-nums">
                            {latestPosition.speed} km/h · {latestPosition.heading}°
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-[var(--tx-text-subtle)]">Accuracy</dt>
                          <dd className="font-mono text-[11px] text-[var(--tx-text)] tabular-nums">
                            ±{latestPosition.accuracy}m
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] text-[var(--tx-text-subtle)]">Source</dt>
                          <dd
                            className={`font-mono text-[11px] font-semibold ${
                              latestPosition.gpsSource === 'real'
                                ? 'text-[var(--tx-nominal)]'
                                : 'text-[var(--tx-warning)]'
                            }`}
                          >
                            {latestPosition.gpsSource === 'real' ? 'REAL GPS' : 'SIMULATED'}
                          </dd>
                        </div>
                      </dl>
                    )}

                    {syncInfo.count > 0 && (
                      <p className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                        Updates published: {syncInfo.count} (last {syncInfo.lastSyncedAt}) · {syncInfo.lastNote}
                      </p>
                    )}
                    {syncInfo.lastError && (
                      <p className="text-[11px] text-[var(--tx-critical)]">{syncInfo.lastError}</p>
                    )}
                  </div>

                  {/* Honest Foreground Browser GPS Limitation Notice */}
                  <div className="flex items-start gap-2 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 text-[11px] leading-relaxed text-[var(--tx-text-muted)]">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--tx-accent)]" aria-hidden="true" />
                    <span>
                      <strong>Foreground Tracking Notice:</strong> Browser-based GPS tracking (<code className="font-mono">navigator.geolocation.watchPosition</code>) generally cannot continue when the browser is closed, minimized, or the device suspends the page. Keep this tab active in the foreground during trips.
                    </span>
                  </div>
                </section>
              </div>

              {/* Right Column: Live Map, Stop Manifest & Trip History */}
              <div className="space-y-5 lg:col-span-6">
                {/* Corridor Map Preview */}
                {route && (
                  <div className="overflow-hidden rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                    <div className="flex items-center justify-between border-b border-[var(--tx-border)] px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tx-text)]">
                        <Compass className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
                        <span>Corridor Map · {route.code}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--tx-text-muted)]">
                        <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{latestPosition ? `${latestPosition.speed} km/h` : 'Awaiting fix'}</span>
                      </span>
                    </div>
                    <MapCanvas
                      routes={[{ ...route, orderedStops: stops }]}
                      stops={stops}
                      vehicles={mapVehicles}
                      selectedVehicleId={vehicle.id}
                      selectedRouteId={route.id}
                      className="h-60 w-full"
                    />
                  </div>
                )}

                {/* Route Stop Manifest */}
                <section className="rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                        Route Stop Manifest
                      </h2>
                      <p className="text-xs text-[var(--tx-text-muted)]">
                        Stop {currentStopIdx + 1} of {stops.length || 1} · {route?.mode || 'Transit'}
                      </p>
                    </div>
                    <span className="font-mono text-xs text-[var(--tx-text-muted)] tabular-nums">
                      Headway {route?.headwayMinutes || 10}m
                    </span>
                  </div>

                  {stops.length === 0 ? (
                    <div className="mt-4">
                      <EmptyState
                        title="No stops linked"
                        description="No ordered stops found for this route."
                      />
                    </div>
                  ) : (
                    <ul className="mt-3 divide-y divide-[var(--tx-border)]">
                      {stops.map((stop, idx) => {
                        const isDone = activeTrip && idx < currentStopIdx;
                        const isCurrent = activeTrip && idx === currentStopIdx;
                        return (
                          <li key={stop.id} className="flex items-center justify-between gap-3 py-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold ${
                                  isCurrent
                                    ? 'bg-[var(--tx-accent)] text-white'
                                    : isDone
                                      ? 'bg-[var(--tx-nominal-soft)] text-[var(--tx-nominal)]'
                                      : 'bg-[var(--tx-surface-muted)] text-[var(--tx-text-muted)]'
                                }`}
                              >
                                0{idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p
                                  className={`truncate text-sm font-medium ${
                                    isDone
                                      ? 'text-[var(--tx-text-muted)] line-through'
                                      : 'text-[var(--tx-text)]'
                                  }`}
                                >
                                  {stop.name}
                                </p>
                                <p className="flex items-center gap-1 text-[11px] text-[var(--tx-text-subtle)]">
                                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span>
                                    {isCurrent
                                      ? 'Next arrival target'
                                      : isDone
                                        ? 'Departed'
                                        : stop.zone}
                                  </span>
                                </p>
                              </div>
                            </div>
                            <span className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                              {stop.code}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {/* Trip History */}
                <section className="rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                    <div className="flex items-center gap-2">
                      <History className="h-4 w-4 text-[var(--tx-accent)]" aria-hidden="true" />
                      <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                        Trip History
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-[var(--tx-text-muted)] tabular-nums">
                      {tripHistory.length} recorded
                    </span>
                  </div>

                  {tripHistory.length === 0 ? (
                    <div className="mt-4">
                      <EmptyState
                        title="No completed trips yet"
                        description="Start and end a trip to record shift completion history in Firestore."
                      />
                    </div>
                  ) : (
                    <ul className="mt-3 divide-y divide-[var(--tx-border)]">
                      {tripHistory.slice(0, 8).map((t) => (
                        <li
                          key={t.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                        >
                          <div>
                            <p className="font-mono font-semibold text-[var(--tx-text)]">
                              {t.id} · {t.routeId}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>
                                {formatTimestamp(t.startedAt)} → {formatTimestamp(t.endedAt || t.updatedAt)}
                              </span>
                            </p>
                          </div>
                          <StatusIndicator
                            status={t.status === 'completed' ? 'nominal' : 'warning'}
                            label={t.status}
                            compact
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </ControlRoomLayout>
  );
}
