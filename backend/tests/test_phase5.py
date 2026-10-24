"""5-bosqich: Telegram bot — kitobcha raqami bo'yicha natija, e'lon qilish, obuna, ochiq natija sahifasi."""
from django.db import connection
from django.test import override_settings
from django_tenants.utils import schema_context

from apps.bot import service
from apps.bot.models import BookletIndex, BotChat, BotOutbox, BotSubscription
from apps.exams.booklets import luhn_digit
from apps.exams.models import Booklet

from . import test_phase4
from .test_phase4 import as_photo, draw_marks


@override_settings(BOT_PDF=False)
class BotTests(test_phase4.ScanFlowTests):
    def chat(self, lang="uz"):
        with schema_context("public"):
            return BotChat.objects.create(chat_id=777, first_name="Ota", lang=lang)

    def ask(self, chat, text):
        with schema_context("public"):
            return service.handle_text(chat, text)

    def publish(self, on=True):
        return self.post(f"/api/exams/{self.exam_id}/publish", {"publish": on}, self.ha)

    def test_booklet_index(self):
        self.prepare()
        # Yangi kitobchalar global indeksga yoziladi; eski (indekssiz) raqam ham topiladi
        numbers = set(Booklet.objects.values_list("number", flat=True))
        with schema_context("public"):
            indexed = set(BookletIndex.objects.values_list("number", flat=True))
        self.assertTrue(numbers - {"1843630"} <= indexed)
        self.assertEqual(service.find_org("1843630"), connection.tenant)  # indeksda yo'q edi — qidirib topildi
        with schema_context("public"):
            self.assertTrue(BookletIndex.objects.filter(number="1843630").exists())
        self.assertIsNone(service.find_org("1234566"))

    def test_lookup_publish_and_subscribe(self):
        self.prepare()
        chat = self.chat()
        self.assertIn("Kitobcha raqamini yuboring", self.ask(chat, "/start").text)
        self.assertIn("7 ta raqam", self.ask(chat, "salom").text)

        # Imtihon sanasi hali kelmagan
        from datetime import timedelta

        from django.utils import timezone

        from apps.exams.models import Exam

        exam = Exam.objects.get(pk=self.exam_id)
        real_date = exam.exam_date
        Exam.objects.filter(pk=self.exam_id).update(exam_date=timezone.localdate() + timedelta(days=3))
        r = self.ask(chat, "1843630")
        self.assertIn(self.students[0].full_name, r.text)
        self.assertIn("Imtihon hali olinmadi", r.text)
        Exam.objects.filter(pk=self.exam_id).update(exam_date=min(real_date, timezone.localdate()))

        # Imtihon o'tgan, hali skanerlanmagan → e'lon qilinmagan
        r = self.ask(chat, "1843630")
        self.assertIn(self.students[0].full_name, r.text)
        self.assertIn("Hali natijalar e'lon qilinmadi", r.text)
        cb = r.buttons[0][0]["callback_data"]
        k = self.key
        self.assertEqual(self.upload(as_photo(draw_marks({1: k[0], 2: k[1], 3: k[2], 4: k[3], 5: k[4]}))).status_code, 201)

        # Skanerlangan, lekin e'lon qilinmagan
        self.assertIn("e'lon qilinmadi", self.ask(chat, "1843630").text)
        # Kitobcha muqovasidagi QR (t.me/bot?start=raqam) ham e'londan oldin natija bermaydi
        self.assertIn("e'lon qilinmadi", self.ask(chat, "/start 1843630").text)
        # Obuna (imzosi buzilgan tugma rad etiladi)
        with schema_context("public"):
            self.assertEqual(service.handle_callback(chat, cb[:-1] + "x")[0], "")
            self.assertIn("Obuna bo'ldingiz", service.handle_callback(chat, cb)[0])
            self.assertIn("allaqachon", service.handle_callback(chat, cb)[0])
            self.assertEqual(BotSubscription.objects.count(), 1)

        # Direktor e'lon qila olmaydi; admin e'lon qiladi → obunachiga navbat
        self.assertEqual(self.post(f"/api/exams/{self.exam_id}/publish", {"publish": True}, self.hd).status_code, 403)
        res = self.publish()
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.json()["queued"], 1)
        with schema_context("public"):
            self.assertEqual(BotOutbox.objects.filter(sent_at__isnull=True).count(), 1)
        self.assertEqual(self.publish().json()["queued"], 0)  # takror navbatga qo'yilmaydi

        # Natija: matn, fanlar, jami va natija varaqasi havolasi
        r = self.ask(chat, " 1843 630 ")
        self.assertIn(self.students[0].full_name, r.text)
        self.assertIn("Jami: 5 / 5 ball (100%)", r.text)
        self.assertIn("Jami: 5 / 5 ball (100%)", self.ask(chat, "/start 1843630").text)  # QR orqali
        url = r.buttons[0][0].get("url") or r.text  # serverda — tugma (https), ishlab chiqishda — matnda havola
        self.assertIn("/natija/", url)
        token = url.rsplit("/natija/", 1)[1].strip()
        self.assertEqual(r.buttons[-1][0]["callback_data"], cb)  # obuna tugmasi

        # E'lon qilingan, lekin titul skanerlanmagan o'quvchi — ishtirok etmagan
        other = Booklet.objects.exclude(number="1843630").select_related("student", "school_class").first()
        r = self.ask(chat, other.number)
        self.assertIn(other.student.full_name, r.text)
        self.assertIn(other.school_class.name, r.text)
        self.assertIn("ishtirok etmadi", r.text)

        # Ochiq natija sahifasi (tokensiz yoki boshqa token — yo'q)
        p = self.c.get(f"/api/public/results/{token}")
        self.assertEqual(p.status_code, 200, p.content)
        d = p.json()
        self.assertEqual(d["sheet"]["correct"], 5)
        self.assertNotIn("Savol", str(d["print"]))  # savollar matni berilmaydi
        self.assertEqual(self.c.get(f"/api/public/results/{token}x").status_code, 404)
        # E'lon bekor qilinsa, sahifa ham yopiladi
        self.publish(False)
        self.assertEqual(self.c.get(f"/api/public/results/{token}").status_code, 404)
        self.assertIn("e'lon qilinmadi", self.ask(chat, "1843630").text)
        self.assertIn("ID topilmadi", self.ask(chat, "1234566").text)

    def test_change_language(self):
        self.prepare()
        chat = self.chat()
        r = self.ask(chat, "/til")
        self.assertEqual([b["callback_data"] for b in r.buttons[0]], ["lang:uz", "lang:uz_cyrl", "lang:ru"])
        with schema_context("public"):
            notice, reply = service.handle_callback(chat, "lang:uz_cyrl")
            self.assertIn("кирилл", notice)
            self.assertIn("Китобча рақамини юборинг", reply.text)
            self.assertEqual(BotChat.objects.get(pk=777).lang, "uz_cyrl")
        bad = "123456" + str((int(luhn_digit("123456")) + 1) % 10)
        self.assertIn("ID топилмади", self.ask(chat, bad).text)
        with schema_context("public"):
            service.handle_callback(chat, "lang:ru")
        self.assertIn("Номер буклета", self.ask(chat, "salom").text)
        # «Tilni o'zgartirish» tugmasi tanlov ro'yxatini ochadi
        with schema_context("public"):
            _, reply = service.handle_callback(chat, "lang:?")
        self.assertEqual(len(reply.buttons[0]), 3)

    def test_wrong_numbers_are_limited(self):
        self.prepare()
        chat = self.chat(lang="ru")
        base = "123456"
        bad = base + str((int(luhn_digit(base)) + 1) % 10)  # nazorat raqami noto'g'ri
        for _ in range(4):
            self.assertIn("ID не найден", self.ask(chat, bad).text)
        self.ask(chat, bad)
        self.assertIn("Слишком много", self.ask(chat, "1843630").text)

    def test_publish_requires_results(self):
        self.prepare()
        r = self.publish()
        self.assertEqual(r.status_code, 400)
        self.assertIn("skanerlanmagan", r.json()["detail"])


