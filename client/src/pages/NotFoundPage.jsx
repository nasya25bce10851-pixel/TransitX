import { Link } from 'react-router-dom';
import ControlRoomLayout from '../layouts/ControlRoomLayout';

export default function NotFoundPage() {
  return (
    <ControlRoomLayout title="Not Found">
      <div className="mx-auto flex max-w-2xl flex-col items-start py-16">
        <p className="font-mono text-sm font-medium text-[var(--tx-accent)]">404</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--tx-text)]">
          View not found
        </h1>
        <p className="mt-3 text-base text-[var(--tx-text-muted)]">
          The requested TransitX workspace route does not exist in this Stage 2 preview.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex min-h-10 items-center rounded-lg bg-[var(--tx-accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--tx-accent-hover)]"
        >
          Return to Overview
        </Link>
      </div>
    </ControlRoomLayout>
  );
}
