import { useMutation } from "@tanstack/react-query";
import { KeyRound, Pencil, ShieldCheck, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import { LangSwitcher } from "../components/LangSwitcher";
import { Avatar, Button, Card, Field, FormError, IconTile, Input, PageHeader } from "../components/ui";
import { useToast } from "../components/ui/toast";
import { t } from "../i18n";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Me } from "../lib/types";
import { ChangePasswordForm } from "./auth/ChangePasswordPage";

export function ProfilePage() {
  const { user } = useAuth();
  const toast = useToast();
  if (!user) return null;
  return (
    <>
      <PageHeader title={t("Profil")} />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <Card className="overflow-hidden">
            <div className="h-20 bg-gradient-to-r from-[#2f4ae0] to-[#7c3aed]" />
            <div className="-mt-8 px-5 pb-5">
              <div className="inline-block rounded-full ring-4 ring-surface">
                <Avatar name={`${user.first_name} ${user.last_name}`} />
              </div>
              <div className="mt-2 text-lg font-semibold text-fg">{user.full_name}</div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-[13px] text-muted">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5" /> {t(user.role_label)}
                </span>
                <span className="flex items-center gap-1.5 font-mono">
                  <User className="size-3.5" /> {user.username}
                </span>
              </div>
            </div>
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 text-[15px] font-semibold text-fg">{t("Interfeys tili")}</h2>
            <p className="mb-4 text-[13px] text-muted">{t("Tanlangan til shu qurilmada eslab qolinadi.")}</p>
            <LangSwitcher />
          </Card>
        </div>
        <div className="space-y-6 lg:col-span-3">
          <ProfileForm user={user} onSaved={() => toast(t("Saqlandi"))} />
          <Card className="p-6">
            <div className="mb-5 flex items-center gap-3">
              <IconTile icon={<KeyRound />} color="violet" />
              <div>
                <h2 className="text-[15px] font-semibold text-fg">{t("Login va parolni o'zgartirish")}</h2>
                <p className="text-[13px] text-muted">{t("Parol o'zgargach, boshqa qurilmalardagi seanslaringiz yopiladi.")}</p>
              </div>
            </div>
            <ChangePasswordForm onDone={() => toast(t("Parol yangilandi"))} />
          </Card>
        </div>
      </div>
    </>
  );
}

/** Shaxsiy ma'lumotlar. Platforma egasi ismini ham o'zgartiradi, boshqalar faqat telefonini. */
function ProfileForm({ user, onSaved }: { user: Me; onSaved: () => void }) {
  const { updateUser } = useAuth();
  const canEditName = user.role === "owner";
  const [f, setF] = useState({ last_name: user.last_name, first_name: user.first_name, middle_name: user.middle_name, phone: user.phone });
  const m = useMutation({
    mutationFn: () => api<Me>("/auth/me", { method: "PATCH", body: canEditName ? f : { phone: f.phone } }),
    onSuccess: (me) => {
      // Sidebar va sarlavhalardagi ism darhol yangilansin
      updateUser(me);
      onSaved();
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <Card className="p-6">
      <div className="mb-5 flex items-center gap-3">
        <IconTile icon={<Pencil />} color="blue" />
        <div>
          <h2 className="text-[15px] font-semibold text-fg">{t("Shaxsiy ma'lumotlar")}</h2>
          <p className="text-[13px] text-muted">
            {canEditName ? t("Ism, familiya va telefon raqamingiz") : t("Ism va familiyangizni administrator o'zgartiradi")}
          </p>
        </div>
      </div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Familiya")} error={err("last_name")}>
          <Input value={f.last_name} disabled={!canEditName} onChange={(e) => setF({ ...f, last_name: e.target.value })} required />
        </Field>
        <Field label={t("Ism")} error={err("first_name")}>
          <Input value={f.first_name} disabled={!canEditName} onChange={(e) => setF({ ...f, first_name: e.target.value })} required />
        </Field>
        <Field label={t("Otasining ismi")}>
          <Input value={f.middle_name} disabled={!canEditName} onChange={(e) => setF({ ...f, middle_name: e.target.value })} />
        </Field>
        <Field label={t("Telefon")} error={err("phone")}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+998 90 123 45 67" />
        </Field>
        {m.error instanceof ApiError && !m.error.fields && (
          <div className="sm:col-span-2">
            <FormError error={m.error} />
          </div>
        )}
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" loading={m.isPending}>
            {t("Saqlash")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
