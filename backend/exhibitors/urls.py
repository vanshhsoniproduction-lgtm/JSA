from django.urls import path
from . import views

urlpatterns = [
    path('settings/public/', views.public_settings),
    path('exhibitors/lookup/', views.lookup_exhibitor),
    path('exhibitors/new-booking/', views.new_booking),
    path('payments/verify/', views.verify_payment),
    path('payments/webhook/', views.razorpay_webhook),
    path('allotment/check/', views.check_allotment),
    path('admin/login/', views.admin_login),
    path('admin/exhibitors/', views.admin_exhibitors),
    path('admin/exhibitors/export/', views.admin_export_excel),
    path('admin/exhibitors/compare-2026/', views.admin_compare_2026),
    path('admin/exhibitors/<int:pk>/allot/', views.admin_allot_stall),
    path('admin/settings/', views.admin_settings),
]