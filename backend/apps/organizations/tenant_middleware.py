from django.conf import settings
from django_tenants.middleware.main import TenantMainMiddleware

TUNNEL_SUFFIXES = (".ts.net", ".trycloudflare.com")


class TenantMiddleware(TenantMainMiddleware):
    """django-tenants middleware'i + ishlab chiqishda telefondan sinash uchun nip.io manzillari.

    Telefon `odil-school.localhost` ni ocha olmaydi. Shuning uchun DEBUG rejimida
    `odil-school.192.168.1.108.nip.io` → `odil-school.<BASE_DOMAIN>` deb tushuniladi
    (nip.io istalgan IP manzilni o'ziga yo'naltiradi). Ishlab chiqarishda bu o'chiq.
    """

    @staticmethod
    def hostname_from_request(request):
        host = TenantMainMiddleware.hostname_from_request(request)
        # Kompyuterdan internetga chiqarib sinash (Tailscale Funnel / Cloudflare Tunnel):
        # mac.xxx.ts.net yoki xxx.trycloudflare.com → TUNNEL_TENANT tashkiloti
        tunnel = getattr(settings, "TUNNEL_TENANT", "")
        if tunnel and host.endswith(TUNNEL_SUFFIXES):
            return settings.BASE_DOMAIN if tunnel == "public" else f"{tunnel}.{settings.BASE_DOMAIN}"
        if settings.DEBUG and host.endswith(".nip.io"):
            labels = host[: -len(".nip.io")].split(".")
            if len(labels) == 5:  # slug + 4 ta IP qismi
                return f"{labels[0]}.{settings.BASE_DOMAIN}"
            if len(labels) == 4:
                return settings.BASE_DOMAIN
        return host
