/** Hearings and deadlines both get reminders. */
export type ReminderKind = 'hearing' | 'deadline';

/** One row from the `due_reminders` database function. */
export interface DueReminder {
  kind: ReminderKind;
  item_id: string;
  days_before: number;
  recipient_email: string;
  recipient_name: string;
  case_reference: string | null;
  /** Hearing start time (hearings only). */
  event_at: string | null;
  /** Due date (deadlines only), as YYYY-MM-DD. */
  event_on: string | null;
}

export interface ReminderRunResult {
  checked: number;
  sent: number;
  failed: number;
}
