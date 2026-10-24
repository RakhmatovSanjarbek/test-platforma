"""9-bosqich: ochiq sayt (BLOK TEST) matnlari, arizalar va ularni Telegramga bog'lash."""
from unittest import mock

from django.core.cache import cache
from django.db import connection
from django.test import TestCase

from apps.accounts.models import User
from apps.bot.models import BotChat
from apps.bot.service import handle_text
from apps.organizations.landing import DEFAULT_LANDING
from apps.organizations.models import Domain, Lead, Organization, PlatformSettings
from apps.organizations.views import notify_lead


class LandingTests(TestCase):
    def setUp(self):
        cache.clear()
        connection.set_schema_to_public()
        public = Organization(schema_name="public", name="Platforma", slug="public")
        public.save()
        Domain.objects.create(domain="localhost", tenant=public, is_primary=True)
        User.objects.create_superuser("owner", "OwnerPass2026", first_name="P", last_name="E")
        r = self.client.post("/api/auth/login", {"username": "owner", "password": "OwnerPass2026"},
                             content_type="application/json", HTTP_HOST="localhost")
        self.h = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}", "HTTP_HOST": "localhost"}

    def pub(self, url):
        return self.client.get(url, HTTP_HOST="localhost")

    def lead(self, **kw):
        data = {"name": "Aziz Karimov", "organization": "Odil School", "phone": "+998 90 123 45 67", **kw}
        return self.client.post("/api/public/leads", data, content_type="application/json", HTTP_HOST="localhost")

    def test_public_landing_defaults_and_owner_edit(self):
        r = self.pub("/api/public/landing")
        self.assertEqual(r.status_code, 200)
        land = r.json()["landing"]
        self.assertEqual(land["pricing"]["setup_fee"], 600)
        self.assertEqual(land["pricing"]["monthly"], 55)
        self.assertEqual(land["pricing"]["promo_percent"], 35)
        self.assertEqual([p["months"] for p in land["pricing"]["plans"]], [9, 11])

        # Kirmagan foydalanuvchi tahrirlay olmaydi
        self.assertIn(self.client.patch("/api/owner/landing", {}, content_type="application/json",
                                        HTTP_HOST="localhost").status_code, (401, 403))

        pricing = dict(DEFAULT_LANDING["pricing"], monthly="70", promo_percent=500, junk="x")
        r = self.client.patch("/api/owner/landing", {"landing": {"pricing": pricing, "hacker": {"x": 1},
                                                                 "faq": [{"q": "Savol?", "a": "Javob"}, {"q": "", "a": ""}]}},
                              content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 200, r.content)
        body = r.json()
        self.assertEqual(body["landing"]["pricing"]["monthly"], 70)
        self.assertEqual(body["landing"]["pricing"]["promo_percent"], 90)  # chegaradan oshmaydi
        self.assertNotIn("junk", body["landing"]["pricing"])
        self.assertEqual(body["landing"]["faq"], [{"q": "Savol?", "a": "Javob"}])  # bo'sh qator tashlanadi
        self.assertEqual(sorted(body["customized"]), ["faq", "pricing"])
        self.assertNotIn("hacker", PlatformSettings.load().landing)
        self.assertEqual(self.pub("/api/public/landing").json()["landing"]["pricing"]["monthly"], 70)

        # Asl holiga qaytarish
        r = self.client.patch("/api/owner/landing", {"reset": ["pricing"]}, content_type="application/json", **self.h)
        self.assertEqual(r.json()["landing"]["pricing"]["monthly"], 55)
        self.assertEqual(r.json()["customized"], ["faq"])

    def test_lead_create_validation_honeypot_and_owner_list(self):
        r = self.lead(students=250, message="Ko'rsatib bering")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(Lead.objects.count(), 1)

        r = self.lead(phone="abc", name="")
        self.assertEqual(r.status_code, 400)
        self.assertIn("phone", r.json()["fields"])

        # Tuzoq maydon to'ldirilgan — saqlanmaydi, lekin bot buni bilmaydi
        self.assertEqual(self.lead(website="spam.example").status_code, 201)
        self.assertEqual(Lead.objects.count(), 1)

        r = self.client.get("/api/owner/leads", **self.h)
        self.assertEqual(r.status_code, 200)
        lead = r.json()[0]
        self.assertEqual(lead["organization"], "Odil School")
        self.assertEqual(lead["status"], "new")

        r = self.client.patch(f"/api/owner/leads/{lead['id']}", {"status": "contacted", "note": "Ertaga uchrashuv",
                                                                 "phone": "+1"},
                              content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 200, r.content)
        obj = Lead.objects.get()
        self.assertEqual((obj.status, obj.note, obj.phone), ("contacted", "Ertaga uchrashuv", "+998 90 123 45 67"))

        self.assertEqual(self.client.delete(f"/api/owner/leads/{lead['id']}", **self.h).status_code, 204)
        self.assertEqual(Lead.objects.count(), 0)

    def test_lead_throttle(self):
        codes = [self.lead().status_code for _ in range(7)]
        self.assertEqual(codes[:5], [201] * 5)
        self.assertEqual(codes[5], 429)

    def test_telegram_link_and_notify(self):
        # Bot ulanmagan bo'lsa havola berilmaydi
        self.assertEqual(self.client.post("/api/owner/lead-telegram", **self.h).status_code, 400)
        s = PlatformSettings.load()
        s.bot_token, s.bot_username = "123:abc", "SentTestResultBot"
        s.save()
        r = self.client.post("/api/owner/lead-telegram", **self.h)
        self.assertEqual(r.status_code, 200)
        url = r.json()["url"]
        self.assertTrue(url.startswith("https://t.me/SentTestResultBot?start=lead_"))
        code = url.split("lead_", 1)[1]

        chat = BotChat.objects.create(chat_id=555, first_name="Sanjar")
        self.assertIn("eskirgan", handle_text(chat, "/start lead_noto'g'ri").text)
        self.assertIn("Tayyor", handle_text(chat, f"/start lead_{code}").text)
        s.refresh_from_db()
        self.assertEqual((s.lead_chat_id, s.lead_link_code), (555, ""))
        self.assertIn("eskirgan", handle_text(chat, f"/start lead_{code}").text)  # bir martalik
        self.assertTrue(self.client.get("/api/owner/settings", **self.h).json()["lead_telegram_linked"])

        lead = Lead.objects.create(name="Aziz <b>", organization="Odil", phone="+998901234567", students=300)
        with mock.patch("apps.bot.telegram.Telegram.call") as call:
            notify_lead(lead.pk)
        kwargs = call.call_args.kwargs
        self.assertEqual(kwargs["chat_id"], 555)
        self.assertIn("Aziz &lt;b&gt;", kwargs["text"])
        self.assertIn("300 ta", kwargs["text"])

        self.assertEqual(self.client.delete("/api/owner/lead-telegram", **self.h).status_code, 200)
        self.assertIsNone(PlatformSettings.load().lead_chat_id)


