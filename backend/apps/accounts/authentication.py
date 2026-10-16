from django.db import connection
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.tokens import RefreshToken


class TenantJWTAuthentication(JWTAuthentication):
    """JWT tekshiruvi + tashkilot va seans tekshiruvi.

    - Token qaysi tashkilot (sxema) uchun berilgan bo'lsa, faqat o'sha yerda ishlaydi.
      Turli sxemalarda foydalanuvchi id lari takrorlanishi mumkin, shuning uchun bu shart.
    - Parol almashsa yoki tiklansa, token_version oshadi va eski tokenlar yaroqsiz bo'ladi.
    """

    def get_user(self, validated_token):
        if validated_token.get("schema") != connection.schema_name:
            raise AuthenticationFailed("Token bu tashkilot uchun emas.", code="wrong_tenant")
        user = super().get_user(validated_token)
        if validated_token.get("tv") != user.token_version:
            raise AuthenticationFailed("Seans yopilgan. Qaytadan kiring.", code="session_revoked")
        return user


def issue_refresh_token(user) -> RefreshToken:
    refresh = RefreshToken.for_user(user)
    refresh["schema"] = connection.schema_name
    refresh["tv"] = user.token_version
    refresh["role"] = user.role
    return refresh
