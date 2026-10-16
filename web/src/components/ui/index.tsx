import clsx from "clsx";
import { Loader2, RotateCw } from "lucide-react";
import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { t } from "../../i18n";

export { clsx as cn };

// ---------------------------------------------------------------- Button
type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg shadow-sm shadow-accent/25 hover:brightness-110 active:brightness-95",
  secondary: "bg-surface text-fg border border-line hover:bg-subtle",
  ghost: "text-muted hover:text-fg hover:bg-subtle",
  danger: "bg-danger text-white hover:brightness-110",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, icon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap [&_svg]:size-4",
        size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm",
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {children}
    </button>
  );
});

// ---------------------------------------------------------------- Form
const inputBase =
  "w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-fg placeholder:text-muted/70 transition focus:border-accent focus:outline-none focus:ring-4 focus:ring-[var(--ring)] disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} className={clsx(inputBase, "h-10", invalid && "border-danger", className)} {...rest} />;
  },
);

/** Son maydoni: ichida matn saqlaydi, shuning uchun to'liq o'chirib, qaytadan yozish mumkin
 *  (bo'sh maydon 0 ga aylanmaydi, "023" ham bo'lmaydi). Bo'sh qoldirilsa forma yuborilmaydi. */
export function NumberInput({
  value,
  onValueChange,
  required = true,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number | null | undefined;
  onValueChange: (n: number) => void;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const emitted = useRef(value);
  useEffect(() => {
    // Qiymat tashqaridan o'zgarsa (masalan, boshqa yozuv ochilsa) maydonni yangilaymiz
    if (value !== emitted.current) {
      emitted.current = value;
      setText(value == null ? "" : String(value));
    }
  }, [value]);
  return (
    <Input
      {...rest}
      type="text"
      inputMode="decimal"
      required={required}
      value={text}
      onChange={(e) => {
        let v = e.target.value.replace(",", ".").replace(/[^\d.]/g, "");
        v = v.replace(/^0+(?=\d)/, ""); // bosh nollarni olib tashlash
        setText(v);
        if (v !== "" && v !== "." && !Number.isNaN(Number(v))) {
          emitted.current = Number(v);
          onValueChange(Number(v));
        }
      }}
    />
  );
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return <textarea ref={ref} className={clsx(inputBase, "min-h-20 py-2", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} className={clsx(inputBase, "h-10 pr-8", className)} {...rest}>
      {children}
    </select>
  );
});

