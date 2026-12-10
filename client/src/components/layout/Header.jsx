import { useEffect, useRef, useState } from 'react';
import { Bell, Check, ChevronDown, LogIn, LogOut, Menu, Moon, Sun, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { INITIAL_NOTIFICATIONS } from '../../data/transitData';

function getInitials(name, email) {
  const source = name || email || 'TX';
  const parts = source.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Header({ title = 'Control Room', onOpenMobileMenu }) {
  const { theme, toggleTheme } = useTheme();
  const { firebaseUser, profile, role, logout } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleSignOut = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/login');
  };

  const displayName = profile?.displayName || firebaseUser?.displayName || firebaseUser?.email || 'Account';

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[var(--tx-border)] bg-[var(--tx-surface)]/95 px-4 backdrop-blur-md lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--tx-border)] text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)] lg:hidden cursor-pointer"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[var(--tx-text-subtle)]">
            <Link to="/" className="hover:text-[var(--tx-text)] whitespace-nowrap">
              TransitX
            </Link>
            <span aria-hidden="true">/</span>
            <span className="truncate text-[var(--tx-text-muted)]">{title}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="flex h-10 items-center gap-2 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-3 text-xs font-medium text-[var(--tx-text)] whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--tx-surface-muted)] cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span className="hidden sm:inline">Light</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span className="hidden sm:inline">Dark</span>
            </>
          )}
        </button>

        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileOpen(false);
            }}
            aria-label={`Notifications (${unreadCount} unread)`}
            aria-expanded={notifOpen}
            className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] text-[var(--tx-text)] transition-colors hover:bg-[var(--tx-surface-muted)] cursor-pointer"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--tx-accent)] px-1 font-mono text-[10px] font-semibold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-3 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--tx-border)] pb-2.5">
                <span className="font-display text-sm font-semibold text-[var(--tx-text)]">
                  Notifications
                </span>
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--tx-accent)] hover:underline cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark all read</span>
                </button>
              </div>
              <ul className="mt-2 divide-y divide-[var(--tx-border)]">
                {notifications.map((item) => (
                  <li key={item.id} className="py-2.5">
                    <p
                      className={`text-xs ${
                        item.read
                          ? 'text-[var(--tx-text-muted)]'
                          : 'font-semibold text-[var(--tx-text)]'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--tx-text-subtle)]">{item.meta}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-2 border-t border-[var(--tx-border)] pt-2 text-center">
                <Link
                  to="/notifications"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs font-medium text-[var(--tx-accent)] hover:underline"
                >
                  Open Service Notifications
                </Link>
              </div>
            </div>
          )}
        </div>

        {firebaseUser ? (
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => {
                setProfileOpen((prev) => !prev);
                setNotifOpen(false);
              }}
              aria-expanded={profileOpen}
              className="flex h-10 items-center gap-2.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-surface)] px-2.5 text-left transition-colors hover:bg-[var(--tx-surface-muted)] cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--tx-accent-soft)] font-mono text-xs font-semibold text-[var(--tx-accent)]">
                {getInitials(displayName, firebaseUser.email)}
              </span>
              <span className="hidden md:block">
                <span className="block max-w-32 truncate text-xs font-medium leading-tight text-[var(--tx-text)]">
                  {displayName}
                </span>
                <span className="block text-[11px] capitalize leading-tight text-[var(--tx-text-subtle)]">
                  {role || 'passenger'}
                </span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[var(--tx-text-muted)]" aria-hidden="true" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-2 shadow-xl">
                <div className="border-b border-[var(--tx-border)] px-2.5 py-2">
                  <p className="truncate text-xs font-semibold text-[var(--tx-text)]">
                    {displayName}
                  </p>
                  <p className="truncate text-[11px] text-[var(--tx-text-subtle)]">
                    {firebaseUser.email}
                  </p>
                </div>

                <div className="mt-1 space-y-0.5">
                  <Link
                    to="/profile"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
                  >
                    <User className="h-3.5 w-3.5 text-[var(--tx-text-muted)]" aria-hidden="true" />
                    <span>Profile & Security</span>
                  </Link>
                </div>

                <div className="mt-1 border-t border-[var(--tx-border)] pt-1">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--tx-critical)] hover:bg-[var(--tx-critical-soft)] cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <Link
            to="/login"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tx-accent)] px-3.5 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:bg-[var(--tx-accent-hover)]"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign In</span>
          </Link>
        )}
      </div>
    </header>
  );
}
