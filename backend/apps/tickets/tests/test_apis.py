from rest_framework.test import APITestCase
from rest_framework import status
from apps.accounts.models import User
from apps.tickets.models import Category, Ticket


class TicketAPITest(APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username='customer1',
            password='test123',
            role='CUSTOMER'
        )
        self.category = Category.objects.create(
            name='Technical'
        )
        self.client.force_authenticate(
            user=self.customer
        )

    def test_customer_can_create_ticket(self):
        data = {
            'title': 'Login issue',
            'description': 'Unable to login',
            'category': self.category.id,
            'priority': 'HIGH'
        }
        response = self.client.post(
            '/api/tickets/',
            data,
            format='json'
        )
        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED
        )
        self.assertEqual(
            Ticket.objects.count(),
            1
        )

    def test_customer_can_see_own_tickets(self):
        Ticket.objects.create(
            title='My ticket',
            description='My issue',
            category=self.category,
            created_by=self.customer
        )
        response = self.client.get('/api/tickets/')
        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK
        )
        self.assertEqual(response.data['count'], 1)

    def test_unauthenticated_user_cannot_access_tickets(self):
        self.client.force_authenticate(user=None)
        response = self.client.get('/api/tickets/')
        self.assertEqual(
            response.status_code,
            status.HTTP_401_UNAUTHORIZED
        )