import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowLeft, Award, FileSpreadsheet, FileX, Printer, ScanLine, Search, Send, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Badge, Button, Card, EmptyState, ErrorBlock, IconTile, Input, LoadingBlock, PageHeader, Segmented, StatCard, Table, Td, Th } from "../../components/ui";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { certLabel } from "../../lib/certificates";
import { formatDate, formatDateTime } from "../../lib/format";
import type { ExamResults } from "../../lib/types";
import { ActionMenu, ConfirmDialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { ExamDiplomas } from "./ExamDiplomas";
import { ExamAnalyticsView } from "./ExamAnalytics";
import { ResultDialog } from "./ResultDialog";

type Filter = "all" | "missing" | "ok";
const fmt = (v: string | number) => Number(v).toLocaleString("uz", { maximumFractionDigits: 2 });

/** Imtihon natijalari: kim skanerlangan, kim yo'q, qaysi titulni tekshirish kerak. */
export function ExamResultsPage() {
  const { id } = useParams();
  const examId = Number(id);
  const canEdit = useCanEdit();
  const q = useQuery({ queryKey: ["results", examId], queryFn: () => api<ExamResults>(`/exams/${examId}/results`) });
  const [filter, setFilter] = useState<Filter>("all");
  const [cls, setCls] = useState<number | "all">("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [view, setView] = useState<"list" | "analytics" | "diplomas">("list");
  const [downloading, setDownloading] = useState(false);
  const [confirm, setConfirm] = useState<"publish" | "unpublish" | null>(null);
  const toast = useToast();
  const qc = useQueryClient();
  const pub = useMutation({
    mutationFn: (publish: boolean) => api<{ published_at: string | null; queued: number }>(`/exams/${examId}/publish`, { method: "POST", body: { publish } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["results", examId] });
      setConfirm(null);
      toast(r.published_at ? t("Natijalar e'lon qilindi. Botga obuna bo'lganlarga {n} ta xabar yuboriladi.", { n: r.queued }) : t("E'lon bekor qilindi"));
    },
  });

  const download = async () => {
    setDownloading(true);
    try {
      const res = await api<Response>(`/exams/${examId}/results.xlsx${cls === "all" ? "" : `?class=${cls}`}`, { raw: true });
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `natijalar-${examId}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast(e instanceof Error ? t(e.message) : t("Xatolik yuz berdi."), "error");
    } finally {
      setDownloading(false);
    }
  };

  const d = q.data;
  const classes = useMemo(() => [...new Map((d?.rows ?? []).map((r) => [r.class_id, r.class_name])).entries()], [d]);
  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (d?.rows ?? [])
      .filter((r) => cls === "all" || r.class_id === cls)
      .filter((r) => !s || r.student.full_name.toLowerCase().includes(s) || r.number.includes(s))
      .filter((r) =>
        filter === "all" ? true : filter === "missing" ? !r.result : !!r.result,
      )
      .sort((a, b) => Number(b.result?.score ?? -1) - Number(a.result?.score ?? -1));
  }, [d, filter, cls, search]);

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !d) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const scored = d.rows.filter((r) => r.result).map((r) => Number(r.result!.score));
  const avg = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : 0;
  const best = scored.length ? Math.round(Math.max(...scored) * 10) / 10 : 0;

  return (
    <>
      <PageHeader
        back={
          <Link to={`/imtihonlar/${examId}`} className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
            <ArrowLeft className="size-3.5" /> {d.exam.title}
          </Link>
        }
        title={t("Natijalar")}
        description={`${d.exam.title} · ${formatDate(d.exam.exam_date)}`}
        actions={
          <>
            <Button icon={<FileSpreadsheet />} loading={downloading} onClick={download} disabled={!d.scanned}>
              {t("Excel")}
            </Button>
            {d.scanned > 0 && classes.length === 1 && (
              <Button icon={<Printer />} onClick={() => window.open(`/chop/${examId}/${classes[0][0]}/natija`, "_blank")}>
                {t("Natija varaqalari")}
              </Button>
            )}
            {d.scanned > 0 && classes.length > 1 && (
              <ActionMenu
                items={classes.map(([cid, name]) => ({
                  label: t("{name} — natija varaqalari", { name }),
                  icon: <Printer />,
                  onClick: () => window.open(`/chop/${examId}/${cid}/natija`, "_blank"),
                }))}
              />
            )}
            {canEdit && (
              <Link to="/skaner">
                <Button variant="primary" icon={<ScanLine />}>
                  {t("Skanerlash")}
                </Button>
              </Link>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<ScanLine />} color="blue" label={t("Skanerlangan")} value={d.scanned} max={d.total} hint={t("titul")} />
        <StatCard icon={<FileX />} color="slate" label={t("Skanerlanmagan")} value={d.total - d.scanned} />
        <StatCard icon={<Award />} color="amber" label={t("Eng yuqori ball")} value={best} />
        <StatCard icon={<Trophy />} color="emerald" label={t("O'rtacha ball")} value={Math.round(avg * 10) / 10} />
      </div>

      {d.scanned > 0 && (
        <Card className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <IconTile icon={<Send />} color={d.exam.published_at ? "emerald" : "amber"} />
            <div>
              <div className="text-sm font-semibold text-fg">
                {d.exam.published_at ? t("Natijalar e'lon qilingan") : t("Natijalar hali e'lon qilinmagan")}
              </div>
              <div className="text-[13px] text-muted">
                {d.exam.published_at
                  ? t("{date} dan beri o'quvchilar Telegram botga kitobcha raqamini yuborib natijasini oladi", { date: formatDateTime(d.exam.published_at) })
                  : t("E'lon qilingach, o'quvchilar Telegram botda natijasini oladi.")}
              </div>
            </div>
          </div>
          {canEdit &&
            (d.exam.published_at ? (
              <Button onClick={() => setConfirm("unpublish")}>{t("E'londan olish")}</Button>
            ) : (
              <Button variant="primary" icon={<Send />} onClick={() => setConfirm("publish")}>
                {t("Natijalarni e'lon qilish")}
              </Button>
            ))}
        </Card>
      )}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => pub.mutate(confirm === "publish")}
        loading={pub.isPending}
        title={confirm === "publish" ? t("Natijalarni e'lon qilish") : t("E'londan olish")}
        confirmLabel={confirm === "publish" ? t("E'lon qilish") : t("E'londan olish")}
        text={
          confirm === "publish"
            ? t("O'quvchilar botda natijasini ko'ra boshlaydi, obuna bo'lganlarga bot o'zi yuboradi. Keyin skanerlangan titullar ham avtomatik yuboriladi.")
            : t("O'quvchilar botda natijani ko'ra olmay qoladi. Allaqachon yuborilgan xabarlar o'chmaydi.")
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: "list", label: t("Ro'yxat") },
            { value: "analytics", label: t("Tahlil") },
            { value: "diplomas", label: t("Diplomlar") },
          ]}
        />
        {classes.length > 1 && view !== "diplomas" && (
          <select value={String(cls)} onChange={(e) => setCls(e.target.value === "all" ? "all" : Number(e.target.value))} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
            <option value="all">{t("Barcha sinflar")}</option>
            {classes.map(([cid, name]) => (
              <option key={cid} value={cid}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      {view === "diplomas" ? (
        <ExamDiplomas examId={examId} />
      ) : view === "analytics" ? (
        <ExamAnalyticsView examId={examId} classId={cls} />
      ) : d.total === 0 ? (
        <Card>
          <EmptyState icon={<Trophy />} title={t("Hali kitobcha yaratilmagan")} text={t("Natijalar kitobchalar chop etilib, titullar skanerlangandan keyin chiqadi.")} />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: t("Hammasi") },
                { value: "missing", label: t("Skanerlanmagan") },
                { value: "ok", label: t("Skanerlangan") },
              ]}
            />
            <div className="flex gap-2">

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Ism yoki kitobcha raqami")} className="pl-9" />
              </div>
            </div>
          </div>
          <Table>
            <thead>
              <tr>
                <Th>#</Th>
                <Th>{t("O'quvchi")}</Th>
                <Th>{t("Sinf")}</Th>
                <Th>{t("Kitobcha")}</Th>
                <Th>{t("Fanlar")}</Th>
                <Th className="text-right">{t("Ball")}</Th>
                <Th>{t("Holat")}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.number}
                  onClick={() => r.result && setOpen(r.result.id)}
                  className={clsx(r.result ? "cursor-pointer hover:bg-subtle/50" : "opacity-60")}
                >
                  <Td className="text-muted">{r.result ? i + 1 : "—"}</Td>
                  <Td className="font-medium text-fg">{r.student.full_name}</Td>
                  <Td>{r.class_name}</Td>
                  <Td className="font-mono text-xs">{r.number}</Td>
                  <Td>
                    {r.result ? (
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
                        {r.result.sections.map((s) => (
                          <span key={s.start}>
                            {s.subject}: <b className="text-fg">{s.correct}/{s.total}</b>
                            {Number(s.bonus ?? 0) > 0 && (
                              <span className="ml-1 inline-flex items-center gap-0.5 font-medium text-accent" title={s.certificate ? certLabel(s.certificate) : undefined}>
                                <Award className="size-3" />+{fmt(s.bonus!)}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-muted">{t("{n} ta savol", { n: r.total })}</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    {r.result ? (
                      <span className="font-semibold text-fg">
                        {fmt(r.result.score)} <span className="text-xs font-normal text-muted">/ {fmt(r.result.max_score)}</span>
                      </span>
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td>
                    {!r.result ? (
                      <Badge tone="neutral">{t("Skanerlanmagan")}</Badge>
                    ) : (
                      <span className="flex items-center gap-1.5">
                        <Badge tone="ok" dot>
                          {t("Tayyor")}
                        </Badge>
                        {r.result.edited && <Badge tone="accent">{t("Tahrirlangan")}</Badge>}
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {rows.length === 0 && <div className="p-8 text-center text-sm text-muted">{t("Hech narsa topilmadi")}</div>}
        </Card>
      )}

      {open && <ResultDialog id={open} onClose={() => setOpen(null)} />}
    </>
  );
}
