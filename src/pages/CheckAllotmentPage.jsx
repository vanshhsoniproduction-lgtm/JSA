import React, { useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

export default function CheckAllotmentPage() {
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
    <div className="jsa-portal-wrap jsa-standalone">
      <div className="jsa-standalone-header" style={{ maxWidth: 680, margin: '0 auto 20px' }}>
        <div>
          <span className="jsa-standalone-kicker">JSA SILVER SHOW 2027</span>
          <h2 style={{ margin: '4px 0 0' }}>Check Stall Allotment</h2>
        </div>
        <a href="/" className="jsa-btn jsa-btn-secondary" style={{ textDecoration: 'none' }}>
          ← Back to Home
        </a>
      </div>
      <div className="jsa-card" style={{ maxWidth: 680, margin: '0 auto' }}>
        <p style={{ color: '#64748b' }}>Enter your Company GSTIN to view your allotted stall number and details.</p>

        <form onSubmit={handleCheck} style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Enter Company GSTIN"
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            required
            style={{ flex: 1, minWidth: 220, padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
          />
          <button type="submit" className="jsa-btn" disabled={loading}>
            {loading ? 'Checking...' : 'Check Allotment'}
          </button>
        </form>

        {error && <div className="jsa-alert jsa-alert-error">{error}</div>}

        {result && !result.allotment_active && (
          <div className="jsa-alert jsa-alert-info">{result.message}</div>
        )}

        {result && result.allotment_active && result.exhibitor && (
          <div className="jsa-alert jsa-alert-success">
            <h3 style={{ margin: '0 0 8px' }}>{result.exhibitor.company_name}</h3>
            <div>Reg No: <strong>{result.exhibitor.reg_no}</strong></div>
            <div>Stall Size: <strong>{result.exhibitor.stall_size} sqm</strong></div>
            <div>Stall No: <strong>{result.exhibitor.stall_no || 'Pending Allotment'}</strong></div>
            <div>Section / Location: <strong>{result.exhibitor.section || '—'} / {result.exhibitor.location || '—'}</strong></div>
            <div>Status: <strong>{result.exhibitor.status}</strong></div>
          </div>
        )}
      </div>
    </div>
  );
}
