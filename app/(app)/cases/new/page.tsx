import Link from 'next/link';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, PRIORITIES } from '@/lib/constants';
import { Flash, PageHeader } from '@/components/ui';
import { createCase } from '../actions';

export const dynamic = 'force-dynamic';

export default async function NewCasePage({ searchParams }: { searchParams: { err?: string; client?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const [clientsRes, staffRes] = await Promise.all([
    supabase.from('clients').select('id, name').order('name').limit(500),
    supabase.from('profiles').select('id, full_name, role').in('role', ['admin', 'partner', 'lawyer']).order('full_name'),
  ]);

  return (
    <>
      <PageHeader title="Open a new case" actions={<Link className="btn secondary" href="/cases">Back to cases</Link>}>
        <p>The case reference is generated automatically. Opposing parties are conflict-screened when you save.</p>
      </PageHeader>
      <Flash err={searchParams.err} />
      <div className="card">
        <form action={createCase} className="stack">
          <div className="form-grid">
            <label className="full">
              <span>Case title *</span>
              <input name="title" required placeholder="e.g. Acme Trading v. Khan Enterprises" />
            </label>
            <label>
              <span>Client</span>
              <select name="client_id" defaultValue={searchParams.client ?? ''}>
                <option value="">— select client —</option>
                {(clientsRes.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Our client's role</span>
              <select name="client_role" defaultValue="petitioner">
                <option value="petitioner">Petitioner</option>
                <option value="plaintiff">Plaintiff</option>
              </select>
            </label>
            <label className="full">
              <span>Opposing parties (one per line)</span>
              <textarea name="opposing" placeholder={'Khan Enterprises\nMr. Imran Khan'} />
            </label>
            <label>
              <span>Opposing parties' role</span>
              <select name="opposing_role" defaultValue="respondent">
                <option value="respondent">Respondent</option>
                <option value="defendant">Defendant</option>
              </select>
            </label>
            <label>
              <span>Lead lawyer</span>
              <select name="lead_lawyer_id" defaultValue={profile.id}>
                {(staffRes.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || s.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Priority</span>
              <select name="priority" defaultValue="medium">
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Practice area</span>
              <input name="practice_area" placeholder="Civil, Criminal, Corporate, Family…" />
            </label>
            <label>
              <span>Court</span>
              <input name="court" placeholder="e.g. Lahore High Court" />
            </label>
            <label>
              <span>Jurisdiction / city</span>
              <input name="jurisdiction" placeholder="e.g. Lahore" />
            </label>
            <label>
              <span>Branch</span>
              <input name="branch" placeholder="e.g. Main office" />
            </label>
            <label className="full">
              <span>Summary</span>
              <textarea name="description" />
            </label>
            <label className="check full">
              <input type="checkbox" name="is_confidential" /> Confidential (hidden from reception; visible only to the matter team, partners, admins and auditors)
            </label>
          </div>
          <div>
            <button type="submit" disabled={!can(profile, [...CASE_WRITE_ROLES, 'reception'])}>
              Open case
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
