"""8-bosqich: diplomlar — dizaynlar, o'rinlar (teng ball — teng o'rin), PPTX."""
import io
from decimal import Decimal

from django.test import SimpleTestCase, override_settings

from apps.exams import diplomas
from apps.exams.models import Booklet, Result

from . import test_phase4


class DiplomaUnitTests(SimpleTestCase):
    def test_dense_places(self):
        rows = [95, 95, 90, 88, 88, 70]
        got = [(p, v) for p, v in diplomas.dense_places(rows, lambda x: x)]
        self.assertEqual(got, [(1, 95), (1, 95), (2, 90), (3, 88), (3, 88)])

    def test_all_designs_render(self):
        data = {"org": "Maktab", "title": "DIPLOM", "place": "I O'RIN", "name": "Ali <Vali>", "text": "Matn", "date": "01.01.2026"}
        for did in diplomas.DESIGN_IDS:
            for pid in diplomas.PALETTE_IDS:
                svg = diplomas.render_svg(did, pid, data)
                self.assertTrue(svg.startswith("<svg"))
                self.assertIn("Ali &lt;Vali&gt;", svg)
        self.assertGreaterEqual(len(diplomas.DESIGN_IDS) * len(diplomas.PALETTE_IDS), 45)

    def test_pptx_is_a4(self):
        from pptx import Presentation
        from pptx.util import Mm

        items = [{"org": "Maktab", "title": "DIPLOM", "place": p, "name": "Ali", "text": "Matn", "date": "01.01.2026"}
                 for p in ("I O'RIN", "II O'RIN")]
        for did in diplomas.DESIGN_IDS:
            prs = Presentation(io.BytesIO(diplomas.build_pptx(did, "green", items)))
            self.assertEqual((prs.slide_width, prs.slide_height), (Mm(297), Mm(210)))
            self.assertEqual(len(prs.slides), 2)
            texts = [sh.text_frame.text for sh in prs.slides[1].shapes if sh.has_text_frame and sh.text_frame.text]
            self.assertIn("II O'RIN", texts)


@override_settings(BOT_PDF=False)
class DiplomaApiTests(test_phase4.ScanFlowTests):
    def _results(self, scores):
        for b, sc in zip(Booklet.objects.order_by("id"), scores):
            r = Result(booklet=b, exam=b.exam, student=b.student, scanned=[""] * 5, answers=[""] * 5)
            r.recalc()
            r.save()
            Result.objects.filter(pk=r.pk).update(score=Decimal(sc))

    def test_winners_settings_and_pptx(self):
        self.prepare()
        self._results([5, 5, 3])
        d = self.c.get(f"/api/exams/{self.exam_id}/diploma", **self.hd).json()
        self.assertEqual(d["settings"]["design"], "classic")
        cls = d["winners"]["classes"][0]
        self.assertEqual([w["place"] for w in cls["winners"]], [1, 1, 2])  # teng ball — teng o'rin
        self.assertEqual([w["place"] for w in d["winners"]["school"]], [1, 1, 2])
        self.assertEqual(self.c.patch(f"/api/exams/{self.exam_id}/diploma", {"design": "medal"},
                                      content_type="application/json", **self.hd).status_code, 403)
        r = self.c.patch(f"/api/exams/{self.exam_id}/diploma", {"design": "medal", "color": "red", "text": "{ism} — {orin}-o'rin"},
                         content_type="application/json", **self.ha)
        self.assertEqual(r.json()["settings"]["design"], "medal")
        self.assertEqual(self.c.patch(f"/api/exams/{self.exam_id}/diploma", {"design": "yo'q"},
                                      content_type="application/json", **self.ha).status_code, 400)
        pv = self.c.get(f"/api/exams/{self.exam_id}/diploma/previews?color=green", **self.ha).json()
        self.assertEqual(len(pv["designs"]), len(diplomas.DESIGN_IDS))
        f = self.c.get(f"/api/exams/{self.exam_id}/diplomas.pptx?scope=school", **self.hd)
        self.assertEqual(f.status_code, 200)
        from pptx import Presentation

        prs = Presentation(io.BytesIO(f.content))
        self.assertEqual(len(prs.slides), 3)
        alltext = " ".join(sh.text_frame.text for sh in prs.slides[0].shapes if sh.has_text_frame)
        self.assertIn("1-o'rin", alltext)

    def test_no_results(self):
        self.prepare()
        r = self.c.get(f"/api/exams/{self.exam_id}/diplomas.pptx", **self.ha)
        self.assertEqual(r.status_code, 400)


for _name in dir(test_phase4.ScanFlowTests):
    if _name.startswith("test_") and _name not in DiplomaApiTests.__dict__:
        setattr(DiplomaApiTests, _name, None)
