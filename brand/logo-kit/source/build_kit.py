"""Build the Container CRM logo kit masters (Concept B, Stack C).

Run with: uv run --with fonttools --with brotli --with uharfbuzz python -I build_kit.py <fonts_dir> <out_dir>
"""
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont

FONTS = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

BLUE = "#315EF6"   # Container Blue (the app's --brand)
NAVY = "#0B0D1A"   # Yard Navy (the app's --sb-bg)
WHITE = "#FFFFFF"


# ── Symbol ────────────────────────────────────────────────────────────────────
def symbol_paths(bar_h=52, gap=10, spine_w=52, outer_r=48, end_r=12, x0=46, x1=222, top=40, inset=0.0, mid_r=None):
    """Three stacked blocks forming a C. Outer C corners use outer_r, bar ends end_r,
    corners facing the gaps stay square so the spine reads as one continuous edge."""
    i = inset
    mid_h = 256 - 2 * top - 2 * bar_h - 2 * gap  # middle block fills what is left
    y_t0, y_t1 = top + i, top + bar_h - i
    y_m0, y_m1 = top + bar_h + gap + i, top + bar_h + gap + mid_h - i
    y_b0, y_b1 = 256 - top - bar_h + i, 256 - top - i
    L, R = x0 + i, x1 - i
    ro, re = outer_r - i, end_r - i
    f = lambda v: f"{v:g}"
    top_bar = (f"M{f(L+ro)} {f(y_t0)}H{f(R-re)}A{f(re)} {f(re)} 0 0 1 {f(R)} {f(y_t0+re)}"
               f"V{f(y_t1-re)}A{f(re)} {f(re)} 0 0 1 {f(R-re)} {f(y_t1)}H{f(L)}V{f(y_t0+ro)}"
               f"A{f(ro)} {f(ro)} 0 0 1 {f(L+ro)} {f(y_t0)}Z")
    sw = spine_w - 2 * i
    mr = (end_r if mid_r is None else mid_r) - i if (mid_r or end_r) else 0
    mr = max(mr, 0)
    mid = (f"M{f(L)} {f(y_m0)}H{f(L+sw-mr)}A{f(mr)} {f(mr)} 0 0 1 {f(L+sw)} {f(y_m0+mr)}"
           f"V{f(y_m1-mr)}A{f(mr)} {f(mr)} 0 0 1 {f(L+sw-mr)} {f(y_m1)}H{f(L)}Z")
    bot_bar = (f"M{f(L)} {f(y_b0)}H{f(R-re)}A{f(re)} {f(re)} 0 0 1 {f(R)} {f(y_b0+re)}"
               f"V{f(y_b1-re)}A{f(re)} {f(re)} 0 0 1 {f(R-re)} {f(y_b1)}H{f(L+ro)}"
               f"A{f(ro)} {f(ro)} 0 0 1 {f(L)} {f(y_b1-ro)}Z")
    return top_bar + mid + bot_bar


def svg(view_w, view_h, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {view_w:g} {view_h:g}">'
            f'<title>{title}</title>{body}</svg>\n')


MASTER = symbol_paths(spine_w=44, mid_r=4)
SMALL = symbol_paths(bar_h=50, gap=18, spine_w=40, outer_r=50, end_r=10, mid_r=2)          # 16–32 px cut: wider gaps survive
REVERSED = symbol_paths(spine_w=44, mid_r=4, inset=1.5)                           # thinned for white-on-dark (irradiation)


# ── Wordmark (Inter outlined, kerned by HarfBuzz) ─────────────────────────────
def load(weight):
    woff = FONTS / f"inter-{weight}.woff2"
    ttf = FONTS / f"inter-{weight}.ttf"
    if not ttf.exists():
        f = TTFont(woff)
        f.flavor = None
        f.save(ttf)
    return TTFont(ttf), hb.Font(hb.Face(hb.Blob.from_file_path(str(ttf))))


