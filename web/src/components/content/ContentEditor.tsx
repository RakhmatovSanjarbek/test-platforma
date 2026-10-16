import clsx from "clsx";
import katex from "katex";
import { ImagePlus, Loader2, Sigma } from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useToast } from "../ui/toast";
import { imageToken, loadAsset, parseContent } from "./RichText";

const FormulaDialog = lazy(() => import("./FormulaDialog").then((m) => ({ default: m.FormulaDialog })));

const MIN_W = 10;
const DEFAULT_MAX_H = 150; // yangi rasm shu balandlikdan oshmaydigan qilib kichraytiriladi

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const r = await api<{ id: string }>("/assets", { method: "POST", form });
  return r.id;
}

// ---------------------------------------------------------------- DOM <-> matn
// Muharrir ichida: oddiy matn, formula (<span data-math>) va rasm (<span data-img data-w>).
// Saqlashda bular "$...$" va "[img:id|w]" ko'rinishidagi matnga aylantiriladi.

function mathNode(latex: string): HTMLElement {
  const el = document.createElement("span");
  el.className = "rt-math";
  el.contentEditable = "false";
  el.dataset.math = latex;
  el.title = t("Tahrirlash uchun bosing");
  el.innerHTML = katex.renderToString(`\\displaystyle ${latex}`, { throwOnError: false, output: "html", strict: false });
  return el;
}

const MODE_LABEL = { block: "Matn bilan bir qatorga qo'yish", inline: "Alohida qatorga tushirish" };

function setInline(wrap: HTMLElement, inline: boolean) {
  wrap.classList.toggle("rt-inline", inline);
  if (inline) wrap.dataset.inline = "1";
  else delete wrap.dataset.inline;
  const btn = wrap.querySelector<HTMLElement>(".rt-mode");
  if (btn) {
    btn.title = t(inline ? MODE_LABEL.inline : MODE_LABEL.block);
    btn.innerHTML = inline ? ICON_BLOCK : ICON_INLINE;
  }
}

// Kichik ikonkalar (lucide: WrapText / Rows)
const ICON_INLINE =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="7" height="10" rx="1"/><path d="M14 9h7M14 15h7"/></svg>';
const ICON_BLOCK =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16"/><rect x="6" y="9" width="12" height="7" rx="1"/><path d="M4 20h16"/></svg>';

function imageNode(id: string, width: number | null, inline = false): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "rt-img";
  wrap.contentEditable = "false";
  wrap.dataset.img = id;
  if (width) {
    wrap.dataset.w = String(width);
    wrap.style.width = `${width}%`;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  loadAsset(id).then(
    (src) => (img.src = src),
    () => wrap.classList.add("rt-img-broken"),
  );
  const del = document.createElement("button");
  del.type = "button";
  del.className = "rt-del";
  del.title = t("Rasmni olib tashlash");
  del.textContent = "×";
  const handle = document.createElement("span");
  handle.className = "rt-handle";
  handle.title = t("O'lchamini o'zgartirish uchun torting");
  const badge = document.createElement("span");
  badge.className = "rt-size";
  badge.textContent = width ? `${width}%` : t("Avto");
  const mode = document.createElement("button");
  mode.type = "button";
  mode.className = "rt-mode";
  wrap.append(img, del, mode, handle, badge);
  setInline(wrap, inline);
  return wrap;
}

function render(root: HTMLElement, value: string) {
  root.replaceChildren();
  for (const p of parseContent(value)) {
    if (p.kind === "text") root.append(document.createTextNode(p.value));
    else if (p.kind === "math") root.append(mathNode(p.value));
    else root.append(imageNode(p.id, p.width, p.inline));
  }
}

function serialize(root: HTMLElement): string {
  let out = "";
  const walk = (node: Node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) {
        out += (n.textContent ?? "").replace(/ /g, " ").replace(/​/g, "");
      } else if (n instanceof HTMLElement) {
        if (n.dataset.math !== undefined) out += `$${n.dataset.math}$`;
        else if (n.dataset.img) out += imageToken(n.dataset.img, n.dataset.w ? Number(n.dataset.w) : null, !!n.dataset.inline);
        else if (n.tagName === "BR") out += "\n";
        else if (n.tagName === "DIV" || n.tagName === "P") {
          // Chrome Enter da yangi qatorni <div> ga o'raydi
          if (out && !out.endsWith("\n")) out += "\n";
          walk(n);
        } else walk(n);
      }
    }
  };
  walk(root);
  return out.replace(/\n+$/, "");
}

function imageSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = url;
  });
}

// ---------------------------------------------------------------- Muharrir
/** Savol yoki javob muharriri: matn, formula va rasm bir joyda, tayyor ko'rinishda.
 *  Rasmni burchagidan tortib kattalashtirish/kichraytirish mumkin. */
