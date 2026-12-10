import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Battery,
  Clock,
  Compass,
  Gauge,
  History,
  MapPin,
  Radio,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import MapCanvas from '../components/map/MapCanvas';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import { usePassengerTransit } from '../hooks/usePassengerTransit';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { ETA_DISCLAIMER, getUpcomingStopsWithEta } from '../utils/etaCalculator';

export default function TripDetailsPage() {
  const { tripId, vehicleId } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const canSeePrivate = role === 'admin' || role === 'driver';

  const {
    loading,
    error,
    reload,
    transit,
    forceGpsUnavailable,
    setForceGpsUnavailable,
  } = usePassengerTransit({ includePrivate: canSeePrivate });

  const resolvedTrip = useMemo(() => {
    if (tripId) {
      return transit.trips.find((t) => t.id === tripId) || null;
    }
    if (vehicleId) {
      return transit.trips.find((t) => t.vehicleId === vehicleId) || null;
    }
    return transit.trips[0] || null;
  }, [transit.trips, tripId, vehicleId]);

  const resolvedVehicle = useMemo(() => {
    const targetVehicleId = vehicleId || resolvedTrip?.vehicleId;
    if (targetVehicleId) {
      return transit.vehicles.find((v) => v.id === targetVehicleId) || null;
    }
    return transit.vehicles[0] || null;
  }, [transit.vehicles, vehicleId, resolvedTrip]);

  const resolvedRoute = useMemo(() => {
    const rid = resolvedTrip?.routeId || resolvedVehicle?.assignedRouteId;
    return rid ? transit.routesById[rid] || null : null;
  }, [transit.routesById, resolvedTrip, resolvedVehicle]);

  const upcomingStops = useMemo(() => {
    if (!resolvedVehicle || !resolvedRoute) return [];
    return getUpcomingStopsWithEta(
      resolvedVehicle,
      resolvedRoute,
      transit.stopsById,
      resolvedTrip
    );
  }, [resolvedVehicle, resolvedRoute, transit.stopsById, resolvedTrip]);

  const selectedTrail = resolvedVehicle
    ? transit.journeyHistory?.[resolvedVehicle.id] || []
    : [];

  return (
    <ControlRoomLayout title="Trip Details">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--tx-border)] pb-5">
          <div>
            <Link
              to="/live-tracking"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tx-accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Live Bus Map</span>
            </Link>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              {resolvedTrip
                ? `Trip ${resolvedTrip.id} · ${resolvedVehicle?.id || resolvedTrip.vehicleId}`
                : resolvedVehicle
                  ? `Vehicle ${resolvedVehicle.id} · Route Dispatch`
                  : 'Trip Details'}
            </h1>
            {resolvedRoute && (
              <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
                {resolvedRoute.name} ({resolvedRoute.mode})
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setForceGpsUnavailable((prev) => !prev)}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3.5 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)] cursor-pointer"
          >
            <Radio className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
            <span>{forceGpsUnavailable ? 'Restore GPS Feed' : 'Test GPS Unavailable'}</span>
          </button>
        </div>

        {loading ? (
          <LoadingState rows={5} label="Loading trip details & stop ETAs..." />
        ) : error ? (
          <ErrorState title="Unable to load trip details" description={error} onRetry={reload} />
        ) : !resolvedVehicle ? (
          <EmptyState
            title="Trip or vehicle not found"
            description="No matching public trip or vehicle exists in your access scope."
            actionLabel="Return to Passenger Home"
            onAction={() => navigate('/passenger')}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Map + Telemetry Metrics */}
            <div className="space-y-5 lg:col-span-6">
              <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                <MapCanvas
                  routes={resolvedRoute ? [resolvedRoute] : []}
                  stops={resolvedRoute ? resolvedRoute.orderedStops : []}
                  vehicles={[resolvedVehicle]}
                  selectedVehicleId={resolvedVehicle.id}
                  selectedRouteId={resolvedRoute?.id}
                  selectedTrail={selectedTrail}
                  onSelectStop={(stop) => navigate(`/stops/${stop.id}`)}
                  className="h-72 w-full"
                />
              </div>

              <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                      Vehicle & Telemetry Status
                    </h2>
                    <p className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                      {resolvedVehicle.registrationNumber} · {resolvedVehicle.model}
                    </p>
                  </div>
                  <StatusIndicator
                    status={resolvedVehicle.uiStatus}
                    label={resolvedVehicle.statusLabel}
                  />
                </div>

                {resolvedVehicle.gpsStatus === 'unavailable' ? (
                  <div className="mt-4 flex items-center gap-2 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 text-xs text-[var(--tx-text-muted)]">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--tx-warning)]" aria-hidden="true" />
                    <span>
                      GPS telemetry unavailable. Coordinates, speed, and stop ETA estimates are paused.
                    </span>
                  </div>
                ) : (
                  <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
                    <div>
                      <dt className="flex items-center gap-1 text-[var(--tx-text-muted)]">
                        <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Speed</span>
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                        {resolvedVehicle.gps.speed} km/h
                      </dd>
                    </div>
                    <div>
                      <dt className="flex items-center gap-1 text-[var(--tx-text-muted)]">
                        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Heading</span>
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                        {resolvedVehicle.gps.heading}°
                      </dd>
                    </div>
                    <div>
                      <dt className="flex items-center gap-1 text-[var(--tx-text-muted)]">
                        <Battery className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Charge</span>
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-semibold text-[var(--tx-text)] tabular-nums">
                        {resolvedVehicle.batteryPct}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--tx-text-muted)]">GPS Source</dt>
                      <dd className="mt-1 font-mono text-xs font-semibold text-[var(--tx-warning)]">
                        {resolvedVehicle.gpsStatus === 'real' ? 'Real GPS' : 'Simulated'}
                      </dd>
                    </div>
                  </dl>
                )}

                <div className="mt-4 grid gap-2 border-t border-[var(--tx-border)] pt-3 text-xs sm:grid-cols-2">
                  <div className="flex justify-between sm:block">
                    <span className="text-[var(--tx-text-muted)]">Trip Status: </span>
                    <span className="font-mono font-medium text-[var(--tx-text)]">
                      {resolvedTrip ? resolvedTrip.status : 'Standby / Unscheduled'}
                    </span>
                  </div>
                  <div className="flex justify-between sm:block">
                    <span className="text-[var(--tx-text-muted)]">Last Seen / Delay: </span>
                    <span className="font-mono font-medium text-[var(--tx-text)] tabular-nums">
                      {resolvedVehicle.lastSeenLabel || '—'} ·{' '}
                      {resolvedTrip ? `${resolvedTrip.delayMinutes}m delay` : '0m'}
                    </span>
                  </div>
                </div>

                {selectedTrail.length > 0 && (
                  <div className="mt-3 border-t border-[var(--tx-border)] pt-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--tx-text)]">
                      <History className="h-3.5 w-3.5 text-[var(--tx-warning)]" aria-hidden="true" />
                      <span>Journey History ({selectedTrail.length} checkpoints)</span>
                    </p>
                    <div className="mt-2 max-h-28 space-y-1 overflow-y-auto font-mono text-[11px] text-[var(--tx-text-muted)]">
                      {selectedTrail.slice(-5).reverse().map((pt, idx) => (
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
              </section>
            </div>

            {/* Upcoming Stops & Approximate Stop-by-Stop ETA */}
            <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 lg:col-span-6">
              <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                    Upcoming Stops & Approximate ETAs
                  </h2>
                  <p className="text-xs text-[var(--tx-text-muted)]">
                    Click any station to view full stop arrival departures
                  </p>
                </div>
                {resolvedRoute && (
                  <Link
                    to={`/routes/${resolvedRoute.id}`}
                    className="text-xs font-medium text-[var(--tx-accent)] hover:underline"
                  >
                    View Route
                  </Link>
                )}
              </div>

              {upcomingStops.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    title="No stops linked to route"
                    description="Route stop metadata has not been configured for this vehicle."
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {upcomingStops.map(({ stop, stopIndex, isPassed, isNext, eta }) => (
                    <Link
                      key={stop.id}
                      to={`/stops/${stop.id}`}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                        isNext
                          ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)]'
                          : isPassed
                            ? 'border-[var(--tx-border)] bg-[var(--tx-bg)] opacity-60'
                            : 'border-[var(--tx-border)] bg-[var(--tx-bg)] hover:border-[var(--tx-accent)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--tx-text-subtle)]">
                          <span>0{stopIndex + 1} · {stop.code}</span>
                          {isNext && (
                            <span className="font-semibold text-[var(--tx-accent)]">
                              NEXT STOP
                            </span>
                          )}
                          {isPassed && <span>PASSED</span>}
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-[var(--tx-text)]">
                          <MapPin className="h-3.5 w-3.5 text-[var(--tx-accent)] shrink-0" aria-hidden="true" />
                          <span className="truncate">{stop.name}</span>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--tx-text)] tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
                          <span>{eta.available ? eta.label : 'No GPS'}</span>
                        </p>
                        {eta.available && (
                          <p className="font-mono text-[11px] text-[var(--tx-text-muted)] tabular-nums">
                            {eta.distanceKm} km
                          </p>
                        )}
                      </div>
                    </Link>
                  ))}
                </div>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-[var(--tx-text-subtle)]">
                {ETA_DISCLAIMER}
              </p>
            </section>
          </div>
        )}
      </div>
    </ControlRoomLayout>
  );
}
