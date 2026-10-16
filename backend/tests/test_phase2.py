"""2-bosqich testlari: imtihon, test vazifalari, variantlar, savollar, rasmlar."""
import shutil
import tempfile
from datetime import date, timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings

from apps.accounts.models import User
from apps.exams.models import TestTask, Variant
from apps.school.models import ClassSubject, SchoolClass, Student, Subject

from .test_phase1 import TenantApiTestCase

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def q(n=1, **kw):
    return {"text": f"Savol {n}: $x^2={n}$", "option_a": "1", "option_b": "2", "option_c": "3",
            "option_d": "4", "correct": "B", **kw}


class ExamFlowTests(TenantApiTestCase):
    def setUp(self):
        super().setUp()
        self.media = tempfile.mkdtemp()
        self.override = override_settings(MEDIA_ROOT=self.media)
        self.override.enable()
        self.admin = self.make_user(User.Role.ADMIN, "Ad", "Min")
        self.director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        self.teacher = self.make_user(User.Role.TEACHER, "Malika", "Yusupova")
        self.other = self.make_user(User.Role.TEACHER, "Bek", "Toshmatov")
        self.c7 = SchoolClass.objects.create(grade=7, letter="A")
        self.c8 = SchoolClass.objects.create(grade=8, letter="A")
        math = Subject.objects.create(name="Matematika")
        eng = Subject.objects.create(name="Ingliz tili")
        ClassSubject.objects.create(school_class=self.c7, subject=math, kind="main", question_count=3,
                                    teacher=self.teacher)
        ClassSubject.objects.create(school_class=self.c7, subject=eng, kind="mandatory", question_count=2,
                                    teacher=self.other)
        self.ha, self.hd = self.auth(self.admin), self.auth(self.director)
        self.ht, self.ho = self.auth(self.teacher), self.auth(self.other)

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media, ignore_errors=True)
        super().tearDown()

    def create_exam(self, classes=None):
        today = date.today()
        return self.post("/api/exams", {
            "title": "Oktabr oylik imtihoni", "exam_date": str(today + timedelta(days=10)),
            "deadline": str(today + timedelta(days=7)), "classes": classes or [self.c7.id],
        }, self.ha)

    def test_exam_creation_and_permissions(self):
        # Fan rejasi yo'q sinf
        r = self.create_exam([self.c7.id, self.c8.id])
        self.assertEqual(r.status_code, 400)
        self.assertIn("8-A", r.content.decode())
        # Direktor yarata olmaydi, lekin ko'radi
        self.assertEqual(self.post("/api/exams", {"title": "X"}, self.hd).status_code, 403)
        r = self.create_exam()
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertEqual(body["tasks_total"], 2)
        self.assertEqual(body["percent"], 0)
        self.assertEqual(self.c.get("/api/exams", **self.hd).status_code, 200)
        # O'qituvchi faqat o'z vazifasini ko'radi
        mine = self.c.get("/api/my/tasks", **self.ht).json()
        self.assertEqual([t["subject"] for t in mine], ["Matematika"])
        other_task = TestTask.objects.get(subject__name="Ingliz tili")
        self.assertEqual(self.c.get(f"/api/tasks/{other_task.id}", **self.ht).status_code, 404)
        self.assertEqual(self.c.get("/api/exams", **self.ht).status_code, 403)

    def test_variant_questions(self):
        self.create_exam()
        task = self.c.get("/api/my/tasks", **self.ht).json()[0]
        r = self.post(f"/api/tasks/{task['id']}/variants", {"level": "easy"}, self.ht)
        self.assertEqual(r.status_code, 201)
        vid = r.json()["id"]
        # Boshqa o'qituvchi bu variantga savol qo'sha olmaydi
        self.assertEqual(self.post(f"/api/variants/{vid}/questions", q(), self.ho).status_code, 404)
        # Noto'g'ri savollar
        self.assertEqual(self.post(f"/api/variants/{vid}/questions", q(correct=""), self.ht).status_code, 400)
        self.assertEqual(self.post(f"/api/variants/{vid}/questions", q(option_c=" "), self.ht).status_code, 400)
        self.assertEqual(self.post(f"/api/variants/{vid}/questions", q(text="$x"), self.ht).status_code, 400)
        ids = []
        for i in range(2):
            r = self.post(f"/api/variants/{vid}/questions", q(i), self.ht)
            self.assertEqual(r.status_code, 201, r.content)
            ids.append(r.json()["id"])
        ids.append(self.post(f"/api/variants/{vid}/questions", q(3), self.ht).json()["id"])
        # Tartibni o'zgartirish va tahrirlash
        self.assertEqual(self.post(f"/api/variants/{vid}/reorder", {"ids": ids[::-1]}, self.ht).status_code, 200)
        self.assertEqual(self.patch(f"/api/questions/{ids[0]}", {"correct": "D"}, self.ht).status_code, 200)
        v = self.c.get(f"/api/variants/{vid}", **self.ht).json()
        self.assertEqual([x["id"] for x in v["questions"]], ids[::-1])
        self.assertEqual(v["questions"][-1]["correct"], "D")
        self.assertTrue(v["can_edit"])
        # Nusxa variant
        r = self.post(f"/api/tasks/{task['id']}/variants", {"copy_from": vid}, self.ht)
        vid2 = r.json()["id"]
        self.assertEqual(len(self.c.get(f"/api/variants/{vid2}", **self.ht).json()["questions"]), 3)
        # Savolli imtihonni o'chirib bo'lmaydi
        exam = self.c.get("/api/exams", **self.ha).json()[0]
        self.assertEqual(self.c.delete(f"/api/exams/{exam['id']}", **self.ha).status_code, 400)

    def test_assign_and_finalize(self):
        s1 = Student.objects.create(school_class=self.c7, last_name="Aliyev", first_name="Vali")
        s2 = Student.objects.create(school_class=self.c7, last_name="Karimova", first_name="Zuhra")
        other_class = Student.objects.create(school_class=self.c8, last_name="Boshqa", first_name="Sinf")
        self.create_exam()
        tid = self.c.get("/api/my/tasks", **self.ht).json()[0]["id"]
        v1 = self.post(f"/api/tasks/{tid}/variants", {}, self.ht).json()["id"]
        v2 = self.post(f"/api/tasks/{tid}/variants", {}, self.ht).json()["id"]
        for i in range(3):
            self.post(f"/api/variants/{v1}/questions", q(i), self.ht)
        # Savol yetarli emas, o'quvchilar biriktirilmagan
        r = self.post(f"/api/tasks/{tid}/finalize", {}, self.ht)
        self.assertEqual(r.status_code, 400)
        self.assertIn("2", r.json()["detail"])
        for i in range(3):
            self.post(f"/api/variants/{v2}/questions", q(i), self.ht)
        t = self.c.get(f"/api/tasks/{tid}", **self.ht).json()
        self.assertEqual(t["status"], "in_progress")
        self.assertEqual((t["students"], t["assigned"]), (2, 0))
        # Biriktirish: boshqa sinf o'quvchisi va begona variant rad etiladi
        url = f"/api/tasks/{tid}/assignments"
        self.assertEqual(self.post(url, {"assignments": {str(other_class.id): v1}}, self.ht).status_code, 400)
        self.assertEqual(self.post(url, {"assignments": {str(s1.id): 999999}}, self.ht).status_code, 400)
        self.assertEqual(self.post(url, {"assignments": {str(s1.id): v1}}, self.hd).status_code, 403)
        self.assertEqual(self.post(url, {"assignments": {str(s1.id): v1}}, self.ht).status_code, 200)
        r = self.post(f"/api/tasks/{tid}/finalize", {}, self.ht)
        self.assertEqual(r.status_code, 400)
        self.assertIn("1 ta o'quvchiga", r.json()["detail"])
        self.post(url, {"assignments": {str(s2.id): v2}}, self.ht)
        got = self.c.get(url, **self.hd).json()
        self.assertEqual({x["id"]: x["variant"] for x in got["students"]}, {s1.id: v1, s2.id: v2})
        self.assertEqual(self.c.get(f"/api/tasks/{tid}", **self.ht).json()["status"], "ready")
        # Yakunlash -> adminga chop etishga tayyor, tahrirlab bo'lmaydi
        r = self.post(f"/api/tasks/{tid}/finalize", {}, self.ht)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["status"], "finalized")
        self.assertEqual(self.post(f"/api/variants/{v1}/questions", q(9), self.ht).status_code, 400)
        self.assertEqual(self.post(url, {"assignments": {str(s1.id): v2}}, self.ht).status_code, 400)
        exam = self.c.get("/api/exams", **self.ha).json()[0]
        self.assertEqual((exam["tasks_ready"], exam["tasks_total"]), (1, 2))
        # Admin izohsiz qayta ocholmaydi, direktor umuman ocholmaydi
        self.assertEqual(self.post(f"/api/tasks/{tid}/reopen", {}, self.ha).status_code, 400)
        self.assertEqual(self.post(f"/api/tasks/{tid}/reopen", {"note": "x"}, self.hd).status_code, 403)
        r = self.post(f"/api/tasks/{tid}/reopen", {"note": "2-variantda xato bor"}, self.ha)
        self.assertEqual(r.status_code, 200)
        t = self.c.get(f"/api/tasks/{tid}", **self.ht).json()
        self.assertEqual((t["status"], t["reopen_note"]), ("returned", "2-variantda xato bor"))
        # O'qituvchi qayta yakunlaydi, keyin o'zi qayta ochadi (imtihon kunigacha)
        self.assertEqual(self.post(f"/api/tasks/{tid}/finalize", {}, self.ht).status_code, 200)
        self.assertEqual(self.post(f"/api/tasks/{tid}/reopen", {}, self.ht).status_code, 200)
        # Variant o'chirilsa, uning biriktirishlari ham o'chadi
        self.assertEqual(self.c.delete(f"/api/variants/{v2}", **self.ht).status_code, 204)
        self.assertEqual(self.c.get(f"/api/tasks/{tid}", **self.ht).json()["assigned"], 1)

    def test_teacher_change_moves_task(self):
        self.create_exam()
        cs = ClassSubject.objects.get(subject__name="Matematika")
        self.assertEqual(self.patch(f"/api/class-subjects/{cs.id}", {"teacher": self.other.id}, self.ha).status_code, 200)
        self.assertEqual(len(self.c.get("/api/my/tasks", **self.ho).json()), 2)
        self.assertEqual(len(self.c.get("/api/my/tasks", **self.ht).json()), 0)

    def test_assets(self):
        r = self.c.post("/api/assets", {"file": SimpleUploadedFile("a.png", PNG)}, **self.ht)
        self.assertEqual(r.status_code, 201, r.content)
        aid = r.json()["id"]
        bad = self.c.post("/api/assets", {"file": SimpleUploadedFile("a.svg", b"<svg></svg>")}, **self.ht)
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.c.get(f"/api/assets/{aid}").status_code, 401)
        r = self.c.get(f"/api/assets/{aid}", **self.ha)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "image/png")
        # Savolda rasm ishlatish
        self.create_exam()
        task = self.c.get("/api/my/tasks", **self.ht).json()[0]
        vid = self.post(f"/api/tasks/{task['id']}/variants", {}, self.ht).json()["id"]
        ok = self.post(f"/api/variants/{vid}/questions", q(text=f"Rasmga qarang [img:{aid}]"), self.ht)
        self.assertEqual(ok.status_code, 201)
        missing = self.post(f"/api/variants/{vid}/questions",
                            q(text="[img:00000000-0000-0000-0000-000000000000]"), self.ht)
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(Variant.objects.get(pk=vid).questions.count(), 1)


