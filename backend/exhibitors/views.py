from decimal import Decimal
import hmac
import hashlib
import io
import json
import os
import uuid
from pathlib import Path
import openpyxl
from openpyxl.styles import Font, PatternFill
import razorpay
import threading
from django.core.mail import EmailMultiAlternatives
from django.utils.html import strip_tags
from django.conf import settings
from django.contrib.auth import authenticate
from django.core.signing import TimestampSigner, BadSignature, SignatureExpired
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status

from .models import Exhibitor, SiteSettings, PaymentTransaction
from .serializers import ExhibitorSerializer, SiteSettingsSerializer


signer = TimestampSigner()


def send_registration_email(exhibitor, payment_id=None):
    recipients = []
    if exhibitor.email:
        recipients.append(exhibitor.email.strip())
    if exhibitor.company_email and exhibitor.company_email.strip().lower() not in [r.lower() for r in recipients]:
        recipients.append(exhibitor.company_email.strip())

    if not recipients:
        print(f"[SMTP Skip] No email provided for {exhibitor.company_name} ({exhibitor.reg_no})")
        return

    pref_map = {
        'new': 'New Booking',
        'same': 'Retain Same Location (as 2026)',
        'relocate': 'Request Relocation',
    }
    loc_pref_label = pref_map.get(exhibitor.location_preference, exhibitor.location_preference)
    booking_type = 'Existing 2026 Exhibitor' if exhibitor.is_existing_imported else 'New Exhibitor (2027)'

    subject = f"Booking Confirmed: JSA Silver Show 2027 | Reg No: {exhibitor.reg_no}"

    html_content = f"""
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
      <div style="background: #3b1332; color: #ffffff; padding: 20px 24px;">
        <h2 style="margin: 0; font-size: 20px;">JSA Silver Show 2027</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #f9a8d4;">13, 14 & 15 November 2027 • BM Birla Auditorium, Jaipur</p>
      </div>
      <div style="padding: 24px; color: #1e293b;">
        <p>Dear <strong>{exhibitor.name}</strong>,</p>
        <p>Thank you for registering for <strong>JSA Silver Show 2027</strong>. Your stall booking has been confirmed with the following details:</p>

        <table style="width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 14px;">
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Registration No</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.reg_no}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Booking Category</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{booking_type}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Company Name</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.company_name}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Company GSTIN</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.company_gstin}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Stall Area Booked</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>{exhibitor.stall_size} sqm</strong></td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Location Preference</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{loc_pref_label}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Company Email</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.company_email or '—'}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Company Contact</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.company_contact or '—'}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>City & State</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.company_city}, {exhibitor.company_state}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Applicant Name</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.name}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Primary Mobile</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.mobile}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Applicant Email</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.email or '—'}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Contact Person</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.contact_person or '—'}</td></tr>
          <tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Coordinator Mobile</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{exhibitor.coordinator_mobile or '—'}</td></tr>
          <tr style="background: #f8fafc;"><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Amount Paid</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>₹{exhibitor.amount_paid}</strong> ({exhibitor.payment_status.upper()})</td></tr>
          {f'<tr><td style="padding: 8px 12px; border: 1px solid #e2e8f0;"><strong>Payment ID</strong></td><td style="padding: 8px 12px; border: 1px solid #e2e8f0;">{payment_id}</td></tr>' if payment_id else ''}
        </table>

        <p style="margin-top: 20px; font-size: 13px; color: #475569;">
          Please keep your Registration No (<strong>{exhibitor.reg_no}</strong>) and GSTIN handy to check your stall allotment status on the portal once published.
        </p>
        <p style="margin-top: 16px;">Regards,<br><strong>JSA Secretariat</strong></p>
      </div>
    </div>
    """
    text_content = strip_tags(html_content)

    def _send():
        try:
            print(f"[SMTP] Sending confirmation mail to {recipients}...")
            msg = EmailMultiAlternatives(
                subject=subject,
                body=text_content,
                from_email=settings.DEFAULT_FROM_EMAIL,
                to=recipients,
            )
            msg.attach_alternative(html_content, "text/html")
            msg.send(fail_silently=False)
            print(f"[SMTP Success] Email sent to {recipients}")
        except Exception as e:
            print(f"[SMTP Error] Failed to send email to {recipients}: {e}")

    threading.Thread(target=_send, daemon=True).start()


