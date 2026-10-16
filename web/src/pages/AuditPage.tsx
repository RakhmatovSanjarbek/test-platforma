import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useState } from "react";
import { Avatar, Button, Card, EmptyState, ErrorBlock, LoadingBlock, PageHeader, Table, Td, Th } from "../components/ui";
import { t } from "../i18n";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import type { AuditEntry, Paginated } from "../lib/types";

const LABELS: Record<string, string> = {
  "auth.login": "Tizimga kirdi",
  "auth.locked": "Xato parol: akkaunt bloklandi",
  "auth.password_changed": "Parolini o'zgartirdi",
  "user.created": "Foydalanuvchi yaratdi",
  "user.updated": "Foydalanuvchini tahrirladi",
  "user.password_reset": "Parolni tikladi",
  "user.deactivated": "Foydalanuvchini faolsizlantirdi",
  "user.activated": "Foydalanuvchini faollashtirdi",
  "user.unlocked": "Blokdan chiqardi",
  "class.created": "Sinf yaratdi",
  "class.updated": "Sinfni tahrirladi",
  "class.archived": "Sinfni arxivladi",
  "class.unarchived": "Sinfni arxivdan qaytardi",
  "class.promoted": "Sinflarni keyingi yilga o'tkazdi",
  "student.created": "O'quvchi qo'shdi",
  "student.updated": "O'quvchini tahrirladi",
  "student.archived": "O'quvchini arxivladi",
  "student.unarchived": "O'quvchini arxivdan qaytardi",
  "student.imported": "Excel dan o'quvchilar yukladi",
  "subject.created": "Fan qo'shdi",
  "subject.updated": "Fanni tahrirladi",
  "class_subject.created": "Sinfga fan biriktirdi",
  "class_subject.updated": "Sinf fanini o'zgartirdi",
  "class_subject.deleted": "Sinfdan fanni olib tashladi",
  "org.created": "Tashkilot yaratdi",
  "org.updated": "Tashkilotni tahrirladi",
  "org.blocked": "Tashkilotni blokladi",
  "org.unblocked": "Tashkilotni blokdan chiqardi",
  "org.director_password_reset": "Direktor parolini tikladi",
};

export function AuditPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const path = user?.role === "owner" ? "/owner/audit" : "/audit";
  const q = useQuery({ queryKey: ["audit", page], queryFn: () => api<Paginated<AuditEntry>>(`${path}?page=${page}`) });

  return (
    <>
      <PageHeader title={t("Harakatlar jurnali")} description={t("Kim, qachon va nima qilgani. Jurnal o'chirilmaydi.")} />
      <Card>
        {q.isLoading ? (
          <LoadingBlock />
        ) : q.error ? (
          <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
        ) : !q.data?.results.length ? (
          <EmptyState icon={<History />} title={t("Hali yozuv yo'q")} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th className="w-52">{t("Vaqt")}</Th>
                  <Th>{t("Kim")}</Th>
                  <Th>{t("Amal")}</Th>
                  <Th>{t("Obyekt")}</Th>
                </tr>
              </thead>
              <tbody>
                {q.data.results.map((e) => (
                  <tr key={e.id} className="hover:bg-subtle/40">
                    <Td className="whitespace-nowrap text-[13px] text-muted">{formatDateTime(e.created_at)}</Td>
                    <Td>
                      {e.user_label ? (
                        <div className="flex items-center gap-2.5">
                          <Avatar name={e.user_label} size="sm" />
                          <span className="text-[13px]">{e.user_label}</span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="text-[13px] font-medium text-fg">{LABELS[e.action] ? t(LABELS[e.action]) : e.action}</Td>
                    <Td className="text-[13px] text-muted">{e.object_label || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between px-4 py-3 text-[13px] text-muted">
              <span>{t("Jami: {n}", { n: q.data.count })}</span>
              <div className="flex gap-2">
                <Button size="sm" disabled={!q.data.previous} onClick={() => setPage((p) => p - 1)}>
                  {t("Oldingi")}
                </Button>
                <Button size="sm" disabled={!q.data.next} onClick={() => setPage((p) => p + 1)}>
                  {t("Keyingi")}
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
