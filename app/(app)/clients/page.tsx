import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES } from '@/lib/constants';
import { Empty, Flash, PageHeader } from '@/components/ui';
import { createClientRecord } from './actions';

export const dynamic = 'force-dynamic';

export default async function ClientsPage({ searchParams }: { searchParams: { q?: string; msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const q = (searchParams.q ?? '').trim().replace(/[%,()]/g, ' ');
  const canAdd = can(profile, [...CASE_WRITE_ROLES, 'reception']);

  let query = supabase
    .from('clients')
    .select('id, name, client_type, email, phone, created_at, cases(id)')
    .order('name')
    .limit(300);
  if (q) query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
  const { data: clients } = await query;

  return (
    <>
      <PageHeader title="Clients">
        <p>Individuals and companies, with their matters and contact history.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      {canAdd && (
        <details className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>+ Add a client</summary>
          <form action={createClientRecord} className="stack" style={{ marginTop: 14 }}>
            <div className="form-grid">
              <label>
                <span>Type</span>
                <select name="client_type" defaultValue="individual">
                  <option value="individual">Individual</option>
                  <option value="corporate">Corporate</option>
                </select>
              </label>
              <label>
                <span>Full name / company name *</span>
                <input name="name" required />
              </label>
              <label>
                <span>Email</span>
                <input name="email" type="email" />
              </label>
              <label>
                <span>Phone / WhatsApp</span>
                <input name="phone" />
              </label>
              <label>
                <span>National ID / CNIC / registration no.</span>
                <input name="national_id" />
              </label>
              <label className="full">
                <span>Address</span>
                <input name="address" />
              </label>
              <label className="full">
                <span>Notes</span>
                <textarea name="notes" />
              </label>
            </div>
            <div>
              <button type="submit">Save client</button>
            </div>
          </form>
        </details>
      )}

      <form className="card" style={{ display: 'flex', gap: 10, alignItems: 'end' }}>
        <label style={{ flex: 1 }}>
          <span>Search</span>
          <input name="q" defaultValue={searchParams.q ?? ''} placeholder="Name, email or phone" />
        </label>
        <button type="submit" className="secondary">
          Search
        </button>
      </form>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Contact</th>
              <th>Matters</th>
            </tr>
          </thead>
          <tbody>
            {(clients ?? []).length === 0 ? (
              <tr>
                <td colSpan={4}>
                  <Empty>No clients found.</Empty>
                </td>
              </tr>
            ) : (
              (clients as any[]).map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/clients/${c.id}`}>{c.name}</Link>
                  </td>
                  <td>{c.client_type === 'corporate' ? 'Corporate' : 'Individual'}</td>
                  <td className="small">
                    {c.email ?? ''} {c.phone ? ` · ${c.phone}` : ''}
                  </td>
                  <td>{c.cases?.length ?? 0}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
