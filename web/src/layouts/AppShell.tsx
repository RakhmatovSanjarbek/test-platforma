import clsx from "clsx";
import {
  Award, BookOpen, Globe, Inbox, ClipboardCheck, HardDrive, DoorOpen, Building2, GraduationCap, History, LayoutDashboard, LifeBuoy, LogOut, Menu, Moon, ScanLine, School, Settings2, Trophy, Sun, UserCog, UserRound, Users, X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { LangSwitcher } from "../components/LangSwitcher";
import { SupportCard } from "../components/SupportCard";
import { Dialog } from "../components/ui/dialog";
import { Avatar } from "../components/ui";
import { t } from "../i18n";
import { useAuth } from "../lib/auth";
import { useOrgInfo, useTheme } from "../lib/hooks";
import { OrgMark } from "../components/Brand";
import type { Role } from "../lib/types";

type NavItem = { to: string; label: string; icon: ReactNode };

// Har bir rol faqat o'zi ishlata oladigan bo'limlarni ko'radi
function navFor(role: Role): NavItem[] {
  switch (role) {
    case "owner":
      return [
        { to: "/tashkilotlar", label: t("Tashkilotlar"), icon: <Building2 /> },
        { to: "/arizalar", label: t("Arizalar"), icon: <Inbox /> },
        { to: "/sayt", label: t("Sayt"), icon: <Globe /> },
        { to: "/jurnal", label: t("Harakatlar jurnali"), icon: <History /> },
        { to: "/sozlamalar", label: t("Sozlamalar"), icon: <Settings2 /> },
      ];
    case "director":
      return [
        { to: "/bosh", label: t("Bosh sahifa"), icon: <LayoutDashboard /> },
        { to: "/administratorlar", label: t("Administratorlar"), icon: <UserCog /> },
        { to: "/oqituvchilar", label: t("O'qituvchilar"), icon: <Users /> },
        { to: "/sinflar", label: t("Sinflar va o'quvchilar"), icon: <GraduationCap /> },
        { to: "/fanlar", label: t("Fanlar"), icon: <BookOpen /> },
        { to: "/xonalar", label: t("Xonalar"), icon: <DoorOpen /> },
        { to: "/imtihonlar", label: t("Imtihonlar"), icon: <ClipboardCheck /> },
        { to: "/sertifikatlar", label: t("Sertifikatlar"), icon: <Award /> },
        { to: "/xotira", label: t("Xotira va qurilmalar"), icon: <HardDrive /> },
        { to: "/jurnal", label: t("Harakatlar jurnali"), icon: <History /> },
      ];
    case "admin":
      return [
        { to: "/bosh", label: t("Bosh sahifa"), icon: <LayoutDashboard /> },
        { to: "/oqituvchilar", label: t("O'qituvchilar"), icon: <Users /> },
        { to: "/sinflar", label: t("Sinflar va o'quvchilar"), icon: <GraduationCap /> },
        { to: "/fanlar", label: t("Fanlar"), icon: <BookOpen /> },
        { to: "/xonalar", label: t("Xonalar"), icon: <DoorOpen /> },
        { to: "/imtihonlar", label: t("Imtihonlar"), icon: <ClipboardCheck /> },
        { to: "/sertifikatlar", label: t("Sertifikatlar"), icon: <Award /> },
        { to: "/xotira", label: t("Xotira va qurilmalar"), icon: <HardDrive /> },
        { to: "/skaner", label: t("Skaner"), icon: <ScanLine /> },
      ];
    case "teacher":
      return [
        { to: "/testlarim", label: t("Bosh sahifa"), icon: <LayoutDashboard /> },
        { to: "/sinflarim", label: t("Mening sinflarim"), icon: <School /> },
        { to: "/natijalarim", label: t("Natijalar"), icon: <Trophy /> },
      ];
  }
}

const ROLE_LABEL: Record<Role, string> = {
  owner: "Platforma egasi",
  director: "Direktor",
  admin: "Administrator",
  teacher: "O'qituvchi",
};

export function AppShell() {
  const { user, logout } = useAuth();
  const org = useOrgInfo();
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  if (!user) return null;
  const title = user.role === "owner" ? t("Platforma boshqaruvi") : org.data?.name ?? "…";
  const items = [...navFor(user.role), { to: "/profil", label: t("Profil"), icon: <UserRound /> }];

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-[72px] items-center gap-3 px-5">
        <OrgMark size={40} />
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-fg">{title}</div>
          <div className="text-xs font-semibold tracking-wide text-muted">BLOK TEST</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-3">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            className={({ isActive }) =>
              clsx(
                "group flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition [&>svg]:size-[18px]",
                isActive
                  ? "bg-gradient-to-r from-accent to-accent/85 font-medium text-accent-fg shadow-md shadow-accent/20"
                  : "text-muted hover:bg-subtle hover:text-fg",
              )
            }
          >
            {it.icon}
            {it.label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-3 border-t border-line p-3">
        {user.role !== "owner" && (
          <button
            onClick={() => setHelp(true)}
            className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted transition hover:bg-subtle hover:text-fg"
          >
            <LifeBuoy className="size-[18px]" />
            {t("Yordam va aloqa")}
          </button>
        )}
        <div className="flex items-center justify-between gap-2 px-1">
          <LangSwitcher compact />
          <button
            onClick={toggle}
            className="flex size-9 items-center justify-center rounded-xl border border-line text-muted hover:bg-subtle hover:text-fg"
            aria-label={t("Mavzuni almashtirish")}
            title={dark ? t("Yorug' rejim") : t("Qorong'i rejim")}
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
        <div className="flex items-center gap-3 rounded-xl bg-subtle/70 px-3 py-2.5">
          <Avatar name={`${user.first_name} ${user.last_name}`} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-fg">
              {user.first_name} {user.last_name}
            </div>
            <div className="text-xs text-muted">{t(ROLE_LABEL[user.role])}</div>
          </div>
          <button onClick={logout} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-danger" aria-label={t("Chiqish")} title={t("Chiqish")}>
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-full">
      <aside className="fixed inset-y-0 left-0 hidden w-[264px] border-r border-line bg-surface lg:block">{sidebar}</aside>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="rounded-lg p-1.5 text-muted hover:bg-subtle" aria-label={t("Menyu")}>
          <Menu className="size-5" />
        </button>
        <span className="truncate text-sm font-semibold">{title}</span>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[284px] bg-surface shadow-xl">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-5 rounded-lg p-1.5 text-muted hover:bg-subtle" aria-label={t("Yopish")}>
              <X className="size-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      )}

      <Dialog open={help} onClose={() => setHelp(false)} title={t("Yordam va aloqa")} description={t("Savol, taklif yoki litsenziya bo'yicha platforma jamoasi bilan bog'laning")} size="sm">
        <SupportCard />
      </Dialog>

      <main className="lg:pl-[264px]">
        <LicenseBanner />
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function LicenseBanner() {
  const org = useOrgInfo();
  const state = org.data?.license_state;
  if (!state || state === "active") return null;
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line bg-warn-soft px-8 py-2.5 text-[13px] text-warn">
      <span>{t("Litsenziya holati: {state}. Platforma egasiga murojaat qiling.", { state: t(org.data?.license_state_label ?? "") })}</span>
      <SupportCard compact />
    </div>
  );
}
