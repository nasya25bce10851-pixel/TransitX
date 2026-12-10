import { useMemo, useState } from 'react';
import { ArrowRight, Bus, Clock, MapPin, Radio, Search } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import MapCanvas from '../components/map/MapCanvas';
import Input from '../components/ui/Input';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import { usePassengerTransit } from '../hooks/usePassengerTransit';
import ControlRoomLayout from '../layouts/ControlRoomLayout';

export default function RouteExplorerPage() {
  const { routeId } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const canSeePrivate = role === 'admin' || role === 'driver';

  const { loading, error, reload, snapshot, transit } = usePassengerTransit({
    includePrivate: canSeePrivate,
  });

  const [query, setQuery] = useState('');

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transit.routes.filter((r) => {
      if (!q) return true;
      const matchRoute =
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.mode.toLowerCase().includes(q);
      const matchStop = r.orderedStops.some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.zone.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q)
      );
      return matchRoute || matchStop;
    });
  }, [transit.routes, query]);

  const activeRoute =
    filteredRoutes.find((r) => r.id === routeId) || filteredRoutes[0] || null;

  const routeVehicles = useMemo(() => {
    if (!activeRoute) return [];
    return transit.vehicles.filter((v) => v.assignedRouteId === activeRoute.id);
  }, [transit.vehicles, activeRoute]);

  return (
    <ControlRoomLayout title="Route Explorer">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Corridor & Route Explorer
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              Search corridors, boarding stops, and destination zones across{' '}
              {snapshot?.firestoreSeeded ? 'Firestore records' : 'demonstration corridors'}.
            </p>
          </div>

          <div className="w-full sm:w-80">
            <Input
              id="route-explorer-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onClear={() => setQuery('')}
              placeholder="Search route, stop, or zone..."
              icon={Search}
            />
          </div>
        </div>

        {loading ? (
          <LoadingState rows={5} label="Loading transit routes and stops..." />
        ) : error ? (
          <ErrorState title="Unable to load routes" description={error} onRetry={reload} />
        ) : filteredRoutes.length === 0 ? (
          <EmptyState
            title="No routes match your search"
            description="Try searching by route code (M1, M2, M3), stop name, or district zone."
            actionLabel="Reset Filter"
            onAction={() => setQuery('')}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Route Selector List */}
            <aside className="space-y-3 lg:col-span-4">
              {filteredRoutes.map((route) => {
                const isSelected = activeRoute?.id === route.id;
                const count = transit.vehicles.filter(
                  (v) => v.assignedRouteId === route.id
                ).length;

                return (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => navigate(`/routes/${route.id}`)}
                    className={`w-full rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)]'
                        : 'border-[var(--tx-border)] bg-[var(--tx-surface)] hover:bg-[var(--tx-surface-muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[var(--tx-text)]">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: route.color }}
                          aria-hidden="true"
                        />
                        <span>{route.code}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--tx-text-muted)] tabular-nums">
                        Every {route.headwayMinutes} min
                      </span>
                    </div>

                    <h2 className="mt-1.5 font-display text-sm font-semibold text-[var(--tx-text)]">
                      {route.name}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--tx-text-muted)]">
                      {route.mode} · {route.orderedStops.length} stops · {count} buses
                    </p>
                  </button>
                );
              })}
            </aside>

            {/* Route Map + Stops + Assigned Vehicles */}
            {activeRoute && (
              <div className="space-y-6 lg:col-span-8">
                <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tx-border)] px-5 py-3.5">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                        {activeRoute.name}
                      </h2>
                      <p className="text-xs text-[var(--tx-text-muted)]">
                        {activeRoute.mode} · {activeRoute.visibility === 'public' ? 'Public Corridor' : 'Private Corridor'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--tx-warning)]">
                      <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {transit.gpsStatusSummary.hasRealGps
                          ? 'Live GPS'
                          : 'Simulated Demonstration GPS'}
                      </span>
                    </div>
                  </div>

                  <MapCanvas
                    routes={[activeRoute]}
                    stops={activeRoute.orderedStops}
                    vehicles={routeVehicles}
                    selectedRouteId={activeRoute.id}
                    onSelectVehicle={(v) =>
                      navigate(v.trip ? `/trips/${v.trip.id}` : `/trips/vehicle/${v.id}`)
                    }
                    onSelectStop={(stop) => navigate(`/stops/${stop.id}`)}
                    className="h-72 w-full"
                  />
                </div>

                {/* Ordered Stops Timeline */}
                <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                    <h3 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                      Stops Along {activeRoute.code}
                    </h3>
                    <span className="font-mono text-xs text-[var(--tx-text-muted)] tabular-nums">
                      {activeRoute.orderedStops.length} boarding stations
                    </span>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {activeRoute.orderedStops.map((stop, idx) => (
                      <Link
                        key={stop.id}
                        to={`/stops/${stop.id}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 hover:border-[var(--tx-accent)] transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                            Stop 0{idx + 1} · {stop.code} · {stop.zone}
                          </p>
                          <p className="mt-0.5 truncate text-sm font-medium text-[var(--tx-text)]">
                            {stop.name}
                          </p>
                        </div>
                        <MapPin className="h-4 w-4 shrink-0 text-[var(--tx-accent)]" aria-hidden="true" />
                      </Link>
                    ))}
                  </div>
                </section>

                {/* Active Vehicles on Route */}
                <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                    <h3 className="font-display text-sm font-semibold text-[var(--tx-text)]">
                      Vehicles Assigned to {activeRoute.code}
                    </h3>
                    <span className="font-mono text-xs text-[var(--tx-text-muted)] tabular-nums">
                      {routeVehicles.length} units
                    </span>
                  </div>

                  {routeVehicles.length === 0 ? (
                    <div className="mt-4">
                      <EmptyState
                        title="No vehicles currently assigned"
                        description="Check back later when buses are dispatched to this corridor."
                      />
                    </div>
                  ) : (
                    <div className="mt-4 space-y-2.5">
                      {routeVehicles.map((v) => (
                        <div
                          key={v.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3.5"
                        >
                          <div className="flex items-center gap-3">
                            <Bus className="h-4 w-4 text-[var(--tx-accent)] shrink-0" aria-hidden="true" />
                            <div>
                              <p className="font-mono text-xs font-semibold text-[var(--tx-text)]">
                                {v.id} · {v.registrationNumber}
                              </p>
                              <p className="text-xs text-[var(--tx-text-muted)]">
                                {v.model} · Next: {v.nextStop?.name || 'Terminus'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <StatusIndicator
                              status={v.uiStatus}
                              label={v.statusLabel}
                              compact
                            />
                            <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--tx-text)] tabular-nums">
                              <Clock className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
                              <span>
                                {v.nextStopEta.available ? v.nextStopEta.label : 'No GPS'}
                              </span>
                            </span>
                            <Link
                              to={v.trip ? `/trips/${v.trip.id}` : `/trips/vehicle/${v.id}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--tx-accent)] hover:underline"
                            >
                              <span>Trip</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </ControlRoomLayout>
  );
}