# ---------------------------------------------------------------- Word import
def make_docx(paragraphs_xml: list[str], image: bytes | None = None, numbering: str | None = None) -> bytes:
    """Sinov uchun haqiqiy .docx yasaydi (Word formula va rasm bilan)."""
    import io
    import zipfile

    ns = ('xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
          'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" '
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
          'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
          'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"')
    body = "".join(paragraphs_xml)
    doc = f'<?xml version="1.0" encoding="UTF-8"?><w:document {ns}><w:body>{body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1134" w:right="1134"/></w:sectPr></w:body></w:document>'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr("word/document.xml", doc)
        rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        if image:
            rels += '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>'
            z.writestr("word/media/image1.png", image)
        rels += '<Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.wmf"/>'
        z.writestr("word/media/image2.wmf", b"\x01\x00\x09\x00")
        z.writestr("word/_rels/document.xml.rels", rels + "</Relationships>")
        if numbering:
            z.writestr("word/numbering.xml", numbering)
    return buf.getvalue()


def P(*runs):
    return "<w:p>" + "".join(runs) + "</w:p>"


def T(text):
    return f'<w:r><w:t xml:space="preserve">{text}</w:t></w:r>'


FRAC = ('<m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f>'
        '<m:r><m:t>+</m:t></m:r><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>'
        '<m:r><m:t>≤</m:t></m:r><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e><m:r><m:t>π</m:t></m:r></m:e></m:rad></m:oMath>')
