"""Tayyorlik hisob-kitobi va savol tekshiruvi (views va testlar uchun umumiy)."""
from django.db.models import Count, Q
from rest_framework.exceptions import ValidationError

from apps.school.models import Student

from .models import IMG_RE, OPTION_LETTERS, Asset, Passage, TestTask, Variant, VariantAssignment


def with_pool(variants_qs) -> list:
    """Variantlar: oddiy savollar soni (n_questions) va matnlar (pool_passages: [(id, take, savollar soni)])."""
    variants = list(variants_qs.annotate(n_questions=Count("questions", filter=Q(questions__passage__isnull=True))))
    passages = {}
    for p in (Passage.objects.filter(variant__in=variants).annotate(nq=Count("questions")).order_by("order", "id")):
        passages.setdefault(p.variant_id, []).append((p.id, p.take, p.nq))
    for v in variants:
        v.pool_passages = passages.get(v.id, [])
    return variants


def pool_status(need: int, regular: int, passages: list) -> dict:
    """Variant savollar bazasi yetarlimi.
    Matn bo'lsa, o'quvchiga bittasi tushadi: oddiy savollardan (need - take) ta olinadi, matndan take ta."""
    takes = [take for _, take, _ in passages]
    needed = need - min(takes) if takes else need
    short_passages = [i + 1 for i, (_, take, nq) in enumerate(passages) if nq < take]
    big_take = any(take >= need for take in takes)
    complete = regular >= max(needed, 0) and not short_passages and not big_take
    return {"needed": max(needed, 0), "complete": complete, "short_passages": short_passages, "big_take": big_take}


def task_readiness(task: TestTask, variants: list, students: int, assigned: int) -> dict:
    """Testning tayyorligi.

    Holatlar: not_started (variant yo'q) | in_progress | ready (yakunlashga tayyor) |
    returned (qayta ochilgan, izoh bilan) | finalized (yakunlangan, chop etishga tayyor).
    """
    need = task.question_count
    problems = []
    if not variants:
        problems.append("no_variants")
    elif not all(pool_status(need, v.n_questions, v.pool_passages)["complete"] for v in variants):
        problems.append("questions")
    if students == 0:
        problems.append("no_students")
    elif assigned < students:
        problems.append("assign")

    if task.status == TestTask.Status.FINALIZED:
        status, percent = "finalized", 100
    else:
        def part(v):
            st = pool_status(need, v.n_questions, v.pool_passages)
            return 1.0 if st["complete"] else (min(v.n_questions / st["needed"], 1) * 0.9 if st["needed"] else 0.9)

        q_part = (sum(part(v) for v in variants) / len(variants)) if variants and need else 0
        a_part = assigned / students if students else 0
        percent = min(95, round(q_part * 80 + a_part * 15))
        if not variants:
            status = "not_started"
        elif task.reopen_note:
            status = "returned"
        elif not problems:
            status = "ready"
        else:
            status = "in_progress"
    return {"status": status, "percent": percent, "problems": problems}


def _output(task: TestTask) -> dict:
    from .booklets import class_output

    return class_output(task.exam, task.school_class_id)


def task_summary(task: TestTask, variants=None, students=None, assigned=None, per_variant=None) -> dict:
    if variants is None:
        variants = with_pool(task.variants.all())
    if students is None:
        students = Student.objects.filter(school_class_id=task.school_class_id, is_archived=False).count()
    if assigned is None or per_variant is None:
        rows = (VariantAssignment.objects.filter(task=task, student__is_archived=False)
                .values("variant_id").annotate(n=Count("id")))
        per_variant = {r["variant_id"]: r["n"] for r in rows}
        assigned = sum(per_variant.values())
    ready = task_readiness(task, variants, students, assigned)
    teacher = task.teacher
    return {
        "id": task.id,
        "exam_id": task.exam_id,
        "class_id": task.school_class_id,
        "class_name": task.school_class.name,
        "subject": task.subject.name,
        "kind": task.kind,
        "question_count": task.question_count,
        "points_per_question": str(task.points_per_question),
        "teacher": {"id": teacher.id, "full_name": teacher.full_name} if teacher else None,
        "students": students,
        "assigned": assigned,
        "finalized_at": task.finalized_at,
        "reopen_note": task.reopen_note,
        # Qayta yuborilganda o'chib ketadigan kitobcha va natijalar (ogohlantirish uchun)
        **_output(task),
        **ready,
        "variants": [
            {
                "id": v.id,
                "number": v.number,
                "level": v.level,
                "questions": v.n_questions,
                "students": per_variant.get(v.id, 0),
                **{k: val for k, val in pool_status(task.question_count, v.n_questions, v.pool_passages).items()},
                "passages": [{"id": pid, "take": take, "questions": nq} for pid, take, nq in v.pool_passages],
            }
            for v in variants
        ],
    }


def tasks_with_summary(qs):
    """Ko'p vazifani bir nechta so'rov bilan hisoblaydi."""
    tasks = list(qs.select_related("school_class", "subject", "teacher", "exam"))
    variants = with_pool(Variant.objects.filter(task__in=tasks).order_by("number"))
    by_task = {}
    for v in variants:
        by_task.setdefault(v.task_id, []).append(v)
    class_ids = {t.school_class_id for t in tasks}
    students = dict(Student.objects.filter(school_class_id__in=class_ids, is_archived=False)
                    .values_list("school_class_id").annotate(n=Count("id")))
    per_variant = {}
    for r in (VariantAssignment.objects.filter(task__in=tasks, student__is_archived=False)
              .values("task_id", "variant_id").annotate(n=Count("id"))):
        per_variant.setdefault(r["task_id"], {})[r["variant_id"]] = r["n"]
    out = []
    for t in tasks:
        pv = per_variant.get(t.id, {})
        out.append((t, task_summary(t, by_task.get(t.id, []), students.get(t.school_class_id, 0), sum(pv.values()), pv)))
    return out


def exam_progress(summaries: list[dict]) -> dict:
    total = len(summaries)
    ready = sum(1 for s in summaries if s["status"] == "finalized")
    percent = round(sum(s["percent"] for s in summaries) / total) if total else 0
    return {"tasks_total": total, "tasks_ready": ready, "percent": percent}


def clean_content(value: str, field: str, required=True) -> str:
    value = (value or "").strip()
    if required and not value:
        raise ValidationError({field: "Bu maydon to'ldirilishi shart."})
    if value.count("$") % 2:
        raise ValidationError({field: "Formula yopilmagan: $ belgilari juft bo'lishi kerak."})
    ids = {m.group(1) for m in IMG_RE.finditer(value)}
    if any(not 5 <= int(m.group(2)) <= 100 for m in IMG_RE.finditer(value) if m.group(2)):
        raise ValidationError({field: "Rasm o'lchami noto'g'ri."})
    if ids:
        found = {str(x) for x in Asset.objects.filter(id__in=ids).values_list("id", flat=True)}
        if ids - found:
            raise ValidationError({field: "Rasm topilmadi. Uni qaytadan yuklang."})
    return value


def clean_question(data: dict) -> dict:
    out = {"text": clean_content(data.get("text"), "text")}
    for letter in OPTION_LETTERS:
        key = f"option_{letter.lower()}"
        out[key] = clean_content(data.get(key), key)
    correct = (data.get("correct") or "").upper()
    if correct not in OPTION_LETTERS:
        raise ValidationError({"correct": "To'g'ri javobni belgilang."})
    out["correct"] = correct
    return out
