import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, SENIOR_ROLES } from '@/lib/constants';
import { fmtDate, fmtDateTime, label } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';
import { updateClientRecord, deleteClientRecord } from '../actions';

export const dynamic = 'force-dynamic';

export default async function ClientDetail({ params, searchParams }: { params: { id: string }; searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const { data: client } = await supabase.from('clients').select('*').eq('id', params.id).maybeSingle();
  if (!client) notFound();

  const [casesRes, inquiriesRes] = await Promise.all([
    supabase.from('cases').select('id, reference_no, title, status, opened_on').eq('client_id', client.id).order('opened_on', { ascending: false }),
    supabase.from('inquiries').select('id, status, practice_area, created_at').eq('converted_client_id', client.id),
  ]);
  const editable = can(profile, [...CASE_WRITE_ROLES, 'reception']);

  return (
    <>
      <PageHeader
        title={client.name}
        actions={
          <>
            <Link className="btn secondary" href="/clients">
              All clients
            </Link>
            {can(profile, CASE_WRITE_ROLES) && (
              <Link className="btn" href={`/cases/new?client=${client.id}`}>
                + Open case
              </Link>
            )}
          </>
        }
      >
        <p>
          {label(client.client_type)} client · since {fmtDate(client.created_at)}
        </p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="split">
        <div>
          <div className="card">
            <h2>Profile</h2>
            {editable ? (
              <form action={updateClientRecord.bind(null, client.id)} className="stack">
                <div className="form-grid">
                  <label className="full">
                    <span>Name</span>
                    <input name="name" defaultValue={client.name} required />
                  </label>
                  <label>
                    <span>Email</span>
                    <input name="email" type="email" defaultValue={client.email ?? ''} />
                  </label>
                  <label>
                    <span>Phone / WhatsApp</span>
                    <input name="phone" defaultValue={client.phone ?? ''} />
                  </label>
                  <label>
                    <span>National ID / registration no.</span>
                    <input name="national_id" defaultValue={client.national_id ?? ''} />
                  </label>
                  <label className="full">
                    <span>Address</span>
                    <input name="address" defaultValue={client.address ?? ''} />
                  </label>
                  <label className="full">
                    <span>Notes</span>
                    <textarea name="notes" defaultValue={client.notes ?? ''} />
                  </label>
                </div>
                <div>
                  <button type="submit">Save profile</button>
                </div>
              </form>
            ) : (
              <p>{client.email} · {client.phone}</p>
            )}
          </div>

          <div className="card">
            <h2>Matters</h2>
            {(casesRes.data ?? []).length === 0 ? (
              <Empty>No matters for this client yet.</Empty>
            ) : (
              <table>
                <tbody>
                  {(casesRes.data ?? []).map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/cases/${c.id}`}>{c.title}</Link>
                        <div className="small muted mono">{c.reference_no}</div>
                      </td>
                      <td>
                        <Badge value={c.status} />
                      </td>
                      <td className="small">{fmtDate(c.opened_on)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div>
          <div className="card">
            <h2>Came in through</h2>
            {(inquiriesRes.data ?? []).length === 0 ? (
              <Empty>Added directly, not from an inquiry.</Empty>
            ) : (
              (inquiriesRes.data ?? []).map((i) => (
                <p key={i.id} className="small">
                  Inquiry ({label(i.practice_area ?? 'general')}) · {fmtDateTime(i.created_at)} · <Badge value={i.status} />
                </p>
              ))
            )}
          </div>

          {can(profile, SENIOR_ROLES) && (
            <div className="card">
              <h2>Danger zone</h2>
              <p className="small muted">Deleting a client does not delete matters, but they lose the client link. Logged in the audit trail.</p>
              <form action={deleteClientRecord.bind(null, client.id)}>
                <button type="submit" className="danger small-btn">
                  Delete client
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
