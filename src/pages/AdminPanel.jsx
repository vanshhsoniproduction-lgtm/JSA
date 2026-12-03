import React, { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

export default function AdminPanel() {
  const [token, setToken] = useState(() => localStorage.getItem('jsa_admin_token') || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [tab, setTab] = useState('exhibitors'); // 'exhibitors' | 'settings'
  const [exhibitors, setExhibitors] = useState([]);
  const [search, setSearch] = useState('');
  const [settings, setSettings] = useState(null);
  const [allotModal, setAllotModal] = useState(null);
  const [allotForm, setAllotForm] = useState({ stall_no: '', section: '', location: '', status: 'approved' });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const authHeaders = { Authorization: `Bearer ${token}` };

  const loadData = async () => {
    if (!token) return;
    try {
      const [exRes, setRes] = await Promise.all([
        apiRequest('/admin/exhibitors/', { headers: authHeaders }),
        apiRequest('/admin/settings/', { headers: authHeaders }),
      ]);
      setExhibitors(exRes.exhibitors || []);
      setSettings(setRes);
    } catch (err) {
      if (err.message.toLowerCase().includes('unauthorized')) {
        localStorage.removeItem('jsa_admin_token');
        setToken('');
      }
      setError(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiRequest('/admin/login/', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      localStorage.setItem('jsa_admin_token', res.token);
      setToken(res.token);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const updated = await apiRequest('/admin/settings/', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setMsg('Settings updated successfully.');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAllotSubmit = async (e) => {
    e.preventDefault();
    if (!allotModal) return;
    setError('');
    try {
      await apiRequest(`/admin/exhibitors/${allotModal.id}/allot/`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(allotForm),
      });
      setAllotModal(null);
      setMsg(`Stall allotted for ${allotModal.company_name}`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!token) {
    return (
      <div className="jsa-portal-wrap">
        <div className="jsa-card" style={{ maxWidth: 420, margin: '0 auto' }}>
          <h2 style={{ marginTop: 0 }}>Admin Login</h2>
          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="jsa-field">
              <label>Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value)} required />
            </div>
            <div className="jsa-field">
              <label>Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button type="submit" className="jsa-btn">Login</button>
          </form>
        </div>
      </div>
    );
  }

  const filtered = exhibitors.filter((ex) => {
    const q = search.toLowerCase();
    return (
      ex.company_name.toLowerCase().includes(q) ||
      ex.company_gstin.toLowerCase().includes(q) ||
      ex.reg_no.toLowerCase().includes(q) ||
      ex.name.toLowerCase().includes(q)
    );
  });

  return (
    <div className="jsa-portal-wrap">
      <div className="jsa-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h2 style={{ margin: 0 }}>JSA Admin Panel</h2>
          <button
            type="button"
            className="jsa-btn jsa-btn-secondary"
            onClick={() => {
              localStorage.removeItem('jsa_admin_token');
              setToken('');
            }}
          >
            Logout
          </button>
        </div>

        <div className="jsa-tabs" style={{ marginTop: 20 }}>
          <button type="button" className={`jsa-tab-btn ${tab === 'exhibitors' ? 'active' : ''}`} onClick={() => setTab('exhibitors')}>
            Exhibitors ({exhibitors.length})
          </button>
          <button type="button" className={`jsa-tab-btn ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
            Settings & Razorpay
          </button>
        </div>

        {error && <div className="jsa-alert jsa-alert-error">{error}</div>}
        {msg && <div className="jsa-alert jsa-alert-success">{msg}</div>}

        {tab === 'exhibitors' && (
          <>
            <input
              type="text"
              placeholder="Search by Company, GSTIN, Reg No, or Name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ width: '100%', maxWidth: 420, padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
            />
            <div className="jsa-table-wrap">
              <table className="jsa-table">
                <thead>
                  <tr>
                    <th>Reg No</th>
                    <th>Company</th>
                    <th>GSTIN</th>
                    <th>Size</th>
                    <th>Stall No</th>
                    <th>Payment</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((ex) => (
                    <tr key={ex.id}>
                      <td><strong>{ex.reg_no}</strong></td>
                      <td>{ex.company_name}</td>
                      <td>{ex.company_gstin}</td>
                      <td>{ex.stall_size} sqm</td>
                      <td>{ex.stall_no || '—'}</td>
                      <td><span className={`jsa-badge ${ex.payment_status}`}>{ex.payment_status}</span></td>
                      <td><span className={`jsa-badge ${ex.status}`}>{ex.status}</span></td>
                      <td>
                        <button
                          type="button"
                          className="jsa-btn"
                          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                          disabled={!settings?.allotment_active}
                          title={!settings?.allotment_active ? 'Enable Allotment in Settings first' : 'Allot Stall'}
                          onClick={() => {
                            setAllotModal(ex);
                            setAllotForm({
                              stall_no: ex.stall_no || '',
                              section: ex.section || '',
                              location: ex.location || '',
                              status: ex.status || 'approved',
                            });
                          }}
                        >
                          Allot
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'settings' && settings && (
          <form onSubmit={handleSaveSettings} style={{ maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={settings.allotment_active}
                onChange={(e) => setSettings({ ...settings, allotment_active: e.target.checked })}
              />
              Activate Stall Allotments (enables Allot button & Check Allotment page)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={settings.payment_enabled}
                onChange={(e) => setSettings({ ...settings, payment_enabled: e.target.checked })}
              />
              Enable Online Payments
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={settings.mock_payment_mode}
                onChange={(e) => setSettings({ ...settings, mock_payment_mode: e.target.checked })}
              />
              Mock Payment Mode (for testing without Razorpay keys)
            </label>
            <div className="jsa-field">
              <label>Base Price (₹ for 1 stall size)</label>
              <input
                type="number"
                step="0.01"
                value={settings.base_price}
                onChange={(e) => setSettings({ ...settings, base_price: e.target.value })}
              />
            </div>
            <div className="jsa-field">
              <label>Price Increment (₹ per stall unit)</label>
              <input
                type="number"
                step="0.01"
                value={settings.price_increment}
                onChange={(e) => setSettings({ ...settings, price_increment: e.target.value })}
              />
            </div>
            <button type="submit" className="jsa-btn">Save Settings</button>
          </form>
        )}
      </div>

      {allotModal && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal">
            <h3 style={{ marginTop: 0 }}>Allot Stall — {allotModal.company_name}</h3>
            <form onSubmit={handleAllotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="jsa-field">
                <label>Stall No *</label>
                <input
                  value={allotForm.stall_no}
                  onChange={(e) => setAllotForm({ ...allotForm, stall_no: e.target.value })}
                  placeholder="e.g. A17 or B48 - B49"
                  required
                />
              </div>
              <div className="jsa-field">
                <label>Section</label>
                <input value={allotForm.section} onChange={(e) => setAllotForm({ ...allotForm, section: e.target.value })} />
              </div>
              <div className="jsa-field">
                <label>Location</label>
                <input value={allotForm.location} onChange={(e) => setAllotForm({ ...allotForm, location: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
                <button type="button" className="jsa-btn jsa-btn-secondary" onClick={() => setAllotModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="jsa-btn">Save Allotment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
