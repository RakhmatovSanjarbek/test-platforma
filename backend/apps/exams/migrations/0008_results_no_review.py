from django.db import migrations


def forward(apps, schema_editor):
    """Tekshirish bosqichi olib tashlandi: barcha natijalar yakuniy."""
    Result = apps.get_model("exams", "Result")
    Result.objects.exclude(status="ok").update(status="ok")
    Result.objects.exclude(doubtful=[]).update(doubtful=[])


class Migration(migrations.Migration):
    dependencies = [("exams", "0007_exam_results_published_at")]
    operations = [migrations.RunPython(forward, migrations.RunPython.noop)]
