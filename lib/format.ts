/** Date helpers. Dates are displayed in the firm's time zone (default Asia/Karachi). */
export const FIRM_TZ = process.env.FIRM_TIMEZONE || 'Asia/Karachi';

export function fmtDate(value: string | Date | null | undefined) {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value.length === 10 ? value + 'T00:00:00Z' : value) : value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: value && typeof value === 'string' && value.length === 10 ? 'UTC' : FIRM_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function fmtDateTime(value: string | Date | null | undefined) {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: FIRM_TZ,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** Today's date as YYYY-MM-DD in the firm's time zone. */
export function todayISO(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: FIRM_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function label(value: string | null | undefined) {
  if (!value) return '—';
  return value.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

/** Convert a "YYYY-MM-DDTHH:mm" value from a form (firm local time) to an ISO UTC string.
 *  Offset defaults to +05:00 (Asia/Karachi has no DST). Set FIRM_UTC_OFFSET for other zones. */
export function localToIso(value: string) {
  const offset = process.env.FIRM_UTC_OFFSET || '+05:00';
  return new Date(`${value}:00${offset}`).toISOString();
}

/** Turn a form value into a Postgres-friendly nullable string. */
export function nz(value: FormDataEntryValue | null): string | null {
  const s = typeof value === 'string' ? value.trim() : '';
  return s === '' ? null : s;
}
