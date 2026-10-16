import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Armchair, DoorOpen, LayoutGrid, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button, Card, FormError, IconTile } from "../../components/ui";
import { Dialog } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import type { Seating } from "../../lib/types";

/** Imtihon: sinflar o'zlariga biriktirilgan xonalarga, tizim o'quvchilarni partalarga joylaydi
 *  (bir partada — bir jinsdagi, turli sinf o'quvchilari) */
export function SeatingCard({ examId, canEdit }: { examId: number; canEdit: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const seating = useQuery({ queryKey: ["seating", examId], queryFn: () => api<Seating>(`/exams/${examId}/seating`) });
  const [viewing, setViewing] = useState(false);

  // Reja sinf ↔ xona biriktirishlaridan olinadi (sinf yoki xona yaratishda belgilanadi)
  const gen = useMutation({
    mutationFn: () => api<Seating>(`/exams/${examId}/seating`, { method: "POST", body: {} }),
    onSuccess: (r) => {
      qc.setQueryData(["seating", examId], r);
      qc.invalidateQueries({ queryKey: ["exam", examId] });
      toast(t("{n} ta o'quvchi joylashtirildi", { n: r.seated }));
    },
  });

  const s = seating.data;
  if (!s) return null;
  const has = s.seated > 0;
  const noRoom = s.classes.filter((c) => c.students > 0 && !c.rooms.length);

  return (
    <Card className="mb-6 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <IconTile icon={<Armchair />} color={has && !s.unseated ? "emerald" : "amber"} size="lg" />
          <div>
            <div className="text-[15px] font-semibold text-fg">{t("Xonalarga joylashtirish")}</div>
            <div className="mt-0.5 text-[13px] text-muted">
              {has
                ? t("{a} / {b} o'quvchi · {r} ta xona", { a: s.seated, b: s.total, r: s.rooms.length })
                : t("Bir partada bir xil jinsdagi va turli sinfdagi o'quvchilar o'tiradi")}
            </div>
            {has && s.unseated > 0 && (
              <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-warn">
                <TriangleAlert className="size-3.5" />
                {t("{n} ta o'quvchi joysiz (keyin qo'shilgan). Qayta joylashtiring.", { n: s.unseated })}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {has && (
            <Button icon={<LayoutGrid />} onClick={() => setViewing(true)}>
              {t("Joylashuvni ko'rish")}
            </Button>
          )}
          {canEdit && (
            <Button variant={has ? "secondary" : "primary"} icon={has ? <RefreshCw /> : <Armchair />} loading={gen.isPending} onClick={() => gen.mutate()}>
              {has ? t("Qayta joylashtirish") : t("Joylashtirish")}
            </Button>
          )}
        </div>
      </div>

      {/* Qaysi sinf qaysi xonada */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {s.classes.map((c) => (
          <span
            key={c.id}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs",
              c.rooms.length ? "bg-subtle text-muted" : "bg-danger/10 font-medium text-danger",
            )}
          >
            <b className="font-semibold text-fg">{c.name}</b>
            <DoorOpen className="size-3.5" />
            {c.rooms.length ? c.rooms.join(", ") : t("xona yo'q")}
          </span>
        ))}
        {canEdit && (
          <Link to="/xonalar" className="text-xs font-medium text-accent hover:underline">
            {t("Xonalarni boshqarish")} →
          </Link>
        )}
      </div>
      {noRoom.length > 0 && !gen.error && (
        <div className="mt-2 text-xs text-muted">{t("Xonasi yo'q sinflarni sinfni tahrirlab yoki «Xonalar» bo'limida biriktiring.")}</div>
      )}
      {gen.error && (
        <div className="mt-3">
          <FormError error={gen.error} />
        </div>
      )}

      {viewing && <SeatingMap s={s} onClose={() => setViewing(false)} />}
    </Card>
  );
}

function SeatingMap({ s, onClose }: { s: Seating; onClose: () => void }) {
  const [room, setRoom] = useState(s.rooms[0]?.id);
  const r = s.rooms.find((x) => x.id === room) ?? s.rooms[0];
  const desks = new Map<number, Seating["rooms"][number]["seats"]>();
  r?.seats.forEach((x) => desks.set(x.desk, [...(desks.get(x.desk) ?? []), x]));
  return (
    <Dialog open onClose={onClose} size="xl" title={t("Joylashuv")} description={t("Har bir parta: o'rin raqami, o'quvchi va sinfi")}>
      <div className="mb-4 flex flex-wrap gap-2">
        {s.rooms.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setRoom(x.id)}
            className={clsx("rounded-lg border px-3 py-1.5 text-[13px] font-medium", x.id === r?.id ? "border-accent bg-accent-soft text-accent" : "border-line text-fg hover:border-accent/50")}
          >
            {x.name} · {x.seats.length}
          </button>
        ))}
      </div>
      {r && (
        <>
          {r.classes.length > 0 && (
            <div className="mb-3 text-[13px] text-muted">
              {t("Sinflar")}: <b className="font-semibold text-fg">{r.classes.join(", ")}</b>
            </div>
          )}
          <div className="mb-3 rounded-lg bg-subtle py-1.5 text-center text-xs font-medium uppercase tracking-wider text-muted">{t("Doska")}</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: r.desks }, (_, i) => i + 1).map((d) => {
              const seats = desks.get(d) ?? [];
              return (
                <div key={d} className="rounded-xl border border-line p-2">
                  <div className="mb-1.5 text-[11px] font-semibold text-muted">{t("{n}-parta", { n: d })}</div>
                  <div className={clsx("grid gap-1.5", r.seats_per_desk === 2 ? "grid-cols-2" : "grid-cols-1")}>
                    {Array.from({ length: r.seats_per_desk }, (_, k) => k + 1).map((seat) => {
                      const x = seats.find((y) => y.seat === seat);
                      return (
                        <div
                          key={seat}
                          className={clsx(
                            "min-h-12 rounded-lg border-l-4 px-2 py-1 text-[11px]",
                            !x ? "border-line bg-subtle/40 text-muted" : x.student.gender === "f" ? "border-pink-400 bg-pink-50 dark:bg-pink-500/10" : "border-blue-400 bg-blue-50 dark:bg-blue-500/10",
                          )}
                        >
                          {x ? (
                            <>
                              <div className="font-semibold leading-tight text-fg">{x.student.full_name.split(" ").slice(0, 2).join(" ")}</div>
                              <div className="text-muted">
                                {x.student.class_name} · №{x.place}
                              </div>
                            </>
                          ) : (
                            t("Bo'sh")
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Dialog>
  );
}
