"""
URL configuration for config project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path,include
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from drf_spectacular.views import SpectacularAPIView , SpectacularSwaggerView, SpectacularRedocView
from apps.accounts.views import CustomTokenObtainPairView
from django.conf import settings
from django.conf.urls.static import static
from config import views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('apps.tickets.urls')),
    path(
        'api/conversations/',
        include('apps.conversations.urls')
    ),
    path('api-auth/', include('rest_framework.urls')),
    path(
        'api/notifications/',
        include('apps.notifications.urls')
    ),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path(
        'api/docs/',
        SpectacularSwaggerView.as_view(url_name='schema'),
        name='swagger-ui',
    ),
    path(
        'api/redoc/',
        SpectacularRedocView.as_view(url_name='schema'),
        name='redoc',
    ),
    path(
        'api/token/',
        CustomTokenObtainPairView.as_view(),
        name='token_obtain_pair'
    ),
    path('login/', views.login_page, name='login'),
    path('dashboard/', views.dashboard_page, name='dashboard'),
    path('tickets/', views.tickets_page, name='tickets'),
    path('chat/', views.chat_page, name='chat'),
    path('notifications/', views.notifications_page, name='notifications'),
] + static(settings.MEDIA_URL,document_root=settings.MEDIA_ROOT)
