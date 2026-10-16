"""O'quvchilarni Excel fayldan import qilish."""
import io
import re

from openpyxl import Workbook, load_workbook

from apps.accounts.utils import transliterate

from .models import SchoolClass, Student

COLUMNS = {
    # To'liq ism bitta ustunda (e-maktab, kundalik.com eksporti): "Familiya Ism Otasining ismi"
    "full_name": ("fish", "f.i.sh", "f.i.sh.", "f i sh", "fio", "f.i.o", "f.i.o.", "фио", "ф.и.о.", "фиш", "ф.и.ш.",
                  "toliq ism", "to'liq ismi", "o'quvchi", "oquvchi", "o'quvchining fish", "ученик"),
    "last_name": ("familiya", "фамилия", "familyasi", "familiyasi"),
    "first_name": ("ism", "ismi", "имя"),
    "middle_name": ("otasining ismi", "sharifi", "отчество", "otasi"),
    "class_name": ("sinf", "sinfi", "guruh", "класс"),
    "phone": ("telefon", "tel", "телефон"),
    "gender": ("jinsi", "jins", "пол", "gender"),
}

# "O'g'il", "Qiz", "Erkak", "Ayol", "M", "F", "Ж", "М" ...
MALE = {"ogil", "o'g'il", "ogil bola", "o'g'il bola", "erkak", "m", "male", "м", "мужской", "муж", "ўғил", "угил", "o"}
FEMALE = {"qiz", "qiz bola", "ayol", "f", "female", "ж", "женский", "жен", "қиз", "киз", "q", "a"}


def parse_gender(text: str) -> str | None:
    t = APOS.sub("'", _norm(text).lower())
    if not t:
        return ""
    if t in MALE or t.replace("'", "") in MALE:
        return "m"
    if t in FEMALE or t.replace("'", "") in FEMALE:
        return "f"
    return None
MAX_ROWS = 3000


class ImportError_(Exception):
    pass


def _norm(v):
    return " ".join(str(v).split()) if v is not None else ""


def _plain(text) -> str:
    return re.sub(r"[`'ʻʼ‘’]", "", _norm(text).lower())


def _header_map(row):
    found = {}
    for idx, cell in enumerate(row):
        title = _plain(cell)
        if not title:
            continue
        for key, names in COLUMNS.items():
            if key in found:
                continue
            if key == "full_name":
                hit = any(title == _plain(n) for n in names)  # aniq mos kelishi kerak
            else:
                hit = any(title == _plain(n) or title.startswith(_plain(n)) for n in names)
            if hit:
                found[key] = idx
                break
    if "full_name" in found and "last_name" in found:
        del found["full_name"]  # alohida ustunlar bo'lsa — ular ishonchliroq
    return found


APOS = re.compile(r"[`ʻʼ‘’]")
MALE_SUFFIX = ("ogli", "ugli", "ўғли", "угли", "оглы", "огли")
FEMALE_SUFFIX = ("qizi", "kizi", "қизи", "кизи", "кызы")


def clean_name(text: str) -> str:
    """Apostroflarni bir xil qiladi: O`g`li → O'g'li."""
    return _norm(APOS.sub("'", _norm(text)))


def split_full_name(text: str) -> tuple[str, str, str]:
    """"Abduvaxitov Abdulloh Iskandar O'g'li" → ("Abduvaxitov", "Abdulloh", "Iskandar o'g'li")."""
    parts = clean_name(text).split()
    if len(parts) < 3:
        return (parts + ["", ""])[0], (parts + ["", ""])[1], ""
    last = parts[0]
    if _plain(parts[-1]) in MALE_SUFFIX + FEMALE_SUFFIX and len(parts) >= 4:
        # "... Sodiq Baxrom o'g'li": otasining ismi — qo'shimchadan oldingi so'z, qolgani — ism
        return last, " ".join(parts[1:-2]), f"{parts[-2]} {parts[-1].lower()}"
    if gender_from_name(parts[-1]) or len(parts) == 3:
        return last, " ".join(parts[1:-1]), parts[-1]  # "-ovich/-ovna" yoki oddiy 3 so'z
    return last, parts[1], " ".join(parts[2:])


def gender_from_name(middle_name: str) -> str:
    """Otasining ismidan jinsi: o'g'li / -ovich → o'g'il bola; qizi / -ovna → qiz bola."""
    words = [_plain(w) for w in middle_name.split()]
    if not words:
        return ""
    w = words[-1]
    if w in MALE_SUFFIX or w.endswith(("ovich", "evich", "ich", "ович", "евич")):
        return "m"
    if w in FEMALE_SUFFIX or w.endswith(("ovna", "evna", "ichna", "овна", "евна", "ична")):
        return "f"
    return ""


def parse_class_name(text):
    """"7-A", "7 A", "7A", "7-А" (kirill) -> (7, "A"); "Ingliz-1" -> (None, "Ingliz-1")."""
    text = _norm(text)
    m = re.fullmatch(r"(\d{1,2})\s*[-–\s]?\s*(\S{1,3})", text)
    if m and 1 <= int(m.group(1)) <= 11:
        letter = transliterate(m.group(2)).upper()
        return int(m.group(1)), letter
    return None, text


