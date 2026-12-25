import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { CONFLICT_ROLES, DRAFT_ROLES } from '@/lib/constants';
import { fmtDate, fmtDateTime, todayISO } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader, Stat } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Deadline = { id: string; title: string; due_date: string; status: string; verified_at: string | null; cases: { reference_no: string } | null };
type Hearing = { id: string; hearing_date: string; court_room: string | null; location: string | null; cases: { id: string; reference_no: string; title: string } | null };

export default async function DashboardPage({ searchParams }: { searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();

  const today = todayISO();
  const soon = todayISO(7);
  const now = new Date();
  const inTwoWeeks = new Date(now.getTime() + 14 * 86400000).toISOString();

  const [casesRes, staffRes, hearingsRes, deadlinesRes, inquiriesRes, conflictsRes, draftsRes] = await Promise.all([
    // Only the columns the metrics use; names come from the small profiles lookup below.
    supabase.from('cases').select('status, branch, lead_lawyer_id'),
    supabase.from('profiles').select('id, full_name'),
    supabase
      .from('hearings')
      .select('id, hearing_date, court_room, location, cases(id, reference_no, title)')
      .eq('status', 'scheduled')
      .gte('hearing_date', now.toISOString())
      .lte('hearing_date', inTwoWeeks)
      .order('hearing_date')
      .limit(12),
    supabase
      .from('deadlines')
      .select('id, title, due_date, status, verified_at, cases(reference_no)')
      .or(`and(status.eq.pending,due_date.lte.${soon}),and(status.eq.completed,verified_at.is.null)`)
      .order('due_date')
      .limit(50),
    supabase.from('inquiries').select('id', { count: 'exact', head: true }).in('status', ['new', 'contacted', 'consultation_booked']),
    can(profile, CONFLICT_ROLES)
      ? supabase.from('conflict_checks').select('id', { count: 'exact', head: true }).eq('status', 'potential_match')
      : Promise.resolve({ count: 0 }),
    can(profile, DRAFT_ROLES)
      ? supabase.from('drafts').select('id', { count: 'exact', head: true }).eq('status', 'pending_review')
      : Promise.resolve({ count: 0 }),
  ]);

  // Case metrics
  const cases = (casesRes.data ?? []) as any[];
  const count = (s: string) => cases.filter((c) => c.status === s).length;

  const staffNames = new Map<string, string>(
    ((staffRes.data ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]),
  );

  // Lawyer workload (open matters per lead lawyer)
  const workload = new Map<string, { name: string; open: number }>();
  for (const c of cases) {
    if (c.status === 'closed') continue;
    const key = c.lead_lawyer_id ?? 'unassigned';
    const name = (c.lead_lawyer_id && staffNames.get(c.lead_lawyer_id)) || 'Unassigned';
    const row = workload.get(key) ?? { name, open: 0 };
    row.open += 1;
    workload.set(key, row);
  }

  // Branch performance
  const branches = new Map<string, { active: number; pending: number; closed: number }>();
  for (const c of cases) {
    const key = c.branch || 'Main office';
    const row = branches.get(key) ?? { active: 0, pending: 0, closed: 0 };
    if (c.status === 'active') row.active++;
    if (c.status === 'pending') row.pending++;
    if (c.status === 'closed') row.closed++;
    branches.set(key, row);
  }

  const hearings = (hearingsRes.data ?? []) as unknown as Hearing[];
  const deadlines = (deadlinesRes.data ?? []) as unknown as Deadline[];
  const overdue = deadlines.filter((d) => d.status === 'pending' && d.due_date < today);
  const dueSoon = deadlines.filter((d) => d.status === 'pending' && d.due_date >= today);
  const unverified = deadlines.filter((d) => d.status === 'completed' && !d.verified_at);
  const hearingsNext48h = hearings.filter((h) => new Date(h.hearing_date).getTime() < now.getTime() + 2 * 86400000);

  const pendingConflicts = (conflictsRes as { count: number | null }).count ?? 0;
  const pendingDrafts = (draftsRes as { count: number | null }).count ?? 0;
  const inquiryCount = inquiriesRes.count ?? 0;

  // Management alerts: short, actionable list
  const alerts: { tone: 'bad' | 'warn'; text: string; href: string }[] = [];
  if (overdue.length) alerts.push({ tone: 'bad', text: `${overdue.length} deadline(s) overdue`, href: '/deadlines?filter=overdue' });
  if (unverified.length) alerts.push({ tone: 'warn', text: `${unverified.length} completed deadline(s) awaiting verification`, href: '/deadlines?filter=unverified' });
  if (hearingsNext48h.length) alerts.push({ tone: 'warn', text: `${hearingsNext48h.length} hearing(s) in the next 48 hours`, href: '/hearings' });
  if (pendingConflicts) alerts.push({ tone: 'warn', text: `${pendingConflicts} conflict check(s) awaiting partner clearance`, href: '/conflicts' });
  if (pendingDrafts) alerts.push({ tone: 'warn', text: `${pendingDrafts} draft(s) awaiting approval`, href: '/cases' });

  return (
    <>
      <PageHeader title="Executive dashboard" actions={<Link className="btn" href="/cases/new">+ New case</Link>}>
        <p>Welcome, {profile.full_name || profile.email}. Today is {fmtDate(today)}.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <nav className="quick-actions" aria-label="Quick actions">
        <Link href="/cases/new">Open case</Link>
        <Link href="/hearings">Court diary</Link>
        <Link href="/deadlines">Deadlines</Link>
        <Link href="/inquiries">Enquiries</Link>
        <Link href="/clients">Clients</Link>
      </nav>

      {alerts.length > 0 && (
        <div className="card" style={{ borderColor: '#f5c2bd' }}>
          <h2>Management alerts</h2>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {alerts.map((a) => (
              <li key={a.text} style={{ margin: '4px 0' }}>
                <Link href={a.href} style={{ color: a.tone === 'bad' ? 'var(--bad)' : 'var(--warn)', fontWeight: 600 }}>
                  {a.text}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid four" style={{ marginBottom: 16 }}>
        <Stat label="Active cases" value={count('active')} href="/cases?status=active" />
        <Stat label="Pending cases" value={count('pending')} href="/cases?status=pending" />
        <Stat label="Closed cases" value={count('closed')} href="/cases?status=closed" />
        <Stat label="Open inquiries" value={inquiryCount} href="/inquiries" />
      </div>
      <div className="grid four" style={{ marginBottom: 16 }}>
        <Stat label="Hearings in next 14 days" value={hearings.length} href="/hearings" />
        <Stat label="Deadlines due in 7 days" value={dueSoon.length} href="/deadlines?filter=due" tone={dueSoon.length ? 'warn' : ''} />
        <Stat label="Overdue deadlines" value={overdue.length} href="/deadlines?filter=overdue" tone={overdue.length ? 'bad' : ''} />
        <Stat label="Conflicts to clear" value={pendingConflicts} href="/conflicts" tone={pendingConflicts ? 'warn' : ''} />
      </div>

      <div className="split">
        <div>
          <div className="card">
            <h2>Upcoming hearings (14 days)</h2>
            {hearings.length === 0 ? (
              <Empty>No scheduled hearings in the next two weeks.</Empty>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Case</th>
                      <th>Court / room</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hearings.map((h) => (
                      <tr key={h.id}>
                        <td>{fmtDateTime(h.hearing_date)}</td>
                        <td>
                          <Link href={`/cases/${h.cases?.id}`}>{h.cases?.reference_no}</Link>
                          <div className="small muted">{h.cases?.title}</div>
                        </td>
                        <td>{h.court_room || h.location || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Deadlines needing attention</h2>
            {deadlines.length === 0 ? (
              <Empty>No deadlines due in the next 7 days and nothing awaiting verification.</Empty>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Due</th>
                      <th>Deadline</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deadlines.map((d) => {
                      const isOverdue = d.status === 'pending' && d.due_date < today;
                      return (
                        <tr key={d.id}>
                          <td>{fmtDate(d.due_date)}</td>
                          <td>
                            {d.title}
                            <div className="small muted">{d.cases?.reference_no ?? 'Firm-wide'}</div>
                          </td>
                          <td>
                            {isOverdue ? <Badge value="overdue" /> : d.status === 'completed' ? <Badge value="completed" text="Awaiting verification" /> : <Badge value="pending" text="Due soon" />}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <h2>Lawyer workload</h2>
            {workload.size === 0 ? (
              <Empty>No open matters yet.</Empty>
            ) : (
              <table>
                <tbody>
                  {[...workload.values()]
                    .sort((a, b) => b.open - a.open)
                    .map((w) => (
                      <tr key={w.name}>
                        <td>{w.name}</td>
                        <td style={{ textAlign: 'right' }}>
                          <strong>{w.open}</strong> open
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card">
            <h2>Branch performance</h2>
            {branches.size === 0 ? (
              <Empty>No matters recorded.</Empty>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th>Active</th>
                    <th>Pending</th>
                    <th>Closed</th>
                  </tr>
                </thead>
                <tbody>
                  {[...branches.entries()].map(([name, b]) => (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{b.active}</td>
                      <td>{b.pending}</td>
                      <td>{b.closed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
