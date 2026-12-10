import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bus,
  Edit3,
  MapPin,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import MapCanvas from '../components/map/MapCanvas';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Modal, { ConfirmDeleteModal } from '../components/ui/Modal';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import {
  deleteAdminRoute,
  loadAdminControlRoomData,
  saveAdminRoute,
  saveAdminStop,
} from '../services/adminCrudService';

const EMPTY_ROUTE_FORM = {
  id: '',
  code: '',
  name: '',
  organizationId: '',
  visibility: 'public',
  mode: 'Public Bus',
  color: '#3B82F6',
  headwayMinutes: 10,
  stopIds: [],
  active: true,
  isSampleData: false,
};

const EMPTY_STOP_FORM = {
  id: '',
  code: '',
  name: '',
  routeIds: [],
  latitude: 37.779,
  longitude: -122.419,
  zone: 'Downtown',
  visibility: 'public',
  accessible: true,
  isSampleData: false,
};

export default function AdminRoutesPage() {
  const { getIdToken } = useAuth();

  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [fromFirestore, setFromFirestore] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState('all');
  const [selectedRouteId, setSelectedRouteId] = useState('RT-101');
  const [selectedStopId, setSelectedStopId] = useState('');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  // Route Modal
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [isNewRoute, setIsNewRoute] = useState(true);
  const [routeForm, setRouteForm] = useState(EMPTY_ROUTE_FORM);
  const [routeFormError, setRouteFormError] = useState('');
  const [savingRoute, setSavingRoute] = useState(false);
  const [stopToAppend, setStopToAppend] = useState('');

  // Stop Modal
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [isNewStop, setIsNewStop] = useState(true);
  const [stopForm, setStopForm] = useState(EMPTY_STOP_FORM);
  const [stopFormError, setStopFormError] = useState('');
  const [savingStop, setSavingStop] = useState(false);

  // Delete Route Confirmation
  const [deleteRouteTarget, setDeleteRouteTarget] = useState(null);
  const [deletingRoute, setDeletingRoute] = useState(false);
  const [deleteRouteError, setDeleteRouteError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await loadAdminControlRoomData();
      setRoutes(data.routes);
      setStops(data.stops);
      setVehicles(data.vehicles);
      setOrganizations(data.organizations);
      setFromFirestore(data.firestoreSeeded);
      setSelectedRouteId((prev) =>
        data.routes.some((r) => r.id === prev) ? prev : data.routes[0]?.id || ''
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load routes and stops.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stopsById = useMemo(
    () => Object.fromEntries(stops.map((s) => [s.id, s])),
    [stops]
  );

  const filteredRoutes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return routes.filter((r) => {
      const matchesVis = visibilityFilter === 'all' || r.visibility === visibilityFilter;
      const matchesQ =
        !q ||
        r.id.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.organizationId.toLowerCase().includes(q);
      return matchesVis && matchesQ;
    });
  }, [routes, searchQuery, visibilityFilter]);

  const selectedRoute =
    filteredRoutes.find((r) => r.id === selectedRouteId) || filteredRoutes[0] || null;

  const selectedRouteStops = useMemo(() => {
    if (!selectedRoute) return [];
    return (selectedRoute.stopIds || []).map((sid) => stopsById[sid]).filter(Boolean);
  }, [selectedRoute, stopsById]);

  const selectedRouteVehicles = useMemo(() => {
    if (!selectedRoute) return [];
    return vehicles.filter((v) => v.assignedRouteId === selectedRoute.id);
  }, [selectedRoute, vehicles]);

  const mapRoutes = useMemo(() => {
    if (!selectedRoute) return [];
    return [
      {
        ...selectedRoute,
        orderedStops: selectedRouteStops,
      },
    ];
  }, [selectedRoute, selectedRouteStops]);

  const openAddRoute = () => {
    const org = organizations[0];
    setIsNewRoute(true);
    setRouteFormError('');
    setRouteForm({
      ...EMPTY_ROUTE_FORM,
      id: `RT-${Math.floor(300 + Math.random() * 600)}`,
      code: `C${Math.floor(30 + Math.random() * 60)}`,
      organizationId: org?.id || 'ORG-METRO',
      stopIds: stops.slice(0, 2).map((s) => s.id),
    });
    setStopToAppend(stops[2]?.id || stops[0]?.id || '');
    setRouteModalOpen(true);
  };

  const openEditRoute = (route) => {
    setIsNewRoute(false);
    setRouteFormError('');
    setRouteForm({
      id: route.id,
      code: route.code,
      name: route.name,
      organizationId: route.organizationId,
      visibility: route.visibility,
      mode: route.mode,
      color: route.color || '#3B82F6',
      headwayMinutes: route.headwayMinutes ?? 10,
      stopIds: Array.isArray(route.stopIds) ? [...route.stopIds] : [],
      active: Boolean(route.active),
      isSampleData: Boolean(route.isSampleData),
    });
    setStopToAppend(stops[0]?.id || '');
    setRouteModalOpen(true);
  };

  const handleMoveStopInRoute = (index, delta) => {
    setRouteForm((prev) => {
      const next = [...prev.stopIds];
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= next.length) return prev;
      [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
      return { ...prev, stopIds: next };
    });
  };

  const handleSaveRoute = async (e) => {
    e.preventDefault();
    setRouteFormError('');
    setSavingRoute(true);
    try {
      const idToken = await getIdToken();
      const orgObj = organizations.find((o) => o.id === routeForm.organizationId.trim());
      const saved = await saveAdminRoute({
        idToken,
        route: routeForm,
        isNew: isNewRoute,
        fallbackOrg: orgObj,
      });

      setRoutes((prev) => {
        const idx = prev.findIndex((r) => r.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [...prev, saved].sort((a, b) => a.id.localeCompare(b.id));
      });
      setSelectedRouteId(saved.id);
      setFromFirestore(true);
      setRouteModalOpen(false);
      setNotice(`${isNewRoute ? 'Created' : 'Updated'} route ${saved.code} — ${saved.name}.`);
    } catch (err) {
      setRouteFormError(err instanceof Error ? err.message : 'Unable to save route.');
    } finally {
      setSavingRoute(false);
    }
  };

  const handleDeleteRoute = async () => {
    if (!deleteRouteTarget) return;
    setDeletingRoute(true);
    setDeleteRouteError('');
    try {
      const idToken = await getIdToken();
      await deleteAdminRoute({ idToken, routeId: deleteRouteTarget.id });
      setRoutes((prev) => prev.filter((r) => r.id !== deleteRouteTarget.id));
      if (selectedRouteId === deleteRouteTarget.id) {
        setSelectedRouteId('');
      }
      setNotice(`Deleted route ${deleteRouteTarget.code} (${deleteRouteTarget.id}).`);
      setDeleteRouteTarget(null);
    } catch (err) {
      setDeleteRouteError(err instanceof Error ? err.message : 'Unable to delete route.');
    } finally {
      setDeletingRoute(false);
    }
  };

  const openAddStop = () => {
    setIsNewStop(true);
    setStopFormError('');
    setStopForm({
      ...EMPTY_STOP_FORM,
      id: `STP-${Math.floor(200 + Math.random() * 700)}`,
      code: `ST${Math.floor(200 + Math.random() * 700)}`,
      routeIds: selectedRoute ? [selectedRoute.id] : [],
      visibility: selectedRoute?.visibility || 'public',
    });
    setStopModalOpen(true);
  };

  const openEditStop = (stop) => {
    setIsNewStop(false);
    setStopFormError('');
    setStopForm({
      id: stop.id,
      code: stop.code,
      name: stop.name,
      routeIds: Array.isArray(stop.routeIds) ? [...stop.routeIds] : [],
      latitude: stop.latitude,
      longitude: stop.longitude,
      zone: stop.zone || 'Downtown',
      visibility: stop.visibility || 'public',
      accessible: Boolean(stop.accessible),
      isSampleData: Boolean(stop.isSampleData),
    });
    setStopModalOpen(true);
  };

  const handleSaveStop = async (e) => {
    e.preventDefault();
    setStopFormError('');
    setSavingStop(true);
    try {
      const idToken = await getIdToken();
      const savedStop = await saveAdminStop({
        idToken,
        stop: stopForm,
        isNew: isNewStop,
      });

      setStops((prev) => {
        const idx = prev.findIndex((s) => s.id === savedStop.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = savedStop;
          return copy;
        }
        return [...prev, savedStop].sort((a, b) => a.id.localeCompare(b.id));
      });

      // If newly added stop is linked to selectedRoute, ensure route.stopIds includes it
      if (
        isNewStop &&
        selectedRoute &&
        savedStop.routeIds.includes(selectedRoute.id) &&
        !(selectedRoute.stopIds || []).includes(savedStop.id)
      ) {
        const updatedRoute = {
          ...selectedRoute,
          stopIds: [...(selectedRoute.stopIds || []), savedStop.id],
        };
        const orgObj = organizations.find((o) => o.id === updatedRoute.organizationId);
        await saveAdminRoute({
          idToken,
          route: updatedRoute,
          isNew: false,
          fallbackOrg: orgObj,
        });
        setRoutes((prev) => prev.map((r) => (r.id === updatedRoute.id ? updatedRoute : r)));
      }

      setSelectedStopId(savedStop.id);
      setFromFirestore(true);
      setStopModalOpen(false);
      setNotice(`${isNewStop ? 'Added' : 'Updated'} stop ${savedStop.code} — ${savedStop.name}.`);
    } catch (err) {
      setStopFormError(err instanceof Error ? err.message : 'Unable to save stop.');
    } finally {
      setSavingStop(false);
    }
  };

  return (
    <ControlRoomLayout title="Route & Stop Management">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-accent)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Corridor Topology · Server & Firestore Enforced</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Route & Stop Administration
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              {fromFirestore
                ? `Managing ${routes.length} routes and ${stops.length} stops in Firestore.`
                : 'Previewing Stage 4 corridors. Creating or editing routes and stops persists to Firestore.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" icon={RefreshCw} onClick={loadData} disabled={loading}>
              Refresh
            </Button>
            <Button variant="secondary" icon={MapPin} onClick={openAddStop}>
              Add Stop
            </Button>
            <Button variant="primary" icon={Plus} onClick={openAddRoute}>
              Add Route
            </Button>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-[var(--tx-nominal)]/40 bg-[var(--tx-nominal-soft)] px-4 py-3 text-xs font-medium text-[var(--tx-nominal)]">
            {notice}
          </div>
        )}

        <div className="grid gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4 md:grid-cols-12">
          <div className="md:col-span-8">
            <Input
              id="route-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search route ID, code, corridor name, or organization..."
              icon={Search}
            />
          </div>
          <div className="md:col-span-4">
            <SelectDropdown
              id="route-vis-filter"
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Corridors (Public & Private)' },
                { value: 'public', label: 'Public Transit Routes' },
                { value: 'private', label: 'Private Fleet Routes' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <LoadingState rows={6} label="Loading route & stop topology..." />
        ) : errorMsg ? (
          <ErrorState title="Unable to load routes" description={errorMsg} onRetry={loadData} />
        ) : filteredRoutes.length === 0 ? (
          <EmptyState
            title="No routes found"
            description="Adjust search or create a new transit corridor."
            actionLabel="Add Route"
            onAction={openAddRoute}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Route List */}
            <div className="space-y-3 lg:col-span-5">
              {filteredRoutes.map((route) => {
                const isSelected = selectedRoute?.id === route.id;
                const assignedCount = vehicles.filter((v) => v.assignedRouteId === route.id).length;
                return (
                  <div
                    key={route.id}
                    onClick={() => setSelectedRouteId(route.id)}
                    className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                      isSelected
                        ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)]'
                        : 'border-[var(--tx-border)] bg-[var(--tx-surface)] hover:bg-[var(--tx-surface-muted)]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: route.color || '#3B82F6' }}
                        />
                        <div>
                          <p className="font-mono text-xs font-semibold text-[var(--tx-text)]">
                            {route.code} · {route.id}
                          </p>
                          <h2 className="font-display text-base font-bold text-[var(--tx-text)]">
                            {route.name}
                          </h2>
                        </div>
                      </div>
                      <StatusIndicator
                        status={route.active ? 'nominal' : 'offline'}
                        label={route.active ? 'Active' : 'Inactive'}
                        compact
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--tx-text-muted)]">
                      <span>
                        {route.visibility === 'public' ? 'Public' : 'Private'} · {route.mode} ·{' '}
                        <span className="tabular-nums">{route.headwayMinutes}m headway</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums">
                        {(route.stopIds || []).length} stops · {assignedCount} units
                      </span>
                    </div>

                    <div
                      className="mt-3 flex items-center justify-end gap-2 border-t border-[var(--tx-border)]/70 pt-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={Edit3}
                        onClick={() => openEditRoute(route)}
                      >
                        Edit Route
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        icon={Trash2}
                        onClick={() => {
                          setDeleteRouteError('');
                          setDeleteRouteTarget(route);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Route Details + Corridor Map + Stop Editor */}
            {selectedRoute && (
              <div className="space-y-5 lg:col-span-7">
                <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tx-border)] px-5 py-3.5">
                    <div>
                      <p className="font-mono text-xs text-[var(--tx-text-muted)]">
                        {selectedRoute.id} · {selectedRoute.organizationId}
                      </p>
                      <h2 className="font-display text-lg font-bold text-[var(--tx-text)]">
                        {selectedRoute.code} — {selectedRoute.name}
                      </h2>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-[var(--tx-text-muted)]">
                      <span className="flex items-center gap-1 tabular-nums">
                        <Bus className="h-3.5 w-3.5 text-[var(--tx-accent)]" />
                        {selectedRouteVehicles.length} assigned vehicles
                      </span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <RouteIcon className="h-3.5 w-3.5 text-[var(--tx-nominal)]" />
                        {selectedRouteStops.length} stops
                      </span>
                    </div>
                  </div>

                  <MapCanvas
                    routes={mapRoutes}
                    stops={selectedRouteStops}
                    selectedRouteId={selectedRoute.id}
                    selectedStopId={selectedStopId}
                    onSelectStop={(stop) => setSelectedStopId(stop.id)}
                    center={
                      selectedRouteStops[0]
                        ? [selectedRouteStops[0].latitude, selectedRouteStops[0].longitude]
                        : [37.778, -122.419]
                    }
                    className="h-[280px] w-full"
                  />
                </div>

                {/* Ordered Stops Table */}
                <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
                  <div className="flex items-center justify-between border-b border-[var(--tx-border)] px-5 py-3.5">
                    <div>
                      <h3 className="font-display text-base font-bold text-[var(--tx-text)]">
                        Corridor Stops ({selectedRouteStops.length})
                      </h3>
                      <p className="text-xs text-[var(--tx-text-muted)]">
                        Edit coordinates, accessibility, or zones for stops along {selectedRoute.code}.
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" icon={Plus} onClick={openAddStop}>
                      Add Stop to Route
                    </Button>
                  </div>

                  {selectedRouteStops.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[var(--tx-text-muted)]">
                      No stops assigned to this route yet. Click &ldquo;Add Stop to Route&rdquo; or edit the route stop list.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--tx-border)]">
                      {selectedRouteStops.map((stop, idx) => (
                        <div
                          key={stop.id}
                          onClick={() => setSelectedStopId(stop.id)}
                          className={`flex cursor-pointer items-center justify-between gap-3 px-5 py-3 text-xs transition-colors ${
                            selectedStopId === stop.id
                              ? 'bg-[var(--tx-accent-soft)]'
                              : 'hover:bg-[var(--tx-surface-muted)]/40'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--tx-surface-muted)] font-mono text-[11px] font-bold text-[var(--tx-text)]">
                              {idx + 1}
                            </span>
                            <div>
                              <p className="font-semibold text-[var(--tx-text)]">
                                {stop.name}{' '}
                                <span className="font-mono text-[var(--tx-text-muted)]">
                                  ({stop.code})
                                </span>
                              </p>
                              <p className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                                {stop.latitude.toFixed(4)}, {stop.longitude.toFixed(4)} · Zone:{' '}
                                {stop.zone} · {stop.accessible ? 'ADA Accessible' : 'Standard'}
                              </p>
                            </div>
                          </div>

                          <Button
                            size="sm"
                            variant="secondary"
                            icon={Edit3}
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditStop(stop);
                            }}
                          >
                            Edit Stop
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* All Stops Directory Quick Editor */}
        {!loading && stops.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
            <div className="flex items-center justify-between border-b border-[var(--tx-border)] px-5 py-3.5">
              <h2 className="font-display text-base font-bold text-[var(--tx-text)]">
                All Network Stops ({stops.length})
              </h2>
              <Button size="sm" variant="secondary" icon={Plus} onClick={openAddStop}>
                New Stop
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--tx-border)] bg-[var(--tx-surface-muted)]/50 text-[var(--tx-text-muted)]">
                    <th className="px-4 py-2.5">Code / ID</th>
                    <th className="px-4 py-2.5">Stop Name</th>
                    <th className="px-4 py-2.5">Coordinates</th>
                    <th className="px-4 py-2.5">Zone & Scope</th>
                    <th className="px-4 py-2.5">Linked Routes</th>
                    <th className="px-4 py-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--tx-border)]">
                  {stops.map((stop) => (
                    <tr key={stop.id} className="hover:bg-[var(--tx-surface-muted)]/40">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[var(--tx-text)]">
                        {stop.code} · {stop.id}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-[var(--tx-text)]">{stop.name}</td>
                      <td className="px-4 py-2.5 font-mono text-[var(--tx-text-muted)] tabular-nums">
                        {Number(stop.latitude).toFixed(4)}, {Number(stop.longitude).toFixed(4)}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--tx-text-muted)]">
                        {stop.zone} ({stop.visibility})
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[var(--tx-text-muted)]">
                        {(stop.routeIds || []).join(', ') || 'None'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={Edit3}
                          onClick={() => openEditStop(stop)}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Route Modal */}
      <Modal
        open={routeModalOpen}
        onClose={() => setRouteModalOpen(false)}
        title={isNewRoute ? 'Add Transit Route' : `Edit Route ${routeForm.code}`}
        subtitle="Configure corridor metadata and ordered sequence of stops."
      >
        <form onSubmit={handleSaveRoute} className="space-y-4">
          {routeFormError && (
            <div className="rounded-lg border border-[var(--tx-critical)]/40 bg-[var(--tx-critical-soft)] px-3.5 py-2.5 text-xs text-[var(--tx-critical)]">
              {routeFormError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="rt-id" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Route ID
              </label>
              <Input
                id="rt-id"
                value={routeForm.id}
                disabled={!isNewRoute}
                onChange={(e) => setRouteForm((p) => ({ ...p, id: e.target.value.toUpperCase() }))}
                required
              />
            </div>

            <div>
              <label htmlFor="rt-code" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Route Code
              </label>
              <Input
                id="rt-code"
                value={routeForm.code}
                onChange={(e) => setRouteForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="e.g. M12"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="rt-name" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Corridor Name
              </label>
              <Input
                id="rt-name"
                value={routeForm.name}
                onChange={(e) => setRouteForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Bayfront Express Corridor"
                required
              />
            </div>

            <div>
              <label htmlFor="rt-org" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Organization
              </label>
              <SelectDropdown
                id="rt-org"
                value={routeForm.organizationId}
                onChange={(e) => setRouteForm((p) => ({ ...p, organizationId: e.target.value }))}
                options={organizations.map((o) => ({
                  value: o.id,
                  label: `${o.code} — ${o.name}`,
                }))}
              />
            </div>

            <div>
              <label htmlFor="rt-vis" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Visibility Scope
              </label>
              <SelectDropdown
                id="rt-vis"
                value={routeForm.visibility}
                onChange={(e) => setRouteForm((p) => ({ ...p, visibility: e.target.value }))}
                options={[
                  { value: 'public', label: 'Public Transit' },
                  { value: 'private', label: 'Private Fleet' },
                ]}
              />
            </div>

            <div>
              <label htmlFor="rt-mode" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Service Mode
              </label>
              <SelectDropdown
                id="rt-mode"
                value={routeForm.mode}
                onChange={(e) => setRouteForm((p) => ({ ...p, mode: e.target.value }))}
                options={[
                  { value: 'Public Bus', label: 'Public Bus' },
                  { value: 'Electric Bus', label: 'Electric Bus' },
                  { value: 'Corporate Shuttle', label: 'Corporate Shuttle' },
                  { value: 'Commercial Van', label: 'Commercial Van' },
                ]}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="rt-headway" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                  Headway (min)
                </label>
                <Input
                  id="rt-headway"
                  type="number"
                  min={1}
                  max={180}
                  value={routeForm.headwayMinutes}
                  onChange={(e) =>
                    setRouteForm((p) => ({ ...p, headwayMinutes: Number(e.target.value) }))
                  }
                  required
                />
              </div>

              <div>
                <label htmlFor="rt-color" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                  Map Color
                </label>
                <Input
                  id="rt-color"
                  value={routeForm.color}
                  onChange={(e) => setRouteForm((p) => ({ ...p, color: e.target.value }))}
                  placeholder="#3B82F6"
                  required
                />
              </div>
            </div>
          </div>

          {/* Ordered Stops Picker */}
          <div className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3">
            <p className="text-xs font-semibold text-[var(--tx-text)]">
              Ordered Corridor Stops ({routeForm.stopIds.length})
            </p>
            <div className="mt-2 flex gap-2">
              <div className="flex-1">
                <SelectDropdown
                  id="rt-add-stop"
                  value={stopToAppend}
                  onChange={(e) => setStopToAppend(e.target.value)}
                  options={stops.map((s) => ({
                    value: s.id,
                    label: `${s.code} — ${s.name}`,
                  }))}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (stopToAppend && !routeForm.stopIds.includes(stopToAppend)) {
                    setRouteForm((p) => ({ ...p, stopIds: [...p.stopIds, stopToAppend] }));
                  }
                }}
              >
                Append Stop
              </Button>
            </div>

            <div className="mt-2.5 max-h-36 space-y-1.5 overflow-y-auto">
              {routeForm.stopIds.map((sid, idx) => {
                const st = stopsById[sid];
                return (
                  <div
                    key={sid}
                    className="flex items-center justify-between rounded-md border border-[var(--tx-border)] bg-[var(--tx-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-mono text-[var(--tx-text)]">
                      {idx + 1}. {st ? `${st.name} (${st.code})` : sid}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveStopInRoute(idx, -1)}
                        className="rounded p-1 text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)]"
                        aria-label="Move stop up"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveStopInRoute(idx, 1)}
                        className="rounded p-1 text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)]"
                        aria-label="Move stop down"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRouteForm((p) => ({
                            ...p,
                            stopIds: p.stopIds.filter((item) => item !== sid),
                          }))
                        }
                        className="rounded p-1 text-[var(--tx-critical)] hover:bg-[var(--tx-critical-soft)]"
                        aria-label="Remove stop from route"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--tx-text)]">
            <input
              type="checkbox"
              checked={routeForm.active}
              onChange={(e) => setRouteForm((p) => ({ ...p, active: e.target.checked }))}
              className="h-4 w-4 rounded border-[var(--tx-border)]"
            />
            Route Active in Service Dispatch
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-[var(--tx-border)] pt-4">
            <Button type="button" variant="secondary" onClick={() => setRouteModalOpen(false)} disabled={savingRoute}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingRoute}>
              {savingRoute ? 'Saving...' : isNewRoute ? 'Create Route' : 'Save Route'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Stop Modal */}
      <Modal
        open={stopModalOpen}
        onClose={() => setStopModalOpen(false)}
        title={isNewStop ? 'Add Transit Stop' : `Edit Stop ${stopForm.code}`}
        subtitle="Manage stop geolocation, fare zone, accessibility, and route memberships."
      >
        <form onSubmit={handleSaveStop} className="space-y-4">
          {stopFormError && (
            <div className="rounded-lg border border-[var(--tx-critical)]/40 bg-[var(--tx-critical-soft)] px-3.5 py-2.5 text-xs text-[var(--tx-critical)]">
              {stopFormError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="stp-id" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Stop ID
              </label>
              <Input
                id="stp-id"
                value={stopForm.id}
                disabled={!isNewStop}
                onChange={(e) => setStopForm((p) => ({ ...p, id: e.target.value.toUpperCase() }))}
                required
              />
            </div>

            <div>
              <label htmlFor="stp-code" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Stop Code
              </label>
              <Input
                id="stp-code"
                value={stopForm.code}
                onChange={(e) => setStopForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="stp-name" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Stop Name
              </label>
              <Input
                id="stp-name"
                value={stopForm.name}
                onChange={(e) => setStopForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>

            <div>
              <label htmlFor="stp-lat" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Latitude
              </label>
              <Input
                id="stp-lat"
                type="number"
                step="0.0001"
                value={stopForm.latitude}
                onChange={(e) => setStopForm((p) => ({ ...p, latitude: Number(e.target.value) }))}
                required
              />
            </div>

            <div>
              <label htmlFor="stp-lng" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Longitude
              </label>
              <Input
                id="stp-lng"
                type="number"
                step="0.0001"
                value={stopForm.longitude}
                onChange={(e) => setStopForm((p) => ({ ...p, longitude: Number(e.target.value) }))}
                required
              />
            </div>

            <div>
              <label htmlFor="stp-zone" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Fare / Sector Zone
              </label>
              <Input
                id="stp-zone"
                value={stopForm.zone}
                onChange={(e) => setStopForm((p) => ({ ...p, zone: e.target.value }))}
                required
              />
            </div>

            <div>
              <label htmlFor="stp-vis" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Visibility Scope
              </label>
              <SelectDropdown
                id="stp-vis"
                value={stopForm.visibility}
                onChange={(e) => setStopForm((p) => ({ ...p, visibility: e.target.value }))}
                options={[
                  { value: 'public', label: 'Public Stop' },
                  { value: 'private', label: 'Private Facility Stop' },
                ]}
              />
            </div>
          </div>

          <div className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3">
            <p className="mb-2 text-xs font-medium text-[var(--tx-text-muted)]">
              Serving Routes
            </p>
            <div className="flex flex-wrap gap-2">
              {routes.map((r) => {
                const checked = stopForm.routeIds.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${
                      checked
                        ? 'border-[var(--tx-accent)] bg-[var(--tx-accent-soft)] text-[var(--tx-accent)]'
                        : 'border-[var(--tx-border)] text-[var(--tx-text-muted)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setStopForm((p) => ({
                          ...p,
                          routeIds: e.target.checked
                            ? [...p.routeIds, r.id]
                            : p.routeIds.filter((rid) => rid !== r.id),
                        }));
                      }}
                    />
                    <span>{r.code}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--tx-text)]">
            <input
              type="checkbox"
              checked={stopForm.accessible}
              onChange={(e) => setStopForm((p) => ({ ...p, accessible: e.target.checked }))}
              className="h-4 w-4 rounded border-[var(--tx-border)]"
            />
            ADA Wheelchair Accessible Platform
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-[var(--tx-border)] pt-4">
            <Button type="button" variant="secondary" onClick={() => setStopModalOpen(false)} disabled={savingStop}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingStop}>
              {savingStop ? 'Saving...' : isNewStop ? 'Create Stop' : 'Save Stop'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Route Confirmation */}
      <ConfirmDeleteModal
        open={Boolean(deleteRouteTarget)}
        title="Confirm Route Deletion"
        itemName={
          deleteRouteTarget ? `${deleteRouteTarget.code} — ${deleteRouteTarget.name}` : ''
        }
        warningText="Deleting this corridor removes its Firestore /routes record. Vehicles assigned to this route should be reassigned immediately."
        busy={deletingRoute}
        errorMsg={deleteRouteError}
        onConfirm={handleDeleteRoute}
        onClose={() => setDeleteRouteTarget(null)}
      />
    </ControlRoomLayout>
  );
}
