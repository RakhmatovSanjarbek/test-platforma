"""Imtihonga o'quvchilarni xonalarga joylashtirish.

Qoidalar:
  * bir partada o'tirgan ikki o'quvchi bir xil jinsda (o'g'il bola qiz bola bilan o'tirmaydi);
  * bir partadagilar turli sinf/guruhdan (ko'chirishning oldini olish);
  * agar buning iloji bo'lmasa (masalan, faqat bitta sinf), o'quvchi partada yolg'iz o'tiradi;
    joy yetmasa, oxirgi chora sifatida bir sinfdagilar yonma-yon qo'yiladi va bu ogohlantirishda aytiladi.
"""
import secrets
from collections import defaultdict

from django.db import transaction

from apps.school.models import Room, Student

from .models import Exam, ExamRoom, ExamSeat

_rng = secrets.SystemRandom()


class SeatingError(Exception):
    pass


def _pairs_for(students: list[Student]):
    """Bir jinsdagi o'quvchilardan turli sinfdagi juftliklar tuzadi. (juftlar, yolg'izlar)"""
    buckets = defaultdict(list)
    for s in students:
        buckets[s.school_class_id].append(s)
    for b in buckets.values():
        _rng.shuffle(b)
    pairs = []
    while True:
        live = sorted((b for b in buckets.values() if b), key=len, reverse=True)
        if len(live) < 2:
            break
        pairs.append((live[0].pop(), live[1].pop()))
    singles = [s for b in buckets.values() for s in b]
    return pairs, singles


def _seat_rooms(rooms: list[Room], students: list[Student]) -> tuple[list[tuple], int]:
    """Berilgan xona(lar)ga o'quvchilarni partalab chiqadi. [(xona, parta, o'rin, o'quvchi)], bir sinf juftlari soni."""
    pairs, singles = [], []
    for g in ("m", "f"):
        p, s = _pairs_for([x for x in students if x.gender == g])
        pairs += p
        singles += s

    # Partalar ro'yxati: (xona, parta raqami, o'rinlar soni)
    desks = [(r, d, r.seats_per_desk) for r in rooms for d in range(1, r.desks + 1)]
    single_desks = [d for d in desks if d[2] == 1]
    double_desks = [d for d in desks if d[2] == 2]

    # Bir o'rinli partalarga avval yolg'izlar, keyin juftliklardan ajratib o'tqaziladi
    _rng.shuffle(pairs)
    _rng.shuffle(singles)
    one_seat_units = []
    while len(one_seat_units) < len(single_desks) and (singles or pairs):
        if singles:
            one_seat_units.append((singles.pop(),))
        else:  # juftlikni ajratamiz: biri bir o'rinli partaga, ikkinchisi yolg'izlar qatoriga
            a, b = pairs.pop()
            one_seat_units.append((a,))
            singles.append(b)

    units = [tuple(p) for p in pairs] + [(s,) for s in singles]
    same_class = 0
    # Ikki o'rinli partalar yetmasa — yolg'izlarni (bir jinsdagilarni) juftlashtiramiz
    while len(units) > len(double_desks):
        lone = defaultdict(list)
        for u in units:
            if len(u) == 1:
                lone[u[0].gender].append(u)
        merged = False
        for us in lone.values():
            if len(us) >= 2:
                a, b = us[0], us[1]
                units.remove(a)
                units.remove(b)
                units.append((a[0], b[0]))
                same_class += a[0].school_class_id == b[0].school_class_id
                merged = True
                break
        if not merged:
            names = ", ".join(f"«{r.name}»" for r in rooms)
            raise SeatingError(f"{names}: o'g'il va qiz bolalarni bir partaga o'tqazib bo'lmaydi, joy yetmaydi. "
                               "Xona qo'shing yoki sinflarni boshqa xonaga biriktiring.")
    _rng.shuffle(units)

    out = []
    for (room, desk, _), unit in zip(single_desks, one_seat_units):
        out.append((room, desk, 1, unit[0]))
    for (room, desk, _), unit in zip(double_desks, units):
        for i, st in enumerate(unit, start=1):
            out.append((room, desk, i, st))
    return out, same_class


