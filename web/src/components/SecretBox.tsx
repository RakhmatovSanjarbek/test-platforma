import { Check, Copy, KeyRound, Link2, Printer, TriangleAlert, User } from "lucide-react";
import { useState, type ReactNode } from "react";
import { t } from "../i18n";
import { Button } from "./ui";

/** Matnni buferga nusxalaydi. Clipboard API ishlamasa, eski usulga o'tadi. */
async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** HTML ni yashirin iframe orqali chop etadi.
 *  Alohida oyna (window.open) ochilmaydi, shuning uchun asosiy sahifa qotib qolmaydi. */
function printHtml(html: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    win.focus();
    win.print();
    // print() chop etish oynasi yopilguncha kutadi; so'ng iframe ni olib tashlaymiz
    setTimeout(() => iframe.remove(), 1000);
  }, 100);
}

/** Yangi akkaunt yoki tiklangan parolni bir marta ko'rsatadi. */
export function SecretBox({
  fullName,
  roleLabel,
  username,
  password,
  url,
  orgName,
}: {
  fullName: string;
  roleLabel: string;
  username: string;
  password: string;
  url: string;
  orgName: string;
}) {
  const rows: { label: string; value: string; icon: ReactNode; mono?: boolean }[] = [
    { label: t("Manzil"), value: url, icon: <Link2 /> },
    { label: t("Login"), value: username, icon: <User />, mono: true },
    { label: t("Bir martalik parol"), value: password, icon: <KeyRound />, mono: true },
  ];

  const print = () => {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    printHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(t("Kirish varag'i"))}</title>
      <style>body{font-family:system-ui,sans-serif;padding:40px;color:#111}
      .card{border:1px solid #ccc;border-radius:14px;padding:28px;max-width:460px}
      h1{font-size:18px;margin:0 0 4px}p{margin:0 0 20px;color:#555;font-size:14px}
      table{border-collapse:collapse;width:100%}td{padding:9px 0;font-size:15px;border-top:1px solid #eee}
      td:first-child{color:#666;width:45%}td:last-child{font-family:ui-monospace,Menlo,monospace;font-weight:600}
      .note{margin-top:20px;font-size:12px;color:#666}</style></head><body><div class="card">
      <h1>${esc(orgName)}</h1><p>${esc(fullName)} — ${esc(roleLabel)}</p><table>
      ${rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${esc(r.value)}</td></tr>`).join("")}
      </table><div class="note">${esc(t("Birinchi kirishda yangi parol o'rnatasiz. Bir martalik parol 72 soat amal qiladi."))}</div>
      </div></body></html>`);
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2.5 rounded-xl bg-warn-soft px-3.5 py-3 text-[13px] text-warn">
        <TriangleAlert className="mt-px size-4 shrink-0" />
        <span>{t("Parol faqat hozir ko'rinadi. Nusxa oling yoki kirish varag'ini chop eting.")}</span>
      </div>
      <div className="divide-y divide-line rounded-2xl border border-line">
        {rows.map((r) => (
          <CopyRow key={r.label} {...r} />
        ))}
      </div>
      <Button onClick={print} icon={<Printer />} className="w-full">
        {t("Kirish varag'ini chop etish")}
      </Button>
    </div>
  );
}

function CopyRow({ label, value, icon, mono }: { label: string; value: string; icon: ReactNode; mono?: boolean }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="text-muted [&_svg]:size-4">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">
          {label}
          {state === "done" && <span className="ml-2 text-ok">{t("Nusxa olindi")}</span>}
          {state === "fail" && <span className="ml-2 text-warn">{t("Belgilab, Cmd+C bosing")}</span>}
        </div>
        {/* select-all: bir bosishda butun qiymat belgilanadi, qo'lda ham nusxa olish oson */}
        <div className={mono ? "select-all font-mono text-[15px] font-semibold tracking-wide text-fg" : "select-all truncate text-sm text-fg"}>{value}</div>
      </div>
      <button
        type="button"
        onClick={async () => {
          const ok = await copyText(value);
          setState(ok ? "done" : "fail");
          setTimeout(() => setState("idle"), 2000);
        }}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-fg"
        aria-label={t("Nusxa olish")}
      >
        {state === "done" ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}
