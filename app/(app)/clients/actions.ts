'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, SENIOR_ROLES } from '@/lib/constants';
import { nz } from '@/lib/format';

function back(path: string, kind: 'msg' | 'err', text: string): never {
  redirect(`${path}?${kind}=${encodeURIComponent(text)}`);
}

export async function createClientRecord(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, [...CASE_WRITE_ROLES, 'reception'])) back('/clients', 'err', 'Your role cannot add clients.');

  const name = nz(formData.get('name'));
  if (!name) back('/clients', 'err', 'Name is required.');

  const { data, error } = await supabase
    .from('clients')
    .insert({
      name,
      client_type: formData.get('client_type') === 'corporate' ? 'corporate' : 'individual',
      email: nz(formData.get('email')),
      phone: nz(formData.get('phone')),
      address: nz(formData.get('address')),
      national_id: nz(formData.get('national_id')),
      notes: nz(formData.get('notes')),
      created_by: profile.id,
    })
    .select('id')
    .single();
  if (error || !data) back('/clients', 'err', error?.message ?? 'Could not save the client.');
  redirect(`/clients/${data!.id}?msg=${encodeURIComponent('Client saved.')}`);
}

export async function updateClientRecord(clientId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, [...CASE_WRITE_ROLES, 'reception'])) back(`/clients/${clientId}`, 'err', 'Your role cannot edit clients.');
  const { error } = await supabase
    .from('clients')
    .update({
      name: nz(formData.get('name')) ?? undefined,
      email: nz(formData.get('email')),
      phone: nz(formData.get('phone')),
      address: nz(formData.get('address')),
      national_id: nz(formData.get('national_id')),
      notes: nz(formData.get('notes')),
    })
    .eq('id', clientId);
  if (error) back(`/clients/${clientId}`, 'err', error.message);
  back(`/clients/${clientId}`, 'msg', 'Client updated.');
}

export async function deleteClientRecord(clientId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back(`/clients/${clientId}`, 'err', 'Only partners can delete clients.');
  const { error } = await supabase.from('clients').delete().eq('id', clientId);
  if (error) back(`/clients/${clientId}`, 'err', error.message);
  redirect(`/clients?msg=${encodeURIComponent('Client deleted. The deletion is in the audit log.')}`);
}
