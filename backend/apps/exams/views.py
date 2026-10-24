"""Imtihonlar (administrator), test tuzish (o'qituvchi) va rasmlar."""
from datetime import date

from django.db import transaction
from django.db.models import F, Max
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsTeacher, SchoolDataPermission
from apps.audit.utils import audit
from apps.school.models import ClassSubject, SchoolClass, Student

from .logic import clean_question, exam_progress, task_summary, tasks_with_summary
from .models import (
    PASSAGE_TAKE_CHOICES, Asset, Exam, Passage, Question, ScannerDevice, TestTask, Variant, VariantAssignment,
)

STAFF = (User.Role.DIRECTOR, User.Role.ADMIN)


# ---------------------------------------------------------------- yordamchilar
def _date(value, field):
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError):
        raise ValidationError({field: "Sanani kiriting."})


def exam_dict(exam: Exam, summaries=None, with_tasks=False):
    if summaries is None:
        summaries = [s for _, s in tasks_with_summary(exam.tasks.all())]
    d = {
        "id": exam.id,
        "title": exam.title,
        "exam_date": exam.exam_date,
        "deadline": exam.deadline,
        "academic_year": exam.academic_year,
        "is_archived": exam.is_archived,
        "created_at": exam.created_at,
        "classes": [{"id": c.id, "name": c.name} for c in exam.classes.all()],
        **exam_progress(summaries),
    }
    if with_tasks:
        d["tasks"] = summaries
    return d


def question_dict(q: Question):
    return {
        "id": q.id,
        "order": q.order,
        "text": q.text,
        "option_a": q.option_a,
        "option_b": q.option_b,
        "option_c": q.option_c,
        "option_d": q.option_d,
        "correct": q.correct,
        "passage": q.passage_id,
    }


def passage_dict(p: Passage, questions=None):
    return {"id": p.id, "order": p.order, "title": p.title, "text": p.text, "take": p.take,
            "questions": [question_dict(q) for q in (questions if questions is not None else p.questions.all())]}


MAX_POOL = 200


FINALIZED_MSG = "Test yakunlangan. O'zgartirish uchun uni qayta oching."


def can_edit_task(user, task: TestTask) -> bool:
    return (user.role == User.Role.TEACHER and task.teacher_id == user.id
            and task.status == TestTask.Status.DRAFT and not task.exam.is_archived)


def editable_task(user, pk) -> TestTask:
    task = get_task_for(user, pk)
    if user.role != User.Role.TEACHER or task.teacher_id != user.id:
        raise PermissionDenied("Bu fan sizga biriktirilmagan.")
    if task.exam.is_archived:
        raise ValidationError("Imtihon arxivlangan.")
    if task.status != TestTask.Status.DRAFT:
        raise ValidationError(FINALIZED_MSG)
    return task


def get_task_for(user, pk) -> TestTask:
    task = get_object_or_404(TestTask.objects.select_related("exam", "school_class", "subject", "teacher"), pk=pk)
    if user.role in STAFF or (user.role == User.Role.TEACHER and task.teacher_id == user.id):
        return task
    raise NotFound("Topilmadi.")


def get_variant_for(user, pk) -> Variant:
    v = get_object_or_404(Variant.objects.select_related("task__exam", "task__school_class", "task__subject",
                                                         "task__teacher"), pk=pk)
    get_task_for(user, v.task_id)
    return v


def editable_variant(user, pk) -> Variant:
    v = get_variant_for(user, pk)
    if user.role != User.Role.TEACHER or v.task.teacher_id != user.id:
        raise PermissionDenied("Savollarni faqat biriktirilgan o'qituvchi kiritadi.")
    if v.task.exam.is_archived:
        raise ValidationError("Imtihon arxivlangan.")
    if v.task.status != TestTask.Status.DRAFT:
        raise ValidationError(FINALIZED_MSG)
    return v


def build_tasks(exam: Exam, classes):
    """Tanlangan sinflarning fan rejasidan test vazifalarini yaratadi."""
    empty = []
    for c in classes:
        links = list(ClassSubject.objects.filter(school_class=c).select_related("subject"))
        if not links:
            empty.append(c.name)
            continue
        for cs in links:
            TestTask.objects.get_or_create(
                exam=exam, school_class=c, subject=cs.subject,
                defaults=dict(kind=cs.kind, question_count=cs.question_count,
                              points_per_question=cs.points_per_question, order=cs.order, teacher=cs.teacher),
            )
    if empty:
        raise ValidationError({"classes": f"Fan rejasi tuzilmagan sinflar: {', '.join(empty)}."})


def parse_classes(raw):
    ids = [int(x) for x in (raw or []) if str(x).isdigit()]
    classes = list(SchoolClass.objects.filter(id__in=ids, is_archived=False))
    if not classes:
        raise ValidationError({"classes": "Kamida bitta sinfni tanlang."})
    return classes


# ---------------------------------------------------------------- administrator
class ExamListView(APIView):
    permission_classes = [SchoolDataPermission]

    def get(self, request):
        archived = request.query_params.get("archived") in ("1", "true")
        exams = list(Exam.objects.filter(is_archived=archived).prefetch_related("classes"))
        pairs = tasks_with_summary(TestTask.objects.filter(exam__in=exams))
        by_exam = {}
        for t, s in pairs:
            by_exam.setdefault(t.exam_id, []).append(s)
        return Response([exam_dict(e, by_exam.get(e.id, [])) for e in exams])

    @transaction.atomic
    def post(self, request):
        d = request.data
        title = (d.get("title") or "").strip()
        if not title:
            raise ValidationError({"title": "Imtihon nomini kiriting."})
        exam_date = _date(d.get("exam_date"), "exam_date")
        deadline = _date(d.get("deadline"), "deadline")
        if deadline > exam_date:
            raise ValidationError({"deadline": "Topshirish muddati imtihon sanasidan keyin bo'lmasin."})
        classes = parse_classes(d.get("classes"))
        exam = Exam.objects.create(title=title[:150], exam_date=exam_date, deadline=deadline, created_by=request.user)
        exam.classes.set(classes)
        build_tasks(exam, classes)
        audit(request, "exam.created", exam, classes=[c.name for c in classes])
        return Response(exam_dict(exam, with_tasks=True), status=201)


