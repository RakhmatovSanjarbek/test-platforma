"""Kitobchalarni yaratish: har bir o'quvchiga savollar va javoblar aralashtiriladi."""
import hashlib
import secrets

from django.db import transaction

from apps.school.models import Student

from .models import OPTION_LETTERS, Booklet, Exam, Passage, Question, TestTask, VariantAssignment

_rng = secrets.SystemRandom()


def luhn_digit(digits: str) -> str:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2 == 0:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return str((10 - total % 10) % 10)


def is_valid_number(number: str) -> bool:
    return len(number) == 7 and number.isdigit() and luhn_digit(number[:6]) == number[6]


def new_number() -> str:
    """7 xonali tasodifiy raqam: 6 ta raqam + nazorat raqami (skaner xatoni sezishi uchun).
    Raqam barcha tashkilotlar bo'yicha yagona: Telegram bot raqamdan tashkilotni topadi."""
    from django.db import IntegrityError, connection, transaction

    from apps.bot.models import BookletIndex

    while True:
        base = str(_rng.randint(100000, 999999))
        number = base + luhn_digit(base)
        if Booklet.objects.filter(number=number).exists():
            continue
        try:
            with transaction.atomic():
                BookletIndex.objects.create(number=number, organization_id=connection.tenant.pk)
            return number
        except IntegrityError:
            continue


def release_number(number: str):
    from apps.bot.models import BookletIndex

    BookletIndex.objects.filter(number=number).delete()


def class_tasks(exam: Exam, class_id: int):
    return list(exam.tasks.filter(school_class_id=class_id).select_related("subject")
                .prefetch_related("variants").order_by("order", "id"))


def class_print_state(exam: Exam, class_id: int) -> dict:
    """Sinf bo'yicha chop etish holati."""
    tasks = class_tasks(exam, class_id)
    students = list(Student.objects.filter(school_class_id=class_id, is_archived=False).values_list("id", flat=True))
    finalized = sum(1 for t in tasks if t.status == TestTask.Status.FINALIZED)
    booklets = {b.student_id: b.stamp for b in Booklet.objects.filter(exam=exam, school_class_id=class_id)}
    ready = bool(tasks) and finalized == len(tasks) and bool(students)
    stale = 0
    missing = 0
    if ready:
        stamps = _stamps(tasks, students)
        for sid in students:
            if sid not in booklets:
                missing += 1
            elif booklets[sid] != stamps.get(sid):
                stale += 1
    return {
        "class_id": class_id,
        "tasks": len(tasks),
        "finalized": finalized,
        "students": len(students),
        "booklets": sum(1 for sid in students if sid in booklets),
        "ready": ready,
        "missing": missing if ready else len(students),
        "stale": stale,
    }


def _stamps(tasks, student_ids) -> dict:
    """Har bir o'quvchi uchun "manba izi": testlar yakunlangan vaqti + biriktirilgan variantlar.
    O'qituvchi testni qayta ochib o'zgartirsa, iz o'zgaradi va kitobcha eskirgan hisoblanadi."""
    assigned = {}
    for a in VariantAssignment.objects.filter(task__in=tasks, student_id__in=student_ids):
        assigned[(a.task_id, a.student_id)] = a.variant_id
    out = {}
    base = "|".join(f"{t.id}:{t.finalized_at.isoformat() if t.finalized_at else ''}" for t in tasks)
    for sid in student_ids:
        parts = base + "|" + ",".join(str(assigned.get((t.id, sid), "")) for t in tasks)
        out[sid] = hashlib.sha256(parts.encode()).hexdigest()
    return out


def class_output(exam: Exam, class_id: int) -> dict:
    """Sinf bo'yicha mavjud kitobchalar va skanerlangan natijalar soni."""
    from .models import Result

    return {"booklets": Booklet.objects.filter(exam=exam, school_class_id=class_id).count(),
            "results": Result.objects.filter(exam=exam, booklet__school_class_id=class_id).count()}


def discard_class_booklets(exam: Exam, class_id: int) -> dict:
    """Test qaytarilib, o'qituvchi qayta yuborganda: shu sinfning eski kitobchalari va natijalari o'chiriladi
    (yangi kitobchalar yangi raqam bilan yaratiladi, eski titullar endi skanerlanmaydi)."""
    from .models import Result
    from .results import delete_result

    results = list(Result.objects.filter(exam=exam, booklet__school_class_id=class_id))
    for r in results:
        delete_result(r)
    booklets = Booklet.objects.filter(exam=exam, school_class_id=class_id)
    n = 0
    for number in list(booklets.values_list("number", flat=True)):
        release_number(number)
        n += 1
    booklets.delete()
    return {"booklets": n, "results": len(results)}


