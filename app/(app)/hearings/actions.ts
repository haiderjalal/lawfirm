'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { HEARING_CHECKLIST_DEFAULT, HEARING_STATUSES, type Role } from '@/lib/constants';
import { nz, localToIso } from '@/lib/format';

const COURT_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'reception'];

function back(path: string, kind: 'msg' | 'err', text: string): never {
  redirect(`${path}?${kind}=${encodeURIComponent(text)}`);
}

export async function createHearing(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, COURT_ROLES)) back('/hearings', 'err', 'Your role cannot schedule hearings.');

  const caseId = nz(formData.get('case_id'));
  const when = nz(formData.get('hearing_date'));
  if (!caseId || !when) back('/hearings', 'err', 'Choose a case and a date and time.');

  const { data, error } = await supabase
    .from('hearings')
    .insert({
      case_id: caseId,
      hearing_date: localToIso(when!),
      court_room: nz(formData.get('court_room')),
      location: nz(formData.get('location')),
      lawyer_id: nz(formData.get('lawyer_id')) ?? profile.id,
      checklist: HEARING_CHECKLIST_DEFAULT.map((item) => ({ item, done: false })),
      created_by: profile.id,
    })
    .select('id')
    .single();
  if (error || !data) back('/hearings', 'err', error?.message ?? 'Could not schedule the hearing.');
  redirect(`/hearings/${data!.id}?msg=${encodeURIComponent('Hearing scheduled. Preparation checklist added.')}`);
}

/** Record what happened in court: status, outcome and any adjournment date. */
export async function recordOutcome(hearingId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, COURT_ROLES)) back(`/hearings/${hearingId}`, 'err', 'Your role cannot record outcomes.');
  const status = String(formData.get('status'));
  if (!(HEARING_STATUSES as readonly string[]).includes(status)) back(`/hearings/${hearingId}`, 'err', 'Invalid status.');

  const nextDate = nz(formData.get('next_hearing_date'));
  const { error } = await supabase
    .from('hearings')
    .update({
      status,
      outcome: nz(formData.get('outcome')),
      next_hearing_date: nextDate,
    })
    .eq('id', hearingId);
  if (error) back(`/hearings/${hearingId}`, 'err', error.message);

  // An adjournment usually means a new hearing: schedule it so it is not lost.
  if (status === 'adjourned' && nextDate) {
    const { data: h } = await supabase.from('hearings').select('case_id, court_room, location, lawyer_id').eq('id', hearingId).single();
    if (h) {
      await supabase.from('hearings').insert({
        case_id: h.case_id,
        hearing_date: localToIso(`${nextDate}T09:00`),
        court_room: h.court_room,
        location: h.location,
        lawyer_id: h.lawyer_id,
        checklist: HEARING_CHECKLIST_DEFAULT.map((item) => ({ item, done: false })),
        created_by: profile.id,
      });
    }
  }
  back(`/hearings/${hearingId}`, 'msg', status === 'adjourned' && nextDate ? 'Outcome saved. Next hearing added to the diary.' : 'Outcome saved.');
}

/** Tick or untick one preparation step. */
export async function toggleChecklistItem(hearingId: string, index: number) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, COURT_ROLES)) back(`/hearings/${hearingId}`, 'err', 'Your role cannot update the checklist.');
  const { data: h } = await supabase.from('hearings').select('checklist').eq('id', hearingId).single();
  if (!h) back(`/hearings/${hearingId}`, 'err', 'Hearing not found.');
  const list = ((h!.checklist ?? []) as { item: string; done: boolean }[]).map((x, i) => (i === index ? { ...x, done: !x.done } : x));
  const { error } = await supabase.from('hearings').update({ checklist: list }).eq('id', hearingId);
  if (error) back(`/hearings/${hearingId}`, 'err', error.message);
  back(`/hearings/${hearingId}`, 'msg', 'Checklist updated.');
}

export async function addChecklistItem(hearingId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, COURT_ROLES)) back(`/hearings/${hearingId}`, 'err', 'Your role cannot update the checklist.');
  const text = nz(formData.get('item'));
  if (!text) back(`/hearings/${hearingId}`, 'err', 'Write the checklist item first.');
  const { data: h } = await supabase.from('hearings').select('checklist').eq('id', hearingId).single();
  const list = [...((h?.checklist ?? []) as object[]), { item: text, done: false }];
  await supabase.from('hearings').update({ checklist: list }).eq('id', hearingId);
  back(`/hearings/${hearingId}`, 'msg', 'Item added.');
}

/** Create this user's private calendar link. Calendar apps subscribe to it without logging in. */
export async function ensureCalendarToken() {
  const { supabase, profile } = await getSessionProfile();
  const { data: existing } = await supabase.from('calendar_tokens').select('token').eq('user_id', profile.id).maybeSingle();
  if (!existing) {
    const { error } = await supabase.from('calendar_tokens').insert({ user_id: profile.id });
    if (error) back('/hearings', 'err', error.message);
  }
  back('/hearings', 'msg', 'Calendar link ready. Keep it private: anyone with the link can read your diary.');
}

export async function rotateCalendarToken() {
  const { supabase, profile } = await getSessionProfile();
  await supabase.from('calendar_tokens').delete().eq('user_id', profile.id);
  const { error } = await supabase.from('calendar_tokens').insert({ user_id: profile.id });
  if (error) back('/hearings', 'err', error.message);
  back('/hearings', 'msg', 'New calendar link created. Update it in your calendar app; the old one no longer works.');
}
