from rest_framework import serializers
from .models import Exhibitor, SiteSettings, PaymentTransaction


class SiteSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SiteSettings
        fields = ['allotment_active', 'payment_enabled', 'mock_payment_mode', 'base_price', 'price_increment', 'updated_at']


class ExhibitorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Exhibitor
        fields = [
            'id', 'serial_no', 'reg_no', 'name', 'mobile', 'email',
            'company_name', 'stall_size', 'stall_no', 'company_barcode',
            'category', 'company_email', 'company_contact', 'company_gstin',
            'company_city', 'company_state', 'company_country',
            'coordinator_mobile', 'contact_person', 'status', 'section',
            'location', 'owner_limits', 'owner_count', 'is_existing_imported',
            'payment_status', 'amount_paid', 'created_at', 'updated_at','location_preference'
        ]
        read_only_fields = ['id', 'reg_no', 'company_barcode', 'owner_limits', 'created_at', 'updated_at']


class PaymentTransactionSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentTransaction
        fields = ['id', 'razorpay_order_id', 'razorpay_payment_id', 'amount', 'purpose', 'target_stall_size', 'status', 'is_mock', 'created_at']