class BookletError(Exception):
    pass


@transaction.atomic
def generate_for_class(exam: Exam, class_id: int, user, force=False) -> dict:
    tasks = class_tasks(exam, class_id)
    if not tasks:
        raise BookletError("Bu sinf imtihonda yo'q.")
    not_done = [t.subject.name for t in tasks if t.status != TestTask.Status.FINALIZED]
    if not_done:
        raise BookletError(f"Hali yakunlanmagan testlar: {', '.join(not_done)}.")
    students = list(Student.objects.filter(school_class_id=class_id, is_archived=False))
    if not students:
        raise BookletError("Sinfda o'quvchi yo'q.")
    sids = [s.id for s in students]
    assigned = {(a.task_id, a.student_id): a.variant_id
                for a in VariantAssignment.objects.filter(task__in=tasks, student_id__in=sids)}
    missing = [s.full_name for s in students for t in tasks if (t.id, s.id) not in assigned]
    if missing:
        raise BookletError(f"Variant biriktirilmagan o'quvchilar bor: {', '.join(sorted(set(missing))[:5])}.")

    # Savollar bazasi: oddiy savollar va matnlar (har bir matn — o'z savollari bilan)
    used = set(assigned.values())
    regular, passages = {}, {}
    for q in Question.objects.filter(variant_id__in=used).only("id", "variant_id", "passage_id").order_by("order", "id"):
        if q.passage_id:
            passages.setdefault(q.variant_id, {}).setdefault(q.passage_id, [None, []])[1].append(q.id)
        else:
            regular.setdefault(q.variant_id, []).append(q.id)
    for p in Passage.objects.filter(variant_id__in=used):
        passages.setdefault(p.variant_id, {}).setdefault(p.id, [None, []])[0] = p.take
    from .logic import pool_status

    for t in tasks:
        for v in t.variants.all():
            if v.id not in used:
                continue
            ps = [(pid, take, len(ids)) for pid, (take, ids) in passages.get(v.id, {}).items()]
            if not pool_status(t.question_count, len(regular.get(v.id, [])), ps)["complete"]:
                raise BookletError(f"{t.subject.name}, {v.number}-variant: savollar yetarli emas. "
                                   "Testni o'qituvchiga qaytarib, to'ldirtiring.")

    def pick(task, vid):
        """O'quvchi uchun savollar: matn bo'lsa — bittasi tasodifiy (uning savollaridan `take` tasi, oxirida),
        qolgan joyga oddiy savollardan tasodifiy. Har bir guruh ichida tartib aralashtiriladi."""
        need = task.question_count
        out, tail, pid = [], [], None
        vp = passages.get(vid, {})
        if vp:
            pid = _rng.choice(list(vp))
            take, ids = vp[pid]
            tail = _rng.sample(ids, take)
        out = _rng.sample(regular.get(vid, []), need - len(tail))
        return [(q, None) for q in out] + [(q, pid) for q in tail], pid

    stamps = _stamps(tasks, sids)
    existing = {b.student_id: b for b in Booklet.objects.filter(exam=exam, school_class_id=class_id)}
    scanned = set(Booklet.objects.filter(exam=exam, school_class_id=class_id, result__isnull=False).values_list("student_id", flat=True))
    created = updated = kept = 0
    for s in students:
        old = existing.get(s.id)
        # Skanerlangan kitobcha o'zgarmaydi: natija aynan shu tartib bo'yicha hisoblangan
        if old and (s.id in scanned or (old.stamp == stamps[s.id] and not force)):
            kept += 1
            continue
        sections, start = [], 1
        for t in tasks:
            vid = assigned[(t.id, s.id)]
            chosen, pid = pick(t, vid)  # tanlash va aralashtirish (matn savollari o'z guruhida, oxirida)
            items = []
            for qid, qp in chosen:
                perm = list(OPTION_LETTERS)
                _rng.shuffle(perm)  # javoblar tartibi
                items.append({"q": qid, "perm": "".join(perm), **({"p": qp} if qp else {})})
            sections.append({
                "task": t.id, "subject": t.subject.name, "kind": t.kind, "variant": vid, "passage": pid,
                "variant_number": next(v.number for v in t.variants.all() if v.id == vid),
                "points": str(t.points_per_question), "start": start, "items": items,
            })
            start += len(items)
        if old:
            # Mazmuni o'zgargan kitobcha yangi raqam oladi — eski chop etilgan nusxa bilan adashmasin
            release_number(old.number)
            old.layout, old.stamp, old.number, old.created_by = {"sections": sections}, stamps[s.id], new_number(), user
            old.save()
            updated += 1
        else:
            Booklet.objects.create(exam=exam, student=s, school_class_id=class_id, number=new_number(),
                                   layout={"sections": sections}, stamp=stamps[s.id], created_by=user)
            created += 1
    # Sinfdan chiqib ketgan (arxivlangan) o'quvchilarning kitobchalari o'chiriladi
    # (skanerlangan, natijasi bor kitobchalar saqlanadi)
    gone = Booklet.objects.filter(exam=exam, school_class_id=class_id, result__isnull=True).exclude(student_id__in=sids)
    for n in gone.values_list("number", flat=True):
        release_number(n)
    gone.delete()
    return {"created": created, "updated": updated, "kept": kept}


