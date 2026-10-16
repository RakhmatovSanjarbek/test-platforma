"""Diplomlar: 1-, 2-, 3-o'rin egalariga (sinf bo'yicha va maktab bo'yicha).

Dizaynlar oddiy geometrik elementlar ro'yxati sifatida yozilgan (mm, A4 albom: 297 × 210).
Bitta ro'yxatdan ikki xil natija olinadi:
  * SVG — admin panelda ko'rish (tanlash) uchun;
  * PPTX — tahrirlanadigan fayl (har bir diplom alohida slayd, A4 ga aniq mos).
Matnlar PPTX da oddiy matn maydonlari — kerak bo'lsa PowerPoint'da o'zgartirish mumkin.
Rasm (internetdan olingan) ishlatilmaydi — mualliflik muammosi yo'q, fayl yengil, chop etishda tiniq."""
from __future__ import annotations

import html
import io
import math
from dataclasses import dataclass, field

W, H = 297.0, 210.0

PALETTES = [
    {"id": "blue", "name": "Ko'k", "primary": "#1d3b8b", "secondary": "#c49a28", "light": "#eef2fb", "ink": "#1f2937"},
    {"id": "green", "name": "Yashil", "primary": "#0f5132", "secondary": "#c49a28", "light": "#ecf6f0", "ink": "#1f2937"},
    {"id": "red", "name": "Qizil", "primary": "#7a1f2b", "secondary": "#c49a28", "light": "#fbf0f1", "ink": "#1f2937"},
]

PLACE_LABEL = {1: "I O'RIN", 2: "II O'RIN", 3: "III O'RIN"}

DEFAULT_TITLE = "DIPLOM"
DEFAULT_TEXT = ("«{imtihon}» imtihonida {doira} yuqori natija ko'rsatib ({ball} ball), "
                "{orin}-o'rinni egallagani uchun taqdirlanadi.")


# ---------------------------------------------------------------- elementlar
@dataclass
class El:
    kind: str  # rect | ellipse | line | poly
    x: float = 0
    y: float = 0
    w: float = 0
    h: float = 0
    fill: str | None = None
    stroke: str | None = None
    sw: float = 0  # chiziq qalinligi (mm)
    opacity: float = 1.0
    rot: float = 0  # gradus (rect, ellipse)
    radius: float = 0  # yumaloq burchak (rect)
    pts: list = field(default_factory=list)  # poly / line: [(x, y), ...]


@dataclass
class Layout:
    area: tuple = (30, 20, 237, 170)  # matnlar joyi: x, y, w, h
    title_font: str = "Georgia"
    body_font: str = "Georgia"
    title_color: str = "primary"
    org_color: str = "primary"
    title_band: tuple | None = None  # (y, h) — sarlavha rangli tasma ichida (oq rangda)


def _rect(x, y, w, h, **kw):
    return El("rect", x, y, w, h, **kw)


def _ell(cx, cy, rx, ry, **kw):
    return El("ellipse", cx - rx, cy - ry, 2 * rx, 2 * ry, **kw)


def _poly(pts, **kw):
    return El("poly", pts=list(pts), **kw)


def _line(x1, y1, x2, y2, color, sw):
    return El("line", pts=[(x1, y1), (x2, y2)], stroke=color, sw=sw)


def _star(cx, cy, r1, r2, n=5, **kw):
    pts = []
    for i in range(2 * n):
        r = r1 if i % 2 == 0 else r2
        a = -math.pi / 2 + i * math.pi / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return _poly(pts, **kw)


def _diamond(cx, cy, s, **kw):
    return _poly([(cx, cy - s), (cx + s, cy), (cx, cy + s), (cx - s, cy)], **kw)


# ---------------------------------------------------------------- dizaynlar
def d_classic(p):
    els = [_rect(8, 8, W - 16, H - 16, stroke=p["primary"], sw=2.2),
           _rect(12.5, 12.5, W - 25, H - 25, stroke=p["secondary"], sw=0.6)]
    for x, y in ((12.5, 12.5), (W - 12.5, 12.5), (12.5, H - 12.5), (W - 12.5, H - 12.5)):
        els.append(_diamond(x, y, 3.2, fill=p["secondary"]))
    return els, Layout(area=(28, 20, W - 56, H - 40), title_font="Times New Roman", body_font="Times New Roman")


