import type { ReactNode } from "react";
import { ProgressRing } from "./ui";

/** Bosh sahifa tepasidagi rangli blok: salom, qisqa holat va umumiy tayyorlik foizi */
export function Hero({
  title,
  subtitle,
  eyebrow,
  percent,
  percentLabel,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  percent?: number;
  percentLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--brand-1,#2f4ae0)] to-[var(--brand-2,#7c3aed)] p-6 text-white shadow-xl shadow-accent/20 sm:p-8">
      <div className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 size-72 rounded-full bg-fuchsia-400/20 blur-3xl" />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="mb-2 text-xs font-medium uppercase tracking-wider text-white/70">{eyebrow}</div>}
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-2 max-w-xl text-sm text-white/80">{subtitle}</p>}
          {children && <div className="mt-5 flex flex-wrap gap-2">{children}</div>}
        </div>
        {percent !== undefined && (
          <div className="flex items-center gap-4 rounded-2xl bg-white/10 px-5 py-4 ring-1 ring-white/20 backdrop-blur">
            <ProgressRing value={percent} light size={84} stroke={8} />
            {percentLabel && <div className="max-w-[9rem] text-sm font-medium leading-snug text-white/90">{percentLabel}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

export function HeroChip({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white ring-1 ring-white/20 [&_svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}
