"""Natija varaqasini PDF qilish: veb-sahifadagi rangli varaqni brauzersiz Chromium (Playwright) bilan chop etamiz.

Playwright o'rnatilmagan bo'lsa (yoki xato bo'lsa) None qaytadi — bot shunda faqat havola yuboradi.
O'rnatish: pip install playwright && playwright install chromium
"""
from __future__ import annotations

import logging
import os
from pathlib import Path

from django.conf import settings

log = logging.getLogger(__name__)


def _cache_path(org, result) -> Path:
    stamp = int(result.updated_at.timestamp())
    return Path(settings.MEDIA_ROOT) / "public" / "result-pdfs" / org.schema_name / f"{result.pk}-{stamp}.pdf"


def result_pdf(org, result, url: str) -> bytes | None:
    path = _cache_path(org, result)
    if path.exists():
        return path.read_bytes()
    pdf = render_url(url + ("&" if "?" in url else "?") + "pdf=1")
    if pdf:
        path.parent.mkdir(parents=True, exist_ok=True)
        for old in path.parent.glob(f"{result.pk}-*.pdf"):
            old.unlink(missing_ok=True)
        path.write_bytes(pdf)
    return pdf


def render_url(url: str) -> bytes | None:
    if not getattr(settings, "BOT_PDF", True):
        return None
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return None
    try:
        with sync_playwright() as p:
            exe = os.environ.get("PDF_CHROMIUM_PATH") or None
            browser = p.chromium.launch(executable_path=exe, args=["--no-sandbox"])
            try:
                page = browser.new_page(ignore_https_errors=True)
                page.goto(url, wait_until="networkidle", timeout=30000)
                page.wait_for_selector(".sheet.result", timeout=15000)
                page.emulate_media(media="print")
                return page.pdf(prefer_css_page_size=True, print_background=True)
            finally:
                browser.close()
    except Exception as e:  # noqa: BLE001 — PDF bo'lmasa ham bot havola bilan ishlaydi
        log.warning("Natija PDF yaratilmadi: %s", e)
        return None