def d_gold_frame(p):
    els = [_rect(0, 0, W, H, fill=p["light"]),
           _rect(6, 6, W - 12, H - 12, stroke=p["secondary"], sw=3),
           _rect(11, 11, W - 22, H - 22, stroke=p["primary"], sw=0.8)]
    L = 16
    for sx, sy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        x0 = 15 if sx > 0 else W - 15
        y0 = 15 if sy > 0 else H - 15
        els.append(_poly([(x0, y0), (x0 + sx * L, y0), (x0 + sx * L, y0 + sy * 2.2), (x0 + sx * 2.2, y0 + sy * 2.2),
                          (x0 + sx * 2.2, y0 + sy * L), (x0, y0 + sy * L)], fill=p["primary"]))
    return els, Layout(area=(30, 20, W - 60, H - 40))


def d_ribbon(p):
    els = [_rect(0, 0, 62, H, fill=p["primary"]),
           _poly([(62, 0), (74, 0), (62, 26)], fill=p["secondary"]),
           _poly([(62, H), (74, H), (62, H - 26)], fill=p["secondary"]),
           _rect(66, 0, 1.2, H, fill=p["secondary"]),
           _poly([(17, 104), (25, 104), (25, 140), (21, 134), (17, 140)], fill=p["secondary"]),
           _poly([(37, 104), (45, 104), (45, 140), (41, 134), (37, 140)], fill=p["secondary"]),
           _ell(31, 92, 19, 19, fill=p["secondary"]),
           _ell(31, 92, 15, 15, fill=p["primary"]),
           _star(31, 92, 10, 4.2, fill=p["secondary"])]
    return els, Layout(area=(82, 20, W - 100, H - 40), title_font="Georgia")


def d_minimal(p):
    els = [_line(40, 22, W - 40, 22, p["primary"], 0.8), _line(40, H - 22, W - 40, H - 22, p["primary"], 0.8),
           _rect(W / 2 - 3, 19, 6, 6, fill=p["secondary"]), _rect(W / 2 - 3, H - 25, 6, 6, fill=p["secondary"])]
    return els, Layout(area=(40, 28, W - 80, H - 56), title_font="Arial", body_font="Arial")


def d_triangles(p):
    els = [_poly([(0, 0), (92, 0), (0, 70)], fill=p["primary"]),
           _poly([(0, 0), (58, 0), (0, 108)], fill=p["secondary"], opacity=0.85),
           _poly([(W, H), (W - 92, H), (W, H - 70)], fill=p["primary"]),
           _poly([(W, H), (W - 58, H), (W, H - 108)], fill=p["secondary"], opacity=0.85)]
    return els, Layout(area=(40, 22, W - 80, H - 60), title_font="Trebuchet MS", body_font="Trebuchet MS")


def _wave(y0, amp, periods, top=True, height=0):
    pts = []
    for i in range(0, 61):
        x = W * i / 60
        pts.append((x, y0 + amp * math.sin(2 * math.pi * periods * i / 60)))
    pts += [(W, 0), (0, 0)] if top else [(W, H), (0, H)]
    return pts


def d_wave(p):
    els = [_poly(_wave(30, 4, 1.5), fill=p["secondary"]),
           _poly(_wave(24, 5, 1.5), fill=p["primary"]),
           _poly(_wave(H - 28, 3, 1.2, top=False), fill=p["secondary"]),
           _poly(_wave(H - 22, 4, 1.2, top=False), fill=p["primary"])]
    return els, Layout(area=(35, 36, W - 70, H - 66), title_font="Georgia")


def d_bubbles(p):
    spots = [(18, 20, 22, "primary", .18), (48, 12, 10, "secondary", .35), (12, 58, 9, "secondary", .3),
             (W - 22, H - 24, 26, "primary", .16), (W - 56, H - 12, 11, "secondary", .35), (W - 12, H - 66, 8, "secondary", .3),
             (W - 30, 22, 7, "primary", .2), (26, H - 26, 6, "primary", .2)]
    els = [_ell(x, y, r, r, fill=p[c], opacity=o) for x, y, r, c, o in spots]
    els.append(_rect(14, 14, W - 28, H - 28, stroke=p["primary"], sw=0.5, radius=6))
    return els, Layout(area=(36, 22, W - 72, H - 44), title_font="Trebuchet MS", body_font="Trebuchet MS")


