"""Login va bir martalik parol yaratish."""
import re
import secrets
import string
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

_CYR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "ғ": "g", "д": "d", "ё": "yo", "ж": "j",
    "з": "z", "и": "i", "й": "y", "к": "k", "қ": "q", "л": "l", "м": "m", "н": "n",
    "о": "o", "ў": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f",
    "х": "x", "ҳ": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "", "ы": "i",
    "ь": "", "э": "e", "ю": "yu", "я": "ya",
}
_VOWELS = set("аеёиоуўэюяы")


def transliterate(text: str) -> str:
    """Kirill yozuvini lotinga o'giradi (o'zbek va rus ismlari uchun)."""
    out = []
    prev = ""
    for ch in text:
        low = ch.lower()
        if low == "е":
            # So'z boshida yoki unlidan keyin "ye": Ергаш -> Yergash
            out.append("ye" if (not prev.isalpha() or prev in _VOWELS) else "e")
        elif low in _CYR:
            out.append(_CYR[low])
        else:
            out.append(low)
        prev = low
    return "".join(out)


def _slug_part(text: str) -> str:
    text = transliterate(text.strip()).lower()
    return re.sub(r"[^a-z0-9]", "", text)


def username_base(first_name: str, last_name: str) -> str:
    parts = [p for p in (_slug_part(first_name), _slug_part(last_name)) if p]
    return ".".join(parts)[:50] or "user"


def generate_username(first_name: str, last_name: str, exists) -> str:
    """`ism.familiya`; band bo'lsa oxiriga raqam qo'shiladi: ism.familiya2.

    `exists` — login bandligini tekshiradigan funksiya.
    """
    base = username_base(first_name, last_name)
    candidate, n = base, 2
    while exists(candidate):
        candidate = f"{base}{n}"
        n += 1
    return candidate


# 0/O, 1/l/I kabi chalkashadigan belgilar olib tashlangan.
_OTP_LETTERS = "".join(c for c in string.ascii_letters if c not in "OolIi")
_OTP_DIGITS = "23456789"


def generate_one_time_password(length: int = 8) -> str:
    alphabet = _OTP_LETTERS + _OTP_DIGITS
    while True:
        pwd = "".join(secrets.choice(alphabet) for _ in range(length))
        if any(c in _OTP_DIGITS for c in pwd) and any(c in _OTP_LETTERS for c in pwd):
            return pwd


def set_one_time_password(user) -> str:
    """Foydalanuvchiga yangi bir martalik parol beradi va eski seanslarni yopadi.

    Parolning o'zi qaytariladi (bir marta ko'rsatish uchun), bazada faqat xeshi qoladi.
    """
    pwd = generate_one_time_password()
    user.set_password(pwd)
    user.must_change_password = True
    user.otp_expires_at = timezone.now() + timedelta(hours=settings.ONE_TIME_PASSWORD_HOURS)
    user.failed_attempts = 0
    user.locked_until = None
    user.revoke_sessions()
    return pwd


USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._]{2,39}$")


def validate_new_password(password: str, user=None) -> list[str]:
    errors = []
    if len(password) < 8:
        errors.append("Parol kamida 8 belgidan iborat bo'lishi kerak.")
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        errors.append("Parolda kamida bitta harf va bitta raqam bo'lishi kerak.")
    if user is not None and user.username and user.username in password.lower():
        errors.append("Parolda login bo'lmasligi kerak.")
    return errors
