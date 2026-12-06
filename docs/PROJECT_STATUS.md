# Container CRM — Project Status

Living document. Tracks what is actually built and verified, the business rules the team has
settled, and what is still open. Update it whenever the flow changes.

Last updated: 2026-12-06. Production database: migration 077, nothing pending.

---

## 1. The pipeline, as it works today

```
Prospect → Warm Lead → Inquiry → Validation → Quotation → Sale → Customer account → Contract → Pickup
```

Each stage also supports **manual entry**, so a record does not have to come from the stage
before it: manual Prospect, manual Warm Lead (no source prospect), manual Inquiry (linked to a
Warm Lead or standalone), and manual Sale (no quotation).

- **Validation.** Every inquiry goes to Procurement's queue to be approved, or rejected with a
  structured alternative, before it can be quoted (migrations 031–032).
- **A Warm Lead never disappears when it gets an Inquiry.** It stays in the active list and can
  have several inquiries over time (`inquiries.source_warm_lead_id`). A Prospect that converts
  *does* leave the active Prospect list; it is kept with `lifecycle_status = 'converted'` and is
  visible through the status filter (§3).
- **Inquiries can close without a sale.** Procurement can reject one; a salesperson can mark an
  open one **Lost** with a reason (migration 074), which also closes its open quotations. Loss
  reasons feed the Inquiry funnel and the Monthly Report.
- **Customer accounts** come from won sales. An account is **Active** if it bought in the last
  three months, otherwise **Floating**. One company can hold several accounts (migration 072).
  Masterpay holds payment dates; Sales Tracker reads them through.
- **Contracts** are raised against won sales and allocate stock; **Pickups** track collection.

## 2. Domain model clarification

Prospect Client, Warm Lead, and Inquiry are three different record types, not the same thing
with different labels:

| Entity | Represents |
|---|---|
| **Prospect Client** | A company/contact that hasn't meaningfully engaged yet. |
| **Warm Lead** | A company/contact that has shown interest, replied, or previously inquired. |
| **Inquiry** | A specific request for container units or related services. One Warm Lead can have several Inquiries. |

Company and Contact records stay shared/authoritative across all of this (see
`find_or_create_company_contact` in migration 016/019) — manual entry on any stage
matches-or-creates the same underlying `companies`/`contacts` rows the automated pipeline uses,
so the same company doesn't end up duplicated depending on which door it came in through.

## 3. Prospect Client status filter

`GET /leads/prospects?status=active|converted|removed|all` (frontend: a dropdown next to the
other Prospect filters). Default is `active`. The Prospect Clients module still shows
un-converted prospects by default, matching the "primarily shows prospects who haven't
converted" rule — Converted/Removed/All are opt-in views for when you need them.

## 4. Manual entry fields, by module

**Prospect Client** (`POST /leads/prospects`) — Company, Contact person, Phone, Email, PIC,
Category (dropdown: Proceed/Removed), SMS Deliverability (dropdown: Call/Text, Calls Only, Text
Only), Industry (dropdown: Containers, Farms, Construction, Trucking, Logistics, Storage,
Others-with-specify — **not required**), Service Location (free text), Country, State/Province,
City, Date Added (manual, defaults to now if omitted).

