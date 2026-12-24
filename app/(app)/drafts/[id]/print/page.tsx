import { notFound } from 'next/navigation';
import { getSessionProfile } from '@/lib/auth';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Clean print layout. Use the browser's Print > Save as PDF. Only approved drafts are printable. */
export default async function PrintDraft({ params }: { params: { id: string } }) {
  const { supabase } = await getSessionProfile();
  const { data: d } = await supabase
    .from('drafts')
    .select('title, body, language, status, approved_at, cases(reference_no)')
    .eq('id', params.id)
    .maybeSingle();
  if (!d || d.status !== 'approved') notFound();
  const rtl = d.language === 'ur';

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <p className="no-print small muted">Use your browser's print dialog and choose “Save as PDF”. Printing is hidden from this toolbar.</p>
      <div className="doc-body" dir={rtl ? 'rtl' : 'ltr'} lang={rtl ? 'ur' : 'en'}>
        <div style={{ textAlign: 'center', fontWeight: 700, marginBottom: 16 }}>{d.title}</div>
        {d.body}
        <div style={{ marginTop: 40, fontSize: '.8rem', color: '#5d6b7a' }}>
          Case {(d.cases as unknown as { reference_no: string } | null)?.reference_no} · Approved {fmtDate(d.approved_at)}
        </div>
      </div>
    </div>
  );
}
