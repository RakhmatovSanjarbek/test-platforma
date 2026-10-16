import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  ArrowDown, ArrowLeft, ArrowUp, BookOpenText, Check, CircleAlert, CopyPlus, FilePlus2, FileUp, FileQuestion, Lock, Pencil, Plus, Printer, Trash2, Undo2, Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ContentEditor } from "../../components/content/ContentEditor";
import { RichText } from "../../components/content/RichText";
import { WordImportDialog } from "./WordImport";
import { AssignPanel } from "./AssignPanel";
import { DeadlineText, LEVELS, levelLabel, TaskStatusBadge, VariantChip } from "../../components/exam";
import { Badge, Button, Card, EmptyState, ErrorBlock, Field, FormError, Input, LoadingBlock, PageHeader, Progress, Segmented, Select } from "../../components/ui";
import { ActionMenu, ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import type { Passage, Question, TaskDetail, VariantDetail, VariantLevel } from "../../lib/types";

type TaskWithExam = TaskDetail;
const LETTERS = ["A", "B", "C", "D"] as const;
type Letter = (typeof LETTERS)[number];

export function TaskPage() {
  const { id } = useParams();
  const taskId = Number(id);
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ["task", taskId], queryFn: () => api<TaskWithExam>(`/tasks/${taskId}`) });

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const task = q.data;
  const tab = params.get("tab") === "students" ? "students" : "questions";
  const selected = Number(params.get("v")) || task.variants[0]?.id;
  const select = (vid: number) => setParams({ v: String(vid) }, { replace: true });
  const setTab = (x: "questions" | "students") => setParams(x === "students" ? { tab: x } : selected ? { v: String(selected) } : {}, { replace: true });

  return (
    <>
      <PageHeader
        back={
          <Link to="/testlarim" className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
            <ArrowLeft className="size-3.5" /> {t("Testlarim")}
          </Link>
        }
        title={`${task.subject} · ${t("{name} sinf", { name: task.class_name })}`}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{task.exam.title}</span>
            <DeadlineText deadline={task.exam.deadline} />
          </span>
        }
        actions={<TaskStatusBadge status={task.status} />}
      />

      <StepsCard task={task} onGo={setTab} />

      <div className="mb-4 mt-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "questions", label: t("1. Variantlar va savollar") },
            { value: "students", label: t("2. O'quvchilarga biriktirish") },
          ]}
        />
        {tab === "questions" && (
          <div className="flex flex-wrap items-center gap-2">
            {task.variants.map((v) => (
              <VariantChip key={v.id} v={v} required={task.question_count} onClick={() => select(v.id)} active={v.id === selected} />
            ))}
            {task.can_edit && (
              <Button size="sm" icon={<Plus />} onClick={() => setCreating(true)}>
                {t("Yangi variant")}
              </Button>
            )}
          </div>
        )}
      </div>

      {tab === "students" ? (
        <AssignPanel task={task} />
      ) : task.variants.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FilePlus2 />}
            title={t("Hali variant yo'q")}
            text={t("Variantga istagancha savol qo'shing — har bir o'quvchiga ulardan {n} tasi tasodifiy tushadi. Variantlarni oson, o'rta va qiyin darajalarga ajratishingiz mumkin.", {
              n: task.question_count,
            })}
            action={
              task.can_edit && (
                <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>
                  {t("Birinchi variantni yaratish")}
                </Button>
              )
            }
          />
        </Card>
      ) : (
        selected && <VariantEditor key={selected} variantId={selected} task={task} onDeleted={() => setParams({}, { replace: true })} />
      )}

      {creating && <NewVariantDialog task={task} onClose={() => setCreating(false)} onCreated={(vid) => select(vid)} />}
    </>
  );
}

