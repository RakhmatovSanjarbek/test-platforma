"""6-bosqich: sertifikatlar — turi, darajasi va foizi har bir o'quvchiga qo'lda kiritiladi.
Titulda sertifikatli fan chizib qo'yiladi, natijada fan bali sertifikat bo'yicha (DTM kabi)."""
from datetime import timedelta
from decimal import Decimal

from django.db import connection
from django.test import override_settings

from apps.bot import service
from apps.exams.models import Booklet, Result
from apps.school.models import Certificate, Subject

from . import test_phase4
from .test_phase4 import as_photo, draw_marks


@override_settings(BOT_PDF=False)
class CertificateTests(test_phase4.ScanFlowTests):
    def send(self, method, url, body=None, h=None):
        return getattr(self.c, method)(url, body or {}, content_type="application/json", **(h or self.ha))

    def cert(self, **kw):
        st = self.students[0]
        body = {"student": st.id, "subject": Subject.objects.get(name="Ingliz tili").id, "name": "CEFR", "level": "B1",
                "percent": 75, **kw}
        return self.send("post", "/api/certificates", body)

    def test_certificate_bonus(self):
        self.prepare()
        k = self.key  # 1-3 — Matematika, 4-5 — Ingliz tili
        st = self.students[0]
        eng = Subject.objects.get(name="Ingliz tili")
        body = {"student": st.id, "subject": eng.id, "name": "CEFR", "level": "B1", "percent": 75}
        self.assertEqual(self.send("post", "/api/certificates", body, self.hd).status_code, 403)
        self.assertEqual(self.send("post", "/api/certificates", {**body, "percent": 0}).status_code, 400)
        self.assertEqual(self.send("post", "/api/certificates", {**body, "name": " "}).status_code, 400)
        r = self.send("post", "/api/certificates", body)
        self.assertEqual(r.status_code, 201, r.content)
        cert = r.json()
        self.assertEqual((cert["label"], cert["percent"], cert["class_id"]), ("CEFR B1", 75.0, st.school_class_id))
        self.assertEqual(self.send("post", "/api/certificates", body).status_code, 400)  # bitta fandan bitta

        # Titulda shu fan bo'limi sertifikat bilan belgilanadi (chizib qo'yiladi)
        p = self.c.get(f"/api/exams/{self.exam_id}/print?class={st.school_class_id}", **self.ha).json()
        mine = next(b for b in p["booklets"] if b["number"] == "1843630")
        self.assertEqual([s["certificate"] for s in mine["sections"]], [None, {"label": "CEFR B1", "percent": 75.0}])

        # Ingliz tilidan 0 ta to'g'ri → sertifikat 75% ballni beradi
        d = self.upload(as_photo(draw_marks({1: k[0], 2: k[1], 3: k[2]}))).json()
        sec = d["sections"][1]
        points = Decimal(sec["points"])
        self.assertEqual(Decimal(sec["score"]), (2 * points * Decimal("0.75")).quantize(Decimal("0.01")))
        self.assertEqual(sec["certificate"], {"label": "CEFR B1", "percent": 75.0})
        self.assertEqual(Decimal(d["bonus"]), Decimal(sec["bonus"]))
        self.assertEqual(d["correct"], 3)

        # Foizni o'zgartirish — natija darhol qayta hisoblanadi; bot xabarida izoh
        self.assertEqual(self.send("patch", f"/api/certificates/{cert['id']}", {"percent": 100, "level": "B2"}).status_code, 200)
        res = Result.objects.get()
        self.assertEqual(Decimal(res.sections[1]["score"]), 2 * points)
        self.assertIn("🎓 CEFR B2 (100", service.result_message(connection.tenant, res, "uz", with_pdf=False).text)

        # Muddati tugagan — hisoblanmaydi; o'chirilsa — bonus yo'qoladi
        self.send("patch", f"/api/certificates/{cert['id']}", {"valid_until": str(res.exam.exam_date - timedelta(days=1))})
        res.refresh_from_db()
        self.assertNotIn("certificate", res.sections[1])
        self.send("patch", f"/api/certificates/{cert['id']}", {"valid_until": None})
        self.assertEqual(self.send("delete", f"/api/certificates/{cert['id']}").status_code, 204)
        res.refresh_from_db()
        self.assertEqual(res.bonus, 0)
        self.assertFalse(Certificate.objects.exists())
        self.assertEqual(self.c.get(f"/api/exams/{self.exam_id}/results.xlsx", **self.ha).status_code, 200)

    def test_manual_adjust_on_sheet(self):
        """Sertifikatsiz istisno: to'g'ri javoblar soni qo'lda oshirilsa — natija varaqasida sababi bilan ko'rinadi."""
        self.prepare()
        k = self.key
        d = self.upload(as_photo(draw_marks({1: k[0]}))).json()
        r = self.send("patch", f"/api/results/{d['id']}", {"adjust": {"1": 2}, "reason": "Apellyatsiya: 2 ta savol"})
        self.assertEqual(r.status_code, 200)
        sheet = self.c.get(f"/api/exams/{self.exam_id}/result-sheets?number=1843630", **self.ha).json()["1843630"]
        self.assertEqual(sheet["sections"][0]["adjust"], 2)
        self.assertEqual(sheet["sections"][0]["adjust_reason"], "Apellyatsiya: 2 ta savol")
        self.assertNotIn("adjust_reason", sheet["sections"][1])

    def test_certified_section_is_not_read(self):
        """Sertifikatli fan titulda chizilgan — u yerdagi belgilar javob sifatida olinmaydi, ball sertifikat bo'yicha."""
        self.prepare()
        k = self.key
        self.cert()
        d = self.upload(as_photo(draw_marks({1: k[0], 4: k[3], 5: k[4]}))).json()
        self.assertEqual(d["answers"][3:5], ["", ""])
        self.assertEqual(d["answers"][0], k[0])
        sec = d["sections"][1]
        self.assertEqual(sec["certificate"]["label"], "CEFR B1")
        self.assertEqual(Decimal(sec["score"]), (2 * Decimal(sec["points"]) * Decimal("0.75")).quantize(Decimal("0.01")))

for _name in dir(test_phase4.ScanFlowTests):
    if _name.startswith("test_") and _name not in CertificateTests.__dict__:
        setattr(CertificateTests, _name, None)
