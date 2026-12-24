import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { DEADLINE_TYPES, type Role } from '@/lib/constants';
import { fmtDate, label, todayISO } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';
import { createDeadline, completeDeadline, verifyDeadline, deleteDeadline } from './actions';

export const dynamic = 'force-dynamic';

const WRITE_ROLES: Role[] = ['admin', 'partner', 'lawyer'];
const FILTERS = ['all', 'overdue', 'due', 'unverified'] as const;

export default async function DeadlinesPage({ searchParams }: { searchParams: { filter?: string; case?: string; msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const filter = (FILTERS as readonly string[]).includes(searchParams.filter ?? '') ? searchParams.filter! : 'all';
  const today = todayISO();
  const in7 = todayISO(7);
  const canWrite = can(profile, WRITE_ROLES);

  let query = supabase
    .from('deadlines')
    .select('id, title, deadline_type, due_date, status, completed_by, verified_at, verified_by, reminder_days, cases(id, reference_no), responsible:profiles!deadlines_responsible_lawyer_id_fkey(full_name), completer:profiles!deadlines_completed_by_fkey(full_name)')
    .order('due_date')
    .limit(300);
  if (filter === 'overdue') query = query.eq('status', 'pending').lt('due_date', today);
  if (filter === 'due') query = query.eq('status', 'pending').gte('due_date', today).lte('due_date', in7);
  if (filter === 'unverified') query = query.eq('status', 'completed').is('verified_at', null);

  const [{ data: rows }, casesRes] = await Promise.all([
    query,
    canWrite ? supabase.from('cases').select('id, reference_no, title').neq('status', 'closed').order('created_at', { ascending: false }).limit(300) : Promise.resolve({ data: [] as any[] }),
  ]);
  const cases = ((casesRes as { data: any[] | null }).data ?? []) as any[];

  return (
    <>
      <PageHeader title="Deadlines & limitation">
        <p>Filing, appeal, evidence and notice deadlines. Completion is recorded, and a second lawyer must verify it.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="actions" style={{ marginBottom: 14 }}>
        {FILTERS.map((f) => (
          <a key={f} className={`btn ${filter === f ? '' : 'secondary'}`} href={`/deadlines?filter=${f}`}>
            {f === 'all' ? 'All' : f === 'overdue' ? 'Overdue' : f === 'due' ? 'Due in 7 days' : 'Awaiting verification'}
          </a>
        ))}
      </div>

      <div className="split">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Due</th>
                <th>Deadline</th>
                <th>Responsible</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <Empty>No deadlines in this view.</Empty>
                  </td>
                </tr>
              ) : (
                (rows as any[]).map((d) => {
                  const overdue = d.status === 'pending' && d.due_date < today;
                  return (
                    <tr key={d.id} style={overdue ? { background: '#fff5f4' } : undefined}>
                      <td>
                        {fmtDate(d.due_date)}
                        {overdue && <div>
                          <Badge value="overdue" />
                        </div>}
                      </td>
                      <td>
                        {d.title}
                        <div className="small muted">
                          {label(d.deadline_type)} · {d.cases ? <Link href={`/cases/${d.cases.id}`}>{d.cases.reference_no}</Link> : 'Firm-wide'} · reminder {d.reminder_days}d before
                        </div>
                      </td>
                      <td>{d.responsible?.full_name ?? '—'}</td>
                      <td>
                        {d.status === 'completed' ? (
                          d.verified_at ? (
                            <Badge value="completed" text="Completed & verified" />
                          ) : (
                            <Badge value="pending" text="Awaiting verification" />
                          )
                        ) : (
                          <Badge value={overdue ? 'overdue' : 'pending'} text={overdue ? 'Overdue' : 'Pending'} />
                        )}
                        {d.completer && <div className="small muted">Done by {d.completer.full_name}</div>}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {canWrite && d.status === 'pending' && (
                          <form action={completeDeadline.bind(null, d.id)} className="inline">
                            <button type="submit" className="small-btn">
                              Mark complete
                            </button>
                          </form>
                        )}
                        {canWrite && d.status === 'completed' && !d.verified_at && (
                          <form action={verifyDeadline.bind(null, d.id)} className="inline">
                            <button type="submit" className="secondary small-btn">
                              Verify
                            </button>
                          </form>
                        )}
                        {can(profile, ['admin', 'partner']) && (
                          <form action={deleteDeadline.bind(null, d.id)} className="inline" style={{ marginLeft: 4 }}>
                            <button type="submit" className="danger small-btn">
                              Delete
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div>
          {canWrite ? (
            <div className="card">
              <h2>Add a deadline</h2>
              <form action={createDeadline} className="stack">
                <label>
                  <span>Title *</span>
                  <input name="title" required placeholder="e.g. File written statement" />
                </label>
                <label>
                  <span>Type</span>
                  <select name="deadline_type" defaultValue="filing">
                    {DEADLINE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {label(t)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Due date *</span>
                  <input type="date" name="due_date" required />
                </label>
                <label>
                  <span>Case</span>
                  <select name="case_id" defaultValue={searchParams.case ?? ''}>
                    <option value="">Firm-wide (no case)</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.reference_no} · {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Reminder (days before)</span>
                  <input type="number" name="reminder_days" min={0} max={60} defaultValue={3} />
                </label>
                <button type="submit">Save deadline</button>
                <p className="small muted" style={{ margin: 0 }}>
                  Check public holidays and court closures before you set a limitation date; the system does not hold a holiday calendar yet.
                </p>
              </form>
            </div>
          ) : (
            <div className="card">
              <Empty>Your role can view deadlines but not change them.</Empty>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
