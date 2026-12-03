import React, { useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

export default function CheckAllotmentPage({ onNavigate }) {
  const [gstin, setGstin] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleCheck = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const res = await apiRequest(`/allotment/check/?gstin=${encodeURIComponent(gstin.trim())}`);
      setResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="intent-page-bg">
      <div className="intent-container" style={{ maxWidth: 680 }}>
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
          <span className="intent-venue-tag">JSA Silver Show 2027</span>
        </div>

        <div className="intent-sheet">
          <span className="intent-kicker">EXHIBITOR ALLOTMENT STATUS</span>
          <h2 style={{ margin: '4px 0 8px', color: '#0f172a' }}>Check Your 2027 Stall Allotment</h2>
          <p style={{ color: '#64748b', marginTop: 0 }}>
            Enter your Company GSTIN to check your 2027 registration and allotted stall number.
          </p>

          <form onSubmit={handleCheck} className="lookup-row" style={{ marginBottom: 20 }}>
            <input
              type="text"
              placeholder="Enter Company GSTIN"
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              required
            />
            <button type="submit" className="intent-btn-primary" disabled={loading}>
              {loading ? 'Checking...' : 'Check Allotment'}
            </button>
          </form>

          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}

          {result && !result.allotment_active && (
            <div className="jsa-alert jsa-alert-info">{result.message}</div>
          )}

          {result && result.allotment_active && result.exhibitor && (
            <div className="jsa-alert jsa-alert-success" style={{ lineHeight: 1.7 }}>
              <h3 style={{ margin: '0 0 8px' }}>{result.exhibitor.company_name}</h3>
              <div>
                Registration No: <strong>{result.exhibitor.reg_no}</strong>
              </div>
              <div>
                Stall Size: <strong>{result.exhibitor.stall_size} sqm</strong>
              </div>
              <div>
                Allotted Stall No:{' '}
                <strong>{result.exhibitor.stall_no || 'Pending Assignment'}</strong>
              </div>
              <div>
                Hall / Location:{' '}
                <strong>
                  {result.exhibitor.section || '—'} / {result.exhibitor.location || '—'}
                </strong>
              </div>
              <div>
                Payment Status: <strong>{result.exhibitor.payment_status.toUpperCase()}</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}