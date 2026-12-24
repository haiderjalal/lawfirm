-- 0003_reminders.sql
-- Email reminders for hearings and deadlines, sent 7, 3 and 1 days before.
-- Run after 0001 and 0002. Uses Supabase Vault for the shared job secret.
--
-- One-time setup (SQL editor, same value as the CRON_SECRET environment variable):
--   select vault.create_secret('<your CRON_SECRET value>', 'reminder_cron_secret');

-- Log of sent reminders. Prevents the same reminder going out twice.
create table if not exists reminders_sent (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('hearing', 'deadline')),
  item_id          uuid not null,
  days_before      int  not null check (days_before in (1, 3, 7)),
  recipient_email  text not null,
  sent_at          timestamptz not null default now(),
  unique (kind, item_id, days_before)
);

-- No policies: users never read or write this table. Only the functions below do.
alter table reminders_sent enable row level security;

-- Checks the job secret against Vault. Not callable by app users.
create or replace function public.reminder_secret_ok(p_secret text)
returns boolean
language sql stable security definer set search_path = public, vault as $$
  select exists (
    select 1 from vault.decrypted_secrets
     where name = 'reminder_cron_secret' and decrypted_secret = p_secret
  )
$$;
revoke all on function public.reminder_secret_ok(text) from public, anon, authenticated;

-- Returns reminders due today that have not been sent yet.
-- p_today is the firm's local date and p_tz its time zone (for example Asia/Karachi).
create or replace function public.due_reminders(p_secret text, p_today date, p_tz text)
returns table (
  kind            text,
  item_id         uuid,
  days_before     int,
  recipient_email text,
  recipient_name  text,
  case_reference  text,
  event_at        timestamptz,
  event_on        date
)
language plpgsql security definer set search_path = public as $$
begin
  if not reminder_secret_ok(p_secret) then
    raise exception 'unauthorised' using errcode = '28000';
  end if;

  return query
  select 'hearing'::text, h.id, n.days, p.email, p.full_name, c.reference_no,
         h.hearing_date, null::date
    from hearings h
    join cases c on c.id = h.case_id
    join profiles p on p.id = h.lawyer_id
    cross join unnest(array[1, 3, 7]) as n(days)
   where h.status = 'scheduled'
     and p.email is not null
     and (h.hearing_date at time zone p_tz)::date = p_today + n.days
     and not exists (
       select 1 from reminders_sent r
        where r.kind = 'hearing' and r.item_id = h.id and r.days_before = n.days
     )
  union all
  select 'deadline'::text, d.id, n.days, p.email, p.full_name, c.reference_no,
         null::timestamptz, d.due_date
    from deadlines d
    join profiles p on p.id = d.responsible_lawyer_id
    left join cases c on c.id = d.case_id
    cross join unnest(array[1, 3, 7]) as n(days)
   where d.status = 'pending'
     and p.email is not null
     and d.due_date = p_today + n.days
     and not exists (
       select 1 from reminders_sent r
        where r.kind = 'deadline' and r.item_id = d.id and r.days_before = n.days
     );
end;
$$;

-- Records that a reminder was sent. Safe to call twice.
create or replace function public.mark_reminder_sent(
  p_secret text, p_kind text, p_item_id uuid, p_days int, p_email text
)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not reminder_secret_ok(p_secret) then
    raise exception 'unauthorised' using errcode = '28000';
  end if;

  insert into reminders_sent (kind, item_id, days_before, recipient_email)
  values (p_kind, p_item_id, p_days, p_email)
  on conflict (kind, item_id, days_before) do nothing;
end;
$$;

-- The job runs without a user session, so anon may call these.
-- Each function checks the Vault secret itself before doing anything.
grant execute on function public.due_reminders(text, date, text) to anon;
grant execute on function public.mark_reminder_sent(text, text, uuid, int, text) to anon;
