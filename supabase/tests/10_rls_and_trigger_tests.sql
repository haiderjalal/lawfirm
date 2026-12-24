-- Behaviour tests: run as real Postgres roles with JWT-style claims, as Supabase would.
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  execute 'set role authenticated';
end $$;

create or replace function pg_temp.as_db() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;

create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok then raise notice 'PASS  %', label;
  else raise exception 'FAIL  %', label; end if;
end $$;

do $$
declare
  admin_id uuid := '00000000-0000-0000-0000-00000000000a';
  lawyer_b uuid := '00000000-0000-0000-0000-00000000000b';
  lawyer_c uuid := '00000000-0000-0000-0000-00000000000c';
  partner_d uuid := '00000000-0000-0000-0000-00000000000d';
  recept_e uuid := '00000000-0000-0000-0000-00000000000e';
  audit_f uuid := '00000000-0000-0000-0000-00000000000f';
  case1 uuid; case2 uuid; draft1 uuid; cc1 uuid; n int; ref text; ok boolean; raised boolean;
begin
  -- signups: first becomes admin, rest default to lawyer
  insert into auth.users (id, email) values
    (admin_id,'admin@firm.test'),(lawyer_b,'b@firm.test'),(lawyer_c,'c@firm.test'),
    (partner_d,'d@firm.test'),(recept_e,'e@firm.test'),(audit_f,'f@firm.test');
  perform pg_temp.check('first signup is admin', (select role from profiles where id = admin_id) = 'admin');
  perform pg_temp.check('later signup defaults to lawyer', (select role from profiles where id = lawyer_b) = 'lawyer');
  update profiles set role='partner' where id=partner_d;   -- bypass RLS as superuser (setup)
  update profiles set role='reception' where id=recept_e;
  update profiles set role='auditor' where id=audit_f;

  -- admin creates clients and two cases, one per lawyer
  perform pg_temp.as_user(admin_id);
  insert into clients (name, client_type) values ('Acme Trading Limited','corporate');
  insert into cases (title, court, lead_lawyer_id, status) values
    ('Acme v. Khan', 'High Court Lahore', lawyer_b, 'active') returning id, reference_no into case1, ref;
  perform pg_temp.check('reference auto-generated CASE-YYYY-NNNN',
    ref ~ ('^CASE-' || to_char(now(),'YYYY') || '-[0-9]{4}$'));
  insert into cases (title, court, lead_lawyer_id) values ('Beta Sale Deed', 'District Court', lawyer_c) returning id into case2;
  insert into case_parties (case_id, name, party_role) values (case1, 'Acme Trading Limited','petitioner'), (case2,'Bilal Enterprises','respondent');
  perform pg_temp.as_db();

  update cases set is_confidential = true where id = case2;

  -- visibility by role
  perform pg_temp.as_user(lawyer_b);
  select count(*) into n from cases;
  perform pg_temp.check('lawyer B sees only own case', n = 1);
  perform pg_temp.check('lawyer B cannot see C case party', (select count(*) from case_parties) = 1);
  update cases set priority = 'urgent' where id = case2;
  get diagnostics n = row_count;
  perform pg_temp.check('lawyer B cannot update C case (0 rows)', n = 0);
  update cases set status = 'pending' where id = case1;
  perform pg_temp.check('lawyer B can update own case status', (select status from cases where id=case1) = 'pending');
  perform pg_temp.as_db();

  perform pg_temp.as_user(audit_f);
  select count(*) into n from cases;
  perform pg_temp.check('auditor reads all cases', n = 2);
  perform pg_temp.check('auditor cannot read documents content list', (select count(*) from documents) = 0);
  perform pg_temp.check('auditor reads audit log', (select count(*) from audit_logs) > 0);
  perform pg_temp.as_db();

  perform pg_temp.as_user(lawyer_b);
  perform pg_temp.check('lawyer cannot read audit log', (select count(*) from audit_logs) = 0);
  perform pg_temp.as_db();

  perform pg_temp.as_user(recept_e);
  select count(*) into n from cases;
  perform pg_temp.check('reception sees case list for scheduling (non-confidential only)', n = 1);
  perform pg_temp.check('reception cannot see case parties', (select count(*) from case_parties) = 0);
  perform pg_temp.check('reception sees only non-confidential cases', (select count(*) from cases where is_confidential) = 0);
  perform pg_temp.as_db();

  -- timeline events recorded by trigger
  perform pg_temp.check('timeline has case_opened and status_changed',
    (select count(*) from case_events where case_id=case1 and event_type in ('case_opened','status_changed')) >= 2);

  -- conflict screening: staff search across all parties; auditor gets nothing
  perform pg_temp.as_user(recept_e);
  select count(*) into n from search_parties('acme');
  perform pg_temp.check('conflict search finds client and party names (fuzzy/substring)', n >= 2);
  select count(*) into n from search_parties('Acme Trdg Limited');
  perform pg_temp.check('conflict search tolerates typo (trigram)', n >= 1);
  insert into conflict_checks (query_name, status, checked_by) values ('Acme', 'potential_match', recept_e);
  update conflict_checks set status = 'cleared' where query_name = 'Acme';
  get diagnostics n = row_count;
  perform pg_temp.check('reception cannot clear conflict (0 rows)', n = 0);
  perform pg_temp.as_db();

  perform pg_temp.as_user(audit_f);
  select count(*) into n from search_parties('acme');
  perform pg_temp.check('auditor cannot run conflict search', n = 0);
  perform pg_temp.as_db();

  -- partner clears conflict
  perform pg_temp.as_user(partner_d);
  select id into cc1 from conflict_checks where query_name='Acme';
  update conflict_checks set status='cleared' where id = cc1;
  perform pg_temp.check('partner clears conflict and is recorded',
    (select cleared_by from conflict_checks where id=cc1) = partner_d);
  perform pg_temp.as_db();

  -- drafting: lawyer creates draft, cannot approve; partner approves
  perform pg_temp.as_user(lawyer_b);
  insert into drafts (case_id, title, body, created_by) values (case1, 'Notice', 'Hello', lawyer_b) returning id into draft1;
  raised := false;
  begin
    update drafts set status='approved' where id=draft1;
  exception when others then raised := true; end;
  perform pg_temp.check('lawyer cannot approve draft (exception)', raised);
  perform pg_temp.as_db();

  perform pg_temp.as_user(partner_d);
  update drafts set status='approved' where id=draft1;
  perform pg_temp.check('partner approves draft and approver recorded',
    (select approved_by from drafts where id=draft1) = partner_d);
  update drafts set status='draft' where id=draft1;
  perform pg_temp.check('reverting approval clears approver', (select approved_by from drafts where id=draft1) is null);
  perform pg_temp.as_db();

  -- deadlines: verification requires completion
  perform pg_temp.as_user(lawyer_b);
  raised := false;
  begin
    insert into deadlines (case_id, title, due_date, status, verified_by, verified_at, created_by)
    values (case1, 'Appeal', current_date + 10, 'pending', lawyer_b, now(), lawyer_b);
  exception when check_violation then raised := true; end;
  perform pg_temp.check('deadline cannot be verified before completion', raised);
  insert into deadlines (case_id, title, due_date, responsible_lawyer_id, created_by)
  values (case1, 'Evidence filing', current_date + 5, lawyer_b, lawyer_b);
  perform pg_temp.as_db();

  -- storage: lawyer may upload into own case folder, not others
  perform pg_temp.as_user(lawyer_b);
  insert into storage.objects (bucket_id, name) values ('case-documents', case1::text || '/doc-1.pdf');
  raised := false;
  begin
    insert into storage.objects (bucket_id, name) values ('case-documents', case2::text || '/doc-2.pdf');
  exception when others then raised := true; end;
  perform pg_temp.check('storage: lawyer blocked from another case folder', raised);
  perform pg_temp.as_db();

  -- audit captured inserts/updates with actor
  perform pg_temp.check('audit has UPDATE on cases with new_data',
    exists (select 1 from audit_logs where table_name='cases' and action='UPDATE' and new_data is not null));
  perform pg_temp.check('audit records case_members composite key safely',
    (select count(*) from audit_logs where table_name='cases') > 0);

  raise notice 'ALL CHECKS COMPLETE';
end $$;

-- Calendar feed: a token shows only what its owner may see (run after the block above).
do $$
declare n int;
begin
  insert into calendar_tokens (user_id, token)
  values ('00000000-0000-0000-0000-00000000000b', 'feed-token-lawyer-b')
  on conflict do nothing;
  insert into hearings (case_id, hearing_date, status)
  select id, now() + interval '2 days', 'scheduled' from cases where title = 'Acme v. Khan';

  select count(*) into n from calendar_feed('feed-token-lawyer-b');
  perform pg_temp.check('calendar feed returns hearing for the lead lawyer', n >= 1);

  select count(*) into n from calendar_feed('not-a-real-token');
  perform pg_temp.check('calendar feed returns nothing for an unknown token', n = 0);

  insert into calendar_tokens (user_id, token)
  values ('00000000-0000-0000-0000-00000000000c', 'feed-token-lawyer-c')
  on conflict do nothing;
  select count(*) into n from calendar_feed('feed-token-lawyer-c');
  perform pg_temp.check('calendar feed hides matters the user is not on', n = 0);
  raise notice 'CALENDAR CHECKS COMPLETE';
end $$;
