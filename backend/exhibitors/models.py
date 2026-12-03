from decimal import Decimal
import random
import string
from django.db import models


def generate_code(length=5):
    return ''.join(random.choices(string.ascii_uppercase + string.digits, k=length))


class SiteSettings(models.Model):
    allotment_active = models.BooleanField(default=False)
    payment_enabled = models.BooleanField(default=True)
    mock_payment_mode = models.BooleanField(default=True)
    base_price = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('1.00'))
    price_increment = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0.10'))
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def get_solo(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def calculate_stall_price(self, stall_size: int) -> Decimal:
        if stall_size <= 1:
            return self.base_price
        return (self.base_price + (Decimal(stall_size) * self.price_increment)).quantize(Decimal('0.01'))

    def __str__(self):
        return f"Settings (Allotment: {self.allotment_active}, MockPay: {self.mock_payment_mode})"


class Exhibitor(models.Model):
    LOCATION_PREF_CHOICES = [
        ('new', 'New Booking'),
        ('same', 'Same Location'),
        ('relocate', 'Relocation'),
    ]

    serial_no = models.IntegerField(null=True, blank=True)
    reg_no = models.CharField(max_length=20, unique=True, blank=True)
    name = models.CharField(max_length=255)
    mobile = models.CharField(max_length=30)
    email = models.EmailField(blank=True, default='')
    company_name = models.CharField(max_length=255)
    stall_size = models.IntegerField(default=9)
    stall_no = models.CharField(max_length=100, blank=True, default='')
    company_barcode = models.CharField(max_length=30, blank=True, default='')
    category = models.CharField(max_length=100, default='Exhibitor')
    company_email = models.CharField(max_length=255, blank=True, default='')
    company_contact = models.CharField(max_length=30, blank=True, default='')
    company_gstin = models.CharField(max_length=30, unique=True, db_index=True)
    company_city = models.CharField(max_length=120, blank=True, default='')
    company_state = models.CharField(max_length=120, blank=True, default='')
    company_country = models.CharField(max_length=120, default='India')
    coordinator_mobile = models.CharField(max_length=30, blank=True, default='')
    contact_person = models.CharField(max_length=255, blank=True, default='')
    status = models.CharField(max_length=30, default='pending')
    section = models.CharField(max_length=100, blank=True, default='')
    location = models.CharField(max_length=150, blank=True, default='')
    location_preference = models.CharField(
        max_length=20,
        choices=LOCATION_PREF_CHOICES,
        default='new',
        blank=True,
    )
    owner_limits = models.IntegerField(default=3)
    owner_count = models.IntegerField(default=1)
    is_existing_imported = models.BooleanField(default=False)
    payment_status = models.CharField(max_length=30, default='unpaid')
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal('0.00'))
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        if self.company_gstin:
            self.company_gstin = self.company_gstin.strip().upper()
        if not self.reg_no:
            code = generate_code(5)
            while Exhibitor.objects.filter(reg_no=code).exists():
                code = generate_code(5)
            self.reg_no = code
        if not self.company_barcode:
            self.company_barcode = generate_code(5)
        self.owner_limits = max(1, (self.stall_size or 3) // 3)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.company_name} ({self.company_gstin})"


class PaymentTransaction(models.Model):
    exhibitor = models.ForeignKey(Exhibitor, on_delete=models.CASCADE, related_name='payments')
    razorpay_order_id = models.CharField(max_length=100, unique=True)
    razorpay_payment_id = models.CharField(max_length=100, blank=True, default='')
    razorpay_signature = models.CharField(max_length=255, blank=True, default='')
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    purpose = models.CharField(max_length=30, default='new_booking')  # new_booking | stall_upgrade
    target_stall_size = models.IntegerField(default=9)
    status = models.CharField(max_length=30, default='created')  # created | paid | failed
    is_mock = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.exhibitor.company_gstin} - ₹{self.amount} ({self.status})"