class ExamDetailView(APIView):
    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .booklets import class_print_state

        exam = get_object_or_404(Exam.objects.prefetch_related("classes"), pk=pk)
        data = exam_dict(exam, with_tasks=True)
        data["print"] = [class_print_state(exam, c.id) for c in exam.classes.all()]
        return Response(data)

    @transaction.atomic
    def patch(self, request, pk):
        exam = get_object_or_404(Exam, pk=pk)
        d = request.data
        if "title" in d:
            title = (d.get("title") or "").strip()
            if not title:
                raise ValidationError({"title": "Imtihon nomini kiriting."})
            exam.title = title[:150]
        if "exam_date" in d:
            exam.exam_date = _date(d["exam_date"], "exam_date")
        if "deadline" in d:
            exam.deadline = _date(d["deadline"], "deadline")
        if exam.deadline > exam.exam_date:
            raise ValidationError({"deadline": "Topshirish muddati imtihon sanasidan keyin bo'lmasin."})
        exam.save()
        if "classes" in d:
            new = parse_classes(d["classes"])
            new_ids = {c.id for c in new}
            removed = exam.tasks.exclude(school_class_id__in=new_ids)
            if Variant.objects.filter(task__in=removed).exists():
                raise ValidationError({"classes": "Test tuzish boshlangan sinfni imtihondan olib bo'lmaydi."})
            removed.delete()
            exam.classes.set(new)
            build_tasks(exam, new)
        audit(request, "exam.updated", exam)
        return Response(exam_dict(exam, with_tasks=True))

    def delete(self, request, pk):
        exam = get_object_or_404(Exam, pk=pk)
        if Question.objects.filter(variant__task__exam=exam).exists():
            raise ValidationError("Imtihonda savollar bor. Uni o'chirib bo'lmaydi, arxivlang.")
        audit(request, "exam.deleted", exam)
        exam.delete()
        return Response(status=204)


class ExamArchiveView(APIView):
    permission_classes = [SchoolDataPermission]

    def post(self, request, pk):
        exam = get_object_or_404(Exam, pk=pk)
        exam.is_archived = not request.data.get("restore")
        exam.save(update_fields=["is_archived"])
        audit(request, "exam.archived" if exam.is_archived else "exam.restored", exam)
        return Response({"is_archived": exam.is_archived})


# ---------------------------------------------------------------- o'qituvchi
class MyTasksView(APIView):
    permission_classes = [IsTeacher]

    def get(self, request):
        qs = TestTask.objects.filter(teacher=request.user, exam__is_archived=False)
        out = []
        for t, s in tasks_with_summary(qs):
            e = t.exam
            out.append({**s, "exam": {"id": e.id, "title": e.title, "exam_date": e.exam_date,
                                      "deadline": e.deadline}})
        out.sort(key=lambda x: (x["exam"]["exam_date"], x["class_name"]))
        return Response(out)


class TaskDetailView(APIView):
    """Vazifa va uning variantlari (o'qituvchi o'zinikini, admin/direktor hammasini ko'radi)."""

    def get(self, request, pk):
        task = get_task_for(request.user, pk)
        e = task.exam
        return Response({**task_summary(task), "can_edit": can_edit_task(request.user, task),
                         "can_reopen": can_reopen(request.user, task),
                         "exam": {"id": e.id, "title": e.title, "exam_date": e.exam_date,
                                  "deadline": e.deadline, "is_archived": e.is_archived}})


def can_reopen(user, task: TestTask) -> bool:
    if task.status != TestTask.Status.FINALIZED or task.exam.is_archived:
        return False
    if user.role == User.Role.ADMIN:
        return True
    return (user.role == User.Role.TEACHER and task.teacher_id == user.id
            and task.exam.exam_date > timezone.localdate())


class TaskAssignmentsView(APIView):
    """O'quvchilarga variant biriktirish. GET — ro'yxat; POST — {"assignments": {student_id: variant_id|null}}."""

    def get(self, request, pk):
        task = get_task_for(request.user, pk)
        current = dict(VariantAssignment.objects.filter(task=task).values_list("student_id", "variant_id"))
        students = Student.objects.filter(school_class_id=task.school_class_id, is_archived=False)
        return Response({
            "can_edit": can_edit_task(request.user, task),
            "variants": [{"id": v.id, "number": v.number, "level": v.level} for v in task.variants.all()],
            "students": [{"id": s.id, "full_name": s.full_name, "variant": current.get(s.id)} for s in students],
        })

    @transaction.atomic
    def post(self, request, pk):
        task = editable_task(request.user, pk)
        data = request.data.get("assignments")
        if not isinstance(data, dict):
            raise ValidationError("Ma'lumot noto'g'ri.")
        variants = set(task.variants.values_list("id", flat=True))
        students = set(Student.objects.filter(school_class_id=task.school_class_id, is_archived=False)
                       .values_list("id", flat=True))
        changed = 0
        for sid, vid in data.items():
            try:
                sid = int(sid)
                vid = int(vid) if vid not in (None, "") else None
            except (TypeError, ValueError):
                raise ValidationError("Ma'lumot noto'g'ri.")
            if sid not in students:
                raise ValidationError("O'quvchi bu sinfda emas.")
            if vid is None:
                VariantAssignment.objects.filter(task=task, student_id=sid).delete()
            else:
                if vid not in variants:
                    raise ValidationError("Variant bu testga tegishli emas.")
                VariantAssignment.objects.update_or_create(task=task, student_id=sid, defaults={"variant_id": vid})
            changed += 1
        if changed:
            audit(request, "task.assigned", task, changed=changed)
        return Response({"changed": changed})


class TaskFinalizeView(APIView):
    """O'qituvchi testni yakunlaydi: barcha variantlarda yetarli savol va har bir o'quvchiga variant bo'lishi shart."""

    permission_classes = [IsTeacher]

    def post(self, request, pk):
        task = editable_task(request.user, pk)
        s = task_summary(task)
        need = task.question_count
        if "no_variants" in s["problems"]:
            raise ValidationError("Kamida bitta variant yarating.")
        for v in s["variants"]:
            if v["complete"]:
                continue
            name = f"{v['number']}-variant"
            if v["big_take"]:
                raise ValidationError(f"{name}: matndan olinadigan savollar soni testdagi savollar sonidan ({need}) kam bo'lsin.")
            if v["short_passages"]:
                raise ValidationError(f"{name}: {', '.join(map(str, v['short_passages']))}-matnda savollar yetarli emas "
                                      "(tanlangan sondan kam).")
            raise ValidationError(f"{name}: oddiy savollar kamida {v['needed']} ta bo'lishi kerak, hozir {v['questions']} ta.")
        if "no_students" in s["problems"]:
            raise ValidationError("Sinfda o'quvchi yo'q.")
        if "assign" in s["problems"]:
            raise ValidationError(f"{s['students'] - s['assigned']} ta o'quvchiga variant biriktirilmagan.")
        from .booklets import discard_class_booklets

        with transaction.atomic():
            # Qaytarilgan test qayta yuborildi: shu sinfning eski kitobchalari va natijalari o'chadi
            discarded = discard_class_booklets(task.exam, task.school_class_id)
            task.status, task.finalized_at, task.reopen_note = TestTask.Status.FINALIZED, timezone.now(), ""
            task.save(update_fields=["status", "finalized_at", "reopen_note"])
        audit(request, "task.finalized", task, variants=len(s["variants"]), students=s["students"], **{
            f"discarded_{k}": v for k, v in discarded.items() if v})
        return Response(task_summary(task))


