import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, INQUIRY_SOURCES, INQUIRY_STATUSES } from '@/lib/constants';
import { fmtDateTime, label, todayISO } from '@/lib/format';
import { Badge, Empty, Flash, PageHeader } from '@/components/ui';
import { logInquiry, setInquiryStatus, bookConsultation, convertInquiry } from './actions';

export const dynamic = 'force-dynamic';

export default async function InquiriesPage({ searchParams }: { searchParams: { status?: string; msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const intake = can(profile, [...CASE_WRITE_ROLES, 'reception']);
  const statusFilter = (INQUIRY_STATUSES as readonly string[]).includes(searchParams.status ?? '') ? searchParams.status! : null;

  let query = supabase
    .from('inquiries')
    .select('id, name, phone, email, practice_area, message, source, status, consultation_at, created_at, converted_client_id')
    .order('created_at', { ascending: false })
    .limit(200);
  if (statusFilter) query = query.eq('status', statusFilter);
  const { data: inquiries } = await query;

  return (
    <>
      <PageHeader title="Inquiries & consultations">
        <p>Front-desk intake from the website, WhatsApp, phone and walk-ins. Book consultations and convert to clients.</p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      {intake && (
        <details className="card">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>+ Log a new inquiry</summary>
          <form action={logInquiry} className="stack" style={{ marginTop: 14 }}>
            <div className="form-grid">
              <label>
                <span>Name *</span>
                <input name="name" required />
              </label>
              <label>
                <span>Phone / WhatsApp</span>
                <input name="phone" />
              </label>
              <label>
                <span>Email</span>
                <input name="email" type="email" />
              </label>
              <label>
                <span>Source</span>
                <select name="source" defaultValue="website">
                  {INQUIRY_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Practice area</span>
                <input name="practice_area" placeholder="e.g. Family, Property" />
              </label>
              <label className="full">
                <span>What they need</span>
                <textarea name="message" />
              </label>
            </div>
            <div>
              <button type="submit">Log inquiry</button>
            </div>
          </form>
        </details>
      )}

      <div className="actions" style={{ margin: '14px 0' }}>
        <a className={`btn ${!statusFilter ? '' : 'secondary'}`} href="/inquiries">
          All
        </a>
        {INQUIRY_STATUSES.map((s) => (
          <a key={s} className={`btn ${statusFilter === s ? '' : 'secondary'}`} href={`/inquiries?status=${s}`}>
            {label(s)}
          </a>
        ))}
      </div>

      {(inquiries ?? []).length === 0 ? (
        <div className="card">
          <Empty>No inquiries in this view.</Empty>
        </div>
      ) : (
        (inquiries as any[]).map((i) => (
          <div className="card" key={i.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <strong>{i.name}</strong> &nbsp;
                <Badge value={i.status} />
                <div className="small muted">
                  {label(i.source)} · {i.practice_area ?? 'General'} · {i.phone ?? ''} {i.email ?? ''} · logged {fmtDateTime(i.created_at)}
                </div>
                {i.message && <p style={{ margin: '8px 0 0' }}>{i.message}</p>}
                {i.consultation_at && <p className="small" style={{ margin: '6px 0 0' }}>Consultation: {fmtDateTime(i.consultation_at)}</p>}
              </div>
              {intake && (
                <div style={{ display: 'grid', gap: 8, minWidth: 260 }}>
                  {!i.converted_client_id && (
                    <form action={bookConsultation.bind(null, i.id)} className="form-grid" style={{ gridTemplateColumns: '1fr auto' }}>
                      <input type="datetime-local" name="consultation_at" min={todayISO() + 'T00:00'} required />
                      <button type="submit" className="secondary small-btn">
                        Book
                      </button>
                    </form>
                  )}
                  {!i.converted_client_id && (
                    <form action={setInquiryStatus.bind(null, i.id)} className="form-grid" style={{ gridTemplateColumns: '1fr auto' }}>
                      <select name="status" defaultValue={i.status}>
                        {INQUIRY_STATUSES.filter((s) => s !== 'converted').map((s) => (
                          <option key={s} value={s}>
                            {label(s)}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className="secondary small-btn">
                        Update
                      </button>
                    </form>
                  )}
                  {i.converted_client_id ? (
                    <a href={`/clients/${i.converted_client_id}`}>View client record</a>
                  ) : (
                    <form action={convertInquiry.bind(null, i.id)}>
                      <button type="submit" className="small-btn">
                        Convert to client
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </>
  );
}