def d_ornament(p):
    els = [_rect(5, 5, W - 10, H - 10, fill=p["light"])]
    s = 3.4
    nx, ny = 36, 24
    for i in range(nx + 1):
        x = 9 + i * (W - 18) / nx
        c = p["primary"] if i % 2 == 0 else p["secondary"]
        els += [_diamond(x, 9, s, fill=c), _diamond(x, H - 9, s, fill=c)]
    for j in range(1, ny):
        y = 9 + j * (H - 18) / ny
        c = p["primary"] if j % 2 == 0 else p["secondary"]
        els += [_diamond(9, y, s, fill=c), _diamond(W - 9, y, s, fill=c)]
    els.append(_rect(17, 17, W - 34, H - 34, stroke=p["primary"], sw=0.6))
    return els, Layout(area=(30, 24, W - 60, H - 48), title_font="Times New Roman", body_font="Times New Roman")


def d_diagonal(p):
    els = [_poly([(W - 120, 0), (W, 0), (W, 90)], fill=p["primary"]),
           _poly([(W - 132, 0), (W - 124, 0), (W, 96), (W, 104)], fill=p["secondary"]),
           _poly([(0, H - 36), (0, H), (52, H)], fill=p["primary"]),
           _poly([(0, H - 44), (0, H - 39), (58, H), (51, H)], fill=p["secondary"])]
    return els, Layout(area=(30, 20, W - 80, H - 40), title_font="Arial Black", body_font="Arial")


def d_stars(p):
    els = [_rect(10, 10, W - 20, H - 20, stroke=p["primary"], sw=1.2, radius=3)]
    for cx, cy, r in ((30, 28, 6), (48, 20, 3.5), (W - 30, 28, 6), (W - 48, 20, 3.5), (W / 2, 16, 4),
                      (30, H - 28, 4), (W - 30, H - 28, 4)):
        els.append(_star(cx, cy, r, r * 0.42, fill=p["secondary"]))
    return els, Layout(area=(36, 24, W - 72, H - 46), title_font="Georgia")


def _branch(x0, y0, x1, y1, bend, p):
    """Dafna shoxi: egri chiziq bo'ylab ikki qator barg (pastdan yuqoriga)."""
    els = []
    n = 8
    for k in range(n):
        t = k / (n - 1)
        x = (1 - t) * x0 + t * x1 + bend * math.sin(math.pi * t)
        y = (1 - t) * y0 + t * y1
        size = 3.6 - 1.2 * t
        for s_ in (-1, 1):
            els.append(_ell(x + s_ * 2.4, y - 1.2, size, size * 0.42, fill=p["secondary"], rot=s_ * 55))
    return els


def d_laurel(p):
    els = [_rect(9, 9, W - 18, H - 18, stroke=p["secondary"], sw=1.4),
           _rect(13, 13, W - 26, H - 26, stroke=p["primary"], sw=0.4)]
    els += _branch(80, 96, 90, 44, -9, p)
    els += _branch(W - 80, 96, W - 90, 44, 9, p)
    return els, Layout(area=(30, 18, W - 60, H - 36), title_font="Palatino Linotype", body_font="Palatino Linotype")


def d_medal(p):
    mx, my = W - 58, 86
    els = [_rect(0, 0, W, H, fill=p["light"]), _rect(8, 8, W - 16, H - 16, stroke=p["primary"], sw=0.8),
           _poly([(mx - 16, my + 10), (mx - 4, my + 10), (mx - 4, my + 62), (mx - 10, my + 54), (mx - 16, my + 62)], fill=p["primary"]),
           _poly([(mx + 4, my + 10), (mx + 16, my + 10), (mx + 16, my + 62), (mx + 10, my + 54), (mx + 4, my + 62)], fill=p["primary"]),
           _ell(mx, my, 27, 27, fill=p["secondary"]), _ell(mx, my, 22, 22, stroke=p["primary"], sw=1.2),
           _star(mx, my, 14, 5.8, fill=p["primary"])]
    return els, Layout(area=(24, 20, W - 120, H - 40), title_font="Georgia")


