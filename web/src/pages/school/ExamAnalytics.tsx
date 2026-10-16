import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { RichText } from "../../components/content/RichText";
import { Card, EmptyState, ErrorBlock, LoadingBlock, Segmented } from "../../components/ui";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import type { ExamAnalytics, QuestionStat } from "../../lib/types";

const LETTERS = ["A", "B", "C", "D"] as const;
const fmt = (v: number) => v.toLocaleString("uz", { maximumFractionDigits: 1 });

/** Natijalar tahlili: taqsimot, sinflar, fanlar va savollar (qaysi savolni ko'pchilik xato qildi). */
export function ExamAnalyticsView({ examId, classId }: { examId: number; classId: number | "all" }) {
  const q = useQuery({
    queryKey: ["analytics", examId, classId],
    queryFn: () => api<ExamAnalytics>(`/exams/${examId}/analytics${classId === "all" ? "" : `?class=${classId}`}`),
  });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  if (!d.summary.scanned)
    return (
      <Card>
        <EmptyState title={t("Hali natija yo'q")} text={t("Tahlil titullar skanerlangandan keyin chiqadi.")} />
      </Card>
    );

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-fg">{t("Natijalar taqsimoti")}</h3>
          <p className="mb-4 text-xs text-muted">
            {t("Foiz oralig'i bo'yicha o'quvchilar soni")} · {t("o'rtacha {p}%", { p: fmt(d.summary.avg_percent) })} · {t("mediana {m} ball", { m: fmt(d.summary.median_score) })}
          </p>
          <Distribution values={d.distribution} />
        </Card>
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-fg">{t("Fanlar bo'yicha")}</h3>
          <p className="mb-4 text-xs text-muted">{t("O'rtacha to'g'ri javoblar ulushi")}</p>
          <div className="space-y-3.5">
            {d.subjects.map((s) => (
              <div key={s.subject}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="truncate font-medium text-fg">{s.subject}</span>
                  <span className="shrink-0 text-muted">
                    <b className="text-fg">{fmt(s.percent)}%</b> · {t("{a} / {b} savol", { a: fmt(s.avg_correct), b: s.questions })}
                  </span>
                </div>
                <Bar percent={s.percent} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      {d.classes.length > 1 && (
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold text-fg">{t("Sinflar reytingi")}</h3>
          <div className="space-y-3">
            {d.classes.map((c, i) => (
              <div key={c.id} className="grid grid-cols-[2rem_5rem_1fr_auto] items-center gap-3 text-[13px]">
                <span className="text-muted">{i + 1}</span>
                <span className="font-semibold text-fg">{c.name}</span>
                <Bar percent={c.avg_percent} />
                <span className="w-44 text-right text-muted">
                  <b className="text-fg">{fmt(c.avg_percent)}%</b> · {t("{a}/{b} o'quvchi", { a: c.scanned, b: c.students })}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Questions items={d.questions} />
    </div>
  );
}

export function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-subtle">
      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(percent, 1)}%` }} />
    </div>
  );
}

/** 10 ta ustun: 0–10%, ..., 90–100%. Bitta qator (bitta rang), sichqoncha bilan aniq son ko'rinadi. */
export function Distribution({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="relative flex h-44 items-end gap-[2px] border-b border-line">
        {values.map((v, i) => (
          <div
            key={i}
            className="group relative flex h-full flex-1 items-end"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div
              className={clsx("w-full rounded-t-[4px] transition-opacity", v ? "bg-accent" : "", hover !== null && hover !== i && "opacity-50")}
              style={{ height: `${(v / max) * 100}%`, minHeight: v ? 3 : 0 }}
            />
            {v > 0 && <span className="absolute inset-x-0 text-center text-[11px] font-medium text-fg" style={{ bottom: `calc(${(v / max) * 100}% + 4px)` }}>{v}</span>}
            {hover === i && (
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-6 -translate-x-1/2 whitespace-nowrap rounded-lg bg-fg px-2.5 py-1.5 text-xs text-bg shadow-lg">
                {i * 10}–{i * 10 + 10}%: <b>{t("{n} ta o'quvchi", { n: v })}</b>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[2px] text-center text-[10px] text-muted">
        {values.map((_, i) => (
          <span key={i} className="flex-1">
            {i * 10}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Questions({ items }: { items: QuestionStat[] }) {
  const subjects = useMemo(() => [...new Set(items.map((q) => q.subject))], [items]);
  const [subject, setSubject] = useState<string>("all");
  const [order, setOrder] = useState<"hard" | "easy">("hard");
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(15);
  const all = useMemo(() => {
    const xs = items.filter((q) => subject === "all" || q.subject === subject);
    return order === "hard" ? xs : [...xs].reverse();
  }, [items, subject, order]);
  const list = all.slice(0, limit);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-fg">{t("Savollar tahlili")}</h3>
          <p className="text-xs text-muted">{t("Har bir savolga qancha o'quvchi to'g'ri javob bergani va qaysi variantni tanlagani")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {subjects.length > 1 && (
            <select value={subject} onChange={(e) => setSubject(e.target.value)} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
              <option value="all">{t("Barcha fanlar")}</option>
              {subjects.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          <Segmented
            value={order}
            onChange={setOrder}
            options={[
              { value: "hard", label: t("Eng qiyinlari") },
              { value: "easy", label: t("Eng osonlari") },
            ]}
          />
        </div>
      </div>
      <div className="divide-y divide-line">
        {list.map((q) => (
          <div key={q.id}>
            <button type="button" onClick={() => setOpen(open === q.id ? null : q.id)} className="grid w-full grid-cols-[1fr_auto] items-center gap-4 px-5 py-3 text-left hover:bg-subtle/40 md:grid-cols-[minmax(0,1fr)_11rem_18rem_auto]">
              <div className="min-w-0">
                <div className="text-xs text-muted">
                  {q.subject} · {t("{n}-variant", { n: q.variant })} · {t("{n}-savol", { n: q.number })}
                </div>
                <div className="line-clamp-1 text-[13px] text-fg [&_img]:hidden">
                  <RichText value={q.text} />
                </div>
              </div>
              <div className="hidden md:block">
                <div className="mb-1 text-xs text-muted">
                  <b className={clsx("text-sm", q.percent < 30 ? "text-danger" : q.percent < 60 ? "text-warn" : "text-ok")}>{fmt(q.percent)}%</b> · {q.right}/{q.attempts}
                </div>
                <Bar percent={q.percent} />
              </div>
              <div className="hidden gap-1 md:flex">
                {LETTERS.map((L) => (
                  <span
                    key={L}
                    className={clsx(
                      "flex flex-1 items-center justify-center gap-0.5 whitespace-nowrap rounded-lg border px-1 py-1 text-xs",
                      L === q.correct ? "border-ok/50 bg-ok/10 font-semibold text-ok" : "border-line text-muted",
                    )}
                    title={L === q.correct ? t("To'g'ri javob") : undefined}
                  >
                    {L === q.correct && <Check className="size-3" />}
                    {L}: {q.choices[L]}
                  </span>
                ))}
                <span className="flex items-center whitespace-nowrap rounded-lg border border-line px-1.5 text-xs text-muted" title={t("Bo'sh qoldirilgan")}>
                  –: {q.blank}
                </span>
              </div>
              <ChevronDown className={clsx("size-4 text-muted transition", open === q.id && "rotate-180")} />
            </button>
            {open === q.id && (
              <div className="bg-subtle/30 px-5 pb-4 pt-1 text-[13px] [&_img]:max-h-48 [&_img]:w-auto">
                <div className="mb-3 text-fg">
                  <RichText value={q.text} />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {q.options.map((o, i) => {
                    const L = LETTERS[i];
                    const n = q.choices[L];
                    const p = q.attempts ? (n / q.attempts) * 100 : 0;
                    return (
                      <div key={L} className={clsx("rounded-xl border p-2.5", L === q.correct ? "border-ok/50 bg-ok/5" : "border-line bg-surface")}>
                        <div className="flex items-start gap-2">
                          <b className={L === q.correct ? "text-ok" : "text-fg"}>{L})</b>
                          <div className="min-w-0 flex-1">
                            <RichText value={o} />
                          </div>
                          <span className="shrink-0 text-xs text-muted">
                            {n} · {fmt(p)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 text-xs text-muted">
                  {t("Bo'sh qoldirgan: {a} · bir nechta belgilagan: {b}", { a: q.blank, b: q.multi })}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {all.length > limit && (
        <div className="border-t border-line p-3 text-center">
          <button type="button" onClick={() => setLimit(limit + 30)} className="text-[13px] font-medium text-accent hover:underline">
            {t("Yana ko'rsatish ({n} ta qoldi)", { n: all.length - limit })}
          </button>
        </div>
      )}
    </Card>
  );
}
