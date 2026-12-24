import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { CONFLICT_ROLES, SENIOR_ROLES } from '@/lib/constants';
import { fmtDateTime, label } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';
import { runConflictCheck, decideConflict } from './actions';

export const dynamic = 'force-dynamic';

export default async function ConflictsPage({ searchParams }: { searchParams: { q?: string; msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, CONFLICT_ROLES)) {
    return (
      <>
        <PageHeader title="Conflict of interest" />
        <Flash err="Your role cannot access conflict checks." />
      </>
    );
  }
  const q = (searchParams.q ?? '').trim();
  const senior = can(profile, SENIOR_ROLES);

  const [searchRes, checksRes] = await Promise.all([
    q ? supabase.rpc('search_parties', { q }) : Promise.resolve({ data: [] as any[] }),
    supabase
      .from('conflict_checks')
      .select('id, query_name, status, notes, results, created_at, cleared_at, case_id, cases(reference_no, title), checker:profiles!conflict_checks_checked_by_fkey(full_name), clearer:profiles!conflict_checks_cleared_by_fkey(full_name)')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);
  const matches = ((searchRes as { data: any[] | null }).data ?? []) as any[];

  return (
    <>
      <PageHeader title="Conflict of interest">
        <p>Screen current and former clients, opposing parties and related entities. Partners clear every match before work starts.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <form className="card" style={{ display: 'flex', gap: 10, alignItems: 'end' }}>
        <label style={{ flex: 1 }}>
          <span>Search a name</span>
          <input name="q" defaultValue={q} placeholder="Person, company or related entity" />
        </label>
        <button type="submit" className="secondary">
          Search
        </button>
      </form>

      {q && (
        <div className="card">
          <h2>Results for “{q}”</h2>
          {matches.length === 0 ? (
            <Empty>No clients or parties match this name (fuzzy matching on).</Empty>
          ) : (
            <div className="table-wrap" style={{ marginBottom: 14 }}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Found in</th>
                    <th>Role</th>
                    <th>Matter</th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((m, i) => (
                    <tr key={i}>
                      <td>{m.name}</td>
                      <td>{m.source === 'client' ? 'Client list' : 'Party to a matter'}</td>
                      <td>{label(m.party_role)}</td>
                      <td>{m.case_reference ? <Link href={`/cases/${m.case_id}`}>{m.case_reference} · {m.case_title}</Link> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <form action={runConflictCheck} className="stack">
            <input type="hidden" name="query" value={q} />
            <textarea name="notes" placeholder="Notes: who you checked for, why, and what you found" />
            <div>
              <button type="submit">Record this check for the file</button>
            </div>
          </form>
        </div>
      )}

      <h2 style={{ marginTop: 20 }}>Recorded checks</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Name checked</th>
              <th>Matter</th>
              <th>Result</th>
              <th>Checked by</th>
              <th>Clearance</th>
            </tr>
          </thead>
          <tbody>
            {((checksRes.data ?? []) as any[]).length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <Empty>No checks recorded yet.</Empty>
                </td>
              </tr>
            ) : (
              ((checksRes.data ?? []) as any[]).map((c) => (
                <tr key={c.id}>
                  <td className="small">{fmtDateTime(c.created_at)}</td>
                  <td>
                    {c.query_name}
                    {c.notes && <div className="small muted">{c.notes}</div>}
                  </td>
                  <td className="small">{c.cases ? <Link href={`/cases/${c.case_id}`}>{c.cases.reference_no}</Link> : '—'}</td>
                  <td>
                    <Badge value={c.status} />
                    {Array.isArray(c.results) && c.results.length > 0 && <div className="small muted">{c.results.length} match(es)</div>}
                  </td>
                  <td className="small">{c.checker?.full_name ?? '—'}</td>
                  <td>
                    {c.status === 'potential_match' && senior ? (
                      <div style={{ display: 'grid', gap: 6 }}>
                        <form action={decideConflict.bind(null, c.id)} className="stack">
                          <input name="notes" placeholder="Partner's reasoning" />
                          <div className="actions">
                            <button type="submit" name="decision" value="cleared" className="small-btn">
                              Clear
                            </button>
                            <button type="submit" name="decision" value="conflict" className="danger small-btn">
                              Conflict
                            </button>
                          </div>
                        </form>
                      </div>
                    ) : c.cleared_at ? (
                      <span className="small">
                        {c.clearer?.full_name ?? 'Partner'} · {fmtDateTime(c.cleared_at)}
                      </span>
                    ) : (
                      <span className="small muted">{c.status === 'potential_match' ? 'Awaiting partner' : '—'}</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
