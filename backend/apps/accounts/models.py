from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, username, password=None, **extra):
        if not username:
            raise ValueError("Login majburiy")
        user = self.model(username=username.lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, username, password=None, **extra):
        extra.setdefault("role", User.Role.OWNER)
        extra.setdefault("is_superuser", True)
        extra.setdefault("must_change_password", False)
        return self.create_user(username, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    """Tizim foydalanuvchisi.

    Har bir tashkilotning o'z sxemasida alohida jadval bo'ladi, shuning uchun
    login faqat tashkilot ichida takrorlanmas. Platforma egasi "public" sxemada.
    """

    class Role(models.TextChoices):
        OWNER = "owner", "Platforma egasi"
        DIRECTOR = "director", "Direktor"
        ADMIN = "admin", "Administrator"
        TEACHER = "teacher", "O'qituvchi"

    username = models.CharField("Login", max_length=60, unique=True)
    first_name = models.CharField("Ism", max_length=80)
    last_name = models.CharField("Familiya", max_length=80)
    middle_name = models.CharField("Otasining ismi", max_length=80, blank=True)
    phone = models.CharField("Telefon", max_length=20, blank=True)
    role = models.CharField("Rol", max_length=20, choices=Role.choices)
    is_active = models.BooleanField("Faol", default=True)

    must_change_password = models.BooleanField(default=True)
    otp_expires_at = models.DateTimeField(null=True, blank=True)
    failed_attempts = models.PositiveSmallIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)
    # Har safar parol almashtirilganda yoki tiklanganda oshadi:
    # eski tokenlar shu zahoti yaroqsiz bo'ladi.
    token_version = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    objects = UserManager()

    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["first_name", "last_name"]

    class Meta:
        ordering = ["last_name", "first_name"]

    def __str__(self):
        return f"{self.full_name} ({self.username})"

    @property
    def full_name(self):
        return " ".join(p for p in (self.last_name, self.first_name, self.middle_name) if p)

    @property
    def is_staff(self):
        return False

    @property
    def is_locked(self):
        return bool(self.locked_until and self.locked_until > timezone.now())

    @property
    def otp_expired(self):
        return bool(
            self.must_change_password
            and self.otp_expires_at
            and self.otp_expires_at < timezone.now()
        )

    def revoke_sessions(self):
        self.token_version += 1
