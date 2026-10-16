import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, CalendarPlus, ChevronRight, ClipboardCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { DeadlineText } from "../../components/exam";
import { Button, Card, EmptyState, ErrorBlock, Field, FormError, Input, LoadingBlock, PageHeader, ProgressRing, Segmented } from "../../components/ui";
import { Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { formatDate } from "../../lib/format";
import type { Exam, SchoolClass } from "../../lib/types";

export function ExamsPage() {
  const canEdit = useCanEdit();
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ["exams", archived], queryFn: () => api<Exam[]>(`/exams${archived ? "?archived=1" : ""}`) });
  const exams = q.data ?? [];

  return (
    <>
      <PageHeader
        title={t("Imtihonlar")}
        description={t("Imtihon e'lon qilinganda o'qituvchilarga test tuzish vazifasi avtomatik tushadi.")}
        actions={
          <>
            <Segmented value={archived ? "a" : "c"} onChange={(v) => setArchived(v === "a")} options={[{ value: "c", label: t("Joriy") }, { value: "a", label: t("Arxiv") }]} />
            {canEdit && !archived && (
              <Button variant="primary" icon={<CalendarPlus />} onClick={() => setCreating(true)}>
                {t("Yangi imtihon")}
              </Button>
            )}
          </>
        }
      />
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error ? (
        <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
      ) : exams.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardCheck />}
            title={archived ? t("Arxiv bo'sh") : t("Hali imtihon yo'q")}
            text={
              archived
                ? undefined
                : canEdit
                  ? t("Imtihon nomi, sanasi va sinflarni tanlang. Har bir sinfning fan rejasiga ko'ra o'qituvchilarga vazifa tushadi.")
                  : t("Imtihonlarni administrator e'lon qiladi.")
            }
            action={
              canEdit &&
              !archived && (
                <Button variant="primary" icon={<CalendarPlus />} onClick={() => setCreating(true)}>
                  {t("Yangi imtihon")}
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {exams.map((e) => (
            <Link key={e.id} to={`/imtihonlar/${e.id}`} className="group block">
              <Card className="flex items-center gap-5 p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
                <ProgressRing value={e.percent} size={76} stroke={7} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-semibold tracking-tight text-fg">{e.title}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                    <CalendarDays className="size-3.5" /> {formatDate(e.exam_date)}
                  </div>
                  {!e.is_archived && <DeadlineText deadline={e.deadline} className="mt-0.5 block text-xs" />}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {e.classes.slice(0, 6).map((c) => (
                      <span key={c.id} className="rounded-md bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-muted">
                        {c.name}
                      </span>
                    ))}
                    {e.classes.length > 6 && <span className="text-[11px] text-muted">+{e.classes.length - 6}</span>}
                    <span className={clsx("ml-auto text-xs font-medium", e.tasks_ready === e.tasks_total ? "text-ok" : "text-muted")}>
                      {t("{a} / {b} test tayyor", { a: e.tasks_ready, b: e.tasks_total })}
                    </span>
                  </div>
                </div>
                <ChevronRight className="size-5 shrink-0 text-muted transition group-hover:translate-x-0.5" />
              </Card>
            </Link>
          ))}
        </div>
      )}
      {creating && <ExamForm onClose={() => setCreating(false)} />}
    </>
  );
}

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Imtihon yaratish va tahrirlash oynasi */
export function ExamForm({ exam, onClose }: { exam?: Exam; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    title: exam?.title ?? "",
    exam_date: exam?.exam_date ?? addDays(today, 14),
    deadline: exam?.deadline ?? addDays(today, 10),
  });
  const [classes, setClasses] = useState<Set<number>>(new Set(exam?.classes.map((c) => c.id) ?? []));
  const cls = useQuery({ queryKey: ["classes", false], queryFn: () => api<SchoolClass[]>("/classes") });
  const m = useMutation({
    mutationFn: () =>
      api<Exam>(exam ? `/exams/${exam.id}` : "/exams", { method: exam ? "PATCH" : "POST", body: { ...f, classes: [...classes] } }),
    onSuccess: (e) => {
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["exam", e.id] });
      toast(exam ? t("Saqlandi") : t("Imtihon e'lon qilindi. O'qituvchilarga vazifa yuborildi."));
      onClose();
      if (!exam) nav(`/imtihonlar/${e.id}`);
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const list = cls.data ?? [];
  const usable = list.filter((c) => c.subjects_count > 0);
  const toggle = (id: number) => {
    const s = new Set(classes);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setClasses(s);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={exam ? t("Imtihonni tahrirlash") : t("Yangi imtihon")}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" type="submit" form="exam-form" loading={m.isPending} disabled={classes.size === 0}>
            {exam ? t("Saqlash") : t("E'lon qilish")}
          </Button>
        </>
      }
    >
      <form id="exam-form" onSubmit={submit} className="space-y-5">
        <Field label={t("Imtihon nomi")} error={err("title")}>
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={t("Masalan: Oktabr oylik imtihoni")} required />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Imtihon kuni")} error={err("exam_date")}>
            <Input type="date" value={f.exam_date} onChange={(e) => setF({ ...f, exam_date: e.target.value })} required />
          </Field>
          <Field label={t("Testlarni topshirish muddati")} hint={t("O'qituvchilar shu kungacha variantlarni yuboradi")} error={err("deadline")}>
            <Input type="date" value={f.deadline} max={f.exam_date} onChange={(e) => setF({ ...f, deadline: e.target.value })} required />
          </Field>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium text-fg">
              {t("Sinflar")} <span className="text-muted">· {t("{n} ta tanlandi", { n: classes.size })}</span>
            </span>
            {usable.length > 0 && (
              <button
                type="button"
                className="text-[13px] font-medium text-accent hover:underline"
                onClick={() => setClasses(classes.size === usable.length ? new Set() : new Set(usable.map((c) => c.id)))}
              >
                {classes.size === usable.length ? t("Hammasini olib tashlash") : t("Hammasini tanlash")}
              </button>
            )}
          </div>
          {cls.isLoading ? (
            <LoadingBlock />
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {list.map((c) => {
                const disabled = c.subjects_count === 0;
                const on = classes.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggle(c.id)}
                    title={disabled ? t("Fan rejasi tuzilmagan") : undefined}
                    className={clsx(
                      "rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                      on ? "border-accent bg-accent-soft ring-2 ring-accent/30" : "border-line hover:border-accent/50",
                    )}
                  >
                    <div className={clsx("text-sm font-semibold", on ? "text-accent" : "text-fg")}>{c.name}</div>
                    <div className="text-[11px] text-muted">{disabled ? t("Fan rejasi yo'q") : t("{n} ta fan", { n: c.subjects_count })}</div>
                  </button>
                );
              })}
            </div>
          )}
          {err("classes") && <p className="mt-2 text-xs text-danger">{t(err("classes")!)}</p>}
        </div>
        {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
      </form>
    </Dialog>
  );
}
