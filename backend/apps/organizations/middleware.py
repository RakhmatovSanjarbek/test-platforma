from django.http import JsonResponse

from .models import Organization

# Litsenziya qanday holatda bo'lmasin, ochiq qoladigan manzillar:
# tashkilot nomi va holatini ko'rsatish, chiqish.
ALWAYS_OPEN = ("/api/org-info", "/api/org-logo", "/api/auth/logout", "/api/support")
# "Faqat ko'rish" davrida o'zgartirish so'rovlari ham ruxsat etilgan manzillar.
GRACE_WRITABLE = ("/api/auth/login", "/api/auth/refresh", "/api/auth/change-password")
SAFE_METHODS = ("GET", "HEAD", "OPTIONS")

MESSAGES = {
    Organization.LicenseState.BLOCKED: "Tashkilot bloklangan. Platforma egasiga murojaat qiling.",
    Organization.LicenseState.EXPIRED: "Litsenziya muddati tugagan. Platforma egasiga murojaat qiling.",
    Organization.LicenseState.NOT_STARTED: "Litsenziya hali boshlanmagan.",
    Organization.LicenseState.GRACE: "Litsenziya muddati tugagan: tizim faqat ko'rish rejimida ishlaydi.",
}


class LicenseMiddleware:
    """Tashkilot litsenziyasi holatiga qarab so'rovlarni cheklaydi.

    Bloklangan yoki muddati o'tgan tashkilot uchun API to'liq yopiladi;
    muddati yaqinda tugagan bo'lsa (grace), faqat o'qish so'rovlari o'tadi.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        tenant = getattr(request, "tenant", None)
        path = request.path
        if tenant is None or tenant.is_public or not path.startswith("/api/"):
            return self.get_response(request)
        if path.startswith(ALWAYS_OPEN):
            return self.get_response(request)

        state = tenant.license_state()
        if state == Organization.LicenseState.ACTIVE:
            return self.get_response(request)
        if state == Organization.LicenseState.GRACE and (
            request.method in SAFE_METHODS or path.startswith(GRACE_WRITABLE)
        ):
            return self.get_response(request)
        return JsonResponse(
            {"code": f"license_{state}", "detail": MESSAGES.get(state, "Litsenziya faol emas.")},
            status=403,
        )
