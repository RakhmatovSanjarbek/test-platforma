"""Imtihon natijalari tahlili va Excel hisobot."""
from __future__ import annotations

import io
import statistics
from collections import defaultdict
from decimal import Decimal

from .models import Booklet, Exam, Question, Result

LETTERS = "ABCD"


def _results(exam: Exam, class_id: int | None):
    qs = Result.objects.filter(exam=exam).select_related("booklet__school_class", "student")
    if class_id:
        qs = qs.filter(booklet__school_class_id=class_id)
    return list(qs)


def analytics(exam: Exam, class_id: int | None = None) -> dict:
    results = _results(exam, class_id)
    booklets = Booklet.objects.filter(exam=exam)
    if class_id:
        booklets = booklets.filter(school_class_id=class_id)
    total = booklets.count()

    pcts = [float(r.score / r.max_score * 100) if r.max_score else 0.0 for r in results]
    scores = [float(r.score) for r in results]
    summary = {
        "total": total,
        "scanned": len(results),
        "avg_score": round(statistics.mean(scores), 2) if scores else 0,
        "median_score": round(statistics.median(scores), 2) if scores else 0,
        "max_score": max(scores) if scores else 0,
        "min_score": min(scores) if scores else 0,
        "avg_percent": round(statistics.mean(pcts), 1) if pcts else 0,
    }
    # Foizlar taqsimoti: 0–10, 10–20, ..., 90–100
    dist = [0] * 10
    for p in pcts:
        dist[min(int(p // 10), 9)] += 1

    # Sinflar
    by_class = defaultdict(list)
    for r, p in zip(results, pcts):
        by_class[(r.booklet.school_class_id, r.booklet.school_class.name)].append((float(r.score), p))
    counts = defaultdict(int)
    for cid in booklets.values_list("school_class_id", flat=True):
        counts[cid] += 1
    classes = sorted(
        ({"id": cid, "name": name, "students": counts[cid], "scanned": len(v),
          "avg_score": round(statistics.mean(s for s, _ in v), 2), "avg_percent": round(statistics.mean(p for _, p in v), 1),
          "max_score": max(s for s, _ in v)}
         for (cid, name), v in by_class.items()),
        key=lambda c: -c["avg_percent"],
    )

    # Fanlar (bir xil nomli fanlar birlashtiriladi)
    subj = defaultdict(lambda: {"correct": 0, "total": 0, "score": Decimal(0), "max": Decimal(0), "n": 0})
    for r in results:
        for s in r.sections:
            x = subj[s["subject"]]
            x["correct"] += s["correct"]
            x["total"] += s["total"]
            x["score"] += Decimal(s["score"])
            x["max"] += Decimal(s["points"]) * s["total"]
            x["n"] += 1
    subjects = sorted(
        ({"subject": k, "students": v["n"], "avg_correct": round(v["correct"] / v["n"], 1),
          "questions": round(v["total"] / v["n"]), "avg_score": round(float(v["score"]) / v["n"], 2),
          "percent": round(v["correct"] / v["total"] * 100, 1) if v["total"] else 0}
         for k, v in subj.items()),
        key=lambda s: s["percent"],
    )

    return {"summary": summary, "distribution": dist, "classes": classes, "subjects": subjects,
            "questions": question_stats(results)}


def question_stats(results: list[Result], task_id: int | None = None) -> list[dict]:
    """Savollar tahlili. Kitobchalarda savol va javoblar aralashtirilgan, shuning uchun
    o'quvchi javobini asl savol va asl harfga qaytarib hisoblaymiz. task_id — faqat shu test (fan)."""
    stats: dict[int, dict] = {}
    for r in results:
        i = 0
        for s in r.booklet.layout["sections"]:
            for it in s["items"]:
                a = r.answers[i] if i < len(r.answers) else ""
                i += 1
                if task_id is not None and s.get("task") != task_id:
                    continue
                st = stats.setdefault(it["q"], {"subject": s["subject"], "variant": s.get("variant_number"),
                                                "attempts": 0, "blank": 0, "multi": 0, "choices": {L: 0 for L in LETTERS}})
                st["attempts"] += 1
                if not a:
                    st["blank"] += 1
                elif a == "*":
                    st["multi"] += 1
                else:
                    st["choices"][it["perm"][LETTERS.index(a)]] += 1  # asl harf
    qs = {q.id: q for q in Question.objects.filter(id__in=stats).select_related("variant")}
    # Savolning variantdagi tartib raqami (o'qituvchi ko'rgan raqam)
    position = {}
    for vid in {q.variant_id for q in qs.values()}:
        for n, qid in enumerate(Question.objects.filter(variant_id=vid).values_list("id", flat=True), start=1):
            position[qid] = n
    out = []
    for qid, st in stats.items():
        q = qs.get(qid)
        if not q:
            continue
        right = st["choices"][q.correct]
        out.append({
            "id": qid, "subject": st["subject"], "variant": q.variant.number, "number": position.get(qid, 0),
            "text": q.text, "options": [q.option_a, q.option_b, q.option_c, q.option_d], "correct": q.correct,
            "attempts": st["attempts"], "right": right, "blank": st["blank"], "multi": st["multi"],
            "choices": st["choices"], "percent": round(right / st["attempts"] * 100, 1) if st["attempts"] else 0,
        })
    out.sort(key=lambda x: (x["percent"], x["subject"], x["variant"], x["number"]))
    return out


# ---------------------------------------------------------------- Excel
def _plain(text: str) -> str:
    """Savol matnidan formula/rasm belgilarini soddalashtiramiz (Excel uchun)."""
    import re

    text = re.sub(r"\[img:[^\]]+\]", "[rasm]", text or "")
    return text.replace("$", "")[:300]


def _cert(c: dict) -> str:
    return f"{c.get('label', '')} — {c.get('percent')}%"


def _num(v) -> str:
    return f"{float(v):g}"


def results_xlsx(exam: Exam, class_id: int | None = None) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = "Natijalar"
    bold = Font(bold=True)
    head_fill = PatternFill("solid", fgColor="E8ECF4")

    booklets = list(Booklet.objects.filter(exam=exam).select_related("student", "school_class")
                    .order_by("school_class__grade", "school_class__letter", "student__last_name", "student__first_name"))
    if class_id:
        booklets = [b for b in booklets if b.school_class_id == class_id]
    res = {r.booklet_id: r for r in Result.objects.filter(exam=exam)}
    subjects: list[str] = []
    for b in booklets:
        for s in b.layout["sections"]:
            if s["subject"] not in subjects:
                subjects.append(s["subject"])

    ws.append([exam.title, "", f"{exam.exam_date:%d.%m.%Y}"])
    ws["A1"].font = Font(bold=True, size=13)
    ws.append([])
    header = ["№", "F.I.Sh.", "Sinf", "Kitobcha"]
    for s in subjects:
        header += [f"{s}: to'g'ri", f"{s}: ball"]
    header += ["Jami to'g'ri", "Sertifikat bonusi", "Jami ball", "Maksimal ball", "Foiz", "Izoh"]
    ws.append(header)
    for c in ws[3]:
        c.font, c.fill = bold, head_fill
        c.alignment = Alignment(wrap_text=True, vertical="center")

    rows = []
    for b in booklets:
        r = res.get(b.id)
        rows.append((float(r.score) if r else -1, b, r))
    rows.sort(key=lambda x: -x[0])
    for n, (_, b, r) in enumerate(rows, start=1):
        line = [n if r else "", b.student.full_name, b.school_class.name, b.number]
        sec = {s["subject"]: s for s in (r.sections if r else [])}
        for s in subjects:
            x = sec.get(s)
            line += [x["correct"] if x else "", float(x["score"]) if x else ""]
        if r:
            pct = float(r.score / r.max_score * 100) if r.max_score else 0
            notes = "; ".join(f"{x['subject']}: {_cert(x['certificate'])} (+{_num(x['bonus'])})"
                              for x in r.sections if x.get("bonus"))
            line += [r.correct, float(r.bonus) or "", float(r.score), float(r.max_score), round(pct, 1), notes]
        else:
            line += ["", "", "", "", "", "Skanerlanmagan"]
        ws.append(line)
    widths = [5, 32, 8, 11] + [12] * (2 * len(subjects)) + [11, 11, 10, 11, 8, 40]
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "C4"

    # Savollar tahlili
    qs = wb.create_sheet("Savollar tahlili")
    qs.append(["Fan", "Variant", "Savol №", "Savol", "To'g'ri javob", "Ishlaganlar", "To'g'ri", "To'g'ri, %",
               "A", "B", "C", "D", "Bo'sh", "Bir nechta"])
    for c in qs[1]:
        c.font, c.fill = bold, head_fill
    results = [x for _, _, x in rows if x]
    for q in question_stats(results):
        qs.append([q["subject"], q["variant"], q["number"], _plain(q["text"]), q["correct"], q["attempts"], q["right"],
                   q["percent"], *[q["choices"][L] for L in LETTERS], q["blank"], q["multi"]])
    for i, w in enumerate([16, 8, 8, 60, 8, 10, 8, 9, 6, 6, 6, 6, 7, 9], start=1):
        qs.column_dimensions[get_column_letter(i)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------- O'qituvchi uchun (faqat o'z testi)
def task_results(task) -> dict:
    """Bitta test (sinf + fan) bo'yicha natijalar: o'quvchilar, taqsimot va savollar tahlili."""
    booklets = list(Booklet.objects.filter(exam=task.exam, school_class=task.school_class)
                    .select_related("student", "result"))
    rows, results, pcts = [], [], []
    for b in booklets:
        sec = next((s for s in b.layout["sections"] if s.get("task") == task.id), None)
        if sec is None:
            continue
        r = getattr(b, "result", None)
        row = {"student": b.student.full_name, "number": b.number, "variant": sec.get("variant_number"),
               "total": len(sec["items"]), "result": None}
        if r:
            rs = next((x for x in r.sections if x["start"] == sec["start"]), None)
            if rs:
                row["result"] = {"correct": rs["correct"], "score": rs["score"], "adjust": rs.get("adjust", 0),
                                 "bonus": rs.get("bonus"),
                                 "status": r.status}
                pcts.append(rs["correct"] / rs["total"] * 100 if rs["total"] else 0)
                results.append(r)
        rows.append(row)
    rows.sort(key=lambda x: (-(x["result"]["correct"] if x["result"] else -1), x["student"]))
    dist = [0] * 10
    for p in pcts:
        dist[min(int(p // 10), 9)] += 1
    return {
        "task": {"id": task.id, "subject": task.subject.name, "class_name": task.school_class.name,
                 "question_count": task.question_count, "points": str(task.points_per_question),
                 "exam": {"id": task.exam.id, "title": task.exam.title, "exam_date": task.exam.exam_date}},
        "summary": {"students": len(rows), "scanned": len(results),
                    "avg_percent": round(statistics.mean(pcts), 1) if pcts else 0,
                    "best_percent": round(max(pcts), 1) if pcts else 0},
        "distribution": dist,
        "rows": rows,
        "questions": question_stats(results, task.id),
    }
