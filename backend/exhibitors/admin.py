from django.contrib import admin
from .models import Exhibitor, SiteSettings, PaymentTransaction


@admin.register(SiteSettings)
class SiteSettingsAdmin(admin.ModelAdmin):
    list_display = ('allotment_active', 'payment_enabled', 'mock_payment_mode', 'base_price', 'price_increment', 'updated_at')


@admin.register(Exhibitor)
class ExhibitorAdmin(admin.ModelAdmin):
    list_display = ('reg_no', 'company_name', 'company_gstin', 'stall_size', 'stall_no', 'status', 'payment_status')
    search_fields = ('reg_no', 'company_name', 'company_gstin', 'name', 'mobile')
    list_filter = ('status', 'payment_status', 'stall_size')


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = ('razorpay_order_id', 'exhibitor', 'amount', 'purpose', 'status', 'is_mock', 'created_at')
    list_filter = ('status', 'is_mock', 'purpose')
