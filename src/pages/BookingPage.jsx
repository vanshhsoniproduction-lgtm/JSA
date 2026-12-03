import React, { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

const STALL_SIZES = [9, 12, 18, 21, 28, 36, 48];

export default function BookingPage() {
  const [mode, setMode] = useState('new'); // 'new' | 'existing'
  const [settings, setSettings] = useState(null);
  const [gstinSearch, setGstinSearch] = useState('');
  const [existingExhibitor, setExistingExhibitor] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [mockPayment, setMockPayment] = useState(null);
  const [acceptedDeclaration, setAcceptedDeclaration] = useState(false);

  const [form, setForm] = useState({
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
    location_preference: 'same', // 'same' | 'relocate'
  });

  useEffect(() => {
    apiRequest('/settings/public/')
      .then(setSettings)
      .catch(() => { });
  }, []);

  const calcPrice = (size) => {
    if (!settings) return size * 5000;
    const base = parseFloat(settings.base_price || '0');
    const inc = parseFloat(settings.price_increment || '5000');
    if (size <= 1) return base;
    return Number((base + size * inc).toFixed(2));
  };

  const handleField = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleLookup = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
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
        contact_person: res.exhibitor.contact_person || res.exhibitor.name || '',
        coordinator_mobile: res.exhibitor.coordinator_mobile || '',
        category: res.exhibitor.category || 'Exhibitor',
        stall_size: res.exhibitor.stall_size || 9,
        location_preference: res.exhibitor.location_preference || 'same',
      });
    } catch (err) {
      setExistingExhibitor(null);
      setError(err.message);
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
      description: 'Exhibitor Booth Intent Advance',
      order_id: payment.order_id,
      handler: async (response) => {
        try {
          const verified = await apiRequest('/payments/verify/', {
            method: 'POST',
            body: JSON.stringify(response),
          });
          setSuccess(`Intent & Payment confirmed! Reg No: ${verified.exhibitor.reg_no}`);
        } catch (err) {
          setError(err.message);
        }
      },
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
      setMockPayment(null);
      setExistingExhibitor(res.exhibitor);
      setSuccess(`Payment successful! Reg No: ${res.exhibitor.reg_no} | Required Area: ${res.exhibitor.stall_size} Sq. Mtr.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const payload = {
        ...form,
        contact_person: form.contact_person || form.name,
        location_preference: mode === 'existing' ? form.location_preference : 'new',
      };
      const endpoint = mode === 'new' ? '/exhibitors/new-booking/' : '/exhibitors/upgrade-booking/';
      const res = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.payment_required && res.payment) {
        launchRazorpayOrMock(res.payment);
      } else {
        setSuccess(`Exhibitor Intent submitted! Reg No: ${res.exhibitor.reg_no}`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const currentSize = existingExhibitor ? Number(existingExhibitor.stall_size || 0) : 0;
  const payableAmount =
    mode === 'new'
      ? calcPrice(Number(form.stall_size))
      : Math.max(0, Number((calcPrice(Number(form.stall_size)) - calcPrice(currentSize)).toFixed(2)));

  return (
    <div className="intent-page-bg">
      <div className="intent-container">
        {/* Top Back Navigation */}
        <div className="intent-topbar">
          <a href="/" className="intent-back-link">
            ← Back to Home
          </a>
          <span className="intent-venue-tag">BM Birla Auditorium, Jaipur</span>
        </div>

        {/* Main Form Sheet */}
        <div className="intent-sheet">
          {/* Header with Association Logo */}
          <div className="intent-header">
            <img
              src="/Association_Logo.png"
              alt="Jaipur Silver Association Logo"
              className="intent-logo"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div className="intent-header-text">
              <div className="intent-kicker">JSA SILVERSHOW 2027</div>
              <h1 className="intent-title">EXHIBITOR INTENT FORM</h1>
              <div className="intent-dates-pill">
                Show Dates: <strong>13th, 14th & 15th November 2027</strong>
              </div>
            </div>
          </div>
          {/* Welcome Message & Advance Booking Rate Strip */}
          <div className="intent-intro-box">
            <p className="intent-salutation">Dear Exhibitor,</p>
            <p className="intent-welcome-text">
              Thank you for being a part of <strong>JSA Silver Show</strong>. We invite all our exhibitors to submit their booking intent for the upcoming <strong>JSA Silver Show 2027</strong>.
            </p>

            <div className="intent-rate-banner">
              <div className="rate-left">
                <span className="rate-label">FOR ADVANCE BOOKING</span>
                <div className="rate-price">
                  ₹5,000/- <span>Per Sq. Mtr.</span>
                </div>
              </div>
              <div className="rate-right">
                <span className="rate-label">REQUIRED BOOTH AREA</span>
                <div className="rate-area-preview">
                  {form.stall_size} <span>Sq. Mtr.</span>
                </div>
              </div>
            </div>

            <div className="intent-note-alert">
              <strong>PLEASE NOTE:</strong> Booth location and final allotment are subject to availability and the organiser's allotment process.
            </div>
          </div>

          {/* Exhibitor Type Switcher */}
          <div className="intent-mode-bar">
            <button
              type="button"
              className={`intent-mode-btn ${mode === 'new' ? 'active' : ''}`}
              onClick={() => {
                setMode('new');
                setExistingExhibitor(null);
                setError('');
                setSuccess('');
              }}
            >
              <span className="mode-title">New Exhibitor</span>
              <span className="mode-sub">First-time booth intent</span>
            </button>
            <button
              type="button"
              className={`intent-mode-btn ${mode === 'existing' ? 'active' : ''}`}
              onClick={() => {
                setMode('existing');
                setError('');
                setSuccess('');
              }}
            >
              <span className="mode-title">Existing Exhibitor</span>
              <span className="mode-sub">Verify via GSTIN (Retain / Relocate / Upgrade)</span>
            </button>
          </div>

          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}
          {success && <div className="jsa-alert jsa-alert-success">{success}</div>}

          {/* GSTIN Lookup for Existing Exhibitor */}
          {mode === 'existing' && (
            <form onSubmit={handleLookup} className="intent-lookup-box">
              <label className="lookup-label">Verify Existing Exhibitor GST Number</label>
              <div className="lookup-row">
                <input
                  type="text"
                  placeholder="Enter 15-digit GSTIN (e.g. 08DCMPG0017G1ZX)"
                  value={gstinSearch}
                  onChange={(e) => setGstinSearch(e.target.value.toUpperCase())}
                  required
                />
                <button type="submit" className="intent-btn-primary" disabled={loading}>
                  {loading ? 'Verifying...' : 'Verify GSTIN'}
                </button>
              </div>
            </form>
          )}

          {/* Main Intent Form */}
          {(mode === 'new' || existingExhibitor) && (
            <form onSubmit={handleSubmit} className="intent-form-body">
              {/* SECTION 1: EXHIBITOR DETAILS */}
              <div className="intent-section">
                <div className="intent-section-head">
                  <span className="sec-num">1</span>
                  <h2>EXHIBITOR DETAILS</h2>
                </div>

                <div className="intent-grid-2">
                  <div className="intent-field full-span">
                    <label>Company / Firm Name *</label>
                    <input
                      type="text"
                      placeholder="Enter registered firm or company name"
                      value={form.company_name}
                      onChange={(e) => handleField('company_name', e.target.value)}
                      disabled={mode === 'existing'}
                      required
                    />
                  </div>

                  <div className="intent-field">
                    <label>Owner / Contact Person *</label>
                    <input
                      type="text"
                      placeholder="Full name"
                      value={form.name}
                      onChange={(e) => {
                        handleField('name', e.target.value);
                        handleField('contact_person', e.target.value);
                      }}
                      required
                    />
                  </div>

                  <div className="intent-field">
                    <label>Mobile Number *</label>
                    <input
                      type="tel"
                      placeholder="+91 XXXXX XXXXX"
                      value={form.mobile}
                      onChange={(e) => handleField('mobile', e.target.value)}
                      required
                    />
                  </div>

                  <div className="intent-field">
                    <label>Email ID *</label>
                    <input
                      type="email"
                      placeholder="name@company.com"
                      value={form.email}
                      onChange={(e) => handleField('email', e.target.value)}
                      required
                    />
                  </div>

                  <div className="intent-field">
                    <label>GST Number *</label>
                    <input
                      type="text"
                      placeholder="15-digit GSTIN"
                      value={form.company_gstin}
                      onChange={(e) => handleField('company_gstin', e.target.value.toUpperCase())}
                      disabled={mode === 'existing'}
                      required
                    />
                  </div>

                  <div className="intent-field">
                    <label>City *</label>
                    <input
                      type="text"
                      placeholder="City"
                      value={form.company_city}
                      onChange={(e) => handleField('company_city', e.target.value)}
                      required
                    />
                  </div>

                  <div className="intent-field">
                    <label>State *</label>
                    <input
                      type="text"
                      placeholder="State"
                      value={form.company_state}
                      onChange={(e) => handleField('company_state', e.target.value)}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: BOOTH REQUIREMENT */}
              <div className="intent-section">
                <div className="intent-section-head">
                  <span className="sec-num">2</span>
                  <h2>BOOTH REQUIREMENT</h2>
                </div>

                <div className={`intent-grid-${mode === 'existing' ? '2' : '1'}`}>
                  {mode === 'existing' && (
                    <div className="intent-field">
                      <label>Current Booth Size</label>
                      <div className="readonly-size-box">
                        <strong>{currentSize}</strong> <span>Sq. Mtr.</span>
                      </div>
                    </div>
                  )}

                  <div className="intent-field">
                    <label>
                      Required Booth Size for 2027 (Sq. Mtr.) *
                      {mode === 'existing' ? ' — Select same or upgraded area' : ''}
                    </label>
                    <select
                      value={form.stall_size}
                      onChange={(e) => handleField('stall_size', Number(e.target.value))}
                      required
                    >
                      {STALL_SIZES.filter((s) => (mode === 'existing' ? s >= currentSize : true)).map((s) => (
                        <option key={s} value={s}>
                          {s} Sq. Mtr. (₹{calcPrice(s).toLocaleString('en-IN')})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* SECTION 3: BOOTH LOCATION PREFERENCE (ONLY FOR EXISTING VERIFIED EXHIBITOR) */}
              {mode === 'existing' && existingExhibitor && (
                <div className="intent-section">
                  <div className="intent-section-head">
                    <span className="sec-num">3</span>
                    <h2>BOOTH LOCATION PREFERENCE</h2>
                  </div>

                  <div className="location-pref-grid">
                    <label
                      className={`pref-option-card ${form.location_preference === 'same' ? 'selected' : ''}`}
                    >
                      <input
                        type="radio"
                        name="location_preference"
                        value="same"
                        checked={form.location_preference === 'same'}
                        onChange={() => handleField('location_preference', 'same')}
                      />
                      <div className="pref-radio-custom" />
                      <div className="pref-text">
                        <strong>Option 1: Same Location</strong>
                        <span>I wish to continue with my existing booth location.</span>
                      </div>
                    </label>

                    <label
                      className={`pref-option-card ${form.location_preference === 'relocate' ? 'selected' : ''}`}
                    >
                      <input
                        type="radio"
                        name="location_preference"
                        value="relocate"
                        checked={form.location_preference === 'relocate'}
                        onChange={() => handleField('location_preference', 'relocate')}
                      />
                      <div className="pref-radio-custom" />
                      <div className="pref-text">
                        <strong>Option 2: Relocation</strong>
                        <span>I wish to relocate my booth to another location.</span>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* SECTION 4: DECLARATION */}
              <div className="intent-section">
                <div className="intent-section-head">
                  <span className="sec-num">{mode === 'existing' ? '4' : '3'}</span>
                  <h2>DECLARATION</h2>
                </div>

                <label className="intent-declaration-box">
                  <input
                    type="checkbox"
                    checked={acceptedDeclaration}
                    onChange={(e) => setAcceptedDeclaration(e.target.checked)}
                    required
                  />
                  <span>
                    I hereby express my intent to participate in <strong>JSA Silver Show 2027</strong> and understand that booth allotment and location preferences will be subject to availability and the final allotment process.
                  </span>
                </label>
              </div>

              {/* Submit Footer */}
              <div className="intent-submit-bar">
                <div className="payable-summary">
                  <span className="pay-label">
                    {mode === 'existing' ? 'Differential Advance Payable' : 'Advance Booking Amount'}
                  </span>
                  <div className="pay-amount">₹{payableAmount.toLocaleString('en-IN')}/-</div>
                </div>

                <button
                  type="submit"
                  className="intent-btn-submit"
                  disabled={loading || !acceptedDeclaration}
                >
                  {loading
                    ? 'Submitting Intent...'
                    : payableAmount > 0 && settings?.payment_enabled
                      ? `Pay ₹${payableAmount.toLocaleString('en-IN')} & Submit Intent`
                      : 'Submit Exhibitor Intent'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Mock Payment Modal */}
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
    </div>
  );
}