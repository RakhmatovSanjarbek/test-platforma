import clsx from "clsx";
import { ArrowLeft, Camera, CameraOff, CheckCircle2, ImagePlus, Loader2, ScanLine, XCircle, Zap, ZapOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { OrgMark } from "../../components/Brand";
import { t } from "../../i18n";
import { ApiError, api, scannerDeviceKey } from "../../lib/api";
import { detectSheet, steady, type SheetHit } from "../../lib/sheetDetect";
import type { ResultDetail } from "../../lib/types";
import { ResultDialog } from "./ResultDialog";

type Item =
  | { kind: "ok"; at: number; r: ResultDetail }
  | { kind: "already"; at: number; message: string; resultId?: number }
  | { kind: "error"; at: number; message: string };

type CamState = "off" | "starting" | "live" | "denied" | "insecure";

/** Telefonda ochiladigan skaner: kamera titulni ramkada ko'rganda o'zi suratga oladi va serverga yuboradi.
 *  Har bir titul faqat bir marta skanerlanadi — qayta urinish rad etiladi. */
export function ScannerPage() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<CamState>(() => (window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function" ? "off" : "insecure"));
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  const [hit, setHit] = useState<SheetHit>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [flash, setFlash] = useState<Item | null>(null); // oxirgi skaner natijasi kamera ustida 3 soniya
  const armed = useRef(true); // oldingi varaq kadrdan chiqmaguncha yangi surat olinmaydi
  const lastHit = useRef<SheetHit>(null);
  const steadyCount = useRef(0);
  const missCount = useRef(0);
  const busyRef = useRef(false);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    setCam((c) => (c === "insecure" ? c : "off"));
  }, []);

  const start = async () => {
    setCam("starting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } },
      });
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => undefined);
      }
      setCam("live");
    } catch {
      setCam("denied");
    }
  };

  useEffect(() => stop, [stop]);

  const upload = useCallback(async (blob: Blob) => {
    busyRef.current = true;
    setBusy(true);
    const form = new FormData();
    form.append("image", blob, "titul.jpg");
    let item: Item;
    try {
      const r = await api<ResultDetail>("/scans", { method: "POST", form, headers: { "X-Scanner-Device": scannerDeviceKey() } });
      item = { kind: "ok", at: Date.now(), r };
      navigator.vibrate?.(80);
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      const message = err?.message ?? t("Xatolik yuz berdi.");
      item = err?.status === 409 ? { kind: "already", at: Date.now(), message, resultId: Number(err.data?.result) || undefined } : { kind: "error", at: Date.now(), message };
      navigator.vibrate?.([60, 60, 60]);
    }
    setItems((xs) => {
      // Bir xil titul qayta-qayta ko'rsatilsa, ro'yxat to'lib ketmasin
      const prev = xs[0];
      if (prev && prev.kind === "already" && item.kind === "already" && prev.resultId === item.resultId) return [item, ...xs.slice(1)];
      return [item, ...xs].slice(0, 50);
    });
    setFlash(item);
    busyRef.current = false;
    setBusy(false);
  }, []);

  const capture = useCallback(() => {
    const v = video.current;
    if (!v || !v.videoWidth || busyRef.current) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    armed.current = false;
    c.toBlob((b) => b && upload(b), "image/jpeg", 0.92);
  }, [upload]);

  // Kadrni kuzatish: 4 ta belgi topilib, 3 kadr davomida qimirlamasa — suratga olamiz
  useEffect(() => {
    if (cam !== "live") return;
    const id = window.setInterval(() => {
      const v = video.current;
      if (!v) return;
      const h = detectSheet(v);
      setHit(h);
      if (!h) {
        missCount.current++;
        steadyCount.current = 0;
        if (missCount.current >= 3) armed.current = true; // varaq olib qo'yildi — keyingisiga tayyor
      } else {
        missCount.current = 0;
        steadyCount.current = steady(h, lastHit.current) ? steadyCount.current + 1 : 0;
        if (auto && armed.current && !busyRef.current && steadyCount.current >= 2) capture();
      }
      lastHit.current = h;
    }, 250);
    return () => window.clearInterval(id);
  }, [cam, auto, capture]);

  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(null), 3000);
    return () => window.clearTimeout(id);
  }, [flash]);

  const onFiles = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) await upload(f);
  };

  const status = busy
    ? { tone: "info", text: t("O'qilmoqda…") }
    : !hit
      ? { tone: "idle", text: t("Titulni ramkaga to'liq joylang: 4 ta qora burchak ko'rinsin") }
      : !armed.current
        ? { tone: "done", text: t("Tayyor. Keyingi titulni qo'ying") }
        : { tone: "ready", text: auto ? t("Belgilar topildi — qimirlatmang") : t("Belgilar topildi — suratga oling") };

  const ok = items.filter((x) => x.kind === "ok").length;

  return (
    <div className="flex min-h-full flex-col bg-zinc-950 text-white">
      {/* Yuqori panel */}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link to="/imtihonlar" className="rounded-lg p-2 text-white/70 hover:bg-white/10">
            <ArrowLeft className="size-5" />
          </Link>
          <OrgMark size={32} />
          <div>
            <div className="text-sm font-semibold">{t("Titul skaneri")}</div>
            <div className="text-xs text-white/60">{t("Bu seansda: {n} ta titul", { n: ok })}</div>
          </div>
        </div>
        {cam === "live" && (
          <button
            type="button"
            onClick={() => setAuto(!auto)}
            className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium", auto ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/70")}
          >
            {auto ? <Zap className="size-3.5" /> : <ZapOff className="size-3.5" />}
            {auto ? t("Avtomatik") : t("Qo'lda")}
          </button>
        )}
      </div>

      {/* Kamera */}
      <div className="relative mx-auto w-full max-w-xl px-3">
        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-black">
          <video ref={video} playsInline muted className={clsx("size-full object-cover", cam !== "live" && "invisible")} />
          {cam === "live" && (
            <>
              {/* Ramka (A4 nisbatida) */}
              <div className="pointer-events-none absolute inset-[6%] rounded-xl">
                {(["left-0 top-0 border-l-4 border-t-4", "right-0 top-0 border-r-4 border-t-4", "bottom-0 left-0 border-b-4 border-l-4", "bottom-0 right-0 border-b-4 border-r-4"] as const).map((c) => (
                  <span
                    key={c}
                    className={clsx("absolute size-10 rounded-sm transition-colors", c, hit ? (armed.current ? "border-emerald-400" : "border-sky-400") : "border-white/70")}
                  />
                ))}
              </div>
              {/* Topilgan belgilar */}
              {hit?.corners.map(([x, y], i) => (
                <span key={i} className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-emerald-400 bg-emerald-400/30" style={coverPos(video.current, x, y)} />
              ))}
              {flash && !busy && <Flash it={flash} />}
              {busy && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <Loader2 className="size-10 animate-spin" />
                </div>
              )}
            </>
          )}
          {cam !== "live" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              {cam === "insecure" ? (
                <>
                  <CameraOff className="size-10 text-white/50" />
                  <p className="text-sm text-white/70">
                    {t("Brauzer kamerani faqat xavfsiz (https) manzilda beradi. Hozircha «Rasm yuklash» orqali telefon kamerasida suratga oling.")}
                  </p>
                </>
              ) : cam === "denied" ? (
                <>
                  <CameraOff className="size-10 text-white/50" />
                  <p className="text-sm text-white/70">{t("Kameraga ruxsat berilmadi. Brauzer sozlamalarida bu sayt uchun kamerani yoqing.")}</p>
                  <button type="button" onClick={start} className="rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900">
                    {t("Qayta urinish")}
                  </button>
                </>
              ) : (
                <>
                  <ScanLine className="size-12 text-white/60" />
                  <p className="max-w-xs text-sm text-white/70">{t("Titulni tekis, yorug' joyga qo'ying. Kamera 4 ta burchak belgisini ko'rganda o'zi suratga oladi.")}</p>
                  <button
                    type="button"
                    onClick={start}
                    disabled={cam === "starting"}
                    className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-zinc-900 disabled:opacity-60"
                  >
                    {cam === "starting" ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
                    {t("Kamerani yoqish")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {cam === "live" && (
          <div
            className={clsx(
              "mt-3 rounded-xl px-4 py-2.5 text-center text-sm font-medium",
              status.tone === "ready" ? "bg-emerald-500/15 text-emerald-300" : status.tone === "done" ? "bg-sky-500/15 text-sky-300" : status.tone === "info" ? "bg-white/10" : "bg-white/5 text-white/70",
            )}
          >
            {status.text}
          </div>
        )}

        {/* Boshqaruv */}
        <div className="mt-4 flex items-center justify-center gap-6">
          <label className="flex cursor-pointer flex-col items-center gap-1 text-xs text-white/70">
            <span className="flex size-12 items-center justify-center rounded-full bg-white/10">
              <ImagePlus className="size-5" />
            </span>
            {t("Rasm yuklash")}
            <input type="file" accept="image/*" multiple hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ""))} />
          </label>
          {cam === "live" && (
            <button
              type="button"
              onClick={capture}
              disabled={busy}
              aria-label={t("Suratga olish")}
              className="flex size-[72px] items-center justify-center rounded-full border-4 border-white/80 disabled:opacity-50"
            >
              <span className="size-14 rounded-full bg-white" />
            </button>
          )}
          <label className="flex cursor-pointer flex-col items-center gap-1 text-xs text-white/70">
            <span className="flex size-12 items-center justify-center rounded-full bg-white/10">
              <Camera className="size-5" />
            </span>
            {t("Kamera ilovasi")}
            <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => (onFiles(e.target.files), (e.target.value = ""))} />
          </label>
        </div>
      </div>

      {/* Natijalar */}
      <div className="mx-auto mt-6 w-full max-w-xl flex-1 space-y-2 px-3 pb-8">
        {items.map((it) => (
          <ScanItem key={it.at} it={it} onOpen={setOpen} />
        ))}
      </div>

      {open && <ResultDialog id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Video `object-cover` bilan kesilgani uchun kadrdagi nuqtani ekrandagi joyga o'tkazamiz. */
function coverPos(v: HTMLVideoElement | null, x: number, y: number) {
  if (!v || !v.videoWidth) return { left: `${x * 100}%`, top: `${y * 100}%` };
  const cw = v.clientWidth, ch = v.clientHeight;
  const s = Math.max(cw / v.videoWidth, ch / v.videoHeight);
  const dw = v.videoWidth * s, dh = v.videoHeight * s;
  return { left: (cw - dw) / 2 + x * dw, top: (ch - dh) / 2 + y * dh };
}

function ScanItem({ it, onOpen }: { it: Item; onOpen: (id: number) => void }) {
  if (it.kind === "ok") {
    const r = it.r;
    return (
      <button type="button" onClick={() => onOpen(r.id)} className="flex w-full items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3 text-left hover:bg-white/10">
        <CheckCircle2 className="size-6 shrink-0 text-emerald-400" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{r.student.full_name}</div>
          <div className="truncate text-xs text-white/60">
            {r.student.class_name} · {r.exam.title} · №{r.number}
          </div>
        </div>
        <div className="text-right">
          <div className="text-lg font-bold">{Number(r.score).toLocaleString()}</div>
          <div className="text-[11px] text-white/50">/ {Number(r.max_score).toLocaleString()}</div>
        </div>
      </button>
    );
  }
  const already = it.kind === "already";
  return (
    <div className={clsx("flex items-start gap-3 rounded-xl px-4 py-3", already ? "bg-amber-500/15" : "bg-red-500/10")}>
      <XCircle className={clsx("mt-0.5 size-5 shrink-0", already ? "text-amber-300" : "text-red-400")} />
      <div className="min-w-0 flex-1 text-sm text-white/85">
        {already && <div className="font-semibold text-amber-300">{t("Qayta skanerlanmadi — natija o'zgarmadi")}</div>}
        {t(it.message)}
      </div>
      {already && it.resultId && (
        <button type="button" onClick={() => onOpen(it.resultId!)} className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20">
          {t("Ochish")}
        </button>
      )}
    </div>
  );
}

/** Kamera ustida katta xabar: saqlandi / avval skanerlangan / xato. */
function Flash({ it }: { it: Item }) {
  const tone = it.kind === "ok" ? "bg-emerald-600/90" : it.kind === "already" ? "bg-amber-500/95 text-zinc-950" : "bg-red-600/90";
  return (
    <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-2xl px-4 py-3 shadow-xl backdrop-blur-sm transition">
      <div className={clsx("absolute inset-0 rounded-2xl", tone)} />
      <div className={clsx("relative flex min-w-0 items-center gap-3", it.kind === "already" && "text-zinc-950")}>
        {it.kind === "ok" ? <CheckCircle2 className="size-7 shrink-0" /> : <XCircle className="size-7 shrink-0" />}
        <div className="min-w-0">
          <div className="text-base font-bold">
            {it.kind === "ok" ? t("Saqlandi") : it.kind === "already" ? t("Bu titul avval skanerlangan") : t("O'qilmadi")}
          </div>
          <div className="truncate text-xs opacity-90">
            {it.kind === "ok" ? `${it.r.student.full_name} · ${Number(it.r.score).toLocaleString()} / ${Number(it.r.max_score).toLocaleString()}` : it.kind === "already" ? t("Natija o'zgarmadi") : t(it.message)}
          </div>
        </div>
      </div>
    </div>
  );
}