def d_checker(p):
    els = []
    s = 7
    for i in range(4):
        for j in range(4 - i):
            c = p["primary"] if (i + j) % 2 == 0 else p["secondary"]
            els.append(_rect(i * s, j * s, s, s, fill=c))
            els.append(_rect(W - (i + 1) * s, H - (j + 1) * s, s, s, fill=c))
    els.append(_rect(14, 14, W - 28, H - 28, stroke=p["primary"], sw=0.5))
    return els, Layout(area=(34, 24, W - 68, H - 48), title_font="Arial", body_font="Arial")


def d_banner(p):
    els = [_rect(0, 0, W, 40, fill=p["primary"]), _rect(0, 40, W, 2.5, fill=p["secondary"]),
           _rect(0, H - 10, W, 10, fill=p["primary"]), _rect(0, H - 12.5, W, 2.5, fill=p["secondary"])]
    return els, Layout(area=(34, 46, W - 68, H - 62), title_font="Arial Black", body_font="Arial", title_band=(9, 24))


def d_corners(p):
    els = [_rect(0, 0, W, H, fill=p["light"])]
    L = 30
    for sx, sy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        x0 = 10 if sx > 0 else W - 10
        y0 = 10 if sy > 0 else H - 10
        els += [_line(x0, y0, x0 + sx * L, y0, p["primary"], 1.6), _line(x0, y0, x0, y0 + sy * L, p["primary"], 1.6),
                _line(x0 + sx * 4, y0 + sy * 4, x0 + sx * (L - 6), y0 + sy * 4, p["secondary"], 0.7),
                _line(x0 + sx * 4, y0 + sy * 4, x0 + sx * 4, y0 + sy * (L - 6), p["secondary"], 0.7),
                _ell(x0 + sx * L, y0, 1.6, 1.6, fill=p["secondary"]), _ell(x0, y0 + sy * L, 1.6, 1.6, fill=p["secondary"])]
    return els, Layout(area=(32, 22, W - 64, H - 44), title_font="Georgia")


DESIGNS = [
    ("classic", "Klassik", d_classic), ("gold", "Oltin ramka", d_gold_frame), ("ribbon", "Lenta", d_ribbon),
    ("minimal", "Minimal", d_minimal), ("triangles", "Uchburchaklar", d_triangles), ("wave", "To'lqin", d_wave),
    ("bubbles", "Doiralar", d_bubbles), ("ornament", "Naqshli hoshiya", d_ornament), ("diagonal", "Diagonal", d_diagonal),
    ("stars", "Yulduzlar", d_stars), ("laurel", "Gulchambar", d_laurel), ("medal", "Medal", d_medal),
    ("checker", "Shaxmat", d_checker), ("banner", "Tasma", d_banner), ("corners", "Burchaklar", d_corners),
]
DESIGN_IDS = [d[0] for d in DESIGNS]
PALETTE_IDS = [p["id"] for p in PALETTES]


def design(design_id: str, palette_id: str):
    fn = next((d[2] for d in DESIGNS if d[0] == design_id), DESIGNS[0][2])
    pal = next((p for p in PALETTES if p["id"] == palette_id), PALETTES[0])
    els, layout = fn(pal)
    return els, layout, pal


# ---------------------------------------------------------------- matn joylashuvi
@dataclass
class Txt:
    text: str
    x: float
    y: float
    w: float
    h: float
    size: float  # pt
    color: str
    font: str
    bold: bool = False
    align: str = "center"  # left | center | right
    spacing: float = 0  # harflar orasi (pt)


