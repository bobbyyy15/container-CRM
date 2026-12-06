# Container CRM — Logo Guidelines

## 1. The logo

**Idea:** three stacked containers form the letter C, a book of accounts built block by block.

| Version | Use it for | File (in `digital/`) |
|---|---|---|
| Horizontal (primary) | Headers, login screen, documents, email signatures | `horizontal/containercrm-horizontal.svg` |
| Stacked | Square or narrow spaces, splash screens, slides | `stacked/containercrm-stacked.svg` |
| Symbol | Sidebar, avatars, app icon, anywhere the name is already shown | `symbol/containercrm-symbol.svg` |
| Symbol, small cut | Anything shown at 32 px or smaller, including the favicon | `symbol/containercrm-symbol-small.svg` |
| Wordmark | Only where the symbol is shown separately nearby | `wordmark/containercrm-wordmark.svg` |

Use SVG wherever you can and PNG only where SVG isn't accepted. Every version comes in full colour, black, white
and Container Blue. `-reversed` files are thinned slightly for dark backgrounds, so use them on dark backgrounds
instead of the plain white export when the logo is the focus.

## 2. Clear space

Leave at least **one block** of empty space on every side. A block is the width of the symbol's middle
(spine) block: one quarter of the symbol's width. The space scales with the logo. Text, edges and other graphics
stay outside it.

## 3. Minimum size

| Version | Screen | Print |
|---|---|---|
| Horizontal | 120 px wide | 30 mm wide |
| Stacked | 64 px wide | 18 mm wide |
| Symbol | 20 px (below that, use the small cut) | 6 mm |
| Symbol, small cut | 16 px | 4 mm |

## 4. Colour

| Name | Role | HEX | RGB | CMYK | Pantone (nearest) |
|---|---|---|---|---|---|
| Container Blue | Symbol, accents | `#315EF6` | 49 94 246 | 80 62 0 4 | No exact match: proof 2726 C / 2727 C against a swatch book |
| Yard Navy | Wordmark, dark backgrounds | `#0B0D1A` | 11 13 26 | 58 50 0 90 | Black 6 C |
| White | Reversed logo, space | `#FFFFFF` | 255 255 255 | 0 0 0 0 | — |

These are the app's existing `--brand` and `--sb-bg` colours, so the logo and the UI always match.

**Contrast:** Blue on white 5.2 : 1 · Blue on Navy 3.7 : 1 (fine for the symbol, too low for small text) ·
White on Navy 19 : 1.

**Approved pairs:** full colour on white or light grey · reversed (white) on Navy · white on Container Blue ·
black on white for one-colour print · Blue symbol + white wordmark on Navy (the app sidebar).

## 5. Typography

- The wordmark is **Inter ExtraBold** ("Container") and **Inter Regular** ("CRM"), drawn as outlines and kerned.
  Use the files and never retype it.
- The UI and documents use Inter (300–800). Fallback stack: `system-ui, -apple-system, sans-serif`.
- Licence: Inter is under the SIL Open Font License, so logo and commercial use are allowed.

## 6. Don'ts

- Don't stretch, squash, rotate or tilt the logo.
- Don't recolour it outside the palette, and don't add gradients, shadows, outlines or glows.
- Don't change the gaps between the three blocks, or move the blocks.
- Don't use the large symbol below 20 px. Switch to the small cut.
- Don't resize or rearrange the parts of a lockup, and don't retype the wordmark.
- Don't place it on a busy photo without a solid Navy or white panel behind it.

## 7. Web icons

`digital/symbol/` contains `favicon.ico`, `favicon.svg`, 16/32/48 px favicons (all from the small cut),
`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png` and `site.webmanifest`.
`head-snippet.html` holds the `<head>` tags to paste into `frontend/index.html`.
