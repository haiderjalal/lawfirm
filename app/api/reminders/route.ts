import { NextResponse, type NextRequest } from 'next/server';
import { FIRM_TZ, todayISO } from '@/lib/format';
import { runReminderJob } from '@/lib/reminders/service';

export const dynamic = 'force-dynamic';

/**
 * Daily job, called by Vercel Cron (see vercel.json). Emails reminders 7, 3 and 1 days before
 * hearings and deadlines. Vercel sends `Authorization: Bearer <CRON_SECRET>`; anything else gets 401.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const expected = process.env.CRON_SECRET;
  if (!expected || request.headers.get('authorization') !== `Bearer ${expected}`) {
    return NextResponse.json({ success: false, message: 'Unauthorised.' }, { status: 401 });
  }

  try {
    const result = await runReminderJob(todayISO(), FIRM_TZ);
    return NextResponse.json({ success: true, message: 'Reminder run complete.', data: result });
  } catch (error) {
    console.error(
      JSON.stringify({ event: 'reminder_job_failed', reason: error instanceof Error ? error.message : 'unknown error' }),
    );
    return NextResponse.json({ success: false, message: 'Reminder job could not run.' }, { status: 500 });
  }
}
