import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Eraser, ListOrdered, Shuffle, UserCheck, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { levelLabel } from "../../components/exam";
import { Avatar, Button, Card, EmptyState, ErrorBlock, LoadingBlock, Progress, Table, Td, Th } from "../../components/ui";
import { ActionMenu } from "../../components/ui/dialog";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import type { Assignments, TaskDetail } from "../../lib/types";

// Har bir variant o'z rangida — ro'yxatda bir qarashda ajralib tursin
const COLORS = [
  "bg-blue-500 border-blue-500", "bg-violet-500 border-violet-500", "bg-emerald-500 border-emerald-500", "bg-amber-500 border-amber-500",
  "bg-rose-500 border-rose-500", "bg-cyan-500 border-cyan-500", "bg-fuchsia-500 border-fuchsia-500", "bg-lime-600 border-lime-600",
];
const color = (i: number) => COLORS[i % COLORS.length];

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** O'quvchilarga variant biriktirish: har bir o'quvchi qatorida variant tugmalari, avtomatik taqsimlash. */
export function AssignPanel({ task }: { task: TaskDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["assignments", task.id];
  const q = useQuery({ queryKey: key, queryFn: () => api<Assignments>(`/tasks/${task.id}/assignments`) });
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const save = useMutation({
    mutationFn: (changes: Record<number, number | null>) => api(`/tasks/${task.id}/assignments`, { method: "POST", body: { assignments: changes } }),
    onMutate: (changes) => {
      // Darhol ko'rsatamiz, server javobini kutmaymiz
      qc.setQueryData<Assignments>(key, (old) =>
        old ? { ...old, students: old.students.map((s) => (s.id in changes ? { ...s, variant: changes[s.id] } : s)) } : old,
      );
    },
    onError: (e) => {
      toast(t((e as Error).message), "error");
      qc.invalidateQueries({ queryKey: key });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["task", task.id] });
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
    },
  });

  const data = q.data;
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    data?.students.forEach((s) => s.variant && m.set(s.variant, (m.get(s.variant) ?? 0) + 1));
    return m;
  }, [data]);

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const { students, variants, can_edit } = data;
  const assigned = students.filter((s) => s.variant).length;
  const vIndex = new Map(variants.map((v, i) => [v.id, i]));

  if (variants.length === 0)
    return (
      <Card>
        <EmptyState icon={<Users />} title={t("Avval variant yarating")} text={t("O'quvchilarga biriktirish uchun kamida bitta variant kerak.")} />
      </Card>
    );
  if (students.length === 0)
    return (
      <Card>
        <EmptyState icon={<Users />} title={t("Sinfda o'quvchi yo'q")} text={t("O'quvchilarni administrator kiritadi.")} />
      </Card>
    );

  const distribute = (list: typeof students, random: boolean) => {
    const order = random ? shuffle(list) : list;
    // Navbat bilan: 1, 2, 3, 1, 2, 3 ... — variantlar teng taqsimlanadi
    const changes: Record<number, number> = {};
    order.forEach((s, i) => (changes[s.id] = variants[i % variants.length].id));
    save.mutate(changes);
  };
  const setFor = (ids: number[], vid: number | null) => {
    const changes: Record<number, number | null> = {};
    ids.forEach((id) => (changes[id] = vid));
    save.mutate(changes);
  };
  const toggle = (id: number) => {
    const s = new Set(selected);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setSelected(s);
  };
  const allSelected = selected.size === students.length;

  return (
    <Card>
      <div className="flex flex-col gap-4 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <div className="w-56">
            <div className="mb-1.5 flex justify-between text-[13px]">
              <span className="text-muted">{t("Biriktirilgan")}</span>
              <span className={clsx("font-semibold", assigned === students.length ? "text-ok" : "text-fg")}>
                {assigned} / {students.length}
              </span>
            </div>
            <Progress value={assigned} max={students.length} tone="auto" />
          </div>
          <div className="hidden flex-wrap gap-1.5 sm:flex">
            {variants.map((v, i) => (
              <span key={v.id} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-xs text-fg">
                <span className={clsx("size-2.5 rounded-full", color(i))} />
                {t("{n}-variant", { n: v.number })}
                {v.level && <span className="text-muted">· {levelLabel(v.level)}</span>}
                <span className="font-semibold">{counts.get(v.id) ?? 0}</span>
              </span>
            ))}
          </div>
        </div>
        {can_edit && (
          <div className="flex flex-wrap items-center gap-2">
            {selected.size > 0 ? (
              <>
                <span className="text-[13px] text-muted">{t("Tanlangan {n} ta o'quvchiga:", { n: selected.size })}</span>
                {variants.map((v, i) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setFor([...selected], v.id);
                      setSelected(new Set());
                    }}
                    className={clsx("flex size-8 items-center justify-center rounded-lg border-2 text-[13px] font-semibold text-white transition hover:brightness-110", color(i))}
                  >
                    {v.number}
                  </button>
                ))}
                <Button size="sm" onClick={() => setSelected(new Set())}>
                  {t("Bekor qilish")}
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="primary" icon={<ListOrdered />} loading={save.isPending} onClick={() => distribute(students, false)}>
                  {t("Navbat bilan taqsimlash")}
                </Button>
                <ActionMenu
                  items={[
                    { label: t("Aralash (tasodifiy) taqsimlash"), icon: <Shuffle />, onClick: () => distribute(students, true) },
                    assigned > 0 &&
                      assigned < students.length && {
                        label: t("Faqat biriktirilmaganlarga"),
                        icon: <UserCheck />,
                        onClick: () => distribute(students.filter((s) => !s.variant), false),
                      },
                    assigned > 0 && { label: t("Hammasini tozalash"), icon: <Eraser />, danger: true, onClick: () => setFor(students.map((s) => s.id), null) },
                  ]}
                />
              </>
            )}
          </div>
        )}
      </div>
      <Table>
        <thead>
          <tr>
            {can_edit && (
              <Th className="w-10">
                <input
                  type="checkbox"
                  aria-label={t("Hammasini tanlash")}
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(students.map((s) => s.id)))}
                  className="size-4 accent-[var(--accent)]"
                />
              </Th>
            )}
            <Th className="w-12">№</Th>
            <Th>{t("F.I.Sh.")}</Th>
            <Th>{t("Variant")}</Th>
          </tr>
        </thead>
        <tbody>
          {students.map((s, i) => (
            <tr key={s.id} className={clsx("hover:bg-subtle/40", selected.has(s.id) && "bg-accent-soft/50")}>
              {can_edit && (
                <Td>
                  <input type="checkbox" aria-label={s.full_name} checked={selected.has(s.id)} onChange={() => toggle(s.id)} className="size-4 accent-[var(--accent)]" />
                </Td>
              )}
              <Td className="text-[13px] text-muted">{i + 1}</Td>
              <Td>
                <div className="flex items-center gap-3">
                  <Avatar name={s.full_name.split(" ").slice(0, 2).reverse().join(" ")} size="sm" />
                  <span className="font-medium text-fg">{s.full_name}</span>
                </div>
              </Td>
              <Td>
                <div className="flex flex-wrap items-center gap-1.5">
                  {variants.map((v) => {
                    const on = s.variant === v.id;
                    const idx = vIndex.get(v.id)!;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={!can_edit}
                        title={t("{n}-variant", { n: v.number })}
                        onClick={() => setFor([s.id], on ? null : v.id)}
                        className={clsx(
                          "flex h-8 min-w-8 items-center justify-center rounded-lg border-2 px-2 text-[13px] font-semibold transition",
                          on ? clsx("text-white shadow-sm", color(idx)) : "border-line text-muted hover:border-accent hover:text-fg",
                          !can_edit && !on && "hidden",
                          !can_edit && "cursor-default",
                        )}
                      >
                        {v.number}
                      </button>
                    );
                  })}
                  {!s.variant && <span className="text-xs font-medium text-warn">{t("Biriktirilmagan")}</span>}
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
