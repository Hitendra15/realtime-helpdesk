
from django.contrib import admin
from .models import Conversation, Message , MessageRead


@admin.register(Conversation)
class ConversationAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'ticket',
        'is_active',
        'created_at',
    )
    list_filter = ('is_active',)
    search_fields = ('ticket__title',)


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'conversation',
        'sender',
        'is_read',
        'created_at',
    )
    list_filter = ('is_read',)
    search_fields = ('content', 'sender__username')
    readonly_fields = ('created_at',)


@admin.register(MessageRead)
class MessageReadAdmin(admin.ModelAdmin):
    list_display = ('id', 'message', 'user', 'read_at')
    list_filter = ('read_at',)
    search_fields = ('user__username', 'message__content')