class TaskReopenView(APIView):
    """Yakunlangan testni qayta ochish: o'qituvchi (imtihon kunigacha) yoki administrator (izoh bilan)."""

    def post(self, request, pk):
        task = get_task_for(request.user, pk)
        if not can_reopen(request.user, task):
            if task.status != TestTask.Status.FINALIZED:
                raise ValidationError("Test yakunlanmagan.")
            raise PermissionDenied("Imtihon kuni yetib kelgan, endi o'zgartirib bo'lmaydi.")
        note = (request.data.get("note") or "").strip()[:500]
        if request.user.role == User.Role.ADMIN and not note:
            raise ValidationError({"note": "Qayta ochish sababini yozing."})
        from .booklets import discard_class_booklets

        with transaction.atomic():
            # Test qaytarildi: shu sinfning kitobchalari, titullari va natijalari darhol o'chiriladi
            discarded = discard_class_booklets(task.exam, task.school_class_id)
            task.status, task.finalized_at = TestTask.Status.DRAFT, None
            task.reopen_note = note if request.user.role == User.Role.ADMIN else ""
            task.save(update_fields=["status", "finalized_at", "reopen_note"])
        audit(request, "task.reopened", task, note=note, **{f"discarded_{k}": v for k, v in discarded.items() if v})
        return Response(task_summary(task))


class TaskVariantsView(APIView):
    permission_classes = [IsTeacher]

    @transaction.atomic
    def post(self, request, pk):
        task = editable_task(request.user, pk)
        if task.variants.count() >= 20:
            raise ValidationError("Ko'pi bilan 20 ta variant.")
        level = request.data.get("level") or ""
        if level not in Variant.Level.values:
            level = ""
        number = (task.variants.aggregate(m=Max("number"))["m"] or 0) + 1
        v = Variant.objects.create(task=task, number=number, level=level)
        copy_from = request.data.get("copy_from")
        if copy_from:
            src = get_object_or_404(Variant, pk=copy_from, task=task)
            new_passage = {}
            for p in src.passages.all():
                new_passage[p.id] = Passage.objects.create(variant=v, order=p.order, title=p.title, text=p.text, take=p.take)
            Question.objects.bulk_create([
                Question(variant=v, passage=new_passage.get(q.passage_id), order=q.order, text=q.text,
                         option_a=q.option_a, option_b=q.option_b, option_c=q.option_c, option_d=q.option_d,
                         correct=q.correct)
                for q in src.questions.all()
            ])
        audit(request, "variant.created", v)
        return Response({"id": v.id, "number": v.number}, status=201)


class VariantDetailView(APIView):
    def get(self, request, pk):
        v = get_variant_for(request.user, pk)
        t = v.task
        return Response({
            "id": v.id,
            "number": v.number,
            "level": v.level,
            "can_edit": can_edit_task(request.user, t),
            "task": {"id": t.id, "class_name": t.school_class.name, "subject": t.subject.name,
                     "question_count": t.question_count, "exam_title": t.exam.title},
            "questions": [question_dict(q) for q in v.questions.filter(passage__isnull=True)],
            "passages": [passage_dict(p) for p in v.passages.prefetch_related("questions")],
        })

    def patch(self, request, pk):
        v = editable_variant(request.user, pk)
        level = request.data.get("level", v.level) or ""
        if level not in Variant.Level.values:
            raise ValidationError({"level": "Noto'g'ri qiymat."})
        v.level = level
        v.save(update_fields=["level", "updated_at"])
        return Response({"level": v.level})

    def delete(self, request, pk):
        v = editable_variant(request.user, pk)
        audit(request, "variant.deleted", v, questions=v.questions.count(), students=v.assignments.count())
        v.delete()
        return Response(status=204)


class VariantQuestionsView(APIView):
    permission_classes = [IsTeacher]

    def post(self, request, pk):
        v = editable_variant(request.user, pk)
        passage = None
        if request.data.get("passage"):
            passage = get_object_or_404(Passage, pk=request.data["passage"], variant=v)
            if passage.questions.count() >= 50:
                raise ValidationError("Bitta matnga ko'pi bilan 50 ta savol.")
        elif v.questions.filter(passage__isnull=True).count() >= MAX_POOL:
            raise ValidationError(f"Bitta variantda ko'pi bilan {MAX_POOL} ta oddiy savol.")
        data = clean_question(request.data)
        order = (v.questions.aggregate(m=Max("order"))["m"] or 0) + 1
        q = Question.objects.create(variant=v, passage=passage, order=order, **data)
        v.save(update_fields=["updated_at"])
        return Response(question_dict(q), status=201)


def _clean_passage(data: dict, partial=False) -> dict:
    from .logic import clean_content

    out = {}
    if not partial or "text" in data:
        out["text"] = clean_content(data.get("text"), "text")
        if len(out["text"]) > 20000:
            raise ValidationError({"text": "Matn juda uzun (20 000 belgidan oshmasin)."})
    if not partial or "title" in data:
        out["title"] = " ".join((data.get("title") or "").split())[:200]
    if not partial or "take" in data:
        try:
            take = int(data.get("take") or 5)
        except (TypeError, ValueError):
            take = 0
        if take not in PASSAGE_TAKE_CHOICES:
            raise ValidationError({"take": "3 dan 7 gacha tanlang."})
        out["take"] = take
    return out


class VariantPassagesView(APIView):
    """POST {title, text, take} — variantga matn (Reading) qo'shish."""

    permission_classes = [IsTeacher]

    def post(self, request, pk):
        v = editable_variant(request.user, pk)
        if v.passages.count() >= 20:
            raise ValidationError("Bitta variantda ko'pi bilan 20 ta matn.")
        data = _clean_passage(request.data)
        order = (v.passages.aggregate(m=Max("order"))["m"] or 0) + 1
        p = Passage.objects.create(variant=v, order=order, **data)
        v.save(update_fields=["updated_at"])
        return Response(passage_dict(p, []), status=201)


