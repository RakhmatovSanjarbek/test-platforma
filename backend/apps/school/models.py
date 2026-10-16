from datetime import date
from decimal import Decimal

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


def current_academic_year(today=None):
    """O'quv yili sentyabrda boshlanadi: 2026-yil oktabr -> "2026-2027"."""
    today = today or date.today()
    start = today.year if today.month >= 8 else today.year - 1
    return f"{start}-{start + 1}"


class SchoolClass(models.Model):
    """Sinf (masalan 7-A) yoki o'quv markaz guruhi (parallelsiz, faqat nomi bilan)."""

    grade = models.PositiveSmallIntegerField(
        "Parallel", null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(11)]
    )
    letter = models.CharField("Harf yoki guruh nomi", max_length=40)
    academic_year = models.CharField("O'quv yili", max_length=9, default=current_academic_year)
    is_archived = models.BooleanField("Arxivda", default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["grade", "letter"]
        constraints = [
            models.UniqueConstraint(
                fields=["grade", "letter", "academic_year"], name="uniq_class_per_year",
                nulls_distinct=False,
            )
        ]

    def __str__(self):
        return self.name

    @property
    def name(self):
        return f"{self.grade}-{self.letter}" if self.grade else self.letter


class Student(models.Model):
    """O'quvchi. Hech qachon o'chirilmaydi, faqat arxivga o'tkaziladi."""

    class Gender(models.TextChoices):
        MALE = "m", "O'g'il bola"
        FEMALE = "f", "Qiz bola"

    last_name = models.CharField("Familiya", max_length=80)
    first_name = models.CharField("Ism", max_length=80)
    middle_name = models.CharField("Otasining ismi", max_length=80, blank=True)
    school_class = models.ForeignKey(
        SchoolClass, on_delete=models.PROTECT, related_name="students", verbose_name="Sinf"
    )
    phone = models.CharField("Telefon", max_length=20, blank=True)
    gender = models.CharField("Jinsi", max_length=1, choices=Gender.choices, blank=True)
    is_archived = models.BooleanField("Arxivda", default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["last_name", "first_name"]

    def __str__(self):
        return self.full_name

    @property
    def full_name(self):
        return " ".join(p for p in (self.last_name, self.first_name, self.middle_name) if p)


class Certificate(models.Model):
    """O'quvchining fan bo'yicha sertifikati. Turi, darajasi va beradigan bali (fan maksimal balining foizi)
    har bir o'quvchiga administrator tomonidan qo'lda kiritiladi.

    DTM kabi: titulda shu fan bo'limi chizib qo'yiladi (o'quvchi bo'yamaydi), natijada fan bali
    sertifikat bo'yicha beriladi (test bali yuqori bo'lsa — test bali), izohi natija varaqasida ko'rinadi."""

    student = models.ForeignKey(Student, on_delete=models.CASCADE, related_name="certificates")
    subject = models.ForeignKey("school.Subject", on_delete=models.PROTECT, related_name="certificates")
    name = models.CharField("Sertifikat turi", max_length=60)
    level = models.CharField("Daraja", max_length=40, blank=True)
    percent = models.DecimalField("Fan balidan, %", max_digits=5, decimal_places=2,
                                  validators=[MinValueValidator(Decimal("0.01")), MaxValueValidator(100)])
    valid_until = models.DateField("Amal qilish muddati", null=True, blank=True)
    note = models.CharField(max_length=200, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["student__last_name", "student__first_name", "subject__name"]
        constraints = [models.UniqueConstraint(fields=["student", "subject"], name="uniq_certificate_per_subject")]

    def __str__(self):
        return self.label

    @property
    def label(self):
        return f"{self.name} {self.level}".strip()

    def valid_on(self, day) -> bool:
        return self.valid_until is None or day is None or self.valid_until >= day


def certificates_for(student_id: int, subject_ids, day) -> dict:
    """{fan id: amaldagi sertifikat} — imtihon kuni uchun."""
    out = {}
    for c in Certificate.objects.filter(student_id=student_id, subject_id__in=set(subject_ids)):
        if c.valid_on(day) and (c.subject_id not in out or c.percent > out[c.subject_id].percent):
            out[c.subject_id] = c
    return out


class Subject(models.Model):
    name = models.CharField("Fan nomi", max_length=100, unique=True)
    is_archived = models.BooleanField(default=False)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class ClassSubject(models.Model):
    """Sinfning fan rejasi: fan turi, savollar soni, bali va test tuzadigan o'qituvchi."""

    class Kind(models.TextChoices):
        MANDATORY = "mandatory", "Majburiy"
        MAIN = "main", "Asosiy"

    DEFAULT_COUNTS = {Kind.MANDATORY: 10, Kind.MAIN: 30}
    MAX_TOTAL_QUESTIONS = 90

    school_class = models.ForeignKey(SchoolClass, on_delete=models.CASCADE, related_name="subjects")
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, related_name="class_links")
    kind = models.CharField("Turi", max_length=20, choices=Kind.choices)
    question_count = models.PositiveSmallIntegerField(
        "Savollar soni", validators=[MinValueValidator(1), MaxValueValidator(90)]
    )
    points_per_question = models.DecimalField("Bir savol bali", max_digits=5, decimal_places=2, default=1)
    order = models.PositiveSmallIntegerField("Tartib", default=0)
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
        related_name="class_subjects", verbose_name="O'qituvchi",
    )

    class Meta:
        ordering = ["order", "id"]
        constraints = [
            models.UniqueConstraint(fields=["school_class", "subject"], name="uniq_subject_per_class")
        ]

    def __str__(self):
        return f"{self.school_class} — {self.subject}"


class Room(models.Model):
    """Imtihon xonasi. Har bir partada 1 yoki 2 o'rin."""

    name = models.CharField("Xona nomi", max_length=40, unique=True)
    desks = models.PositiveSmallIntegerField("Partalar soni", validators=[MinValueValidator(1), MaxValueValidator(200)])
    seats_per_desk = models.PositiveSmallIntegerField("Partadagi o'rinlar", default=2,
                                                      validators=[MinValueValidator(1), MaxValueValidator(2)])
    # Bu xonada imtihon yozadigan sinflar (sinf yaratishda ham, xona yaratishda ham biriktiriladi)
    classes = models.ManyToManyField(SchoolClass, related_name="rooms", blank=True, verbose_name="Sinflar")
    is_archived = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def capacity(self):
        return self.desks * self.seats_per_desk
