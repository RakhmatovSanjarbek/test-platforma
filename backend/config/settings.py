"""Test platformasi — Django sozlamalari.

Barcha maxfiy qiymatlar muhit o'zgaruvchilaridan olinadi (.env).
"""
import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def env(name, default=None):
    return os.environ.get(name, default)


def env_bool(name, default=False):
    return env(name, "1" if default else "0").lower() in ("1", "true", "yes")


DEBUG = env_bool("DJANGO_DEBUG", True)
SECRET_KEY = env("DJANGO_SECRET_KEY", "dev-only-insecure-key-change-me-in-production")
if not DEBUG and SECRET_KEY.startswith("dev-only"):
    raise RuntimeError("DJANGO_SECRET_KEY production uchun o'rnatilmagan")

# Asosiy domen: egasi paneli shu domenda, tashkilotlar esa <slug>.BASE_DOMAIN da.
BASE_DOMAIN = env("BASE_DOMAIN", "localhost")
# Egasi paneli va BLOK TEST sayti manzili. Bo'sh bo'lsa — BASE_DOMAIN o'zi.
# Masalan OWNER_HOST=bloktest.sanjarbekr.uz: asosiy domen (sanjarbekr.uz) boshqa sayt uchun bo'shaydi,
# tashkilotlar esa avvalgidek <slug>.BASE_DOMAIN da qoladi.
OWNER_HOST = env("OWNER_HOST", "") or BASE_DOMAIN
# Telegram botdagi havolalar uchun tashkilot manzili: {domain} — tashkilot domeni (masalan odil-school.localhost).
# Ishlab chiqishda veb-panel Vite'da (5173-port), serverda — https.
PUBLIC_URL_TEMPLATE = env("PUBLIC_URL_TEMPLATE", "")
# Kompyuterdan Cloudflare Tunnel orqali sinash: shu tashkilot manzili (masalan ilm81910) yoki "public" (egasi paneli)
TUNNEL_TENANT = env("TUNNEL_TENANT", "")
ALLOWED_HOSTS = ["*"] if DEBUG else [BASE_DOMAIN, f".{BASE_DOMAIN}", OWNER_HOST]
if TUNNEL_TENANT:
    ALLOWED_HOSTS += [".ts.net", ".trycloudflare.com"]

# --- Ilovalar -------------------------------------------------------------
# SHARED_APPS: "public" sxemada (egasi, tashkilotlar ro'yxati).
# TENANT_APPS: har bir tashkilotning o'z sxemasida (foydalanuvchilar, sinflar...).
SHARED_APPS = [
    "django_tenants",
    "apps.organizations",
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "rest_framework",
    "apps.accounts",
    "apps.audit",
    "apps.bot",
]
TENANT_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "apps.accounts",
    "apps.audit",
    "apps.school",
    "apps.exams",
]
INSTALLED_APPS = list(SHARED_APPS) + [a for a in TENANT_APPS if a not in SHARED_APPS]

TENANT_MODEL = "organizations.Organization"
TENANT_DOMAIN_MODEL = "organizations.Domain"
PUBLIC_SCHEMA_URLCONF = "config.urls_public"
ROOT_URLCONF = "config.urls_tenant"

MIDDLEWARE = [
    "apps.organizations.tls_check.TlsCheckMiddleware",  # Caddy: SSL olish uchun ruxsat (tenantdan oldin)
    "apps.organizations.tenant_middleware.TenantMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
    "apps.organizations.middleware.LicenseMiddleware",
]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": []},
    }
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django_tenants.postgresql_backend",
        "NAME": env("POSTGRES_DB", "testplatforma"),
        "USER": env("POSTGRES_USER", "postgres"),
        "PASSWORD": env("POSTGRES_PASSWORD", ""),
        "HOST": env("POSTGRES_HOST", "localhost"),
        "PORT": env("POSTGRES_PORT", "5432"),
    }
}
DATABASE_ROUTERS = ("django_tenants.routers.TenantSyncRouter",)
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

LANGUAGE_CODE = "uz"
TIME_ZONE = "Asia/Tashkent"
USE_I18N = True
USE_TZ = True

# --- API ------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ("apps.accounts.authentication.TenantJWTAuthentication",),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
        "apps.accounts.permissions.PasswordChanged",
    ),
    "DEFAULT_RENDERER_CLASSES": ("rest_framework.renderers.JSONRenderer",),
    "DEFAULT_PAGINATION_CLASS": "apps.accounts.pagination.DefaultPagination",
    "EXCEPTION_HANDLER": "apps.accounts.exceptions.exception_handler",
    "DEFAULT_THROTTLE_RATES": {"login": env("LOGIN_RATE", "20/min"), "lead": env("LEAD_RATE", "5/hour")},
    "UNAUTHENTICATED_USER": None,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "SIGNING_KEY": SECRET_KEY,
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_CLAIM": "uid",
}

# Refresh token httpOnly cookie da saqlanadi (brauzer JS uni o'qiy olmaydi).
REFRESH_COOKIE_NAME = "tp_refresh"
REFRESH_COOKIE_SECURE = env_bool("COOKIE_SECURE", not DEBUG)

# --- Xavfsizlik qoidalari --------------------------------------------------
LOGIN_MAX_ATTEMPTS = 5
LOGIN_LOCK_MINUTES = 15
ONE_TIME_PASSWORD_HOURS = 72
LICENSE_GRACE_DAYS = 7

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS = "DENY"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "WARNING"},
}

# Server (Docker) — Telegram bot natija varaqasini PDF qilishda shu Chromium'dan foydalanadi
BOT_PDF = env_bool("BOT_PDF", True)

# Yuklangan fayllar (savol rasmlari). Har bir tashkilot o'z papkasida: media/<sxema>/...
# Fayllar ochiq berilmaydi, faqat /api/assets/<id> orqali, tizimga kirgan foydalanuvchiga.
MEDIA_ROOT = Path(env("MEDIA_ROOT", str(BASE_DIR / "media")))
DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
