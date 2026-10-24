import { useMutation, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, Check, ChevronDown, CircleX, Gift, Mail, Menu, Phone, Send, X } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { BlokTestLogo, BlokTestMark } from "../../components/BlokTestLogo";
import { ApiError, api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { landingIcon, money, planPrice } from "../../lib/landing";
import type { Landing, PublicLanding } from "../../lib/types";

/** BLOK TEST ochiq sayti (asosiy domen bosh sahifasi). Matnlar egasi panelidagi «Sayt» bo'limidan keladi.
 *  Sayt doim yorug' ko'rinishda — panel mavzusiga bog'liq emas. */
export function LandingPage() {
  const q = useQuery({ queryKey: ["public-landing"], queryFn: () => api<PublicLanding>("/public/landing"), staleTime: 60_000 });

  useEffect(() => {
    const seo = q.data?.landing.seo;
    if (!seo) return;
    const prev = document.title;
    document.title = seo.title || "BLOK TEST";
    document.querySelector('meta[name="description"]')?.setAttribute("content", seo.description);
    return () => {
      document.title = prev;
    };
  }, [q.data]);

  if (q.isLoading)
    return (
      <div className="flex min-h-full items-center justify-center bg-[#0E1A3A]">
        <BlokTestMark size={56} className="animate-pulse" />
      </div>
    );
  if (q.error || !q.data)
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 bg-[#F7F6F1] p-6 text-center text-[#0E1A3A]">
        <BlokTestLogo size={48} />
        <p className="text-sm text-[#5A6380]">Sahifa yuklanmadi. Birozdan keyin qayta urinib ko‘ring.</p>
        <button onClick={() => q.refetch()} className="rounded-xl bg-[#0E1A3A] px-5 py-2.5 text-sm font-semibold text-white">
          Qayta yuklash
        </button>
      </div>
    );

  const { landing: L, contacts } = q.data;
  return (
    <div className="landing min-h-full bg-[#F7F6F1] font-sans text-[#0E1A3A] antialiased [color-scheme:light]">
      <style>{LANDING_CSS}</style>
      <Header L={L} />
      <Hero L={L} />
      {L.problems.length > 0 && <Problems L={L} />}
      {L.features.length > 0 && <Features L={L} />}
      {L.subjects.length > 0 && <Subjects L={L} />}
      {(L.steps.length > 0 || L.roles.length > 0) && <Guide L={L} />}
      <Pricing L={L} />
      {L.faq.length > 0 && <Faq L={L} />}
      <LeadSection L={L} contacts={contacts} />
      <Footer contacts={contacts} />
    </div>
  );
}

const LANDING_CSS = `
.landing{scroll-behavior:smooth}
@keyframes bt-scan{0%{top:14%}50%{top:84%}100%{top:14%}}
@keyframes bt-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.bt-scan{animation:bt-scan 4.5s ease-in-out infinite}
.bt-float{animation:bt-float 5s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.bt-scan,.bt-float{animation:none}.landing{scroll-behavior:auto}}
`;

const NAV = [
  { href: "#imkoniyatlar", label: "Imkoniyatlar" },
  { href: "#qollanma", label: "Qo‘llanma" },
  { href: "#narxlar", label: "Narxlar" },
  { href: "#savollar", label: "Savollar" },
];

function Header({ L }: { L: Landing }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const panel = user ? "/tashkilotlar" : "/kirish";
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0E1A3A]/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <a href="#" aria-label="BLOK TEST">
          <BlokTestLogo size={36} dark />
        </a>
        <nav className="ml-auto hidden items-center gap-7 text-sm font-medium text-white/75 md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="transition hover:text-white">
              {n.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Link to={panel} className="hidden rounded-xl px-3 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white sm:block">
            {user ? "Panel" : "Kirish"}
          </Link>
          <a href="#ariza" className="rounded-xl bg-[#E3B954] px-4 py-2 text-sm font-semibold text-[#0E1A3A] shadow-lg shadow-black/20 transition hover:bg-[#EBC867]">
            {L.hero.cta || "Ariza qoldirish"}
          </a>
          <button onClick={() => setOpen(!open)} className="rounded-lg p-2 text-white/80 hover:bg-white/10 md:hidden" aria-label="Menyu">
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-white/10 px-4 pb-4 pt-2 md:hidden">
          {[...NAV, { href: panel, label: user ? "Panel" : "Kirish" }].map((n) => (
            <a key={n.href} href={n.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-[15px] text-white/85 hover:bg-white/10">
              {n.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

function Hero({ L }: { L: Landing }) {
  const h = L.hero;
  return (
    <section className="relative overflow-hidden bg-[#0E1A3A] text-white">
      <div className="pointer-events-none absolute -left-40 -top-40 size-[34rem] rounded-full bg-[#2D55C8]/35 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 right-0 size-[30rem] rounded-full bg-[#E3B954]/15 blur-3xl" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-14 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:pb-24 lg:pt-20">
        <div>
          {h.badge && (
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-semibold tracking-wide text-[#E3B954] ring-1 ring-white/15">
              <span className="size-1.5 rounded-full bg-[#E3B954]" />
              {h.badge}
            </span>
          )}
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[56px]">{h.title}</h1>
          {h.subtitle && <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#C9D2EA]">{h.subtitle}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#ariza" className="inline-flex items-center gap-2 rounded-2xl bg-[#E3B954] px-6 py-3.5 text-[15px] font-bold text-[#0E1A3A] shadow-xl shadow-black/25 transition hover:bg-[#EBC867]">
              {h.cta || "Ariza qoldirish"} <ArrowRight className="size-4" />
            </a>
            {h.cta2 && (
              <a href="#narxlar" className="inline-flex items-center rounded-2xl px-6 py-3.5 text-[15px] font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/10">
                {h.cta2}
              </a>
            )}
          </div>
        </div>
        <HeroVisual />
      </div>
      {L.stats.length > 0 && (
        <div className="relative border-t border-white/10 bg-white/[0.03]">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-y-6 px-4 py-8 sm:px-6 md:grid-cols-4">
            {L.stats.map((s, i) => (
              <div key={i} className="px-2">
                <div className="text-3xl font-extrabold tracking-tight text-[#E3B954]">{s.value}</div>
                <div className="mt-1 text-sm text-[#AEB9D8]">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** Titul va skaner chizmasi — haqiqiy ma'lumotsiz namuna */
function HeroVisual() {
  const answers = [1, 3, 0, 2, 2, 1, 0, 3, 1, 2];
  return (
    <div className="relative mx-auto w-full max-w-[420px]" aria-hidden="true">
      <div className="relative rounded-[28px] bg-[#F9F8F3] p-6 text-[#0E1A3A] shadow-2xl shadow-black/40 ring-1 ring-white/20">
        <div className="mb-4 flex items-center justify-between">
          <span className="size-6 bg-[#0E1A3A]" />
          <span className="text-[11px] font-extrabold tracking-[0.2em]">JAVOBLAR VARAQASI</span>
          <span className="size-6 bg-[#0E1A3A]" />
        </div>
        <div className="space-y-2.5">
          {answers.map((a, r) => (
            <div key={r} className="flex items-center gap-3">
              <span className="w-5 text-right text-[11px] font-bold text-[#5A6380]">{r + 1}</span>
              {"ABCD".split("").map((ch, c) => (
                <span
                  key={ch}
                  className={clsx(
                    "flex size-7 items-center justify-center rounded-full border-2 text-[10px] font-bold",
                    a === c ? "border-[#2E9E6B] bg-[#2E9E6B] text-white" : "border-[#B4BACB] text-[#8A93AC]",
                  )}
                >
                  {ch}
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <span className="size-6 bg-[#0E1A3A]" />
          <span className="text-[10px] text-[#8A93AC]">№ 1024 · 9-A</span>
          <span className="size-6 bg-[#0E1A3A]" />
        </div>
        <div className="bt-scan pointer-events-none absolute inset-x-3 h-1 rounded-full bg-[#E3B954] shadow-[0_0_24px_8px_rgba(227,185,84,0.55)]" />
      </div>
      <div className="bt-float absolute -left-10 top-1/3 hidden items-center gap-2 rounded-2xl bg-[#2E9E6B] px-4 py-2.5 text-sm font-bold text-white shadow-xl sm:flex">
        <Check className="size-4" strokeWidth={3} /> Tekshirildi · 0,6 s
      </div>
      <div className="bt-float absolute -bottom-8 -right-4 w-56 rounded-2xl bg-[#17213F] p-3.5 text-white shadow-2xl ring-1 ring-white/10 [animation-delay:1.2s] sm:-right-10">
        <div className="mb-1.5 flex items-center gap-2 text-[12px] text-[#8E9BC0]">
          <span className="flex size-6 items-center justify-center rounded-full bg-[#2AABEE]">
            <Send className="size-3 text-white" />
          </span>
          Natijalar boti
        </div>
        <div className="text-[13px] font-bold text-[#E3B954]">Test natijasi</div>
        <div className="text-[13px] leading-relaxed text-white/90">
          Ball: <b>172,4</b> · Reyting: <b>3-o‘rin</b>
        </div>
      </div>
    </div>
  );
}

function SectionHead({ eyebrow, title, text, light }: { eyebrow: string; title: string; text?: string; light?: boolean }) {
  return (
    <div className="mx-auto mb-12 max-w-2xl text-center">
      <div className={clsx("text-[13px] font-bold uppercase tracking-[0.18em]", light ? "text-[#E3B954]" : "text-[#8A6A12]")}>{eyebrow}</div>
      <h2 className={clsx("mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl", light ? "text-white" : "text-[#0E1A3A]")}>{title}</h2>
      {text && <p className={clsx("mt-4 text-[17px] leading-relaxed", light ? "text-[#C9D2EA]" : "text-[#5A6380]")}>{text}</p>}
    </div>
  );
}

function Problems({ L }: { L: Landing }) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <SectionHead eyebrow="Muammo" title="Imtihon o‘tkazish hali ham qo‘lda" text="Tanish holatlar — BLOK TEST aynan shularni hal qiladi." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {L.problems.map((p, i) => (
          <div key={i} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#E4E2D8]">
            <CircleX className="size-7 text-[#C2553F]" />
            <h3 className="mt-4 text-lg font-bold">{p.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-[#5A6380]">{p.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Features({ L }: { L: Landing }) {
  return (
    <section id="imkoniyatlar" className="scroll-mt-16 bg-white py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead eyebrow="Imkoniyatlar" title="Tayyorlovdan natijagacha — hammasi bitta tizimda" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {L.features.map((f, i) => (
            <div key={i} className="group rounded-3xl bg-[#F7F6F1] p-6 ring-1 ring-[#ECEAE1] transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-[#0E1A3A] text-[#E3B954] [&_svg]:size-6">{landingIcon(f.icon)}</div>
              <h3 className="mt-5 text-lg font-bold">{f.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[#5A6380]">{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Subjects({ L }: { L: Landing }) {
  return (
    <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <SectionHead eyebrow="Test tuzish" title="Matematika va ingliz tili uchun alohida qulayliklar" />
      <div className="grid gap-5 md:grid-cols-2">
        {L.subjects.map((s, i) => (
          <div key={i} className={clsx("rounded-3xl p-8", i % 2 === 0 ? "bg-[#0E1A3A] text-white" : "bg-white ring-1 ring-[#E4E2D8]")}>
            <div className="flex items-center gap-4">
              <div className={clsx("flex size-12 items-center justify-center rounded-2xl [&_svg]:size-6", i % 2 === 0 ? "bg-white/10 text-[#E3B954]" : "bg-[#EEF2FC] text-[#2D55C8]")}>
                {landingIcon(s.icon)}
              </div>
              <h3 className="text-2xl font-extrabold">{s.title}</h3>
            </div>
            <ul className="mt-6 space-y-3">
              {s.items.map((it, j) => (
                <li key={j} className="flex gap-3 text-[15px] leading-relaxed">
                  <Check className={clsx("mt-0.5 size-5 shrink-0", i % 2 === 0 ? "text-[#E3B954]" : "text-[#2D55C8]")} strokeWidth={2.5} />
                  <span className={i % 2 === 0 ? "text-[#DCE2F2]" : "text-[#3D4660]"}>{it}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Guide({ L }: { L: Landing }) {
  return (
    <section id="qollanma" className="scroll-mt-16 bg-[#0E1A3A] py-20 text-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHead light eyebrow="Qo‘llanma" title={`Bitta imtihon — ${L.steps.length} qadam`} text="Sinflar va fanlar bir marta kiritiladi — keyingi imtihonlarda 1-qadam kerak emas." />
        {L.steps.length > 0 && (
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {L.steps.map((s, i) => (
              <li key={i} className="flex gap-4 rounded-3xl bg-white/[0.05] p-5 ring-1 ring-white/10">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E3B954] text-lg font-extrabold text-[#0E1A3A]">{i + 1}</span>
                <div>
                  <h3 className="font-bold leading-snug">{s.title}</h3>
                  {s.text && <p className="mt-1.5 text-[14px] leading-relaxed text-[#AEB9D8]">{s.text}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
        {L.roles.length > 0 && (
          <>
            <h3 className="mb-6 mt-16 text-center text-2xl font-extrabold">Kim nima qiladi</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {L.roles.map((r, i) => (
                <div key={i} className="rounded-3xl bg-white p-6 text-[#0E1A3A]">
                  <div className="text-[13px] font-bold uppercase tracking-[0.14em] text-[#8A6A12]">{r.title}</div>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#3D4660]">{r.text}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Pricing({ L }: { L: Landing }) {
  const p = L.pricing;
  const cur = p.currency || "$";
  return (
    <section id="narxlar" className="scroll-mt-16 mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <SectionHead eyebrow="Narxlar" title="Oddiy va tushunarli narx" text={p.limit_note} />
      {p.promo_enabled && p.promo_percent > 0 && (
        <div className="mb-8 flex flex-col items-start gap-4 rounded-3xl bg-[#E3B954] p-6 text-[#0E1A3A] sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-center gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#0E1A3A] text-[#E3B954]">
              <Gift className="size-6" />
            </div>
            <div>
              <div className="text-xl font-extrabold">{p.promo_title}</div>
              {p.promo_text && <div className="mt-0.5 text-[15px] font-medium text-[#3D3410]">{p.promo_text}</div>}
            </div>
          </div>
          <div className="text-5xl font-black tracking-tight sm:text-6xl">−{p.promo_percent}%</div>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="rounded-3xl bg-white p-7 ring-1 ring-[#E4E2D8]">
          <div className="text-[13px] font-bold uppercase tracking-[0.14em] text-[#8A6A12]">Ulanish</div>
          <div className="mt-4 flex items-end gap-2">
            <span className="text-5xl font-extrabold tracking-tight">{money(p.setup_fee)}</span>
            <span className="pb-1.5 text-xl font-bold">{cur}</span>
          </div>
          <div className="mt-1 text-sm font-medium text-[#5A6380]">bir marta</div>
          {p.setup_note && <p className="mt-5 text-[15px] leading-relaxed text-[#5A6380]">{p.setup_note}</p>}
          <div className="mt-6 rounded-2xl bg-[#F7F6F1] px-4 py-3 text-sm">
            Obuna: <b>{money(p.monthly)} {cur}</b> / oyiga
          </div>
        </div>
        {p.plans.map((pl, i) => {
          const pr = planPrice(p, pl.months);
          return (
            <div key={i} className={clsx("relative rounded-3xl p-7", pl.highlight ? "bg-[#0E1A3A] text-white shadow-2xl shadow-[#0E1A3A]/30" : "bg-white ring-1 ring-[#E4E2D8]")}>
              {pl.highlight && (
                <span className="absolute -top-3 right-6 rounded-full bg-[#E3B954] px-3 py-1 text-xs font-bold text-[#0E1A3A]">Tavsiya</span>
              )}
              <div className={clsx("text-[13px] font-bold uppercase tracking-[0.14em]", pl.highlight ? "text-[#E3B954]" : "text-[#8A6A12]")}>{pl.name}</div>
              {pl.note && <div className={clsx("mt-1 text-sm", pl.highlight ? "text-[#AEB9D8]" : "text-[#5A6380]")}>{pl.note}</div>}
              <div className="mt-5 flex items-end gap-2">
                <span className="text-5xl font-extrabold tracking-tight">{money(pr.upfront)}</span>
                <span className="pb-1.5 text-xl font-bold">{cur}</span>
              </div>
              <div className={clsx("mt-1 text-sm", pl.highlight ? "text-[#AEB9D8]" : "text-[#5A6380]")}>
                birdaniga to‘lasangiz
                {p.upfront_discount > 0 && (
                  <>
                    {" "}· <s>{money(pr.total)} {cur}</s>{" "}
                    <span className={clsx("rounded-full px-2 py-0.5 text-xs font-bold", pl.highlight ? "bg-[#E3B954] text-[#0E1A3A]" : "bg-[#FBF1D6] text-[#8A6A12]")}>
                      −{p.upfront_discount}%
                    </span>
                  </>
                )}
              </div>
              <div className={clsx("mt-6 rounded-2xl px-4 py-3 text-sm", pl.highlight ? "bg-white/10" : "bg-[#F7F6F1]")}>
                yoki oyma-oy: <b>{money(p.monthly)} {cur}</b> × {pl.months} oy
              </div>
            </div>
          );
        })}
      </div>
      {p.includes.length > 0 && (
        <div className="mt-8 grid gap-3 rounded-3xl bg-white p-6 ring-1 ring-[#E4E2D8] sm:grid-cols-2">
          {p.includes.map((it, i) => (
            <div key={i} className="flex gap-3 text-[15px]">
              <Check className="mt-0.5 size-5 shrink-0 text-[#2E9E6B]" strokeWidth={2.5} />
              {it}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Faq({ L }: { L: Landing }) {
  return (
    <section id="savollar" className="scroll-mt-16 bg-white py-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <SectionHead eyebrow="Savollar" title="Ko‘p beriladigan savollar" />
        <div className="space-y-3">
          {L.faq.map((f, i) => (
            <details key={i} className="group rounded-2xl bg-[#F7F6F1] ring-1 ring-[#ECEAE1] open:bg-white open:shadow-md">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[16px] font-bold [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown className="size-5 shrink-0 text-[#8A93AC] transition group-open:rotate-180" />
              </summary>
              <p className="whitespace-pre-line px-5 pb-5 text-[15px] leading-relaxed text-[#5A6380]">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

type Contacts = PublicLanding["contacts"];

function LeadSection({ L, contacts }: { L: Landing; contacts: Contacts }) {
  return (
    <section id="ariza" className="scroll-mt-16 relative overflow-hidden bg-[#0E1A3A] py-20 text-white">
      <div className="pointer-events-none absolute -right-40 top-0 size-[30rem] rounded-full bg-[#2D55C8]/30 blur-3xl" />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <div>
          <div className="text-[13px] font-bold uppercase tracking-[0.18em] text-[#E3B954]">Aloqa</div>
          <h2 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">{L.cta.title}</h2>
          {L.cta.text && <p className="mt-4 text-[17px] leading-relaxed text-[#C9D2EA]">{L.cta.text}</p>}
          <div className="mt-8 space-y-3">
            {contacts.phone && (
              <ContactRow href={`tel:${contacts.phone.replace(/[^+\d]/g, "")}`} icon={<Phone />} label="Telefon" value={contacts.phone} />
            )}
            {contacts.telegram && (
              <ContactRow href={contacts.telegram_url} icon={<Send />} label="Telegram" value={`@${contacts.telegram}`} tg />
            )}
            {contacts.email && <ContactRow href={`mailto:${contacts.email}`} icon={<Mail />} label="Email" value={contacts.email} />}
          </div>
        </div>
        <LeadForm />
      </div>
    </section>
  );
}

function ContactRow({ href, icon, label, value, tg }: { href: string; icon: ReactNode; label: string; value: string; tg?: boolean }) {
  return (
    <a href={href} target={tg ? "_blank" : undefined} rel="noreferrer" className="flex items-center gap-4 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 transition hover:bg-white/10">
      <span className={clsx("flex size-11 items-center justify-center rounded-xl [&_svg]:size-5", tg ? "bg-[#2AABEE] text-white" : "bg-white/10 text-[#E3B954]")}>{icon}</span>
      <span>
        <span className="block text-xs font-semibold uppercase tracking-wider text-[#8E9BC0]">{label}</span>
        <span className="block text-lg font-bold">{value}</span>
      </span>
    </a>
  );
}

const inputCls =
  "w-full rounded-xl border border-[#D9DCE5] bg-white px-4 py-3 text-[15px] text-[#0E1A3A] outline-none transition placeholder:text-[#A0A7BB] focus:border-[#2D55C8] focus:ring-4 focus:ring-[#2D55C8]/15";

function LeadForm() {
  const [f, setF] = useState({ name: "", organization: "", phone: "", students: "", message: "", website: "" });
  const m = useMutation({
    mutationFn: () =>
      api("/public/leads", {
        method: "POST",
        body: { ...f, students: f.students ? Number(f.students) : null },
      }),
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (m.isSuccess)
    return (
      <div className="rounded-3xl bg-white p-8 text-center text-[#0E1A3A] shadow-2xl">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-[#E6F5EE] text-[#2E9E6B]">
          <Check className="size-8" strokeWidth={3} />
        </div>
        <h3 className="mt-5 text-2xl font-extrabold">Arizangiz qabul qilindi</h3>
        <p className="mt-2 text-[15px] text-[#5A6380]">Tez orada siz bilan bog‘lanamiz.</p>
      </div>
    );

  return (
    <form onSubmit={submit} className="rounded-3xl bg-white p-6 text-[#0E1A3A] shadow-2xl sm:p-8" noValidate>
      <h3 className="text-2xl font-extrabold">Ariza qoldirish</h3>
      <p className="mt-1 text-sm text-[#5A6380]">Ma’lumotlaringiz faqat siz bilan bog‘lanish uchun ishlatiladi.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <FormField label="Ismingiz" error={err("name")}>
          <input className={inputCls} value={f.name} onChange={set("name")} maxLength={120} autoComplete="name" required />
        </FormField>
        <FormField label="Telefon" error={err("phone")}>
          <input className={inputCls} value={f.phone} onChange={set("phone")} maxLength={30} placeholder="+998 90 123 45 67" type="tel" autoComplete="tel" required />
        </FormField>
        <FormField label="Maktab yoki markaz nomi" error={err("organization")} wide>
          <input className={inputCls} value={f.organization} onChange={set("organization")} maxLength={200} required />
        </FormField>
        <FormField label="O‘quvchilar soni (taxminan)" error={err("students")}>
          <input className={inputCls} value={f.students} onChange={(e) => setF({ ...f, students: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" placeholder="300" />
        </FormField>
        <FormField label="Izoh (ixtiyoriy)" error={err("message")} wide>
          <textarea className={clsx(inputCls, "min-h-24 resize-y")} value={f.message} onChange={set("message")} maxLength={1000} />
        </FormField>
      </div>
      {/* Botlar uchun tuzoq: odamga ko'rinmaydi */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} className="absolute -left-[9999px] size-px opacity-0" aria-hidden="true" />
      {m.error instanceof ApiError && !m.error.fields && (
        <p className="mt-4 rounded-xl bg-[#FCEDEA] px-4 py-3 text-sm text-[#A8402D]">
          {m.error.status === 429 ? "Juda ko‘p urinish. Birozdan keyin qayta yuboring yoki telefon qiling." : m.error.message}
        </p>
      )}
      <button type="submit" disabled={m.isPending} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0E1A3A] px-6 py-4 text-[16px] font-bold text-white transition hover:bg-[#1C2F68] disabled:opacity-60">
        {m.isPending ? "Yuborilmoqda…" : "Yuborish"} <ArrowRight className="size-4" />
      </button>
    </form>
  );
}

function FormField({ label, error, wide, children }: { label: string; error?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={clsx("block", wide && "sm:col-span-2")}>
      <span className="mb-1.5 block text-sm font-semibold text-[#3D4660]">{label}</span>
      {children}
      {error && <span className="mt-1.5 block text-[13px] text-[#C2553F]">{error}</span>}
    </label>
  );
}

function Footer({ contacts }: { contacts: Contacts }) {
  return (
    <footer className="bg-[#0A1430] py-10 text-[#8E9BC0]">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
        <BlokTestLogo size={32} dark />
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="hover:text-white">
              {n.label}
            </a>
          ))}
          {contacts.telegram && (
            <a href={contacts.telegram_url} target="_blank" rel="noreferrer" className="hover:text-white">
              Telegram
            </a>
          )}
        </div>
        <div className="text-sm">
          © {new Date().getFullYear()} BLOK TEST · Muallif:{" "}
          <a href="https://sanjarbekr.uz" className="text-white hover:text-[#E3B954]">
            Sanjarbek Rahmatov
          </a>
        </div>
      </div>
    </footer>
  );
}
