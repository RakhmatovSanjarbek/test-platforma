"""Ochiq sayt (OWNER_HOST bosh sahifasi — BLOK TEST) matnlari.

Egasi panelidan tahrirlanadi va PlatformSettings.landing da saqlanadi. Saqlanmagan bo'lim
standart matn bilan ko'rsatiladi; «Asl holiga qaytarish» shu standartni qayta qo'yadi.
"""
from copy import deepcopy

# ---------------------------------------------------------------- Tuzilma (ruxsat etilgan maydonlar)
# ("s", n) — matn, n belgigacha; ("n", lo, hi) — butun son; ("b",) — ha/yo'q;
# ("list", item, n) — ro'yxat, n tagacha; {...} — ichki obyekt
S = lambda n: ("s", n)  # noqa: E731
N = lambda lo, hi: ("n", lo, hi)  # noqa: E731
B = ("b",)


def L(item, n):
    return ("list", item, n)


ICONS = ["book", "scan", "send", "chart", "users", "award", "shield", "printer", "layout", "sigma",
         "languages", "door", "file", "clock", "trophy", "smartphone", "sparkles", "check"]

SCHEMA = {
    "hero": {"badge": S(80), "title": S(140), "subtitle": S(320), "cta": S(40), "cta2": S(40)},
    "stats": L({"value": S(20), "label": S(70)}, 6),
    "problems": L({"title": S(80), "text": S(260)}, 8),
    "features": L({"icon": S(20), "title": S(80), "text": S(320)}, 24),
    "subjects": L({"icon": S(20), "title": S(60), "items": L(S(160), 10)}, 4),
    "steps": L({"title": S(140), "text": S(320)}, 12),
    "roles": L({"title": S(60), "text": S(320)}, 6),
    "pricing": {
        "currency": S(6), "setup_fee": N(0, 1_000_000), "setup_note": S(200), "monthly": N(0, 1_000_000),
        "upfront_discount": N(0, 90), "limit_note": S(220),
        "plans": L({"name": S(40), "months": N(1, 36), "note": S(180), "highlight": B}, 4),
        "includes": L(S(140), 14),
        "promo_enabled": B, "promo_title": S(80), "promo_percent": N(0, 90), "promo_text": S(220),
    },
    "faq": L({"q": S(180), "a": S(700)}, 20),
    "cta": {"title": S(140), "text": S(320)},
    "seo": {"title": S(70), "description": S(170)},
}