def texts(layout: Layout, pal: dict, data: dict, has_logo: bool) -> list[Txt]:
    x, y, w, h = layout.area
    tc = pal[layout.title_color]
    band = layout.title_band
    # Matn bloki balandligi: (logotip) + tashkilot + (sarlavha) + o'rin + ism + matn
    block = (17 if has_logo else 0) + 8 + (0 if band else 26) + 16 + 18 + 26
    top = y + max(0.0, (h - 14 - block) / 2)
    out = []
    logo_y = top
    if has_logo:
        top += 17
    out.append(Txt(data["org"].upper(), x, top, w, 6, 12, pal[layout.org_color], layout.body_font, bold=True, spacing=1.5))
    cur = top + 8
    if band:
        by, bh = band
        out.append(Txt(data["title"], x, by, w, bh, 46, "#ffffff", layout.title_font, bold=True, spacing=6))
    else:
        out.append(Txt(data["title"], x, cur, w, 22, 52, tc, layout.title_font, bold=True, spacing=6))
        cur += 26
    out.append(Txt(data["place"], x, cur, w, 13, 30, pal["secondary"], layout.title_font, bold=True, spacing=3))
    cur += 16
    out.append(Txt(data["name"], x, cur, w, 15, 32, pal["ink"], layout.title_font, bold=True))
    cur += 18
    out.append(Txt(data["text"], x + 8, cur, w - 16, 26, 15, pal["ink"], layout.body_font))
    by = y + h - 9
    out.append(Txt("Direktor: ____________________", x, by, w * 0.45, 7, 12, pal["ink"], layout.body_font, align="left"))
    out.append(Txt("M.O'.", x + w * 0.42, by, w * 0.16, 7, 12, pal["ink"], layout.body_font))
    out.append(Txt(data["date"], x + w * 0.6, by, w * 0.4, 7, 12, pal["ink"], layout.body_font, align="right"))
    layout._logo_y = logo_y  # logotip shu yerga
    return out


def logo_box(layout: Layout) -> tuple:
    x, y, w, _ = layout.area
    return (x + w / 2 - 8, getattr(layout, "_logo_y", y), 16, 15)


# ---------------------------------------------------------------- SVG (ko'rish uchun)
def _svg_el(e: El) -> str:
    op = f' opacity="{e.opacity}"' if e.opacity < 1 else ""
    fill = e.fill or "none"
    stroke = f' stroke="{e.stroke}" stroke-width="{e.sw}"' if e.stroke else ""
    if e.kind == "rect":
        rot = f' transform="rotate({e.rot} {e.x + e.w / 2} {e.y + e.h / 2})"' if e.rot else ""
        return f'<rect x="{e.x:.2f}" y="{e.y:.2f}" width="{e.w:.2f}" height="{e.h:.2f}" rx="{e.radius}" fill="{fill}"{stroke}{op}{rot}/>'
    if e.kind == "ellipse":
        cx, cy = e.x + e.w / 2, e.y + e.h / 2
        rot = f' transform="rotate({e.rot} {cx:.2f} {cy:.2f})"' if e.rot else ""
        return f'<ellipse cx="{cx:.2f}" cy="{cy:.2f}" rx="{e.w / 2:.2f}" ry="{e.h / 2:.2f}" fill="{fill}"{stroke}{op}{rot}/>'
    if e.kind == "line":
        (x1, y1), (x2, y2) = e.pts
        return f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" stroke="{e.stroke}" stroke-width="{e.sw}"/>'
    pts = " ".join(f"{a:.2f},{b:.2f}" for a, b in e.pts)
    return f'<polygon points="{pts}" fill="{fill}"{stroke}{op}/>'


def _wrap(text: str, width_mm: float, size_pt: float) -> list[str]:
    per = max(10, int(width_mm / (size_pt * 0.353 * 0.5)))  # taxminiy belgilar soni
    words, lines, cur = text.split(), [], ""
    for wd in words:
        if len(cur) + len(wd) + 1 > per and cur:
            lines.append(cur)
            cur = wd
        else:
            cur = f"{cur} {wd}".strip()
    if cur:
        lines.append(cur)
    return lines


def render_svg(design_id: str, palette_id: str, data: dict, logo_href: str | None = None) -> str:
    els, layout, pal = design(design_id, palette_id)
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}mm" height="{H}mm">',
             f'<rect width="{W}" height="{H}" fill="#ffffff"/>']
    parts += [_svg_el(e) for e in els]
    txts = texts(layout, pal, data, bool(logo_href))
    if logo_href:
        lx, ly, lw, lh = logo_box(layout)
        parts.append(f'<image href="{html.escape(logo_href)}" x="{lx}" y="{ly}" width="{lw}" height="{lh}" preserveAspectRatio="xMidYMid meet"/>')
    for t in txts:
        size = t.size * 0.3528  # pt -> mm
        anchor = {"left": "start", "center": "middle", "right": "end"}[t.align]
        ax = t.x if t.align == "left" else t.x + t.w if t.align == "right" else t.x + t.w / 2
        lines = _wrap(t.text, t.w, t.size) if t.h > 15 and t.size <= 16 else [t.text]
        ls = f' letter-spacing="{t.spacing * 0.3528:.2f}"' if t.spacing else ""
        for i, line in enumerate(lines):
            yy = t.y + size * 0.85 + i * size * 1.35 + (max(0, t.h - size * 1.1) / 2 if len(lines) == 1 else 0)
            parts.append(f'<text x="{ax:.2f}" y="{yy:.2f}" font-family="{t.font}, Georgia, serif" font-size="{size:.2f}" '
                         f'font-weight="{700 if t.bold else 400}" fill="{t.color}" text-anchor="{anchor}"{ls}>{html.escape(line)}</text>')
    parts.append("</svg>")
    return "".join(parts)