def find_class(text, classes):
    grade, letter = parse_class_name(text)
    for c in classes:
        if c.grade == grade and c.letter.lower() == letter.lower():
            return c
    return None


def _sheet_rows(file_obj) -> list[tuple]:
    """Birinchi varaqning qatorlari: .xlsx (openpyxl) yoki eski .xls (xlrd)."""
    name = (getattr(file_obj, "name", "") or "").lower()
    data = file_obj.read()
    is_xls = data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" or name.endswith(".xls")
    try:
        if is_xls:
            import xlrd

            sh = xlrd.open_workbook(file_contents=data).sheet_by_index(0)
            return [tuple(sh.row_values(r)) for r in range(min(sh.nrows, MAX_ROWS + 50))]
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        out = []
        for i, row in enumerate(wb.worksheets[0].iter_rows(values_only=True)):
            if i > MAX_ROWS + 50:
                break
            out.append(row)
        return out
    except Exception as exc:  # noqa: BLE001 — har qanday buzilgan fayl
        raise ImportError_("Faylni o'qib bo'lmadi. Excel (.xlsx yoki .xls) fayl yuklang.") from exc


def _cell(v) -> str:
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return _norm(v)


def read_rows(file_obj, default_class=None):
    """Fayldagi o'quvchilar. Sarlavha qatori avtomatik topiladi (yuqoridagi tashkilot, sinf nomi kabi
    qatorlar e'tiborga olinmaydi). default_class berilsa — fayldagi sinf ustuni ham hisobga olinmaydi,
    hammasi shu sinfga qo'shiladi."""
    rows = _sheet_rows(file_obj)
    header_at, cols = None, {}
    for i, row in enumerate(rows[:40]):
        m = _header_map(row)
        if "full_name" in m or ("last_name" in m and "first_name" in m):
            header_at, cols = i, m
            break
    if header_at is None:
        if not any(any(_cell(c) for c in r) for r in rows):
            raise ImportError_("Fayl bo'sh.")
        raise ImportError_("Ustun topilmadi: «Familiya» va «Ism» (yoki bitta «F.I.Sh.» ustuni).")
    if default_class is not None:
        cols.pop("class_name", None)
    elif "class_name" not in cols:
        raise ImportError_("Ustun topilmadi: Sinf")

    classes = list(SchoolClass.objects.filter(is_archived=False).order_by("-academic_year"))
    existing = {
        (_plain(a), _plain(b), _plain(c), d)
        for a, b, c, d in Student.objects.filter(is_archived=False)
        .values_list("last_name", "first_name", "middle_name", "school_class_id")
    }
    result, seen = [], set()
    for n, row in enumerate(rows[header_at + 1:], start=header_at + 2):
        if len(result) >= MAX_ROWS:
            raise ImportError_(f"Bir faylda ko'pi bilan {MAX_ROWS} ta o'quvchi bo'lishi mumkin.")

        def get(key, row=row):
            idx = cols.get(key)
            return _cell(row[idx]) if idx is not None and idx < len(row) else ""

        if "full_name" in cols:
            last, first, middle = split_full_name(get("full_name"))
        else:
            last, first, middle = clean_name(get("last_name")), clean_name(get("first_name")), clean_name(get("middle_name"))
        gender_text = get("gender")
        gender = parse_gender(gender_text) if gender_text else gender_from_name(middle)
        item = {
            "row": n,
            "last_name": last,
            "first_name": first,
            "middle_name": middle,
            "class_name": get("class_name"),
            "phone": get("phone")[:20],
            "gender": gender,
            "school_class": None,
            "errors": [],
            "duplicate": False,
        }
        if not any(item[k] for k in ("last_name", "first_name", "class_name")):
            continue  # bo'sh qator
        if not item["last_name"]:
            item["errors"].append("Familiya yo'q")
        if not item["first_name"]:
            item["errors"].append("Ism yo'q")
        if item["gender"] is None:
            item["errors"].append(f"Jinsi noto'g'ri: «{gender_text}» (O'g'il yoki Qiz)")
            item["gender"] = ""
        cls = default_class
        if item["class_name"]:
            cls = find_class(item["class_name"], classes)
            if cls is None:
                item["errors"].append(f"«{item['class_name']}» sinfi topilmadi")
        if cls is not None:
            item["school_class"] = cls.id
            item["class_name"] = cls.name
        key = (_plain(item["last_name"]), _plain(item["first_name"]), _plain(item["middle_name"]), item["school_class"])
        if not item["errors"] and (key in existing or key in seen):
            item["duplicate"] = True
        seen.add(key)
        result.append(item)
    if not result:
        raise ImportError_("Faylda o'quvchi topilmadi.")
    return result


def build_template():
    wb = Workbook()
    ws = wb.active
    ws.title = "O'quvchilar"
    ws.append(["Familiya", "Ism", "Otasining ismi", "Sinf", "Jinsi", "Telefon"])
    ws.append(["Rahmatov", "Sanjarbek", "Isrojidin o'g'li", "7-A", "O'g'il", "+998901234567"])
    ws.append(["Karimova", "Madina", "Akmal qizi", "7-A", "Qiz", ""])
    for col, width in zip("ABCDEF", (20, 18, 22, 8, 10, 16)):
        ws.column_dimensions[col].width = width
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
