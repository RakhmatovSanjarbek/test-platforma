"""1-bosqich testlari: tashkilotlar, kirish, rollar, sinflar, o'quvchilar."""
import io
from datetime import date, timedelta

from django.core.cache import cache
from django.db import connection
from django.test import SimpleTestCase, TestCase
from django_tenants.test.cases import TenantTestCase
from django_tenants.test.client import TenantClient
from django_tenants.utils import schema_context
from openpyxl import Workbook

from apps.accounts.models import User
from apps.accounts.utils import generate_one_time_password, generate_username, transliterate
from apps.organizations.models import Domain, Organization
from apps.school.models import ClassSubject, SchoolClass, Student, Subject


class UtilsTests(SimpleTestCase):
    def test_transliterate(self):
        self.assertEqual(transliterate("Ахмад"), "axmad")
        self.assertEqual(transliterate("Ергаш"), "yergash")
        self.assertEqual(transliterate("Шоҳруҳ"), "shohruh")
        self.assertEqual(transliterate("Ғуломов"), "gulomov")

    def test_username(self):
        taken = {"sanjarbek.rahmatov", "sanjarbek.rahmatov2"}
        self.assertEqual(generate_username("Sanjarbek", "Rahmatov", taken.__contains__), "sanjarbek.rahmatov3")
        self.assertEqual(generate_username("O'tkir", "G'ofurov", lambda u: False), "otkir.gofurov")

    def test_otp(self):
        for _ in range(50):
            p = generate_one_time_password()
            self.assertEqual(len(p), 8)
            self.assertFalse(set(p) & set("0O1lIio"))


class TenantApiTestCase(TenantTestCase):
    @classmethod
    def setup_tenant(cls, tenant):
        tenant.name = "Test maktabi"
        tenant.slug = "test"
        tenant.max_students = 5
        tenant.max_admins = 2

    def setUp(self):
        super().setUp()
        cache.clear()
        self.c = TenantClient(self.tenant)

    # --- yordamchilar ---
    def make_user(self, role, first="Ali", last="Valiyev", password="Parol2026x"):
        u = User(username=generate_username(first, last, lambda x: User.objects.filter(username=x).exists()),
                 first_name=first, last_name=last, role=role, must_change_password=False)
        u.set_password(password)
        u.save()
        return u

    def login(self, username, password):
        return self.c.post("/api/auth/login", {"username": username, "password": password},
                           content_type="application/json")

    def auth(self, user, password="Parol2026x"):
        r = self.login(user.username, password)
        self.assertEqual(r.status_code, 200, r.content)
        return {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}"}

    def post(self, url, data, h):
        return self.c.post(url, data, content_type="application/json", **h)

    def patch(self, url, data, h):
        return self.c.patch(url, data, content_type="application/json", **h)


class AuthFlowTests(TenantApiTestCase):
    def test_one_time_password_flow(self):
        director = self.make_user(User.Role.DIRECTOR)
        from apps.accounts.utils import set_one_time_password
        otp = set_one_time_password(director)
        director.save()

        r = self.login(director.username, otp)
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["user"]["must_change_password"])
        h = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}"}

        # Parol almashtirilmaguncha boshqa sahifalar yopiq
        self.assertEqual(self.c.get("/api/dashboard", **h).status_code, 403)
        self.assertEqual(self.c.get("/api/auth/me", **h).status_code, 200)

        # Zaif parol rad etiladi
        r = self.post("/api/auth/change-password", {"current_password": otp, "new_password": "qisqa"}, h)
        self.assertEqual(r.status_code, 400)

        r = self.post("/api/auth/change-password",
                      {"current_password": otp, "new_password": "Yangi2026parol", "new_username": "direktor"}, h)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["user"]["username"], "direktor")
        # Eski token endi ishlamaydi
        self.assertEqual(self.c.get("/api/auth/me", **h).status_code, 401)
        h2 = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}"}
        self.assertEqual(self.c.get("/api/dashboard", **h2).status_code, 200)

    def test_expired_otp(self):
        u = self.make_user(User.Role.TEACHER)
        from apps.accounts.utils import set_one_time_password
        otp = set_one_time_password(u)
        from django.utils import timezone
        u.otp_expires_at = timezone.now() - timedelta(minutes=1)
        u.save()
        r = self.login(u.username, otp)
        self.assertEqual(r.status_code, 401)
        self.assertEqual(r.json()["code"], "otp_expired")

    def test_lockout(self):
        u = self.make_user(User.Role.TEACHER)
        for _ in range(4):
            self.assertEqual(self.login(u.username, "xato").status_code, 401)
        self.assertEqual(self.login(u.username, "xato").status_code, 423)
        # To'g'ri parol bilan ham bloklangan
        self.assertEqual(self.login(u.username, "Parol2026x").status_code, 423)

    def test_refresh_cookie(self):
        u = self.make_user(User.Role.TEACHER)
        self.login(u.username, "Parol2026x")
        r = self.c.post("/api/auth/refresh")
        self.assertEqual(r.status_code, 200)
        self.assertIn("access", r.json())
        self.c.post("/api/auth/logout")
        self.assertEqual(self.c.post("/api/auth/refresh").status_code, 401)


