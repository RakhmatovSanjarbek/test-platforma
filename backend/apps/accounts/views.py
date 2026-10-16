from django.conf import settings
from django.db import connection, transaction
from django.utils import timezone
from datetime import timedelta
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit.utils import audit

from .authentication import issue_refresh_token
from .models import User
from .permissions import MANAGEABLE_ROLES, VIEWABLE_ROLES, IsStaff
from .serializers import ChangePasswordSerializer, LoginSerializer, MeSerializer, ProfileUpdateSerializer, UserSerializer
from .utils import generate_username, set_one_time_password

INVALID_LOGIN = "Login yoki parol noto'g'ri."


def _set_refresh_cookie(response, refresh):
    response.set_cookie(
        settings.REFRESH_COOKIE_NAME,
        str(refresh),
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        httponly=True,
        secure=settings.REFRESH_COOKIE_SECURE,
        samesite="Strict",
        path="/api/auth/",
    )


def _clear_refresh_cookie(response):
    response.delete_cookie(settings.REFRESH_COOKIE_NAME, path="/api/auth/", samesite="Strict")


def _token_response(user, status_code=200):
    refresh = issue_refresh_token(user)
    body = {"access": str(refresh.access_token), "user": MeSerializer(user).data}
    response = Response(body, status=status_code)
    _set_refresh_cookie(response, refresh)
    return response


def _auth_error(detail, code, status_code=status.HTTP_401_UNAUTHORIZED):
    return Response({"code": code, "detail": detail}, status=status_code)


