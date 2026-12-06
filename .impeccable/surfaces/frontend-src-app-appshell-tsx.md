---
version: 1
slug: "frontend-src-app-appshell-tsx"
primary_target: "frontend/src/app/AppShell.tsx"
related_targets: ["frontend/src"]
---

# App shell and working screens

Scope: the whole authenticated app (shell, list screens, queues, dashboards, dialogs). Visitor mode: Operate.

Audience and job: PICs doing high-volume outreach over large prospect lists; procurement clearing the validation queue; operations on contracts and pickups; admin across all silos. Desktop, laptop and phone. The workflows are fixed; navigation may be regrouped by role.

Chosen direction: "From your references", picked by the user on 2026-12-06 from their own Pinterest references (brand/references/01-03). Uxerflow is the main reference, Kravio is secondary, and the dark dashboard sets the dark mode only.

Memorable moment: selecting rows brings up the floating bulk-action bar, and every list pages through all of its records.

## Direction contract

THESIS: A calm, modern work tool whose tables do the talking. It refuses the dashboard-template default: no hero banners, greetings, gradient KPI cards, glows, or a colour on every number.

OWN-WORLD:
- Shell: a light grey frame #EEEFF1 holding one white rounded working panel (14px), with the sidebar on the frame.
- Inks: #18181B ink, #52525B secondary, #E4E4E7/#EFEFF1 hairlines.
- Actions: black primary buttons. Container Blue #315EF6 is the only accent, used for the active nav marker, selection, toggles and the current page.
- Type: Geist with tabular figures.
- Status: dot + text.
- Dark mode: Yard Navy surfaces with white pill buttons.

STORY: The user lands on their list or queue, filters or searches across every record (server-side), selects rows and acts on them from the bulk bar, and opens a record without losing their place.

FIRST VIEWPORT (Prospect clients):
- Sidebar: workspace card, ⌘K search, groups (Today / Sales / Procurement / Operations / Admin) with counts, the active page as a white pill with a blue marker, and a user card at the bottom.
- Panel header: breadcrumb and title on the left; icons and Import plus a black "+ New prospect" on the right.
- Toolbar: view menu, filter, sort and the statistics toggle on the left; Copy for RingCentral and Export on the right.
- Stats: one 4-cell strip.
- Table: a checkbox table with sortable headers and frozen Company and Contact columns.
- Selection: a floating bulk bar with real pagination below.
- The primary action is top-right.

FORM: a grounded direction from the user's references, not on the rolled list; seed:17fef1c69ad87a24

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Orange instead of blue as the accent was offered; the user has not asked for it.
- The dark-mode sketch is pending.
- The phone layout for tables is to be designed: record lists replace grids under about 640px.
