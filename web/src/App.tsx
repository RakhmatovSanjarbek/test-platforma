import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, type ComponentType } from "react";
import { Navigate, Outlet, RouterProvider, createBrowserRouter } from "react-router";
import { Spinner } from "./components/ui";
import { ToastProvider } from "./components/ui/toast";
import { BrandTheme } from "./components/Brand";
import { I18nProvider } from "./i18n";
import { AppShell } from "./layouts/AppShell";
import { isOwnerHost } from "./lib/api";
import { AuthProvider, homePath, useAuth } from "./lib/auth";
import type { Role } from "./lib/types";
import { ChangePasswordPage } from "./pages/auth/ChangePasswordPage";
import { LoginPage } from "./pages/auth/LoginPage";

/** Sahifalar kerak bo'lganda yuklanadi — birinchi ochilish tezroq (har bir bo'lim alohida fayl). */
type PageProps = Record<string, unknown>;
function lazyPage(load: () => Promise<Record<string, unknown>>, name: string) {
  const C = lazy(() => load().then((m) => ({ default: m[name] as ComponentType<PageProps> })));
  return function Page(props: PageProps) {
    return (
      <Suspense
        fallback={
          <div className="flex h-full min-h-60 items-center justify-center">
            <Spinner />
          </div>
        }
      >
        <C {...props} />
      </Suspense>
    );
  };
}

const AuditPage = lazyPage(() => import("./pages/AuditPage"), "AuditPage");
const ProfilePage = lazyPage(() => import("./pages/ProfilePage"), "ProfilePage");
const OrganizationsPage = lazyPage(() => import("./pages/owner/OrganizationsPage"), "OrganizationsPage");
const SettingsPage = lazyPage(() => import("./pages/owner/SettingsPage"), "SettingsPage");
const LandingEditorPage = lazyPage(() => import("./pages/owner/LandingEditorPage"), "LandingEditorPage");
const LeadsPage = lazyPage(() => import("./pages/owner/LeadsPage"), "LeadsPage");
const LandingPage = lazyPage(() => import("./pages/landing/LandingPage"), "LandingPage");
const ClassDetailPage = lazyPage(() => import("./pages/school/ClassDetailPage"), "ClassDetailPage");
const ClassesPage = lazyPage(() => import("./pages/school/ClassesPage"), "ClassesPage");
const DashboardPage = lazyPage(() => import("./pages/school/DashboardPage"), "DashboardPage");
const ExamDetailPage = lazyPage(() => import("./pages/school/ExamDetailPage"), "ExamDetailPage");
const ExamsPage = lazyPage(() => import("./pages/school/ExamsPage"), "ExamsPage");
const SubjectsPage = lazyPage(() => import("./pages/school/SubjectsPage"), "SubjectsPage");
const RoomsPage = lazyPage(() => import("./pages/school/RoomsPage"), "RoomsPage");
const UsersPage = lazyPage(() => import("./pages/school/UsersPage"), "UsersPage");
const MyClassDetailPage = lazyPage(() => import("./pages/teacher/MyClassesPage"), "MyClassDetailPage");
const MyClassesPage = lazyPage(() => import("./pages/teacher/MyClassesPage"), "MyClassesPage");
const MyResultsPage = lazyPage(() => import("./pages/teacher/MyResultsPage"), "MyResultsPage");
const MyTaskResultsPage = lazyPage(() => import("./pages/teacher/MyResultsPage"), "MyTaskResultsPage");
const MyTestsPage = lazyPage(() => import("./pages/teacher/MyTestsPage"), "MyTestsPage");
const TaskPage = lazyPage(() => import("./pages/teacher/TaskPage"), "TaskPage");
const PrintPage = lazyPage(() => import("./pages/print/PrintPage"), "PrintPage");
const PublicResultPage = lazyPage(() => import("./pages/print/PublicResultPage"), "PublicResultPage");
const ExamResultsPage = lazyPage(() => import("./pages/school/ExamResultsPage"), "ExamResultsPage");
const CertificatesPage = lazyPage(() => import("./pages/school/CertificatesPage"), "CertificatesPage");
const StoragePage = lazyPage(() => import("./pages/school/StoragePage"), "StoragePage");
const ScannerPage = lazyPage(() => import("./pages/school/ScannerPage"), "ScannerPage");

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/** Kirmagan foydalanuvchini kirish sahifasiga, parol almashtirmaganni /parol ga yuboradi,
 *  ruxsati yo'q bo'limdan o'z bosh sahifasiga qaytaradi. */