# ---------------------------------------------------------------- PPTX
def _rgb(hexcolor: str):
    from pptx.dml.color import RGBColor

    return RGBColor.from_string(hexcolor.lstrip("#").upper())


def _set_alpha(shape, opacity: float):
    if opacity >= 1:
        return
    from pptx.oxml.ns import qn

    fill = shape.fill._xPr.find(qn("a:solidFill"))
    if fill is None:
        return
    clr = fill[0]
    a = clr.makeelement(qn("a:alpha"), {"val": str(int(opacity * 100000))})
    clr.append(a)


def _pptx_el(slide, e: El):
    from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
    from pptx.util import Mm

    if e.kind == "line":
        (x1, y1), (x2, y2) = e.pts
        ln = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Mm(x1), Mm(y1), Mm(x2), Mm(y2))
        ln.line.color.rgb = _rgb(e.stroke)
        ln.line.width = Mm(e.sw)
        return
    if e.kind == "poly":
        pts = e.pts
        fb = slide.shapes.build_freeform(Mm(pts[0][0]), Mm(pts[0][1]), scale=1.0)
        fb.add_line_segments([(Mm(a), Mm(b)) for a, b in pts[1:]], close=True)
        shp = fb.convert_to_shape()
    else:
        kind = MSO_SHAPE.OVAL if e.kind == "ellipse" else (MSO_SHAPE.ROUNDED_RECTANGLE if e.radius else MSO_SHAPE.RECTANGLE)
        shp = slide.shapes.add_shape(kind, Mm(e.x), Mm(e.y), Mm(e.w), Mm(e.h))
        if e.radius and e.w and e.h:
            shp.adjustments[0] = min(0.5, e.radius / min(e.w, e.h))
        if e.rot:
            shp.rotation = e.rot
    if e.fill:
        shp.fill.solid()
        shp.fill.fore_color.rgb = _rgb(e.fill)
        _set_alpha(shp, e.opacity)
    else:
        shp.fill.background()
    if e.stroke:
        shp.line.color.rgb = _rgb(e.stroke)
        shp.line.width = Mm(e.sw)
    else:
        shp.line.fill.background()
    shp.shadow.inherit = False
    if shp.has_text_frame:
        shp.text_frame.text = ""