class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        s = LoginSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        username = s.validated_data["username"].strip().lower()
        password = s.validated_data["password"]

        with transaction.atomic():
            user = User.objects.select_for_update().filter(username=username).first()
            if user is None or not user.is_active:
                # Vaqt bo'yicha farqni kamaytirish uchun soxta tekshiruv
                User(username="x").check_password(password)
                return _auth_error(INVALID_LOGIN, "invalid_credentials")
            if user.is_locked:
                minutes = max(1, int((user.locked_until - timezone.now()).total_seconds() // 60) + 1)
                return _auth_error(
                    f"Ko'p marta xato kiritildi. {minutes} daqiqadan keyin urinib ko'ring.",
                    "account_locked", status.HTTP_423_LOCKED,
                )
            if not user.check_password(password):
                user.failed_attempts += 1
                if user.failed_attempts >= settings.LOGIN_MAX_ATTEMPTS:
                    user.failed_attempts = 0
                    user.locked_until = timezone.now() + timedelta(minutes=settings.LOGIN_LOCK_MINUTES)
                    user.save(update_fields=["failed_attempts", "locked_until"])
                    audit(request, "auth.locked", user, user=user)
                    return _auth_error(
                        f"Ko'p marta xato kiritildi. Akkaunt {settings.LOGIN_LOCK_MINUTES} daqiqaga bloklandi.",
                        "account_locked", status.HTTP_423_LOCKED,
                    )
                user.save(update_fields=["failed_attempts"])
                return _auth_error(INVALID_LOGIN, "invalid_credentials")
            if user.otp_expired:
                return _auth_error(
                    "Bir martalik parol muddati tugagan. Administratorga murojaat qiling.",
                    "otp_expired",
                )
            user.failed_attempts = 0
            user.locked_until = None
            user.last_login = timezone.now()
            user.save(update_fields=["failed_attempts", "locked_until", "last_login"])
        audit(request, "auth.login", user, user=user)
        return _token_response(user)


class RefreshView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        raw = request.COOKIES.get(settings.REFRESH_COOKIE_NAME) or request.data.get("refresh")
        if not raw:
            return _auth_error("Seans topilmadi. Qaytadan kiring.", "no_session")
        try:
            token = RefreshToken(raw)
        except TokenError:
            resp = _auth_error("Seans muddati tugagan. Qaytadan kiring.", "token_not_valid")
            _clear_refresh_cookie(resp)
            return resp
        user = User.objects.filter(pk=token.get("uid"), is_active=True).first()
        if (
            token.get("schema") != connection.schema_name
            or user is None
            or token.get("tv") != user.token_version
        ):
            resp = _auth_error("Seans yopilgan. Qaytadan kiring.", "session_revoked")
            _clear_refresh_cookie(resp)
            return resp
        return Response({"access": str(token.access_token), "user": MeSerializer(user).data})


class LogoutView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        resp = Response(status=status.HTTP_204_NO_CONTENT)
        _clear_refresh_cookie(resp)
        return resp


class MeView(APIView):
    allow_pending_password = True

    def get(self, request):
        return Response(MeSerializer(request.user).data)

    def patch(self, request):
        if request.user.must_change_password:
            raise PermissionDenied("Avval yangi parol o'rnating.")
        s = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        audit(request, "auth.profile_updated", request.user, fields=sorted(s.validated_data.keys()))
        return Response(MeSerializer(request.user).data)


class ChangePasswordView(APIView):
    allow_pending_password = True

    def post(self, request):
        s = ChangePasswordSerializer(data=request.data, context={"request": request})
        s.is_valid(raise_exception=True)
        user = request.user
        old_username = user.username
        user.set_password(s.validated_data["new_password"])
        if s.validated_data["new_username"]:
            user.username = s.validated_data["new_username"]
        user.must_change_password = False
        user.otp_expires_at = None
        user.revoke_sessions()
        user.save()
        audit(request, "auth.password_changed", user,
              username_changed=old_username != user.username)
        return _token_response(user)


class UserViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                  mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Direktor administratorlarni, administrator o'qituvchilarni boshqaradi."""

    serializer_class = UserSerializer
    permission_classes = [IsStaff]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        from django.db.models import Prefetch
        from apps.school.models import ClassSubject

        roles = VIEWABLE_ROLES.get(self.request.user.role, set())
        qs = User.objects.filter(role__in=roles).select_related("created_by").prefetch_related(
            Prefetch(
                "class_subjects",
                queryset=ClassSubject.objects.filter(school_class__is_archived=False)
                .select_related("school_class", "subject")
                .order_by("school_class__grade", "school_class__letter"),
                to_attr="active_links",
            )
        )
        role = self.request.query_params.get("role")
        if role:
            qs = qs.filter(role=role)
        q = self.request.query_params.get("q")
        if q:
            from django.db.models import Q
            qs = qs.filter(Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(username__icontains=q))
        return qs

    def _check_manageable(self, role):
        if role not in MANAGEABLE_ROLES.get(self.request.user.role, set()):
            raise PermissionDenied("Bu foydalanuvchini boshqarish huquqingiz yo'q.")

    def get_object(self):
        obj = super().get_object()
        if self.action not in ("retrieve",):
            self._check_manageable(obj.role)
        return obj

    def create(self, request, *args, **kwargs):
        role = request.data.get("role")
        self._check_manageable(role)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if role == User.Role.ADMIN:
            limit = request.tenant.max_admins
            if User.objects.filter(role=User.Role.ADMIN, is_active=True).count() >= limit:
                raise ValidationError({"role": [f"Litsenziya chegarasi: ko'pi bilan {limit} ta administrator."]})
        d = serializer.validated_data
        with transaction.atomic():
            user = User(
                username=generate_username(
                    d["first_name"], d["last_name"],
                    lambda u: User.objects.filter(username=u).exists(),
                ),
                first_name=d["first_name"], last_name=d["last_name"],
                middle_name=d.get("middle_name", ""), phone=d.get("phone", ""),
                role=role, created_by=request.user,
            )
            otp = set_one_time_password(user)
            user.save()
        audit(request, "user.created", user, role=role)
        data = UserSerializer(user).data
        data["one_time_password"] = otp
        return Response(data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        user = serializer.save()
        audit(self.request, "user.updated", user)

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        user = self.get_object()
        otp = set_one_time_password(user)
        user.save()
        audit(request, "user.password_reset", user)
        data = UserSerializer(user).data
        data["one_time_password"] = otp
        return Response(data)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        user = self.get_object()
        user.is_active = False
        user.revoke_sessions()
        user.save(update_fields=["is_active", "token_version"])
        audit(request, "user.deactivated", user)
        return Response(UserSerializer(user).data)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        user = self.get_object()
        if user.role == User.Role.ADMIN:
            limit = request.tenant.max_admins
            if User.objects.filter(role=User.Role.ADMIN, is_active=True).count() >= limit:
                raise ValidationError({"role": [f"Litsenziya chegarasi: ko'pi bilan {limit} ta administrator."]})
        user.is_active = True
        user.save(update_fields=["is_active"])
        audit(request, "user.activated", user)
        return Response(UserSerializer(user).data)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        user = self.get_object()
        user.locked_until = None
        user.failed_attempts = 0
        user.save(update_fields=["locked_until", "failed_attempts"])
        audit(request, "user.unlocked", user)
        return Response(UserSerializer(user).data)
