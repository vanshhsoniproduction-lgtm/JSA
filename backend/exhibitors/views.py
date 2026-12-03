from decimal import Decimal
import csv
import hmac
import hashlib
import json
import uuid
from pathlib import Path
import openpyxl
import razorpay

from django.conf import settings
from django.core.signing import TimestampSigner, BadSignature, SignatureExpired
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status

from .models import Exhibitor, SiteSettings, PaymentTransaction
from .serializers import ExhibitorSerializer, SiteSettingsSerializer


signer = TimestampSigner()
EXCEL_2026_PATH = Path(settings.BASE_DIR) / 'data' / 'exhibitors.xlsx'


def _clean_str(val):
    if val is None:
        return ''
    s = str(val).strip()
    return '' if s == '—' else s


def _clean_int(val, default=9):
    if val is None or str(val).strip() in ('', '—'):
        return default
    try:
        return int(float(val))
    except (ValueError, TypeError):
        return default


def load_2026_excel_map():
    """Load 2026 exhibitors from Excel keyed by uppercase GSTIN."""
    if not EXCEL_2026_PATH.exists():
        return {}
    wb = openpyxl.load_workbook(EXCEL_2026_PATH, read_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    result = {}
    for row in rows[1:]:
        if not any(row):
            continue
        gstin = _clean_str(row[12]).upper()
        if not gstin:
            continue
        result[gstin] = {
            'reg_no_2026': _clean_str(row[1]),
            'name': _clean_str(row[2]),
            'mobile': _clean_str(row[3]),
            'email': _clean_str(row[4]),
            'company_name': _clean_str(row[5]),
            'stall_size': _clean_int(row[6], 9),
            'stall_no_2026': _clean_str(row[7]),
            'category': _clean_str(row[9]) or 'Exhibitor',
            'company_email': _clean_str(row[10]),
            'company_contact': _clean_str(row[11]),
            'company_gstin': gstin,
            'company_city': _clean_str(row[13]),
            'company_state': _clean_str(row[14]),
            'company_country': _clean_str(row[15]) or 'India',
            'coordinator_mobile': _clean_str(row[16]),
            'contact_person': _clean_str(row[17]),
        }
    return result


def verify_admin_token(request):
    auth = request.headers.get('Authorization', '')
    if not auth.startswith('Bearer '):
        return False
    token = auth.split(' ', 1)[1].strip()
    try:
        username = signer.unsign(token, max_age=86400)
        return username == settings.ADMIN_USERNAME
    except (BadSignature, SignatureExpired):
        return False


def create_payment_order(exhibitor, amount: Decimal, purpose: str, target_stall_size: int):
    site_settings = SiteSettings.get_solo()
    amount_paise = int(amount * 100)

    is_placeholder = (not settings.RAZORPAY_KEY_ID) or ('placeholder' in settings.RAZORPAY_KEY_ID)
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
            'key_id': settings.RAZORPAY_KEY_ID,
            'is_mock': True,
            'tx_id': tx.id,
        }

    client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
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
        'key_id': settings.RAZORPAY_KEY_ID,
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

    # 1. Check 2027 DB first
    if Exhibitor.objects.filter(company_gstin=gstin).exists():
        return Response({
            'already_registered': True,
            'error': 'You are already registered for JSA Silver Show 2027! Please check your allotment status.',
        }, status=status.HTTP_409_CONFLICT)

    # 2. Look up in 2026 Excel
    excel_map = load_2026_excel_map()
    if gstin not in excel_map:
        return Response({'error': 'No 2026 record found for this GSTIN. Please use New Booking.'}, status=status.HTTP_404_NOT_FOUND)

    return Response({'exhibitor': excel_map[gstin], 'already_registered': False})


