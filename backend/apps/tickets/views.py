
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import User
from .models import Category, Ticket, TicketActivity, TicketAttachment
from .serializers import CategorySerializer, TicketSerializer, TicketActivitySerializer, TicketAttachmentSerializer
from .permissions import IsTicketParticipantOrAdmin
from apps.conversations.models import Conversation
from apps.notifications.tasks import send_ticket_created_email
from apps.notifications.utils import create_and_send_notification
from apps.notifications.models import Notification
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework.throttling import ScopedRateThrottle
import logging
from rest_framework.exceptions import PermissionDenied, ValidationError
from django.utils import timezone
import os
from django.http import FileResponse
from apps.notifications.tasks import send_ticket_assigned_email, send_ticket_status_updated_email
from django.db import transaction

logger = logging.getLogger('tickets')

class CategoryListAPIView(generics.ListAPIView):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    permission_classes = [IsAuthenticated]

class TicketListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = TicketSerializer
    permission_classes = [IsAuthenticated]

    filterset_fields = [
        'status',
        'priority',
        'category',
    ]
    search_fields = [
        'title',
        'description',
    ]
    ordering_fields = [
        'created_at',
        'updated_at',
        'priority',
    ]
    ordering = ['-created_at']
    throttle_scope = 'ticket_create'

    def get_throttles(self):
        if self.request.method == 'POST':
            return [
                AnonRateThrottle(),
                UserRateThrottle(),
                ScopedRateThrottle(),
            ]
        return super().get_throttles()

    def get_queryset(self):
        user = self.request.user
        if user.role == 'ADMIN':
            return Ticket.objects.filter(is_archived=False)
        if user.role == 'CUSTOMER':
            return Ticket.objects.filter(
                created_by=user,
                is_archived=False
            )
        if user.role == 'AGENT':
            return Ticket.objects.filter(
                assigned_to=user,
                is_archived=False
            )
        return Ticket.objects.none()

    def perform_create(self, serializer):
        if self.request.user.role != 'CUSTOMER':
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied(
                "Only customers can create tickets."
            )
        ticket = serializer.save(created_by=self.request.user)
        TicketActivity.objects.create(
            ticket=ticket,
            performed_by=self.request.user,
            action=TicketActivity.Action.CREATED,
            description="Ticket was created."
        )
        logger.info(
            "Ticket created successfully. Ticket ID: %s, User: %s",
            ticket.id,
            self.request.user.username
        )
        send_ticket_created_email.delay(
            ticket.id,
            self.request.user.email,
            ticket.title
        )

class TicketDetailAPIView(generics.RetrieveUpdateAPIView):
    serializer_class = TicketSerializer
    permission_classes = [
        IsAuthenticated,
        IsTicketParticipantOrAdmin
    ]

    def get_queryset(self):
        user = self.request.user
        if user.role == 'ADMIN':
            return Ticket.objects.all()
        if user.role == 'CUSTOMER':
            return Ticket.objects.filter(created_by=user)
        if user.role == 'AGENT':
            return Ticket.objects.filter(assigned_to=user)
        return Ticket.objects.none()

class TicketAssignAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        if request.user.role != 'ADMIN':
            return Response(
                {"detail": "Only admins can assign tickets."},
                status=status.HTTP_403_FORBIDDEN
            )
        ticket = get_object_or_404(Ticket, pk=pk)
        agent_id = request.data.get('agent_id')
        agent = get_object_or_404(
            User,
            pk=agent_id,
            role=User.Role.AGENT
        )
        ticket.assigned_to = agent
        ticket.save(update_fields=['assigned_to', 'updated_at'])
        if agent.email:
            transaction.on_commit(
                lambda: send_ticket_assigned_email.delay(
                    agent.email,
                    ticket.title,
                    ticket.id
                )
            )
        Conversation.objects.get_or_create(
            ticket=ticket
        )
        TicketActivity.objects.create(
            ticket=ticket,
            performed_by=request.user,
            action=TicketActivity.Action.ASSIGNED,
            description=f"Ticket assigned to {agent.username}."
        )
        create_and_send_notification(
            recipient=agent,
            title="New Ticket Assigned",
            message=f"You have been assigned ticket: {ticket.title}",
            notification_type=Notification.NotificationType.TICKET_ASSIGNED
        )
        return Response(
            TicketSerializer(ticket).data,
            status=status.HTTP_200_OK
        )

