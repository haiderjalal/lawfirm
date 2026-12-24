import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { ROLE_LABELS, SENIOR_ROLES, CONFLICT_ROLES, DRAFT_ROLES, type Role } from '@/lib/constants';
import { signOut } from '@/app/login/actions';

type NavItem = { href: string; label: string; roles?: Role[] };

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Practice',
    items: [
      { href: '/', label: 'Dashboard' },
      { href: '/cases', label: 'Cases & matters' },
      { href: '/hearings', label: 'Court diary' },
      { href: '/deadlines', label: 'Deadlines' },
    ],
  },
  {
    section: 'Clients',
    items: [
      { href: '/inquiries', label: 'Inquiries' },
      { href: '/clients', label: 'Clients' },
      { href: '/conflicts', label: 'Conflict checks', roles: CONFLICT_ROLES },
    ],
  },
  {
    section: 'Drafting',
    items: [{ href: '/templates', label: 'Firm templates', roles: DRAFT_ROLES }],
  },
  {
    section: 'Administration',
    items: [
      { href: '/audit', label: 'Audit log', roles: ['admin', 'partner', 'auditor'] },
      { href: '/team', label: 'Team & roles', roles: SENIOR_ROLES },
    ],
  },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await getSessionProfile();

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          Law Firm Platform
        </Link>
        <nav>
          {NAV.map((group) => {
            const visible = group.items.filter((i) => !i.roles || can(profile, i.roles));
            if (visible.length === 0) return null;
            return (
              <div key={group.section}>
                <div className="section">{group.section}</div>
                {visible.map((i) => (
                  <Link key={i.href} href={i.href}>
                    {i.label}
                  </Link>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="me">
          <div>{profile.full_name || profile.email}</div>
          <div>{ROLE_LABELS[profile.role]}</div>
          <form action={signOut}>
            <button type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main>{children}</main>
    </div>
  );
}
