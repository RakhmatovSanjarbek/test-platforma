import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Inbox, Link2, MessageSquare, Phone, Send, Trash2, Unlink, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge, Button, Card, EmptyState, ErrorBlock, IconTile, LoadingBlock, PageHeader, Select, Textarea } from "../../components/ui";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { formatDateTime } from "../../lib/format";
import type { Lead, LeadStatus, PlatformSettings } from "../../lib/types";

const STATUSES: { value: LeadStatus; label: string; tone: "accent" | "warn" | "ok" | "neutral" }[] = [
  { value: "new", label: "Yangi", tone: "accent" },
  { value: "contacted", label: "Bog'lanildi", tone: "warn" },
  { value: "won", label: "Mijoz bo'ldi", tone: "ok" },
  { value: "lost", label: "Rad etildi", tone: "neutral" },
];

/** Platforma egasi: saytdan kelgan arizalar */
export function LeadsPage() {
  const q = useQuery({ queryKey: ["owner-leads"], queryFn: () => api<Lead[]>("/owner/leads"), refetchInterval: 60_000 });
  const [filter, setFilter] = useState<LeadStatus | "">("");

  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const leads = q.data ?? [];
  const shown = filter ? leads.filter((l) => l.status === filter) : leads;
  const count = (s: LeadStatus) => leads.filter((l) => l.status === s).length;

  return (
    <>
      <PageHeader title={t("Arizalar")} description={t("Saytdagi forma orqali qoldirilgan arizalar")} />
      <TelegramCard />
      <div className="mb-4 flex flex-wrap gap-2">
        <FilterChip active={filter === ""} onClick={() => setFilter("")}>
          {t("Hammasi")} · {leads.length}
        </FilterChip>
        {STATUSES.map((s) => (
          <FilterChip key={s.value} active={filter === s.value} onClick={() => setFilter(s.value)}>
            {t(s.label)} · {count(s.value)}
          </FilterChip>
        ))}
      </div>
      {shown.length === 0 ? (
        <Card>
          <EmptyState icon={<Inbox />} title={t("Hozircha ariza yo'q")} text={t("Saytdagi «Ariza qoldirish» formasi to'ldirilganda shu yerda ko'rinadi.")} />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((l) => (
            <LeadCard key={l.id} lead={l} />
          ))}
        </div>
      )}
    </>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${active ? "bg-accent text-accent-fg" : "bg-subtle text-muted hover:text-fg"}`}
    >
      {children}
    </button>
  );
}

function LeadCard({ lead }: { lead: Lead }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [note, setNote] = useState(lead.note);
  const st = STATUSES.find((s) => s.value === lead.status)!;
  const upd = useMutation({
    mutationFn: (body: Partial<Lead>) => api<Lead>(`/owner/leads/${lead.id}`, { method: "PATCH", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["owner-leads"] });
      toast(t("Saqlandi"));
    },
  });
  const del = useMutation({
    mutationFn: () => api(`/owner/leads/${lead.id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["owner-leads"] }),
  });
  const tel = lead.phone.replace(/[^+\d]/g, "");
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-fg">
            <Building2 className="size-4 shrink-0 text-muted" />
            <span className="truncate">{lead.organization}</span>
          </div>
          <div className="mt-1 text-[13px] text-muted">
            {lead.name} · {formatDateTime(lead.created_at)}
          </div>
        </div>
        <Badge tone={st.tone} dot>
          {t(st.label)}
        </Badge>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={`tel:${tel}`} className="inline-flex items-center gap-1.5 rounded-xl bg-subtle px-3 py-1.5 text-[13px] font-medium text-fg hover:bg-line">
          <Phone className="size-3.5" /> {lead.phone}
        </a>
        {lead.students && (
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-subtle px-3 py-1.5 text-[13px] text-muted">
            <Users className="size-3.5" /> {t("{n} ta o'quvchi", { n: lead.students })}
          </span>
        )}
      </div>
      {lead.message && (
        <p className="mt-3 flex gap-2 whitespace-pre-line rounded-xl bg-subtle/60 p-3 text-[13px] text-fg">
          <MessageSquare className="mt-0.5 size-3.5 shrink-0 text-muted" />
          {lead.message}
        </p>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-[11rem_1fr]">
        <Select value={lead.status} onChange={(e) => upd.mutate({ status: e.target.value as LeadStatus })} aria-label={t("Holat")}>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {t(s.label)}
            </option>
          ))}
        </Select>
        <Textarea className="min-h-10" rows={1} placeholder={t("Izoh (faqat siz ko'rasiz)")} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="mt-3 flex justify-between gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Trash2 />}
          onClick={() => window.confirm(t("Ariza o'chirilsinmi?")) && del.mutate()}
          loading={del.isPending}
        >
          {t("O'chirish")}
        </Button>
        {note !== lead.note && (
          <Button size="sm" variant="primary" onClick={() => upd.mutate({ note })} loading={upd.isPending}>
            {t("Izohni saqlash")}
          </Button>
        )}
      </div>
    </Card>
  );
}

/** Yangi ariza kelganda egasining Telegramiga xabar: bot orqali bir martalik havola bilan bog'lanadi */
function TelegramCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const s = useQuery({ queryKey: ["owner-settings"], queryFn: () => api<PlatformSettings>("/owner/settings") });
  const link = useMutation({
    mutationFn: () => api<{ url: string }>("/owner/lead-telegram", { method: "POST" }),
    onError: (e) => toast(e instanceof ApiError ? t(e.message) : t("Xatolik yuz berdi."), "error"),
  });
  const unlink = useMutation({
    mutationFn: () => api<PlatformSettings>("/owner/lead-telegram", { method: "DELETE" }),
    onSuccess: (r) => qc.setQueryData(["owner-settings"], r),
  });
  if (!s.data) return null;
  const linked = s.data.lead_telegram_linked;
  return (
    <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <IconTile icon={<Send />} color="cyan" />
        <div>
          <div className="text-[15px] font-semibold text-fg">{t("Telegram xabarnoma")}</div>
          <div className="text-[13px] text-muted">
            {linked
              ? t("Yangi ariza kelishi bilan Telegram'ingizga xabar keladi")
              : s.data.bot_configured
                ? t("Bog'lang — yangi ariza haqida darhol xabar olasiz")
                : t("Avval Sozlamalar bo'limida Telegram botni ulang")}
          </div>
        </div>
      </div>
      {linked ? (
        <div className="flex items-center gap-2">
          <Badge tone="ok" dot>
            {t("Ulangan")}
          </Badge>
          <Button size="sm" variant="ghost" icon={<Unlink />} onClick={() => unlink.mutate()} loading={unlink.isPending}>
            {t("Uzish")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {link.data ? (
            <a
              href={link.data.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2AABEE] px-4 text-sm font-medium text-white hover:brightness-110"
            >
              <Send className="size-4" /> {t("Telegram'da ochish va «Start» bosish")}
            </a>
          ) : (
            <Button variant="primary" icon={<Link2 />} disabled={!s.data.bot_configured} onClick={() => link.mutate()} loading={link.isPending}>
              {t("Telegram'ni ulash")}
            </Button>
          )}
          <Button variant="ghost" onClick={() => s.refetch()}>
            {t("Tekshirish")}
          </Button>
        </div>
      )}
    </Card>
  );
}
