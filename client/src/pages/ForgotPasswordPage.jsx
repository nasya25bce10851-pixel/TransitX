import { useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import { mapFirebaseAuthError, useAuth } from '../context/AuthContext';

export default function ForgotPasswordPage() {
  const { sendPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSent(false);

    if (!email.trim()) {
      setError('Please enter the email address associated with your account.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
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
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tx-accent)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Sign In</span>
        </Link>

        <div className="mt-5 rounded-2xl border border-[var(--tx-border)] bg-[var(--tx-surface)] p-7">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--tx-text)]">
            Reset Password
          </h1>
          <p className="mt-1.5 text-sm text-[var(--tx-text-muted)]">
            Receive a Firebase password reset link at your registered email address.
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

          {sent && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-[var(--tx-nominal-soft)] p-3 text-xs text-[var(--tx-text)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tx-nominal)]" aria-hidden="true" />
              <span>
                If an account exists for <span className="font-mono">{email}</span>, a password
                reset email has been dispatched.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <Input
              id="reset-email"
              type="email"
              label="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@example.com"
              icon={Mail}
              autoComplete="email"
            />

            <Button type="submit" loading={submitting} className="w-full">
              Send Password Reset Email
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
