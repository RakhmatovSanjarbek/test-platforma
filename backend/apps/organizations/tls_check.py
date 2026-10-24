"""Caddy uchun: «bu domenga SSL sertifikat olaymi?» savoliga javob.

Caddy har bir yangi manzil (masalan ilm81910.<asosiy domen>) birinchi marta ochilganda
http://backend:8000/internal/tls-check?domain=... ga so'raydi. Faqat bazada bor tashkilot manzillariga
ruxsat beramiz — begona domenlar uchun sertifikat so'ralmaydi (Let's Encrypt cheklovlariga tushmaslik uchun).
Middleware tenant aniqlanishidan oldin ishlaydi: Host sarlavhasi «backend:8000» bo'ladi.
"""
from django.conf import settings
from django.http import HttpResponse

PATH = "/internal/tls-check"


class TlsCheckMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path != PATH:
            return self.get_response(request)
        # Faqat ichki tarmoqdan (Caddy) — tashqaridan kelgan so'rovlarda X-Forwarded-For bo'ladi
        if request.META.get("HTTP_X_FORWARDED_FOR"):
            return HttpResponse(status=404)
        domain = (request.GET.get("domain") or "").strip().lower().rstrip(".")
        return HttpResponse("ok" if allowed(domain) else "no", status=200 if allowed(domain) else 404)


def allowed(domain: str) -> bool:
    if not domain:
        return False
    if domain in (settings.BASE_DOMAIN, settings.OWNER_HOST):
        return True
    from django.db import connection

    from apps.organizations.models import Domain

    connection.set_schema_to_public()
    return Domain.objects.filter(domain=domain).exists()
