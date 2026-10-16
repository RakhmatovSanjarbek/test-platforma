"""Word formulalari (OMML, Insert → Equation) ni LaTeX ga aylantirish.

Maktab testlarida uchraydigan tuzilmalar qo'llab-quvvatlanadi: kasr, daraja, indeks, ildiz,
qavslar, yig'indi/integral, funksiyalar, limit, vektor/chiziq, tenglamalar sistemasi, matritsa.
"""
from xml.etree.ElementTree import Element
import re

M = "{http://schemas.openxmlformats.org/officeDocument/2006/math}"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

SYMBOLS = {
    "×": r"\times ", "÷": r"\div ", "·": r"\cdot ", "⋅": r"\cdot ", "∙": r"\cdot ", "−": "-",
    "≤": r"\le ", "≥": r"\ge ", "≠": r"\ne ", "≈": r"\approx ", "±": r"\pm ", "∓": r"\mp ",
    "∞": r"\infty ", "→": r"\to ", "←": r"\leftarrow ", "↔": r"\leftrightarrow ", "⇒": r"\Rightarrow ",
    "⇔": r"\Leftrightarrow ", "⇌": r"\rightleftharpoons ", "∈": r"\in ", "∉": r"\notin ", "⊂": r"\subset ",
    "⊆": r"\subseteq ", "∪": r"\cup ", "∩": r"\cap ", "∅": r"\varnothing ", "∀": r"\forall ", "∃": r"\exists ",
    "∠": r"\angle ", "⊥": r"\perp ", "∥": r"\parallel ", "∆": r"\Delta ", "°": r"^{\circ}", "′": "'",
    "″": "''", "…": r"\ldots ", "⋯": r"\cdots ", "√": r"\surd ", "∝": r"\propto ", "≡": r"\equiv ",
    "∼": r"\sim ", "≅": r"\cong ", "∘": r"\circ ", "ℝ": r"\mathbb{R}", "ℕ": r"\mathbb{N}", "ℤ": r"\mathbb{Z}",
    "ℚ": r"\mathbb{Q}", "α": r"\alpha ", "β": r"\beta ", "γ": r"\gamma ", "δ": r"\delta ", "ε": r"\varepsilon ",
    "ζ": r"\zeta ", "η": r"\eta ", "θ": r"\theta ", "λ": r"\lambda ", "μ": r"\mu ", "ν": r"\nu ", "ξ": r"\xi ",
    "π": r"\pi ", "ρ": r"\rho ", "σ": r"\sigma ", "τ": r"\tau ", "φ": r"\varphi ", "ϕ": r"\phi ", "χ": r"\chi ",
    "ψ": r"\psi ", "ω": r"\omega ", "Γ": r"\Gamma ", "Δ": r"\Delta ", "Θ": r"\Theta ", "Λ": r"\Lambda ",
    "Π": r"\Pi ", "Σ": r"\Sigma ", "Φ": r"\Phi ", "Ψ": r"\Psi ", "Ω": r"\Omega ",
    "{": r"\{", "}": r"\}", "#": r"\#", "%": r"\%", "&": r"\&", "_": r"\_", "$": r"\textdollar ",
    "\\": r"\backslash ", "~": r"\sim ",
}
NARY = {"∑": r"\sum", "∏": r"\prod", "∫": r"\int", "∬": r"\iint", "∭": r"\iiint", "∮": r"\oint",
        "⋃": r"\bigcup", "⋂": r"\bigcap"}
ACCENTS = {"⃗": r"\vec", "→": r"\vec", "̂": r"\hat", "̅": r"\overline", "¯": r"\overline", "̇": r"\dot",
           "̈": r"\ddot", "̃": r"\tilde", "⃖": r"\overleftarrow", "̆": r"\breve"}
