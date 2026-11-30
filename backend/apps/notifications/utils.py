from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from .models import Notification


def create_and_send_notification(
        recipient,
        title,
        message,
        notification_type
    ):
    notification = Notification.objects.create(
        recipient=recipient,
        title=title,
        message=message,
        notification_type=notification_type
    )
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        f'user_notifications_{recipient.id}',
        {
            'type': 'send_notification',
            'notification': {
                'id': notification.id,
                'title': notification.title,
                'message': notification.message,
                'notification_type': notification.notification_type,
                'is_read': notification.is_read,
                'created_at': notification.created_at.isoformat()
            }
        }
    )
    return notification