class TicketStatusAPIView(APIView):
    permission_classes = [
        IsAuthenticated,
        IsTicketParticipantOrAdmin
    ]

    def patch(self, request, pk):
        ticket = get_object_or_404(
            Ticket,
            pk=pk
        )
        self.check_object_permissions(request, ticket)
        new_status = request.data.get('status')
        valid_statuses = Ticket.Status.values
        if new_status not in valid_statuses:
            return Response(
                {"detail": "Invalid ticket status."},
                status=status.HTTP_400_BAD_REQUEST
            )
        ticket.status = new_status
        ticket.save(update_fields=['status', 'updated_at'])
        customer = ticket.created_by
        if customer.email:
            transaction.on_commit(
                lambda: send_ticket_status_updated_email.delay(
                    customer.email,
                    ticket.title,
                    ticket.id,
                    ticket.status
                )
            )
        TicketActivity.objects.create(
            ticket=ticket,
            performed_by=request.user,
            action=TicketActivity.Action.STATUS_CHANGED,
            description=f"Ticket status changed to {ticket.status}."
        )
        return Response(
            TicketSerializer(ticket).data,
            status=status.HTTP_200_OK
        )

class TicketActivityListAPIView(generics.ListAPIView):
    serializer_class = TicketActivitySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ticket_id = self.kwargs['ticket_id']
        ticket = get_object_or_404(
            Ticket,
            id=ticket_id
        )
        user = self.request.user
        if user.role == 'ADMIN':
            return TicketActivity.objects.filter(ticket=ticket)
        if user.role == 'CUSTOMER' and ticket.created_by_id == user.id:
            return TicketActivity.objects.filter(ticket=ticket)
        if user.role == 'AGENT' and ticket.assigned_to_id == user.id:
            return TicketActivity.objects.filter(ticket=ticket)
        raise PermissionDenied("You don't have permission to view this activity.")


class TicketArchiveAPIView(APIView):
    permission_classes = [IsAuthenticated]
    def post(self, request, pk):
        if request.user.role != 'ADMIN':
            raise PermissionDenied("Only admins can archive tickets.")
        ticket = get_object_or_404(Ticket, pk=pk)
        if ticket.is_archived:
            return Response(
                {"message": "Ticket is already archived."},
                status=status.HTTP_400_BAD_REQUEST
            )
        ticket.is_archived = True
        ticket.archived_at = timezone.now()
        ticket.archived_by = request.user
        ticket.save()
        TicketActivity.objects.create(
            ticket=ticket,
            performed_by=request.user,
            action=TicketActivity.Action.UPDATED,
            description="Ticket was archived."
        )
        return Response({"message": "Ticket archived successfully."})


class TicketRestoreAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        if request.user.role != 'ADMIN':
            raise PermissionDenied("Only admins can restore tickets.")
        ticket = get_object_or_404(Ticket, pk=pk)
        if not ticket.is_archived:
            return Response(
                {"message": "Ticket is not archived."},
                status=status.HTTP_400_BAD_REQUEST
            )
        ticket.is_archived = False
        ticket.archived_at = None
        ticket.archived_by = None
        ticket.save()
        TicketActivity.objects.create(
            ticket=ticket,
            performed_by=request.user,
            action=TicketActivity.Action.UPDATED,
            description="Ticket was restored."
        )
        return Response({"message": "Ticket restored successfully."})


