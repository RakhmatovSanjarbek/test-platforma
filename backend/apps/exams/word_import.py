"""Word (.docx) fayldan savollarni o'qish.

Kutilgan ko'rinish (har bir savol "#" bilan boshlanadi, to'g'ri javob oldida "+"):

    # Savol matni (bir yoki bir nechta qator, rasm va formulalar bilan)
    A) javob
    +B) to'g'ri javob
    C) javob
    D) javob

Harfsiz ko'rinish ham qabul qilinadi: "#" qatoridan keyingi 4 qator — A, B, C, D.
Bir qatorda yozilgan javoblar ("A) 1   +B) 2   C) 3   D) 4") ham ajratiladi.

Fayl tahlil qilinadi, lekin bazaga yozilmaydi: natija o'qituvchiga ko'rsatiladi,
xatolar qo'lda tuzatiladi va shundan keyingina savollar saqlanadi.
"""
import re
import zipfile
from dataclasses import dataclass, field
from xml.etree import ElementTree as ET

from .omml import M, omml_to_latex

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
WP = "{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}"
V = "{urn:schemas-microsoft-com:vml}"
O = "{urn:schemas-microsoft-com:office:office}"
PKG_REL = "{http://schemas.openxmlformats.org/package/2006/relationships}"

MAX_DOCX_BYTES = 15 * 1024 * 1024
MAX_XML_BYTES = 40 * 1024 * 1024
MAX_IMAGES = 300
MAX_QUESTIONS = 200
BROKEN_IMAGE = "[rasm o'qilmadi]"

WEB_IMAGES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}
LETTERS = {"A": 0, "B": 1, "C": 2, "D": 3, "А": 0, "В": 1, "С": 2, "Д": 3}  # lotin va kirill harflari
LETTER_CLASS = "A-Da-dАВСДавсд"

# Qator boshidagi javob belgisi: "+B)", "+ B.", "b)" ...
OPT_START = re.compile(rf"^\s*(\+)?\s*([{LETTER_CLASS}])\s*[\)\.]\s*(\+)?\s*", re.S)
# Bir qatordagi bir nechta javob: "A) 1  +B) 2  C) 3"
OPT_INLINE = re.compile(rf"(?:^|(?<=\s))(\+)?\s*([{LETTER_CLASS}])\s*\)\s*(\+)?\s*")
QUESTION_START = re.compile(r"^\s*#\s*(?:\d{1,3}\s*[\.\)]\s*)?")


class DocxError(Exception):
    pass


@dataclass
class ParsedQuestion:
    text: str = ""
    options: list[str] = field(default_factory=list)
    correct: list[int] = field(default_factory=list)

    def as_dict(self):
        return {"text": self.text.strip(), "options": [o.strip() for o in self.options], "correct": self.correct}


# ---------------------------------------------------------------- docx o'qish
def _read_zip(data: bytes):
    import io

    if len(data) > MAX_DOCX_BYTES:
        raise DocxError("Fayl hajmi 15 MB dan oshmasin.")
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise DocxError("Bu Word (.docx) fayl emas. Faylni Word da «.docx» ko'rinishida saqlang.")
    names = set(zf.namelist())
    if "word/document.xml" not in names:
        raise DocxError("Bu Word (.docx) fayl emas. Faylni Word da «.docx» ko'rinishida saqlang.")
    total = sum(i.file_size for i in zf.infolist())
    if total > MAX_XML_BYTES + MAX_DOCX_BYTES * 4:
        raise DocxError("Fayl juda katta yoki buzilgan.")
    return zf


def _xml(zf: zipfile.ZipFile, name: str):
    info = zf.getinfo(name)
    if info.file_size > MAX_XML_BYTES:
        raise DocxError("Fayl juda katta yoki buzilgan.")
    raw = zf.read(name)
    if b"<!DOCTYPE" in raw or b"<!ENTITY" in raw:
        raise DocxError("Fayl tuzilishi noto'g'ri.")
    return ET.fromstring(raw)


def _relationships(zf):
    rels = {}
    try:
        root = _xml(zf, "word/_rels/document.xml.rels")
    except KeyError:
        return rels
    for r in root.iter(PKG_REL + "Relationship"):
        if r.get("TargetMode") == "External":
            continue
        target = r.get("Target", "")
        target = target.lstrip("/") if target.startswith("/") else "word/" + target
        rels[r.get("Id")] = target
    return rels


