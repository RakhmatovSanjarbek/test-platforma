"""Bot mantiqi (Telegram'ga bog'liq emas — testlash oson).

O'quvchi yoki ota-ona botga kitobcha raqamini yuboradi → bot raqam qaysi tashkilotniki ekanini topadi →
natija e'lon qilingan bo'lsa, qisqa natija, rangli natija varaqasi (PDF yoki havola) yuboriladi.
Obuna bo'lganlarga keyingi imtihon natijalari e'lon qilinganda o'zi yuboriladi.
"""
from __future__ import annotations

import hashlib
import hmac
import re
from dataclasses import dataclass, field
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core import signing
from django.db import connection
from django.utils import timezone
from django_tenants.utils import schema_context, tenant_context

from apps.organizations.models import Organization, PlatformSettings

from .models import BookletIndex, BotChat, BotOutbox, BotSubscription

MAX_FAILED = 5
BLOCK_MINUTES = 15
TOKEN_SALT = "result-page"

TEXTS = {
    "uz": {
        "start": ("Assalomu alaykum! Bu bot imtihon natijalarini yuboradi.\n\n"
                  "Kitobcha raqamini yuboring (7 ta raqam, kitobcha va titulning yuqori qismida yozilgan).\n"
                  "Masalan: <code>1843630</code>"),
        "help": ("Kitobcha raqamini yuboring — natijangizni olasiz.\n"
                 "/til — tilni o'zgartirish\n/obunalar — obunalarim\n/stop — barcha obunalarni bekor qilish"),
        "bad_format": "Kitobcha raqami 7 ta raqamdan iborat. Masalan: <code>1843630</code>",
        "bad_number": "❌ ID topilmadi. Raqamni tekshirib, qayta yuboring.",
        "not_found": "❌ ID topilmadi. Raqamni tekshirib, qayta yuboring.",
        "blocked": "Juda ko'p noto'g'ri urinish. {m} daqiqadan keyin qayta urinib ko'ring.",
        "who": "<b>{name}</b> · {cls}\n{exam} · {date}\n\n",
        "not_held": "⏳ Imtihon hali olinmadi. Natija e'lon qilingach shu yerga yuboramiz — buning uchun obuna bo'ling.",
        "not_published": "🕓 Hali natijalar e'lon qilinmadi. E'lon qilingach shu yerga yuboramiz — buning uchun obuna bo'ling.",
        "absent": "🚫 O'quvchi testda ishtirok etmadi.",
        "subscribe": "🔔 Natijalarni avtomatik olish",
        "subscribed": "Obuna bo'ldingiz: {name}. Keyingi natijalar e'lon qilinganda o'zimiz yuboramiz.",
        "already": "Siz allaqachon obunasiz.",
        "open_sheet": "📄 Natija varaqasi",
        "no_subs": "Sizda obuna yo'q. Kitobcha raqamini yuborib, natija ostidagi tugma orqali obuna bo'lishingiz mumkin.",
        "subs": "Obunalaringiz:\n{list}\n\nBekor qilish: /stop",
        "stopped": "Barcha obunalar bekor qilindi.",
        "result_head": "<b>{name}</b> · {cls}\n{exam} · {date}\n",
        "total": "\n<b>Jami: {score} / {max} ball ({pct}%)</b>\nTo'g'ri javoblar: {correct} / {total}",
        "line": "{subject}: <b>{correct}/{total}</b> · {score} ball",
        "cert": "   🎓 {cert} ({pct}%): +{bonus} ball",
        "adj": "   ✍️ istisno tariqasida {n} ta to'g'ri javob",
        "pdf_caption": "{name} — natija varaqasi",
        "choose_lang": "Tilni tanlang:",
        "lang_set": "Til o'zgartirildi: O'zbekcha (lotin)",
        "lang_button": "🌐 Tilni o'zgartirish",
    },
    "uz_cyrl": {
        "start": ("Ассалому алайкум! Бу бот имтиҳон натижаларини юборади.\n\n"
                  "Китобча рақамини юборинг (7 та рақам, китобча ва титулнинг юқори қисмида ёзилган).\n"
                  "Масалан: <code>1843630</code>"),
        "help": ("Китобча рақамини юборинг — натижангизни оласиз.\n"
                 "/til — тилни ўзгартириш\n/obunalar — обуналарим\n/stop — барча обуналарни бекор қилиш"),
        "bad_format": "Китобча рақами 7 та рақамдан иборат. Масалан: <code>1843630</code>",
        "bad_number": "❌ ID топилмади. Рақамни текшириб, қайта юборинг.",
        "not_found": "❌ ID топилмади. Рақамни текшириб, қайта юборинг.",
        "blocked": "Жуда кўп нотўғри уриниш. {m} дақиқадан кейин қайта уриниб кўринг.",
        "who": "<b>{name}</b> · {cls}\n{exam} · {date}\n\n",
        "not_held": "⏳ Имтиҳон ҳали олинмади. Натижа эълон қилингач шу ерга юборамиз — бунинг учун обуна бўлинг.",
        "not_published": "🕓 Ҳали натижалар эълон қилинмади. Эълон қилингач шу ерга юборамиз — бунинг учун обуна бўлинг.",
        "absent": "🚫 Ўқувчи тестда иштирок этмади.",
        "subscribe": "🔔 Натижаларни автоматик олиш",
        "subscribed": "Обуна бўлдингиз: {name}. Кейинги натижалар эълон қилинганда ўзимиз юборамиз.",
        "already": "Сиз аллақачон обунасиз.",
        "open_sheet": "📄 Натижа варақаси",
        "no_subs": "Сизда обуна йўқ. Китобча рақамини юбориб, натижа остидаги тугма орқали обуна бўлишингиз мумкин.",
        "subs": "Обуналарингиз:\n{list}\n\nБекор қилиш: /stop",
        "stopped": "Барча обуналар бекор қилинди.",
        "result_head": "<b>{name}</b> · {cls}\n{exam} · {date}\n",
        "total": "\n<b>Жами: {score} / {max} балл ({pct}%)</b>\nТўғри жавоблар: {correct} / {total}",
        "line": "{subject}: <b>{correct}/{total}</b> · {score} балл",
        "cert": "   🎓 {cert} ({pct}%): +{bonus} балл",
        "adj": "   ✍️ истисно тариқасида {n} та тўғри жавоб",
        "pdf_caption": "{name} — натижа варақаси",
        "choose_lang": "Тилни танланг:",
        "lang_set": "Тил ўзгартирилди: Ўзбекча (кирилл)",
        "lang_button": "🌐 Тилни ўзгартириш",
    },
    "ru": {
        "start": ("Здравствуйте! Этот бот присылает результаты экзаменов.\n\n"
                  "Отправьте номер буклета (7 цифр, указан вверху буклета и бланка ответов).\n"
                  "Например: <code>1843630</code>"),
        "help": ("Отправьте номер буклета — получите результат.\n"
                 "/til — сменить язык\n/obunalar — мои подписки\n/stop — отменить все подписки"),
        "bad_format": "Номер буклета состоит из 7 цифр. Например: <code>1843630</code>",
        "bad_number": "❌ ID не найден. Проверьте номер и отправьте снова.",
        "not_found": "❌ ID не найден. Проверьте номер и отправьте снова.",
        "blocked": "Слишком много неверных попыток. Попробуйте через {m} мин.",
        "who": "<b>{name}</b> · {cls}\n{exam} · {date}\n\n",
        "not_held": "⏳ Экзамен ещё не проводился. Пришлём результат сюда после объявления — подпишитесь.",
        "not_published": "🕓 Результаты ещё не объявлены. Пришлём их сюда после объявления — подпишитесь.",
        "absent": "🚫 Ученик не участвовал в тесте.",
        "subscribe": "🔔 Получать результаты автоматически",
        "subscribed": "Вы подписаны: {name}. Следующие результаты пришлём сами.",
        "already": "Вы уже подписаны.",
        "open_sheet": "📄 Лист результатов",
        "no_subs": "У вас нет подписок. Отправьте номер буклета и подпишитесь кнопкой под результатом.",
        "subs": "Ваши подписки:\n{list}\n\nОтменить: /stop",
        "stopped": "Все подписки отменены.",
        "result_head": "<b>{name}</b> · {cls}\n{exam} · {date}\n",
        "total": "\n<b>Итого: {score} / {max} балл. ({pct}%)</b>\nВерных ответов: {correct} / {total}",
        "line": "{subject}: <b>{correct}/{total}</b> · {score} балл.",
        "cert": "   🎓 {cert} ({pct}%): +{bonus} балл.",
        "adj": "   ✍️ в порядке исключения {n} правильн. ответ(ов)",
        "pdf_caption": "{name} — лист результатов",
        "choose_lang": "Выберите язык:",
        "lang_set": "Язык изменён: Русский",
        "lang_button": "🌐 Сменить язык",
    },
}


