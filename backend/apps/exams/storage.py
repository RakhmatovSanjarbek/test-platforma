"""Tashkilot xotirasi: hisob, imtihon rasmlarini arxivlash/o'chirish va joy tugaganda avtomatik tozalash.

Eng ko'p joyni skanerlangan titul rasmlari egallaydi. Kitobcha va titullar fayl sifatida saqlanmaydi
(har safar ma'lumotdan chiziladi). Rasmlar o'chirilganda natijalar jadvali (ball, javoblar) saqlanadi."""
from __future__ import annotations

import io
import logging
import zipfile

from django.db import connection
from django.db.models import Count, Q, Sum
from django.utils import timezone

from .models import Asset, Exam, Result

log = logging.getLogger(__name__)
WARN_RATIO = 0.8


def db_bytes() -> int:
    """Shu tashkilot sxemasidagi jadvallar hajmi."""
    with connection.cursor() as c:
        c.execute("""SELECT COALESCE(SUM(pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(tablename))), 0)
                     FROM pg_tables WHERE schemaname = %s""", [connection.schema_name])
        return int(c.fetchone()[0])


def quota_bytes() -> int:
    return int(getattr(connection.tenant, "storage_quota_mb", 5120)) * 1024 * 1024


def usage() -> dict:
    scans = Result.objects.aggregate(s=Sum("image_bytes"))["s"] or 0
    assets = Asset.used_bytes()
    db = db_bytes()
    total = scans + assets + db
    quota = quota_bytes()
    return {"quota": quota, "scans": scans, "assets": assets, "database": db, "total": total,
            "percent": round(total / quota * 100, 1) if quota else 0,
            "warning": bool(quota) and total >= quota * WARN_RATIO}


def exams_usage() -> list[dict]:
    rows = (Exam.objects.annotate(n_results=Count("results"),
                                  n_images=Count("results", filter=~Q(results__image="")),
                                  image_bytes=Sum("results__image_bytes"))
            .order_by("exam_date", "id"))
    return [{"id": e.id, "title": e.title, "exam_date": e.exam_date, "results": e.n_results, "images": e.n_images,
             "bytes": e.image_bytes or 0, "purged_at": e.images_purged_at, "is_archived": e.is_archived}
            for e in rows]


def purge_exam_images(exam: Exam) -> dict:
    """Imtihon titul rasmlarini o'chiradi (natijalar qoladi)."""
    freed = n = 0
    for r in Result.objects.filter(exam=exam).exclude(image=""):
        name, storage = r.image.name, r.image.storage
        freed += r.image_bytes
        n += 1
        Result.objects.filter(pk=r.pk).update(image="", image_bytes=0)
        try:
            storage.delete(name)
        except OSError:
            pass
    exam.images_purged_at = timezone.now()
    exam.save(update_fields=["images_purged_at"])
    return {"images": n, "freed": freed}


def make_room(need: int, keep_exam_id: int | None = None) -> list[dict]:
    """Yangi rasm sig'masa — eng eski imtihonlarning rasmlarini o'chiradi (joriy imtihondan tashqari).
    Skanerlash hech qachon to'xtamaydi: o'chiradigan narsa qolmasa ham rasm saqlanadi."""
    quota = quota_bytes()
    if not quota:
        return []
    u = usage()
    if u["total"] + need <= quota:
        return []
    done = []
    for e in (Exam.objects.filter(results__image_bytes__gt=0).exclude(pk=keep_exam_id).distinct()
              .order_by("exam_date", "id")):
        info = purge_exam_images(e)
        done.append({"exam": e.title, **info})
        log.warning("Xotira to'ldi: %s imtihonining %s ta rasmi avtomatik o'chirildi", e.title, info["images"])
        from apps.audit.models import AuditLog

        AuditLog.objects.create(action="storage.auto_purged", user_label="Tizim", object_type="exam",
                                object_id=str(e.id), object_label=e.title, details=info)
        u = usage()
        if u["total"] + need <= quota * 0.9:
            break
    return done


def archive_zip(exam: Exam, with_images: bool = True) -> bytes:
    """ZIP: natijalar jadvali (Excel) va titul rasmlari (sinflar bo'yicha papkalarda)."""
    from .analytics import results_xlsx

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("natijalar.xlsx", results_xlsx(exam))
        if with_images:
            for r in (Result.objects.filter(exam=exam).exclude(image="")
                      .select_related("booklet__school_class", "student")):
                safe = "".join(ch for ch in r.student.full_name if ch.isalnum() or ch in " -_'").strip()
                try:
                    with r.image.open("rb") as f:
                        z.writestr(f"titullar/{r.booklet.school_class.name}/{r.booklet.number} {safe}.jpg", f.read(),
                                   compress_type=zipfile.ZIP_STORED)
                except OSError:
                    continue
    return buf.getvalue()