def section_certificates(exam: Exam, booklets) -> dict:
    """{(kitobcha id, test id): {"label", "percent"}} — titulda shu fan bo'limi chizib qo'yiladi (DTM kabi)."""
    from apps.school.models import Certificate

    from .models import TestTask

    task_ids = {s.get("task") for b in booklets for s in b.layout["sections"] if s.get("task")}
    subject_of = dict(TestTask.objects.filter(id__in=task_ids).values_list("id", "subject_id"))
    best = {}
    for c in Certificate.objects.filter(student_id__in=[b.student_id for b in booklets],
                                        subject_id__in=set(subject_of.values())):
        k = (c.student_id, c.subject_id)
        if c.valid_on(exam.exam_date) and (k not in best or c.percent > best[k].percent):
            best[k] = c
    out = {}
    for b in booklets:
        for s in b.layout["sections"]:
            c = best.get((b.student_id, subject_of.get(s.get("task"))))
            if c:
                out[(b.id, s.get("task"))] = {"label": c.label, "percent": float(c.percent)}
    return out


def print_data(exam: Exam, class_id: int) -> list[dict]:
    """Chop etish uchun: har bir o'quvchining kitobchasi (to'g'ri javoblarsiz)."""
    booklets = list(Booklet.objects.filter(exam=exam, school_class_id=class_id).select_related("student", "school_class"))
    from .models import ExamSeat

    seats = {x.student_id: x for x in ExamSeat.objects.filter(exam=exam, student_id__in=[b.student_id for b in booklets])
             .select_related("room")}
    ids = {it["q"] for b in booklets for s in b.layout["sections"] for it in s["items"]}
    qs = {q.id: q for q in Question.objects.filter(id__in=ids)}
    pids = {s.get("passage") for b in booklets for s in b.layout["sections"] if s.get("passage")}
    ptexts = {p.id: {"title": p.title, "text": p.text} for p in Passage.objects.filter(id__in=pids)}
    certs = section_certificates(exam, booklets)
    out = []
    for b in booklets:
        sections = []
        for s in b.layout["sections"]:
            items = []
            for i, it in enumerate(s["items"]):
                q = qs[it["q"]]
                opts = {"A": q.option_a, "B": q.option_b, "C": q.option_c, "D": q.option_d}
                item = {"n": s["start"] + i, "text": q.text, "options": [opts[ch] for ch in it["perm"]]}
                if it.get("p") and (i == 0 or s["items"][i - 1].get("p") != it["p"]):
                    p = ptexts.get(it["p"])
                    if p:  # matn — unga tegishli savollardan oldin
                        item["passage"] = {**p, "from": s["start"] + i, "to": s["start"] + len(s["items"]) - 1}
                items.append(item)
            sections.append({"subject": s["subject"], "kind": s.get("kind", ""), "variant": s["variant_number"],
                             "points": s["points"], "start": s["start"], "items": items,
                             "certificate": certs.get((b.id, s.get("task")))})
        out.append({
            "number": b.number,
            "student": b.student.full_name,
            "class_name": b.school_class.name,
            "gender": b.student.gender,
            "seat": ({"room": seats[b.student_id].room.name, "desk": seats[b.student_id].desk,
                      "seat": seats[b.student_id].seat, "place": seats[b.student_id].place_number}
                     if b.student_id in seats else None),
            "total": sum(len(s["items"]) for s in sections),
            "sections": sections,
        })
    return out
