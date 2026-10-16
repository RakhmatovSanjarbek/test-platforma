import { Keyboard, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../../i18n";
import { Button } from "../ui";
import { Dialog } from "../ui/dialog";
import { Formula } from "./RichText";

type MathField = HTMLElement & {
  value: string;
  executeCommand: (cmd: unknown) => boolean;
  focus: () => void;
};

// Tugmalar: belgi (KaTeX bilan chiziladi) va kiritiladigan andoza.
// #0 — tanlangan qism, #? — bo'sh katak
const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Asosiy belgilar",
    items: [
      ["\\frac{a}{b}", "\\frac{#0}{#?}"],
      ["x^{n}", "#0^{#?}"],
      ["x_{n}", "#0_{#?}"],
      ["\\sqrt{x}", "\\sqrt{#0}"],
      ["\\sqrt[n]{x}", "\\sqrt[#?]{#0}"],
      ["(x)", "\\left(#0\\right)"],
      ["|x|", "\\left|#0\\right|"],
      ["\\times", "\\times"],
      ["\\div", "\\div"],
      ["\\cdot", "\\cdot"],
      ["\\pm", "\\pm"],
      ["x^{\\circ}", "^{\\circ}"],
    ],
  },
  {
    title: "Taqqoslash",
    items: [
      ["\\le", "\\le"],
      ["\\ge", "\\ge"],
      ["\\ne", "\\ne"],
      ["\\approx", "\\approx"],
      ["\\infty", "\\infty"],
      ["\\in", "\\in"],
      ["\\cup", "\\cup"],
      ["\\cap", "\\cap"],
      ["\\varnothing", "\\varnothing"],
    ],
  },
  {
    title: "Funksiyalar",
    items: [
      ["\\sin", "\\sin"],
      ["\\cos", "\\cos"],
      ["\\operatorname{tg}", "\\operatorname{tg}"],
      ["\\operatorname{ctg}", "\\operatorname{ctg}"],
      ["\\log_{a}", "\\log_{#?}"],
      ["\\ln", "\\ln"],
      ["\\lim", "\\lim_{#?\\to#?}"],
      ["\\sum", "\\sum_{#?}^{#?}"],
      ["\\int", "\\int_{#?}^{#?}"],
    ],
  },
  {
    title: "Geometriya va fizika",
    items: [
      ["\\pi", "\\pi"],
      ["\\alpha", "\\alpha"],
      ["\\beta", "\\beta"],
      ["\\gamma", "\\gamma"],
      ["\\Delta", "\\Delta"],
      ["\\angle", "\\angle"],
      ["\\perp", "\\perp"],
      ["\\parallel", "\\parallel"],
      ["\\vec{a}", "\\vec{#0}"],
      ["\\overline{AB}", "\\overline{#0}"],
      ["\\rightarrow", "\\rightarrow"],
      ["\\rightleftharpoons", "\\rightleftharpoons"],
    ],
  },
];

let mathliveReady: Promise<unknown> | null = null;
function loadMathlive() {
  // Muharrir og'ir kutubxona: faqat birinchi marta formula oynasi ochilganda yuklanadi
  mathliveReady ??= Promise.all([import("mathlive"), import("mathlive/fonts.css")]).then(([m]) => {
    m.MathfieldElement.fontsDirectory = null; // shriftlar CSS orqali ulangan
    m.MathfieldElement.soundsDirectory = null;
  });
  return mathliveReady;
}

/** Formulani ko'rib turib yozish oynasi. Natija LaTeX ko'rinishida qaytariladi. */
export function FormulaDialog({ initial, onClose, onSave }: { initial: string; onClose: () => void; onSave: (latex: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const mf = useRef<MathField | null>(null);
  const [ready, setReady] = useState(false);
  const [value, setValue] = useState(initial);

  useEffect(() => {
    let alive = true;
    loadMathlive().then(() => {
      if (!alive || !host.current) return;
      const el = document.createElement("math-field") as MathField;
      el.setAttribute("math-virtual-keyboard-policy", "manual");
      el.className = "formula-field";
      el.value = initial;
      el.addEventListener("input", () => setValue(el.value));
      host.current.replaceChildren(el);
      mf.current = el;
      setReady(true);
      setTimeout(() => el.focus(), 50);
    });
    return () => {
      alive = false;
      window.mathVirtualKeyboard?.hide();
    };
    // initial faqat ochilganda kerak
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const insert = (tpl: string) => {
    mf.current?.executeCommand(["insert", tpl, { focus: true, format: "latex", selectionMode: "placeholder" }]);
    mf.current?.focus();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t("Formula")}
      description={t("Klaviaturadan yozing yoki pastdagi tugmalardan foydalaning.")}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" disabled={!value.trim()} onClick={() => onSave(value.trim())} data-autofocus>
            {t("Qo'shish")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-stretch gap-2">
          <div className="min-h-14 flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xl focus-within:border-accent focus-within:ring-4 focus-within:ring-[var(--ring)]">
            {!ready && <Loader2 className="mt-2 size-5 animate-spin text-muted" />}
            {/* math-field shu yerga qo'lda qo'shiladi: React bu elementning ichiga tegmaydi */}
            <div ref={host} />
          </div>
          <Button
            type="button"
            className="h-auto"
            title={t("Ekran klaviaturasi")}
            onClick={() => {
              mf.current?.focus();
              window.mathVirtualKeyboard?.show();
            }}
          >
            <Keyboard />
          </Button>
        </div>
        {GROUPS.map((g) => (
          <div key={g.title}>
            <div className="mb-1.5 text-xs font-medium text-muted">{t(g.title)}</div>
            <div className="flex flex-wrap gap-1.5">
              {g.items.map(([label, tpl]) => (
                <button
                  key={label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(tpl)}
                  className="flex h-10 min-w-10 items-center justify-center rounded-lg border border-line bg-surface px-2 text-[15px] text-fg transition hover:border-accent hover:bg-accent-soft"
                >
                  <Formula latex={label} compact />
                </button>
              ))}
            </div>
          </div>
        ))}
        <details className="text-xs text-muted">
          <summary className="cursor-pointer select-none">LaTeX</summary>
          <code className="mt-1 block break-all rounded-lg bg-subtle px-2 py-1.5 font-mono">{value || "—"}</code>
        </details>
      </div>
    </Dialog>
  );
}
