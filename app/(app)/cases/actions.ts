'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getSessionProfile, can } from '@/lib/auth';
import { CASE_WRITE_ROLES, SENIOR_ROLES, PRIORITIES, CASE_STATUSES, type Role } from '@/lib/constants';
import { nz, todayISO } from '@/lib/format';

const OPEN_ROLES: Role[] = [...CASE_WRITE_ROLES, 'reception'];
const DOC_ROLES: Role[] = ['admin', 'partner', 'lawyer', 'researcher'];
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function back(path: string, kind: 'msg' | 'err', text: string): never {
  redirect(`${path}?${kind}=${encodeURIComponent(text)}`);
}

function safeFileName(name: string) {
  return name.normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '_').slice(0, 120) || 'file';
}

/** Open a new matter. Opposing parties are conflict-screened automatically. */
export async function createCase(formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, OPEN_ROLES)) back('/cases', 'err', 'Your role cannot open cases.');

  const title = nz(formData.get('title'));
  if (!title) back('/cases/new', 'err', 'Case title is required.');

  const clientId = nz(formData.get('client_id'));
  const clientRole = formData.get('client_role') === 'plaintiff' ? 'plaintiff' : 'petitioner';
  const opposingRole = formData.get('opposing_role') === 'defendant' ? 'defendant' : 'respondent';
  const opposing = String(formData.get('opposing') ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const priority = (PRIORITIES as readonly string[]).includes(String(formData.get('priority')))
    ? String(formData.get('priority'))
    : 'medium';

  // 1. Screen opposing parties BEFORE inserting anything, so this matter's own rows cannot match.
  const matches: Record<string, unknown>[] = [];
  for (const name of opposing) {
    const { data } = await supabase.rpc('search_parties', { q: name });
    for (const m of (data ?? []) as Record<string, unknown>[]) matches.push({ searched: name, ...m });
  }

  let clientName: string | null = null;
  if (clientId) {
    const { data: client } = await supabase.from('clients').select('name').eq('id', clientId).single();
    clientName = client?.name ?? null;
  }

  // 2. The matter
  const { data: created, error } = await supabase
    .from('cases')
    .insert({
      title,
      practice_area: nz(formData.get('practice_area')),
      court: nz(formData.get('court')),
      jurisdiction: nz(formData.get('jurisdiction')),
      branch: nz(formData.get('branch')),
      description: nz(formData.get('description')),
      client_id: clientId,
      lead_lawyer_id: nz(formData.get('lead_lawyer_id')) ?? profile.id,
      priority,
      is_confidential: formData.get('is_confidential') === 'on',
      opened_on: todayISO(),
      created_by: profile.id,
    })
    .select('id, reference_no')
    .single();
  if (error || !created) back('/cases/new', 'err', error?.message ?? 'Could not open the case.');

  // 3. Parties
  const parties = [
    ...(clientName ? [{ case_id: created.id, name: clientName, party_role: clientRole, entity_type: 'individual' }] : []),
    ...opposing.map((name) => ({ case_id: created.id, name, party_role: opposingRole, entity_type: 'individual' })),
  ];
  if (parties.length) await supabase.from('case_parties').insert(parties);

  // 4. Conflict record for partner review
  if (opposing.length) {
    await supabase.from('conflict_checks').insert({
      query_name: opposing.join(', '),
      case_id: created.id,
      results: matches,
      status: matches.length ? 'potential_match' : 'no_match',
      notes: 'Automatic screen when the matter was opened.',
      checked_by: profile.id,
    });
  }

  revalidatePath('/cases');
  const note = matches.length
    ? 'Case opened. Opposing parties show a potential conflict and need partner review.'
    : 'Case opened.';
  redirect(`/cases/${created.id}?msg=${encodeURIComponent(note)}`);
}

/** Edit the matter record. Status changes are recorded on the timeline by a database trigger. */
export async function updateCase(caseId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, CASE_WRITE_ROLES)) back(`/cases/${caseId}`, 'err', 'Your role cannot edit cases.');

  const status = String(formData.get('status'));
  if (!(CASE_STATUSES as readonly string[]).includes(status)) back(`/cases/${caseId}`, 'err', 'Invalid status.');

  const { data: current } = await supabase.from('cases').select('status, closed_on').eq('id', caseId).single();
  if (!current) back('/cases', 'err', 'Case not found or not visible to you.');

  const closedOn = status === 'closed' ? current!.closed_on ?? todayISO() : null;

  const { error } = await supabase
    .from('cases')
    .update({
      title: nz(formData.get('title')) ?? undefined,
      practice_area: nz(formData.get('practice_area')),
      court: nz(formData.get('court')),
      jurisdiction: nz(formData.get('jurisdiction')),
      branch: nz(formData.get('branch')),
      description: nz(formData.get('description')),
      priority: formData.get('priority'),
      status,
      closed_on: closedOn,
      lead_lawyer_id: nz(formData.get('lead_lawyer_id')),
      is_confidential: formData.get('is_confidential') === 'on',
    })
    .eq('id', caseId);
  if (error) back(`/cases/${caseId}`, 'err', error.message);

  revalidatePath(`/cases/${caseId}`);
  revalidatePath('/cases');
  back(`/cases/${caseId}`, 'msg', 'Case updated.');
}

