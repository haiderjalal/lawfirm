# Law Firm Practice Platform

A working Phase 1 slice of the AI-Powered Legal Practice Management proposal, built with **Next.js 14 (App Router) + Supabase** (Postgres, Auth, Storage, Row Level Security).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the module selection, data model and access-control matrix.

## Modules implemented

| # | Module (from the proposal) | What works now |
|---|---|---|
| 01 | Executive Dashboard | Active / pending / closed case counts, hearings in 14 days, deadlines due and overdue, open inquiries, conflicts and drafts awaiting action, lawyer workload, branch performance, management alerts |
| 02 | Case & Matter Management | Auto-numbered references (`CASE-YYYY-NNNN`), court and jurisdiction, parties, lead lawyer and matter-level team access, status / priority / timeline, close and reopen, confidential flag, notes, search and filters |
| 04 | Legal Document Drafting (template-based) | Firm templates with `{{placeholders}}` filled from the case record, English and Urdu (right-to-left), edit, submit for review, partner approval, Word-compatible export and print-to-PDF. Export refuses unapproved drafts |
| 06 | Client CRM | Individual and corporate profiles, matters per client, inquiry intake (website, WhatsApp, phone, walk-in, referral), consultation booking, convert inquiry to client |
| 07 | Conflict of Interest | Fuzzy search (trigram) across all clients and all parties, automatic screen of opposing parties when a case is opened, partner clearance or rejection, audit of every check |
| 08 | Court Hearing & Calendar | Court diary (upcoming and past), hearing outcomes, adjournments (next hearing added automatically), preparation checklist, ICS calendar feed (per-user secret link) for Google / Outlook / Apple Calendar |
| 09 | Deadline & Limitation | Filing, appeal, evidence, notice and limitation deadlines, responsible lawyer, reminder setting, completion recorded, **verification by a different lawyer** enforced in the database, overdue filter |
| 10 | Document Management (core) | Private storage bucket, upload (PDF, Word, scans, images; 25 MB limit), tags, **versioning**, 5-minute signed downloads, partner delete. Logged to the audit trail |
| 28 | Roles & Access Control | Roles: admin, partner, lawyer, researcher, reception, auditor, client. Matter-level access. Enforced by RLS, not just the UI |
| 31 | Audit & Professional Compliance (core) | Append-only audit log for every change to sensitive tables, with old and new values, viewable by partners and auditors. Exports and clearances are logged |

**Not included** (planned for later phases, per the proposal): AI legal research (03), AI drafting and document review (05, 04-AI), knowledge base (11), billing and invoicing (12), accounting and client funds (13, 14), HR and payroll (15), workflow automation (16), client portal (17), WhatsApp and communications (18), AI receptionist (19), meeting assistant (20), evidence bundles (21), case strategy AI (22), contracts (23), corporate compliance (24), BI reports (25), multi-branch transfers (26), regulatory monitoring (27), public website (29), mobile portal (30), OCR and full-text search (10), MFA (28), holiday calendars and automatic reminder emails (09).

## Quick start

### 1. Create the Supabase project
1. Create a project at supabase.com.
2. **SQL Editor**: run `supabase/migrations/0001_core_schema.sql`, then `supabase/migrations/0002_seed_templates.sql`.
   This creates the tables, RLS policies, triggers, the `case-documents` private bucket and starter templates.
3. **Authentication → Providers**: keep Email enabled. Turn off public sign-ups for a firm deployment, so accounts are invited by an admin.

### 2. Configure and run the app
```bash
cd law-firm-platform
cp .env.example .env.local      # fill in the URL and anon key from Project Settings → API
npm install
npm run dev                     # http://localhost:3000
```

Environment variables:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Required |
| `NEXT_PUBLIC_SITE_URL` | Public URL, used to build the calendar feed link (e.g. `https://lawfirm.example.com`) |
| `FIRM_TIMEZONE` | Display time zone (default `Asia/Karachi`) |
| `FIRM_UTC_OFFSET` | Offset used to read form times (default `+05:00`; Asia/Karachi has no DST) |
| `RESEND_API_KEY` | Email provider key for reminders (Resend) |
| `REMINDER_FROM_EMAIL` | Sender address, on a domain verified in Resend |
| `CRON_SECRET` | Random string (32+ characters). Vercel Cron sends it to `/api/reminders`; it must match the Vault secret |