class ArchivedTicketListAPIView(generics.ListAPIView):
    serializer_class = TicketSerializer
    permission_classes = [IsAuthenticated]
    def get_queryset(self):
        if self.request.user.role != 'ADMIN':
            raise PermissionDenied(
                "Only admins can view archived tickets."
            )
        return Ticket.objects.filter(
            is_archived=True
        ).order_by('-archived_at')


class TicketAttachmentUploadAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, ticket_id):
        ticket = get_object_or_404(Ticket, id=ticket_id)
        user = request.user
        if user.role == 'ADMIN':
            pass
        elif user.role == 'CUSTOMER' and ticket.created_by_id == user.id:
            pass
        elif user.role == 'AGENT' and ticket.assigned_to_id == user.id:
            pass
        else:
            raise PermissionDenied(
                "You cannot upload attachments to this ticket."
            )
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response(
                {"error": "Please upload a file."},
                status=status.HTTP_400_BAD_REQUEST
            )
        if uploaded_file.size > 5 * 1024 * 1024:
            return Response(
                {"error": "File size cannot exceed 5 MB."},
                status=status.HTTP_400_BAD_REQUEST
            )
        validate_ticket_file(uploaded_file)
        attachment = TicketAttachment.objects.create(
            ticket=ticket,
            uploaded_by=user,
            file=uploaded_file
        )
        serializer = TicketAttachmentSerializer(attachment)
        return Response(
            serializer.data,
            status=status.HTTP_201_CREATED
        )

def can_access_ticket(user, ticket):
    if user.role == 'ADMIN':
        return True
    if user.role == 'CUSTOMER':
        return ticket.created_by_id == user.id
    if user.role == 'AGENT':
        return ticket.assigned_to_id == user.id
    return False

class TicketAttachmentListAPIView(generics.ListAPIView):
    serializer_class = TicketAttachmentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ticket = get_object_or_404(
            Ticket,
            pk=self.kwargs['ticket_id']
        )
        if not can_access_ticket(self.request.user, ticket):
            raise PermissionDenied(
                "You cannot view these attachments."
            )
        return TicketAttachment.objects.filter(
            ticket=ticket
        ).order_by('-uploaded_at')

class TicketAttachmentDownloadAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, attachment_id):
        attachment = get_object_or_404(
            TicketAttachment.objects.select_related('ticket'),
            pk=attachment_id
        )
        if not can_access_ticket(request.user, attachment.ticket):
            raise PermissionDenied(
                "You cannot download this attachment."
            )
        return FileResponse(
            attachment.file.open('rb'),
            as_attachment=True,
            filename=os.path.basename(attachment.file.name)
        )

def validate_ticket_file(uploaded_file):
    allowed_extensions = {
        'pdf', 'png', 'jpg', 'jpeg',
        'doc', 'docx', 'txt'
    }
    extension = os.path.splitext(uploaded_file.name)[1].lower().lstrip('.')
    if extension not in allowed_extensions:
        raise ValidationError({
            'file': 'Unsupported file extension.'
        })
    if uploaded_file.size > 5 * 1024 * 1024:
        raise ValidationError({
            'file': 'File size cannot exceed 5 MB.'
        })
    file_header = uploaded_file.read(8)
    uploaded_file.seek(0)
    signatures = {
        'pdf': lambda data: data.startswith(b'%PDF-'),
        'png': lambda data: data.startswith(b'\x89PNG\r\n\x1a\n'),
        'jpg': lambda data: data.startswith(b'\xff\xd8\xff'),
        'jpeg': lambda data: data.startswith(b'\xff\xd8\xff'),
        'doc': lambda data: data.startswith(b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'),
        'docx': lambda data: data.startswith(b'PK\x03\x04'),
    }
    if extension in signatures:
        if not signatures[extension](file_header):
            raise ValidationError({
                'file': 'File content does not match its extension.'
            })
    elif extension == 'txt':
        try:
            uploaded_file.read().decode('utf-8')
        except UnicodeDecodeError:
            raise ValidationError({
                'file': 'Invalid text file.'
            })
        finally:
            uploaded_file.seek(0)