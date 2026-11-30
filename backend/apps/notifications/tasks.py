from celery import shared_task
from django.core.mail import send_mail
from apps.tickets.models import Ticket
from django.conf import settings

@shared_task
def send_test_email():
    send_mail(
        subject='Celery Test Email',
        message='Hello! Celery background task is working.',
        from_email=None,
        recipient_list=['customer@example.com'],
        fail_silently=False,
    )
    return 'Email sent successfully'

@shared_task
def send_ticket_created_email(ticket_id, user_email, ticket_title):
    send_mail(
        subject=f"Ticket Created: {ticket_title}",
        message=f"""
        Hello!

        Your support ticket has been created successfully.

        Ticket ID: {ticket_id}
        Title: {ticket_title}

        Our support team will contact you soon.

        Thank you.
        Support Team
        """,
        from_email=None,
        recipient_list=[user_email],
        fail_silently=False,
    )
    return f"Ticket email sent to {user_email}"


@shared_task
def check_pending_tickets():
    pending_count = Ticket.objects.filter(
        status__in=['OPEN', 'IN_PROGRESS']
    ).count()
    print(f"Total pending tickets: {pending_count}")
    return pending_count

@shared_task
def send_ticket_assigned_email(agent_email, ticket_title, ticket_id):
    subject = f"New Ticket Assigned: #{ticket_id}"
    message = (
        f"Hello,\n\n"
        f"A new ticket has been assigned to you.\n\n"
        f"Ticket ID: {ticket_id}\n"
        f"Title: {ticket_title}\n\n"
        f"Please log in to your support dashboard to review it."
    )
    send_mail(
        subject,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [agent_email],
        fail_silently=False,
    )


@shared_task
def send_ticket_status_updated_email(
        customer_email, ticket_title, ticket_id, new_status
    ):
    subject = f"Ticket Status Updated: #{ticket_id}"
    message = (
        f"Hello,\n\n"
        f"The status of your ticket has been updated.\n\n"
        f"Ticket ID: {ticket_id}\n"
        f"Title: {ticket_title}\n"
        f"New Status: {new_status}\n\n"
        f"Thank you for contacting support."
    )
    send_mail(
        subject,
        message,
        settings.DEFAULT_FROM_EMAIL,
        [customer_email],
        fail_silently=False,
    )