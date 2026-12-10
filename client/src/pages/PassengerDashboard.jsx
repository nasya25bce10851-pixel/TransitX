import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  Compass,
  MapPin,
  Radio,
  Search,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import MapCanvas from '../components/map/MapCanvas';
import Input from '../components/ui/Input';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { usePassengerTransit } from '../hooks/usePassengerTransit';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { ETA_DISCLAIMER, getUpcomingStopsWithEta } from '../utils/etaCalculator';

export default function PassengerDashboard() {
  const navigate = useNavigate();
  const { loading, error, reload, snapshot, transit, forceGpsUnavailable, setForceGpsUnavailable } =
    usePassengerTransit({ includePrivate: false });

  const [searchQuery, setSearchQuery] = useState('');
  const [routeFilter, setRouteFilter] = useState('all');
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [selectedStopId, setSelectedStopId] = useState(null);

  const q = searchQuery.trim().toLowerCase();

  const matchingStops = useMemo(() => {
    if (!q) return transit.stops;
    return transit.stops.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.zone.toLowerCase().includes(q)
    );
  }, [transit.stops, q]);

  const matchingRoutes = useMemo(() => {
    return transit.routes.filter((r) => {
      if (routeFilter !== 'all' && r.id !== routeFilter) return false;
      if (!q) return true;
      const matchesRouteText =
        r.name.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.mode.toLowerCase().includes(q);
      const matchesAnyStop = r.orderedStops.some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.zone.toLowerCase().includes(q) ||
          s.code.toLowerCase().includes(q)
      );
      return matchesRouteText || matchesAnyStop;
    });
  }, [transit.routes, routeFilter, q]);

  const matchingRouteIds = useMemo(() => new Set(matchingRoutes.map((r) => r.id)), [matchingRoutes]);

  const activeVehicles = useMemo(() => {
    return transit.vehicles.filter((v) => {
      if (routeFilter !== 'all' && v.assignedRouteId !== routeFilter) return false;
      if (!q) return true;
      return (
        v.id.toLowerCase().includes(q) ||
        v.registrationNumber.toLowerCase().includes(q) ||
        v.routeName.toLowerCase().includes(q) ||
        (v.nextStop?.name || '').toLowerCase().includes(q) ||
        matchingRouteIds.has(v.assignedRouteId)
      );
    });
  }, [transit.vehicles, routeFilter, q, matchingRouteIds]);

  const selectedVehicle =
    activeVehicles.find((v) => v.id === selectedVehicleId) || activeVehicles[0] || null;

  const selectedRoute =
    transit.routesById[selectedVehicle?.assignedRouteId || routeFilter] ||
    matchingRoutes[0] ||
    null;

  const upcomingStops = useMemo(() => {
    if (!selectedVehicle || !selectedRoute) return [];
    return getUpcomingStopsWithEta(
      selectedVehicle,
      selectedRoute,
      transit.stopsById,
      selectedVehicle.trip
    );
  }, [selectedVehicle, selectedRoute, transit.stopsById]);

  const unreadAlertsCount = (transit.notifications || []).filter((n) => !n.read).length;

  const routeOptions = [
    { value: 'all', label: 'All Public Corridors' },
    ...transit.routes.map((r) => ({
      value: r.id,
      label: `${r.code} · ${r.name}`,
    })),
  ];

  return (
    <ControlRoomLayout title="Passenger Home" fullBleed>
      <div className="relative flex-1 min-h-[680px] lg:h-[calc(100vh-4rem)]">
        {/* Map-first OpenStreetMap Canvas */}
        <MapCanvas
          routes={matchingRoutes}
          stops={matchingStops}
          vehicles={activeVehicles}
          selectedVehicleId={selectedVehicle?.id}
          selectedRouteId={routeFilter === 'all' ? null : routeFilter}
          selectedStopId={selectedStopId}
          onSelectVehicle={(v) => {
            setSelectedStopId(null);
            setSelectedVehicleId(v.id);
          }}
          onSelectStop={(stop) => {
            setSelectedStopId(stop.id);
            navigate(`/stops/${stop.id}`);
          }}
          className="h-[440px] w-full lg:h-full"
        />

        {/* Floating Search, Destinations, Stops & Nearby Buses Panel */}
        <aside className="relative z-10 m-4 flex flex-col rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]/95 p-4 shadow-xl backdrop-blur-md lg:absolute lg:left-4 lg:top-4 lg:bottom-4 lg:m-0 lg:w-96">
          <div className="border-b border-[var(--tx-border)] pb-3.5">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-base font-semibold text-[var(--tx-text)]">
                Passenger Transit Finder
              </h1>
              <Link
                to="/notifications"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--tx-accent)] hover:underline"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{unreadAlertsCount} alerts</span>
              </Link>
            </div>
            <p className="mt-0.5 text-xs text-[var(--tx-text-muted)]">
              Search routes, stops, destinations, or nearby bus IDs
            </p>

            {/* Telemetry Origin Banner */}
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] px-2.5 py-1.5 text-[11px]">
              <span className="flex items-center gap-1.5 text-[var(--tx-warning)]">
                <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {transit.gpsStatusSummary.gpsUnavailable
                    ? 'GPS Unavailable'
                    : transit.gpsStatusSummary.hasRealGps
                      ? 'Live GPS Active'
                      : 'Simulated Demo GPS'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setForceGpsUnavailable((prev) => !prev)}
                className="font-mono text-[10px] text-[var(--tx-text-subtle)] hover:text-[var(--tx-text)] underline cursor-pointer"
              >
                {forceGpsUnavailable ? 'Restore GPS' : 'Test No-GPS'}
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              <Input
                id="passenger-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
                placeholder="Search e.g. Ferry Concourse, Downtown, M1..."
                icon={Search}
              />

              <SelectDropdown
                id="passenger-route-filter"
                value={routeFilter}
                onChange={(e) => setRouteFilter(e.target.value)}
                options={routeOptions}
              />
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Link
                to="/routes"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
              >
                <Compass className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
                <span>Explore Routes</span>
              </Link>
              <Link
                to="/live-tracking"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--tx-accent)] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--tx-accent-hover)]"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Live Bus Map</span>
              </Link>
            </div>
          </div>

          {/* Matching Stops / Destinations Quick Strip when searching */}
          {q && matchingStops.length > 0 && (
            <div className="mt-3 border-b border-[var(--tx-border)] pb-3">
              <p className="text-[11px] font-medium text-[var(--tx-text-muted)]">
                Matching Stops & Destinations ({matchingStops.length})
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                {matchingStops.slice(0, 6).map((stop) => (
                  <Link
                    key={stop.id}
                    to={`/stops/${stop.id}`}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--tx-border)] bg-[var(--tx-bg)] px-2 py-1 text-[11px] text-[var(--tx-text)] hover:border-[var(--tx-accent)]"
                  >
                    <MapPin className="h-3 w-3 text-[var(--tx-accent)]" aria-hidden="true" />
                    <span>{stop.name}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between text-xs text-[var(--tx-text-muted)]">
            <span>
              Nearby Public Buses{' '}
              {!snapshot?.firestoreSeeded && !loading ? '(Demo)' : ''}
            </span>
            <span className="font-mono tabular-nums">{activeVehicles.length} units</span>
          </div>

          <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-1">
            {loading ? (
              <LoadingState rows={4} label="Loading public buses & routes..." />
            ) : error ? (
              <ErrorState title="Unable to load transit feed" description={error} onRetry={reload} />
            ) : activeVehicles.length === 0 ? (
              <EmptyState
                title="No buses or stops match"
                description="Clear your search text or corridor filter to browse all public routes."
                actionLabel="Reset Search"
                onAction={() => {
                  setSearchQuery('');
                  setRouteFilter('all');
                }}
              />
            ) : (
              activeVehicles.map((vehicle) => {
                const isSelected = selectedVehicle?.id === vehicle.id;
                return (
                  <button
                    key={vehicle.id}
                    type="button"
                    onClick={() => {
                      setSelectedStopId(null);
                      setSelectedVehicleId(vehicle.id);
                    }}
                    className={`w-full rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)]'
                        : 'border-[var(--tx-border)] bg-[var(--tx-bg)] hover:bg-[var(--tx-surface-muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--tx-text)]">
                        {vehicle.id} · {vehicle.registrationNumber}
                      </span>
                      <StatusIndicator
                        status={vehicle.gpsStatus === 'unavailable' ? 'offline' : vehicle.uiStatus}
                        label={
                          vehicle.nextStopEta.available
                            ? vehicle.nextStopEta.label
                            : vehicle.statusLabel
                        }
                        compact
                      />
                    </div>
                    <p className="mt-1 text-sm font-medium text-[var(--tx-text)]">
                      {vehicle.routeName}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-xs text-[var(--tx-text-muted)]">
                      <span className="flex items-center gap-1 truncate">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          Next: {vehicle.nextStop?.name || 'Route terminus'}
                        </span>
                      </span>
                      <span className="font-mono text-[10px] uppercase text-[var(--tx-warning)] shrink-0">
                        {vehicle.gpsStatus === 'real'
                          ? 'LIVE'
                          : vehicle.gpsStatus === 'simulated'
                            ? 'SIM'
                            : 'NO GPS'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Floating Selected Bus, Approximate ETA & Upcoming Stops Card */}
        {selectedVehicle && selectedRoute && (
          <div className="relative z-10 m-4 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]/95 p-4 shadow-xl backdrop-blur-md lg:absolute lg:bottom-4 lg:right-14 lg:m-0 lg:w-[440px]">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--tx-border)] pb-3">
              <div>
                <p className="font-mono text-[11px] text-[var(--tx-text-muted)]">
                  {selectedVehicle.id} · {selectedVehicle.vehicleType} ·{' '}
                  {selectedVehicle.gpsStatus === 'real'
                    ? 'Live GPS'
                    : selectedVehicle.gpsStatus === 'simulated'
                      ? 'Simulated GPS'
                      : 'GPS Unavailable'}
                </p>
                <h2 className="mt-0.5 font-display text-sm font-semibold text-[var(--tx-text)]">
                  {selectedRoute.name}
                </h2>
              </div>
              <div className="text-right">
                <div className="flex items-center justify-end gap-1 font-mono text-xs font-semibold text-[var(--tx-accent)] tabular-nums">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {selectedVehicle.nextStopEta.available
                      ? `${selectedVehicle.nextStopEta.label} (${selectedVehicle.nextStopEta.distanceKm} km)`
                      : 'ETA unavailable'}
                  </span>
                </div>
                <p className="text-[10px] text-[var(--tx-text-subtle)]">
                  Every {selectedRoute.headwayMinutes} min
                </p>
              </div>
            </div>

            {selectedVehicle.gpsStatus === 'unavailable' ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-2.5 text-xs text-[var(--tx-text-muted)]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--tx-warning)]" aria-hidden="true" />
                <span>
                  Live GPS coordinates are currently unavailable for {selectedVehicle.id}. Approximate arrival times cannot be computed.
                </span>
              </div>
            ) : (
              <>
                <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
                  {upcomingStops.map(({ stop, stopIndex, isNext, isPassed, eta }) => (
                    <Link
                      key={stop.id}
                      to={`/stops/${stop.id}`}
                      className={`shrink-0 rounded-lg border px-2.5 py-1.5 transition-colors ${
                        isNext
                          ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)]'
                          : isPassed
                            ? 'border-[var(--tx-border)] bg-[var(--tx-bg)] opacity-60'
                            : 'border-[var(--tx-border)] bg-[var(--tx-bg)] hover:border-[var(--tx-accent)]'
                      }`}
                    >
                      <p className="font-mono text-[10px] text-[var(--tx-text-subtle)] tabular-nums">
                        0{stopIndex + 1} · {eta.available ? eta.label : '—'}
                      </p>
                      <p className="text-xs font-medium text-[var(--tx-text)] whitespace-nowrap">
                        {stop.name}
                      </p>
                    </Link>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-snug text-[var(--tx-text-subtle)]">
                  {ETA_DISCLAIMER}
                </p>
              </>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-[var(--tx-border)] pt-2.5 text-xs">
              <Link
                to={`/routes/${selectedRoute.id}`}
                className="font-medium text-[var(--tx-accent)] hover:underline"
              >
                Route Details
              </Link>
              <Link
                to={
                  selectedVehicle.trip
                    ? `/trips/${selectedVehicle.trip.id}`
                    : `/trips/vehicle/${selectedVehicle.id}`
                }
                className="inline-flex items-center gap-1 font-medium text-[var(--tx-accent)] hover:underline"
              >
                <span>Trip & Vehicle Details</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </ControlRoomLayout>
  );
}
