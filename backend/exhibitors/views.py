from decimal import Decimal
import hmac
import hashlib
import json
import uuid
import razorpay

from django.conf import settings
from django.core.signing import TimestampSigner, BadSignature, SignatureExpired
from django.views.decorators.csrf import csrf_exempt
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status

from .models import Exhibitor, SiteSettings, PaymentTransaction
from .serializers import ExhibitorSerializer, SiteSettingsSerializer


signer = TimestampSigner()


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

    if site_settings.mock_payment_mode or (not settings.RAZORPAY_KEY_ID.startswith('rzp_live_') and 'placeholder' in settings.RAZORPAY_KEY_ID):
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
    try:
        exhibitor = Exhibitor.objects.get(company_gstin=gstin)
    except Exhibitor.DoesNotExist:
        return Response({'error': 'No exhibitor found with this GSTIN.'}, status=status.HTTP_404_NOT_FOUND)
    return Response({'exhibitor': ExhibitorSerializer(exhibitor).data})


@api_view(['POST'])
def new_booking(request):
    data = request.data.copy()
    gstin = (data.get('company_gstin') or '').strip().upper()
    if not gstin:
        return Response({'error': 'Company GSTIN is required.'}, status=status.HTTP_400_BAD_REQUEST)
    if Exhibitor.objects.filter(company_gstin=gstin).exists():
        return Response({'error': 'An exhibitor with this GSTIN already exists. Please use Existing Exhibitor verification.'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        stall_size = int(data.get('stall_size', 9))
    except (ValueError, TypeError):
        return Response({'error': 'Invalid stall size.'}, status=status.HTTP_400_BAD_REQUEST)
    if stall_size < 1:
        return Response({'error': 'Stall size must be at least 1.'}, status=status.HTTP_400_BAD_REQUEST)

    site_settings = SiteSettings.get_solo()
    amount = site_settings.calculate_stall_price(stall_size)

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
        'contact_person': data.get('contact_person', '') or data.get('name', ''),
        'location_preference': 'new',
        'status': 'pending',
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

    payment_data = create_payment_order(exhibitor, amount, 'new_booking', stall_size)
    return Response({
        'exhibitor': ExhibitorSerializer(exhibitor).data,
        'payment_required': True,
        'payment': payment_data,
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def upgrade_booking(request):
    data = request.data
    gstin = (data.get('company_gstin') or '').strip().upper()
    if not gstin:
        return Response({'error': 'Company GSTIN is required.'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        exhibitor = Exhibitor.objects.get(company_gstin=gstin)
    except Exhibitor.DoesNotExist:
        return Response({'error': 'Exhibitor not found.'}, status=status.HTTP_404_NOT_FOUND)

    try:
        new_stall_size = int(data.get('stall_size', exhibitor.stall_size))
    except (ValueError, TypeError):
        return Response({'error': 'Invalid stall size.'}, status=status.HTTP_400_BAD_REQUEST)

    if new_stall_size < exhibitor.stall_size:
        return Response(
            {'error': f'Stall size can only be increased, not decreased (current: {exhibitor.stall_size}).'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    loc_pref = (data.get('location_preference') or 'same').strip().lower()
    if loc_pref not in ('same', 'relocate'):
        return Response(
            {'error': 'Invalid booth location preference. Choose Same Location or Relocation.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    editable_fields = [
        'name', 'mobile', 'email', 'company_email', 'company_contact',
        'company_city', 'company_state', 'company_country',
        'coordinator_mobile', 'contact_person', 'category',
    ]
    for field in editable_fields:
        if field in data and data[field] is not None:
            setattr(exhibitor, field, data[field])

    exhibitor.location_preference = loc_pref

    site_settings = SiteSettings.get_solo()
    old_stall_size = exhibitor.stall_size
    exhibitor.save()

    if new_stall_size == old_stall_size or not site_settings.payment_enabled:
        if new_stall_size > old_stall_size:
            exhibitor.stall_size = new_stall_size
            exhibitor.save()
        return Response({
            'exhibitor': ExhibitorSerializer(exhibitor).data,
            'payment_required': False,
        })

    diff_amount = site_settings.calculate_stall_price(new_stall_size) - site_settings.calculate_stall_price(old_stall_size)
    if diff_amount <= Decimal('0.00'):
        exhibitor.stall_size = new_stall_size
        exhibitor.save()
        return Response({
            'exhibitor': ExhibitorSerializer(exhibitor).data,
            'payment_required': False,
        })

    payment_data = create_payment_order(exhibitor, diff_amount, 'stall_upgrade', new_stall_size)
    return Response({
        'exhibitor': ExhibitorSerializer(exhibitor).data,
        'payment_required': True,
        'payment': payment_data,
    })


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
        return Response({'error': 'No exhibitor found with this GSTIN.'}, status=status.HTTP_404_NOT_FOUND)

    return Response({
        'allotment_active': True,
        'exhibitor': ExhibitorSerializer(exhibitor).data,
    })


@api_view(['POST'])
def admin_login(request):
    username = request.data.get('username', '')
    password = request.data.get('password', '')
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