import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Issues a 5-minute signed URL for a document the caller is allowed to see (checked by RLS). */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse('Sign in required', { status: 401 });

  const { data: doc } = await supabase.from('documents').select('storage_path, file_name').eq('id', params.id).maybeSingle();
  if (!doc) return new NextResponse('Not found or not visible to you', { status: 404 });

  const { data, error } = await supabase.storage.from('case-documents').createSignedUrl(doc.storage_path, 300, { download: doc.file_name });
  if (error || !data) return new NextResponse('Could not create download link', { status: 500 });

  return NextResponse.redirect(data.signedUrl);
}
