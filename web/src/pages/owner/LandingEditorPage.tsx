import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDown, ArrowUp, ExternalLink, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Card, ErrorBlock, Field, Input, LoadingBlock, NumberInput, PageHeader, Select, Textarea } from "../../components/ui";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { landingIcon, money, planPrice } from "../../lib/landing";
import type { Landing, LandingSection, OwnerLanding } from "../../lib/types";

type Tab = "main" | "features" | "guide" | "pricing" | "faq";
const TABS: { id: Tab; label: string; sections: LandingSection[] }[] = [
  { id: "main", label: "Asosiy", sections: ["hero", "stats", "cta", "seo"] },
  { id: "features", label: "Imkoniyatlar", sections: ["problems", "features", "subjects"] },
  { id: "guide", label: "Qo'llanma", sections: ["steps", "roles"] },
  { id: "pricing", label: "Narxlar", sections: ["pricing"] },
  { id: "faq", label: "Savollar", sections: ["faq"] },
];

/** Platforma egasi: ochiq sayt (bosh sahifa) matnlari, narxlar va chegirmalar */
export function LandingEditorPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["owner-landing"], queryFn: () => api<OwnerLanding>("/owner/landing") });
  const [draft, setDraft] = useState<Landing | null>(null);
  const [tab, setTab] = useState<Tab>("main");
  useEffect(() => {
    if (q.data) setDraft(structuredClone(q.data.landing));
  }, [q.data]);

  const dirty = useMemo(() => {
    if (!q.data || !draft) return [] as LandingSection[];
    return (Object.keys(draft) as LandingSection[]).filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(q.data.landing[k]));
  }, [draft, q.data]);

  const save = useMutation({
    mutationFn: (body: { landing?: Partial<Landing>; reset?: LandingSection[] }) => api<OwnerLanding>("/owner/landing", { method: "PATCH", body }),
    onSuccess: (r) => {
      qc.setQueryData(["owner-landing"], r);
      qc.invalidateQueries({ queryKey: ["public-landing"] });
      toast(t("Saqlandi"));
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : t("Xatolik yuz berdi."), "error"),
  });

  if (q.isLoading || !draft) return q.error ? <ErrorBlock error={q.error} onRetry={() => q.refetch()} /> : <LoadingBlock />;
  const data = q.data!;
  const set = <K extends LandingSection>(k: K, v: Landing[K]) => setDraft({ ...draft, [k]: v });
  const current = TABS.find((x) => x.id === tab)!;
  const resetable = current.sections.filter((s) => data.customized.includes(s));

  const doSave = () => save.mutate({ landing: Object.fromEntries(dirty.map((k) => [k, draft[k]])) as Partial<Landing> });
  const doReset = () => {
    if (window.confirm(t("Bu bo'lim matnlari standart holatga qaytariladi. Davom etasizmi?"))) save.mutate({ reset: resetable });
  };

  return (
    <>
      <PageHeader
        title={t("Sayt")}
        description={t("Bosh sahifadagi matnlar, qo'llanma, narxlar va chegirmalar")}
        actions={
          <a href="/" target="_blank" rel="noreferrer">
            <Button icon={<ExternalLink />}>{t("Saytni ochish")}</Button>
          </a>
        }
      />
      <div className="sticky top-14 z-20 -mx-4 mb-6 flex flex-wrap items-center gap-2 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8 lg:top-0">
        <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-subtle p-1">
          {TABS.map((x) => {
            const changed = x.sections.some((s) => dirty.includes(s));
            return (
              <button
                key={x.id}
                onClick={() => setTab(x.id)}
                className={clsx("relative rounded-lg px-3 py-1.5 text-[13px] font-medium transition", tab === x.id ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg")}
              >
                {t(x.label)}
                {changed && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-warn" />}
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex gap-2">
          {resetable.length > 0 && (
            <Button size="sm" variant="ghost" icon={<RotateCcw />} onClick={doReset} disabled={save.isPending}>
              {t("Asl holiga qaytarish")}
            </Button>
          )}
          <Button variant="primary" onClick={doSave} disabled={!dirty.length} loading={save.isPending}>
            {dirty.length ? t("Saqlash ({n})", { n: dirty.length }) : t("Saqlangan")}
          </Button>
        </div>
      </div>

      <div className="space-y-6">
        {tab === "main" && (
          <>
            <Section title={t("Bosh qism")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("Kichik yozuv (tepada)")}>
                  <Input value={draft.hero.badge} maxLength={80} onChange={(e) => set("hero", { ...draft.hero, badge: e.target.value })} />
                </Field>
                <Field label={t("Sarlavha")}>
                  <Input value={draft.hero.title} maxLength={140} onChange={(e) => set("hero", { ...draft.hero, title: e.target.value })} />
                </Field>
                <Field label={t("Matn")} className="sm:col-span-2">
                  <Textarea value={draft.hero.subtitle} maxLength={320} onChange={(e) => set("hero", { ...draft.hero, subtitle: e.target.value })} />
                </Field>
                <Field label={t("Asosiy tugma")}>
                  <Input value={draft.hero.cta} maxLength={40} onChange={(e) => set("hero", { ...draft.hero, cta: e.target.value })} />
                </Field>
                <Field label={t("Ikkinchi tugma")}>
                  <Input value={draft.hero.cta2} maxLength={40} onChange={(e) => set("hero", { ...draft.hero, cta2: e.target.value })} />
                </Field>
              </div>
            </Section>
            <Section title={t("Raqamlar")} hint={t("Bosh qism ostidagi qisqa ko'rsatkichlar (4 tagacha yaxshi ko'rinadi)")}>
              <ListEditor
                items={draft.stats}
                max={6}
                onChange={(v) => set("stats", v)}
                blank={{ value: "", label: "" }}
                render={(it, up) => (
                  <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
                    <Input placeholder="< 1 s" value={it.value} maxLength={20} onChange={(e) => up({ ...it, value: e.target.value })} />
                    <Input placeholder={t("Izoh")} value={it.label} maxLength={70} onChange={(e) => up({ ...it, label: e.target.value })} />
                  </div>
                )}
              />
            </Section>
            <Section title={t("Ariza bo'limi")}>
              <div className="grid gap-4">
                <Field label={t("Sarlavha")}>
                  <Input value={draft.cta.title} maxLength={140} onChange={(e) => set("cta", { ...draft.cta, title: e.target.value })} />
                </Field>
                <Field label={t("Matn")} hint={t("Telefon, Telegram va email «Sozlamalar» bo'limidan olinadi")}>
                  <Textarea value={draft.cta.text} maxLength={320} onChange={(e) => set("cta", { ...draft.cta, text: e.target.value })} />
                </Field>
              </div>
            </Section>
            <Section title={t("Qidiruv tizimlari uchun")} hint={t("Google va Telegram havola ko'rinishida chiqadigan nom va tavsif")}>
              <div className="grid gap-4">
                <Field label={t("Sahifa nomi")}>
                  <Input value={draft.seo.title} maxLength={70} onChange={(e) => set("seo", { ...draft.seo, title: e.target.value })} />
                </Field>
                <Field label={t("Tavsif")}>
                  <Textarea value={draft.seo.description} maxLength={170} onChange={(e) => set("seo", { ...draft.seo, description: e.target.value })} />
                </Field>
              </div>
            </Section>
          </>
        )}

        {tab === "features" && (
          <>
            <Section title={t("Muammolar")} hint={t("Maktablar tanish bo'lgan qiyinchiliklar")}>
              <ItemList items={draft.problems} max={8} onChange={(v) => set("problems", v)} />
            </Section>
            <Section title={t("Imkoniyatlar")}>
              <ListEditor
                items={draft.features}
                max={24}
                onChange={(v) => set("features", v)}
                blank={{ icon: "check", title: "", text: "" }}
                render={(it, up) => (
                  <div className="grid gap-3 sm:grid-cols-[11rem_1fr]">
                    <IconSelect icons={data.icons} value={it.icon} onChange={(icon) => up({ ...it, icon })} />
                    <Input placeholder={t("Sarlavha")} value={it.title} maxLength={80} onChange={(e) => up({ ...it, title: e.target.value })} />
                    <Textarea className="sm:col-span-2" placeholder={t("Matn")} value={it.text} maxLength={320} onChange={(e) => up({ ...it, text: e.target.value })} />
                  </div>
                )}
              />
            </Section>
            <Section title={t("Fanlar bo'yicha qulayliklar")} hint={t("Har bir qator — alohida band")}>
              <ListEditor
                items={draft.subjects}
                max={4}
                onChange={(v) => set("subjects", v)}
                blank={{ icon: "book", title: "", items: [] }}
                render={(it, up) => (
                  <div className="grid gap-3 sm:grid-cols-[11rem_1fr]">
                    <IconSelect icons={data.icons} value={it.icon} onChange={(icon) => up({ ...it, icon })} />
                    <Input placeholder={t("Fan nomi")} value={it.title} maxLength={60} onChange={(e) => up({ ...it, title: e.target.value })} />
                    <Textarea
                      className="min-h-32 sm:col-span-2"
                      value={it.items.join("\n")}
                      onChange={(e) => up({ ...it, items: e.target.value.split("\n").slice(0, 10) })}
                    />
                  </div>
                )}
              />
            </Section>
          </>
        )}

        {tab === "guide" && (
          <>
            <Section title={t("Imtihon qadamlari")} hint={t("Saytdagi «Qo'llanma» bo'limi: qadamlar tartib bilan raqamlanadi")}>
              <ItemList items={draft.steps} max={12} onChange={(v) => set("steps", v)} numbered />
            </Section>
            <Section title={t("Kim nima qiladi")}>
              <ItemList items={draft.roles} max={6} onChange={(v) => set("roles", v)} />
            </Section>
          </>
        )}

        {tab === "pricing" && <PricingEditor value={draft.pricing} onChange={(v) => set("pricing", v)} />}

        {tab === "faq" && (
          <Section title={t("Ko'p beriladigan savollar")}>
            <ListEditor
              items={draft.faq}
              max={20}
              onChange={(v) => set("faq", v)}
              blank={{ q: "", a: "" }}
              render={(it, up) => (
                <div className="grid gap-3">
                  <Input placeholder={t("Savol")} value={it.q} maxLength={180} onChange={(e) => up({ ...it, q: e.target.value })} />
                  <Textarea placeholder={t("Javob")} value={it.a} maxLength={700} onChange={(e) => up({ ...it, a: e.target.value })} />
                </div>
              )}
            />
          </Section>
        )}
      </div>
    </>
  );
}

function PricingEditor({ value: p, onChange }: { value: Landing["pricing"]; onChange: (v: Landing["pricing"]) => void }) {
  const cur = p.currency || "$";
  return (
    <>
      <Section title={t("Asosiy narxlar")}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label={t("Ulanish (bir marta)")}>
            <NumberInput value={p.setup_fee} onValueChange={(n) => onChange({ ...p, setup_fee: Math.round(n) })} />
          </Field>
          <Field label={t("Oylik obuna")}>
            <NumberInput value={p.monthly} onValueChange={(n) => onChange({ ...p, monthly: Math.round(n) })} />
          </Field>
          <Field label={t("Birdaniga to'lov chegirmasi, %")}>
            <NumberInput value={p.upfront_discount} onValueChange={(n) => onChange({ ...p, upfront_discount: Math.min(90, Math.round(n)) })} />
          </Field>
          <Field label={t("Valyuta")}>
            <Input value={p.currency} maxLength={6} onChange={(e) => onChange({ ...p, currency: e.target.value })} />
          </Field>
          <Field label={t("Ulanishga nimalar kiradi")} className="sm:col-span-4">
            <Textarea value={p.setup_note} maxLength={200} onChange={(e) => onChange({ ...p, setup_note: e.target.value })} />
          </Field>
          <Field label={t("Narxlar ostidagi izoh")} className="sm:col-span-4">
            <Input value={p.limit_note} maxLength={220} onChange={(e) => onChange({ ...p, limit_note: e.target.value })} />
          </Field>
        </div>
      </Section>
      <Section title={t("Ta'riflar")} hint={t("Narx avtomatik hisoblanadi: oylik × oylar, birdaniga to'lasa chegirma bilan")}>
        <ListEditor
          items={p.plans}
          max={4}
          onChange={(plans) => onChange({ ...p, plans })}
          blank={{ name: "", months: 12, note: "", highlight: false }}
          render={(it, up) => {
            const pr = planPrice(p, it.months);
            return (
              <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
                <Input placeholder={t("Nomi (masalan: 9 oylik)")} value={it.name} maxLength={40} onChange={(e) => up({ ...it, name: e.target.value })} />
                <NumberInput value={it.months} onValueChange={(n) => up({ ...it, months: Math.max(1, Math.min(36, Math.round(n))) })} />
                <Input className="sm:col-span-2" placeholder={t("Izoh")} value={it.note} maxLength={180} onChange={(e) => up({ ...it, note: e.target.value })} />
                <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                  <label className="flex items-center gap-2 text-[13px] text-fg">
                    <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={it.highlight} onChange={(e) => up({ ...it, highlight: e.target.checked })} />
                    {t("«Tavsiya» belgisi bilan ajratish")}
                  </label>
                  <span className="text-[13px] text-muted">
                    {t("Jami")}: <b className="text-fg">{money(pr.total)} {cur}</b> · {t("birdaniga")}: <b className="text-fg">{money(pr.upfront)} {cur}</b>
                  </span>
                </div>
              </div>
            );
          }}
        />
      </Section>
      <Section title={t("Aksiya")}>
        <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
          <label className="flex items-center gap-2 text-sm font-medium text-fg sm:col-span-2">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={p.promo_enabled} onChange={(e) => onChange({ ...p, promo_enabled: e.target.checked })} />
            {t("Aksiyani saytda ko'rsatish")}
          </label>
          <Field label={t("Sarlavha")}>
            <Input value={p.promo_title} maxLength={80} onChange={(e) => onChange({ ...p, promo_title: e.target.value })} />
          </Field>
          <Field label={t("Chegirma, %")}>
            <NumberInput value={p.promo_percent} onValueChange={(n) => onChange({ ...p, promo_percent: Math.min(90, Math.round(n)) })} />
          </Field>
          <Field label={t("Matn")} className="sm:col-span-2">
            <Input value={p.promo_text} maxLength={220} onChange={(e) => onChange({ ...p, promo_text: e.target.value })} />
          </Field>
        </div>
      </Section>
      <Section title={t("Narxga nimalar kiradi")} hint={t("Har bir qator — alohida band")}>
        <Textarea
          className="min-h-36"
          value={p.includes.join("\n")}
          onChange={(e) => onChange({ ...p, includes: e.target.value.split("\n").slice(0, 14) })}
        />
      </Section>
    </>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card className="p-6">
      <div className="mb-5">
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        {hint && <p className="mt-0.5 text-[13px] text-muted">{hint}</p>}
      </div>
      {children}
    </Card>
  );
}

function IconSelect({ icons, value, onChange }: { icons: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-subtle text-accent [&_svg]:size-5">{landingIcon(value)}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {icons.map((i) => (
          <option key={i} value={i}>
            {i}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Sarlavha + matn ko'rinishidagi bandlar ro'yxati */
function ItemList({ items, max, onChange, numbered }: { items: { title: string; text: string }[]; max: number; onChange: (v: { title: string; text: string }[]) => void; numbered?: boolean }) {
  return (
    <ListEditor
      items={items}
      max={max}
      numbered={numbered}
      onChange={onChange}
      blank={{ title: "", text: "" }}
      render={(it, up) => (
        <div className="grid gap-3">
          <Input placeholder={t("Sarlavha")} value={it.title} maxLength={140} onChange={(e) => up({ ...it, title: e.target.value })} />
          <Textarea placeholder={t("Matn")} value={it.text} maxLength={320} onChange={(e) => up({ ...it, text: e.target.value })} />
        </div>
      )}
    />
  );
}

/** Umumiy ro'yxat muharriri: qo'shish, o'chirish, yuqoriga/pastga surish */
function ListEditor<T>({
  items, max, onChange, blank, render, numbered,
}: {
  items: T[];
  max: number;
  onChange: (v: T[]) => void;
  blank: T;
  render: (item: T, update: (v: T) => void) => ReactNode;
  numbered?: boolean;
}) {
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i} className="flex gap-3 rounded-2xl border border-line bg-subtle/40 p-3">
          <div className="flex flex-col items-center gap-1 pt-1">
            <span className="flex size-7 items-center justify-center rounded-lg bg-surface text-xs font-semibold text-muted ring-1 ring-line">{numbered ? i + 1 : "•"}</span>
            <IconBtn label={t("Yuqoriga")} disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp />
            </IconBtn>
            <IconBtn label={t("Pastga")} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown />
            </IconBtn>
          </div>
          <div className="min-w-0 flex-1">{render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}</div>
          <IconBtn label={t("O'chirish")} danger onClick={() => onChange(items.filter((_, j) => j !== i))}>
            <Trash2 />
          </IconBtn>
        </div>
      ))}
      {items.length < max && (
        <Button size="sm" icon={<Plus />} onClick={() => onChange([...items, structuredClone(blank)])}>
          {t("Qo'shish")}
        </Button>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx("flex size-7 items-center justify-center rounded-lg text-muted transition hover:bg-surface disabled:opacity-30 [&_svg]:size-4", danger ? "hover:text-danger" : "hover:text-fg")}
    >
      {children}
    </button>
  );
}
