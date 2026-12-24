import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, SENIOR_ROLES, PARTY_ROLES, CASE_STATUSES, PRIORITIES, DRAFT_ROLES, type Role } from '@/lib/constants';
import { fmtDate, fmtDateTime, label } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';
import { updateCase, addNote, addParty, removeParty, assignMember, removeMember, uploadDocument, deleteDocument } from '../actions';
import { createDraft } from '@/app/(app)/drafts/actions';

export const dynamic = 'force-dynamic';

const DOC_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'researcher'];

export default async function CaseDetailPage({ params, searchParams }: { params: { id: string }; searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const canEdit = can(profile, CASE_WRITE_ROLES);

  const { data: c } = await supabase
    .from('cases')
    .select('*, clients(id, name), profiles!cases_lead_lawyer_id_fkey(id, full_name)')
    .eq('id', params.id)
    .maybeSingle();
  if (!c) notFound();

  const [partiesRes, membersRes, eventsRes, hearingsRes, deadlinesRes, docsRes, draftsRes, templatesRes, staffRes] = await Promise.all([
    supabase.from('case_parties').select('id, name, party_role, entity_type').eq('case_id', c.id).order('created_at'),
    supabase.from('case_members').select('user_id, profiles(id, full_name, role)').eq('case_id', c.id),
    supabase.from('case_events').select('id, event_type, description, created_at, profiles(full_name)').eq('case_id', c.id).order('created_at', { ascending: false }).limit(60),
    supabase.from('hearings').select('id, hearing_date, court_room, status, outcome').eq('case_id', c.id).order('hearing_date', { ascending: false }),
    supabase.from('deadlines').select('id, title, due_date, status, verified_at').eq('case_id', c.id).order('due_date'),
    supabase.from('documents').select('id, title, file_name, version, parent_id, size_bytes, tags, created_at, profiles(full_name)').eq('case_id', c.id).order('created_at', { ascending: false }),
    supabase.from('drafts').select('id, title, status, language, created_at').eq('case_id', c.id).order('created_at', { ascending: false }),
    can(profile, DRAFT_ROLES) ? supabase.from('document_templates').select('id, name, language').order('name') : Promise.resolve({ data: [] as any[] }),
    canEdit ? supabase.from('profiles').select('id, full_name, role').in('role', ['lawyer', 'researcher', 'partner', 'admin']).order('full_name') : Promise.resolve({ data: [] as any[] }),
  ]);

  const parties = partiesRes.data ?? [];
  const members = (membersRes.data ?? []) as any[];
  const events = (eventsRes.data ?? []) as any[];
  const hearings = hearingsRes.data ?? [];
  const deadlines = deadlinesRes.data ?? [];
  const docs = (docsRes.data ?? []) as any[];
  const drafts = draftsRes.data ?? [];
  const templates = (templatesRes as { data: any[] | null }).data ?? [];
  const staff = (staffRes as { data: any[] | null }).data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const senior = can(profile, SENIOR_ROLES);

  const updateThisCase = updateCase.bind(null, c.id);

  return (
    <>
      <PageHeader
        title={c.title}
        actions={
          <>
            <Link className="btn secondary" href="/cases">
              All cases
            </Link>
            <Link className="btn secondary" href={`/deadlines?case=${c.id}`}>
              + Deadline
            </Link>
            <Link className="btn secondary" href={`/hearings?case=${c.id}`}>
              + Hearing
            </Link>
          </>
        }
      >
        <p>
          <span className="mono">{c.reference_no}</span> &nbsp;
          <Badge value={c.status} /> &nbsp;
          <Badge value={c.priority} /> &nbsp;
          {c.is_confidential && <Badge value="conflict" text="Confidential" />}
        </p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="split">
        <div>
          {/* Matter details & status */}
          <div className="card">
            <h2>Matter details</h2>
            {canEdit ? (
              <form action={updateThisCase} className="stack">
                <div className="form-grid">
                  <label className="full">
                    <span>Title</span>
                    <input name="title" defaultValue={c.title} required />
                  </label>
                  <label>
                    <span>Status</span>
                    <select name="status" defaultValue={c.status}>
                      {CASE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {label(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Priority</span>
                    <select name="priority" defaultValue={c.priority}>
                      {PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {label(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Lead lawyer</span>
                    <select name="lead_lawyer_id" defaultValue={c.lead_lawyer_id ?? ''}>
                      <option value="">— unassigned —</option>
                      {staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name || s.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Practice area</span>
                    <input name="practice_area" defaultValue={c.practice_area ?? ''} />
                  </label>
                  <label>
                    <span>Court</span>
                    <input name="court" defaultValue={c.court ?? ''} />
                  </label>
                  <label>
                    <span>Jurisdiction</span>
                    <input name="jurisdiction" defaultValue={c.jurisdiction ?? ''} />
                  </label>
                  <label>
                    <span>Branch</span>
                    <input name="branch" defaultValue={c.branch ?? ''} />
                  </label>
                  <label className="full">
                    <span>Summary</span>
                    <textarea name="description" defaultValue={c.description ?? ''} />
                  </label>
                  <label className="check full">
                    <input type="checkbox" name="is_confidential" defaultChecked={c.is_confidential} /> Confidential
                  </label>
                </div>
                <div>
                  <button type="submit">Save changes</button>
                  <span className="small muted" style={{ marginLeft: 10 }}>
                    Closing sets the closed date. Reopening clears it. Both are recorded on the timeline.
                  </span>
                </div>
              </form>
            ) : (
              <dl className="small">
                <p>Court: {c.court ?? '—'} · Jurisdiction: {c.jurisdiction ?? '—'}</p>
                <p>Lead lawyer: {c.profiles?.full_name ?? '—'} · Opened {fmtDate(c.opened_on)}</p>
                {c.description && <p>{c.description}</p>}
              </dl>
            )}
          </div>

          {/* Documents */}
          <div className="card">
            <h2>Documents & versions</h2>
            {docs.length === 0 ? (
              <Empty>No documents uploaded yet.</Empty>
            ) : (
              <div className="table-wrap" style={{ marginBottom: 12 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Version</th>
                      <th>Tags</th>
                      <th>Uploaded</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {docs.map((d) => (
                      <tr key={d.id}>
                        <td>
                          {d.title}
                          <div className="small muted">{d.file_name} · {Math.round((d.size_bytes ?? 0) / 1024)} KB · {d.profiles?.full_name ?? ''}</div>
                        </td>
                        <td>v{d.version}</td>
                        <td className="small">{(d.tags ?? []).join(', ') || '—'}</td>
                        <td className="small">{fmtDateTime(d.created_at)}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <a className="btn secondary small-btn" href={`/api/documents/${d.id}`}>
                            Download
                          </a>
                          {senior && (
                            <form action={deleteDocument.bind(null, c.id, d.id)} className="inline" style={{ marginLeft: 6 }}>
                              <button type="submit" className="danger small-btn">
                                Delete
                              </button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {can(profile, DOC_ROLES) && (
              <form action={uploadDocument.bind(null, c.id)} className="stack" encType="multipart/form-data">
                <div className="form-grid">
                  <label>
                    <span>File (PDF, Word, scan) *</span>
                    <input type="file" name="file" required accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.tif,.tiff,.txt" />
                  </label>
                  <label>
                    <span>Title (optional)</span>
                    <input name="title" placeholder="e.g. Plaint, Vakalatnama, Exhibit P-1" />
                  </label>
                  <label>
                    <span>Tags (comma separated)</span>
                    <input name="tags" placeholder="pleadings, exhibit" />
                  </label>
                  <label>
                    <span>Upload as new version of</span>
                    <select name="parent_id" defaultValue="">
                      <option value="">— new document —</option>
                      {docs
                        .filter((d) => !d.parent_id)
                        .map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.title}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
                <div>
                  <button type="submit" className="secondary">
                    Upload
                  </button>
                  <span className="small muted" style={{ marginLeft: 10 }}>Private storage. Links expire after 5 minutes. Max 25 MB.</span>
                </div>
              </form>
            )}
          </div>

          {/* Drafts */}
          <div className="card">
            <h2>Drafts & approvals</h2>
            {drafts.length === 0 ? (
              <Empty>No drafts yet.</Empty>
            ) : (
              <table style={{ marginBottom: 12 }}>
                <tbody>
                  {drafts.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <Link href={`/drafts/${d.id}`}>{d.title}</Link>
                        <span className="small muted"> · {d.language === 'ur' ? 'Urdu' : 'English'}</span>
                      </td>
                      <td>
                        <Badge value={d.status} />
                      </td>
                      <td className="small">{fmtDate(d.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {can(profile, DRAFT_ROLES) && (
              <form action={createDraft.bind(null, c.id)} className="form-grid">
                <label>
                  <span>Template</span>
                  <select name="template_id" required defaultValue="">
                    <option value="" disabled>
                      Choose a template
                    </option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.language === 'ur' ? 'Urdu' : 'English'})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Draft title (optional)</span>
                  <input name="title" />
                </label>
                <div style={{ alignSelf: 'end' }}>
                  <button type="submit" className="secondary">
                    Generate draft from case data
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Hearings & deadlines summary */}
          <div className="split" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="card">
              <h2>Hearings</h2>
              {hearings.length === 0 ? (
                <Empty>No hearings recorded.</Empty>
              ) : (
                <table>
                  <tbody>
                    {hearings.map((h) => (
                      <tr key={h.id}>
                        <td>
                          <Link href={`/hearings/${h.id}`}>{fmtDateTime(h.hearing_date)}</Link>
                          <div className="small muted">{h.court_room ?? ''}</div>
                        </td>
                        <td>
                          <Badge value={h.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="card">
              <h2>Deadlines</h2>
              {deadlines.length === 0 ? (
                <Empty>No deadlines set.</Empty>
              ) : (
                <table>
                  <tbody>
                    {deadlines.map((d) => {
                      const overdue = d.status === 'pending' && d.due_date < today;
                      return (
                        <tr key={d.id}>
                          <td>
                            {d.title}
                            <div className="small muted">Due {fmtDate(d.due_date)}</div>
                          </td>
                          <td>{overdue ? <Badge value="overdue" /> : <Badge value={d.status} text={d.status === 'completed' ? (d.verified_at ? 'Verified' : 'Awaiting verification') : 'Pending'} />}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        <div>
          {/* Parties */}
          <div className="card">
            <h2>Parties</h2>
            {parties.length === 0 ? (
              <Empty>No parties recorded.</Empty>
            ) : (
              <table style={{ marginBottom: 10 }}>
                <tbody>
                  {parties.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        <div className="small muted">{label(p.party_role)} · {label(p.entity_type)}</div>
                      </td>
                      {canEdit && (
                        <td style={{ textAlign: 'right' }}>
                          <form action={removeParty.bind(null, c.id, p.id)}>
                            <button type="submit" className="secondary small-btn">
                              Remove
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {canEdit && (
              <form action={addParty.bind(null, c.id)} className="stack">
                <input name="name" placeholder="Party name" required />
                <div className="form-grid">
                  <select name="party_role" defaultValue="other">
                    {PARTY_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {label(r)}
                      </option>
                    ))}
                  </select>
                  <select name="entity_type" defaultValue="individual">
                    <option value="individual">Individual</option>
                    <option value="corporate">Corporate</option>
                  </select>
                </div>
                <button type="submit" className="secondary">
                  Add party
                </button>
              </form>
            )}
          </div>

          {/* Team access */}
          <div className="card">
            <h2>Team with access</h2>
            <p className="small muted" style={{ marginTop: 0 }}>
              Lead lawyer: {c.profiles?.full_name ?? 'Unassigned'}. Partners and admins see all matters.
            </p>
            {members.length === 0 ? (
              <Empty>No additional team members.</Empty>
            ) : (
              <table style={{ marginBottom: 10 }}>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.user_id}>
                      <td>
                        {m.profiles?.full_name}
                        <div className="small muted">{label(m.profiles?.role)}</div>
                      </td>
                      {senior && (
                        <td style={{ textAlign: 'right' }}>
                          <form action={removeMember.bind(null, c.id, m.user_id)}>
                            <button type="submit" className="secondary small-btn">
                              Remove
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {senior && (
              <form action={assignMember.bind(null, c.id)} className="stack">
                <select name="user_id" required defaultValue="">
                  <option value="" disabled>
                    Add a team member
                  </option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name || s.id} ({label(s.role)})
                    </option>
                  ))}
                </select>
                <button type="submit" className="secondary">
                  Give access
                </button>
              </form>
            )}
          </div>

          {/* Timeline */}
          <div className="card">
            <h2>Timeline</h2>
            {canEdit && (
              <form action={addNote.bind(null, c.id)} className="stack" style={{ marginBottom: 14 }}>
                <textarea name="note" placeholder="Add a note to the timeline" />
                <button type="submit" className="secondary">
                  Add note
                </button>
              </form>
            )}
            {events.length === 0 ? (
              <Empty>No activity yet.</Empty>
            ) : (
              <ul className="timeline">
                {events.map((e) => (
                  <li key={e.id}>
                    <div>{e.description}</div>
                    <div className="when">
                      {fmtDateTime(e.created_at)} · {e.profiles?.full_name ?? 'System'}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
