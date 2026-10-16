import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Pencil, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Card, EmptyState, ErrorBlock, FormError, IconTile, Input, LoadingBlock, PageHeader, type TileColor } from "../../components/ui";
import { useToast } from "../../components/ui/toast";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import type { Subject } from "../../lib/types";

const COLORS: TileColor[] = ["blue", "violet", "emerald", "amber", "rose", "cyan"];

export function SubjectsPage() {
  const canEdit = useCanEdit();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("/subjects") });
  const [name, setName] = useState("");
  const [editId, setEditId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");

  const add = useMutation({
    mutationFn: () => api("/subjects", { method: "POST", body: { name } }),
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast(t("Fan qo'shildi"));
    },
  });
  const rename = useMutation({
    mutationFn: () => api(`/subjects/${editId}`, { method: "PATCH", body: { name: editName } }),
    onSuccess: () => {
      setEditId(null);
      qc.invalidateQueries({ queryKey: ["subjects"] });
      qc.invalidateQueries({ queryKey: ["plan"] });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) add.mutate();
  };

  return (
    <>
      <PageHeader title={t("Fanlar")} description={t("Tashkilotdagi fanlar ro'yxati. Sinflarning fan rejasi shu ro'yxatdan tuziladi.")} />
      <div className={canEdit ? "grid gap-6 lg:grid-cols-3" : "grid gap-6"}>
        <Card className={canEdit ? "lg:col-span-2" : undefined}>
          {q.isLoading ? (
            <LoadingBlock />
          ) : q.error ? (
            <ErrorBlock error={q.error} />
          ) : !q.data?.length ? (
            <EmptyState icon={<BookOpen />} title={t("Hali fan yo'q")} text={canEdit ? t("O'ng tomondagi maydondan birinchi fanni qo'shing.") : t("Fanlarni administrator qo'shadi.")} />
          ) : (
            <ul className="grid gap-px overflow-hidden rounded-2xl bg-line sm:grid-cols-2">
              {q.data.map((s, i) => (
                <li key={s.id} className="flex items-center gap-3 bg-surface px-4 py-3">
                  <IconTile icon={<BookOpen />} color={COLORS[i % COLORS.length]} size="sm" />
                  {editId === s.id ? (
                    <form
                      className="flex flex-1 items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        rename.mutate();
                      }}
                    >
                      <Input autoFocus value={editName} onChange={(e) => setEditName(e.target.value)} className="h-9" />
                      <Button size="sm" variant="primary" type="submit" loading={rename.isPending} aria-label={t("Saqlash")}>
                        <Check />
                      </Button>
                      <Button size="sm" type="button" onClick={() => setEditId(null)} aria-label={t("Bekor qilish")}>
                        <X />
                      </Button>
                    </form>
                  ) : (
                    <>
                      <span className="flex-1 text-sm font-medium text-fg">{s.name}</span>
                      {canEdit && <button
                        onClick={() => {
                          setEditId(s.id);
                          setEditName(s.name);
                          rename.reset();
                        }}
                        className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-fg"
                        aria-label={t("Nomini o'zgartirish")}
                      >
                        <Pencil className="size-4" />
                      </button>}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {rename.error && (
            <div className="p-3">
              <FormError error={rename.error} />
            </div>
          )}
        </Card>
        {canEdit && <Card className="h-fit p-5">
          <h2 className="text-[15px] font-semibold text-fg">{t("Yangi fan")}</h2>
          <p className="mb-4 mt-1 text-[13px] text-muted">{t("Fan bir marta qo'shiladi va barcha sinflarda ishlatiladi.")}</p>
          <form onSubmit={submit} className="space-y-3">
            <Input placeholder={t("Masalan: Matematika")} value={name} onChange={(e) => setName(e.target.value)} />
            <FormError error={add.error} />
            <Button type="submit" variant="primary" icon={<Plus />} loading={add.isPending} className="w-full">
              {t("Qo'shish")}
            </Button>
          </form>
        </Card>}
      </div>
    </>
  );
}