def _text_width_emu(body) -> int:
    """Sahifadagi matn kengligi (EMU). Rasm o'lchamini foizga aylantirish uchun."""
    sect = body.find(W + "sectPr")
    width_twips = 9638  # A4, 2 sm chetlar
    if sect is not None:
        pg, mar = sect.find(W + "pgSz"), sect.find(W + "pgMar")
        try:
            w = int(pg.get(W + "w")) if pg is not None else 11906
            left = int(mar.get(W + "left", 1134)) if mar is not None else 1134
            right = int(mar.get(W + "right", 1134)) if mar is not None else 1134
            if w - left - right > 1000:
                width_twips = w - left - right
        except (TypeError, ValueError):
            pass
    return width_twips * 635


LETTER_FORMATS = {"upperLetter": "ABCD", "lowerLetter": "abcd", "russianUpper": "АБВГ", "russianLower": "абвг"}


def _numbering(zf) -> dict:
    """Word avtomatik ro'yxatlari: numId -> {ilvl: (format, lvlText, start)}."""
    try:
        root = _xml(zf, "word/numbering.xml")
    except KeyError:
        return {}
    abstract = {}
    for an in root.findall(W + "abstractNum"):
        levels = {}
        for lvl in an.findall(W + "lvl"):
            fmt, text, start = lvl.find(W + "numFmt"), lvl.find(W + "lvlText"), lvl.find(W + "start")
            levels[lvl.get(W + "ilvl", "0")] = (
                fmt.get(W + "val") if fmt is not None else "",
                text.get(W + "val", "%1)") if text is not None else "%1)",
                int(start.get(W + "val", "1")) if start is not None and start.get(W + "val", "1").isdigit() else 1,
            )
        abstract[an.get(W + "abstractNumId")] = levels
    out = {}
    for num in root.findall(W + "num"):
        ref = num.find(W + "abstractNumId")
        levels = dict(abstract.get(ref.get(W + "val") if ref is not None else "", {}))
        for ov in num.findall(W + "lvlOverride"):
            so = ov.find(W + "startOverride")
            ilvl = ov.get(W + "ilvl", "0")
            if so is not None and ilvl in levels and so.get(W + "val", "").isdigit():
                f, txt, _ = levels[ilvl]
                levels[ilvl] = (f, txt, int(so.get(W + "val")))
        out[num.get(W + "numId")] = levels
    return out