def _pptx_text(slide, t: Txt):
    from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
    from pptx.oxml.ns import qn
    from pptx.util import Mm, Pt

    tb = slide.shapes.add_textbox(Mm(t.x), Mm(t.y), Mm(t.w), Mm(t.h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE if t.h <= 15 else MSO_ANCHOR.TOP
    for side in ("margin_left", "margin_right", "margin_top", "margin_bottom"):
        setattr(tf, side, 0)
    para = tf.paragraphs[0]
    para.alignment = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}[t.align]
    run = para.add_run()
    run.text = t.text
    f = run.font
    f.name = t.font
    f.size = Pt(t.size)
    f.bold = t.bold
    f.color.rgb = _rgb(t.color)
    if t.spacing:
        run._r.get_or_add_rPr().set("spc", str(int(t.spacing * 100)))
    _ = qn


def _logo_png(logo: bytes | None) -> bytes | None:
    if not logo:
        return None
    try:
        from PIL import Image

        im = Image.open(io.BytesIO(logo))
        im.load()
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA")
        out = io.BytesIO()
        im.save(out, "PNG")
        return out.getvalue()
    except Exception:  # noqa: BLE001 — logotip o'qilmasa, diplom logotipsiz chiqadi
        return None


def build_pptx(design_id: str, palette_id: str, items: list[dict], logo: bytes | None = None) -> bytes:
    """items: har biri diplom uchun ma'lumot (org, title, place, name, text, date). Har bir diplom — alohida slayd."""
    from pptx import Presentation
    from pptx.util import Mm

    els, layout, pal = design(design_id, palette_id)
    png = _logo_png(logo)
    prs = Presentation()
    prs.slide_width, prs.slide_height = Mm(W), Mm(H)
    blank = prs.slide_layouts[6]
    for data in items:
        slide = prs.slides.add_slide(blank)
        bg = slide.background.fill
        bg.solid()
        bg.fore_color.rgb = _rgb("#ffffff")
        for e in els:
            _pptx_el(slide, e)
        txts = texts(layout, pal, data, bool(png))
        if png:
            from PIL import Image

            lx, ly, lw, lh = logo_box(layout)
            iw, ih = Image.open(io.BytesIO(png)).size
            k = min(lw / iw, lh / ih)
            pw, ph = iw * k, ih * k
            slide.shapes.add_picture(io.BytesIO(png), Mm(lx + (lw - pw) / 2), Mm(ly + (lh - ph) / 2), Mm(pw), Mm(ph))
        for t in txts:
            _pptx_text(slide, t)
    out = io.BytesIO()
    prs.save(out)
    return out.getvalue()


# ---------------------------------------------------------------- g'oliblar (o'rinlar)
def dense_places(rows: list, key, top: int = 3) -> list[tuple[int, object]]:
    """Bir xil ball — bir xil o'rin: 95, 95, 90, 88 → 1, 1, 2, 3. Faqat 1..top o'rinlar qaytariladi."""
    out, place, last = [], 0, None
    for r in sorted(rows, key=key, reverse=True):
        v = key(r)
        if v != last:
            place += 1
            last = v
        if place > top:
            break
        out.append((place, r))
    return out


def winners(exam) -> dict:
    """{"classes": [{class_id, class_name, winners: [...]}], "school": [...]} — har bir g'olib:
    {result_id, name, class_name, score, max_score, place}."""
    from .models import Result

    results = [r for r in Result.objects.filter(exam=exam).select_related("student", "booklet__school_class")
               if r.score and r.score > 0]

    def item(place, r):
        return {"result_id": r.id, "name": r.student.full_name, "class_name": r.booklet.school_class.name,
                "class_id": r.booklet.school_class_id, "score": float(r.score), "max_score": float(r.max_score),
                "place": place}

    by_class = {}
    for r in results:
        by_class.setdefault((r.booklet.school_class.grade or 0, r.booklet.school_class.name, r.booklet.school_class_id), []).append(r)
    classes = [{"class_id": cid, "class_name": name, "winners": [item(p, r) for p, r in dense_places(rs, lambda x: x.score)]}
               for (_, name, cid), rs in sorted(by_class.items())]
    school = [item(p, r) for p, r in dense_places(results, lambda x: x.score)]
    return {"classes": classes, "school": school}


def fill_text(template: str, w: dict, exam, scope: str) -> str:
    doira = f"{w['class_name']} sinfi o'quvchilari orasida" if scope == "class" else "maktab o'quvchilari orasida"
    values = {"ism": w["name"], "sinf": w["class_name"], "orin": w["place"], "ball": f"{w['score']:g}",
              "imtihon": exam.title, "sana": exam.exam_date.strftime("%d.%m.%Y"), "doira": doira}
    out = template
    for k, v in values.items():
        out = out.replace("{" + k + "}", str(v))
    return out


def diploma_items(exam, org_name: str, settings: dict, scope: str, class_id: int | None = None) -> list[dict]:
    w = winners(exam)
    if scope == "school":
        rows = w["school"]
    else:
        rows = [x for c in w["classes"] if not class_id or c["class_id"] == class_id for x in c["winners"]]
    title = settings.get("title") or DEFAULT_TITLE
    tpl = settings.get("text") or DEFAULT_TEXT
    return [{"org": org_name, "title": title, "place": PLACE_LABEL[x["place"]], "name": x["name"],
             "text": fill_text(tpl, x, exam, scope), "date": exam.exam_date.strftime("%d.%m.%Y")} for x in rows]
