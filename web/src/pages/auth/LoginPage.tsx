import { Eye, EyeOff, FileCheck2, ScanLine, Send, ShieldCheck } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Navigate, useNavigate } from "react-router";
import { LangSwitcher } from "../../components/LangSwitcher";
import { SupportCard } from "../../components/SupportCard";
import { Button, Field, FormError, Input } from "../../components/ui";
import { t } from "../../i18n";
import { isOwnerHost } from "../../lib/api";
import { homePath, useAuth } from "../../lib/auth";
import { useOrgInfo } from "../../lib/hooks";
import { OrgMark } from "../../components/Brand";

/** Kirish va parol sahifalari uchun umumiy ko'rinish: chapda brend paneli, o'ngda forma */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const org = useOrgInfo();
  const brand = !isOwnerHost() ? org.data : undefined;
  const features = [
    { icon: <FileCheck2 />, title: t("Shaxsiy test kitoblari"), text: t("Har bir o'quvchiga savollari aralashtirilgan alohida kitob va titul") },
    { icon: <ScanLine />, title: t("Telefonda tekshirish"), text: t("Titul bir necha soniyada skanerlanadi va natija bazaga tushadi") },
    { icon: <Send />, title: t("Natija Telegramda"), text: t("O'quvchi unikal raqami orqali natijasini o'zi oladi") },
    { icon: <ShieldCheck />, title: t("Ishonchli himoya"), text: t("Har bir tashkilot ma'lumoti alohida saqlanadi") },
  ];
  return (
    <div className="grid min-h-full lg:grid-cols-[1.05fr_1fr]">
      <div
        className="relative hidden overflow-hidden bg-gradient-to-br from-[#2f4ae0] via-[#4f46e5] to-[#7c3aed] p-12 text-white lg:flex lg:flex-col"
        style={
          brand
            ? { background: `linear-gradient(135deg, ${brand.color_primary}, ${brand.color_secondary})` }
            : isOwnerHost()
              ? { background: "linear-gradient(135deg, #0E1A3A, #1C2F68 55%, #2D55C8)" }
              : undefined
        }
      >
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 size-[28rem] rounded-full bg-fuchsia-400/20 blur-3xl" />
        <a href={isOwnerHost() ? "/" : undefined} className="relative flex items-center gap-3">
          <OrgMark size={44} light />
          <span className="text-lg font-semibold tracking-tight">{brand?.name ?? "BLOK TEST"}</span>
        </a>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">{t("Imtihonni tayyorlashdan natijagacha — bitta tizimda")}</h2>
          <p className="mt-4 text-base text-white/75">{t("DTM uslubidagi test jarayoni o'quv markaz va maktablar uchun")}</p>
          <div className="mt-10 grid grid-cols-2 gap-4">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur">
                <div className="mb-3 flex size-9 items-center justify-center rounded-xl bg-white/15 [&_svg]:size-[18px]">{f.icon}</div>
                <div className="text-sm font-semibold">{f.title}</div>
                <div className="mt-1 text-xs leading-relaxed text-white/70">{f.text}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex justify-end">
          <LangSwitcher />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">
            <div className="mb-8">
              <OrgMark size={48} className="mb-6 lg:hidden" />
              <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
              {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
            </div>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { status, user, login } = useAuth();
  const org = useOrgInfo();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (status === "auth" && user) {
    return <Navigate to={user.must_change_password ? "/parol" : homePath(user.role)} replace />;
  }

  const owner = isOwnerHost();
  const state = org.data?.license_state;
  const blocked = state && !["active", "grace"].includes(state);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const u = await login(username.trim(), password);
      nav(u.must_change_password ? "/parol" : homePath(u.role), { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={owner ? t("Platforma boshqaruvi") : org.data?.name ?? t("Tizimga kirish")}
      subtitle={owner ? t("Faqat platforma egasi uchun") : t("Login va parolingizni kiriting")}
    >
      {blocked && (
        <div className="mb-5 space-y-3 rounded-xl bg-warn-soft px-3.5 py-3 text-[13px] text-warn">
          <div>
            {t(org.data?.license_state_label ?? "")}. {t("Platforma egasiga murojaat qiling.")}
          </div>
          <SupportCard compact />
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <Field label={t("Login")}>
          <Input
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="ism.familiya"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="h-11"
            required
          />
        </Field>
        <Field label={t("Parol")}>
          <div className="relative">
            <Input
              type={show ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-fg"
              aria-label={show ? t("Parolni yashirish") : t("Parolni ko'rsatish")}
            >
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        <FormError error={error} />
        <Button type="submit" variant="primary" loading={busy} className="h-11 w-full">
          {t("Kirish")}
        </Button>
      </form>
      {!owner && <p className="mt-6 text-center text-[13px] text-muted">{t("Parolni unutdingizmi? Administratoringizga murojaat qiling.")}</p>}
    </AuthLayout>
  );
}