def outline(text, weight, size, tracking_em, x, baseline):
    """Return (path d, advance end x, ink bounds) for text set at (x, baseline)."""
    tt, hbfont = load(weight)
    upem = tt["head"].unitsPerEm
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hbfont, buf, {"kern": True, "liga": True})
    gs = tt.getGlyphSet()
    order = tt.getGlyphOrder()
    s = size / upem
    pen = SVGPathPen(gs, ntos=lambda v: f"{round(v, 2):g}")
    bounds = BoundsPen(gs)
    cx = x
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        m = (s, 0, 0, -s, cx + pos.x_offset * s, baseline - pos.y_offset * s)
        gs[name].draw(TransformPen(pen, m))
        gs[name].draw(TransformPen(bounds, m))
        cx += pos.x_advance * s + tracking_em * size
    return pen.getCommands(), cx, bounds.bounds


CAP = 80                       # cap height of the wordmark in symbol units
SIZE = CAP / 0.727             # Inter cap height ≈ 0.727 em
UNIT = 52                      # spacing unit = the spine block's width


def wordmark(x, baseline, color_a, color_b):
    d1, end1, b1 = outline("Container", 800, SIZE, -0.02, x, baseline)
    d2, end2, b2 = outline("CRM", 400, SIZE, -0.01, end1 + SIZE * 0.02, baseline)
    ink = (min(b1[0], b2[0]), min(b1[1], b2[1]), max(b1[2], b2[2]), max(b1[3], b2[3]))
    body = f'<path fill="{color_a}" d="{d1}"/><path fill="{color_b}" d="{d2}"/>'
    return body, ink


def write(name, content):
    (OUT / name).write_text(content, encoding="utf-8")
    print("wrote", name)


T = "Container CRM"

# Symbols
for nm, d in (("symbol", MASTER), ("symbol-small", SMALL)):
    write(f"containercrm-{nm}.svg", svg(256, 256, f'<path fill="{BLUE}" d="{d}"/>', T))
write("containercrm-symbol-reversed.svg", svg(256, 256, f'<path fill="{WHITE}" d="{REVERSED}"/>', T))

# Horizontal lockup: caps optically centred on the symbol, gap = 1 unit
baseline = 128 + CAP / 2
probe_body, ink = wordmark(0, baseline, NAVY, NAVY)
text_x = 222 + UNIT - ink[0]
for nm, sym_fill, sym_d, a, b in (
    ("horizontal", BLUE, MASTER, NAVY, NAVY),
    ("horizontal-reversed", WHITE, REVERSED, WHITE, WHITE),
):
    body, ink = wordmark(text_x, baseline, a, b)
    w = ink[2] + 40
    write(f"containercrm-{nm}.svg", svg(w, 256, f'<path fill="{sym_fill}" d="{sym_d}"/>{body}', T))

# Stacked lockup: symbol above, wordmark centred below, gap = 1 unit
_, ink0 = wordmark(0, 0, NAVY, NAVY)
ww = ink0[2] - ink0[0]
W = max(ww, 176) + 80
sym_dx = (W - 256) / 2 + (128 - (46 + 222) / 2)       # centre the symbol's ink
text_baseline = 216 + UNIT + CAP
tx = (W - ww) / 2 - ink0[0]
for nm, sym_fill, sym_d, a in (("stacked", BLUE, MASTER, NAVY), ("stacked-reversed", WHITE, REVERSED, WHITE)):
    body, ink = wordmark(tx, text_baseline, a, a)
    H = text_baseline + 40
    write(f"containercrm-{nm}.svg",
          svg(W, H, f'<path fill="{sym_fill}" transform="translate({sym_dx:g} 0)" d="{sym_d}"/>{body}', T))

# Wordmark only
body, ink = wordmark(40 - ink0[0], 40 + CAP, NAVY, NAVY)
write("containercrm-wordmark.svg", svg(ink[2] + 40, CAP + 80, body, T))
