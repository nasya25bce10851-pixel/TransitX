import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { ref as rtdbRef, set as rtdbSet } from 'firebase/database';
import {
  Activity,
  Bus,
  Check,
  Database,
  Map as MapIcon,
  RefreshCw,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import SelectDropdown from '../components/ui/SelectDropdown';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/StateFeedback';
import StatusIndicator from '../components/ui/StatusIndicator';
import {
  OperationType,
  db,
  handleFirestoreError,
  isRtdbConfigured,
  rtdb,
} from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import {
  loadAdminControlRoomData,
  persistDeduplicatedAlertNotification,
} from '../services/adminCrudService';
import { createStaffAccount, fetchAdminOverview } from '../services/api';
import {
  ALERT_TYPE_META,
  evaluateFleetAnomalies,
  reconcileAlertsWithoutDuplicates,
} from '../utils/alertEngine';

function mapStatusUi(operationalStatus) {
  if (operationalStatus === 'in_service') return { status: 'nominal', label: 'In Service' };
  if (operationalStatus === 'delayed') return { status: 'warning', label: 'Delayed' };
  if (operationalStatus === 'charging') return { status: 'charging', label: 'Charging' };
  if (operationalStatus === 'maintenance') return { status: 'critical', label: 'Maintenance' };
  return { status: 'offline', label: 'Standby' };
}

export default function AdminDashboard() {
  const { theme } = useTheme();
  const { firebaseUser, getIdToken } = useAuth();

  const [opsData, setOpsData] = useState(null);
  const [loadingOps, setLoadingOps] = useState(true);
  const [opsError, setOpsError] = useState('');

  const [serverSummary, setServerSummary] = useState(null);
  const [serverError, setServerError] = useState('');

  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [savingUid, setSavingUid] = useState('');
  const [roleNotice, setRoleNotice] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState('driver');
  const [staffVehicle, setStaffVehicle] = useState('');
  const [staffRoute, setStaffRoute] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [staffError, setStaffError] = useState('');
  const [staffResetLink, setStaffResetLink] = useState('');

  const [corridorFilter, setCorridorFilter] = useState('all');
  const [alertFilter, setAlertFilter] = useState('all');
  const [tableQuery, setTableQuery] = useState('');
  const [alerts, setAlerts] = useState([]);

  const loadAllAdminData = useCallback(async () => {
    setLoadingOps(true);
    setOpsError('');
    try {
      const data = await loadAdminControlRoomData();
      setOpsData(data);

      const routesById = Object.fromEntries(data.routes.map((r) => [r.id, r]));
      const stopsById = Object.fromEntries(data.stops.map((s) => [s.id, s]));
      const tripsByVehicleId = Object.fromEntries(
        data.trips
          .filter((t) => t.status === 'in_progress' || t.status === 'delayed')
          .map((t) => [t.vehicleId, t])
      );

      const candidates = evaluateFleetAnomalies({
        vehicles: data.vehicles,
        routesById,
        stopsById,
        tripsByVehicleId,
        gpsByVehicleId: data.gpsByVehicleId,
      });

      setAlerts((prev) => reconcileAlertsWithoutDuplicates(prev, candidates));
    } catch (err) {
      setOpsError(err instanceof Error ? err.message : 'Unable to load control room data.');
    } finally {
      setLoadingOps(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setUsersError('');
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(100)));
      setUsersList(snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Unable to fetch user directory');
      try {
        handleFirestoreError(err, OperationType.LIST, 'users');
      } catch {
        // Logged cleanly
      }
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData();
    loadUsers();
  }, [loadAllAdminData, loadUsers]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const data = await fetchAdminOverview(token);
        if (active) {
          setServerSummary(data);
          setServerError('');
        }
      } catch (err) {
        if (active) {
          setServerError(err instanceof Error ? err.message : 'Admin check failed');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [getIdToken]);

  const handleUpdateUserRole = async (targetUser, nextRole, nextVehicleId, nextRouteId) => {
    if (!firebaseUser) return;
    setSavingUid(targetUser.uid);
    setRoleNotice('');
    try {
      const cleanVehicle = nextRole === 'driver' ? nextVehicleId || 'BUS-101' : '';
      const cleanRoute = nextRole === 'driver' ? nextRouteId || 'R-M1' : '';

      await updateDoc(doc(db, 'users', targetUser.uid), {
        role: nextRole,
        assignedVehicleId: cleanVehicle,
        assignedRouteId: cleanRoute,
        updatedAt: serverTimestamp(),
      });

      if (isRtdbConfigured() && rtdb) {
        try {
          await rtdbSet(
            rtdbRef(rtdb, `driver_assignments/${targetUser.uid}`),
            cleanVehicle || null
          );
        } catch {
          // Non-blocking if RTDB is unconfigured
        }
      }

      const adminMarkerRef = doc(db, 'admins', targetUser.uid);
      if (nextRole === 'admin') {
        await setDoc(adminMarkerRef, {
          uid: targetUser.uid,
          grantedBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      } else if (targetUser.uid !== firebaseUser.uid) {
        try {
          await deleteDoc(adminMarkerRef);
        } catch {
          // Ignore if no admin marker existed
        }
      }

      setUsersList((prev) =>
        prev.map((u) =>
          u.uid === targetUser.uid
            ? {
                ...u,
                role: nextRole,
                assignedVehicleId: cleanVehicle,
                assignedRouteId: cleanRoute,
              }
            : u
        )
      );
      setRoleNotice(`Updated ${targetUser.email} to ${nextRole}.`);
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Unable to update user role');
    } finally {
      setSavingUid('');
    }
  };

  const handleCreateStaffAccount = async (event) => {
    event.preventDefault();
    setStaffError('');
    setStaffResetLink('');
    setCreatingStaff(true);
    try {
      const idToken = await firebaseUser.getIdToken();
      const result = await createStaffAccount(idToken, {
        email: staffEmail,
        displayName: staffName,
        role: staffRole,
        assignedVehicleId: staffRole === 'driver' ? staffVehicle : '',
        assignedRouteId: staffRole === 'driver' ? staffRoute : '',
      });
      setStaffResetLink(result.account.passwordResetLink);
      setStaffName('');
      setStaffEmail('');
      await loadUsers();
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Unable to create staff account.');
    } finally {
      setCreatingStaff(false);
    }
  };

  const acknowledgeAlert = async (alert) => {
    const updated = { ...alert, acknowledged: true };
    setAlerts((prev) => prev.map((a) => (a.key === alert.key ? updated : a)));
    try {
      await persistDeduplicatedAlertNotification(updated);
    } catch {
      // Non-blocking if Firestore offline
    }
  };

  const vehicles = opsData?.vehicles || [];
  const routes = opsData?.routes || [];
  const stops = opsData?.stops || [];
  const drivers = opsData?.drivers || [];
  const trips = opsData?.trips || [];
  const gpsByVehicleId = opsData?.gpsByVehicleId || {};

  // Required KPI aggregates
  const kpis = useMemo(() => {
    const totalVehicles = vehicles.length;
    const activeVehicles = vehicles.filter(
      (v) => v.operationalStatus === 'in_service' || v.operationalStatus === 'delayed'
    ).length;
    const inactiveVehicles = totalVehicles - activeVehicles;
    const activeTrips = trips.filter(
      (t) => t.status === 'in_progress' || t.status === 'delayed'
    ).length;
    const publicVehicles = vehicles.filter((v) => v.visibility === 'public').length;
    const privateVehicles = totalVehicles - publicVehicles;

    return {
      totalVehicles,
      activeVehicles,
      inactiveVehicles,
      activeTrips,
      totalDrivers: drivers.length,
      publicVehicles,
      privateVehicles,
      totalRoutes: routes.length,
      totalStops: stops.length,
    };
  }, [vehicles, trips, drivers, routes, stops]);

  // Route statistics & Recharts datasets
  const routeStats = useMemo(() => {
    return routes.map((r) => {
      const assigned = vehicles.filter((v) => v.assignedRouteId === r.id);
      const activeCount = assigned.filter(
        (v) => v.operationalStatus === 'in_service' || v.operationalStatus === 'delayed'
      ).length;
      const inactiveCount = assigned.length - activeCount;
      const activeTripCount = trips.filter(
        (t) => t.routeId === r.id && (t.status === 'in_progress' || t.status === 'delayed')
      ).length;

      return {
        id: r.id,
        code: r.code,
        name: r.name,
        visibility: r.visibility,
        stopsCount: r.stopIds?.length || 0,
        headwayMinutes: r.headwayMinutes,
        assignedCount: assigned.length,
        activeUnits: activeCount,
        inactiveUnits: inactiveCount,
        activeTrips: activeTripCount,
      };
    });
  }, [routes, vehicles, trips]);

  const statusChartData = useMemo(() => {
    const counts = {
      in_service: 0,
      delayed: 0,
      charging: 0,
      standby: 0,
      maintenance: 0,
    };
    vehicles.forEach((v) => {
      if (v.operationalStatus in counts) counts[v.operationalStatus] += 1;
    });
    return [
      { status: 'In Service', units: counts.in_service },
      { status: 'Delayed', units: counts.delayed },
      { status: 'Charging', units: counts.charging },
      { status: 'Standby', units: counts.standby },
      { status: 'Maintenance', units: counts.maintenance },
    ];
  }, [vehicles]);

  const driversById = useMemo(
    () => Object.fromEntries(drivers.map((d) => [d.id, d])),
    [drivers]
  );

  const filteredVehicles = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      const matchesCorridor = corridorFilter === 'all' || v.assignedRouteId === corridorFilter;
      const driverName = driversById[v.assignedDriverId]?.displayName || v.assignedDriverId || '';
      const matchesQuery =
        !q ||
        v.id.toLowerCase().includes(q) ||
        v.registrationNumber.toLowerCase().includes(q) ||
        driverName.toLowerCase().includes(q) ||
        v.assignedRouteId.toLowerCase().includes(q);
      return matchesCorridor && matchesQuery;
    });
  }, [vehicles, corridorFilter, tableQuery, driversById]);

  const filteredAlerts = useMemo(() => {
    if (alertFilter === 'all') return alerts;
    return alerts.filter((a) => a.severity === alertFilter || a.type === alertFilter);
  }, [alerts, alertFilter]);

  const gridStroke = theme === 'dark' ? '#1F2937' : '#E2E8F0';
  const axisColor = theme === 'dark' ? '#94A3B8' : '#475569';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#111827' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#334155' : '#CBD5E1',
    color: theme === 'dark' ? '#F1F5F9' : '#0F172A',
    fontSize: '12px',
    borderRadius: '8px',
  };

  return (
    <ControlRoomLayout title="Admin Operations">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Top Control Header & Admin Navigation Links */}
        <div className="flex flex-col gap-4 border-b border-[var(--tx-border)] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Operations Control & Fleet Analytics
            </h1>
            <p className="mt-1 flex items-center gap-2 text-xs text-[var(--tx-text-muted)]">
              <ShieldCheck className="h-4 w-4 text-[var(--tx-accent)] shrink-0" aria-hidden="true" />
              <span>
                {serverError
                  ? `Backend verification notice: ${serverError}`
                  : serverSummary
                    ? `Admin RBAC verified (${serverSummary.adminUid}) · ${
                        opsData?.firestoreSeeded ? 'Firestore Live Records' : 'Stage 4 Demo Preview'
                      }`
                    : 'Verifying admin token with Express backend...'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/fleet"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
            >
              <Bus className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
              <span>Vehicles CRUD</span>
            </Link>
            <Link
              to="/admin/routes"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
            >
              <RouteIcon className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
              <span>Routes & Stops</span>
            </Link>
            <Link
              to="/admin/drivers"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
            >
              <Users className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
              <span>Drivers</span>
            </Link>
            <Link
              to="/admin/monitor"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
            >
              <MapIcon className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
              <span>Unified Fleet Map</span>
            </Link>
            <Link
              to="/admin/database"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3 text-xs font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
            >
              <Database className="h-3.5 w-3.5 text-[var(--tx-accent)]" aria-hidden="true" />
              <span>Database Seed</span>
            </Link>
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={loadAllAdminData}>
              Refresh
            </Button>
          </div>
        </div>

        {loadingOps ? (
          <LoadingState rows={4} label="Loading fleet operational telemetry..." />
        ) : opsError ? (
          <ErrorState title="Unable to load operations" description={opsError} onRetry={loadAllAdminData} />
        ) : (
          <>
            {/* 5 Core Operational KPI Cards */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                <p className="text-xs text-[var(--tx-text-muted)]">Total Vehicles</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[var(--tx-text)] tabular-nums">
                  {kpis.totalVehicles}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                  {kpis.publicVehicles} public · {kpis.privateVehicles} private
                </p>
              </div>

              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                <p className="text-xs text-[var(--tx-text-muted)]">Active Vehicles</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[var(--tx-nominal)] tabular-nums">
                  {kpis.activeVehicles}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)]">
                  In service / delayed
                </p>
              </div>

              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                <p className="text-xs text-[var(--tx-text-muted)]">Inactive Vehicles</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[var(--tx-warning)] tabular-nums">
                  {kpis.inactiveVehicles}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)]">
                  Standby / charging / hold
                </p>
              </div>

              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                <p className="text-xs text-[var(--tx-text-muted)]">Active Trips</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[var(--tx-accent)] tabular-nums">
                  {kpis.activeTrips}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                  {trips.length} total logged runs
                </p>
              </div>

              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-4">
                <p className="text-xs text-[var(--tx-text-muted)]">Total Drivers</p>
                <p className="mt-1.5 font-display text-2xl font-bold text-[var(--tx-text)] tabular-nums">
                  {kpis.totalDrivers}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                  {kpis.totalRoutes} routes · {kpis.totalStops} stops
                </p>
              </div>
            </section>

            {/* Recharts Fleet Activity Visualizations */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                      Fleet Activity by Corridor
                    </h2>
                    <p className="text-xs text-[var(--tx-text-muted)]">
                      Active units, inactive units, and active trips per route
                    </p>
                  </div>
                  <Activity className="h-4 w-4 text-[var(--tx-accent)]" aria-hidden="true" />
                </div>

                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={routeStats} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="code" stroke={axisColor} fontSize={11} tickLine={false} />
                      <YAxis stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="activeUnits" name="Active Units" fill="#10B981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="inactiveUnits" name="Inactive Units" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="activeTrips" name="Active Trips" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 lg:col-span-5">
                <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                  Operational Status Distribution
                </h2>
                <p className="text-xs text-[var(--tx-text-muted)]">
                  Live readiness breakdown across all {kpis.totalVehicles} vehicles
                </p>

                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={statusChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="status" stroke={axisColor} fontSize={11} tickLine={false} />
                      <YAxis stroke={axisColor} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="units" name="Vehicles" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* Route Statistics & Deduplicated Recent Alerts */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                {/* Route Statistics Table */}
                <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                        Route Statistics
                      </h2>
                      <p className="text-xs text-[var(--tx-text-muted)]">
                        Corridor capacity, stop density, and active dispatch runs
                      </p>
                    </div>
                    <Link to="/admin/routes" className="text-xs font-medium text-[var(--tx-accent)] hover:underline">
                      Manage Routes
                    </Link>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                          <th className="py-2 pr-3">Route</th>
                          <th className="py-2 pr-3">Scope</th>
                          <th className="py-2 pr-3 text-right">Stops</th>
                          <th className="py-2 pr-3 text-right">Headway</th>
                          <th className="py-2 text-right">Active / Assigned</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--tx-border)]">
                        {routeStats.map((rs) => (
                          <tr key={rs.id}>
                            <td className="py-2.5 pr-3 font-medium text-[var(--tx-text)]">
                              <span className="font-mono text-[var(--tx-accent)]">{rs.code}</span> · {rs.name}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[var(--tx-text-muted)]">
                              {rs.visibility}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[var(--tx-text)]">
                              {rs.stopsCount}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[var(--tx-text-muted)]">
                              {rs.headwayMinutes}m
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-[var(--tx-text)]">
                              {rs.activeUnits} / {rs.assignedCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Operational Vehicles Table */}
                <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
                  <div className="flex flex-col gap-3 border-b border-[var(--tx-border)] pb-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                        Fleet Operational Snapshot
                      </h2>
                      <p className="text-xs text-[var(--tx-text-muted)]">
                        Live operational status, speed, and assigned driver
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <div className="w-40">
                        <SelectDropdown
                          id="admin-corridor-filter"
                          value={corridorFilter}
                          onChange={(e) => setCorridorFilter(e.target.value)}
                          options={[
                            { value: 'all', label: 'All Routes' },
                            ...routes.map((r) => ({ value: r.id, label: `${r.code} · ${r.name}` })),
                          ]}
                        />
                      </div>
                      <div className="w-48">
                        <Input
                          id="admin-table-search"
                          value={tableQuery}
                          onChange={(e) => setTableQuery(e.target.value)}
                          onClear={() => setTableQuery('')}
                          placeholder="Search ID, plate, driver..."
                          icon={Search}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    {filteredVehicles.length === 0 ? (
                      <EmptyState
                        title="No vehicles match"
                        description="Reset the corridor filter or search query."
                        actionLabel="Reset Filters"
                        onAction={() => {
                          setCorridorFilter('all');
                          setTableQuery('');
                        }}
                      />
                    ) : (
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--tx-border)] text-[var(--tx-text-muted)]">
                            <th className="py-2.5 pr-3">Unit</th>
                            <th className="py-2.5 pr-3">Route</th>
                            <th className="py-2.5 pr-3">Driver</th>
                            <th className="py-2.5 pr-3">Status</th>
                            <th className="py-2.5 text-right">Speed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--tx-border)]">
                          {filteredVehicles.slice(0, 10).map((v) => {
                            const meta = mapStatusUi(v.operationalStatus);
                            const gps = gpsByVehicleId[v.id];
                            return (
                              <tr key={v.id} className="hover:bg-[var(--tx-surface-muted)]/50">
                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--tx-text)] whitespace-nowrap">
                                  {v.id}
                                </td>
                                <td className="py-2.5 pr-3 font-mono text-[var(--tx-text)] whitespace-nowrap">
                                  {v.assignedRouteId} ({v.visibility})
                                </td>
                                <td className="py-2.5 pr-3 text-[var(--tx-text-muted)] whitespace-nowrap">
                                  {driversById[v.assignedDriverId]?.displayName || v.assignedDriverId || 'Unassigned'}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <StatusIndicator status={meta.status} label={meta.label} compact />
                                </td>
                                <td className="py-2.5 text-right font-mono tabular-nums text-[var(--tx-text)]">
                                  {gps ? `${gps.speed} km/h` : 'No GPS'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>

              {/* Recent Operational Alerts (Deduplicated) */}
              <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5 lg:col-span-5">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--tx-border)] pb-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                      Recent Incident Alerts
                    </h2>
                    <p className="text-[11px] text-[var(--tx-text-muted)]">
                      Deduplicated by incident key (type + vehicle)
                    </p>
                  </div>
                  <div className="w-40">
                    <SelectDropdown
                      id="admin-alert-filter"
                      value={alertFilter}
                      onChange={(e) => setAlertFilter(e.target.value)}
                      options={[
                        { value: 'all', label: 'All Incidents' },
                        { value: 'critical', label: 'Critical' },
                        { value: 'warning', label: 'Warning' },
                        { value: 'route_deviation', label: 'Route Deviation' },
                        { value: 'inactive_vehicle', label: 'Inactive Vehicle' },
                        { value: 'gps_lost', label: 'GPS Lost' },
                        { value: 'unusual_stoppage', label: 'Unusual Stoppage' },
                        { value: 'speed_exceeded', label: 'Speed Exceeded' },
                      ]}
                    />
                  </div>
                </div>

                <div className="mt-4 space-y-3 max-h-[520px] overflow-y-auto pr-1">
                  {filteredAlerts.length === 0 ? (
                    <EmptyState
                      title="No active alerts"
                      description="No operational anomalies match the selected filter."
                    />
                  ) : (
                    filteredAlerts.map((alert) => (
                      <div
                        key={alert.key}
                        className="rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <StatusIndicator
                            status={alert.severity === 'critical' ? 'critical' : 'warning'}
                            label={ALERT_TYPE_META[alert.type]?.label || alert.type}
                            compact
                          />
                          <span className="font-mono text-[11px] text-[var(--tx-text-subtle)] tabular-nums">
                            {alert.vehicleId} · x{alert.occurrences}
                          </span>
                        </div>

                        <p className="mt-2 text-sm font-medium text-[var(--tx-text)]">
                          {alert.title}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--tx-text-muted)]">
                          {alert.detail}
                        </p>

                        <div className="mt-3 flex items-center justify-between border-t border-[var(--tx-border)] pt-2.5 text-xs">
                          <span className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                            {alert.routeId} · {alert.visibility}
                          </span>
                          {alert.acknowledged ? (
                            <span className="inline-flex items-center gap-1 text-[var(--tx-nominal)]">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Acknowledged</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => acknowledgeAlert(alert)}
                              className="font-medium text-[var(--tx-accent)] hover:underline cursor-pointer"
                            >
                              Acknowledge
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {/* Controlled User Role & Driver Assignment Provisioning */}
        <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tx-border)] pb-4">
            <div className="flex items-center gap-2.5">
              <UserCog className="h-5 w-5 text-[var(--tx-accent)]" aria-hidden="true" />
              <div>
                <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                  User Role & Driver Assignment Provisioning
                </h2>
                <p className="text-xs text-[var(--tx-text-muted)]">
                  Controlled Firestore role management. Self-registered accounts start as Passenger.
                </p>
              </div>
            </div>

            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={loadUsers}>
              Refresh Users
            </Button>
          </div>

          {roleNotice && (
            <p className="mt-3 text-xs font-medium text-[var(--tx-nominal)]">{roleNotice}</p>
          )}

          <div className="mt-4 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-4">
            <h3 className="text-sm font-semibold text-[var(--tx-text)]">Create Driver or Admin Account</h3>
            <p className="mt-1 text-xs text-[var(--tx-text-muted)]">Creates a Firebase Authentication account without signing you out. A password-reset link is generated for the new user to set their password.</p>
            <form onSubmit={handleCreateStaffAccount} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input id="staff-name" label="Full name" value={staffName} onChange={(e) => setStaffName(e.target.value)} required minLength={2} />
              <Input id="staff-email" label="Email address" type="email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} required />
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--tx-text-muted)]" htmlFor="staff-role">Account role</label>
                <SelectDropdown id="staff-role" value={staffRole} onChange={(e) => setStaffRole(e.target.value)} options={[{ value: 'driver', label: 'Driver' }, { value: 'admin', label: 'Admin' }]} />
              </div>
              {staffRole === 'driver' && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--tx-text-muted)]" htmlFor="staff-vehicle">Assigned vehicle</label>
                    <SelectDropdown id="staff-vehicle" value={staffVehicle} onChange={(e) => setStaffVehicle(e.target.value)} options={[{ value: '', label: 'Choose vehicle' }, ...vehicles.map((v) => ({ value: v.id, label: v.id }))]} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[var(--tx-text-muted)]" htmlFor="staff-route">Assigned route</label>
                    <SelectDropdown id="staff-route" value={staffRoute} onChange={(e) => setStaffRoute(e.target.value)} options={[{ value: '', label: 'Choose route' }, ...routes.map((r) => ({ value: r.id, label: r.name }))]} />
                  </div>
                </>
              )}
              <div className="flex items-end">
                <Button type="submit" loading={creatingStaff} disabled={!staffName.trim() || !staffEmail.trim() || (staffRole === 'driver' && (!staffVehicle || !staffRoute))} className="w-full">Create Staff Account</Button>
              </div>
            </form>
            {staffError && <p role="alert" className="mt-3 text-xs text-[var(--tx-critical)]">{staffError}</p>}
            {staffResetLink && (
              <div className="mt-3 rounded-md border border-[var(--tx-nominal)]/40 p-3 text-xs">
                <p className="font-semibold text-[var(--tx-nominal)]">Account created. Share this password setup link with the new user:</p>
                <a className="mt-1 block break-all text-[var(--tx-accent)] underline" href={staffResetLink} target="_blank" rel="noreferrer">{staffResetLink}</a>
              </div>
            )}
          </div>

          <div className="mt-4">
            {loadingUsers ? (
              <LoadingState rows={3} label="Loading Firestore user directory..." />
            ) : usersError ? (
              <ErrorState
                title="Unable to load user directory"
                description={usersError}
                onRetry={loadUsers}
              />
            ) : usersList.length === 0 ? (
              <EmptyState
                title="No user profiles yet"
                description="Registered users will appear here once they sign in."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--tx-border)] text-xs font-medium text-[var(--tx-text-muted)]">
                      <th className="py-2.5 pr-4">User</th>
                      <th className="py-2.5 pr-4">Role</th>
                      <th className="py-2.5 pr-4">Assigned Vehicle</th>
                      <th className="py-2.5 pr-4">Assigned Route</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--tx-border)]">
                    {usersList.map((u) => (
                      <tr key={u.uid} className="hover:bg-[var(--tx-surface-muted)]/50">
                        <td className="py-3 pr-4">
                          <p className="text-xs font-semibold text-[var(--tx-text)]">
                            {u.displayName}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--tx-text-subtle)]">
                            {u.email}
                          </p>
                        </td>
                        <td className="py-3 pr-4 w-40">
                          <SelectDropdown
                            value={u.role}
                            disabled={savingUid === u.uid}
                            onChange={(e) =>
                              handleUpdateUserRole(
                                u,
                                e.target.value,
                                u.assignedVehicleId || 'BUS-101',
                                u.assignedRouteId || 'R-M1'
                              )
                            }
                            options={[
                              { value: 'passenger', label: 'Passenger' },
                              { value: 'driver', label: 'Driver' },
                              { value: 'admin', label: 'Admin' },
                            ]}
                          />
                        </td>
                        <td className="py-3 pr-4 w-44">
                          {u.role === 'driver' ? (
                            <SelectDropdown
                              value={u.assignedVehicleId || 'BUS-101'}
                              disabled={savingUid === u.uid}
                              onChange={(e) => {
                                const picked = vehicles.find((v) => v.id === e.target.value);
                                handleUpdateUserRole(
                                  u,
                                  'driver',
                                  e.target.value,
                                  picked?.assignedRouteId || u.assignedRouteId || 'R-M1'
                                );
                              }}
                              options={vehicles.map((v) => ({
                                value: v.id,
                                label: `${v.id} (${v.assignedRouteId})`,
                              }))}
                            />
                          ) : (
                            <span className="font-mono text-xs text-[var(--tx-text-subtle)]">—</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 w-52">
                          {u.role === 'driver' ? (
                            <SelectDropdown
                              value={u.assignedRouteId || 'R-M1'}
                              disabled={savingUid === u.uid}
                              onChange={(e) =>
                                handleUpdateUserRole(
                                  u,
                                  'driver',
                                  u.assignedVehicleId || 'BUS-101',
                                  e.target.value
                                )
                              }
                              options={routes.map((r) => ({ value: r.id, label: r.name }))}
                            />
                          ) : (
                            <span className="font-mono text-xs text-[var(--tx-text-subtle)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </ControlRoomLayout>
  );
}
