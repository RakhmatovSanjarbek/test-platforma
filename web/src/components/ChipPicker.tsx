import clsx from "clsx";
import { Check } from "lucide-react";

/** Bir nechtasini tanlash mumkin bo'lgan "chip"lar (sinflar, xonalar). */
export function ChipPicker({
  options,
  value,
  onChange,
}: {
  options: { id: number; label: string; hint?: string }[];
  value: number[];
  onChange: (v: number[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className={clsx(
              "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[13px] font-medium transition",
              on ? "border-accent bg-accent text-white" : "border-line text-fg hover:border-accent/50",
            )}
          >
            {on && <Check className="size-3.5" />}
            {o.label}
            {o.hint && <span className={on ? "text-white/75" : "text-muted"}>· {o.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