class UserManagementTests(TenantApiTestCase):
    def test_role_hierarchy(self):
        director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        hd = self.auth(director)

        # Direktor administrator yaratadi
        r = self.post("/api/users", {"role": "admin", "first_name": "Sanjarbek", "last_name": "Rahmatov"}, hd)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["username"], "sanjarbek.rahmatov")
        otp = r.json()["one_time_password"]
        # Direktor o'qituvchi yarata olmaydi
        r = self.post("/api/users", {"role": "teacher", "first_name": "A", "last_name": "B"}, hd)
        self.assertEqual(r.status_code, 403)

        # Administrator kiradi, parolni almashtiradi va o'qituvchi yaratadi
        r = self.login("sanjarbek.rahmatov", otp)
        h = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}"}
        r = self.post("/api/auth/change-password", {"current_password": otp, "new_password": "Admin2026pass"}, h)
        ha = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}"}
        r = self.post("/api/users", {"role": "teacher", "first_name": "Нодира", "last_name": "Юсупова"}, ha)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.json()["username"], "nodira.yusupova")
        teacher_id = r.json()["id"]
        # Administrator administrator yarata olmaydi
        self.assertEqual(self.post("/api/users", {"role": "admin", "first_name": "X", "last_name": "Y"}, ha).status_code, 403)
        # Administrator o'qituvchilarni ko'radi, administratorlarni emas
        names = [u["role"] for u in self.c.get("/api/users", **ha).json()["results"]]
        self.assertEqual(set(names), {"teacher"})
        # Direktor ikkalasini ko'radi, lekin o'qituvchi parolini tiklay olmaydi
        roles = {u["role"] for u in self.c.get("/api/users", **hd).json()["results"]}
        self.assertEqual(roles, {"admin", "teacher"})
        self.assertEqual(self.post(f"/api/users/{teacher_id}/reset-password", {}, hd).status_code, 403)

        # Parolni tiklash eski seansni yopadi
        teacher = User.objects.get(pk=teacher_id)
        teacher.set_password("Teacher2026x")
        teacher.must_change_password = False
        teacher.save()
        ht = self.auth(teacher, "Teacher2026x")
        self.assertEqual(self.c.get("/api/my/assignments", **ht).status_code, 200)
        r = self.post(f"/api/users/{teacher_id}/reset-password", {}, ha)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.json()["one_time_password"]), 8)
        self.assertEqual(self.c.get("/api/my/assignments", **ht).status_code, 401)

        # O'qituvchi maktab ma'lumotlarini boshqara olmaydi
        teacher.refresh_from_db()
        teacher.set_password("Teacher2026y")
        teacher.must_change_password = False
        teacher.save()
        ht = self.auth(teacher, "Teacher2026y")
        self.assertEqual(self.c.get("/api/students", **ht).status_code, 403)
        self.assertEqual(self.c.get("/api/users", **ht).status_code, 403)

    def test_admin_limit(self):
        director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        hd = self.auth(director)
        for i in range(2):
            r = self.post("/api/users", {"role": "admin", "first_name": f"A{i}", "last_name": "B"}, hd)
            self.assertEqual(r.status_code, 201)
        r = self.post("/api/users", {"role": "admin", "first_name": "A3", "last_name": "B"}, hd)
        self.assertEqual(r.status_code, 400)

    def test_deactivate(self):
        director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        admin = self.make_user(User.Role.ADMIN, "Ad", "Min")
        hd = self.auth(director)
        ha = self.auth(admin)
        self.assertEqual(self.post(f"/api/users/{admin.id}/deactivate", {}, hd).status_code, 200)
        self.assertEqual(self.c.get("/api/dashboard", **ha).status_code, 401)
        self.assertEqual(self.login(admin.username, "Parol2026x").status_code, 401)


