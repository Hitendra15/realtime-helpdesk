
from rest_framework import serializers
from .models import Conversation, Message


class ConversationSerializer(serializers.ModelSerializer):
    ticket_title = serializers.CharField(
        source='ticket.title',
        read_only=True
    )
    customer = serializers.CharField(
        source='ticket.created_by.username',
        read_only=True
    )
    agent = serializers.CharField(
        source='ticket.assigned_to.username',
        read_only=True
    )
    class Meta:
        model = Conversation
        fields = [
            'id',
            'ticket',
            'ticket_title',
            'customer',
            'agent',
            'is_active',
            'created_at',
            'updated_at',
        ]


class MessageSerializer(serializers.ModelSerializer):
    sender = serializers.StringRelatedField(read_only=True)
    class Meta:
        model = Message
        fields = [
            'id',
            'conversation',
            'sender',
            'content',
            'is_read',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'conversation',
            'sender',
            'is_read',
            'created_at',
        ]
