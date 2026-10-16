import { currentLang, t } from "../i18n";

const MONTHS: Record<string, string[]> = {
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  "uz-Cyrl": ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
};

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  const lang = currentLang();
  const month = MONTHS[lang][d.getMonth()];
  return lang === "ru" ? `${d.getDate()} ${month} ${d.getFullYear()}` : `${d.getDate()}-${month} ${d.getFullYear()}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDate(iso)}, ${hh}:${mm}`;
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return t("Hali kirmagan");
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return t("Hozirgina");
  if (diff < 3600) return t("{n} daqiqa oldin", { n: Math.floor(diff / 60) });
  if (diff < 86400) return t("{n} soat oldin", { n: Math.floor(diff / 3600) });
  if (diff < 86400 * 7) return t("{n} kun oldin", { n: Math.floor(diff / 86400) });
  return formatDate(iso);
}

export function daysUntil(isoDate: string): number {
  const end = new Date(isoDate + "T23:59:59").getTime();
  return Math.ceil((end - Date.now()) / 86400000);
}

export function currentAcademicYear(d = new Date()): string {
  const start = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start}-${start + 1}`;
}

export function pct(value: number, max: number): number {
  return max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
}

/** Tashkilot nomidan subdomen taklifi: "Namuna maktabi" -> "namuna-maktabi" */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ʻʼ'‘’`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

/** Kun nomi bilan bugungi sana: "Chorshanba, 8-oktabr" */
export function todayLabel(): string {
  const days = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
  const d = new Date();
  const lang = currentLang();
  const month = MONTHS[lang][d.getMonth()];
  const date = lang === "ru" ? `${d.getDate()} ${month}` : `${d.getDate()}-${month}`;
  return `${t(days[d.getDay()])}, ${date}`;
}
