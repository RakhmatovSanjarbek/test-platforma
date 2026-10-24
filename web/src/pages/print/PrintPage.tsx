import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import QRCode from "qrcode";
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type JSX } from "react";
import { Link, useParams } from "react-router";
import { RichText } from "../../components/content/RichText";
import { Button, ErrorBlock, LoadingBlock } from "../../components/ui";
import { t } from "../../i18n";
import { certLabel } from "../../lib/certificates";
import { api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { PrintBooklet, PrintData, ResultSheetData } from "../../lib/types";
import { bubbleCenter, GRID, LETTERS, MARKER, MARKERS, MAX_QUESTIONS, PAGE, QR, TITUL_VERSION } from "./titulGeometry";
import "./print.css";

/** Kitobcha, titul va natija varaqasi (namuna) chop etish sahifasi: /chop/:examId/:classId/:kind
 *  kind = kitobcha | titul | natija. Brauzerning chop etish oynasi orqali PDF ham olinadi. */
export function PrintPage() {
  const { examId, classId, kind } = useParams();
  const isTitul = kind === "titul";
  const isResult = kind === "natija";
  const q = useQuery({
    queryKey: ["print", examId, classId],
    queryFn: () => api<PrintData>(`/exams/${examId}/print?class=${classId}`),
    staleTime: Infinity,
  });
  const keys = useQuery({
    queryKey: ["keys", examId, classId],
    queryFn: () => api<Record<string, string>>(`/exams/${examId}/keys?class=${classId}`),
    enabled: isResult,
    staleTime: Infinity,
  });
  // Haqiqiy natijalar (skanerlangan titullar). Bo'lmasa — namuna ko'rsatiladi.
  const only = new URLSearchParams(window.location.search).get("number");
  const sheets = useQuery({
    queryKey: ["result-sheets", examId, classId, only],
    queryFn: () => api<ResultSheetData>(`/exams/${examId}/result-sheets?class=${classId}${only ? `&number=${only}` : ""}`),
    enabled: isResult,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Chop etish sahifasi har doim oq fonda
    const root = document.documentElement;
    const dark = root.classList.contains("dark");
    root.classList.remove("dark");
    document.body.classList.add("print-mode");
    return () => {
      if (dark) root.classList.add("dark");
      document.body.classList.remove("print-mode");
    };
  }, []);

  const print = async () => {
    setBusy(true);
    // Rasmlar va shriftlar to'liq yuklanishini kutamiz
    await document.fonts.ready;
    const imgs = [...document.querySelectorAll<HTMLImageElement>(".print-root img")];
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => ((i.onload = r), (i.onerror = r))))));
    setBusy(false);
    window.print();
  };

  if (q.isLoading || (isResult && (keys.isLoading || sheets.isLoading))) return <LoadingBlock />;
  if (q.error || !q.data) return <ErrorBlock error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const brand = { "--brand": d.color_primary, "--brand2": d.color_secondary } as CSSProperties;
  const real = isResult && Object.keys(sheets.data ?? {}).length > 0;
  const booklets = real ? d.booklets.filter((b) => sheets.data![b.number]) : d.booklets;
  const title = isTitul ? t("Titullar") : isResult ? (real ? t("Natija varaqalari") : t("Natija varaqalari (namuna)")) : t("Kitobchalar");

  return (
    <div style={brand}>
      <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link to={`/imtihonlar/${examId}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
              <ArrowLeft className="size-4" />
            </Link>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {title} · {t("{name} sinf", { name: d.class_name })}
              </div>
              <div className="text-xs text-slate-500">
                {d.exam.title} · {t("{n} ta o'quvchi", { n: booklets.length })}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 md:block">{t("Printer sozlamasi: A4, masshtab 100%, sarlavha va pastki yozuvlarsiz")}</span>
            <Button variant="primary" icon={<Printer />} loading={busy} onClick={print}>
              {t("Chop etish")}
            </Button>
          </div>
        </div>
      </div>
      <style>
        {isTitul
          ? "@page { size: A4; margin: 0; }"
          : "@page { size: A4; margin: 12mm 12mm 13mm; @bottom-right { content: counter(page); font-size: 8pt; color: #555; } }"}
      </style>
      <div className="print-root">
        {booklets.map((b) =>
          isTitul ? (
            <Titul key={b.number} b={b} d={d} />
          ) : isResult ? (
            <ResultSheet key={b.number} b={b} d={d} k={keys.data?.[b.number] ?? ""} real={real ? sheets.data![b.number] : undefined} />
          ) : (
            <Fragment key={b.number}>
              <Cover b={b} d={d} />
              <Booklet b={b} d={d} />
            </Fragment>
          ),
        )}
      </div>
    </div>
  );
}

const genderLabel = (g: string) => (g === "m" ? t("O'g'il bola") : g === "f" ? t("Qiz bola") : "—");
const seatText = (b: PrintBooklet) => (b.seat ? t("{d}-parta, {s}-o'rin", { d: b.seat.desk, s: b.seat.seat }) : "—");
const fmtPoints = (p: string | number) => Number(p).toLocaleString("uz", { maximumFractionDigits: 2 });

function OrgHeader({ d, small }: { d: PrintData; small?: boolean }) {
  return (
    <div className={small ? "org-band org-band-small" : "org-band"}>
      {d.logo && <img src={d.logo} alt="" className="org-band-logo" />}
      <div className="min-w-0">
        <div className="org-band-name">{d.organization}</div>
        <div className="org-band-exam">
          {d.exam.title} · {formatDate(d.exam.exam_date)}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Kitobcha: yuz sahifa
function Cover({ b, d }: { b: PrintBooklet; d: PrintData }) {
  const max = b.sections.reduce((s, x) => s + x.items.length * Number(x.points), 0);
  return (
    <section className="sheet cover">
      <OrgHeader d={d} />
      <div className="cover-title">{t("TEST KITOBCHASI")}</div>

      <div className="cover-student">
        <div className="cover-label">{t("O'quvchi")}</div>
        <div className="cover-name">{b.student}</div>
        <div className="cover-grid">
          <Info label={t("Guruh (sinf)")} value={b.class_name} />
          <Info label={t("Xona")} value={b.seat?.room ?? "—"} big />
          <Info label={t("Parta")} value={b.seat ? String(b.seat.desk) : "—"} big />
          <Info label={t("O'rin")} value={b.seat ? String(b.seat.seat) : "—"} big />
          <Info label={t("Jinsi")} value={genderLabel(b.gender)} />
          <Info label={t("Kitobcha raqami")} value={b.number} mono />
        </div>
      </div>

      <h3 className="cover-h">{t("Fanlar va baholash")}</h3>
      <table className="cover-table">
        <thead>
          <tr>
            <th>№</th>
            <th>{t("Fan")}</th>
            <th>{t("Variant")}</th>
            <th>{t("Savollar")}</th>
            <th>{t("Soni")}</th>
            <th>{t("Bir savol bali")}</th>
            <th>{t("Jami ball")}</th>
          </tr>
        </thead>
        <tbody>
          {b.sections.map((s, i) => (
            <tr key={s.start}>
              <td>{i + 1}</td>
              <td className="cover-subject">{s.subject}</td>
              <td>
                <b>{t("{n}-variant", { n: s.variant })}</b>
              </td>
              <td>
                {s.start}–{s.start + s.items.length - 1}
              </td>
              <td>{s.items.length}</td>
              <td>{fmtPoints(s.points)}</td>
              <td>
                <b>{fmtPoints(s.items.length * Number(s.points))}</b>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4}>{t("Jami")}</td>
            <td>{b.total}</td>
            <td />
            <td>
              <b>{fmtPoints(max)}</b>
            </td>
          </tr>
        </tfoot>
      </table>

      <h3 className="cover-h">{t("Qoidalar")}</h3>
      <ol className="cover-rules">
        <li>{t("Javoblarni faqat titulga (javoblar varaqasiga) belgilang. Kitobchaga belgilangan javob hisoblanmaydi.")}</li>
        <li>{t("Doirachani qora yoki ko'k ruchka bilan to'liq bo'yang. Har bir savolga faqat bitta javob belgilang.")}</li>
        <li>{t("Titul va kitobcha raqami bir xil ekanini tekshiring. Farq qilsa, darhol nazoratchiga ayting.")}</li>
        <li>{t("Titulni bukmang, ifloslamang va undagi QR-kod hamda burchak belgilariga yozmang.")}</li>
        <li>{t("Telefon, kalkulyator va boshqa yordamchi vositalardan foydalanish taqiqlanadi.")}</li>
        <li>{t("Belgilangan joyingizdan (xona, parta, o'rin) boshqa joyga o'tirmang.")}</li>
        <li>{t("Imtihon tugagach, titul va kitobchani nazoratchiga topshiring.")}</li>
        {!d.bot_username && <li>{t("Natijani Telegram bot orqali kitobcha raqamini yuborib olasiz.")}</li>}
      </ol>
      {d.bot_username && <BotBox bot={d.bot_username} number={b.number} />}
      <div className="cover-wish">{t("Omad tilaymiz!")}</div>
    </section>
  );
}

/** Natija boti: QR (t.me/<bot>?start=<kitobcha raqami>) — skanerlansa bot shu raqam natijasini darhol ko'rsatadi.
 *  Natija faqat admin e'lon qilgandan keyin chiqadi. */
function BotBox({ bot, number }: { bot: string; number: string }) {
  const url = `https://t.me/${bot}?start=${number}`;
  const qr = useMemo(() => QRCode.create(url, { errorCorrectionLevel: "M" }).modules, [url]);
  return (
    <div className="cover-bot">
      <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} className="cover-bot-qr" shapeRendering="crispEdges">
        <rect x={-2} y={-2} width={qr.size + 4} height={qr.size + 4} fill="#fff" />
        <path
          d={Array.from({ length: qr.size * qr.size }, (_, i) => (qr.data[i] ? `M${i % qr.size} ${Math.floor(i / qr.size)}h1v1h-1z` : "")).join("")}
          fill="#000"
        />
      </svg>
      <div>
        <div className="cover-bot-title">{t("Natijani Telegram botdan oling")}</div>
        <div className="cover-bot-name">@{bot}</div>
        <div className="cover-bot-text">
          {t("QR-kodni telefon kamerasi bilan skanerlang yoki botga kitobcha raqamini yuboring:")} <b className="info-mono">{number}</b>
        </div>
        <div className="cover-bot-note">{t("Natija imtihon natijalari e'lon qilingandan keyin chiqadi.")}</div>
      </div>
    </div>
  );
}