@dataclass
class Reply:
    text: str = ""
    buttons: list[list[dict]] = field(default_factory=list)  # [[{"text", "url"|"callback_data"}]]
    document: tuple[str, bytes] | None = None  # (fayl nomi, PDF)
    photo: bytes | None = None


def tr(lang: str, key: str, **kw) -> str:
    return TEXTS.get(lang, TEXTS["uz"])[key].format(**kw)


CHOOSE_LANG = "🌐 Tilni tanlang · Тилни танланг · Выберите язык"
LANGS = [("uz", "🇺🇿 O'zbekcha"), ("uz_cyrl", "🇺🇿 Ўзбекча"), ("ru", "🇷🇺 Русский")]


def lang_of(code: str | None) -> str:
    return "ru" if (code or "").startswith("ru") else "uz"


def lang_keyboard() -> list[list[dict]]:
    return [[{"text": label, "callback_data": f"lang:{code}"} for code, label in LANGS]]


def _fmt(x) -> str:
    return f"{Decimal(str(x)):.2f}".rstrip("0").rstrip(".")


# ---------------------------------------------------------------- Imzolar
def _sig(*parts) -> str:
    msg = ":".join(str(p) for p in parts).encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()[:10]


def sub_callback(org_id: int, student_id: int) -> str:
    return f"sub:{org_id}:{student_id}:{_sig('sub', org_id, student_id)}"


