"""4-bosqich: titulni o'qish (OMR), bir martalik skanerlash, natijalar va administrator tuzatishlari."""
import random
import re
from pathlib import Path

import cv2
import numpy as np
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase

from apps.exams import omr
from apps.exams.models import Booklet, Result, ResultEdit

from . import test_phase3

FIXTURE = Path(__file__).parent / "fixtures" / "titul_1843630.png"  # 120 dpi, kitobcha 1843630
DPI = 120
PX = DPI / 25.4


def draw_marks(marks: dict[int, str], cross: dict[int, str] | None = None) -> np.ndarray:
    """Bo'sh titulga ruchka bilan belgi qo'yilgandek doirachalarni bo'yaydi."""
    img = cv2.cvtColor(cv2.imread(str(FIXTURE), cv2.IMREAD_GRAYSCALE), cv2.COLOR_GRAY2BGR)
    for q, letter in marks.items():
        cx, cy = omr.bubble_center(q, "ABCD".index(letter))
        r = int(omr.GRID_BUBBLE_R * PX * 0.95)
        cv2.ellipse(img, (int(cx * PX), int(cy * PX)), (r, int(r * 0.9)), 20, 0, 360, (40, 25, 20), -1, cv2.LINE_AA)
    for q, letter in (cross or {}).items():
        cx, cy = omr.bubble_center(q, "ABCD".index(letter))
        c, r = np.array([cx * PX, cy * PX]), omr.GRID_BUBBLE_R * PX * 0.8
        cv2.line(img, tuple((c - r).astype(int)), tuple((c + r).astype(int)), (20, 20, 20), 2)
        cv2.line(img, (int(c[0] - r), int(c[1] + r)), (int(c[0] + r), int(c[1] - r)), (20, 20, 20), 2)
    return img


def draw_imperfect(img: np.ndarray, kind: str, q: int, letter: str) -> None:
    """Noto'g'ri belgilar: ✓, ○ (aylana), nuqta, chala (yarmi) bo'yalgan, och qalam."""
    cx, cy = omr.bubble_center(q, "ABCD".index(letter))
    c, r = np.array([cx * PX, cy * PX]), omr.GRID_BUBBLE_R * PX
    p = lambda dx, dy: (int(c[0] + dx * r), int(c[1] + dy * r))  # noqa: E731
    if kind == "check":
        cv2.line(img, p(-0.7, 0), p(-0.2, 0.6), (20, 20, 20), 2)
        cv2.line(img, p(-0.2, 0.6), p(0.9, -0.8), (20, 20, 20), 2)
    elif kind == "ring":
        cv2.circle(img, p(0, 0), int(r * 0.85), (20, 20, 20), 2)
    elif kind == "dot":
        cv2.circle(img, p(0, 0), int(r * 0.3), (20, 20, 20), -1)
    elif kind == "half":
        cv2.ellipse(img, p(0, 0), (int(r * 0.9), int(r * 0.9)), 0, 90, 270, (20, 20, 20), -1)
    elif kind == "faint":
        cv2.circle(img, p(0, 0), int(r * 0.9), (165, 165, 165), -1)


