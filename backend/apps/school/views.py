from datetime import date

from django.db import transaction
from django.db.models import Count, Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsStaff, IsTeacher, SchoolDataPermission
from apps.audit.utils import audit

from . import importer
from .models import Certificate
from .models import ClassSubject, Room, SchoolClass, Student, Subject, current_academic_year
from .serializers import (
    CertificateSerializer,
    ClassSubjectSerializer, RoomSerializer, SchoolClassSerializer, StudentSerializer, SubjectSerializer,
)


def _flag(request, name):
    return request.query_params.get(name, "").lower() in ("1", "true", "yes")


def active_students_count():
    return Student.objects.filter(is_archived=False).count()


def check_student_limit(request, adding=1):
    limit = request.tenant.max_students
    current = active_students_count()
    if current + adding > limit:
        raise ValidationError(
            f"Litsenziya chegarasi: ko'pi bilan {limit} ta o'quvchi. Hozir {current} ta, "
            f"yana {adding} ta qo'shib bo'lmaydi."
        )


class SchoolClassViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                         mixins.UpdateModelMixin, viewsets.GenericViewSet):
    serializer_class = SchoolClassSerializer
    permission_classes = [SchoolDataPermission]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        qs = SchoolClass.objects.annotate(
            students_count=Count("students", filter=Q(students__is_archived=False), distinct=True),
            subjects_count=Count("subjects", distinct=True),
            subjects_with_teacher=Count("subjects", filter=Q(subjects__teacher__isnull=False), distinct=True),
        )
        if self.action == "list":
            qs = qs.filter(is_archived=_flag(self.request, "archived"))
        year = self.request.query_params.get("year")
        if year:
            qs = qs.filter(academic_year=year)
        return qs.prefetch_related("rooms").order_by("grade", "letter")

    def perform_create(self, serializer):
        obj = serializer.save()
        audit(self.request, "class.created", obj)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, "class.updated", obj)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        obj = self.get_object()
        obj.is_archived = True
        obj.save(update_fields=["is_archived"])
        audit(request, "class.archived", obj)
        return Response({"ok": True})

    @action(detail=True, methods=["post"])
    def unarchive(self, request, pk=None):
        obj = get_object_or_404(SchoolClass, pk=pk)
        obj.is_archived = False
        obj.save(update_fields=["is_archived"])
        audit(request, "class.unarchived", obj)
        return Response({"ok": True})

    @action(detail=False, methods=["post"])
    def promote(self, request):
        """Yil oxirida sinflarni keyingi parallelga o'tkazish.

        7-A (2026-2027) -> 8-A (2027-2028), o'quvchilar yangi sinfga ko'chadi.
        11-sinflar va parallelsiz guruhlar arxivga o'tadi (bitiruvchilar).
        """
        from_year = request.data.get("from_year") or current_academic_year()
        start = int(from_year.split("-")[0])
        to_year = f"{start + 1}-{start + 2}"
        classes = list(SchoolClass.objects.filter(academic_year=from_year, is_archived=False))
        if not classes:
            raise ValidationError({"from_year": [f"{from_year} o'quv yilida faol sinf yo'q."]})
        promoted, graduated = 0, 0
        with transaction.atomic():
            for c in classes:
                if c.grade and c.grade < 11:
                    new, _ = SchoolClass.objects.get_or_create(
                        grade=c.grade + 1, letter=c.letter, academic_year=to_year
                    )
                    for cs in c.subjects.all():
                        ClassSubject.objects.get_or_create(
                            school_class=new, subject=cs.subject,
                            defaults={"kind": cs.kind, "question_count": cs.question_count,
                                      "points_per_question": cs.points_per_question,
                                      "order": cs.order, "teacher": cs.teacher},
                        )
                    promoted += c.students.filter(is_archived=False).update(school_class=new)
                else:
                    graduated += c.students.filter(is_archived=False).update(is_archived=True)
                c.is_archived = True
                c.save(update_fields=["is_archived"])
        audit(request, "class.promoted", None, from_year=from_year, to_year=to_year,
              promoted=promoted, graduated=graduated)
        return Response({"to_year": to_year, "promoted_students": promoted, "graduated_students": graduated})


def _recalc_students(student_ids):
    from apps.exams.models import recalc_student_results

    for sid in set(student_ids):
        recalc_student_results(sid)


class CertificateViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin,
                         mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """O'quvchi sertifikatlari. O'zgarganda o'quvchining natijalari darhol qayta hisoblanadi."""

    serializer_class = CertificateSerializer
    permission_classes = [SchoolDataPermission]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        qs = Certificate.objects.select_related("subject", "student__school_class")
        p = self.request.query_params
        if p.get("student"):
            qs = qs.filter(student_id=p["student"])
        if p.get("subject"):
            qs = qs.filter(subject_id=p["subject"])
        if p.get("school_class"):
            qs = qs.filter(student__school_class_id=p["school_class"])
        for part in (p.get("q") or "").split():
            qs = qs.filter(Q(student__last_name__icontains=part) | Q(student__first_name__icontains=part))
        return qs

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        _recalc_students([obj.student_id])
        audit(self.request, "certificate.created", obj.student, certificate=obj.label, subject=obj.subject.name,
              percent=float(obj.percent))

    def perform_update(self, serializer):
        old_student = serializer.instance.student_id
        obj = serializer.save()
        _recalc_students([obj.student_id, old_student])
        audit(self.request, "certificate.updated", obj.student, certificate=obj.label, subject=obj.subject.name,
              percent=float(obj.percent))

    def perform_destroy(self, instance):
        student, label, subject = instance.student, instance.label, instance.subject.name
        instance.delete()
        _recalc_students([student.id])
        audit(self.request, "certificate.deleted", student, certificate=label, subject=subject)


class StudentViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                     mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """O'quvchilar: o'chirish yo'q, faqat arxivga o'tkazish."""

    serializer_class = StudentSerializer
    permission_classes = [SchoolDataPermission]
    http_method_names = ["get", "post", "patch", "head", "options"]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        qs = Student.objects.select_related("school_class").prefetch_related("certificates__subject")
        if self.action == "list":
            qs = qs.filter(is_archived=_flag(self.request, "archived"))
        cls = self.request.query_params.get("school_class")
        if cls:
            qs = qs.filter(school_class_id=cls)
        q = self.request.query_params.get("q")
        if q:
            for part in q.split():
                qs = qs.filter(Q(last_name__icontains=part) | Q(first_name__icontains=part)
                               | Q(middle_name__icontains=part))
        return qs

    def perform_create(self, serializer):
        check_student_limit(self.request)
        obj = serializer.save()
        audit(self.request, "student.created", obj)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, "student.updated", obj)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        obj = self.get_object()
        obj.is_archived = True
        obj.save(update_fields=["is_archived", "updated_at"])
        audit(request, "student.archived", obj)
        return Response(StudentSerializer(obj).data)

    @action(detail=True, methods=["post"])
    def unarchive(self, request, pk=None):
        obj = get_object_or_404(Student, pk=pk)
        check_student_limit(request)
        obj.is_archived = False
        obj.save(update_fields=["is_archived", "updated_at"])
        audit(request, "student.unarchived", obj)
        return Response(StudentSerializer(obj).data)

    @action(detail=False, methods=["get"], url_path="import-template")
    def import_template(self, request):
        resp = HttpResponse(
            importer.build_template(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        resp["Content-Disposition"] = 'attachment; filename="oquvchilar_shablon.xlsx"'
        return resp

    @action(detail=False, methods=["post"], url_path="import")
    def import_students(self, request):
        """1-qadam: `dry_run=1` — tekshirib, qatorlarni ko'rsatadi. 2-qadam: saqlaydi."""
        upload = request.FILES.get("file")
        if upload is None:
            raise ValidationError({"file": ["Fayl tanlanmagan."]})
        if upload.size > 5 * 1024 * 1024:
            raise ValidationError({"file": ["Fayl hajmi 5 MB dan oshmasligi kerak."]})
        default_class = None
        if request.data.get("school_class"):
            default_class = SchoolClass.objects.filter(
                pk=request.data["school_class"], is_archived=False
            ).first()
            if default_class is None:
                raise ValidationError({"school_class": ["Sinf topilmadi."]})
        try:
            rows = importer.read_rows(upload, default_class)
        except importer.ImportError_ as exc:
            raise ValidationError({"file": [str(exc)]}) from exc

        ok_rows = [r for r in rows if not r["errors"] and not r["duplicate"]]
        summary = {
            "total": len(rows),
            "ok": len(ok_rows),
            "errors": sum(1 for r in rows if r["errors"]),
            "duplicates": sum(1 for r in rows if r["duplicate"]),
        }
        dry_run = str(request.data.get("dry_run", "1")).lower() in ("1", "true", "yes")
        if dry_run:
            return Response({"summary": summary, "rows": rows})

        check_student_limit(request, adding=len(ok_rows))
        with transaction.atomic():
            Student.objects.bulk_create([
                Student(last_name=r["last_name"], first_name=r["first_name"],
                        middle_name=r["middle_name"], phone=r["phone"], gender=r["gender"],
                        school_class_id=r["school_class"])
                for r in ok_rows
            ])
        audit(request, "student.imported", None, created=len(ok_rows), file=upload.name)
        return Response({"summary": summary, "created": len(ok_rows)}, status=status.HTTP_201_CREATED)


class SubjectViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin,
                     viewsets.GenericViewSet):
    serializer_class = SubjectSerializer
    permission_classes = [SchoolDataPermission]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return Subject.objects.filter(is_archived=_flag(self.request, "archived"))

    def perform_create(self, serializer):
        obj = serializer.save()
        audit(self.request, "subject.created", obj)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, "subject.updated", obj)


