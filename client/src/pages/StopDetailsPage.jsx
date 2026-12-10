import { useMemo } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  MapPin,
  Radio,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import MapCanvas from '../components/map/MapCanvas';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import { usePassengerTransit } from '../hooks/usePassengerTransit';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { ETA_DISCLAIMER, calculateApproximateEta } from '../utils/etaCalculator';

export default function StopDetailsPage() {
  const { stopId } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const canSeePrivate = role === 'admin' || role === 'driver';

  const { loading, error, reload, transit } = usePassengerTransit({
    includePrivate: canSeePrivate,
  });

  const stop = transit.stopsById[stopId] || transit.stops[0] || null;

  const servingRoutes = useMemo(() => {
    if (!stop) return [];
    return transit.routes.filter(
      (r) => (stop.routeIds || []).includes(r.id) || (r.stopIds || []).includes(stop.id)
    );
  }, [stop, transit.routes]);

  const servingRouteIds = useMemo(() => new Set(servingRoutes.map((r) => r.id)), [servingRoutes]);

  const approachingVehicles = useMemo(() => {
    if (!stop) return [];
    return transit.vehicles
      .filter((v) => servingRouteIds.has(v.assignedRouteId))
      .map((v) => {
        const eta =
          v.gps && v.gpsStatus !== 'unavailable'
            ? calculateApproximateEta({
                vehicleLat: v.gps.latitude,
                vehicleLng: v.gps.longitude,
                stopLat: stop.latitude,
                stopLng: stop.longitude,
                speedKmh: v.gps.speed,
              })
            : {
                available: false,
                status: 'gps_unavailable',
                distanceKm: null,
                etaMinutes: null,
                label: 'GPS unavailable',
              };
        return { ...v, stopEta: eta };
      })
      .sort((a, b) => {
        const ea = a.stopEta.etaMinutes ?? 9999;
        const eb = b.stopEta.etaMinutes ?? 9999;
        return ea - eb;
      });
  }, [stop, transit.vehicles, servingRouteIds]);

  return (
    <ControlRoomLayout title="Stop Details">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--tx-border)] pb-5">
          <div>
            <Link
              to="/passenger"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tx-accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Passenger Home</span>
            </Link>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              {stop ? stop.name : 'Boarding Stop Details'}
            </h1>
            {stop && (
              <p className="mt-1 font-mono text-xs text-[var(--tx-text-muted)]">
                {stop.id} · Code {stop.code} · Zone: {stop.zone}
              </p>
            )}
          </div>

          {transit.stops.length > 0 && (
            <div className="w-64">
              <SelectDropdown
                id="stop-switcher"
                label="Switch Stop"
                value={stop?.id || ''}
                onChange={(e) => navigate(`/stops/${e.target.value}`)}
                options={transit.stops.map((s) => ({
                  value: s.id,
                  label: `${s.code} · ${s.name}`,
                }))}
              />
            </div>
          )}
        </div>

        {loading ? (
          <LoadingState rows={4} label="Loading stop arrivals and coordinates..." />
        ) : error ? (
          <ErrorState title="Unable to load stop details" description={error} onRetry={reload} />
        ) : !stop ? (
          <EmptyState
            title="Stop not found"
            description="No boarding stop matched that ID in your access scope."
            actionLabel="Return to Routes"
            onAction={() => navigate('/routes')}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Stop Map & Metadata */}
            <div className="space-y-5 lg:col-span-5">
              <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                <MapCanvas
                  routes={servingRoutes}
                  stops={[stop]}
                  vehicles={approachingVehicles}
                  selectedStopId={stop.id}
                  center={[stop.latitude, stop.longitude]}
                  zoom={14}
                  onSelectVehicle={(v) =>
                    navigate(v.trip ? `/trips/${v.trip.id}` : `/trips/vehicle/${v.id}`)
                  }
                  className="h-64 w-full"
                />
              </div>

              <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 space-y-3 text-xs">
                <h2 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                  Station Specifications
                </h2>
                <div className="flex justify-between">
                  <span className="text-[var(--tx-text-muted)]">Coordinates</span>
                  <span className="font-mono text-[var(--tx-text)] tabular-nums">
                    {stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--tx-text-muted)]">Accessibility</span>
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--tx-text)]">
                    <Accessibility className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
                    <span>{stop.accessible ? 'Wheelchair Accessible' : 'Standard Boarding'}</span>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--tx-text-muted)]">Visibility Scope</span>
                  <span className="font-mono text-[var(--tx-text)]">{stop.visibility}</span>
                </div>

                <div className="border-t border-[var(--tx-border)] pt-3">
                  <p className="text-[var(--tx-text-muted)]">Routes Serving This Stop</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {servingRoutes.map((r) => (
                      <Link
                        key={r.id}
                        to={`/routes/${r.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--tx-text)] hover:border-[var(--tx-accent)]"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: r.color }}
                          aria-hidden="true"
                        />
                        <span>{r.name}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              </section>
            </div>

            {/* Upcoming Arrivals & Approximate ETA */}
            <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tx-border)] pb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                    Approaching Buses & Approximate Arrivals
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--tx-text-muted)]">
                    Computed from distance and current vehicle speed
                  </p>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--tx-warning)]">
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {transit.gpsStatusSummary.hasRealGps
                      ? 'Live GPS'
                      : 'Simulated Demo GPS'}
                  </span>
                </span>
              </div>

              {approachingVehicles.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    title="No approaching vehicles"
                    description="No active buses are currently assigned to routes serving this stop."
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {approachingVehicles.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-bg)] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-[var(--tx-text)]">
                              {v.id}
                            </span>
                            <span className="font-mono text-xs text-[var(--tx-text-subtle)]">
                              {v.registrationNumber}
                            </span>
                            <StatusIndicator status={v.uiStatus} label={v.statusLabel} compact />
                          </div>
                          <p className="mt-1 text-xs font-medium text-[var(--tx-text-muted)]">
                            {v.routeName} · {v.vehicleType}
                          </p>
                        </div>

                        <div className="text-right">
                          {v.stopEta.available ? (
                            <>
                              <p className="inline-flex items-center gap-1 font-mono text-base font-bold text-[var(--tx-accent)] tabular-nums">
                                <Clock className="h-4 w-4" aria-hidden="true" />
                                <span>{v.stopEta.label}</span>
                              </p>
                              <p className="font-mono text-[11px] text-[var(--tx-text-muted)] tabular-nums">
                                {v.stopEta.distanceKm} km away · {v.stopEta.speedUsedKmh} km/h
                                {v.stopEta.usedFallbackSpeed ? ' (nominal)' : ''}
                              </p>
                            </>
                          ) : (
                            <p className="inline-flex items-center gap-1 font-mono text-xs text-[var(--tx-warning)]">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>GPS unavailable</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-[var(--tx-border)] pt-2.5 text-xs">
                        <span className="inline-flex items-center gap-1 text-[var(--tx-text-subtle)]">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Source: {v.gpsStatus === 'real' ? 'Live Hardware GPS' : v.gpsStatus === 'simulated' ? 'Simulated Demo Data' : 'Unavailable'}
                          </span>
                        </span>
                        <Link
                          to={v.trip ? `/trips/${v.trip.id}` : `/trips/vehicle/${v.id}`}
                          className="inline-flex items-center gap-1 font-medium text-[var(--tx-accent)] hover:underline"
                        >
                          <span>Inspect Trip</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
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
