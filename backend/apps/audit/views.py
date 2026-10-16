from rest_framework import serializers
from rest_framework.generics import ListAPIView

from apps.accounts.permissions import HasRole
from apps.accounts.models import User

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = ["id", "user_label", "action", "object_type", "object_label", "details", "ip", "created_at"]


class CanViewAudit(HasRole):
    roles = (User.Role.OWNER, User.Role.DIRECTOR)


class AuditLogList(ListAPIView):
    serializer_class = AuditLogSerializer
    permission_classes = [CanViewAudit]

    def get_queryset(self):
        qs = AuditLog.objects.all()
        action = self.request.query_params.get("action")
        if action:
            qs = qs.filter(action=action)
        return qs
