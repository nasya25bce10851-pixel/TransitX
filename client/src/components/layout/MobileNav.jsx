import { X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getWorkspaceLinksForRole } from './Sidebar';

export default function MobileNav({ drawerOpen, onCloseDrawer }) {
  const location = useLocation();
  const { role } = useAuth();
  const links = getWorkspaceLinksForRole(role);
  const bottomTabs = links.slice(0, 5);

  return (
    <>
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseDrawer}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-[var(--tx-border)] bg-[var(--tx-surface)]">
            <div className="flex h-16 items-center justify-between border-b border-[var(--tx-border)] px-5">
              <span className="font-display text-lg font-bold tracking-tight text-[var(--tx-text)]">
                TransitX
              </span>
              <button
                type="button"
                onClick={onCloseDrawer}
                aria-label="Close navigation menu"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--tx-text-muted)] hover:bg-[var(--tx-surface-muted)] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 p-3">
              {links.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={onCloseDrawer}
                    className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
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
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-14 border-t border-[var(--tx-border)] bg-[var(--tx-surface)]/95 backdrop-blur-md lg:hidden"
        style={{ gridTemplateColumns: `repeat(${bottomTabs.length}, minmax(0, 1fr))` }}
      >
        {bottomTabs.map((tab) => {
          const Icon = tab.icon;
          const active = location.pathname === tab.to;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[var(--tx-accent)]' : 'text-[var(--tx-text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate max-w-full px-1">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
