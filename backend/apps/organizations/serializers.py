import re

from django.conf import settings
from rest_framework import serializers

from .models import Lead, Organization, PlatformSettings

RESERVED_SLUGS = {"www", "admin", "api", "public", "static", "media", "mail", "app", "bot", "owner", "bloktest", "portfolio"}
SLUG_RE = re.compile(r"^[a-z][a-z0-9-]{2,29}$")
PHONE_RE = re.compile(r"^\+?[0-9 ()-]{7,20}$")
TG_RE = re.compile(r"^@?[A-Za-z][A-Za-z0-9_]{4,31}$")


def validate_phone(v):
    v = (v or "").strip()
    if v and not PHONE_RE.match(v):
        raise serializers.ValidationError("Telefon raqami noto'g'ri. Masalan: +998 90 123 45 67")
    return v


class PlatformSettingsSerializer(serializers.ModelSerializer):
    # Token faqat yoziladi (qaytarilmaydi); saqlashda Telegram orqali tekshiriladi
    bot_token = serializers.CharField(write_only=True, required=False, allow_blank=True)
    bot_configured = serializers.SerializerMethodField()

    class Meta:
        model = PlatformSettings
        fields = ["support_email", "support_phone", "support_telegram", "bot_token", "bot_username", "bot_configured",
                  "lead_telegram_linked", "updated_at"]
        read_only_fields = ["updated_at", "bot_username"]

    lead_telegram_linked = serializers.SerializerMethodField()

    def get_bot_configured(self, obj):
        return bool(obj.bot_token)

    def get_lead_telegram_linked(self, obj):
        return obj.lead_chat_id is not None

    def validate_bot_token(self, v):
        v = (v or "").strip()
        if not v:
            self._bot_username = ""
            return ""
        from apps.bot.telegram import Telegram, TelegramError

        try:
            me = Telegram(v, timeout=10).call("getMe")
        except TelegramError:
            raise serializers.ValidationError("Token noto'g'ri yoki Telegram bilan aloqa yo'q.")
        self._bot_username = me.get("username", "")
        return v

    def update(self, instance, validated_data):
        if "bot_token" in validated_data:
            instance.bot_username = getattr(self, "_bot_username", "")
        return super().update(instance, validated_data)

    def validate_support_phone(self, v):
        return validate_phone(v)

    def validate_support_telegram(self, v):
        v = (v or "").strip()
        if v.startswith("https://t.me/"):
            v = v[len("https://t.me/"):]
        if v and not TG_RE.match(v):
            raise serializers.ValidationError("Telegram nomi noto'g'ri. Masalan: @sanjarbek")
        return ("@" + v.lstrip("@")) if v else ""


HEX_RE = re.compile(r"^#[0-9a-f]{6}$")


class OrganizationSerializer(serializers.ModelSerializer):
    license_state = serializers.SerializerMethodField()
    license_state_label = serializers.SerializerMethodField()
    domain = serializers.CharField(source="primary_domain", read_only=True)
    stats = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = [
            "id", "name", "slug", "domain", "is_active", "license_start", "license_end",
            "license_state", "license_state_label", "max_students", "max_admins", "max_devices",
            "storage_quota_mb", "phone", "address", "notes", "created_at", "stats",
            "color_primary", "color_secondary", "logo_url",
        ]
        read_only_fields = ["is_active", "created_at"]

    logo_url = serializers.SerializerMethodField()

    def get_logo_url(self, obj):
        return f"/api/owner/organizations/{obj.pk}/logo?v={obj.logo_version}" if obj.logo else None

    def _color(self, v):
        v = (v or "").strip().lower()
        if not HEX_RE.match(v):
            raise serializers.ValidationError("Rang noto'g'ri. Masalan: #2f4ae0")
        return v

    def validate_color_primary(self, v):
        return self._color(v)

    def validate_color_secondary(self, v):
        return self._color(v)

    def get_license_state(self, obj):
        return obj.license_state()

    def get_license_state_label(self, obj):
        return Organization.LicenseState(obj.license_state()).label

    def get_stats(self, obj):
        return self.context.get("stats", {}).get(obj.pk)

    def validate_name(self, v):
        v = " ".join(v.split())
        if not v:
            raise serializers.ValidationError("Tashkilot nomi majburiy.")
        return v

    def validate_phone(self, v):
        return validate_phone(v)

    def validate_slug(self, v):
        v = v.strip().lower()
        if self.instance is not None and v != self.instance.slug:
            raise serializers.ValidationError("Manzilni keyin o'zgartirib bo'lmaydi.")
        if not SLUG_RE.match(v):
            raise serializers.ValidationError(
                "3–30 belgi: kichik lotin harflari, raqamlar va chiziqcha; harf bilan boshlanadi."
            )
        if v in RESERVED_SLUGS:
            raise serializers.ValidationError("Bu nom band qilingan.")
        return v

    def validate(self, attrs):
        start = attrs.get("license_start", getattr(self.instance, "license_start", None))
        end = attrs.get("license_end", getattr(self.instance, "license_end", None))
        if start and end and end < start:
            raise serializers.ValidationError({"license_end": ["Tugash sanasi boshlanishdan oldin bo'lmasin."]})
        return attrs


class OrganizationCreateSerializer(OrganizationSerializer):
    director_first_name = serializers.CharField(write_only=True, max_length=80)
    director_last_name = serializers.CharField(write_only=True, max_length=80)
    director_middle_name = serializers.CharField(write_only=True, max_length=80, required=False, allow_blank=True)

    class Meta(OrganizationSerializer.Meta):
        fields = OrganizationSerializer.Meta.fields + [
            "director_first_name", "director_last_name", "director_middle_name",
        ]


def build_domain(slug):
    return f"{slug}.{settings.BASE_DOMAIN}"


def schema_for(slug):
    return "org_" + slug.replace("-", "_")


class LeadCreateSerializer(serializers.ModelSerializer):
    """Saytdagi ariza formasi. «website» — botlar uchun tuzoq maydon (odam uni ko'rmaydi)."""

    website = serializers.CharField(required=False, allow_blank=True, write_only=True)

    class Meta:
        model = Lead
        fields = ["name", "organization", "phone", "students", "message", "website"]
        extra_kwargs = {"students": {"min_value": 1, "max_value": 100000}, "message": {"max_length": 1000}}

    def validate_name(self, v):
        v = " ".join(v.split())
        if len(v) < 2:
            raise serializers.ValidationError("Ismingizni kiriting.")
        return v

    def validate_organization(self, v):
        v = " ".join(v.split())
        if len(v) < 2:
            raise serializers.ValidationError("Maktab yoki markaz nomini kiriting.")
        return v

    def validate_phone(self, v):
        v = validate_phone(v)
        if not v:
            raise serializers.ValidationError("Telefon raqamini kiriting.")
        return v


class LeadSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Lead
        fields = ["id", "name", "organization", "phone", "students", "message", "status", "status_label", "note", "created_at"]
        read_only_fields = ["name", "organization", "phone", "students", "message", "created_at"]