/** Uch qadam: savollar -> o'quvchilarga biriktirish -> yakunlash */
function StepsCard({ task, onGo }: { task: TaskWithExam; onGo: (tab: "questions" | "students") => void }) {
  const toast = useToast();
  const refresh = useRefreshTask(task.id);
  const [confirm, setConfirm] = useState<"finalize" | "reopen" | null>(null);
  const finalized = task.status === "finalized";
  const full = task.variants.filter((v) => v.complete).length;
  const qDone = task.variants.length > 0 && full === task.variants.length;
  const aDone = task.students > 0 && task.assigned >= task.students;
  const act = useMutation({
    mutationFn: (kind: "finalize" | "reopen") => api(`/tasks/${task.id}/${kind}`, { method: "POST", body: {} }),
    onSuccess: (_, kind) => {
      setConfirm(null);
      refresh();
      toast(kind === "finalize" ? t("Test yakunlandi va chop etishga yuborildi") : t("Test qayta ochildi"));
    },
    onError: (e) => {
      setConfirm(null);
      toast(t((e as Error).message), "error");
    },
  });

  const steps = [
    {
      done: qDone,
      icon: <FileQuestion />,
      title: t("Variantlar va savollar"),
      text: task.variants.length
        ? t("{a} / {b} variant tayyor (o'quvchiga {n} ta savol tushadi)", { a: full, b: task.variants.length, n: task.question_count })
        : t("Variant yaratilmagan"),
      go: () => onGo("questions"),
    },
    {
      done: aDone,
      icon: <Users />,
      title: t("O'quvchilarga biriktirish"),
      text: task.students ? t("{a} / {b} o'quvchiga variant biriktirilgan", { a: task.assigned, b: task.students }) : t("Sinfda o'quvchi yo'q"),
      go: () => onGo("students"),
    },
  ];

  return (
    <Card className="overflow-hidden">
      {task.reopen_note && !finalized && (
        <div className="flex gap-3 border-b border-danger/20 bg-danger-soft px-5 py-3 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <div>
            <span className="font-medium">{t("Administrator testni qayta ochdi")}: </span>
            {task.reopen_note}
          </div>
        </div>
      )}
      <div className="grid gap-px bg-line md:grid-cols-3">
        {steps.map((s, i) => (
          <button key={s.title} type="button" onClick={s.go} className="flex items-start gap-3 bg-surface px-5 py-4 text-left transition hover:bg-subtle/60">
            <span className={clsx("flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4", s.done || finalized ? "bg-ok text-white" : "bg-accent-soft text-accent")}>
              {s.done || finalized ? <Check /> : s.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-fg">
                {i + 1}. {s.title}
              </span>
              <span className={clsx("mt-0.5 block text-xs", s.done || finalized ? "text-ok" : "text-muted")}>{s.text}</span>
            </span>
          </button>
        ))}
        <div className={clsx("flex flex-col justify-center gap-2 px-5 py-4", finalized ? "bg-ok-soft" : "bg-surface")}>
          {finalized ? (
            <>
              <div className="flex items-center gap-2 text-[13px] font-semibold text-ok">
                <Printer className="size-4" /> {t("Chop etishga tayyor")}
              </div>
              <div className="text-xs text-ok/80">{t("Yakunlangan: {date}", { date: formatDateTime(task.finalized_at) })}</div>
              {task.can_reopen && (
                <Button size="sm" icon={<Undo2 />} onClick={() => setConfirm("reopen")} className="self-start">
                  {t("Qayta ochish")}
                </Button>
              )}
            </>
          ) : (
            <>
              <div className="text-[13px] font-semibold text-fg">3. {t("Yakunlash")}</div>
              <Button
                variant="primary"
                icon={<Lock />}
                disabled={!task.can_edit || !qDone || !aDone}
                onClick={() => setConfirm("finalize")}
                title={!qDone || !aDone ? t("Avval 1 va 2-qadamlarni bajaring") : undefined}
                className="self-start"
              >
                {t("Yakunlash")}
              </Button>
              {(!qDone || !aDone) && <div className="text-xs text-muted">{t("Avval 1 va 2-qadamlarni bajaring")}</div>}
            </>
          )}
        </div>
      </div>
      <div className="h-1 bg-subtle">
        <div className={clsx("h-full transition-[width] duration-700", finalized ? "bg-ok" : "bg-accent")} style={{ width: `${task.percent}%` }} />
      </div>
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && act.mutate(confirm)}
        loading={act.isPending}
        title={confirm === "finalize" ? t("Testni yakunlash") : t("Qayta ochish")}
        confirmLabel={confirm === "finalize" ? t("Yakunlash") : t("Qayta ochish")}
        text={
          confirm === "finalize" ? (
            t("Test administratorga chop etish uchun yuboriladi. Savollar va biriktirishlarni endi o'zgartirib bo'lmaydi (kerak bo'lsa imtihon kunigacha qayta ochasiz).")
          ) : (
            <>
              {t("Test yana tahrirlanadigan bo'ladi va chop etishga tayyorlar ro'yxatidan chiqadi. Tuzatgach, qayta yakunlang.")}
              {!!task.booklets && (
                <span className="mt-2 block rounded-lg bg-danger/10 px-3 py-2 text-danger">
                  {task.results
                    ? t("Diqqat: {c} sinfining {b} ta kitobchasi, titullari va {r} ta skanerlangan natijasi o'chiriladi.", { c: task.class_name, b: task.booklets, r: task.results })
                    : t("Diqqat: {c} sinfining {b} ta kitobchasi va titullari o'chiriladi.", { c: task.class_name, b: task.booklets })}
                </span>
              )}
            </>
          )
        }
      />
    </Card>
  );
}

