import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Award, Check, Download, Medal, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, ErrorBlock, Field, FormError, Input, LoadingBlock, Textarea } from "../../components/ui";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api, download } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { useDebounced } from "../../lib/hooks";

type Winner = { result_id: number; name: string; class_name: string; class_id: number; score: number; max_score: number; place: number };
type DiplomaInfo = {
  settings: { design: string; color: string; title: string; text: string };
  default_text: string;
  designs: { id: string; name: string }[];
  palettes: { id: string; name: string; primary: string }[];
  winners: { classes: { class_id: number; class_name: string; winners: Winner[] }[]; school: Winner[] };
};

const PLACE = ["", "I", "II", "III"];
const fmt = (v: number) => v.toLocaleString("uz", { maximumFractionDigits: 2 });

/** Diplomlar: bitta imtihon uchun bitta dizayn — sinflar bo'yicha va maktab bo'yicha 1-, 2-, 3-o'rinlar (PPTX, A4). */
export function ExamDiplomas({ examId }: { examId: number }) {
  const canEdit = useCanEdit();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["diploma", examId], queryFn: () => api<DiplomaInfo>(`/exams/${examId}/diploma`) });
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [color, setColor] = useState("");
  useEffect(() => {
    if (q.data) {
      setTitle(q.data.settings.title);
      setText(q.data.settings.text);
      setColor(q.data.settings.color);
    }
  }, [q.data]);
  const dTitle = useDebounced(title, 500);
  const dText = useDebounced(text, 500);
  const previews = useQuery({
    queryKey: ["diploma-previews", examId, color, dTitle, dText],
    queryFn: () =>
      api<{ designs: { id: string; name: string; svg: string }[] }>(
        `/exams/${examId}/diploma/previews?color=${color}&title=${encodeURIComponent(dTitle)}&text=${encodeURIComponent(dText)}`,
      ),
    enabled: !!color,
    placeholderData: (prev) => prev,
  });
  const save = useMutation({
    mutationFn: (body: Partial<DiplomaInfo["settings"]>) => api(`/exams/${examId}/diploma`, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["diploma", examId] }),
  });
  const [busy, setBusy] = useState<string | null>(null);
  const get = async (scope: "class" | "school") => {
    setBusy(scope);
    try {
      if (canEdit && (title !== q.data?.settings.title || text !== q.data?.settings.text)) await save.mutateAsync({ title, text });
      await download(`/exams/${examId}/diplomas.pptx?scope=${scope}`, `diplomlar-${scope === "school" ? "maktab" : "sinflar"}.pptx`);
    } catch (e) {
      toast(t((e as Error).message), "error");
    } finally {
      setBusy(null);
    }
  };

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const nClass = d.winners.classes.reduce((a, c) => a + c.winners.length, 0);
  if (!d.winners.school.length)
    return (
      <Card>
        <EmptyState icon={<Award />} title={t("Hali natija yo'q")} text={t("Diplomlar titullar skanerlangandan keyin tayyorlanadi.")} />
      </Card>
    );

  return (
    <div className="space-y-6">
      {/* Dizayn tanlash */}
      <Card className="p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-fg">{t("Dizayn")}</h3>
            <p className="text-xs text-muted">{t("Bitta imtihon uchun bitta dizayn — barcha sinflar va maktab bo'yicha diplomlar shu dizaynda chiqadi.")}</p>
          </div>
          <div className="flex gap-2">
            {d.palettes.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  setColor(p.id);
                  save.mutate({ color: p.id });
                }}
                className={clsx("flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium", color === p.id ? "border-accent ring-2 ring-accent/30" : "border-line")}
              >
                <span className="size-4 rounded-full" style={{ background: p.primary }} />
                {t(p.name)}
              </button>
            ))}
          </div>
        </div>
        {previews.isLoading ? (
          <LoadingBlock />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(previews.data?.designs ?? []).map((x) => {
              const active = x.id === d.settings.design;
              return (
                <button
                  key={x.id}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => save.mutate({ design: x.id })}
                  className={clsx(
                    "group relative overflow-hidden rounded-xl border bg-white text-left transition",
                    active ? "border-accent ring-4 ring-accent/25" : "border-line enabled:hover:border-accent/60",
                  )}
                >
                  <div className="aspect-[297/210] w-full [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: x.svg }} />
                  <div className="flex items-center justify-between border-t border-line bg-surface px-3 py-2 text-xs">
                    <span className="font-medium text-fg">{t(x.name)}</span>
                    {active && (
                      <span className="flex items-center gap-1 font-semibold text-accent">
                        <Check className="size-3.5" /> {t("Tanlangan")}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {save.error && <FormError error={save.error} />}
      </Card>

      {/* Matn */}
      <Card className="p-5">
        <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
          <Field label={t("Sarlavha")}>
            <Input value={title} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} maxLength={40} />
          </Field>
          <Field
            label={t("Diplom matni")}
            hint={
              <span>
                {t("O'rniga qo'yiladi:")}{" "}
                {["{ism}", "{sinf}", "{orin}", "{ball}", "{imtihon}", "{sana}", "{doira}"].map((x) => (
                  <code key={x} className="mr-1 rounded bg-subtle px-1">
                    {x}
                  </code>
                ))}
                · {t("{doira} — «7-A sinfi o'quvchilari orasida» yoki «maktab o'quvchilari orasida»")}
              </span>
            }
          >
            <div className="flex gap-2">
              <Textarea rows={2} value={text} disabled={!canEdit} onChange={(e) => setText(e.target.value)} maxLength={400} />
              {canEdit && text !== d.default_text && (
                <Button title={t("Asl matnga qaytarish")} icon={<RotateCcw />} onClick={() => setText(d.default_text)} />
              )}
            </div>
          </Field>
        </div>
        <p className="mt-3 text-xs text-muted">{t("Direktor imzosi va muhr uchun joy qoldiriladi — chop etilgandan keyin qo'yiladi. PPTX faylni PowerPoint'da ochib, xohlagan joyini o'zgartirish mumkin.")}</p>
      </Card>

      {/* Yuklab olish */}
      <div className="grid gap-4 md:grid-cols-2">
        <DownloadCard
          icon={<Medal />}
          title={t("Sinflar bo'yicha")}
          text={t("Har bir sinfning 1-, 2-, 3-o'rinlari · {n} ta diplom", { n: nClass })}
          busy={busy === "class"}
          onClick={() => get("class")}
        />
        <DownloadCard
          icon={<Award />}
          title={t("Maktab bo'yicha")}
          text={t("Butun maktab bo'yicha 1-, 2-, 3-o'rinlar · {n} ta diplom", { n: d.winners.school.length })}
          busy={busy === "school"}
          onClick={() => get("school")}
        />
      </div>

      {/* G'oliblar */}
      <div className="grid gap-4 lg:grid-cols-2">
        <WinnersCard title={t("Maktab bo'yicha")} rows={d.winners.school} showClass />
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-sm font-semibold text-fg">{t("Sinflar bo'yicha")}</div>
          <div className="divide-y divide-line">
            {d.winners.classes.map((c) => (
              <div key={c.class_id} className="px-5 py-3">
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{c.class_name}</div>
                <WinnerRows rows={c.winners} />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function DownloadCard({ icon, title, text, busy, onClick }: { icon: React.ReactNode; title: string; text: string; busy: boolean; onClick: () => void }) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent [&_svg]:size-5">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-fg">{title}</div>
        <div className="text-xs text-muted">{text}</div>
      </div>
      <Button variant="primary" icon={<Download />} loading={busy} onClick={onClick}>
        PPTX
      </Button>
    </Card>
  );
}

function WinnersCard({ title, rows, showClass }: { title: string; rows: Winner[]; showClass?: boolean }) {
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-5 py-3 text-sm font-semibold text-fg">{title}</div>
      <div className="px-5 py-3">
        <WinnerRows rows={rows} showClass={showClass} />
      </div>
    </Card>
  );
}

function WinnerRows({ rows, showClass }: { rows: Winner[]; showClass?: boolean }) {
  return (
    <ul className="space-y-1.5">
      {rows.map((w) => (
        <li key={w.result_id} className="flex items-center gap-3 text-[13px]">
          <Badge tone={w.place === 1 ? "warn" : w.place === 2 ? "neutral" : "accent"}>{t("{p} o'rin", { p: PLACE[w.place] })}</Badge>
          <span className="min-w-0 flex-1 truncate font-medium text-fg">{w.name}</span>
          {showClass && <span className="text-xs text-muted">{w.class_name}</span>}
          <span className="shrink-0 text-muted">
            <b className="text-fg">{fmt(w.score)}</b> / {fmt(w.max_score)}
          </span>
        </li>
      ))}
    </ul>
  );
}
