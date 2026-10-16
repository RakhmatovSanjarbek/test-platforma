import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, KeyRound, Lock, Pencil, Plus, Power, Search, ShieldCheck, Unlock, UserPlus, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SecretBox } from "../../components/SecretBox";
import { Avatar, Badge, Button, Card, EmptyState, ErrorBlock, Field, FormError, IconTile, Input, LoadingBlock, PageHeader, Table, Td, Th } from "../../components/ui";
import { ActionMenu, ConfirmDialog, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relativeTime } from "../../lib/format";
import { useDebounced, useOrgInfo } from "../../lib/hooks";
import type { Paginated, StaffUser } from "../../lib/types";

type Kind = "admin" | "teacher";

function texts(kind: Kind) {
  return kind === "admin"
    ? { title: t("Administratorlar"), add: t("Administrator qo'shish"), empty: t("Hali administrator yo'q"), desc: t("Administratorlar o'qituvchilar, sinflar va imtihonlarni boshqaradi") }
    : { title: t("O'qituvchilar"), add: t("O'qituvchi qo'shish"), empty: t("Hali o'qituvchi yo'q"), desc: t("O'qituvchilar o'zlariga biriktirilgan sinf va fanlar uchun test tuzadi") };
}

function statusBadge(u: StaffUser) {
  if (!u.is_active) return <Badge>{t("Faol emas")}</Badge>;
  if (u.is_locked) return <Badge tone="danger" dot>{t("Bloklangan")}</Badge>;
  if (u.must_change_password)
    return u.otp_expired ? <Badge tone="danger" dot>{t("Parol muddati o'tgan")}</Badge> : <Badge tone="warn" dot>{t("Hali kirmagan")}</Badge>;
  return <Badge tone="ok" dot>{t("Faol")}</Badge>;
}

