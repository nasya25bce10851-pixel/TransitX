import {
  Activity,
  Bell,
  Bus,
  Compass,
  Database,
  LayoutDashboard,
  LogIn,
  Map as MapIcon,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Shield,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export function getWorkspaceLinksForRole(role) {
  if (!role) {
    return [
      { to: '/', label: 'Overview', icon: Compass },
      { to: '/login', label: 'Sign In', icon: LogIn },
      { to: '/register', label: 'Create Account', icon: UserPlus },
    ];
  }

  if (role === 'passenger') {
    return [
      { to: '/passenger', label: 'Passenger Home', icon: MapPin },
      { to: '/live-tracking', label: 'Live Bus Map', icon: Activity },
      { to: '/routes', label: 'Route Explorer', icon: RouteIcon },
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/profile', label: 'Profile', icon: User },
    ];
  }

  if (role === 'driver') {
    return [
      { to: '/', label: 'Overview', icon: Compass },
      { to: '/driver', label: 'Driver Console', icon: Navigation },
      { to: '/live-tracking', label: 'Live Bus Map', icon: Activity },
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/profile', label: 'Profile', icon: User },
    ];
  }

  return [
    { to: '/', label: 'Overview', icon: Compass },
    { to: '/passenger', label: 'Passenger Home', icon: MapPin },
    { to: '/live-tracking', label: 'Live Bus Map', icon: Activity },
    { to: '/routes', label: 'Route Explorer', icon: RouteIcon },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/driver', label: 'Driver Console', icon: Navigation },
    { to: '/admin', label: 'Admin', icon: LayoutDashboard },
    { to: '/admin/monitor', label: 'Fleet Monitor', icon: MapIcon },
    { to: '/fleet', label: 'Fleet Registry', icon: Bus },
    { to: '/admin/routes', label: 'Routes & Stops', icon: RouteIcon },
    { to: '/admin/drivers', label: 'Drivers', icon: Users },
    { to: '/admin/database', label: 'Database Seed', icon: Database },
    { to: '/profile', label: 'Profile', icon: User },
  ];
}

export default function Sidebar() {
  const location = useLocation();
  const { role, profile } = useAuth();
  const links = getWorkspaceLinksForRole(role);

  return (
    <aside
      aria-label="Workspace navigation"
      className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-[var(--tx-border)] bg-[var(--tx-surface)]"
    >
      <div className="flex h-16 items-center border-b border-[var(--tx-border)] px-6">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-[var(--tx-text)] whitespace-nowrap shrink-0"
        >
          TransitX
        </Link>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-5">
        {links.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                active
                  ? 'bg-[var(--tx-accent-soft)] text-[var(--tx-accent)]'
                  : 'text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)] hover:text-[var(--tx-text)]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-[var(--tx-border)] px-5 py-4">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--tx-text-muted)]">
          <Shield className="h-3.5 w-3.5 shrink-0 text-[var(--tx-accent)]" aria-hidden="true" />
          <span className="capitalize">{role ? `${role} session` : 'Guest session'}</span>
        </div>
        <p className="mt-1 truncate text-xs text-[var(--tx-text-subtle)]">
          {profile?.email || 'Sign in to access role tools'}
        </p>
      </div>
    </aside>
  );
}
