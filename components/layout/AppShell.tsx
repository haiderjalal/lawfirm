'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Signed-in shell. On desktop the sidebar sits beside the content.
 * On mobile the sidebar becomes a slide-in drawer opened from a top bar.
 */
export function AppShell({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close the drawer after navigating to another page.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // While the drawer is open: Escape closes it and the page behind does not scroll.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = '';
    };
  }, [open]);

  return (
    <div className={`shell${open ? ' nav-open' : ''}`}>
      <header className="topbar">
        <button
          type="button"
          className="menu-btn"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="app-sidebar"
          onClick={() => setOpen((value) => !value)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        <span className="topbar-brand">Law Firm Platform</span>
      </header>
      <div className="scrim" aria-hidden="true" onClick={() => setOpen(false)} />
      <aside id="app-sidebar" className="sidebar">
        {sidebar}
      </aside>
      <main id="main-content">{children}</main>
    </div>
  );
}