def add_shadow(img: np.ndarray, strength=0.4, angle=0.6) -> np.ndarray:
    """Telefon yoki qo'l soyasi: varaqning bir qismi keskin qoraygan."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    side = (np.cos(angle) * (xx - w * 0.3) + np.sin(angle) * (yy - h * 0.5)) > 0
    m = cv2.GaussianBlur(np.where(side, strength, 1.0).astype(np.float32), (0, 0), 3)[..., None]
    return np.clip(img * m, 0, 255).astype(np.uint8)


def as_photo(img: np.ndarray, seed=1, rotate=0) -> bytes:
    """Telefonda suratga olingandek: perspektiva, fon, soya, shovqin, JPEG."""
    rng = random.Random(seed)
    h, w = img.shape[:2]
    H, W = int(h * 1.3), int(w * 1.3)
    ox, oy = (W - w) / 2, (H - h) / 2
    j = lambda: rng.uniform(-0.06, 0.06)  # noqa: E731
    src = np.float32([[0, 0], [w, 0], [0, h], [w, h]])
    dst = np.float32([[ox + j() * w, oy + j() * h], [ox + w + j() * w, oy + j() * h],
                      [ox + j() * w, oy + h + j() * h], [ox + w + j() * w, oy + h + j() * h]])
    M = cv2.getPerspectiveTransform(src, dst)
    out = cv2.warpPerspective(img, M, (W, H), borderValue=(95, 100, 110))
    shade = np.linspace(0.7, 1.05, W)[None, :, None]
    out = np.clip(out * shade + np.random.default_rng(seed).normal(0, 6, out.shape), 0, 255).astype(np.uint8)
    for _ in range(rotate // 90):
        out = cv2.rotate(out, cv2.ROTATE_90_CLOCKWISE)
    return cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 75])[1].tobytes()


def bend(img: np.ndarray, shift_mm=3.6) -> np.ndarray:
    """Egilgan varaq: pastki qatorlar asta-sekin pastga (≈ 2/3 qator) va yonga suriladi, burchak belgilari joyida."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    y_mm = yy / PX
    t = np.clip((y_mm - 100) / 165, 0, 1)
    t = np.where(y_mm > 265, np.clip((279 - y_mm) / 14, 0, 1), t * t * (3 - 2 * t))
    dy = shift_mm * PX * t
    dx = 0.8 * PX * t * np.sin(xx / w * np.pi)
    return cv2.remap(img, xx - dx, yy - dy, cv2.INTER_LINEAR, borderValue=(255, 255, 255))


class OmrEngineTests(SimpleTestCase):
    def test_geometry_matches_print_layout(self):
        """Python va titul chizmasi (TypeScript) bir xil o'lchamlardan foydalanadi."""
        ts = (Path(__file__).resolve().parents[2] / "web/src/pages/print/titulGeometry.ts")
        if not ts.exists():
            self.skipTest("web/ papkasi yo'q")
        src = ts.read_text()
        num = lambda name: float(re.search(rf"{name}:\s*([\d.]+)", src).group(1))  # noqa: E731
        self.assertEqual(int(re.search(r"TITUL_VERSION = (\d+)", src).group(1)), omr.TITUL_VERSION)
        self.assertEqual((num("top"), num("rowStep"), num("numberWidth"), num("bubbleStep"), num("bubbleR")),
                         (omr.GRID_TOP, omr.GRID_ROW_STEP, omr.GRID_NUMBER_WIDTH, omr.GRID_BUBBLE_STEP, omr.GRID_BUBBLE_R))
        cols = [float(x) for x in re.search(r"columnX:\s*\[([^\]]+)\]", src).group(1).split(",")]
        self.assertEqual(tuple(cols), omr.GRID_COLUMN_X)
        qr = re.search(r"QR = \{ x: ([\d.]+), y: ([\d.]+), size: ([\d.]+)", src).groups()
        self.assertEqual(tuple(float(x) for x in qr), omr.QR_BOX)
        markers = [(float(a), float(b)) for a, b in re.findall(r"\{ x: (\d+), y: (\d+) \}", src)]
        self.assertEqual(markers, omr.MARKERS)

    def test_reads_photo_in_any_orientation(self):
        marks = {1: "A", 2: "C", 5: "D", 31: "B", 40: "A", 61: "C", 70: "D"}
        for rotate in (0, 90, 180, 270):
            r = omr.read_titul(as_photo(draw_marks(marks), seed=rotate, rotate=rotate), 70)
            self.assertEqual(r.number, "1843630")
            expected = [marks.get(i + 1, "") for i in range(70)]
            self.assertEqual(r.answers, expected, f"burilish {rotate}°")
            self.assertEqual(r.doubtful, [])
            self.assertTrue(r.image.startswith(b"\xff\xd8"))

    def test_double_and_cross_marks(self):
        img = draw_marks({3: "A", 4: "B"}, cross={4: "D", 7: "C"})
        img2 = draw_marks({3: "A", 4: "B"})
        cx, cy = omr.bubble_center(3, 2)  # 3-savolda ikkinchi javob ham to'liq bo'yalgan
        cv2.circle(img2, (int(cx * PX), int(cy * PX)), int(omr.GRID_BUBBLE_R * PX * 0.95), (30, 30, 30), -1)
        r = omr.read_titul(as_photo(img), 70)
        self.assertEqual(r.answers[3], "B")  # ✗ belgisi javob emas
        self.assertEqual(r.answers[6], "")
        self.assertEqual(r.doubtful, [])
        r2 = omr.read_titul(as_photo(img2), 70)
        self.assertEqual(r2.answers[2], "*")  # ikki javob — hisoblanmaydi

    def test_only_fully_filled_bubbles_count(self):
        """✓, ○, nuqta, chala va och belgilar hisoblanmaydi; soya bo'sh doirachani «bo'yalgan» qilmaydi."""
        marks = {1: "B", 2: "C", 3: "A", 9: "D", 35: "A", 64: "B"}
        img = draw_marks(marks)
        bad = {4: ("check", "B"), 5: ("ring", "D"), 6: ("dot", "A"), 7: ("half", "C"), 8: ("faint", "B"),
               33: ("check", "C"), 62: ("ring", "A")}
        for q, (kind, letter) in bad.items():
            draw_imperfect(img, kind, q, letter)
        for i, (strength, angle) in enumerate([(1.0, 0), (0.4, 0.6), (0.3, 2.0), (0.5, -1.0)]):
            shot = add_shadow(img, strength, angle) if strength < 1 else img
            r = omr.read_titul(as_photo(shot, seed=i), 70)
            self.assertEqual(r.answers, [marks.get(n + 1, "") for n in range(70)], f"soya {i}")

    def test_bent_page(self):
        """Varaq egilgan (kitob ustida, qo'lda) — pastki qatorlar bir qatorgacha siljigan bo'lsa ham to'g'ri o'qiladi."""
        marks = {1: "A", 15: "B", 26: "C", 28: "B", 30: "D", 31: "C", 56: "B", 58: "B", 60: "D", 61: "A", 68: "C", 70: "D"}
        img = draw_marks(marks)
        draw_imperfect(img, "check", 59, "C")
        draw_imperfect(img, "dot", 57, "B")
        for seed in (1, 2):
            r = omr.read_titul(as_photo(bend(img), seed=seed), 70)
            self.assertEqual(r.answers, [marks.get(n + 1, "") for n in range(70)], f"seed {seed}")

    def test_rejects_non_titul(self):
        blank = np.full((1400, 1000, 3), 230, np.uint8)
        with self.assertRaises(omr.OmrError):
            omr.read_titul(cv2.imencode(".jpg", blank)[1].tobytes())
        with self.assertRaises(omr.OmrError):
            omr.read_titul(b"not an image")


