# Law Firm Practice Platform — Architecture Plan

## 1. Scope selection (from the proposal's 34 modules)

The proposal is phased. This build implements the **most urgent, highest-value Phase 1 core**
plus the one AI-adjacent feature that needs no external legal-database licence.

| Included | Module | Why it is in the first build |
|---|---|---|
| ✅ | 01 Executive Dashboard | Single view of active/pending/closed cases, hearings, deadlines, inquiries, workload |
| ✅ | 02 Case & Matter Management | The core record everything else hangs off |
| ✅ | 06 Client CRM (+ inquiries, consultation dates) | Intake is where revenue starts |
| ✅ | 07 Conflict of Interest | Mandatory before accepting a matter; professional-conduct risk |
| ✅ | 08 Court Hearing & Calendar | Missed hearings are the most expensive failure |
| ✅ | 09 Deadline & Limitation | Missed limitation = lost claim; lawyer verification required |
| ✅ | 10 Document Management (core) | Central, versioned, permissioned case files |
| ✅ | 28 Roles & Access Control | Prerequisite for confidentiality; enforced in the database |
| ✅ | 31 Audit (core) | Activity logs on every sensitive table, viewable by partner/auditor |
| ✅ | 04 Document Drafting (template-based) | Case-data insertion and lawyer approval, with no AI dependency |
| ❌ | 03 / 05 / 11 / 19 / 20 / 22 AI features | Need licensed legal sources and an LLM key; planned for Phase 3 |
| ❌ | 12 / 13 / 14 Billing, accounting, client funds | Phase 2; needs accounting rules and tax/jurisdiction input |
| ❌ | 15 HR & payroll, 17 client portal, 18 WhatsApp, 23–27, 29, 30, 32–34 | Later phases or infrastructure items |

Partial items are named as such in the README (for example, "holiday calendars" and "OCR" are not built).

## 2. Stack

- **Next.js 14 (App Router), TypeScript**: server components for reads, server actions for writes.
- **Supabase**: Postgres (data), Auth (email/password), Storage (private bucket for files).
- **Security model**: Row Level Security (RLS) in Postgres is the source of truth. The UI also checks roles,
  but a bypass of the UI still cannot read or change data it should not.
- **No UI framework**: hand-written CSS, so the code stays small and easy to audit.

## 3. Folder structure

```
law-firm-platform/
├── ARCHITECTURE.md
├── README.md
├── middleware.ts                 # refresh Supabase session, redirect to /login
├── supabase/migrations/0001_core_schema.sql   # tables, enums, helpers, RLS, triggers, storage
├── lib/
│   ├── supabase/server.ts        # cookie-aware Supabase client for server components/actions
│   ├── supabase/middleware.ts    # session refresh helper
│   ├── auth.ts                   # getSessionProfile(), role checks
│   ├── constants.ts              # roles, statuses, labels
│   ├── template.ts               # safe {{placeholder}} rendering for drafts
│   └── format.ts                 # dates, flash messages
└── app/
    ├── layout.tsx, globals.css
    ├── login/                    # sign-in page + action
    ├── (app)/                    # authenticated shell (sidebar)
    │   ├── page.tsx              # M01 dashboard
    │   ├── cases/                # M02 list, new, detail (timeline, parties, docs, drafts)
    │   ├── clients/              # M06 list, new, detail
    │   ├── inquiries/            # M06 intake, consultation booking, convert to client
    │   ├── conflicts/            # M07 search, record check, partner clearance
    │   ├── hearings/             # M08 list, new, detail (outcome, checklist)
    │   ├── deadlines/            # M09 list, new, complete, verify
    │   ├── templates/            # M04 firm templates
    │   ├── drafts/[id]/          # M04 review, approve, export
    │   ├── audit/                # M31 activity log viewer
    │   └── team/                 # M28 user roles (partner/admin only)
    └── api/
        ├── calendar.ics/         # M08 calendar sync (ICS feed of hearings and deadlines)
        ├── documents/[id]/       # M10 short-lived signed download URL
        └── drafts/[id]/export/   # M04 Word-compatible export
```

## 4. Data model

