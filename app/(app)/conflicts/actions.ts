'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { CONFLICT_ROLES, SENIOR_ROLES } from '@/lib/constants';
import { nz } from '@/lib/format';

function back(kind: 'msg' | 'err', text: string, q?: string): never {
  const qs = new URLSearchParams({ [kind]: text });
  if (q) qs.set('q', q);
  redirect(`/conflicts?${qs.toString()}`);
}

/** Screen one or more names against every client and every party in every matter. */
export async function runConflictCheck(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, CONFLICT_ROLES)) back('err', 'Your role cannot run conflict checks.');

  const query = nz(formData.get('query'));
  if (!query) back('err', 'Enter a name to check.');
  const caseId = nz(formData.get('case_id'));
  const notes = nz(formData.get('notes'));

  const { data, error } = await supabase.rpc('search_parties', { q: query });
  if (error) back('err', error.message);
  const results = (data ?? []) as Record<string, unknown>[];

  const { error: insErr } = await supabase.from('conflict_checks').insert({
    query_name: query,
    case_id: caseId,
    results,
    status: results.length ? 'potential_match' : 'no_match',
    notes,
    checked_by: profile.id,
  });
  if (insErr) back('err', insErr.message, query);
  back('msg', results.length ? `${results.length} possible match(es). Partner review required.` : 'No match found. Recorded.', query);
}

/** Partner clearance: mark a check cleared (no conflict) or conflict (decline or withdraw). */
export async function decideConflict(checkId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back('err', 'Only a partner or admin can clear a conflict.');
  const decision = formData.get('decision') === 'conflict' ? 'conflict' : 'cleared';
  const notes = nz(formData.get('notes'));
  const { data, error } = await supabase
    .from('conflict_checks')
    .update({ status: decision, notes: notes ?? undefined })
    .eq('id', checkId)
    .select('id');
  if (error) back('err', error.message);
  if (!data || data.length === 0) back('err', 'Conflict check not found.');
  back('msg', decision === 'cleared' ? 'Cleared. Recorded in the audit log.' : 'Marked as a conflict. Recorded in the audit log.');
}
