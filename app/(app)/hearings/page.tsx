import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { HEARING_STATUSES, type Role } from '@/lib/constants';
import { fmtDateTime, label } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';
import { createHearing, ensureCalendarToken, rotateCalendarToken } from './actions';

export const dynamic = 'force-dynamic';

const COURT_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'reception'];

export default async function HearingsPage({ searchParams }: { searchParams: { case?: string; view?: string; msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const past = searchParams.view === 'past';
  const nowIso = new Date().toISOString();
  const canWrite = can(profile, COURT_ROLES);

  const [hearingsRes, casesRes, staffRes, tokenRes] = await Promise.all([
    supabase
      .from('hearings')
      .select('id, hearing_date, court_room, location, status, outcome, cases(id, reference_no, title), profiles!hearings_lawyer_id_fkey(full_name)')
      .gte('hearing_date', past ? '1900-01-01' : nowIso)
      .lt('hearing_date', past ? nowIso : '2999-01-01')
      .order('hearing_date', { ascending: !past })
      .limit(200),
    canWrite ? supabase.from('cases').select('id, reference_no, title').neq('status', 'closed').order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: [] as any[] }),
    canWrite ? supabase.from('profiles').select('id, full_name').in('role', ['admin', 'partner', 'lawyer']).order('full_name') : Promise.resolve({ data: [] as any[] }),
    supabase.from('calendar_tokens').select('token').eq('user_id', profile.id).maybeSingle(),
  ]);

  const hearings = (hearingsRes.data ?? []) as any[];
  const cases = ((casesRes as { data: any[] | null }).data ?? []) as any[];
  const staff = ((staffRes as { data: any[] | null }).data ?? []) as any[];
  const token = tokenRes.data?.token;
  const feedUrl = token ? `${process.env.NEXT_PUBLIC_SITE_URL ?? ''}/api/calendar.ics?token=${token}` : null;

  return (
    <>
      <PageHeader title="Court diary">
        <p>Hearing dates, courts, lawyer assignments, outcomes and adjournments.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="split">
        <div>
          <div className="actions" style={{ marginBottom: 12 }}>
            <a className={`btn ${past ? 'secondary' : ''}`} href="/hearings">
              Upcoming
            </a>
            <a className={`btn ${past ? '' : 'secondary'}`} href="/hearings?view=past">
              Past
            </a>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Case</th>
                  <th>Court / room</th>
                  <th>Lawyer</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {hearings.length === 0 ? (
                  <tr>
                    <td colSpan={5}>
                      <Empty>{past ? 'No past hearings recorded.' : 'No upcoming hearings. Schedule one on the right.'}</Empty>
                    </td>
                  </tr>
                ) : (
                  hearings.map((h) => (
                    <tr key={h.id}>
                      <td>
                        <Link href={`/hearings/${h.id}`}>{fmtDateTime(h.hearing_date)}</Link>
                      </td>
                      <td>
                        <Link href={`/cases/${h.cases?.id}`}>{h.cases?.reference_no}</Link>
                        <div className="small muted">{h.cases?.title}</div>
                      </td>
                      <td>{h.court_room || h.location || '—'}</td>
                      <td>{h.profiles?.full_name ?? '—'}</td>
                      <td>
                        <Badge value={h.status} />
                        {h.outcome && <div className="small muted">{h.outcome.slice(0, 60)}</div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h2>Calendar sync</h2>
            <p className="small muted" style={{ marginTop: 0 }}>
              Subscribe in Google Calendar, Outlook or Apple Calendar (“add by URL”). It lists your scheduled hearings and pending deadlines.
              Hearings are not auto-reminded by email yet, so keep the app open or subscribe your calendar.
            </p>
            {feedUrl ? (
              <>
                <p className="mono" style={{ wordBreak: 'break-all' }}>
                  {feedUrl}
                </p>
                <form action={rotateCalendarToken}>
                  <button type="submit" className="secondary small-btn">
                    Generate a new link (revokes this one)
                  </button>
                </form>
              </>
            ) : (
              <form action={ensureCalendarToken}>
                <button type="submit" className="secondary">
                  Create my calendar link
                </button>
              </form>
            )}
          </div>
        </div>

        <div>
          {canWrite ? (
            <div className="card">
              <h2>Schedule a hearing</h2>
              <form action={createHearing} className="stack">
                <label>
                  <span>Case *</span>
                  <select name="case_id" required defaultValue={searchParams.case ?? ''}>
                    <option value="" disabled>
                      Choose a case
                    </option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.reference_no} · {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Date and time (firm local time) *</span>
                  <input type="datetime-local" name="hearing_date" required />
                </label>
                <label>
                  <span>Court room / bench</span>
                  <input name="court_room" placeholder="e.g. Court Room 4" />
                </label>
                <label>
                  <span>Location</span>
                  <input name="location" placeholder="Court name or address" />
                </label>
                <label>
                  <span>Responsible lawyer</span>
                  <select name="lawyer_id" defaultValue={profile.id}>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit">Add to diary</button>
              </form>
            </div>
          ) : (
            <div className="card">
              <Empty>Your role can view hearings but cannot schedule them.</Empty>
            </div>
          )}
          <p className="small muted">Statuses: {HEARING_STATUSES.map((s) => label(s)).join(' · ')}</p>
        </div>
      </div>
    </>
  );
}