FUNCS = {"sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "lg", "exp", "lim", "max", "min",
         "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "det", "deg"}
RU_FUNCS = {"tg", "ctg", "arctg", "arcctg", "cosec", "sh", "ch", "th"}
DELIMS = {"(": "(", ")": ")", "[": "[", "]": "]", "{": r"\{", "}": r"\}", "|": "|", "‖": r"\|",
          "⌊": r"\lfloor", "⌋": r"\rfloor", "⌈": r"\lceil", "⌉": r"\rceil", "⟨": r"\langle", "⟩": r"\rangle",
          "〈": r"\langle", "〉": r"\rangle", "": "."}


def _val(el: Element | None, tag: str, default=None):
    if el is None:
        return default
    x = el.find(M + tag)
    if x is None:
        return default
    return x.get(M + "val", default)


def _text(s: str) -> str:
    return "".join(SYMBOLS.get(ch, ch) for ch in s)


def _child(el: Element, tag: str) -> str:
    x = el.find(M + tag)
    return convert(x) if x is not None else ""


def _brace(s: str) -> str:
    return "{" + s + "}"


def _base(s: str) -> str:
    """Daraja/indeks asosi. \\lim, \\log kabi operatorlar qavssiz qoladi — indeks to'g'ri joylashadi."""
    return s.strip() if re.fullmatch(r"\\[a-zA-Z]+\s*", s.strip() + " ") else _brace(s)


def convert(el: Element) -> str:
    """OMML elementini LaTeX ga aylantiradi (ichki elementlar bilan)."""
    tag = el.tag.replace(M, "")
    if el.tag.startswith(W):
        # Formula ichidagi oddiy Word matni
        return "".join(_text(t.text or "") for t in el.iter(W + "t"))
    if tag == "r":
        txt = "".join(t.text or "" for t in el.iter(M + "t"))
        rpr = el.find(M + "rPr")
        if rpr is not None and rpr.find(M + "nor") is not None and txt.strip():
            return r"\text{" + txt.replace("{", "").replace("}", "") + "}"
        upright = _val(rpr, "sty") == "p"
        word = txt.strip()
        # Tik yozilgan funksiya nomlari: sin, cos, log, lim, tg ...
        if word.isalpha() and len(word) > 1 and (upright or word in FUNCS or word in RU_FUNCS):
            if word in FUNCS:
                return "\\" + word + " "
            if word in RU_FUNCS:
                return r"\operatorname{" + word + "} "
            if upright:
                return r"\mathrm{" + word + "}"
        return _text(txt)
    if tag == "f":
        num, den = _child(el, "num"), _child(el, "den")
        kind = _val(el.find(M + "fPr"), "type")
        if kind == "lin":
            return f"{num}/{den}"
        if kind == "skw":
            return f"{{}}^{{{num}}}/_{{{den}}}"
        if kind == "noBar":
            return rf"\genfrac{{}}{{}}{{0pt}}{{}}{{{num}}}{{{den}}}"
        return rf"\frac{{{num}}}{{{den}}}"
    if tag == "sSup":
        return _base(_child(el, "e")) + "^" + _brace(_child(el, "sup"))
    if tag == "sSub":
        return _base(_child(el, "e")) + "_" + _brace(_child(el, "sub"))
    if tag == "sSubSup":
        return _base(_child(el, "e")) + "_" + _brace(_child(el, "sub")) + "^" + _brace(_child(el, "sup"))
    if tag == "sPre":
        return "{}_" + _brace(_child(el, "sub")) + "^" + _brace(_child(el, "sup")) + _brace(_child(el, "e"))
    if tag == "rad":
        deg = _child(el, "deg").strip()
        hide = _val(el.find(M + "radPr"), "degHide") in ("1", "on", "true")
        e = _child(el, "e")
        return rf"\sqrt[{deg}]{{{e}}}" if deg and not hide else rf"\sqrt{{{e}}}"
    if tag == "d":
        pr = el.find(M + "dPr")
        beg = _val(pr, "begChr", "(")
        end = _val(pr, "endChr", ")")
        sep = _val(pr, "sepChr", "|")
        items = [convert(e) for e in el.findall(M + "e")]
        sep_tex = r" \mid " if sep == "|" else _text(sep)
        return rf"\left{DELIMS.get(beg, beg)} " + sep_tex.join(items) + rf" \right{DELIMS.get(end, end)}"
    if tag == "nary":
        pr = el.find(M + "naryPr")
        ch = _val(pr, "chr", "∫")
        op = NARY.get(ch, _text(ch))
        sub, sup = _child(el, "sub"), _child(el, "sup")
        hide_sub = _val(pr, "subHide") in ("1", "on", "true")
        hide_sup = _val(pr, "supHide") in ("1", "on", "true")
        out = op
        if sub and not hide_sub:
            out += "_" + _brace(sub)
        if sup and not hide_sup:
            out += "^" + _brace(sup)
        return out + " " + _brace(_child(el, "e"))
    if tag == "func":
        name = _child(el, "fName").strip()
        plain = name.replace(" ", "")
        if plain in FUNCS:
            name = "\\" + plain + " "
        elif plain in RU_FUNCS:
            name = r"\operatorname{" + plain + "} "
        return name + _brace(_child(el, "e"))
    if tag == "limLow":
        e = _child(el, "e").strip()
        return (r"\lim" if e.replace(" ", "") in ("lim", r"\lim") else _brace(e)) + "_" + _brace(_child(el, "lim"))
    if tag == "limUpp":
        return _brace(_child(el, "e")) + "^" + _brace(_child(el, "lim"))
    if tag == "acc":
        ch = _val(el.find(M + "accPr"), "chr", "̂")
        return ACCENTS.get(ch, r"\hat") + _brace(_child(el, "e"))
    if tag == "bar":
        pos = _val(el.find(M + "barPr"), "pos", "bot")
        return (r"\overline" if pos == "top" else r"\underline") + _brace(_child(el, "e"))
    if tag == "groupChr":
        pos = _val(el.find(M + "groupChrPr"), "pos", "bot")
        return (r"\overbrace" if pos == "top" else r"\underbrace") + _brace(_child(el, "e"))
    if tag == "eqArr":
        rows = [convert(e) for e in el.findall(M + "e")]
        return r"\begin{aligned}" + r" \\ ".join(r.replace("&", "") for r in rows) + r"\end{aligned}"
    if tag == "m":
        rows = []
        for mr in el.findall(M + "mr"):
            rows.append(" & ".join(convert(e) for e in mr.findall(M + "e")))
        return r"\begin{matrix}" + r" \\ ".join(rows) + r"\end{matrix}"
    if tag.endswith("Pr"):
        return ""
    # e, num, den, sub, sup, deg, lim, fName, oMath, oMathPara, box, borderBox, phant ...
    return "".join(convert(c) for c in el)


def omml_to_latex(el: Element) -> str:
    latex = convert(el)
    # Ortiqcha bo'shliqlarni yig'ishtiramiz
    return " ".join(latex.split())
