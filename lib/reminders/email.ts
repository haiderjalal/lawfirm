import { requireEnv } from '@/lib/env';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const SEND_TIMEOUT_MS = 10_000;

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

/** Sends one plain-text email through Resend. Throws on failure; the caller decides what to log. */
export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const response = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${requireEnv('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: requireEnv('REMINDER_FROM_EMAIL'),
      to: [email.to],
      subject: email.subject,
      text: email.text,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Email provider responded with status ${response.status}`);
  }
}