Never put the `service_role` key in this app. Everything runs as the signed-in user, so RLS applies. The reminder job is the one exception to "signed-in user": it calls database functions that check `CRON_SECRET` themselves.

### Email reminders setup
1. Run `supabase/migrations/0003_reminders.sql` in the SQL Editor.
2. Store the job secret in Vault (SQL Editor, same value as `CRON_SECRET`):
   `select vault.create_secret('<your CRON_SECRET value>', 'reminder_cron_secret');`
3. Set `RESEND_API_KEY`, `REMINDER_FROM_EMAIL` and `CRON_SECRET` in Vercel → Project Settings → Environment Variables.
4. Deploy. `vercel.json` runs the job daily at 04:00 UTC (09:00 Asia/Karachi). To test it, call `GET /api/reminders` with `Authorization: Bearer <CRON_SECRET>`.

### 3. Create the first admin
1. Invite or sign up the first user in Supabase. The **first profile created becomes admin** automatically.
2. Sign in, then go to **Team & roles** to set the other users' roles (partner, lawyer, reception, …).
3. New accounts start as *Lawyer*, so review their role straight away.

### 4. Deploy
Deploy to Vercel (or any Node host) with the same environment variables. Run `npm run build` to check.

## Database tests

`supabase/tests/` contains a suite that proves the access rules and triggers. It runs against a **local** Postgres, not your Supabase project:

```bash
PGURL=postgres://postgres@localhost:5432 bash supabase/tests/run-local-tests.sh
```

It checks, for example: a lawyer cannot see another lawyer's matter; reception cannot see parties or clear conflicts; only a partner can approve a draft; a deadline cannot be verified before it is completed; a lawyer cannot upload into another matter's storage folder; the audit log is readable only by partners and auditors; and the calendar feed shows only what the token's owner may see.

The local stub (`00_local_supabase_stub.sql`) imitates Supabase's `auth` and `storage` schemas for testing. Do not run it on Supabase.

## Project structure

```
app/
  (app)/                 signed-in shell and modules (dashboard, cases, clients, inquiries,
                         conflicts, hearings, deadlines, templates, drafts, audit, team)
  api/calendar.ics       ICS feed (token-authenticated)
  api/documents/[id]     signed download link (RLS-checked)
  api/drafts/[id]/export Word-compatible export (approved drafts only)
  login/                 sign-in
lib/                     auth helpers, Supabase clients, template engine, formatting, role constants
supabase/migrations/     schema, RLS, triggers, storage policies, seed templates
supabase/tests/          access-control and trigger tests (local Postgres)
middleware.ts            session refresh and sign-in gate
```

## Design notes

- **Security is in the database.** Each table has RLS policies that use role and matter membership. The UI hides controls, but a request that skips the UI still gets nothing it should not see. The test suite proves this.
- **Controls the proposal asks for, built as rules:** deadline verification by a second person; conflict clearance only by a partner or admin; draft approval only by a partner or admin; confidential matters hidden from reception.
- **Audit by trigger.** Audit rows are written by database triggers, so they cannot be skipped by the app code.
- **Dates and times** are entered in firm local time and stored as UTC.

## Known limitations

- Export is **Word-compatible HTML** (`.doc`). It opens in Word. True `.docx` generation needs a library choice and is not included.
- Urdu rendering depends on the reader's installed fonts. The layout is right-to-left; PDF output uses the browser's print engine.
- Reminders are shown on the dashboard and in the calendar feed, and emailed to the assigned lawyer 7, 3 and 1 days before. SMS and WhatsApp reminders are not built.
- No holiday calendar. The deadline form warns that holidays must be checked manually.
- Roles are fixed (seven built-in roles), not custom roles.
- Multi-factor authentication is not enforced in the app. Enable it in Supabase Auth settings.
- Storage deletion removes the file after its record is deleted. Retention policies are not automated.
- No automated end-to-end browser tests. The database suite and the production build were checked; run the app against your own Supabase project before go-live.

## Professional responsibility

AI features are excluded from this build. For any future AI drafting or research, outputs must be reviewed by a lawyer, sources must be checked, and confidential matter data must stay inside the firm's approved processors.
