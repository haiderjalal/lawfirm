/** Renders {{placeholders}} in a firm template from a key/value map.
 *  Values are inserted as plain text; unknown placeholders are left visible so
 *  the lawyer can see what still needs filling in. */
export function renderTemplate(body: string, vars: Record<string, string | null | undefined>): string {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key: string) => {
    const value = vars[key.toLowerCase()];
    return value === undefined || value === null || value === '' ? `[${key}?]` : value;
  });
}

export const PLACEHOLDERS: { key: string; help: string }[] = [
  { key: 'case_reference', help: 'Case reference, e.g. CASE-2026-0001' },
  { key: 'case_title', help: 'Case title' },
  { key: 'court', help: 'Court' },
  { key: 'jurisdiction', help: 'Jurisdiction' },
  { key: 'client_name', help: 'Client name' },
  { key: 'lead_lawyer', help: 'Lead lawyer name' },
  { key: 'opened_on', help: 'Date the case was opened' },
  { key: 'next_hearing', help: 'Next scheduled hearing date' },
  { key: 'today', help: "Today's date" },
];

/** Escape text for safe HTML output (used by the export route). */
export function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