DEFAULT_LANDING = {
    "hero": {
        "badge": "Maktab va o‘quv markazlari uchun",
        "title": "DTM uslubidagi blok test — bitta tizimda",
        "subtitle": "Test tuzishdan natijani ota-onaning Telegramiga yetkazishgacha: har o‘quvchiga shaxsiy "
                    "kitobcha, telefon bilan skaner, avtomatik natija va tahlil.",
        "cta": "Ariza qoldirish",
        "cta2": "Narxlarni ko‘rish",
    },
    "stats": [
        {"value": "< 1 s", "label": "bitta titulni o‘qish"},
        {"value": "200", "label": "savolgacha bitta variant bankida"},
        {"value": "45", "label": "diplom ko‘rinishi"},
        {"value": "3 til", "label": "o‘zbek (lotin, kirill) va rus"},
    ],
    "problems": [
        {"title": "Hammaga bir xil test", "text": "Yonidagidan ko‘chirish oson — natija bilimni emas, o‘tirgan joyni ko‘rsatadi."},
        {"title": "Qo‘lda tekshirish", "text": "Yuzlab javob varaqasini kalit bilan solishtirish — soatlab vaqt va xatolar."},
        {"title": "Natijani yetkazish qiyin", "text": "Har bir ota-onaga alohida xabar yozish yoki ro‘yxatni guruhga tashlash."},
        {"title": "Tahlil yo‘q", "text": "Qaysi savol, qaysi mavzu qiyin bo‘lgani noma’lum — keyingi dars rejasi taxmin bilan."},
    ],
    "features": [
        {"icon": "users", "title": "Sinflar va o‘quvchilar", "text": "E-maktab’dan olingan Excel faylni yuklang — F.I.Sh. va jinsi o‘zi aniqlanadi. Yil oxirida sinfni ko‘chirish va arxiv."},
        {"icon": "book", "title": "Savollar banki", "text": "Variantga 200 tagacha savol. Har o‘quvchiga tasodifiy tanlab beriladi, javob variantlari ham aralashadi."},
        {"icon": "file", "title": "Word’dan yuklash", "text": "Tayyor testlar formulalar va rasmlar bilan birga bir daqiqada ko‘chadi. Xato savollar ko‘rsatiladi."},
        {"icon": "door", "title": "Xonalarga o‘rinlashtirish", "text": "Sinflar xonalarga aralashtirib joylashtiriladi. Xona, parta va o‘rin kitobchada yoziladi."},
        {"icon": "printer", "title": "Shaxsiy kitobcha va titul", "text": "Har o‘quvchiga o‘z kitobchasi va DTM uslubidagi javoblar varaqasi. Oddiy A4 printerda chop etiladi."},
        {"icon": "scan", "title": "Telefon — skaner", "text": "Titul telefon kamerasi bilan bir soniyadan kam vaqtda o‘qiladi. Soya yoki egilgan varaq — muammo emas."},
        {"icon": "chart", "title": "Natija va tahlil", "text": "Fanlar bo‘yicha ball, har bir savol tahlili, eng qiyin savollar. Hammasi Excel’ga yuklab olinadi."},
        {"icon": "send", "title": "Telegram bot", "text": "Ota-ona kitobcha raqamini botga yuboradi — natija va PDF varaqa keladi. Obuna bo‘lsa, keyingilari o‘zi keladi."},
        {"icon": "award", "title": "Sertifikat va diplom", "text": "Milliy sertifikat va IELTS DTM qoidasi bilan hisoblanadi. G‘oliblarga 45 xil tayyor diplom."},
        {"icon": "shield", "title": "Xavfsizlik", "text": "Har bir tashkilot — alohida bazada. Har kim faqat o‘z ruxsatini ko‘radi, skaner qurilmalari cheklangan."},
    ],
    "subjects": [
        {"icon": "sigma", "title": "Matematika", "items": [
            "Formula muharriri: kasr, ildiz, daraja, sistema, log, sin, lim, ∑, ∫",
            "Maxsus dastur yoki LaTeX bilish shart emas — tugmalar bilan yoziladi",
            "Word’dagi formulalar o‘zi formulaga aylanadi",
            "Chizma va rasmlar, formulalar kitobchada aniq chop etiladi",
        ]},
        {"icon": "languages", "title": "Ingliz tili", "items": [
            "Reading: matn va unga istalgancha savol",
            "Testga 3–7 tasi tushadi — o‘qituvchi tanlaydi",
            "Bir nechta matn — o‘quvchiga bittasi tasodifiy",
            "Matnli savollar oxirida, o‘z ichida aralashadi",
        ]},
    ],
    "steps": [
        {"title": "Sinflar, o‘quvchilar va fanlar kiritiladi", "text": "Bir marta: Excel’dan import, fan rejasi va o‘qituvchilarni biriktirish."},
        {"title": "Admin imtihon e’lon qiladi", "text": "Sana, fanlar va topshirish muddati belgilanadi — o‘qituvchilarga vazifa tushadi."},
        {"title": "O‘qituvchilar test tuzadi", "text": "Savollar yoziladi yoki Word’dan yuklanadi, admin tasdiqlaydi."},
        {"title": "Kitobcha va titullar chop etiladi", "text": "Bir tugma — har o‘quvchiga shaxsiy kitobcha va titul, o‘rinlari bilan."},
        {"title": "Imtihon o‘tadi", "text": "O‘quvchilar o‘z xonasi va o‘rnida, o‘z kitobchasi bilan ishlaydi."},
        {"title": "Titullar telefon bilan skanerlanadi", "text": "Admin titulni telefonda suratga oladi — natija darhol saqlanadi."},
        {"title": "Natija e’lon qilinadi", "text": "Telegram bot, natija varaqasi, tahlil va diplomlar — bir vaqtda."},
    ],
    "roles": [
        {"title": "Direktor", "text": "Hamma narsani ko‘radi: imtihonlar, natijalar, tahlil, xotira. Adminlarni boshqaradi."},
        {"title": "Admin", "text": "Sinf, o‘quvchi, imtihon, chop etish, skaner, sertifikat, natija e’loni va diplomlar."},
        {"title": "O‘qituvchi", "text": "O‘ziga biriktirilgan sinf va fan bo‘yicha test tuzadi, o‘z natijalarini ko‘radi."},
        {"title": "Ota-ona va o‘quvchi", "text": "Kitobcha raqamini Telegram botga yuboradi va natijani PDF varaqa bilan oladi."},
    ],
    "pricing": {
        "currency": "$",
        "setup_fee": 600,
        "setup_note": "Bir martalik ulanish: akkaunt ochish, o‘quvchilarni kiritish, o‘qituvchilarni o‘rgatish va botni ulash.",
        "monthly": 55,
        "upfront_discount": 10,
        "limit_note": "Narxlar 300 o‘quvchigacha. Ko‘p yoki kam bo‘lsa — kelishiladi.",
        "plans": [
            {"name": "9 oylik", "months": 9, "note": "O‘quv yili: sentabrdan mayga qadar", "highlight": False},
            {"name": "11 oylik", "months": 11, "note": "Yozgi kurslari bor o‘quv markazlari uchun", "highlight": True},
        ],
        "includes": [
            "Barcha imkoniyatlar — cheklovsiz imtihonlar",
            "Telegram bot va PDF natija varaqalari",
            "Har kunlik zaxira nusxa",
            "Telegram orqali yordam va yangilanishlar",
        ],
        "promo_enabled": True,
        "promo_title": "Ilk 5 ta tashkilotga",
        "promo_percent": 35,
        "promo_text": "Joylar soni cheklangan — birinchi bo‘lib ulanish uchun ariza qoldiring.",
    },
    "faq": [
        {"q": "Maxsus skaner yoki printer kerakmi?", "a": "Yo‘q. Kitobcha va titul oddiy A4 printerda chop etiladi, titul esa telefon kamerasi bilan skanerlanadi."},
        {"q": "O‘quvchilarni bittalab kiritish kerakmi?", "a": "Yo‘q. E-maktab’dan olingan Excel faylni yuklaysiz — ro‘yxat bir daqiqada tayyor bo‘ladi."},
        {"q": "Ota-onalar natijani qanday oladi?", "a": "Kitobcha raqamini Telegram botga yuborishadi. Natija PDF varaqa bilan keladi, obuna bo‘lsa keyingi natijalar o‘zi keladi."},
        {"q": "Ma’lumotlarimiz xavfsizmi?", "a": "Har bir tashkilot alohida bazada saqlanadi, har kuni zaxira nusxa olinadi. Boshqa tashkilotlar ma’lumotingizni ko‘rmaydi."},
        {"q": "Sinab ko‘rsa bo‘ladimi?", "a": "Ha. Ariza qoldiring — platformani sizning maktab yoki markazingiz misolida ko‘rsatamiz."},
    ],
    "cta": {
        "title": "Sinab ko‘ring",
        "text": "Ariza qoldiring — platformani sizning maktab yoki markazingiz misolida bepul ko‘rsatamiz.",
    },
    "seo": {
        "title": "BLOK TEST — DTM uslubidagi test platformasi",
        "description": "Maktab va o‘quv markazlari uchun: shaxsiy kitobcha, telefon bilan skaner, avtomatik natija va Telegram bot.",
    },
}


