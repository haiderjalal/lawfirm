import { notFound } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { fmtDateTime, label } from '@/lib/format';
import { Empty, PageHeader } from '@/components/ui';

export const dynamic = 'force-dynamic';

const TABLES = ['cases', 'clients', 'inquiries', 'case_parties', 'case_members', 'hearings', 'deadlines', 'conflict_checks', 'documents', 'drafts'];

/** Lists the fields that changed in an UPDATE. INSERT/DELETE show the record instead. */
function summarise(row: { action: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null }) {
  if (row.action === 'UPDATE' && row.old_data && row.new_data) {
    const keys = Object.keys(row.new_data).filter(
      (k) => !['updated_at', 'created_at'].includes(k) && JSON.stringify(row.old_data![k]) !== JSON.stringify(row.new_data![k]),
    );
    return keys.map((k) => `${label(k)}: ${String(row.old_data![k] ?? '∅')} → ${String(row.new_data![k] ?? '∅')}`).join(' · ');
  }
  const data = row.new_data ?? row.old_data ?? {};
  const pick = ['title', 'name', 'reference_no', 'status', 'query_name', 'file_name'].filter((k) => data[k]);
  return pick.map((k) => `${label(k)}: ${String(data[k])}`).join(' · ');
}

export default async function AuditPage({ searchParams }: { searchParams: { table?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, ['admin', 'partner', 'auditor'])) notFound();

  const table = TABLES.includes(searchParams.table ?? '') ? searchParams.table! : null;
  let query = supabase
    .from('audit_logs')
    .select('id, table_name, record_id, action, actor_id, old_data, new_data, created_at')
    .order('created_at', { ascending: false })
    .limit(200);
  if (table) query = query.eq('table_name', table);
  const { data: rows } = await query;

  const actorIds = [...new Set((rows ?? []).map((r) => r.actor_id).filter(Boolean))] as string[];
  const { data: people } = actorIds.length ? await supabase.from('profiles').select('id, full_name, email').in('id', actorIds) : { data: [] as any[] };
  const name = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email]));

  return (
    <>
      <PageHeader title="Audit log">
        <p>Every insert, change and deletion on matters, clients, hearings, deadlines, conflicts, documents and drafts. Read-only and append-only.</p>
      </PageHeader>

      <div className="actions" style={{ marginBottom: 14 }}>
        <a className={`btn ${table ? 'secondary' : ''}`} href="/audit">
          All
        </a>
        {TABLES.map((t) => (
          <a key={t} className={`btn ${table === t ? '' : 'secondary'}`} href={`/audit?table=${t}`}>
            {label(t)}
          </a>
        ))}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              <th>Record</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <Empty>No activity recorded yet.</Empty>
                </td>
              </tr>
            ) : (
              (rows as any[]).map((r) => (
                <tr key={r.id}>
                  <td className="small">{fmtDateTime(r.created_at)}</td>
                  <td className="small">{r.actor_id ? name.get(r.actor_id) ?? 'Unknown user' : 'System'}</td>
                  <td>{r.action}</td>
                  <td className="small">
                    {label(r.table_name)}
                    <div className="mono muted" style={{ fontSize: '.72rem' }}>
                      {String(r.record_id).slice(0, 13)}…
                    </div>
                  </td>
                  <td className="small">{summarise(r)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
