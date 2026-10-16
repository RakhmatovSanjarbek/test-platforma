import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Outlet, RouterProvider, createBrowserRouter } from "react-router";
import { Spinner } from "./components/ui";
import { ToastProvider } from "./components/ui/toast";
import { BrandTheme } from "./components/Brand";
import { I18nProvider } from "./i18n";
import { AppShell } from "./layouts/AppShell";
import { isOwnerHost } from "./lib/api";
import { AuthProvider, homePath, useAuth } from "./lib/auth";
import type { Role } from "./lib/types";
import { AuditPage } from "./pages/AuditPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ChangePasswordPage } from "./pages/auth/ChangePasswordPage";
import { LoginPage } from "./pages/auth/LoginPage";
import { OrganizationsPage } from "./pages/owner/OrganizationsPage";
import { SettingsPage } from "./pages/owner/SettingsPage";
import { ClassDetailPage } from "./pages/school/ClassDetailPage";
import { ClassesPage } from "./pages/school/ClassesPage";
import { DashboardPage } from "./pages/school/DashboardPage";
import { ExamDetailPage } from "./pages/school/ExamDetailPage";
import { ExamsPage } from "./pages/school/ExamsPage";
import { SubjectsPage } from "./pages/school/SubjectsPage";
import { RoomsPage } from "./pages/school/RoomsPage";
import { UsersPage } from "./pages/school/UsersPage";
import { MyClassDetailPage, MyClassesPage } from "./pages/teacher/MyClassesPage";
import { MyResultsPage, MyTaskResultsPage } from "./pages/teacher/MyResultsPage";
import { MyTestsPage } from "./pages/teacher/MyTestsPage";
import { TaskPage } from "./pages/teacher/TaskPage";
import { PrintPage } from "./pages/print/PrintPage";
import { PublicResultPage } from "./pages/print/PublicResultPage";
import { ExamResultsPage } from "./pages/school/ExamResultsPage";
import { CertificatesPage } from "./pages/school/CertificatesPage";
import { StoragePage } from "./pages/school/StoragePage";
import { ScannerPage } from "./pages/school/ScannerPage";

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
  return <Navigate to={user ? homePath(user.role) : "/kirish"} replace />;
}

const ownerRoutes = [
  { path: "/tashkilotlar", element: <OrganizationsPage /> },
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
