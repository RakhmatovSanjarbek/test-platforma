import clsx from "clsx";
import { Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { Button, Field, FormError, Input } from "../../components/ui";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { homePath, useAuth } from "../../lib/auth";
import type { Me } from "../../lib/types";
import { AuthLayout } from "./LoginPage";

/** Parolni almashtirish formasi: birinchi kirishda va profil sahifasida ishlatiladi. */
export function ChangePasswordForm({ onDone, firstTime }: { onDone?: (u: Me) => void; firstTime?: boolean }) {
  const { user, applySession } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [username, setUsername] = useState(user?.username ?? "");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const rules = [
    { ok: next.length >= 8, text: t("Kamida 8 belgi") },
    { ok: /[A-Za-z]/.test(next) && /\d/.test(next), text: t("Harf va raqam") },
    { ok: next.length > 0 && next === repeat, text: t("Ikki marta bir xil") },
  ];
  const valid = rules.every((r) => r.ok) && current.length > 0;
  const fieldErr = (n: string) => (error instanceof ApiError ? error.fieldError(n) : undefined);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const s = await api<{ access: string; user: Me }>("/auth/change-password", {
        method: "POST",
        body: { current_password: current, new_password: next, new_username: username.trim().toLowerCase() },
      });
      applySession(s);
      setCurrent("");
      setNext("");
      setRepeat("");
      onDone?.(s.user);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={firstTime ? t("Bir martalik parol") : t("Joriy parol")} error={fieldErr("current_password")}>
        <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
      </Field>
      <Field label={t("Login")} hint={t("Xohlasangiz loginni ham o'zgartirishingiz mumkin")} error={fieldErr("new_username")}>
        <Input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" spellCheck={false} />
      </Field>
      <Field label={t("Yangi parol")} error={fieldErr("new_password")}>
        <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required />
      </Field>
      <Field label={t("Yangi parolni takrorlang")}>
        <Input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
      </Field>
      <ul className="flex flex-wrap gap-2">
        {rules.map((r) => (
          <li
            key={r.text}
            className={clsx(
              "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition",
              r.ok ? "bg-ok-soft text-ok" : "bg-subtle text-muted",
            )}
          >
            <Check className="size-3.5" />
            {r.text}
          </li>
        ))}
      </ul>
      {error instanceof ApiError && !error.fields && <FormError error={error} />}
      <Button type="submit" variant="primary" loading={busy} disabled={!valid} className={firstTime ? "h-11 w-full" : ""}>
        {firstTime ? t("Saqlash va davom etish") : t("Parolni yangilash")}
      </Button>
    </form>
  );
}

export function ChangePasswordPage() {
  const { status, user, logout } = useAuth();
  const nav = useNavigate();
  if (status !== "auth" || !user) return <Navigate to="/kirish" replace />;
  if (!user.must_change_password) return <Navigate to={homePath(user.role)} replace />;
  return (
    <AuthLayout title={t("Xush kelibsiz, {name}!", { name: user.first_name })} subtitle={t("Davom etish uchun o'zingizga yangi parol o'rnating")}>
      <ChangePasswordForm firstTime onDone={(u) => nav(homePath(u.role), { replace: true })} />
      <button onClick={logout} className="mt-5 w-full text-center text-[13px] text-muted hover:text-fg">
        {t("Chiqish")}
      </button>
    </AuthLayout>
  );
}
