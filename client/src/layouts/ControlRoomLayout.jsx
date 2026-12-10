import { useState } from 'react';
import Header from '../components/layout/Header';
import MobileNav from '../components/layout/MobileNav';
import Sidebar from '../components/layout/Sidebar';

export default function ControlRoomLayout({
  title,
  fullBleed = false,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-[var(--tx-bg)] text-[var(--tx-text)]">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={title} onOpenMobileMenu={() => setDrawerOpen(true)} />

        <main
          className={`flex-1 pb-16 lg:pb-0 ${
            fullBleed ? 'relative flex flex-col' : 'px-4 py-6 sm:px-6 lg:px-8 lg:py-8'
          }`}
        >
          {children}
        </main>
      </div>

      <MobileNav drawerOpen={drawerOpen} onCloseDrawer={() => setDrawerOpen(false)} />
    </div>
  );
}
