from django.urls import path
from . import views

urlpatterns = [
    path('settings/public/', views.public_settings),
    path('exhibitors/lookup/', views.lookup_exhibitor),
    path('exhibitors/new-booking/', views.new_booking),
    path('exhibitors/upgrade-booking/', views.upgrade_booking),
    path('payments/verify/', views.verify_payment),
    path('payments/webhook/', views.razorpay_webhook),
    path('allotment/check/', views.check_allotment),
    path('admin/login/', views.admin_login),
    path('admin/exhibitors/', views.admin_exhibitors),
    path('admin/exhibitors/<int:pk>/allot/', views.admin_allot_stall),
    path('admin/settings/', views.admin_settings),
]