class _Builder:
    def __init__(self, zf, rels, save_image, text_width):
        self.zf, self.rels, self.save_image, self.text_width = zf, rels, save_image, text_width
        self.images = 0
        self.broken_images = 0
        self.formulas = 0
        self.numbering = _numbering(zf)
        self.counters: dict[tuple[str, str], int] = {}

    def list_prefix(self, p) -> str:
        """Word avtomatik harfli ro'yxati bo'lsa ("A)", "B)" ...) — o'sha belgini matnga qo'shamiz."""
        num = p.find(f"{W}pPr/{W}numPr")
        if num is None:
            return ""
        nid = num.find(W + "numId")
        lvl = num.find(W + "ilvl")
        nid = nid.get(W + "val") if nid is not None else None
        ilvl = lvl.get(W + "val", "0") if lvl is not None else "0"
        info = self.numbering.get(nid, {}).get(ilvl)
        if not info:
            return ""
        fmt, text, start = info
        key = (nid, ilvl)
        self.counters[key] = self.counters.get(key, start - 1) + 1
        letters = LETTER_FORMATS.get(fmt)
        if not letters:
            return ""
        idx = self.counters[key] - 1
        letter = "ABCD"[idx] if idx < 4 else "E"
        return text.replace("%1", letter).replace("%" + str(int(ilvl) + 1), letter).strip() + " "

    def image(self, rid: str, cx: int | None) -> tuple[str, bool]:
        """Rasmni saqlab, tokenni qaytaradi. (token, muvaffaqiyatli)"""
        target = self.rels.get(rid)
        if not target or target not in self.zf.namelist():
            self.broken_images += 1
            return BROKEN_IMAGE, False
        ext = target.rsplit(".", 1)[-1].lower()
        if ext not in WEB_IMAGES:
            # WMF/EMF — odatda eski formula muharriri (Equation 3.0) rasmi
            self.broken_images += 1
            return BROKEN_IMAGE, False
        self.images += 1
        if self.images > MAX_IMAGES:
            raise DocxError(f"Faylda rasm juda ko'p (ko'pi bilan {MAX_IMAGES} ta).")
        data = self.zf.read(target)
        asset_id = self.save_image(data, "jpg" if ext == "jpeg" else ext, WEB_IMAGES[ext])
        width = None
        if cx:
            width = max(10, min(100, round(cx * 100 / self.text_width)))
        return f"[img:{asset_id}" + (f"|{width}" if width else "") + "]", True

    def ole_formula(self, obj) -> str | None:
        """MathType / Equation 3.0 obyekti bo'lsa — formulani LaTeX ga aylantiradi."""
        from .mtef import MtefError, ole_to_latex

        ole = next(obj.iter(O + "OLEObject"), None)
        if ole is None or not (ole.get("ProgID") or "").startswith(("Equation.", "MathType")):
            return None
        target = self.rels.get(ole.get(R + "id") or "")
        if not target or target not in self.zf.namelist():
            return None
        if self.zf.getinfo(target).file_size > 2 * 1024 * 1024:
            return None
        try:
            latex = ole_to_latex(self.zf.read(target))
        except (MtefError, Exception):  # buzilgan obyekt — rasm sifatida ko'rib chiqiladi
            return None
        self.formulas += 1
        return latex or None

    def paragraph(self, p) -> str:
        parts: list[str] = [self.list_prefix(p)]
        self._walk(p, parts)
        content = "".join(parts)
        # Paragrafda faqat bitta rasm bo'lsa — alohida qatorda, aks holda matn bilan bir qatorda
        tokens = re.findall(r"\[img:[^\]]+\]", content)
        rest = re.sub(r"\[img:[^\]]+\]", "", content).strip()
        if tokens and (rest or len(tokens) > 1):
            content = re.sub(r"\[img:([^\]|]+)((?:\|\d+)?)\]", r"[img:\1\2|i]", content)
        return content

    def _walk(self, el, out: list[str]):
        for c in el:
            tag = c.tag
            if tag == W + "r":
                self._run(c, out)
            elif tag in (M + "oMath", M + "oMathPara"):
                latex = omml_to_latex(c)
                if latex:
                    out.append(f"${latex}$")
            elif tag in (W + "del", W + "pPr", W + "rPr", W + "proofErr", W + "bookmarkStart", W + "bookmarkEnd"):
                continue
            else:
                # w:hyperlink, w:ins, w:smartTag, w:sdt, w:fldSimple ...
                self._walk(c, out)

    def _run(self, r, out: list[str]):
        valign = r.find(f"{W}rPr/{W}vertAlign")
        mode = valign.get(W + "val") if valign is not None else None
        if mode in ("superscript", "subscript"):
            # Yuqori/pastki indeks (x², x₁): oldingi belgi bilan birga formulaga aylantiramiz
            inner: list[str] = []
            self._run_content(r, inner)
            text = "".join(inner).strip()
            if text:
                _attach_script(out, text, "^" if mode == "superscript" else "_")
            return
        self._run_content(r, out)

    def _run_content(self, r, out: list[str]):
        for c in r:
            tag = c.tag
            if tag == W + "t":
                out.append(c.text or "")
            elif tag == W + "tab":
                out.append(" ")
            elif tag in (W + "br", W + "cr"):
                out.append("\n")
            elif tag == W + "drawing":
                blip = next(c.iter(A + "blip"), None)
                ext = next(c.iter(WP + "extent"), None)
                cx = int(ext.get("cx")) if ext is not None and ext.get("cx", "").isdigit() else None
                if blip is not None:
                    out.append(self.image(blip.get(R + "embed") or blip.get(R + "link") or "", cx)[0])
            elif tag in (W + "object", W + "pict"):
                latex = self.ole_formula(c)
                if latex:
                    out.append(f"${latex}$")
                    continue
                img = next(c.iter(V + "imagedata"), None)
                if img is not None:
                    out.append(self.image(img.get(R + "id") or "", None)[0])
            elif tag == W + "sym":
                out.append(_symbol_char(c.get(W + "font", ""), c.get(W + "char", "")))


def _symbol_char(font: str, code: str) -> str:
    """Word'ning "Insert → Symbol" belgisi (masalan, Symbol shriftidagi minus F02D)."""
    from .mtef import SYMBOL_FONT

    try:
        n = int(code, 16)
    except ValueError:
        return ""
    if n >= 0xF000:
        n -= 0xF000
    if font.lower() == "symbol":
        return SYMBOL_FONT.get(n, chr(n) if 0x20 <= n < 0x7F else "")
    return chr(n) if n >= 0x20 else ""


def _attach_script(out: list[str], text: str, op: str):
    """x + "2" (yuqori indeks) -> "$x^{2}$". Oldingi formula bo'lsa, unga qo'shiladi."""
    from .omml import _text

    script = _text(text.replace("-", "−"))
    prev = "".join(out)
    m = re.search(r"(\$[^$]*\$|[A-Za-z0-9А-Яа-я\)\]])$", prev)
    if m and m.group(1).startswith("$"):
        base = m.group(1)[1:-1]
        new = f"${base}{op}{{{script}}}$"
    elif m:
        base = _text(m.group(1))
        new = f"${base}{op}{{{script}}}$"
    else:
        new = f"${{}}{op}{{{script}}}$"
        out.append(new)
        return
    rest = prev[: m.start()]
    out.clear()
    out.append(rest + new)