function Info({ label, value, big, mono }: { label: string; value: string; big?: boolean; mono?: boolean }) {
  return (
    <div className="info">
      <div className="info-label">{label}</div>
      <div className={["info-value", big ? "info-big" : "", mono ? "info-mono" : ""].join(" ")}>{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------- Kitobcha: savollar
function Booklet({ b, d }: { b: PrintBooklet; d: PrintData }) {
  return (
    <section className="booklet sheet">
      <header className="booklet-head">
        <div className="booklet-head-main">
          <div className="booklet-org">{d.organization}</div>
          <div className="booklet-student">{b.student}</div>
          <div className="booklet-meta">
            {b.class_name}
            {b.seat && ` · ${b.seat.room} · ${seatText(b)}`} · {t("{n} ta savol", { n: b.total })}
          </div>
        </div>
        <div className="booklet-number">
          <div className="booklet-number-label">{t("Kitobcha raqami")}</div>
          <div className="booklet-number-value">{b.number}</div>
        </div>
      </header>
      {b.sections.map((s) => (
        <Fragment key={s.start}>
          <h2 className="booklet-subject">
            <span>{s.subject}</span>
            <span className="booklet-subject-meta">
              {t("{n}-variant", { n: s.variant })} · {t("{a}–{b}-savollar", { a: s.start, b: s.start + s.items.length - 1 })} · {t("har biri {p} ball", { p: fmtPoints(s.points) })}
            </span>
          </h2>
          {/* Oddiy savollar, keyin (bo'lsa) matn va uning savollari — matn to'liq kenglikda */}
          {splitByPassage(s.items).map((g, gi) => (
            <Fragment key={gi}>
              {g.passage && (
                <div className="booklet-passage">
                  <div className="booklet-passage-head">
                    {g.passage.title || t("Matnni o'qing va savollarga javob bering")}
                    <span>{t("{a}–{b}-savollar shu matn bo'yicha", { a: g.passage.from, b: g.passage.to })}</span>
                  </div>
                  <div className="booklet-passage-text">
                    <RichText value={g.passage.text} />
                  </div>
                </div>
              )}
              <div className="booklet-cols">
                {g.items.map((it) => (
                  <div key={it.n} className="q">
                    <div className="q-text">
                      <b>{it.n}.</b> <RichText value={it.text} />
                    </div>
                    <div className={it.options.every((o) => o.length < 18 && !o.includes("[img")) ? "q-opts q-opts-4" : "q-opts"}>
                      {it.options.map((o, i) => (
                        <div key={i} className="q-opt">
                          <b>{LETTERS[i]})</b> <RichText value={o} />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Fragment>
          ))}
        </Fragment>
      ))}
    </section>
  );
}

type BookletItem = PrintBooklet["sections"][number]["items"][number];

/** Savollarni guruhlarga ajratish: matn bilan boshlangan savoldan yangi guruh. */
function splitByPassage(items: BookletItem[]) {
  const groups: { passage?: BookletItem["passage"]; items: BookletItem[] }[] = [];
  for (const it of items) {
    if (it.passage || groups.length === 0) groups.push({ passage: it.passage, items: [] });
    groups[groups.length - 1].items.push(it);
  }
  return groups.filter((g) => g.items.length || g.passage);
}

// ---------------------------------------------------------------- Titul
function Titul({ b, d }: { b: PrintBooklet; d: PrintData }) {
  return (
    <section className="sheet titul">
      <TitulSvg b={b} d={d} />
    </section>
  );
}

/** Titul chizmasi (faqat qora rang — printer uchun). `marks` berilsa, o'quvchi belgilagan doirachalar to'ldiriladi. */
function TitulSvg({ b, d, marks, className }: { b: PrintBooklet; d: PrintData; marks?: string[]; className?: string }) {
  const qr = useMemo(() => QRCode.create(`TP${TITUL_VERSION}:${b.number}`, { errorCorrectionLevel: "M" }).modules, [b.number]);
  const cell = QR.size / qr.size;
  // Fanlar chegaralari: har bir savol qaysi fanga tegishli
  const subjectAt = (n: number) => b.sections.findIndex((s) => n >= s.start && n < s.start + s.items.length);

  return (
      <svg
        viewBox={`0 0 ${PAGE.width} ${PAGE.height}`}
        width={className ? undefined : `${PAGE.width}mm`}
        height={className ? undefined : `${PAGE.height}mm`}
        className={className}
        xmlns="http://www.w3.org/2000/svg"
        fontFamily="Inter, Arial, sans-serif"
      >
        {MARKERS.map((m, i) => (
          <rect key={i} x={m.x} y={m.y} width={MARKER.size} height={MARKER.size} fill="#000" />
        ))}

        {/* Sarlavha: logotip va tashkilot nomi (burchak belgilaridan 5 mm uzoqda) */}
        {d.logo && <image href={d.logo} x={24} y={9} width={12} height={12} preserveAspectRatio="xMidYMid meet" className="print-mono" />}
        <text x={d.logo ? 39 : 24} y={14.6} fontSize={Math.min(5, 220 / Math.max(d.organization.length, 1))} fontWeight={800} fill="#000">
          {d.organization.toUpperCase()}
        </text>
        <text x={d.logo ? 39 : 24} y={20} fontSize={2.8} fill="#333">
          <tspan fontWeight={700}>{t("JAVOBLAR VARAQASI")}</tspan> · {d.exam.title} · {formatDate(d.exam.exam_date)}
        </text>
        <rect x={24} y={22.4} width={124} height={0.6} fill="#000" />

        {/* O'quvchi */}
        <text x={24} y={28} fontSize={2.5} fill="#555">
          {t("O'quvchi (F.I.Sh.)")}
        </text>
        <text x={24} y={34.4} fontSize={5.2} fontWeight={700}>
          {b.student}
        </text>

        {/* Guruh, jinsi, xona, parta, o'rin — aniq kataklarda */}
        {(
          [
            [t("Guruh (sinf)"), b.class_name, 30, false],
            [t("Jinsi"), genderLabel(b.gender), 22, false],
            [t("Xona"), b.seat?.room ?? "—", 30, true],
            [t("Parta"), b.seat ? String(b.seat.desk) : "—", 18, true],
            [t("O'rin"), b.seat ? String(b.seat.seat) : "—", 18, true],
          ] as const
        ).reduce<{ x: number; els: JSX.Element[] }>(
          (acc, [label, value, w, seat], i) => {
            const x = acc.x;
            acc.els.push(
              <g key={i}>
                <rect x={x} y={38} width={w} height={12} rx={1.2} fill={seat ? "#f3f3f6" : "#fff"} stroke="#000" strokeWidth={seat ? 0.5 : 0.3} />
                <text x={x + 2} y={41.6} fontSize={2.3} fill="#444">
                  {label}
                </text>
                <text x={x + w / 2} y={47.8} fontSize={seat ? 5 : 3.6} fontWeight={700} textAnchor="middle">
                  {value.length > 14 ? value.slice(0, 13) + "…" : value}
                </text>
              </g>,
            );
            acc.x += w + 1.5;
            return acc;
          },
          { x: 24, els: [] },
        ).els}

        {/* Kitobcha raqami — katta kataklarda */}
        <text x={24} y={58} fontSize={2.6} fill="#555">
          {t("Kitobcha raqami")}
        </text>
        <text x={24} y={61.5} fontSize={2.2} fill="#888">
          {t("kitobchadagi bilan bir xil bo'lsin")}
        </text>
        {b.number.split("").map((ch, i) => (
          <g key={i}>
            <rect x={70 + i * 8} y={53.5} width={7} height={9} fill="none" stroke="#000" strokeWidth={0.35} rx={0.8} />
            <text x={73.5 + i * 8} y={60.5} fontSize={6} fontWeight={700} textAnchor="middle" fontFamily="'Courier New', monospace">
              {ch}
            </text>
          </g>
        ))}

        {/* QR */}
        <g transform={`translate(${QR.x} ${QR.y})`}>
          <rect x={-1.5} y={-1.5} width={QR.size + 3} height={QR.size + 3} fill="#fff" />
          {Array.from({ length: qr.size * qr.size }, (_, k) =>
            qr.data[k] ? <rect key={k} x={(k % qr.size) * cell} y={Math.floor(k / qr.size) * cell} width={cell + 0.02} height={cell + 0.02} fill="#000" /> : null,
          )}
        </g>
        <text x={QR.x + QR.size / 2} y={QR.y + QR.size + 5} fontSize={2.4} textAnchor="middle" fill="#555">
          {b.number}
        </text>

        {/* Ko'rsatma */}
        <g transform="translate(24 70)">
          <text x={0} y={0} fontSize={2.7}>
            {t("Doirachani qora yoki ko'k ruchka bilan to'liq bo'yang. Har bir savolga faqat bitta javob.")}
          </text>
          <text x={0} y={6} fontSize={2.6} fill="#555">
            {t("To'g'ri:")}
          </text>
          <circle cx={16} cy={5.1} r={GRID.bubbleR} fill="#000" />
          <text x={24} y={6} fontSize={2.6} fill="#555">
            {t("Noto'g'ri:")}
          </text>
          <circle cx={41} cy={5.1} r={GRID.bubbleR} fill="none" stroke="#000" strokeWidth={0.3} />
          <path d="M39 3.2 L43 7 M43 3.2 L39 7" stroke="#000" strokeWidth={0.4} />
          <circle cx={48} cy={5.1} r={GRID.bubbleR} fill="none" stroke="#000" strokeWidth={0.3} />
          <path d="M46.4 5.2 L47.6 6.6 L49.8 3.6" stroke="#000" strokeWidth={0.4} fill="none" />
          <circle cx={55} cy={5.1} r={GRID.bubbleR} fill="none" stroke="#000" strokeWidth={0.3} />
          <circle cx={55} cy={5.1} r={0.6} fill="#000" />
        </g>

        {/* Fanlar ro'yxati */}
        <g transform="translate(24 84)">
          {b.sections.map((s, i) => (
            <text key={s.start} x={(i % 3) * 60} y={Math.floor(i / 3) * 4.5} fontSize={2.6}>
              <tspan fontWeight={700}>
                {s.start}–{s.start + s.items.length - 1}:
              </tspan>{" "}
              {s.subject} ({t("{n}-variant", { n: s.variant })})
              {s.certificate && <tspan fontWeight={700}> ({t("sertifikat")})</tspan>}
            </text>
          ))}
        </g>

        {/* Ustun sarlavhalari */}
        {GRID.columnX.map((x, c) => (
          <g key={c}>
            {LETTERS.map((L, li) => (
              <text key={L} x={bubbleCenter(c * GRID.rows + 1, li).x} y={GRID.top - 5} fontSize={2.6} fontWeight={700} textAnchor="middle">
                {L}
              </text>
            ))}
            <line x1={x} x2={x + 56} y1={GRID.top - 3.6} y2={GRID.top - 3.6} stroke="#999" strokeWidth={0.2} />
          </g>
        ))}

        {/* Javoblar to'ri */}
        {Array.from({ length: Math.min(b.total, MAX_QUESTIONS) }, (_, k) => {
          const n = k + 1;
          const col = Math.floor(k / GRID.rows);
          const y = GRID.top + (k % GRID.rows) * GRID.rowStep;
          const shade = subjectAt(n) % 2 === 1;
          return (
            <g key={n}>
              {shade && <rect x={GRID.columnX[col] - 1} y={y - GRID.rowStep / 2} width={57} height={GRID.rowStep} fill="#f1f1f4" />}
              <text x={GRID.columnX[col] + GRID.numberWidth - 1.5} y={y + 1} fontSize={2.7} fontWeight={600} textAnchor="end">
                {n}
              </text>
              {!b.sections[subjectAt(n)]?.certificate &&
                LETTERS.map((L, li) => {
                  const c = bubbleCenter(n, li);
                  return (
                    <g key={L}>
                      <circle cx={c.x} cy={c.y} r={GRID.bubbleR} fill="#fff" stroke="#000" strokeWidth={0.28} />
                      <text x={c.x} y={c.y + 0.75} fontSize={2} textAnchor="middle" fill="#888">
                        {L}
                      </text>
                    </g>
                  );
                })}
            </g>
          );
        })}

        {/* Sertifikatli fan — DTM kabi chizib qo'yiladi: doirachalar yo'q, o'quvchi bo'yamaydi */}
        {b.sections.flatMap((s) => {
          if (!s.certificate) return [];
          const first = s.start, last = Math.min(s.start + s.items.length - 1, MAX_QUESTIONS);
          const parts: JSX.Element[] = [];
          for (let a = first; a <= last; ) {
            const col = Math.floor((a - 1) / GRID.rows);
            const z = Math.min(last, (col + 1) * GRID.rows);
            const x0 = GRID.columnX[col] + GRID.numberWidth - 0.5, x1 = x0 + 4 * GRID.bubbleStep;
            const y0 = GRID.top + ((a - 1) % GRID.rows) * GRID.rowStep - GRID.rowStep / 2 + 0.4;
            const y1 = GRID.top + ((z - 1) % GRID.rows) * GRID.rowStep + GRID.rowStep / 2 - 0.4;
            const mid = (y0 + y1) / 2, h = y1 - y0;
            parts.push(
              <g key={`${s.start}-${a}`}>
                <rect x={x0} y={y0} width={x1 - x0} height={h} fill="#fff" stroke="#000" strokeWidth={0.35} />
                <path d={`M${x0} ${y0} L${x1} ${y1} M${x1} ${y0} L${x0} ${y1}`} stroke="#000" strokeWidth={0.25} />
                {h >= 10 && (
                  <g>
                    <rect x={x0 + 2} y={mid - 4.6} width={x1 - x0 - 4} height={9.2} fill="#fff" stroke="#000" strokeWidth={0.25} rx={0.8} />
                    <text x={(x0 + x1) / 2} y={mid - 1} fontSize={2.6} fontWeight={800} textAnchor="middle">
                      {t("SERTIFIKAT")}
                    </text>
                    <text x={(x0 + x1) / 2} y={mid + 2.8} fontSize={2.1} textAnchor="middle">
                      {s.certificate.label.length > 26 ? s.certificate.label.slice(0, 25) + "…" : s.certificate.label} · {fmtPoints(s.certificate.percent)}%
                    </text>
                  </g>
                )}
              </g>,
            );
            a = z + 1;
          }
          return parts;
        })}

        {/* Pastki qism */}
        <line x1={24} x2={90} y1={272} y2={272} stroke="#000" strokeWidth={0.25} />
        <text x={24} y={276} fontSize={2.4} fill="#555">
          {t("O'quvchi imzosi")}
        </text>
        <line x1={110} x2={180} y1={272} y2={272} stroke="#000" strokeWidth={0.25} />
        <text x={110} y={276} fontSize={2.4} fill="#555">
          {t("Nazoratchi imzosi")}
        </text>

        {/* O'quvchi belgilari (natija varaqasida) */}
        {marks?.map((L, i) => {
          const li = LETTERS.indexOf(L as (typeof LETTERS)[number]);
          if (li < 0 || i >= MAX_QUESTIONS) return null;
          const c = bubbleCenter(i + 1, li);
          return <circle key={i} cx={c.x} cy={c.y} r={GRID.bubbleR - 0.15} fill="#141414" />;
        })}
      </svg>
  );
}

// ---------------------------------------------------------------- Natija varaqasi (Telegram bot yuboradigan PDF, rangli)
/** Namuna uchun javoblar: kitobcha raqamidan barqaror tasodifiy (≈70% to'g'ri, ba'zilari bo'sh).
 *  Skaner ulanganda o'rniga haqiqiy javoblar va skanerlangan titul rasmi qo'yiladi. */
function sampleAnswers(number: string, key: string): string[] {
  let seed = Number(number) || 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  return key.split("").map((k) => {
    const r = rnd();
    if (r < 0.7) return k;
    if (r < 0.76) return "";
    const others = LETTERS.filter((x) => x !== k);
    return others[Math.floor(rnd() * others.length)];
  });
}

export function ResultSheet({ b, d, k: sampleKey, real }: { b: PrintBooklet; d: PrintData; k: string; real?: ResultSheetData[string] }) {
  // Haqiqiy natija bo'lsa — skanerlangan javoblar va administrator tuzatishlari bilan hisoblangan fanlar natijasi
  const k = real ? real.key.join("") : sampleKey;
  const ans = useMemo(() => (real ? real.answers : sampleAnswers(b.number, sampleKey)), [real, b.number, sampleKey]);
  const rows = b.sections.map((s) => {
    const p = Number(s.points);
    const r = real?.sections.find((x) => x.start === s.start);
    if (r)
      return {
        s, correct: r.correct, total: r.total, score: Number(r.score), max: r.total * p, bonus: Number(r.bonus ?? 0),
        cert: r.certificate ?? s.certificate ?? undefined, adjust: r.adjust ?? 0, reason: r.adjust_reason ?? "",
      };
    let correct = 0;
    for (let i = 0; i < s.items.length; i++) if (ans[s.start - 1 + i] && ans[s.start - 1 + i] === k[s.start - 1 + i]) correct++;
    return { s, correct, total: s.items.length, score: correct * p, max: s.items.length * p, bonus: 0, cert: s.certificate ?? undefined, adjust: 0, reason: "" };
  });
  const bonus = rows.reduce((a, r) => a + r.bonus, 0);
  // Izohlar (DTM kabi): sertifikat bo'yicha berilgan ball va qo'lda qo'shilgan/ayirilgan javoblar
  const notes = rows.flatMap((r) => {
    const out: { key: string; subject: string; text: string }[] = [];
    if (r.cert)
      out.push({
        key: `c${r.s.start}`,
        subject: r.s.subject,
        text:
          r.bonus > 0 || !real
            ? t("{c} asosida fan bo'yicha {p}% ball berildi — test natijasiga +{b} ball qo'shildi.", { c: certLabel(r.cert), p: fmtPoints(r.cert.percent), b: fmtPoints(r.bonus) })
            : t("{c} sertifikati bor ({p}%), lekin test natijasi yuqori — test bali olindi.", { c: certLabel(r.cert), p: fmtPoints(r.cert.percent) }),
      });
    if (r.adjust)
      out.push({
        key: `a${r.s.start}`,
        subject: r.s.subject,
        text:
          (r.adjust > 0
            ? t("istisno tariqasida +{n} ta to'g'ri javob qo'shildi (+{b} ball).", { n: r.adjust, b: fmtPoints(r.adjust * Number(r.s.points)) })
            : t("istisno tariqasida {n} ta to'g'ri javob ayirildi ({b} ball).", { n: r.adjust, b: fmtPoints(r.adjust * Number(r.s.points)) })) +
          (r.reason ? ` ${t("Sabab")}: ${r.reason}.` : ""),
      });
    return out;
  });
  const score = rows.reduce((a, r) => a + r.score, 0);
  const max = rows.reduce((a, r) => a + r.max, 0);
  const correct = rows.reduce((a, r) => a + r.correct, 0);
  const pct = max ? Math.round((score / max) * 1000) / 10 : 0;
  const n = Math.min(b.total, MAX_QUESTIONS);
  const ROWS = GRID.rows;

  return (
    <section className="sheet result">
      <header className="res-head">
        <div className="res-org">
          {d.logo && <img src={d.logo} alt="" />}
          <div>
            <div className="res-org-name">{d.organization}</div>
            <div className="res-org-exam">
              {d.exam.title} · {formatDate(d.exam.exam_date)}
            </div>
          </div>
        </div>
        <div className="res-head-right">
          {!real && <span className="result-stamp">{t("NAMUNA")}</span>}
          <div className="res-kind">{t("NATIJA VARAQASI")}</div>
        </div>
      </header>

      <div className="res-card">
        <div className="res-name">{b.student.toUpperCase()}</div>
        <div className="res-meta">
          {t("Guruh (sinf)")}: <b>{b.class_name}</b>
          {b.seat && (
            <>
              {" · "}
              {t("Xona")}: <b>{b.seat.room}</b> · {seatText(b)}
            </>
          )}
          {" · "}
          {t("Kitobcha raqami")}: <b className="font-mono">{b.number}</b>
        </div>
        <div className="res-subjects">
          {rows.map((r) => (
            <span key={r.s.start}>
              {r.s.subject}: <b>{r.correct}/{r.total}</b> · {t("{p} ball", { p: fmtPoints(r.score) })}
              {(r.bonus > 0 || r.adjust !== 0 || (r.cert && !real)) && <sup className="res-cert-mark">*</sup>}
            </span>
          ))}
        </div>
      </div>

      <div className="res-total">
        <span>
          <b>{t("Umumiy ball")}:</b> {fmtPoints(score)} / {fmtPoints(max)}
          {bonus > 0 && <span className="res-cert-total"> {t("(sertifikat: +{b})", { b: fmtPoints(bonus) })}</span>}
        </span>
        <span>
          {t("To'g'ri javoblar")}: <b>{correct}</b> / {b.total} · <b>{Math.round(pct)}%</b>
        </span>
      </div>

      {notes.length > 0 && (
        <div className="res-cert">
          {notes.map((x) => (
            <div key={x.key}>
              <b>* {x.subject}:</b> {x.text}
            </div>
          ))}
        </div>
      )}

      <div className="res-main">
        {/* Skanerlangan titul (namunada — o'quvchi belgilari bilan chizilgan titul) */}
        <div className="res-scan">
          {real?.image ? <img src={real.image} alt="" className="res-scan-svg" /> : <TitulSvg b={b} d={d} marks={ans} className="res-scan-svg" />}
        </div>
        {/* O'ng tomonda: har bir savol — belgilangan javob va to'g'ri / xato */}
        <div className="res-list">
          {Array.from({ length: Math.ceil(n / ROWS) }, (_, c) => (
            <div key={c} className="res-col">
              {Array.from({ length: Math.min(ROWS, n - c * ROWS) }, (_, r) => {
                const i = c * ROWS + r;
                const a = ans[i];
                const ok = !!a && a === k[i];
                return (
                  <div key={i} className="res-row">
                    <span className="res-n">{i + 1}.</span>
                    <b className="res-a">{a || "–"}</b>
                    <span className={ok ? "res-ok" : "res-bad"}>{ok ? "✓" : "✗"}</span>
                    {!ok && <span className="res-key">{k[i]}</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="result-foot">
        {t("Xato javoblar yonida to'g'ri javob kichik yashil harf bilan ko'rsatilgan.")} · {d.organization}
      </div>
    </section>
  );
}