DRAWING = ('<w:r><w:drawing><wp:inline><wp:extent cx="3060000" cy="1000000"/><a:graphic><a:graphicData>'
           '<a:blip r:embed="rId9"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>')
OLE = '<w:r><w:object><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:imagedata r:id="rId10"/></v:shape></w:object></w:r>'


class WordImportTests(ExamFlowTests):
    def variant(self):
        self.create_exam()
        task = self.c.get("/api/my/tasks", **self.ht).json()[0]
        return self.post(f"/api/tasks/{task['id']}/variants", {}, self.ht).json()["id"]

    def upload(self, vid, data, name="test.docx", h=None):
        return self.c.post(f"/api/variants/{vid}/import", {"file": SimpleUploadedFile(name, data)}, **(h or self.ht))

    def test_omml(self):
        from xml.etree import ElementTree as ET

        from apps.exams.omml import omml_to_latex
        el = ET.fromstring(f'<root xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">{FRAC}</root>')[0]
        self.assertEqual(omml_to_latex(el), r"\frac{a}{b}+{x}^{2}\le \sqrt{\pi }")

    def test_preview_and_commit(self):
        vid = self.variant()
        docx = make_docx([
            P(T("Yo'riqnoma: har bir savol # bilan")),
            P(T("# 1. Hisoblang: "), FRAC),
            P(T("A) 1")), P(T("+B) 2")), P(T("C) 3")), P(T("D) 4")),
            P(T("# Rasmga qarang")), P(DRAWING),
            P(T("A) bir  +B) ikki  C) uch  D) to'rt")),
            P(T("# Xato savol: to'g'ri javob yo'q")), P(T("A) 1")), P(T("B) 2")), P(T("C) 3")),
            P(T("# Eski formula "), OLE), P(T("+A) 1")), P(T("B) 2")), P(T("C) 3")), P(T("D) 4")),
        ], image=PNG)
        r = self.upload(vid, docx)
        self.assertEqual(r.status_code, 200, r.content)
        body = r.json()
        qs = body["questions"]
        self.assertTrue(body["preamble_skipped"])
        self.assertEqual(body["images"], 1)
        self.assertEqual(body["broken_images"], 1)
        self.assertEqual(len(qs), 4)
        self.assertEqual(qs[0]["text"], r"Hisoblang: $\frac{a}{b}+{x}^{2}\le \sqrt{\pi }$")
        self.assertEqual(qs[0]["correct"], [1])
        self.assertRegex(qs[1]["text"], r"^Rasmga qarang\n\[img:[0-9a-f-]{36}\|50\]$")
        self.assertEqual(qs[1]["options"], ["bir", "ikki", "uch", "to'rt"])
        self.assertEqual(qs[2]["correct"], [])
        self.assertEqual(len(qs[2]["options"]), 3)
        self.assertIn("[rasm o'qilmadi]", qs[3]["text"])
        # Hali birorta savol qo'shilmagan
        self.assertEqual(self.c.get(f"/api/variants/{vid}", **self.ht).json()["questions"], [])

        def payload(q, correct=None):
            o = q["options"] + [""] * (4 - len(q["options"]))
            c = correct if correct is not None else ("ABCD"[q["correct"][0]] if len(q["correct"]) == 1 else "")
            return {"text": q["text"], "option_a": o[0], "option_b": o[1], "option_c": o[2], "option_d": o[3], "correct": c}

        # Xatolilari bilan yuborib bo'lmaydi
        bad = self.post(f"/api/variants/{vid}/import/commit", {"questions": [payload(q) for q in qs[:3]]}, self.ht)
        self.assertEqual(bad.status_code, 400)
        self.assertIn("2", bad.json()["fields"]["items"])
        self.assertEqual(self.c.get(f"/api/variants/{vid}", **self.ht).json()["questions"], [])
        # Tuzatilgandan keyin
        fixed = payload({**qs[2], "options": qs[2]["options"] + ["4"]}, "A")
        ok = self.post(f"/api/variants/{vid}/import/commit", {"questions": [payload(qs[0]), payload(qs[1]), fixed]}, self.ht)
        self.assertEqual(ok.status_code, 201, ok.content)
        self.assertEqual(ok.json()["added"], 3)
        v = self.c.get(f"/api/variants/{vid}", **self.ht).json()
        self.assertEqual([q["correct"] for q in v["questions"]], ["B", "B", "A"])

    def test_rejects(self):
        vid = self.variant()
        self.assertEqual(self.upload(vid, b"not a zip").status_code, 400)
        self.assertEqual(self.upload(vid, make_docx([P(T("faqat matn"))])).status_code, 400)
        self.assertEqual(self.upload(vid, b"x", name="a.doc").status_code, 400)
        # Boshqa o'qituvchi
        self.assertEqual(self.upload(vid, make_docx([P(T("# q"))]), h=self.ho).status_code, 404)


