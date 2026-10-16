import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, ChevronUp, Download, FileText, FileUp, Info, Pencil, Plus, Trash2, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { ContentEditor } from "../../components/content/ContentEditor";
import { RichText } from "../../components/content/RichText";
import { Button, FormError, Segmented } from "../../components/ui";
import { Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";

const LETTERS = ["A", "B", "C", "D"];
const BROKEN = "[rasm o'qilmadi]";

type Parsed = { questions: { text: string; options: string[]; correct: number[] }[]; preamble_skipped: boolean; images: number; broken_images: number };
type Item = { key: number; text: string; options: string[]; correct: number[]; open: boolean; serverError?: string };

/** Savolni tekshiradi. Bo'sh ro'yxat — savol to'g'ri. */
export function questionErrors(q: Pick<Item, "text" | "options" | "correct">): string[] {
  const errs: string[] = [];
  const all = [q.text, ...q.options];
  if (!q.text.trim()) errs.push(t("Savol matni bo'sh."));
  if (q.options.length !== 4) errs.push(t("Javoblar 4 ta bo'lishi kerak (hozir {n} ta).", { n: q.options.length }));
  if (q.options.some((o) => !o.trim())) errs.push(t("Bo'sh javob bor."));
  if (q.correct.length === 0) errs.push(t("To'g'ri javob belgilanmagan (oldiga «+» qo'yilmagan)."));
  if (q.correct.length > 1) errs.push(t("Bir nechta to'g'ri javob belgilangan."));
  if (all.some((x) => (x.match(/\$/g)?.length ?? 0) % 2)) errs.push(t("Formula yopilmagan: $ belgilari juft bo'lishi kerak."));
  if (all.some((x) => x.includes(BROKEN)))
    errs.push(t("Rasm o'qilmadi (eski formula yoki WMF rasm). «{m}» belgisini o'chirib, rasmni qayta yuklang yoki formulani qo'lda yozing.", { m: BROKEN }));
  return errs;
}

export function WordImportDialog({ variantId, startNumber, onClose, onDone }: { variantId: number; startNumber: number; onClose: () => void; onDone: (added: number) => void }) {
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [meta, setMeta] = useState<Omit<Parsed, "questions"> | null>(null);
  const [filter, setFilter] = useState<"all" | "bad">("all");
  // "Xatolar" ro'yxati ochilgan paytdagi xatoli savollar: tuzatilgani darhol yo'qolib qolmasin
  const [badKeys, setBadKeys] = useState<Set<number>>(new Set());
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const preview = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api<Parsed>(`/variants/${variantId}/import`, { method: "POST", form });
    },
    onSuccess: (r) => {
      const list = r.questions.map((q, i) => ({ key: i, ...q, open: false }));
      const bad = new Set(list.filter((x) => questionErrors(x).length > 0).map((x) => x.key));
      setItems(list.map((x) => ({ ...x, open: bad.has(x.key) })));
      setMeta({ preamble_skipped: r.preamble_skipped, images: r.images, broken_images: r.broken_images });
      setBadKeys(bad);
      setFilter(bad.size ? "bad" : "all");
    },
  });

  const commit = useMutation({
    mutationFn: () =>
      api<{ added: number }>(`/variants/${variantId}/import/commit`, {
        method: "POST",
        body: {
          questions: items!.map((q) => ({
            text: q.text,
            option_a: q.options[0],
            option_b: q.options[1],
            option_c: q.options[2],
            option_d: q.options[3],
            correct: LETTERS[q.correct[0]],
          })),
        },
      }),
    onSuccess: (r) => {
      toast(t("{n} ta savol qo'shildi", { n: r.added }));
      onDone(r.added);
      onClose();
    },
    onError: (e) => {
      // Server topgan xatolarni tegishli savollarga biriktiramiz
      const per = (e instanceof ApiError ? (e.fields as unknown as { items?: Record<string, Record<string, string>> })?.items : undefined) ?? {};
      setItems((xs) => xs!.map((x, i) => (per[i] ? { ...x, open: true, serverError: Object.values(per[i]).join(" ") } : x)));
      setBadKeys(new Set(items!.filter((_, i) => per[i]).map((x) => x.key)));
      if (Object.keys(per).length) setFilter("bad");
    },
  });

  const errorsOf = useMemo(() => new Map((items ?? []).map((x) => [x.key, [...questionErrors(x), ...(x.serverError ? [t(x.serverError)] : [])]])), [items]);
  const badCount = [...errorsOf.values()].filter((e) => e.length).length;
  const shown = (items ?? []).filter((x) => filter === "all" || badKeys.has(x.key) || (errorsOf.get(x.key)?.length ?? 0) > 0);

  const update = (key: number, patch: Partial<Item>) => setItems((xs) => xs!.map((x) => (x.key === key ? { ...x, ...patch, serverError: undefined } : x)));
  const remove = (key: number) => setItems((xs) => xs!.filter((x) => x.key !== key));
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".docx")) {
      toast(t("Faqat .docx fayl qabul qilinadi. Eski .doc faylni Word da «.docx» qilib saqlang."), "error");
      return;
    }
    preview.mutate(f);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={t("Word dan yuklash")}
      description={items ? t("Savollarni tekshiring. Xatolarni tuzatmaguncha qo'shib bo'lmaydi.") : t("Savollar .docx fayldan o'qiladi, formulalar va rasmlar bilan.")}
      footer={
        items && (
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className={clsx("text-[13px]", badCount ? "font-medium text-danger" : "text-ok")}>
              {badCount
                ? t("{n} ta savolda xato bor — tuzating yoki o'chiring", { n: badCount })
                : items.length
                  ? t("Hammasi to'g'ri. {n} ta savol qo'shiladi.", { n: items.length })
                  : t("Qo'shiladigan savol qolmadi")}
            </span>
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  setItems(null);
                  preview.reset();
                }}
              >
                {t("Boshqa fayl")}
              </Button>
              <Button variant="primary" disabled={badCount > 0 || items.length === 0} loading={commit.isPending} onClick={() => commit.mutate()}>
                {t("{n} ta savolni qo'shish", { n: items.length })}
              </Button>
            </div>
          </div>
        )
      }
    >
      {!items ? (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files[0]);
            }}
            disabled={preview.isPending}
            className={clsx(
              "flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
              drag ? "border-accent bg-accent-soft" : "border-line hover:border-accent hover:bg-accent-soft/50",
            )}
          >
            <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-lg shadow-indigo-500/25">
              {preview.isPending ? <span className="size-6 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <FileUp className="size-6" />}
            </span>
            <span className="text-[15px] font-semibold text-fg">{preview.isPending ? t("Fayl o'qilmoqda…") : t("Word faylni tanlang yoki shu yerga tashlang")}</span>
            <span className="text-[13px] text-muted">{t("Faqat .docx, 15 MB gacha")}</span>
          </button>
          <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }} />
          <FormError error={preview.error} />
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-fg">{t("Fayl qanday yoziladi")}</span>
                <a href="/namuna-test.docx" download="namuna-test.docx" className="inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
                  <Download className="size-3.5" /> {t("Namuna fayl")}
                </a>
              </div>
              <pre className="rounded-xl border border-line bg-subtle/60 px-4 py-3 font-mono text-[13px] leading-6 text-fg">
{`# ${t("Savol matni")}
A) ${t("javob")}
+B) ${t("to'g'ri javob")}
C) ${t("javob")}
D) ${t("javob")}

# ${t("Keyingi savol")}
...`}
              </pre>
            </div>
            <ul className="space-y-2 text-[13px] text-muted">
              {[
                t("Har bir savol «#» belgisi bilan boshlanadi."),
                t("To'g'ri javob oldiga «+» qo'yiladi: +B)"),
                t("Javoblar 4 ta: A) B) C) D). Bir qatorda yozilsa ham bo'ladi."),
                t("Word formulalari (Insert → Equation) avtomatik formulaga aylanadi."),
                t("Rasmlar o'z joyida ko'chadi va o'lchami saqlanadi."),
                t("Xato savollar ko'rsatiladi — ularni shu yerda tuzatasiz."),
              ].map((s) => (
                <li key={s} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="flex items-center gap-1.5 font-medium text-fg">
                <FileText className="size-4 text-accent" /> {t("{n} ta savol topildi", { n: items.length })}
              </span>
              {badCount > 0 && (
                <span className="flex items-center gap-1.5 font-medium text-danger">
                  <AlertTriangle className="size-4" /> {t("{n} tasida xato", { n: badCount })}
                </span>
              )}
            </div>
            <Segmented
              value={filter}
              onChange={(v) => {
                setFilter(v);
                setBadKeys(new Set([...errorsOf].filter(([, e]) => e.length).map(([k]) => k)));
              }}
              options={[
                { value: "all", label: t("Hammasi ({n})", { n: items.length }) },
                { value: "bad", label: t("Xatolar ({n})", { n: badCount }) },
              ]}
            />
          </div>
          {meta?.preamble_skipped && (
            <Notice>{t("Birinchi «#» dan oldingi matn (sarlavha, yo'riqnoma) savol emas deb hisoblandi va olinmadi.")}</Notice>
          )}
          {filter === "bad" && badCount === 0 && (items.length > 0) && (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-ok">
              <CheckCircle2 className="size-8" />
              {t("Barcha xatolar tuzatildi")}
            </div>
          )}
          {shown.map((x) => (
            <ImportItem
              key={x.key}
              item={x}
              number={startNumber + items.indexOf(x)}
              errors={errorsOf.get(x.key) ?? []}
              onChange={(p) => update(x.key, p)}
              onRemove={() => remove(x.key)}
            />
          ))}
        </div>
      )}
    </Dialog>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 rounded-xl bg-accent-soft px-3.5 py-2.5 text-[13px] text-accent">
      <Info className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function ImportItem({ item, number, errors, onChange, onRemove }: { item: Item; number: number; errors: string[]; onChange: (p: Partial<Item>) => void; onRemove: () => void }) {
  const bad = errors.length > 0;
  const setOption = (i: number, v: string) => onChange({ options: item.options.map((o, j) => (j === i ? v : o)) });
  const removeOption = (i: number) =>
    onChange({
      options: item.options.filter((_, j) => j !== i),
      correct: item.correct.filter((c) => c !== i).map((c) => (c > i ? c - 1 : c)),
    });

  return (
    <div className={clsx("rounded-2xl border p-4 transition", bad ? "border-danger/50 bg-danger-soft/30" : "border-line")}>
      <div className="flex items-start gap-3">
        <span className={clsx("flex size-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold", bad ? "bg-danger text-white" : "bg-accent-soft text-accent")}>
          {number}
        </span>
        <div className="min-w-0 flex-1">
          {bad && (
            <ul className="mb-3 space-y-1">
              {errors.map((e) => (
                <li key={e} className="flex gap-1.5 text-[13px] font-medium text-danger">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {e}
                </li>
              ))}
            </ul>
          )}
          {item.open ? (
            <div className="space-y-3">
              <ContentEditor value={item.text} onChange={(text) => onChange({ text })} placeholder={t("Savol matnini yozing")} minRows={2} invalid={!item.text.trim()} />
              <div className="space-y-2">
                {item.options.map((o, i) => {
                  const ok = item.correct.includes(i);
                  return (
                    <div key={i} className="flex items-start gap-2">
                      <button
                        type="button"
                        title={t("To'g'ri javob")}
                        onClick={() => onChange({ correct: [i] })}
                        className={clsx(
                          "mt-1.5 flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-semibold transition",
                          ok ? "border-ok bg-ok text-white" : "border-line text-muted hover:border-ok hover:text-ok",
                          i > 3 && "border-danger text-danger",
                        )}
                      >
                        {LETTERS[i] ?? "?"}
                      </button>
                      <div className="min-w-0 flex-1">
                        <ContentEditor value={o} onChange={(v) => setOption(i, v)} placeholder={t("{l} javob", { l: LETTERS[i] ?? "?" })} invalid={!o.trim()} />
                      </div>
                      {item.options.length > 1 && (
                        <button type="button" title={t("Javobni o'chirish")} onClick={() => removeOption(i)} className="mt-2 rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-danger">
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
                {item.options.length < 4 && (
                  <button type="button" onClick={() => onChange({ options: [...item.options, ""] })} className="ml-10 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline">
                    <Plus className="size-3.5" /> {t("Javob qo'shish")}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="text-[15px] leading-relaxed text-fg">
                <RichText value={item.text} />
              </div>
              <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                {item.options.map((o, i) => (
                  <div key={i} className={clsx("flex items-start gap-2 rounded-xl border px-3 py-1.5 text-sm", item.correct.includes(i) ? "border-ok/40 bg-ok-soft" : "border-line")}>
                    <span className={clsx("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold", item.correct.includes(i) ? "bg-ok text-white" : "bg-subtle text-muted")}>
                      {LETTERS[i] ?? "?"}
                    </span>
                    <span className="min-w-0 text-fg">
                      <RichText value={o} />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {!bad && item.open && <span className="mr-1 text-xs font-medium text-ok">{t("Tuzatildi")}</span>}
          <button type="button" title={item.open ? t("Yopish") : t("Tahrirlash")} onClick={() => onChange({ open: !item.open })} className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-fg">
            {item.open ? <ChevronUp className="size-4" /> : <Pencil className="size-4" />}
          </button>
          <button type="button" title={t("Savolni o'chirish")} onClick={onRemove} className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-danger">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