export function UsersPage({ kind }: { kind: Kind }) {
  const { user } = useAuth();
  // Faqat boshqara oladigan rol tugmalarni ko'radi: direktor — administratorlarni, administrator — o'qituvchilarni
  const canManage = (user?.role === "director" && kind === "admin") || (user?.role === "admin" && kind === "teacher");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ["users", kind, q],
    queryFn: () => api<Paginated<StaffUser>>(`/users?role=${kind}&page_size=500${q ? `&q=${encodeURIComponent(q)}` : ""}`),
  });
  const [form, setForm] = useState<StaffUser | "new" | null>(null);
  const [secret, setSecret] = useState<StaffUser | null>(null);
  const [confirm, setConfirm] = useState<{ u: StaffUser; action: "reset-password" | "deactivate" } | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const tx = texts(kind);

  const act = useMutation({
    mutationFn: ({ u, action }: { u: StaffUser; action: string }) => api<StaffUser>(`/users/${u.id}/${action}`, { method: "POST" }),
    onSuccess: (res, { action }) => {
      setConfirm(null);
      qc.invalidateQueries({ queryKey: ["users"] });
      if (action === "reset-password") setSecret(res);
      else toast(action === "deactivate" ? t("Faolsizlantirildi") : action === "activate" ? t("Faollashtirildi") : t("Blokdan chiqarildi"));
    },
    onError: (e) => toast(t((e as Error).message), "error"),
  });

  const users = list.data?.results ?? [];
  const active = users.filter((u) => u.is_active && !u.must_change_password).length;

  return (
    <>
      <PageHeader
        title={tx.title}
        description={tx.desc}
        actions={
          canManage && (
            <Button variant="primary" icon={<Plus />} onClick={() => setForm("new")}>
              {tx.add}
            </Button>
          )
        }
      />

      {!canManage && (
        <div className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-[13px] text-muted">
          <IconTile icon={<Eye />} color="slate" size="sm" />
          {t("Bu ro'yxatni faqat ko'rasiz. O'qituvchilarni administrator qo'shadi va boshqaradi.")}
        </div>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative max-w-xs flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input placeholder={t("Ism yoki login bo'yicha qidirish")} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9" />
          </div>
          {users.length > 0 && (
            <div className="flex items-center gap-2 px-1 text-[13px] text-muted">
              <ShieldCheck className="size-4 text-ok" />
              {t("{a} / {n} faol", { a: active, n: users.length })}
            </div>
          )}
        </div>
        {list.isLoading ? (
          <LoadingBlock />
        ) : list.error ? (
          <ErrorBlock error={list.error} onRetry={() => list.refetch()} />
        ) : users.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={q ? t("Hech kim topilmadi") : tx.empty}
            text={canManage && !q ? t("Qo'shganingizda tizim login va bir martalik parolni o'zi yaratadi.") : undefined}
            action={
              canManage && !q && (
                <Button variant="primary" icon={<UserPlus />} onClick={() => setForm("new")}>
                  {tx.add}
                </Button>
              )
            }
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>{t("F.I.Sh.")}</Th>
                <Th>{t("Login")}</Th>
                {kind === "teacher" && <Th>{t("Biriktirilgan fanlar")}</Th>}
                <Th>{t("Holat")}</Th>
                <Th>{t("Oxirgi kirish")}</Th>
                {canManage && <Th className="w-12" />}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={u.is_active ? "hover:bg-subtle/40" : "opacity-60"}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={`${u.first_name} ${u.last_name}`} />
                      <div className="min-w-0">
                        <div className="font-medium text-fg">{u.full_name}</div>
                        {u.phone && <div className="text-xs text-muted">{u.phone}</div>}
                      </div>
                    </div>
                  </Td>
                  <Td className="font-mono text-[13px] text-muted">{u.username}</Td>
                  {kind === "teacher" && (
                    <Td>
                      {u.assignments.length === 0 ? (
                        <span className="text-[13px] text-warn">{t("Biriktirilmagan")}</span>
                      ) : (
                        <div className="flex max-w-xs flex-wrap gap-1">
                          {u.assignments.slice(0, 4).map((a) => (
                            <Badge key={a} tone="accent">{a}</Badge>
                          ))}
                          {u.assignments.length > 4 && <Badge>+{u.assignments.length - 4}</Badge>}
                        </div>
                      )}
                    </Td>
                  )}
                  <Td>{statusBadge(u)}</Td>
                  <Td className="text-[13px] text-muted">{relativeTime(u.last_login)}</Td>
                  {canManage && (
                    <Td className="text-right">
                      <ActionMenu
                        items={[
                          { label: t("Tahrirlash"), icon: <Pencil />, onClick: () => setForm(u) },
                          u.is_active && { label: t("Parolni tiklash"), icon: <KeyRound />, onClick: () => setConfirm({ u, action: "reset-password" }) },
                          u.is_locked && { label: t("Blokdan chiqarish"), icon: <Unlock />, onClick: () => act.mutate({ u, action: "unlock" }) },
                          u.is_active
                            ? { label: t("Faolsizlantirish"), icon: <Lock />, danger: true, onClick: () => setConfirm({ u, action: "deactivate" }) }
                            : { label: t("Faollashtirish"), icon: <Power />, onClick: () => act.mutate({ u, action: "activate" }) },
                        ]}
                      />
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {canManage && form && <UserForm kind={kind} user={form === "new" ? null : form} onClose={() => setForm(null)} onCreated={setSecret} />}
      {secret && <SecretDialog u={secret} onClose={() => setSecret(null)} />}
      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && act.mutate(confirm)}
        loading={act.isPending}
        danger={confirm?.action === "deactivate"}
        title={confirm?.action === "deactivate" ? t("Faolsizlantirish") : t("Parolni tiklash")}
        confirmLabel={confirm?.action === "deactivate" ? t("Faolsizlantirish") : t("Tiklash")}
        text={
          confirm?.action === "deactivate"
            ? t("{name} tizimga kira olmaydi. Tarixi saqlanadi, keyin qayta faollashtirish mumkin.", { name: confirm.u.full_name })
            : t("{name} uchun yangi bir martalik parol yaratiladi. Ochiq seanslari yopiladi.", { name: confirm?.u.full_name ?? "" })
        }
      />
    </>
  );
}

function SecretDialog({ u, onClose }: { u: StaffUser; onClose: () => void }) {
  const org = useOrgInfo();
  return (
    <Dialog open onClose={onClose} title={t("Kirish ma'lumotlari")} description={u.full_name} footer={<Button variant="primary" onClick={onClose}>{t("Tayyor")}</Button>}>
      <SecretBox
        orgName={org.data?.name ?? ""}
        fullName={u.full_name}
        roleLabel={t(u.role_label)}
        username={u.username}
        password={u.one_time_password ?? ""}
        url={window.location.origin}
      />
    </Dialog>
  );
}

function UserForm({ kind, user, onClose, onCreated }: { kind: Kind; user: StaffUser | null; onClose: () => void; onCreated: (u: StaffUser) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({
    last_name: user?.last_name ?? "",
    first_name: user?.first_name ?? "",
    middle_name: user?.middle_name ?? "",
    phone: user?.phone ?? "",
  });
  const m = useMutation({
    mutationFn: () =>
      user ? api<StaffUser>(`/users/${user.id}`, { method: "PATCH", body: f }) : api<StaffUser>("/users", { method: "POST", body: { ...f, role: kind } }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      onClose();
      if (user) toast(t("Saqlandi"));
      else onCreated(res);
    },
  });
  const err = (n: string) => (m.error instanceof ApiError ? m.error.fieldError(n) : undefined);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={user ? t("Tahrirlash") : texts(kind).add}
      description={user ? user.username : t("Login ism va familiyadan avtomatik yaratiladi")}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" type="submit" form="user-form" loading={m.isPending}>
            {user ? t("Saqlash") : t("Qo'shish")}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Familiya")} error={err("last_name")}>
          <Input value={f.last_name} onChange={(e) => setF({ ...f, last_name: e.target.value })} required />
        </Field>
        <Field label={t("Ism")} error={err("first_name")}>
          <Input value={f.first_name} onChange={(e) => setF({ ...f, first_name: e.target.value })} required />
        </Field>
        <Field label={t("Otasining ismi")}>
          <Input value={f.middle_name} onChange={(e) => setF({ ...f, middle_name: e.target.value })} />
        </Field>
        <Field label={t("Telefon")} hint={t("Ixtiyoriy")}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+998" />
        </Field>
        {m.error instanceof ApiError && (!m.error.fields || m.error.fieldError("role")) && (
          <div className="sm:col-span-2">
            <FormError error={m.error.fieldError("role") ?? m.error} />
          </div>
        )}
      </form>
    </Dialog>
  );
}
