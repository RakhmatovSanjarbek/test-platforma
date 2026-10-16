import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge, Button, EmptyState, ErrorBlock, Field, FormError, Input, LoadingBlock, Select } from "../../components/ui";
import { ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useDebounced } from "../../lib/hooks";
import type { Certificate, ClassSubject, Paginated, Student, Subject } from "../../lib/types";

const fmt = (v: number) => v.toLocaleString("uz", { maximumFractionDigits: 2 });

/** Sertifikat o'zgarganda natijalar qayta hisoblanadi — tegishli ro'yxatlarni yangilaymiz. */
export function useCertificateRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["certificates", "students", "results", "result", "analytics"]) qc.invalidateQueries({ queryKey: [key] });
  };
}

export function isExpired(c: { valid_until: string | null }) {
  return !!c.valid_until && c.valid_until < new Date().toISOString().slice(0, 10);
}

/** Tez tanlash uchun takliflar (administrator istalganini yozishi mumkin). */
const TYPE_SUGGEST = ["Milliy sertifikat", "CEFR", "IELTS", "TOEFL", "SAT", "Duolingo", "TOPIK", "HSK"];
const LEVEL_SUGGEST: Record<string, string[]> = {
  "Milliy sertifikat": ["A+", "A", "B+", "B", "C+", "C"],
  CEFR: ["C2", "C1", "B2", "B1"],
  IELTS: ["9.0", "8.5", "8.0", "7.5", "7.0", "6.5", "6.0", "5.5", "5.0", "4.5", "4.0"],
};
const round2 = (v: number) => Math.round(v * 100) / 100;

type Who = { id: number; full_name: string; class_id: number };

/** Sertifikat qo'shish yoki tahrirlash: turi, darajasi, foizi va bali — har bir o'quvchiga qo'lda.
 *  O'quvchi va fan oldindan berilishi mumkin (masalan, natija oynasidan). */
