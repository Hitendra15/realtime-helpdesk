from rest_framework.throttling import UserRateThrottle

class TicketCreateThrottle(UserRateThrottle):
    scope = 'ticket_create'