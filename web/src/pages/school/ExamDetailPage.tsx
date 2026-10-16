import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RichText } from "../../components/content/RichText";
import clsx from "clsx";
import { Archive, ArchiveRestore, ArrowLeft, BookOpenText, CalendarDays, CheckCircle2, FileBarChart, Hourglass, Pencil, Printer, ScanLine, Sparkles, Trash2, Trophy, Undo2, Users, UserX } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { DeadlineText, levelLabel, TaskStatusBadge, VariantChip } from "../../components/exam";
import {
  Badge, Button, Card, EmptyState, ErrorBlock, Field, FormError, LoadingBlock, PageHeader, Progress, ProgressRing, Segmented, StatCard, Table, Td, Textarea, Th,
} from "../../components/ui";
import { ActionMenu, ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { formatDate } from "../../lib/format";
import type { Exam, PrintState, TestTask, VariantDetail } from "../../lib/types";
import { QuestionCard } from "../teacher/TaskPage";
import { ExamForm } from "./ExamsPage";
import { SeatingCard } from "./SeatingCard";

type Filter = "all" | "open" | "ready";

export function ExamDetailPage() {
  const { id } = useParams();
  const examId = Number(id);
  const canEdit = useCanEdit();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const q = useQuery({ queryKey: ["exam", examId], queryFn: () => api<Exam>(`/exams/${examId}`) });
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [preview, setPreview] = useState<number | null>(null);
  const [reopen, setReopen] = useState<TestTask | null>(null);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  const act = useMutation({
    mutationFn: (kind: "archive" | "restore" | "delete") =>
      kind === "delete"
        ? api(`/exams/${examId}`, { method: "DELETE" })
        : api(`/exams/${examId}/archive`, { method: "POST", body: { restore: kind === "restore" } }),
    onSuccess: (_, kind) => {
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["exam", examId] });
      if (kind === "delete") {
        toast(t("Imtihon o'chirildi"));
        nav("/imtihonlar");
      } else toast(kind === "archive" ? t("Imtihon arxivlandi") : t("Imtihon arxivdan chiqarildi"));
    },
    onError: (e) => {
      setConfirm(null);
      toast(t((e as Error).message), "error");
    },
  });

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const tasks = e.tasks ?? [];
  const shown = tasks.filter((x) => (filter === "all" ? true : filter === "ready" ? x.status === "finalized" : x.status !== "finalized"));
  const byClass = [...new Map(shown.map((x) => [x.class_id, x.class_name])).entries()];
  const noTeacher = tasks.filter((x) => !x.teacher).length;
  const unassigned = tasks.reduce((n, x) => n + Math.max(0, x.students - x.assigned), 0);
  const notStarted = tasks.filter((x) => x.status === "not_started").length;

  return (
    <>
      <PageHeader
        back={
          <Link to="/imtihonlar" className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
            <ArrowLeft className="size-3.5" /> {t("Imtihonlar")}
          </Link>
        }
        title={
          <span className="flex items-center gap-2">
            {e.title}
            {e.is_archived && <Badge tone="neutral">{t("Arxivda")}</Badge>}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-3.5" /> {t("Imtihon kuni")}: {formatDate(e.exam_date)}
            </span>
            {!e.is_archived && <DeadlineText deadline={e.deadline} />}
          </span>
        }
        actions={
          <>
            <Link to={`/imtihonlar/${examId}/natijalar`}>
              <Button icon={<Trophy />}>{t("Natijalar")}</Button>
            </Link>
            {canEdit && (
            <>
              {!e.is_archived && (
                <Button icon={<Pencil />} onClick={() => setEditing(true)}>
                  {t("Tahrirlash")}
                </Button>
              )}
              <ActionMenu
                items={[
                  e.is_archived
                    ? { label: t("Arxivdan chiqarish"), icon: <ArchiveRestore />, onClick: () => act.mutate("restore") }
                    : { label: t("Arxivlash"), icon: <Archive />, onClick: () => setConfirm("archive") },
                  { label: t("O'chirish"), icon: <Trash2 />, danger: true, onClick: () => setConfirm("delete") },
                ]}
              />
            </>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-4 p-5">
          <ProgressRing value={e.percent} size={64} stroke={6} />
          <div>
            <div className="text-[13px] text-muted">{t("Chop etishga tayyor")}</div>
            <div className="mt-0.5 text-lg font-semibold text-fg">{t("{a} / {b} test", { a: e.tasks_ready, b: e.tasks_total })}</div>
          </div>
        </Card>
        <StatCard label={t("Boshlanmagan")} value={notStarted} icon={<Hourglass />} color="amber" hint={t("Hali variant yaratilmagan testlar")} />
        <StatCard label={t("Variantsiz o'quvchilar")} value={unassigned} icon={<Users />} color="rose" hint={unassigned ? t("O'qituvchi variant biriktirishi kerak") : t("Hammasiga biriktirilgan")} />
        <StatCard label={t("O'qituvchisiz")} value={noTeacher} icon={<UserX />} color="slate" hint={noTeacher ? t("Sinf fan rejasida o'qituvchi biriktiring") : t("Hammasiga biriktirilgan")} />
      </div>

      <SeatingCard examId={examId} canEdit={canEdit && !e.is_archived} />

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-fg">{t("Sinflar bo'yicha")}</h2>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t("Hammasi") },
            { value: "open", label: t("Tayyor emas") },
            { value: "ready", label: t("Tayyor") },
          ]}
        />
      </div>

      {byClass.length === 0 ? (
        <Card>
          <EmptyState icon={<CheckCircle2 />} title={filter === "open" ? t("Barcha testlar tayyor") : t("Hech narsa topilmadi")} />
        </Card>
      ) : (
        <div className="space-y-5">
          {byClass.map(([cid, cname]) => {
            const rows = shown.filter((x) => x.class_id === cid);
            const all = tasks.filter((x) => x.class_id === cid);
            const p = Math.round(all.reduce((s, x) => s + x.percent, 0) / all.length);
            return (
              <Card key={cid}>
                <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-violet-500 text-[13px] font-semibold text-white">
                      {cname}
                    </div>
                    <div className="text-[13px] text-muted">{t("{a} / {b} test chop etishga tayyor", { a: all.filter((x) => x.status === "finalized").length, b: all.length })}</div>
                  </div>
                  <div className="flex w-44 items-center gap-3">
                    <Progress value={p} tone="auto" />
                    <span className="w-10 shrink-0 text-right text-sm font-semibold text-fg">{p}%</span>
                  </div>
                </div>
                <PrintBar examId={examId} state={e.print?.find((x) => x.class_id === cid)} canEdit={canEdit && !e.is_archived} />
                <Table>
                  <thead>
                    <tr>
                      <Th>{t("Fan")}</Th>
                      <Th>{t("O'qituvchi")}</Th>
                      <Th>{t("Variantlar")}</Th>
                      <Th className="w-28">{t("O'quvchilar")}</Th>
                      <Th className="w-36">{t("Tayyorlik")}</Th>
                      <Th className="w-44">{t("Holat")}</Th>
                      {canEdit && <Th className="w-12" />}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((x) => (
                      <TaskRow key={x.id} task={x} onPreview={setPreview} onReopen={canEdit && !e.is_archived ? setReopen : undefined} />
                    ))}
                  </tbody>
                </Table>
              </Card>
            );
          })}
        </div>
      )}

      {editing && <ExamForm exam={e} onClose={() => setEditing(false)} />}
      {preview && <VariantPreview id={preview} onClose={() => setPreview(null)} />}
      {reopen && <ReopenDialog task={reopen} examId={examId} onClose={() => setReopen(null)} />}
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && act.mutate(confirm)}
        loading={act.isPending}
        danger={confirm === "delete"}
        title={confirm === "delete" ? t("Imtihonni o'chirish") : t("Arxivlash")}
        confirmLabel={confirm === "delete" ? t("O'chirish") : t("Arxivlash")}
        text={
          confirm === "delete"
            ? t("Faqat savol kiritilmagan imtihonni o'chirish mumkin. Aks holda arxivlang.")
            : t("Imtihon o'qituvchilar ro'yxatidan yo'qoladi. Testlar saqlanib qoladi.")
        }
      />
    </>
  );
}