class SchoolTests(TenantApiTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_user(User.Role.ADMIN)
        self.h = self.auth(self.admin)

    def test_director_read_only(self):
        r = self.post("/api/classes", {"grade": 5, "letter": "b"}, self.h)
        cid = r.json()["id"]
        director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        hd = self.auth(director)
        # Ko'radi
        self.assertEqual(self.c.get("/api/classes", **hd).status_code, 200)
        self.assertEqual(self.c.get(f"/api/classes/{cid}", **hd).status_code, 200)
        self.assertEqual(self.c.get("/api/students", **hd).status_code, 200)
        self.assertEqual(self.c.get("/api/subjects", **hd).status_code, 200)
        self.assertEqual(self.c.get("/api/class-subjects", **hd).status_code, 200)
        self.assertEqual(self.c.get("/api/dashboard", **hd).status_code, 200)
        # O'zgartira olmaydi
        self.assertEqual(self.post("/api/classes", {"grade": 6, "letter": "a"}, hd).status_code, 403)
        self.assertEqual(self.post("/api/subjects", {"name": "Fizika"}, hd).status_code, 403)
        self.assertEqual(self.post("/api/students", {"class_id": cid, "first_name": "A", "last_name": "B"}, hd).status_code, 403)
        self.assertEqual(self.c.delete(f"/api/classes/{cid}", **hd).status_code, 403)

    def test_classes_students(self):
        r = self.post("/api/classes", {"grade": 7, "letter": "a"}, self.h)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["name"], "7-A")
        cls_id = r.json()["id"]
        self.assertEqual(self.post("/api/classes", {"grade": 7, "letter": "A"}, self.h).status_code, 400)

        r = self.post("/api/students", {"last_name": "Rahmatov", "first_name": "Sanjarbek", "school_class": cls_id}, self.h)
        self.assertEqual(r.status_code, 201)
        sid = r.json()["id"]
        # O'chirish yo'q
        self.assertEqual(self.c.delete(f"/api/students/{sid}", **self.h).status_code, 405)
        # Arxivlash va limit
        for i in range(4):
            self.post("/api/students", {"last_name": f"F{i}", "first_name": "I", "school_class": cls_id}, self.h)
        r = self.post("/api/students", {"last_name": "Ortiqcha", "first_name": "I", "school_class": cls_id}, self.h)
        self.assertEqual(r.status_code, 400)
        self.assertIn("chegarasi", r.json()["detail"])
        self.assertEqual(self.post(f"/api/students/{sid}/archive", {}, self.h).status_code, 200)
        self.assertEqual(Student.objects.count(), 5)  # bazadan o'chmagan
        r = self.c.get(f"/api/students?school_class={cls_id}", **self.h)
        self.assertEqual(r.json()["count"], 4)

    def test_class_subjects(self):
        teacher = self.make_user(User.Role.TEACHER, "Nodira", "Yusupova")
        cls = SchoolClass.objects.create(grade=9, letter="B")
        math = Subject.objects.create(name="Matematika")
        eng = Subject.objects.create(name="Ingliz tili")
        uz = Subject.objects.create(name="Ona tili")
        r = self.post("/api/class-subjects", {"school_class": cls.id, "subject": uz.id, "kind": "mandatory"}, self.h)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["question_count"], 10)
        r = self.post("/api/class-subjects", {"school_class": cls.id, "subject": math.id, "kind": "main",
                                              "teacher": teacher.id}, self.h)
        self.assertEqual(r.json()["question_count"], 30)
        r = self.post("/api/class-subjects", {"school_class": cls.id, "subject": eng.id, "kind": "main",
                                              "question_count": 60}, self.h)
        self.assertEqual(r.status_code, 400)  # 10 + 30 + 60 > 90
        # Administratorni o'qituvchi sifatida biriktirib bo'lmaydi
        r = self.post("/api/class-subjects", {"school_class": cls.id, "subject": eng.id, "kind": "main",
                                              "teacher": self.admin.id}, self.h)
        self.assertEqual(r.status_code, 400)

        ht = self.auth(teacher)
        data = self.c.get("/api/my/assignments", **ht).json()
        self.assertEqual([(a["class_name"], a["subject"]) for a in data], [("9-B", "Matematika")])

    def _xlsx(self, rows):
        wb = Workbook()
        ws = wb.active
        ws.append(["Familiya", "Ism", "Otasining ismi", "Sinf", "Telefon"])
        for row in rows:
            ws.append(row)
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        buf.name = "list.xlsx"
        return buf

    def test_import(self):
        SchoolClass.objects.create(grade=7, letter="A")
        SchoolClass.objects.create(grade=7, letter="B")
        rows = [
            ["Aliyev", "Vali", "", "7-A", ""],
            ["Каримов", "Азиз", "", "7-Б", ""],      # kirill sinf nomi -> 7-B
            ["", "Ismsiz", "", "7-A", ""],            # xato: familiya yo'q
            ["Aliyev", "Vali", "", "7-A", ""],        # takror
            ["Nomalum", "Sinf", "", "8-V", ""],       # xato: sinf yo'q
        ]
        r = self.c.post("/api/students/import", {"file": self._xlsx(rows), "dry_run": "1"}, **self.h)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["summary"], {"total": 5, "ok": 2, "errors": 2, "duplicates": 1})
        r = self.c.post("/api/students/import", {"file": self._xlsx(rows), "dry_run": "0"}, **self.h)
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Student.objects.count(), 2)
        self.assertTrue(Student.objects.filter(last_name="Каримов", school_class__letter="B").exists())

    def test_import_school_export_xls(self):
        """Maktab tizimidan olingan .xls: sarlavha 6-qatorda, F.I.Sh. bitta ustunda; tashkilot va sinf nomi e'tiborsiz."""
        from pathlib import Path

        from django.core.files.uploadedfile import SimpleUploadedFile

        cls = SchoolClass.objects.create(grade=5, letter="A")
        data = (Path(__file__).parent / "fixtures" / "school_export.xls").read_bytes()
        r = self.c.post("/api/students/import", {"file": SimpleUploadedFile("5-A.xls", data), "school_class": cls.id,
                                                  "dry_run": "1"}, **self.h)
        self.assertEqual(r.status_code, 200, r.content)
        rows = r.json()["rows"]
        self.assertEqual([(x["last_name"], x["first_name"], x["middle_name"], x["gender"]) for x in rows], [
            ("Toshmatov", "Ali", "Valiyevich", "m"),
            ("Qodirova", "Zuhra", "Karim qizi", "f"),
            ("Nig'matov", "Muhammad Sodiq", "Botir o'g'li", "m"),
        ])
        r = self.c.post("/api/students/import", {"file": SimpleUploadedFile("5-A.xls", data), "school_class": cls.id,
                                                  "dry_run": "0"}, **self.h)
        self.assertEqual(r.json()["created"], 3)
        self.assertEqual(Student.objects.filter(school_class=cls).count(), 3)
        # Qayta yuklansa — takror sifatida o'tkazib yuboriladi
        r = self.c.post("/api/students/import", {"file": SimpleUploadedFile("5-A.xls", data), "school_class": cls.id,
                                                  "dry_run": "1"}, **self.h)
        self.assertEqual(r.json()["summary"]["duplicates"], 3)
        bad = self.c.post("/api/students/import", {"file": SimpleUploadedFile("x.xls", b"not excel"), "school_class": cls.id}, **self.h)
        self.assertEqual(bad.status_code, 400)

    def test_promote(self):
        c7 = SchoolClass.objects.create(grade=7, letter="A", academic_year="2026-2027")
        c11 = SchoolClass.objects.create(grade=11, letter="A", academic_year="2026-2027")
        s1 = Student.objects.create(last_name="A", first_name="B", school_class=c7)
        s2 = Student.objects.create(last_name="C", first_name="D", school_class=c11)
        r = self.post("/api/classes/promote", {"from_year": "2026-2027"}, self.h)
        self.assertEqual(r.status_code, 200, r.content)
        s1.refresh_from_db(); s2.refresh_from_db()
        self.assertEqual(s1.school_class.name, "8-A")
        self.assertEqual(s1.school_class.academic_year, "2027-2028")
        self.assertTrue(s2.is_archived)


