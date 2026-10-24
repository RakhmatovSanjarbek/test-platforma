import clsx from "clsx";

/** BLOK TEST belgisi: javob varaqasidagi to'rtta doiracha, bittasi bo'yalgan. */
export function BlokTestMark({ size = 40, inverted, className }: { size?: number; inverted?: boolean; className?: string }) {
  const bg = inverted ? "#F5F4EF" : "#0E1A3A";
  const ring = inverted ? "#9AA3BC" : "#5B6B9A";
  const dot = inverted ? "#D9AE4A" : "#E3B954";
  const small = size <= 24;
  const r = small ? 13 : 11;
  const sw = small ? 6 : 4;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={clsx("shrink-0", className)} role="img" aria-label="BLOK TEST">
      <rect width="100" height="100" rx="24" fill={bg} />
      <circle cx="30" cy="33" r={r} fill="none" stroke={ring} strokeWidth={sw} />
      <circle cx="70" cy="33" r={r} fill={dot} />
      <circle cx="30" cy="67" r={r} fill="none" stroke={ring} strokeWidth={sw} />
      <circle cx="70" cy="67" r={r} fill="none" stroke={ring} strokeWidth={sw} />
    </svg>
  );
}

/** To'liq logotip: belgi + ikki qatorli «BLOK / TEST» yozuvi. `dark` — to'q fon ustida. */
export function BlokTestLogo({ size = 40, dark, className }: { size?: number; dark?: boolean; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center", className)} style={{ gap: size * 0.24 }}>
      <BlokTestMark size={size} inverted={dark} />
      <span className="flex flex-col font-black leading-[0.92] tracking-wide" style={{ fontSize: size * 0.42 }}>
        <span className={dark ? "text-[#F5F4EF]" : "text-[#0E1A3A]"}>BLOK</span>
        <span className={dark ? "text-[#E3B954]" : "text-[#2D55C8]"}>TEST</span>
      </span>
    </span>
  );
}
