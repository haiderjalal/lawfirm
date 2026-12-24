'use server';

import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { ROLES, SENIOR_ROLES, type Role } from '@/lib/constants';

function back(kind: 'msg' | 'err', text: string): never {
  redirect(`/team?${kind}=${encodeURIComponent(text)}`);
}

export async function setRole(userId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back('err', 'Only partners or admins can change roles.');
  if (userId === profile.id) back('err', 'You cannot change your own role.');

  const role = String(formData.get('role')) as Role;
  if (!ROLES.includes(role)) back('err', 'Unknown role.');

  // Only an admin can grant the admin role.
  if (role === 'admin' && profile.role !== 'admin') back('err', 'Only an admin can grant the admin role.');

  const { data, error } = await supabase.from('profiles').update({ role }).eq('id', userId).select('id');
  if (error) back('err', error.message);
  if (!data?.length) back('err', 'User not found.');
  back('msg', 'Role updated. The change is in the audit log.');
}