def _get_2026_excel_path():
    """Locate the 2026 exhibitors Excel file reliably."""
    base_dir = Path(settings.BASE_DIR)
    candidates = [
        base_dir / 'data' / 'exhibitors.xlsx',
        base_dir / 'data' / 'exhibitors_2026-11-21_FINAL_with_stall_numbers (3).xlsx',
        base_dir / 'exhibitors.xlsx',
        base_dir / 'exhibitors_2026-11-21_FINAL_with_stall_numbers (3).xlsx',
    ]
    for path in candidates:
        if path.exists():
            return path
    data_dir = base_dir / 'data'
    if data_dir.exists():
        xlsx_files = sorted(data_dir.glob('*.xlsx'))
        if xlsx_files:
            return xlsx_files[0]
    return None


def _clean_str(val):
    if val is None:
        return ''
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    s = str(val).strip()
    if s.endswith('.0') and s[:-2].isdigit():
        s = s[:-2]
    return '' if s in ('—', '-', 'nan', 'NaN', 'None') else s


def _clean_int(val, default=9):
    if val is None or str(val).strip() in ('', '—', '-', 'nan', 'NaN', 'None'):
        return default
    try:
        return int(float(val))
    except (ValueError, TypeError):
        return default


def load_2026_excel_map():
    """Load 2026 exhibitors strictly from the 2026 Excel file, keyed by uppercase GSTIN."""
    excel_path = _get_2026_excel_path()
    if not excel_path:
        return {}

    wb = openpyxl.load_workbook(excel_path, read_only=True, data_only=True)
    ws = wb['Exhibitors'] if 'Exhibitors' in wb.sheetnames else wb.active
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return {}

    headers = [str(h).strip().lower() if h is not None else '' for h in rows[0]]

    def col_idx(name, fallback):
        try:
            return headers.index(name.lower())
        except ValueError:
            return fallback

    idx_reg = col_idx('Reg No', 1)
    idx_name = col_idx('Name', 2)
    idx_mobile = col_idx('Mobile', 3)
    idx_email = col_idx('Email', 4)
    idx_company = col_idx('Company Name', 5)
    idx_size = col_idx('Stall Size', 6)
    idx_stall_no = col_idx('Stall No', 7)
    idx_cat = col_idx('Category', 9)
    idx_comp_email = col_idx('Company Email', 10)
    idx_comp_contact = col_idx('Company Contact', 11)
    idx_gstin = col_idx('Company GSTIN', 12)
    idx_city = col_idx('Company City', 13)
    idx_state = col_idx('Company State', 14)
    idx_country = col_idx('Company Country', 15)
    idx_coord = col_idx('Coordinator Mobile', 16)
    idx_contact_person = col_idx('Contact Person', 17)

    def cell(row, idx):
        return row[idx] if idx < len(row) else None

    result = {}
    for row in rows[1:]:
        if not row or not any(row):
            continue
        gstin = _clean_str(cell(row, idx_gstin)).upper()
        if not gstin:
            continue
        result[gstin] = {
            'reg_no_2026': _clean_str(cell(row, idx_reg)),
            'name': _clean_str(cell(row, idx_name)),
            'mobile': _clean_str(cell(row, idx_mobile)),
            'email': _clean_str(cell(row, idx_email)),
            'company_name': _clean_str(cell(row, idx_company)),
            'stall_size': _clean_int(cell(row, idx_size), 9),
            'stall_no_2026': _clean_str(cell(row, idx_stall_no)),
            'category': _clean_str(cell(row, idx_cat)) or 'Exhibitor',
            'company_email': _clean_str(cell(row, idx_comp_email)),
            'company_contact': _clean_str(cell(row, idx_comp_contact)),
            'company_gstin': gstin,
            'company_city': _clean_str(cell(row, idx_city)),
            'company_state': _clean_str(cell(row, idx_state)),
            'company_country': _clean_str(cell(row, idx_country)) or 'India',
            'coordinator_mobile': _clean_str(cell(row, idx_coord)),
            'contact_person': _clean_str(cell(row, idx_contact_person)),
        }
    return result


