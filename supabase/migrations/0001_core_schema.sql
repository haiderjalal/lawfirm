-- =====================================================================
-- Law Firm Practice Platform — core schema, RLS, triggers, storage
-- Target: Supabase (Postgres 15+). Run in the SQL editor or `supabase db push`.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------- enums ----------
do $$ begin
  create type user_role as enum ('admin','partner','lawyer','researcher','reception','auditor','client');
exception when duplicate_object then null; end $$;

do $$ begin
  create type case_status as enum ('active','pending','closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type case_priority as enum ('low','medium','high','urgent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type inquiry_status as enum ('new','contacted','consultation_booked','converted','lost');
exception when duplicate_object then null; end $$;

do $$ begin
  create type hearing_status as enum ('scheduled','held','adjourned','cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type deadline_status as enum ('pending','completed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type conflict_status as enum ('no_match','potential_match','cleared','conflict');
exception when duplicate_object then null; end $$;

do $$ begin
  create type draft_status as enum ('draft','pending_review','approved');
exception when duplicate_object then null; end $$;

-- ---------- profiles (one per auth user) ----------
create table if not exists profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text not null default '',
  role        user_role not null default 'lawyer',
  created_at  timestamptz not null default now()
);

-- ---------- clients & inquiries (M06) ----------
create table if not exists clients (
  id              uuid primary key default gen_random_uuid(),
  client_type     text not null default 'individual' check (client_type in ('individual','corporate')),
  name            text not null,
  email           text,
  phone           text,
  address         text,
  national_id     text,                 -- CNIC / passport / company registration no.
  notes           text,
  created_by      uuid references profiles(id),
  created_at      timestamptz not null default now()
);
create index if not exists clients_name_trgm on clients using gin (lower(name) extensions.gin_trgm_ops);

create table if not exists inquiries (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  phone                text,
  email                text,
  practice_area        text,
  message              text,
  source               text not null default 'website' check (source in ('website','whatsapp','phone','walk_in','referral')),
  status               inquiry_status not null default 'new',
  consultation_at      timestamptz,
  assigned_to          uuid references profiles(id),
  converted_client_id  uuid references clients(id),
  created_at           timestamptz not null default now()
);

-- ---------- cases (M02) ----------
create sequence if not exists case_reference_seq;

create table if not exists cases (
  id               uuid primary key default gen_random_uuid(),
  reference_no     text unique,
  title            text not null,
  practice_area    text,
  court            text,
  jurisdiction     text,
  status           case_status not null default 'active',
  priority         case_priority not null default 'medium',
  client_id        uuid references clients(id),
  lead_lawyer_id   uuid references profiles(id),
  branch           text,
  description      text,
  is_confidential  boolean not null default false,
  opened_on        date not null default current_date,
  closed_on        date,
  created_by       uuid references profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists case_parties (
  id           uuid primary key default gen_random_uuid(),
  case_id      uuid not null references cases(id) on delete cascade,
  name         text not null,
  party_role   text not null default 'other'
               check (party_role in ('petitioner','respondent','plaintiff','defendant','witness','opposing_counsel','related_entity','other')),
  entity_type  text not null default 'individual' check (entity_type in ('individual','corporate')),
  created_at   timestamptz not null default now()
);
create index if not exists case_parties_name_trgm on case_parties using gin (lower(name) extensions.gin_trgm_ops);

create table if not exists case_members (
  case_id   uuid not null references cases(id) on delete cascade,
  user_id   uuid not null references profiles(id) on delete cascade,
  primary key (case_id, user_id)
);

create table if not exists case_events (
  id           uuid primary key default gen_random_uuid(),
  case_id      uuid not null references cases(id) on delete cascade,
  event_type   text not null,
  description  text,
  actor_id     uuid references profiles(id),
  created_at   timestamptz not null default now()
);

-- ---------- hearings / court diary (M08) ----------
create table if not exists hearings (
  id                   uuid primary key default gen_random_uuid(),
  case_id              uuid not null references cases(id) on delete cascade,
  hearing_date         timestamptz not null,
  court_room           text,
  location             text,
  lawyer_id            uuid references profiles(id),
  status               hearing_status not null default 'scheduled',
  outcome              text,
  next_hearing_date    date,
  checklist            jsonb not null default '[]'::jsonb,   -- [{ "item": "...", "done": false }]
  created_by           uuid references profiles(id),
  created_at           timestamptz not null default now()
);
create index if not exists hearings_date_idx on hearings (hearing_date);

-- ---------- deadlines & limitation (M09) ----------
create table if not exists deadlines (
  id                    uuid primary key default gen_random_uuid(),
  case_id               uuid references cases(id) on delete cascade,
  title                 text not null,
  deadline_type         text not null default 'filing'
                        check (deadline_type in ('filing','appeal','evidence','notice','limitation','other')),
  due_date              date not null,
  responsible_lawyer_id uuid references profiles(id),
  status                deadline_status not null default 'pending',
  completed_at          timestamptz,
  completed_by          uuid references profiles(id),
  verified_at           timestamptz,
  verified_by           uuid references profiles(id),
  reminder_days         int not null default 3 check (reminder_days between 0 and 60),
  created_by            uuid references profiles(id),
  created_at            timestamptz not null default now(),
  -- lawyer verification is a separate step, and only after completion
  constraint deadline_verify_after_complete check (
    verified_by is null or (status = 'completed' and completed_by is not null)
  ),
  constraint deadline_completed_has_time check (status <> 'completed' or completed_at is not null)
);
create index if not exists deadlines_due_idx on deadlines (due_date);

-- ---------- conflict of interest (M07) ----------
create table if not exists conflict_checks (
  id            uuid primary key default gen_random_uuid(),
  query_name    text not null,
  case_id       uuid references cases(id) on delete set null,
  results       jsonb not null default '[]'::jsonb,
  status        conflict_status not null default 'no_match',
  notes         text,
  checked_by    uuid references profiles(id),
  cleared_by    uuid references profiles(id),
  cleared_at    timestamptz,
  created_at    timestamptz not null default now()
);

-- ---------- documents (M10) ----------
create table if not exists documents (
  id             uuid primary key default gen_random_uuid(),
  case_id        uuid not null references cases(id) on delete cascade,
  title          text not null,
  file_name      text not null,
  storage_path   text not null unique,
  mime_type      text,
  size_bytes     bigint,
  tags           text[] not null default '{}',
  version        int not null default 1,
  parent_id      uuid references documents(id) on delete set null,   -- first version's id
  uploaded_by    uuid references profiles(id),
  created_at     timestamptz not null default now()
);

-- ---------- drafting (M04) ----------
create table if not exists document_templates (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  practice_area   text,
  language        text not null default 'en' check (language in ('en','ur')),
  body            text not null,
  created_by      uuid references profiles(id),
  created_at      timestamptz not null default now()
);

create table if not exists drafts (
  id             uuid primary key default gen_random_uuid(),
  case_id        uuid not null references cases(id) on delete cascade,
  template_id    uuid references document_templates(id) on delete set null,
  title          text not null,
  language       text not null default 'en' check (language in ('en','ur')),
  body           text not null,
  status         draft_status not null default 'draft',
  created_by     uuid references profiles(id),
  approved_by    uuid references profiles(id),
  approved_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint draft_approved_has_approver check (status <> 'approved' or approved_by is not null)
);

-- ---------- audit (M31) ----------
create table if not exists audit_logs (
  id          bigserial primary key,
  table_name  text not null,
  record_id   text not null,
  action      text not null check (action in ('INSERT','UPDATE','DELETE')),
  actor_id    uuid,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audit_logs_table_idx on audit_logs (table_name, record_id);

-- =====================================================================
-- Helper functions (security definer so policies do not recurse into RLS)
-- =====================================================================
create or replace function public.current_user_role()
returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid();
$$;

create or replace function public.has_role(roles user_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role() = any(roles), false);
$$;

-- Reception can schedule against ordinary matters only; confidential matters stay hidden from them.
create or replace function public.reception_can_see_case(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(array['reception']::user_role[])
     and exists (select 1 from cases c where c.id = cid and not c.is_confidential);
$$;

create or replace function public.can_access_case(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select
    public.has_role(array['admin','partner','auditor']::user_role[])
    or exists (select 1 from cases c where c.id = cid and c.lead_lawyer_id = auth.uid())
    or exists (select 1 from case_members m where m.case_id = cid and m.user_id = auth.uid());
$$;

-- Conflict screening must search ALL parties firm-wide, but returns only identifying summary
-- fields, never case contents. Callable by staff roles that run conflict checks.
create or replace function public.search_parties(q text)
returns table (source text, name text, party_role text, case_id uuid, case_reference text, case_title text)
language sql stable security definer set search_path = public, extensions as $$
  select * from (
    select 'client'::text, c.name, 'client'::text, null::uuid, null::text, null::text
      from clients c
     where public.has_role(array['admin','partner','lawyer','researcher','reception']::user_role[])
       and (lower(c.name) like '%' || lower(q) || '%' or similarity(lower(c.name), lower(q)) > 0.3)
    union all
    select 'party'::text, p.name, p.party_role, c.id, c.reference_no, c.title
      from case_parties p join cases c on c.id = p.case_id
     where public.has_role(array['admin','partner','lawyer','researcher','reception']::user_role[])
       and (lower(p.name) like '%' || lower(q) || '%' or similarity(lower(p.name), lower(q)) > 0.3)
  ) r
  limit 100;
$$;

-- =====================================================================
-- Triggers
-- =====================================================================

-- First user to sign up becomes admin (bootstrap); later users default to lawyer.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when (select count(*) from profiles) = 0 then 'admin'::user_role else 'lawyer'::user_role end
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Human-readable case reference: CASE-2026-0001
create or replace function public.set_case_reference()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.reference_no is null then
    new.reference_no := 'CASE-' || to_char(now(), 'YYYY') || '-' ||
                        lpad(nextval('case_reference_seq')::text, 4, '0');
  end if;
  return new;
end $$;

drop trigger if exists cases_reference on cases;
create trigger cases_reference before insert on cases
  for each row execute function public.set_case_reference();

-- Keep updated_at current (BEFORE trigger, so the change is stored)
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists cases_touch on cases;
create trigger cases_touch before update on cases
  for each row execute function public.touch_updated_at();

-- Timeline: opened + status changes are recorded automatically
create or replace function public.record_case_events()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into case_events (case_id, event_type, description, actor_id)
    values (new.id, 'case_opened', 'Case opened: ' || new.title, auth.uid());
  elsif new.status is distinct from old.status then
    insert into case_events (case_id, event_type, description, actor_id)
    values (new.id, 'status_changed', 'Status changed from ' || old.status || ' to ' || new.status, auth.uid());
  end if;
  return new;
end $$;

drop trigger if exists cases_events on cases;
create trigger cases_events after insert or update on cases
  for each row execute function public.record_case_events();

-- Only partners/admins may approve a draft (defence in depth beyond the UI)
create or replace function public.guard_draft_approval()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and (old.status is distinct from 'approved') then
    if not public.has_role(array['admin','partner']::user_role[]) then
      raise exception 'Only a partner or admin can approve a draft';
    end if;
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  if new.status <> 'approved' then
    new.approved_by := null;
    new.approved_at := null;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists drafts_guard on drafts;
create trigger drafts_guard before update on drafts
  for each row execute function public.guard_draft_approval();

-- Only partners/admins may clear a conflict check
create or replace function public.guard_conflict_clearance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('cleared','conflict') and new.status is distinct from old.status then
    if not public.has_role(array['admin','partner']::user_role[]) then
      raise exception 'Only a partner or admin can clear or reject a conflict check';
    end if;
    new.cleared_by := auth.uid();
    new.cleared_at := now();
  end if;
  return new;
end $$;

drop trigger if exists conflicts_guard on conflict_checks;
create trigger conflicts_guard before update on conflict_checks
  for each row execute function public.guard_conflict_clearance();

-- Audit trail for sensitive tables
-- record_id: the row's id, or "case_id:user_id" for composite-key tables (case_members)
create or replace function public.write_audit_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  j_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  j_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  j     jsonb := coalesce(j_new, j_old);
  rid   text  := coalesce(j ->> 'id', (j ->> 'case_id') || ':' || (j ->> 'user_id'));
begin
  insert into audit_logs (table_name, record_id, action, actor_id, old_data, new_data)
  values (tg_table_name, rid, tg_op, auth.uid(), j_old, j_new);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['clients','inquiries','cases','case_parties','hearings','deadlines',
                           'conflict_checks','documents','drafts','case_members'] loop
    execute format('drop trigger if exists audit_%1$s on %1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$I
                    for each row execute function public.write_audit_log()', t);
  end loop;
end $$;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table profiles          enable row level security;
alter table clients           enable row level security;
alter table inquiries         enable row level security;
alter table cases             enable row level security;
alter table case_parties      enable row level security;
alter table case_members      enable row level security;
alter table case_events       enable row level security;
alter table hearings          enable row level security;
alter table deadlines         enable row level security;
alter table conflict_checks   enable row level security;
alter table documents         enable row level security;
alter table document_templates enable row level security;
alter table drafts            enable row level security;
alter table audit_logs        enable row level security;

-- profiles: everyone signed in can see the staff directory; only partners/admins change roles
create policy profiles_select on profiles for select to authenticated using (true);
create policy profiles_update on profiles for update to authenticated
  using (public.has_role(array['admin','partner']::user_role[]))
  with check (public.has_role(array['admin','partner']::user_role[]));
create policy profiles_self_name on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));

-- clients
create policy clients_select on clients for select to authenticated
  using (public.has_role(array['admin','partner','lawyer','researcher','reception']::user_role[]));
create policy clients_write on clients for insert to authenticated
  with check (public.has_role(array['admin','partner','lawyer','reception']::user_role[]));
create policy clients_update on clients for update to authenticated
  using (public.has_role(array['admin','partner','lawyer','reception']::user_role[]));
create policy clients_delete on clients for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- inquiries (intake desk)
create policy inquiries_select on inquiries for select to authenticated
  using (public.has_role(array['admin','partner','lawyer','reception']::user_role[]));
create policy inquiries_insert on inquiries for insert to authenticated
  with check (public.has_role(array['admin','partner','lawyer','reception']::user_role[]));
create policy inquiries_update on inquiries for update to authenticated
  using (public.has_role(array['admin','partner','lawyer','reception']::user_role[]));
create policy inquiries_delete on inquiries for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- cases: reception sees the list for scheduling; lawyers only their matters
create policy cases_select on cases for select to authenticated
  using (public.can_access_case(id) or public.reception_can_see_case(id));
create policy cases_insert on cases for insert to authenticated
  with check (public.has_role(array['admin','partner','lawyer','reception']::user_role[]));
create policy cases_update on cases for update to authenticated
  using (public.can_access_case(id) and public.has_role(array['admin','partner','lawyer']::user_role[]));
create policy cases_delete on cases for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

create policy case_parties_select on case_parties for select to authenticated
  using (public.can_access_case(case_id));
create policy case_parties_write on case_parties for all to authenticated
  using (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer']::user_role[]))
  with check (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer']::user_role[]));

create policy case_members_select on case_members for select to authenticated
  using (public.can_access_case(case_id));
create policy case_members_write on case_members for all to authenticated
  using (public.has_role(array['admin','partner']::user_role[]))
  with check (public.has_role(array['admin','partner']::user_role[]));

create policy case_events_select on case_events for select to authenticated
  using (public.can_access_case(case_id));
create policy case_events_insert on case_events for insert to authenticated
  with check (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer','researcher']::user_role[]));

-- hearings: reception books them; lawyers record outcomes on their matters
create policy hearings_select on hearings for select to authenticated
  using (public.can_access_case(case_id) or public.reception_can_see_case(case_id));
create policy hearings_insert on hearings for insert to authenticated
  with check (public.has_role(array['admin','partner','lawyer','reception']::user_role[])
              and (public.can_access_case(case_id) or public.reception_can_see_case(case_id)));
create policy hearings_update on hearings for update to authenticated
  using (public.has_role(array['admin','partner','lawyer','reception']::user_role[])
         and (public.can_access_case(case_id) or public.reception_can_see_case(case_id)));
create policy hearings_delete on hearings for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- deadlines: case deadlines follow case access; standalone ones are staff-visible
create policy deadlines_select on deadlines for select to authenticated
  using (case_id is null and public.has_role(array['admin','partner','lawyer','auditor']::user_role[])
         or (case_id is not null and public.can_access_case(case_id)));
create policy deadlines_insert on deadlines for insert to authenticated
  with check (public.has_role(array['admin','partner','lawyer']::user_role[])
              and (case_id is null or public.can_access_case(case_id)));
create policy deadlines_update on deadlines for update to authenticated
  using (public.has_role(array['admin','partner','lawyer']::user_role[])
         and (case_id is null or public.can_access_case(case_id)));
create policy deadlines_delete on deadlines for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- conflicts: any working staff can screen; only partners/admins clear
create policy conflicts_select on conflict_checks for select to authenticated
  using (public.has_role(array['admin','partner','lawyer','researcher','reception']::user_role[]));
create policy conflicts_insert on conflict_checks for insert to authenticated
  with check (public.has_role(array['admin','partner','lawyer','researcher','reception']::user_role[]));
create policy conflicts_update on conflict_checks for update to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- documents (case access; reception and auditors do not see file contents)
create policy documents_select on documents for select to authenticated
  using (public.can_access_case(case_id));
create policy documents_insert on documents for insert to authenticated
  with check (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer','researcher']::user_role[]));
create policy documents_update on documents for update to authenticated
  using (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer']::user_role[]));
create policy documents_delete on documents for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- templates
create policy templates_select on document_templates for select to authenticated
  using (public.has_role(array['admin','partner','lawyer','researcher']::user_role[]));
create policy templates_write on document_templates for all to authenticated
  using (public.has_role(array['admin','partner']::user_role[]))
  with check (public.has_role(array['admin','partner']::user_role[]));

-- drafts (approval guarded by trigger above)
create policy drafts_select on drafts for select to authenticated
  using (public.can_access_case(case_id));
create policy drafts_insert on drafts for insert to authenticated
  with check (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer','researcher']::user_role[]));
create policy drafts_update on drafts for update to authenticated
  using (public.can_access_case(case_id) and public.has_role(array['admin','partner','lawyer','researcher']::user_role[]));
create policy drafts_delete on drafts for delete to authenticated
  using (public.has_role(array['admin','partner']::user_role[]));

-- audit: read-only for partners, admins and auditors. Written only by triggers.
create policy audit_select on audit_logs for select to authenticated
  using (public.has_role(array['admin','partner','auditor']::user_role[]));

-- =====================================================================
-- Storage: private bucket for case documents, path = {case_id}/{uuid}-{file}
-- =====================================================================
insert into storage.buckets (id, name, public)
values ('case-documents', 'case-documents', false)
on conflict (id) do nothing;

create policy case_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'case-documents'
         and public.can_access_case(((storage.foldername(name))[1])::uuid));
create policy case_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'case-documents'
              and public.has_role(array['admin','partner','lawyer','researcher']::user_role[])
              and public.can_access_case(((storage.foldername(name))[1])::uuid));
create policy case_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'case-documents'
         and public.has_role(array['admin','partner']::user_role[]));

-- =====================================================================
-- Calendar sync (M08): per-user secret token, read by calendar apps via an ICS feed.
-- The token lives in its own table so other staff cannot read it through profiles.
-- =====================================================================
create table if not exists calendar_tokens (
  user_id     uuid primary key references profiles(id) on delete cascade,
  token       text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at  timestamptz not null default now()
);
alter table calendar_tokens enable row level security;
create policy calendar_tokens_own on calendar_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Returns the hearings and deadlines this token's owner is allowed to see (same rules as RLS).
create or replace function public.calendar_feed(p_token text)
returns table (item_id text, kind text, title text, starts_at timestamptz, all_day boolean, location text)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.role from calendar_tokens t join profiles p on p.id = t.user_id
     where t.token = p_token
  ),
  visible_cases as (
    select c.id from cases c, me
     where me.role in ('admin','partner','auditor')
        or c.lead_lawyer_id = me.id
        or exists (select 1 from case_members m where m.case_id = c.id and m.user_id = me.id)
  )
  select h.id::text, 'hearing'::text, c.reference_no || ' - ' || c.title, h.hearing_date, false,
         coalesce(h.court_room, h.location)
    from hearings h join cases c on c.id = h.case_id
   where h.status = 'scheduled' and h.case_id in (select id from visible_cases)
  union all
  select d.id::text, 'deadline'::text, d.title, d.due_date::timestamptz, true, null::text
    from deadlines d, me
   where d.status = 'pending'
     and ((d.case_id is null and me.role in ('admin','partner','lawyer','auditor'))
          or d.case_id in (select id from visible_cases))
$$;

grant execute on function public.calendar_feed(text) to anon, authenticated;

-- The first signed-up user becomes admin. Promote others in the Team page.