function TaskRow({ task, onPreview, onReopen }: { task: TestTask; onPreview: (id: number) => void; onReopen?: (t: TestTask) => void }) {
  const allAssigned = task.students > 0 && task.assigned >= task.students;
  return (
    <tr className="hover:bg-subtle/40">
      <Td>
        <div className="font-medium text-fg">{task.subject}</div>
        <div className="text-xs text-muted">{t("{n} savol", { n: task.question_count })}</div>
      </Td>
      <Td className="text-[13px]">{task.teacher ? task.teacher.full_name : <span className="text-warn">{t("Biriktirilmagan")}</span>}</Td>
      <Td>
        <div className="flex flex-wrap gap-1.5">
          {task.variants.length ? (
            task.variants.map((v) => <VariantChip key={v.id} v={v} required={task.question_count} onClick={() => onPreview(v.id)} showStudents />)
          ) : (
            <span className="text-[13px] text-muted">—</span>
          )}
        </div>
      </Td>
      <Td>
        <span className={clsx("inline-flex items-center gap-1 text-[13px] font-medium", allAssigned ? "text-ok" : task.assigned ? "text-fg" : "text-muted")}>
          <Users className="size-3.5" /> {task.assigned}/{task.students}
        </span>
      </Td>
      <Td>
        <div className="flex items-center gap-2">
          <Progress value={task.percent} tone="auto" />
          <span className="w-9 shrink-0 text-right text-xs font-semibold text-fg">{task.percent}%</span>
        </div>
      </Td>
      <Td>
        <TaskStatusBadge status={task.status} />
        {task.status === "returned" && task.reopen_note && <div className="mt-1 line-clamp-2 text-xs text-muted">{task.reopen_note}</div>}
      </Td>
      {onReopen !== undefined && (
        <Td className="text-right">
          {task.status === "finalized" && <ActionMenu items={[{ label: t("Qayta ochish (o'qituvchiga)"), icon: <Undo2 />, onClick: () => onReopen(task) }]} />}
        </Td>
      )}
    </tr>
  );
}

