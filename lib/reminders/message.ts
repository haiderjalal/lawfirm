import { fmtDate, fmtDateTime } from '@/lib/format';
import type { DueReminder } from './types';

export interface ReminderEmail {
  subject: string;
  text: string;
}

/**
 * Builds the reminder email. It names the matter by reference only, not its title,
 * so confidential details stay inside the app.
 */
export function buildReminderEmail(reminder: DueReminder): ReminderEmail {
  const isHearing = reminder.kind === 'hearing';
  const what = isHearing ? 'Court hearing' : 'Deadline';
  const when = isHearing ? fmtDateTime(reminder.event_at) : fmtDate(reminder.event_on);
  const timing = reminder.days_before === 1 ? 'tomorrow' : `in ${reminder.days_before} days`;
  const matter = reminder.case_reference ?? 'Firm-wide deadline';
  const name = reminder.recipient_name || 'there';

  return {
    subject: `${what} ${timing}: ${matter}`,
    text: [
      `Hello ${name},`,
      '',
      `${what} ${timing}.`,
      '',
      `Matter: ${matter}`,
      `${isHearing ? 'Starts' : 'Due'}: ${when}`,
      '',
      'Log in to the Law Firm Platform for full details.',
    ].join('\n'),
  };
}
