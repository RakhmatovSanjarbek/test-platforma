"""Imtihon -> (sinf, fan) bo'yicha test vazifasi -> variantlar -> savollar.

Savol matni va javoblar oddiy matn bo'lib, ichida:
  $...$        — formula (LaTeX)
  [img:<uuid>]      — yuklangan rasm (Asset), asl o'lchamda (balandligi cheklangan)
  [img:<uuid>|<w>]  — rasm, eni matn kengligining w foizi (10–100)
  ...|i]            — oxirida "|i" bo'lsa, rasm matn bilan bir qatorda turadi
"""
import re
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Sum

from apps.school.models import SchoolClass, Subject, current_academic_year

IMG_RE = re.compile(r"\[img:([0-9a-f-]{36})(?:\|(\d{1,3}))?(\|i)?\]")
OPTION_LETTERS = ("A", "B", "C", "D")


class Exam(models.Model):
    """Administrator e'lon qiladigan imtihon (masalan, «Oktabr oylik imtihoni»)."""

    title = models.CharField("Nomi", max_length=150)
    exam_date = models.DateField("Imtihon sanasi")
    deadline = models.DateField("Testlarni topshirish muddati")
    academic_year = models.CharField(max_length=9, default=current_academic_year)
    classes = models.ManyToManyField(SchoolClass, related_name="exams", verbose_name="Sinflar")
    is_archived = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    # Natijalar e'lon qilingach, o'quvchilar Telegram bot orqali ko'ra oladi
    results_published_at = models.DateTimeField(null=True, blank=True)
    # Titul rasmlari o'chirilgan (arxivlangan) vaqt — natijalar jadvali saqlanadi
    images_purged_at = models.DateTimeField(null=True, blank=True)
    # Diplom sozlamalari: {"design", "color", "title", "text"}
    diploma = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-exam_date", "-id"]

    def __str__(self):
        return self.title


class TestTask(models.Model):
    """Imtihondagi bitta sinf + fan uchun test. Sinf fan rejasidan nusxa olinadi,
    keyin fan rejasi o'zgarsa ham imtihon shartlari o'zgarmaydi (o'qituvchidan tashqari).

    Ish tartibi: o'qituvchi variantlarga savol kiritadi -> o'quvchilarga variant biriktiradi ->
    "Yakunlash" bosadi. Yakunlangan test administratorga "chop etishga tayyor" bo'lib boradi."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Tayyorlanmoqda"
        FINALIZED = "finalized", "Yakunlangan"

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="tasks")
    school_class = models.ForeignKey(SchoolClass, on_delete=models.PROTECT, related_name="test_tasks")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="test_tasks")
    kind = models.CharField(max_length=20)
    question_count = models.PositiveSmallIntegerField()
    points_per_question = models.DecimalField(max_digits=5, decimal_places=2)
    order = models.PositiveSmallIntegerField(default=0)
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                related_name="test_tasks")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT)
    finalized_at = models.DateTimeField(null=True, blank=True)
    reopen_note = models.CharField("Qayta ochish sababi", max_length=500, blank=True)

    class Meta:
        ordering = ["school_class__grade", "school_class__letter", "order", "id"]
        constraints = [models.UniqueConstraint(fields=["exam", "school_class", "subject"], name="uniq_task")]

    def __str__(self):
        return f"{self.exam} · {self.school_class} · {self.subject}"


class Variant(models.Model):
    class Level(models.TextChoices):
        NONE = "", "—"
        EASY = "easy", "Oson"
        MEDIUM = "medium", "O'rta"
        HARD = "hard", "Qiyin"

    task = models.ForeignKey(TestTask, on_delete=models.CASCADE, related_name="variants")
    number = models.PositiveSmallIntegerField()
    level = models.CharField(max_length=10, choices=Level.choices, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["number"]
        constraints = [models.UniqueConstraint(fields=["task", "number"], name="uniq_variant_number")]

    def __str__(self):
        return f"{self.task} · {self.number}-variant"


class VariantAssignment(models.Model):
    """Qaysi o'quvchi qaysi variantni yechadi (har bir test uchun alohida)."""

    task = models.ForeignKey(TestTask, on_delete=models.CASCADE, related_name="assignments")
    student = models.ForeignKey("school.Student", on_delete=models.CASCADE, related_name="variant_assignments")
    variant = models.ForeignKey(Variant, on_delete=models.CASCADE, related_name="assignments")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["task", "student"], name="uniq_assignment")]


