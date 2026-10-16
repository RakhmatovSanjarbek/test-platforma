import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowUpCircle, BookOpen, DoorOpen, GraduationCap, Plus, Users } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Button, Card, EmptyState, ErrorBlock, Field, FormError, Input, LoadingBlock, PageHeader, Progress, Segmented, Select } from "../../components/ui";
import { ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { currentAcademicYear } from "../../lib/format";
import { ChipPicker } from "../../components/ChipPicker";
import type { Room, SchoolClass } from "../../lib/types";
import { classReadiness } from "./DashboardPage";

const GRADE_COLORS = [
  "from-blue-500 to-indigo-500", "from-violet-500 to-fuchsia-500", "from-emerald-500 to-teal-500", "from-amber-500 to-orange-500",
  "from-rose-500 to-pink-500", "from-cyan-500 to-sky-500",
];

export function ClassesPage() {
  const canEdit = useCanEdit();
  const [archived, setArchived] = useState(false);
  const q = useQuery({ queryKey: ["classes", archived], queryFn: () => api<SchoolClass[]>(`/classes${archived ? "?archived=1" : ""}`) });
  const [creating, setCreating] = useState(false);
  const [promote, setPromote] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();

  const year = currentAcademicYear();
  const promoteM = useMutation({
    mutationFn: () => api<{ to_year: string; promoted_students: number; graduated_students: number }>("/classes/promote", { method: "POST", body: { from_year: year } }),
    onSuccess: (r) => {
      setPromote(false);
      qc.invalidateQueries({ queryKey: ["classes"] });
      toast(t("{n} o'quvchi {year} o'quv yiliga o'tkazildi, {g} bitiruvchi arxivlandi", { n: r.promoted_students, year: r.to_year, g: r.graduated_students }));
    },
    onError: (e) => {
      setPromote(false);
      toast(t((e as Error).message), "error");
    },
  });

  const groups = useMemo(() => {
    const m = new Map<string, SchoolClass[]>();
    for (const c of q.data ?? []) {
      const key = c.grade ? t("{n}-sinflar", { n: c.grade }) : t("Guruhlar");
      m.set(key, [...(m.get(key) ?? []), c]);
    }
    return [...m.entries()];
  }, [q.data]);

  const total = (q.data ?? []).reduce((s, c) => s + c.students_count, 0);

  return (
    <>
      <PageHeader
        title={t("Sinflar va o'quvchilar")}
        description={archived ? t("Arxivdagi sinflar") : t("O'quv yili: {year} · jami {n} o'quvchi", { year, n: total })}
        actions={
          <>
            <Segmented value={archived ? "a" : "c"} onChange={(v) => setArchived(v === "a")} options={[{ value: "c", label: t("Joriy") }, { value: "a", label: t("Arxiv") }]} />
            {!archived && canEdit && (
              <>
                <Button icon={<ArrowUpCircle />} onClick={() => setPromote(true)} disabled={!q.data?.length}>
                  {t("Yil oxiri")}
                </Button>
                <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>
                  {t("Yangi sinf")}
                </Button>
              </>
            )}
          </>
        }
      />

      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error ? (
        <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<GraduationCap />}
            title={archived ? t("Arxiv bo'sh") : t("Hali sinf yo'q")}
            text={archived ? undefined : canEdit ? t("Birinchi sinfni qo'shing, so'ng unga o'quvchilarni kiriting yoki Excel dan yuklang.") : t("Sinflarni administrator qo'shadi.")}
            action={!archived && canEdit && <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>{t("Yangi sinf")}</Button>}
          />
        </Card>
      ) : (
        <div className="space-y-8">
          {groups.map(([title, items]) => (
            <section key={title}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {items.map((c) => {
                  const r = classReadiness({ id: c.id, name: c.name, students: c.students_count, subjects: c.subjects_count, subjects_with_teacher: c.subjects_with_teacher });
                  return (
                    <Link
                      key={c.id}
                      to={`/sinflar/${c.id}`}
                      className="group rounded-2xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/5"
                    >
                      <div className="flex items-start justify-between">
                        <div
                          className={clsx(
                            "flex h-12 min-w-12 items-center justify-center rounded-2xl bg-gradient-to-br px-3 text-lg font-semibold text-white shadow-md",
                            GRADE_COLORS[(c.grade ?? 0) % GRADE_COLORS.length],
                          )}
                        >
                          {c.name}
                        </div>
                        <span className="text-xs text-muted">{c.academic_year}</span>
                      </div>
                      <div className="mt-4 flex gap-4 text-[13px] text-muted">
                        <span className="flex items-center gap-1.5">
                          <Users className="size-3.5" />
                          <b className="font-semibold text-fg">{c.students_count}</b>
                        </span>
                        <span className={clsx("flex items-center gap-1.5", c.subjects_count === 0 && "text-warn")}>
                          <BookOpen className="size-3.5" />
                          <b className="font-semibold">{c.subjects_count}</b> {t("fan")}
                        </span>
                        <span className={clsx("flex min-w-0 items-center gap-1.5", !c.room_names.length && "text-warn")} title={t("Imtihon xonasi")}>
                          <DoorOpen className="size-3.5 shrink-0" />
                          <span className="truncate font-semibold">{c.room_names.length ? c.room_names.join(", ") : t("xona yo'q")}</span>
                        </span>
                      </div>
                      <div className="mt-4">
                        <div className="mb-1.5 flex justify-between text-xs">
                          <span className="text-muted">{t("Tayyorlik")}</span>
                          <span className={clsx("font-semibold", r === 100 ? "text-ok" : "text-fg")}>{r}%</span>
                        </div>
                        <Progress value={r} tone="auto" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {creating && <ClassForm onClose={() => setCreating(false)} />}
      <ConfirmDialog
        open={promote}
        onClose={() => setPromote(false)}
        onConfirm={() => promoteM.mutate()}
        loading={promoteM.isPending}
        title={t("Sinflarni keyingi o'quv yiliga o'tkazish")}
        confirmLabel={t("O'tkazish")}
        text={t(
          "{year} o'quv yilidagi barcha sinflar keyingi parallelga o'tadi (7-A → 8-A), fan rejasi va o'qituvchilari bilan birga. 11-sinf o'quvchilari bitiruvchi sifatida arxivlanadi. Eski sinflar arxivda qoladi.",
          { year },
        )}
      />
    </>
  );
}

export function ClassForm({ onClose, initial }: { onClose: () => void; initial?: SchoolClass }) {
  const qc = useQueryClient();
  const [type, setType] = useState<"class" | "group">(initial && !initial.grade ? "group" : "class");
  const [grade, setGrade] = useState(String(initial?.grade ?? 5));
  const [letter, setLetter] = useState(initial?.letter ?? "");
  const [year, setYear] = useState(initial?.academic_year ?? currentAcademicYear());
  const [rooms, setRooms] = useState<number[]>(initial?.rooms ?? []);
  const roomsQ = useQuery({ queryKey: ["rooms"], queryFn: () => api<Room[]>("/rooms") });
  const m = useMutation({
    mutationFn: () => {
      const body = { grade: type === "class" ? Number(grade) : null, letter, academic_year: year, rooms };
      return initial ? api(`/classes/${initial.id}`, { method: "PATCH", body }) : api("/classes", { method: "POST", body });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["class"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["rooms"] });
      qc.invalidateQueries({ queryKey: ["seating"] });
      onClose();
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={initial ? t("Sinfni tahrirlash") : t("Yangi sinf")}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" type="submit" form="class-form" loading={m.isPending}>
            {t("Saqlash")}
          </Button>
        </>
      }
    >
      <form id="class-form" onSubmit={submit} className="space-y-4">
        <Segmented value={type} onChange={setType} options={[{ value: "class", label: t("Maktab sinfi") }, { value: "group", label: t("O'quv markaz guruhi") }]} />
        {type === "class" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Parallel")}>
              <Select value={grade} onChange={(e) => setGrade(e.target.value)}>
                {Array.from({ length: 11 }, (_, i) => i + 1).map((g) => (
                  <option key={g} value={g}>
                    {t("{n}-sinf", { n: g })}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Harf")} error={err("letter")}>
              <Input value={letter} onChange={(e) => setLetter(e.target.value)} placeholder="A" maxLength={2} required />
            </Field>
          </div>
        ) : (
          <Field label={t("Guruh nomi")} error={err("letter")}>
            <Input value={letter} onChange={(e) => setLetter(e.target.value)} placeholder={t("Masalan: Matematika-1")} required />
          </Field>
        )}
        <Field label={t("O'quv yili")} error={err("academic_year")}>
          <Input value={year} onChange={(e) => setYear(e.target.value)} placeholder="2026-2027" />
        </Field>
        <Field label={t("Imtihon xonasi")} hint={t("Imtihonda bu sinf o'quvchilari shu xona(lar)ga joylashtiriladi")} error={err("rooms")}>
          {(roomsQ.data ?? []).length ? (
            <ChipPicker options={roomsQ.data!.map((r) => ({ id: r.id, label: r.name, hint: String(r.capacity) }))} value={rooms} onChange={setRooms} />
          ) : (
            <div className="text-[13px] text-muted">
              {t("Hali xona yo'q.")}{" "}
              <Link to="/xonalar" className="font-medium text-accent hover:underline" onClick={onClose}>
                {t("Xona qo'shish")}
              </Link>
            </div>
          )}
        </Field>
        {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
      </form>
    </Dialog>
  );
}