class OwnerHostTests(TestCase):
    """BLOK TEST va egasi paneli alohida manzilda (OWNER_HOST), tashkilotlar — <slug>.BASE_DOMAIN da."""

    def test_owner_host_moves_panel_off_apex(self):
        from django.core.management import call_command
        from django.test import override_settings

        cache.clear()
        connection.set_schema_to_public()
        with override_settings(OWNER_HOST="bloktest.localhost"):
            call_command("bootstrap", owner_username="egasi", owner_password="OwnerPass2026", verbosity=0)
            public = Organization.objects.get(schema_name="public")
            d = Domain.objects.get(domain="bloktest.localhost")
            self.assertTrue(d.is_primary)
            self.assertEqual(d.tenant_id, public.pk)
            # Yangi manzilda sayt va kirish ishlaydi
            self.assertEqual(self.client.get("/api/public/landing", HTTP_HOST="bloktest.localhost").status_code, 200)
            r = self.client.post("/api/auth/login", {"username": "egasi", "password": "OwnerPass2026"},
                                 content_type="application/json", HTTP_HOST="bloktest.localhost")
            self.assertEqual(r.status_code, 200, r.content)
            h = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}", "HTTP_HOST": "bloktest.localhost"}
            # «bloktest» nomli tashkilot ochib bo'lmaydi; tashkilotlar avvalgidek <slug>.localhost
            r = self.client.post("/api/owner/organizations", {"name": "X", "slug": "bloktest", "director_first_name": "A",
                                                              "director_last_name": "B"}, content_type="application/json", **h)
            self.assertEqual(r.status_code, 400)
            self.assertIn("slug", r.json()["fields"])
