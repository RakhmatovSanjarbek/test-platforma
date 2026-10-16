"""MathType / Microsoft Equation 3.0 formulalarini (MTEF v3 va v5) LaTeX ga aylantirish.

Word faylda bunday formula OLE obyekt sifatida saqlanadi (ProgID "Equation.DSMT4" yoki
"Equation.3"), ichidagi "Equation Native" oqimida MTEF ikkilik ma'lumoti bo'ladi.
Bu yerda MTEF tuzilmasi o'qilib, daraxt ko'rinishiga keltiriladi va LaTeX ga aylantiriladi.
Format hujjati: Design Science, "MathType MTEF v.5".
"""
import io
import re

from .omml import FUNCS, RU_FUNCS, SYMBOLS

# --- yozuv turlari
END, LINE, CHAR, TMPL, PILE, MATRIX, EMBELL, RULER, FONT_STYLE_DEF, SIZE = range(10)
FULL, SUB, SUB2, SYM, SUBSYM, COLOR, COLOR_DEF, FONT_DEF, EQN_PREFS, ENCODING_DEF = range(10, 20)

# --- v5 parametrlar
OPT_NUDGE = 0x08
OPT_CHAR_EMBELL = 0x01
OPT_CHAR_FUNC_START = 0x02
OPT_CHAR_ENC_CHAR_8 = 0x04
OPT_CHAR_ENC_CHAR_16 = 0x10
OPT_CHAR_ENC_NO_MTCODE = 0x20
OPT_LINE_NULL = 0x01
OPT_LP_RULER = 0x02
OPT_LINE_LSPACE = 0x04
OPT_COLOR_CMYK = 0x01
OPT_COLOR_NAME = 0x04

# --- shablonlar (template selector)
T_ANGLE, T_PAREN, T_BRACE, T_BRACK, T_BAR, T_DBAR, T_FLOOR, T_CEIL, T_OBRACK, T_INTERVAL = range(10)
T_ROOT, T_FRACT, T_UBAR, T_OBAR, T_ARROW, T_INTEG, T_SUM, T_PROD, T_COPROD, T_UNION = range(10, 20)
T_INTER, T_INTOP, T_SUMOP, T_LIM, T_HBRACE, T_HBRACK, T_LDIV, T_SUB, T_SUP, T_SUBSUP = range(20, 30)
T_DIRAC, T_VEC, T_TILDE, T_HAT, T_ARC, T_JSTATUS, T_STRIKE, T_BOX = range(30, 38)

# Qavslar (shablon -> chap, o'ng)
FENCES = {
    T_ANGLE: (r"\langle", r"\rangle"), T_PAREN: ("(", ")"), T_BRACE: (r"\{", r"\}"), T_BRACK: ("[", "]"),
    T_BAR: ("|", "|"), T_DBAR: (r"\|", r"\|"), T_FLOOR: (r"\lfloor", r"\rfloor"), T_CEIL: (r"\lceil", r"\rceil"),
    T_OBRACK: ("[", "]"),
}
BIG_OPS = {T_INTEG: r"\int", T_SUM: r"\sum", T_PROD: r"\prod", T_COPROD: r"\coprod", T_UNION: r"\bigcup",
           T_INTER: r"\bigcap", T_INTOP: r"\int", T_SUMOP: r"\sum"}
EMBELLS = {2: r"\dot", 3: r"\ddot", 4: r"\dddot", 5: "'", 6: "''", 7: "'", 8: r"\tilde", 9: r"\hat",
           11: r"\vec", 12: r"\overleftarrow", 13: r"\overleftrightarrow", 14: r"\vec", 15: r"\overleftarrow",
           16: r"\overline", 17: r"\overline", 18: "'''", 19: r"\overgroup", 24: r"\breve"}

# Typeface (shrift turi) raqamlari
FN_TEXT, FN_FUNCTION, FN_VARIABLE, FN_LCGREEK, FN_UCGREEK, FN_SYMBOL, FN_VECTOR, FN_NUMBER = range(1, 9)
FN_MTEXTRA = 11

