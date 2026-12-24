import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { DRAFT_ROLES, SENIOR_ROLES } from '@/lib/constants';
import { fmtDateTime } from '@/lib/format';
import { Badge, Flash, PageHeader } from '@/components/ui';
import { saveDraft, submitForReview, approveDraft, returnToDraft } from '../actions';

export const dynamic = 'force-dynamic';

export default async function DraftPage({ params, searchParams }: { params: { id: string }; searchParams: { msg?: string; err?: string } }) {
  const { supabase, profile } = await getSessionProfile();
  const { data: d } = await supabase
    .from('drafts')
    .select('*, cases(id, reference_no, title), creator:profiles!drafts_created_by_fkey(full_name), approver:profiles!drafts_approved_by_fkey(full_name)')
    .eq('id', params.id)
    .maybeSingle();
  if (!d) notFound();

  const editable = can(profile, DRAFT_ROLES) && d.status !== 'approved';
  const rtl = d.language === 'ur';

  return (
    <>
      <PageHeader
        title={d.title}
        actions={
          <>
            <Link className="btn secondary" href={`/cases/${d.cases?.id}`}>
              Back to case
            </Link>
            {d.status === 'approved' && (
              <>
                <a className="btn secondary" href={`/api/drafts/${d.id}/export`}>
                  Download Word (.doc)
                </a>
                <Link className="btn secondary" href={`/drafts/${d.id}/print`}>
                  Print / save as PDF
                </Link>
              </>
            )}
          </>
        }
      >
        <p>
          <Link href={`/cases/${d.cases?.id}`} className="mono">
            {d.cases?.reference_no}
          </Link>{' '}
          · <Badge value={d.status} /> · {d.language === 'ur' ? 'Urdu' : 'English'} · created {fmtDateTime(d.created_at)} by {d.creator?.full_name ?? '—'}
        </p>
      </PageHeader>
      <Flash msg={searchParams.msg} err={searchParams.err} />

      <div className="card">
        <h2>Workflow</h2>
        <p className="small muted" style={{ marginTop: 0 }}>
          Draft → submitted for review → approved by a partner → exported. Check every fact against the case file before submitting. The template engine only fills what the case record holds; anything missing stays as a visible [placeholder?].
        </p>
        <div className="actions">
          {can(profile, DRAFT_ROLES) && d.status === 'draft' && (
            <form action={submitForReview.bind(null, d.id)}>
              <button type="submit">Submit for partner review</button>
            </form>
          )}
          {can(profile, SENIOR_ROLES) && d.status === 'pending_review' && (
            <form action={approveDraft.bind(null, d.id)}>
              <button type="submit">Approve</button>
            </form>
          )}
          {can(profile, SENIOR_ROLES) && d.status !== 'draft' && (
            <form action={returnToDraft.bind(null, d.id)}>
              <button type="submit" className="secondary">
                Return to draft
              </button>
            </form>
          )}
        </div>
        {d.status === 'approved' && (
          <p className="small" style={{ marginBottom: 0 }}>
            Approved by {d.approver?.full_name ?? '—'} on {fmtDateTime(d.approved_at)}.
          </p>
        )}
      </div>

      <div className="card">
        <h2>Document</h2>
        {editable ? (
          <form action={saveDraft.bind(null, d.id)} className="stack">
            <label>
              <span>Title</span>
              <input name="title" defaultValue={d.title} />
            </label>
            <label>
              <span>Body (edit freely; unfilled placeholders appear as [name?])</span>
              <textarea name="body" className="big" defaultValue={d.body} dir={rtl ? 'rtl' : 'ltr'} />
            </label>
            <div>
              <button type="submit" className="secondary">
                Save draft
              </button>
            </div>
          </form>
        ) : (
          <div className="doc-body" dir={rtl ? 'rtl' : 'ltr'} lang={rtl ? 'ur' : 'en'}>
            {d.body}
          </div>
        )}
      </div>
    </>
  );
}