def _get_admin_creds():
    username = (
        getattr(settings, 'ADMIN_USERNAME', None)
        or os.environ.get('ADMIN_USERNAME')
        or 'admin'
    ).strip()
    password = (
        getattr(settings, 'ADMIN_PASSWORD', None)
        or os.environ.get('ADMIN_PASSWORD')
        or 'admin123'
    ).strip()
    return username, password


def verify_admin_token(request):
    auth = request.headers.get('Authorization', '')
    if not auth.startswith('Bearer '):
        return False
    token = auth.split(' ', 1)[1].strip()
    try:
        signed_user = signer.unsign(token, max_age=86400 * 7)
        expected_user, _ = _get_admin_creds()
        return bool(signed_user) and (signed_user == expected_user or signed_user.startswith('staff:'))
    except (BadSignature, SignatureExpired):
        return False


def create_payment_order(exhibitor, amount: Decimal, purpose: str, target_stall_size: int):
    site_settings = SiteSettings.get_solo()
    amount_paise = int((amount * Decimal('100')).quantize(Decimal('1')))

    rzp_key_id = (
        getattr(settings, 'RAZORPAY_KEY_ID', None)
        or os.environ.get('RAZORPAY_KEY_ID')
        or ''
    ).strip()
    rzp_key_secret = (
        getattr(settings, 'RAZORPAY_KEY_SECRET', None)
        or os.environ.get('RAZORPAY_KEY_SECRET')
        or ''
    ).strip()

    is_placeholder = (not rzp_key_id) or (not rzp_key_secret) or ('placeholder' in rzp_key_id.lower())
    if site_settings.mock_payment_mode or is_placeholder:
        order_id = f"order_mock_{uuid.uuid4().hex[:14]}"
        tx = PaymentTransaction.objects.create(
            exhibitor=exhibitor,
            razorpay_order_id=order_id,
            amount=amount,
            purpose=purpose,
            target_stall_size=target_stall_size,
            status='created',
            is_mock=True,
        )
        return {
            'order_id': order_id,
            'amount': str(amount),
            'amount_paise': amount_paise,
            'currency': 'INR',
            'key_id': rzp_key_id,
            'is_mock': True,
            'tx_id': tx.id,
        }

    client = razorpay.Client(auth=(rzp_key_id, rzp_key_secret))
    rzp_order = client.order.create({
        'amount': amount_paise,
        'currency': 'INR',
        'receipt': f"jsa_{exhibitor.reg_no}_{uuid.uuid4().hex[:6]}",
        'payment_capture': 1,
    })
    tx = PaymentTransaction.objects.create(
        exhibitor=exhibitor,
        razorpay_order_id=rzp_order['id'],
        amount=amount,
        purpose=purpose,
        target_stall_size=target_stall_size,
        status='created',
        is_mock=False,
    )
    return {
        'order_id': rzp_order['id'],
        'amount': str(amount),
        'amount_paise': amount_paise,
        'currency': 'INR',
        'key_id': rzp_key_id,
        'is_mock': False,
        'tx_id': tx.id,
    }


@api_view(['GET'])
def public_settings(request):
    s = SiteSettings.get_solo()
    return Response({
        'allotment_active': s.allotment_active,
        'payment_enabled': s.payment_enabled,
        'mock_payment_mode': s.mock_payment_mode,
        'base_price': str(s.base_price),
        'price_increment': str(s.price_increment),
    })


@api_view(['GET'])
def lookup_exhibitor(request):
    gstin = (request.query_params.get('gstin') or '').strip().upper()
    if not gstin:
        return Response({'error': 'GSTIN is required.'}, status=status.HTTP_400_BAD_REQUEST)

    # 1. Check 2027 DB first: block if already registered & confirmed/paid for 2027
    existing_2027 = Exhibitor.objects.filter(company_gstin=gstin).first()
    if existing_2027 and existing_2027.payment_status == 'paid':
        return Response({
            'already_registered': True,
            'error': 'You are already registered for JSA Silver Show 2027. Please check your allotment status.',
        }, status=status.HTTP_409_CONFLICT)

    # 2. Fetch details strictly from the 2026 Excel file (never from DB)
    excel_map = load_2026_excel_map()
    if gstin not in excel_map:
        return Response({
            'error': 'No 2026 exhibitor record found for this GSTIN in the 2026 archive. Please register under New Booking.',
        }, status=status.HTTP_404_NOT_FOUND)

    return Response({'exhibitor': excel_map[gstin], 'already_registered': False})