# MathType o'zining shaxsiy kodlari (Unicode'ning xususiy maydoni)
PRIVATE = {
    0xEF00: " ", 0xEF01: " ", 0xEF02: " ", 0xEF03: " ", 0xEF04: " ", 0xEF05: "", 0xEF06: "", 0xEF07: "",
    0xEF08: " ", 0xEB00: r"\ldots ", 0xEB01: r"\cdots ", 0xEB02: r"\vdots ", 0xEB03: r"\ddots ",
    0xEC00: r"\to ", 0xEC01: r"\leftarrow ", 0xEE04: "-", 0xEE09: "-", 0xF8FF: "",
}
# Symbol shriftidagi eski kodlar (MTCode yo'q bo'lganda)
SYMBOL_FONT = {0x2D: "−", 0xB4: "×", 0xB8: "÷", 0xA3: "≤", 0xB3: "≥", 0xB9: "≠", 0xBB: "≈", 0xB1: "±",
               0xA5: "∞", 0xD6: "√", 0xD7: "·", 0xB0: "°", 0xAE: "→", 0xDE: "⇒", 0xCE: "∈", 0xC8: "∪", 0xC7: "∩",
               0x70: "π", 0x61: "α", 0x62: "β", 0x67: "γ", 0x64: "δ", 0x44: "Δ", 0x6A: "φ", 0x6C: "λ", 0x6D: "μ",
               0x77: "ω", 0x57: "Ω", 0x71: "θ", 0x73: "σ", 0x53: "Σ", 0xD0: "∠", 0x5E: "⊥", 0xA2: "′"}


class MtefError(Exception):
    pass


# ---------------------------------------------------------------- daraxt
class Node:
    __slots__ = ("kind", "children", "char", "typeface", "selector", "variation", "embells", "func_start",
                 "halign", "rows", "cols")

    def __init__(self, kind, **kw):
        self.kind = kind
        self.children = []
        self.char = None
        self.typeface = 0
        self.selector = 0
        self.variation = 0
        self.embells = []
        self.func_start = False
        self.halign = 1
        self.rows = self.cols = 0
        for k, v in kw.items():
            setattr(self, k, v)


