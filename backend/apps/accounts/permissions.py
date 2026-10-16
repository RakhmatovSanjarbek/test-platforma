from rest_framework.permissions import SAFE_METHODS, BasePermission

from .models import User


class PasswordChanged(BasePermission):
    """Bir martalik parol bilan kirgan foydalanuvchi yangi parol qo'ymaguncha
    faqat `allow_pending_password = True` belgilangan manzillardan foydalanadi."""

    message = "Avval yangi parol o'rnating."

    def has_permission(self, request, view):
        user = request.user
        if not user or not getattr(user, "is_authenticated", False):
            return True  # IsAuthenticated o'zi hal qiladi
        if getattr(view, "allow_pending_password", False):
            return True
        return not user.must_change_password


class HasRole(BasePermission):
    roles: tuple = ()
    message = "Bu amal uchun huquqingiz yo'q."

    def has_permission(self, request, view):
        user = request.user
        if not (user and getattr(user, "is_authenticated", False)):
            return False
        if user.must_change_password:
            self.message = PasswordChanged.message
            return False
        return user.role in self.roles


class IsOwner(HasRole):
    roles = (User.Role.OWNER,)


class IsDirector(HasRole):
    roles = (User.Role.DIRECTOR,)


class IsStaff(HasRole):
    """Direktor yoki administrator: maktab ma'lumotlarini boshqaradi."""

    roles = (User.Role.DIRECTOR, User.Role.ADMIN)


class SchoolDataPermission(IsStaff):
    """Maktab ma'lumotlari (sinf, o'quvchi, fan): administrator boshqaradi,
    direktor faqat ko'radi."""

    def has_permission(self, request, view):
        if not super().has_permission(request, view):
            return False
        if request.method in SAFE_METHODS:
            return True
        if request.user.role != User.Role.ADMIN:
            self.message = "Direktor ma'lumotlarni faqat ko'radi. O'zgartirishlarni administrator kiritadi."
            return False
        return True


class IsTeacher(HasRole):
    roles = (User.Role.TEACHER,)


# Kim kimni yaratadi va boshqaradi
MANAGEABLE_ROLES = {
    User.Role.DIRECTOR: {User.Role.ADMIN},
    User.Role.ADMIN: {User.Role.TEACHER},
}
VIEWABLE_ROLES = {
    User.Role.DIRECTOR: {User.Role.ADMIN, User.Role.TEACHER},
    User.Role.ADMIN: {User.Role.TEACHER},
}