def result_token(org_id: int, result_id: int) -> str:
    return signing.dumps({"o": org_id, "r": result_id}, salt=TOKEN_SALT, compress=True)


def read_token(token: str) -> dict | None:
    try:
        return signing.loads(token, salt=TOKEN_SALT)
    except signing.BadSignature:
        return None


def public_url(org: Organization, path: str) -> str:
    domain = org.domains.filter(is_primary=True).values_list("domain", flat=True).first() or \
        org.domains.values_list("domain", flat=True).first()
    template = getattr(settings, "PUBLIC_URL_TEMPLATE", "") or ("http://{domain}:5173" if settings.DEBUG else "https://{domain}")
    return template.format(domain=domain) + path


# ---------------------------------------------------------------- Kitobchani topish
def find_org(number: str) -> Organization | None:
    """Raqam bo'yicha tashkilot. Indeksda bo'lmasa (eski kitobchalar), barcha tashkilotlarda qidiriladi."""
    from apps.exams.models import Booklet

    with schema_context("public"):
        idx = BookletIndex.objects.filter(number=number).select_related("organization").first()
        if idx:
            return idx.organization
        orgs = list(Organization.objects.exclude(schema_name="public"))
    for org in orgs:
        with tenant_context(org):
            if Booklet.objects.filter(number=number).exists():
                with schema_context("public"):
                    BookletIndex.objects.get_or_create(number=number, defaults={"organization": org})
                return org
    return None