@api_view(['POST'])
def new_booking(request):
    data = request.data.copy()
    gstin = (data.get('company_gstin') or '').strip().upper()
    if not gstin:
        return Response({'error': 'Company GSTIN is required.'}, status=status.HTTP_400_BAD_REQUEST)

    if Exhibitor.objects.filter(company_gstin=gstin).exists():
        return Response({
            'already_registered': True,
            'error': 'You are already registered for JSA Silver Show 2027! Please check your allotment status.',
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

    serializer = ExhibitorSerializer(data={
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
        'status': 'pending',
        'is_existing_imported': is_from_2026,
        'payment_status': 'unpaid' if site_settings.payment_enabled else 'paid',
    })
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    exhibitor = serializer.save()

    if not site_settings.payment_enabled:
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
        exhibitor.delete()
        return Response({'error': f'Payment gateway error: {str(exc)}'}, status=status.HTTP_502_BAD_GATEWAY)

    return Response({
        'exhibitor': ExhibitorSerializer(exhibitor).data,
        'payment_required': True,
        'payment': payment_data,
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def verify_payment(request):
    order_id = request.data.get('razorpay_order_id', '')
    payment_id = request.data.get('razorpay_payment_id', '')
    signature = request.data.get('razorpay_signature', '')

    try:
        tx = PaymentTransaction.objects.get(razorpay_order_id=order_id)
    except PaymentTransaction.DoesNotExist:
        return Response({'error': 'Order not found.'}, status=status.HTTP_404_NOT_FOUND)

    if tx.status == 'paid':
        return Response({'status': 'paid', 'exhibitor': ExhibitorSerializer(tx.exhibitor).data})

    if not tx.is_mock:
        client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
        try:
            client.utility.verify_payment_signature({
                'razorpay_order_id': order_id,
                'razorpay_payment_id': payment_id,
                'razorpay_signature': signature,
            })
        except razorpay.errors.SignatureVerificationError:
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

    return Response({'status': 'paid', 'exhibitor': ExhibitorSerializer(exhibitor).data})


@csrf_exempt
@api_view(['POST'])
def razorpay_webhook(request):
    webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET
    signature = request.headers.get('X-Razorpay-Signature', '')
    body = request.body

    if webhook_secret and 'placeholder' not in webhook_secret:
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
        except PaymentTransaction.DoesNotExist:
            pass

    return Response({'status': 'ok'})


@api_view(['GET'])
def check_allotment(request):
    site_settings = SiteSettings.get_solo()
    if not site_settings.allotment_active:
        return Response({
            'allotment_active': False,
            'message': 'Stall allotments are not yet open. Please check back later.',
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
    if username == settings.ADMIN_USERNAME and password == settings.ADMIN_PASSWORD:
        token = signer.sign(username)
        return Response({'token': token, 'username': username})
    return Response({'error': 'Invalid credentials.'}, status=status.HTTP_401_UNAUTHORIZED)


@api_view(['GET'])
def admin_exhibitors(request):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)
    qs = Exhibitor.objects.all().order_by('-updated_at')
    return Response({'exhibitors': ExhibitorSerializer(qs, many=True).data})


@api_view(['GET'])
def admin_export_csv(request):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

    response = HttpResponse(content_type='text/csv')
    response['Content-Disposition'] = 'attachment; filename="jsa_2027_exhibitors.csv"'
    writer = csv.writer(response)
    writer.writerow([
        'Reg No', 'Company Name', 'GSTIN', 'Name', 'Mobile', 'Email',
        'Stall Size', 'Stall No', 'Section', 'Location', 'Payment Status', 'Amount Paid', 'Status'
    ])
    for ex in Exhibitor.objects.all().order_by('-created_at'):
        writer.writerow([
            ex.reg_no, ex.company_name, ex.company_gstin, ex.name, ex.mobile, ex.email,
            ex.stall_size, ex.stall_no, ex.section, ex.location, ex.payment_status, ex.amount_paid, ex.status
        ])
    return response


@api_view(['GET'])
def admin_compare_2026(request):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)

    excel_map = load_2026_excel_map()
    db_exhibitors = {ex.company_gstin.upper(): ex for ex in Exhibitor.objects.all()}

    returned = []
    not_returned = []
    brand_new = []

    for gstin, old in excel_map.items():
        if gstin in db_exhibitors:
            new = db_exhibitors[gstin]
            mismatches = []
            if old['company_name'].lower() != new.company_name.lower():
                mismatches.append('Company Name')
            if old['name'].lower() != new.name.lower():
                mismatches.append('Applicant Name')
            if old['mobile'] != new.mobile:
                mismatches.append('Mobile')
            returned.append({
                'gstin': gstin,
                'company_2026': old['company_name'],
                'company_2027': new.company_name,
                'stall_size_2026': old['stall_size'],
                'stall_size_2027': new.stall_size,
                'reg_no_2027': new.reg_no,
                'payment_status': new.payment_status,
                'mismatches': mismatches,
                'booked_via': 'Existing' if new.is_existing_imported else 'New Form (Mismatch/Re-entry)',
            })
        else:
            not_returned.append({
                'gstin': gstin,
                'company_2026': old['company_name'],
                'name_2026': old['name'],
                'mobile_2026': old['mobile'],
                'stall_size_2026': old['stall_size'],
                'stall_no_2026': old['stall_no_2026'],
            })

    for gstin, new in db_exhibitors.items():
        if gstin not in excel_map:
            brand_new.append({
                'gstin': gstin,
                'company_2027': new.company_name,
                'name_2027': new.name,
                'stall_size_2027': new.stall_size,
                'reg_no_2027': new.reg_no,
                'payment_status': new.payment_status,
            })

    return Response({
        'returned': returned,
        'not_returned': not_returned,
        'brand_new': brand_new,
        'total_2026': len(excel_map),
        'total_2027': len(db_exhibitors),
    })


@api_view(['POST'])
def admin_allot_stall(request, pk):
    if not verify_admin_token(request):
        return Response({'error': 'Unauthorized'}, status=status.HTTP_401_UNAUTHORIZED)
    site_settings = SiteSettings.get_solo()
    if not site_settings.allotment_active:
        return Response({'error': 'Allotment is currently deactivated in Settings.'}, status=status.HTTP_403_FORBIDDEN)

    try:
        exhibitor = Exhibitor.objects.get(pk=pk)
    except Exhibitor.DoesNotExist:
        return Response({'error': 'Exhibitor not found.'}, status=status.HTTP_404_NOT_FOUND)

    exhibitor.stall_no = (request.data.get('stall_no') or '').strip()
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