def _paragraphs(body):
    """Hujjatdagi barcha paragraflar tartib bilan (jadval kataklari ichidagilari ham)."""
    for c in body:
        if c.tag == W + "p":
            yield c
        elif c.tag == W + "tbl":
            for tc in c.iter(W + "tc"):
                for p in tc.findall(W + "p"):
                    yield p
        elif c.tag == W + "sdt":
            content = c.find(W + "sdtContent")
            if content is not None:
                yield from _paragraphs(content)


def read_lines(data: bytes, save_image) -> tuple[list[str], dict]:
    zf = _read_zip(data)
    root = _xml(zf, "word/document.xml")
    body = root.find(W + "body")
    if body is None:
        raise DocxError("Fayl bo'sh.")
    b = _Builder(zf, _relationships(zf), save_image, _text_width_emu(body))
    lines: list[str] = []
    for p in _paragraphs(body):
        for line in b.paragraph(p).split("\n"):
            if line.strip():
                lines.append(line.strip())
    return lines, {"images": b.images, "broken_images": b.broken_images, "ole_formulas": b.formulas}


# ---------------------------------------------------------------- savollarga ajratish
def _is_image_only(line: str) -> bool:
    return bool(re.fullmatch(r"(\[img:[^\]]+\]\s*)+", line))


def _split_inline_options(line: str) -> list[tuple[bool, int, str]] | None:
    """'A) 1  +B) 2  C) 3' -> [(False,0,'1'), (True,1,'2'), (False,2,'3')]."""
    marks = list(OPT_INLINE.finditer(line))
    if not marks or marks[0].start() != len(line) - len(line.lstrip()):
        return None
    out = []
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(line)
        out.append((bool(m.group(1) or m.group(3)), LETTERS[m.group(2).upper()], line[m.end():end].strip()))
    return out


def group_questions(lines: list[str]) -> tuple[list[ParsedQuestion], bool]:
    """Qatorlarni savollarga ajratadi. Ikkinchi qiymat — birinchi "#" dan oldin matn bo'lganmi."""
    blocks: list[list[str]] = []
    preamble = False
    for line in lines:
        if QUESTION_START.match(line) and line.lstrip().startswith("#"):
            blocks.append([QUESTION_START.sub("", line, count=1)])
        elif blocks:
            blocks[-1].append(line)
        else:
            preamble = True

    def split_embedded(line: str) -> list[str]:
        for m in OPT_INLINE.finditer(line):
            if m.start() == 0 or LETTERS.get(m.group(2).upper()) != 0:
                continue
            tail = line[m.start():].strip()
            parts = _split_inline_options(tail)
            if parts and len(parts) >= 2:
                return [line[: m.start()].rstrip(), tail]
        return [line]

    questions = []
    for block in blocks:
        block = [x for line in block for x in split_embedded(line)]
        q = ParsedQuestion()
        head, rest = block[0], block[1:]
        text_lines = [head] if head.strip() else []
        lettered = any(OPT_START.match(x) for x in rest)
        if lettered:
            started = False
            for line in rest:
                parts = _split_inline_options(line) if OPT_START.match(line) else None
                if parts and len(parts) > 1:
                    for plus, _, txt in parts:
                        if plus:
                            q.correct.append(len(q.options))
                        q.options.append(txt)
                    started = True
                elif OPT_START.match(line):
                    m = OPT_START.match(line)
                    if m.group(1) or m.group(3):
                        q.correct.append(len(q.options))
                    q.options.append(line[m.end():])
                    started = True
                elif not started:
                    text_lines.append(line)
                else:
                    # Javobning davomi (masalan, javob ostidagi rasm)
                    q.options[-1] = (q.options[-1] + "\n" + line).strip()
        else:
            for line in rest:
                if not q.options and _is_image_only(line):
                    text_lines.append(line)
                    continue
                plus = line.lstrip().startswith("+")
                if plus:
                    q.correct.append(len(q.options))
                    line = line.lstrip()[1:]
                q.options.append(line.strip())
        q.text = "\n".join(text_lines)
        questions.append(q)
        if len(questions) > MAX_QUESTIONS:
            raise DocxError(f"Bir faylda ko'pi bilan {MAX_QUESTIONS} ta savol bo'lishi mumkin.")
    return questions, preamble


def parse_docx(data: bytes, save_image) -> dict:
    lines, stats = read_lines(data, save_image)
    questions, preamble = group_questions(lines)
    if not questions:
        raise DocxError("Faylda savol topilmadi. Har bir savol «#» belgisi bilan boshlanishi kerak.")
    return {"questions": [q.as_dict() for q in questions], "preamble_skipped": preamble, **stats}
