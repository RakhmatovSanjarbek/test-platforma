from django.db import transaction
from django_tenants.utils import schema_context
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsOwner
from apps.accounts.utils import generate_username, set_one_time_password
from apps.audit.utils import audit

from .models import Domain, Organization, PlatformSettings
from .serializers import (
    OrganizationCreateSerializer, OrganizationSerializer, PlatformSettingsSerializer, build_domain, schema_for,
)


def org_stats(org):
    """Tashkilot sxemasidan foydalanish statistikasi (faqat sonlar, mazmun emas)."""
    from apps.school.models import SchoolClass, Student

    with schema_context(org.schema_name):
        return {
            "students": Student.objects.filter(is_archived=False).count(),
            "classes": SchoolClass.objects.filter(is_archived=False).count(),
            "teachers": User.objects.filter(role=User.Role.TEACHER, is_active=True).count(),
            "admins": User.objects.filter(role=User.Role.ADMIN, is_active=True).count(),
            "last_login": User.objects.exclude(last_login=None).order_by("-last_login")
            .values_list("last_login", flat=True).first(),
            **_storage_stats(),
        }


def _storage_stats() -> dict:
    """Xotira va skaner qurilmalari (joriy sxemada)."""
    from django.db.models import Sum

    from apps.exams.models import Asset, Result, ScannerDevice
    from apps.exams.storage import db_bytes

    scans = Result.objects.aggregate(s=Sum("image_bytes"))["s"] or 0
    return {"storage_bytes": scans + Asset.used_bytes() + db_bytes(), "devices": ScannerDevice.objects.count()}


def director_info(org):
    with schema_context(org.schema_name):
        d = User.objects.filter(role=User.Role.DIRECTOR).order_by("id").first()
        if d is None:
            return None
        return {"id": d.id, "username": d.username, "full_name": d.full_name,
                "is_active": d.is_active, "must_change_password": d.must_change_password,
                "is_locked": d.is_locked}


class OrganizationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                          mixins.UpdateModelMixin, viewsets.GenericViewSet):
    """Platforma egasi: tashkilotlar va litsenziyalar."""

    permission_classes = [IsOwner]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return Organization.objects.exclude(schema_name="public").prefetch_related("domains")

    def get_serializer_class(self):
        return OrganizationCreateSerializer if self.action == "create" else OrganizationSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        if self.action in ("list", "retrieve"):
            qs = self.get_queryset()
            if self.action == "retrieve":
                qs = qs.filter(pk=self.kwargs.get("pk"))
            ctx["stats"] = {o.pk: org_stats(o) for o in qs}
        return ctx

    def retrieve(self, request, *args, **kwargs):
        resp = super().retrieve(request, *args, **kwargs)
        resp.data["director"] = director_info(self.get_object())
        return resp

    def create(self, request, *args, **kwargs):
        s = self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = dict(s.validated_data)
        director = {
            "first_name": d.pop("director_first_name").strip(),
            "last_name": d.pop("director_last_name").strip(),
            "middle_name": d.pop("director_middle_name", "").strip(),
        }
        slug = d["slug"]
        if Organization.objects.filter(slug=slug).exists() or Domain.objects.filter(domain=build_domain(slug)).exists():
            raise ValidationError({"slug": ["Bu manzil band."]})
        with transaction.atomic():
            org = Organization(schema_name=schema_for(slug), **d)
            org.save()  # sxema yaratiladi va migratsiyalar bajariladi
            Domain.objects.create(domain=build_domain(slug), tenant=org, is_primary=True)
        with schema_context(org.schema_name):
            user = User(
                username=generate_username(director["first_name"], director["last_name"],
                                           lambda u: User.objects.filter(username=u).exists()),
                role=User.Role.DIRECTOR, **director,
            )
            otp = set_one_time_password(user)
            user.save()
        audit(request, "org.created", org, slug=slug)
        data = OrganizationSerializer(org, context={"stats": {org.pk: org_stats(org)}}).data
        data["director"] = director_info(org)
        data["director_one_time_password"] = otp
        return Response(data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        org = serializer.save()
        audit(self.request, "org.updated", org, fields=sorted(serializer.validated_data.keys()))

    @action(detail=True, methods=["post"])
    def block(self, request, pk=None):
        org = self.get_object()
        org.is_active = False
        org.save(update_fields=["is_active"])
        audit(request, "org.blocked", org)
        return Response(OrganizationSerializer(org).data)

    @action(detail=True, methods=["post"])
    def unblock(self, request, pk=None):
        org = self.get_object()
        org.is_active = True
        org.save(update_fields=["is_active"])
        audit(request, "org.unblocked", org)
        return Response(OrganizationSerializer(org).data)

    @action(detail=True, methods=["get", "post", "delete"], url_path="logo",
            parser_classes=[MultiPartParser, JSONParser])
    def logo(self, request, pk=None):
        """Tashkilot logotipi: GET — ko'rish, POST — yuklash (PNG/JPG/WEBP, 1 MB gacha), DELETE — o'chirish."""
        org = self.get_object()
        if request.method == "GET":
            return logo_response(org)
        if request.method == "DELETE":
            org.logo.delete(save=False)
            org.logo = ""
            org.logo_version += 1
            org.save(update_fields=["logo", "logo_version"])
            audit(request, "organization.logo_removed", org)
            return Response(OrganizationSerializer(org).data)
        f = request.FILES.get("file")
        if not f:
            raise ValidationError({"file": "Logotip faylini tanlang."})
        if f.size > 1024 * 1024:
            raise ValidationError({"file": "Logotip hajmi 1 MB dan oshmasin."})
        from apps.exams.views import sniff_image

        head = f.read(16)
        f.seek(0)
        kind = sniff_image(head)
        if not kind or kind[0] == "gif":
            raise ValidationError({"file": "Logotip PNG, JPG yoki WEBP bo'lishi kerak."})
        if org.logo:
            org.logo.delete(save=False)
        org.logo_version += 1
        org.logo.save(f"logo.{kind[0]}", f, save=False)
        org.save(update_fields=["logo", "logo_version"])
        audit(request, "organization.logo_uploaded", org)
        return Response(OrganizationSerializer(org).data)

    @action(detail=True, methods=["post"], url_path="reset-director-password")
    def reset_director_password(self, request, pk=None):
        org = self.get_object()
        with schema_context(org.schema_name):
            user = User.objects.filter(role=User.Role.DIRECTOR).order_by("id").first()
            if user is None:
                raise ValidationError("Direktor topilmadi.")
            user.is_active = True
            otp = set_one_time_password(user)
            user.save()
        audit(request, "org.director_password_reset", org)
        return Response({"director": director_info(org), "one_time_password": otp})


class PublicOrganizationList(APIView):
    """Mobil ilova va bot uchun: faol tashkilotlar ro'yxati."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        orgs = [o for o in Organization.objects.exclude(schema_name="public").prefetch_related("domains")
                if o.license_state() in (Organization.LicenseState.ACTIVE, Organization.LicenseState.GRACE)]
        return Response([{"slug": o.slug, "name": o.name, "domain": o.primary_domain} for o in orgs])


class PlatformSettingsView(APIView):
    """Egasi: yordam kontaktlarini ko'rish va o'zgartirish."""

    permission_classes = [IsOwner]

    def get(self, request):
        return Response(PlatformSettingsSerializer(PlatformSettings.load()).data)

    def patch(self, request):
        obj = PlatformSettings.load()
        s = PlatformSettingsSerializer(obj, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        audit(request, "settings.updated", None, fields=sorted(s.validated_data.keys()))
        return Response(s.data)


class SupportInfoView(APIView):
    """Tashkilotlar uchun ochiq: platforma egasi bilan bog'lanish ma'lumotlari."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        from django_tenants.utils import schema_context

        with schema_context("public"):
            return Response(PlatformSettings.load().as_public_dict())


LOGO_TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}


def logo_response(org):
    from django.http import FileResponse, Http404

    if not org.logo:
        raise Http404
    ext = org.logo.name.rsplit(".", 1)[-1].lower()
    resp = FileResponse(org.logo.open("rb"), content_type=LOGO_TYPES.get(ext, "application/octet-stream"))
    resp["Cache-Control"] = "public, max-age=604800"
    resp["X-Content-Type-Options"] = "nosniff"
    return resp


class OrgLogoView(APIView):
    """Tashkilot logotipi (ochiq: kirish sahifasi, titul va kitobchalar uchun)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return logo_response(request.tenant)