class LicenseTests(TenantApiTestCase):
    def test_license_states(self):
        admin = self.make_user(User.Role.ADMIN)
        h = self.auth(admin)
        t = self.tenant
        # Grace: faqat o'qish
        t.license_end = date.today() - timedelta(days=2)
        t.save()
        self.assertEqual(self.c.get("/api/classes", **h).status_code, 200)
        r = self.post("/api/classes", {"grade": 5, "letter": "A"}, h)
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()["code"], "license_grace")
        # Muddati to'liq o'tgan
        t.license_end = date.today() - timedelta(days=30)
        t.save()
        self.assertEqual(self.c.get("/api/classes", **h).status_code, 403)
        self.assertEqual(self.c.get("/api/org-info").json()["license_state"], "expired")
        # Bloklangan
        t.license_end = date.today() + timedelta(days=30)
        t.is_active = False
        t.save()
        self.assertEqual(self.c.get("/api/classes", **h).json()["code"], "license_blocked")
        t.is_active = True
        t.save()
        self.assertEqual(self.c.get("/api/classes", **h).status_code, 200)


class OwnerTests(TestCase):
    """Public sxema: platforma egasi tashkilot ochadi."""

    def setUp(self):
        cache.clear()
        connection.set_schema_to_public()  # oldingi test tashkilot sxemasida qolgan bo'lishi mumkin
        public = Organization(schema_name="public", name="Platforma", slug="public")
        public.save()
        Domain.objects.create(domain="localhost", tenant=public, is_primary=True)
        User.objects.create_superuser("owner", "OwnerPass2026", first_name="P", last_name="E")
        r = self.client.post("/api/auth/login", {"username": "owner", "password": "OwnerPass2026"},
                             content_type="application/json", HTTP_HOST="localhost")
        self.h = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}", "HTTP_HOST": "localhost"}

    def test_create_org_and_isolation(self):
        r = self.client.post("/api/owner/organizations", {
            "name": "Yangi maktab", "slug": "yangi", "license_end": "2027-09-01",
            "director_first_name": "Aziz", "director_last_name": "Karimov",
        }, content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertEqual(body["domain"], "yangi.localhost")
        self.assertEqual(body["director"]["username"], "aziz.karimov")
        otp = body["director_one_time_password"]

        # Direktor o'z tashkiloti manzilida kira oladi
        r = self.client.post("/api/auth/login", {"username": "aziz.karimov", "password": otp},
                             content_type="application/json", HTTP_HOST="yangi.localhost")
        self.assertEqual(r.status_code, 200)
        tenant_token = r.json()["access"]
        # ...lekin uning tokeni egasi panelida ishlamaydi
        r = self.client.get("/api/owner/organizations", HTTP_HOST="localhost",
                            HTTP_AUTHORIZATION=f"Bearer {tenant_token}")
        self.assertEqual(r.status_code, 401)
        # ...va egasi tokeni tashkilotda ishlamaydi
        r = self.client.get("/api/auth/me", HTTP_HOST="yangi.localhost", HTTP_AUTHORIZATION=self.h["HTTP_AUTHORIZATION"])
        self.assertEqual(r.status_code, 401)

        # Takroriy manzil
        r = self.client.post("/api/owner/organizations", {
            "name": "X", "slug": "yangi", "director_first_name": "A", "director_last_name": "B",
        }, content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 400)

        # Ochiq ro'yxat va bloklash
        org_id = body["id"]
        self.assertEqual(len(self.client.get("/api/public/organizations", HTTP_HOST="localhost").json()), 1)
        self.client.post(f"/api/owner/organizations/{org_id}/block", **self.h)
        self.assertEqual(len(self.client.get("/api/public/organizations", HTTP_HOST="localhost").json()), 0)
        r = self.client.post("/api/auth/login", {"username": "aziz.karimov", "password": otp},
                             content_type="application/json", HTTP_HOST="yangi.localhost")
        self.assertEqual(r.status_code, 403)

        # Direktor parolini tiklash
        r = self.client.post(f"/api/owner/organizations/{org_id}/reset-director-password", **self.h)
        self.assertEqual(r.status_code, 200)
        with schema_context("org_yangi"):
            self.assertTrue(User.objects.get(username="aziz.karimov").must_change_password)


    def test_tls_check_for_caddy(self):
        """Caddy faqat bazadagi manzillar uchun SSL so'raydi."""
        self.client.post("/api/owner/organizations", {
            "name": "Yangi maktab", "slug": "yangi", "license_end": "2027-09-01",
            "director_first_name": "Aziz", "director_last_name": "Karimov",
        }, content_type="application/json", **self.h)
        check = lambda d, **kw: self.client.get(f"/internal/tls-check?domain={d}", HTTP_HOST="backend:8000", **kw).status_code
        with self.settings(BASE_DOMAIN="localhost"):
            self.assertEqual(check("localhost"), 200)
            self.assertEqual(check("yangi.localhost"), 200)
            self.assertEqual(check("begona.localhost"), 404)
            self.assertEqual(check("evil.com"), 404)
            self.assertEqual(check(""), 404)
            # Tashqaridan (Caddy orqali) kelgan so'rov — rad etiladi
            self.assertEqual(check("yangi.localhost", HTTP_X_FORWARDED_FOR="1.2.3.4"), 404)


    def test_change_domain_command(self):
        from django.core.management import call_command
        self.client.post("/api/owner/organizations", {
            "name": "Yangi maktab", "slug": "yangi", "license_end": "2027-09-01",
            "director_first_name": "Aziz", "director_last_name": "Karimov",
        }, content_type="application/json", **self.h)
        call_command("change_domain", "localhost", "test.uz", stdout=open("/dev/null", "w"))
        connection.set_schema_to_public()
        self.assertEqual(set(Domain.objects.values_list("domain", flat=True)), {"test.uz", "yangi.test.uz"})


class TeacherScopeTests(TenantApiTestCase):
    """O'qituvchi faqat o'ziga biriktirilgan sinflarni ko'radi."""

    def test_teacher_sees_only_assigned_classes(self):
        t1 = self.make_user(User.Role.TEACHER, "Nodira", "Yusupova")
        t2 = self.make_user(User.Role.TEACHER, "Bekzod", "Toshmatov")
        c7, c8 = SchoolClass.objects.create(grade=7, letter="A"), SchoolClass.objects.create(grade=8, letter="A")
        math = Subject.objects.create(name="Matematika")
        ClassSubject.objects.create(school_class=c7, subject=math, kind="main", question_count=30, teacher=t1)
        ClassSubject.objects.create(school_class=c8, subject=math, kind="main", question_count=30, teacher=t2)
        Student.objects.create(last_name="Aliyev", first_name="Vali", school_class=c7, phone="+998901112233")
        Student.objects.create(last_name="Boshqa", first_name="Sinf", school_class=c8)

        h = self.auth(t1)
        data = self.c.get("/api/my/classes", **h).json()
        self.assertEqual([(c["name"], c["students_count"]) for c in data], [("7-A", 1)])
        r = self.c.get(f"/api/my/classes/{c7.id}/students", **h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual([s["full_name"] for s in r.json()["students"]], ["Aliyev Vali"])
        self.assertNotIn("phone", r.json()["students"][0])
        # Boshqa o'qituvchining sinfi yopiq
        self.assertEqual(self.c.get(f"/api/my/classes/{c8.id}/students", **h).status_code, 404)

        # Direktor o'qituvchilar ro'yxatida biriktirmalarni ko'radi
        director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        hd = self.auth(director)
        rows = self.c.get("/api/users?role=teacher", **hd).json()["results"]
        by_name = {u["last_name"]: u["assignments"] for u in rows}
        self.assertEqual(by_name["Yusupova"], ["7-A · Matematika"])

        # Dashboard: sinflar tayyorligi
        admin = self.make_user(User.Role.ADMIN, "Ad", "Min")
        d = self.c.get("/api/dashboard", **self.auth(admin)).json()
        self.assertEqual({c["name"]: c["subjects_with_teacher"] for c in d["class_progress"]}, {"7-A": 1, "8-A": 1})


class OwnerSettingsTests(TestCase):
    """Egasi: profil, tashkilot ma'lumotlari va yordam kontaktlari."""

    def setUp(self):
        cache.clear()
        connection.set_schema_to_public()  # oldingi test tashkilot sxemasida qolgan bo'lishi mumkin
        public = Organization(schema_name="public", name="Platforma", slug="public")
        public.save()
        Domain.objects.create(domain="localhost", tenant=public, is_primary=True)
        User.objects.create_superuser("owner", "OwnerPass2026", first_name="P", last_name="E")
        r = self.client.post("/api/auth/login", {"username": "owner", "password": "OwnerPass2026"},
                             content_type="application/json", HTTP_HOST="localhost")
        self.h = {"HTTP_AUTHORIZATION": f"Bearer {r.json()['access']}", "HTTP_HOST": "localhost"}

    def test_profile_settings_and_org_contacts(self):
        # Egasi o'z profilini tahrirlaydi
        r = self.client.patch("/api/auth/me", {"first_name": "Sanjarbek", "last_name": "Rahmatov", "phone": "+998 90 123 45 67"},
                              content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["full_name"], "Rahmatov Sanjarbek")
        self.assertEqual(self.client.patch("/api/auth/me", {"phone": "abc"}, content_type="application/json", **self.h).status_code, 400)

        # Yordam kontaktlari
        r = self.client.patch("/api/owner/settings", {"support_email": "help@example.uz", "support_phone": "+998901234567",
                                                      "support_telegram": "https://t.me/sanjarbek_support"},
                              content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["support_telegram"], "@sanjarbek_support")
        pub = self.client.get("/api/support", HTTP_HOST="localhost").json()
        self.assertEqual(pub["telegram_url"], "https://t.me/sanjarbek_support")

        # Tashkilot: telefon, manzil, nomini o'zgartirish
        r = self.client.post("/api/owner/organizations", {
            "name": "Eski nom", "slug": "kontakt", "phone": "+998 71 200 00 00", "address": "Toshkent",
            "director_first_name": "A", "director_last_name": "B",
        }, content_type="application/json", **self.h)
        self.assertEqual(r.status_code, 201, r.content)
        oid = r.json()["id"]
        r = self.client.patch(f"/api/owner/organizations/{oid}", {"name": "Yangi nom", "max_students": 800},
                              content_type="application/json", **self.h)
        self.assertEqual(r.json()["name"], "Yangi nom")
        self.assertEqual(r.json()["max_students"], 800)
        self.assertEqual(r.json()["phone"], "+998 71 200 00 00")
        # Tashkilot ichidan ham yordam kontaktlari ko'rinadi (litsenziya bloklangan bo'lsa ham)
        self.client.post(f"/api/owner/organizations/{oid}/block", **self.h)
        r = self.client.get("/api/support", HTTP_HOST="kontakt.localhost")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["email"], "help@example.uz")


class ProfileScopeTests(TenantApiTestCase):
    def test_teacher_can_change_only_phone(self):
        u = self.make_user(User.Role.TEACHER, "Nodira", "Yusupova")
        h = self.auth(u)
        r = self.patch("/api/auth/me", {"first_name": "Boshqa", "phone": "+998901112233"}, h)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["first_name"], "Nodira")
        self.assertEqual(r.json()["phone"], "+998901112233")