class ClassSubjectViewSet(viewsets.ModelViewSet):
    serializer_class = ClassSubjectSerializer
    permission_classes = [SchoolDataPermission]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        qs = ClassSubject.objects.select_related("subject", "teacher", "school_class")
        cls = self.request.query_params.get("school_class")
        if cls:
            qs = qs.filter(school_class_id=cls)
        return qs

    def perform_create(self, serializer):
        obj = serializer.save()
        audit(self.request, "class_subject.created", obj, teacher=obj.teacher_id)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, "class_subject.updated", obj, teacher=obj.teacher_id)
        # O'qituvchi almashsa, hali o'tmagan imtihonlardagi test vazifasi ham yangi o'qituvchiga o'tadi
        from apps.exams.models import TestTask
        TestTask.objects.filter(
            school_class=obj.school_class, subject=obj.subject,
            exam__is_archived=False, exam__exam_date__gte=date.today(),
        ).update(teacher=obj.teacher)

    def perform_destroy(self, instance):
        audit(self.request, "class_subject.deleted", instance)
        instance.delete()


def latest_results(limit=3):
    """Natijasi bor oxirgi imtihonlar: skanerlanganlar va o'rtacha foiz."""
    from apps.exams.models import Booklet, Exam, Result

    out = []
    for e in Exam.objects.filter(results__isnull=False).distinct().order_by("-exam_date", "-id")[:limit]:
        rs = list(Result.objects.filter(exam=e).values_list("score", "max_score", "status"))
        pcts = [float(s / m * 100) for s, m, _ in rs if m]
        out.append({"id": e.id, "title": e.title, "exam_date": e.exam_date,
                    "total": Booklet.objects.filter(exam=e).count(), "scanned": len(rs),
                    "avg_percent": round(sum(pcts) / len(pcts), 1) if pcts else 0})
    return out


class DashboardView(APIView):
    permission_classes = [IsStaff]

    def get(self, request):
        t = request.tenant
        students = active_students_count()
        active_classes = SchoolClass.objects.filter(is_archived=False)
        links = ClassSubject.objects.filter(school_class__is_archived=False)
        return Response({
            "organization": t.name,
            "license_end": t.license_end,
            "license_state": t.license_state(),
            "students": students,
            "max_students": t.max_students,
            "classes": active_classes.count(),
            "classes_without_subjects": active_classes.annotate(n=Count("subjects")).filter(n=0).count(),
            "subject_links_without_teacher": links.filter(teacher__isnull=True).count(),
            "teachers": User.objects.filter(role=User.Role.TEACHER, is_active=True).count(),
            "admins": User.objects.filter(role=User.Role.ADMIN, is_active=True).count(),
            "max_admins": t.max_admins,
            "subjects": Subject.objects.filter(is_archived=False).count(),
            "latest_results": latest_results(),
            "class_progress": [
                {
                    "id": c.id,
                    "name": c.name,
                    "students": c.n_students,
                    "subjects": c.n_subjects,
                    "subjects_with_teacher": c.n_with_teacher,
                }
                for c in active_classes.annotate(
                    n_students=Count("students", filter=Q(students__is_archived=False), distinct=True),
                    n_subjects=Count("subjects", distinct=True),
                    n_with_teacher=Count("subjects", filter=Q(subjects__teacher__isnull=False), distinct=True),
                ).order_by("grade", "letter")
            ],
        })


