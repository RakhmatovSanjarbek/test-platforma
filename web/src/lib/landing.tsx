import {
  Award, BarChart3, BookOpen, CircleCheck, Clock, DoorOpen, FileText, Languages, LayoutDashboard, Printer, ScanLine,
  Send, ShieldCheck, Sigma, Smartphone, Sparkles, Trophy, Users,
} from "lucide-react";
import type { ReactNode } from "react";
import type { LandingPricing } from "./types";

/** Sayt bo'limlaridagi belgilar: serverda nomi saqlanadi, bu yerda chiziladi */
export const LANDING_ICONS: Record<string, ReactNode> = {
  book: <BookOpen />,
  scan: <ScanLine />,
  send: <Send />,
  chart: <BarChart3 />,
  users: <Users />,
  award: <Award />,
  shield: <ShieldCheck />,
  printer: <Printer />,
  layout: <LayoutDashboard />,
  sigma: <Sigma />,
  languages: <Languages />,
  door: <DoorOpen />,
  file: <FileText />,
  clock: <Clock />,
  trophy: <Trophy />,
  smartphone: <Smartphone />,
  sparkles: <Sparkles />,
  check: <CircleCheck />,
};

export const landingIcon = (name: string) => LANDING_ICONS[name] ?? <CircleCheck />;

/** 445.5 -> "445,5"; 1200 -> "1 200" */
export function money(n: number): string {
  const r = Math.round(n * 10) / 10;
  const [int, frac] = r.toFixed(1).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return frac === "0" ? grouped : `${grouped},${frac}`;
}

/** Ta'rif narxi: oylik × oylar, birdaniga to'lasa chegirma bilan */
export function planPrice(p: LandingPricing, months: number) {
  const total = p.monthly * months;
  // Birdaniga to'lov butun songa pastga yaxlitlanadi (mijoz foydasiga): 445,5 -> 445
  const upfront = Math.floor(total * (1 - p.upfront_discount / 100));
  return { total, upfront, saved: total - upfront };
}