class ScanFlowTests(test_phase3.BookletTests):
    def prepare(self):
        self.ready_exam()
        self.assertEqual(self.gen().status_code, 200)
        # Rasm (fixture) 1843630 raqamli kitobcha uchun chizilgan
        self.booklet = Booklet.objects.get(student=self.students[0])
        Booklet.objects.filter(pk=self.booklet.pk).update(number="1843630")
        self.booklet.refresh_from_db()
        self.key = self.booklet.answer_key()  # 5 ta savol: 3 matematika + 2 ingliz tili

    def upload(self, data: bytes, h=None, device="test-device-0000000001"):
        return self.c.post("/api/scans", {"image": SimpleUploadedFile("t.jpg", data, "image/jpeg")},
                           HTTP_X_SCANNER_DEVICE=device, **(h or self.ha))

    def wrong(self, letter):
        return "ABCD"[("ABCD".index(letter) + 1) % 4]

    def test_scan_once_and_edit(self):
        self.prepare()
        k = self.key
        marks = {1: k[0], 2: k[1], 3: self.wrong(k[2]), 5: k[4]}  # 4-savol bo'sh
        photo = as_photo(draw_marks(marks), seed=7, rotate=180)

        self.assertEqual(self.upload(photo, self.hd).status_code, 403)  # direktor skanerlay olmaydi
        r = self.upload(photo)
        self.assertEqual(r.status_code, 201, r.content)
        d = r.json()
        self.assertEqual(d["number"], "1843630")
        self.assertEqual(d["answers"], [k[0], k[1], self.wrong(k[2]), "", k[4]])
        self.assertEqual(d["correct"], 3)
        self.assertEqual([s["correct"] for s in d["sections"]], [2, 1])
        self.assertEqual(d["status"], "ok")
        res = Result.objects.get()
        self.assertTrue(res.image.name.endswith("/1843630.jpg"))
        self.assertEqual(self.c.get(f"/api/results/{res.id}/image", **self.hd).status_code, 200)

        # Qayta skanerlash mumkin emas
        again = self.upload(as_photo(draw_marks({1: "A"}), seed=9))
        self.assertEqual(again.status_code, 409)
        self.assertEqual(again.json()["result"], res.id)
        self.assertIn("allaqachon skanerlangan", again.json()["detail"])
        self.assertEqual(Result.objects.count(), 1)

        # Tuzatish: sababsiz — rad etiladi
        url = f"/api/results/{res.id}"
        patch = lambda body, h=None: self.c.patch(url, body, content_type="application/json", **(h or self.ha))  # noqa: E731
        self.assertEqual(patch({"answers": {"4": k[3]}}).status_code, 400)
        self.assertEqual(patch({"answers": {"4": k[3]}, "reason": "Tekshirildi"}, self.hd).status_code, 403)
        d = patch({"answers": {"4": k[3]}, "reason": "Skaner o'qimagan, titulda aniq belgilangan"}).json()
        self.assertEqual(d["correct"], 4)
        self.assertEqual(d["scanned"][3], "")  # skaner o'qigani o'zgarmaydi
        # Fan bo'yicha to'g'ri javoblar sonini qo'lda o'zgartirish (istisno holat), chegaradan oshmaydi
        d = patch({"adjust": {"4": 1}, "reason": "Apellyatsiya: 5-savol kaliti noaniq"}).json()
        self.assertEqual([s["correct"] for s in d["sections"]], [2, 2])  # 2 ta savoldan 2 tadan oshmaydi
        d = patch({"adjust": {"1": -1}, "reason": "Ko'chirish aniqlandi"}).json()
        self.assertEqual(d["correct"], 3)
        self.assertEqual(len(d["edits"]), 3)
        self.assertEqual({e["kind"] for e in d["edits"]}, {"answer", "adjust"})
        self.assertEqual(ResultEdit.objects.count(), 3)
        self.assertEqual(patch({"adjust": {"1": 9}, "reason": "x x x"}).status_code, 400)

        # Imtihon natijalari ro'yxati
        rows = self.c.get(f"/api/exams/{self.exam_id}/results", **self.hd).json()
        self.assertEqual((rows["total"], rows["scanned"]), (3, 1))
        mine = next(x for x in rows["rows"] if x["number"] == "1843630")
        self.assertEqual(mine["result"]["correct"], 3)
        self.assertTrue(mine["result"]["edited"])

    def test_analytics_and_excel(self):
        self.prepare()
        k = self.key
        d = self.upload(as_photo(draw_marks({1: k[0], 2: self.wrong(k[1]), 3: k[2], 5: k[4]}))).json()
        a = self.c.get(f"/api/exams/{self.exam_id}/analytics", **self.hd).json()
        self.assertEqual(a["summary"]["scanned"], 1)
        self.assertEqual(a["summary"]["total"], 3)
        self.assertEqual(sum(a["distribution"]), 1)
        self.assertEqual(len(a["subjects"]), 2)
        qs = a["questions"]
        self.assertEqual(len(qs), 5)
        self.assertEqual(sum(q["right"] for q in qs), d["correct"])  # aralashtirilgan harflar to'g'ri qaytarilgan
        self.assertEqual(sum(q["blank"] for q in qs), 1)
        wrong = next(q for q in qs if q["right"] == 0 and q["blank"] == 0)
        self.assertEqual(sum(wrong["choices"].values()), 1)
        self.assertNotEqual(max(wrong["choices"], key=wrong["choices"].get), wrong["correct"])
        r = self.c.get(f"/api/exams/{self.exam_id}/results.xlsx", **self.hd)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.content.startswith(b"PK"))
        from openpyxl import load_workbook
        import io as _io
        wb = load_workbook(_io.BytesIO(r.content))
        self.assertEqual(wb.sheetnames, ["Natijalar", "Savollar tahlili"])
        self.assertEqual(wb["Natijalar"]["B4"].value, self.students[0].full_name)  # skanerlangan birinchi
        sheets = self.c.get(f"/api/exams/{self.exam_id}/result-sheets?number=1843630", **self.hd).json()
        self.assertTrue(sheets["1843630"]["image"].startswith("data:image/jpeg;base64,"))
        self.assertEqual(self.c.get(f"/api/exams/{self.exam_id}/analytics", **self.ht).status_code, 403)

    def test_cancel_and_rescan(self):
        """Noto'g'ri belgilar hisoblanmaydi va natija darhol yakuniy saqlanadi.
        Natija bekor qilinsa — titulni qayta skanerlash mumkin."""
        from apps.audit.models import AuditLog

        self.prepare()
        k = self.key
        img = draw_marks({1: k[0], 2: k[1], 3: k[2], 4: k[3]}, cross={5: k[4]})
        d = self.upload(as_photo(img)).json()
        self.assertEqual((d["status"], d["answers"][4], d["correct"]), ("ok", "", 4))
        rid = d["id"]
        image = Result.objects.get().image
        url = f"/api/results/{rid}"
        delete = lambda body, h=None: self.c.delete(url, body, content_type="application/json", **(h or self.ha))  # noqa: E731
        self.assertEqual(delete({"reason": "Qayta"}, self.hd).status_code, 403)  # direktor bekor qila olmaydi
        self.assertEqual(delete({"reason": ""}).status_code, 400)  # sababsiz — yo'q
        self.assertEqual(delete({"reason": "O'quvchi titulni noto'g'ri bo'yagan"}).status_code, 204)
        self.assertFalse(Result.objects.exists())
        self.assertFalse(image.storage.exists(image.name))
        self.assertTrue(AuditLog.objects.filter(action="result.cancelled").exists())
        self.assertEqual(self.c.get(url, **self.ha).status_code, 404)
        # Qayta skanerlash
        d = self.upload(as_photo(draw_marks({1: k[0], 2: k[1], 3: k[2], 4: k[3], 5: k[4]}), seed=5)).json()
        self.assertEqual(d["correct"], 5)
        self.assertNotEqual(d["id"], rid)

    def test_returned_test_discards_old_booklets_and_results(self):
        """Admin testni qaytarishi bilan shu sinfning kitobchalari, titullari va natijalari o'chadi."""
        from apps.bot.models import BookletIndex
        from django_tenants.utils import schema_context

        self.prepare()
        k = self.key
        d = self.upload(as_photo(draw_marks({1: k[0], 2: k[1]}))).json()
        image = Result.objects.get().image
        tid = self.c.get("/api/my/tasks", **self.ht).json()[0]["id"]
        before = self.c.get(f"/api/tasks/{tid}", **self.ht).json()
        self.assertEqual((before["booklets"], before["results"]), (3, 1))  # ogohlantirish uchun
        r = self.post(f"/api/tasks/{tid}/reopen", {"note": "12-savol xato"}, self.ha)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual((r.json()["booklets"], r.json()["results"]), (0, 0))  # qaytarilishi bilan o'chdi
        self.assertFalse(Result.objects.exists())
        self.assertFalse(Booklet.objects.exists())
        self.assertFalse(image.storage.exists(image.name))
        with schema_context("public"):
            self.assertFalse(BookletIndex.objects.filter(number="1843630").exists())
        # Eski titul endi skanerlanmaydi
        r = self.upload(as_photo(draw_marks({1: k[0]}), seed=3))
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.post(f"/api/tasks/{tid}/finalize", {}, self.ht).status_code, 200)
        r = self.upload(as_photo(draw_marks({1: k[0]}), seed=4))
        self.assertEqual(r.status_code, 400)
        self.assertIn("topilmadi", r.json()["detail"])
        self.assertEqual(self.gen().json()["created"], 3)
        self.assertNotIn(d["number"], set(Booklet.objects.values_list("number", flat=True)))

    def test_unknown_booklet(self):
        self.prepare()
        Booklet.objects.filter(pk=self.booklet.pk).update(number="7777777")
        r = self.upload(as_photo(draw_marks({1: "A"})))
        self.assertEqual(r.status_code, 400)
        self.assertIn("topilmadi", r.json()["detail"])


# Ota klassning testlari bu yerda qayta ishga tushmasin
for _name in dir(test_phase3.BookletTests):
    if _name.startswith("test_") and _name not in ScanFlowTests.__dict__:
        setattr(ScanFlowTests, _name, None)
