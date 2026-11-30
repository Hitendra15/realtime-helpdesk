from django.shortcuts import render

# Create your views here.
def login_page(request):
    return render(request, 'frontend/login.html')

def dashboard_page(request):
    return render(request, 'frontend/dashboard.html')

def tickets_page(request):
    return render(request, 'frontend/tickets.html')

def chat_page(request):
    return render(request, 'frontend/chat.html')

def notifications_page(request):
    return render(request, 'frontend/notifications.html')