import { useState } from 'react';
import { AlertCircle, ArrowRight, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { mapFirebaseAuthError, useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { firebaseUser, registerWithEmail, loginWithGoogle } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (firebaseUser) {
    return <Navigate to="/profile" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!displayName.trim() || !email.trim() || !password) {
      setError('All fields are required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmail({ email, password, displayName });
      navigate('/passenger', { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleRegister = async () => {
    setError('');
    setSubmitting(true);
    try {
      const created = await loginWithGoogle();
      navigate(created.role === 'admin' ? '/admin' : '/passenger', { replace: true });
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[var(--tx-bg)] px-6 py-12 text-[var(--tx-text)]">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-[var(--tx-text)]"
        >
          TransitX
        </Link>

        <div className="mt-6 rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-7">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
            Create TransitX Account
          </h1>
          <p className="mt-1.5 text-sm text-[var(--tx-text-muted)]">
            Self-registration provisions a Passenger account.
          </p>

          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 text-xs text-[var(--tx-text-muted)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tx-accent)]" aria-hidden="true" />
            <span>
              Driver and Admin privileges cannot be self-assigned and are provisioned exclusively
              by an authorized administrator.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-[var(--tx-critical-soft)] p-3 text-xs text-[var(--tx-text)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tx-critical)]" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <Input
              id="register-name"
              label="Full Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Jordan Rivera"
              icon={User}
              autoComplete="name"
            />

            <Input
              id="register-email"
              type="email"
              label="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jordan@example.com"
              icon={Mail}
              autoComplete="email"
            />

            <Input
              id="register-password"
              type="password"
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              icon={Lock}
              autoComplete="new-password"
            />

            <Input
              id="register-confirm-password"
              type="password"
              label="Confirm Password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              icon={Lock}
              autoComplete="new-password"
            />

            <Button
              type="submit"
              loading={submitting}
              icon={ArrowRight}
              className="w-full"
            >
              Register Passenger Account
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--tx-border)]" />
            <span className="text-xs text-[var(--tx-text-subtle)]">or</span>
            <div className="h-px flex-1 bg-[var(--tx-border)]" />
          </div>

          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={handleGoogleRegister}
            className="w-full"
          >
            Sign up with Google
          </Button>

          <p className="mt-6 text-center text-xs text-[var(--tx-text-muted)]">
            Already registered?{' '}
            <Link to="/login" className="font-medium text-[var(--tx-accent)] hover:underline">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
