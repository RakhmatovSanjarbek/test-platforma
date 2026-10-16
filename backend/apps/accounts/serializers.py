from rest_framework import serializers

from .models import User
from .utils import USERNAME_RE, validate_new_password


class MeSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    role_label = serializers.CharField(source="get_role_display", read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "username", "first_name", "last_name", "middle_name", "full_name",
            "phone", "role", "role_label", "must_change_password",
        ]


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=60)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False)
    new_password = serializers.CharField(trim_whitespace=False, max_length=128)
    new_username = serializers.CharField(required=False, allow_blank=True, max_length=40)

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": ["Joriy parol noto'g'ri."]})
        if attrs["new_password"] == attrs["current_password"]:
            raise serializers.ValidationError({"new_password": ["Yangi parol eskisidan farq qilishi kerak."]})
        new_username = (attrs.get("new_username") or "").strip().lower()
        if new_username and new_username != user.username:
            if not USERNAME_RE.match(new_username):
                raise serializers.ValidationError({"new_username": [
                    "Login 3–40 belgi: kichik lotin harflari, raqamlar, nuqta va pastki chiziq."
                ]})
            if User.objects.filter(username=new_username).exclude(pk=user.pk).exists():
                raise serializers.ValidationError({"new_username": ["Bu login band."]})
            attrs["new_username"] = new_username
        else:
            attrs["new_username"] = None
        probe = User(username=attrs["new_username"] or user.username)
        errors = validate_new_password(attrs["new_password"], probe)
        if errors:
            raise serializers.ValidationError({"new_password": errors})
        return attrs


class UserSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    is_locked = serializers.BooleanField(read_only=True)
    otp_expired = serializers.BooleanField(read_only=True)
    created_by_name = serializers.SerializerMethodField()
    assignments = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "username", "first_name", "last_name", "middle_name", "full_name", "phone",
            "role", "role_label", "is_active", "must_change_password", "otp_expires_at",
            "otp_expired", "is_locked", "last_login", "created_at", "created_by_name", "assignments",
        ]
        read_only_fields = [
            "username", "is_active", "must_change_password", "otp_expires_at", "last_login",
            "created_at",
        ]

    def get_assignments(self, obj):
        """O'qituvchi qaysi sinfda qaysi fanga biriktirilgan: ["7-A · Matematika", ...]"""
        if obj.role != User.Role.TEACHER:
            return []
        links = getattr(obj, "active_links", None)
        if links is None:
            links = obj.class_subjects.filter(school_class__is_archived=False).select_related("school_class", "subject")
        return [f"{cs.school_class.name} · {cs.subject.name}" for cs in links]

    def get_created_by_name(self, obj):
        return obj.created_by.full_name if obj.created_by else None

    def validate_role(self, v):
        if self.instance is not None and v != self.instance.role:
            raise serializers.ValidationError("Rolni o'zgartirib bo'lmaydi.")
        return v

    def validate_first_name(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Ism majburiy.")
        return v

    def validate_last_name(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Familiya majburiy.")
        return v


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """O'z profilini tahrirlash. Platforma egasi ismini ham o'zgartiradi,
    boshqalar faqat telefonini (ismlarini administrator yuritadi)."""

    class Meta:
        model = User
        fields = ["first_name", "last_name", "middle_name", "phone"]

    def validate(self, attrs):
        user = self.instance
        if user.role != User.Role.OWNER:
            attrs = {k: v for k, v in attrs.items() if k == "phone"}
        for k in ("first_name", "last_name"):
            if k in attrs:
                attrs[k] = " ".join(attrs[k].split())
                if not attrs[k]:
                    raise serializers.ValidationError({k: ["Ism majburiy." if k == "first_name" else "Familiya majburiy."]})
        if "phone" in attrs:
            from apps.organizations.serializers import validate_phone
            attrs["phone"] = validate_phone(attrs["phone"])
        return attrs
