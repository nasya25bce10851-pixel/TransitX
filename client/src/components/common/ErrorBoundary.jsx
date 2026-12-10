import { Component } from 'react';
import { AlertCircle } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--tx-bg)] p-6 text-[var(--tx-text)]">
          <div className="max-w-lg rounded-xl border border-red-500/40 bg-[var(--tx-surface)] p-6">
            <div className="flex items-center gap-2.5 text-[var(--tx-critical)]">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-lg font-semibold">Application Error</h1>
            </div>
            <p className="mt-3 text-sm text-[var(--tx-text-muted)]">
              A permission or runtime error interrupted this view.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-[var(--tx-border)] bg-[var(--tx-bg)] p-3 font-mono text-xs text-[var(--tx-text-muted)]">
              {this.state.errorMessage}
            </pre>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="mt-5 inline-flex min-h-10 items-center rounded-lg bg-[var(--tx-accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--tx-accent-hover)] cursor-pointer"
            >
              Return to Overview
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
