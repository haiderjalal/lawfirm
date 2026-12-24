import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { HEARING_STATUSES, type Role } from '@/lib/constants';
import { fmtDate, fmtDateTime, label } from '@/lib/format';
import { Badge, Flash, PageHeader } from '@/components/ui';
import { recordOutcome, toggleChecklistItem, addChecklistItem } from '../actions';

export const dynamic = 'force-dynamic';

const COURT_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'reception'];

export default async function HearingDetail({ params, searchParams }: { params: { id: string }; searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const { data: h } = await supabase
    .from('hearings')
    .select('*, cases(id, reference_no, title, court), profiles!hearings_lawyer_id_fkey(full_name)')
    .eq('id', params.id)
    .maybeSingle();
  if (!h) notFound();

  const canWrite = can(profile, COURT_ROLES);
  const checklist = (h.checklist ?? []) as { item: string; done: boolean }[];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <>
      <PageHeader
        title={`Hearing: ${h.cases?.title ?? ''}`}
        actions={
          <Link className="btn secondary" href="/hearings">
            Court diary
          </Link>
        }
      >
        <p>
          <Link href={`/cases/${h.cases?.id}`} className="mono">
            {h.cases?.reference_no}
          </Link>{' '}
          · {fmtDateTime(h.hearing_date)} · <Badge value={h.status} />
        </p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="split">
        <div>
          <div className="card">
            <h2>Hearing details</h2>
            <dl className="small" style={{ lineHeight: 1.9 }}>
              <div>
                <strong>Court:</strong> {h.cases?.court ?? '—'}
              </div>
              <div>
                <strong>Room / bench:</strong> {h.court_room ?? '—'}
              </div>
              <div>
                <strong>Location:</strong> {h.location ?? '—'}
              </div>
              <div>
                <strong>Responsible lawyer:</strong> {h.profiles?.full_name ?? '—'}
              </div>
              <div>
                <strong>Next hearing (if adjourned):</strong> {fmtDate(h.next_hearing_date)}
              </div>
            </dl>
          </div>

          <div className="card">
            <h2>Outcome</h2>
            {h.outcome && <p style={{ whiteSpace: 'pre-wrap' }}>{h.outcome}</p>}
            {canWrite ? (
              <form action={recordOutcome.bind(null, h.id)} className="stack">
                <div className="form-grid">
                  <label>
                    <span>Status</span>
                    <select name="status" defaultValue={h.status}>
                      {HEARING_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {label(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Next date (if adjourned)</span>
                    <input type="date" name="next_hearing_date" defaultValue={h.next_hearing_date ?? ''} />
                  </label>
                  <label className="full">
                    <span>What happened in court</span>
                    <textarea name="outcome" defaultValue={h.outcome ?? ''} />
                  </label>
                </div>
                <div>
                  <button type="submit">Save outcome</button>
                  <span className="small muted" style={{ marginLeft: 10 }}>
                    Adjourning with a next date adds that hearing to the diary automatically.
                  </span>
                </div>
              </form>
            ) : null}
          </div>
        </div>

        <div>
          <div className="card">
            <h2>
              Preparation checklist{' '}
              <span className="muted small">
                ({doneCount}/{checklist.length})
              </span>
            </h2>
            <ul className="checklist">
              {checklist.map((c, i) => (
                <li key={i} className={c.done ? 'done' : ''}>
                  {canWrite ? (
                    <form action={toggleChecklistItem.bind(null, h.id, i)} className="inline">
                      <button type="submit" className="secondary small-btn" aria-label={c.done ? 'Untick' : 'Tick'}>
                        {c.done ? '✓' : '○'}
                      </button>
                    </form>
                  ) : (
                    <span>{c.done ? '✓' : '○'}</span>
                  )}{' '}
                  <span>{c.item}</span>
                </li>
              ))}
            </ul>
            {canWrite && (
              <form action={addChecklistItem.bind(null, h.id)} className="stack" style={{ marginTop: 12 }}>
                <input name="item" placeholder="Add a checklist step" />
                <button type="submit" className="secondary small-btn">
                  Add step
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
