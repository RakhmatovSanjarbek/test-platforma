import { useQuery } from "@tanstack/react-query";
import { Award, Plus, Search } from "lucide-react";
import { useState } from "react";
import { Button, Card, EmptyState, ErrorBlock, Input, LoadingBlock, PageHeader } from "../../components/ui";
import { ConfirmDialog } from "../../components/ui/dialog";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import { useCanEdit } from "../../lib/auth";
import { useDebounced } from "../../lib/hooks";
import type { Certificate } from "../../lib/types";
import { CertificateFormDialog, CertificateRow, useDeleteCertificate } from "./CertificatesDialog";

/** Sertifikatlar: barcha o'quvchilarning sertifikatlari (turi, darajasi, foizi — qo'lda kiritiladi). */
export function CertificatesPage() {
  return (
    <>
      <PageHeader
        title={t("Sertifikatlar")}
        description={t("DTM'dagi kabi: har bir o'quvchiga sertifikat turi, darajasi va beradigan bali qo'lda kiritiladi. Titulda shu fan chizib qo'yiladi, natija varaqasida izohi bilan ko'rinadi.")}
      />
      <StudentsCertificates />
    </>
  );
}

function StudentsCertificates() {
  const canEdit = useCanEdit();
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const list = useQuery({
    queryKey: ["certificates", { q }],
    queryFn: () => api<Certificate[]>(`/certificates${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  });
  const [form, setForm] = useState<Certificate | "new" | null>(null);
  const [del, setDel] = useState<Certificate | null>(null);
  const remove = useDeleteCertificate();
  const items = list.data ?? [];

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input placeholder={t("Familiya yoki ism")} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9" />
        </div>
        {canEdit && (
          <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setForm("new")}>
            {t("Sertifikat qo'shish")}
          </Button>
        )}
      </div>
      {list.isLoading ? (
        <LoadingBlock />
      ) : list.error ? (
        <ErrorBlock error={list.error} onRetry={() => list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Award />}
          title={q ? t("Hech kim topilmadi") : t("Hali sertifikat kiritilmagan")}
          text={q ? undefined : t("«Sertifikat qo'shish» tugmasini bosing: o'quvchini, fanni va darajani tanlang — ball avtomatik qo'shiladi.")}
        />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((c) => (
            <CertificateRow key={c.id} c={c} showStudent canEdit={canEdit} onEdit={() => setForm(c)} onDelete={() => setDel(c)} />
          ))}
        </ul>
      )}
      {form && <CertificateFormDialog cert={form === "new" ? null : form} onClose={() => setForm(null)} />}
      <ConfirmDialog
        open={!!del}
        danger
        onClose={() => setDel(null)}
        onConfirm={() => del && remove.mutate(del, { onSuccess: () => setDel(null) })}
        loading={remove.isPending}
        title={t("Sertifikatni o'chirish")}
        confirmLabel={t("O'chirish")}
        text={t("{name}: {c}. Natijalardagi sertifikat bali olib tashlanadi.", { name: del?.student_name ?? "", c: del?.label ?? "" })}
      />
    </Card>
  );
}