@api_view(['POST'])
def new_booking(request):
    data = request.data.copy()
    gstin = (data.get('company_gstin') or '').strip().upper()
    if not gstin:
        return Response({'error': 'Company GSTIN is required.'}, status=status.HTTP_400_BAD_REQUEST)

    existing_2027 = Exhibitor.objects.filter(company_gstin=gstin).first()
    if existing_2027 and existing_2027.payment_status == 'paid':
        return Response({
            'already_registered': True,
            'error': 'You are already registered for JSA Silver Show 2027. Please check your allotment status.',
        }, status=status.HTTP_409_CONFLICT)

    try:
        stall_size = int(data.get('stall_size', 9))
    except (ValueError, TypeError):
        return Response({'error': 'Invalid stall size.'}, status=status.HTTP_400_BAD_REQUEST)
    if stall_size < 1:
        return Response({'error': 'Stall size must be at least 1.'}, status=status.HTTP_400_BAD_REQUEST)

    site_settings = SiteSettings.get_solo()
    amount = site_settings.calculate_stall_price(stall_size)
    is_from_2026 = bool(data.get('is_existing_2026', False))
    loc_pref = data.get('location_preference') or ('same' if is_from_2026 else 'new')
    if loc_pref not in ('new', 'same', 'relocate'):
        loc_pref = 'new'

    payload = {
        'name': data.get('name', ''),
        'mobile': data.get('mobile', ''),
        'email': data.get('email', ''),
        'company_name': data.get('company_name', ''),
        'stall_size': stall_size,
        'category': data.get('category', 'Exhibitor'),
        'company_email': data.get('company_email', ''),
        'company_contact': data.get('company_contact', ''),
        'company_gstin': gstin,
        'company_city': data.get('company_city', ''),
        'company_state': data.get('company_state', ''),
        'company_country': data.get('company_country', 'India'),
        'coordinator_mobile': data.get('coordinator_mobile', ''),
        'contact_person': data.get('contact_person', ''),
        'location_preference': loc_pref,
        'status': 'pending',
        'is_existing_imported': is_from_2026,
        'payment_status': 'unpaid' if site_settings.payment_enabled else 'paid',
    }

    # If there was a previous abandoned/unpaid attempt for this GSTIN, update it instead of failing unique constraint
    serializer = ExhibitorSerializer(instance=existing_2027, data=payload, partial=bool(existing_2027))
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    exhibitor = serializer.save()

    if not site_settings.payment_enabled:
        send_registration_email(exhibitor)
        return Response({
            'exhibitor': ExhibitorSerializer(exhibitor).data,
            'payment_required': False,
        }, status=status.HTTP_201_CREATED)

    try:
        payment_data = create_payment_order(
            exhibitor,
            amount,
            'existing_2026_booking' if is_from_2026 else 'new_booking',
            stall_size,
        )
    except Exception as exc:
        if not existing_2027:
            exhibitor.delete()
        return Response({'error': f'Payment gateway error: {str(exc)}'}, status=status.HTTP_502_BAD_GATEWAY)

    return Response({
        'exhibitor': ExhibitorSerializer(exhibitor).data,
        'payment_required': True,
        'payment': payment_data,
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def verify_payment(request):
    order_id = (request.data.get('razorpay_order_id') or '').strip()
    payment_id = (request.data.get('razorpay_payment_id') or '').strip()
    signature = (request.data.get('razorpay_signature') or '').strip()

    try:
        tx = PaymentTransaction.objects.get(razorpay_order_id=order_id)
    except PaymentTransaction.DoesNotExist:
        return Response({'error': 'Payment order not found.'}, status=status.HTTP_404_NOT_FOUND)

    if tx.status == 'paid':
        return Response({'status': 'paid', 'exhibitor': ExhibitorSerializer(tx.exhibitor).data})

    if not tx.is_mock:
        if not payment_id or not signature:
            tx.status = 'failed'
            tx.save()
            return Response({'error': 'Incomplete payment details received from Razorpay.'}, status=status.HTTP_400_BAD_REQUEST)

        rzp_key_id = (getattr(settings, 'RAZORPAY_KEY_ID', None) or os.environ.get('RAZORPAY_KEY_ID') or '').strip()
        rzp_key_secret = (getattr(settings, 'RAZORPAY_KEY_SECRET', None) or os.environ.get('RAZORPAY_KEY_SECRET') or '').strip()
        client = razorpay.Client(auth=(rzp_key_id, rzp_key_secret))
        try:
            client.utility.verify_payment_signature({
                'razorpay_order_id': order_id,
                'razorpay_payment_id': payment_id,
                'razorpay_signature': signature,
            })
        except Exception:
            tx.status = 'failed'
            tx.save()
            return Response({'error': 'Payment signature verification failed.'}, status=status.HTTP_400_BAD_REQUEST)

    tx.razorpay_payment_id = payment_id or f"pay_mock_{uuid.uuid4().hex[:12]}"
    tx.razorpay_signature = signature or 'mock_signature'
    tx.status = 'paid'
    tx.save()

    exhibitor = tx.exhibitor
    exhibitor.stall_size = tx.target_stall_size
    exhibitor.payment_status = 'paid'
    exhibitor.amount_paid = (exhibitor.amount_paid or Decimal('0.00')) + tx.amount
    exhibitor.save()

    send_registration_email(exhibitor, payment_id=tx.razorpay_payment_id)

    return Response({'status': 'paid', 'exhibitor': ExhibitorSerializer(exhibitor).data})


@csrf_exempt
@api_view(['POST'])
def razorpay_webhook(request):
    webhook_secret = (getattr(settings, 'RAZORPAY_WEBHOOK_SECRET', None) or os.environ.get('RAZORPAY_WEBHOOK_SECRET') or '').strip()
    signature = request.headers.get('X-Razorpay-Signature', '')
    body = request.body

    if webhook_secret and 'placeholder' not in webhook_secret.lower():
        expected = hmac.new(webhook_secret.encode('utf-8'), body, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            return Response({'error': 'Invalid webhook signature'}, status=status.HTTP_400_BAD_REQUEST)

    payload = json.loads(body.decode('utf-8'))
    event = payload.get('event')
    if event == 'payment.captured':
        entity = payload.get('payload', {}).get('payment', {}).get('entity', {})
        order_id = entity.get('order_id')
        payment_id = entity.get('id')
        try:
            tx = PaymentTransaction.objects.get(razorpay_order_id=order_id)
            if tx.status != 'paid':
                tx.razorpay_payment_id = payment_id or ''
                tx.status = 'paid'
                tx.save()
                exhibitor = tx.exhibitor
                exhibitor.stall_size = tx.target_stall_size
                exhibitor.payment_status = 'paid'
                exhibitor.amount_paid = (exhibitor.amount_paid or Decimal('0.00')) + tx.amount
                exhibitor.save()
                send_registration_email(exhibitor, payment_id=payment_id)
        except PaymentTransaction.DoesNotExist:
            pass

    return Response({'status': 'ok'})


@api_view(['GET'])
def check_allotment(request):
    site_settings = SiteSettings.get_solo()
    if not site_settings.allotment_active:
        return Response({
            'allotment_active': False,
            'message': 'Stall allotments are not yet published. Please check back later.',
        })

    gstin = (request.query_params.get('gstin') or '').strip().upper()
    if not gstin:
        return Response({'error': 'GSTIN is required.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        exhibitor = Exhibitor.objects.get(company_gstin=gstin)
    except Exhibitor.DoesNotExist:
        return Response({'error': 'No 2027 booking found for this GSTIN.'}, status=status.HTTP_404_NOT_FOUND)

    return Response({
        'allotment_active': True,
        'exhibitor': ExhibitorSerializer(exhibitor).data,
    })


@api_view(['POST'])
def admin_login(request):
    username = (request.data.get('username') or '').strip()
    password = (request.data.get('password') or '').strip()
    expected_user, expected_pass = _get_admin_creds()

    if username == expected_user and password == expected_pass:
        token = signer.sign(username)
        return Response({'token': token, 'username': username})

    # Also allow Django staff/superuser login
    user = authenticate(username=username, password=password)
    if user is not None and user.is_staff:
        token = signer.sign(f"staff:{user.username}")
        return Response({'token': token, 'username': user.username})

    return Response({'error': 'Invalid admin username or password.'}, status=status.HTTP_401_UNAUTHORIZED)


@api_view(['GET'])
def admin_exhibitors(request):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)
    qs = Exhibitor.objects.all().order_by('-updated_at')
    return Response({'exhibitors': ExhibitorSerializer(qs, many=True).data})


@api_view(['GET'])
def admin_export_excel(request):
    """Export the 2027 live DB records as a formatted .xlsx Excel workbook."""
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = '2027 Exhibitors'

    headers = [
        '#', 'Reg No', 'Company Name', 'Company GSTIN', 'Applicant Name',
        'Mobile', 'Email', 'Contact Person', 'Coordinator Mobile',
        'Company City', 'Company State', 'Stall Size (sqm)', 'Location Pref',
        'Allotted Stall No', 'Section', 'Location', 'Payment Status',
        'Amount Paid (INR)', 'Booking Source', 'Status', 'Created At'
    ]
    ws.append(headers)

    header_fill = PatternFill(start_color='3B1332', end_color='3B1332', fill_type='solid')
    header_font = Font(color='FFFFFF', bold=True)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font

    for idx, ex in enumerate(Exhibitor.objects.all().order_by('created_at'), start=1):
        ws.append([
            idx,
            ex.reg_no,
            ex.company_name,
            ex.company_gstin,
            ex.name,
            ex.mobile,
            ex.email,
            ex.contact_person,
            ex.coordinator_mobile,
            ex.company_city,
            ex.company_state,
            ex.stall_size,
            ex.location_preference,
            ex.stall_no or '',
            ex.section or '',
            ex.location or '',
            ex.payment_status,
            float(ex.amount_paid or 0),
            '2026 Existing User' if ex.is_existing_imported else 'New User Form',
            ex.status,
            ex.created_at.strftime('%Y-%m-%d %H:%M') if ex.created_at else '',
        ])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    response = HttpResponse(
        buf.getvalue(),
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    response['Content-Disposition'] = 'attachment; filename="JSA_2027_Exhibitors_DB.xlsx"'
    return response


@api_view(['GET'])
def admin_compare_2026(request):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

    excel_map = load_2026_excel_map()
    db_list = list(Exhibitor.objects.all().order_by('-updated_at'))
    db_by_gstin = {ex.company_gstin.upper(): ex for ex in db_list}

    # Index 2026 records by normalized company name and mobile to catch 2026 exhibitors who registered with a different GSTIN
    excel_by_company = {
        v['company_name'].strip().lower(): v
        for v in excel_map.values()
        if v['company_name'].strip()
    }
    excel_by_mobile = {
        v['mobile'].strip(): v
        for v in excel_map.values()
        if v['mobile'].strip()
    }

    excel_all = []
    returned = []
    not_returned = []
    mismatch_new_users = []
    brand_new = []

    for gstin, old in excel_map.items():
        is_back = gstin in db_by_gstin
        new = db_by_gstin.get(gstin)
        excel_all.append({
            **old,
            'returned_2027': is_back,
            'reg_no_2027': new.reg_no if new else '',
            'stall_size_2027': new.stall_size if new else None,
            'payment_status_2027': new.payment_status if new else '',
        })

        if is_back:
            mismatches = []
            if old['company_name'].lower() != new.company_name.lower():
                mismatches.append(f"Company ({old['company_name']} → {new.company_name})")
            if old['name'].lower() != new.name.lower():
                mismatches.append(f"Applicant ({old['name']} → {new.name})")
            if old['mobile'] != new.mobile:
                mismatches.append(f"Mobile ({old['mobile']} → {new.mobile})")
            if old['company_city'].lower() != new.company_city.lower():
                mismatches.append(f"City ({old['company_city']} → {new.company_city})")

            size_diff = new.stall_size - old['stall_size']
            row_data = {
                'gstin': gstin,
                'company_2026': old['company_name'],
                'company_2027': new.company_name,
                'name_2026': old['name'],
                'name_2027': new.name,
                'mobile_2026': old['mobile'],
                'mobile_2027': new.mobile,
                'stall_no_2026': old['stall_no_2026'],
                'stall_size_2026': old['stall_size'],
                'stall_size_2027': new.stall_size,
                'size_diff': size_diff,
                'reg_no_2027': new.reg_no,
                'payment_status': new.payment_status,
                'mismatches': mismatches,
                'booked_via': 'Existing User' if new.is_existing_imported else 'New User Form',
                'is_mismatch_or_new_flow': (not new.is_existing_imported) or len(mismatches) > 0,
            }
            returned.append(row_data)
            if row_data['is_mismatch_or_new_flow']:
                mismatch_new_users.append(row_data)
        else:
            not_returned.append({
                'gstin': gstin,
                'reg_no_2026': old['reg_no_2026'],
                'company_2026': old['company_name'],
                'name_2026': old['name'],
                'mobile_2026': old['mobile'],
                'city_2026': old['company_city'],
                'stall_size_2026': old['stall_size'],
                'stall_no_2026': old['stall_no_2026'],
            })

    for gstin, new in db_by_gstin.items():
        if gstin not in excel_map:
            # Check if company name or mobile matches someone from 2026 Excel even though GSTIN changed
            possible_2026 = (
                excel_by_company.get(new.company_name.strip().lower())
                or excel_by_mobile.get(new.mobile.strip())
            )
            if possible_2026:
                mismatch_new_users.append({
                    'gstin': f"{possible_2026['company_gstin']} → {gstin}",
                    'company_2026': possible_2026['company_name'],
                    'company_2027': new.company_name,
                    'name_2026': possible_2026['name'],
                    'name_2027': new.name,
                    'mobile_2026': possible_2026['mobile'],
                    'mobile_2027': new.mobile,
                    'stall_no_2026': possible_2026['stall_no_2026'],
                    'stall_size_2026': possible_2026['stall_size'],
                    'stall_size_2027': new.stall_size,
                    'size_diff': new.stall_size - possible_2026['stall_size'],
                    'reg_no_2027': new.reg_no,
                    'payment_status': new.payment_status,
                    'mismatches': ['GSTIN Changed / Matched via Company or Mobile'],
                    'booked_via': 'New User Form (GSTIN Changed)',
                    'is_mismatch_or_new_flow': True,
                })
            else:
                brand_new.append({
                    'gstin': gstin,
                    'company_2027': new.company_name,
                    'name_2027': new.name,
                    'mobile_2027': new.mobile,
                    'city_2027': new.company_city,
                    'stall_size_2027': new.stall_size,
                    'reg_no_2027': new.reg_no,
                    'payment_status': new.payment_status,
                })

    return Response({
        'excel_found': _get_2026_excel_path() is not None,
        'excel_all': excel_all,
        'returned': returned,
        'not_returned': not_returned,
        'mismatch_new_users': mismatch_new_users,
        'brand_new': brand_new,
        'total_2026': len(excel_map),
        'total_2027': len(db_by_gstin),
    })


@api_view(['POST'])
def admin_allot_stall(request, pk):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

    try:
        exhibitor = Exhibitor.objects.get(pk=pk)
    except Exhibitor.DoesNotExist:
        return Response({'error': 'Exhibitor not found.'}, status=status.HTTP_404_NOT_FOUND)

    stall_no = (request.data.get('stall_no') or '').strip()
    if not stall_no:
        return Response({'error': 'Stall number is required.'}, status=status.HTTP_400_BAD_REQUEST)

    exhibitor.stall_no = stall_no
    exhibitor.section = (request.data.get('section') or exhibitor.section).strip()
    exhibitor.location = (request.data.get('location') or exhibitor.location).strip()
    exhibitor.status = (request.data.get('status') or 'approved').strip()
    exhibitor.save()
    return Response({'exhibitor': ExhibitorSerializer(exhibitor).data})


@api_view(['GET', 'PATCH'])
def admin_settings(request):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)
    site_settings = SiteSettings.get_solo()
    if request.method == 'GET':
        return Response(SiteSettingsSerializer(site_settings).data)

    serializer = SiteSettingsSerializer(site_settings, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)