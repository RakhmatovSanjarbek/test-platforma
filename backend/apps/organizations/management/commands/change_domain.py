"""Asosiy domenni almashtirish (masalan Mac'dagi «localhost» bazasini serverga ko'chirganda):

    python manage.py change_domain localhost testplatforma.uz

«localhost» → «testplatforma.uz», «odil-school.localhost» → «odil-school.testplatforma.uz».
"""
from django.core.management.base import BaseCommand
from django_tenants.utils import schema_context

from apps.organizations.models import Domain


class Command(BaseCommand):
    help = "Tashkilotlar manzilini yangi asosiy domenga ko'chiradi."

    def add_arguments(self, parser):
        parser.add_argument("old")
        parser.add_argument("new")

    def handle(self, *args, old, new, **opts):
        old, new = old.strip().lower().strip("."), new.strip().lower().strip(".")
        n = 0
        with schema_context("public"):
            for d in Domain.objects.all():
                if d.domain == old:
                    d.domain = new
                elif d.domain.endswith("." + old):
                    d.domain = d.domain[: -len(old)] + new
                else:
                    continue
                d.save(update_fields=["domain"])
                n += 1
                self.stdout.write(f"  {d.domain}")
        self.stdout.write(self.style.SUCCESS(f"{n} ta manzil yangilandi."))
