---
version: 1
slug: "features-settings-userprofilesettings-tsx-359451e9"
primary_target: "frontend/src/features/settings/UserProfileSettings.tsx"
related_targets: []
---

# Account settings

Scope: frontend/src/features/settings/UserProfileSettings.tsx (screen 'profile-settings'). Mode: operate. Visited rarely: set up once, then occasionally.
Job: change your own picture, name, phone, password, theme; sign out other devices; see Gmail status. All current features stay. Must read as a sibling of System settings (same tokens, type, row language).
User complaints that drove the redesign: too much empty space on laptops; the picture felt buried inside a form box.

## Direction contract

THESIS: The page opens on who you are, not on a form. It refuses the stacked bordered-card settings default; identity leads, settings follow as quiet labelled rows.

OWN-WORLD: The app's world unchanged: Geist, white working panel, zinc neutrals, Container Blue only for focus and the role tag. Rows separated by hairlines, no section cards. Large rounded-square avatar with a white ring.

STORY: The visitor sees their picture, name, role, email, username and PIC at a glance, changes what they need in one row, and leaves.

FIRST VIEWPORT: A full-width identity band in the quiet fill (s2): 96px avatar, 24px name with role tag, facts line, picture actions on the right. Below, sections as a 280px title column beside label-left rows spanning the width.

FORM: Identity header with labelled rows; grounded list position 5 (dealt), seed:702564f8a0a95455.

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
