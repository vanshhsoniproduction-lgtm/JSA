import React, { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

const BASE_STALL_SIZES = [9, 12, 18, 21, 28, 36, 48];

const createEmptyNewForm = () => ({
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
  location_preference: 'new',
});

const createEmptyExistingForm = () => ({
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
  location_preference: 'same',
});

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existingScript = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function BookingPage({ onNavigate }) {
  const [mode, setMode] = useState('new'); // 'new' | 'existing'
  const [settings, setSettings] = useState(null);

  // Completely isolated states for New User vs Existing 2026 User
  const [newForm, setNewForm] = useState(createEmptyNewForm);
  const [newAcceptedPolicies, setNewAcceptedPolicies] = useState(false);
  const [newError, setNewError] = useState('');

  const [gstinSearch, setGstinSearch] = useState('');
  const [existingRecord2026, setExistingRecord2026] = useState(null);
  const [existingForm, setExistingForm] = useState(createEmptyExistingForm);
  const [existingAcceptedPolicies, setExistingAcceptedPolicies] = useState(false);
  const [existingError, setExistingError] = useState('');

  const [loading, setLoading] = useState(false);
  const [mockPayment, setMockPayment] = useState(null);
  const [pendingPaymentContext, setPendingPaymentContext] = useState(null);

  // Custom modal popup (never browser alert)
  // { type: 'success' | 'error' | 'already_registered' | 'cancelled', title, message, rows?: [{label, value}] }
  const [popup, setPopup] = useState(null);

  useEffect(() => {
    apiRequest('/settings/public/')
      .then(setSettings)
      .catch(() => {});
  }, []);

  const activeForm = mode === 'new' ? newForm : existingForm;
  const activeAcceptedPolicies = mode === 'new' ? newAcceptedPolicies : existingAcceptedPolicies;
  const activeError = mode === 'new' ? newError : existingError;

  const setActiveError = (msg) => {
    if (mode === 'new') setNewError(msg);
    else setExistingError(msg);
  };

  const handleField = (key, value) => {
    if (mode === 'new') {
      setNewForm((prev) => ({ ...prev, [key]: value }));
    } else {
      setExistingForm((prev) => ({ ...prev, [key]: value }));
    }
  };

  const setAcceptedPolicies = (checked) => {
    if (mode === 'new') setNewAcceptedPolicies(checked);
    else setExistingAcceptedPolicies(checked);
  };

  const calcPrice = (size) => {
    if (!settings) return 0;
    const base = parseFloat(settings.base_price || '1');
    const inc = parseFloat(settings.price_increment || '0.1');
    if (size <= 1) return base;
    return Number((base + size * inc).toFixed(2));
  };

  const getStallSizeOptions = () => {
    const set = new Set(BASE_STALL_SIZES);
    if (mode === 'existing' && existingRecord2026?.stall_size) {
      set.add(Number(existingRecord2026.stall_size));
    }
    return Array.from(set).sort((a, b) => a - b);
  };

  const goToAllotment = () => {
    setPopup(null);
    if (onNavigate) {
      onNavigate('check-allotment');
    } else {
      window.location.href = '/allotment';
    }
  };

  const resetCurrentFormAfterSuccess = (bookedMode) => {
    if (bookedMode === 'new') {
      setNewForm(createEmptyNewForm());
      setNewAcceptedPolicies(false);
      setNewError('');
    } else {
      setExistingForm(createEmptyExistingForm());
      setExistingRecord2026(null);
      setGstinSearch('');
      setExistingAcceptedPolicies(false);
      setExistingError('');
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    setExistingError('');
    const queryGstin = gstinSearch.trim().toUpperCase();
    if (!queryGstin) return;

    setLoading(true);
    try {
      const res = await apiRequest(`/exhibitors/lookup/?gstin=${encodeURIComponent(queryGstin)}`);
      const ex = res.exhibitor;
      setExistingRecord2026(ex);
      setExistingForm({
        name: ex.name || '',
        mobile: ex.mobile || '',
        email: ex.email || '',
        company_name: ex.company_name || '',
        company_gstin: ex.company_gstin || queryGstin,
        company_email: ex.company_email || '',
        company_contact: ex.company_contact || '',
        company_city: ex.company_city || '',
        company_state: ex.company_state || '',
        company_country: ex.company_country || 'India',
        contact_person: ex.contact_person || '',
        coordinator_mobile: ex.coordinator_mobile || '',
        category: ex.category || 'Exhibitor',
        stall_size: Number(ex.stall_size) || 9,
        location_preference: 'same',
      });
    } catch (err) {
      setExistingRecord2026(null);
      if (err.message.toLowerCase().includes('already registered')) {
        setPopup({
          type: 'already_registered',
          title: 'Already Registered for 2027',
          message:
            'This Company GSTIN is already registered for JSA Silver Show 2027. Please check your stall allotment status.',
        });
      } else {
        setExistingError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const launchRazorpayOrMock = async (payment, formSnapshot, bookedMode) => {
    setPendingPaymentContext({ payment, formSnapshot, bookedMode });

    if (payment.is_mock) {
      setMockPayment({ ...payment, bookedMode });
      return;
    }

    const loaded = await loadRazorpayScript();
    if (!loaded || !window.Razorpay) {
      setPopup({
        type: 'error',
        title: 'Payment Gateway Unavailable',
        message:
          'Unable to load Razorpay Checkout. Please check your internet connection or disable ad-blockers and try again.',
      });
      return;
    }

    const rzp = new window.Razorpay({
      key: payment.key_id,
      amount: payment.amount_paise,
      currency: payment.currency || 'INR',
      name: 'JSA Silver Show 2027',
      description: `Stall Booking (${formSnapshot.stall_size} sqm)`,
      order_id: payment.order_id,
      prefill: {
        name: formSnapshot.name,
        email: formSnapshot.email || formSnapshot.company_email || '',
        contact: formSnapshot.mobile,
      },
      theme: {
        color: '#db2777',
      },
      modal: {
        ondismiss: () => {
          setPopup({
            type: 'cancelled',
            title: 'Payment Not Completed',
            message:
              'You closed the Razorpay window before completing payment. Your stall booking is not confirmed until payment is completed.',
          });
        },
      },
      handler: async (response) => {
        setLoading(true);
        try {
          const verified = await apiRequest('/payments/verify/', {
            method: 'POST',
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          resetCurrentFormAfterSuccess(bookedMode);
          setPendingPaymentContext(null);
          setPopup({
            type: 'success',
            title: 'Payment Successful & Booking Confirmed!',
            message: 'Thank you! Your stall booking for JSA Silver Show 2027 has been confirmed.',
            rows: [
              { label: 'Company', value: verified.exhibitor.company_name },
              { label: 'GSTIN', value: verified.exhibitor.company_gstin },
              { label: 'Registration No', value: verified.exhibitor.reg_no },
              { label: 'Stall Size', value: `${verified.exhibitor.stall_size} sqm` },
              { label: 'Amount Paid', value: `₹${payment.amount}` },
              { label: 'Payment ID', value: response.razorpay_payment_id },
            ],
          });
        } catch (err) {
          setPopup({
            type: 'error',
            title: 'Payment Verification Issue',
            message:
              err.message ||
              'We could not verify your payment signature. Please contact the JSA Secretariat if money was deducted.',
          });
        } finally {
          setLoading(false);
        }
      },
    });

    rzp.on('payment.failed', (resp) => {
      setPopup({
        type: 'error',
        title: 'Payment Failed',
        message:
          resp?.error?.description ||
          'Your payment could not be processed by Razorpay. Please try again.',
      });
    });

    rzp.open();
  };

  const handleCompleteMockPayment = async () => {
    if (!mockPayment) return;
    setLoading(true);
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
      const bookedMode = mockPayment.bookedMode;
      setMockPayment(null);
      setPendingPaymentContext(null);
      resetCurrentFormAfterSuccess(bookedMode);
      setPopup({
        type: 'success',
        title: 'Payment Successful & Booking Confirmed!',
        message: 'Thank you! Your stall booking for JSA Silver Show 2027 has been confirmed.',
        rows: [
          { label: 'Company', value: res.exhibitor.company_name },
          { label: 'GSTIN', value: res.exhibitor.company_gstin },
          { label: 'Registration No', value: res.exhibitor.reg_no },
          { label: 'Stall Size', value: `${res.exhibitor.stall_size} sqm` },
          { label: 'Amount Paid', value: `₹${paidAmt}` },
        ],
      });
    } catch (err) {
      setMockPayment(null);
      setPopup({
        type: 'error',
        title: 'Payment Failed',
        message: err.message || 'Unable to verify payment. Please try again.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setActiveError('');
    setLoading(true);
    const currentMode = mode;
    const formSnapshot = { ...activeForm };

    try {
      const res = await apiRequest('/exhibitors/new-booking/', {
        method: 'POST',
        body: JSON.stringify({
          ...formSnapshot,
          is_existing_2026: currentMode === 'existing',
        }),
      });

      if (res.payment_required && res.payment) {
        await launchRazorpayOrMock(res.payment, formSnapshot, currentMode);
      } else {
        resetCurrentFormAfterSuccess(currentMode);
        setPopup({
          type: 'success',
          title: 'Booking Confirmed!',
          message: 'Your stall booking for JSA Silver Show 2027 has been recorded.',
          rows: [
            { label: 'Company', value: res.exhibitor.company_name },
            { label: 'Registration No', value: res.exhibitor.reg_no },
            { label: 'Stall Size', value: `${res.exhibitor.stall_size} sqm` },
          ],
        });
      }
    } catch (err) {
      if (err.message.toLowerCase().includes('already registered')) {
        setPopup({
          type: 'already_registered',
          title: 'Already Registered for 2027',
          message:
            'This Company GSTIN is already registered for JSA Silver Show 2027. Please check your stall allotment status.',
        });
      } else {
        setActiveError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const payableAmount = calcPrice(Number(activeForm.stall_size));
  const previous2026Size = existingRecord2026 ? Number(existingRecord2026.stall_size) : null;
  const currentSelectedSize = Number(activeForm.stall_size);

  return (
    <div className="intent-page-bg">
      <div className="intent-container">
        <div className="intent-topbar">
          <a
            href="/"
            className="intent-back-link"
            onClick={(e) => {
              if (onNavigate) {
                e.preventDefault();
                onNavigate('home');
              }
            }}
          >
            ← Back to Home
          </a>
          <span className="intent-venue-tag">BM Birla Auditorium, Jaipur</span>
        </div>

        <div className="intent-sheet">
          {/* Header */}
          <div className="intent-header">
            <img src="/Logo_01.png" alt="JSA Logo" className="intent-logo" />
            <div className="intent-header-text">
              <div className="intent-kicker">JSA SILVER SHOW 2027</div>
              <h1 className="intent-title">Exhibitor Intent & Stall Booking</h1>
              <div className="intent-dates-pill">
                12, 13 & 14 November 2027 • Jaipur
              </div>
            </div>
          </div>

          <div className="intent-intro-box">
            <p className="intent-salutation">Dear Exhibitor,</p>
            <p className="intent-welcome-text">
              Welcome to the official exhibitor registration portal for JSA Silver Show 2027. Both new exhibitors and 2026 returning exhibitors can select their desired booth size (including upgrades or downgrades) and confirm their participation online.
            </p>

            <div className="intent-rate-banner">
              <div>
                <span className="rate-label">SELECTED STALL AREA</span>
                <div className="rate-area-preview">
                  {activeForm.stall_size} <span>sqm</span>
                </div>
              </div>
              <div>
                <span className="rate-label">TOTAL PAYABLE AMOUNT (2027)</span>
                <div className="rate-price">
                  ₹{payableAmount} <span>(Full Booking Fee)</span>
                </div>
              </div>
            </div>

            {mode === 'existing' && existingRecord2026 && (
              <div className="intent-note-alert">
                <strong>2026 Archive Record Loaded:</strong> Previous Stall Size:{' '}
                <strong>{existingRecord2026.stall_size} sqm</strong>
                {existingRecord2026.stall_no_2026 ? ` (2026 Stall: ${existingRecord2026.stall_no_2026})` : ''}. You may upgrade, retain, or downgrade your stall size for 2027; full 2027 stall charges apply.
              </div>
            )}
          </div>

          {/* Isolated Mode Switcher */}
          <div className="intent-mode-bar">
            <button
              type="button"
              className={`intent-mode-btn ${mode === 'new' ? 'active' : ''}`}
              onClick={() => setMode('new')}
            >
              <span className="mode-title">New Booking (2027)</span>
              <span className="mode-sub">First-time exhibitor registration for 2027</span>
            </button>
            <button
              type="button"
              className={`intent-mode-btn ${mode === 'existing' ? 'active' : ''}`}
              onClick={() => setMode('existing')}
            >
              <span className="mode-title">Existing User (2026 Exhibitor)</span>
              <span className="mode-sub">Fetch your 2026 Excel details using Company GSTIN</span>
            </button>
          </div>

          {activeError && <div className="jsa-alert jsa-alert-error">{activeError}</div>}

          {/* Existing 2026 Exhibitor Excel Lookup */}
          {mode === 'existing' && (
            <form onSubmit={handleLookup} className="intent-lookup-box">
              <label className="lookup-label">Enter Your 2026 Company GSTIN *</label>
              <div className="lookup-row">
                <input
                  type="text"
                  placeholder="e.g. 08DCMPG0017G1ZX"
                  value={gstinSearch}
                  onChange={(e) => setGstinSearch(e.target.value.toUpperCase())}
                  required
                />
                <button type="submit" className="intent-btn-primary" disabled={loading}>
                  {loading ? 'Searching 2026 Archive...' : 'Fetch 2026 Details'}
                </button>
              </div>
            </form>
          )}

          {/* Form Body */}
          {(mode === 'new' || existingRecord2026) && (
            <form onSubmit={handleSubmit}>
              {/* Section 1: Company & GST Details */}
              <div className="intent-section">
                <div className="intent-section-head">
                  <span className="sec-num">1</span>
                  <h2>COMPANY & GST DETAILS</h2>
                </div>
                <div className="intent-grid-2">
                  <div className="intent-field">
                    <label>Company GSTIN *</label>
                    <input
                      value={activeForm.company_gstin}
                      onChange={(e) => handleField('company_gstin', e.target.value.toUpperCase())}
                      disabled={mode === 'existing'}
                      placeholder="15-digit GSTIN"
                      required
                    />
                  </div>
                  <div className="intent-field">
                    <label>Company Name *</label>
                    <input
                      value={activeForm.company_name}
                      onChange={(e) => handleField('company_name', e.target.value)}
                      required
                    />
                  </div>
                  <div className="intent-field">
                    <label>Company Email</label>
                    <input
                      type="email"
                      value={activeForm.company_email}
                      onChange={(e) => handleField('company_email', e.target.value)}
                    />
                  </div>
                  <div className="intent-field">
                    <label>Company Contact No.</label>
                    <input
                      value={activeForm.company_contact}
                      onChange={(e) => handleField('company_contact', e.target.value)}
                    />
                  </div>
                  <div className="intent-field">
                    <label>City *</label>
                    <input
                      value={activeForm.company_city}
                      onChange={(e) => handleField('company_city', e.target.value)}
                      required
                    />
                  </div>
                  <div className="intent-field">
                    <label>State *</label>
                    <input
                      value={activeForm.company_state}
                      onChange={(e) => handleField('company_state', e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Applicant & Coordinator Details */}
              <div className="intent-section">
                <div className="intent-section-head">
                  <span className="sec-num">2</span>
                  <h2>APPLICANT & COORDINATOR DETAILS</h2>
                </div>
                <div className="intent-grid-2">
                  <div className="intent-field">
                    <label>Applicant / Director Name *</label>
                    <input
                      value={activeForm.name}
                      onChange={(e) => handleField('name', e.target.value)}
                      required
                    />
                  </div>
                  <div className="intent-field">
                    <label>Primary Mobile Number *</label>
                    <input
                      value={activeForm.mobile}
                      onChange={(e) => handleField('mobile', e.target.value)}
                      required
                    />
                  </div>
                  <div className="intent-field">
                    <label>Applicant Email</label>
                    <input
                      type="email"
                      value={activeForm.email}
                      onChange={(e) => handleField('email', e.target.value)}
                    />
                  </div>
                  <div className="intent-field">
                    <label>Contact Person</label>
                    <input
                      value={activeForm.contact_person}
                      onChange={(e) => handleField('contact_person', e.target.value)}
                    />
                  </div>
                  <div className="intent-field">
                    <label>Coordinator Mobile</label>
                    <input
                      value={activeForm.coordinator_mobile}
                      onChange={(e) => handleField('coordinator_mobile', e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: Stall Size Selection (Upgrade / Retain / Downgrade) */}
              <div className="intent-section">
                <div className="intent-section-head">
                  <span className="sec-num">3</span>
                  <h2>STALL AREA SELECTION (2027)</h2>
                </div>
                <div className="intent-grid-2">
                  <div className="intent-field">
                    <label>Select Stall Size (sqm) *</label>
                    <select
                      value={activeForm.stall_size}
                      onChange={(e) => handleField('stall_size', Number(e.target.value))}
                    >
                      {getStallSizeOptions().map((size) => {
                        let tag = '';
                        if (mode === 'existing' && previous2026Size) {
                          if (size === previous2026Size) tag = ' • Same as 2026';
                          else if (size > previous2026Size) tag = ` • Upgrade (+${size - previous2026Size} sqm)`;
                          else tag = ` • Downgrade (-${previous2026Size - size} sqm)`;
                        }
                        return (
                          <option key={size} value={size}>
                            {size} sqm — ₹{calcPrice(size)}
                            {tag}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  {mode === 'existing' && previous2026Size && (
                    <div className="intent-field">
                      <label>2026 vs 2027 Size Change</label>
                      <div className="readonly-size-box">
                        {currentSelectedSize === previous2026Size && (
                          <span>Unchanged ({previous2026Size} sqm)</span>
                        )}
                        {currentSelectedSize > previous2026Size && (
                          <strong style={{ color: '#059669' }}>
                            Upgrade: {previous2026Size} → {currentSelectedSize} sqm (+{currentSelectedSize - previous2026Size} sqm)
                          </strong>
                        )}
                        {currentSelectedSize < previous2026Size && (
                          <strong style={{ color: '#d97706' }}>
                            Downgrade: {previous2026Size} → {currentSelectedSize} sqm (-{previous2026Size - currentSelectedSize} sqm)
                          </strong>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {mode === 'existing' && (
                  <div style={{ marginTop: 18 }}>
                    <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: '#334155', marginBottom: 8 }}>
                      Booth Location Preference
                    </label>
                    <div className="location-pref-grid">
                      <label className={`pref-option-card ${activeForm.location_preference === 'same' ? 'selected' : ''}`}>
                        <input
                          type="radio"
                          name="location_preference"
                          checked={activeForm.location_preference === 'same'}
                          onChange={() => handleField('location_preference', 'same')}
                        />
                        <span className="pref-radio-custom" />
                        <div className="pref-text">
                          <strong>Retain Same Location</strong>
                          <span>Prefer the same booth position as 2026 (subject to layout & size).</span>
                        </div>
                      </label>
                      <label className={`pref-option-card ${activeForm.location_preference === 'relocate' ? 'selected' : ''}`}>
                        <input
                          type="radio"
                          name="location_preference"
                          checked={activeForm.location_preference === 'relocate'}
                          onChange={() => handleField('location_preference', 'relocate')}
                        />
                        <span className="pref-radio-custom" />
                        <div className="pref-text">
                          <strong>Request Relocation</strong>
                          <span>Open to a new booth location for JSA Silver Show 2027.</span>
                        </div>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Declaration */}
              <div className="intent-section">
                <label className="intent-declaration-box">
                  <input
                    type="checkbox"
                    checked={activeAcceptedPolicies}
                    onChange={(e) => setAcceptedPolicies(e.target.checked)}
                    required
                  />
                  <span>
                    I confirm that the details furnished above are accurate and agree to the{' '}
                    <strong>Terms & Conditions</strong>, <strong>Privacy Policy</strong>, and{' '}
                    <strong>Refund & Cancellation Policy</strong> of JSA Silver Show 2027.
                  </span>
                </label>
              </div>

              {/* Submit Bar */}
              <div className="intent-submit-bar">
                <div>
                  <span className="pay-label">Full Payable Amount (2027)</span>
                  <div className="pay-amount">₹{payableAmount}</div>
                </div>
                <button
                  type="submit"
                  className="intent-btn-submit"
                  disabled={loading || !activeAcceptedPolicies}
                >
                  {loading
                    ? 'Processing...'
                    : payableAmount > 0 && settings?.payment_enabled
                    ? `Pay ₹${payableAmount} & Confirm Booking`
                    : 'Submit & Confirm Booking'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Mock Razorpay Modal (only when mock_payment_mode is enabled in Admin Settings) */}
      {mockPayment && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal">
            <h3 style={{ marginTop: 0 }}>Test Payment (Mock Razorpay)</h3>
            <p style={{ color: '#475569' }}>
              Order ID: <strong>{mockPayment.order_id}</strong>
              <br />
              Amount Payable: <strong>₹{mockPayment.amount}</strong>
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              <button
                type="button"
                className="jsa-btn jsa-btn-secondary"
                onClick={() => {
                  setMockPayment(null);
                  setPopup({
                    type: 'cancelled',
                    title: 'Payment Cancelled',
                    message: 'You cancelled the test payment. Click Retry Payment to complete your booking.',
                  });
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="jsa-btn"
                onClick={handleCompleteMockPayment}
                disabled={loading}
              >
                {loading ? 'Verifying...' : 'Simulate Payment Success'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Custom Popup Modal (Already Registered / Payment Success / Payment Failed or Cancelled) */}
      {popup && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal" style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: '1rem',
                  background:
                    popup.type === 'success'
                      ? '#dcfce7'
                      : popup.type === 'already_registered'
                      ? '#fce7f3'
                      : '#fee2e2',
                  color:
                    popup.type === 'success'
                      ? '#15803d'
                      : popup.type === 'already_registered'
                      ? '#be185d'
                      : '#b91c1c',
                }}
              >
                {popup.type === 'success' ? '✓' : popup.type === 'already_registered' ? 'i' : '!'}
              </span>
              <h3
                style={{
                  margin: 0,
                  color:
                    popup.type === 'success'
                      ? '#14532d'
                      : popup.type === 'already_registered'
                      ? '#9d174d'
                      : '#991b1b',
                }}
              >
                {popup.title}
              </h3>
            </div>

            <p style={{ color: '#475569', lineHeight: 1.55, margin: '8px 0 14px' }}>
              {popup.message}
            </p>

            {popup.rows && popup.rows.length > 0 && (
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: '0.88rem',
                }}
              >
                {popup.rows.map((r) => (
                  <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <span style={{ color: '#64748b' }}>{r.label}:</span>
                    <strong style={{ color: '#0f172a', textAlign: 'right' }}>{r.value}</strong>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              {(popup.type === 'already_registered' || popup.type === 'success') && (
                <button type="button" className="jsa-btn" onClick={goToAllotment}>
                  Check Allotment
                </button>
              )}
              {(popup.type === 'cancelled' || popup.type === 'error') && pendingPaymentContext && (
                <button
                  type="button"
                  className="jsa-btn"
                  onClick={() => {
                    const ctx = pendingPaymentContext;
                    setPopup(null);
                    launchRazorpayOrMock(ctx.payment, ctx.formSnapshot, ctx.bookedMode);
                  }}
                >
                  Retry Payment
                </button>
              )}
              <button
                type="button"
                className="jsa-btn jsa-btn-secondary"
                onClick={() => setPopup(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}