function RequireAuth({ roles }: { roles?: Role[] }) {
  const { status, user } = useAuth();
  if (status === "loading")
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  if (status === "anon" || !user) return <Navigate to="/kirish" replace />;
  if (user.must_change_password) return <Navigate to="/parol" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homePath(user.role)} replace />;
  return <Outlet />;
}

function Home() {
  const { status, user } = useAuth();
  if (status === "loading") return null;
  // Asosiy domenda kirmagan foydalanuvchi BLOK TEST saytiga qaytadi
  return <Navigate to={user ? homePath(user.role) : isOwnerHost() ? "/" : "/kirish"} replace />;
}

const ownerRoutes = [
  { path: "/tashkilotlar", element: <OrganizationsPage /> },
  { path: "/arizalar", element: <LeadsPage /> },
  { path: "/sayt", element: <LandingEditorPage /> },
  { path: "/jurnal", element: <AuditPage /> },
  { path: "/sozlamalar", element: <SettingsPage /> },
  { path: "/profil", element: <ProfilePage /> },
];

const schoolRoutes = [
  {
    element: <RequireAuth roles={["director", "admin"]} />,
    children: [
      { path: "/bosh", element: <DashboardPage /> },
      { path: "/oqituvchilar", element: <UsersPage kind="teacher" /> },
      { path: "/sinflar", element: <ClassesPage /> },
      { path: "/sinflar/:id", element: <ClassDetailPage /> },
      { path: "/fanlar", element: <SubjectsPage /> },
      { path: "/xonalar", element: <RoomsPage /> },
      { path: "/imtihonlar", element: <ExamsPage /> },
      { path: "/imtihonlar/:id", element: <ExamDetailPage /> },
      { path: "/imtihonlar/:id/natijalar", element: <ExamResultsPage /> },
      { path: "/sertifikatlar", element: <CertificatesPage /> },
      { path: "/xotira", element: <StoragePage /> },
    ],
  },
  {
    element: <RequireAuth roles={["director"]} />,
    children: [
      { path: "/administratorlar", element: <UsersPage kind="admin" /> },
      { path: "/jurnal", element: <AuditPage /> },
    ],
  },
  {
    element: <RequireAuth roles={["teacher"]} />,
    children: [
      { path: "/testlarim", element: <MyTestsPage /> },
      { path: "/testlarim/:id", element: <TaskPage /> },
      { path: "/sinflarim", element: <MyClassesPage /> },
      { path: "/sinflarim/:id", element: <MyClassDetailPage /> },
      { path: "/natijalarim", element: <MyResultsPage /> },
      { path: "/natijalarim/:id", element: <MyTaskResultsPage /> },
    ],
  },
  { path: "/profil", element: <ProfilePage /> },
];

const router = createBrowserRouter([
  // Asosiy domen bosh sahifasi — BLOK TEST sayti (kirishsiz)
  ...(isOwnerHost() ? [{ path: "/", element: <LandingPage /> }] : []),
  { path: "/kirish", element: <LoginPage /> },
  // Telegram botdagi havola — kirishsiz ochiladi
  ...(isOwnerHost() ? [] : [{ path: "/natija/:token", element: <PublicResultPage /> }]),
  // Chop etish sahifasi — menyusiz, toza varaqlar
  ...(isOwnerHost()
    ? []
    : [
        { element: <RequireAuth roles={["director", "admin"]} />, children: [{ path: "/chop/:examId/:classId/:kind", element: <PrintPage /> }] },
        // Telefonda ochiladigan skaner — to'liq ekran, menyusiz
        { element: <RequireAuth roles={["admin"]} />, children: [{ path: "/skaner", element: <ScannerPage /> }] },
      ]),
  { path: "/parol", element: <ChangePasswordPage /> },
  {
    element: <RequireAuth />,
    children: [{ element: <AppShell />, children: isOwnerHost() ? ownerRoutes : schoolRoutes }],
  },
  { path: "*", element: <Home /> },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        {(lang) => (
          <ToastProvider>
            {!isOwnerHost() && <BrandTheme />}
            <AuthProvider>
              {/* Til almashganda sahifalar yangi tilda qayta chiziladi */}
              <RouterProvider key={lang} router={router} />
            </AuthProvider>
          </ToastProvider>
        )}
      </I18nProvider>
    </QueryClientProvider>
  );
}