class PassageDetailView(APIView):
    permission_classes = [IsTeacher]

    def _get(self, request, pk):
        p = get_object_or_404(Passage, pk=pk)
        editable_variant(request.user, p.variant_id)
        return p

    def patch(self, request, pk):
        p = self._get(request, pk)
        for k, val in _clean_passage(request.data, partial=True).items():
            setattr(p, k, val)
        p.save()
        return Response(passage_dict(p))

    def delete(self, request, pk):
        p = self._get(request, pk)
        p.delete()  # savollari ham o'chadi
        return Response(status=204)


class VariantReorderView(APIView):
    permission_classes = [IsTeacher]

    @transaction.atomic
    def post(self, request, pk):
        v = editable_variant(request.user, pk)
        ids = [int(x) for x in request.data.get("ids", [])]
        pid = request.data.get("passage")
        qs = {q.id: q for q in (v.questions.filter(passage_id=pid) if pid else v.questions.filter(passage__isnull=True))}
        if set(ids) != set(qs):
            raise ValidationError("Savollar ro'yxati eskirgan. Sahifani yangilang.")
        for i, qid in enumerate(ids, start=1):
            qs[qid].order = i
        Question.objects.bulk_update(qs.values(), ["order"])
        return Response({"ok": True})


class QuestionDetailView(APIView):
    permission_classes = [IsTeacher]

    def _get(self, request, pk):
        q = get_object_or_404(Question, pk=pk)
        editable_variant(request.user, q.variant_id)
        return q

    def patch(self, request, pk):
        q = self._get(request, pk)
        merged = {**question_dict(q), **request.data}
        for k, val in clean_question(merged).items():
            setattr(q, k, val)
        q.save()
        return Response(question_dict(q))

    def delete(self, request, pk):
        q = self._get(request, pk)
        q.delete()
        return Response(status=204)


# ---------------------------------------------------------------- rasmlar
IMAGE_SIGNATURES = (
    (b"\x89PNG\r\n\x1a\n", "png", "image/png"),
    (b"\xff\xd8\xff", "jpg", "image/jpeg"),
    (b"GIF87a", "gif", "image/gif"),
    (b"GIF89a", "gif", "image/gif"),
)
MAX_IMAGE_BYTES = 3 * 1024 * 1024


def sniff_image(head: bytes):
    for sig, ext, ctype in IMAGE_SIGNATURES:
        if head.startswith(sig):
            return ext, ctype
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


