import clsx from "clsx";
import { Languages } from "lucide-react";
import { LANGS, useLang } from "../i18n";

/** Til tanlagich: UZ | ЎЗ | RU */
export function LangSwitcher({ compact }: { compact?: boolean }) {
  const { lang, setLang } = useLang();
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
      {!compact && <Languages className="ml-1.5 mr-0.5 size-4 text-muted" />}
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          title={l.label}
          onClick={() => setLang(l.code)}
          className={clsx(
            "h-7 rounded-lg px-2 text-xs font-semibold transition",
            lang === l.code ? "bg-accent text-accent-fg shadow-sm" : "text-muted hover:bg-subtle hover:text-fg",
          )}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
