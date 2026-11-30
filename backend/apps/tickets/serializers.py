
from rest_framework import serializers
from .models import Category, Ticket, TicketActivity, TicketAttachment


class CategorySerializer(serializers.ModelSerializer):

    class Meta:
        model = Category
        fields = ['id', 'name', 'description', 'created_at']


class TicketSerializer(serializers.ModelSerializer):
    created_by = serializers.StringRelatedField(read_only=True)
    assigned_to = serializers.StringRelatedField(read_only=True)
    category_name = serializers.CharField(
        source='category.name',
        read_only=True
    )

    class Meta:
        model = Ticket
        fields = [
            'id',
            'title',
            'description',
            'category',
            'category_name',
            'created_by',
            'assigned_to',
            'status',
            'priority',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'created_by',
            'assigned_to',
            'status',
            'created_at',
            'updated_at',
        ]


class TicketActivitySerializer(serializers.ModelSerializer):
    performed_by = serializers.StringRelatedField(read_only=True)

    class Meta:
        model = TicketActivity
        fields = [
            'id',
            'performed_by',
            'action',
            'description',
            'created_at',
        ]


class TicketAttachmentSerializer(serializers.ModelSerializer):
    uploaded_by = serializers.StringRelatedField(read_only=True)

    class Meta:
        model = TicketAttachment
        fields = [
            'id',
            'ticket',
            'uploaded_by',
            'file',
            'uploaded_at',
        ]
        read_only_fields = [
            'ticket',
            'uploaded_by',
            'uploaded_at',
        ]