import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Award, Ban, Check, History, Maximize2, Minus, Plus, Printer, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useAuthedImage } from "../../components/BrandEditor";
import { Badge, Button, ErrorBlock, Field, FormError, LoadingBlock, Textarea } from "../../components/ui";
import { Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { certLabel } from "../../lib/certificates";
import { formatDateTime } from "../../lib/format";
import type { Certificate, ResultDetail } from "../../lib/types";
import { CertificateFormDialog } from "./CertificatesDialog";

const fmt = (v: string | number) => Number(v).toLocaleString("uz", { maximumFractionDigits: 2 });

/** O'quvchi natijasi: skanerlangan titul, javoblar va administrator tuzatishlari (sababi bilan, tarixda qoladi).
 * Natijani bekor qilish — titulni qayta skanerlash uchun. */
export function ResultDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const canEdit = useCanEdit();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["result", id], queryFn: () => api<ResultDetail>(`/results/${id}`) });
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [adjust, setAdjust] = useState<Record<number, number>>({});
  const [reason, setReason] = useState("");
  const [zoom, setZoom] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [certFor, setCertFor] = useState<{ subject: string; max: number; score: number } | null>(null);
  const certs = useQuery({
    queryKey: ["certificates", { student: q.data?.student.id }],
    queryFn: () => api<Certificate[]>(`/certificates?student=${q.data!.student.id}`),
    enabled: canEdit && !!q.data,
  });
  const [cancelReason, setCancelReason] = useState("");
  const img = useAuthedImage(q.data?.image ?? null);

  const save = useMutation({
    mutationFn: () => api<ResultDetail>(`/results/${id}`, { method: "PATCH", body: { answers, adjust, reason } }),
    onSuccess: (r) => {
      qc.setQueryData(["result", id], r);
      qc.invalidateQueries({ queryKey: ["results", r.exam.id] });
      setAnswers({});
      setAdjust({});
      setReason("");
      toast(t("Natija saqlandi"));
    },
  });

  const cancel = useMutation({
    mutationFn: () => api(`/results/${id}`, { method: "DELETE", body: { reason: cancelReason } }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: ["result", id] });
      qc.invalidateQueries({ queryKey: ["results"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast(t("Natija bekor qilindi. Titulni qayta skanerlash mumkin."));
      onClose();
    },
  });

  const r = q.data;
  const changed = Object.keys(answers).length + Object.keys(adjust).length > 0;

  // Oldindan ko'rish: tuzatishlar qo'llangandagi natija
  const preview = useMemo(() => {
    if (!r) return null;
    const ans = r.answers.map((a, i) => (i + 1 in answers ? answers[i + 1] : a));
    let score = 0, correct = 0;
    const sections = r.sections.map((s) => {
      let got = 0;
      for (let i = s.start - 1; i < s.start - 1 + s.total; i++) if (ans[i] && ans[i] === r.key[i]) got++;
      const adj = s.start in adjust ? adjust[s.start] : s.adjust;
      const c = Math.min(Math.max(got + adj, 0), s.total);
      const base = c * Number(s.points);
      // Sertifikat (DTM qoidasi): fan balining foizi; test bali past bo'lsa — farq qo'shiladi
      const certScore = s.certificate ? Math.round(s.total * Number(s.points) * s.certificate.percent) / 100 : 0;
      const bonus = certScore > base ? Math.round((certScore - base) * 100) / 100 : 0;
      score += base + bonus;
      correct += c;
      return { ...s, scanned_correct: got, adjust: adj, correct: c, bonus, sectionScore: base + bonus };
    });
    return { ans, sections, score, correct };
  }, [r, answers, adjust]);

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={r ? r.student.full_name : t("Natija")}
      description={r && `${r.student.class_name} · ${r.exam.title} · ${t("Kitobcha raqami")}: ${r.number}`}
      footer={
        r && (
          <>
            <Button icon={<Printer />} className="mr-auto" onClick={() => window.open(`/chop/${r.exam.id}/${r.student.class_id}/natija?number=${r.number}`, "_blank")}>
              {t("Natija varaqasi")}
            </Button>
            {canEdit && (
              <>
                <Button variant="danger" icon={<Ban />} onClick={() => setCancelOpen(true)}>
                  {t("Natijani bekor qilish")}
                </Button>
                <Button variant="primary" icon={<Check />} disabled={!changed || reason.trim().length < 3} loading={save.isPending} onClick={() => save.mutate()}>
                  {t("O'zgarishlarni saqlash")}
                </Button>
              </>
            )}
          </>
        )
      }
    >
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error || !r || !preview ? (
        <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,300px)_1fr]">
          {/* Skanerlangan titul */}
          <div className="self-start lg:sticky lg:top-0">
            {img ? (
              <button type="button" onClick={() => setZoom(true)} className="group relative block w-full overflow-hidden rounded-xl border border-line bg-white">
                <img src={img} alt="" className="w-full" />
                <span className="absolute right-2 top-2 rounded-lg bg-black/50 p-1.5 text-white opacity-0 transition group-hover:opacity-100">
                  <Maximize2 className="size-4" />
                </span>
              </button>
            ) : (
              <div className="flex aspect-[210/297] items-center justify-center rounded-xl border border-dashed border-line text-xs text-muted">{t("Rasm yo'q")}</div>
            )}
            <div className="mt-2 text-xs text-muted">
              {t("Skanerlandi")}: {formatDateTime(r.scanned_at)}
              {r.scanned_by && ` · ${r.scanned_by}`}
            </div>
          </div>

          <div className="min-w-0 space-y-5">
            {/* Umumiy natija */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <div>
                <div className="text-3xl font-bold text-fg">
                  {fmt(preview.score)} <span className="text-base font-medium text-muted">/ {fmt(r.max_score)}</span>
                </div>
                <div className="text-xs text-muted">{t("{a} ta to'g'ri javob", { a: preview.correct })}</div>
              </div>
              {r.edited && <Badge tone="accent">{t("Tahrirlangan")}</Badge>}
            </div>

            {/* Fanlar va qo'lda o'zgartirish */}
            <div className="divide-y divide-line rounded-xl border border-line">
              {preview.sections.map((s) => (
                <div key={s.start} className="flex items-center gap-3 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-fg">{s.subject}</div>
                    <div className="text-xs text-muted">
                      {t("{a}–{b}-savollar", { a: s.start, b: s.start + s.total - 1 })} · {t("skaner: {n} ta", { n: s.scanned_correct })}
                      {s.adjust !== 0 && <b className={s.adjust > 0 ? "text-ok" : "text-danger"}> · {s.adjust > 0 ? `+${s.adjust}` : s.adjust}</b>}
                    </div>
                    {s.certificate ? (
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setCertFor({ subject: s.subject, max: s.total * Number(s.points), score: s.sectionScore - s.bonus })}
                        className="mt-1 inline-flex items-center gap-1 rounded-md bg-accent/10 px-1.5 py-0.5 text-left text-xs font-medium text-accent enabled:hover:bg-accent/20"
                      >
                        <Award className="size-3.5 shrink-0" />
                        {s.bonus > 0
                          ? t("{c} ({p}%): +{b} ball", { c: certLabel(s.certificate), p: s.certificate.percent, b: fmt(s.bonus) })
                          : t("{c} ({p}%): test natijasi yuqori", { c: certLabel(s.certificate), p: s.certificate.percent })}
                      </button>
                    ) : (
                      canEdit && (
                        <button
                          type="button"
                          onClick={() => setCertFor({ subject: s.subject, max: s.total * Number(s.points), score: s.sectionScore })}
                          className="mt-1 inline-flex items-center gap-1 rounded-md border border-dashed border-line px-1.5 py-0.5 text-xs font-medium text-muted hover:border-accent hover:text-accent"
                        >
                          <Award className="size-3.5" /> {t("Sertifikat bo'yicha ball qo'shish")}
                        </button>
                      )
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title={t("To'g'ri javoblar sonini kamaytirish")}
                        onClick={() => setAdjust({ ...adjust, [s.start]: s.adjust - 1 })}
                        disabled={s.correct <= 0}
                        className="rounded-lg border border-line p-1 text-muted hover:text-fg disabled:opacity-40"
                      >
                        <Minus className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        title={t("To'g'ri javoblar sonini oshirish")}
                        onClick={() => setAdjust({ ...adjust, [s.start]: s.adjust + 1 })}
                        disabled={s.correct >= s.total}
                        className="rounded-lg border border-line p-1 text-muted hover:text-fg disabled:opacity-40"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="w-20 text-right">
                    <div className="text-sm font-semibold text-fg">
                      {s.correct}/{s.total}
                    </div>
                    <div className="text-xs text-muted">{t("{p} ball", { p: fmt(s.sectionScore) })}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Javoblar */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-fg">{t("Javoblar")}</h3>
                <div className="flex flex-wrap gap-3 text-[11px] text-muted">
                  <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-ok" /> {t("to'g'ri")}</span>
                  <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-danger" /> {t("xato")}</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {preview.ans.map((a, i) => {
                  const n = i + 1;
                  const ok = !!a && a === r.key[i];
                  const edited = n in answers || a !== r.scanned[i];
                  return (
                    <label
                      key={n}
                      className={clsx(
                        "flex items-center gap-1 rounded-lg border px-1.5 py-1 text-xs",
                        "border-line",
                        edited && "ring-2 ring-accent/40",
                      )}
                    >
                      <span className="w-5 text-right font-semibold text-muted">{n}</span>
                      <select
                        value={a}
                        disabled={!canEdit}
                        onChange={(e) => setAnswers({ ...answers, [n]: e.target.value })}
                        className={clsx(
                          "w-9 rounded-md border-0 px-1 py-0.5 text-center font-bold disabled:opacity-100",
                          ok ? "bg-ok/15 text-ok" : a ? "bg-danger/15 text-danger" : "bg-subtle text-muted",
                        )}
                        aria-label={t("{n}-savol javobi", { n })}
                      >
                        <option value="">–</option>
                        {["A", "B", "C", "D"].map((L) => (
                          <option key={L} value={L}>
                            {L}
                          </option>
                        ))}
                        {a === "*" && <option value="*">*</option>}
                      </select>
                      {ok ? <Check className="size-3.5 text-ok" /> : <span className="font-bold text-ok">{r.key[i]}</span>}
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-muted">{t("«*» — bir nechta javob belgilangan (hisoblanmaydi). Javob yonidagi yashil harf — to'g'ri javob.")}</p>
            </div>

            {canEdit && changed && (
              <Field label={t("O'zgartirish sababi")} hint={t("Majburiy. Tarixda saqlanadi.")}>
                <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("Masalan: skaner 12-savolni o'qimagan, titulda B belgilangan")} />
              </Field>
            )}
            {save.error && <FormError error={save.error} />}

            {/* Tarix */}
            {r.edits.length > 0 && (
              <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-fg">
                  <History className="size-4" /> {t("O'zgarishlar tarixi")}
                </h3>
                <ul className="space-y-1.5">
                  {r.edits.map((e) => (
                    <li key={e.id} className="rounded-lg bg-subtle/60 px-3 py-2 text-xs">
                      <div className="font-medium text-fg">
                        {e.kind === "answer"
                          ? t("{n}-savol: {a} → {b}", { n: e.question ?? "", a: e.old, b: e.new })
                          : e.kind === "adjust"
                            ? t("{s}: to'g'ri javoblar {a} → {b}", { s: r.sections.find((s) => s.start === e.section)?.subject ?? "", a: e.old, b: e.new })
                            : t("Tasdiqlandi")}
                      </div>
                      <div className="text-muted">
                        {e.reason} · {e.user ?? "—"} · {formatDateTime(e.created_at)}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {zoom && img && (
        <div className="fixed inset-0 z-[60] overflow-auto bg-black/90 p-4" onClick={() => setZoom(false)}>
          <button type="button" className="fixed right-4 top-4 rounded-full bg-white/10 p-2 text-white" aria-label={t("Yopish")}>
            <X className="size-5" />
          </button>
          <img src={img} alt="" className="mx-auto w-full max-w-3xl" />
        </div>
      )}
      {certFor && r && (
        <CertificateFormDialog
          student={{ id: r.student.id, full_name: r.student.full_name, class_id: r.student.class_id }}
          cert={certs.data?.find((c) => c.subject_name === certFor.subject) ?? null}
          subjectName={certFor.subject}
          example={{ max: certFor.max, score: certFor.score }}
          onClose={() => setCertFor(null)}
        />
      )}
      {cancelOpen && r && (
        <Dialog
          open
          size="sm"
          onClose={() => setCancelOpen(false)}
          title={t("Natijani bekor qilish")}
          footer={
            <>
              <Button onClick={() => setCancelOpen(false)}>{t("Yopish")}</Button>
              <Button variant="danger" icon={<Ban />} disabled={cancelReason.trim().length < 3} loading={cancel.isPending} onClick={() => cancel.mutate()}>
                {t("Bekor qilish va qayta skanerlash")}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-muted">
              {t("{name} natijasi ({score} ball) o'chiriladi. Shundan keyin uning titulini (kitobcha {n}) qayta skanerlash mumkin.", {
                name: r.student.full_name,
                score: fmt(r.score),
                n: r.number,
              })}
            </p>
            <Field label={t("Sababi")} hint={t("Majburiy. Tarixda saqlanadi.")}>
              <Textarea rows={2} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={t("Masalan: titul noto'g'ri skanerlangan")} data-autofocus />
            </Field>
            {cancel.error && <FormError error={cancel.error} />}
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
