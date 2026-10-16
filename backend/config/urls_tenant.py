"""Tashkilot manzillari: <slug>.BASE_DOMAIN/api/..."""
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.accounts import views as acc
from apps.audit.views import AuditLogList
from apps.exams import views as exams
from apps.organizations.views import OrgLogoView, SupportInfoView
from apps.school import views as school

router = DefaultRouter(trailing_slash=False)
router.register("users", acc.UserViewSet, basename="user")
router.register("classes", school.SchoolClassViewSet, basename="class")
router.register("students", school.StudentViewSet, basename="student")
router.register("certificates", school.CertificateViewSet, basename="certificate")
router.register("subjects", school.SubjectViewSet, basename="subject")
router.register("class-subjects", school.ClassSubjectViewSet, basename="class-subject")
router.register("rooms", school.RoomViewSet, basename="room")

auth_urls = [
    path("login", acc.LoginView.as_view()),
    path("refresh", acc.RefreshView.as_view()),
    path("logout", acc.LogoutView.as_view()),
    path("me", acc.MeView.as_view()),
    path("change-password", acc.ChangePasswordView.as_view()),
]

urlpatterns = [
    path("api/org-info", school.OrgInfoView.as_view()),
    path("api/support", SupportInfoView.as_view()),
    path("api/org-logo", OrgLogoView.as_view()),
    path("api/auth/", include(auth_urls)),
    path("api/dashboard", school.DashboardView.as_view()),
    path("api/my/assignments", school.MyAssignmentsView.as_view()),
    path("api/my/classes", school.MyClassesView.as_view()),
    path("api/my/classes/<int:pk>/students", school.MyClassStudentsView.as_view()),
    path("api/audit", AuditLogList.as_view()),
    path("api/exams", exams.ExamListView.as_view()),
    path("api/exams/<int:pk>", exams.ExamDetailView.as_view()),
    path("api/exams/<int:pk>/archive", exams.ExamArchiveView.as_view()),
    path("api/exams/<int:pk>/booklets", exams.ExamBookletsView.as_view()),
    path("api/exams/<int:pk>/print", exams.ExamPrintView.as_view()),
    path("api/exams/<int:pk>/seating", exams.ExamSeatingView.as_view()),
    path("api/exams/<int:pk>/keys", exams.ExamKeysView.as_view()),
    path("api/booklets/<str:number>/key", exams.BookletKeyView.as_view()),
    path("api/scanner-devices", exams.ScannerDevicesView.as_view()),
    path("api/scanner-devices/<int:pk>", exams.ScannerDeviceDetailView.as_view()),
    path("api/storage", exams.StorageView.as_view()),
    path("api/exams/<int:pk>/diploma", exams.ExamDiplomaView.as_view()),
    path("api/exams/<int:pk>/diploma/previews", exams.ExamDiplomaPreviewView.as_view()),
    path("api/exams/<int:pk>/diplomas.pptx", exams.ExamDiplomasPptxView.as_view()),
    path("api/exams/<int:pk>/archive.zip", exams.ExamArchiveView.as_view()),
    path("api/exams/<int:pk>/purge-images", exams.ExamPurgeImagesView.as_view()),
    path("api/scans", exams.ScanView.as_view()),
    path("api/exams/<int:pk>/results", exams.ExamResultsView.as_view()),
    path("api/exams/<int:pk>/results.xlsx", exams.ExamResultsXlsxView.as_view()),
    path("api/exams/<int:pk>/analytics", exams.ExamAnalyticsView.as_view()),
    path("api/exams/<int:pk>/result-sheets", exams.ExamResultSheetsView.as_view()),
    path("api/exams/<int:pk>/publish", exams.ExamPublishView.as_view()),
    path("api/public/results/<str:token>", exams.PublicResultView.as_view()),
    path("api/results/<int:pk>", exams.ResultDetailView.as_view()),
    path("api/results/<int:pk>/image", exams.ResultImageView.as_view()),
    path("api/my/tasks", exams.MyTasksView.as_view()),
    path("api/my/results", exams.MyResultsView.as_view()),
    path("api/my/tasks/<int:pk>/results", exams.MyTaskResultsView.as_view()),
    path("api/tasks/<int:pk>", exams.TaskDetailView.as_view()),
    path("api/tasks/<int:pk>/variants", exams.TaskVariantsView.as_view()),
    path("api/tasks/<int:pk>/assignments", exams.TaskAssignmentsView.as_view()),
    path("api/tasks/<int:pk>/finalize", exams.TaskFinalizeView.as_view()),
    path("api/tasks/<int:pk>/reopen", exams.TaskReopenView.as_view()),
    path("api/variants/<int:pk>", exams.VariantDetailView.as_view()),
    path("api/variants/<int:pk>/questions", exams.VariantQuestionsView.as_view()),
    path("api/variants/<int:pk>/reorder", exams.VariantReorderView.as_view()),
    path("api/variants/<int:pk>/import", exams.VariantImportPreviewView.as_view()),
    path("api/variants/<int:pk>/import/commit", exams.VariantImportCommitView.as_view()),
    path("api/questions/<int:pk>", exams.QuestionDetailView.as_view()),
    path("api/variants/<int:pk>/passages", exams.VariantPassagesView.as_view()),
    path("api/passages/<int:pk>", exams.PassageDetailView.as_view()),
    path("api/assets", exams.AssetUploadView.as_view()),
    path("api/assets/<uuid:pk>", exams.AssetFileView.as_view()),
    path("api/", include(router.urls)),
]
