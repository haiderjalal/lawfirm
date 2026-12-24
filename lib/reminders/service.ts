import { requireEnv } from '@/lib/env';
import { createAnonClient } from '@/lib/supabase/anon';
import { sendEmail } from './email';
import { buildReminderEmail } from './message';
import type { DueReminder, ReminderRunResult } from './types';

/**
 * Sends every reminder due today (7, 3 and 1 days before), then records each one as sent.
 * Reminders are sent one at a time. A failure on one item is logged and the rest still go out.
 */
export async function runReminderJob(today: string, timeZone: string): Promise<ReminderRunResult> {
  const secret = requireEnv('CRON_SECRET');
  const supabase = createAnonClient();

  const { data, error } = await supabase.rpc('due_reminders', { p_secret: secret, p_today: today, p_tz: timeZone });
  if (error) throw new Error(`Could not load due reminders: ${error.message}`);

  const due = (data ?? []) as DueReminder[];
  let sent = 0;
  let failed = 0;

  for (const reminder of due) {
    try {
      await sendEmail({ to: reminder.recipient_email, ...buildReminderEmail(reminder) });
      const { error: markError } = await supabase.rpc('mark_reminder_sent', {
        p_secret: secret,
        p_kind: reminder.kind,
        p_item_id: reminder.item_id,
        p_days: reminder.days_before,
        p_email: reminder.recipient_email,
      });
      if (markError) throw new Error(`Could not record reminder: ${markError.message}`);
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error(
        JSON.stringify({
          event: 'reminder_failed',
          kind: reminder.kind,
          item_id: reminder.item_id,
          days_before: reminder.days_before,
          reason: err instanceof Error ? err.message : 'unknown error',
        }),
      );
    }
  }

  console.info(JSON.stringify({ event: 'reminder_run_complete', checked: due.length, sent, failed }));
  return { checked: due.length, sent, failed };
}
