"""Telegram botni ishga tushirish (long polling): python manage.py run_bot

Token: egasi panelidagi «Sozlamalar» → «Telegram bot» yoki TELEGRAM_BOT_TOKEN muhit o'zgaruvchisi.
Bot bitta jarayonda ham xabarlarga javob beradi, ham e'lon qilingan natijalarni obunachilarga yuboradi.
"""
import logging
import os
import time

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone
from django_tenants.utils import schema_context, tenant_context

from apps.bot.models import BotChat, BotOutbox
from apps.bot.service import Reply, handle_callback, handle_text, lang_of, result_message
from apps.bot.telegram import Telegram, TelegramError
from apps.organizations.models import PlatformSettings

log = logging.getLogger("bot")


def send(tg: Telegram, chat_id: int, reply: Reply):
    markup = {"inline_keyboard": reply.buttons} if reply.buttons else None
    if reply.document:
        name, content = reply.document
        tg.upload("sendDocument", "document", name, content, "application/pdf", chat_id=str(chat_id),
                  caption=reply.text[:1024], parse_mode="HTML", reply_markup=markup)
    else:
        tg.call("sendMessage", chat_id=chat_id, text=reply.text, parse_mode="HTML", reply_markup=markup,
                disable_web_page_preview=True)


def chat_for(user: dict, chat_id: int) -> BotChat:
    chat, _ = BotChat.objects.get_or_create(chat_id=chat_id, defaults={
        "first_name": (user.get("first_name") or "")[:120], "username": (user.get("username") or "")[:64],
        "lang": lang_of(user.get("language_code"))})
    return chat


class Command(BaseCommand):
    help = "Telegram botni ishga tushiradi"

    def handle(self, *args, **opts):
        token = self.wait_token()
        tg = Telegram(token)
        me = tg.call("getMe")
        self.set_commands(tg)
        self.stdout.write(self.style.SUCCESS(f"Bot ishga tushdi: @{me['username']}. To'xtatish: Ctrl+C"))
        offset = None
        while True:
            try:
                updates = tg.call("getUpdates", offset=offset, timeout=20, allowed_updates=["message", "callback_query"])
            except TelegramError as e:
                log.warning("getUpdates: %s", e)
                time.sleep(3)
                continue
            close_old_connections()
            with schema_context("public"):
                for u in updates:
                    offset = u["update_id"] + 1
                    try:
                        self.process(tg, u)
                    except Exception:  # noqa: BLE001 — bitta xabar butun botni to'xtatmasin
                        log.exception("Xabarni qayta ishlashda xato")
                self.flush_outbox(tg)

    def wait_token(self) -> str:
        """Token kiritilguncha kutamiz (serverda konteyner qayta-qayta o'chib-yonmasin)."""
        warned = False
        while True:
            close_old_connections()
            with schema_context("public"):
                token = os.environ.get("TELEGRAM_BOT_TOKEN") or PlatformSettings.load().bot_token
            if token:
                return token
            if not warned:
                self.stderr.write("Bot tokeni yo'q. Egasi panelida «Sozlamalar» → «Telegram bot» bo'limiga kiriting — "
                                  "bot o'zi ishga tushadi.")
                warned = True
            time.sleep(30)

    def set_commands(self, tg: Telegram):
        """Telegram menyusidagi buyruqlar (foydalanuvchi ilovasi tiliga qarab)."""
        menus = {
            None: [("start", "Boshlash"), ("til", "Tilni o'zgartirish"), ("obunalar", "Obunalarim"),
                   ("stop", "Obunalarni bekor qilish"), ("help", "Yordam")],
            "ru": [("start", "Начать"), ("til", "Сменить язык"), ("obunalar", "Мои подписки"),
                   ("stop", "Отменить подписки"), ("help", "Помощь")],
        }
        for code, items in menus.items():
            try:
                tg.call("setMyCommands", commands=[{"command": c, "description": d} for c, d in items], language_code=code)
            except TelegramError as e:
                log.warning("setMyCommands: %s", e)

    def process(self, tg: Telegram, u: dict):
        if "message" in u:
            m = u["message"]
            if m.get("chat", {}).get("type") != "private" or "text" not in m:
                return
            chat = chat_for(m.get("from", {}), m["chat"]["id"])
            send(tg, chat.chat_id, handle_text(chat, m["text"]))
        elif "callback_query" in u:
            cq = u["callback_query"]
            chat = chat_for(cq.get("from", {}), cq["from"]["id"])
            text, reply = handle_callback(chat, cq.get("data", ""))
            tg.call("answerCallbackQuery", callback_query_id=cq["id"], text=text[:190] or None,
                    show_alert=bool(text) and reply is None)
            if reply:
                send(tg, chat.chat_id, reply)

    def flush_outbox(self, tg: Telegram):
        from apps.exams.models import Result

        for item in BotOutbox.objects.filter(sent_at__isnull=True, attempts__lt=5).select_related("organization", "chat")[:20]:
            try:
                with tenant_context(item.organization):
                    r = Result.objects.select_related("booklet__school_class", "student", "exam").filter(pk=item.result_id).first()
                    reply = result_message(item.organization, r, item.chat.lang) if r and r.exam.results_published_at else None
                if reply:
                    send(tg, item.chat_id, reply)
                item.sent_at = timezone.now()
                item.error = ""
            except TelegramError as e:
                item.attempts += 1
                item.error = str(e)[:300]
            item.save()
