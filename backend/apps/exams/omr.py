"""Titulni (javoblar varaqasini) rasmdan o'qish — OMR.

Ish tartibi:
  1. Rasmdagi 4 ta qora burchak belgisini topamiz.
  2. Varaqni perspektiva bo'yicha tekislab, aniq A4 (mm) o'lchamiga keltiramiz.
  3. QR-koddan kitobcha raqamini o'qiymiz (topilmasa — varaq 180° aylantirilgan deb qayta urinamiz).
  4. Har bir savolning 4 ta doirachasi qanchalik bo'yalganini o'lchaymiz.

Geometriya web/src/pages/print/titulGeometry.ts bilan bir xil bo'lishi shart
(testda TS fayl bilan solishtiriladi).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

TITUL_VERSION = 1
PAGE_W, PAGE_H = 210.0, 297.0
MARKER_SIZE = 8.0
MARKERS = [(10.0, 10.0), (192.0, 10.0), (10.0, 279.0), (192.0, 279.0)]  # chap-yuqori nuqtalari
QR_BOX = (154.0, 24.0, 30.0)  # x, y, o'lcham
GRID_COLUMNS, GRID_ROWS = 3, 30
GRID_TOP, GRID_ROW_STEP = 103.0, 5.6
GRID_COLUMN_X = (16.0, 79.0, 142.0)
GRID_NUMBER_WIDTH, GRID_BUBBLE_STEP, GRID_BUBBLE_R = 10.0, 7.5, 2.2
LETTERS = "ABCD"
MAX_QUESTIONS = GRID_COLUMNS * GRID_ROWS

SCALE = 8  # tekislangan rasm: 1 mm = 8 piksel (1680 × 2376)

# Bo'yalganlik chegaralari (yorug'lik tekislangandan keyin, doiracha markaziy qismida)
FILLED = 0.5  # o'rtacha to'qlik: to'liq bo'yalgan ≈ 0.8, bo'sh ≈ 0.1–0.2, ✓ yoki ○ ≈ 0.35–0.4
COVERED = 0.8  # to'q piksellar ulushi: to'liq bo'yalgan ≈ 1, ✓ ✗ ○ va chala bo'yalgan ≤ 0.5
INK = 0.6  # piksel qog'ozdan shuncha marta to'q bo'lsa — siyoh

class OmrError(Exception):
    """Titulni o'qib bo'lmadi — foydalanuvchiga ko'rsatiladigan sabab bilan."""


@dataclass
class OmrResult:
    number: str
    answers: list[str]  # "A".."D", "" — bo'sh, "*" — bir nechta belgilangan
    doubtful: list[int] = field(default_factory=list)  # eski maydon (endi har doim bo'sh)
    fill: list[list[float]] = field(default_factory=list)  # har bir doiracha bo'yalganligi
    cover: list[list[float]] = field(default_factory=list)
    image: bytes = b""  # tekislangan titul (JPEG, kulrang)


def bubble_center(n: int, letter: int) -> tuple[float, float]:
    col, row = (n - 1) // GRID_ROWS, (n - 1) % GRID_ROWS
    return (GRID_COLUMN_X[col] + GRID_NUMBER_WIDTH + GRID_BUBBLE_R + 1 + letter * GRID_BUBBLE_STEP,
            GRID_TOP + row * GRID_ROW_STEP)


def _marker_centers_mm():
    h = MARKER_SIZE / 2
    return np.float32([(x + h, y + h) for x, y in MARKERS])  # TL, TR, BL, BR


