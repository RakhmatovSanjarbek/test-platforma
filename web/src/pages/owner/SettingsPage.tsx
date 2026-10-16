import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Eye, LifeBuoy, Mail, Phone, Send } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { SupportCard } from "../../components/SupportCard";
import { Button, Card, ErrorBlock, Field, FormError, IconTile, Input, LoadingBlock, PageHeader } from "../../components/ui";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import type { PlatformSettings } from "../../lib/types";

/** Platforma egasi: tashkilotlar bog'lanadigan yordam kontaktlari */
export function SettingsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["owner-settings"], queryFn: () => api<PlatformSettings>("/owner/settings") });
  const [f, setF] = useState({ support_email: "", support_phone: "", support_telegram: "" });
  useEffect(() => {
    if (q.data) setF({ support_email: q.data.support_email, support_phone: q.data.support_phone, support_telegram: q.data.support_telegram });
  }, [q.data]);

  const m = useMutation({
    mutationFn: () => api<PlatformSettings>("/owner/settings", { method: "PATCH", body: f }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["owner-settings"] });
      qc.invalidateQueries({ queryKey: ["support"] });
      toast(t("Saqlandi"));
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };

  if (q.isLoading) return <LoadingBlock />;
  if (q.error) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;

  return (
    <>
      <PageHeader title={t("Sozlamalar")} description={t("Tashkilotlar siz bilan shu kontaktlar orqali bog'lanadi")} />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="p-6 lg:col-span-3">
          <div className="mb-5 flex items-center gap-3">
            <IconTile icon={<LifeBuoy />} color="blue" />
            <div>
              <h2 className="text-[15px] font-semibold text-fg">{t("Yordam kontaktlari")}</h2>
              <p className="text-[13px] text-muted">{t("Bo'sh qoldirilgan maydon tashkilotlarga ko'rsatilmaydi")}</p>
            </div>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <Field label={t("Telefon")} error={err("support_phone")}>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input className="pl-10" placeholder="+998 90 123 45 67" value={f.support_phone} onChange={(e) => setF({ ...f, support_phone: e.target.value })} />
              </div>
            </Field>
            <Field label="Telegram" hint={t("Foydalanuvchi nomi yoki havola: @sanjarbek yoki https://t.me/sanjarbek")} error={err("support_telegram")}>
              <div className="relative">
                <Send className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input className="pl-10" placeholder="@username" value={f.support_telegram} onChange={(e) => setF({ ...f, support_telegram: e.target.value })} />
              </div>
            </Field>
            <Field label="Email" error={err("support_email")}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <Input className="pl-10" type="email" placeholder="support@example.uz" value={f.support_email} onChange={(e) => setF({ ...f, support_email: e.target.value })} />
              </div>
            </Field>
            {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
            <Button type="submit" variant="primary" loading={m.isPending}>
              {t("Saqlash")}
            </Button>
          </form>
        </Card>
        <Card className="h-fit p-6 lg:col-span-2">
          <div className="mb-4 flex items-center gap-3">
            <IconTile icon={<Eye />} color="slate" size="sm" />
            <div>
              <h2 className="text-[15px] font-semibold text-fg">{t("Tashkilotlar qanday ko'radi")}</h2>
              <p className="text-[13px] text-muted">{t("«Yordam va aloqa» oynasida, litsenziya kartasida va kirish sahifasida")}</p>
            </div>
          </div>
          <SupportCard />
        </Card>
      </div>
      {q.data && <BotCard s={q.data} />}
    </>
  );
}

/** Natijalarni yuboradigan umumiy Telegram bot: token BotFather'dan olinadi */
function BotCard({ s }: { s: PlatformSettings }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [token, setToken] = useState("");
  const m = useMutation({
    mutationFn: (bot_token: string) => api<PlatformSettings>("/owner/settings", { method: "PATCH", body: { bot_token } }),
    onSuccess: (r) => {
      qc.setQueryData(["owner-settings"], r);
      setToken("");
      toast(r.bot_configured ? t("Bot ulandi: @{name}", { name: r.bot_username }) : t("Bot uzildi"));
    },
  });
  return (
    <Card className="mt-6 p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconTile icon={<Bot />} color="cyan" />
          <div>
            <h2 className="text-[15px] font-semibold text-fg">{t("Telegram bot")}</h2>
            <p className="text-[13px] text-muted">{t("O'quvchilar kitobcha raqamini yuborib natijasini oladi. Bitta bot barcha tashkilotlar uchun.")}</p>
          </div>
        </div>
        {s.bot_configured ? (
          <a href={`https://t.me/${s.bot_username}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-[13px] font-medium text-ok">
            <span className="size-2 rounded-full bg-ok" /> @{s.bot_username}
          </a>
        ) : (
          <span className="rounded-full bg-subtle px-3 py-1 text-[13px] text-muted">{t("Ulanmagan")}</span>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate(token);
          }}
          className="space-y-3"
        >
          <Field label={t("Bot tokeni")} hint={t("Token saqlangach ko'rsatilmaydi. Yangisini kiritsangiz, eskisi almashadi.")} error={m.error instanceof ApiError ? m.error.fieldError("bot_token") : undefined}>
            <Input type="password" autoComplete="off" placeholder="123456789:AAF..." value={token} onChange={(e) => setToken(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={!token.trim()} loading={m.isPending && !!token}>
              {s.bot_configured ? t("Tokenni almashtirish") : t("Ulash")}
            </Button>
            {s.bot_configured && (
              <Button type="button" onClick={() => m.mutate("")} loading={m.isPending && !token}>
                {t("Uzish")}
              </Button>
            )}
          </div>
        </form>
        <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-muted">
          <li>{t("Telegram'da @BotFather ni oching va /newbot buyrug'ini yuboring.")}</li>
          <li>{t("Bot nomi va manzilini kiriting (masalan: Natija Bot, natija_test_bot).")}</li>
          <li>{t("BotFather bergan tokenni shu yerga kiriting va «Ulash» ni bosing.")}</li>
          <li>
            {t("Serverda botni ishga tushiring:")} <code className="rounded bg-subtle px-1.5 py-0.5 text-fg">python manage.py run_bot</code>
          </li>
        </ol>
      </div>
    </Card>
  );
}
