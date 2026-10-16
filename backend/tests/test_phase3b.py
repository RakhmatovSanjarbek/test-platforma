"""Xonalar, joylashtirish qoidalari, o'quvchi jinsi, tashkilot logotipi."""
import io

from django.core.files.uploadedfile import SimpleUploadedFile
from openpyxl import Workbook

from apps.accounts.models import User
from apps.exams.models import ExamSeat
from apps.school.importer import parse_gender
from apps.school.models import ClassSubject, Room, SchoolClass, Student, Subject

from .test_phase1 import TenantApiTestCase

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


class SeatingTests(TenantApiTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_user(User.Role.ADMIN, "Ad", "Min")
        self.ha = self.auth(self.admin)
        self.classes = [SchoolClass.objects.create(grade=g, letter="A") for g in (7, 8, 9)]
        math = Subject.objects.create(name="Matematika")
        for c in self.classes:
            ClassSubject.objects.create(school_class=c, subject=math, kind="main", question_count=3)

    def exam(self):
        from datetime import date, timedelta
        r = self.post("/api/exams", {"title": "Sinov", "exam_date": str(date.today() + timedelta(days=5)),
                                     "deadline": str(date.today() + timedelta(days=3)),
                                     "classes": [c.id for c in self.classes]}, self.ha)
        return r.json()["id"]

    def students(self, per_class, genders="mf"):
        out = []
        for c in self.classes:
            for i in range(per_class):
                out.append(Student.objects.create(school_class=c, last_name=f"{c.name}-{i}", first_name="X",
                                                  gender=genders[i % len(genders)]))
        return out

    def test_gender_parse(self):
        self.assertEqual(parse_gender("O'g'il"), "m")
        self.assertEqual(parse_gender("qiz"), "f")
        self.assertEqual(parse_gender("Ж"), "f")
        self.assertEqual(parse_gender(""), "")
        self.assertIsNone(parse_gender("noma'lum"))

    def test_rooms_crud(self):
        r = self.post("/api/rooms", {"name": "12-xona", "desks": 15}, self.ha)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["capacity"], 30)
        self.assertEqual(self.post("/api/rooms", {"name": "12-xona", "desks": 3}, self.ha).status_code, 400)
        director = self.make_user(User.Role.DIRECTOR, "Bosh", "Direktor")
        hd = self.auth(director)
        self.assertEqual(self.c.get("/api/rooms", **hd).status_code, 200)
        self.assertEqual(self.post("/api/rooms", {"name": "X", "desks": 3}, hd).status_code, 403)

    def test_seating_rules(self):
        studs = self.students(6)  # 3 sinf × 6 = 18 o'quvchi (9 o'g'il, 9 qiz)
        eid = self.exam()
        r1 = Room.objects.create(name="101", desks=6)
        r2 = Room.objects.create(name="102", desks=6)
        for r in (r1, r2):
            r.classes.set(self.classes)
        res = self.post(f"/api/exams/{eid}/seating", {}, self.ha)
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.json()["seated"], 18)
        seats = list(ExamSeat.objects.select_related("student"))
        desks = {}
        for s in seats:
            desks.setdefault((s.room_id, s.desk), []).append(s.student)
        for pair in desks.values():
            if len(pair) == 2:
                a, b = pair
                self.assertEqual(a.gender, b.gender, "o'g'il va qiz bir partada")
                self.assertNotEqual(a.school_class_id, b.school_class_id, "bir sinfdagilar bir partada")
        self.assertEqual(res.json()["same_class_pairs"], 0)

    def test_seating_errors(self):
        self.students(2)
        eid = self.exam()
        r = self.post(f"/api/exams/{eid}/seating", {}, self.ha)
        self.assertEqual(r.status_code, 400)
        self.assertIn("xona biriktirilmagan: 7-A, 8-A, 9-A", r.json()["detail"])
        small = Room.objects.create(name="Kichik", desks=2)
        small.classes.set(self.classes)
        r = self.post(f"/api/exams/{eid}/seating", {}, self.ha)
        self.assertEqual(r.status_code, 400)
        self.assertIn("Joy yetmaydi", r.json()["detail"])
        Student.objects.create(school_class=self.classes[0], last_name="Jinssiz", first_name="Y")
        small.classes.clear()
        big = Room.objects.create(name="Katta", desks=20)
        big.classes.set(self.classes)
        r = self.post(f"/api/exams/{eid}/seating", {}, self.ha)
        self.assertEqual(r.status_code, 400)
        self.assertIn("jinsi kiritilmagan", r.json()["detail"])

    def test_single_class_sits_alone(self):
        Student.objects.bulk_create([Student(school_class=self.classes[0], last_name=f"S{i}", first_name="X", gender="m") for i in range(4)])
        from datetime import date, timedelta
        eid = self.post("/api/exams", {"title": "Bitta sinf", "exam_date": str(date.today() + timedelta(days=5)),
                                       "deadline": str(date.today() + timedelta(days=3)),
                                       "classes": [self.classes[0].id]}, self.ha).json()["id"]
        room = Room.objects.create(name="201", desks=4)
        room.classes.add(self.classes[0])
        r = self.post(f"/api/exams/{eid}/seating", {}, self.ha)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["same_class_pairs"], 0)
        self.assertEqual(set(ExamSeat.objects.values_list("seat", flat=True)), {1})  # har biri yolg'iz

    def test_links_from_both_sides(self):
        # Sinf yaratishda xona tanlash va xona yaratishda sinf tanlash — bitta bog'lanish
        room = self.post("/api/rooms", {"name": "301", "desks": 10}, self.ha).json()
        r = self.post("/api/classes", {"grade": 10, "letter": "B", "rooms": [room["id"]]}, self.ha)
        self.assertEqual(r.status_code, 201, r.content)
        cls = r.json()["id"]
        self.assertEqual(self.c.get("/api/rooms", **self.ha).json()[0]["class_names"], ["10-B"])
        r2 = self.post("/api/rooms", {"name": "302", "desks": 5, "classes": [cls, self.classes[0].id]}, self.ha)
        self.assertEqual(r2.status_code, 201, r2.content)
        data = self.c.get(f"/api/classes/{cls}", **self.ha).json()
        self.assertEqual(sorted(data["room_names"]), ["301", "302"])
        r = self.c.patch(f"/api/classes/{cls}", {"rooms": []}, content_type="application/json", **self.ha)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["room_names"], [])

    def test_room_plan(self):
        studs = self.students(4)  # 7-A, 8-A, 9-A — har birida 4 ta
        eid = self.exam()
        a = Room.objects.create(name="A", desks=5)
        b = Room.objects.create(name="B", desks=10, seats_per_desk=1)
        c7, c8, c9 = (c.id for c in self.classes)
        # 9-A biriktirilmagan
        r = self.post(f"/api/exams/{eid}/seating", {"plan": [{"room": a.id, "classes": [c7, c8]}]}, self.ha)
        self.assertEqual(r.status_code, 400)
        self.assertIn("biriktirilmagan sinflar: 9-A", r.json()["detail"])
        # 7-A va 8-A — A xonada, 9-A — B xonada; 8-A ikkala xonaga ham ruxsat
        plan = [{"room": a.id, "classes": [c7, c8]}, {"room": b.id, "classes": [c8, c9]}]
        r = self.post(f"/api/exams/{eid}/seating", {"plan": plan}, self.ha)
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["seated"], 12)
        for s in ExamSeat.objects.select_related("student"):
            if s.student.school_class_id == c7:
                self.assertEqual(s.room_id, a.id)
            if s.student.school_class_id == c9:
                self.assertEqual(s.room_id, b.id)
        data = self.c.get(f"/api/exams/{eid}/seating", **self.ha).json()
        self.assertEqual(data["plan"], [{"room": a.id, "classes": sorted([c7, c8])}, {"room": b.id, "classes": sorted([c8, c9])}])
        self.assertEqual([x["students"] for x in data["classes"]], [4, 4, 4])
        # 7-A sig'maydigan kichik xona
        tiny = Room.objects.create(name="Tiny", desks=1)
        r = self.post(f"/api/exams/{eid}/seating", {"plan": [{"room": tiny.id, "classes": [c7]}, {"room": b.id, "classes": [c8, c9]}]}, self.ha)
        self.assertEqual(r.status_code, 400)
        self.assertIn("«7-A» sinfi uchun", r.json()["detail"])

    def test_import_gender(self):
        wb = Workbook()
        ws = wb.active
        ws.append(["Familiya", "Ism", "Sinf", "Jinsi"])
        ws.append(["Aliyev", "Vali", "7-A", "O'g'il"])
        ws.append(["Karimova", "Zuhra", "7-A", "Qiz"])
        ws.append(["Noma'lum", "Odam", "7-A", "boshqa"])
        buf = io.BytesIO()
        wb.save(buf)
        r = self.c.post("/api/students/import", {"file": SimpleUploadedFile("s.xlsx", buf.getvalue()), "dry_run": "0"}, **self.ha)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(dict(Student.objects.values_list("last_name", "gender")), {"Aliyev": "m", "Karimova": "f"})

    def test_logo_public(self):
        self.tenant.logo_version = 1
        self.tenant.logo.save("logo.png", SimpleUploadedFile("logo.png", PNG), save=True)
        info = self.c.get("/api/org-info").json()
        self.assertEqual(info["logo"], "/api/org-logo?v=1")
        self.assertEqual(info["color_primary"], "#2f4ae0")
        r = self.c.get("/api/org-logo")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r["Content-Type"], "image/png")
        self.tenant.logo.delete(save=True)