# ---------------------------------------------------------------- Natija xabari
def result_message(org: Organization, result, lang: str, with_pdf: bool = True) -> Reply:
    """Natija: qisqa matn + natija varaqasi (PDF yoki havola) + obuna tugmasi. Tenant kontekstida chaqiriladi."""
    b = result.booklet
    lines = [tr(lang, "result_head", name=result.student.full_name, cls=b.school_class.name, exam=result.exam.title,
                date=result.exam.exam_date.strftime("%d.%m.%Y"))]
    for s in result.sections:
        lines.append(tr(lang, "line", subject=s["subject"], correct=s["correct"], total=s["total"], score=_fmt(s["score"])))
        c = s.get("certificate")
        if c and s.get("bonus"):
            lines.append(tr(lang, "cert", cert=c.get("label", ""), pct=_fmt(c["percent"]), bonus=_fmt(s["bonus"])))
        if s.get("adjust"):
            lines.append(tr(lang, "adj", n=f"{s['adjust']:+d}"))
    total_q = sum(s["total"] for s in result.sections)
    pct = round(float(result.score / result.max_score * 100)) if result.max_score else 0
    lines.append(tr(lang, "total", score=_fmt(result.score), max=_fmt(result.max_score), pct=pct,
                    correct=result.correct, total=total_q))
    url = public_url(org, f"/natija/{result_token(org.pk, result.pk)}")
    reply = Reply(text="\n".join(lines))
    row = [{"text": tr(lang, "open_sheet"), "url": url}] if url.startswith("https://") else []
    reply.buttons = [row] if row else []
    if not url.startswith("https://"):
        reply.text += f"\n\n{tr(lang, 'open_sheet')}: {url}"  # dev: Telegram http tugmani qabul qilmaydi
    reply.buttons.append([{"text": tr(lang, "subscribe"), "callback_data": sub_callback(org.pk, result.student_id)}])
    if with_pdf:
        from .render import result_pdf

        pdf = result_pdf(org, result, url)
        if pdf:
            reply.document = (f"natija-{b.number}.pdf", pdf)
    return reply


def lookup(number: str, lang: str) -> Reply:
    from apps.exams.models import Booklet, Result

    org = find_org(number)
    if org is None:
        return Reply(text=tr(lang, "not_found"))
    with tenant_context(org):
        b = Booklet.objects.select_related("student", "exam", "school_class").filter(number=number).first()
        if b is None:
            return Reply(text=tr(lang, "not_found"))
        sub = [[{"text": tr(lang, "subscribe"), "callback_data": sub_callback(org.pk, b.student_id)}]]
        r = Result.objects.select_related("booklet__school_class", "student", "exam").filter(booklet=b).first()
        if r is not None and b.exam.results_published_at:
            return result_message(org, r, lang)
        # Natija hali yo'q: kim ekani (ism, sinf, imtihon) + holat
        who = tr(lang, "who", name=b.student.full_name, cls=b.school_class.name, exam=b.exam.title,
                 date=b.exam.exam_date.strftime("%d.%m.%Y"))
        if r is None and b.exam.results_published_at:
            return Reply(text=who + tr(lang, "absent"), buttons=sub)
        if r is None and b.exam.exam_date > timezone.localdate():
            return Reply(text=who + tr(lang, "not_held"), buttons=sub)
        return Reply(text=who + tr(lang, "not_published"), buttons=sub)


# ---------------------------------------------------------------- Kiruvchi xabarlar
def link_lead_chat(chat: BotChat, code: str) -> Reply:
    """Platforma egasi: saytdagi arizalar shu chatga keladigan qilib bog'lanadi (bir martalik kod)."""
    s = PlatformSettings.load()
    if not code or not s.lead_link_code or not hmac.compare_digest(code, s.lead_link_code):
        return Reply(text="Havola eskirgan. Egasi panelidagi «Arizalar» bo'limidan yangi havola oling.")
    s.lead_chat_id, s.lead_link_code = chat.chat_id, ""
    s.save(update_fields=["lead_chat_id", "lead_link_code", "updated_at"])
    return Reply(text="✅ Tayyor! Saytdan keladigan yangi arizalar shu chatga yuboriladi.")