LETTER_LIST = ('<?xml version="1.0"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
               '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/>'
               '<w:lvlText w:val="%1)"/></w:lvl></w:abstractNum><w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num>'
               '<w:num w:numId="6"><w:abstractNumId w:val="0"/></w:num></w:numbering>')


def LI(num, *runs):
    return f'<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="{num}"/></w:numPr></w:pPr>' + "".join(runs) + "</w:p>"


class WordFormatTests(TenantApiTestCase):
    def test_auto_lettered_list_and_functions(self):
        import itertools

        from apps.exams.word_import import parse_docx
        sin = ('<m:oMath><m:limLow><m:e><m:r><m:rPr><m:sty m:val="p"/></m:rPr><m:t>lim</m:t></m:r></m:e>'
               '<m:lim><m:r><m:t>x→0</m:t></m:r></m:lim></m:limLow><m:r><m:rPr><m:sty m:val="p"/></m:rPr><m:t>sin</m:t></m:r>'
               '<m:r><m:t>x</m:t></m:r></m:oMath>')
        doc = make_docx([
            P(T("# Hisoblang: "), sin),
            LI(5, T("1")), LI(5, T("+0")), LI(5, T("2")), LI(5, T("−1")),
            P(T("# Ikkinchi")),
            LI(6, T("a")), LI(6, T("b")), LI(6, T("c")), LI(6, T("+d")),
        ], numbering=LETTER_LIST)
        ids = itertools.count()
        r = parse_docx(doc, lambda d, e, t: f"{next(ids):08d}-0000-0000-0000-000000000000")
        q1, q2 = r["questions"]
        self.assertEqual(q1["text"], r"Hisoblang: $\lim_{x\to 0}\sin x$")
        self.assertEqual(q1["options"], ["1", "0", "2", "−1"])
        self.assertEqual(q1["correct"], [1])
        self.assertEqual(q2["options"], ["a", "b", "c", "d"])
        self.assertEqual(q2["correct"], [3])