export async function addNote(caseId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  const text = nz(formData.get('note'));
  if (!text) back(`/cases/${caseId}`, 'err', 'Write a note first.');
  const { error } = await supabase.from('case_events').insert({
    case_id: caseId,
    event_type: 'note',
    description: text,
    actor_id: profile.id,
  });
  if (error) back(`/cases/${caseId}`, 'err', error.message);
  back(`/cases/${caseId}`, 'msg', 'Note added to the timeline.');
}

export async function addParty(caseId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, CASE_WRITE_ROLES)) back(`/cases/${caseId}`, 'err', 'Your role cannot edit parties.');
  const name = nz(formData.get('name'));
  if (!name) back(`/cases/${caseId}`, 'err', 'Party name is required.');
  const { error } = await supabase.from('case_parties').insert({
    case_id: caseId,
    name,
    party_role: String(formData.get('party_role') || 'other'),
    entity_type: formData.get('entity_type') === 'corporate' ? 'corporate' : 'individual',
  });
  if (error) back(`/cases/${caseId}`, 'err', error.message);
  back(`/cases/${caseId}`, 'msg', 'Party added.');
}

export async function removeParty(caseId: string, partyId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, CASE_WRITE_ROLES)) back(`/cases/${caseId}`, 'err', 'Your role cannot edit parties.');
  await supabase.from('case_parties').delete().eq('id', partyId).eq('case_id', caseId);
  back(`/cases/${caseId}`, 'msg', 'Party removed.');
}

/** Give a non-lead lawyer or researcher access to this matter. */
export async function assignMember(caseId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back(`/cases/${caseId}`, 'err', 'Only partners can assign team members.');
  const userId = nz(formData.get('user_id'));
  if (!userId) back(`/cases/${caseId}`, 'err', 'Choose a team member.');
  const { error } = await supabase.from('case_members').insert({ case_id: caseId, user_id: userId });
  if (error && !error.message.includes('duplicate')) back(`/cases/${caseId}`, 'err', error.message);
  back(`/cases/${caseId}`, 'msg', 'Team member assigned to this matter.');
}

export async function removeMember(caseId: string, userId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back(`/cases/${caseId}`, 'err', 'Only partners can change team members.');
  await supabase.from('case_members').delete().eq('case_id', caseId).eq('user_id', userId);
  back(`/cases/${caseId}`, 'msg', 'Team member removed.');
}

/** Upload a document. Passing parent_id creates a new version of an existing document. */
export async function uploadDocument(caseId: string, formData: FormData) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, DOC_ROLES)) back(`/cases/${caseId}`, 'err', 'Your role cannot upload documents.');

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) back(`/cases/${caseId}`, 'err', 'Choose a file to upload.');
  if (file.size > MAX_UPLOAD_BYTES) back(`/cases/${caseId}`, 'err', 'File is larger than 25 MB.');

  const parentId = nz(formData.get('parent_id'));
  let version = 1;
  let rootId: string | null = null;
  let title = nz(formData.get('title')) || file.name;

  if (parentId) {
    const { data: parent } = await supabase.from('documents').select('id, parent_id, title, version').eq('id', parentId).single();
    if (!parent) back(`/cases/${caseId}`, 'err', 'The document being versioned is not visible to you.');
    const { data: latest } = await supabase
      .from('documents')
      .select('version')
      .or(`id.eq.${parent!.parent_id ?? parent!.id},parent_id.eq.${parent!.parent_id ?? parent!.id}`)
      .order('version', { ascending: false })
      .limit(1)
      .single();
    version = (latest?.version ?? parent!.version) + 1;
    rootId = parent!.parent_id ?? parent!.id;
    title = parent!.title;
  }

  const path = `${caseId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
  const { error: upErr } = await supabase.storage.from('case-documents').upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (upErr) back(`/cases/${caseId}`, 'err', `Upload failed: ${upErr.message}`);

  const tags = String(formData.get('tags') ?? '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);

  const { error: dbErr } = await supabase.from('documents').insert({
    case_id: caseId,
    title,
    file_name: file.name,
    storage_path: path,
    mime_type: file.type || null,
    size_bytes: file.size,
    tags,
    version,
    parent_id: rootId,
    uploaded_by: profile.id,
  });
  if (dbErr) {
    await supabase.storage.from('case-documents').remove([path]); // roll back the orphaned file
    back(`/cases/${caseId}`, 'err', dbErr.message);
  }
  back(`/cases/${caseId}`, 'msg', version > 1 ? `Version ${version} uploaded.` : 'Document uploaded.');
}

export async function deleteDocument(caseId: string, docId: string) {
  const { supabase, profile } = await getSessionProfile();
  if (!can(profile, SENIOR_ROLES)) back(`/cases/${caseId}`, 'err', 'Only partners can delete documents.');
  const { data: doc } = await supabase.from('documents').select('storage_path').eq('id', docId).single();
  if (!doc) back(`/cases/${caseId}`, 'err', 'Document not found.');
  const { error } = await supabase.from('documents').delete().eq('id', docId);
  if (error) back(`/cases/${caseId}`, 'err', error.message);
  await supabase.storage.from('case-documents').remove([doc!.storage_path]);
  back(`/cases/${caseId}`, 'msg', 'Document deleted. The deletion is in the audit log.');
}
