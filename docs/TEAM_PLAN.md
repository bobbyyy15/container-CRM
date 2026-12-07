# Team plan: who does what

Proposed 2026-12-06. Edit the names and lanes if the team agrees on something else.

The work is split by **folder**, not by feature. Each person owns a set of files, so two people
are almost never editing the same file at the same time. That is what keeps merge conflicts away.

## 1. Lanes

| Lane | Person | Owns these files | Work |
|---|---|---|---|
| **A. Backend and database** | Bree (Ken branch) | `backend/src/**` except test files, `supabase/migrations/**` | Items 1, 2, 5, 7 below |
| **B. Screens and styling** | Denrei | `frontend/src/index.css`, `frontend/src/components/**`, the look of every `frontend/src/features/**` screen | Items 8, 9, 10 below, and the UI bugs from QA |
| **C. Quality and release** | Drex | `supabase/tests/**`, new `*.test.ts` files, `docs/DEPLOYMENT.md`, the bug list | Items 3, 4, 6 below ([HANDOFF.md](HANDOFF.md) tasks 1 to 4) |

The split is fair by effort, not by item count:

- **Lane A** has the largest single items: the Google Sheets sync and typing the database client.
- **Lane B** carries every UI bug that QA finds.
- **Lane C** is new to the code, so its work is the kind that teaches the system: testing it,
  releasing it, and writing tests.

## 2. What is not done, and what needs fixing

| # | Item | Size | Lane | Notes |
|---|---|---|---|---|
| 1 | Import history for Update, Replace and Fill-empty imports | M | A | **Done.** Migration 075 is in production (2026-12-06). Drex's pgTAP tests cover it (HANDOFF task 3). |
| 2 | Type the backend Supabase client (`createClient<Database>`) | M | A | **Done.** Found one real bug: blocking a company never suppressed its customer-account contacts. |
| 3 | Browser QA of every screen, every role, phone width | M | C | Nothing has been clicked through since the big merge. File bugs; do not fix other lanes' files. |
| 4 | pgTAP tests: `mark_inquiry_lost` (074) first, then the import function, then RLS | M | C | 074 reached production without a local run. |
| 5 | Two-way Google Sheets sync | L | A | **Code done** (Prospects → Google Sheet → Sync now; CRM wins conflicts and lists them). Migration 076 is in production; needs one real test with a Google account. |
| 6 | Deployment checklist (`DEPLOYMENT.md` §5), real Daily Targets values | S | C | The dashboards look empty until targets are set. |
| 7 | Companies and Contacts screens | M | A, then B | **Done** (Lists → Companies, Contacts; migration 077 in production). Browser-checked 2026-12-07 as admin, PIC and account owner, desktop and phone width. Denrei may restyle the new screens in `features/directory/`. |
| 8 | Split `PipelineDialogs.tsx` (1522 lines) and `ProspectSheet.tsx` (1380 lines) into smaller files | M | B | These two files cause most conflicts. Split them only when nobody has open work in them. |
| 9 | Confirm whether `frontend/pnpm-lock.yaml` is still needed (Figma Make) | S | B | npm is the real package manager. Delete the file if Figma Make does not need it. |
| 10 | Old `App.tsx:NNN` line references in `SYSTEM_FLOW.md` | S | B | 17 references point at the pre-split `App.tsx`. Replace them with the `features/` file. |

**Waiting on a decision, not code:** RingCentral access (call and text tracking is manual until
then), and whether to adopt the spec's longer inquiry and quotation status lists. Raise both with
the client.

**Fixed while writing this plan:**

- Giving a user a new PIC failed when their old PIC was inactive. It now checks only for an
  active PIC (`admin.controller.ts`).
- `ACCOUNT_MODULE.md` §7 said the user-to-PIC link was never built. It is built.

## 3. Rules that prevent conflicts

1. **One branch per person.** Lane A works on `ken`, lane B on `denrei`, and lane C on its own
   branch. Nobody commits to another person's branch.
2. **Stay in your lane's files.** If you need a change in someone else's file, ask them, or open
   a small pull request and tell them first. A bug you find in another lane goes on the bug list,
   with steps to reproduce.
3. **Shared files have one owner each.** Anyone else changes them only after telling the owner:

   | File | Owner |
   |---|---|
   | `frontend/src/app/navigation.ts`, `AppShell.tsx`, `route.ts` | A (new screens are rare; announce them) |
   | `frontend/src/index.css` | B |
   | `frontend/src/hooks/mappers.ts` | A |
   | `README.md`, `docs/PROJECT_STATUS.md` | A |
   | `.github/workflows/ci.yml` | C |

4. **New files beat edits.** Put new logic in a new module with its own test. Two new files
   never conflict.
5. **Pull every morning, merge small and often.** Run `git pull` (or merge `main` into your
   branch) before you start. Open pull requests of a day's work, not a week's.
6. **Migrations are numbered by lane A only.** That stops two people from both writing "075". Lane C
   writes tests against migrations; it does not add new ones.
7. **Run `npm run check` before every push.** CI runs the same checks.
8. **Do not reformat files you are not changing.** Line endings are mixed (CRLF and LF), and a
   whole-file reformat shows as a conflict on every line. Fixing that with a `.gitattributes` is a
   one-time team step. Do it only when every branch is merged and nobody has open work.
