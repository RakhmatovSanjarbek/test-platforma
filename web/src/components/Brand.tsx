import clsx from "clsx";
import { isOwnerHost } from "../lib/api";
import { useOrgInfo } from "../lib/hooks";
import { BlokTestMark } from "./BlokTestLogo";
import { hex, parseHex } from "../lib/colors";

const mix = (c: string, to: [number, number, number], k: number) => hex(parseHex(c).map((v, i) => v + (to[i] - v) * k) as [number, number, number]);
const rgba = (c: string, a: number) => `rgba(${parseHex(c).join(", ")}, ${a})`;

/** Tashkilot ranglarini butun panelga qo'llaydi (asosiy rang -> accent). */
export function BrandTheme() {
  const org = useOrgInfo();
  const p = org.data?.color_primary;
  if (!p || !/^#[0-9a-f]{6}$/i.test(p)) return null;
  const darkAccent = mix(p, [255, 255, 255], 0.35);
  const s2 = org.data?.color_secondary && /^#[0-9a-f]{6}$/i.test(org.data.color_secondary) ? org.data.color_secondary : p;
  const css = `
:root{--brand-1:${p};--brand-2:${s2};}
:root:not(.dark){--accent:${p};--accent-soft:${mix(p, [255, 255, 255], 0.9)};--ring:${rgba(p, 0.35)};}
:root.dark{--accent:${darkAccent};--accent-soft:${mix(p, [14, 14, 17], 0.78)};--ring:${rgba(darkAccent, 0.45)};}`;
  return <style>{css}</style>;
}

/** Logotip (bo'lsa) yoki standart belgi */
export function OrgMark({ size = 40, className, light }: { size?: number; className?: string; light?: boolean }) {
  const org = useOrgInfo();
  const logo = org.data?.logo;
  if (isOwnerHost()) return <BlokTestMark size={size} inverted={light} className={className} />;
  if (logo)
    return (
      <div className={clsx("flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5", className)} style={{ width: size, height: size }}>
        <img src={logo} alt="" className="size-full object-contain p-1" />
      </div>
    );
  return (
    <div
      className={clsx(
        "flex shrink-0 items-center justify-center rounded-2xl text-white",
        light ? "bg-white/15 ring-1 ring-white/25 backdrop-blur" : "bg-gradient-to-br from-accent to-violet-500 shadow-lg shadow-accent/30",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" className="size-[45%]" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </div>
  );
}
