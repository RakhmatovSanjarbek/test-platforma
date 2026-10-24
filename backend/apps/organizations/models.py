from datetime import date, timedelta

from django.conf import settings
from django.db import models
from django_tenants.models import DomainMixin, TenantMixin


def _today():
    return date.today()


def _in_one_year():
    return date.today() + timedelta(days=365)


def logo_path(instance, filename):
    ext = filename.rsplit(".", 1)[-1].lower()
    return f"public/logos/{instance.slug}-{instance.logo_version}.{ext}"


class Organization(TenantMixin):
    """Tizimdan foydalanadigan o'quv markaz yoki maktab (alohida PostgreSQL sxemasi)."""

    class LicenseState(models.TextChoices):
        ACTIVE = "active", "Faol"
        GRACE = "grace", "Muddati tugagan, faqat ko'rish"
        EXPIRED = "expired", "Muddati tugagan"
        BLOCKED = "blocked", "Bloklangan"
        NOT_STARTED = "not_started", "Hali boshlanmagan"

    name = models.CharField("Nomi", max_length=200)
    slug = models.SlugField("Manzil (subdomen)", max_length=40, unique=True)
    is_active = models.BooleanField("Faol (bloklanmagan)", default=True)
    license_start = models.DateField("Litsenziya boshlanishi", default=_today)
    license_end = models.DateField("Litsenziya tugashi", default=_in_one_year)
    max_students = models.PositiveIntegerField("O'quvchilar chegarasi", default=500)
    max_admins = models.PositiveIntegerField("Administratorlar chegarasi", default=5)
    max_devices = models.PositiveIntegerField("Skaner qurilmalari chegarasi", default=3)
    storage_quota_mb = models.PositiveIntegerField("Xotira hajmi (MB)", default=5120)
    phone = models.CharField("Telefon", max_length=30, blank=True)
    address = models.CharField("Manzil (joylashuv)", max_length=255, blank=True)
    notes = models.TextField("Izoh (faqat egasi uchun)", blank=True)
    # Brend: tashkilot logotipi va undan olingan 2 ta asosiy rang (titul, kitobcha, panel)
    logo = models.FileField("Logotip", upload_to=logo_path, blank=True)
    logo_version = models.PositiveIntegerField(default=0)
    color_primary = models.CharField("Asosiy rang", max_length=7, default="#2f4ae0")
    color_secondary = models.CharField("Qo'shimcha rang", max_length=7, default="#7c3aed")
    created_at = models.DateTimeField(auto_now_add=True)

    auto_create_schema = True
    auto_drop_schema = False

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def is_public(self):
        return self.schema_name == "public"

    def license_state(self, today=None):
        today = today or date.today()
        if not self.is_active:
            return self.LicenseState.BLOCKED
        if today < self.license_start:
            return self.LicenseState.NOT_STARTED
        if today <= self.license_end:
            return self.LicenseState.ACTIVE
        if today <= self.license_end + timedelta(days=settings.LICENSE_GRACE_DAYS):
            return self.LicenseState.GRACE
        return self.LicenseState.EXPIRED

    @property
    def primary_domain(self):
        d = self.domains.filter(is_primary=True).first()
        return d.domain if d else None


class Domain(DomainMixin):
    pass


class PlatformSettings(models.Model):
    """Platforma egasining aloqa ma'lumotlari: tashkilotlar shu orqali bog'lanadi.

    Bitta yozuvdan iborat (id=1), public sxemada saqlanadi.
    """

    support_email = models.EmailField("Yordam email", blank=True)
    support_phone = models.CharField("Yordam telefoni", max_length=30, blank=True)
    support_telegram = models.CharField("Telegram", max_length=64, blank=True)
    # Natijalarni yuboradigan umumiy Telegram bot (BotFather'dan olingan token)
    bot_token = models.CharField("Bot tokeni", max_length=100, blank=True)
    bot_username = models.CharField("Bot nomi", max_length=64, blank=True)
    # Ochiq sayt (sanjarbekr.uz) matnlari: bo'limlar JSON ko'rinishida, egasi panelidan tahrirlanadi
    landing = models.JSONField("Sayt matnlari", default=dict, blank=True)
    # Yangi ariza haqida xabar boradigan Telegram chat (egasi bot orqali bog'laydi)
    lead_chat_id = models.BigIntegerField(null=True, blank=True)
    lead_link_code = models.CharField(max_length=32, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def as_public_dict(self):
        tg = self.support_telegram.strip().lstrip("@")
        return {
            "email": self.support_email,
            "phone": self.support_phone,
            "telegram": tg,
            "telegram_url": f"https://t.me/{tg}" if tg else "",
        }


class Lead(models.Model):
    """Saytdan qoldirilgan ariza: maktab yoki o'quv markaz platformaga qiziqdi."""

    class Status(models.TextChoices):
        NEW = "new", "Yangi"
        CONTACTED = "contacted", "Bog'lanildi"
        WON = "won", "Mijoz bo'ldi"
        LOST = "lost", "Rad etildi"

    name = models.CharField("Ism", max_length=120)
    organization = models.CharField("Tashkilot", max_length=200)
    phone = models.CharField("Telefon", max_length=30)
    students = models.PositiveIntegerField("O'quvchilar soni", null=True, blank=True)
    message = models.TextField("Izoh", blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.NEW)
    note = models.TextField("Egasi izohi", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.organization} — {self.name}"
