import { Lock } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import ControlRoomLayout from '../../layouts/ControlRoomLayout';
import { LoadingState } from '../ui/StateFeedback';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { authReady, firebaseUser, role } = useAuth();
  const location = useLocation();

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--tx-bg)] p-6">
        <div className="w-full max-w-md">
          <LoadingState rows={3} label="Verifying authentication session..." />
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    const defaultHome =
      role === 'admin' ? '/admin' : role === 'driver' ? '/driver' : '/passenger';

    return (
      <ControlRoomLayout title="Access Restricted">
        <div className="mx-auto max-w-xl py-12">
          <div className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-6">
            <div className="flex items-center gap-2.5 text-[var(--tx-warning)]">
              <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-lg font-semibold text-[var(--tx-text)]">
                Role permission required
              </h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--tx-text-muted)]">
              Your current role (<span className="font-mono text-[var(--tx-text)]">{role}</span>)
              does not have permission to open this workspace. Required role:{' '}
              <span className="font-mono text-[var(--tx-text)]">
                {allowedRoles.join(' or ')}
              </span>
              .
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to={defaultHome}
                className="inline-flex min-h-10 items-center rounded-lg bg-[var(--tx-accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--tx-accent-hover)]"
              >
                Go to Permitted Workspace
              </Link>
              <Link
                to="/profile"
                className="inline-flex min-h-10 items-center rounded-lg border border-[var(--tx-border-strong)] px-4 py-2 text-sm font-medium text-[var(--tx-text)] hover:bg-[var(--tx-surface-muted)]"
              >
                View Profile & Role
              </Link>
            </div>
          </div>
        </div>
      </ControlRoomLayout>
    );
  }

  return children;
}