class Reader:
    def __init__(self, data: bytes):
        self.b = io.BytesIO(data)
        self.version = 5

    def byte(self) -> int:
        c = self.b.read(1)
        if not c:
            raise MtefError("Formula ma'lumoti tugab qoldi")
        return c[0]

    def word(self) -> int:
        lo, hi = self.byte(), self.byte()
        return lo | (hi << 8)

    def cstring(self) -> str:
        out = bytearray()
        while (c := self.byte()) != 0:
            out.append(c)
        return out.decode("latin-1")

    def skip(self, n: int):
        self.b.read(n)

    def nudge(self):
        dx, dy = self.byte(), self.byte()
        if dx == 128 or dy == 128:
            self.word()
            self.word()

    def nibble_array(self, count: int):
        """EQN_PREFS dagi o'lchamlar: har bir qiymat nibble'lardan iborat, 0xF bilan tugaydi."""
        done = 0
        while done < count:
            b = self.byte()
            for nib in (b >> 4, b & 0x0F):
                if nib == 0xF:
                    done += 1
                    if done == count:
                        break

    # ---------------------------------------------------------------- yozuvlar
    def tag(self):
        """(record_type, options) — v3 da bitta baytda, v5 da alohida."""
        b = self.byte()
        if self.version >= 5:
            return b, None
        return b & 0x0F, (b >> 4) & 0x0F

    def options(self, opts):
        return self.byte() if self.version >= 5 else opts

    def object_list(self, parent: Node):
        """END gacha bo'lgan obyektlarni o'qiydi."""
        while True:
            rec, opts = self.tag()
            if rec == END:
                return
            node = self.record(rec, opts)
            if node is not None:
                parent.children.append(node)

    def record(self, rec, opts):
        v5 = self.version >= 5
        if rec == LINE:
            o = self.options(opts)
            if o & OPT_NUDGE:
                self.nudge()
            if o & OPT_LINE_LSPACE:
                self.word()
            if o & OPT_LP_RULER:
                self.ruler()
            node = Node("line")
            if not (o & OPT_LINE_NULL):
                self.object_list(node)
            return node
        if rec == CHAR:
            o = self.options(opts)
            if o & OPT_NUDGE:
                self.nudge()
            tf = self.byte()
            tf = tf - 128 if tf >= 128 else tf
            if v5:
                code = None if o & OPT_CHAR_ENC_NO_MTCODE else self.word()
                font8 = self.byte() if o & OPT_CHAR_ENC_CHAR_8 else None
                if o & OPT_CHAR_ENC_CHAR_16:
                    self.word()
                if code is None and font8 is not None:
                    code = ord(SYMBOL_FONT.get(font8, chr(font8))) if tf == FN_SYMBOL else font8
                embell = o & OPT_CHAR_EMBELL
                func = bool(o & OPT_CHAR_FUNC_START)
            else:
                code = self.word()
                embell = o & 0x2
                func = False
            node = Node("char", char=code, typeface=tf, func_start=func)
            if embell:
                holder = Node("embells")
                self.object_list(holder)
                node.embells = [e.variation for e in holder.children if e.kind == "embell"]
            return node
        if rec == TMPL:
            o = self.options(opts)
            if o & OPT_NUDGE:
                self.nudge()
            sel = self.byte()
            var = self.byte()
            if v5 and var & 0x80:
                var = (var & 0x7F) | (self.byte() << 7)
            self.byte()  # shablonning qo'shimcha parametrlari
            node = Node("tmpl", selector=sel, variation=var)
            self.object_list(node)
            return node
        if rec == PILE:
            o = self.options(opts)
            if o & OPT_NUDGE:
                self.nudge()
            halign = self.byte()
            self.byte()  # valign
            if o & OPT_LP_RULER:
                self.ruler()
            node = Node("pile", halign=halign)
            self.object_list(node)
            return node
        if rec == MATRIX:
            o = self.options(opts)
            if o & OPT_NUDGE:
                self.nudge()
            self.byte()  # valign
            self.byte()  # h_just
            self.byte()  # v_just
            rows, cols = self.byte(), self.byte()
            self.skip(((rows + 1) * 2 + 7) // 8)
            self.skip(((cols + 1) * 2 + 7) // 8)
            node = Node("matrix", rows=rows, cols=cols)
            self.object_list(node)
            return node
        if rec == EMBELL:
            o = self.options(opts)
            if o & OPT_NUDGE:
                self.nudge()
            return Node("embell", variation=self.byte())
        if rec == RULER:
            self.ruler()
            return None
        if rec == FONT_STYLE_DEF:
            if v5:
                self.byte()
                self.byte()
            else:  # v3 FONT: typeface, style, nom
                self.byte()
                self.byte()
                self.cstring()
            return None
        if rec == SIZE:
            ls = self.byte()
            if ls == 101:
                self.word()
            elif ls == 100:
                self.byte()
                self.word()
            else:
                self.byte()
            return None
        if rec in (FULL, SUB, SUB2, SYM, SUBSYM):
            return None
        if rec == COLOR:
            self.byte()  # rang ta'rifining raqami
            return None
        if rec == COLOR_DEF:
            o = self.byte()
            self.skip(8 if o & OPT_COLOR_CMYK else 6)
            if o & OPT_COLOR_NAME:
                self.cstring()
            return None
        if rec == FONT_DEF:
            self.byte()
            self.cstring()
            return None
        if rec == EQN_PREFS:
            self.byte()  # options
            self.nibble_array(self.byte())  # o'lchamlar
            self.nibble_array(self.byte())  # oraliqlar
            for _ in range(self.byte()):  # uslublar
                if self.byte():
                    self.byte()
            return None
        if rec == ENCODING_DEF:
            self.cstring()
            return None
        if rec >= 100:
            self.skip(self.word())
            return None
        raise MtefError(f"Noma'lum yozuv turi: {rec}")

    def ruler(self):
        if self.version < 5:
            self.byte()  # v3 da RULER tegi
        n = self.byte()
        self.skip(n * 3)


def parse(data: bytes) -> Node:
    r = Reader(data)
    version = r.byte()
    if version not in (2, 3, 4, 5):
        raise MtefError(f"MTEF versiyasi qo'llab-quvvatlanmaydi: {version}")
    r.version = version
    r.byte()  # platform
    r.byte()  # product
    r.byte()  # product version
    r.byte()  # product subversion
    if version >= 5:
        r.cstring()  # application key ("DSMT7")
        r.byte()  # equation options
    root = Node("root")
    # Bosh qismdagi ta'riflardan keyin asosiy LINE (yoki PILE) keladi
    while True:
        try:
            rec, opts = r.tag()
        except MtefError:
            break
        if rec == END:
            break
        node = r.record(rec, opts)
        if node is not None:
            root.children.append(node)
    return root


# ---------------------------------------------------------------- LaTeX
def _char(node: Node) -> str:
    code = node.char
    if code is None:
        return ""
    if code in PRIVATE:
        return PRIVATE[code]
    if 0xE000 <= code <= 0xF8FF:
        return ""
    ch = chr(code)
    if ch == " ":
        return r"\ "
    return SYMBOLS.get(ch, ch)


def _embellish(base: str, embells: list[int]) -> str:
    for e in embells:
        cmd = EMBELLS.get(e)
        if not cmd:
            continue
        base = base + cmd if cmd.startswith("'") else f"{cmd}{{{base}}}"
    return base


def _slots(node: Node):
    """Shablon ichidagi qatorlar (slot) va belgilar (chars) alohida."""
    lines = [c for c in node.children if c.kind in ("line", "pile", "matrix")]
    chars = [c for c in node.children if c.kind == "char"]
    return lines, chars


def _line(node: Node | None) -> str:
    if node is None:
        return ""
    if node.kind == "pile":
        return _pile(node)
    if node.kind == "matrix":
        return _matrix(node)
    return _seq(node.children)


def _pile(node: Node, env: str | None = None) -> str:
    rows = [_line(c) for c in node.children if c.kind in ("line", "pile", "matrix")]
    if len(rows) == 1:
        return rows[0]
    col = {1: "l", 3: "r"}.get(node.halign, "l" if env == "cases" else "c")
    return rf"\begin{{array}}{{{col}}}" + r" \\ ".join(rows) + r"\end{array}"


def _matrix(node: Node) -> str:
    cells = [_line(c) for c in node.children if c.kind in ("line", "pile", "matrix")]
    cols = max(node.cols, 1)
    rows = [" & ".join(cells[i:i + cols]) for i in range(0, len(cells), cols)]
    return r"\begin{matrix}" + r" \\ ".join(rows) + r"\end{matrix}"


def _seq(items: list[Node]) -> str:
    out: list[str] = []
    text_buf: list[str] = []
    func_buf: list[str] = []

    def flush_text():
        if text_buf:
            s = "".join(text_buf)
            out.append(r"\text{" + s.replace("{", r"\{").replace("}", r"\}") + "}" if s.strip() else s.replace(" ", r"\ "))
            text_buf.clear()

    def flush_func():
        if func_buf:
            name = "".join(func_buf)
            if name in FUNCS:
                out.append("\\" + name + " ")
            elif name in RU_FUNCS:
                out.append(r"\operatorname{" + name + "} ")
            else:
                out.append(r"\mathrm{" + name + "}")
            func_buf.clear()

    for n in items:
        if n.kind == "char":
            ch = chr(n.char) if n.char is not None and n.char < 0x110000 else ""
            if n.typeface == FN_TEXT and ch.isprintable() and not n.embells and ch not in "{}\\$":
                flush_func()
                text_buf.append(ch)
                continue
            if n.typeface == FN_FUNCTION and ch.isalpha() and not n.embells:
                flush_text()
                if n.func_start:
                    flush_func()
                func_buf.append(ch)
                continue
            flush_text()
            flush_func()
            out.append(_embellish(_char(n), n.embells))
        elif n.kind == "tmpl":
            flush_text()
            flush_func()
            out.append(_tmpl(n, out))
        else:
            flush_text()
            flush_func()
            out.append(_line(n))
    flush_text()
    flush_func()
    return "".join(out)


def _tmpl(node: Node, prev: list[str]) -> str:
    sel, var = node.selector, node.variation
    lines, chars = _slots(node)
    slot = lambda i: _line(lines[i]) if i < len(lines) else ""  # noqa: E731

    if sel in FENCES:
        left, right = FENCES[sel]
        has_l, has_r = (var & 0x1) or not var, (var & 0x2) or not var
        inner_node = lines[0] if lines else None
        if sel == T_BRACE and has_l and not has_r and inner_node is not None:
            # Tenglamalar sistemasi: "{" va ichida ustma-ust qatorlar (pile yoki 1 ustunli matritsa)
            block = inner_node if inner_node.kind in ("pile", "matrix") else None
            if inner_node.kind == "line" and len(inner_node.children) == 1 and inner_node.children[0].kind in ("pile", "matrix"):
                block = inner_node.children[0]
            if block is not None and (block.kind == "pile" or block.cols <= 1):
                rows = [_line(c) for c in block.children if c.kind in ("line", "pile", "matrix")]
                return r"\begin{cases}" + r" \\ ".join(rows) + r"\end{cases}"
        inner = slot(0)
        return rf"\left{left if has_l else '.'} {inner} \right{right if has_r else '.'}"
    if sel == T_INTERVAL:
        lc = _char(chars[0]) if chars else "("
        rc = _char(chars[1]) if len(chars) > 1 else ")"
        return rf"\left{lc} {slot(0)} \right{rc}"
    if sel == T_ROOT:
        idx = slot(1).strip()
        return rf"\sqrt[{idx}]{{{slot(0)}}}" if idx else rf"\sqrt{{{slot(0)}}}"
    if sel == T_FRACT:
        if var & 0x2:  # qiya kasr a/b
            return f"{{{slot(0)}}}/{{{slot(1)}}}"
        return rf"\frac{{{slot(0)}}}{{{slot(1)}}}"
    if sel == T_UBAR:
        return rf"\underline{{{slot(0)}}}"
    if sel == T_OBAR:
        return rf"\overline{{{slot(0)}}}"
    if sel == T_ARROW:
        return rf"\xrightarrow[{slot(1)}]{{{slot(0)}}}"
    if sel in BIG_OPS:
        op = BIG_OPS[sel]
        if chars:
            c = chr(chars[-1].char) if chars[-1].char else ""
            op = {"∫": r"\int", "∬": r"\iint", "∭": r"\iiint", "∮": r"\oint", "∑": r"\sum", "∏": r"\prod",
                  "∐": r"\coprod", "⋃": r"\bigcup", "⋂": r"\bigcap"}.get(c, op)
        lower, upper = slot(1).strip(), slot(2).strip()
        out = op + (f"_{{{lower}}}" if lower else "") + (f"^{{{upper}}}" if upper else "")
        return out + " " + slot(0)
    if sel == T_LIM:
        main = slot(0).strip()
        base = r"\lim" if main.replace(" ", "") in ("lim", r"\lim", r"\mathrm{lim}") else (main or r"\lim")
        lower, upper = slot(1).strip(), slot(2).strip()
        return base + (f"_{{{lower}}}" if lower else "") + (f"^{{{upper}}}" if upper else "") + " "
    if sel in (T_HBRACE, T_HBRACK):
        top = var & 0x1 == 0
        cmd = (r"\overbrace" if top else r"\underbrace") if sel == T_HBRACE else (r"\overline" if top else r"\underline")
        label = slot(1).strip()
        res = f"{cmd}{{{slot(0)}}}"
        return res + (("^" if top else "_") + f"{{{label}}}" if label and sel == T_HBRACE else "")
    if sel == T_LDIV:
        return rf"{slot(1)}\,\overline{{\left) {slot(0)} \right.}}"
    if sel in (T_SUB, T_SUP, T_SUBSUP):
        sub, sup = slot(0).strip(), slot(1).strip()
        res = (f"_{{{sub}}}" if sub else "") + (f"^{{{sup}}}" if sup else "")
        if not prev or not prev[-1].strip():
            return "{}" + res  # asosi yo'q (masalan, chap tomondagi indeks)
        return res
    if sel == T_DIRAC:
        return rf"\left\langle {slot(0)} \middle| {slot(1)} \right\rangle"
    if sel == T_VEC:
        return rf"\overrightarrow{{{slot(0)}}}" if not (var & 0x1) else rf"\overleftarrow{{{slot(0)}}}"
    if sel == T_TILDE:
        return rf"\widetilde{{{slot(0)}}}"
    if sel == T_HAT:
        return rf"\widehat{{{slot(0)}}}"
    if sel == T_ARC:
        return rf"\overset{{\frown}}{{{slot(0)}}}"
    if sel == T_BOX:
        return rf"\boxed{{{slot(0)}}}"
    # T_STRIKE, T_JSTATUS va noma'lum shablonlar: ichidagini chiqaramiz
    return "".join(_line(c) for c in lines)


def mtef_to_latex(data: bytes) -> str:
    root = parse(data)
    latex = "".join(_line(c) if c.kind != "char" else _char(c) for c in root.children)
    latex = re.sub(r"[ \t]+", " ", latex).strip()
    # Ortiqcha bo'sh guruhlar
    latex = latex.replace("{}{}", "{}")
    return latex


def equation_native_to_latex(stream: bytes) -> str:
    """OLE "Equation Native" oqimi: 28 baytli sarlavha + MTEF."""
    if len(stream) < 30:
        raise MtefError("Formula bo'sh")
    hdr = int.from_bytes(stream[0:2], "little")
    if hdr < 16 or hdr > 64:
        hdr = 28
    return mtef_to_latex(stream[hdr:])


def ole_to_latex(blob: bytes) -> str:
    import olefile

    if not olefile.isOleFile(io.BytesIO(blob)):
        raise MtefError("OLE obyekt emas")
    ole = olefile.OleFileIO(io.BytesIO(blob))
    try:
        if not ole.exists("Equation Native"):
            raise MtefError("Bu formula obyekti emas")
        return equation_native_to_latex(ole.openstream("Equation Native").read())
    finally:
        ole.close()
