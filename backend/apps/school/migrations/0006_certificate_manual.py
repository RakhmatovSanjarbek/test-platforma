import django.core.validators
from decimal import Decimal

from django.db import migrations, models


def forward(apps, schema_editor):
    """Qoida (daraja) o'rniga — har bir sertifikatda turi, darajasi va foizi."""
    Cert = apps.get_model("school", "Certificate")
    seen = set()
    for c in Cert.objects.select_related("level__type").order_by("-level__percent"):
        key = (c.student_id, c.subject_id)
        if key in seen:  # bitta fandan bittadan ortiq bo'lsa — eng yuqorisi qoladi
            c.delete()
            continue
        seen.add(key)
        c.name = c.level.type.name
        c.level_text = c.level.name
        c.percent = c.level.percent
        c.save(update_fields=["name", "level_text", "percent"])


class Migration(migrations.Migration):
    dependencies = [("school", "0005_certificate_rules")]

    operations = [
        migrations.AddField("certificate", "name", models.CharField(default="", max_length=60, verbose_name="Sertifikat turi"),
                            preserve_default=False),
        migrations.AddField("certificate", "level_text", models.CharField(blank=True, max_length=40, verbose_name="Daraja")),
        migrations.AddField("certificate", "percent", models.DecimalField(
            decimal_places=2, default=100, max_digits=5, verbose_name="Fan balidan, %",
            validators=[django.core.validators.MinValueValidator(Decimal("0.01")),
                        django.core.validators.MaxValueValidator(100)]), preserve_default=False),
        migrations.RunPython(forward, migrations.RunPython.noop),
        migrations.RemoveField("certificate", "level"),
        migrations.RenameField("certificate", "level_text", "level"),
        migrations.DeleteModel("CertificateLevel"),
        migrations.DeleteModel("CertificateType"),
        migrations.AddConstraint("certificate", models.UniqueConstraint(fields=("student", "subject"),
                                                                        name="uniq_certificate_per_subject")),
    ]
