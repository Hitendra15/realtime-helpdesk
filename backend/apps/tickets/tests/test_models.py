from django.test import TestCase
from apps.accounts.models import User
from apps.tickets.models import Category, Ticket


class TicketModelTest(TestCase):
    def setUp(self):
        self.customer = User.objects.create_user(
            username='customer1',
            password='test123'
        )
        self.category = Category.objects.create(
            name='Technical'
        )

    def test_ticket_creation(self):
        ticket = Ticket.objects.create(
            title='Login issue',
            description='Unable to login',
            category=self.category,
            created_by=self.customer,
            priority='HIGH'
        )
        self.assertEqual(ticket.title, 'Login issue')
        self.assertEqual(ticket.status, 'OPEN')
        self.assertEqual(ticket.priority, 'HIGH')
        self.assertEqual(ticket.created_by, self.customer)