PASSAGE_TAKE_CHOICES = (3, 4, 5, 6, 7)


class Passage(models.Model):
    """Matnli topshiriq (masalan, ingliz tilidan Reading): matn va unga biriktirilgan savollar.

    Variantda bir nechta matn bo'lishi mumkin — o'quvchiga ulardan bittasi tasodifiy tushadi.
    Matnning savollaridan `take` tasi tasodifiy olinadi, o'zaro aralashtiriladi va fan bo'limining
    oxirida (matndan keyin) joylashadi; qolgan joyga oddiy savollar olinadi."""

    variant = models.ForeignKey(Variant, on_delete=models.CASCADE, related_name="passages")
    order = models.PositiveIntegerField(default=0)
    title = models.CharField("Sarlavha", max_length=200, blank=True)
    text = models.TextField("Matn", max_length=20000)
    take = models.PositiveSmallIntegerField("Testga nechta savol", default=5,
                                            choices=[(x, x) for x in PASSAGE_TAKE_CHOICES])
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.title or f"Matn #{self.pk}"


class Question(models.Model):
    variant = models.ForeignKey(Variant, on_delete=models.CASCADE, related_name="questions")
    # Bo'sh — oddiy savol; to'ldirilgan — shu matnga tegishli savol
    passage = models.ForeignKey(Passage, null=True, blank=True, on_delete=models.CASCADE, related_name="questions")
    order = models.PositiveIntegerField(default=0)
    text = models.TextField("Savol", max_length=5000)
    option_a = models.TextField(max_length=2000)
    option_b = models.TextField(max_length=2000)
    option_c = models.TextField(max_length=2000)
    option_d = models.TextField(max_length=2000)
    correct = models.CharField("To'g'ri javob", max_length=1, choices=[(x, x) for x in OPTION_LETTERS])
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["order", "id"]

    def contents(self):
        return [self.text, self.option_a, self.option_b, self.option_c, self.option_d]


def asset_path(instance, filename):
    from django.db import connection
    return f"{connection.schema_name}/assets/{instance.id}.{instance.ext}"


class Asset(models.Model):
    """Savollardagi rasm. Fayl faqat tizimga kirgan foydalanuvchiga beriladi (imtihon sirligi)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    file = models.FileField(upload_to=asset_path)
    ext = models.CharField(max_length=5)
    content_type = models.CharField(max_length=40)
    size = models.PositiveIntegerField()
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def used_bytes(cls):
        return cls.objects.aggregate(s=Sum("size"))["s"] or 0


class Booklet(models.Model):
    """O'quvchining shaxsiy kitobchasi: savollar va javoblar tartibi shu yerda saqlanadi.

    Kitobcha raqami (7 xonali) kitobcha, titul va natijani bog'laydi. Skaner titulni o'qib,
    to'g'ri javoblar kalitini shu yozuvdan oladi (`answer_key`).

    layout = {"sections": [{"task", "subject", "variant", "variant_number", "points", "start",
                            "items": [{"q": question_id, "perm": "CABD"}]}]}
    perm[i] — kitobchada i-o'rinda (A, B, C, D) turgan javobning asl harfi.
    """

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="booklets")
    student = models.ForeignKey("school.Student", on_delete=models.PROTECT, related_name="booklets")
    school_class = models.ForeignKey(SchoolClass, on_delete=models.PROTECT, related_name="booklets")
    number = models.CharField("Kitobcha raqami", max_length=7, unique=True)
    layout = models.JSONField()
    stamp = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["student__last_name", "student__first_name"]
        constraints = [models.UniqueConstraint(fields=["exam", "student"], name="uniq_booklet")]

    def __str__(self):
        return f"{self.number} · {self.student}"

    def question_total(self) -> int:
        return sum(len(s["items"]) for s in self.layout["sections"])

    def answer_key(self) -> list[str]:
        """Kitobchadagi tartib bo'yicha to'g'ri javob harflari (1-savoldan boshlab)."""
        ids = [it["q"] for s in self.layout["sections"] for it in s["items"]]
        correct = dict(Question.objects.filter(id__in=ids).values_list("id", "correct"))
        key = []
        for s in self.layout["sections"]:
            for it in s["items"]:
                key.append(OPTION_LETTERS[it["perm"].index(correct[it["q"]])])
        return key


