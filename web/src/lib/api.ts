// Server bilan ishlash: access token xotirada, refresh token httpOnly cookie da.

export const BASE_DOMAIN: string = import.meta.env.VITE_BASE_DOMAIN ?? "localhost";

/** Egasi paneli va BLOK TEST sayti manzili (alohida berilmasa — asosiy domen). Tashkilotlar subdomenlarda. */
export const OWNER_HOST: string = import.meta.env.VITE_OWNER_HOST || BASE_DOMAIN;
export const isOwnerHost = () => window.location.hostname === OWNER_HOST;

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string[]>;
  /** Xato bilan kelgan qo'shimcha ma'lumot (masalan, takroriy skanerlashda mavjud natija id si) */
  data?: Record<string, unknown>;
  constructor(status: number, code: string, detail: string, fields?: Record<string, string[]>, data?: Record<string, unknown>) {
    super(detail);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.data = data;
  }
  /** Maydon xatosi bo'lsa — birinchisi, aks holda umumiy xabar */
  fieldError(name: string): string | undefined {
    const v = this.fields?.[name];
    return Array.isArray(v) ? v[0] : undefined;
  }
}

let accessToken: string | null = null;
let sessionLostHandler: (() => void) | null = null;
let refreshing: Promise<RefreshResult | null> | null = null;

export type RefreshResult = { access: string; user: import("./types").Me };

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function onSessionLost(fn: () => void) {
  sessionLostHandler = fn;
}

export function refreshSession(): Promise<RefreshResult | null> {
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", { method: "POST", credentials: "same-origin" })
      .then(async (r) => {
        if (!r.ok) return null;
        const data = (await r.json()) as RefreshResult;
        accessToken = data.access;
        return data;
      })
      .catch(() => null)
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  form?: FormData;
  raw?: boolean;
  headers?: Record<string, string>;
};

async function toError(res: Response): Promise<ApiError> {
  const data = await res.json().catch(() => null);
  if (!data) return new ApiError(res.status, "network", "Server bilan aloqa yo'q. Keyinroq urinib ko'ring.");
  return new ApiError(res.status, data.code ?? "error", data.detail ?? "Xatolik yuz berdi.", data.fields, data);
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const { method = "GET", body, form, raw } = opts;
  const doFetch = () => {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (body !== undefined && !form) headers["Content-Type"] = "application/json";
    return fetch(`/api${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  };

  let res: Response;
  try {
    res = await doFetch();
    if (res.status === 401 && !path.startsWith("/auth/login")) {
      const refreshed = await refreshSession();
      if (refreshed) res = await doFetch();
      else sessionLostHandler?.();
    }
  } catch {
    throw new ApiError(0, "network", "Server bilan aloqa yo'q. Internetni tekshiring.");
  }

  if (!res.ok) throw await toError(res);
  if (raw) return res as unknown as T;
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Faylni yuklab olish (masalan, Excel shablon) */
export async function download(path: string, filename: string) {
  const res = await api<Response>(path, { raw: true });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Skaner qurilmasi kaliti: shu brauzerda bir marta yaratiladi va saqlanadi (tashkilot qurilmalar chegarasi uchun). */
export function scannerDeviceKey(): string {
  const k = "scanner-device-key";
  try {
    let v = localStorage.getItem(k);
    if (!v) {
      v = `dev-${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)}`;
      localStorage.setItem(k, v);
    }
    return v;
  } catch {
    return "dev-nostorage-" + navigator.userAgent.length.toString(36).padStart(8, "0");
  }
}
