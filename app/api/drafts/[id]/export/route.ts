import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { escapeHtml } from '@/lib/template';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';

/** Word-compatible export (.doc, HTML that Microsoft Word opens). Approved drafts only. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse('Sign in required', { status: 401 });

  const { data: d } = await supabase
    .from('drafts')
    .select('id, case_id, title, body, language, status, approved_at, cases(reference_no)')
    .eq('id', params.id)
    .maybeSingle();
  if (!d) return new NextResponse('Not found', { status: 404 });
  if (d.status !== 'approved') return new NextResponse('Only approved drafts can be exported.', { status: 403 });

  const rtl = d.language === 'ur';
  const caseRef = (d.cases as unknown as { reference_no: string } | null)?.reference_no ?? '';
  const paragraphs = String(d.body)
    .split('\n')
    .map((line: string) => `<p style="margin:0 0 6pt 0">${line.trim() ? escapeHtml(line) : '&nbsp;'}</p>`)
    .join('\n');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(d.title)}</title>
<style>body { font-family: ${rtl ? "'Jameel Noori Nastaleeq','Noto Nastaliq Urdu','Arial'" : 'Arial'}; font-size: 12pt; line-height: 1.5; }</style>
</head>
<body dir="${rtl ? 'rtl' : 'ltr'}" lang="${rtl ? 'ur-PK' : 'en-GB'}">
<p style="text-align:center"><b>${escapeHtml(d.title)}</b></p>
${paragraphs}
<p style="margin-top:24pt;font-size:9pt;color:#555">Case ${escapeHtml(caseRef)} · Approved ${escapeHtml(fmtDate(d.approved_at))}</p>
</body></html>`;

  // Keep an audit trail of exports on the case timeline.
  await supabase.from('case_events').insert({
    case_id: d.case_id,
    event_type: 'draft_exported',
    description: `Draft exported to Word: ${d.title}`,
    actor_id: user.id,
  });

  const safeName = d.title.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || 'draft';
  return new NextResponse(html, {
    headers: {
      'Content-Type': 'application/msword; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeName}.doc"`,
      'Cache-Control': 'no-store',
    },
  });
}
