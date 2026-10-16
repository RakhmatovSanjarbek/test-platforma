import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { useParams } from "react-router";
import { Button, ErrorBlock, LoadingBlock } from "../../components/ui";
import { t } from "../../i18n";
import { api } from "../../lib/api";
import type { PrintData, ResultSheetData } from "../../lib/types";
import { ResultSheet } from "./PrintPage";
import "./print.css";

/** Ochiq sahifa: Telegram botdagi havola orqali o'quvchi (ota-ona) natija varaqasini ko'radi va PDF qilib saqlaydi. */
export function PublicResultPage() {
  const { token } = useParams();
  const forPdf = new URLSearchParams(window.location.search).has("pdf");
  const q = useQuery({
    queryKey: ["public-result", token],
    queryFn: () => api<{ print: PrintData; sheet: ResultSheetData[string] }>(`/public/results/${token}`),
    retry: false,
  });

  // Telefonda A4 varaq ekran eniga sig'ishi uchun kichraytiriladi (chop etishga ta'sir qilmaydi)
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const fit = () => setZoom(Math.min(1, (window.innerWidth - 8) / (210 * 3.7795)));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark");
    document.body.classList.add("print-mode");
    return () => document.body.classList.remove("print-mode");
  }, []);

  if (q.isLoading) return <LoadingBlock />;
  if (q.error || !q.data) return <div className="mx-auto max-w-md p-6"><ErrorBlock error={q.error} /></div>;
  const { print: d, sheet } = q.data;
  const b = d.booklets[0];
  const brand = { "--brand": d.color_primary, "--brand2": d.color_secondary } as CSSProperties;
  return (
    <div style={brand}>
      <title>{`${b.student} — ${t("Natija varaqasi")}`}</title>
      {!forPdf && (
        <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">{b.student}</div>
              <div className="truncate text-xs text-slate-500">
                {d.organization} · {d.exam.title}
              </div>
            </div>
            <Button variant="primary" icon={<Download />} onClick={() => window.print()}>
              {t("PDF yuklab olish")}
            </Button>
          </div>
        </div>
      )}
      <style>{"@page { size: A4; margin: 12mm 12mm 13mm; }"}</style>
      <div className="print-root public-result" style={forPdf ? undefined : ({ zoom } as CSSProperties)}>
        <ResultSheet b={b} d={d} k={sheet.key.join("")} real={sheet} />
      </div>
    </div>
  );
}
