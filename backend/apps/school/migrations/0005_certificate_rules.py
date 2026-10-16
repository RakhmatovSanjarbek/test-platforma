import django.core.validators
import django.db.models.deletion
from django.db import migrations, models

DEFAULTS = [
    ("Milliy sertifikat", [("A+", 100), ("A", 100)]),
    ("CEFR", [("C2", 100), ("C1", 100), ("B2", 100), ("B1", 75)]),
    ("IELTS", [("5.5 – 9.0", 100), ("4.0 – 5.0", 75)]),
]
KIND_NAMES = {"national": "Milliy sertifikat", "cefr": "CEFR", "ielts": "IELTS", "other": "Boshqa"}


def forward(apps, schema_editor):
    """Boshlang'ich qoidalar + avval kiritilgan sertifikatlarni qoidalarga bog'lash."""
    Type = apps.get_model("school", "CertificateType")
    Level = apps.get_model("school", "CertificateLevel")
    Cert = apps.get_model("school", "Certificate")
    for i, (name, levels) in enumerate(DEFAULTS):
        t = Type.objects.create(name=name, order=i)
        for j, (lvl, pct) in enumerate(levels):
            Level.objects.create(type=t, name=lvl, percent=pct, order=j)
    for c in Cert.objects.all():
        tname = KIND_NAMES.get(c.kind, "Boshqa")
        t, _ = Type.objects.get_or_create(name=tname, defaults={"order": 9})
        lvl = Level.objects.filter(type=t, name=c.old_level, percent=c.percent).first()
        if lvl is None:
            name = c.old_level if not Level.objects.filter(type=t, name=c.old_level).exists() else f"{c.old_level} ({c.percent}%)"
            lvl = Level.objects.create(type=t, name=name[:40], percent=c.percent, order=50)
        c.level_ref = lvl
        c.save(update_fields=["level_ref"])


class Migration(migrations.Migration):
    dependencies = [("school", "0004_certificates")]

    operations = [
        migrations.CreateModel(
            name="CertificateType",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=60, unique=True, verbose_name="Nomi")),
                ("order", models.PositiveSmallIntegerField(default=0)),
            ],
            options={"ordering": ["order", "name"]},
        ),
        migrations.CreateModel(
            name="CertificateLevel",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=40, verbose_name="Daraja")),
                ("percent", models.PositiveSmallIntegerField(validators=[django.core.validators.MinValueValidator(1),
                                                                        django.core.validators.MaxValueValidator(100)])),
                ("order", models.PositiveSmallIntegerField(default=0)),
                ("type", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="levels",
                                           to="school.certificatetype")),
            ],
            options={"ordering": ["type__order", "type__name", "order", "-percent", "name"]},
        ),
        migrations.AddConstraint(
            model_name="certificatelevel",
            constraint=models.UniqueConstraint(fields=("type", "name"), name="uniq_certificate_level"),
        ),
        migrations.RenameField("certificate", "level", "old_level"),
        migrations.AddField(
            model_name="certificate", name="level_ref",
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, related_name="certificates",
                                    to="school.certificatelevel"),
        ),
        migrations.RunPython(forward, migrations.RunPython.noop),
        migrations.RemoveField("certificate", "kind"),
        migrations.RemoveField("certificate", "old_level"),
        migrations.RemoveField("certificate", "percent"),
        migrations.RenameField("certificate", "level_ref", "level"),
        migrations.AlterField(
            model_name="certificate", name="level",
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="certificates",
                                    to="school.certificatelevel"),
        ),
        migrations.AlterModelOptions(
            name="certificate", options={"ordering": ["student__last_name", "student__first_name", "subject__name"]},
        ),
    ]
