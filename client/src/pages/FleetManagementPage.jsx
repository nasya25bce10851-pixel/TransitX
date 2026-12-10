import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Battery,
  Building2,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Modal, { ConfirmDeleteModal } from '../components/ui/Modal';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import {
  deleteAdminVehicle,
  loadAdminControlRoomData,
  saveAdminVehicle,
} from '../services/adminCrudService';

const EMPTY_VEHICLE_FORM = {
  id: '',
  registrationNumber: '',
  vehicleType: 'Public Bus',
  model: '',
  assignedDriverId: '',
  assignedRouteId: '',
  organizationId: '',
  operationalStatus: 'standby',
  visibility: 'public',
  capacity: 48,
  batteryPct: 100,
  isSampleData: false,
};

function mapStatusMeta(operationalStatus) {
  switch (operationalStatus) {
    case 'in_service':
      return { tone: 'nominal', label: 'In Service' };
    case 'delayed':
      return { tone: 'warning', label: 'Delayed' };
    case 'charging':
      return { tone: 'charging', label: 'Depot Charging' };
    case 'maintenance':
      return { tone: 'critical', label: 'Maintenance Hold' };
    default:
      return { tone: 'offline', label: 'Standby' };
  }
}

function formatUpdatedAt(ts) {
  if (!ts) return 'Local / Sample';
  if (typeof ts?.toDate === 'function') {
    return ts.toDate().toISOString().replace('T', ' ').slice(0, 19);
  }
  return String(ts);
}

