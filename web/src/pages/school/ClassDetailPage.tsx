import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Archive, ArrowLeft, Award, BookOpen, Download, FileSpreadsheet, ListChecks, Pencil, Plus, Search, Trash2, UserPlus, Users } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  Avatar, Badge, Button, Card, EmptyState, ErrorBlock, Field, FormError, IconTile, Input, NumberInput, LoadingBlock, PageHeader, Progress, ProgressRing, Segmented, Select, Table, Td, Th,
} from "../../components/ui";
import { ActionMenu, ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api, download } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { certLabel } from "../../lib/certificates";
import { useDebounced } from "../../lib/hooks";
import type { ClassSubject, ImportRow, Paginated, SchoolClass, StaffUser, Student, Subject } from "../../lib/types";
import { CertificatesDialog } from "./CertificatesDialog";
import { ClassForm } from "./ClassesPage";
import { classReadiness } from "./DashboardPage";

export function ClassDetailPage() {
  const { id } = useParams();
  const classId = Number(id);
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["class", classId], queryFn: () => api<SchoolClass>(`/classes/${classId}`) });
  const canEdit = useCanEdit();
  const [tab, setTab] = useState<"students" | "plan">("students");
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const archive = useMutation({
    mutationFn: () => api(`/classes/${classId}/archive`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["classes"] });
      toast(t("Sinf arxivlandi"));
      nav("/sinflar");
    },
  });

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} />;
  const c = q.data;
  const ready = classReadiness({ id: c.id, name: c.name, students: c.students_count, subjects: c.subjects_count, subjects_with_teacher: c.subjects_with_teacher });

  return (
    <>
      <PageHeader
        back={
          <Link to="/sinflar" className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
            <ArrowLeft className="size-3.5" /> {t("Sinflar")}
          </Link>
        }
        title={c.grade ? t("{name} sinf", { name: c.name }) : c.name}
        description={t("{year} o'quv yili", { year: c.academic_year })}
        actions={
          !c.is_archived && canEdit && (
            <>
              <Button icon={<Pencil />} onClick={() => setEditing(true)}>
                {t("Tahrirlash")}
              </Button>
              <Button icon={<Archive />} onClick={() => setArchiving(true)}>
                {t("Arxivlash")}
              </Button>
            </>
          )
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <IconTile icon={<Users />} color="blue" size="lg" />
          <div>
            <div className="text-[13px] text-muted">{t("O'quvchilar")}</div>
            <div className="text-2xl font-semibold text-fg">{c.students_count}</div>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <IconTile icon={<BookOpen />} color="violet" size="lg" />
          <div>
            <div className="text-[13px] text-muted">{t("Fanlar")}</div>
            <div className="text-2xl font-semibold text-fg">
              {c.subjects_count}
              <span className="ml-2 text-sm font-normal text-muted">{t("{n} tasiga o'qituvchi biriktirilgan", { n: c.subjects_with_teacher })}</span>
            </div>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <ProgressRing value={ready} size={56} stroke={6} />
          <div>
            <div className="text-[13px] text-muted">{t("Sinf tayyorligi")}</div>
            <div className="text-sm text-fg">{ready === 100 ? t("Sinf imtihonga tayyor") : t("O'quvchi, fan va o'qituvchilarni to'ldiring")}</div>
          </div>
        </Card>
      </div>

      <div className="mb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "students", label: t("O'quvchilar ({n})", { n: c.students_count }) },
            { value: "plan", label: t("Fan rejasi") },
          ]}
        />
      </div>
      {tab === "students" ? <StudentsTab cls={c} /> : <PlanTab cls={c} />}

      {editing && <ClassForm initial={c} onClose={() => setEditing(false)} />}
      <ConfirmDialog
        open={archiving}
        onClose={() => setArchiving(false)}
        onConfirm={() => archive.mutate()}
        loading={archive.isPending}
        title={t("Sinfni arxivlash")}
        confirmLabel={t("Arxivlash")}
        text={t("Sinf ro'yxatlardan yashiriladi. O'quvchilar va natijalar o'chmaydi, sinfni keyin arxivdan qaytarish mumkin.")}
      />
    </>
  );
}