class MyAssignmentsView(APIView):
    """O'qituvchiga biriktirilgan sinf va fanlar."""

    permission_classes = [IsTeacher]

    def get(self, request):
        links = (ClassSubject.objects
                 .filter(teacher=request.user, school_class__is_archived=False)
                 .select_related("school_class", "subject")
                 .annotate(students_count=Count("school_class__students",
                                                filter=Q(school_class__students__is_archived=False))))
        return Response([
            {
                "id": cs.id,
                "class_id": cs.school_class_id,
                "class_name": cs.school_class.name,
                "subject": cs.subject.name,
                "kind": cs.kind,
                "kind_label": cs.get_kind_display(),
                "question_count": cs.question_count,
                "students_count": cs.students_count,
            }
            for cs in links.order_by("school_class__grade", "school_class__letter", "order")
        ])


class MyClassesView(APIView):
    """O'qituvchiga biriktirilgan sinflar (faqat o'zi dars beradigan sinflar)."""

    permission_classes = [IsTeacher]

    def get(self, request):
        links = (ClassSubject.objects
                 .filter(teacher=request.user, school_class__is_archived=False)
                 .select_related("school_class", "subject")
                 .order_by("school_class__grade", "school_class__letter", "order"))
        classes = {}
        for cs in links:
            c = cs.school_class
            entry = classes.setdefault(c.id, {"id": c.id, "name": c.name, "academic_year": c.academic_year,
                                              "subjects": [], "students_count": 0})
            entry["subjects"].append(cs.subject.name)
        counts = (Student.objects.filter(school_class_id__in=classes.keys(), is_archived=False)
                  .values("school_class_id").annotate(n=Count("id")))
        for row in counts:
            classes[row["school_class_id"]]["students_count"] = row["n"]
        return Response(list(classes.values()))


class MyClassStudentsView(APIView):
    """Biriktirilgan sinf o'quvchilari ro'yxati (faqat ko'rish)."""

    permission_classes = [IsTeacher]

    def get(self, request, pk):
        links = ClassSubject.objects.filter(teacher=request.user, school_class_id=pk,
                                            school_class__is_archived=False).select_related("school_class", "subject")
        if not links:
            raise NotFound("Bu sinf sizga biriktirilmagan.")
        c = links[0].school_class
        students = Student.objects.filter(school_class_id=pk, is_archived=False)
        return Response({
            "id": c.id,
            "name": c.name,
            "academic_year": c.academic_year,
            "subjects": [cs.subject.name for cs in links],
            "students": [{"id": s.id, "full_name": s.full_name} for s in students],
        })


class OrgInfoView(APIView):
    """Kirish sahifasi uchun: tashkilot nomi va litsenziya holati (ochiq)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        t = request.tenant
        state = t.license_state()
        return Response({
            "name": t.name,
            "slug": t.slug,
            "license_state": state,
            "license_state_label": t.LicenseState(state).label,
            "license_end": t.license_end,
            "logo": f"/api/org-logo?v={t.logo_version}" if t.logo else None,
            "color_primary": t.color_primary,
            "color_secondary": t.color_secondary,
        })


class RoomViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Imtihon xonalari: administrator boshqaradi, direktor ko'radi."""

    serializer_class = RoomSerializer
    permission_classes = [SchoolDataPermission]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return Room.objects.filter(is_archived=_flag(self.request, "archived")).prefetch_related("classes")

    def perform_create(self, serializer):
        obj = serializer.save()
        audit(self.request, "room.created", obj)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, "room.updated", obj)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        obj = get_object_or_404(Room, pk=pk)
        obj.is_archived = not request.data.get("restore")
        obj.save(update_fields=["is_archived"])
        audit(request, "room.archived" if obj.is_archived else "room.restored", obj)
        return Response({"is_archived": obj.is_archived})
