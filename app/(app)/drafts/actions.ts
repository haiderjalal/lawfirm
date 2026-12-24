'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { DRAFT_ROLES, SENIOR_ROLES } from '@/lib/constants';
import { nz, fmtDate, todayISO } from '@/lib/format';
import { renderTemplate } from '@/lib/template';

function back(path: string, kind: 'msg' | 'err', text: string): never {
  redirect(`${path}?${kind}=${encodeURIComponent(text)}`);
}

/** Generate a draft by filling a firm template from the case record. Placeholders the record cannot fill stay visible as [name?]. */
export async function createDraft(caseId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, DRAFT_ROLES)) back(`/cases/${caseId}`, 'err', 'Your role cannot create drafts.');

  const templateId = nz(formData.get('template_id'));
  if (!templateId) back(`/cases/${caseId}`, 'err', 'Choose a template.');

  const [{ data: template }, { data: c }, { data: nextHearing }] = await Promise.all([
    supabase.from('document_templates').select('*').eq('id', templateId!).single(),
    supabase
      .from('cases')
      .select('reference_no, title, court, jurisdiction, opened_on, clients(name), profiles!cases_lead_lawyer_id_fkey(full_name)')
      .eq('id', caseId)
      .single(),
    supabase.from('hearings').select('hearing_date').eq('case_id', caseId).eq('status', 'scheduled').gte('hearing_date', new Date().toISOString()).order('hearing_date').limit(1).maybeSingle(),
  ]);
  if (!template) back(`/cases/${caseId}`, 'err', 'Template not found.');
  if (!c) back(`/cases/${caseId}`, 'err', 'Case not found or not visible to you.');

  const body = renderTemplate(template!.body, {
    case_reference: c!.reference_no,
    case_title: c!.title,
    court: c!.court,
    jurisdiction: c!.jurisdiction,
    client_name: (c!.clients as any)?.name,
    lead_lawyer: (c!.profiles as any)?.full_name,
    opened_on: fmtDate(c!.opened_on),
    next_hearing: nextHearing ? fmtDate(nextHearing.hearing_date) : null,
    today: fmtDate(todayISO()),
  });

  const title = nz(formData.get('title')) ?? `${template!.name} — ${c!.reference_no}`;
  const { data: draft, error } = await supabase
    .from('drafts')
    .insert({
      case_id: caseId,
      template_id: templateId,
      title,
      language: template!.language,
      body,
      status: 'draft',
      created_by: profile.id,
    })
    .select('id')
    .single();
  if (error || !draft) back(`/cases/${caseId}`, 'err', error?.message ?? 'Could not create the draft.');
  redirect(`/drafts/${draft!.id}?msg=${encodeURIComponent('Draft created from the case record. Check every fact before submitting.')}`);
}

export async function saveDraft(draftId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, DRAFT_ROLES)) back(`/drafts/${draftId}`, 'err', 'Your role cannot edit drafts.');
  const body = String(formData.get('body') ?? '');
  const title = nz(formData.get('title'));
  const { data, error } = await supabase
    .from('drafts')
    .update({ body, title: title ?? undefined })
    .eq('id', draftId)
    .neq('status', 'approved')
    .select('id');
  if (error) back(`/drafts/${draftId}`, 'err', error.message);
  if (!data?.length) back(`/drafts/${draftId}`, 'err', 'Approved drafts are locked. Return it to draft first.');
  back(`/drafts/${draftId}`, 'msg', 'Draft saved.');
}

export async function submitForReview(draftId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, DRAFT_ROLES)) back(`/drafts/${draftId}`, 'err', 'Your role cannot submit drafts.');
  const { data, error } = await supabase.from('drafts').update({ status: 'pending_review' }).eq('id', draftId).eq('status', 'draft').select('id');
  if (error) back(`/drafts/${draftId}`, 'err', error.message);
  if (!data?.length) back(`/drafts/${draftId}`, 'err', 'Only a draft that is not yet approved can be submitted.');
  back(`/drafts/${draftId}`, 'msg', 'Submitted to a partner for approval.');
}

/** Partner approval. The database trigger also refuses this for anyone else. */
export async function approveDraft(draftId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back(`/drafts/${draftId}`, 'err', 'Only a partner or admin can approve a draft.');
  const { data, error } = await supabase.from('drafts').update({ status: 'approved' }).eq('id', draftId).eq('status', 'pending_review').select('id');
  if (error) back(`/drafts/${draftId}`, 'err', error.message);
  if (!data?.length) back(`/drafts/${draftId}`, 'err', 'Only a draft awaiting review can be approved.');
  back(`/drafts/${draftId}`, 'msg', 'Approved. The draft can now be exported.');
}

export async function returnToDraft(draftId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back(`/drafts/${draftId}`, 'err', 'Only a partner or admin can return a draft.');
  const { error } = await supabase.from('drafts').update({ status: 'draft' }).eq('id', draftId);
  if (error) back(`/drafts/${draftId}`, 'err', error.message);
  back(`/drafts/${draftId}`, 'msg', 'Returned to draft.');
}