# MathType 7 (Equation.DSMT4) formulalarining "Equation Native" oqimi — haqiqiy test faylidan
MTEF_MIXED_FRACTION = bytes.fromhex(
    "1c000000020067c2e40000004b87a90034d87c005c093a03f4963cba050100070444534d543700011357696e416c6c426173"
    "6963436f6465506167657300110554696d6573204e657720526f6d616e00110353796d626f6c001105436f7572696572204e"
    "65770011044d5420457874726100120008212f458f442f4150f4100f475f4150f21f1e4150f4150f4100f445f425f48f425f"
    "4100f4100f435f4100f48f45f42a5f48f48f4100f4100f40f48f417f48f4100f412a5f445f45f45f45f45f410f0c01000100"
    "010202020200020001010100030001000400000a0100020088340003000b0000010002008838000001000200883100020088"
    "310000000000"
)
MTEF_SYSTEM = bytes.fromhex(
    "1c000000020067c23e0100004b87a90034d87c005c093a03f4963cba050100070444534d543700011357696e416c6c426173"
    "6963436f6465506167657300110554696d6573204e657720526f6d616e00110353796d626f6c001105436f7572696572204e"
    "65770011044d5420457874726100120008212f27f25f218f212f475f4150f21f1e4150f4150f4100f445f425f48f425f4100"
    "f4100f435f4100f21f20a5f20a25f48f21f4100f4100f40f48f417f48f4100f21a5f445f45f45f45f45f410f0c0100010001"
    "0202020200020001010100030001000400000a010010000000000000000f0103000201000f00010005000101010201000001"
    "000f010200883300020083780002048612222d020088320002008379000204863d003d0200883100000f0001000f01020088"
    "3400020083780002048612222d02008379000204863d003d02048612222d02008832000000000200967b00000000"
)


class MathTypeTests(SimpleTestCase):
    def test_mathtype_formulas(self):
        from apps.exams.mtef import equation_native_to_latex
        self.assertEqual(equation_native_to_latex(MTEF_MIXED_FRACTION), r"4\frac{8}{11}")
        self.assertEqual(equation_native_to_latex(MTEF_SYSTEM), r"\begin{cases}3x-2y=1 \\ 4x-y=-2\end{cases}")

    def test_word_symbols_and_scripts(self):
        from apps.exams.word_import import _attach_script, _symbol_char
        self.assertEqual(_symbol_char("Symbol", "F02D"), "−")
        out = ["Tenglama: 5x"]
        _attach_script(out, "2", "^")
        self.assertEqual("".join(out), "Tenglama: 5$x^{2}$")
        out = ["$x^{2}$"]
        _attach_script(out, "1", "_")
        self.assertEqual("".join(out), "$x^{2}_{1}$")