/** Maydon: sarlavha, izoh va xato. `error` serverdan kelgani uchun avtomatik tarjima qilinadi. */
export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className="mb-1.5 block text-[13px] font-medium text-fg">{label}</span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-[13px] text-danger">{t(error)}</span>
      ) : hint ? (
        <span className="mt-1.5 block text-[13px] text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

/** Ikki-uch variantdan birini tanlash */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-xl border border-line bg-subtle p-1">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            "h-8 rounded-lg px-3 text-[13px] font-medium transition",
            value === o.value ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function FormError({ error }: { error?: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return <div className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13px] text-danger">{t(msg)}</div>;
}

// ---------------------------------------------------------------- Layout
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={clsx("rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>{children}</div>;
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back}
        <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type Tone = "neutral" | "ok" | "warn" | "danger" | "accent";
const tones: Record<Tone, string> = {
  neutral: "bg-subtle text-muted",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  accent: "bg-accent-soft text-accent",
};

export function Badge({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={clsx("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone])}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("size-5 animate-spin text-muted", className)} />;
}

export function LoadingBlock() {
  return (
    <div className="flex h-48 items-center justify-center">
      <Spinner />
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      {icon && (
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent/15 to-violet-500/15 text-accent [&_svg]:size-6">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {text && <p className="mt-1.5 max-w-sm text-sm text-muted">{text}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Xatolik yuz berdi.";
  return (
    <div className="flex flex-col items-center gap-3 py-14 text-center">
      <p className="text-sm text-danger">{t(msg)}</p>
      {onRetry && (
        <Button size="sm" icon={<RotateCw />} onClick={onRetry}>
          {t("Qayta urinish")}
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Table
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">{children}</table>
    </div>
  );
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={clsx("border-b border-line bg-subtle/50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted", className)}>{children}</th>;
}
export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={clsx("border-b border-line px-4 py-3 align-middle", className)}>{children}</td>;
}

// ---------------------------------------------------------------- Progress
type BarTone = "accent" | "warn" | "danger" | "ok" | "auto";

function autoTone(p: number): Exclude<BarTone, "auto"> {
  return p >= 100 ? "ok" : "accent";
}

const barColor = { accent: "bg-accent", warn: "bg-warn", danger: "bg-danger", ok: "bg-ok" };

export function Progress({ value, max = 100, tone = "accent", className }: { value: number; max?: number; tone?: BarTone; className?: string }) {
  const p = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const c = tone === "auto" ? autoTone(p) : tone;
  return (
    <div className={clsx("h-2 w-full overflow-hidden rounded-full bg-subtle", className)}>
      <div className={clsx("h-full rounded-full transition-[width] duration-700", barColor[c])} style={{ width: `${p}%` }} />
    </div>
  );
}

/** Foiz halqasi: tayyorlikni bir qarashda ko'rsatadi */
export function ProgressRing({
  value,
  size = 88,
  stroke = 8,
  light,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  light?: boolean;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={light ? "stroke-white/20" : "stroke-subtle"} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p / 100)}
          className={clsx("transition-[stroke-dashoffset] duration-1000", light ? "stroke-white" : p >= 100 ? "stroke-ok" : "stroke-accent")}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={clsx("font-semibold tracking-tight", light ? "text-white" : "text-fg", size >= 80 ? "text-xl" : "text-sm")}>{p}%</span>
        {label && <span className={clsx("text-[10px] uppercase tracking-wide", light ? "text-white/70" : "text-muted")}>{label}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Ikonka va avatar
export type TileColor = "blue" | "violet" | "emerald" | "amber" | "rose" | "cyan" | "slate";
const tileColors: Record<TileColor, string> = {
  blue: "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300",
  violet: "bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300",
  emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
  rose: "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300",
  cyan: "bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-300",
  slate: "bg-subtle text-muted",
};

export function IconTile({ icon, color = "blue", size = "md" }: { icon: ReactNode; color?: TileColor; size?: "sm" | "md" | "lg" }) {
  return (
    <div
      className={clsx(
        "flex shrink-0 items-center justify-center rounded-xl",
        tileColors[color],
        size === "sm" && "size-8 [&_svg]:size-4",
        size === "md" && "size-10 [&_svg]:size-5",
        size === "lg" && "size-12 rounded-2xl [&_svg]:size-6",
      )}
    >
      {icon}
    </div>
  );
}

const AVATAR_COLORS: TileColor[] = ["blue", "violet", "emerald", "amber", "rose", "cyan"];

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const parts = name.trim().split(/\s+/);
  const initials = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <div
      className={clsx(
        "flex shrink-0 items-center justify-center rounded-full font-semibold",
        tileColors[AVATAR_COLORS[h % AVATAR_COLORS.length]],
        size === "sm" ? "size-8 text-[11px]" : "size-9 text-xs",
      )}
    >
      {initials || "?"}
    </div>
  );
}

/** Statistika kartasi: ikonka, qiymat va ixtiyoriy foiz chizig'i */
export function StatCard({
  icon,
  color,
  label,
  value,
  max,
  hint,
}: {
  icon: ReactNode;
  color: TileColor;
  label: string;
  value: number;
  max?: number;
  hint?: ReactNode;
}) {
  const p = max ? Math.min(100, Math.round((value / max) * 100)) : null;
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium text-muted">{label}</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-semibold leading-none tracking-tight text-fg">{value}</span>
            {max !== undefined && <span className="text-sm text-muted">/ {max}</span>}
          </div>
        </div>
        <IconTile icon={icon} color={color} />
      </div>
      {p !== null && (
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-muted">
            <span>{hint}</span>
            <span className="font-medium text-fg">{p}%</span>
          </div>
          <Progress value={p} tone={p >= 90 ? "warn" : "accent"} />
        </div>
      )}
      {p === null && hint && <div className="mt-4 text-xs text-muted">{hint}</div>}
    </Card>
  );
}
