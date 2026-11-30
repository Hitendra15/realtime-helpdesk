from django.contrib import admin
from .models import Category, Ticket, TicketActivity


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):

    list_display = ('id', 'name', 'created_at')
    search_fields = ('name',)


@admin.register(Ticket)
class TicketAdmin(admin.ModelAdmin):

    list_display = (
        'id',
        'title',
        'created_by',
        'assigned_to',
        'category',
        'status',
        'priority',
        'created_at',
    )

    list_filter = (
        'status',
        'priority',
        'category',
    )

    search_fields = (
        'title',
        'description',
        'created_by__username',
    )

admin.site.register(TicketActivity)