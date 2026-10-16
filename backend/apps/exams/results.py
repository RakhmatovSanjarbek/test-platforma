"""Titulni skanerlash va natijalar: bir titul — bir marta skanerlanadi, keyin faqat administrator tuzatadi."""
from __future__ import annotations

from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import Booklet, Result, ResultEdit
from .omr import LETTERS, OmrError, read_titul


class ScanError(Exception):
    def __init__(self, message: str, result: Result | None = None):
        super().__init__(message)
        self.result = result


def _fmt_time(dt) -> str:
    return timezone.localtime(dt).strftime("%d.%m.%Y %H:%M")


def scan(data: bytes, user) -> Result:
    """Rasmdan titulni o'qiydi va natijani saqlaydi. Takroriy skanerlash rad etiladi."""
    try:
        omr = read_titul(data)
    except OmrError as e:
        raise ScanError(str(e))
    booklet = (Booklet.objects.select_related("exam", "student", "school_class")
               .filter(number=omr.number).first())
    if booklet is None:
        raise ScanError(f"{omr.number} raqamli kitobcha bu tashkilotda topilmadi.")
    if booklet.exam.is_archived:
        raise ScanError("Bu imtihon arxivlangan.")
    existing = Result.objects.filter(booklet=booklet).select_related("scanned_by").first()
    if existing:
        raise ScanError(_already(existing), existing)

    total = booklet.question_total()
    answers = list(omr.answers[:total])
    # Sertifikatli fan titulda chizib qo'yilgan — u yerdagi har qanday chiziq javob emas (DTM kabi)
    probe = Result(booklet=booklet, exam=booklet.exam, student=booklet.student)
    certified = probe._certificates(booklet.layout["sections"])
    for sec in booklet.layout["sections"]:
        if sec.get("task") in certified:
            for i in range(sec["start"] - 1, min(sec["start"] - 1 + len(sec["items"]), total)):
                answers[i] = ""
    from .storage import make_room

    if omr.image:
        make_room(len(omr.image), keep_exam_id=booklet.exam_id)  # joy tugasa — eng eski imtihon rasmlari o'chadi
    r = Result(booklet=booklet, exam=booklet.exam, student=booklet.student, scanned=answers,
               answers=list(answers), doubtful=[], scanned_by=user, status=Result.Status.OK)
    r.recalc()
    try:
        with transaction.atomic():
            r.save()
            if omr.image:
                r.image_bytes = len(omr.image)
                r.image.save(f"{booklet.number}.jpg", ContentFile(omr.image), save=True)
        if booklet.exam.results_published_at:  # e'londan keyin skanerlangan — obunachilarga yuboriladi
            from apps.bot.service import enqueue_results

            enqueue_results([r])
    except IntegrityError:  # bir vaqtda ikki telefondan skanerlangan
        existing = Result.objects.select_related("scanned_by").get(booklet=booklet)
        raise ScanError(_already(existing), existing)
    return r


def _already(r: Result) -> str:
    who = r.scanned_by.full_name if r.scanned_by else "—"
    return (f"Bu titul allaqachon skanerlangan: {r.student.full_name}, {_fmt_time(r.scanned_at)} ({who}). "
            "Qayta skanerlash uchun avval natijani bekor qiling.")


