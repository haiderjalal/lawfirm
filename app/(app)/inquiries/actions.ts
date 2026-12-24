'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, INQUIRY_SOURCES, INQUIRY_STATUSES } from '@/lib/constants';
import { nz, localToIso } from '@/lib/format';

const INTAKE_ROLES = [...CASE_WRITE_ROLES, 'reception'] as const;

function back(kind: 'msg' | 'err', text: string): never {
  redirect(`/inquiries?${kind}=${encodeURIComponent(text)}`);
}

/** Log a new inquiry from the website, WhatsApp, a call or a walk-in. */
export async function logInquiry(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, [...INTAKE_ROLES])) back('err', 'Your role cannot log inquiries.');

  const name = nz(formData.get('name'));
  if (!name) back('err', 'Name is required.');
  const source = String(formData.get('source'));
  const { error } = await supabase.from('inquiries').insert({
    name,
    phone: nz(formData.get('phone')),
    email: nz(formData.get('email')),
    practice_area: nz(formData.get('practice_area')),
    message: nz(formData.get('message')),
    source: (INQUIRY_SOURCES as readonly string[]).includes(source) ? source : 'website',
    assigned_to: profile.id,
  });
  if (error) back('err', error.message);
  back('msg', 'Inquiry logged.');
}

/** Move an inquiry through its stages. */
export async function setInquiryStatus(inquiryId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, [...INTAKE_ROLES])) back('err', 'Your role cannot update inquiries.');
  const status = String(formData.get('status'));
  if (!(INQUIRY_STATUSES as readonly string[]).includes(status)) back('err', 'Invalid status.');
  const { error } = await supabase.from('inquiries').update({ status }).eq('id', inquiryId);
  if (error) back('err', error.message);
  back('msg', 'Inquiry updated.');
}

/** Book a consultation. Accepts the local date and time from the form. */
export async function bookConsultation(inquiryId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, [...INTAKE_ROLES])) back('err', 'Your role cannot book consultations.');
  const when = nz(formData.get('consultation_at'));
  if (!when) back('err', 'Choose a date and time.');
  const { error } = await supabase
    .from('inquiries')
    .update({ consultation_at: localToIso(when!), status: 'consultation_booked' })
    .eq('id', inquiryId);
  if (error) back('err', error.message);
  back('msg', 'Consultation booked.');
}

/** Turn an inquiry into a client record. Conflict screening should happen before a case is opened. */
export async function convertInquiry(inquiryId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, [...INTAKE_ROLES])) back('err', 'Your role cannot convert inquiries.');

  const { data: inquiry } = await supabase.from('inquiries').select('*').eq('id', inquiryId).single();
  if (!inquiry) back('err', 'Inquiry not found.');

  const { data: client, error } = await supabase
    .from('clients')
    .insert({
      name: inquiry!.name,
      email: inquiry!.email,
      phone: inquiry!.phone,
      notes: inquiry!.message,
      created_by: profile.id,
    })
    .select('id')
    .single();
  if (error || !client) back('err', error?.message ?? 'Could not create client.');

  await supabase
    .from('inquiries')
    .update({ status: 'converted', converted_client_id: client!.id })
    .eq('id', inquiryId);

  redirect(`/clients/${client!.id}?msg=${encodeURIComponent('Inquiry converted to a client. Next, screen for conflicts, then open the case.')}`);
}
