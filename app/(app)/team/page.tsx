import { notFound } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { ROLES, ROLE_LABELS, SENIOR_ROLES } from '@/lib/constants';
import { fmtDate } from '@/lib/format';
import { Flash, PageHeader } from '@/components/ui';
import { setRole } from './actions';

export const dynamic = 'force-dynamic';

export default async function TeamPage({ searchParams }: { searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) notFound();

  const { data: people } = await supabase.from('profiles').select('id, full_name, email, role, created_at').order('full_name');

  return (
    <>
      <PageHeader title="Team & roles">
        <p>
          Roles decide what each person can see and change. Access is enforced in the database. New accounts are created in Supabase Auth
          (Authentication → Users → Invite), and join as <em>Lawyer</em> until a partner changes their role here.
        </p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Joined</th>
              <th>Role</th>
            </tr>
          </thead>
          <tbody>
            {(people ?? []).map((p) => (
              <tr key={p.id}>
                <td>{p.full_name || '—'}</td>
                <td className="small">{p.email}</td>
                <td className="small">{fmtDate(p.created_at)}</td>
                <td>
                  <form action={setRole.bind(null, p.id)} style={{ display: 'flex', gap: 8 }}>
                    <select name="role" defaultValue={p.role} style={{ maxWidth: 240 }} disabled={p.id === profile.id}>
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    {p.id !== profile.id && (
                      <button type="submit" className="secondary small-btn">
                        Save
                      </button>
                    )}
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
