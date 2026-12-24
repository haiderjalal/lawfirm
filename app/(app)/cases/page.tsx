import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES } from '@/lib/constants';
import { fmtDate } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function CasesPage({ searchParams }: { searchParams: { status?: string; q?: string; msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const status = ['active', 'pending', 'closed'].includes(searchParams.status ?? '') ? searchParams.status! : null;
  const q = (searchParams.q ?? '').trim().replace(/[%,()]/g, ' ');

  let query = supabase
    .from('cases')
    .select('id, reference_no, title, court, status, priority, opened_on, is_confidential, clients(name), profiles!cases_lead_lawyer_id_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (status) query = query.eq('status', status);
  if (q) query = query.or(`title.ilike.%${q}%,reference_no.ilike.%${q}%`);

  const { data: cases, error } = await query;

  return (
    <>
      <PageHeader
        title="Cases & matters"
        actions={can(profile, [...CASE_WRITE_ROLES, 'reception']) ? <Link className="btn" href="/cases/new">+ Open new case</Link> : null}
      >
        <p>Registration, parties, status and timeline for every matter you can access.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err ?? error?.message} />

      <form className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <label style={{ flex: '2 1 240px' }}>
          <span>Search</span>
          <input name="q" defaultValue={searchParams.q ?? ''} placeholder="Title or reference number" />
        </label>
        <label style={{ flex: '1 1 160px' }}>
          <span>Status</span>
          <select name="status" defaultValue={status ?? ''}>
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <button type="submit" className="secondary">
          Filter
        </button>
      </form>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Reference</th>
              <th>Matter</th>
              <th>Client</th>
              <th>Court</th>
              <th>Lead lawyer</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Opened</th>
            </tr>
          </thead>
          <tbody>
            {(cases ?? []).length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <Empty>No matters match. Open a new case to get started.</Empty>
                </td>
              </tr>
            ) : (
              (cases as any[]).map((c) => (
                <tr key={c.id}>
                  <td className="mono">
                    <Link href={`/cases/${c.id}`}>{c.reference_no}</Link>
                  </td>
                  <td>
                    <Link href={`/cases/${c.id}`}>{c.title}</Link>
                    {c.is_confidential && <span className="badge red" style={{ marginLeft: 6 }}>Confidential</span>}
                  </td>
                  <td>{c.clients?.name ?? '—'}</td>
                  <td>{c.court ?? '—'}</td>
                  <td>{c.profiles?.full_name ?? '—'}</td>
                  <td>
                    <Badge value={c.status} />
                  </td>
                  <td>
                    <Badge value={c.priority} />
                  </td>
                  <td>{fmtDate(c.opened_on)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