export function CertificateFormDialog({
  cert,
  student,
  subjectName,
  example,
  onClose,
}: {
  cert?: Certificate | null;
  student?: Who | null;
  subjectName?: string;
  /** Natija oynasidan: shu imtihondagi fan maksimal bali va test bo'yicha bali */
  example?: { max: number; score: number };
  onClose: () => void;
}) {
  const toast = useToast();
  const refresh = useCertificateRefresh();
  const [who, setWho] = useState<Who | null>(cert ? { id: cert.student, full_name: cert.student_name, class_id: cert.class_id } : (student ?? null));
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("/subjects") });
  const plan = useQuery({
    queryKey: ["plan", who?.class_id],
    queryFn: () => api<ClassSubject[]>(`/class-subjects?school_class=${who!.class_id}`),
    enabled: !!who?.class_id,
  });
  const [subject, setSubject] = useState(cert ? String(cert.subject) : "");
  const [name, setName] = useState(cert?.name ?? "Milliy sertifikat");
  const [level, setLevel] = useState(cert?.level ?? "");
  const [percent, setPercent] = useState(cert ? String(cert.percent) : "");
  const [validUntil, setValidUntil] = useState(cert?.valid_until ?? "");
  const [note, setNote] = useState(cert?.note ?? "");

  // Natija oynasidan ochilganda fan nomi bo'yicha tanlab qo'yamiz
  if (!subject && subjectName && subjects.data) {
    const s = subjects.data.find((x) => x.name === subjectName);
    if (s) setSubject(String(s.id));
  }
  // Fanning maksimal bali: natija oynasidan — shu imtihon bo'yicha, aks holda — sinf fan rejasidan
  const planRow = plan.data?.find((p) => String(p.subject) === subject);
  const max = example?.max ?? (planRow ? planRow.question_count * Number(planRow.points_per_question) : 0);
  const pct = Number(percent.replace(",", "."));
  const points = max && pct ? round2((max * pct) / 100) : 0;
  const setPoints = (v: string) => {
    const n = Number(v.replace(",", "."));
    if (max && n >= 0) setPercent(String(round2((Math.min(n, max) / max) * 100)));
  };
  const planIds = new Set((plan.data ?? []).map((p) => String(p.subject)));
  const subjectList = (subjects.data ?? [])
    .filter((s) => !s.is_archived || String(s.id) === subject)
    .sort((x, y) => Number(planIds.has(String(y.id))) - Number(planIds.has(String(x.id))));

  const m = useMutation({
    mutationFn: () => {
      const body = { student: who?.id, subject: Number(subject), name, level, percent: pct, valid_until: validUntil || null, note };
      return cert ? api(`/certificates/${cert.id}`, { method: "PATCH", body }) : api("/certificates", { method: "POST", body });
    },
    onSuccess: () => {
      refresh();
      toast(t("Saqlandi. Natijalar qayta hisoblandi."));
      onClose();
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  const levels = LEVEL_SUGGEST[name] ?? [];

  return (
    <Dialog
      open
      onClose={onClose}
      title={cert ? t("Sertifikatni tahrirlash") : t("Sertifikat qo'shish")}
      description={who?.full_name}
      footer={
        <>
          <Button onClick={onClose}>{t("Yopish")}</Button>
          <Button variant="primary" type="submit" form="cert-form" loading={m.isPending} disabled={!who || !subject || !name.trim() || !(pct > 0 && pct <= 100)}>
            {t("Saqlash")}
          </Button>
        </>
      }
    >
      <form id="cert-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {!who ? (
          <div className="sm:col-span-2">
            <StudentPicker onPick={(s) => setWho({ id: s.id, full_name: s.full_name, class_id: s.school_class })} />
          </div>
        ) : (
          !cert &&
          !student && (
            <div className="flex items-center justify-between rounded-xl bg-subtle px-3.5 py-2.5 text-sm sm:col-span-2">
              <b className="text-fg">{who.full_name}</b>
              <button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => setWho(null)}>
                {t("O'zgartirish")}
              </button>
            </div>
          )
        )}
        <Field label={t("Fan")} error={err("subject")} className="sm:col-span-2">
          <Select value={subject} onChange={(e) => setSubject(e.target.value)} required>
            <option value="">{t("Tanlang")}</option>
            {subjectList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Sertifikat turi")} error={err("name")}>
          <Input list="cert-types" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Masalan: Milliy sertifikat")} required />
          <datalist id="cert-types">
            {TYPE_SUGGEST.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Daraja")} hint={t("Ixtiyoriy")} error={err("level")}>
          <Input list="cert-levels" value={level} onChange={(e) => setLevel(e.target.value)} placeholder={levels.length ? levels.slice(0, 3).join(", ") : "A+"} />
          <datalist id="cert-levels">
            {levels.map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Fan balidan, %")} error={err("percent")}>
          <div className="relative">
            <Input type="number" min={0.01} max={100} step="any" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="100" className="pr-8" required />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">%</span>
          </div>
        </Field>
        <Field label={t("Beriladigan ball")} hint={max ? t("Fan maksimal bali: {m}", { m: fmt(max) }) : t("Fan sinf rejasida yo'q — foizni kiriting")}>
          <Input type="number" min={0} step="any" disabled={!max} value={points ? String(points) : ""} onChange={(e) => setPoints(e.target.value)} placeholder="—" />
        </Field>
        {pct > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl bg-accent/10 px-3.5 py-3 text-[13px] text-fg sm:col-span-2">
            <Award className="mt-0.5 size-4 shrink-0 text-accent" />
            <div>
              {max
                ? t("Imtihonda bu fandan {b} ball ({p}%) beriladi. Titulda bu fan chizib qo'yiladi — o'quvchi bo'yamaydi.", { b: fmt(points), p: fmt(pct) })
                : t("Imtihonda bu fandan {p}% ball beriladi. Titulda bu fan chizib qo'yiladi — o'quvchi bo'yamaydi.", { p: fmt(pct) })}
              {example && example.max > 0 && (
                <div className="mt-1 text-muted">
                  {points > example.score
                    ? t("Bu imtihonda: {a} → {b} ball (+{c})", { a: fmt(example.score), b: fmt(points), c: fmt(round2(points - example.score)) })
                    : t("Bu imtihonda test natijasi ({a} ball) yuqori — qo'shilmaydi.", { a: fmt(example.score) })}
                </div>
              )}
            </div>
          </div>
        )}
        <Field label={t("Amal qilish muddati")} hint={t("Ixtiyoriy. Imtihon kunida muddati tugagan bo'lsa hisoblanmaydi.")} error={err("valid_until")}>
          <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </Field>
        <Field label={t("Izoh")} hint={t("Ixtiyoriy")}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Masalan: sertifikat raqami")} />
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

function StudentPicker({ onPick }: { onPick: (s: Student) => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const list = useQuery({
    queryKey: ["students", "pick", dq],
    queryFn: () => api<Paginated<Student>>(`/students?page_size=8&q=${encodeURIComponent(dq)}`),
    enabled: dq.trim().length >= 2,
  });
  return (
    <Field label={t("O'quvchi")}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Familiya yoki ism")} className="pl-9" />
      </div>
      {dq.trim().length >= 2 && (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-line">
          {list.isLoading ? (
            <div className="p-3 text-xs text-muted">{t("Qidirilmoqda…")}</div>
          ) : !list.data?.results.length ? (
            <div className="p-3 text-xs text-muted">{t("Hech kim topilmadi")}</div>
          ) : (
            list.data.results.map((s) => (
              <button key={s.id} type="button" onClick={() => onPick(s)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-subtle">
                <span className="font-medium text-fg">{s.full_name}</span>
                <span className="text-xs text-muted">{s.class_name}</span>
              </button>
            ))
          )}
        </div>
      )}
    </Field>
  );
}

/** Sertifikatlar ro'yxati (qator): yorliq, foiz, muddat va amallar. */
export function CertificateRow({ c, showStudent, canEdit, onEdit, onDelete }: { c: Certificate; showStudent?: boolean; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Award className="size-5 shrink-0 text-accent" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-fg">
          {showStudent ? (
            <>
              {c.student_name} <span className="font-normal text-muted">· {c.class_name}</span>
            </>
          ) : (
            c.subject_name
          )}
        </div>
        <div className="truncate text-xs text-muted">
          {showStudent && `${c.subject_name} · `}
          <b className="text-accent">{c.label}</b> · {t("fan balining {p}%", { p: fmt(c.percent) })}
          {c.valid_until && ` · ${t("{d} gacha", { d: formatDate(c.valid_until) })}`}
          {c.note && ` · ${c.note}`}
        </div>
      </div>
      {isExpired(c) && <Badge tone="danger">{t("Muddati tugagan")}</Badge>}
      {canEdit && (
        <div className="flex shrink-0 gap-1">
          <button type="button" title={t("Tahrirlash")} onClick={onEdit} className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-fg">
            <Pencil className="size-4" />
          </button>
          <button type="button" title={t("O'chirish")} onClick={onDelete} className="rounded-lg p-1.5 text-muted hover:bg-danger/10 hover:text-danger">
            <Trash2 className="size-4" />
          </button>
        </div>
      )}
    </li>
  );
}

export function useDeleteCertificate() {
  const toast = useToast();
  const refresh = useCertificateRefresh();
  return useMutation({
    mutationFn: (c: Certificate) => api(`/certificates/${c.id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      toast(t("Sertifikat o'chirildi. Natijalar qayta hisoblandi."));
    },
  });
}

/** Bitta o'quvchining sertifikatlari (Sinflar sahifasidan). */
export function CertificatesDialog({ student, canEdit, onClose }: { student: Student; canEdit: boolean; onClose: () => void }) {
  const list = useQuery({ queryKey: ["certificates", { student: student.id }], queryFn: () => api<Certificate[]>(`/certificates?student=${student.id}`) });
  const [form, setForm] = useState<Certificate | "new" | null>(null);
  const [del, setDel] = useState<Certificate | null>(null);
  const remove = useDeleteCertificate();
  const items = list.data ?? [];

  if (form) return <CertificateFormDialog cert={form === "new" ? null : form} student={{ id: student.id, full_name: student.full_name, class_id: student.school_class }} onClose={() => setForm(null)} />;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("Sertifikatlar")}
      description={student.full_name}
      footer={
        canEdit ? (
          <Button variant="primary" icon={<Plus />} onClick={() => setForm("new")}>
            {t("Sertifikat qo'shish")}
          </Button>
        ) : undefined
      }
    >
      {list.isLoading ? (
        <LoadingBlock />
      ) : list.error ? (
        <ErrorBlock error={list.error} onRetry={() => list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Award />} title={t("Sertifikat yo'q")} text={t("Sertifikat bo'lsa, imtihonda shu fan baliga avtomatik qo'shiladi.")} />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {items.map((c) => (
            <CertificateRow key={c.id} c={c} canEdit={canEdit} onEdit={() => setForm(c)} onDelete={() => setDel(c)} />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!del}
        danger
        onClose={() => setDel(null)}
        onConfirm={() => del && remove.mutate(del, { onSuccess: () => setDel(null) })}
        loading={remove.isPending}
        title={t("Sertifikatni o'chirish")}
        confirmLabel={t("O'chirish")}
        text={t("{name}: {c}. Natijalardagi sertifikat bali olib tashlanadi.", { name: student.full_name, c: del?.label ?? "" })}
      />
    </Dialog>
  );
}