@transaction.atomic
def generate(exam: Exam, plan: list[dict]) -> dict:
    """plan = [{"room": id, "classes": [sinf id, ...]}, ...] — har bir xonaga qaysi sinflar kiradi.
    Bir sinf bir nechta xonaga biriktirilsa, o'quvchilari o'sha xonalarga teng taqsimlanadi."""
    room_ids = [p["room"] for p in plan]
    if len(set(room_ids)) != len(room_ids):
        raise SeatingError("Bitta xona ikki marta tanlangan.")
    rooms_by_id = {r.id: r for r in Room.objects.filter(id__in=room_ids, is_archived=False)}
    plan = [p for p in plan if p["room"] in rooms_by_id]
    if not plan:
        raise SeatingError("Kamida bitta xonani tanlang.")
    exam_classes = {c.id: c for c in exam.classes.all()}
    for p in plan:
        bad = [c for c in p["classes"] if c not in exam_classes]
        if bad:
            raise SeatingError("Imtihonda yo'q sinf tanlangan.")
        if not p["classes"]:
            raise SeatingError(f"«{rooms_by_id[p['room']].name}» xonasiga kamida bitta sinf biriktiring.")

    students = list(Student.objects.filter(school_class_id__in=exam_classes, is_archived=False)
                    .select_related("school_class"))
    if not students:
        raise SeatingError("Imtihonda o'quvchi yo'q.")
    no_gender = [s.full_name for s in students if s.gender not in ("m", "f")]
    if no_gender:
        raise SeatingError(f"{len(no_gender)} ta o'quvchining jinsi kiritilmagan: {', '.join(no_gender[:5])}"
                           + ("…" if len(no_gender) > 5 else "") + ". Avval sinf ro'yxatida belgilang.")

    # Har bir sinf qaysi xonalarga kira oladi
    options: dict[int, list[int]] = defaultdict(list)
    for p in plan:
        for c in p["classes"]:
            options[c].append(p["room"])
    by_class = defaultdict(list)
    for s in students:
        by_class[s.school_class_id].append(s)
    missing = [exam_classes[c].name for c in by_class if c not in options]
    if missing:
        raise SeatingError(f"Xonaga biriktirilmagan sinflar: {', '.join(sorted(missing))}.")
    capacity = sum(rooms_by_id[p["room"]].capacity for p in plan)
    if capacity < len(students):
        raise SeatingError(f"Joy yetmaydi: {len(students)} ta o'quvchi, tanlangan xonalarda {capacity} ta o'rin.")

    # O'quvchilarni xonalarga taqsimlash: avval bitta xonaga biriktirilgan sinflar, keyin qolganlari
    # (har bir o'quvchi ruxsat etilgan xonalardan eng bo'sh qolganiga — jins bo'yicha ham teng bo'lsin deb).
    free = {rid: rooms_by_id[rid].capacity for rid in room_ids}
    assigned: dict[int, list[Student]] = defaultdict(list)
    for cid in sorted(by_class, key=lambda c: len(options[c])):
        group = by_class[cid]
        _rng.shuffle(group)
        group.sort(key=lambda s: s.gender)
        for st in group:
            rid = max(options[cid], key=lambda r: (free[r] / rooms_by_id[r].capacity, free[r]))
            if free[rid] <= 0:
                names = ", ".join(f"«{rooms_by_id[r].name}»" for r in options[cid])
                raise SeatingError(f"Joy yetmaydi: «{exam_classes[cid].name}» sinfi uchun {names} xonalarida o'rin qolmadi.")
            free[rid] -= 1
            assigned[rid].append(st)

    ExamSeat.objects.filter(exam=exam).delete()
    ExamRoom.objects.filter(exam=exam).delete()
    seats, same_class = [], 0
    for i, p in enumerate(plan):
        room = rooms_by_id[p["room"]]
        er = ExamRoom.objects.create(exam=exam, room=room, order=i)
        er.classes.set(p["classes"])
        if assigned[room.id]:
            placed, same = _seat_rooms([room], assigned[room.id])
            same_class += same
            seats += [ExamSeat(exam=exam, student=st, room=r, desk=d, seat=k) for r, d, k, st in placed]
    ExamSeat.objects.bulk_create(seats)
    return {"seated": len(seats), "students": len(students), "rooms": len(plan), "same_class_pairs": same_class}


def plan_from_links(exam: Exam) -> list[dict]:
    """Doimiy biriktirishlardan reja: sinf yaratishda yoki xona yaratishda belgilangan xonalar."""
    exam_classes = {c.id: c for c in exam.classes.all()}
    with_students = set(Student.objects.filter(school_class_id__in=exam_classes, is_archived=False)
                        .values_list("school_class_id", flat=True))
    plan, covered = [], set()
    for room in Room.objects.filter(is_archived=False, classes__in=exam_classes).distinct().prefetch_related("classes").order_by("name"):
        ids = sorted(c.id for c in room.classes.all() if c.id in exam_classes)
        plan.append({"room": room.id, "classes": ids})
        covered.update(ids)
    missing = [exam_classes[c].name for c in with_students if c not in covered]
    if missing:
        names = ", ".join(sorted(missing))
        raise SeatingError(f"Bu sinflarga xona biriktirilmagan: {names}. "
                           "Sinfni tahrirlab yoki «Xonalar» bo'limida xonaga biriktiring.")
    return plan


def seating_dict(exam: Exam) -> dict:
    seats = list(ExamSeat.objects.filter(exam=exam).select_related("room", "student__school_class"))
    total = Student.objects.filter(school_class__in=exam.classes.all(), is_archived=False).count()
    rooms = {}
    for s in seats:
        r = rooms.setdefault(s.room_id, {"id": s.room_id, "name": s.room.name, "desks": s.room.desks,
                                         "seats_per_desk": s.room.seats_per_desk, "seats": []})
        r["seats"].append({"desk": s.desk, "seat": s.seat, "place": s.place_number,
                           "student": {"id": s.student_id, "full_name": s.student.full_name,
                                       "class_name": s.student.school_class.name, "gender": s.student.gender}})
    seated_ids = {s.student_id for s in seats}
    unseated = Student.objects.filter(school_class__in=exam.classes.all(), is_archived=False).exclude(id__in=seated_ids).count()
    for r in rooms.values():
        r["classes"] = []
    plan = []
    for er in ExamRoom.objects.filter(exam=exam).select_related("room").prefetch_related("classes"):
        names = sorted(c.name for c in er.classes.all())
        plan.append({"room": er.room_id, "classes": sorted(c.id for c in er.classes.all())})
        if er.room_id in rooms:
            rooms[er.room_id]["classes"] = names
    counts = defaultdict(int)
    for cid in Student.objects.filter(school_class__in=exam.classes.all(), is_archived=False).values_list("school_class_id", flat=True):
        counts[cid] += 1
    classes = [{"id": c.id, "name": c.name, "students": counts[c.id],
                "rooms": [r.name for r in c.rooms.all() if not r.is_archived]}
               for c in exam.classes.order_by("grade", "letter").prefetch_related("rooms")]
    return {"rooms": list(rooms.values()), "total": total, "seated": len(seats), "unseated": unseated,
            "plan": plan, "classes": classes}
