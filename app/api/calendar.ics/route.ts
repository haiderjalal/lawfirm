import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** ICS feed for calendar apps. Authenticated by the per-user token in the URL, not a session cookie. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') ?? '';
  if (!/^[a-f0-9]{64}$/.test(token)) return new NextResponse('Invalid link', { status: 404 });

  // Anonymous client: the calendar_feed() function is SECURITY DEFINER and checks the token itself.
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await supabase.rpc('calendar_feed', { p_token: token });
  if (error) return new NextResponse('Calendar unavailable', { status: 500 });

  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const dateOnly = (iso: string) => iso.slice(0, 10).replace(/-/g, '');
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const now = stamp(new Date());

  const events = ((data ?? []) as any[]).map((row) => {
    const lines = ['BEGIN:VEVENT', `UID:${row.kind}-${row.item_id}@law-firm-platform`, `DTSTAMP:${now}`];
    if (row.all_day) {
      const start = new Date(row.starts_at);
      const end = new Date(start.getTime() + 86400000);
      lines.push(`DTSTART;VALUE=DATE:${dateOnly(row.starts_at)}`, `DTEND;VALUE=DATE:${dateOnly(end.toISOString())}`);
    } else {
      const start = new Date(row.starts_at);
      lines.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 3600000))}`);
    }
    lines.push(`SUMMARY:${esc(row.kind === 'hearing' ? `Hearing: ${row.title}` : `Deadline: ${row.title}`)}`);
    if (row.location) lines.push(`LOCATION:${esc(row.location)}`);
    lines.push('END:VEVENT');
    return lines.join('\r\n');
  });

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Law Firm Platform//Court diary//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Court diary and deadlines',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  return new NextResponse(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="court-diary.ics"',
      'Cache-Control': 'no-store',
    },
  });
}
