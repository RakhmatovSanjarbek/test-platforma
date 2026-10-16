import { ImagePlus, Loader2, Trash2, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { api } from "../lib/api";
import { extractColors } from "../lib/colors";

/** Egasi panelidagi logotipni token bilan yuklab ko'rsatish */
export function useAuthedImage(url: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return setSrc(null);
    let alive = true;
    let obj: string | null = null;
    api<Response>(url.replace(/^\/api/, ""), { raw: true })
      .then((r) => r.blob())
      .then((b) => {
        obj = URL.createObjectURL(b);
        if (alive) setSrc(obj);
      })
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [url]);
  return src;
}

/** Logotip + undan olingan 2 ta rang. Ranglarni qo'lda ham o'zgartirish mumkin. */
export function BrandEditor({
  preview,
  primary,
  secondary,
  onFile,
  onRemove,
  onColors,
  busy,
  name,
}: {
  preview: string | null;
  primary: string;
  secondary: string;
  onFile: (f: File, colors: { primary: string; secondary: string }) => void;
  onRemove?: () => void;
  onColors: (c: { primary: string; secondary: string }) => void;
  busy?: boolean;
  name?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    setLastFile(f);
    onFile(f, await extractColors(f));
  };

  return (
    <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="relative flex size-28 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-line bg-white transition hover:border-accent"
          title={t("Logotip yuklash")}
        >
          {busy ? (
            <Loader2 className="size-6 animate-spin text-muted" />
          ) : preview ? (
            <img src={preview} alt="" className="size-full object-contain p-2" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs text-muted">
              <ImagePlus className="size-6" />
              {t("Logotip")}
            </span>
          )}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {preview && onRemove && (
          <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-xs text-muted hover:text-danger">
            <Trash2 className="size-3.5" /> {t("Olib tashlash")}
          </button>
        )}
      </div>
      <div className="space-y-3">
        <p className="text-[13px] text-muted">{t("PNG, JPG yoki WEBP, 1 MB gacha. Ranglar logotipdan avtomatik olinadi, xohlasangiz o'zgartiring.")}</p>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["primary", t("Asosiy rang"), primary],
              ["secondary", t("Qo'shimcha rang"), secondary],
            ] as const
          ).map(([k, label, val]) => (
            <label key={k} className="flex items-center gap-2.5 rounded-xl border border-line px-2.5 py-2">
              <input
                type="color"
                value={val}
                onChange={(e) => onColors({ primary, secondary, [k]: e.target.value })}
                className="size-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
              />
              <span className="min-w-0">
                <span className="block text-xs text-muted">{label}</span>
                <span className="font-mono text-[13px] text-fg">{val}</span>
              </span>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Ko'rinishi: titul va kitobcha sarlavhasi shunday chiqadi */}
          <div className="flex h-10 flex-1 items-center gap-2 overflow-hidden rounded-xl px-3 text-sm font-semibold text-white" style={{ background: `linear-gradient(90deg, ${primary}, ${secondary})` }}>
            {preview && <img src={preview} alt="" className="size-7 rounded-md bg-white object-contain p-0.5" />}
            <span className="truncate">{name || t("Tashkilot nomi")}</span>
          </div>
          {lastFile && (
            <button type="button" onClick={async () => onColors(await extractColors(lastFile))} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              <Wand2 className="size-3.5" /> {t("Logodan qayta olish")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