class ExamRoom(models.Model):
    """Imtihon xonalari rejasi: admin qaysi sinflar qaysi xonada yozishini belgilaydi."""

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="room_plan")
    room = models.ForeignKey("school.Room", on_delete=models.PROTECT, related_name="exam_plans")
    classes = models.ManyToManyField(SchoolClass, related_name="exam_rooms")
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]
        constraints = [models.UniqueConstraint(fields=["exam", "room"], name="uniq_exam_room")]


class ExamSeat(models.Model):
    """Imtihonda o'quvchining o'rni: xona, parta va partadagi o'rin (1 yoki 2)."""

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="seats")
    student = models.ForeignKey("school.Student", on_delete=models.CASCADE, related_name="exam_seats")
    room = models.ForeignKey("school.Room", on_delete=models.PROTECT, related_name="exam_seats")
    desk = models.PositiveSmallIntegerField("Parta")
    seat = models.PositiveSmallIntegerField("O'rin")

    class Meta:
        ordering = ["room__name", "desk", "seat"]
        constraints = [
            models.UniqueConstraint(fields=["exam", "student"], name="uniq_exam_student_seat"),
            models.UniqueConstraint(fields=["exam", "room", "desk", "seat"], name="uniq_exam_place"),
        ]

    @property
    def place_number(self) -> int:
        """Xonadagi tartib raqami (1-partaning 1-o'rni = 1)."""
        return (self.desk - 1) * self.room.seats_per_desk + self.seat


def scan_path(instance, filename):
    from django.db import connection
    return f"{connection.schema_name}/scans/{instance.booklet.exam_id}/{instance.booklet.number}.jpg"


