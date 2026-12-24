'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { SENIOR_ROLES } from '@/lib/constants';
import { nz } from '@/lib/format';

function back(kind: 'msg' | 'err', text: string): never {
  redirect(`/templates?${kind}=${encodeURIComponent(text)}`);
}

export async function createTemplate(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back('err', 'Only partners can manage firm templates.');
  const name = nz(formData.get('name'));
  const body = nz(formData.get('body'));
  if (!name || !body) back('err', 'Name and body are required.');
  const { error } = await supabase.from('document_templates').insert({
    name,
    body: body!,
    practice_area: nz(formData.get('practice_area')),
    language: formData.get('language') === 'ur' ? 'ur' : 'en',
    created_by: profile.id,
  });
  if (error) back('err', error.message);
  back('msg', 'Template saved.');
}

export async function deleteTemplate(templateId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back('err', 'Only partners can manage firm templates.');
  const { error } = await supabase.from('document_templates').delete().eq('id', templateId);
  if (error) back('err', error.message);
  back('msg', 'Template deleted. Drafts already made from it are kept.');
}
