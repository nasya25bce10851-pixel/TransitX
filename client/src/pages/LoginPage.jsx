import { useState } from 'react';
import { AlertCircle, ArrowRight, Lock, Mail } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { mapFirebaseAuthError, useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { firebaseUser, role, loginWithEmail, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (firebaseUser && role) {
    const fallback =
      role === 'admin' ? '/admin' : role === 'driver' ? '/driver' : '/passenger';
    return <Navigate to={location.state?.from || fallback} replace />;
  }

  const redirectAfterLogin = (loadedRole) => {
    const target =
      location.state?.from ||
      (loadedRole === 'admin'
        ? '/admin'
        : loadedRole === 'driver'
          ? '/driver'
          : '/passenger');
    navigate(target, { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const loaded = await loginWithEmail({ email, password });
      redirectAfterLogin(loaded.role);
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setSubmitting(true);
    try {
      const loaded = await loginWithGoogle();
      redirectAfterLogin(loaded.role);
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
            Sign in to Control Room
          </h1>
          <p className="mt-1.5 text-sm text-[var(--tx-text-muted)]">
            Access your role-scoped TransitX workspace.
          </p>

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
              id="login-email"
              type="email"
              label="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@transitx.io"
              icon={Mail}
              autoComplete="email"
            />

            <Input
              id="login-password"
              type="password"
              label="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              icon={Lock}
              autoComplete="current-password"
            />

            <div className="flex items-center justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[var(--tx-accent)] hover:underline"
              >
                Forgot password?
              </Link>
            </div>

            <Button
              type="submit"
              loading={submitting}
              icon={ArrowRight}
              className="w-full"
            >
              Sign In with Email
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
            onClick={handleGoogleLogin}
            className="w-full"
          >
            Continue with Google
          </Button>

          <p className="mt-6 text-center text-xs text-[var(--tx-text-muted)]">
            Need a rider account?{' '}
            <Link to="/register" className="font-medium text-[var(--tx-accent)] hover:underline">
              Create Passenger Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