def handle_text(chat: BotChat, text: str) -> Reply:
    text = (text or "").strip()
    lang = chat.lang
    if text.startswith("/start lead_"):
        return link_lead_chat(chat, text.split("lead_", 1)[1].strip())
    if text.startswith("/start "):
        # Kitobcha muqovasidagi QR: t.me/<bot>?start=<kitobcha raqami> — raqam darhol tekshiriladi
        payload = text.split(" ", 1)[1].strip()
        if re.fullmatch(r"\d{7}", payload):
            text = payload
        else:
            return Reply(text=tr(lang, "start"), buttons=[[{"text": tr(lang, "lang_button"), "callback_data": "lang:?"}]])
    elif text.startswith("/start"):
        return Reply(text=tr(lang, "start"), buttons=[[{"text": tr(lang, "lang_button"), "callback_data": "lang:?"}]])
    if text.startswith("/til") or text.startswith("/lang") or text.startswith("/language"):
        return Reply(text=CHOOSE_LANG, buttons=lang_keyboard())
    if text.startswith("/help"):
        return Reply(text=tr(lang, "help"))
    if text.startswith("/stop"):
        chat.subscriptions.all().delete()
        return Reply(text=tr(lang, "stopped"))
    if text.startswith("/obunalar"):
        subs = list(chat.subscriptions.select_related("organization"))
        if not subs:
            return Reply(text=tr(lang, "no_subs"))
        return Reply(text=tr(lang, "subs", list="\n".join(f"• {s.student_name} — {s.organization.name}" for s in subs)))

    now = timezone.now()
    if chat.blocked_until and chat.blocked_until > now:
        mins = max(1, int((chat.blocked_until - now).total_seconds() // 60) + 1)
        return Reply(text=tr(lang, "blocked", m=mins))
    digits = re.sub(r"\D", "", text)
    if len(digits) != 7:
        return Reply(text=tr(lang, "bad_format"))
    from apps.exams.booklets import is_valid_number

    if not is_valid_number(digits):
        reply = Reply(text=tr(lang, "bad_number"))
    else:
        reply = lookup(digits, lang)
    if reply.text in (tr(lang, "bad_number"), tr(lang, "not_found")):
        chat.failed += 1
        if chat.failed >= MAX_FAILED:
            chat.failed, chat.blocked_until = 0, now + timedelta(minutes=BLOCK_MINUTES)
    else:
        chat.failed = 0
    chat.save(update_fields=["failed", "blocked_until", "last_seen"])
    return reply


def handle_callback(chat: BotChat, data: str) -> tuple[str, Reply | None]:
    """Tugma bosilganda: (qisqa bildirishnoma, yangi xabar yoki None)."""
    from apps.school.models import Student

    if (data or "").startswith("lang:"):
        code = data.split(":", 1)[1]
        if code not in TEXTS:  # «Tilni o'zgartirish» tugmasi — tanlov ro'yxatini ko'rsatamiz
            return "", Reply(text=CHOOSE_LANG, buttons=lang_keyboard())
        chat.lang = code
        chat.save(update_fields=["lang", "last_seen"])
        return tr(code, "lang_set"), Reply(text=tr(code, "start"))

    parts = (data or "").split(":")
    if len(parts) != 4 or parts[0] != "sub":
        return "", None
    _, org_id, student_id, sig = parts
    if not hmac.compare_digest(sig, _sig("sub", org_id, student_id)):
        return "", None
    org = Organization.objects.filter(pk=int(org_id)).first()
    if not org:
        return "", None
    with tenant_context(org):
        st = Student.objects.filter(pk=int(student_id)).first()
        name = st.full_name if st else ""
    with schema_context("public"):
        _, created = BotSubscription.objects.get_or_create(chat=chat, organization=org, student_id=int(student_id),
                                                           defaults={"student_name": name})
    return (tr(chat.lang, "subscribed", name=name) if created else tr(chat.lang, "already")), None


# ---------------------------------------------------------------- Natijalar e'lon qilinganda
def enqueue_results(results) -> int:
    """Obunachilarga yuboriladigan natijalarni navbatga qo'yadi (tenant kontekstida chaqiriladi)."""
    org_id = connection.tenant.pk
    by_student = {r.student_id: r.pk for r in results}
    if not by_student:
        return 0
    n = 0
    with schema_context("public"):
        for sub in BotSubscription.objects.filter(organization_id=org_id, student_id__in=by_student):
            _, created = BotOutbox.objects.get_or_create(chat_id=sub.chat_id, organization_id=org_id,
                                                         result_id=by_student[sub.student_id])
            n += created
    return n
