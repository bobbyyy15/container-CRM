# Handoff: joining the Container CRM work

Written 2026-12-06 for the new groupmate. It covers how the system fits together, the rules the code
follows, and the tasks assigned to you. Read sections 1 to 3 once. Section 4 is your work list.

## 1. Get it running

Follow **Local setup** in the [README](../README.md). In short:

```powershell
npm run install:all          # backend and frontend, from their lockfiles
copy backend\.env.example backend\.env   # then ask the team for the real values
npm run dev                  # frontend http://localhost:8443, API http://localhost:3001/api/health
npm run check                # typecheck, build and all tests: run this before every push
```

- Use **npm**, not pnpm. `frontend/pnpm-lock.yaml` is a stale leftover.
- Never commit `.env` files or any key. The backend runs with the Supabase **service role**, so a leaked
  backend key gives full database access.
- Local database work needs **Docker Desktop**. Run `npx supabase start`, then `npx supabase db reset`.

## 2. How the system fits together

The pipeline is `Prospect -> Warm Lead -> Inquiry -> Validation -> Quotation -> Sale -> Customer ->
Contract -> Pickup`. There are four roles: **admin**, **sales_manager**, **procurement** and
**operations**.

| Part | Where | Notes |
|---|---|---|
| Frontend | `frontend/src` | React 19 + Vite. Screens are in `features/<area>/`, data hooks in `hooks/`, and row mapping in `hooks/mappers.ts`. |
| Routing | `frontend/src/app/route.ts`, `AppShell.tsx` | Each screen has a path (`/prospects`, `/sales-tracker`). The sidebar lives in `app/navigation.ts`. |
| API | `backend/src` | Express. `routes/` (with role gates), then `controllers/` (zod validation), then `services/` (data). |
| Database | `supabase/migrations` | Numbered migrations. Multi-step changes are `SECURITY DEFINER` SQL functions called through `supabaseAdmin.rpc(...)`. |
| DB types | `backend/src/types/database.types.ts` | Generated. Nothing imports it yet (see task 5). |
| Tests | `backend/src/**/*.test.ts`, `frontend/src/**/*.test.ts` | Backend uses `node:test` + tsx; frontend uses vitest. Both are pure-logic tests with no network. |
| CI | `.github/workflows/ci.yml` | Builds, typechecks and tests both apps on `main`, `ken` and `denrei`. |

The business rules are in [SYSTEM_FLOW.md](SYSTEM_FLOW.md). Deployment steps are in
[DEPLOYMENT.md](DEPLOYMENT.md).

## 3. Rules the code follows

1. **Row-level security does not protect the API.** The backend uses the service role, so every
   handler that changes a record checks ownership in code. An admin may act on anything; everyone
   else may act only on records whose `pic_id` is their own PIC. Use `assertOwnsRecord` from
   `backend/src/services/ownership.ts`. Do not skip it on a new endpoint.
2. **Every screen is scoped by role.** A sales manager sees their own PIC's data, and an admin sees
   everyone's (lists accept `pic_id=all` or a PIC id). Keep it that way when you add a list or a
   report.
3. **Migrations are append-only.** Never edit one that has been applied: add a new numbered file.
   Test it locally (`supabase db reset`) before anyone runs `npx supabase db push --linked`, which
   writes to the **production** project. Push only with the team's agreement. After a push, run
   `npm --prefix backend run db:types` and commit the regenerated types.
4. **Notifications never fail the action.** A failed notification is logged, and the user's action
   still succeeds. Nobody is notified about their own action. See `services/notify.service.ts`.
5. **Keep the logic out of the screens.** Rules that need no React live in their own module, with a
   test beside it. Examples: `sheetGrid.ts`, `copyContacts.ts`, `import-modes.rules.ts`,
   `deliverability.rules.ts`. Follow that pattern.
6. **Styling uses Denrei's design system** in `frontend/src/index.css`: `page-header`, `stat-strip`,
   `chart-card`, `crm list` tables, `status ok|warn|bad|info|off`, and `bulk-bar`. Reuse those
   classes instead of inline colours.
7. **Line endings are mixed (CRLF and LF).** Keep each file's existing endings, so diffs show real
   changes only.

## 4. Your tasks

These are in priority order. Each one ends in something you can show: a pull request, a checked
box, or a bug list. Ask before you change anything in section 5.

### Task 1: Click through the whole app in a browser, and file bugs

A lot changed recently and has only been typechecked, never used. Log in once as each role (ask for
test accounts) and try the following:

- **Prospect sheet:**
  - Select cells, then Ctrl+C / Ctrl+V. A single value should fill the selection.
  - Delete should clear cells; typing on a cell should start editing it.
  - Enter and Tab should save and move on.
  - Drag a column edge to resize it; right-click a header to sort, filter and freeze.
