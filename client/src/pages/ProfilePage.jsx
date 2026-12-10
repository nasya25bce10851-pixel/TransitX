import { useEffect, useState } from 'react';
import { CheckCircle2, LogOut, Save, ShieldCheck, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import StatusIndicator from '../components/ui/StatusIndicator';
import { useAuth } from '../context/AuthContext';
import ControlRoomLayout from '../layouts/ControlRoomLayout';
import { fetchVerifiedProfile } from '../services/api';

export default function ProfilePage() {
  const { firebaseUser, profile, role, updateUserDisplayName, logout, getIdToken } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const [serverVerification, setServerVerification] = useState(null);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    setDisplayName(profile?.displayName || firebaseUser?.displayName || '');
  }, [profile, firebaseUser]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const verified = await fetchVerifiedProfile(token);
        if (active) {
          setServerVerification(verified);
          setServerError('');
        }
      } catch (err) {
        if (active) {
          setServerError(err instanceof Error ? err.message : 'Verification failed');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [getIdToken]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    setSavedNotice('');
    setSaveError('');
    try {
      await updateUserDisplayName(displayName);
      setSavedNotice('Display name updated in Firebase Auth and Firestore.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to update display name.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <ControlRoomLayout title="Profile & Security">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--tx-border)] pb-5">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
              Account Profile & Permissions
            </h1>
            <p className="mt-1 text-sm text-[var(--tx-text-muted)]">
              Authenticated Firebase session metadata and server-verified role access.
            </p>
          </div>
          <Button variant="secondary" icon={LogOut} onClick={handleLogout}>
            Sign Out
          </Button>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Profile Edit Form */}
          <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-6 lg:col-span-6">
            <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
              Identity Details
            </h2>

            <dl className="mt-4 space-y-3 border-b border-[var(--tx-border)] pb-5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--tx-text-muted)]">Email</dt>
                <dd className="font-mono text-[var(--tx-text)]">{firebaseUser?.email}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--tx-text-muted)]">Email Verified</dt>
                <dd>
                  <StatusIndicator
                    status={firebaseUser?.emailVerified ? 'nominal' : 'warning'}
                    label={firebaseUser?.emailVerified ? 'Verified' : 'Pending Verification'}
                    compact
                  />
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--tx-text-muted)]">Assigned Role</dt>
                <dd className="font-mono font-semibold capitalize text-[var(--tx-accent)]">
                  {role}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--tx-text-muted)]">Firebase UID</dt>
                <dd className="max-w-48 truncate font-mono text-[var(--tx-text-subtle)]">
                  {firebaseUser?.uid}
                </dd>
              </div>
              {role === 'driver' && (
                <>
                  <div className="flex justify-between gap-3">
                    <dt className="text-[var(--tx-text-muted)]">Assigned Vehicle</dt>
                    <dd className="font-mono text-[var(--tx-text)]">
                      {profile?.assignedVehicleId || 'Unassigned'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-[var(--tx-text-muted)]">Assigned Route</dt>
                    <dd className="font-mono text-[var(--tx-text)]">
                      {profile?.assignedRouteId || 'Unassigned'}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <Input
                id="profile-display-name"
                label="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                icon={User}
              />

              {saveError && (
                <p role="alert" className="text-xs text-[var(--tx-critical)]">
                  {saveError}
                </p>
              )}
              {savedNotice && (
                <p className="flex items-center gap-1.5 text-xs text-[var(--tx-nominal)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{savedNotice}</span>
                </p>
              )}

              <Button type="submit" loading={saving} icon={Save}>
                Save Display Name
              </Button>
            </form>
          </section>

          {/* Backend Token Verification Card */}
          <section className="rounded-xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-6 lg:col-span-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--tx-accent)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--tx-text)]">
                Backend Token Verification
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--tx-text-muted)]">
              Express verifies your Firebase ID token server-side via{' '}
              <code className="font-mono text-[var(--tx-text)]">GET /api/auth/me</code> before
              permitting driver or admin API access.
            </p>

            {serverError ? (
              <div className="mt-4 rounded-lg border border-red-500/40 bg-[var(--tx-critical-soft)] p-3 text-xs text-[var(--tx-text)]">
                {serverError}
              </div>
            ) : serverVerification ? (
              <pre className="mt-4 overflow-x-auto rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-4 font-mono text-xs leading-relaxed text-[var(--tx-text)]">
                {JSON.stringify(serverVerification, null, 2)}
              </pre>
            ) : (
              <p className="mt-4 text-xs text-[var(--tx-text-muted)]">
                Verifying Firebase ID token with Express server...
              </p>
            )}
          </section>
        </div>
      </div>
    </ControlRoomLayout>
  );
}
