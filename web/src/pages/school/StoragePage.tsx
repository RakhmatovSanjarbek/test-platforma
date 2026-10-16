import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Archive, Download, HardDrive, ScanLine, Smartphone, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Progress, Table, Td, Th } from "../../components/ui";
import { ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api, download } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { formatDate, formatDateTime } from "../../lib/format";

export type StorageUsage = { quota: number; scans: number; assets: number; database: number; total: number; percent: number; warning: boolean };
type ExamUsage = { id: number; title: string; exam_date: string; results: number; images: number; bytes: number; purged_at: string | null; is_archived: boolean };
type Device = { id: number; name: string; user: string | null; scans: number; created_at: string; last_seen: string; current: boolean };

export function fmtBytes(b: number) {
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toLocaleString("uz", { maximumFractionDigits: 2 })} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toLocaleString("uz", { maximumFractionDigits: 1 })} MB`;
  return b ? `${Math.max(1, Math.round(b / 1024))} KB` : "0 KB";
}

/** Xotira va skaner qurilmalari: admin nazorat qiladi, eski imtihonlarni arxivlab tozalaydi. */
export function StoragePage() {
  const canEdit = useCanEdit();
  const q = useQuery({ queryKey: ["storage"], queryFn: () => api<{ usage: StorageUsage; exams: ExamUsage[] }>("/storage") });
  const [purge, setPurge] = useState<ExamUsage | null>(null);

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const { usage: u, exams } = q.data;
  const heavy = [...exams].sort((a, b) => b.bytes - a.bytes);

  return (
    <>
      <PageHeader title={t("Xotira va qurilmalar")} description={t("Eng ko'p joyni skanerlangan titul rasmlari egallaydi. Eski imtihonlarni arxivlab, rasmlarini o'chirsangiz — natijalar jadvali saqlanib qoladi.")} />

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-sm text-muted">{t("Band qilingan joy")}</div>
            <div className="text-3xl font-bold text-fg">
              {fmtBytes(u.total)} <span className="text-base font-medium text-muted">/ {fmtBytes(u.quota)}</span>
            </div>
          </div>
          <Badge tone={u.percent >= 100 ? "danger" : u.warning ? "warn" : "ok"} dot>
            {u.percent}%
          </Badge>
        </div>
        <Progress value={Math.min(u.percent, 100)} tone={u.percent >= 100 ? "danger" : u.warning ? "warn" : "accent"} className="mt-3" />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {(
            [
              [t("Titul rasmlari"), u.scans],
              [t("Savollardagi rasmlar"), u.assets],
              [t("Ma'lumotlar (natijalar, savollar)"), u.database],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-subtle px-3.5 py-2.5">
              <div className="text-xs text-muted">{k}</div>
              <div className="text-base font-semibold text-fg">{fmtBytes(v)}</div>
            </div>
          ))}
        </div>
        {u.warning && (
          <div className="mt-4 flex gap-2.5 rounded-xl bg-warn/10 px-3.5 py-3 text-[13px] text-warn">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {t("Xotira tugayapti. Eski imtihonlarni arxivlab, rasmlarini o'chiring. Joy to'lsa, eng eski imtihonning titul rasmlari avtomatik o'chiriladi (natijalar saqlanadi).")}
          </div>
        )}
      </Card>

      <Card className="mb-6 overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h3 className="text-sm font-semibold text-fg">{t("Imtihonlar bo'yicha")}</h3>
          <p className="text-xs text-muted">{t("Eng ko'p joy olganlari tepada")}</p>
        </div>
        {heavy.length === 0 ? (
          <EmptyState icon={<HardDrive />} title={t("Hali imtihon yo'q")} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t("Imtihon")}</Th>
                <Th className="w-28">{t("Natijalar")}</Th>
                <Th className="w-32">{t("Titul rasmlari")}</Th>
                <Th className="w-28">{t("Hajmi")}</Th>
                <Th className="w-72" />
              </tr>
            </thead>
            <tbody>
              {heavy.map((e) => (
                <tr key={e.id}>
                  <Td>
                    <div className="font-medium text-fg">{e.title}</div>
                    <div className="text-xs text-muted">
                      {formatDate(e.exam_date)}
                      {e.purged_at && ` · ${t("rasmlar o'chirilgan: {d}", { d: formatDate(e.purged_at) })}`}
                    </div>
                  </Td>
                  <Td className="text-[13px]">{e.results}</Td>
                  <Td className="text-[13px]">{e.images}</Td>
                  <Td className="text-[13px] font-semibold">{e.bytes ? fmtBytes(e.bytes) : "—"}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" icon={<Download />} onClick={() => download(`/exams/${e.id}/archive.zip`, `arxiv-${e.id}.zip`)} disabled={!e.results}>
                        {t("Arxiv (ZIP)")}
                      </Button>
                      {canEdit && e.images > 0 && (
                        <Button size="sm" variant="danger" icon={<Trash2 />} onClick={() => setPurge(e)}>
                          {t("Rasmlarni o'chirish")}
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <DevicesCard canEdit={canEdit} />
      {purge && <PurgeDialog exam={purge} onClose={() => setPurge(null)} />}
    </>
  );
}

function PurgeDialog({ exam, onClose }: { exam: ExamUsage; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [downloaded, setDownloaded] = useState(false);
  const m = useMutation({
    mutationFn: () => api<{ images: number; freed: number }>(`/exams/${exam.id}/purge-images`, { method: "POST", body: { confirm: true } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["storage"] });
      toast(t("{n} ta rasm o'chirildi, {s} bo'shadi", { n: r.images, s: fmtBytes(r.freed) }));
      onClose();
    },
  });
  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      title={t("Titul rasmlarini o'chirish")}
      description={exam.title}
      footer={
        <>
          <Button onClick={onClose}>{t("Yopish")}</Button>
          <Button variant="danger" icon={<Trash2 />} disabled={!downloaded} loading={m.isPending} onClick={() => m.mutate()}>
            {t("O'chirish")}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px]">
        <p className="text-muted">
          {t("{n} ta titul rasmi ({s}) butunlay o'chiriladi. Natijalar jadvali, ballar va javoblar saqlanadi — Excel va natija varaqalarini keyin ham olish mumkin.", { n: exam.images, s: fmtBytes(exam.bytes) })}
        </p>
        <Button icon={<Archive />} onClick={() => { download(`/exams/${exam.id}/archive.zip`, `arxiv-${exam.id}.zip`); setDownloaded(true); }}>
          {t("Avval arxivni yuklab olish (ZIP)")}
        </Button>
        <label className="flex items-center gap-2 text-fg">
          <input type="checkbox" checked={downloaded} onChange={(e) => setDownloaded(e.target.checked)} />
          {t("Arxivni yuklab oldim, rasmlarni o'chirish mumkin")}
        </label>
      </div>
    </Dialog>
  );
}

function DevicesCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["scanner-devices"],
    queryFn: () => api<{ limit: number; devices: Device[] }>("/scanner-devices", { headers: { "X-Scanner-Device": currentKey() } }),
  });
  const [del, setDel] = useState<Device | null>(null);
  const m = useMutation({
    mutationFn: (d: Device) => api(`/scanner-devices/${d.id}`, { method: "DELETE" }),
    onSuccess: () => {
      setDel(null);
      qc.invalidateQueries({ queryKey: ["scanner-devices"] });
    },
  });
  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} />;
  const { limit, devices } = q.data;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-fg">
            <ScanLine className="size-4" /> {t("Skaner qurilmalari")}
          </h3>
          <p className="text-xs text-muted">{t("Titul skanerlangan telefon va kompyuterlar. Chegara to'lsa, keraksizini o'chiring.")}</p>
        </div>
        <Badge tone={devices.length >= limit ? "warn" : "neutral"}>
          {devices.length} / {limit}
        </Badge>
      </div>
      {devices.length === 0 ? (
        <EmptyState icon={<Smartphone />} title={t("Hali qurilma yo'q")} text={t("Skaner birinchi marta ishlatilganda qurilma avtomatik qo'shiladi.")} />
      ) : (
        <ul className="divide-y divide-line">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-5 py-3">
              <Smartphone className="size-5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <div className={clsx("truncate text-sm font-medium text-fg")}>
                  {d.name || t("Qurilma")} {d.current && <Badge tone="accent">{t("shu qurilma")}</Badge>}
                </div>
                <div className="truncate text-xs text-muted">
                  {d.user ?? "—"} · {t("{n} ta titul", { n: d.scans })} · {t("oxirgi: {d}", { d: formatDateTime(d.last_seen) })}
                </div>
              </div>
              {canEdit && (
                <button type="button" title={t("O'chirish")} onClick={() => setDel(d)} className="rounded-lg p-1.5 text-muted hover:bg-danger/10 hover:text-danger">
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!del}
        danger
        onClose={() => setDel(null)}
        onConfirm={() => del && m.mutate(del)}
        loading={m.isPending}
        title={t("Qurilmani o'chirish")}
        confirmLabel={t("O'chirish")}
        text={t("«{n}» ro'yxatdan chiqariladi. U qurilmada skaner qayta ishlatilsa, yana qo'shiladi (chegara bo'sh bo'lsa).", { n: del?.name ?? "" })}
      />
    </Card>
  );
}

function currentKey() {
  try {
    return localStorage.getItem("scanner-device-key") ?? "";
  } catch {
    return "";
  }
}

/** Bosh sahifadagi ogohlantirish: xotira 80% dan oshsa */
export function StorageWarning() {
  const q = useQuery({ queryKey: ["storage"], queryFn: () => api<{ usage: StorageUsage }>("/storage"), staleTime: 5 * 60_000 });
  const u = q.data?.usage;
  if (!u?.warning) return null;
  return (
    <a href="/xotira" className="mb-6 flex items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn hover:bg-warn/15">
      <HardDrive className="size-5 shrink-0" />
      <span className="flex-1">{t("Xotira {p}% to'lgan ({a} / {b}). Eski imtihonlarni arxivlang.", { p: u.percent, a: fmtBytes(u.total), b: fmtBytes(u.quota) })}</span>
      <b>{t("Ko'rish")} →</b>
    </a>
  );
}
