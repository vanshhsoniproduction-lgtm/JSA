import React, { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

const STALL_SIZES = [9, 12, 18, 21, 28, 36, 48];

const EMPTY_FORM = {
  name: '',
  mobile: '',
  email: '',
  company_name: '',
  company_gstin: '',
  company_email: '',
  company_contact: '',
  company_city: '',
  company_state: '',
  company_country: 'India',
  contact_person: '',
  coordinator_mobile: '',
  category: 'Exhibitor',
  stall_size: 9,
};

export default function BookingPage() {
  const [mode, setMode] = useState('new'); // 'new' | 'existing'
  const [settings, setSettings] = useState(null);
  const [gstinSearch, setGstinSearch] = useState('');
  const [existingExhibitor, setExistingExhibitor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mockPayment, setMockPayment] = useState(null);
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const [popup, setPopup] = useState(null); // { type: 'success' | 'error' | 'already_registered', title, message, details? }
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    apiRequest('/settings/public/')
      .then(setSettings)
      .catch(() => {});
  }, []);

  const switchMode = (newMode) => {
    setMode(newMode);
    setForm(EMPTY_FORM);
    setGstinSearch('');
    setExistingExhibitor(null);
    setAcceptedPolicies(false);
    setError('');
  };

  const calcPrice = (size) => {
    if (!settings) return 0;
    const base = parseFloat(settings.base_price || '1');
    const inc = parseFloat(settings.price_increment || '0.1');
    if (size <= 1) return base;
    return Number((base + size * inc).toFixed(2));
  };

  const handleField = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleLookup = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest(`/exhibitors/lookup/?gstin=${encodeURIComponent(gstinSearch.trim())}`);
      setExistingExhibitor(res.exhibitor);
      setForm({
        name: res.exhibitor.name || '',
        mobile: res.exhibitor.mobile || '',
        email: res.exhibitor.email || '',
        company_name: res.exhibitor.company_name || '',
        company_gstin: res.exhibitor.company_gstin || '',
        company_email: res.exhibitor.company_email || '',
        company_contact: res.exhibitor.company_contact || '',
        company_city: res.exhibitor.company_city || '',
        company_state: res.exhibitor.company_state || '',
        company_country: res.exhibitor.company_country || 'India',
        contact_person: res.exhibitor.contact_person || '',
        coordinator_mobile: res.exhibitor.coordinator_mobile || '',
        category: res.exhibitor.category || 'Exhibitor',
        stall_size: STALL_SIZES.includes(res.exhibitor.stall_size) ? res.exhibitor.stall_size : 9,
      });
    } catch (err) {
      setExistingExhibitor(null);
      if (err.message.toLowerCase().includes('already registered')) {
        setPopup({
          type: 'already_registered',
          title: 'Already Registered for 2027',
          message: err.message,
        });
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const launchRazorpayOrMock = (payment) => {
    if (payment.is_mock || !window.Razorpay) {
      setMockPayment(payment);
      return;
    }
    const rzp = new window.Razorpay({
      key: payment.key_id,
      amount: payment.amount_paise,
      currency: payment.currency,
      name: 'JSA Silver Show 2027',
      description: 'Exhibitor Stall Booking',
      order_id: payment.order_id,
      prefill: {
        name: form.name,
        email: form.email || form.company_email || '',
        contact: form.mobile,
      },
      handler: async (response) => {
        try {
          const verified = await apiRequest('/payments/verify/', {
            method: 'POST',
            body: JSON.stringify(response),
          });
          setPopup({
            type: 'success',
            title: 'Payment & Booking Confirmed!',
            message: `Your stall booking for JSA Silver Show 2027 is confirmed.`,
            details: `Reg No: ${verified.exhibitor.reg_no} | Stall Size: ${verified.exhibitor.stall_size} sqm | Paid: ₹${payment.amount}`,
          });
          setForm(EMPTY_FORM);
          setExistingExhibitor(null);
          setGstinSearch('');
        } catch (err) {
          setPopup({
            type: 'error',
            title: 'Payment Verification Failed',
            message: err.message,
          });
        }
      },
    });
    rzp.on('payment.failed', (resp) => {
      setPopup({
        type: 'error',
        title: 'Payment Failed',
        message: resp.error?.description || 'Your payment could not be completed. Please try again.',
      });
    });
    rzp.open();
  };

  const handleCompleteMockPayment = async () => {
    if (!mockPayment) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/payments/verify/', {
        method: 'POST',
        body: JSON.stringify({
          razorpay_order_id: mockPayment.order_id,
          razorpay_payment_id: `pay_mock_${Date.now()}`,
          razorpay_signature: 'mock_signature',
        }),
      });
      const paidAmt = mockPayment.amount;
      setMockPayment(null);
      setPopup({
        type: 'success',
        title: 'Payment & Booking Confirmed!',
        message: 'Your stall booking for JSA Silver Show 2027 is confirmed.',
        details: `Reg No: ${res.exhibitor.reg_no} | Stall Size: ${res.exhibitor.stall_size} sqm | Paid: ₹${paidAmt}`,
      });
      setForm(EMPTY_FORM);
      setExistingExhibitor(null);
      setGstinSearch('');
    } catch (err) {
      setPopup({
        type: 'error',
        title: 'Payment Failed',
        message: err.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/exhibitors/new-booking/', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          is_existing_2026: mode === 'existing',
        }),
      });
      if (res.payment_required && res.payment) {
        launchRazorpayOrMock(res.payment);
      } else {
        setPopup({
          type: 'success',
          title: 'Booking Confirmed!',
          message: 'Your stall booking for JSA Silver Show 2027 is confirmed.',
          details: `Reg No: ${res.exhibitor.reg_no} | Stall Size: ${res.exhibitor.stall_size} sqm`,
        });
      }
    } catch (err) {
      if (err.message.toLowerCase().includes('already registered')) {
        setPopup({
          type: 'already_registered',
          title: 'Already Registered for 2027',
          message: err.message,
        });
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const payableAmount = calcPrice(Number(form.stall_size));

  return (
    <div className="jsa-portal-wrap jsa-standalone">
      <div className="jsa-standalone-header">
        <div>
          <span className="jsa-standalone-kicker">JSA SILVER SHOW 2027</span>
          <h2 style={{ margin: '4px 0 0' }}>Exhibitor Stall Booking</h2>
        </div>
        <a href="/" className="jsa-btn jsa-btn-secondary" style={{ textDecoration: 'none' }}>
          ← Back to Home
        </a>
      </div>

      <div className="jsa-card">
        <div className="jsa-tabs">
          <button
            type="button"
            className={`jsa-tab-btn ${mode === 'new' ? 'active' : ''}`}
            onClick={() => switchMode('new')}
          >
            New Booking
          </button>
          <button
            type="button"
            className={`jsa-tab-btn ${mode === 'existing' ? 'active' : ''}`}
            onClick={() => switchMode('existing')}
          >
            Existing User (2026 Exhibitor)
          </button>
        </div>

        {error && <div className="jsa-alert jsa-alert-error">{error}</div>}

        {mode === 'existing' && (
          <form onSubmit={handleLookup} style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="Enter 2026 Company GSTIN (e.g. 08DCMPG0017G1ZX)"
              value={gstinSearch}
              onChange={(e) => setGstinSearch(e.target.value.toUpperCase())}
              required
              style={{ flex: 1, minWidth: 240, padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
            />
            <button type="submit" className="jsa-btn" disabled={loading}>
              {loading ? 'Searching...' : 'Fetch 2026 Details'}
            </button>
          </form>
        )}

        {(mode === 'new' || existingExhibitor) && (
          <form onSubmit={handleSubmit}>
            <div className="jsa-grid">
              <div className="jsa-field">
                <label>Company GSTIN *</label>
                <input
                  value={form.company_gstin}
                  onChange={(e) => handleField('company_gstin', e.target.value.toUpperCase())}
                  disabled={mode === 'existing'}
                  required
                />
              </div>
              <div className="jsa-field">
                <label>Company Name *</label>
                <input
                  value={form.company_name}
                  onChange={(e) => handleField('company_name', e.target.value)}
                  required
                />
              </div>
              <div className="jsa-field">
                <label>Applicant Name *</label>
                <input value={form.name} onChange={(e) => handleField('name', e.target.value)} required />
              </div>
              <div className="jsa-field">
                <label>Mobile *</label>
                <input value={form.mobile} onChange={(e) => handleField('mobile', e.target.value)} required />
              </div>
              <div className="jsa-field">
                <label>Email</label>
                <input type="email" value={form.email} onChange={(e) => handleField('email', e.target.value)} />
              </div>
              <div className="jsa-field">
                <label>Contact Person</label>
                <input value={form.contact_person} onChange={(e) => handleField('contact_person', e.target.value)} />
              </div>
              <div className="jsa-field">
                <label>Coordinator Mobile</label>
                <input value={form.coordinator_mobile} onChange={(e) => handleField('coordinator_mobile', e.target.value)} />
              </div>
              <div className="jsa-field">
                <label>Company Contact</label>
                <input value={form.company_contact} onChange={(e) => handleField('company_contact', e.target.value)} />
              </div>
              <div className="jsa-field">
                <label>Company City *</label>
                <input value={form.company_city} onChange={(e) => handleField('company_city', e.target.value)} required />
              </div>
              <div className="jsa-field">
                <label>Company State *</label>
                <input value={form.company_state} onChange={(e) => handleField('company_state', e.target.value)} required />
              </div>
              <div className="jsa-field">
                <label>Stall Size (sqm) *</label>
                <select
                  value={form.stall_size}
                  onChange={(e) => handleField('stall_size', Number(e.target.value))}
                >
                  {STALL_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s} sqm (₹{calcPrice(s)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ marginTop: 20 }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: '0.9rem', color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={acceptedPolicies}
                  onChange={(e) => setAcceptedPolicies(e.target.checked)}
                  required
                  style={{ marginTop: 3 }}
                />
                <span>
                  I agree to the <strong>Terms & Conditions</strong>, <strong>Privacy Policy</strong>,{' '}
                  <strong>Refund & Cancellation Policy</strong> (all payments are non-refundable), and{' '}
                  <strong>Shipping & Delivery Policy</strong>.
                </span>
              </label>
            </div>

            <div style={{ marginTop: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                Payable Amount: ₹{payableAmount}
              </div>
              <button type="submit" className="jsa-btn" disabled={loading || !acceptedPolicies}>
                {loading
                  ? 'Processing...'
                  : payableAmount > 0 && settings?.payment_enabled
                  ? `Pay ₹${payableAmount} & Confirm`
                  : 'Save & Confirm'}
              </button>
            </div>
          </form>
        )}
      </div>

      {mockPayment && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal">
            <h3 style={{ marginTop: 0 }}>Test Payment (Mock Razorpay)</h3>
            <p style={{ color: '#475569' }}>
              Order ID: <strong>{mockPayment.order_id}</strong>
              <br />
              Amount: <strong>₹{mockPayment.amount}</strong>
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              <button type="button" className="jsa-btn jsa-btn-secondary" onClick={() => setMockPayment(null)}>
                Cancel
              </button>
              <button type="button" className="jsa-btn" onClick={handleCompleteMockPayment} disabled={loading}>
                {loading ? 'Verifying...' : 'Simulate Payment Success'}
              </button>
            </div>
          </div>
        </div>
      )}

      {popup && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal">
            <h3 style={{ marginTop: 0, color: popup.type === 'error' ? '#b91c1c' : '#0f172a' }}>
              {popup.title}
            </h3>
            <p style={{ color: '#475569', lineHeight: 1.5 }}>{popup.message}</p>
            {popup.details && (
              <div className="jsa-alert jsa-alert-success" style={{ marginTop: 12 }}>
                {popup.details}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              {popup.type === 'already_registered' && (
                <a href="/allotment" className="jsa-btn" style={{ textDecoration: 'none' }}>
                  Check Allotment
                </a>
              )}
              <button type="button" className="jsa-btn jsa-btn-secondary" onClick={() => setPopup(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