# ---------------------------------------------------------------- 1. Burchak belgilari
def _square_candidates(gray: np.ndarray) -> list[tuple[float, float, float]]:
    """Rasmdagi to'liq qora kvadratlar (markaz x, y va maydon)."""
    h, w = gray.shape
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    # Mahalliy yoritilishga moslashuvchan chegara: soya va notekis yorug'likka chidamli
    block = max(31, (min(h, w) // 12) | 1)
    bw = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, block, 15)
    _, dark = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    bw = cv2.bitwise_and(bw, dark) if dark.mean() < 128 else bw
    bw = cv2.morphologyEx(bw, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(bw, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

    min_area = (min(h, w) * 0.012) ** 2
    max_area = (min(h, w) * 0.09) ** 2
    cands = []
    for c in contours:
        area = cv2.contourArea(c)
        if not (min_area < area < max_area):
            continue
        hull = cv2.convexHull(c)
        if area / max(cv2.contourArea(hull), 1) < 0.9:
            continue
        # Kvadrat minimal o'rab turuvchi to'rtburchakni deyarli to'liq egallaydi (doira ≈ 0.785)
        (_, _), (rw, rh), _ = cv2.minAreaRect(c)
        if rw * rh == 0 or area / (rw * rh) < 0.8 or not (0.6 < rw / rh < 1.6):
            continue
        # Ichi to'liq qora bo'lishi kerak (QR burchaklari va kataklar ichi oq)
        mask = np.zeros_like(gray)
        cv2.drawContours(mask, [c], -1, 255, -1)
        if cv2.mean(bw, mask=mask)[0] < 0.85 * 255:
            continue
        m = cv2.moments(c)
        cands.append((m["m10"] / m["m00"], m["m01"] / m["m00"], area))
    return cands


def _order(pts: np.ndarray) -> np.ndarray:
    """4 nuqtani TL, TR, BL, BR tartibiga keltiradi (markaz atrofidagi burchak bo'yicha)."""
    c = pts.mean(0)
    p = pts[np.argsort(np.arctan2(pts[:, 1] - c[1], pts[:, 0] - c[0]))]  # TL, TR, BR, BL (aylana bo'yicha)
    p = np.roll(p, -int(np.argmin(p.sum(1))), axis=0)
    tl, tr, br, bl = p
    # Varaq tik turishi kerak: yotiq bo'lsa 90° buramiz (180° holatini QR hal qiladi)
    if np.linalg.norm(tr - tl) > np.linalg.norm(bl - tl):
        tl, tr, br, bl = bl, tl, tr, br
    return np.float32([tl, tr, bl, br])


def _quads(cands: list[tuple[float, float, float]]) -> list[np.ndarray]:
    """Burchak belgilari bo'lishi mumkin bo'lgan 4 talik to'plamlar (maydoni bo'yicha kamayish tartibida):
    o'lchami o'xshash, qavariq, belgi o'lchami varaqqa mos, tomonlar nisbati A4 ga yaqin."""
    from itertools import combinations

    cands = sorted(cands, key=lambda c: -c[2])[:28]
    found = []
    for combo in combinations(cands, 4):
        areas = [c[2] for c in combo]
        if max(areas) / min(areas) > 2.6:
            continue
        pts = _order(np.float32([(x, y) for x, y, _ in combo]))
        tl, tr, bl, br = pts
        poly = np.float32([tl, tr, br, bl]).reshape(-1, 1, 2)
        if not cv2.isContourConvex(poly):
            continue
        side = np.sqrt(np.mean(areas))
        w = (np.linalg.norm(tr - tl) + np.linalg.norm(br - bl)) / 2
        h = (np.linalg.norm(bl - tl) + np.linalg.norm(br - tr)) / 2
        # Belgi tomoni / varaq eni ≈ 8 / 182 = 0.044; eni / bo'yi ≈ 182 / 269 = 0.68
        if not (0.022 < side / w < 0.08) or not (0.45 < w / h < 0.95):
            continue
        found.append((cv2.contourArea(poly), pts))
    found.sort(key=lambda f: -f[0])
    return [q for _, q in found[:12]]


def _markers_ok(gray: np.ndarray, quad: np.ndarray) -> float:
    """Tekislangan varaqda belgilar haqiqatan qora kvadrat va atrofi oqmi — 0..1 baho."""
    s = 2
    dst = _marker_centers_mm() * s
    page = cv2.warpPerspective(gray, cv2.getPerspectiveTransform(quad, dst), (int(PAGE_W * s), int(PAGE_H * s)), borderValue=255)
    worst = 1.0
    for x, y in MARKERS:
        inner = page[int((y + 1.5) * s):int((y + MARKER_SIZE - 1.5) * s), int((x + 1.5) * s):int((x + MARKER_SIZE - 1.5) * s)]
        outer = page[int((y - 4) * s):int((y + MARKER_SIZE + 4) * s), int((x - 4) * s):int((x + MARKER_SIZE + 4) * s)]
        ring = float(np.percentile(outer, 85))
        if ring <= 0 or inner.size == 0:
            return 0.0
        worst = min(worst, (ring - float(inner.mean())) / ring)
    return worst


def _find_markers(gray: np.ndarray) -> list[np.ndarray]:
    cands = _square_candidates(gray)
    if len(cands) < 4:
        raise OmrError("Burchakdagi 4 ta qora belgi topilmadi. Titul to'liq kadrga tushsin.")
    quads = [q for q in _quads(cands) if _markers_ok(gray, q) > 0.45]
    if not quads:
        raise OmrError("Burchak belgilari aniqlanmadi. Titulni tekisroq suratga oling.")
    return quads


# ---------------------------------------------------------------- 2. Tekislash
def _warp(gray: np.ndarray, quad: np.ndarray) -> np.ndarray:
    dst = _marker_centers_mm() * SCALE
    M = cv2.getPerspectiveTransform(quad, dst)
    return cv2.warpPerspective(gray, M, (int(PAGE_W * SCALE), int(PAGE_H * SCALE)),
                               flags=cv2.INTER_LINEAR, borderValue=255)


# ---------------------------------------------------------------- 3. QR
_qr = cv2.QRCodeDetector()


def _read_qr(page: np.ndarray) -> str | None:
    x, y, size = QR_BOX
    pad = 6
    crop = page[int((y - pad) * SCALE):int((y + size + pad) * SCALE), int((x - pad) * SCALE):int((x + size + pad) * SCALE)]
    if crop.size == 0:
        return None
    for img in (crop, cv2.resize(crop, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)):
        for prep in (img, cv2.threshold(img, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]):
            try:
                text, _, _ = _qr.detectAndDecode(prep)
            except cv2.error:
                text = ""
            if text:
                return text
    return None


def _parse_qr(text: str) -> str:
    prefix, _, number = text.partition(":")
    if not prefix.startswith("TP") or not number.isdigit():
        raise OmrError("Bu bizning titul emas (QR-kod mos kelmadi).")
    if prefix != f"TP{TITUL_VERSION}":
        raise OmrError("Titulning bu versiyasi qo'llab-quvvatlanmaydi.")
    return number


# ---------------------------------------------------------------- 4. Doirachalar
def _flatten(page: np.ndarray) -> np.ndarray:
    """Yorug'likni tekislash: har bir nuqtani atrofidagi qog'oz oqligiga bo'lamiz.
    Qog'oz oqligi — doirachadan katta yadro bilan «yopish» (to'q belgilar o'chadi, soya qoladi).
    Natija: 1 — oq qog'oz, 0 — qora; soya, qo'l yoki telefon soyasi ta'sir qilmaydi."""
    img = page.astype(np.float32)
    f = 4  # fon (qog'oz oqligi) silliq o'zgaradi — 4 marta kichraytirib hisoblaymiz (7 marta tez)
    small = cv2.resize(img, None, fx=1 / f, fy=1 / f, interpolation=cv2.INTER_AREA)
    k = int(7 * SCALE / f) | 1
    bg = cv2.morphologyEx(small, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    bg = cv2.GaussianBlur(bg, (0, 0), SCALE / f)
    bg = cv2.resize(bg, (img.shape[1], img.shape[0]), interpolation=cv2.INTER_LINEAR)
    norm = np.clip(img / np.maximum(bg, 20.0), 0, 1)
    return cv2.GaussianBlur(norm, (3, 3), 0)


def _ring_offsets(norm: np.ndarray, total: int) -> np.ndarray:
    """Har bir qator uchun haqiqiy siljish (piksel, dx/dy).

    Varaq egilgan yoki bukilgan bo'lsa (kitobcha ustida, qo'lda ushlab suratga olinganda), 4 ta burchak bo'yicha
    tekislash pastki qatorlarda bir qatorgacha adashadi. Shuning uchun har bir ustunda qatorlarni yuqoridan pastga
    «kuzatib» boramiz: 4 ta doiracha chizig'i (halqa) eng to'q chiqqan joy — qatorning haqiqiy o'rni.
    Har bir keyingi qator oldingisining siljishidan boshlab qidiriladi — asta-sekin oshib boradigan egilish ham ushlanadi."""
    rr = GRID_BUBBLE_R * SCALE
    yy, xx = np.mgrid[-int(rr) - 3:int(rr) + 4, -int(rr) - 3:int(rr) + 4]
    dist = np.sqrt(xx * xx + yy * yy)
    ring = ((dist >= rr - 3) & (dist <= rr + 3)).astype(np.float32)
    # Har bir nuqta uchun: shu nuqta markaz bo'lsa, halqa qanchalik to'q (bir marta hisoblanadi — tez)
    score = cv2.filter2D((1.0 - norm).astype(np.float32), -1, ring / ring.sum(), borderType=cv2.BORDER_REPLICATE)
    h, w = score.shape
    step = 2
    near = [(dx, dy) for dx in range(-6, 7, step) for dy in range(-10, 11, step)]
    wide = [(dx, dy) for dx in range(-12, 13, step) for dy in range(-20, 21, step)]
    offsets = np.zeros((total, 2), dtype=int)
    for col in range(GRID_COLUMNS):
        first = col * GRID_ROWS + 1
        last = min(total, first + GRID_ROWS - 1)
        prev = (0, 0)
        raw = []
        for n in range(first, last + 1):
            centers = [(int(round(cx * SCALE)), int(round(cy * SCALE))) for cx, cy in (bubble_center(n, li) for li in range(4))]
            best, best_s = prev, -1.0
            for ddx, ddy in (wide if n == first else near):
                ox, oy = prev[0] + ddx, prev[1] + ddy
                s = sum(float(score[min(max(cy + oy, 0), h - 1), min(max(cx + ox, 0), w - 1)]) for cx, cy in centers)
                if s > best_s:
                    best, best_s = (ox, oy), s
            prev = best
            raw.append(best)
        raw = np.array(raw)
        # Bitta qatordagi tasodifiy xato (✗, chiziq) ta'sir qilmasin — qo'shni qatorlar bilan silliqlaymiz
        for i in range(len(raw)):
            lo, hi = max(0, i - 2), min(len(raw), i + 3)
            offsets[first - 1 + i] = np.median(raw[lo:hi], axis=0).round().astype(int)
    return offsets


def _bubble_fill(page: np.ndarray, total: int) -> tuple[np.ndarray, np.ndarray]:
    """Har bir doiracha uchun ikki o'lchov (doirachaning markaziy qismida, harf va chiziq hisobga olinmaydi):
      * to'qlik — 0 (oq qog'oz) .. 1 (to'liq qora), o'rtacha qiymat;
      * qamrov — siyoh bilan qoplangan piksellar ulushi (to'liq bo'yalgan ≈ 1, ✓ ✗ ○ ≈ 0.3–0.5)."""
    norm = _flatten(page)
    shift = _ring_offsets(norm, total)
    r = int(GRID_BUBBLE_R * 0.6 * SCALE)
    yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    disk = (xx * xx + yy * yy) <= r * r
    dark = np.zeros((total, 4), dtype=float)
    cover = np.zeros((total, 4), dtype=float)
    for n in range(1, total + 1):
        for li in range(4):
            cx, cy = bubble_center(n, li)
            px, py = int(round(cx * SCALE)) + shift[n - 1, 0], int(round(cy * SCALE)) + shift[n - 1, 1]
            # Kichik siljishlarga chidamli: atrofdagi eng to'q joyni olamiz
            best_d, best_c = 0.0, 0.0
            for dx in (-3, 0, 3):
                for dy in (-3, 0, 3):
                    patch = norm[py + dy - r:py + dy + r + 1, px + dx - r:px + dx + r + 1]
                    if patch.shape == disk.shape:
                        vals = patch[disk]
                        d = 1 - float(vals.mean())
                        if d > best_d:
                            best_d, best_c = d, float((vals < INK).mean())
            dark[n - 1, li] = min(max(best_d, 0.0), 1.0)
            cover[n - 1, li] = best_c
    return dark, cover


def _decide(dark: np.ndarray, cover: np.ndarray) -> list[str]:
    """Faqat to'liq bo'yalgan doiracha javob hisoblanadi.
    ✓, ✗, ○, nuqta, chala yoki och bo'yalgan belgilar — javob emas (bo'sh).
    Ikki va undan ko'p to'liq bo'yalgan — «*» (hisoblanmaydi)."""
    answers = []
    for i in range(len(dark)):
        marked = [li for li in range(4) if dark[i, li] >= FILLED and cover[i, li] >= COVERED]
        answers.append("*" if len(marked) >= 2 else LETTERS[marked[0]] if marked else "")
    return answers


# ---------------------------------------------------------------- Asosiy funksiya
def read_titul(data: bytes, total: int | None = None) -> OmrResult:
    """Rasm baytlaridan titulni o'qiydi. total — savollar soni (noma'lum bo'lsa 90)."""
    arr = np.frombuffer(data, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_GRAYSCALE)
    if img is None:
        raise OmrError("Rasm faylini ochib bo'lmadi.")
    h, w = img.shape
    scale = 2000 / max(h, w)
    if scale < 1:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    if min(img.shape) < 500:
        raise OmrError("Rasm juda kichik. Titulni yaqinroqdan suratga oling.")

    page, number = None, None
    for quad in _find_markers(img)[:4]:
        for q in (quad, quad[::-1].copy()):  # ikkinchisi — 180° aylantirilgan varaq
            p = _warp(img, q)
            text = _read_qr(p)
            if text:
                page, number = p, _parse_qr(text)
                break
        if page is not None:
            break
    if page is None:
        raise OmrError("QR-kod o'qilmadi. Titul aniq va yorug' joyda suratga olinsin.")

    total = min(total or MAX_QUESTIONS, MAX_QUESTIONS)
    fill, cover = _bubble_fill(page, total)
    answers = _decide(fill, cover)
    small = cv2.resize(page, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)
    ok, jpg = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return OmrResult(number=number, answers=answers,
                     fill=[[round(float(x), 3) for x in r] for r in fill],
                     cover=[[round(float(x), 3) for x in r] for r in cover], image=jpg.tobytes() if ok else b"")
