import clsx from "clsx";
import { Mail, Phone, Send } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "../i18n";
import { useSupport } from "../lib/hooks";

/** Platforma egasining aloqa ma'lumotlari: telefon, Telegram, email */
export function SupportCard({ compact, light }: { compact?: boolean; light?: boolean }) {
  const q = useSupport();
  const s = q.data;
  if (!s || (!s.phone && !s.email && !s.telegram)) {
    return compact ? null : <p className="text-[13px] text-muted">{t("Aloqa ma'lumotlari hali kiritilmagan.")}</p>;
  }
  const items: { icon: ReactNode; label: string; value: string; href: string }[] = [];
  if (s.phone) items.push({ icon: <Phone />, label: t("Telefon"), value: s.phone, href: `tel:${s.phone.replace(/[^+\d]/g, "")}` });
  if (s.telegram) items.push({ icon: <Send />, label: "Telegram", value: `@${s.telegram}`, href: s.telegram_url });
  if (s.email) items.push({ icon: <Mail />, label: "Email", value: s.email, href: `mailto:${s.email}` });

  if (compact) {
    return (
      <div className="flex flex-wrap gap-2">
        {items.map((i) => (
          <a
            key={i.href}
            href={i.href}
            target={i.href.startsWith("http") ? "_blank" : undefined}
            rel="noreferrer"
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition [&_svg]:size-3.5",
              light ? "bg-white/15 text-white ring-1 ring-white/20 hover:bg-white/25" : "bg-accent-soft text-accent hover:brightness-95",
            )}
          >
            {i.icon}
            {i.value}
          </a>
        ))}
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line rounded-2xl border border-line">
      {items.map((i) => (
        <li key={i.href}>
          <a
            href={i.href}
            target={i.href.startsWith("http") ? "_blank" : undefined}
            rel="noreferrer"
            className="flex items-center gap-3 px-4 py-3 transition hover:bg-subtle/60"
          >
            <span className="flex size-9 items-center justify-center rounded-xl bg-accent-soft text-accent [&_svg]:size-4">{i.icon}</span>
            <span className="min-w-0">
              <span className="block text-xs text-muted">{i.label}</span>
              <span className="block truncate text-sm font-medium text-fg">{i.value}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