function useRefreshTask(taskId: number, variantId?: number) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["task", taskId] });
    qc.invalidateQueries({ queryKey: ["my-tasks"] });
    qc.invalidateQueries({ queryKey: ["assignments", taskId] });
    // Yakunlash/qayta ochishda barcha variantlarning "tahrirlash mumkinmi" holati o'zgaradi
    qc.invalidateQueries({ queryKey: variantId ? ["variant", variantId] : ["variant"] });
  };
}

function NewVariantDialog({ task, onClose, onCreated }: { task: TaskWithExam; onClose: () => void; onCreated: (id: number) => void }) {
  const [level, setLevel] = useState<VariantLevel>("");
  const [copy, setCopy] = useState("");
  const refresh = useRefreshTask(task.id);
  const m = useMutation({
    mutationFn: () => api<{ id: number }>(`/tasks/${task.id}/variants`, { method: "POST", body: { level, copy_from: copy || null } }),
    onSuccess: (r) => {
      refresh();
      onCreated(r.id);
      onClose();
    },
  });
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={t("Yangi variant")}
      description={t("{n}-variant yaratiladi", { n: (task.variants.at(-1)?.number ?? 0) + 1 })}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>
            {t("Yaratish")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t("Qiyinlik darajasi")} hint={t("Ixtiyoriy")}>
          <Select value={level} onChange={(e) => setLevel(e.target.value as VariantLevel)}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {t(l.label)}
              </option>
            ))}
          </Select>
        </Field>
        {task.variants.length > 0 && (
          <Field label={t("Savollardan nusxa olish")} hint={t("Mavjud variantdagi savollarni ko'chirib, keyin o'zgartirasiz")}>
            <Select value={copy} onChange={(e) => setCopy(e.target.value)}>
              <option value="">{t("Bo'sh variant")}</option>
              {task.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {t("{n}-variant", { n: v.number })} ({t("{n} savol", { n: v.questions })})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <FormError error={m.error} />
      </div>
    </Dialog>
  );
}

function VariantEditor({ variantId, task, onDeleted }: { variantId: number; task: TaskWithExam; onDeleted: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const refresh = useRefreshTask(task.id, variantId);
  const q = useQuery({ queryKey: ["variant", variantId], queryFn: () => api<VariantDetail>(`/variants/${variantId}`) });
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [removeQ, setRemoveQ] = useState<Question | null>(null);
  const [confirm, setConfirm] = useState<"delete" | null>(null);
  const [importing, setImporting] = useState(false);

  const action = useMutation({
    mutationFn: () => api(`/variants/${variantId}`, { method: "DELETE" }),
    onSuccess: () => {
      setConfirm(null);
      refresh();
      onDeleted();
      toast(t("Variant o'chirildi"));
    },
    onError: (e) => {
      setConfirm(null);
      toast(t((e as Error).message), "error");
    },
  });
  const setLevel = useMutation({
    mutationFn: (level: VariantLevel) => api(`/variants/${variantId}`, { method: "PATCH", body: { level } }),
    onSuccess: refresh,
  });
  const delQ = useMutation({
    mutationFn: (qq: Question) => api(`/questions/${qq.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemoveQ(null);
      refresh();
    },
  });
  const reorder = useMutation({
    mutationFn: (ids: number[]) => api(`/variants/${variantId}/reorder`, { method: "POST", body: { ids } }),
    onMutate: (ids) => {
      qc.setQueryData<VariantDetail>(["variant", variantId], (old) =>
        old ? { ...old, questions: ids.map((i) => old.questions.find((x) => x.id === i)!) } : old,
      );
    },
    onError: (e) => {
      toast(t((e as Error).message), "error");
      refresh();
    },
  });

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const v = q.data;
  const n = v.questions.length;
  const need = v.task.question_count;
  const summary = task.variants.find((x) => x.id === variantId);
  const needed = summary?.needed ?? need;
  const enough = n >= needed;
  const move = (idx: number, dir: -1 | 1) => {
    const ids = v.questions.map((x) => x.id);
    [ids[idx], ids[idx + dir]] = [ids[idx + dir], ids[idx]];
    reorder.mutate(ids);
  };

  return (
    <div className="space-y-4">
      {/* Holat paneli: hisoblagich va yuborish */}
      <Card className="sticky top-3 z-20 flex flex-col gap-4 p-4 shadow-md sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold text-fg">{t("{n}-variant", { n: v.number })}</span>
              {v.level && <Badge tone="neutral">{levelLabel(v.level)}</Badge>}
            </div>
            <div className="mt-2 flex w-72 items-center gap-3">
              <span className="shrink-0 text-xs text-muted">{t("Oddiy savollar")}</span>
              <Progress value={Math.min(n, needed)} max={needed || 1} tone={enough ? "ok" : "accent"} />
              <span className={clsx("shrink-0 text-sm font-semibold tabular-nums", enough ? "text-ok" : "text-fg")}>
                {n} / {needed}
              </span>
            </div>
            <div className="mt-1 text-xs text-muted">
              {t("Bazadan har bir o'quvchiga {need} ta savol tasodifiy tushadi", { need })}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {v.can_edit && (
            <div className="w-36">
              <Select value={v.level} onChange={(e) => setLevel.mutate(e.target.value as VariantLevel)} className="h-10" aria-label={t("Qiyinlik darajasi")}>
                {LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {t(l.label)}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {v.can_edit && <ActionMenu items={[{ label: t("Variantni o'chirish"), icon: <Trash2 />, danger: true, onClick: () => setConfirm("delete") }]} />}
        </div>
      </Card>

      {!v.can_edit && task.status === "finalized" && (
        <div className="flex gap-3 rounded-2xl border border-line bg-subtle/60 px-4 py-3 text-sm text-muted">
          <Lock className="mt-0.5 size-4 shrink-0" />
          {t("Test yakunlangan, savollarni faqat ko'rish mumkin.")}
        </div>
      )}

      {v.questions.map((qq, i) =>
        editing === qq.id ? (
          <QuestionEditor key={qq.id} variantId={variantId} number={i + 1} initial={qq} onDone={() => setEditing(null)} onSaved={refresh} />
        ) : (
          <QuestionCard
            key={qq.id}
            q={qq}
            number={i + 1}
            actions={
              v.can_edit && (
                <div className="flex items-center gap-0.5">
                  <IconBtn label={t("Yuqoriga")} disabled={i === 0} onClick={() => move(i, -1)} icon={<ArrowUp />} />
                  <IconBtn label={t("Pastga")} disabled={i === n - 1} onClick={() => move(i, 1)} icon={<ArrowDown />} />
                  <IconBtn label={t("Tahrirlash")} onClick={() => setEditing(qq.id)} icon={<Pencil />} />
                  <IconBtn label={t("O'chirish")} onClick={() => setRemoveQ(qq)} icon={<Trash2 />} danger />
                </div>
              )
            }
          />
        ),
      )}

      {v.can_edit &&
        (editing === "new" ? (
          <QuestionEditor variantId={variantId} number={n + 1} onDone={() => setEditing(null)} onSaved={refresh} />
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => setEditing("new")}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-6 text-sm font-medium text-muted transition hover:border-accent hover:bg-accent-soft hover:text-accent"
            >
              <Plus className="size-4" />
              {n === 0 ? t("Birinchi savolni qo'shish") : t("Savol qo'shish ({n}-savol)", { n: n + 1 })}
            </button>
            <button
              type="button"
              onClick={() => setImporting(true)}
              className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-8 py-6 text-sm font-medium text-muted transition hover:border-blue-500 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/10"
            >
              <FileUp className="size-4" />
              {t("Word dan yuklash")}
            </button>
          </div>
        ))}

      {!v.can_edit && n === 0 && (
        <Card>
          <EmptyState icon={<CopyPlus />} title={t("Variantda savol yo'q")} />
        </Card>
      )}

      <PassagesSection v={v} variantId={variantId} need={need} refresh={refresh} />

      {importing && <WordImportDialog variantId={variantId} startNumber={n + 1} onClose={() => setImporting(false)} onDone={refresh} />}
      <ConfirmDialog
        open={!!removeQ}
        onClose={() => setRemoveQ(null)}
        onConfirm={() => removeQ && delQ.mutate(removeQ)}
        loading={delQ.isPending}
        danger
        title={t("Savolni o'chirish")}
        confirmLabel={t("O'chirish")}
        text={t("Savol butunlay o'chiriladi.")}
      />
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => action.mutate()}
        loading={action.isPending}
        danger
        title={t("Variantni o'chirish")}
        confirmLabel={t("O'chirish")}
        text={
          t("{n}-variant va undagi {m} ta savol o'chiriladi.", { n: v.number, m: n }) +
          (task.variants.find((x) => x.id === v.id)?.students ? " " + t("Unga biriktirilgan o'quvchilar variantsiz qoladi.") : "")
        }
      />
    </div>
  );
}

// ---------------------------------------------------------------- Matnli topshiriqlar (Reading)
const TAKES = [3, 4, 5, 6, 7] as const;

function TakePicker({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div className="inline-flex gap-1 rounded-xl bg-subtle p-1">
      {TAKES.map((x) => (
        <button
          key={x}
          type="button"
          disabled={disabled}
          onClick={() => onChange(x)}
          className={clsx(
            "size-8 rounded-lg text-sm font-semibold transition disabled:cursor-default",
            value === x ? "bg-accent text-accent-fg shadow-sm" : "text-muted enabled:hover:bg-surface enabled:hover:text-fg",
          )}
        >
          {x}
        </button>
      ))}
    </div>
  );
}

/** Variantdagi matnlar: o'quvchiga ulardan bittasi tasodifiy tushadi — oddiy savollardan keyin, o'z savollari bilan. */
function PassagesSection({ v, variantId, need, refresh }: { v: VariantDetail; variantId: number; need: number; refresh: () => void }) {
  const [adding, setAdding] = useState(false);
  if (!v.can_edit && v.passages.length === 0) return null;
  return (
    <div className="space-y-4 pt-4">
      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-fg">
            <BookOpenText className="size-5 text-accent" /> {t("Matnli topshiriqlar (Reading)")}
            <span className="text-sm font-normal text-muted">· {t("ixtiyoriy")}</span>
          </h3>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">
            {t("Matn va unga savollar qo'shing. Bir nechta matn bo'lsa, o'quvchiga bittasi tasodifiy tushadi: avval oddiy savollar, oxirida matn va uning tanlangan sondagi savollari (o'z ichida aralashtiriladi).")}
          </p>
        </div>
        {v.can_edit && !adding && (
          <Button icon={<Plus />} onClick={() => setAdding(true)}>
            {t("Matn qo'shish")}
          </Button>
        )}
      </div>
      {adding && <PassageEditor variantId={variantId} onDone={() => setAdding(false)} onSaved={refresh} />}
      {v.passages.map((p, i) => (
        <PassageCard key={p.id} p={p} index={i} variantId={variantId} need={need} canEdit={v.can_edit} refresh={refresh} />
      ))}
    </div>
  );
}

function PassageEditor({ variantId, initial, onDone, onSaved }: { variantId: number; initial?: Passage; onDone: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [text, setText] = useState(initial?.text ?? "");
  const [take, setTake] = useState(initial?.take ?? 5);
  const m = useMutation({
    mutationFn: () =>
      initial
        ? api(`/passages/${initial.id}`, { method: "PATCH", body: { title, text, take } })
        : api(`/variants/${variantId}/passages`, { method: "POST", body: { title, text, take } }),
    onSuccess: () => {
      onSaved();
      onDone();
    },
  });
  const err = (k: string) => (m.error instanceof ApiError ? m.error.fieldError(k) : undefined);
  return (
    <Card className="space-y-4 border-accent/50 p-5 ring-4 ring-[var(--ring)]">
      <Field label={t("Sarlavha")} hint={t("Ixtiyoriy")}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("Masalan: Read the text and answer the questions")} />
      </Field>
      <div>
        <div className="mb-1.5 text-[13px] font-medium text-fg">{t("Matn")}</div>
        <ContentEditor value={text} onChange={setText} placeholder={t("Matnni shu yerga yozing yoki joylang")} minRows={8} autoFocus invalid={!!err("text")} />
        {err("text") && <p className="mt-1 text-xs text-danger">{t(err("text")!)}</p>}
      </div>
      <div>
        <div className="mb-1.5 text-[13px] font-medium text-fg">{t("Bu matndan testga nechta savol tushsin")}</div>
        <TakePicker value={take} onChange={setTake} />
      </div>
      {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button onClick={onDone}>{t("Bekor qilish")}</Button>
        <Button variant="primary" loading={m.isPending} disabled={!text.trim()} onClick={() => m.mutate()}>
          {t("Saqlash")}
        </Button>
      </div>
    </Card>
  );
}

function PassageCard({ p, index, variantId, need, canEdit, refresh }: { p: Passage; index: number; variantId: number; need: number; canEdit: boolean; refresh: () => void }) {
  const toast = useToast();
  const [editingText, setEditingText] = useState(false);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [remove, setRemove] = useState(false);
  const [removeQ, setRemoveQ] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const setTake = useMutation({
    mutationFn: (take: number) => api(`/passages/${p.id}`, { method: "PATCH", body: { take } }),
    onSuccess: refresh,
    onError: (e) => toast(t((e as Error).message), "error"),
  });
  const del = useMutation({
    mutationFn: () => api(`/passages/${p.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemove(false);
      refresh();
    },
  });
  const delQ = useMutation({
    mutationFn: (qq: Question) => api(`/questions/${qq.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemoveQ(null);
      refresh();
    },
  });
  const n = p.questions.length;
  const ok = n >= p.take;

  if (editingText) return <PassageEditor variantId={variantId} initial={p} onDone={() => setEditingText(false)} onSaved={refresh} />;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line bg-subtle/40 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-fg">
            {t("{n}-matn", { n: index + 1 })}
            {p.title && <span className="font-normal text-muted"> · {p.title}</span>}
          </div>
          <div className={clsx("text-xs", ok ? "text-ok" : "text-warn")}>
            {t("{q} ta savol · testga {k} tasi tushadi", { q: n, k: p.take })} · {t("oddiy savollardan {r} ta", { r: need - p.take })}
            {!ok && ` · ${t("yana {x} ta savol qo'shing", { x: p.take - n })}`}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <TakePicker value={p.take} onChange={(x) => x !== p.take && setTake.mutate(x)} disabled={!canEdit} />
          {canEdit && (
            <ActionMenu
              items={[
                { label: t("Matnni tahrirlash"), icon: <Pencil />, onClick: () => setEditingText(true) },
                { label: t("Matnni o'chirish"), icon: <Trash2 />, danger: true, onClick: () => setRemove(true) },
              ]}
            />
          )}
        </div>
      </div>
      <div className="px-5 py-4">
        <div className={clsx("relative text-[15px] leading-relaxed text-fg", !open && "max-h-40 overflow-hidden")}>
          <RichText value={p.text} />
          {!open && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-surface" />}
        </div>
        <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-accent hover:underline">
          {open ? t("Yig'ish") : t("To'liq ko'rish")}
        </button>
      </div>
      <div className="space-y-3 border-t border-line bg-subtle/20 p-4">
        {p.questions.map((qq, i) =>
          editing === qq.id ? (
            <QuestionEditor key={qq.id} variantId={variantId} passageId={p.id} number={i + 1} initial={qq} onDone={() => setEditing(null)} onSaved={refresh} />
          ) : (
            <QuestionCard
              key={qq.id}
              q={qq}
              number={i + 1}
              actions={
                canEdit && (
                  <div className="flex items-center gap-0.5">
                    <IconBtn label={t("Tahrirlash")} onClick={() => setEditing(qq.id)} icon={<Pencil />} />
                    <IconBtn label={t("O'chirish")} onClick={() => setRemoveQ(qq)} icon={<Trash2 />} danger />
                  </div>
                )
              }
            />
          ),
        )}
        {canEdit &&
          (editing === "new" ? (
            <QuestionEditor variantId={variantId} passageId={p.id} number={n + 1} onDone={() => setEditing(null)} onSaved={refresh} />
          ) : (
            <button
              type="button"
              onClick={() => setEditing("new")}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-4 text-sm font-medium text-muted transition hover:border-accent hover:bg-accent-soft hover:text-accent"
            >
              <Plus className="size-4" />
              {t("Matnga savol qo'shish ({n}-savol)", { n: n + 1 })}
            </button>
          ))}
      </div>
      <ConfirmDialog
        open={remove}
        onClose={() => setRemove(false)}
        onConfirm={() => del.mutate()}
        loading={del.isPending}
        danger
        title={t("Matnni o'chirish")}
        confirmLabel={t("O'chirish")}
        text={t("Matn va unga tegishli {n} ta savol o'chiriladi.", { n })}
      />
      <ConfirmDialog
        open={!!removeQ}
        onClose={() => setRemoveQ(null)}
        onConfirm={() => removeQ && delQ.mutate(removeQ)}
        loading={delQ.isPending}
        danger
        title={t("Savolni o'chirish")}
        confirmLabel={t("O'chirish")}
        text={t("Savol butunlay o'chiriladi.")}
      />
    </Card>
  );
}

function IconBtn({ label, onClick, icon, disabled, danger }: { label: string; onClick: () => void; icon: React.ReactNode; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        "rounded-lg p-1.5 text-muted transition hover:bg-subtle disabled:opacity-30 [&_svg]:size-4",
        danger ? "hover:text-danger" : "hover:text-fg",
      )}
    >
      {icon}
    </button>
  );
}

/** Tayyor savol ko'rinishi (o'qituvchi, admin va direktor uchun bir xil) */
export function QuestionCard({ q, number, actions }: { q: Question; number: number; actions?: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-[13px] font-semibold text-accent">{number}</span>
        <div className="min-w-0 flex-1 pt-0.5 text-[15px] leading-relaxed text-fg">
          <RichText value={q.text} />
        </div>
        {actions}
      </div>
      <div className="mt-3 grid gap-2 pl-10 sm:grid-cols-2">
        {LETTERS.map((L) => {
          const ok = q.correct === L;
          return (
            <div key={L} className={clsx("flex items-start gap-2.5 rounded-xl border px-3 py-2 text-sm", ok ? "border-ok/40 bg-ok-soft" : "border-line")}>
              <span className={clsx("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", ok ? "bg-ok text-white" : "bg-subtle text-muted")}>
                {L}
              </span>
              <div className="min-w-0 pt-0.5 text-fg">
                <RichText value={q[`option_${L.toLowerCase()}` as "option_a"]} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

type Draft = { text: string; option_a: string; option_b: string; option_c: string; option_d: string; correct: Letter | "" };
const EMPTY: Draft = { text: "", option_a: "", option_b: "", option_c: "", option_d: "", correct: "" };

function QuestionEditor({
  variantId,
  passageId,
  number,
  initial,
  onDone,
  onSaved,
}: {
  variantId: number;
  /** Matnga tegishli savol */
  passageId?: number;
  number: number;
  initial?: Question;
  onDone: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<Draft>(initial ? { ...initial } : EMPTY);
  const [num, setNum] = useState(number);
  const [formKey, setFormKey] = useState(0);
  const again = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [formKey]);

  const m = useMutation({
    mutationFn: () =>
      initial ? api<Question>(`/questions/${initial.id}`, { method: "PATCH", body: f }) : api<Question>(`/variants/${variantId}/questions`, { method: "POST", body: { ...f, passage: passageId ?? null } }),
    onSuccess: () => {
      onSaved();
      if (!initial && again.current) {
        toast(t("{n}-savol saqlandi", { n: num }));
        setF(EMPTY);
        setNum((x) => x + 1);
        setFormKey((k) => k + 1);
      } else onDone();
    },
  });
  const err = (k: string) => (m.error instanceof ApiError ? m.error.fieldError(k) : undefined);
  const save = (next: boolean) => {
    again.current = next;
    m.mutate();
  };

  return (
    <div ref={box}>
      <Card className="border-accent/50 p-5 ring-4 ring-[var(--ring)]">
        <div key={formKey} className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-semibold text-fg">{t("{n}-savol", { n: num })}</span>
              <span className="text-xs text-muted">{t("Formula va rasm qo'shish mumkin")}</span>
            </div>
            <ContentEditor
              value={f.text}
              onChange={(text) => setF({ ...f, text })}
              placeholder={t("Savol matnini yozing")}
              minRows={3}
              autoFocus
              invalid={!!err("text")}
              onSubmitShortcut={() => save(!initial)}
            />
            {err("text") && <p className="mt-1 text-xs text-danger">{t(err("text")!)}</p>}
          </div>
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-fg">
              {t("Javoblar")} <span className="font-normal text-muted">· {t("to'g'ri javob harfini bosing")}</span>
            </div>
            <div className="space-y-2">
              {LETTERS.map((L) => {
                const key = `option_${L.toLowerCase()}` as keyof Draft;
                const ok = f.correct === L;
                return (
                  <div key={L} className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => setF({ ...f, correct: L })}
                      title={t("To'g'ri javob")}
                      className={clsx(
                        "mt-1.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold transition",
                        ok ? "border-ok bg-ok text-white shadow-md shadow-ok/30" : "border-line text-muted hover:border-ok hover:text-ok",
                      )}
                    >
                      {L}
                    </button>
                    <div className="min-w-0 flex-1">
                      <ContentEditor
                        value={f[key]}
                        onChange={(val) => setF({ ...f, [key]: val })}
                        placeholder={t("{l} javob", { l: L })}
                        invalid={!!err(key)}
                        onSubmitShortcut={() => save(!initial)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            {(err("correct") || LETTERS.some((L) => err(`option_${L.toLowerCase()}`))) && (
              <p className="mt-1.5 text-xs text-danger">
                {t(err("correct") ?? err("option_a") ?? err("option_b") ?? err("option_c") ?? err("option_d") ?? "")}
              </p>
            )}
          </div>
          {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-muted">Ctrl/⌘ + Enter — {initial ? t("saqlash") : t("saqlash va keyingisi")}</span>
            <div className="flex gap-2">
              <Button onClick={onDone}>{initial ? t("Bekor qilish") : t("Yopish")}</Button>
              {initial ? (
                <Button variant="primary" loading={m.isPending} onClick={() => save(false)}>
                  {t("Saqlash")}
                </Button>
              ) : (
                <>
                  <Button loading={m.isPending && !again.current} onClick={() => save(false)}>
                    {t("Saqlash")}
                  </Button>
                  <Button variant="primary" loading={m.isPending && again.current} onClick={() => save(true)}>
                    {t("Saqlash va keyingisi")}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
