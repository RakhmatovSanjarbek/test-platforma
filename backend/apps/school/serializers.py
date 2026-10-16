from decimal import Decimal
import re

from django.db.models import Sum
from rest_framework import serializers

from apps.accounts.models import User

from .models import Certificate, ClassSubject, Room, SchoolClass, Student, Subject


class SchoolClassSerializer(serializers.ModelSerializer):
    name = serializers.CharField(read_only=True)
    students_count = serializers.IntegerField(read_only=True)
    subjects_count = serializers.IntegerField(read_only=True)
    subjects_with_teacher = serializers.IntegerField(read_only=True)
    rooms = serializers.PrimaryKeyRelatedField(many=True, required=False, queryset=Room.objects.filter(is_archived=False))
    room_names = serializers.SerializerMethodField()

    class Meta:
        model = SchoolClass
        fields = ["id", "grade", "letter", "name", "academic_year", "is_archived",
                  "students_count", "subjects_count", "subjects_with_teacher", "rooms", "room_names", "created_at"]

    def get_room_names(self, obj):
        return [r.name for r in obj.rooms.all() if not r.is_archived]

    def to_representation(self, obj):
        data = super().to_representation(obj)
        archived = {r.id for r in obj.rooms.all() if r.is_archived}
        data["rooms"] = [x for x in data["rooms"] if x not in archived]
        return data
        read_only_fields = ["is_archived", "created_at"]

    def validate_letter(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Harf yoki guruh nomi majburiy.")
        return v.upper() if len(v) <= 2 else v

    def validate_academic_year(self, v):
        m = re.fullmatch(r"(\d{4})-(\d{4})", v or "")
        if not m or int(m.group(2)) != int(m.group(1)) + 1:
            raise serializers.ValidationError("O'quv yili 2026-2027 ko'rinishida bo'lishi kerak.")
        return v

    def validate(self, attrs):
        grade = attrs.get("grade", getattr(self.instance, "grade", None))
        letter = attrs.get("letter", getattr(self.instance, "letter", None))
        year = attrs.get("academic_year", getattr(self.instance, "academic_year", None))
        if year is None:
            from .models import current_academic_year
            year = current_academic_year()
        qs = SchoolClass.objects.filter(grade=grade, letter=letter, academic_year=year)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({"letter": ["Bu sinf shu o'quv yilida allaqachon bor."]})
        return attrs


def _clean(v: str, label: str) -> str:
    v = " ".join((v or "").split())
    if not v:
        raise serializers.ValidationError(f"{label} majburiy.")
    return v


class CertificateSerializer(serializers.ModelSerializer):
    label = serializers.CharField(read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    student_name = serializers.CharField(source="student.full_name", read_only=True)
    class_id = serializers.IntegerField(source="student.school_class_id", read_only=True)
    class_name = serializers.CharField(source="student.school_class.name", read_only=True)
    percent = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=Decimal("0.01"), max_value=Decimal(100),
                                       coerce_to_string=False)

    class Meta:
        model = Certificate
        fields = ["id", "student", "student_name", "class_id", "class_name", "subject", "subject_name", "name",
                  "level", "label", "percent", "valid_until", "note", "created_at"]
        read_only_fields = ["created_at"]
        validators = []

    def validate_name(self, v):
        return _clean(v, "Sertifikat turi")

    def validate_level(self, v):
        return " ".join((v or "").split())

    def validate_note(self, v):
        return " ".join((v or "").split())

    def validate(self, attrs):
        subject = attrs.get("subject")
        if subject is not None and subject.is_archived:
            raise serializers.ValidationError({"subject": ["Arxivdagi fan."]})
        student = attrs.get("student", getattr(self.instance, "student", None))
        if student is not None and student.is_archived:
            raise serializers.ValidationError("Arxivdagi o'quvchi.")
        subject = subject or getattr(self.instance, "subject", None)
        qs = Certificate.objects.filter(student=student, subject=subject)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({"subject": ["Bu o'quvchida shu fandan sertifikat bor. Uni tahrirlang."]})
        return attrs


class StudentSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    class_name = serializers.CharField(source="school_class.name", read_only=True)
    certificates = serializers.SerializerMethodField()

    class Meta:
        model = Student
        fields = ["id", "last_name", "first_name", "middle_name", "full_name", "school_class",
                  "class_name", "phone", "gender", "is_archived", "created_at", "certificates"]
        read_only_fields = ["is_archived", "created_at"]

    def get_certificates(self, obj):
        return [{"id": c.id, "subject_name": c.subject.name, "label": c.label, "percent": c.percent,
                 "valid_until": c.valid_until} for c in obj.certificates.all()]

    def _clean_name(self, v, label):
        v = " ".join(v.split())
        if not v:
            raise serializers.ValidationError(f"{label} majburiy.")
        return v

    def validate_last_name(self, v):
        return self._clean_name(v, "Familiya")

    def validate_first_name(self, v):
        return self._clean_name(v, "Ism")

    def validate_middle_name(self, v):
        return " ".join(v.split())

    def validate_school_class(self, v):
        if v.is_archived:
            raise serializers.ValidationError("Arxivdagi sinfga o'quvchi qo'shib bo'lmaydi.")
        return v


class SubjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subject
        fields = ["id", "name", "is_archived"]

    def validate_name(self, v):
        v = " ".join(v.split())
        if not v:
            raise serializers.ValidationError("Fan nomi majburiy.")
        qs = Subject.objects.filter(name__iexact=v)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bu fan allaqachon bor.")
        return v


class ClassSubjectSerializer(serializers.ModelSerializer):
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    class_name = serializers.CharField(source="school_class.name", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    teacher_name = serializers.SerializerMethodField()
    question_count = serializers.IntegerField(required=False, min_value=1, max_value=90)

    class Meta:
        model = ClassSubject
        fields = ["id", "school_class", "class_name", "subject", "subject_name", "kind", "kind_label",
                  "question_count", "points_per_question", "order", "teacher", "teacher_name"]

    def get_teacher_name(self, obj):
        return obj.teacher.full_name if obj.teacher else None

    def validate_teacher(self, v):
        if v is not None and (v.role != User.Role.TEACHER or not v.is_active):
            raise serializers.ValidationError("Faqat faol o'qituvchini biriktirish mumkin.")
        return v

    def validate(self, attrs):
        inst = self.instance
        school_class = attrs.get("school_class", getattr(inst, "school_class", None))
        subject = attrs.get("subject", getattr(inst, "subject", None))
        kind = attrs.get("kind", getattr(inst, "kind", None))
        if "question_count" not in attrs and inst is None:
            attrs["question_count"] = ClassSubject.DEFAULT_COUNTS.get(kind, 10)
        count = attrs.get("question_count", getattr(inst, "question_count", 0))

        dup = ClassSubject.objects.filter(school_class=school_class, subject=subject)
        if inst:
            dup = dup.exclude(pk=inst.pk)
        if dup.exists():
            raise serializers.ValidationError({"subject": ["Bu fan sinf rejasida allaqachon bor."]})

        others = ClassSubject.objects.filter(school_class=school_class)
        if inst:
            others = others.exclude(pk=inst.pk)
        total = (others.aggregate(s=Sum("question_count"))["s"] or 0) + count
        if total > ClassSubject.MAX_TOTAL_QUESTIONS:
            raise serializers.ValidationError({"question_count": [
                f"Sinfdagi jami savollar {ClassSubject.MAX_TOTAL_QUESTIONS} tadan oshmasligi kerak "
                f"(hozir {total} ta bo'ladi)."
            ]})
        if "order" not in attrs and inst is None:
            attrs["order"] = others.count() + 1
        return attrs


class RoomSerializer(serializers.ModelSerializer):
    capacity = serializers.IntegerField(read_only=True)
    classes = serializers.PrimaryKeyRelatedField(many=True, required=False, queryset=SchoolClass.objects.filter(is_archived=False))
    class_names = serializers.SerializerMethodField()

    class Meta:
        model = Room
        fields = ["id", "name", "desks", "seats_per_desk", "capacity", "classes", "class_names", "is_archived"]

    def get_class_names(self, obj):
        return [c.name for c in obj.classes.all() if not c.is_archived]
        read_only_fields = ["is_archived"]

    def validate_name(self, v):
        v = " ".join(v.split())
        if not v:
            raise serializers.ValidationError("Xona nomini kiriting.")
        qs = Room.objects.filter(name__iexact=v)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Bunday nomli xona bor.")
        return v
