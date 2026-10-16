/** Kamera kadrida titulning 4 ta burchak belgisi bor-yo'qligini tez tekshirish (avtomatik suratga olish uchun).
 *  Aniq o'qish serverda bo'ladi — bu yerda faqat "varaq ramkada va qimirlamayapti" degan signal kerak. */

const W = 240;

export type SheetHit = { corners: [number, number][]; size: number } | null;

let canvas: HTMLCanvasElement | null = null;

export function detectSheet(video: HTMLVideoElement): SheetHit {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const H = Math.round((W * vh) / vw);
  canvas ??= document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;

  // Kulrang va o'rtacha yorug'lik
  const gray = new Uint8Array(W * H);
  let sum = 0;
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const g = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    gray[j] = g;
    sum += g;
  }
  const thr = (sum / gray.length) * 0.5;

  // Qora piksellardan bog'langan bo'laklar (BFS)
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const blobs: { x: number; y: number; area: number }[] = [];
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] >= thr) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let area = 0, sx = 0, sy = 0, minX = W, maxX = 0, minY = H, maxY = 0;
    while (top) {
      const p = stack[--top];
      const x = p % W, y = (p / W) | 0;
      area++; sx += x; sy += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (area > 900) continue; // juda katta bo'lak — belgi emas (lekin to'liq belgilab chiqamiz)
      const nb = [p - 1, p + 1, p - W, p + W];
      for (const q of nb) {
        if (q < 0 || q >= gray.length || seen[q] || gray[q] >= thr) continue;
        if ((q === p - 1 && x === 0) || (q === p + 1 && x === W - 1)) continue;
        seen[q] = 1;
        stack[top++] = q;
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (area < 14 || area > 700) continue;
    if (bw / bh < 0.55 || bw / bh > 1.8) continue;
    if (area / (bw * bh) < 0.72) continue; // to'ldirilgan kvadrat
    blobs.push({ x: sx / area, y: sy / area, area });
  }
  if (blobs.length < 4) return null;

  // Har bir chorakdan tashqi burchakka eng yaqin belgi
  const cx = W / 2, cy = H / 2;
  const target: [number, number][] = [[0, 0], [W, 0], [0, H], [W, H]];
  const corners: [number, number][] = [];
  const areas: number[] = [];
  for (const [tx, ty] of target) {
    const inQ = blobs.filter((b) => (tx ? b.x > cx : b.x < cx) && (ty ? b.y > cy : b.y < cy));
    if (!inQ.length) return null;
    const best = inQ.reduce((a, b) => (Math.hypot(a.x - tx, a.y - ty) < Math.hypot(b.x - tx, b.y - ty) ? a : b));
    corners.push([best.x, best.y]);
    areas.push(best.area);
  }
  if (Math.max(...areas) / Math.min(...areas) > 3.5) return null;
  const width = Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]);
  const height = Math.hypot(corners[2][0] - corners[0][0], corners[2][1] - corners[0][1]);
  const short = Math.min(width, height), long = Math.max(width, height);
  if (short / long < 0.45 || short / long > 0.95) return null;
  const size = short / Math.min(W, H); // varaq kadrning qancha qismini egallaydi
  if (size < 0.4) return null;
  return { corners: corners.map(([x, y]) => [x / W, y / H] as [number, number]), size };
}

/** Ikki kadr orasida belgilar deyarli qimirlamaganmi (xira surat bo'lmasligi uchun). */
export function steady(a: SheetHit, b: SheetHit): boolean {
  if (!a || !b) return false;
  return a.corners.every(([x, y], i) => Math.hypot(x - b.corners[i][0], y - b.corners[i][1]) < 0.012);
}