**Warm Lead** (`POST /leads/warm-leads`) — Company, Contact person, Phone, Email, State/Province,
Country, PIC, Notes, Previous-inquiry indicator (checkbox, for "they inquired before but we don't
have the record"), Source (free text), Follow-up date, Follow-up notes. At least one of Contact
person / Phone / Email is required (a Warm Lead needs *some* way to reach the person — see §6).

**Inquiry** (`POST /leads/inquiries`, or `POST /leads/warm-leads/:id/create-inquiry` when
starting from a Warm Lead) — Company, Contact person, Phone, Email, PIC, State/Province, Country,
Container size, Container condition (both dropdowns off the real catalog), Quantity, Asking
price (optional), Inquiry details, Special requirements, Remarks, Follow-up date, Needed-by date,
Status (server-managed), Source Warm Lead (when applicable — omit for a standalone inquiry).
State/Province/Country default to the linked Warm Lead's values when not given explicitly, but
can be overridden per inquiry — a delivery location isn't always the company's registered address.

**Sale** (`POST /deals/sales`, manual — separate from the existing
`POST /deals/quotations/:id/convert-to-sale`) — Company, Contact person, Phone, Email, PIC,
Units, Buying cost, Revenue, State/Province, Country. `quotation_id` is left `NULL` for a manual
sale; `gross_profit` is still computed server-side the same way as a quotation-sourced sale.

## 5. Shared removal / deliverability system

One shared system, not per-module: `removed_entries` (suppression by company/contact/normalized
email/normalized phone) and the deliverability mapping both apply uniformly regardless of which
screen triggered the removal. `remove_pipeline_entry(stage, entity_id, actor_id, reason)` now
covers `prospect`, `warm_lead`, `inquiry`, **and `quotation`** (see §7 for why). Sale intentionally isn't part of this: "remove" there would mean
suppressing a company from all future outreach, which doesn't follow from voiding one sale
record — if you need to correct/void a bad Sale entry, that's a different, not-yet-built feature
(flag it if you want it).

Deliverability now applies each outcome's own rule (migration-free, `deliverability.rules.ts`):
only removal outcomes add to the shared list; the others narrow a prospect's SMS deliverability
or flag its email with a warning.

## 6. What is built

| Area | State | Where |
|---|---|---|
| Pipeline: prospects, warm leads, inquiries, quotations, sales | Built, hosted e2e tests | `features/prospects`, `inquiries`, `quotations`, `sales` |
| Spreadsheet grid on Prospects / Warm Leads | Built: multi-cell select, copy, paste and fill, clear, type-to-edit, Enter/Tab, resize, sort, column filters, frozen columns | `features/prospects/ProspectSheet.tsx`, `sheetGrid.ts` |
| Imports | Built: chunked append with import history; Update matching, Replace existing and Fill empty only (matched by email or phone); sales import | `features/import`, `services/import-modes.*`, `sales-import.ts` |
| Companies and Contacts | Built: directory of the companies and contacts your PIC works (admin: all); company detail with contacts and your own pipeline records; edit by admin or account owner | `features/directory`, `services/directory.service.ts` |
| Inquiry validation (ticketing) | Built, hosted e2e tests | `features/procurement` |
| Inventory | Built, hosted e2e tests | `features/inventory`, `docs/OPERATIONS_MODULE.md` |
| Container catalog | Built: admins add entries and delete unused ones (no rename: stock matches by name) | `features/catalog`, `services/catalog.rules.ts` |
| Customer accounts, Active clients, Masterpay | Built | `features/customers`, `features/masterpay` |
| Contracts, Pickups | Built | `features/contracts`, `features/pickups` |
| Outreach: Contact Outreach sheet, Gmail compose and bulk send, copy formats, daily log | Built | `features/outreach` |
| Removed list (opt-outs) and deliverability outcomes | Built | `features/outreach/RemovedSheet.tsx`, `Deliverability.tsx` |
| Service territories | Built; records outside them get a warning, never a block | `features/territories`, `lib/territories.tsx` |
| Notifications | Inquiry validation, sales to Operations, contracts, alternatives | `services/notify.service.ts` |
| Dashboards and reports | Overview (period switch, comparisons, cohort conversion), PIC performance (admin), best clients, profit, inquiry funnel with loss reasons and special arrangements, state / province, monthly report | `features/dashboard`, `features/analytics`, `features/reports` |
| Access control | Role gates on every route; ownership checked in code for every pipeline action (`services/ownership.ts`); RLS data silos (migrations 020–022) | `backend/src` |
| URLs | Every screen has its own path; Back / Forward work | `app/route.ts` |
| Tests | Backend 130 (`node:test`), frontend 25 (vitest), hosted e2e scripts in `backend/src/e2e` | |

## 7. Decisions the team has made

- **Sales and quotations keep one line each.** No `sale_items` table.
- **Service territories warn only.** They never stop a record from being saved.
- **The grid is the custom one, extended.** AG Grid and `react-data-grid` were not adopted.
- **Quotations can be removed** through the shared removal system: the quotation is marked
  Rejected and its company/contact go to the suppression list. This was a judgment call on an
  ambiguous instruction ("remove module must be added"); raise it if it is wrong.
- **Active clients** means customer accounts that bought in the last three months, not
  companies that bought in the selected period.

## 8. Still open

- **Needs a product decision:** RingCentral access scope (`docs/RINGCENTRAL_INTEGRATION.md`);
  whether to adopt the spec's longer inquiry and quotation status lists.
- **Applied without a local test:** migrations 074 to 077 went to production on 2026-12-06 and 2026-12-07
  with the team's agreement but no local Docker run. Drex's pgTAP tests cover them first.
- **Testing:** no pgTAP / RLS tests yet. See `docs/HANDOFF.md`. (The backend client is typed
  with the generated database types since 2026-12-06.)
- **Deployment checklist:** production env vars, the Google redirect URI, Daily Targets values
  and a real test of each export (`docs/DEPLOYMENT.md` §5).

## 9. Migration log

| Migrations | What they did |
|---|---|
| 001–011 | Base schema, pipeline and deals, security foundation, transactional conversions, lifecycle rules, suppression, audited imports. |
| 012–019 | Quotation re-quote and status guard; manual entry on every stage; Warm Lead keeps several inquiries; contact fallback names. |
| 020–022 | RLS data silos and the admin / sales_manager / procurement / operations roles. |
| 023–027 | Customer accounts view, contracts, PIC created per user, dashboard analytics. |
| 028–030 | One active PIC per profile; bulk removed entries. |
| 031–032 | Inquiry ticketing, notifications, structured alternatives. |
| 033 | Inventory. |
| 034–035 | Daily targets, service territories, activity log; Monthly Report. |
| 036–038 | Sequential document numbers, guarded fulfilment, sellable stock lookup. |
| 039 | Supabase Realtime publication (replaced the self-hosted socket server). |
| 040–052 | Removed-list details and dedupe, identity-first client lookup, non-linear pipeline origins, query indexes, auto-converting prospects downstream, company-level removal, restore. |
| 053–055 | Deleting pipeline entries, auto-logged emails, normalizer grants. |
| 056–064 | Account ownership by earliest won sale; import fixes (skipped rows, PIC assignment, same-company duplicates, per-PIC prospects, chunked batches); dashboard sizes by units. |
| 065–071 | Bulk delete, foreign-key indexes, manual sale details and numbering, inquiry city, Sales Tracker fields. |
| 072–073 | Customer accounts and Masterpay; first-transaction contact lookup. |
| 074 | `mark_inquiry_lost`. |
| 075 | Import history for the Update, Replace and Fill-empty import modes (`record_prospect_update_batch`). |
| 076 | `google_sheet_links`: two-way Google Sheets sync for Prospects. |
| 077 | Company and contact directory functions for the Companies and Contacts screens. |
