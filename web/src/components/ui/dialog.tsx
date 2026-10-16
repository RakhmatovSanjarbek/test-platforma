import clsx from "clsx";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t } from "../../i18n";
import { Button } from ".";

/** Modal oyna. `side` — o'ngdan chiqadigan panel (batafsil ma'lumot uchun). */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  side = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  side?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  // onClose har renderda yangi funksiya bo'lishi mumkin: effekt qayta ishlab,
  // fokusni birinchi maydonga qaytarmasligi uchun ref orqali ishlatamiz.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Birinchi maydonga fokus — agar foydalanuvchi allaqachon boshqa maydonda bo'lmasa
    const timer = setTimeout(() => {
      const root = panel.current;
      if (root && !root.contains(document.activeElement))
        root.querySelector<HTMLElement>("input, select, textarea, button[data-autofocus]")?.focus();
    }, 30);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;
  const width = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" }[size];

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm" onClick={onClose} />
      <div
        className={clsx(
          "absolute flex flex-col bg-surface shadow-2xl",
          side
            ? "inset-y-0 right-0 w-full max-w-xl border-l border-line"
            : clsx("left-1/2 top-1/2 max-h-[90vh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-line", width),
        )}
        role="dialog"
        aria-modal="true"
        ref={panel}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-fg">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          <button onClick={onClose} className="-mr-2 rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-fg" aria-label={t("Yopish")}>
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Xavfli amallar uchun tasdiq oynasi */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  text,
  confirmLabel,
  danger,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  text: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading} data-autofocus>
            {confirmLabel ?? t("Tasdiqlash")}
          </Button>
        </>
      }
    >
      <div className="text-sm text-muted">{text}</div>
    </Dialog>
  );
}

/** Uch nuqtali amallar menyusi */
export function ActionMenu({ items }: { items: ({ label: string; icon?: ReactNode; onClick: () => void; danger?: boolean } | false | null | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const visible = items.filter(Boolean) as { label: string; icon?: ReactNode; onClick: () => void; danger?: boolean }[];
  return (
    <div className="relative inline-block" ref={ref}>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-fg"
        aria-label={t("Amallar")}
      >
        <svg viewBox="0 0 16 16" className="size-4" fill="currentColor">
          <circle cx="3" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="13" cy="8" r="1.4" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 min-w-52 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-xl">
          {visible.map((it) => (
            <button
              key={it.label}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                it.onClick();
              }}
              className={clsx(
                "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-subtle",
                it.danger ? "text-danger" : "text-fg",
              )}
            >
              <span className="text-muted [&>svg]:size-4">{it.icon}</span>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
