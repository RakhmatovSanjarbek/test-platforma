import katex from "katex";
import "katex/dist/katex.min.css";
import { ImageOff } from "lucide-react";
import { Fragment, memo, useEffect, useState } from "react";
import { api } from "../../lib/api";

/** Savol matni belgilari:
 *   $...$          — formula (LaTeX)
 *   [img:<uuid>]   — yuklangan rasm (balandligi cheklangan)
 *   [img:<uuid>|w] — rasm, eni matn kengligining w foizi
 *   ...|i]         — rasm matn bilan bir qatorda (aks holda alohida qatorda) */
const TOKEN_RE = /\$([^$]+)\$|\[img:([0-9a-f-]{36})(?:\|(\d{1,3}))?(\|i)?\]/g;

export type Part = { kind: "text"; value: string } | { kind: "math"; value: string } | { kind: "img"; id: string; width: number | null; inline: boolean };

export function parseContent(src: string): Part[] {
  const out: Part[] = [];
  let last = 0;
  for (const m of src.matchAll(TOKEN_RE)) {
    if (m.index! > last) out.push({ kind: "text", value: src.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "math", value: m[1] });
    else out.push({ kind: "img", id: m[2], width: m[3] ? Number(m[3]) : null, inline: !!m[4] });
    last = m.index! + m[0].length;
  }
  if (last < src.length) out.push({ kind: "text", value: src.slice(last) });
  return out;
}

export function hasRichParts(src: string) {
  return /\$[^$]+\$|\[img:/.test(src);
}

/** `compact` — kichik ko'rinish (tugmalar uchun); aks holda kasrlar to'liq o'lchamda chiqadi */
export const Formula = memo(function Formula({ latex, compact }: { latex: string; compact?: boolean }) {
  const html = katex.renderToString(compact ? latex : `\\displaystyle ${latex}`, { throwOnError: false, output: "html", strict: false });
  return <span className="formula" dangerouslySetInnerHTML={{ __html: html }} />;
});

// Rasmlar tizimga kirgan foydalanuvchiga token bilan beriladi, shuning uchun blob orqali ochamiz
const cache = new Map<string, Promise<string>>();
export function loadAsset(id: string): Promise<string> {
  let p = cache.get(id);
  if (!p) {
    p = api<Response>(`/assets/${id}`, { raw: true })
      .then((r) => r.blob())
      .then((b) => URL.createObjectURL(b));
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

export function imageToken(id: string, width: number | null, inline = false) {
  return `[img:${id}${width ? `|${width}` : ""}${inline ? "|i" : ""}]`;
}

export function AssetImage({ id, width, inline, className }: { id: string; width?: number | null; inline?: boolean; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    loadAsset(id).then(
      (u) => alive && setSrc(u),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [id]);
  if (failed)
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-danger-soft px-2 py-1 text-xs text-danger">
        <ImageOff className="size-3.5" /> rasm
      </span>
    );
  if (!src) return <span className="my-1 block h-24 w-40 animate-pulse rounded-lg bg-subtle" />;
  const wrap = inline ? "mx-1 inline-block align-middle" : "my-1.5 block";
  if (width)
    return (
      <span className={wrap} style={{ width: `${width}%` }}>
        <img src={src} alt="" className="block w-full rounded-lg border border-line bg-white" />
      </span>
    );
  return (
    <img
      src={src}
      alt=""
      className={className ?? `${wrap} max-h-40 max-w-full rounded-lg border border-line bg-white object-contain`}
    />
  );
}

/** Savol yoki javob matnini formula va rasmlar bilan chiqaradi. */
export function RichText({ value, className }: { value: string; className?: string }) {
  const parts = parseContent(value);
  return (
    <span className={className ?? "whitespace-pre-wrap break-words"}>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {p.kind === "text" ? p.value : p.kind === "math" ? <Formula latex={p.value} /> : <AssetImage id={p.id} width={p.width} inline={p.inline} />}
        </Fragment>
      ))}
    </span>
  );
}
