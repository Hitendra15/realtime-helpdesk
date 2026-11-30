
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied
from apps.tickets.models import Ticket
from .models import Conversation, Message , MessageRead
from .serializers import (
    ConversationSerializer,
    MessageSerializer,
)
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status


class ConversationListAPIView(generics.ListAPIView):
    serializer_class = ConversationSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        user = self.request.user
        queryset = Conversation.objects.select_related(
            'ticket',
            'ticket__created_by',
            'ticket__assigned_to',
        )
        if user.role == 'ADMIN':
            return queryset
        if user.role == 'CUSTOMER':
            return queryset.filter(ticket__created_by=user)
        if user.role == 'AGENT':
            return queryset.filter(ticket__assigned_to=user)
        return Conversation.objects.none()


class MessageListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = MessageSerializer
    permission_classes = [IsAuthenticated]

    def get_conversation(self):
        user = self.request.user
        conversation = get_object_or_404(
            Conversation.objects.select_related(
                'ticket',
                'ticket__created_by',
                'ticket__assigned_to',
            ),
            pk=self.kwargs['conversation_id'],
        )
        ticket = conversation.ticket
        if user.role == 'ADMIN':
            return conversation
        if (
            user.role == 'CUSTOMER'
            and ticket.created_by_id == user.id
        ):
            return conversation
        if (
            user.role == 'AGENT'
            and ticket.assigned_to_id == user.id
        ):
            return conversation
        raise PermissionDenied(
            "You are not allowed to access this conversation."
        )

    def get_queryset(self):
        conversation = self.get_conversation()
        return Message.objects.filter(
            conversation=conversation
        ).select_related('sender')

    def perform_create(self, serializer):
        conversation = self.get_conversation()
        if not conversation.is_active:
            raise PermissionDenied(
                "This conversation is closed."
            )
        if self.request.user.role == 'ADMIN':
            raise PermissionDenied(
                "Admins cannot send chat messages."
            )
        serializer.save(
            conversation=conversation,
            sender=self.request.user,
        )


class MarkMessagesReadAPIView(APIView):
    permission_classes = [IsAuthenticated]
    def post(self, request, conversation_id):
        message_view = MessageListCreateAPIView()
        message_view.request = request
        message_view.kwargs = {
            'conversation_id': conversation_id
        }
        conversation = message_view.get_conversation()
        unread_messages = Message.objects.filter(
            conversation=conversation
        ).exclude(
            sender=request.user
        ).exclude(
            read_receipts__user=request.user
        )
        receipts = [
            MessageRead(
                message=message,
                user=request.user
            )
            for message in unread_messages
        ]
        MessageRead.objects.bulk_create(
            receipts,
            ignore_conflicts=True
        )
        return Response(
            {
                'message': 'Messages marked as read.',
                'conversation_id': conversation.id,
                'read_count': len(receipts)
            },
            status=status.HTTP_200_OK
        )