export default function FleetManagementPage() {
  const { getIdToken } = useAuth();

  const [fleet, setFleet] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [fromFirestore, setFromFirestore] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [visibilityFilter, setVisibilityFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('BUS-101');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [updatingId, setUpdatingId] = useState('');

  // Modal states (Add / Edit / Delete confirmation)
  const [formOpen, setFormOpen] = useState(false);
  const [isNewVehicle, setIsNewVehicle] = useState(true);
  const [formData, setFormData] = useState(EMPTY_VEHICLE_FORM);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadFleet = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await loadAdminControlRoomData();
      setFleet(data.vehicles);
      setRoutes(data.routes);
      setDrivers(data.drivers);
      setOrganizations(data.organizations);
      setFromFirestore(data.firestoreSeeded);
      setSelectedId((prev) =>
        data.vehicles.some((r) => r.id === prev) ? prev : data.vehicles[0]?.id || ''
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load fleet vehicles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFleet();
  }, [loadFleet]);

  const filteredFleet = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fleet.filter((v) => {
      const matchesQuery =
        !q ||
        v.id.toLowerCase().includes(q) ||
        v.registrationNumber.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        (v.assignedRouteId || '').toLowerCase().includes(q) ||
        (v.assignedDriverId || '').toLowerCase().includes(q) ||
        (v.organizationId || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || v.operationalStatus === statusFilter;
      const matchesType = typeFilter === 'all' || v.vehicleType === typeFilter;
      const matchesVis = visibilityFilter === 'all' || v.visibility === visibilityFilter;
      return matchesQuery && matchesStatus && matchesType && matchesVis;
    });
  }, [fleet, searchQuery, statusFilter, typeFilter, visibilityFilter]);

  const selectedVehicle =
    filteredFleet.find((v) => v.id === selectedId) || filteredFleet[0] || null;

  const driversById = useMemo(
    () => Object.fromEntries(drivers.map((d) => [d.id, d])),
    [drivers]
  );

  const routesById = useMemo(
    () => Object.fromEntries(routes.map((r) => [r.id, r])),
    [routes]
  );

  const openAddModal = () => {
    const defaultRoute = routes[0];
    const defaultOrg = organizations[0];
    setIsNewVehicle(true);
    setFormError('');
    setFormData({
      ...EMPTY_VEHICLE_FORM,
      id: `BUS-${Math.floor(200 + Math.random() * 700)}`,
      assignedRouteId: defaultRoute?.id || 'RT-101',
      organizationId: defaultRoute?.organizationId || defaultOrg?.id || 'ORG-METRO',
      visibility: defaultRoute?.visibility || 'public',
    });
    setFormOpen(true);
  };

  const openEditModal = (vehicle) => {
    setIsNewVehicle(false);
    setFormError('');
    setFormData({
      id: vehicle.id,
      registrationNumber: vehicle.registrationNumber || '',
      vehicleType: vehicle.vehicleType || 'Public Bus',
      model: vehicle.model || '',
      assignedDriverId: vehicle.assignedDriverId || '',
      assignedRouteId: vehicle.assignedRouteId || routes[0]?.id || '',
      organizationId: vehicle.organizationId || organizations[0]?.id || '',
      operationalStatus: vehicle.operationalStatus || 'standby',
      visibility: vehicle.visibility || 'public',
      capacity: vehicle.capacity ?? 48,
      batteryPct: vehicle.batteryPct ?? 100,
      isSampleData: Boolean(vehicle.isSampleData),
    });
    setFormOpen(true);
  };

  const handleSaveVehicleForm = async (e) => {
    e.preventDefault();
    setFormError('');
    setSavingForm(true);
    try {
      const idToken = await getIdToken();
      const orgObj = organizations.find((o) => o.id === formData.organizationId.trim());
      const saved = await saveAdminVehicle({
        idToken,
        vehicle: formData,
        isNew: isNewVehicle,
        fallbackOrg: orgObj,
      });

      setFleet((prev) => {
        const idx = prev.findIndex((item) => item.id === saved.id);
        const nextRow = { ...saved, updatedAt: new Date().toISOString() };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = nextRow;
          return copy;
        }
        return [...prev, nextRow].sort((a, b) => a.id.localeCompare(b.id));
      });
      setSelectedId(saved.id);
      setFromFirestore(true);
      setFormOpen(false);
      setActionNotice(
        `${isNewVehicle ? 'Added' : 'Updated'} vehicle ${saved.id} (${saved.registrationNumber}) via server-verified admin guard.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save vehicle.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const idToken = await getIdToken();
      await deleteAdminVehicle({ idToken, vehicleId: deleteTarget.id });
      setFleet((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      if (selectedId === deleteTarget.id) {
        setSelectedId('');
      }
      setActionNotice(`Deleted vehicle ${deleteTarget.id} from fleet registry.`);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete vehicle.');
    } finally {
      setDeleting(false);
    }
  };

  const handleQuickPatch = async (vehicle, patch) => {
    setUpdatingId(vehicle.id);
    setActionNotice('');
    try {
      const idToken = await getIdToken();
      const updatedPayload = { ...vehicle, ...patch };
      const orgObj = organizations.find((o) => o.id === updatedPayload.organizationId);
      const saved = await saveAdminVehicle({
        idToken,
        vehicle: updatedPayload,
        isNew: false,
        fallbackOrg: orgObj,
      });
      setFleet((prev) =>
        prev.map((item) =>
          item.id === saved.id ? { ...saved, updatedAt: new Date().toISOString() } : item
        )
      );
      setFromFirestore(true);
      setActionNotice(`Updated assignment/status for ${saved.id}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update vehicle assignment.');
    } finally {
      setUpdatingId('');
    }
  };

  return (
    <ControlRoomLayout title="Fleet Management">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-accent)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Admin Fleet Registry · Server & Firestore Enforced</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Vehicle & Fleet Management
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              {fromFirestore
                ? `Managing ${fleet.length} live Firestore /vehicles units across public & private corridors.`
                : 'Previewing Stage 4 fleet dataset. Adding or editing any unit writes directly to Firestore.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" icon={RefreshCw} onClick={loadFleet} disabled={loading}>
              Refresh
            </Button>
            <Button variant="primary" icon={Plus} onClick={openAddModal}>
              Add Vehicle
            </Button>
          </div>
        </div>

        {actionNotice && (
          <div className="rounded-xl border border-[var(--tx-nominal)]/40 bg-[var(--tx-nominal-soft)] px-4 py-3 text-xs font-medium text-[var(--tx-nominal)]">
            {actionNotice}
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4 md:grid-cols-12">
          <div className="md:col-span-5">
            <Input
              id="fleet-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search ID, registration, driver, route, or org..."
              icon={Search}
            />
          </div>

          <div className="md:col-span-2">
            <SelectDropdown
              id="fleet-visibility-filter"
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Fleets' },
                { value: 'public', label: 'Public Transit' },
                { value: 'private', label: 'Private Fleet' },
              ]}
            />
          </div>

          <div className="md:col-span-2">
            <SelectDropdown
              id="fleet-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'in_service', label: 'In Service' },
                { value: 'delayed', label: 'Delayed' },
                { value: 'charging', label: 'Charging' },
                { value: 'standby', label: 'Standby' },
                { value: 'maintenance', label: 'Maintenance Hold' },
              ]}
            />
          </div>

          <div className="md:col-span-3">
            <SelectDropdown
              id="fleet-type-filter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Vehicle Types' },
                { value: 'Public Bus', label: 'Public Bus' },
                { value: 'Electric Bus', label: 'Electric Bus' },
                { value: 'Corporate Shuttle', label: 'Corporate Shuttle' },
                { value: 'Commercial Van', label: 'Commercial Van' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <LoadingState rows={6} label="Loading fleet registry..." />
        ) : errorMsg ? (
          <ErrorState title="Unable to load fleet" description={errorMsg} onRetry={loadFleet} />
        ) : filteredFleet.length === 0 ? (
          <EmptyState
            title="No vehicles match current filters"
            description="Adjust vehicle type, fleet scope, status, or search text to view matching units."
            actionLabel="Clear All Filters"
            onAction={() => {
              setSearchQuery('');
              setStatusFilter('all');
              setTypeFilter('all');
              setVisibilityFilter('all');
            }}
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] lg:col-span-8">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--tx-border)] bg-[var(--tx-surface-muted)]/50 text-xs font-medium text-[var(--tx-text-muted)]">
                      <th className="px-4 py-3">Vehicle & Plate</th>
                      <th className="px-4 py-3">Type & Scope</th>
                      <th className="px-4 py-3">Route / Driver</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tx-border)]">
                    {filteredFleet.map((vehicle) => {
                      const active = selectedVehicle?.id === vehicle.id;
                      const statusMeta = mapStatusMeta(vehicle.operationalStatus);
                      const assignedDriver = driversById[vehicle.assignedDriverId];
                      return (
                        <tr
                          key={vehicle.id}
                          onClick={() => setSelectedId(vehicle.id)}
                          className={`cursor-pointer transition-colors ${
                            active
                              ? 'bg-[var(--tx-accent-soft)]'
                              : 'hover:bg-[var(--tx-surface-muted)]/50'
                          }`}
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[var(--tx-text)]">
                              {vehicle.id}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                              {vehicle.registrationNumber}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-xs font-medium text-[var(--tx-text)]">
                              {vehicle.vehicleType}
                            </p>
                            <p className="text-[11px] text-[var(--tx-text-subtle)]">
                              {vehicle.visibility === 'public' ? 'Public' : 'Private'} · {vehicle.organizationId}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--tx-text-muted)]">
                            <p className="font-mono font-medium text-[var(--tx-text)]">
                              {vehicle.assignedRouteId}
                            </p>
                            <p className="truncate text-[11px] text-[var(--tx-text-subtle)]">
                              {assignedDriver
                                ? `${assignedDriver.displayName} (${assignedDriver.id})`
                                : vehicle.assignedDriverId || 'Unassigned'}
                            </p>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <StatusIndicator status={statusMeta.tone} label={statusMeta.label} compact />
                          </td>
                          <td
                            className="px-4 py-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(vehicle)}
                                title={`Edit ${vehicle.id}`}
                                className="rounded-lg border border-[var(--tx-border)] p-1.5 text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)] hover:text-[var(--tx-text)]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError('');
                                  setDeleteTarget(vehicle);
                                }}
                                title={`Delete ${vehicle.id}`}
                                className="rounded-lg border border-[var(--tx-border)] p-1.5 text-[var(--tx-text-muted)] hover:border-[var(--tx-critical)]/50 hover:bg-[var(--tx-critical-soft)] hover:text-[var(--tx-critical)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {selectedVehicle && (
              <aside className="space-y-4 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 lg:col-span-4">
                <div className="flex items-start justify-between gap-2 border-b border-[var(--tx-border)] pb-4">
                  <div>
                    <p className="font-mono text-xs text-[var(--tx-text-muted)]">
                      {selectedVehicle.isSampleData ? 'Sample Unit' : 'Fleet Unit'} · {selectedVehicle.vehicleType}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[var(--tx-text)]">
                      {selectedVehicle.id}
                    </h2>
                    <p className="font-mono text-xs text-[var(--tx-text-muted)]">
                      {selectedVehicle.registrationNumber} · {selectedVehicle.model}
                    </p>
                  </div>
                  <StatusIndicator
                    status={mapStatusMeta(selectedVehicle.operationalStatus).tone}
                    label={mapStatusMeta(selectedVehicle.operationalStatus).label}
                  />
                </div>

                {/* Quick inline assignment controls */}
                <div className="space-y-3 border-b border-[var(--tx-border)] pb-4">
                  <div>
                    <label
                      htmlFor="quick-assign-status"
                      className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]"
                    >
                      Operational Status
                    </label>
                    <SelectDropdown
                      id="quick-assign-status"
                      value={selectedVehicle.operationalStatus}
                      disabled={updatingId === selectedVehicle.id}
                      onChange={(e) =>
                        handleQuickPatch(selectedVehicle, { operationalStatus: e.target.value })
                      }
                      options={[
                        { value: 'in_service', label: 'In Service' },
                        { value: 'delayed', label: 'Delayed' },
                        { value: 'charging', label: 'Depot Charging' },
                        { value: 'standby', label: 'Standby' },
                        { value: 'maintenance', label: 'Maintenance Hold' },
                      ]}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quick-assign-route"
                      className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]"
                    >
                      Assigned Route
                    </label>
                    <SelectDropdown
                      id="quick-assign-route"
                      value={selectedVehicle.assignedRouteId}
                      disabled={updatingId === selectedVehicle.id}
                      onChange={(e) => {
                        const chosenRoute = routesById[e.target.value];
                        handleQuickPatch(selectedVehicle, {
                          assignedRouteId: e.target.value,
                          visibility: chosenRoute?.visibility || selectedVehicle.visibility,
                        });
                      }}
                      options={routes.map((r) => ({
                        value: r.id,
                        label: `${r.code} — ${r.name}`,
                      }))}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quick-assign-driver"
                      className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]"
                    >
                      Assigned Driver
                    </label>
                    <SelectDropdown
                      id="quick-assign-driver"
                      value={selectedVehicle.assignedDriverId || ''}
                      disabled={updatingId === selectedVehicle.id}
                      onChange={(e) =>
                        handleQuickPatch(selectedVehicle, { assignedDriverId: e.target.value })
                      }
                      options={[
                        { value: '', label: 'Unassigned' },
                        ...drivers.map((d) => ({
                          value: d.id,
                          label: `${d.displayName} (${d.id})`,
                        })),
                      ]}
                    />
                  </div>
                </div>

                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-1.5 text-[var(--tx-text-muted)]">
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Organization</span>
                    </dt>
                    <dd className="font-mono font-medium text-[var(--tx-text)]">
                      {selectedVehicle.organizationId}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--tx-text-muted)]">Seat Capacity</dt>
                    <dd className="font-mono text-[var(--tx-text)] tabular-nums">
                      {selectedVehicle.capacity} pax
                    </dd>
                  </div>

                  <div className="flex items-center justify-between">
                    <dt className="flex items-center gap-1.5 text-[var(--tx-text-muted)]">
                      <Battery className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>State of Charge</span>
                    </dt>
                    <dd className="font-mono font-semibold text-[var(--tx-text)] tabular-nums">
                      {selectedVehicle.batteryPct}%
                    </dd>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--tx-surface-muted)]">
                    <div
                      className="h-full bg-[var(--tx-accent)] transition-all"
                      style={{ width: `${selectedVehicle.batteryPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <dt className="text-[var(--tx-text-muted)]">Last Updated</dt>
                    <dd className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                      {formatUpdatedAt(selectedVehicle.updatedAt)}
                    </dd>
                  </div>
                </dl>

                <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--tx-border)] pt-4">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Edit3}
                    onClick={() => openEditModal(selectedVehicle)}
                  >
                    Edit Unit
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    icon={Trash2}
                    onClick={() => {
                      setDeleteError('');
                      setDeleteTarget(selectedVehicle);
                    }}
                  >
                    Delete Unit
                  </Button>
                  <Button
                    variant={selectedVehicle.operationalStatus === 'maintenance' ? 'nominal' : 'secondary'}
                    size="sm"
                    icon={Wrench}
                    disabled={updatingId === selectedVehicle.id}
                    onClick={() =>
                      handleQuickPatch(selectedVehicle, {
                        operationalStatus:
                          selectedVehicle.operationalStatus === 'maintenance'
                            ? 'in_service'
                            : 'maintenance',
                      })
                    }
                    className="col-span-2"
                  >
                    {selectedVehicle.operationalStatus === 'maintenance'
                      ? 'Clear Maintenance Hold'
                      : 'Place on Maintenance Hold'}
                  </Button>
                </div>
              </aside>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Vehicle Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={isNewVehicle ? 'Add New Fleet Vehicle' : `Edit Vehicle ${formData.id}`}
        subtitle="Validated against schema rules and verified through the Admin Express API."
      >
        <form onSubmit={handleSaveVehicleForm} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--tx-critical)]/40 bg-[var(--tx-critical-soft)] px-3.5 py-2.5 text-xs text-[var(--tx-critical)]">
              {formError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="veh-id" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Vehicle ID
              </label>
              <Input
                id="veh-id"
                value={formData.id}
                disabled={!isNewVehicle}
                onChange={(e) => setFormData((p) => ({ ...p, id: e.target.value.toUpperCase() }))}
                placeholder="e.g. BUS-204"
                required
              />
            </div>

            <div>
              <label htmlFor="veh-plate" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Registration Number
              </label>
              <Input
                id="veh-plate"
                value={formData.registrationNumber}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, registrationNumber: e.target.value.toUpperCase() }))
                }
                placeholder="e.g. TX-CA-2040"
                required
              />
            </div>

            <div>
              <label htmlFor="veh-type" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Vehicle Type
              </label>
              <SelectDropdown
                id="veh-type"
                value={formData.vehicleType}
                onChange={(e) => setFormData((p) => ({ ...p, vehicleType: e.target.value }))}
                options={[
                  { value: 'Public Bus', label: 'Public Bus' },
                  { value: 'Electric Bus', label: 'Electric Bus' },
                  { value: 'Corporate Shuttle', label: 'Corporate Shuttle' },
                  { value: 'Commercial Van', label: 'Commercial Van' },
                ]}
              />
            </div>

            <div>
              <label htmlFor="veh-model" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Vehicle Model
              </label>
              <Input
                id="veh-model"
                value={formData.model}
                onChange={(e) => setFormData((p) => ({ ...p, model: e.target.value }))}
                placeholder="e.g. New Flyer Xcelsior 40ft"
                required
              />
            </div>

            <div>
              <label htmlFor="veh-org" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Organization
              </label>
              <SelectDropdown
                id="veh-org"
                value={formData.organizationId}
                onChange={(e) => setFormData((p) => ({ ...p, organizationId: e.target.value }))}
                options={organizations.map((o) => ({
                  value: o.id,
                  label: `${o.code} — ${o.name}`,
                }))}
              />
            </div>

            <div>
              <label htmlFor="veh-vis" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Visibility Scope
              </label>
              <SelectDropdown
                id="veh-vis"
                value={formData.visibility}
                onChange={(e) => setFormData((p) => ({ ...p, visibility: e.target.value }))}
                options={[
                  { value: 'public', label: 'Public Transit' },
                  { value: 'private', label: 'Private Fleet' },
                ]}
              />
            </div>

            <div>
              <label htmlFor="veh-route" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Assigned Route
              </label>
              <SelectDropdown
                id="veh-route"
                value={formData.assignedRouteId}
                onChange={(e) => setFormData((p) => ({ ...p, assignedRouteId: e.target.value }))}
                options={routes.map((r) => ({
                  value: r.id,
                  label: `${r.code} — ${r.name}`,
                }))}
              />
            </div>

            <div>
              <label htmlFor="veh-driver" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Assigned Driver
              </label>
              <SelectDropdown
                id="veh-driver"
                value={formData.assignedDriverId}
                onChange={(e) => setFormData((p) => ({ ...p, assignedDriverId: e.target.value }))}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...drivers.map((d) => ({
                    value: d.id,
                    label: `${d.displayName} (${d.id})`,
                  })),
                ]}
              />
            </div>

            <div>
              <label htmlFor="veh-status" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Operational Status
              </label>
              <SelectDropdown
                id="veh-status"
                value={formData.operationalStatus}
                onChange={(e) => setFormData((p) => ({ ...p, operationalStatus: e.target.value }))}
                options={[
                  { value: 'in_service', label: 'In Service' },
                  { value: 'delayed', label: 'Delayed' },
                  { value: 'charging', label: 'Depot Charging' },
                  { value: 'standby', label: 'Standby' },
                  { value: 'maintenance', label: 'Maintenance Hold' },
                ]}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="veh-cap" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                  Capacity
                </label>
                <Input
                  id="veh-cap"
                  type="number"
                  min={1}
                  max={300}
                  value={formData.capacity}
                  onChange={(e) => setFormData((p) => ({ ...p, capacity: Number(e.target.value) }))}
                  required
                />
              </div>
              <div>
                <label htmlFor="veh-bat" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                  Battery %
                </label>
                <Input
                  id="veh-bat"
                  type="number"
                  min={0}
                  max={100}
                  value={formData.batteryPct}
                  onChange={(e) => setFormData((p) => ({ ...p, batteryPct: Number(e.target.value) }))}
                  required
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[var(--tx-border)] pt-4">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)} disabled={savingForm}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={savingForm}>
              {savingForm ? 'Saving...' : isNewVehicle ? 'Create Vehicle' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Confirm Vehicle Deletion"
        itemName={deleteTarget ? `${deleteTarget.id} (${deleteTarget.registrationNumber})` : ''}
        warningText="Deleting this unit permanently removes its Firestore /vehicles document. Active drivers assigned to this vehicle will lose dispatch linkage."
        busy={deleting}
        errorMsg={deleteError}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </ControlRoomLayout>
  );
}