@transaction.atomic
def edit(r: Result, user, *, answers: dict | None = None, adjust: dict | None = None,
         reason: str = "") -> list[ResultEdit]:
    """Administrator tuzatishlari. Har bir o'zgarish sababi bilan tarixga yoziladi."""
    reason = " ".join((reason or "").split())
    if (answers or adjust) and len(reason) < 3:
        raise ValueError("O'zgartirish sababini yozing.")
    total = len(r.answers)
    starts = {s["start"]: len(s["items"]) for s in r.booklet.layout["sections"]}
    edits = []
    for q, new in (answers or {}).items():
        q = int(q)
        new = (new or "").upper()
        if not (1 <= q <= total) or new not in ("", *LETTERS):
            raise ValueError("Javob noto'g'ri.")
        old = r.answers[q - 1]
        if old != new:
            r.answers[q - 1] = new
            edits.append(ResultEdit(result=r, kind=ResultEdit.Kind.ANSWER, question=q, old=old or "—",
                                    new=new or "—", reason=reason, user=user))
    for start, delta in (adjust or {}).items():
        start = int(start)
        if start not in starts:
            raise ValueError("Fan topilmadi.")
        delta = int(delta)
        if abs(delta) > starts[start]:
            raise ValueError("O'zgartirish fandagi savollar sonidan oshmasin.")
        old = int(r.adjust.get(str(start), 0))
        if old != delta:
            r.adjust[str(start)] = delta
            edits.append(ResultEdit(result=r, kind=ResultEdit.Kind.ADJUST, section=start,
                                    old=f"{old:+d}", new=f"{delta:+d}", reason=reason, user=user))
    if edits:
        r.recalc()
        r.save()
        ResultEdit.objects.bulk_create(edits)
    return edits


def cancel(r: Result, reason: str) -> dict:
    """Natijani bekor qilish: natija, rasm va tuzatishlar tarixi o'chiriladi, titulni qayta skanerlash mumkin.
    Qaytaradi — audit uchun qisqa ma'lumot."""
    reason = " ".join((reason or "").split())
    if len(reason) < 3:
        raise ValueError("Bekor qilish sababini yozing.")
    info = {"number": r.booklet.number, "student": r.student.full_name, "score": str(r.score),
            "max_score": str(r.max_score), "reason": reason}
    delete_result(r)
    return info


def delete_result(r: Result):
    """Natijani butunlay o'chirish: rasm, tuzatishlar tarixi va yuborilmagan bot xabarlari bilan."""
    from django.db import connection

    from apps.bot.models import BotOutbox

    BotOutbox.objects.filter(organization_id=connection.tenant.id, result_id=r.id, sent_at__isnull=True).delete()
    image = r.image.name if r.image else None
    storage = r.image.storage if r.image else None
    with transaction.atomic():
        r.delete()
    if image:
        try:
            storage.delete(image)
        except OSError:
            pass


def sheet_sections(r: Result) -> list[dict]:
    """Natija varaqasi uchun fanlar: qo'lda qo'shilgan/ayirilgan to'g'ri javoblar sababi bilan."""
    reasons = {}
    for e in r.edits.filter(kind=ResultEdit.Kind.ADJUST).order_by("created_at"):
        reasons[e.section] = e.reason
    return [{**s, "adjust_reason": reasons.get(s["start"], "")} if s.get("adjust") else s for s in r.sections]


def result_summary(r: Result) -> dict:
    return {"id": r.id, "score": str(r.score), "max_score": str(r.max_score), "correct": r.correct,
            "status": r.status, "sections": r.sections, "scanned_at": r.scanned_at,
            "edited": r.adjust != {} or r.answers != r.scanned, "bonus": str(r.bonus)}


def result_detail(r: Result) -> dict:
    b = r.booklet
    key = b.answer_key()
    return {
        **result_summary(r),
        "number": b.number,
        "student": {"id": r.student_id, "full_name": r.student.full_name, "class_name": b.school_class.name,
                    "class_id": b.school_class_id},
        "exam": {"id": r.exam_id, "title": r.exam.title, "exam_date": r.exam.exam_date},
        "answers": r.answers,
        "scanned": r.scanned,
        "key": key,
        "adjust": r.adjust,
        "image": f"/api/results/{r.id}/image" if r.image else None,
        "scanned_by": r.scanned_by.full_name if r.scanned_by else None,
        "edits": [
            {"id": e.id, "kind": e.kind, "question": e.question, "section": e.section, "old": e.old, "new": e.new,
             "reason": e.reason, "user": e.user.full_name if e.user else None, "created_at": e.created_at}
            for e in r.edits.select_related("user")
        ],
    }
