import { useQuery } from "@tanstack/react-query";
import { BookOpen, CalendarDays, ChevronRight, ClipboardList, FileText, School, Users } from "lucide-react";
import { Link } from "react-router";
import { DeadlineText, TaskStatusBadge, VariantChip } from "../../components/exam";
import { Hero, HeroChip } from "../../components/Hero";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, Progress } from "../../components/ui";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { formatDate, todayLabel } from "../../lib/format";
import type { Assignment, MyTask } from "../../lib/types";

export function MyTestsPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["my-tasks"], queryFn: () => api<MyTask[]>("/my/tasks") });
  const assignments = useQuery({ queryKey: ["my-assignments"], queryFn: () => api<Assignment[]>("/my/assignments") });

  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const tasks = q.data ?? [];
  const overall = tasks.length ? Math.round(tasks.reduce((s, x) => s + x.percent, 0) / tasks.length) : 0;
  const exams = [...new Map(tasks.map((x) => [x.exam.id, x.exam])).values()];
  const left = tasks.filter((x) => x.status !== "finalized").length;

  return (
    <>
      <Hero
        eyebrow={todayLabel()}
        title={t("Assalomu alaykum, {name}!", { name: user?.first_name ?? "" })}
        subtitle={
          tasks.length
            ? left
              ? t("{n} ta test tayyorlanishi kerak: savollarni kiriting, o'quvchilarga variant biriktiring va yakunlang.", { n: left })
              : t("Barcha testlar yakunlandi va chop etishga tayyor. Rahmat!")
            : t("Administrator imtihon e'lon qilganda test tuzish vazifalari shu yerda chiqadi.")
        }
        percent={tasks.length ? overall : undefined}
        percentLabel={t("Testlar tayyorligi")}
      >
        {tasks.length > 0 && (
          <>
            <HeroChip icon={<CalendarDays />}>{t("{n} ta imtihon", { n: exams.length })}</HeroChip>
            <HeroChip icon={<ClipboardList />}>{t("{n} ta test", { n: tasks.length })}</HeroChip>
          </>
        )}
      </Hero>

      {tasks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title={t("Hozircha test tuzish vazifasi yo'q")}
            text={t("Administrator imtihon e'lon qilganda sizga biriktirilgan fanlar bo'yicha vazifalar shu yerda chiqadi.")}
          />
          {(assignments.data?.length ?? 0) > 0 && (
            <div className="border-t border-line px-5 py-4">
              <div className="mb-2 text-[13px] font-medium text-muted">{t("Sizga biriktirilgan fanlar")}</div>
              <div className="flex flex-wrap gap-2">
                {assignments.data!.map((a) => (
                  <Badge key={a.id} tone="neutral">
                    {a.class_name} · {a.subject}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-8">
          {exams.map((e) => (
            <section key={e.id}>
              <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-tight text-fg">{e.title}</h2>
                  <div className="mt-0.5 text-[13px] text-muted">
                    {t("Imtihon kuni")}: {formatDate(e.exam_date)}
                  </div>
                </div>
                <DeadlineText deadline={e.deadline} className="text-[13px] font-medium" />
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {tasks
                  .filter((x) => x.exam.id === e.id)
                  .map((task) => (
                    <TaskCard key={task.id} task={task} />
                  ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function TaskCard({ task }: { task: MyTask }) {
  return (
    <Link to={`/testlarim/${task.id}`} className="group block">
      <Card className="flex h-full flex-col p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-violet-500 text-sm font-semibold text-white shadow-md shadow-accent/25">
              {task.class_name}
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold tracking-tight text-fg">{task.subject}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 whitespace-nowrap text-xs text-muted">
                <span className="flex items-center gap-1">
                  <FileText className="size-3.5" /> {t("{n} savol", { n: task.question_count })}
                </span>
                <span className="flex items-center gap-1">
                  <BookOpen className="size-3.5" /> {t("{n} ta variant", { n: task.variants.length })}
                </span>
                <span className={task.students && task.assigned >= task.students ? "flex items-center gap-1 text-ok" : "flex items-center gap-1"}>
                  <Users className="size-3.5" /> {task.assigned}/{task.students}
                </span>
              </div>
            </div>
          </div>
          <TaskStatusBadge status={task.status} />
        </div>
        <div className="mt-5">
          <div className="mb-1.5 flex justify-between text-xs">
            <span className="text-muted">{t("Tayyorlik")}</span>
            <span className="font-semibold text-fg">{task.percent}%</span>
          </div>
          <Progress value={task.percent} tone="auto" />
        </div>
        <div className="mt-4 flex min-h-7 flex-wrap gap-1.5">
          {task.variants.length ? (
            task.variants.map((v) => <VariantChip key={v.id} v={v} required={task.question_count} />)
          ) : (
            <span className="text-[13px] text-muted">{t("Hali variant yaratilmagan")}</span>
          )}
        </div>
        <div className="mt-auto flex items-center justify-between pt-5 text-[13px] font-medium text-accent">
          <span className="flex items-center gap-1.5">
            <School className="size-3.5" />
            {task.status === "not_started" ? t("Test tuzishni boshlash") : task.status === "finalized" ? t("Ko'rish") : t("Davom ettirish")}
          </span>
          <ChevronRight className="size-4 transition group-hover:translate-x-0.5" />
        </div>
      </Card>
    </Link>
  );
}