| Table | Purpose | Key fields |
|---|---|---|
| `profiles` | One per auth user; holds role | `id`, `full_name`, `role` |
| `clients` | Individuals and companies | `client_type`, `name`, `email`, `phone`, `national_id` |
| `inquiries` | Website/WhatsApp/phone intake | `status` (new→contacted→consultation_booked→converted/lost), `consultation_at`, `converted_client_id` |
| `cases` | Matter record | `reference_no` (auto `CASE-YYYY-####`), `court`, `jurisdiction`, `status` (active/pending/closed), `priority`, `lead_lawyer_id`, `is_confidential` |
| `case_parties` | Parties to a matter (also what conflict checks search) | `name`, `party_role`, `entity_type` |
| `case_members` | Matter-level access for non-lead lawyers/researchers | `case_id`, `user_id` |
| `case_events` | Timeline (opened, status changed, notes) | `event_type`, `description`, `actor_id` |
| `hearings` | Court diary | `hearing_date`, `court_room`, `location`, `lawyer_id`, `status`, `outcome`, `next_hearing_date`, `checklist` (jsonb) |
| `deadlines` | Filing/appeal/evidence/notice/limitation | `due_date`, `responsible_lawyer_id`, `status`, `completed_*`, `verified_*` (verification required) |
| `conflict_checks` | Each screening run and its clearance | `query_name`, `results` (jsonb), `status`, `cleared_by` |
| `documents` | Versioned file metadata; file bytes in Storage | `case_id`, `storage_path`, `version`, `parent_id`, `tags[]` |
| `document_templates` | Firm templates with `{{placeholders}}` | `language` (en/ur), `body` |
| `drafts` | Generated documents awaiting approval | `status` (draft→pending_review→approved), `approved_by` |
| `audit_logs` | Append-only change log filled by triggers | `table_name`, `record_id`, `action`, `actor_id`, `old_data`, `new_data` |

Other database objects: `case_reference_seq` sequence; `case_events` written automatically by a trigger
when a case is opened or its status changes; `search_parties()` (security definer) for conflict screening
across all parties even where the caller cannot read those cases; a trigger that stops anyone except a
partner/admin from setting a draft to `approved`.

## 5. Access control matrix (enforced by RLS)

| Capability | admin | partner | lawyer | researcher | reception | auditor |
|---|---|---|---|---|---|---|
| See all cases | ✅ | ✅ | only assigned/member | only member | non-confidential only (scheduling) | ✅ read |
| Open / edit cases | ✅ | ✅ | ✅ (assigned) | ❌ | open only | ❌ |
| Clients & inquiries | ✅ | ✅ | ✅ | ❌ | ✅ | ❌ |
| Run conflict check | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Clear conflict | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Hearings | ✅ | ✅ | assigned cases | member cases | ✅ schedule | read |
| Deadlines (set/complete) | ✅ | ✅ | ✅ | ❌ | ❌ | read |
| Verify deadline | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Documents | case access | case access | case access | member cases | ❌ | ❌ |
| Templates | ✅ | ✅ | read | read | ❌ | ❌ |
| Approve drafts | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Audit log | ✅ | ✅ | ❌ | ❌ | ❌ | ✅ |
| Manage team roles | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |

Clients (role `client`) have no portal in this build, so they see nothing.

## 6. Key flows

1. **Intake → client → case**: inquiry logged → conflict check run on the names → consultation booked → inquiry converted to client → case opened (reference auto-generated, parties recorded, timeline started).
2. **Hearing → deadlines**: hearing recorded with outcome and next date → checklist tracked → deadlines created per case → dashboard and ICS feed show what is due.
3. **Deadline control**: lawyer marks complete → a different senior user (partner/lawyer) verifies → records keep who did both and when.
4. **Drafting**: template chosen → placeholders filled from the case record → draft submitted → partner approves → export (Word-compatible HTML or print-to-PDF). Export refuses anything not approved.
5. **Audit**: every insert/update/delete on sensitive tables writes `old`/`new` JSON with the actor.

## 7. Known limitations (stated up front)

- No AI features in this build. The proposal makes research and drafting AI outputs depend on licensed sources and lawyer review; these need a provider decision first.
- No billing, accounting or client-funds ledger yet (Phase 2).
- Holiday calendars and automatic escalation emails are not built. Overdue items are flagged on the dashboard and calendar.
- Email reminders: a daily Vercel Cron job (`/api/reminders`) emails the assigned lawyer 7, 3 and 1 days before hearings and pending deadlines. Each reminder is logged in `reminders_sent` so it is sent once. The database functions `due_reminders` and `mark_reminder_sent` check the job secret stored in Vault (migration `0003_reminders.sql`).
- Export is Word-compatible HTML (opens in Word); true `.docx` generation needs a library choice.
- SMS and WhatsApp reminders are not built. Email reminders are built (see above); the calendar ICS feed is an additional channel.