# ---------------------------------------------------------------- Tozalash va birlashtirish
def _clean(spec, value, default):
    if isinstance(spec, dict):
        value = value if isinstance(value, dict) else {}
        default = default if isinstance(default, dict) else {}
        return {k: _clean(sub, value.get(k, default.get(k)), default.get(k)) for k, sub in spec.items()}
    kind = spec[0]
    if kind == "s":
        if not isinstance(value, str):
            value = "" if value is None else str(value)
        return value.strip()[: spec[1]]
    if kind == "n":
        try:
            n = int(float(value))
        except (TypeError, ValueError):
            n = default if isinstance(default, int) else spec[1]
        return max(spec[1], min(spec[2], n))
    if kind == "b":
        return bool(value)
    if kind == "list":
        items = value if isinstance(value, list) else []
        out = []
        for it in items[: spec[2]]:
            c = _clean(spec[1], it, None)
            if isinstance(c, dict):
                if any(isinstance(v, str) and v for v in c.values()):
                    out.append(c)
            elif c != "":
                out.append(c)
        return out
    raise ValueError(kind)


def clean_landing(data) -> dict:
    """Kelgan JSON dan faqat ruxsat etilgan bo'limlar va maydonlarni oladi (uzunligi cheklangan)."""
    data = data if isinstance(data, dict) else {}
    return {k: _clean(SCHEMA[k], data[k], DEFAULT_LANDING[k]) for k in SCHEMA if k in data}


def landing_data(stored) -> dict:
    """Saqlangan bo'limlar + saqlanmaganlari uchun standart matn."""
    stored = stored if isinstance(stored, dict) else {}
    out = {}
    for k in SCHEMA:
        if k in stored:
            out[k] = _clean(SCHEMA[k], stored[k], DEFAULT_LANDING[k])
        else:
            out[k] = deepcopy(DEFAULT_LANDING[k])
    return out
