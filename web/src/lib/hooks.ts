import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { api, isOwnerHost } from "./api";
import type { OrgInfo, SupportInfo } from "./types";

export function useOrgInfo() {
  return useQuery({
    queryKey: ["org-info"],
    queryFn: () => api<OrgInfo>("/org-info"),
    enabled: !isOwnerHost(),
    staleTime: 5 * 60_000,
  });
}

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  const toggle = useCallback(() => {
    setDark((d) => {
      const next = !d;
      try {
        localStorage.setItem("tp-theme", next ? "dark" : "light");
      } catch {
        /* xotira yopiq bo'lsa ham ishlayveradi */
      }
      return next;
    });
  }, []);
  return { dark, toggle };
}

/** Qidiruv maydoni uchun kechiktirilgan qiymat */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Platforma egasi bilan bog'lanish ma'lumotlari (har ikki tomonda ham ochiq) */
export function useSupport() {
  return useQuery({
    queryKey: ["support"],
    queryFn: () => api<SupportInfo>("/support"),
    staleTime: 10 * 60_000,
  });
}
