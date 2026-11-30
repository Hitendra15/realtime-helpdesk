
from django.contrib.auth import get_user_model
from django.test import TransactionTestCase
from channels.testing import WebsocketCommunicator
from channels.db import database_sync_to_async
from rest_framework_simplejwt.tokens import RefreshToken
from config.asgi import application
from apps.tickets.models import Ticket, Category
from apps.conversations.models import Conversation

User = get_user_model()


class ChatConsumerTest(TransactionTestCase):
    async def test_authenticated_user_can_connect(self):
        customer = await database_sync_to_async(
            User.objects.create_user
        )(
            username='test_customer',
            password='test123',
            role='CUSTOMER'
        )
        category = await database_sync_to_async(
            Category.objects.create
        )(name='Testing')
        ticket = await database_sync_to_async(
            Ticket.objects.create
        )(
            title='Test ticket',
            description='Testing WebSocket',
            category=category,
            created_by=customer
        )
        conversation = await database_sync_to_async(
            Conversation.objects.create
        )(ticket=ticket)
        refresh = await database_sync_to_async(
            RefreshToken.for_user
        )(customer)
        access_token = str(refresh.access_token)
        communicator = WebsocketCommunicator(
            application,
            f'/ws/conversations/{conversation.id}/?token={access_token}'
        )
        connected, result = await communicator.connect()
        print("Connected:", connected)
        print("Connection result / close code:", result)
        self.assertTrue(connected)
        response = await communicator.receive_json_from()
        self.assertEqual(
            response['type'],
            'connection_established'
        )
        await communicator.disconnect()