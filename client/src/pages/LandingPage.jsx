import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Bus,
  Eye,
  LayoutDashboard,
  Lock,
  MapPin,
  Moon,
  Navigation,
  Sun,
} from 'lucide-react';
import MapCanvas from '../components/map/MapCanvas';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ROUTES, VEHICLES } from '../data/transitData';

const WORKSPACES = [
  {
    to: '/passenger',
    title: 'Passenger Dashboard',
    meta: 'Role: Passenger or Admin',
    desc: 'Floating route search, nearby vehicles, and live corridor ETAs.',
    icon: MapPin,
    roles: ['passenger', 'admin'],
  },
  {
    to: '/live-tracking',
    title: 'Live Tracking',
    meta: 'Role: Any Authenticated User',
    desc: 'Interactive corridor map with floating unit inspector and visibility scoping.',
    icon: Activity,
    roles: ['passenger', 'driver', 'admin'],
  },
  {
    to: '/driver',
    title: 'Driver Console',
    meta: 'Role: Driver or Admin',
    desc: 'Large tactile trip controls, assigned vehicle & route, and stop progression.',
    icon: Navigation,
    roles: ['driver', 'admin'],
  },
  {
    to: '/admin',
    title: 'Admin Operations',
    meta: 'Role: Admin Only',
    desc: 'Ridership analytics, user role provisioning, operational tables, and alerts.',
    icon: LayoutDashboard,
    roles: ['admin'],
  },
  {
    to: '/fleet',
    title: 'Fleet Management',
    meta: 'Role: Admin Only',
    desc: 'Vehicle-level status filtering, inspection records, and depot readiness.',
    icon: Bus,
    roles: ['admin'],
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { firebaseUser, role } = useAuth();
  const [layerMode, setLayerMode] = useState('public');
  const [selectedVehicleId, setSelectedVehicleId] = useState('TX-104');

  const canViewPrivate = role === 'admin' || role === 'driver';
  const activeLayer = !canViewPrivate && layerMode === 'private' ? 'public' : layerMode;

  const visibleRoutes =
    activeLayer === 'all' && canViewPrivate
      ? ROUTES
      : ROUTES.filter((r) => (activeLayer === 'all' ? r.visibility === 'public' : r.visibility === activeLayer));
  const visibleVehicles =
    activeLayer === 'all' && canViewPrivate
      ? VEHICLES
      : VEHICLES.filter((v) =>
          activeLayer === 'all' ? v.visibility === 'public' : v.visibility === activeLayer
        );

  const selectedVehicle =
    visibleVehicles.find((v) => v.id === selectedVehicleId) || visibleVehicles[0];

  const primaryWorkspace =
    role === 'admin' ? '/admin' : role === 'driver' ? '/driver' : '/passenger';

  return (
    <div className="min-h-screen bg-[var(--tx-bg)] text-[var(--tx-text)]">
      {/* Strict 3-zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--tx-border)] bg-[var(--tx-surface)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4 lg:px-8">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-[var(--tx-text)] whitespace-nowrap shrink-0"
          >
            TransitX
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--tx-text-muted)]"
          >
            {firebaseUser ? (
              <>
                {(role === 'passenger' || role === 'admin') && (
                  <Link to="/passenger" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                    Passenger
                  </Link>
                )}
                <Link to="/live-tracking" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                  Live Map
                </Link>
                {(role === 'driver' || role === 'admin') && (
                  <Link to="/driver" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                    Driver
                  </Link>
                )}
                {role === 'admin' && (
                  <Link to="/admin" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                    Admin
                  </Link>
                )}
                <Link to="/profile" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                  Profile
                </Link>
              </>
            ) : (
              <>
                <Link to="/passenger" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                  Passenger
                </Link>
                <Link to="/driver" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                  Driver
                </Link>
                <Link to="/admin" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                  Admin
                </Link>
                <Link to="/login" className="whitespace-nowrap shrink-0 hover:text-[var(--tx-text)]">
                  Sign In
                </Link>
              </>
            )}
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              to={firebaseUser ? primaryWorkspace : '/login'}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--tx-accent)] px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--tx-accent-hover)]"
            >
              <span>{firebaseUser ? 'Open Workspace' : 'Sign In'}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Editorial Hero + Interactive Map Visual */}
      <section className="border-b border-[var(--tx-border)] bg-[var(--tx-surface)]">
        <div className="mx-auto max-w-7xl px-6 py-14 lg:px-8 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="flex flex-col justify-center lg:col-span-5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-text-muted)]">
                <span>Urban Control Room</span>
                <span aria-hidden="true">·</span>
                <span>
                  {firebaseUser ? `Signed in as ${role}` : 'Firebase Auth & RBAC Active'}
                </span>
              </div>

              <h1
                className="mt-4 font-display font-bold tracking-tight text-[var(--tx-text)]"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  lineHeight: 1.06,
                  textWrap: 'balance',
                }}
              >
                Real-time visibility for every city corridor and private fleet.
              </h1>

              <p className="mt-5 text-base leading-relaxed text-[var(--tx-text-muted)]">
                TransitX unifies commuter arrival discovery, live fleet telemetry, driver cab
                dispatch, and role-protected operations inside a single control surface.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                {firebaseUser ? (
                  <Link
                    to={primaryWorkspace}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--tx-accent)] px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--tx-accent-hover)]"
                  >
                    <span>Go to {role} Workspace</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--tx-accent)] px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--tx-accent-hover)]"
                    >
                      <span>Create Passenger Account</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex min-h-11 items-center rounded-lg border border-[var(--tx-border-strong)] px-5 py-2.5 text-sm font-medium text-[var(--tx-text)] whitespace-nowrap shrink-0 hover:bg-[var(--tx-surface-muted)]"
                    >
                      Sign In
                    </Link>
                  </>
                )}

                <Button
                  variant="ghost"
                  onClick={toggleTheme}
                  icon={theme === 'dark' ? Sun : Moon}
                >
                  {theme === 'dark' ? 'Light' : 'Dark'}
                </Button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="flex h-full flex-col overflow-hidden rounded-xl border border-[var(--tx-border)] bg-[var(--tx-bg)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tx-border)] bg-[var(--tx-surface)] px-4 py-3">
                  <div className="flex items-center gap-1 rounded-lg bg-[var(--tx-surface-muted)] p-1">
                    <button
                      type="button"
                      onClick={() => setLayerMode('public')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        activeLayer === 'public'
                          ? 'bg-[var(--tx-surface)] text-[var(--tx-text)] shadow-xs'
                          : 'text-[var(--tx-text-muted)] hover:text-[var(--tx-text)]'
                      }`}
                    >
                      Public Transit
                    </button>
                    {canViewPrivate && (
                      <>
                        <button
                          type="button"
                          onClick={() => setLayerMode('private')}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            activeLayer === 'private'
                              ? 'bg-[var(--tx-surface)] text-[var(--tx-text)] shadow-xs'
                              : 'text-[var(--tx-text-muted)] hover:text-[var(--tx-text)]'
                          }`}
                        >
                          Private Fleet
                        </button>
                        <button
                          type="button"
                          onClick={() => setLayerMode('all')}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            activeLayer === 'all'
                              ? 'bg-[var(--tx-surface)] text-[var(--tx-text)] shadow-xs'
                              : 'text-[var(--tx-text-muted)] hover:text-[var(--tx-text)]'
                          }`}
                        >
                          All Corridors
                        </button>
                      </>
                    )}
                  </div>

                  {selectedVehicle && (
                    <div className="font-mono text-xs text-[var(--tx-text-muted)] tabular-nums">
                      Selected: <span className="text-[var(--tx-text)]">{selectedVehicle.id}</span> ·{' '}
                      {selectedVehicle.nextStop} ({selectedVehicle.etaMin}m)
                    </div>
                  )}
                </div>

                <MapCanvas
                  routes={visibleRoutes}
                  vehicles={visibleVehicles}
                  selectedVehicleId={selectedVehicle?.id}
                  onSelectVehicle={(v) => setSelectedVehicleId(v.id)}
                  className="h-[360px] w-full lg:h-[420px]"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Public vs Private Tracking Explanation */}
      <section className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[var(--tx-accent)]">Role-Protected Architecture</p>
          <h2
            className="mt-2 font-display text-3xl font-semibold tracking-tight text-[var(--tx-text)]"
            style={{ textWrap: 'balance' }}
          >
            Public commuter transparency paired with private fleet isolation
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--tx-text-muted)]">
            Firebase Authentication, Firestore security rules, and Express ID token verification
            govern access across Passenger, Driver, and Admin workflows.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <article className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-7">
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono text-sm font-medium text-[var(--tx-text-muted)]">01.</span>
              <Eye className="h-5 w-5 text-[var(--tx-accent)]" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-xl font-semibold text-[var(--tx-text)]">
              Public Fixed-Route Tracking
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--tx-text-muted)]">
              Authenticated riders explore live city rail and electric bus ETAs along public
              corridors like M1 Harbor Rapid and M2 Northgate Express.
            </p>
            <div className="mt-6 border-t border-[var(--tx-border)] pt-4 text-xs text-[var(--tx-text-subtle)]">
              Passenger Role · Self-Registration Default
            </div>
          </article>

          <article className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-7">
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono text-sm font-medium text-[var(--tx-text-muted)]">02.</span>
              <Lock className="h-5 w-5 text-[var(--tx-warning)]" aria-hidden="true" />
            </div>
            <h3 className="mt-4 font-display text-xl font-semibold text-[var(--tx-text)]">
              Private Fleet & Admin Provisioning
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--tx-text-muted)]">
              Driver assignments and Admin fleet controls are protected by Firestore security rules
              and Express Bearer token checks. Users cannot self-register as administrators.
            </p>
            <div className="mt-6 border-t border-[var(--tx-border)] pt-4 text-xs text-[var(--tx-text-subtle)]">
              Driver & Admin Roles · Controlled Provisioning
            </div>
          </article>
        </div>
      </section>

      {/* Protected Workspaces Directory */}
      <section className="border-t border-[var(--tx-border)] bg-[var(--tx-surface)]">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[var(--tx-accent)]">Protected Workspaces</p>
              <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-[var(--tx-text)]">
                Role-scoped TransitX views
              </h2>
            </div>
            <span className="text-xs text-[var(--tx-text-subtle)]">
              Protected by Firebase Auth & RBAC
            </span>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {WORKSPACES.map((ws) => {
              const Icon = ws.icon;
              const allowed = role && ws.roles.includes(role);
              return (
                <Link
                  key={ws.to}
                  to={ws.to}
                  className="group flex flex-col justify-between rounded-xl border border-[var(--tx-border)] bg-[var(--tx-bg)] p-6 transition-colors hover:border-[var(--tx-accent)]"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <Icon className="h-5 w-5 text-[var(--tx-accent)]" aria-hidden="true" />
                      <ArrowRight
                        className="h-4 w-4 text-[var(--tx-text-subtle)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--tx-accent)]"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-semibold text-[var(--tx-text)]">
                      {ws.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--tx-text-muted)]">
                      {ws.desc}
                    </p>
                  </div>
                  <p className="mt-5 flex items-center justify-between border-t border-[var(--tx-border)] pt-3 text-xs text-[var(--tx-text-subtle)]">
                    <span>{ws.meta}</span>
                    {firebaseUser && (
                      <span className={allowed ? 'text-[var(--tx-nominal)]' : 'text-[var(--tx-text-subtle)]'}>
                        {allowed ? 'Permitted' : 'Restricted'}
                      </span>
                    )}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--tx-border)] bg-[var(--tx-bg)]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="text-sm text-[var(--tx-text-muted)]">
            <span className="font-display font-bold text-[var(--tx-text)]">TransitX</span>
            <span className="mx-2" aria-hidden="true">
              ·
            </span>
            <span>Stage 3 Authentication & Role Management</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-[var(--tx-text-subtle)]">
            <button
              type="button"
              onClick={toggleTheme}
              className="hover:text-[var(--tx-text)] underline underline-offset-4 cursor-pointer"
            >
              Theme: {theme === 'dark' ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
