import json
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.core.exceptions import ObjectDoesNotExist
from .models import Conversation, Message, MessageRead
from apps.notifications.utils import create_and_send_notification
from apps.notifications.models import Notification


class ChatConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.conversation_id = self.scope['url_route']['kwargs']['conversation_id']
        self.user = self.scope['user']
        print("CONSUMER USER:", self.user)
        print("CONSUMER AUTHENTICATED:", self.user.is_authenticated)
        if self.user.is_authenticated:
            print("CONSUMER ROLE:", self.user.role)
        if not self.user.is_authenticated:
            await self.close(code=4401)
            return
        allowed = await self.user_can_access_conversation()
        if not allowed:
            await self.close(code=4403)
            return
        self.room_group_name = f'conversation_{self.conversation_id}'
        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )
        await self.accept()
        await self.send_json({
            'type': 'connection_established',
            'message': 'Connected to chat successfully.'
        })

    async def disconnect(self, close_code):
        if hasattr(self, 'room_group_name'):
            await self.channel_layer.group_discard(
                self.room_group_name,
                self.channel_name
            )

    async def receive_json(self, content, **kwargs):
        event_type = content.get('type')
        if event_type == 'mark_read':
            await self.mark_read(content)
            return
        message_content = content.get('message', '').strip()
        if not message_content:
            await self.send_json({
                'type': 'error',
                'message': 'Message cannot be empty.'
            })
            return
        if len(message_content) > 5000:
            await self.send_json({
                'type': 'error',
                'message': 'Message cannot exceed 5000 characters.'
            })
            return
        message = await self.save_message(message_content)
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'chat_message',
                'message': message['message'],
                'sender': message['sender'],
                'sender_id': message['sender_id'],
                'created_at': message['created_at'],
            }
        )

    async def chat_message(self, event):
        await self.send_json({
            'type': 'chat_message',
            'message': event['message'],
            'sender': event['sender'],
            'sender_id': event['sender_id'],
            'created_at': event['created_at'],
        })

    @database_sync_to_async
    def user_can_access_conversation(self):
        try:
            conversation = Conversation.objects.select_related(
                'ticket',
                'ticket__created_by',
                'ticket__assigned_to',
            ).get(pk=self.conversation_id)
            ticket = conversation.ticket
            if self.user.role == 'ADMIN':
                return True
            if (
                self.user.role == 'CUSTOMER'
                and ticket.created_by_id == self.user.id
            ):
                return True
            if (
                self.user.role == 'AGENT'
                and ticket.assigned_to_id == self.user.id
            ):
                return True
            return False
        except Conversation.DoesNotExist:
            return False

    @database_sync_to_async
    def save_message(self, content):
        conversation = Conversation.objects.select_related(
            'ticket__created_by',
            'ticket__assigned_to'
        ).get(id=self.conversation_id)
        message = Message.objects.create(
            conversation=conversation,
            sender=self.user,
            content=content
        )
        if self.user.id == conversation.ticket.created_by_id:
            recipient = conversation.ticket.assigned_to
        else:
            recipient = conversation.ticket.created_by
        if recipient:
            create_and_send_notification(
                recipient=recipient,
                title="New Chat Message",
                message=f"New message on ticket: {conversation.ticket.title}",
                notification_type=Notification.NotificationType.NEW_MESSAGE
            )
        return {
            'id': message.id,
            'sender': self.user.username,
            'content': message.content,
            'created_at': message.created_at.isoformat()
        }

    async def mark_read(self, content):
        message_ids = content.get('message_ids', [])
        if not isinstance(message_ids, list) or not message_ids:
            await self.send_json({
                'type': 'error',
                'message': 'Please provide message IDs.'
            })
            return
        if len(message_ids) > 100:
            await self.send_json({
                'type': 'error',
                'message': 'Maximum 100 messages can be marked at once.'
            })
            return
        if any(
            isinstance(message_id, bool)
            or not isinstance(message_id, int)
            or message_id <= 0
            for message_id in message_ids
        ):
            await self.send_json({
                'type': 'error',
                'message': 'Invalid message IDs.'
            })
            return
        read_data = await self.save_read_receipts(message_ids)
        if not read_data:
            return
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'messages_read',
                'message_ids': read_data['message_ids'],
                'reader_id': read_data['reader_id'],
                'reader': read_data['reader'],
            }
        )

    async def messages_read(self, event):
        await self.send_json({
            'type': 'messages_read',
            'message_ids': event['message_ids'],
            'reader_id': event['reader_id'],
            'reader': event['reader'],
        })

    @database_sync_to_async
    def save_read_receipts(self, message_ids):
        messages = Message.objects.filter(
            id__in=message_ids,
            conversation_id=self.conversation_id
        ).exclude(
            sender_id=self.user.id
        )
        existing_ids = set(
            MessageRead.objects.filter(
                message__in=messages,
                user=self.user
            ).values_list('message_id', flat=True)
        )
        new_receipts = [
            MessageRead(message_id=message_id, user=self.user)
            for message_id in message_ids
            if message_id not in existing_ids
        ]
        valid_ids = set(messages.values_list('id', flat=True))
        new_receipts = [
            receipt for receipt in new_receipts
            if receipt.message_id in valid_ids
        ]
        MessageRead.objects.bulk_create(
            new_receipts,
            ignore_conflicts=True
        )
        if not new_receipts:
            return None
        return {
            'message_ids': [
                receipt.message_id for receipt in new_receipts
            ],
            'reader_id': self.user.id,
            'reader': self.user.username,
        }