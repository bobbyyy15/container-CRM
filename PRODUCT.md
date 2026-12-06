# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

The app is responsive and has to work properly on desktop monitors, laptops (1280–1440px) and phones. Phones are not just tolerated.

## Users

Container CRM is used by a small sales operation at a US company that resells shipping containers. It has one primary audience: the team that runs that pipeline every day.

- **Sales managers ("PICs", persons in charge).** Carl, Ken and Denrei today. Each owns a silo of prospects and leads.
  - They do email, call and text outreach in volume, often around 100 touches a day.
  - They turn replies into warm leads and inquiries, and then into quotations and sales.
  - One PIC can hold more than 16,000 active prospects.
- **Procurement.** Clears the inquiry validation queue by checking each requested container size, condition and quantity against sellable yard stock. They approve the inquiry, or reject it with a reason and an alternative.
- **Operations.** Runs inventory (depot stock imported from Excel), customer contracts and pickups.
- **Admin.** Sees across every PIC silo, manages users, roles, targets, territories and settings, and reads the analytics.

These people use the app at their desks, on laptops, and on phones away from a desk. On a phone they look up a contact, log a call, check stock or update a pickup.

## Product Purpose

The app replaces the spreadsheets the team used to run sales on, with one connected pipeline:

`Prospect → Warm Lead → Inquiry → Procurement Validation → Quotation → Sale → Customer → Contract → Pickup`

Every stage can also be entered by hand: a manual warm lead, a standalone inquiry or a manual sale.

Success looks like this:
- PICs spend their time on outreach rather than bookkeeping.
- Procurement clears the queue quickly and safely.
- Nothing quotable is lost between stages.
- The numbers on the dashboards match the records behind them.

The CRM is a CS413 class project (Angeles, Brual et al.) built for this client.

## Positioning

The CRM is built around this team's actual workflow, not a generic CRM's. That workflow includes:
- PIC data silos.
- A procurement validation gate that checks real sellable yard stock before anything can be quoted.
- Container-specific specs: size, condition and category from the catalog.
- Workflows shaped by RingCentral copy formats.
- A shared suppression list, called the Removed sheet.
- Daily outreach logging against targets.

The workflows were designed with the client. They are the product's core, and they are kept.

## Operating Context

- **Spreadsheet habits.** The team came from spreadsheets. Prospects are imported or bulk-pasted from Excel, and users expect grid behaviour: keyboard navigation, cell editing, multi-cell copy, and density control.
- **Outreach tooling.**
  - Phone numbers and contacts are copied into RingCentral.
  - Email goes out through the CRM via connected Google accounts.
  - Replies are counted by hand in Daily Tasks, because the CRM cannot read mailboxes.
- **Inventory.** Depot inventory arrives as Excel sheets.
- **Contracts.** They are generated from sales, and pickups are tracked on them: Pending → Scheduled → Confirmed → Picked Up, with Overdue derived from the date.
- **Live updates.** Changes show up in real time for the whole team.

## Capabilities and Constraints

- **Stack.** React 19 + Vite + Tailwind v4 frontend; Express + Supabase backend. Roles: admin, sales_manager, procurement, operations. The backend enforces PIC scoping.
- **Domain terms to keep:** Prospect Client, Warm Lead, Inquiry, Validation, Quotation, Sale, PIC, sellable / reserved / physical stock, As-Is / Brand New / etc. (catalog conditions), Removed (suppression).
- **Workflow steps and business rules are fixed.** The rules are in `docs/PROJECT_STATUS.md` and `docs/SYSTEM_FLOW.md`, and redesigns must not remove or reorder them. Navigation and information architecture may be simplified around them.
- **Data scale.** There are about 17,000 active prospects. Lists currently fetch the newest 500–1,000 rows, and the UI must say so when a list is truncated.
- **Undecided:** a dark mode preference and its persistence.

## Brand Commitments

- **Name:** Container CRM.
- **Logo:** the Stack C logo kit in `brand/logo-kit/` is final and is to be used in the app: sidebar, login and favicon. The rules are in `brand/logo-kit/GUIDELINES.md`.
- **Look and feel (chosen by the user on 2026-12-06):** a calm, modern work tool, held to the craft level of the references in `brand/references/`. The main reference is a product-table admin (Uxerflow); a support dashboard (Kravio) is secondary; a dark dashboard sets dark mode only. They set the quality bar. They are not layouts to copy.
- **Voice:** plain and honest about what the system can and cannot do. Example: "The CRM can send mail but cannot read your mailbox."

## Evidence on Hand

- Real operational data: prospects, leads, inquiries, quotations, sales and the catalog in Supabase.
- Docs in `docs/`, including the system flow, project status and module docs.
- The client brief `Container_CRM_Project_Details.pdf`.
- The logo kit in `brand/logo-kit/`.
- No testimonials, metrics or client name are approved for display. Do not invent any.

## Product Principles

1. **The work is the interface.** Records, queues and the next action come first. Decoration, greetings and showcase cards never take that space.
2. **Spreadsheet-grade speed.** Dense, keyboard-first tables are what this team expects, on every list screen, not just one.
3. **Numbers you can trust.** Every count states its scope (mine or all, active or all, which period), and the same metric matches on every screen.
4. **Safe at the moments that matter.** Approving without stock, changing someone's role, deleting and bulk imports all get confirmation or undo. Routine edits don't.
5. **Works wherever the team is.** Desktop and laptop are for full work. On a phone the essential lookups and quick actions still work properly.

## Accessibility & Inclusion

- Target WCAG 2.2 AA:
  - Text contrast of 4.5:1 or more.
  - Visible focus indicators.
  - Full keyboard operation, including dialogs and menus.
  - Status is never shown by colour alone.
- Respect `prefers-reduced-motion`.