@override_settings(BOT_PDF=False)
class TeacherResultsTests(test_phase4.ScanFlowTests):
    def test_teacher_sees_only_own_subject(self):
        from apps.exams.models import TestTask

        self.prepare()
        k = self.key  # 1-3 — Matematika (Malika), 4-5 — Ingliz tili (Bek)
        self.assertEqual(self.c.get("/api/my/results", **self.ht).json(), [])
        self.upload(as_photo(draw_marks({1: k[0], 2: k[1], 3: self.wrong(k[2]), 4: k[3]})))
        mine = self.c.get("/api/my/results", **self.ht).json()
        self.assertEqual(len(mine), 1)
        self.assertEqual((mine[0]["subject"], mine[0]["scanned"], mine[0]["students"]), ("Matematika", 1, 3))
        self.assertAlmostEqual(mine[0]["avg_percent"], 66.7)
        tid = mine[0]["task_id"]
        d = self.c.get(f"/api/my/tasks/{tid}/results", **self.ht).json()
        self.assertEqual(d["task"]["subject"], "Matematika")
        self.assertEqual(d["summary"]["scanned"], 1)
        self.assertEqual(len(d["rows"]), 3)
        self.assertEqual(d["rows"][0]["result"]["correct"], 2)
        self.assertEqual(len(d["questions"]), 3)  # faqat o'z fanining savollari
        self.assertEqual({q["subject"] for q in d["questions"]}, {"Matematika"})
        # Boshqa o'qituvchining testi — ko'rinmaydi; admin bu bo'limga kirmaydi
        eng = TestTask.objects.get(subject__name="Ingliz tili").id
        self.assertEqual(self.c.get(f"/api/my/tasks/{eng}/results", **self.ht).status_code, 404)
        self.assertEqual(self.c.get(f"/api/my/tasks/{tid}/results", **self.ho).status_code, 404)
        self.assertEqual(self.c.get(f"/api/my/tasks/{tid}/results", **self.ha).status_code, 403)
        # O'qituvchi natijani o'zgartira olmaydi
        rid = d["rows"][0]["result"] and self.c.get(f"/api/exams/{self.exam_id}/results", **self.ha).json()["rows"]
        res_id = next(x["result"]["id"] for x in rid if x["result"])
        r = self.c.patch(f"/api/results/{res_id}", {"answers": {"3": k[2]}, "reason": "o'zim"}, content_type="application/json", **self.ht)
        self.assertEqual(r.status_code, 403)


for _name in dir(test_phase4.ScanFlowTests):
    if _name.startswith("test_") and _name not in TeacherResultsTests.__dict__:
        setattr(TeacherResultsTests, _name, None)

for _name in dir(test_phase4.ScanFlowTests):
    if _name.startswith("test_") and _name not in BotTests.__dict__:
        setattr(BotTests, _name, None)
