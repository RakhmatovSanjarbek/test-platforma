"""Platforma egasi manzillari: BASE_DOMAIN/api/..."""
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.accounts import views as acc
from apps.audit.views import AuditLogList
from apps.organizations import views as org

router = DefaultRouter(trailing_slash=False)
router.register("organizations", org.OrganizationViewSet, basename="organization")
router.register("leads", org.LeadViewSet, basename="lead")

auth_urls = [
    path("login", acc.LoginView.as_view()),
    path("refresh", acc.RefreshView.as_view()),
    path("logout", acc.LogoutView.as_view()),
    path("me", acc.MeView.as_view()),
    path("change-password", acc.ChangePasswordView.as_view()),
]

urlpatterns = [
    path("api/public/organizations", org.PublicOrganizationList.as_view()),
    path("api/public/landing", org.PublicLandingView.as_view()),
    path("api/public/leads", org.LeadCreateView.as_view()),
    path("api/owner/landing", org.OwnerLandingView.as_view()),
    path("api/owner/lead-telegram", org.LeadTelegramView.as_view()),
    path("api/support", org.SupportInfoView.as_view()),
    path("api/owner/settings", org.PlatformSettingsView.as_view()),
    path("api/auth/", include(auth_urls)),
    path("api/owner/audit", AuditLogList.as_view()),
    path("api/owner/", include(router.urls)),
]
