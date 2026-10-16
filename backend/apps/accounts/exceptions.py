from rest_framework.views import exception_handler as drf_exception_handler

UZ_MESSAGES = {
    "not_authenticated": "Tizimga kirilmagan.",
    "token_not_valid": "Seans muddati tugagan. Qaytadan kiring.",
    "not_found": "Topilmadi.",
    "method_not_allowed": "Bu amal ruxsat etilmagan.",
    "throttled": "Juda ko'p so'rov. Birozdan keyin urinib ko'ring.",
    "unsupported_media_type": "Fayl turi qo'llab-quvvatlanmaydi.",
    "parse_error": "So'rov noto'g'ri tuzilgan.",
}


def _first_code(exc, fallback):
    try:
        codes = exc.get_codes()
    except AttributeError:
        return fallback
    if isinstance(codes, str):
        return codes
    if isinstance(codes, dict):
        c = codes.get("code") or codes.get("detail")
        if isinstance(c, str):
            return c
    return fallback


def exception_handler(exc, context):
    """Barcha xatolarni bir xil ko'rinishga keltiradi: {"code", "detail", "fields"?}."""
    response = drf_exception_handler(exc, context)
    if response is None:
        return None
    data = response.data
    code = _first_code(exc, getattr(exc, "default_code", "error"))

    if isinstance(data, dict) and "detail" in data:
        detail = str(data["detail"])
        code = str(data.get("code", code))
        if code in UZ_MESSAGES and code != "not_found":
            detail = UZ_MESSAGES[code]
        response.data = {"code": code, "detail": detail}
        if "result" in data:  # takroriy skanerlash: mavjud natijaga havola
            response.data["result"] = int(str(data["result"]))
    elif isinstance(data, list):
        response.data = {"code": "validation_error", "detail": str(data[0]) if data else "Xato."}
    else:
        first = next(iter(data.values()), None) if isinstance(data, dict) else None
        msg = str(first[0]) if isinstance(first, list) and first else "Ma'lumotlarda xato bor."
        response.data = {"code": "validation_error", "detail": msg, "fields": data}
    return response
