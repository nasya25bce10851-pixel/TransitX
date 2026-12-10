import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Compass,
  Gauge,
  History,
  Pause,
  Play,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import MapCanvas from '../components/map/MapCanvas';
import Button from '../components/ui/Button';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import { usePassengerTransit } from '../hooks/usePassengerTransit';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { publishTelemetryStreamBatch } from '../services/gpsRealtimeService';
import { createMultiVehicleSimulator } from '../services/multiVehicleSimulator';
import { formatLastSeen } from '../utils/alertEngine';
import { ETA_DISCLAIMER, getUpcomingStopsWithEta } from '../utils/etaCalculator';

function mapConnectionUi(connectionStatus, forceGpsUnavailable, hasRealGps) {
  if (forceGpsUnavailable) return { status: 'critical', label: 'GPS Signal Unavailable' };
  if (hasRealGps && connectionStatus === 'connected') return { status: 'nominal', label: 'Live RTDB Connected' };
  if (connectionStatus === 'reconnecting') return { status: 'warning', label: 'Reconnecting RTDB...' };
  if (connectionStatus === 'simulated_stream' || !hasRealGps) return { status: 'charging', label: 'Simulated Live Stream' };
  return { status: 'nominal', label: 'Telemetry Active' };
}

export default function LiveTrackingPage() {
  const { role } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const canSeePrivate = role === 'admin' || role === 'driver';

  // 3 Unified viewing modes: 'public' | 'private' | 'all'
  const [viewingMode, setViewingMode] = useState(canSeePrivate ? 'all' : 'public');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const {
    loading,
    error,
    reload,
    reconnectNow,
    transit,
    forceGpsUnavailable,
    setForceGpsUnavailable,
  } = usePassengerTransit({ includePrivate: canSeePrivate });

  const [isSimPlaying, setIsSimPlaying] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [selectedVehicleId, setSelectedVehicleId] = useState(
    searchParams.get('vehicle') || null
  );

  const simulatorRef = useRef(null);
  const routesByIdRef = useRef(transit.routesById);
  const stopsByIdRef = useRef(transit.stopsById);
  const tripsRef = useRef(transit.trips);
  const vehiclesRef = useRef(transit.vehicles);

  useEffect(() => {
    routesByIdRef.current = transit.routesById;
    stopsByIdRef.current = transit.stopsById;
    tripsRef.current = transit.trips;
    vehiclesRef.current = transit.vehicles;
  }, [transit.routesById, transit.stopsById, transit.trips, transit.vehicles]);

  useEffect(() => {
    if (!canSeePrivate && viewingMode !== 'public') {
      setViewingMode('public');
    }
  }, [canSeePrivate, viewingMode]);

  // Live clock tick for fresh last-seen timestamps without reloading page
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 2000);
    return () => clearInterval(id);
  }, []);

  const simCandidateKey = useMemo(
    () =>
      (transit.vehicles || [])
        .filter((v) => v.gpsStatus !== 'real')
        .map((v) => `${v.id}:${v.gpsStatus}`)
        .join(','),
    [transit.vehicles]
  );

  // Multi-vehicle corridor simulator (pushes >= 5 vehicles through shared realtimeTrackingEngine)
  useEffect(() => {
    if (!isSimPlaying || forceGpsUnavailable || !simCandidateKey) {
      if (simulatorRef.current) {
        simulatorRef.current.stop();
        simulatorRef.current = null;
      }
      return undefined;
    }

    const simCandidates = (vehiclesRef.current || []).filter((v) => v.gpsStatus !== 'real');
    if (simCandidates.length === 0) return undefined;

    const tripsByVehicleId = Object.fromEntries(
      (tripsRef.current || [])
        .filter((t) => t.status === 'in_progress' || t.status === 'delayed')
        .map((t) => [t.vehicleId, t])
    );

    const sim = createMultiVehicleSimulator({
      vehicles: simCandidates,
      routesById: routesByIdRef.current,
      stopsById: stopsByIdRef.current,
      tripsByVehicleId,
      intervalMs: 2200,
      onTick: (batch) => {
        publishTelemetryStreamBatch(batch, { writeToRtdb: false });
      },
    });
    simulatorRef.current = sim;
    sim.start();

    return () => {
      sim.stop();
      if (simulatorRef.current === sim) {
        simulatorRef.current = null;
      }
    };
  }, [isSimPlaying, forceGpsUnavailable, simCandidateKey]);

  const effectiveMode = canSeePrivate ? viewingMode : 'public';

  const displayVehicles = useMemo(() => {
    return transit.vehicles.filter((v) => {
      if (effectiveMode !== 'all' && v.visibility !== effectiveMode) return false;
      if (vehicleTypeFilter !== 'all' && v.vehicleType !== vehicleTypeFilter) return false;
      if (statusFilter === 'gps_unavailable') return v.gpsStatus === 'unavailable';
      if (statusFilter !== 'all' && v.operationalStatus !== statusFilter) return false;
      return true;
    });
  }, [transit.vehicles, effectiveMode, vehicleTypeFilter, statusFilter]);

  const displayRoutes = useMemo(() => {
    if (effectiveMode === 'all') return transit.routes;
    return transit.routes.filter((r) => r.visibility === effectiveMode);
  }, [transit.routes, effectiveMode]);

  const displayStops = useMemo(() => {
    if (effectiveMode === 'all') return transit.stops;
    return transit.stops.filter((s) => s.visibility === effectiveMode);
  }, [transit.stops, effectiveMode]);

  const selectedVehicle =
    displayVehicles.find((v) => v.id === selectedVehicleId) || displayVehicles[0] || null;

  const assignedRoute = selectedVehicle
    ? transit.routesById[selectedVehicle.assignedRouteId] || null
    : null;

  const selectedTrail = selectedVehicle
    ? transit.journeyHistory?.[selectedVehicle.id] || []
    : [];

  const upcomingStops = useMemo(() => {
    if (!selectedVehicle || !assignedRoute) return [];
    return getUpcomingStopsWithEta(
      selectedVehicle,
      assignedRoute,
      transit.stopsById,
      selectedVehicle.trip
    );
  }, [selectedVehicle, assignedRoute, transit.stopsById]);

  const connUi = mapConnectionUi(
    transit.gpsStatusSummary.connectionStatus,
    forceGpsUnavailable,
    transit.gpsStatusSummary.hasRealGps
  );

  return (
    <ControlRoomLayout title="Live Bus Map" fullBleed>
      <div className="relative flex-1 min-h-[700px] lg:h-[calc(100vh-4rem)]">
        <MapCanvas
          routes={displayRoutes}
          stops={displayStops}
          vehicles={displayVehicles}
          selectedVehicleId={selectedVehicle?.id}
          selectedRouteId={assignedRoute?.id}
          selectedTrail={selectedTrail}
          onSelectVehicle={(v) => setSelectedVehicleId(v.id)}
          onSelectStop={(stop) => navigate(`/stops/${stop.id}`)}
          className="h-[460px] w-full lg:h-full"
        />

        {/* Floating Unified Control & Viewing Mode Bar */}
        <div className="relative z-10 m-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]/95 p-3 shadow-xl backdrop-blur-md lg:absolute lg:left-4 lg:top-4 lg:right-[26rem] lg:m-0">
          {/* 3 Viewing Modes */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-1">
            {[
              { id: 'public', label: 'Public transportation', disabled: false },
              { id: 'private', label: 'Private fleet', disabled: !canSeePrivate },
              { id: 'all', label: 'All vehicles', disabled: !canSeePrivate },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                disabled={mode.disabled}
                onClick={() => setViewingMode(mode.id)}
                title={mode.disabled ? 'Requires Driver or Admin role' : mode.label}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveMode === mode.id
                    ? 'bg-[var(--tx-accent)] text-white'
                    : mode.disabled
                      ? 'cursor-not-allowed text-[var(--tx-text-subtle)] opacity-50'
                      : 'text-[var(--tx-text-muted)] hover:text-[var(--tx-text)]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="w-40">
            <SelectDropdown
              id="live-type-filter"
              value={vehicleTypeFilter}
              onChange={(e) => setVehicleTypeFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Vehicle Types' },
                { value: 'Public Bus', label: 'Public Bus' },
                { value: 'Electric Bus', label: 'Electric Bus' },
                { value: 'Corporate Shuttle', label: 'Corporate Shuttle' },
                { value: 'Commercial Van', label: 'Commercial Van' },
              ]}
            />
          </div>

          <div className="w-36">
            <SelectDropdown
              id="live-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'in_service', label: 'In Service' },
                { value: 'delayed', label: 'Delayed' },
                { value: 'charging', label: 'Charging' },
                { value: 'standby', label: 'Standby' },
                { value: 'maintenance', label: 'Maintenance' },
                { value: 'gps_unavailable', label: 'GPS Unavailable' },
              ]}
            />
          </div>

          <Button
            size="sm"
            variant={isSimPlaying ? 'secondary' : 'primary'}
            icon={isSimPlaying ? Pause : Play}
            onClick={() => setIsSimPlaying((prev) => !prev)}
            disabled={forceGpsUnavailable}
          >
            {isSimPlaying ? 'Pause Stream' : 'Start Sim'}
          </Button>

          <Button
            size="sm"
            variant={forceGpsUnavailable ? 'danger' : 'secondary'}
            icon={Radio}
            onClick={() => setForceGpsUnavailable((prev) => !prev)}
          >
            {forceGpsUnavailable ? 'Restore GPS' : 'Test Signal Loss'}
          </Button>

          <Button
            size="sm"
            variant="secondary"
            icon={RefreshCw}
            onClick={reconnectNow}
            title="Resync RTDB / telemetry listeners"
          >
            Reconnect
          </Button>

          <StatusIndicator status={connUi.status} label={connUi.label} compact />
        </div>

        {/* Floating Selected Vehicle Information & Journey History Panel */}
        <aside className="relative z-10 m-4 flex flex-col justify-between rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]/95 p-5 shadow-xl backdrop-blur-md lg:absolute lg:right-4 lg:top-4 lg:bottom-4 lg:m-0 lg:w-96 lg:overflow-y-auto">
          {loading ? (
            <LoadingState rows={5} label="Connecting to real-time RTDB stream..." />
          ) : error ? (
            <ErrorState title="Unable to load live map" description={error} onRetry={reload} />
          ) : !selectedVehicle ? (
            <EmptyState
              title="No vehicles match active filters"
              description="Adjust viewing mode, vehicle type, or status filters."
              actionLabel="Reset Filters"
              onAction={() => {
                setVehicleTypeFilter('all');
                setStatusFilter('all');
              }}
            />
          ) : (
            <>
              <div>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--tx-border)] pb-4">
                  <div>
                    <p className="font-mono text-xs text-[var(--tx-text-muted)]">
                      {selectedVehicle.id} · {selectedVehicle.registrationNumber}
                    </p>
                    <h1 className="mt-1 font-display text-lg font-semibold text-[var(--tx-text)]">
                      {selectedVehicle.routeName}
                    </h1>
                    <p className="mt-0.5 text-[11px] text-[var(--tx-text-subtle)]">
                      {selectedVehicle.vehicleType} · {selectedVehicle.signalHealth?.label || selectedVehicle.gpsStatus}
                    </p>
                  </div>
                  <StatusIndicator
                    status={
                      selectedVehicle.gpsStatus === 'unavailable'
                        ? 'offline'
                        : selectedVehicle.uiStatus
                    }
                    label={selectedVehicle.statusLabel}
                  />
                </div>

                {selectedVehicle.gpsStatus === 'unavailable' ? (
                  <div className="mt-4 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3.5 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[var(--tx-warning)]">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Live GPS Telemetry Unavailable</span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-[var(--tx-text-muted)]">
                      No telemetry packet for {selectedVehicle.id}. Position, speed, heading, and ETA are paused until GPS resumes.
                    </p>
                  </div>
                ) : (
                  <>
                    <dl className="mt-4 grid grid-cols-3 gap-3 border-b border-[var(--tx-border)] pb-4">
                      <div>
                        <dt className="flex items-center gap-1 text-[11px] text-[var(--tx-text-muted)]">
                          <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Speed</span>
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                          {selectedVehicle.gps.speed} km/h
                        </dd>
                      </div>

                      <div>
                        <dt className="flex items-center gap-1 text-[11px] text-[var(--tx-text-muted)]">
                          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Heading</span>
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                          {selectedVehicle.gps.heading}°
                        </dd>
                      </div>

                      <div>
                        <dt className="flex items-center gap-1 text-[11px] text-[var(--tx-text-muted)]">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Next ETA</span>
                        </dt>
                        <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-accent)] tabular-nums">
                          {selectedVehicle.nextStopEta.available
                            ? selectedVehicle.nextStopEta.label
                            : '—'}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-3 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[var(--tx-text-muted)]">Last Seen</span>
                        <span className="font-mono text-[var(--tx-nominal)] tabular-nums">
                          {formatLastSeen(selectedVehicle.gps.timestamp, nowTick)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--tx-text-muted)]">Active Trip</span>
                        <span className="font-mono text-[var(--tx-text)]">
                          {selectedVehicle.trip
                            ? `${selectedVehicle.trip.id} (${selectedVehicle.trip.status})`
                            : selectedVehicle.gps.activeTripId || 'Unscheduled'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--tx-text-muted)]">GPS Accuracy</span>
                        <span className="font-mono text-[var(--tx-text)] tabular-nums">
                          ±{selectedVehicle.gps.accuracy} m ({selectedVehicle.gpsStatus})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[var(--tx-text-muted)]">Next Stop</span>
                        <span className="font-medium text-[var(--tx-text)]">
                          {selectedVehicle.nextStop?.name || 'Terminus'}
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {/* Journey History Trail Preview */}
                {selectedTrail.length > 0 && (
                  <div className="mt-4 border-t border-[var(--tx-border)] pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-[var(--tx-text-muted)]">
                        <History className="h-3.5 w-3.5 text-[var(--tx-warning)]" />
                        Journey History Trail
                      </span>
                      <span className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                        {selectedTrail.length} pts
                      </span>
                    </div>
                    <div className="mt-2 max-h-20 space-y-1 overflow-y-auto text-[11px] font-mono text-[var(--tx-text-muted)]">
                      {selectedTrail.slice(-4).reverse().map((pt, idx) => (
                        <div key={`${pt.timestamp}-${idx}`} className="flex justify-between">
                          <span className="tabular-nums">
                            {pt.latitude.toFixed(4)}, {pt.longitude.toFixed(4)}
                          </span>
                          <span className="tabular-nums">
                            {pt.speed} km/h · {pt.heading}°
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {assignedRoute && (
                  <div className="mt-4 border-t border-[var(--tx-border)] pt-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-[var(--tx-text-muted)]">
                        Upcoming Stops
                      </p>
                      <Link
                        to={`/routes/${assignedRoute.id}`}
                        className="text-[11px] font-medium text-[var(--tx-accent)] hover:underline"
                      >
                        Full Route
                      </Link>
                    </div>
                    <ul className="mt-2 space-y-1.5">
                      {upcomingStops.map(({ stop, isNext, eta }) => (
                        <li key={stop.id}>
                          <Link
                            to={`/stops/${stop.id}`}
                            className={`flex items-center justify-between rounded-md px-2 py-1 text-xs transition-colors ${
                              isNext
                                ? 'bg-[var(--tx-accent-soft)] text-[var(--tx-accent)] font-medium'
                                : 'text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]'
                            }`}
                          >
                            <span className="truncate">{stop.name}</span>
                            <span className="font-mono text-[11px] text-[var(--tx-text-muted)] tabular-nums shrink-0">
                              {eta.available ? eta.label : 'No GPS'}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[10px] leading-snug text-[var(--tx-text-subtle)]">
                      {ETA_DISCLAIMER}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-[var(--tx-border)] pt-4 space-y-3">
                <div>
                  <p className="text-xs font-medium text-[var(--tx-text-muted)]">
                    Active Fleet Units ({displayVehicles.length})
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {displayVehicles.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedVehicleId(v.id)}
                        className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors cursor-pointer ${
                          v.id === selectedVehicle.id
                            ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)] text-[var(--tx-accent)]'
                            : 'border-[var(--tx-border)] bg-[var(--tx-bg)] text-[var(--tx-text-muted)] hover:text-[var(--tx-text)]'
                        }`}
                      >
                        {v.id}
                      </button>
                    ))}
                  </div>
                </div>

                <Link
                  to={
                    selectedVehicle.trip
                      ? `/trips/${selectedVehicle.trip.id}`
                      : `/trips/vehicle/${selectedVehicle.id}`
                  }
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--tx-accent)] px-4 text-xs font-medium text-white hover:bg-[var(--tx-accent-hover)] transition-colors"
                >
                  <span>Open Full Trip Details</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </>
          )}
        </aside>
      </div>
    </ControlRoomLayout>
  );
}