// ---------------------------------------------------------------- O'quvchilar
function invalidateClass(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ["students", "class", "classes", "dashboard"]) qc.invalidateQueries({ queryKey: [k] });
}

function StudentsTab({ cls }: { cls: SchoolClass }) {
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ["students", cls.id, q],
    queryFn: () => api<Paginated<Student>>(`/students?school_class=${cls.id}&page_size=500${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  });
  const canEdit = useCanEdit() && !cls.is_archived;
  const [form, setForm] = useState<Student | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [archive, setArchive] = useState<Student | null>(null);
  const [certs, setCerts] = useState<Student | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const archiveM = useMutation({
    mutationFn: (s: Student) => api(`/students/${s.id}/archive`, { method: "POST" }),
    onSuccess: () => {
      setArchive(null);
      invalidateClass(qc);
      toast(t("O'quvchi arxivga o'tkazildi"));
    },
  });
  const students = list.data?.results ?? [];

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input placeholder={t("Familiya yoki ism")} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9" />
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <Button size="sm" icon={<FileSpreadsheet />} onClick={() => setImporting(true)}>
              {t("Excel dan yuklash")}
            </Button>
            <Button size="sm" variant="primary" icon={<UserPlus />} onClick={() => setForm("new")}>
              {t("O'quvchi qo'shish")}
            </Button>
          </div>
        )}
      </div>
      {list.isLoading ? (
        <LoadingBlock />
      ) : list.error ? (
        <ErrorBlock error={list.error} onRetry={() => list.refetch()} />
      ) : students.length === 0 ? (
        <EmptyState
          icon={<UserPlus />}
          title={q ? t("Hech kim topilmadi") : t("Sinfda hali o'quvchi yo'q")}
          text={q ? undefined : canEdit ? t("O'quvchilarni birma-bir qo'shing yoki Excel fayldan bir yo'la yuklang.") : t("O'quvchilarni administrator kiritadi.")}
        />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="w-12">№</Th>
              <Th>{t("F.I.Sh.")}</Th>
              <Th className="w-28">{t("Jinsi")}</Th>
              <Th>{t("Telefon")}</Th>
              {canEdit && <Th className="w-12" />}
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => (
              <tr key={s.id} className="hover:bg-subtle/40">
                <Td className="text-[13px] text-muted">{i + 1}</Td>
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar name={`${s.first_name} ${s.last_name}`} size="sm" />
                    <div className="min-w-0">
                      <span className="font-medium text-fg">{s.full_name}</span>
                      {!!s.certificates?.length && (
                        <button type="button" onClick={() => setCerts(s)} className="mt-0.5 flex flex-wrap gap-1">
                          {s.certificates.map((c) => (
                            <span key={c.id} className="inline-flex items-center gap-1 rounded-md bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-accent">
                              <Award className="size-3" /> {c.subject_name}: {certLabel(c)}
                            </span>
                          ))}
                        </button>
                      )}
                    </div>
                  </div>
                </Td>
                <Td>
                  <GenderBadge g={s.gender} />
                </Td>
                <Td className="text-[13px] text-muted">{s.phone || "—"}</Td>
                {canEdit && (
                  <Td className="text-right">
                    <ActionMenu
                      items={[
                        { label: t("Tahrirlash"), icon: <Pencil />, onClick: () => setForm(s) },
                        { label: t("Sertifikatlar"), icon: <Award />, onClick: () => setCerts(s) },
                        { label: t("Arxivga o'tkazish"), icon: <Archive />, danger: true, onClick: () => setArchive(s) },
                      ]}
                    />
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {form && <StudentForm cls={cls} student={form === "new" ? null : form} onClose={() => setForm(null)} />}
      {importing && <ImportDialog cls={cls} onClose={() => setImporting(false)} />}
      {certs && <CertificatesDialog student={certs} canEdit={canEdit} onClose={() => setCerts(null)} />}
      <ConfirmDialog
        open={!!archive}
        onClose={() => setArchive(null)}
        onConfirm={() => archive && archiveM.mutate(archive)}
        loading={archiveM.isPending}
        title={t("Arxivga o'tkazish")}
        confirmLabel={t("Arxivga o'tkazish")}
        text={t("{name} sinf ro'yxatidan chiqadi. Ma'lumotlari va natijalari o'chirilmaydi.", { name: archive?.full_name ?? "" })}
      />
    </Card>
  );
}

function StudentForm({ cls, student, onClose }: { cls: SchoolClass; student: Student | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    last_name: student?.last_name ?? "",
    first_name: student?.first_name ?? "",
    middle_name: student?.middle_name ?? "",
    phone: student?.phone ?? "",
    gender: student?.gender ?? "",
  });
  const [again, setAgain] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const m = useMutation({
    mutationFn: () =>
      student ? api(`/students/${student.id}`, { method: "PATCH", body: f }) : api("/students", { method: "POST", body: { ...f, school_class: cls.id } }),
    onSuccess: () => {
      invalidateClass(qc);
      if (!student && again) {
        toast(t("{name} qo'shildi", { name: `${f.last_name} ${f.first_name}` }));
        setF({ last_name: "", first_name: "", middle_name: "", phone: "", gender: f.gender });
        first.current?.focus();
      } else onClose();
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
      title={student ? t("O'quvchini tahrirlash") : t("{name} sinfiga o'quvchi qo'shish", { name: cls.name })}
      footer={
        <>
          {!student && (
            <Button type="submit" form="student-form" onClick={() => setAgain(true)} loading={m.isPending && again}>
              {t("Saqlab, yana qo'shish")}
            </Button>
          )}
          <Button variant="primary" type="submit" form="student-form" onClick={() => setAgain(false)} loading={m.isPending && !again}>
            {t("Saqlash")}
          </Button>
        </>
      }
    >
      <form id="student-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Familiya")} error={err("last_name")}>
          <Input ref={first} value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} required />
        </Field>
        <Field label={t("Ism")} error={err("first_name")}>
          <Input value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} required />
        </Field>
        <Field label={t("Otasining ismi")}>
          <Input value={f.middle_name} onChange={(e) => setF({ ...f, middle_name: e.target.value })} />
        </Field>
        <Field label={t("Jinsi")} error={err("gender")} hint={t("Imtihonda joylashtirish uchun kerak")}>
          <Segmented
            value={f.gender || "none"}
            onChange={(v) => setF({ ...f, gender: v === "none" ? "" : (v as "m" | "f") })}
            options={[
              { value: "m", label: t("O'g'il bola") },
              { value: "f", label: t("Qiz bola") },
            ]}
          />
        </Field>
        <Field label={t("Telefon")} hint={t("Ixtiyoriy")}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+998" />
        </Field>
        {m.error instanceof ApiError && !m.error.fields && (
          <div className="sm:col-span-2">
            <FormError error={m.error} />
          </div>
        )}
      </form>
    </Dialog>
  );
}

type ImportResult = { summary: { total: number; ok: number; errors: number; duplicates: number }; rows: ImportRow[]; created?: number };

function ImportDialog({ cls, onClose }: { cls: SchoolClass; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const send = (dryRun: boolean) => {
    const fd = new FormData();
    fd.append("file", file!);
    fd.append("school_class", String(cls.id));
    fd.append("dry_run", dryRun ? "1" : "0");
    return api<ImportResult>("/students/import", { method: "POST", form: fd });
  };
  const check = useMutation({ mutationFn: () => send(true), onSuccess: setPreview });
  const commit = useMutation({
    mutationFn: () => send(false),
    onSuccess: (r) => {
      invalidateClass(qc);
      toast(t("{n} ta o'quvchi qo'shildi", { n: r.created ?? 0 }));
      onClose();
    },
  });

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={t("Excel dan o'quvchilar yuklash")}
      description={t("Hammasi {name} sinfiga qo'shiladi. Fayldagi tashkilot va sinf nomi hisobga olinmaydi.", { name: cls.name })}
      footer={
        preview ? (
          <>
            <Button onClick={() => setPreview(null)}>{t("Boshqa fayl")}</Button>
            <Button variant="primary" disabled={preview.summary.ok === 0} loading={commit.isPending} onClick={() => commit.mutate()}>
              {t("{n} ta o'quvchini qo'shish", { n: preview.summary.ok })}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>{t("Bekor qilish")}</Button>
            <Button variant="primary" disabled={!file} loading={check.isPending} onClick={() => check.mutate()}>
              {t("Tekshirish")}
            </Button>
          </>
        )
      }
    >
      {!preview ? (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-line px-6 py-12 text-center transition hover:border-accent/60 hover:bg-accent-soft/40">
            <IconTile icon={<FileSpreadsheet />} color="emerald" size="lg" />
            <span className="mt-4 text-sm font-medium text-fg">{file ? file.name : t("Excel faylni tanlang")}</span>
            <span className="mt-1 text-[13px] text-muted">{t(".xlsx yoki .xls, 5 MB gacha")}</span>
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-subtle px-4 py-3">
            <div className="text-[13px] text-muted">
              {t("Ustunlar")}: <b className="text-fg">{t("F.I.Sh. (bitta ustunda) yoki Familiya, Ism, Otasining ismi; ixtiyoriy: Jinsi, Telefon")}</b>
            </div>
            <Button size="sm" icon={<Download />} onClick={() => download("/students/import-template", "oquvchilar_shablon.xlsx")}>
              {t("Shablon")}
            </Button>
          </div>
          <FormError error={check.error} />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone="ok" dot>{t("{n} ta qo'shiladi", { n: preview.summary.ok })}</Badge>
            {preview.summary.errors > 0 && <Badge tone="danger" dot>{t("{n} ta xato", { n: preview.summary.errors })}</Badge>}
            {preview.summary.duplicates > 0 && <Badge tone="warn" dot>{t("{n} ta takror (o'tkazib yuboriladi)", { n: preview.summary.duplicates })}</Badge>}
          </div>
          <div className="max-h-[50vh] overflow-auto rounded-2xl border border-line">
            <Table>
              <thead className="sticky top-0 bg-surface">
                <tr>
                  <Th className="w-16">{t("Qator")}</Th>
                  <Th>{t("F.I.Sh.")}</Th>
                  <Th>{t("Sinf")}</Th>
                  <Th>{t("Jinsi")}</Th>
                  <Th>{t("Holat")}</Th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r) => (
                  <tr key={r.row} className={r.errors.length ? "bg-danger-soft/50" : r.duplicate ? "bg-warn-soft/50" : ""}>
                    <Td className="text-[13px] text-muted">{r.row}</Td>
                    <Td className="text-[13px]">{[r.last_name, r.first_name, r.middle_name].filter(Boolean).join(" ") || "—"}</Td>
                    <Td className="text-[13px]">{cls.name}</Td>
                    <Td>
                      <GenderBadge g={r.gender} />
                    </Td>
                    <Td className="text-[13px]">
                      {r.errors.length ? (
                        <span className="text-danger">{r.errors.map((e) => t(e)).join("; ")}</span>
                      ) : r.duplicate ? (
                        <span className="text-warn">{t("Allaqachon bor")}</span>
                      ) : (
                        <span className="text-ok">{t("Tayyor")}</span>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <FormError error={commit.error} />
        </div>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------- Fan rejasi
function PlanTab({ cls }: { cls: SchoolClass }) {
  const qc = useQueryClient();
  const toast = useToast();
  const plan = useQuery({ queryKey: ["plan", cls.id], queryFn: () => api<ClassSubject[]>(`/class-subjects?school_class=${cls.id}`) });
  const teachers = useQuery({
    queryKey: ["users", "teacher", "all"],
    queryFn: () => api<Paginated<StaffUser>>("/users?role=teacher&page_size=500"),
  });
  const canEdit = useCanEdit() && !cls.is_archived;
  const [form, setForm] = useState<ClassSubject | "new" | null>(null);
  const [remove, setRemove] = useState<ClassSubject | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["plan", cls.id] });
    qc.invalidateQueries({ queryKey: ["class"] });
    qc.invalidateQueries({ queryKey: ["classes"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const setTeacher = useMutation({
    mutationFn: ({ id, teacher }: { id: number; teacher: number | null }) => api(`/class-subjects/${id}`, { method: "PATCH", body: { teacher } }),
    onSuccess: () => {
      refresh();
      toast(t("O'qituvchi biriktirildi"));
    },
    onError: (e) => toast(t((e as Error).message), "error"),
  });
  const removeM = useMutation({
    mutationFn: (cs: ClassSubject) => api(`/class-subjects/${cs.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setRemove(null);
      refresh();
    },
  });
  const items = plan.data ?? [];
  const total = items.reduce((s, x) => s + x.question_count, 0);
  const activeTeachers = (teachers.data?.results ?? []).filter((x) => x.is_active);

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <IconTile icon={<ListChecks />} color="violet" size="sm" />
          <div className="w-56">
            <div className="mb-1.5 flex justify-between text-[13px]">
              <span className="text-muted">{t("Jami savollar")}</span>
              <span className={total > 90 ? "font-semibold text-danger" : "font-semibold text-fg"}>{total} / 90</span>
            </div>
            <Progress value={total} max={90} tone={total >= 90 ? "warn" : "accent"} />
          </div>
        </div>
        {canEdit && (
          <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setForm("new")}>
            {t("Fan qo'shish")}
          </Button>
        )}
      </div>
      {plan.isLoading ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <EmptyState icon={<BookOpen />} title={t("Fan rejasi bo'sh")} text={canEdit ? t("Sinf qaysi fanlardan test topshirishini va har bir fanga test tuzadigan o'qituvchini belgilang.") : t("Fan rejasini administrator tuzadi.")} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="w-12">№</Th>
              <Th>{t("Fan")}</Th>
              <Th>{t("Turi")}</Th>
              <Th>{t("Savollar")}</Th>
              <Th>{t("Ball")}</Th>
              <Th className="w-64">{t("O'qituvchi")}</Th>
              {canEdit && <Th className="w-12" />}
            </tr>
          </thead>
          <tbody>
            {items.map((cs, i) => (
              <tr key={cs.id}>
                <Td className="text-[13px] text-muted">{i + 1}</Td>
                <Td className="font-medium text-fg">{cs.subject_name}</Td>
                <Td>
                  <Badge tone={cs.kind === "main" ? "accent" : "neutral"}>{t(cs.kind_label)}</Badge>
                </Td>
                <Td className="text-[13px]">{cs.question_count}</Td>
                <Td className="text-[13px] text-muted">{Number(cs.points_per_question)}</Td>
                <Td>
                  {!canEdit ? (
                    <span className={clsx("text-[13px]", cs.teacher ? "text-fg" : "text-warn")}>
                      {cs.teacher_name || t("Biriktirilmagan")}
                    </span>
                  ) : (
                  <Select
                    value={cs.teacher ?? ""}
                    onChange={(e) => setTeacher.mutate({ id: cs.id, teacher: e.target.value ? Number(e.target.value) : null })}
                    className={clsx("h-9", !cs.teacher && "border-warn/60 text-warn")}
                  >
                    <option value="">{t("Biriktirilmagan")}</option>
                    {activeTeachers.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.last_name} {x.first_name}
                      </option>
                    ))}
                  </Select>
                  )}
                </Td>
                {canEdit && (
                  <Td className="text-right">
                    <ActionMenu
                      items={[
                        { label: t("Tahrirlash"), icon: <Pencil />, onClick: () => setForm(cs) },
                        { label: t("Rejadan olib tashlash"), icon: <Trash2 />, danger: true, onClick: () => setRemove(cs) },
                      ]}
                    />
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {canEdit && !teachers.isLoading && activeTeachers.length === 0 && items.length > 0 && (
        <p className="border-t border-line px-4 py-3 text-[13px] text-warn">{t("Hali o'qituvchi yo'q. Avval «O'qituvchilar» bo'limida o'qituvchi qo'shing.")}</p>
      )}
      {form && <PlanForm cls={cls} item={form === "new" ? null : form} teachers={activeTeachers} onClose={() => setForm(null)} onSaved={refresh} />}
      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        onConfirm={() => remove && removeM.mutate(remove)}
        loading={removeM.isPending}
        danger
        title={t("Fanni rejadan olib tashlash")}
        confirmLabel={t("Olib tashlash")}
        text={t("{subject} {name} sinfining fan rejasidan olib tashlanadi.", { subject: remove?.subject_name ?? "", name: cls.name })}
      />
    </Card>
  );
}

function PlanForm({
  cls,
  item,
  teachers,
  onClose,
  onSaved,
}: {
  cls: SchoolClass;
  item: ClassSubject | null;
  teachers: StaffUser[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("/subjects") });
  const [subject, setSubject] = useState<string>(item ? String(item.subject) : "");
  const [newSubject, setNewSubject] = useState("");
  const [kind, setKind] = useState<"mandatory" | "main">(item?.kind ?? "main");
  const [count, setCount] = useState(item?.question_count ?? 30);
  const [points, setPoints] = useState(item ? Number(item.points_per_question) : 1);
  const [teacher, setTeacher] = useState<string>(item?.teacher ? String(item.teacher) : "");
  const m = useMutation({
    mutationFn: async () => {
      let subjectId = Number(subject);
      if (subject === "__new") {
        const s = await api<Subject>("/subjects", { method: "POST", body: { name: newSubject } });
        subjectId = s.id;
        qc.invalidateQueries({ queryKey: ["subjects"] });
      }
      const body = {
        school_class: cls.id, subject: subjectId, kind, question_count: count, points_per_question: points,
        teacher: teacher ? Number(teacher) : null,
      };
      return item ? api(`/class-subjects/${item.id}`, { method: "PATCH", body }) : api("/class-subjects", { method: "POST", body });
    },
    onSuccess: () => {
      onSaved();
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
      title={item ? item.subject_name : t("{name}: fan qo'shish", { name: cls.name })}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" type="submit" form="plan-form" loading={m.isPending}>
            {t("Saqlash")}
          </Button>
        </>
      }
    >
      <form id="plan-form" onSubmit={submit} className="space-y-4">
        {!item && (
          <Field label={t("Fan")} error={err("subject") ?? err("name")}>
            <Select value={subject} onChange={(e) => setSubject(e.target.value)} required>
              <option value="" disabled>
                {t("Tanlang")}
              </option>
              {(subjects.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="__new">+ {t("Yangi fan")}</option>
            </Select>
          </Field>
        )}
        {subject === "__new" && (
          <Field label={t("Yangi fan nomi")}>
            <Input value={newSubject} onChange={(e) => setNewSubject(e.target.value)} required />
          </Field>
        )}
        <Field label={t("Turi")}>
          <Segmented
            value={kind}
            onChange={(v) => {
              setKind(v);
              if (!item) setCount(v === "main" ? 30 : 10);
            }}
            options={[
              { value: "mandatory", label: t("Majburiy (10 savol)") },
              { value: "main", label: t("Asosiy (30 savol)") },
            ]}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Savollar soni")} error={err("question_count")}>
            <NumberInput min={1} max={90} value={count} onValueChange={(n) => setCount(n)} />
          </Field>
          <Field label={t("Bir savol bali")} hint={t("DTM: 1,1 · 3,1 · 2,1")}>
            <NumberInput min={0.1} step={0.1} value={points} onValueChange={(n) => setPoints(n)} />
          </Field>
        </div>
        <Field label={t("Test tuzadigan o'qituvchi")} error={err("teacher")}>
          <Select value={teacher} onChange={(e) => setTeacher(e.target.value)}>
            <option value="">{t("Keyin biriktiraman")}</option>
            {teachers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.last_name} {x.first_name}
              </option>
            ))}
          </Select>
        </Field>
        {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
      </form>
    </Dialog>
  );
}

export function GenderBadge({ g }: { g: "" | "m" | "f" }) {
  if (!g) return <span className="text-xs font-medium text-warn">{t("Kiritilmagan")}</span>;
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", g === "m" ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300" : "bg-pink-50 text-pink-700 dark:bg-pink-500/15 dark:text-pink-300")}>
      {g === "m" ? t("O'g'il") : t("Qiz")}
    </span>
  );
}
