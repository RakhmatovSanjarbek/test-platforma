import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Building2, CalendarClock, CalendarPlus, ChevronRight, GraduationCap, KeyRound, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Hero, HeroChip } from "../../components/Hero";
import { BrandEditor, useAuthedImage } from "../../components/BrandEditor";
import { DEFAULT_COLORS } from "../../lib/colors";
import { SecretBox } from "../../components/SecretBox";
import { Badge, Button, Card, EmptyState, ErrorBlock, Field, FormError, IconTile, Input, NumberInput, LoadingBlock, Progress, StatCard, Table, Td, Textarea, Th } from "../../components/ui";
import { ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { fmtBytes } from "../school/StoragePage";
import { ApiError, BASE_DOMAIN, api } from "../../lib/api";
import { daysUntil, formatDate, pct, relativeTime, slugify, todayLabel } from "../../lib/format";
import type { LicenseState, Organization } from "../../lib/types";

export function licenseTone(s: LicenseState) {
  return ({ active: "ok", grace: "warn", expired: "danger", blocked: "danger", not_started: "neutral" } as const)[s];
}

function orgUrl(o: Organization) {
  const port = window.location.port ? `:${window.location.port}` : "";
  return `${window.location.protocol}//${o.domain}${port}`;
}

export function OrganizationsPage() {
  const q = useQuery({ queryKey: ["orgs"], queryFn: () => api<Organization[]>("/owner/organizations") });
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  const orgs = q.data ?? [];
  const active = orgs.filter((o) => o.license_state === "active").length;
  const students = orgs.reduce((s, o) => s + (o.stats?.students ?? 0), 0);
  const capacity = orgs.reduce((s, o) => s + o.max_students, 0);
  const expiring = orgs.filter((o) => o.license_state === "active" && daysUntil(o.license_end) <= 30).length;

  return (
    <>
      <Hero
        eyebrow={todayLabel()}
        title={t("Tashkilotlar")}
        subtitle={t("Litsenziya bergan o'quv markaz va maktablaringiz. Har biri alohida bazada va o'z manzilida ishlaydi.")}
        percent={orgs.length ? pct(active, orgs.length) : undefined}
        percentLabel={t("Faol litsenziyalar")}
      >
        <button
          onClick={() => setCreating(true)}
          className="inline-flex h-9 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-white/90"
        >
          <Plus className="size-4" /> {t("Yangi tashkilot")}
        </button>
        {expiring > 0 && <HeroChip icon={<CalendarClock />}>{t("{n} ta litsenziya 30 kunda tugaydi", { n: expiring })}</HeroChip>}
      </Hero>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Building2 />} color="blue" label={t("Jami tashkilotlar")} value={orgs.length} />
        <StatCard icon={<ShieldCheck />} color="emerald" label={t("Faol")} value={active} max={orgs.length || undefined} hint={t("Faol litsenziyalar")} />
        <StatCard icon={<CalendarClock />} color="amber" label={t("30 kunda tugaydi")} value={expiring} />
        <StatCard icon={<GraduationCap />} color="violet" label={t("Jami o'quvchilar")} value={students} max={capacity || undefined} hint={t("Litsenziyalar sig'imi")} />
      </div>

      <Card>
        {q.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
        ) : orgs.length === 0 ? (
          <EmptyState
            icon={<Building2 />}
            title={t("Hali tashkilot yo'q")}
            text={t("Birinchi mijozingizni qo'shing: tizim unga alohida manzil va direktor akkauntini yaratadi.")}
            action={
              <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>
                {t("Yangi tashkilot")}
              </Button>
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t("Tashkilot")}</Th>
                <Th>{t("Litsenziya")}</Th>
                <Th className="w-52">{t("O'quvchilar")}</Th>
                <Th>{t("Xodimlar")}</Th>
                <Th>{t("Ulangan sana")}</Th>
                <Th>{t("Oxirgi faollik")}</Th>
                <Th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {orgs.map((o) => {
                const used = o.stats?.students ?? 0;
                const p = pct(used, o.max_students);
                return (
                  <tr key={o.id} onClick={() => setSelected(o.id)} className="group cursor-pointer hover:bg-subtle/50">
                    <Td>
                      <div className="flex items-center gap-3">
                        <IconTile icon={<Building2 />} color="blue" size="sm" />
                        <div>
                          <div className="font-medium text-fg">{o.name}</div>
                          <div className="text-xs text-muted">
                            {o.domain}
                            {o.phone && <span> · {o.phone}</span>}
                          </div>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={licenseTone(o.license_state)} dot>
                        {t(o.license_state_label)}
                      </Badge>
                      <div className="mt-1 text-xs text-muted">{t("{date} gacha", { date: formatDate(o.license_end) })}</div>
                    </Td>
                    <Td>
                      <div className="mb-1.5 flex justify-between text-[13px]">
                        <span className="text-fg">
                          {used} <span className="text-muted">/ {o.max_students}</span>
                        </span>
                        <span className="text-xs font-medium text-muted">{p}%</span>
                      </div>
                      <Progress value={p} tone={p >= 100 ? "danger" : p >= 90 ? "warn" : "accent"} />
                    </Td>
                    <Td className="text-[13px] text-muted">{t("{a} admin · {t} o'qituvchi", { a: o.stats?.admins ?? 0, t: o.stats?.teachers ?? 0 })}</Td>
                    <Td className="whitespace-nowrap text-[13px] text-muted">{formatDate(o.created_at)}</Td>
                    <Td className="text-[13px] text-muted">{relativeTime(o.stats?.last_login)}</Td>
                    <Td>
                      <ChevronRight className="size-4 text-muted opacity-0 transition group-hover:opacity-100" />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <CreateOrgDialog open={creating} onClose={() => setCreating(false)} />
      {selected !== null && <OrgDetail id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

const today = () => new Date().toISOString().slice(0, 10);
const plusYear = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
};

function SectionTitle({ children }: { children: string }) {
  return <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{children}</h3>;
}

function CreateOrgDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const empty = {
    name: "", slug: "", license_start: today(), license_end: plusYear(), max_students: 500, max_admins: 5, max_devices: 3,
    storage_gb: 5, phone: "", address: "", director_last_name: "", director_first_name: "", director_middle_name: "",
  };
  const [f, setF] = useState(empty);
  const [brand, setBrand] = useState({ ...DEFAULT_COLORS });
  const [logo, setLogo] = useState<File | null>(null);
  const logoPreview = useObjectUrl(logo);
  const [slugTouched, setSlugTouched] = useState(false);
  const [created, setCreated] = useState<Organization | null>(null);
  const set = (k: keyof typeof empty, v: string | number) => setF((s) => ({ ...s, [k]: v }));

  const m = useMutation({
    mutationFn: () => {
      const { storage_gb, ...rest } = f;
      return api<Organization>("/owner/organizations", {
        method: "POST",
        body: { ...rest, storage_quota_mb: Math.round(storage_gb * 1024), color_primary: brand.primary, color_secondary: brand.secondary },
      }).then(async (o) => {
        // Tashkilot yaratilgach logotip alohida yuklanadi
        if (logo) {
          const form = new FormData();
          form.append("file", logo);
          return api<Organization>(`/owner/organizations/${o.id}/logo`, { method: "POST", form }).then((x) => ({ ...x, director: o.director, director_one_time_password: o.director_one_time_password }));
        }
        return o;
      });
    },
    onSuccess: (o) => {
      setCreated(o);
      qc.invalidateQueries({ queryKey: ["orgs"] });
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);

  const close = () => {
    setF(empty);
    setBrand({ ...DEFAULT_COLORS });
    setLogo(null);
    setSlugTouched(false);
    setCreated(null);
    m.reset();
    onClose();
  };

  if (created) {
    return (
      <Dialog
        open={open}
        onClose={close}
        title={t("Tashkilot yaratildi")}
        description={t("{name} uchun direktor akkaunti tayyor", { name: created.name })}
        footer={
          <Button variant="primary" onClick={close}>
            {t("Tayyor")}
          </Button>
        }
      >
        <SecretBox
          orgName={created.name}
          fullName={created.director?.full_name ?? ""}
          roleLabel={t("Direktor")}
          username={created.director?.username ?? ""}
          password={created.director_one_time_password ?? ""}
          url={orgUrl(created)}
        />
      </Dialog>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t("Yangi tashkilot")}
      description={t("Tizim alohida baza sxemasi, manzil va direktor akkauntini yaratadi")}
      size="lg"
      footer={
        <>
          <Button onClick={close}>{t("Bekor qilish")}</Button>
          <Button variant="primary" type="submit" form="org-form" loading={m.isPending}>
            {t("Yaratish")}
          </Button>
        </>
      }
    >
      <form id="org-form" onSubmit={submit} className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Tashkilot nomi")} error={err("name")} className="sm:col-span-2">
            <Input
              value={f.name}
              onChange={(e) => {
                set("name", e.target.value);
                if (!slugTouched) set("slug", slugify(e.target.value));
              }}
              placeholder={t("Masalan: Ilm ziyo o'quv markazi")}
              required
            />
          </Field>
          <Field
            label={t("Manzil")}
            hint={t("{domain} — keyin o'zgartirib bo'lmaydi", { domain: `${f.slug || "nomi"}.${BASE_DOMAIN}` })}
            error={err("slug")}
            className="sm:col-span-2"
          >
            <Input
              value={f.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set("slug", e.target.value.toLowerCase());
              }}
              required
            />
          </Field>
          <Field label={t("Telefon")} hint={t("Ixtiyoriy")} error={err("phone")}>
            <Input value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+998 71 123 45 67" />
          </Field>
          <Field label={t("Manzil (joylashuv)")} hint={t("Ixtiyoriy")}>
            <Input value={f.address} onChange={(e) => set("address", e.target.value)} placeholder={t("Masalan: Toshkent, Chilonzor tumani")} />
          </Field>
        </section>

        <section>
          <SectionTitle>{t("Logotip va ranglar")}</SectionTitle>
          <BrandEditor
            preview={logoPreview}
            primary={brand.primary}
            secondary={brand.secondary}
            name={f.name}
            onFile={(file, c) => {
              setLogo(file);
              setBrand(c);
            }}
            onRemove={() => setLogo(null)}
            onColors={setBrand}
          />
        </section>

        <section>
          <SectionTitle>{t("Litsenziya")}</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Boshlanishi")}>
              <Input type="date" value={f.license_start} onChange={(e) => set("license_start", e.target.value)} required />
            </Field>
            <Field label={t("Tugashi")} error={err("license_end")}>
              <Input type="date" value={f.license_end} onChange={(e) => set("license_end", e.target.value)} required />
            </Field>
            <Field label={t("O'quvchilar chegarasi")}>
              <NumberInput min={1} value={f.max_students} onValueChange={(n) => set("max_students", n)} />
            </Field>
            <Field label={t("Administratorlar chegarasi")}>
              <NumberInput min={1} value={f.max_admins} onValueChange={(n) => set("max_admins", n)} />
            </Field>
            <Field label={t("Skaner qurilmalari")}>
              <NumberInput min={1} value={f.max_devices} onValueChange={(n) => set("max_devices", n)} />
            </Field>
            <Field label={t("Xotira (GB)")}>
              <NumberInput min={1} step={0.5} value={f.storage_gb} onValueChange={(n) => set("storage_gb", n)} />
            </Field>
          </div>
        </section>

        <section>
          <SectionTitle>{t("Direktor")}</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("Familiya")}>
              <Input value={f.director_last_name} onChange={(e) => set("director_last_name", e.target.value)} required />
            </Field>
            <Field label={t("Ism")}>
              <Input value={f.director_first_name} onChange={(e) => set("director_first_name", e.target.value)} required />
            </Field>
            <Field label={t("Otasining ismi")}>
              <Input value={f.director_middle_name} onChange={(e) => set("director_middle_name", e.target.value)} />
            </Field>
          </div>
        </section>
        {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
      </form>
    </Dialog>
  );
}

function OrgDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["org", id], queryFn: () => api<Organization>(`/owner/organizations/${id}`) });
  const [edit, setEdit] = useState<Partial<Organization> | null>(null);
  const [confirm, setConfirm] = useState<"block" | "unblock" | "reset" | null>(null);
  const [otp, setOtp] = useState<string | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["orgs"] });
    qc.invalidateQueries({ queryKey: ["org", id] });
  };
  const save = useMutation({
    mutationFn: (body: Partial<Organization>) => api(`/owner/organizations/${id}`, { method: "PATCH", body }),
    onSuccess: () => {
      toast(t("Saqlandi"));
      setEdit(null);
      refresh();
    },
  });
  const logoSrc = useAuthedImage(q.data?.logo_url ?? null);
  const logoM = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api(`/owner/organizations/${id}/logo`, { method: "POST", form });
    },
    onSuccess: () => {
      toast(t("Logotip yuklandi. Ranglarni tekshirib, saqlang."));
      refresh();
    },
    onError: (err) => toast(t((err as Error).message), "error"),
  });
  const removeLogo = useMutation({
    mutationFn: () => api(`/owner/organizations/${id}/logo`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const act = useMutation({
    mutationFn: (kind: "block" | "unblock" | "reset") =>
      api<{ one_time_password?: string }>(`/owner/organizations/${id}/${kind === "reset" ? "reset-director-password" : kind}`, { method: "POST" }),
    onSuccess: (r, kind) => {
      setConfirm(null);
      refresh();
      if (kind === "reset" && r.one_time_password) setOtp(r.one_time_password);
      else toast(kind === "block" ? t("Tashkilot bloklandi") : t("Blok olib tashlandi"));
    },
  });

  const o = q.data;
  const e = edit ?? o;

  return (
    <Dialog
      open
      onClose={onClose}
      side
      title={o?.name ?? "…"}
      description={o?.domain}
      footer={
        edit && e && !otp ? (
          <div className="flex w-full items-center justify-between gap-3">
            <span className={save.error ? "min-w-0 truncate text-[13px] text-danger" : "min-w-0 truncate text-[13px] text-muted"}>
              {save.error ? t((save.error as Error).message) : t("O'zgarishlar saqlanmagan")}
            </span>
            <div className="flex gap-2">
              <Button onClick={() => { setEdit(null); save.reset(); }}>{t("Bekor qilish")}</Button>
              <Button
                variant="primary"
                loading={save.isPending}
                onClick={() => {
                  // Bo'sh qoldirilgan majburiy maydon bo'lsa, brauzer shu maydonni ko'rsatadi
                  const bad = document.querySelector<HTMLInputElement>("[role=dialog] input:invalid");
                  if (bad) return void bad.reportValidity();
                  save.mutate({
                    name: e.name, phone: e.phone, address: e.address,
                    license_start: e.license_start, license_end: e.license_end, max_students: e.max_students,
                    max_admins: e.max_admins, max_devices: e.max_devices, storage_quota_mb: e.storage_quota_mb, notes: e.notes,
                    color_primary: e.color_primary, color_secondary: e.color_secondary,
                  });
                }}
              >
                {t("Saqlash")}
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {!o || !e ? (
        <LoadingBlock />
      ) : otp ? (
        <div className="space-y-4">
          <SecretBox orgName={o.name} fullName={o.director?.full_name ?? ""} roleLabel={t("Direktor")} username={o.director?.username ?? ""} password={otp} url={orgUrl(o)} />
          <Button onClick={() => setOtp(null)} className="w-full">
            {t("Orqaga")}
          </Button>
        </div>
      ) : (
        <div className="space-y-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={licenseTone(o.license_state)} dot>
              {t(o.license_state_label)}
            </Badge>
            <span className="text-[13px] text-muted">
              {o.license_state === "active" ? t("{n} kun qoldi", { n: daysUntil(o.license_end) }) : t("{date} gacha", { date: formatDate(o.license_end) })}
            </span>
            <span className="ml-auto flex items-center gap-1.5 text-[13px] text-muted">
              <CalendarPlus className="size-3.5" />
              {t("Ulangan sana")}: {formatDate(o.created_at)}
            </span>
          </div>

          <section className="grid grid-cols-3 gap-3">
            {[
              [t("O'quvchilar"), `${o.stats?.students ?? 0} / ${o.max_students}`],
              [t("Sinflar"), o.stats?.classes ?? 0],
              [t("O'qituvchilar"), o.stats?.teachers ?? 0],
              [t("Administratorlar"), `${o.stats?.admins ?? 0} / ${o.max_admins}`],
              [t("Skaner qurilmalari"), `${o.stats?.devices ?? 0} / ${o.max_devices}`],
              [t("Xotira"), `${fmtBytes(o.stats?.storage_bytes ?? 0)} / ${fmtBytes(o.storage_quota_mb * 1024 * 1024)}`],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-2xl bg-subtle px-3 py-3">
                <div className="text-xs text-muted">{k}</div>
                <div className="mt-0.5 text-lg font-semibold text-fg">{v}</div>
              </div>
            ))}
          </section>

          <section>
            <SectionTitle>{t("Asosiy ma'lumotlar")}</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Tashkilot nomi")} className="sm:col-span-2" error={save.error instanceof ApiError ? save.error.fieldError("name") : undefined}>
                <Input value={e.name} onChange={(ev) => setEdit({ ...e, name: ev.target.value })} />
              </Field>
              <Field label={t("Telefon")} error={save.error instanceof ApiError ? save.error.fieldError("phone") : undefined}>
                <Input value={e.phone} onChange={(ev) => setEdit({ ...e, phone: ev.target.value })} placeholder="+998 71 123 45 67" />
              </Field>
              <Field label={t("Manzil (joylashuv)")}>
                <Input value={e.address} onChange={(ev) => setEdit({ ...e, address: ev.target.value })} />
              </Field>
            </div>
          </section>

          <section>
            <SectionTitle>{t("Logotip va ranglar")}</SectionTitle>
            <BrandEditor
              preview={logoSrc}
              primary={e.color_primary ?? DEFAULT_COLORS.primary}
              secondary={e.color_secondary ?? DEFAULT_COLORS.secondary}
              name={e.name}
              busy={logoM.isPending}
              onFile={(file, c) => {
                logoM.mutate(file);
                setEdit({ ...e, color_primary: c.primary, color_secondary: c.secondary });
              }}
              onRemove={o.logo_url ? () => removeLogo.mutate() : undefined}
              onColors={(c) => setEdit({ ...e, color_primary: c.primary, color_secondary: c.secondary })}
            />
          </section>

          <section>
            <SectionTitle>{t("Litsenziya")}</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Boshlanishi")}>
                <Input type="date" value={e.license_start} onChange={(ev) => setEdit({ ...e, license_start: ev.target.value })} />
              </Field>
              <Field label={t("Tugashi")}>
                <Input type="date" value={e.license_end} onChange={(ev) => setEdit({ ...e, license_end: ev.target.value })} />
              </Field>
              <Field label={t("O'quvchilar chegarasi")}>
                <NumberInput value={e.max_students} onValueChange={(n) => setEdit({ ...e, max_students: n })} />
              </Field>
              <Field label={t("Administratorlar chegarasi")}>
                <NumberInput value={e.max_admins} onValueChange={(n) => setEdit({ ...e, max_admins: n })} />
              </Field>
              <Field label={t("Skaner qurilmalari")}>
                <NumberInput value={e.max_devices} onValueChange={(n) => setEdit({ ...e, max_devices: n })} />
              </Field>
              <Field label={t("Xotira (MB)")}>
                <NumberInput value={e.storage_quota_mb} onValueChange={(n) => setEdit({ ...e, storage_quota_mb: n })} />
              </Field>
              <Field label={t("Izoh")} className="sm:col-span-2" hint={t("Faqat sizga ko'rinadi: to'lov, shartnoma va hokazo")}>
                <Textarea value={e.notes} onChange={(ev) => setEdit({ ...e, notes: ev.target.value })} />
              </Field>
            </div>
          </section>

          <section>
            <SectionTitle>{t("Direktor")}</SectionTitle>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-fg">{o.director?.full_name ?? "—"}</div>
                <div className="font-mono text-xs text-muted">{o.director?.username}</div>
              </div>
              <Button size="sm" icon={<KeyRound />} onClick={() => setConfirm("reset")}>
                {t("Parolni tiklash")}
              </Button>
            </div>
          </section>

          <section className="border-t border-line pt-6">
            {o.is_active ? (
              <Button variant="danger" icon={<Ban />} onClick={() => setConfirm("block")}>
                {t("Tashkilotni bloklash")}
              </Button>
            ) : (
              <Button variant="primary" icon={<RotateCcw />} onClick={() => setConfirm("unblock")}>
                {t("Blokdan chiqarish")}
              </Button>
            )}
            <p className="mt-2 text-[13px] text-muted">{t("Bloklansa veb-panel, mobil ilova va bot bir vaqtda yopiladi. Ma'lumotlar o'chmaydi.")}</p>
          </section>
        </div>
      )}

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && act.mutate(confirm)}
        loading={act.isPending}
        danger={confirm === "block"}
        title={confirm === "block" ? t("Tashkilotni bloklash") : confirm === "unblock" ? t("Blokdan chiqarish") : t("Direktor parolini tiklash")}
        confirmLabel={confirm === "block" ? t("Bloklash") : confirm === "unblock" ? t("Blokdan chiqarish") : t("Tiklash")}
        text={
          confirm === "block"
            ? t("{name} foydalanuvchilari tizimga kira olmaydi.", { name: o?.name ?? "" })
            : confirm === "unblock"
              ? t("Tashkilot yana ishlay boshlaydi.")
              : t("Direktorga yangi bir martalik parol beriladi, ochiq seanslari yopiladi.")
        }
      />
    </Dialog>
  );
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}
