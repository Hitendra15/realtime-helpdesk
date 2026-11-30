
from django.urls import path
from .views import (
    ConversationListAPIView,
    MessageListCreateAPIView,
    MarkMessagesReadAPIView,
)


urlpatterns = [
    path(
        '',
        ConversationListAPIView.as_view(),
        name='conversation-list'
    ),
    path(
        '<int:conversation_id>/messages/',
        MessageListCreateAPIView.as_view(),
        name='message-list-create'
    ),
    path(
    '<int:conversation_id>/read/',
    MarkMessagesReadAPIView.as_view(),
    name='mark-messages-read'
),
]
