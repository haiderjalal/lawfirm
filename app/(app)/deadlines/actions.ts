'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { DEADLINE_TYPES, type Role } from '@/lib/constants';
import { nz } from '@/lib/format';

const WRITE_ROLES: Role[] = ['admin', 'partner', 'lawyer'];

function back(kind: 'msg' | 'err', text: string): never {
  redirect(`/deadlines?${kind}=${encodeURIComponent(text)}`);
}

export async function createDeadline(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, WRITE_ROLES)) back('err', 'Your role cannot set deadlines.');

  const title = nz(formData.get('title'));
  const due = nz(formData.get('due_date'));
  if (!title || !due) back('err', 'Title and due date are required.');
  const type = String(formData.get('deadline_type'));
  const reminder = Math.min(60, Math.max(0, Number(formData.get('reminder_days') ?? 3) || 0));

  const { error } = await supabase.from('deadlines').insert({
    title,
    due_date: due,
    deadline_type: (DEADLINE_TYPES as readonly string[]).includes(type) ? type : 'filing',
    case_id: nz(formData.get('case_id')),
    responsible_lawyer_id: nz(formData.get('responsible_lawyer_id')) ?? profile.id,
    reminder_days: reminder,
    created_by: profile.id,
  });
  if (error) back('err', error.message);
  back('msg', 'Deadline added.');
}

/** Mark done. Records who completed it and when. */
export async function completeDeadline(deadlineId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, WRITE_ROLES)) back('err', 'Your role cannot complete deadlines.');
  const { data, error } = await supabase
    .from('deadlines')
    .update({ status: 'completed', completed_at: new Date().toISOString(), completed_by: profile.id })
    .eq('id', deadlineId)
    .eq('status', 'pending')
    .select('id');
  if (error) back('err', error.message);
  if (!data?.length) back('err', 'Deadline is already completed or not visible to you.');
  back('msg', 'Marked complete. A second lawyer must now verify it.');
}

/** Verification is a separate control: a different person from the one who completed it. */
export async function verifyDeadline(deadlineId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, WRITE_ROLES)) back('err', 'Your role cannot verify deadlines.');

  const { data: d } = await supabase.from('deadlines').select('status, completed_by, verified_at').eq('id', deadlineId).single();
  if (!d) back('err', 'Deadline not found.');
  if (d!.status !== 'completed') back('err', 'Only a completed deadline can be verified.');
  if (d!.completed_by === profile.id) back('err', 'The person who completed a deadline cannot verify it. Ask another lawyer.');

  const { data, error } = await supabase
    .from('deadlines')
    .update({ verified_by: profile.id, verified_at: new Date().toISOString() })
    .eq('id', deadlineId)
    .select('id');
  if (error) back('err', error.message);
  if (!data?.length) back('err', 'Not allowed to verify this deadline.');
  back('msg', 'Verified. Recorded with your name and the time.');
}

export async function deleteDeadline(deadlineId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, ['admin', 'partner'])) back('err', 'Only partners can delete deadlines.');
  const { error } = await supabase.from('deadlines').delete().eq('id', deadlineId);
  if (error) back('err', error.message);
  back('msg', 'Deadline deleted. The deletion is in the audit log.');
}
