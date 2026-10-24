"""3-bosqich: shaxsiy kitobchalar, aralashtirish, javoblar kaliti, chop etish ma'lumoti."""
from apps.accounts.models import User
from apps.exams.booklets import is_valid_number, luhn_digit
from apps.exams.models import Booklet, Question
from apps.school.models import Student

from .test_phase2 import ExamFlowTests, q


class BookletTests(ExamFlowTests):
    def ready_exam(self):
        """7-A: Matematika (3 savol, Malika) + Ingliz tili (2 savol, Bek); 3 o'quvchi; ikkala test yakunlangan."""
        self.students = [Student.objects.create(school_class=self.c7, last_name=f"O'quvchi{i}", first_name="X") for i in range(3)]
        self.create_exam()
        self.exam_id = self.c.get("/api/exams", **self.ha).json()[0]["id"]
        for h in (self.ht, self.ho):
            task = self.c.get("/api/my/tasks", **h).json()[0]
            tid, need = task["id"], task["question_count"]
            v1 = self.post(f"/api/tasks/{tid}/variants", {}, h).json()["id"]
            v2 = self.post(f"/api/tasks/{tid}/variants", {}, h).json()["id"]
            for v in (v1, v2):
                for i in range(need):
                    self.post(f"/api/variants/{v}/questions", q(i, correct="ABCD"[i % 4]), h)
            mapping = {str(s.id): (v1 if i % 2 == 0 else v2) for i, s in enumerate(self.students)}
            self.assertEqual(self.post(f"/api/tasks/{tid}/assignments", {"assignments": mapping}, h).status_code, 200)
            self.assertEqual(self.post(f"/api/tasks/{tid}/finalize", {}, h).status_code, 200)

    def gen(self, h=None, **kw):
        return self.post(f"/api/exams/{self.exam_id}/booklets", {"class_id": self.c7.id, **kw}, h or self.ha)

    def test_luhn(self):
        self.assertEqual(luhn_digit("123456"), "6")
        self.assertTrue(is_valid_number("1234566"))
        self.assertFalse(is_valid_number("1234567"))

    def test_generate_print_and_key(self):
        self.create_exam()
        exam_id = self.c.get("/api/exams", **self.ha).json()[0]["id"]
        r = self.post(f"/api/exams/{exam_id}/booklets", {"class_id": self.c7.id}, self.ha)
        self.assertEqual(r.status_code, 400)  # testlar yakunlanmagan
        self.assertIn("yakunlanmagan", r.json()["detail"])

    def test_full_flow(self):
        self.ready_exam()
        state = {p["class_id"]: p for p in self.c.get(f"/api/exams/{self.exam_id}", **self.ha).json()["print"]}[self.c7.id]
        self.assertEqual((state["ready"], state["booklets"], state["missing"]), (True, 0, 3))
        # Direktor yarata olmaydi, admin yaratadi
        self.assertEqual(self.gen(self.hd).status_code, 403)
        r = self.gen()
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["created"], 3)
        self.assertEqual(r.json()["state"]["booklets"], 3)
        # Qayta bosilsa o'zgarmaydi (raqamlar saqlanadi)
        numbers = set(Booklet.objects.values_list("number", flat=True))
        self.assertEqual(self.gen().json()["kept"], 3)
        self.assertEqual(set(Booklet.objects.values_list("number", flat=True)), numbers)
        self.assertTrue(all(is_valid_number(n) for n in numbers))

        # Kitobcha: 3 + 2 = 5 savol, ketma-ket raqamlangan; javoblar kaliti mazmunga mos
        b = Booklet.objects.get(student=self.students[0])
        self.assertEqual(b.question_total(), 5)
        sec = b.layout["sections"]
        self.assertEqual([s["subject"] for s in sec], ["Matematika", "Ingliz tili"])
        self.assertEqual([s["start"] for s in sec], [1, 4])
        key = self.c.get(f"/api/booklets/{b.number}/key", **self.ha).json()["key"]
        self.assertEqual(len(key), 5)
        pdata = self.c.get(f"/api/exams/{self.exam_id}/print?class={self.c7.id}", **self.hd).json()
        self.assertIn("bot_username", pdata)  # muqovadagi natija boti QR uchun
        mine = next(x for x in pdata["booklets"] if x["number"] == b.number)
        self.assertNotIn("correct", str(mine))
        flat = [it for s in mine["sections"] for it in s["items"]]
        self.assertEqual([it["n"] for it in flat], [1, 2, 3, 4, 5])
        for it, s_item, k in zip(flat, [x for s in sec for x in s["items"]], key):
            qobj = Question.objects.get(pk=s_item["q"])
            right = {"A": qobj.option_a, "B": qobj.option_b, "C": qobj.option_c, "D": qobj.option_d}[qobj.correct]
            self.assertEqual(it["options"]["ABCD".index(k)], right)
        # O'qituvchi va boshqalar chop etish ma'lumotini ololmaydi
        self.assertEqual(self.c.get(f"/api/exams/{self.exam_id}/print?class={self.c7.id}", **self.ht).status_code, 403)
        self.assertEqual(self.c.get(f"/api/booklets/{b.number}/key", **self.ht).status_code, 403)

        # O'qituvchi testni qayta ochib, qayta yakunlasa — eski kitobchalar o'chadi, yangilari yaratiladi
        tid = self.c.get("/api/my/tasks", **self.ht).json()[0]["id"]
        self.post(f"/api/tasks/{tid}/reopen", {}, self.ht)
        state = self.c.get(f"/api/exams/{self.exam_id}", **self.ha).json()["print"][0]
        self.assertFalse(state["ready"])
        self.assertEqual(Booklet.objects.count(), 0)  # qaytarilishi bilan eski kitobchalar o'chadi
        self.post(f"/api/tasks/{tid}/finalize", {}, self.ht)
        state = self.c.get(f"/api/exams/{self.exam_id}", **self.ha).json()["print"][0]
        self.assertEqual((state["booklets"], state["missing"]), (0, 3))
        r = self.gen()
        self.assertEqual(r.json()["created"], 3)
        self.assertEqual(r.json()["state"]["stale"], 0)
        self.assertFalse(numbers & set(Booklet.objects.values_list("number", flat=True)))

    def test_question_pool_and_passages(self):
        """Variant — savollar bazasi: o'quvchiga kerakli soni tasodifiy olinadi.
        Matn (Reading) bo'lsa — bittasi tushadi, uning `take` ta savoli oxirida, o'z guruhida aralashadi."""
        from apps.exams.models import Passage, TestTask, Variant

        self.ready_exam()
        tid = self.c.get("/api/my/tasks", **self.ht).json()[0]["id"]
        self.post(f"/api/tasks/{tid}/reopen", {}, self.ht)
        TestTask.objects.filter(pk=tid).update(question_count=6)
        v1, v2 = Variant.objects.filter(task_id=tid).order_by("number")
        for v in (v1, v2):
            for i in range(7):  # bazada 3 + 7 = 10 ta oddiy savol (kerakli 6 tadan ko'p)
                self.assertEqual(self.post(f"/api/variants/{v.id}/questions", q(10 + i), self.ht).status_code, 201)
        # Matnlar: A — 4 savoldan 3 tasi olinadi, B — 4 tasi kerak, hozircha 2 ta
        r = self.post(f"/api/variants/{v1.id}/passages", {"title": "Text A", "text": "Reading A matni", "take": 3}, self.ht)
        self.assertEqual(r.status_code, 201, r.content)
        pa = r.json()["id"]
        self.assertEqual(self.post(f"/api/variants/{v1.id}/passages", {"text": "x", "take": 9}, self.ht).status_code, 400)
        pb = self.post(f"/api/variants/{v1.id}/passages", {"title": "Text B", "text": "Reading B matni", "take": 4}, self.ht).json()["id"]
        for i in range(4):
            self.post(f"/api/variants/{v1.id}/questions", {**q(30 + i), "passage": pa}, self.ht)
        for i in range(2):
            self.post(f"/api/variants/{v1.id}/questions", {**q(40 + i), "passage": pb}, self.ht)
        d = self.c.get(f"/api/variants/{v1.id}", **self.ht).json()
        self.assertEqual(len(d["questions"]), 10)  # matn savollari alohida
        self.assertEqual([len(p["questions"]) for p in d["passages"]], [4, 2])
        summary = self.c.get(f"/api/tasks/{tid}", **self.ht).json()
        v1s = next(v for v in summary["variants"] if v["id"] == v1.id)
        self.assertEqual((v1s["needed"], v1s["complete"], v1s["short_passages"]), (3, False, [2]))
        r = self.post(f"/api/tasks/{tid}/finalize", {}, self.ht)
        self.assertEqual(r.status_code, 400)
        self.assertIn("matnda", r.json()["detail"])
        for i in range(2):
            self.post(f"/api/variants/{v1.id}/questions", {**q(50 + i), "passage": pb}, self.ht)
        self.assertEqual(self.post(f"/api/tasks/{tid}/finalize", {}, self.ht).status_code, 200)
        self.assertEqual(self.gen().status_code, 200)

        takes = {pa: 3, pb: 4}
        pool = {v.id: set(v.questions.filter(passage__isnull=True).values_list("id", flat=True)) for v in (v1, v2)}
        for b in Booklet.objects.all():
            sec = b.layout["sections"][0]
            items = sec["items"]
            self.assertEqual(len(items), 6)
            self.assertEqual(len({it["q"] for it in items}), 6)
            if sec["variant"] == v1.id:
                p = sec["passage"]
                self.assertIn(p, takes)
                k = takes[p]
                self.assertTrue(all(it.get("p") == p for it in items[-k:]))  # matn savollari oxirida
                self.assertTrue(all("p" not in it for it in items[:-k]))
                self.assertTrue({it["q"] for it in items[:-k]} <= pool[v1.id])
                self.assertEqual(set(Passage.objects.get(pk=p).questions.values_list("id", flat=True)) >= {it["q"] for it in items[-k:]}, True)
            else:
                self.assertIsNone(sec["passage"])
                self.assertTrue({it["q"] for it in items} <= pool[v2.id])
        # Kitobchada matn o'z savollaridan oldin chiqadi
        pdata = self.c.get(f"/api/exams/{self.exam_id}/print?class={self.c7.id}", **self.ha).json()
        b0 = next(x for x in pdata["booklets"] if Booklet.objects.get(number=x["number"]).layout["sections"][0]["passage"])
        items = b0["sections"][0]["items"]
        with_text = [it for it in items if it.get("passage")]
        self.assertEqual(len(with_text), 1)
        self.assertIn("Reading", with_text[0]["passage"]["text"])
        self.assertEqual(with_text[0]["passage"]["to"], 6)
        # Variant nusxasi matnlari bilan ko'chadi
        self.post(f"/api/tasks/{tid}/reopen", {}, self.ht)
        r = self.post(f"/api/tasks/{tid}/variants", {"copy_from": v1.id}, self.ht)
        copy = self.c.get(f"/api/variants/{r.json()['id']}", **self.ht).json()
        self.assertEqual([len(p["questions"]) for p in copy["passages"]], [4, 4])

    def test_shuffle_differs(self):
        self.ready_exam()
        # Ko'proq savol bilan aralashtirish tekshiruvi: bir xil variantdagi o'quvchilarda tartib turlicha bo'lishi kerak
        self.gen()
        layouts = [b.layout for b in Booklet.objects.all()]
        perms = {tuple(it["perm"] for s in l["sections"] for it in s["items"]) for l in layouts}
        self.assertGreaterEqual(len(perms), 2)
