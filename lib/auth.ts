import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import type { Role } from '@/lib/constants';

export type Profile = {
  id: string;
  email: string | null;
  full_name: string;
  role: Role;
};

/**
 * Returns the signed-in user's profile, or redirects to /login.
 * Wrapped in React `cache` so the layout and the page share one auth and profile lookup per request.
 */
export const getSessionProfile = cache(async (): Promise<{ supabase: ReturnType<typeof createClient>; profile: Profile }> => {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', user.id)
    .single();

  if (!profile) redirect('/login');
  return { supabase, profile: profile as Profile };
});

/** Use in pages/actions that only some roles may use. Redirects with a message otherwise. */
export function requireRole(profile: Profile, allowed: Role[], fallback = '/') {
  if (!allowed.includes(profile.role)) {
    redirect(`${fallback}?err=${encodeURIComponent('Your role does not allow this action.')}`);
  }
}

export function can(profile: Profile, allowed: Role[]) {
  return allowed.includes(profile.role);
}