export function ContentEditor({
  value,
  onChange,
  placeholder,
  minRows = 1,
  invalid,
  autoFocus,
  onSubmitShortcut,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  minRows?: number;
  invalid?: boolean;
  autoFocus?: boolean;
  onSubmitShortcut?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const lastValue = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const toast = useToast();
  const [formula, setFormula] = useState<{ latex: string; node: HTMLElement | null } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [empty, setEmpty] = useState(!value);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  // Tashqaridan kelgan qiymat (yangi savol, tahrirlash) — DOM ni qayta quramiz
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value === lastValue.current) return;
    render(el, value);
    lastValue.current = value;
    setEmpty(!value);
  }, [value]);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
    // Kursor joyini eslab qolamiz: tugma bosilganda fokus muharrirdan chiqadi
    const onSel = () => {
      const sel = document.getSelection();
      if (sel && sel.rangeCount && ref.current?.contains(sel.anchorNode)) savedRange.current = sel.getRangeAt(0).cloneRange();
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const v = serialize(el);
    lastValue.current = v;
    setEmpty(!v);
    changeRef.current(v);
  };

  const insertNode = (node: HTMLElement) => {
    const el = ref.current!;
    let range = savedRange.current;
    if (!range || !el.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    range.insertNode(node);
    // Kursorni qo'shilgan elementdan keyinga qo'yamiz
    const after = document.createTextNode("​");
    node.after(after);
    const sel = document.getSelection()!;
    const r = document.createRange();
    r.setStart(after, 1);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
    el.focus();
    emit();
  };

  const upload = async (f: File) => {
    if (!f.type.startsWith("image/")) {
      toast(t("Faqat rasm yuklash mumkin."), "error");
      return;
    }
    setUploading(true);
    try {
      const [id, size] = await Promise.all([uploadImage(f), imageSize(f)]);
      // Avtomatik o'lcham: matn kengligidan oshmasin va balandligi ~180px dan katta bo'lmasin
      const boxW = (ref.current?.clientWidth ?? 600) - 28;
      let width: number | null = null;
      if (size.w && size.h) {
        const shownW = Math.min(size.w, boxW, (size.w * DEFAULT_MAX_H) / size.h);
        width = Math.max(MIN_W, Math.min(100, Math.round((shownW / boxW) * 100)));
      }
      insertNode(imageNode(id, width));
    } catch (e) {
      toast(t((e as Error).message), "error");
    } finally {
      setUploading(false);
    }
  };

  // Rasm o'lchamini sichqoncha bilan o'zgartirish
  const startResize = (wrap: HTMLElement, e: React.PointerEvent) => {
    e.preventDefault();
    const box = ref.current!;
    const boxW = box.clientWidth - 28;
    const startX = e.clientX;
    const startW = wrap.getBoundingClientRect().width;
    const badge = wrap.querySelector<HTMLElement>(".rt-size");
    wrap.classList.add("rt-resizing");
    const move = (ev: PointerEvent) => {
      const w = Math.max(MIN_W, Math.min(100, Math.round(((startW + ev.clientX - startX) / boxW) * 100)));
      wrap.style.width = `${w}%`;
      wrap.dataset.w = String(w);
      if (badge) badge.textContent = `${w}%`;
    };
    const up = () => {
      wrap.classList.remove("rt-resizing");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      emit();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div>
      <div
        className={clsx(
          "rounded-xl border bg-surface transition focus-within:border-accent focus-within:ring-4 focus-within:ring-[var(--ring)]",
          invalid ? "border-danger" : "border-line",
        )}
      >
        <div
          ref={ref}
          role="textbox"
          aria-multiline="true"
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          className={clsx("rt-editor px-3.5 pt-2.5 text-sm leading-relaxed text-fg", empty && "rt-empty")}
          style={{ minHeight: `${minRows * 1.6 + 0.9}rem` }}
          onInput={emit}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              onSubmitShortcut?.();
            } else if (e.key === "Enter") {
              e.preventDefault();
              document.execCommand("insertLineBreak");
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            const img = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
            if (img) upload(img);
            else document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          onDrop={(e) => {
            const img = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
            e.preventDefault();
            if (img) upload(img);
          }}
          onPointerDown={(e) => {
            const target = e.target as HTMLElement;
            const handle = target.closest<HTMLElement>(".rt-handle");
            if (handle) startResize(handle.parentElement!, e);
          }}
          onClick={(e) => {
            const target = e.target as HTMLElement;
            const mode = target.closest<HTMLElement>(".rt-mode");
            if (mode) {
              const wrap = mode.parentElement!;
              const inline = !wrap.dataset.inline;
              setInline(wrap, inline);
              // Qatorga qo'yilganda katta rasm matnni siqib qo'ymasligi uchun kichraytiramiz
              if (inline && (!wrap.dataset.w || Number(wrap.dataset.w) > 40)) {
                wrap.dataset.w = "25";
                wrap.style.width = "25%";
                const badge = wrap.querySelector<HTMLElement>(".rt-size");
                if (badge) badge.textContent = "25%";
              }
              emit();
              return;
            }
            const del = target.closest<HTMLElement>(".rt-del");
            if (del) {
              del.parentElement!.remove();
              emit();
              return;
            }
            const img = target.closest<HTMLElement>(".rt-img");
            if (img && !target.closest(".rt-handle")) {
              // Rasmni bosganda belgilanadi: o'lcham tutqichi va o'chirish tugmasi ko'rinadi
              ref.current?.querySelectorAll(".rt-img.rt-selected").forEach((x) => x !== img && x.classList.remove("rt-selected"));
              img.classList.toggle("rt-selected");
              return;
            }
            const math = target.closest<HTMLElement>(".rt-math");
            if (math) setFormula({ latex: math.dataset.math ?? "", node: math });
          }}
        />
        <div className="flex items-center gap-1 px-2 pb-1.5 pt-1">
          <ToolButton onClick={() => setFormula({ latex: "", node: null })} icon={<Sigma />} label={t("Formula")} />
          <ToolButton onClick={() => file.current?.click()} icon={uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />} label={t("Rasm")} disabled={uploading} />
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
        </div>
      </div>
      {formula && (
        <Suspense fallback={null}>
          <FormulaDialog
            initial={formula.latex}
            onClose={() => setFormula(null)}
            onSave={(latex) => {
              if (formula.node) {
                formula.node.replaceWith(mathNode(latex));
                emit();
              } else insertNode(mathNode(latex));
              setFormula(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function ToolButton({ onClick, icon, label, disabled }: { onClick: () => void; icon: ReactNode; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted transition hover:bg-subtle hover:text-fg disabled:opacity-50 [&_svg]:size-3.5"
    >
      {icon}
      {label}
    </button>
  );
}
