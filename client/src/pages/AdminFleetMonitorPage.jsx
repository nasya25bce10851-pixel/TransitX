import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Compass,
  Gauge,
  History,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import MapCanvas from '../components/map/MapCanvas';
import Button from '../components/ui/Button';
import SelectDropdown from '../components/ui/SelectDropdown';
import { ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import {
  loadAdminControlRoomData,
  persistDeduplicatedAlertNotification,
} from '../services/adminCrudService';
import { publishTelemetryStreamBatch, subscribeToGpsLive } from '../services/gpsRealtimeService';
import { createMultiVehicleSimulator } from '../services/multiVehicleSimulator';
import { realtimeTrackingEngine } from '../services/realtimeTrackingEngine';
import {
  ALERT_TYPE_META,
  computeFleetOperationalAnalytics,
  evaluateFleetAnomalies,
  evaluateVehicleSignalHealth,
  formatLastSeen,
  reconcileAlertsWithoutDuplicates,
} from '../utils/alertEngine';
import { calculateApproximateEta } from '../utils/etaCalculator';

function mapUiStatus(operationalStatus, gpsUnavailable) {
  if (gpsUnavailable) return 'critical';
  if (operationalStatus === 'in_service') return 'nominal';
  if (operationalStatus === 'delayed') return 'warning';
  if (operationalStatus === 'charging') return 'charging';
  if (operationalStatus === 'maintenance') return 'critical';
  return 'offline';
}

export default function AdminFleetMonitorPage() {
  const [opsData, setOpsData] = useState(null);
  const [rtdbSnapshot, setRtdbSnapshot] = useState({
    configured: false,
    connectionStatus: 'unconfigured',
    records: {},
    journeyHistory: {},
    subscriberCount: 0,
    activeRtdbListeners: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // 3 Unified Map Viewing Modes: 'public' | 'private' | 'all'
  const [viewingMode, setViewingMode] = useState('all');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // all | active | inactive | charging | maintenance | gps_unavailable
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  // Live Multi-Vehicle Simulator & Incident Test Toggles
  const [simActive, setSimActive] = useState(true);
  const [simulateOutageId, setSimulateOutageId] = useState('');
  const [simulateAnomalyId, setSimulateAnomalyId] = useState('');
  const [alerts, setAlerts] = useState([]);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const simulatorRef = useRef(null);
  const deviationStrikesRef = useRef(new Map());

  const loadMonitorData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await loadAdminControlRoomData();
      setOpsData(data);
      setSelectedVehicleId((prev) => prev || data.vehicles[0]?.id || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load fleet telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonitorData();
  }, [loadMonitorData]);

  // Subscribe to singleton Firebase Realtime Database stream; cleans up automatically on unmount
  useEffect(() => {
    const unsubscribe = subscribeToGpsLive((next) => {
      setRtdbSnapshot(next);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 2000);
    return () => clearInterval(id);
  }, []);

  // Multi-vehicle simulator (moves 5+ public & private vehicles smoothly along routes)
  useEffect(() => {
    if (!simActive || !opsData) {
      if (simulatorRef.current) {
        simulatorRef.current.stop();
        simulatorRef.current = null;
      }
      return undefined;
    }

    const routesById = Object.fromEntries(opsData.routes.map((r) => [r.id, r]));
    const stopsById = Object.fromEntries(opsData.stops.map((s) => [s.id, s]));
    const tripsByVehicleId = Object.fromEntries(
      opsData.trips
        .filter((t) => t.status === 'in_progress' || t.status === 'delayed')
        .map((t) => [t.vehicleId, t])
    );

    const eligible = opsData.vehicles.filter((v) => {
      const livePkt = rtdbSnapshot.records?.[v.id];
      return livePkt?.gpsSource !== 'real';
    });

    const sim = createMultiVehicleSimulator({
      vehicles: eligible,
      routesById,
      stopsById,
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
  }, [simActive, opsData]);

  // Merge live RTDB / simulator telemetry over seed positions + apply optional outage/anomaly tests
  const effectiveGpsByVehicleId = useMemo(() => {
    if (!opsData) return {};
    const copy = {
      ...opsData.gpsByVehicleId,
      ...(rtdbSnapshot.records || {}),
    };
    if (simulateOutageId) {
      delete copy[simulateOutageId];
    }
    if (simulateAnomalyId && copy[simulateAnomalyId]) {
      copy[simulateAnomalyId] = {
        ...copy[simulateAnomalyId],
        speed: 82,
        accuracy: 12,
        latitude: copy[simulateAnomalyId].latitude + 0.015,
        timestamp: Date.now(),
      };
    }
    return copy;
  }, [opsData, rtdbSnapshot.records, simulateOutageId, simulateAnomalyId]);

  // Evaluate operational anomalies continuously as live GPS stream updates
  useEffect(() => {
    if (!opsData) return;
    const routesById = Object.fromEntries(opsData.routes.map((r) => [r.id, r]));
    const stopsById = Object.fromEntries(opsData.stops.map((s) => [s.id, s]));
    const tripsByVehicleId = Object.fromEntries(
      opsData.trips
        .filter((t) => t.status === 'in_progress' || t.status === 'delayed')
        .map((t) => [t.vehicleId, t])
    );

    const candidates = evaluateFleetAnomalies({
      vehicles: opsData.vehicles,
      routesById,
      stopsById,
      tripsByVehicleId,
      gpsByVehicleId: effectiveGpsByVehicleId,
      nowMs: Date.now(),
      minDeviationConsecutive: 1,
      previousDeviationStrikes: deviationStrikesRef.current,
    });

    setAlerts((prev) => reconcileAlertsWithoutDuplicates(prev, candidates));
  }, [opsData, effectiveGpsByVehicleId]);

  const enrichedVehicles = useMemo(() => {
    if (!opsData) return [];
    const routesById = Object.fromEntries(opsData.routes.map((r) => [r.id, r]));
    const stopsById = Object.fromEntries(opsData.stops.map((s) => [s.id, s]));
    const tripsByVehicleId = Object.fromEntries(opsData.trips.map((t) => [t.vehicleId, t]));

    return opsData.vehicles.map((v) => {
      const gps = effectiveGpsByVehicleId[v.id] || null;
      const route = routesById[v.assignedRouteId] || null;
      const trip = tripsByVehicleId[v.id] || null;
      const signalHealth = evaluateVehicleSignalHealth(gps, nowTick);
      const isActive = v.operationalStatus === 'in_service' || v.operationalStatus === 'delayed';
      const gpsUnavailable = signalHealth.status === 'unavailable' || signalHealth.status === 'lost';

      const nextStopIdx = trip && typeof trip.currentStopIndex === 'number' ? trip.currentStopIndex : 0;
      const nextStopId = route?.stopIds?.[nextStopIdx] || route?.stopIds?.[0] || null;
      const nextStop = nextStopId ? stopsById[nextStopId] : null;
      const nextStopEta =
        gps && nextStop
          ? calculateApproximateEta({
              vehicleLat: gps.latitude,
              vehicleLng: gps.longitude,
              stopLat: nextStop.latitude,
              stopLng: nextStop.longitude,
              speedKmh: gps.speed,
            })
          : { available: false, label: 'No GPS' };

      return {
        ...v,
        gps,
        route,
        trip,
        signalHealth,
        nextStop,
        nextStopEta,
        isActive,
        gpsUnavailable,
        uiStatus: mapUiStatus(v.operationalStatus, gpsUnavailable && isActive),
        gpsStatus: gps?.gpsSource === 'real' ? 'real' : gps ? 'simulated' : 'unavailable',
      };
    });
  }, [opsData, effectiveGpsByVehicleId, nowTick]);

  const filteredVehicles = useMemo(() => {
    return enrichedVehicles.filter((v) => {
      if (viewingMode !== 'all' && v.visibility !== viewingMode) return false;
      if (vehicleTypeFilter !== 'all' && v.vehicleType !== vehicleTypeFilter) return false;
      if (statusFilter === 'active' && !v.isActive) return false;
      if (statusFilter === 'inactive' && v.isActive) return false;
      if (statusFilter === 'charging' && v.operationalStatus !== 'charging') return false;
      if (statusFilter === 'maintenance' && v.operationalStatus !== 'maintenance') return false;
      if (statusFilter === 'gps_unavailable' && !v.gpsUnavailable) return false;
      return true;
    });
  }, [enrichedVehicles, viewingMode, vehicleTypeFilter, statusFilter]);

  const mapRoutes = useMemo(() => {
    if (!opsData) return [];
    const stopsById = Object.fromEntries(opsData.stops.map((s) => [s.id, s]));
    return opsData.routes
      .filter((r) => viewingMode === 'all' || r.visibility === viewingMode)
      .map((r) => ({
        ...r,
        orderedStops: (r.stopIds || []).map((sid) => stopsById[sid]).filter(Boolean),
      }));
  }, [opsData, viewingMode]);

  const mapStops = useMemo(() => {
    if (!opsData) return [];
    if (viewingMode === 'all') return opsData.stops;
    return opsData.stops.filter((s) => s.visibility === viewingMode);
  }, [opsData, viewingMode]);

  const selectedVehicle =
    filteredVehicles.find((v) => v.id === selectedVehicleId) || filteredVehicles[0] || null;

  const selectedTrail = selectedVehicle
    ? rtdbSnapshot.journeyHistory?.[selectedVehicle.id] || []
    : [];

  const analytics = useMemo(() => {
    return computeFleetOperationalAnalytics({
      vehicles: opsData?.vehicles || [],
      gpsByVehicleId: effectiveGpsByVehicleId,
      trips: opsData?.trips || [],
      alerts,
      nowMs: nowTick,
    });
  }, [opsData, effectiveGpsByVehicleId, alerts, nowTick]);

  const handleAcknowledgeAlert = async (alert) => {
    const updated = { ...alert, acknowledged: true };
    setAlerts((prev) => prev.map((a) => (a.key === alert.key ? updated : a)));
    try {
      await persistDeduplicatedAlertNotification(updated);
    } catch {
      // Non-blocking
    }
  };

  return (
    <ControlRoomLayout title="Unified Fleet Monitor">
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-accent)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                Real-Time Tracking Engine · Shared Listener ({rtdbSnapshot.subscriberCount} subscribers /{' '}
                {rtdbSnapshot.activeRtdbListeners} RTDB active)
              </span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Unified Public & Private Fleet Monitor
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              Live RTDB stream, multi-vehicle corridor simulator, journey history trails, and false-alert-filtered operational intelligence.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={simActive ? 'secondary' : 'primary'}
              size="sm"
              icon={simActive ? Pause : Play}
              onClick={() => setSimActive((v) => !v)}
            >
              {simActive ? 'Pause Multi-Sim' : 'Start 6+ Unit Sim'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={() => realtimeTrackingEngine.reconnectNow()}
            >
              Reconnect RTDB
            </Button>
            <Button variant="secondary" size="sm" icon={Activity} onClick={loadMonitorData}>
              Reload Metadata
            </Button>
          </div>
        </div>

        {/* Basic Operational Analytics Strip */}
        {!loading && !errorMsg && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
              <p className="text-[11px] text-[var(--tx-text-muted)]">Active / Total Units</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--tx-text)] tabular-nums">
                {analytics.activeUnits} / {analytics.totalUnits}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
              <p className="text-[11px] text-[var(--tx-text-muted)]">Avg Fleet Speed</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--tx-accent)] tabular-nums">
                {analytics.avgSpeedKmh} km/h
              </p>
            </div>
            <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
              <p className="text-[11px] text-[var(--tx-text-muted)]">Moving vs Stopped</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--tx-nominal)] tabular-nums">
                {analytics.movingCount} / {analytics.stoppedCount}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
              <p className="text-[11px] text-[var(--tx-text-muted)]">GPS Signal Health</p>
              <p className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                {analytics.liveGpsCount} live · {analytics.simulatedGpsCount} sim · {analytics.staleOrLostCount} lost
              </p>
            </div>
            <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
              <p className="text-[11px] text-[var(--tx-text-muted)]">On-Time vs Delayed</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--tx-text)] tabular-nums">
                {analytics.onTimeTripsCount} / {analytics.delayedTripsCount}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
              <p className="text-[11px] text-[var(--tx-text-muted)]">Active Incidents</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--tx-critical)] tabular-nums">
                {analytics.activeAlertsCount} ({analytics.criticalAlertsCount} crit)
              </p>
            </div>
          </div>
        )}

        {/* 3 Viewing Modes + Vehicle Type & Status Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3.5">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-1">
            {[
              { id: 'public', label: `Public transportation (${analytics.publicUnits})` },
              { id: 'private', label: `Private fleet (${analytics.privateUnits})` },
              { id: 'all', label: `All vehicles (${analytics.totalUnits})` },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewingMode(mode.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewingMode === mode.id
                    ? 'bg-[var(--tx-accent)] text-white'
                    : 'text-[var(--tx-text-muted)] hover:text-[var(--tx-text)]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-44">
              <SelectDropdown
                id="admin-mon-type"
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

            <div className="w-44">
              <SelectDropdown
                id="admin-mon-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Operational States' },
                  { value: 'active', label: 'Active (In Service / Delayed)' },
                  { value: 'inactive', label: 'Inactive Units' },
                  { value: 'charging', label: 'Depot Charging' },
                  { value: 'maintenance', label: 'Maintenance Hold' },
                  { value: 'gps_unavailable', label: 'GPS Unavailable' },
                ]}
              />
            </div>
          </div>
        </div>

        {loading ? (
          <LoadingState rows={6} label="Initializing unified telemetry map..." />
        ) : errorMsg ? (
          <ErrorState title="Monitor unavailable" description={errorMsg} onRetry={loadMonitorData} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Map Canvas + Simulation Toolbar */}
            <div className="space-y-4 lg:col-span-8">
              <div className="relative overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                <MapCanvas
                  routes={mapRoutes}
                  stops={mapStops}
                  vehicles={filteredVehicles}
                  selectedVehicleId={selectedVehicle?.id}
                  selectedRouteId={selectedVehicle?.assignedRouteId}
                  selectedTrail={selectedTrail}
                  onSelectVehicle={(veh) => setSelectedVehicleId(veh.id)}
                  className="h-[500px] w-full"
                />

                {/* Map Overlay Count & Stream State */}
                <div className="pointer-events-none absolute top-3 left-3 z-[400] flex flex-wrap items-center gap-2.5 rounded-lg border border-[var(--tx-border-strong)] bg-[var(--tx-surface)]/92 px-3 py-2 text-xs backdrop-blur-md">
                  <Radio className="h-3.5 w-3.5 text-[var(--tx-nominal)]" />
                  <span className="font-semibold text-[var(--tx-text)] tabular-nums">
                    Showing {filteredVehicles.length} / {enrichedVehicles.length} vehicles
                  </span>
                  <span className="font-mono text-[11px] text-[var(--tx-text-muted)]">
                    Stream: {rtdbSnapshot.connectionStatus}
                  </span>
                </div>
              </div>

              {/* Verification Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4 text-xs">
                <div>
                  <p className="font-semibold text-[var(--tx-text)]">
                    Live Telemetry Stress & False-Alert Verification
                  </p>
                  <p className="text-[var(--tx-text-muted)]">
                    Inject GPS outage or accurate speed/deviation on {selectedVehicle?.id || 'BUS-101'} without creating duplicate ongoing alerts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={simulateOutageId ? 'danger' : 'secondary'}
                    icon={WifiOff}
                    onClick={() =>
                      setSimulateOutageId((prev) =>
                        prev ? '' : selectedVehicle?.id || 'BUS-101'
                      )
                    }
                  >
                    {simulateOutageId ? `Restore GPS (${simulateOutageId})` : 'Simulate GPS Outage'}
                  </Button>
                  <Button
                    size="sm"
                    variant={simulateAnomalyId ? 'danger' : 'secondary'}
                    icon={AlertTriangle}
                    onClick={() =>
                      setSimulateAnomalyId((prev) =>
                        prev ? '' : selectedVehicle?.id || 'BUS-101'
                      )
                    }
                  >
                    {simulateAnomalyId
                      ? `Clear Speed/Route Test (${simulateAnomalyId})`
                      : 'Simulate Speed & Deviation'}
                  </Button>
                </div>
              </div>
            </div>

            {/* Right Panel: Selected Vehicle Details, Journey History & Live Deduplicated Alerts */}
            <div className="space-y-4 lg:col-span-4">
              {selectedVehicle && (
                <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                  <div className="flex items-start justify-between gap-2 border-b border-[var(--tx-border)] pb-3">
                    <div>
                      <p className="font-mono text-xs text-[var(--tx-text-muted)]">
                        {selectedVehicle.visibility === 'public' ? 'Public Transit' : 'Private Fleet'} ·{' '}
                        {selectedVehicle.vehicleType}
                      </p>
                      <h2 className="font-display text-lg font-bold text-[var(--tx-text)]">
                        {selectedVehicle.id}
                      </h2>
                    </div>
                    <StatusIndicator
                      status={selectedVehicle.uiStatus}
                      label={selectedVehicle.signalHealth.label}
                      compact
                    />
                  </div>

                  <dl className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-[var(--tx-text-muted)]">Route & Plate</dt>
                      <dd className="font-mono text-[var(--tx-text)]">
                        {selectedVehicle.assignedRouteId} · {selectedVehicle.registrationNumber}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="flex items-center gap-1 text-[var(--tx-text-muted)]">
                        <Gauge className="h-3.5 w-3.5" />
                        <span>Speed & Heading</span>
                      </dt>
                      <dd className="font-mono text-[var(--tx-text)] tabular-nums">
                        {selectedVehicle.gps
                          ? `${selectedVehicle.gps.speed} km/h · ${selectedVehicle.gps.heading}°`
                          : 'N/A'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="flex items-center gap-1 text-[var(--tx-text-muted)]">
                        <Clock className="h-3.5 w-3.5" />
                        <span>Last Seen / Accuracy</span>
                      </dt>
                      <dd className="font-mono text-[var(--tx-nominal)] tabular-nums">
                        {selectedVehicle.gps
                          ? `${formatLastSeen(selectedVehicle.gps.timestamp, nowTick)} (±${selectedVehicle.gps.accuracy}m)`
                          : 'Unavailable'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[var(--tx-text-muted)]">Active Trip / Next ETA</dt>
                      <dd className="font-mono text-[var(--tx-accent)]">
                        {selectedVehicle.trip ? selectedVehicle.trip.id : 'Standby'} ·{' '}
                        {selectedVehicle.nextStopEta?.available
                          ? selectedVehicle.nextStopEta.label
                          : '—'}
                      </dd>
                    </div>
                  </dl>

                  {selectedTrail.length > 0 && (
                    <div className="mt-3 border-t border-[var(--tx-border)] pt-2.5">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--tx-text-muted)]">
                        <History className="h-3.5 w-3.5 text-[var(--tx-warning)]" />
                        Journey History ({selectedTrail.length} breadcrumbs)
                      </p>
                      <div className="mt-1.5 max-h-20 space-y-1 overflow-y-auto font-mono text-[11px] text-[var(--tx-text-subtle)]">
                        {selectedTrail.slice(-3).reverse().map((pt, i) => (
                          <div key={`${pt.timestamp}-${i}`} className="flex justify-between">
                            <span className="tabular-nums">
                              {pt.latitude.toFixed(4)}, {pt.longitude.toFixed(4)}
                            </span>
                            <span className="tabular-nums">
                              {pt.speed} km/h · {formatLastSeen(pt.timestamp, nowTick)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Deduplicated Active Incidents */}
              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                  <div className="flex items-center gap-2">
                    <Compass className="h-4 w-4 text-[var(--tx-accent)]" />
                    <h2 className="font-display text-base font-bold text-[var(--tx-text)]">
                      Operational Alerts ({alerts.length})
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                    0 duplicates
                  </span>
                </div>

                <div className="mt-3 max-h-[320px] space-y-2.5 overflow-y-auto pr-1">
                  {alerts.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--tx-text-muted)]">
                      All monitored units operating normally.
                    </p>
                  ) : (
                    alerts.map((alert) => (
                      <div
                        key={alert.key}
                        onClick={() => setSelectedVehicleId(alert.vehicleId)}
                        className={`cursor-pointer rounded-lg border p-3 text-xs transition-colors ${
                          alert.acknowledged
                            ? 'border-[var(--tx-border)] bg-[var(--tx-bg)] opacity-75'
                            : 'border-[var(--tx-border-strong)] bg-[var(--tx-surface-muted)]/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <StatusIndicator
                            status={alert.severity === 'critical' ? 'critical' : 'warning'}
                            label={ALERT_TYPE_META[alert.type]?.label || alert.type}
                            compact
                          />
                          <span className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                            ×{alert.occurrences}
                          </span>
                        </div>
                        <p className="mt-1.5 font-semibold text-[var(--tx-text)]">{alert.title}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--tx-text-muted)]">
                          {alert.detail}
                        </p>
                        {!alert.acknowledged && (
                          <div
                            className="mt-2 flex justify-end"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={Check}
                              onClick={() => handleAcknowledgeAlert(alert)}
                            >
                              Acknowledge
                            </Button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ControlRoomLayout>
  );
}
