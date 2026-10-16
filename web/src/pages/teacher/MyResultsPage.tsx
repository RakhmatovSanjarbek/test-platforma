import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Trophy } from "lucide-react";
import { Link, useParams } from "react-router";
import { Badge, Card, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Progress, StatCard, Table, Td, Th } from "../../components/ui";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { MyResultItem, TaskResults } from "../../lib/types";
import { Distribution, Questions } from "../school/ExamAnalytics";

const fmt = (v: string | number) => Number(v).toLocaleString("uz", { maximumFractionDigits: 1 });

/** O'qituvchi: o'z fanlari bo'yicha imtihon natijalari (faqat ko'rish) */
export function MyResultsPage() {
  const q = useQuery({ queryKey: ["my-results"], queryFn: () => api<MyResultItem[]>("/my/results") });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const items = q.data ?? [];
  return (
    <>
      <PageHeader title={t("Natijalar")} description={t("Siz tuzgan testlar bo'yicha o'quvchilar natijasi va savollar tahlili")} />
      {items.length === 0 ? (
        <Card>
          <EmptyState icon={<Trophy />} title={t("Hali natija yo'q")} text={t("Imtihondan keyin titullar skanerlangach, natijalar shu yerda chiqadi.")} />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((x) => (
            <Link key={x.task_id} to={`/natijalarim/${x.task_id}`} className="group rounded-2xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-fg">{x.subject}</div>
                  <div className="truncate text-[13px] text-muted">
                    {x.class_name} · {x.exam.title}
                  </div>
                  <div className="text-xs text-muted">{formatDate(x.exam.exam_date)}</div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold text-fg">{fmt(x.avg_percent)}%</div>
                  <div className="text-[11px] text-muted">{t("o'rtacha")}</div>
                </div>
              </div>
              <Progress value={x.avg_percent} tone="auto" className="mt-4" />
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>{t("{a}/{b} o'quvchi skanerlangan", { a: x.scanned, b: x.students })}</span>
                <ChevronRight className="size-4 opacity-0 transition group-hover:opacity-100" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function MyTaskResultsPage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["my-task-results", id], queryFn: () => api<TaskResults>(`/my/tasks/${id}/results`) });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  return (
    <>
      <PageHeader
        back={
          <Link to="/natijalarim" className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
            <ArrowLeft className="size-3.5" /> {t("Natijalar")}
          </Link>
        }
        title={`${d.task.subject} · ${d.task.class_name}`}
        description={`${d.task.exam.title} · ${formatDate(d.task.exam.exam_date)} · ${t("{n} ta savol", { n: d.task.question_count })}`}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard icon={<Trophy />} color="blue" label={t("Skanerlangan")} value={d.summary.scanned} max={d.summary.students} hint={t("o'quvchi")} />
        <StatCard icon={<Trophy />} color="emerald" label={t("O'rtacha natija, %")} value={d.summary.avg_percent} />
        <StatCard icon={<Trophy />} color="violet" label={t("Eng yuqori natija, %")} value={d.summary.best_percent} />
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-fg">{t("Natijalar taqsimoti")}</h3>
          <p className="mb-4 text-xs text-muted">{t("Foiz oralig'i bo'yicha o'quvchilar soni")}</p>
          <Distribution values={d.distribution} />
        </Card>
        <Card className="overflow-hidden">
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>{t("O'quvchi")}</Th>
                <Th>{t("Variant")}</Th>
                <Th className="text-right">{t("To'g'ri")}</Th>
                <Th className="text-right">{t("Ball")}</Th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r, i) => (
                <tr key={r.number} className={r.result ? "" : "opacity-60"}>
                  <Td className="text-muted">{r.result ? i + 1 : "—"}</Td>
                  <Td className="font-medium text-fg">{r.student}</Td>
                  <Td>{t("{n}-variant", { n: r.variant })}</Td>
                  <Td className="text-right">
                    {r.result ? (
                      <span className="font-semibold text-fg">
                        {r.result.correct}/{r.total}
                        {r.result.adjust !== 0 && <Badge tone="accent">{r.result.adjust > 0 ? `+${r.result.adjust}` : r.result.adjust}</Badge>}
                      </span>
                    ) : (
                      <span className="text-xs text-muted">{t("Skanerlanmagan")}</span>
                    )}
                  </Td>
                  <Td className="text-right">{r.result ? fmt(r.result.score) : "—"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
      {d.questions.length > 0 && <Questions items={d.questions} />}
    </>
  );
}
