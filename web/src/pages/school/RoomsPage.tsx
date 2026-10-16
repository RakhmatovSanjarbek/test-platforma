import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, DoorOpen, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Card, EmptyState, ErrorBlock, Field, FormError, Input, LoadingBlock, NumberInput, PageHeader, Segmented } from "../../components/ui";
import { ActionMenu, Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { ApiError, api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { ChipPicker } from "../../components/ChipPicker";
import type { Room, SchoolClass } from "../../lib/types";

/** Imtihon xonalari: nomi, partalar soni va partadagi o'rinlar */
export function RoomsPage() {
  const canEdit = useCanEdit();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["rooms"], queryFn: () => api<Room[]>("/rooms") });
  const [form, setForm] = useState<Room | "new" | null>(null);
  const archive = useMutation({
    mutationFn: (r: Room) => api(`/rooms/${r.id}/archive`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rooms"] });
      toast(t("Xona arxivlandi"));
    },
  });
  const rooms = q.data ?? [];
  const total = rooms.reduce((s, r) => s + r.capacity, 0);

  return (
    <>
      <PageHeader
        title={t("Xonalar")}
        description={rooms.length ? t("{n} ta xona · jami {m} ta o'rin", { n: rooms.length, m: total }) : t("Imtihon o'tkaziladigan xonalar va partalar")}
        actions={
          canEdit && (
            <Button variant="primary" icon={<Plus />} onClick={() => setForm("new")}>
              {t("Yangi xona")}
            </Button>
          )
        }
      />
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error ? (
        <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
      ) : rooms.length === 0 ? (
        <Card>
          <EmptyState
            icon={<DoorOpen />}
            title={t("Hali xona yo'q")}
            text={canEdit ? t("Xona nomi va undagi partalar sonini kiriting. Imtihonda o'quvchilar shu xonalarga avtomatik joylashtiriladi.") : t("Xonalarni administrator qo'shadi.")}
            action={
              canEdit && (
                <Button variant="primary" icon={<Plus />} onClick={() => setForm("new")}>
                  {t("Yangi xona")}
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rooms.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-violet-500 text-white shadow-md shadow-accent/25">
                    <DoorOpen className="size-5" />
                  </div>
                  <div>
                    <div className="text-base font-semibold text-fg">{r.name}</div>
                    <div className="text-[13px] text-muted">
                      {t("{d} ta parta · har birida {s} o'rin", { d: r.desks, s: r.seats_per_desk })}
                    </div>
                  </div>
                </div>
                {canEdit && (
                  <ActionMenu
                    items={[
                      { label: t("Tahrirlash"), icon: <Pencil />, onClick: () => setForm(r) },
                      { label: t("Arxivlash"), icon: <Archive />, danger: true, onClick: () => archive.mutate(r) },
                    ]}
                  />
                )}
              </div>
              {/* Partalar sxemasi */}
              <div className="mt-4 flex flex-wrap gap-1">
                {Array.from({ length: Math.min(r.desks, 60) }, (_, i) => (
                  <span key={i} className="flex h-3.5 items-center gap-px rounded-sm bg-subtle px-0.5">
                    {Array.from({ length: r.seats_per_desk }, (_, j) => (
                      <span key={j} className="size-2.5 rounded-[2px] bg-accent/40" />
                    ))}
                  </span>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-fg">{t("{n} ta o'rin", { n: r.capacity })}</span>
                <span className={r.class_names.length ? "truncate text-[13px] text-muted" : "text-[13px] font-medium text-warn"}>
                  {r.class_names.length ? r.class_names.join(", ") : t("Sinf biriktirilmagan")}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
      {form && <RoomForm room={form === "new" ? null : form} onClose={() => setForm(null)} />}
    </>
  );
}

function RoomForm({ room, onClose }: { room: Room | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: room?.name ?? "", desks: room?.desks ?? 15, seats_per_desk: room?.seats_per_desk ?? 2, classes: room?.classes ?? [] });
  const classesQ = useQuery({ queryKey: ["classes", "current"], queryFn: () => api<SchoolClass[]>("/classes") });
  const m = useMutation({
    mutationFn: () => (room ? api(`/rooms/${room.id}`, { method: "PATCH", body: f }) : api("/rooms", { method: "POST", body: f })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rooms"] });
      qc.invalidateQueries({ queryKey: ["classes"] });
      qc.invalidateQueries({ queryKey: ["seating"] });
      onClose();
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
      size="sm"
      title={room ? t("Xonani tahrirlash") : t("Yangi xona")}
      footer={
        <>
          <Button onClick={onClose}>{t("Bekor qilish")}</Button>
          <Button variant="primary" type="submit" form="room-form" loading={m.isPending}>
            {t("Saqlash")}
          </Button>
        </>
      }
    >
      <form id="room-form" onSubmit={submit} className="space-y-4">
        <Field label={t("Xona nomi yoki raqami")} error={err("name")}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("Masalan: 12-xona")} required />
        </Field>
        <Field label={t("Partalar soni")} error={err("desks")}>
          <NumberInput min={1} max={200} value={f.desks} onValueChange={(n) => setF({ ...f, desks: n })} />
        </Field>
        <Field label={t("Har bir partada")} hint={t("Ikki kishilik partada bir xil jinsdagi, turli sinf o'quvchilari o'tiradi")}>
          <Segmented
            value={String(f.seats_per_desk)}
            onChange={(v) => setF({ ...f, seats_per_desk: Number(v) })}
            options={[
              { value: "2", label: t("2 o'rin") },
              { value: "1", label: t("1 o'rin") },
            ]}
          />
        </Field>
        <Field label={t("Bu xonada yozadigan sinflar")} hint={t("Imtihonda shu sinflar o'quvchilari bu xonaga joylashtiriladi")} error={err("classes")}>
          {(classesQ.data ?? []).length ? (
            <ChipPicker
              options={classesQ.data!.map((c) => ({ id: c.id, label: c.name, hint: String(c.students_count) }))}
              value={f.classes}
              onChange={(classes) => setF({ ...f, classes })}
            />
          ) : (
            <div className="text-[13px] text-muted">{t("Hali sinf yo'q")}</div>
          )}
        </Field>
        <div className="rounded-xl bg-subtle/60 px-3.5 py-2.5 text-[13px] text-muted">
          {t("Jami: {n} ta o'rin", { n: (f.desks || 0) * f.seats_per_desk })}
          {f.classes.length > 0 &&
            ` · ${t("{n} o'quvchi", {
              n: (classesQ.data ?? []).filter((c) => f.classes.includes(c.id)).reduce((a, c) => a + c.students_count, 0),
            })}`}
        </div>
        {m.error instanceof ApiError && !m.error.fields && <FormError error={m.error} />}
      </form>
    </Dialog>
  );
}
