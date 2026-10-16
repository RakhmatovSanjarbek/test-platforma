import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, BookOpen, CalendarClock, CheckCircle2, ChevronRight, Circle, GraduationCap, Layers, Trophy, UserCog, Users } from "lucide-react";
import { Link } from "react-router";
import { Hero, HeroChip } from "../../components/Hero";
import { SupportCard } from "../../components/SupportCard";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Progress, StatCard } from "../../components/ui";
import { t } from "../../i18n";
import { StorageWarning } from "./StoragePage";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { daysUntil, formatDate, pct, todayLabel } from "../../lib/format";
import type { Dashboard } from "../../lib/types";

type ClassRow = Dashboard["class_progress"][number];

/** Sinf tayyorligi: o'quvchilar kiritilgan, fan rejasi tuzilgan, fanlarga o'qituvchi biriktirilgan */
export function classReadiness(c: ClassRow): number {
  const parts = [c.students > 0 ? 1 : 0, c.subjects > 0 ? 1 : 0, c.subjects > 0 ? c.subjects_with_teacher / c.subjects : 0];
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}

export function DashboardPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dashboard>("/dashboard") });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const isDirector = user?.role === "director";
  const days = daysUntil(d.license_end);

  // Faqat shu foydalanuvchi bajara oladigan qadamlar
  const steps: { done: boolean; text: string; to: string; hint?: string }[] = [
    ...(isDirector
      ? [{ done: d.admins > 0, text: t("Administrator qo'shing"), to: "/administratorlar" }]
      : [{ done: d.teachers > 0, text: t("O'qituvchilarni qo'shing"), to: "/oqituvchilar" }]),
    { done: d.subjects > 0, text: isDirector ? t("Fanlar ro'yxati tuzilgan") : t("Fanlar ro'yxatini tuzing"), to: "/fanlar" },
    { done: d.classes > 0, text: isDirector ? t("Sinflar yaratilgan") : t("Sinflarni yarating"), to: "/sinflar" },
    { done: d.students > 0, text: isDirector ? t("O'quvchilar kiritilgan") : t("O'quvchilarni kiriting yoki Excel dan yuklang"), to: "/sinflar" },
    {
      done: d.classes > 0 && d.classes_without_subjects === 0,
      text: isDirector ? t("Har bir sinfning fan rejasi tuzilgan") : t("Har bir sinfning fan rejasini tuzing"),
      to: "/sinflar",
      hint: d.classes_without_subjects ? t("{n} ta sinfda fan rejasi yo'q", { n: d.classes_without_subjects }) : undefined,
    },
    {
      done: d.classes > 0 && d.classes_without_subjects === 0 && d.subject_links_without_teacher === 0,
      text: isDirector ? t("Fanlarga o'qituvchi biriktirilgan") : t("Fanlarga o'qituvchi biriktiring"),
      to: "/sinflar",
      hint: d.subject_links_without_teacher
        ? t("{n} ta fanga o'qituvchi biriktirilmagan", { n: d.subject_links_without_teacher })
        : isDirector && d.teachers === 0
          ? t("Avval administrator o'qituvchilarni qo'shishi kerak")
          : undefined,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const setupPct = pct(doneCount, steps.length);
  const classes = d.class_progress;
  const avgReady = classes.length ? Math.round(classes.reduce((s, c) => s + classReadiness(c), 0) / classes.length) : 0;

  return (
    <>
      <StorageWarning />
      <Hero
        eyebrow={todayLabel()}
        title={t("Assalomu alaykum, {name}!", { name: user?.first_name ?? "" })}
        subtitle={setupPct === 100 ? t("Tizim to'liq sozlangan. Imtihonga tayyorgarlikni boshlash mumkin.") : t("Birinchi imtihongacha bir necha qadam qoldi. Quyidagi ro'yxat yo'l ko'rsatadi.")}
        percent={setupPct}
        percentLabel={t("Tizim sozlanishi")}
      >
        <HeroChip icon={<GraduationCap />}>{d.organization}</HeroChip>
        <HeroChip icon={<CalendarClock />}>{t("Litsenziya: {n} kun", { n: Math.max(days, 0) })}</HeroChip>
      </Hero>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<GraduationCap />} color="blue" label={t("O'quvchilar")} value={d.students} max={d.max_students} hint={t("Litsenziya chegarasi")} />
        <StatCard icon={<Layers />} color="violet" label={t("Sinflar")} value={d.classes} hint={t("{n} ta fan", { n: d.subjects })} />
        <StatCard
          icon={<Users />}
          color="emerald"
          label={t("O'qituvchilar")}
          value={d.teachers}
          hint={d.subject_links_without_teacher ? t("{n} ta fan o'qituvchisiz", { n: d.subject_links_without_teacher }) : t("Barcha fanlar biriktirilgan")}
        />
        {isDirector ? (
          <StatCard icon={<UserCog />} color="amber" label={t("Administratorlar")} value={d.admins} max={d.max_admins} hint={t("Litsenziya chegarasi")} />
        ) : (
          <StatCard icon={<BookOpen />} color="amber" label={t("Fanlar")} value={d.subjects} hint={t("Tashkilot fanlari")} />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="h-fit lg:col-span-3">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="text-[15px] font-semibold text-fg">{t("Sinflar tayyorligi")}</h2>
              <p className="text-[13px] text-muted">{t("O'quvchilar, fan rejasi va o'qituvchilar")}</p>
            </div>
            {classes.length > 0 && <Badge tone={avgReady === 100 ? "ok" : "accent"}>{t("O'rtacha {n}%", { n: avgReady })}</Badge>}
          </div>
          {classes.length === 0 ? (
            <EmptyState icon={<Layers />} title={t("Hali sinf yo'q")} text={t("Sinflarni yaratganingizdan keyin ularning tayyorligi shu yerda ko'rinadi.")} />
          ) : (
            <ul className="divide-y divide-line">
              {classes.map((c) => {
                const r = classReadiness(c);
                return (
                  <li key={c.id}>
                    <Link to={`/sinflar/${c.id}`} className="group flex items-center gap-4 px-5 py-3.5 hover:bg-subtle/60">
                      <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-subtle text-sm font-semibold text-fg">{c.name}</div>
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex items-center justify-between gap-3 text-[13px]">
                          <span className="truncate text-muted">
                            {t("{s} o'quvchi · {f} fan · {w}/{f} o'qituvchi", { s: c.students, f: c.subjects, w: c.subjects_with_teacher })}
                          </span>
                          <span className={clsx("font-semibold", r === 100 ? "text-ok" : "text-fg")}>{r}%</span>
                        </div>
                        <Progress value={r} tone="auto" />
                      </div>
                      <ChevronRight className="size-4 text-muted opacity-0 transition group-hover:opacity-100" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-6 lg:col-span-2">
          {d.latest_results.length > 0 && (
            <Card>
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <Trophy className="size-4 text-accent" />
                <h2 className="text-[15px] font-semibold text-fg">{t("So'nggi natijalar")}</h2>
              </div>
              <ul className="divide-y divide-line">
                {d.latest_results.map((e) => (
                  <li key={e.id}>
                    <Link to={`/imtihonlar/${e.id}/natijalar`} className="group block px-5 py-3.5 hover:bg-subtle/60">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-sm font-semibold text-fg">{e.title}</span>
                        <span className="shrink-0 text-lg font-bold text-fg">{e.avg_percent}%</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-3 text-xs text-muted">
                        <span>
                          {formatDate(e.exam_date)} · {t("{a}/{b} skanerlangan", { a: e.scanned, b: e.total })}
                        </span>
                        <span>{t("o'rtacha natija")}</span>
                      </div>
                      <Progress value={e.avg_percent} tone="auto" className="mt-2" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card>
            <div className="border-b border-line px-5 py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-fg">{t("Tizimni sozlash")}</h2>
                <span className="text-[13px] font-semibold text-accent">{setupPct}%</span>
              </div>
              {isDirector && <p className="mt-1 text-xs text-muted">{t("Administratorni o'zingiz qo'shasiz, qolgan qadamlarni administrator bajaradi.")}</p>}
              <Progress value={setupPct} tone="auto" className="mt-3" />
            </div>
            <ul className="divide-y divide-line">
              {steps.map((s) => (
                <li key={s.text}>
                  <Link to={s.to} className="group flex items-center gap-3 px-5 py-3 hover:bg-subtle/60">
                    {s.done ? <CheckCircle2 className="size-5 shrink-0 text-ok" /> : <Circle className="size-5 shrink-0 text-line" />}
                    <div className="min-w-0 flex-1">
                      <div className={s.done ? "text-[13px] text-muted line-through" : "text-[13px] font-medium text-fg"}>{s.text}</div>
                      {s.hint && !s.done && <div className="text-xs text-warn">{s.hint}</div>}
                    </div>
                    <ArrowRight className="size-4 text-muted opacity-0 transition group-hover:opacity-100" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-fg">{t("Litsenziya")}</h2>
              <Badge tone={days <= 30 ? "warn" : "ok"} dot>
                {days <= 30 ? t("Tez orada tugaydi") : t("Faol")}
              </Badge>
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <span className={clsx("text-4xl font-semibold tracking-tight", days <= 30 ? "text-warn" : "text-fg")}>{Math.max(days, 0)}</span>
              <span className="text-sm text-muted">{t("kun qoldi")}</span>
            </div>
            <p className="mt-1 text-[13px] text-muted">{t("{date} gacha amal qiladi", { date: formatDate(d.license_end) })}</p>
            <div className="mt-4 border-t border-line pt-4">
              <p className="mb-2.5 text-xs text-muted">{t("Litsenziyani uzaytirish yoki savollar uchun:")}</p>
              <SupportCard compact />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
