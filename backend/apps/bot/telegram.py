"""Telegram Bot API uchun kichik mijoz (faqat standart kutubxona)."""
from __future__ import annotations

import json
import os
import uuid
import urllib.error
import urllib.request


class TelegramError(Exception):
    pass


class Telegram:
    def __init__(self, token: str, timeout: int = 40):
        api = os.environ.get("TELEGRAM_API_BASE", "https://api.telegram.org")  # sinov yoki o'z Bot API serveri uchun
        self.base = f"{api}/bot{token}/"
        self.timeout = timeout

    def call(self, method: str, **params):
        data = json.dumps({k: v for k, v in params.items() if v is not None}).encode()
        req = urllib.request.Request(self.base + method, data=data, headers={"Content-Type": "application/json"})
        return self._send(req)

    def upload(self, method: str, field: str, filename: str, content: bytes, mime: str, **params):
        """multipart/form-data bilan fayl yuborish (sendDocument, sendPhoto)."""
        boundary = uuid.uuid4().hex
        parts = []
        for k, v in params.items():
            if v is None:
                continue
            if not isinstance(v, str):
                v = json.dumps(v)
            parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n'
                         f"Content-Type: text/plain; charset=utf-8\r\n\r\n{v}\r\n".encode())
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{filename}"\r\n'
                     f"Content-Type: {mime}\r\n\r\n".encode() + content + b"\r\n")
        parts.append(f"--{boundary}--\r\n".encode())
        req = urllib.request.Request(self.base + method, data=b"".join(parts),
                                     headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
        return self._send(req)

    def _send(self, req):
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                body = json.loads(r.read())
        except urllib.error.HTTPError as e:
            try:
                body = json.loads(e.read())
            except ValueError:
                raise TelegramError(f"HTTP {e.code}")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            raise TelegramError(str(e))
        if not body.get("ok"):
            raise TelegramError(body.get("description", "Telegram xatosi"))
        return body["result"]
