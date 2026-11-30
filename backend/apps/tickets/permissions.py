
from rest_framework.permissions import BasePermission, SAFE_METHODS

class IsTicketParticipantOrAdmin(BasePermission):
    def has_object_permission(self, request, view, obj):
        user = request.user
        if user.role == 'ADMIN':
            return True
        if request.method in SAFE_METHODS:
            return (
                obj.created_by_id == user.id
                or obj.assigned_to_id == user.id
            )
        return (
            user.role == 'AGENT'
            and obj.assigned_to_id == user.id
        )