- **Import** (Prospects, then Import):
  - Try every mode (Append, Update matching, Replace existing, Fill empty only) on a small test
    sheet.
  - Check what each mode changes.
- **Inquiries:** Mark lost (it asks for a reason), then confirm the reason appears in Reports, then
  Inquiry funnel, then Loss reasons.
- **Deliverability:** paste a few emails and numbers with each outcome. Only the removal outcomes
  should add to Opt-outs.
- **Catalog** (as admin): add an entry, then delete it. Deleting one that is in use should be
  refused.
- **Service territories:** enter a state that is outside them on a record. You should see a warning,
  but the record must still save.
- **Notifications:** record a sale or contract and check that the other side is notified.
- **URLs:** open a screen, reload the page, use Back and Forward, and paste a screen URL into a new
  tab.
- **Every restyled screen, on a phone-width window as well.**

Write each bug down with steps, what you expected, what happened, the role you used, and a
screenshot. Fix the small ones yourself, one pull request each.

### Task 2: Finish the deployment checklist

Work through [DEPLOYMENT.md](DEPLOYMENT.md), section 5:

- production environment variables;
- the production `GOOGLE_REDIRECT_URI` added to the Google Cloud OAuth client;
- real values on the **Daily Targets** screen (they are all zero, so the dashboards look empty);
- one real test of each export: PDF, Excel and Google Sheets.

Tick each box in the file as you finish it. Ask the team for access to Vercel, Supabase and Google
Cloud; do not use someone else's login.

### Task 3: Database tests (needs Docker)

There are only two SQL smoke files in `supabase/tests`. Add **pgTAP** tests that run against a local
`supabase db reset`:

1. **`mark_inquiry_lost`** (migration 074). It needs a reason; it refuses an inquiry that is already
   Lost or Converted; it closes the inquiry's open quotations as Rejected; and it writes an
   `inquiry_lost` domain event. Migration 074 went to production on 2026-12-06 without a local
   Docker run, so test it first.
2. **`process_prospect_import_batch`**. It handles duplicates for the same PIC, rows marked Removed,
   conflicts across several companies, and chunked batches that share one batch id.
3. **RLS policies** on the pipeline tables, for a user who is not the record's owner.

Add a CI job for them once they pass locally.

### Task 4: Bring the docs up to date

- [PROJECT_STATUS.md](PROJECT_STATUS.md) stops around migration 019; the latest is 074. Update it
  from the migration list and `git log`.
- `CUSTOMERS_MODULE.md` still calls Contracts and Pickups unbuilt. `OPERATIONS_MODULE.md` still says
  not to build Inventory, which now exists. Fix both.
- `ACCOUNT_MODULE.md` and `CUSTOMERS_MODULE.md` exist twice, in the repo root and in `docs/`. Keep
  the `docs/` copy, merge in anything the root copy has that it lacks, and delete the root copy.
- In [SYSTEM_FLOW.md](SYSTEM_FLOW.md), check each item under "Authorization gaps and divergences in
  current code" against the code. Remove the ones that are fixed.

### Task 5: Type the database client

Pass the generated types to the Supabase client in `backend/src/config/supabase.ts`
(`createClient<Database>(...)`). Fix the type errors this shows, one service at a time, in small
pull requests. Expect real bugs among them, such as wrong column names: that is the point of the
task.

### Task 6 (when 1 to 4 are done): more frontend tests

The frontend has 25 vitest tests, all on pure modules. Good next targets are
`hooks/mapPipelineRow.ts`, the remaining mappers in `hooks/mappers.ts`, and the parsing in
`features/import/prospectImport.ts`.

## 5. Ask before touching these

- **Anything that writes to the production database:** `db push`, the SQL editor, or bulk data
  fixes.
- **Decisions the team has already made:**
  - sales and quotations keep **one line each** (no `sale_items`);
  - service territories **warn only** and never block saving;
  - the grid is the **custom one**, extended, not AG Grid.
- **Open questions that are not code:**
  - RingCentral access (see [RINGCENTRAL_INTEGRATION.md](RINGCENTRAL_INTEGRATION.md));
  - whether to adopt the longer inquiry and quotation status lists from the original spec.
- **Pushing to `main`** or another person's branch. Work on your own branch and open a pull request.

## 6. Known gaps (not yours unless you are assigned one)

- Import's Update, Replace and Fill-empty runs are not written to import history: the history table
  only accepts Append's statuses. Recording them needs a migration.
- Two-way Google Sheets sync has not been started; the one-way export works.