class AssetUploadView(APIView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        if request.user.role not in (User.Role.TEACHER, User.Role.ADMIN):
            raise PermissionDenied("Rasm yuklash huquqi yo'q.")
        f = request.FILES.get("file")
        if not f:
            raise ValidationError({"file": "Rasm tanlang."})
        if f.size > MAX_IMAGE_BYTES:
            raise ValidationError({"file": "Rasm hajmi 3 MB dan oshmasin."})
        head = f.read(16)
        f.seek(0)
        kind = sniff_image(head)
        if not kind:
            raise ValidationError({"file": "Faqat PNG, JPG, GIF yoki WEBP rasm yuklash mumkin."})
        from .storage import quota_bytes, usage

        quota = quota_bytes()
        if usage()["total"] + f.size > quota:
            raise ValidationError("Tashkilot xotirasi to'lgan. Platforma egasiga murojaat qiling.")
        ext, ctype = kind
        a = Asset(ext=ext, content_type=ctype, size=f.size, uploaded_by=request.user)
        a.file.save(f"{a.id}.{ext}", f, save=False)
        a.save()
        return Response({"id": str(a.id), "size": a.size}, status=201)


class AssetFileView(APIView):
    """Rasm faqat shu tashkilotga kirgan foydalanuvchiga beriladi."""

    def get(self, request, pk):
        a = get_object_or_404(Asset, pk=pk)
        resp = FileResponse(a.file.open("rb"), content_type=a.content_type)
        resp["Cache-Control"] = "private, max-age=86400"
        resp["X-Content-Type-Options"] = "nosniff"
        return resp


# ---------------------------------------------------------------- Word dan import
class VariantImportPreviewView(APIView):
    """Word faylni o'qib, savollarni ko'rsatish uchun qaytaradi (bazaga savol yozilmaydi).
    Fayldagi rasmlar darhol saqlanadi — ko'rinishda chiqishi uchun."""

    permission_classes = [IsTeacher]
    parser_classes = [MultiPartParser]

    def post(self, request, pk):
        from django.core.files.base import ContentFile

        from .word_import import DocxError, parse_docx

        editable_variant(request.user, pk)
        f = request.FILES.get("file")
        if not f:
            raise ValidationError({"file": "Word faylni tanlang."})
        if not f.name.lower().endswith(".docx"):
            raise ValidationError({"file": "Faqat .docx fayl qabul qilinadi. Eski .doc faylni Word da «.docx» qilib saqlang."})
        from .storage import quota_bytes, usage

        quota = quota_bytes()
        used = [usage()["total"]]

        def save_image(data: bytes, ext: str, ctype: str) -> str:
            if len(data) > MAX_IMAGE_BYTES:
                raise DocxError("Fayldagi rasmlardan biri 3 MB dan katta. Uni kichraytirib qayta yuklang.")
            if used[0] + len(data) > quota:
                raise DocxError("Tashkilot xotirasi to'lgan. Platforma egasiga murojaat qiling.")
            used[0] += len(data)
            a = Asset(ext=ext, content_type=ctype, size=len(data), uploaded_by=request.user)
            a.file.save(f"{a.id}.{ext}", ContentFile(data), save=False)
            a.save()
            return str(a.id)

        try:
            with transaction.atomic():
                result = parse_docx(f.read(), save_image)
        except DocxError as e:
            raise ValidationError(str(e))
        audit(request, "variant.import_preview", None, variant=pk, questions=len(result["questions"]))
        return Response(result)


class VariantImportCommitView(APIView):
    """Tekshirilgan va tuzatilgan savollarni bir yo'la qo'shadi. Bitta xato bo'lsa ham hech biri qo'shilmaydi."""

    permission_classes = [IsTeacher]

    @transaction.atomic
    def post(self, request, pk):
        v = editable_variant(request.user, pk)
        items = request.data.get("questions")
        if not isinstance(items, list) or not items:
            raise ValidationError("Qo'shiladigan savol yo'q.")
        existing = v.questions.filter(passage__isnull=True).count()
        if existing + len(items) > MAX_POOL:
            raise ValidationError(f"Bitta variantda ko'pi bilan {MAX_POOL} ta oddiy savol. Hozir {existing} ta bor.")
        cleaned, errors = [], {}
        for i, item in enumerate(items):
            try:
                cleaned.append(clean_question(item if isinstance(item, dict) else {}))
            except ValidationError as e:
                detail = e.detail if isinstance(e.detail, dict) else {"text": e.detail}
                errors[str(i)] = {k: str(val[0] if isinstance(val, list) else val) for k, val in detail.items()}
        if errors:
            raise ValidationError({"questions": [f"{len(errors)} ta savolda xato bor. Avval ularni tuzating."], "items": errors})
        start = (v.questions.aggregate(m=Max("order"))["m"] or 0) + 1
        Question.objects.bulk_create([Question(variant=v, order=start + i, **d) for i, d in enumerate(cleaned)])
        v.save(update_fields=["updated_at"])
        audit(request, "variant.imported", v, questions=len(cleaned))
        return Response({"added": len(cleaned), "total": existing + len(cleaned)}, status=201)


# ---------------------------------------------------------------- chop etish
class ExamBookletsView(APIView):
    """Sinf uchun shaxsiy kitobchalarni yaratish (savol va javoblar aralashtiriladi)."""

    permission_classes = [SchoolDataPermission]

    def post(self, request, pk):
        from .booklets import BookletError, class_print_state, generate_for_class

        exam = get_object_or_404(Exam, pk=pk)
        if exam.is_archived:
            raise ValidationError("Imtihon arxivlangan.")
        try:
            class_id = int(request.data.get("class_id"))
        except (TypeError, ValueError):
            raise ValidationError({"class_id": "Sinfni tanlang."})
        try:
            result = generate_for_class(exam, class_id, request.user, force=bool(request.data.get("force")))
        except BookletError as e:
            raise ValidationError(str(e))
        audit(request, "booklets.generated", exam, class_id=class_id, **result)
        return Response({**result, "state": class_print_state(exam, class_id)})


class ExamPrintView(APIView):
    """Kitobcha va titullarni chop etish uchun ma'lumot (to'g'ri javoblarsiz)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .booklets import print_data

        exam = get_object_or_404(Exam, pk=pk)
        try:
            class_id = int(request.query_params.get("class"))
        except (TypeError, ValueError):
            raise ValidationError("Sinfni tanlang.")
        c = get_object_or_404(SchoolClass, pk=class_id)
        booklets = print_data(exam, class_id)
        audit(request, "booklets.printed", exam, class_id=class_id, count=len(booklets))
        org = request.tenant
        from django_tenants.utils import schema_context

        from apps.organizations.models import PlatformSettings

        with schema_context("public"):  # natija boti — kitobcha muqovasidagi QR uchun
            bot = PlatformSettings.load().bot_username
        return Response({
            "organization": org.name,
            "logo": f"/api/org-logo?v={org.logo_version}" if org.logo else None,
            "color_primary": org.color_primary,
            "color_secondary": org.color_secondary,
            "exam": {"id": exam.id, "title": exam.title, "exam_date": exam.exam_date},
            "class_name": c.name,
            "bot_username": bot,
            "booklets": booklets,
        })


class BookletKeyView(APIView):
    """Kitobcha raqami bo'yicha javoblar kaliti (skaner va natijalar uchun)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, number):
        from .models import Booklet

        b = get_object_or_404(Booklet.objects.select_related("student"), number=number)
        return Response({"number": b.number, "student": b.student.full_name, "exam_id": b.exam_id,
                         "key": "".join(b.answer_key())})


class ExamSeatingView(APIView):
    """Xonalarga joylashtirish: GET — joriy holat va reja, POST — sinf ↔ xona biriktirishlari bo'yicha qaytadan joylashtirish."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .seating import seating_dict

        return Response(seating_dict(get_object_or_404(Exam, pk=pk)))

    def post(self, request, pk):
        from .seating import SeatingError, generate, plan_from_links, seating_dict

        exam = get_object_or_404(Exam, pk=pk)
        if exam.is_archived:
            raise ValidationError("Imtihon arxivlangan.")
        try:
            if "plan" in request.data:
                plan = [{"room": int(p["room"]), "classes": [int(c) for c in p.get("classes", [])]}
                        for p in request.data["plan"]]
            else:
                plan = None
        except (TypeError, ValueError, KeyError, AttributeError):
            raise ValidationError("Xonalarni tanlang.")
        try:
            # Odatda reja sinf ↔ xona doimiy biriktirishlaridan olinadi
            result = generate(exam, plan if plan is not None else plan_from_links(exam))
        except SeatingError as e:
            raise ValidationError(str(e))
        audit(request, "exam.seated", exam, **result)
        return Response({**result, **seating_dict(exam)})


class ExamKeysView(APIView):
    """Sinf kitobchalarining javoblar kalitlari (natija varaqasi namunasi va tekshiruv uchun)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .models import Booklet

        exam = get_object_or_404(Exam, pk=pk)
        try:
            class_id = int(request.query_params.get("class"))
        except (TypeError, ValueError):
            raise ValidationError("Sinfni tanlang.")
        return Response({b.number: "".join(b.answer_key()) for b in Booklet.objects.filter(exam=exam, school_class_id=class_id)})


# ---------------------------------------------------------------- Skanerlash va natijalar
class AlreadyScanned(ValidationError):
    status_code = 409
    default_code = "already_scanned"


class ScanView(APIView):
    """POST image — titul rasmini o'qib, natijani saqlaydi. Har bir titul faqat bir marta skanerlanadi."""

    permission_classes = [SchoolDataPermission]
    parser_classes = [MultiPartParser]

    def post(self, request):
        from .results import ScanError, result_detail, scan

        f = request.FILES.get("image")
        if not f:
            raise ValidationError("Titul rasmini yuboring.")
        if f.size > 15 * 1024 * 1024:
            raise ValidationError("Rasm hajmi 15 MB dan oshmasin.")
        device = scanner_device(request)
        try:
            r = scan(f.read(), request.user)
        except ScanError as e:
            if e.result is not None:
                exc = AlreadyScanned({"detail": str(e), "code": "already_scanned", "result": e.result.id})
                raise exc
            raise ValidationError(str(e))
        audit(request, "result.scanned", r.exam, number=r.booklet.number, score=str(r.score))
        ScannerDevice.objects.filter(pk=device.pk).update(scans=F("scans") + 1, last_seen=timezone.now())
        return Response(result_detail(r), status=201)


class DeviceLimit(ValidationError):
    status_code = 403
    default_code = "device_limit"


def device_name(ua: str) -> str:
    """Brauzer satridan qisqa nom: «iPhone · Safari», «Android (SM-A525F) · Chrome», «Mac · Chrome»."""
    import re as _re

    ua = ua or ""
    if "iPhone" in ua:
        os_ = "iPhone"
    elif "iPad" in ua:
        os_ = "iPad"
    elif "Android" in ua:
        m = _re.search(r"Android [\d.]+; ([^;)]+)", ua)
        os_ = f"Android ({m.group(1).strip()})" if m and m.group(1).strip() not in ("K", "wv") else "Android"
    elif "Mac OS" in ua:
        os_ = "Mac"
    elif "Windows" in ua:
        os_ = "Windows"
    elif "Linux" in ua:
        os_ = "Linux"
    else:
        os_ = "Qurilma"
    br = ("Edge" if "Edg/" in ua else "Opera" if "OPR/" in ua else "Yandex" if "YaBrowser" in ua
          else "Chrome" if "Chrome/" in ua or "CriOS" in ua else "Firefox" if "Firefox" in ua
          else "Safari" if "Safari" in ua else "")
    return f"{os_} · {br}" if br else os_


def scanner_device(request) -> "ScannerDevice":
    """Skaner qurilmasini aniqlaydi yoki ro'yxatga oladi. Tashkilot chegarasi (max_devices) to'lsa — rad etiladi."""
    import re as _re

    key = (request.headers.get("X-Scanner-Device") or "").strip()
    if not _re.fullmatch(r"[A-Za-z0-9-]{16,64}", key):
        raise ValidationError("Skaner qurilmasi aniqlanmadi. Sahifani yangilang.")
    d = ScannerDevice.objects.filter(key=key).first()
    if d:
        return d
    limit = getattr(request.tenant, "max_devices", 0) or 0
    if ScannerDevice.objects.count() >= limit:
        raise DeviceLimit({"detail": f"Skaner qurilmalari chegarasi to'lgan ({limit} ta). Admin «Xotira va qurilmalar» "
                                     "bo'limida eski qurilmani o'chirsin yoki platforma egasidan chegarani oshirishni so'rang.",
                           "code": "device_limit"})
    d = ScannerDevice.objects.create(key=key, name=device_name(request.headers.get("User-Agent", "")), user=request.user)
    audit(request, "scanner.device_added", None, device=d.name)
    return d


class ScannerDevicesView(APIView):
    """Skaner qurilmalari ro'yxati (admin va direktor ko'radi)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request):
        key = (request.headers.get("X-Scanner-Device") or "").strip()
        return Response({
            "limit": request.tenant.max_devices,
            "devices": [{"id": d.id, "name": d.name, "user": d.user.full_name if d.user else None, "scans": d.scans,
                         "created_at": d.created_at, "last_seen": d.last_seen, "current": d.key == key}
                        for d in ScannerDevice.objects.select_related("user")],
        })


class ScannerDeviceDetailView(APIView):
    permission_classes = [SchoolDataPermission]

    def delete(self, request, pk):
        d = get_object_or_404(ScannerDevice, pk=pk)
        audit(request, "scanner.device_removed", None, device=d.name)
        d.delete()
        return Response(status=204)


# ---------------------------------------------------------------- xotira
class StorageView(APIView):
    """Xotira: umumiy hisob va imtihonlar bo'yicha titul rasmlari hajmi."""

    permission_classes = [SchoolDataPermission]

    def get(self, request):
        from .storage import exams_usage, usage

        return Response({"usage": usage(), "exams": exams_usage()})


class ExamArchiveView(APIView):
    """ZIP: natijalar jadvali + titul rasmlari (sinflar bo'yicha). ?images=0 — faqat jadval."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from django.http import HttpResponse

        from .storage import archive_zip

        exam = get_object_or_404(Exam, pk=pk)
        data = archive_zip(exam, with_images=request.query_params.get("images", "1") != "0")
        audit(request, "exam.archive_downloaded", exam, bytes=len(data))
        resp = HttpResponse(data, content_type="application/zip")
        resp["Content-Disposition"] = f'attachment; filename="arxiv-{exam.id}.zip"'
        return resp


class ExamPurgeImagesView(APIView):
    """POST {confirm: true} — imtihon titul rasmlarini o'chirish (natijalar jadvali qoladi)."""

    permission_classes = [SchoolDataPermission]

    def post(self, request, pk):
        from .storage import purge_exam_images

        exam = get_object_or_404(Exam, pk=pk)
        if not request.data.get("confirm"):
            raise ValidationError("Tasdiqlang: rasmlar butunlay o'chiriladi.")
        info = purge_exam_images(exam)
        audit(request, "exam.images_purged", exam, **info)
        return Response(info)


class ExamResultsView(APIView):
    """Imtihon natijalari: har bir kitobcha (o'quvchi) va uning natijasi (skanerlanmagan bo'lsa — null)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .models import Booklet
        from .results import result_summary

        exam = get_object_or_404(Exam, pk=pk)
        rows = []
        for b in (Booklet.objects.filter(exam=exam).select_related("student", "school_class", "result")
                  .order_by("school_class__grade", "school_class__letter", "student__last_name", "student__first_name")):
            r = getattr(b, "result", None)
            rows.append({"number": b.number, "student": {"id": b.student_id, "full_name": b.student.full_name},
                         "class_id": b.school_class_id, "class_name": b.school_class.name, "total": b.question_total(),
                         "result": result_summary(r) if r else None})
        scanned = sum(1 for x in rows if x["result"])
        return Response({"exam": {"id": exam.id, "title": exam.title, "exam_date": exam.exam_date,
                                  "published_at": exam.results_published_at},
                         "rows": rows, "total": len(rows), "scanned": scanned})


class ResultDetailView(APIView):
    """GET — natija tafsilotlari; PATCH {answers: {q: "A"}, adjust: {start: +1}, reason} — tuzatish;
    DELETE {reason} — natijani bekor qilish (titulni qayta skanerlash uchun)."""

    permission_classes = [SchoolDataPermission]

    def _get(self, pk):
        from .models import Result

        return get_object_or_404(Result.objects.select_related("booklet__school_class", "student", "exam", "scanned_by"), pk=pk)

    def get(self, request, pk):
        from .results import result_detail

        return Response(result_detail(self._get(pk)))

    def patch(self, request, pk):
        from .results import edit, result_detail

        r = self._get(pk)
        if r.exam.is_archived:
            raise ValidationError("Imtihon arxivlangan.")
        try:
            edits = edit(r, request.user, answers=request.data.get("answers") or {}, adjust=request.data.get("adjust") or {},
                         reason=request.data.get("reason", ""))
        except (ValueError, TypeError) as e:
            raise ValidationError(str(e) or "Ma'lumot noto'g'ri.")
        if edits:
            audit(request, "result.edited", r.exam, number=r.booklet.number, changes=len(edits),
                  reason=request.data.get("reason", ""), score=str(r.score))
        return Response(result_detail(self._get(pk)))

    def delete(self, request, pk):
        from .results import cancel

        r = self._get(pk)
        if r.exam.is_archived:
            raise ValidationError("Imtihon arxivlangan.")
        exam = r.exam
        try:
            info = cancel(r, request.data.get("reason", ""))
        except ValueError as e:
            raise ValidationError(str(e))
        audit(request, "result.cancelled", exam, **info)
        return Response(status=204)


class ResultImageView(APIView):
    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .models import Result

        r = get_object_or_404(Result, pk=pk)
        if not r.image:
            raise NotFound()
        resp = FileResponse(r.image.open("rb"), content_type="image/jpeg")
        resp["Cache-Control"] = "private, max-age=86400"
        return resp


class ExamAnalyticsView(APIView):
    """Natijalar tahlili: umumiy ko'rsatkichlar, taqsimot, sinflar, fanlar, savollar."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .analytics import analytics

        exam = get_object_or_404(Exam, pk=pk)
        return Response(analytics(exam, _class_param(request)))


class ExamResultsXlsxView(APIView):
    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from django.http import HttpResponse

        from .analytics import results_xlsx

        exam = get_object_or_404(Exam, pk=pk)
        data = results_xlsx(exam, _class_param(request))
        resp = HttpResponse(data, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        resp["Content-Disposition"] = f'attachment; filename="natijalar-{exam.id}.xlsx"'
        audit(request, "results.exported", exam)
        return resp


class ExamResultSheetsView(APIView):
    """Natija varaqalari uchun ma'lumot (haqiqiy javoblar va skanerlangan titul rasmi)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        import base64

        from .models import Result
        from .results import sheet_sections

        exam = get_object_or_404(Exam, pk=pk)
        qs = Result.objects.filter(exam=exam).select_related("booklet")
        cid = _class_param(request)
        if cid:
            qs = qs.filter(booklet__school_class_id=cid)
        number = request.query_params.get("number")
        if number:
            qs = qs.filter(booklet__number=number)
        out = {}
        for r in qs:
            img = None
            if r.image:
                try:
                    with r.image.open("rb") as f:
                        img = "data:image/jpeg;base64," + base64.b64encode(f.read()).decode()
                except OSError:
                    img = None
            out[r.booklet.number] = {"answers": r.answers, "key": r.booklet.answer_key(), "score": str(r.score),
                                     "max_score": str(r.max_score), "correct": r.correct,
                                     "sections": sheet_sections(r), "image": img}
        return Response(out)


def _class_param(request):
    try:
        return int(request.query_params.get("class") or 0) or None
    except ValueError:
        raise ValidationError("Sinf noto'g'ri.")


class ExamPublishView(APIView):
    """POST {publish: true|false} — natijalarni e'lon qilish. E'londan keyin o'quvchilar Telegram botda ko'radi,
    obuna bo'lganlarga bot o'zi yuboradi."""

    permission_classes = [SchoolDataPermission]

    def post(self, request, pk):
        from apps.bot.service import enqueue_results

        from .models import Result

        exam = get_object_or_404(Exam, pk=pk)
        publish = bool(request.data.get("publish", True))
        queued = 0
        if publish:
            if not Result.objects.filter(exam=exam).exists():
                raise ValidationError("Hali birorta titul skanerlanmagan.")
            if not exam.results_published_at:
                exam.results_published_at = timezone.now()
                exam.save(update_fields=["results_published_at"])
            queued = enqueue_results(Result.objects.filter(exam=exam))
        else:
            exam.results_published_at = None
            exam.save(update_fields=["results_published_at"])
        audit(request, "results.published" if publish else "results.unpublished", exam, queued=queued)
        return Response({"published_at": exam.results_published_at, "queued": queued})


class PublicResultView(APIView):
    """Ochiq: Telegram botdagi havola — imzolangan token bo'yicha bitta o'quvchining natija varaqasi.
    Savollar matni berilmaydi (imtihon sirligi)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, token):
        import base64

        from django.db import connection

        from apps.bot.service import read_token

        from .booklets import section_certificates
        from .models import ExamSeat, Result
        from .results import sheet_sections

        data = read_token(token)
        if not data or data.get("o") != connection.tenant.pk:
            raise NotFound("Havola noto'g'ri yoki eskirgan.")
        r = Result.objects.select_related("booklet__school_class", "student", "exam").filter(pk=data.get("r")).first()
        if not r or not r.exam.results_published_at:
            raise NotFound("Natija topilmadi yoki hali e'lon qilinmagan.")
        b, org = r.booklet, connection.tenant
        seat = ExamSeat.objects.select_related("room").filter(exam=r.exam, student=r.student).first()
        img = None
        if r.image:
            try:
                with r.image.open("rb") as f:
                    img = "data:image/jpeg;base64," + base64.b64encode(f.read()).decode()
            except OSError:
                pass
        certs = section_certificates(r.exam, [b])
        sections = [{"subject": s["subject"], "kind": s.get("kind", ""), "variant": s.get("variant_number"),
                     "points": s["points"], "start": s["start"], "certificate": certs.get((b.id, s.get("task"))),
                     "items": [{"n": s["start"] + i, "text": "", "options": []} for i in range(len(s["items"]))]}
                    for s in b.layout["sections"]]
        return Response({
            "print": {
                "organization": org.name,
                "logo": f"/api/org-logo?v={org.logo_version}" if org.logo else None,
                "color_primary": org.color_primary, "color_secondary": org.color_secondary,
                "exam": {"id": r.exam.id, "title": r.exam.title, "exam_date": r.exam.exam_date},
                "class_name": b.school_class.name,
                "booklets": [{
                    "number": b.number, "student": r.student.full_name, "class_name": b.school_class.name,
                    "gender": r.student.gender,
                    "seat": {"room": seat.room.name, "desk": seat.desk, "seat": seat.seat, "place": seat.place_number} if seat else None,
                    "total": sum(len(s["items"]) for s in sections), "sections": sections,
                }],
            },
            "sheet": {"answers": r.answers, "key": b.answer_key(), "score": str(r.score), "max_score": str(r.max_score),
                      "correct": r.correct, "sections": sheet_sections(r), "image": img},
        })


# ---------------------------------------------------------------- O'qituvchi: o'z testlari natijalari (faqat ko'rish)
class MyResultsView(APIView):
    """O'qituvchining natijasi bor testlari ro'yxati."""

    permission_classes = [IsTeacher]

    def get(self, request):
        from .models import Booklet, Result

        out = []
        for t in (TestTask.objects.filter(teacher=request.user, exam__results__isnull=False).distinct()
                  .select_related("exam", "subject", "school_class").order_by("-exam__exam_date", "school_class__grade")):
            results = Result.objects.filter(exam=t.exam, booklet__school_class=t.school_class)
            pcts = []
            for r in results:
                for s in r.sections:
                    if s.get("subject") == t.subject.name and s["total"]:
                        pcts.append(s["correct"] / s["total"] * 100)
            if not pcts:
                continue
            out.append({"task_id": t.id, "subject": t.subject.name, "class_name": t.school_class.name,
                        "exam": {"id": t.exam.id, "title": t.exam.title, "exam_date": t.exam.exam_date},
                        "students": Booklet.objects.filter(exam=t.exam, school_class=t.school_class).count(),
                        "scanned": len(pcts), "avg_percent": round(sum(pcts) / len(pcts), 1)})
        return Response(out)


class MyTaskResultsView(APIView):
    """O'qituvchi o'z testi bo'yicha natijalar va savollar tahlilini ko'radi (o'zgartira olmaydi)."""

    permission_classes = [IsTeacher]

    def get(self, request, pk):
        from .analytics import task_results

        task = get_object_or_404(TestTask.objects.select_related("exam", "subject", "school_class"), pk=pk, teacher=request.user)
        return Response(task_results(task))


# ---------------------------------------------------------------- diplomlar
def _diploma_settings(exam) -> dict:
    from .diplomas import DEFAULT_TEXT, DEFAULT_TITLE, DESIGN_IDS, PALETTE_IDS

    d = exam.diploma or {}
    return {"design": d.get("design") if d.get("design") in DESIGN_IDS else DESIGN_IDS[0],
            "color": d.get("color") if d.get("color") in PALETTE_IDS else PALETTE_IDS[0],
            "title": d.get("title") or DEFAULT_TITLE, "text": d.get("text") or DEFAULT_TEXT}


def _org_logo_bytes(org) -> bytes | None:
    if not getattr(org, "logo", None):
        return None
    try:
        with org.logo.open("rb") as f:
            return f.read()
    except OSError:
        return None


class ExamDiplomaView(APIView):
    """GET — sozlamalar, g'oliblar (sinf va maktab bo'yicha), dizaynlar ro'yxati; PATCH — sozlamalarni saqlash."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .diplomas import DEFAULT_TEXT, DESIGNS, PALETTES, winners

        exam = get_object_or_404(Exam, pk=pk)
        return Response({"settings": _diploma_settings(exam), "default_text": DEFAULT_TEXT,
                         "designs": [{"id": i, "name": n} for i, n, _ in DESIGNS],
                         "palettes": [{"id": p["id"], "name": p["name"], "primary": p["primary"]} for p in PALETTES],
                         "winners": winners(exam)})

    def patch(self, request, pk):
        from .diplomas import DESIGN_IDS, PALETTE_IDS

        exam = get_object_or_404(Exam, pk=pk)
        cur = _diploma_settings(exam)
        data = request.data
        if "design" in data:
            if data["design"] not in DESIGN_IDS:
                raise ValidationError({"design": "Dizayn topilmadi."})
            cur["design"] = data["design"]
        if "color" in data:
            if data["color"] not in PALETTE_IDS:
                raise ValidationError({"color": "Rang topilmadi."})
            cur["color"] = data["color"]
        if "title" in data:
            cur["title"] = " ".join(str(data["title"] or "").split())[:40]
        if "text" in data:
            cur["text"] = " ".join(str(data["text"] or "").split())[:400]
        exam.diploma = cur
        exam.save(update_fields=["diploma"])
        audit(request, "exam.diploma_settings", exam, design=cur["design"], color=cur["color"])
        return Response({"settings": _diploma_settings(exam)})


class ExamDiplomaPreviewView(APIView):
    """Dizaynlar ko'rinishi (SVG) — birinchi g'olib ma'lumoti bilan. ?color=&title=&text=&design= (bitta)."""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from .diplomas import DESIGNS, PLACE_LABEL, fill_text, render_svg, winners

        exam = get_object_or_404(Exam, pk=pk)
        st = _diploma_settings(exam)
        color = request.query_params.get("color") or st["color"]
        title = request.query_params.get("title") or st["title"]
        text = request.query_params.get("text") or st["text"]
        w = winners(exam)
        first = (w["classes"][0]["winners"][0] if w["classes"] and w["classes"][0]["winners"] else
                 {"name": "Aliyev Vali", "class_name": "7-A", "place": 1, "score": 0})
        org = request.tenant
        data = {"org": org.name, "title": title, "place": PLACE_LABEL[first["place"]], "name": first["name"],
                "text": fill_text(text, first, exam, "class"), "date": exam.exam_date.strftime("%d.%m.%Y")}
        logo = f"/api/org-logo?v={org.logo_version}" if org.logo else None
        only = request.query_params.get("design")
        out = [{"id": i, "name": n, "svg": render_svg(i, color, data, logo)} for i, n, _ in DESIGNS if not only or i == only]
        return Response({"designs": out})


class ExamDiplomasPptxView(APIView):
    """PPTX: har bir g'olibga bitta slayd (A4 albom). ?scope=class|school&class=<id>"""

    permission_classes = [SchoolDataPermission]

    def get(self, request, pk):
        from django.http import HttpResponse

        from .diplomas import build_pptx, diploma_items

        exam = get_object_or_404(Exam, pk=pk)
        scope = "school" if request.query_params.get("scope") == "school" else "class"
        st = _diploma_settings(exam)
        items = diploma_items(exam, request.tenant.name, st, scope, _class_param(request))
        if not items:
            raise ValidationError("Diplom uchun natija yo'q (hali skanerlanmagan yoki hamma bali 0).")
        data = build_pptx(st["design"], st["color"], items, _org_logo_bytes(request.tenant))
        audit(request, "exam.diplomas_downloaded", exam, scope=scope, count=len(items))
        resp = HttpResponse(data, content_type="application/vnd.openxmlformats-officedocument.presentationml.presentation")
        name = "maktab" if scope == "school" else "sinflar"
        resp["Content-Disposition"] = f'attachment; filename="diplomlar-{name}-{exam.id}.pptx"'
        return resp
