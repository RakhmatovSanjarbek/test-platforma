import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Eye, School, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Avatar, Badge, Card, EmptyState, ErrorBlock, IconTile, Input, LoadingBlock, PageHeader, Table, Td, Th } from "../../components/ui";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import type { MyClass, MyClassDetail } from "../../lib/types";

/** O'qituvchi faqat o'zi dars beradigan sinflarni ko'radi */
export function MyClassesPage() {
  const q = useQuery({ queryKey: ["my-classes"], queryFn: () => api<MyClass[]>("/my/classes") });
  return (
    <>
      <PageHeader title={t("Mening sinflarim")} description={t("Faqat sizga biriktirilgan sinflar ko'rinadi")} />
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.error ? (
        <ErrorBlock error={q.error} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <Card>
          <EmptyState icon={<School />} title={t("Hali sizga sinf biriktirilmagan")} text={t("Administrator sizni sinf va fanga biriktirgach, sinflar shu yerda chiqadi.")} />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.map((c) => (
            <Link
              key={c.id}
              to={`/sinflarim/${c.id}`}
              className="group rounded-2xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/5"
            >
              <div className="flex items-start justify-between">
                <div className="flex h-12 min-w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 px-3 text-lg font-semibold text-white shadow-md">
                  {c.name}
                </div>
                <span className="flex items-center gap-1.5 text-[13px] text-muted">
                  <Users className="size-3.5" />
                  <b className="font-semibold text-fg">{c.students_count}</b>
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {c.subjects.map((s) => (
                  <Badge key={s} tone="accent">
                    {s}
                  </Badge>
                ))}
              </div>
              <div className="mt-4 text-xs text-muted">{t("{year} o'quv yili", { year: c.academic_year })}</div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function MyClassDetailPage() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["my-class", id], queryFn: () => api<MyClassDetail>(`/my/classes/${id}/students`) });
  const [search, setSearch] = useState("");
  const students = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data?.students ?? []).filter((x) => !s || x.full_name.toLowerCase().includes(s));
  }, [q.data, search]);

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} />;
  const c = q.data;

  return (
    <>
      <PageHeader
        back={
          <Link to="/sinflarim" className="mb-2 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
            <ArrowLeft className="size-3.5" /> {t("Mening sinflarim")}
          </Link>
        }
        title={t("{name} sinf", { name: c.name })}
        description={t("{n} ta o'quvchi", { n: c.students.length })}
        actions={
          <div className="flex flex-wrap gap-1.5">
            {c.subjects.map((s) => (
              <Badge key={s} tone="accent">
                {s}
              </Badge>
            ))}
          </div>
        }
      />
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-[13px] text-muted">
        <IconTile icon={<Eye />} color="slate" size="sm" />
        {t("Ro'yxatni administrator yuritadi. Xato bo'lsa, administratorga ayting.")}
      </div>
      <Card>
        <div className="border-b border-line p-3">
          <div className="relative max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <Input placeholder={t("Familiya yoki ism")} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-9" />
          </div>
        </div>
        {students.length === 0 ? (
          <EmptyState icon={<Users />} title={search ? t("Hech kim topilmadi") : t("Sinfda hali o'quvchi yo'q")} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th className="w-12">№</Th>
                <Th>{t("F.I.Sh.")}</Th>
              </tr>
            </thead>
            <tbody>
              {students.map((s, i) => (
                <tr key={s.id} className="hover:bg-subtle/40">
                  <Td className="text-[13px] text-muted">{i + 1}</Td>
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={s.full_name.split(" ").slice(0, 2).reverse().join(" ")} size="sm" />
                      <span className="font-medium text-fg">{s.full_name}</span>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
