"""Telegram bot (bitta umumiy bot). Hammasi public sxemada: bot qaysi tashkilotga murojaat qilishni
kitobcha raqami orqali topadi."""
from django.db import models


class BookletIndex(models.Model):
    """Kitobcha raqami → tashkilot. Raqamlar barcha tashkilotlar bo'yicha yagona."""

    number = models.CharField(max_length=7, primary_key=True)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")


class BotChat(models.Model):
    """Botga yozgan foydalanuvchi (o'quvchi yoki ota-ona)."""

    chat_id = models.BigIntegerField(primary_key=True)
    first_name = models.CharField(max_length=120, blank=True)
    username = models.CharField(max_length=64, blank=True)
    lang = models.CharField(max_length=8, default="uz")
    failed = models.PositiveSmallIntegerField(default=0)  # ketma-ket noto'g'ri raqamlar
    blocked_until = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now=True)


class BotSubscription(models.Model):
    """Obuna: o'quvchining keyingi natijalari e'lon qilinganda bot o'zi yuboradi."""

    chat = models.ForeignKey(BotChat, on_delete=models.CASCADE, related_name="subscriptions")
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    student_id = models.IntegerField()
    student_name = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["chat", "organization", "student_id"], name="uniq_bot_sub")]


class BotOutbox(models.Model):
    """Yuborilishi kerak bo'lgan natijalar (natijalar e'lon qilinganda obunachilarga)."""

    chat = models.ForeignKey(BotChat, on_delete=models.CASCADE, related_name="+")
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    result_id = models.IntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    error = models.CharField(max_length=300, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["chat", "organization", "result_id"], name="uniq_bot_outbox")]
