import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Edit3,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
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
  deleteAdminDriverRecord,
  loadAdminControlRoomData,
  saveAdminDriverRecord,
} from '../services/adminCrudService';

const EMPTY_DRIVER_FORM = {
  id: '',
  employeeCode: '',
  displayName: '',
  licenseNumber: '',
  linkedUserUid: '',
  organizationId: '',
  assignedVehicleId: '',
  assignedRouteId: '',
  shiftWindow: '06:00-14:00',
  status: 'available',
  isSampleData: false,
};

function mapDriverTone(status) {
  if (status === 'on_duty') return { tone: 'nominal', label: 'On Duty' };
  if (status === 'available') return { tone: 'charging', label: 'Available' };
  return { tone: 'offline', label: 'Off Duty' };
}

export default function AdminDriversPage() {
  const { getIdToken } = useAuth();

  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [authUsers, setAuthUsers] = useState([]);
  const [fromFirestore, setFromFirestore] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [isNewDriver, setIsNewDriver] = useState(true);
  const [formData, setFormData] = useState(EMPTY_DRIVER_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await loadAdminControlRoomData();
      setDrivers(data.drivers);
      setVehicles(data.vehicles);
      setRoutes(data.routes);
      setOrganizations(data.organizations);
      setAuthUsers(data.users || []);
      setFromFirestore(data.firestoreSeeded);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load driver provisioning data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredDrivers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drivers.filter((d) => {
      const matchesStatus = statusFilter === 'all' || d.status === statusFilter;
      const matchesQ =
        !q ||
        d.id.toLowerCase().includes(q) ||
        d.displayName.toLowerCase().includes(q) ||
        d.employeeCode.toLowerCase().includes(q) ||
        d.licenseNumber.toLowerCase().includes(q) ||
        (d.assignedVehicleId || '').toLowerCase().includes(q) ||
        (d.assignedRouteId || '').toLowerCase().includes(q);
      return matchesStatus && matchesQ;
    });
  }, [drivers, searchQuery, statusFilter]);

  const driverAuthAccounts = useMemo(
    () => authUsers.filter((u) => u.role === 'driver'),
    [authUsers]
  );

  const openAddModal = () => {
    const org = organizations[0];
    setIsNewDriver(true);
    setFormError('');
    setFormData({
      ...EMPTY_DRIVER_FORM,
      id: `DRV-${Math.floor(200 + Math.random() * 700)}`,
      employeeCode: `EMP-${Math.floor(2000 + Math.random() * 7000)}`,
      organizationId: org?.id || 'ORG-METRO',
      assignedRouteId: routes[0]?.id || '',
      assignedVehicleId: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (driver) => {
    setIsNewDriver(false);
    setFormError('');
    setFormData({
      id: driver.id,
      employeeCode: driver.employeeCode || '',
      displayName: driver.displayName || '',
      licenseNumber: driver.licenseNumber || '',
      linkedUserUid: driver.linkedUserUid || '',
      organizationId: driver.organizationId || organizations[0]?.id || '',
      assignedVehicleId: driver.assignedVehicleId || '',
      assignedRouteId: driver.assignedRouteId || '',
      shiftWindow: driver.shiftWindow || '06:00-14:00',
      status: driver.status || 'available',
      isSampleData: Boolean(driver.isSampleData),
    });
    setModalOpen(true);
  };

  const handleSaveDriver = async (e) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const idToken = await getIdToken();
      const orgObj = organizations.find((o) => o.id === formData.organizationId.trim());
      const saved = await saveAdminDriverRecord({
        idToken,
        driver: formData,
        isNew: isNewDriver,
        fallbackOrg: orgObj,
      });

      setDrivers((prev) => {
        const idx = prev.findIndex((item) => item.id === saved.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        }
        return [...prev, saved].sort((a, b) => a.id.localeCompare(b.id));
      });
      setFromFirestore(true);
      setModalOpen(false);
      setNotice(
        `${isNewDriver ? 'Provisioned' : 'Updated'} driver ${saved.displayName} (${saved.employeeCode}).`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save driver record.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const idToken = await getIdToken();
      await deleteAdminDriverRecord({ idToken, driverId: deleteTarget.id });
      setDrivers((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setNotice(`Removed driver provisioning record ${deleteTarget.id}.`);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete driver.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ControlRoomLayout title="Driver Management">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-accent)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Controlled Driver Provisioning · Admin Role Sync</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Driver Roster & Assignments
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              {fromFirestore
                ? 'Provision drivers, assign vehicles & routes, and bind verified Auth UIDs.'
                : 'Previewing Stage 4 driver roster. Provisioning any record persists directly to Firestore.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" icon={RefreshCw} onClick={loadData} disabled={loading}>
              Refresh
            </Button>
            <Button variant="primary" icon={Plus} onClick={openAddModal}>
              Provision Driver
            </Button>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-[var(--tx-nominal)]/40 bg-[var(--tx-nominal-soft)] px-4 py-3 text-xs font-medium text-[var(--tx-nominal)]">
            {notice}
          </div>
        )}

        {/* Search & Filters */}
        <div className="grid gap-3 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4 md:grid-cols-12">
          <div className="md:col-span-8">
            <Input
              id="driver-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search name, employee code, license, vehicle, or route..."
              icon={Search}
            />
          </div>
          <div className="md:col-span-4">
            <SelectDropdown
              id="driver-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: 'all', label: 'All Duty Statuses' },
                { value: 'on_duty', label: 'On Duty' },
                { value: 'available', label: 'Available' },
                { value: 'off_duty', label: 'Off Duty' },
              ]}
            />
          </div>
        </div>

        {loading ? (
          <LoadingState rows={6} label="Loading driver provisioning directory..." />
        ) : errorMsg ? (
          <ErrorState title="Unable to load drivers" description={errorMsg} onRetry={loadData} />
        ) : filteredDrivers.length === 0 ? (
          <EmptyState
            title="No drivers match filters"
            description="Adjust search criteria or provision a new driver record."
            actionLabel="Provision Driver"
            onAction={openAddModal}
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--tx-border)] bg-[var(--tx-surface-muted)]/50 text-xs font-medium text-[var(--tx-text-muted)]">
                    <th className="px-4 py-3">Driver & Code</th>
                    <th className="px-4 py-3">License & Shift</th>
                    <th className="px-4 py-3">Assigned Vehicle & Route</th>
                    <th className="px-4 py-3">Linked Auth UID</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--tx-border)]">
                  {filteredDrivers.map((drv) => {
                    const uiStatus = mapDriverTone(drv.status);
                    return (
                      <tr key={drv.id} className="hover:bg-[var(--tx-surface-muted)]/40">
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-[var(--tx-text)]">
                            {drv.displayName}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                            {drv.id} · {drv.employeeCode}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-mono text-[var(--tx-text)]">{drv.licenseNumber}</p>
                          <p className="text-[11px] text-[var(--tx-text-subtle)]">
                            Shift {drv.shiftWindow} · {drv.organizationId}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--tx-text)]">
                          <p>{drv.assignedVehicleId || 'Unassigned'}</p>
                          <p className="text-[11px] text-[var(--tx-text-subtle)]">
                            Route: {drv.assignedRouteId || 'None'}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[var(--tx-text-muted)]">
                          {drv.linkedUserUid ? (
                            <span className="inline-flex items-center gap-1 text-[var(--tx-nominal)]">
                              <KeyRound className="h-3 w-3" />
                              {drv.linkedUserUid.slice(0, 12)}...
                            </span>
                          ) : (
                            <span className="text-[var(--tx-text-subtle)]">Not linked</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusIndicator status={uiStatus.tone} label={uiStatus.label} compact />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={Edit3}
                              onClick={() => openEditModal(drv)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              icon={Trash2}
                              onClick={() => {
                                setDeleteError('');
                                setDeleteTarget(drv);
                              }}
                            >
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Active Driver Auth Accounts Helper */}
        <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[var(--tx-accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--tx-text)]">
              Authenticated Driver Accounts ({driverAuthAccounts.length})
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--tx-text-muted)]">
            Users promoted to the <span className="font-mono">driver</span> role in Admin Dashboard. Link their UID above to synchronize vehicle & RTDB GPS write access.
          </p>
          {driverAuthAccounts.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--tx-text-subtle)]">
              No Firebase Auth users are currently assigned the driver role.
            </p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {driverAuthAccounts.map((acc) => (
                <div
                  key={acc.uid || acc.id}
                  className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 text-xs"
                >
                  <p className="font-semibold text-[var(--tx-text)]">{acc.displayName}</p>
                  <p className="text-[var(--tx-text-muted)]">{acc.email}</p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)]">
                    UID: {acc.uid || acc.id}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--tx-accent)]">
                    Unit: {acc.assignedVehicleId || 'Unassigned'} · Route: {acc.assignedRouteId || 'None'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Add / Edit Driver Provisioning Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={isNewDriver ? 'Provision Driver Record' : `Edit Driver ${formData.displayName}`}
        subtitle="Controlled admin provisioning with optional Firebase Auth UID & RTDB GPS linkage."
      >
        <form onSubmit={handleSaveDriver} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[var(--tx-critical)]/40 bg-[var(--tx-critical-soft)] px-3.5 py-2.5 text-xs text-[var(--tx-critical)]">
              {formError}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="drv-id" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Driver Record ID
              </label>
              <Input
                id="drv-id"
                value={formData.id}
                disabled={!isNewDriver}
                onChange={(e) => setFormData((p) => ({ ...p, id: e.target.value.toUpperCase() }))}
                required
              />
            </div>

            <div>
              <label htmlFor="drv-emp" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Employee Code
              </label>
              <Input
                id="drv-emp"
                value={formData.employeeCode}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, employeeCode: e.target.value.toUpperCase() }))
                }
                required
              />
            </div>

            <div>
              <label htmlFor="drv-name" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Full Name
              </label>
              <Input
                id="drv-name"
                value={formData.displayName}
                onChange={(e) => setFormData((p) => ({ ...p, displayName: e.target.value }))}
                required
              />
            </div>

            <div>
              <label htmlFor="drv-lic" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                CDL / Commercial License
              </label>
              <Input
                id="drv-lic"
                value={formData.licenseNumber}
                onChange={(e) =>
                  setFormData((p) => ({ ...p, licenseNumber: e.target.value.toUpperCase() }))
                }
                placeholder="CA-CDL-88210"
                required
              />
            </div>

            <div>
              <label htmlFor="drv-org" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Organization
              </label>
              <SelectDropdown
                id="drv-org"
                value={formData.organizationId}
                onChange={(e) => setFormData((p) => ({ ...p, organizationId: e.target.value }))}
                options={organizations.map((o) => ({
                  value: o.id,
                  label: `${o.code} — ${o.name}`,
                }))}
              />
            </div>

            <div>
              <label htmlFor="drv-status" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Duty Status
              </label>
              <SelectDropdown
                id="drv-status"
                value={formData.status}
                onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
                options={[
                  { value: 'available', label: 'Available' },
                  { value: 'on_duty', label: 'On Duty' },
                  { value: 'off_duty', label: 'Off Duty' },
                ]}
              />
            </div>

            <div>
              <label htmlFor="drv-veh" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Assigned Vehicle
              </label>
              <SelectDropdown
                id="drv-veh"
                value={formData.assignedVehicleId}
                onChange={(e) => setFormData((p) => ({ ...p, assignedVehicleId: e.target.value }))}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...vehicles.map((v) => ({
                    value: v.id,
                    label: `${v.id} (${v.registrationNumber})`,
                  })),
                ]}
              />
            </div>

            <div>
              <label htmlFor="drv-route" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Assigned Route
              </label>
              <SelectDropdown
                id="drv-route"
                value={formData.assignedRouteId}
                onChange={(e) => setFormData((p) => ({ ...p, assignedRouteId: e.target.value }))}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...routes.map((r) => ({
                    value: r.id,
                    label: `${r.code} — ${r.name}`,
                  })),
                ]}
              />
            </div>

            <div>
              <label htmlFor="drv-shift" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Shift Window
              </label>
              <Input
                id="drv-shift"
                value={formData.shiftWindow}
                onChange={(e) => setFormData((p) => ({ ...p, shiftWindow: e.target.value }))}
                placeholder="06:00-14:00"
                required
              />
            </div>

            <div>
              <label htmlFor="drv-uid" className="mb-1 block text-xs font-medium text-[var(--tx-text-muted)]">
                Linked Firebase Auth UID (Optional)
              </label>
              <Input
                id="drv-uid"
                value={formData.linkedUserUid}
                onChange={(e) => setFormData((p) => ({ ...p, linkedUserUid: e.target.value }))}
                placeholder="Firebase Auth UID"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[var(--tx-border)] pt-4">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : isNewDriver ? 'Provision Driver' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Confirm Driver Deletion"
        itemName={
          deleteTarget ? `${deleteTarget.displayName} (${deleteTarget.id})` : ''
        }
        warningText="Deleting this driver record permanently removes their provisioning profile from Firestore /drivers."
        busy={deleting}
        errorMsg={deleteError}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </ControlRoomLayout>
  );
}