class Result(models.Model):
    """O'quvchining imtihon natijasi. Har bir titul faqat BIR MARTA skanerlanadi;
    keyingi o'zgarishlar faqat administrator tuzatishlari orqali (ResultEdit) va ular tarixda qoladi.

    scanned  — skaner o'qigan javoblar ("A".."D", "" — bo'sh, "*" — bir nechta)
    answers  — hisoblashda ishlatiladigan javoblar (skaner + administrator tuzatishlari)
    adjust   — fan bo'yicha to'g'ri javoblar soniga qo'lda qo'shilgan/ayirilgan son: {"<start>": +1}
    sections — hisoblangan natija: [{"start", "subject", "points", "total", "correct", "score"}]
    """

    class Status(models.TextChoices):
        OK = "ok", "Tayyor"
        REVIEW = "review", "Tekshirish kerak"

    booklet = models.OneToOneField(Booklet, on_delete=models.PROTECT, related_name="result")
    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name="results")
    student = models.ForeignKey("school.Student", on_delete=models.PROTECT, related_name="results")
    scanned = models.JSONField()
    answers = models.JSONField()
    doubtful = models.JSONField(default=list)
    adjust = models.JSONField(default=dict)
    sections = models.JSONField(default=list)
    correct = models.PositiveSmallIntegerField(default=0)
    score = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    max_score = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OK)
    image = models.FileField(upload_to=scan_path, blank=True)
    image_bytes = models.PositiveIntegerField(default=0)  # xotira hisobi uchun
    scanned_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    scanned_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-score", "student__last_name"]

    def __str__(self):
        return f"{self.booklet.number} · {self.score}"

    def recalc(self, key: list[str] | None = None, certificates=None):
        """Ballarni kalit, javoblar, qo'lda kiritilgan tuzatishlar va sertifikatlar bo'yicha qayta hisoblaydi.

        Sertifikat (DTM qoidasi): fan uchun sertifikat bergan ball = fan maksimal bali × foiz.
        Test bo'yicha ball undan past bo'lsa — farq «bonus» sifatida qo'shiladi, izohi bilan."""
        from decimal import ROUND_HALF_UP, Decimal

        key = key or self.booklet.answer_key()
        layout = self.booklet.layout["sections"]
        if certificates is None:
            certificates = self._certificates(layout)
        out, correct, score, max_score = [], 0, Decimal(0), Decimal(0)
        for s in layout:
            start, n = s["start"], len(s["items"])
            points = Decimal(str(s["points"]))
            got = sum(1 for i in range(start - 1, start - 1 + n) if self.answers[i] and self.answers[i] == key[i])
            adj = int(self.adjust.get(str(start), 0))
            c = min(max(got + adj, 0), n)
            sec_score = c * points
            row = {"start": start, "subject": s["subject"], "points": str(points), "total": n,
                   "scanned_correct": got, "adjust": adj, "correct": c, "score": str(sec_score)}
            cert = certificates.get(s.get("task"))
            if cert:
                cert_score = (n * points * cert.percent / Decimal(100)).quantize(Decimal("0.01"), ROUND_HALF_UP)
                row["certificate"] = {"label": cert.label, "percent": float(cert.percent)}
                if cert_score > sec_score:
                    row["bonus"] = str(cert_score - sec_score)
                    sec_score = cert_score
                    row["score"] = str(sec_score)
            out.append(row)
            correct += c
            score += sec_score
            max_score += n * points
        self.sections, self.correct, self.score, self.max_score = out, correct, score, max_score

    def _certificates(self, layout) -> dict:
        """{test (task) id: amaldagi sertifikat}."""
        from apps.school.models import certificates_for

        tasks = dict(TestTask.objects.filter(id__in=[s.get("task") for s in layout if s.get("task")])
                     .values_list("id", "subject_id"))
        if not tasks:
            return {}
        exam_date = Exam.objects.filter(pk=self.exam_id).values_list("exam_date", flat=True).first()
        best = certificates_for(self.student_id, tasks.values(), exam_date)
        return {tid: best[sid] for tid, sid in tasks.items() if sid in best}

    @property
    def bonus(self):
        from decimal import Decimal

        return sum((Decimal(s.get("bonus", 0)) for s in self.sections), Decimal(0))


def recalc_student_results(student_id: int) -> int:
    """Sertifikat qo'shilgan/o'zgargan/o'chirilganda o'quvchining arxivlanmagan imtihon natijalarini qayta hisoblaydi."""
    n = 0
    for r in Result.objects.filter(student_id=student_id, exam__is_archived=False).select_related("booklet"):
        r.recalc()
        r.save(update_fields=["sections", "correct", "score", "max_score", "updated_at"])
        n += 1
    return n


class ResultEdit(models.Model):
    """Administratorning natijaga kiritgan har bir tuzatishi (kim, qachon, nima, nega)."""

    class Kind(models.TextChoices):
        ANSWER = "answer", "Javob tuzatildi"
        ADJUST = "adjust", "To'g'ri javoblar soni o'zgartirildi"
        REVIEWED = "reviewed", "Tekshirildi"

    result = models.ForeignKey(Result, on_delete=models.CASCADE, related_name="edits")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    question = models.PositiveSmallIntegerField(null=True, blank=True)
    section = models.PositiveSmallIntegerField(null=True, blank=True)
    old = models.CharField(max_length=10, blank=True)
    new = models.CharField(max_length=10, blank=True)
    reason = models.CharField(max_length=300)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class ScannerDevice(models.Model):
    """Titul skanerlanadigan qurilma (telefon/kompyuter). Soni tashkilot tarifida cheklanadi (max_devices)."""

    key = models.CharField(max_length=64, unique=True)  # qurilmada saqlanadigan tasodifiy kalit
    name = models.CharField(max_length=120, blank=True)  # brauzer/telefon nomi
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now=True)
    scans = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-last_seen"]