/** Yakunlangan testni o'qituvchiga qayta ochish (masalan, xato topilsa) */
function ReopenDialog({ task, examId, onClose }: { task: TestTask; examId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [note, setNote] = useState("");
  const m = useMutation({
    mutationFn: () => api(`/tasks/${task.id}/reopen`, { method: "POST", body: { note } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exam", examId] });
      qc.invalidateQueries({ queryKey: ["exams"] });
      toast(t("Test o'qituvchiga qayta ochildi"));
      onClose();
    },
  });
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={t("Qayta ochish")}
      description={`${task.class_name} · ${task.subject}`}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="danger" icon={<Undo2 />} disabled={!note.trim()} loading={m.isPending} onClick={() => m.mutate()}>
            {t("Qayta ochish")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13px] text-muted">{t("Test chop etishga tayyorlar ro'yxatidan chiqadi. O'qituvchi tuzatib, qayta yakunlaydi.")}</p>
        {!!task.booklets && (
          <p className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-[13px] text-danger">
            {task.results
              ? t("Qayta ochilishi bilan {c} sinfining {b} ta kitobchasi, titullari va {r} ta skanerlangan natijasi darhol o'chiriladi. O'qituvchi qayta yuborgach, kitobchalarni yangidan yaratib, chop etish va skanerlash kerak bo'ladi.", { c: task.class_name, b: task.booklets, r: task.results })
              : t("Qayta ochilishi bilan {c} sinfining {b} ta kitobchasi va titullari darhol o'chiriladi. O'qituvchi qayta yuborgach, kitobchalarni yangidan yaratib, chop etish kerak bo'ladi.", { c: task.class_name, b: task.booklets })}
          </p>
        )}
        <Field label={t("Sabab")} hint={t("O'qituvchi shu izohni ko'radi")}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Masalan: 2-variantda 12-savolning javobi noto'g'ri")} autoFocus />
        </Field>
        <FormError error={m.error} />
      </div>
    </Dialog>
  );
}

/** Variantni ko'rish (admin va direktor, faqat o'qish) */
function VariantPreview({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery({ queryKey: ["variant", id], queryFn: () => api<VariantDetail>(`/variants/${id}`) });
  const v = q.data;
  return (
    <Dialog
      open
      side
      onClose={onClose}
      title={v ? `${v.task.subject} · ${v.task.class_name} · ${t("{n}-variant", { n: v.number })}` : "…"}
      description={v && [v.level && levelLabel(v.level), t("{n} savol", { n: v.questions.length }), v.passages.length ? t("{n} matn", { n: v.passages.length }) : ""].filter(Boolean).join(" · ")}
    >
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error || !v ? (
        <ErrorBlock error={q.error} />
      ) : v.questions.length === 0 && v.passages.length === 0 ? (
        <EmptyState title={t("Variantda savol yo'q")} />
      ) : (
        <div className="space-y-3">
          {v.questions.map((qq, i) => (
            <QuestionCard key={qq.id} q={qq} number={i + 1} />
          ))}
          {v.passages.map((p, pi) => (
            <div key={p.id} className="space-y-3 rounded-2xl border border-line p-3">
              <div className="text-sm font-semibold text-fg">
                {t("{n}-matn", { n: pi + 1 })}
                {p.title && <span className="font-normal text-muted"> · {p.title}</span>}
                <span className="font-normal text-muted"> · {t("{q} ta savol · testga {k} tasi tushadi", { q: p.questions.length, k: p.take })}</span>
              </div>
              <div className="rounded-xl bg-subtle/50 p-3 text-[14px] leading-relaxed text-fg">
                <RichText value={p.text} />
              </div>
              {p.questions.map((qq, i) => (
                <QuestionCard key={qq.id} q={qq} number={i + 1} />
              ))}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}

/** Sinf bo'yicha chop etish: kitobchalarni tayyorlash, kitobcha va titullarni ochish */
function PrintBar({ examId, state, canEdit }: { examId: number; state?: PrintState; canEdit: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const gen = useMutation({
    mutationFn: () => api<{ created: number; updated: number; kept: number }>(`/exams/${examId}/booklets`, { method: "POST", body: { class_id: state!.class_id } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["exam", examId] });
      toast(t("Kitobchalar tayyor: {a} ta yangi, {b} ta yangilandi", { a: r.created, b: r.updated }));
    },
    onError: (err) => toast(t((err as Error).message), "error"),
  });
  if (!state) return null;
  const has = state.booklets > 0;
  const needGen = state.ready && (state.missing > 0 || state.stale > 0);
  const open = (kind: string) => window.open(`/chop/${examId}/${state.class_id}/${kind}`, "_blank");

  return (
    <div className={clsx("flex flex-col gap-3 border-b border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between", state.ready ? "bg-ok-soft/40" : "bg-subtle/40")}>
      <div className="flex items-center gap-2.5 text-[13px]">
        <Printer className={clsx("size-4 shrink-0", state.ready ? "text-ok" : "text-muted")} />
        {!state.ready ? (
          <span className="text-muted">
            {t("Chop etish: barcha testlar yakunlangach ochiladi ({a} / {b})", { a: state.finalized, b: state.tasks })}
          </span>
        ) : state.stale > 0 ? (
          <span className="font-medium text-warn">{t("{n} ta kitobcha eskirgan: test o'zgartirilgan. Yangilang va qayta chop eting.", { n: state.stale })}</span>
        ) : state.missing > 0 ? (
          <span className="text-fg">
            {has
              ? t("{n} ta o'quvchiga kitobcha yo'q (yangi qo'shilgan)", { n: state.missing })
              : t("Hammasi tayyor. Har bir o'quvchiga shaxsiy kitobcha yarating.")}
          </span>
        ) : (
          <span className="font-medium text-ok">{t("{n} ta shaxsiy kitobcha tayyor", { n: state.booklets })}</span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {needGen && canEdit && (
          <Button size="sm" variant="primary" icon={<Sparkles />} loading={gen.isPending} onClick={() => gen.mutate()}>
            {has ? t("Kitobchalarni yangilash") : t("Kitobchalarni yaratish")}
          </Button>
        )}
        {has && (
          <>
            <Button size="sm" icon={<BookOpenText />} onClick={() => open("kitobcha")}>
              {t("Kitobchalar")}
            </Button>
            <Button size="sm" icon={<ScanLine />} onClick={() => open("titul")}>
              {t("Titullar")}
            </Button>
            <Button size="sm" variant="ghost" icon={<FileBarChart />} onClick={() => open("natija")}>
              {t("Natija namunasi")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
