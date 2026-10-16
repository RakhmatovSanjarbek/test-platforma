/** Natijadagi sertifikat izohi: "IELTS 5.5 – 9.0". */
export function certLabel(c: { label?: string; level?: string }): string {
  return c.label ?? c.level ?? "";
}
