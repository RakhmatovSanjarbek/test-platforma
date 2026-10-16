"""7-bosqich: xotira nazorati (arxiv, rasmlarni o'chirish, avtomatik tozalash) va skaner qurilmalari chegarasi."""
import io
import zipfile

from django.db import connection
from django.test import override_settings

from apps.exams.models import Exam, Result, ScannerDevice

from . import test_phase4
from .test_phase4 import as_photo, draw_marks


@override_settings(BOT_PDF=False)
class StorageTests(test_phase4.ScanFlowTests):
    def test_usage_archive_and_purge(self):
        self.prepare()
        k = self.key
        self.assertEqual(self.upload(as_photo(draw_marks({1: k[0]}))).status_code, 201)
        r = Result.objects.get()
        self.assertGreater(r.image_bytes, 1000)
        d = self.c.get("/api/storage", **self.hd).json()  # direktor ko'radi
        self.assertEqual(d["usage"]["scans"], r.image_bytes)
        self.assertGreater(d["usage"]["database"], 0)
        ex = next(e for e in d["exams"] if e["id"] == self.exam_id)
        self.assertEqual((ex["results"], ex["images"], ex["bytes"]), (1, 1, r.image_bytes))

        z = self.c.get(f"/api/exams/{self.exam_id}/archive.zip", **self.ha)
        self.assertEqual(z.status_code, 200)
        names = zipfile.ZipFile(io.BytesIO(z.content)).namelist()
        self.assertIn("natijalar.xlsx", names)
        self.assertTrue(any(n.startswith("titullar/") and n.endswith(".jpg") for n in names))

        self.assertEqual(self.post(f"/api/exams/{self.exam_id}/purge-images", {"confirm": True}, self.hd).status_code, 403)
        self.assertEqual(self.post(f"/api/exams/{self.exam_id}/purge-images", {}, self.ha).status_code, 400)
        res = self.post(f"/api/exams/{self.exam_id}/purge-images", {"confirm": True}, self.ha)
        self.assertEqual(res.json()["images"], 1)
        r.refresh_from_db()
        self.assertEqual((r.image.name, r.image_bytes), ("", 0))
        self.assertIsNotNone(Exam.objects.get(pk=self.exam_id).images_purged_at)
        self.assertEqual(r.correct, 1)  # natija saqlanadi
        self.assertEqual(self.c.get(f"/api/results/{r.id}", **self.ha).json()["image"], None)

    def test_auto_purge_when_full(self):
        from apps.exams import storage

        self.prepare()
        k = self.key
        self.upload(as_photo(draw_marks({1: k[0]})))
        old = Exam.objects.get(pk=self.exam_id)
        Exam.objects.filter(pk=old.pk).update(exam_date=old.exam_date.replace(year=old.exam_date.year - 1))
        newer = Exam.objects.create(title="Yangi", exam_date=old.exam_date, deadline=old.deadline)
        # Kvota hozirgi hajmdan sal ko'p — yangi rasm sig'maydi
        connection.tenant.storage_quota_mb = 0  # 0 — chegara yo'q (o'chirilmaydi)
        self.assertEqual(storage.make_room(10 ** 9, keep_exam_id=newer.id), [])
        connection.tenant.storage_quota_mb = 1
        u = storage.usage()
        need = u["quota"] - u["total"] + 1  # aynan to'lib qoladigan hajm
        done = storage.make_room(max(need, 1), keep_exam_id=newer.id)
        if u["total"] - Result.objects.get().image_bytes < u["quota"]:
            self.assertEqual(done[0]["images"], 1)
            self.assertEqual(Result.objects.get().image_bytes, 0)
        from apps.audit.models import AuditLog
        self.assertEqual(AuditLog.objects.filter(action="storage.auto_purged").exists(), bool(done))


@override_settings(BOT_PDF=False)
class DeviceLimitTests(test_phase4.ScanFlowTests):
    def test_scanner_device_limit(self):
        self.prepare()
        k = self.key
        connection.tenant.max_devices = 2
        connection.tenant.save(update_fields=["max_devices"])
        photo = as_photo(draw_marks({1: k[0]}))
        self.assertEqual(self.upload(photo, device="bad").status_code, 400)  # qurilma kaliti yo'q/noto'g'ri
        self.assertEqual(self.upload(photo, device="phone-aaaaaaaaaaaaaaaa").status_code, 201)
        self.assertEqual(self.upload(photo, device="phone-bbbbbbbbbbbbbbbb").status_code, 409)  # takror, lekin qurilma qo'shildi
        r = self.upload(photo, device="phone-cccccccccccccccc")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()["code"], "device_limit")
        self.assertEqual(ScannerDevice.objects.count(), 2)
        lst = self.c.get("/api/scanner-devices", HTTP_X_SCANNER_DEVICE="phone-aaaaaaaaaaaaaaaa", **self.hd).json()
        self.assertEqual(lst["limit"], 2)
        self.assertEqual([d["current"] for d in lst["devices"]].count(True), 1)
        self.assertEqual(lst["devices"][-1]["scans"], 1)
        did = next(d["id"] for d in lst["devices"] if not d["current"])
        self.assertEqual(self.c.delete(f"/api/scanner-devices/{did}", **self.hd).status_code, 403)
        self.assertEqual(self.c.delete(f"/api/scanner-devices/{did}", **self.ha).status_code, 204)
        self.assertNotEqual(self.upload(photo, device="phone-cccccccccccccccc").status_code, 403)


for cls in (StorageTests, DeviceLimitTests):
    for _name in dir(test_phase4.ScanFlowTests):
        if _name.startswith("test_") and _name not in cls.__dict__:
            setattr(cls, _name, None)
