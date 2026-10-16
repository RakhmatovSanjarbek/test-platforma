import getpass
import os

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django_tenants.utils import schema_context

from apps.accounts.models import User
from apps.organizations.models import Domain, Organization


class Command(BaseCommand):
    help = "Birinchi ishga tushirish: public sxema va platforma egasi akkaunti."

    def add_arguments(self, parser):
        parser.add_argument("--owner-username", default=os.environ.get("OWNER_USERNAME", "owner"))
        parser.add_argument("--owner-password", default=os.environ.get("OWNER_PASSWORD"))
        parser.add_argument("--owner-first-name", default="Platforma")
        parser.add_argument("--owner-last-name", default="Egasi")

    def handle(self, *args, **opts):
        public, created = Organization.objects.get_or_create(
            schema_name="public", defaults={"name": "Platforma", "slug": "public"}
        )
        Domain.objects.get_or_create(domain=settings.BASE_DOMAIN, defaults={"tenant": public, "is_primary": True})
        if created:
            self.stdout.write(self.style.SUCCESS(f"Public sxema: {settings.BASE_DOMAIN}"))

        with schema_context("public"):
            username = opts["owner_username"].lower()
            if User.objects.filter(username=username).exists():
                self.stdout.write(f"Egasi akkaunti bor: {username}")
                return
            password = opts["owner_password"]
            if not password:
                password = getpass.getpass("Egasi uchun parol: ")
            if len(password) < 10:
                raise CommandError("Egasi paroli kamida 10 belgi bo'lsin.")
            User.objects.create_superuser(
                username, password, first_name=opts["owner_first_name"], last_name=opts["owner_last_name"]
            )
        self.stdout.write(self.style.SUCCESS(f"Egasi akkaunti yaratildi: {username}"))
