/** Logotipdan 2 ta asosiy rang ajratib olish (brauzerda, canvas orqali). */

type RGB = [number, number, number];

export const DEFAULT_COLORS = { primary: "#2f4ae0", secondary: "#7c3aed" };

export function hex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
}

export function parseHex(h: string): RGB {
  const v = h.replace("#", "");
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

function hsl([r, g, b]: RGB): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h /= 6;
  return [h * 360, s, l];
}

function luminance([r, g, b]: RGB) {
  const f = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Oq fonda o'qiladigan bo'lishi uchun juda och rangni to'qlashtiramiz (kontrast ≥ 3). */
export function readable(c: RGB): RGB {
  let x: RGB = [...c];
  for (let i = 0; i < 12 && (1.05 / (luminance(x) + 0.05)) < 3; i++) x = x.map((v) => v * 0.85) as RGB;
  return x;
}

export async function extractColors(file: Blob): Promise<{ primary: string; secondary: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const size = 72;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, size / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

    // Ranglarni 4-bitli "qutilar"ga yig'amiz; oq, qora, kulrang va shaffof piksellar hisobga olinmaydi
    const boxes = new Map<number, { n: number; sum: RGB }>();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const c: RGB = [data[i], data[i + 1], data[i + 2]];
      const [, s, l] = hsl(c);
      if (s < 0.22 || l < 0.12 || l > 0.92) continue;
      const key = ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4);
      const b = boxes.get(key) ?? { n: 0, sum: [0, 0, 0] };
      b.n++;
      b.sum = [b.sum[0] + c[0], b.sum[1] + c[1], b.sum[2] + c[2]];
      boxes.set(key, b);
    }
    const ranked = [...boxes.values()]
      .map((b) => {
        const c = b.sum.map((x) => x / b.n) as RGB;
        const [h, s] = hsl(c);
        return { c, h, score: b.n * (0.5 + s) };
      })
      .sort((a, b) => b.score - a.score);
    if (!ranked.length) return DEFAULT_COLORS;
    const first = ranked[0];
    // Ikkinchi rang: rang tusi (hue) birinchisidan sezilarli farq qiladigani
    const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    const second = ranked.find((x) => hueGap(x.h, first.h) > 35) ?? ranked[1];
    const secondColor: RGB = second ? second.c : (first.c.map((v) => v * 0.7) as RGB);
    return { primary: hex(readable(first.c)), secondary: hex(readable(secondColor)) };
  } catch {
    return DEFAULT_COLORS;
  } finally {
    URL.revokeObjectURL(url);
  }
}
