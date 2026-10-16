/**
 * Titul (javoblar varaqasi) geometriyasi — millimetrlarda, A4 (210 × 297).
 * Bu o'lchamlar o'zgarmas: mobil skaner ham aynan shu qiymatlar bo'yicha o'qiydi.
 * O'zgartirilsa, `TITUL_VERSION` ham oshirilishi kerak (QR ichida yoziladi).
 */
export const TITUL_VERSION = 1;

export const PAGE = { width: 210, height: 297 };

/** Burchak belgilari: qora kvadratlar (chap-yuqori nuqtasi va tomoni). Skaner rasmni shular bo'yicha tekislaydi.
 *  Har bir belgi atrofida kamida 5 mm bo'sh joy qoldiriladi. */
export const MARKER = { size: 8 };
export const MARKERS = [
  { x: 10, y: 10 },
  { x: 192, y: 10 },
  { x: 10, y: 279 },
  { x: 192, y: 279 },
];

/** QR-kod: "TP<versiya>:<kitobcha raqami>" */
export const QR = { x: 154, y: 24, size: 30 };

/** Javoblar to'ri: 3 ustun × 30 qator = 90 ta savol. */
export const GRID = {
  columns: 3,
  rows: 30,
  top: 103, // birinchi qator markazi (y)
  rowStep: 5.6,
  columnX: [16, 79, 142], // har bir ustunning chap cheti
  numberWidth: 10, // savol raqami uchun joy
  bubbleStep: 7.5, // doirachalar markazlari orasidagi masofa
  bubbleR: 2.2, // doiracha radiusi
};
export const LETTERS = ["A", "B", "C", "D"] as const;

/** n-savol (1 dan), harf indeksi (0..3) uchun doiracha markazi. */
export function bubbleCenter(n: number, letter: number): { x: number; y: number } {
  const col = Math.floor((n - 1) / GRID.rows);
  const row = (n - 1) % GRID.rows;
  return {
    x: GRID.columnX[col] + GRID.numberWidth + GRID.bubbleR + 1 + letter * GRID.bubbleStep,
    y: GRID.top + row * GRID.rowStep,
  };
}

export const MAX_QUESTIONS = GRID.columns * GRID.rows;
