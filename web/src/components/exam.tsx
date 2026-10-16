import clsx from "clsx";
import { Check, Users } from "lucide-react";
import { t } from "../i18n";
import { daysUntil, formatDate } from "../lib/format";
import type { TaskStatus, VariantLevel, VariantSummary } from "../lib/types";
import { Badge } from "./ui";

export const LEVELS: { value: VariantLevel; label: string }[] = [
  { value: "", label: "Darajasiz" },
  { value: "easy", label: "Oson" },
  { value: "medium", label: "O'rta" },
  { value: "hard", label: "Qiyin" },
];

export function levelLabel(l: VariantLevel) {
  return l ? t(LEVELS.find((x) => x.value === l)!.label) : "";
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const map: Record<TaskStatus, [Parameters<typeof Badge>[0]["tone"], string]> = {
    finalized: ["ok", "Chop etishga tayyor"],
    ready: ["accent", "Yakunlashga tayyor"],
    returned: ["danger", "Qayta ochilgan"],
    in_progress: ["accent", "Tuzilmoqda"],
    not_started: ["warn", "Boshlanmagan"],
  };
  const [tone, label] = map[status];
  return (
    <Badge tone={tone} dot>
      {t(label)}
    </Badge>
  );
}

/** Variant belgisi: "1-variant 18/30" yoki to'liq bo'lsa yashil "1-variant ✓" */
export function VariantChip({ v, required, onClick, active, showStudents }: { v: VariantSummary; required: number; onClick?: () => void; active?: boolean; showStudents?: boolean }) {
  const done = v.complete;
  const over = false;
  const need = v.needed ?? required;
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium transition",
        done ? "border-ok/30 bg-ok-soft text-ok" : over ? "border-danger/40 bg-danger/10 text-danger" : "border-line bg-surface text-fg",
        onClick && "hover:border-accent",
        active && "ring-2 ring-accent",
      )}
    >
      {t("{n}-variant", { n: v.number })}
      {done ? <Check className="size-3.5" /> : <span className={over ? "font-semibold" : "text-muted"}>{Math.min(v.questions, 999)}/{need}</span>}
      {v.passages?.length > 0 && <span className="rounded bg-current/10 px-1 text-[10px]">{t("{n} matn", { n: v.passages.length })}</span>}
      {showStudents && (
        <span className="flex items-center gap-0.5 border-l border-current/20 pl-1.5 text-muted">
          <Users className="size-3" />
          {v.students}
        </span>
      )}
    </Tag>
  );
}

export function DeadlineText({ deadline, className }: { deadline: string; className?: string }) {
  const d = daysUntil(deadline);
  return (
    <span className={clsx(d < 0 ? "text-danger" : d <= 2 ? "text-warn" : "text-muted", className)}>
      {t("Topshirish muddati")}: {formatDate(deadline)}
      {" · "}
      {d < 0 ? t("muddat o'tgan") : d === 0 ? t("bugun") : t("{n} kun qoldi", { n: d })}
    </span>
  );
}
