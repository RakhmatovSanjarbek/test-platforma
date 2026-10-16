import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, onSessionLost, refreshSession, setAccessToken } from "./api";
import type { Me, Role } from "./types";

type Session = { access: string; user: Me };

type AuthState = {
  status: "loading" | "anon" | "auth";
  user: Me | null;
  login: (username: string, password: string) => Promise<Me>;
  logout: () => Promise<void>;
  applySession: (s: Session) => void;
  updateUser: (u: Me) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [user, setUser] = useState<Me | null>(null);

  const applySession = useCallback((s: Session) => {
    setAccessToken(s.access);
    setUser(s.user);
    setStatus("auth");
  }, []);

  const clear = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setStatus("anon");
  }, []);

  useEffect(() => {
    onSessionLost(clear);
    // Sahifa yangilanganda cookie orqali seansni tiklaymiz
    refreshSession().then((r) => (r ? applySession(r) : clear()));
  }, [applySession, clear]);

  const login = useCallback(
    async (username: string, password: string) => {
      const s = await api<Session>("/auth/login", { method: "POST", body: { username, password } });
      applySession(s);
      return s.user;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    clear();
  }, [clear]);

  const updateUser = useCallback((u: Me) => setUser(u), []);
  const value = useMemo(
    () => ({ status, user, login, logout, applySession, updateUser }),
    [status, user, login, logout, applySession, updateUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider yo'q");
  return ctx;
}

export function homePath(role: Role): string {
  switch (role) {
    case "owner":
      return "/tashkilotlar";
    case "teacher":
      return "/testlarim";
    default:
      return "/bosh";
  }
}

/** Sinf, o'quvchi va fanlarni faqat administrator o'zgartiradi; direktor faqat ko'radi. */
export function useCanEdit(): boolean {
  return useAuth().user?.role === "admin";
}
