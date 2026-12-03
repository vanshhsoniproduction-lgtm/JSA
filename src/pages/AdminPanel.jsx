import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

const IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes auto-logout for security

export default function AdminPanel() {
  const [token, setToken] = useState(() => sessionStorage.getItem('jsa_admin_token') || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState('exhibitors'); // 'exhibitors' | 'settings'
  const [exhibitors, setExhibitors] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [prefFilter, setPrefFilter] = useState('all'); // 'all' | 'same' | 'relocate' | 'new'
  const [payFilter, setPayFilter] = useState('all'); // 'all' | 'paid' | 'unpaid'

  const [settings, setSettings] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Modals
  const [viewModal, setViewModal] = useState(null);
  const [allotModal, setAllotModal] = useState(null);
  const [allotForm, setAllotForm] = useState({ stall_no: '', section: '', location: '', status: 'approved' });
  const [allotting, setAllotting] = useState(false);

  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const idleTimerRef = useRef(null);

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const handleLogout = (reason = '') => {
    sessionStorage.removeItem('jsa_admin_token');
    localStorage.removeItem('jsa_admin_token');
    setToken('');
    setExhibitors([]);
    setSettings(null);
    setViewModal(null);
    setAllotModal(null);
    setMsg('');
    setError(reason);
  };

  // Auto-logout on inactivity
  useEffect(() => {
    if (!token) return;
    const resetIdleTimer = () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => {
        handleLogout('Session expired due to 20 minutes of inactivity. Please log in again.');
      }, IDLE_TIMEOUT_MS);
    };
    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetIdleTimer));
    resetIdleTimer();
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
    };
  }, [token]);

  const loadData = async () => {
    if (!token) return;
    setLoadingData(true);
    setError('');
    try {
      const [exRes, setRes] = await Promise.all([
        apiRequest('/admin/exhibitors/', { headers: authHeaders }),
        apiRequest('/admin/settings/', { headers: authHeaders }),
      ]);
      setExhibitors(exRes.exhibitors || []);
      setSettings(setRes);
    } catch (err) {
      if (err.message.toLowerCase().includes('unauthorized') || err.message.includes('401')) {
        handleLogout('Session unauthorized or expired. Please log in again.');
        return;
      }
      setError(err.message);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setAuthLoading(true);
    try {
      const res = await apiRequest('/admin/login/', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      sessionStorage.setItem('jsa_admin_token', res.token);
      setToken(res.token);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setSavingSettings(true);
    try {
      const updated = await apiRequest('/admin/settings/', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(settings),
      });
      setSettings(updated);
      setMsg('Portal settings updated successfully.');
    } catch (err) {
      if (err.message.toLowerCase().includes('unauthorized')) {
        handleLogout('Session expired. Please log in again.');
        return;
      }
      setError(err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAllotSubmit = async (e) => {
    e.preventDefault();
    if (!allotModal) return;
    setError('');
    setMsg('');
    setAllotting(true);
    try {
      await apiRequest(`/admin/exhibitors/${allotModal.id}/allot/`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(allotForm),
      });
      const company = allotModal.company_name;
      setAllotModal(null);
      setMsg(`Stall "${allotForm.stall_no}" allotted to ${company}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setAllotting(false);
    }
  };

  // Filtered exhibitors
  const filtered = useMemo(() => {
    return exhibitors.filter((ex) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (ex.company_name || '').toLowerCase().includes(q) ||
        (ex.company_gstin || '').toLowerCase().includes(q) ||
        (ex.reg_no || '').toLowerCase().includes(q) ||
        (ex.name || '').toLowerCase().includes(q) ||
        (ex.mobile || '').toLowerCase().includes(q) ||
        (ex.company_city || '').toLowerCase().includes(q);

      const pref = ex.location_preference || 'new';
      const matchesPref = prefFilter === 'all' || pref === prefFilter;
      const matchesPay = payFilter === 'all' || (ex.payment_status || 'unpaid') === payFilter;
      return matchesSearch && matchesPref && matchesPay;
    });
  }, [exhibitors, search, prefFilter, payFilter]);

  // Dashboard Stats
  const stats = useMemo(() => {
    const total = exhibitors.length;
    const totalSqm = exhibitors.reduce((acc, e) => acc + Number(e.stall_size || 0), 0);
    const paidCount = exhibitors.filter((e) => e.payment_status === 'paid').length;
    const relocateCount = exhibitors.filter((e) => e.location_preference === 'relocate').length;
    const allottedCount = exhibitors.filter((e) => Boolean(e.stall_no)).length;
    return { total, totalSqm, paidCount, relocateCount, allottedCount };
  }, [exhibitors]);

  // CSV Export
  const handleExportCSV = () => {
    const headers = [
      'Reg No',
      'Company Name',
      'GSTIN',
      'Contact Person',
      'Mobile',
      'Email',
      'City',
      'State',
      'Required Size (Sqm)',
      'Location Preference',
      'Stall No',
      'Section',
      'Payment Status',
      'Amount Paid (INR)',
      'Status',
    ];
    const rows = filtered.map((ex) => [
      ex.reg_no,
      `"${(ex.company_name || '').replace(/"/g, '""')}"`,
      ex.company_gstin,
      `"${(ex.name || '').replace(/"/g, '""')}"`,
      ex.mobile,
      ex.email,
      ex.company_city,
      ex.company_state,
      ex.stall_size,
      ex.location_preference || 'new',
      ex.stall_no || '',
      ex.section || '',
      ex.payment_status,
      ex.amount_paid || '0.00',
      ex.status,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `JSA_SilverShow2027_Exhibitors_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ==================== SECURE LOGIN SCREEN ====================
  if (!token) {
    return (
      <div className="adm-login-bg">
        <div className="adm-login-card">
          <div className="adm-login-brand">
            <img
              src="/Association_Logo.png"
              alt="JSA Logo"
              className="adm-login-logo"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <span className="adm-kicker">SILVERSHOW 2027</span>
            <h1>Organiser Control Panel</h1>
            <p>Restricted access for Jaipur Silver Association administrators</p>
          </div>

          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}

          <form onSubmit={handleLogin} className="adm-login-form" autoComplete="off">
            <div className="intent-field">
              <label>Admin Username</label>
              <input
                type="text"
                placeholder="Enter username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>

            <div className="intent-field">
              <label>Admin Password</label>
              <div className="adm-pass-wrap">
                <input
                  type={showPass ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="adm-pass-toggle"
                  onClick={() => setShowPass((p) => !p)}
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" className="intent-btn-submit" style={{ width: '100%' }} disabled={authLoading}>
              {authLoading ? 'Authenticating...' : 'Secure Sign In'}
            </button>
          </form>

          <div className="adm-login-footer">
            <a href="/">← Return to Exhibitor Portal</a>
            <span>Session auto-locks after 20m idle</span>
          </div>
        </div>
      </div>
    );
  }

  // ==================== AUTHENTICATED DASHBOARD ====================
  return (
    <div className="adm-page-bg">
      {/* Top Navbar */}
      <header className="adm-navbar">
        <div className="adm-navbar-inner">
          <div className="adm-nav-left">
            <img
              src="/Association_Logo.png"
              alt="JSA"
              className="adm-nav-logo"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div>
              <div className="adm-nav-title">JSA Silver Show 2027 — Admin</div>
              <div className="adm-nav-sub">Exhibitor Intent, Relocation & Stall Allotment Desk</div>
            </div>
          </div>

          <div className="adm-nav-actions">
            <a href="/" className="adm-btn-ghost">
              View Portal
            </a>
            <button type="button" className="adm-btn-ghost" onClick={loadData} disabled={loadingData}>
              {loadingData ? 'Refreshing...' : '↻ Refresh'}
            </button>
            <button
              type="button"
              className="adm-btn-logout"
              onClick={() => handleLogout('You have been securely logged out.')}
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="adm-container">
        {/* KPI Stats Strip */}
        <section className="adm-stats-grid">
          <div className="adm-stat-card">
            <span className="stat-label">Total Exhibitors</span>
            <strong className="stat-val">{stats.total}</strong>
            <span className="stat-hint">Registered intents</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Total Booked Area</span>
            <strong className="stat-val">{stats.totalSqm.toLocaleString('en-IN')}</strong>
            <span className="stat-hint">Sq. Mtr. requested</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Paid Confirmations</span>
            <strong className="stat-val text-emerald">{stats.paidCount}</strong>
            <span className="stat-hint">Advance received</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Relocation Requests</span>
            <strong className="stat-val text-amber">{stats.relocateCount}</strong>
            <span className="stat-hint">Existing booth shifts</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Stalls Allotted</span>
            <strong className="stat-val text-pink">{stats.allottedCount}</strong>
            <span className="stat-hint">
              {settings?.allotment_active ? 'Allotment LIVE' : 'Allotment Paused'}
            </span>
          </div>
        </section>

        {/* Main Workspace Card */}
        <section className="adm-main-card">
          {/* Tabs Header */}
          <div className="adm-tabs-bar">
            <div className="adm-tabs">
              <button
                type="button"
                className={`adm-tab ${tab === 'exhibitors' ? 'active' : ''}`}
                onClick={() => {
                  setTab('exhibitors');
                  setMsg('');
                }}
              >
                Exhibitor Directory ({exhibitors.length})
              </button>
              <button
                type="button"
                className={`adm-tab ${tab === 'settings' ? 'active' : ''}`}
                onClick={() => {
                  setTab('settings');
                  setMsg('');
                }}
              >
                Portal Settings & Pricing
              </button>
            </div>

            {tab === 'exhibitors' && (
              <button type="button" className="adm-btn-export" onClick={handleExportCSV}>
                ⬇ Export CSV ({filtered.length})
              </button>
            )}
          </div>

          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}
          {msg && <div className="jsa-alert jsa-alert-success">{msg}</div>}

          {/* TAB 1: EXHIBITORS TABLE */}
          {tab === 'exhibitors' && (
            <>
              <div className="adm-filter-bar">
                <input
                  type="text"
                  className="adm-search-input"
                  placeholder="Search Company, GSTIN, Reg No, Contact Person, Mobile, City..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />

                <select
                  className="adm-select"
                  value={prefFilter}
                  onChange={(e) => setPrefFilter(e.target.value)}
                >
                  <option value="all">All Location Preferences</option>
                  <option value="same">Same Location</option>
                  <option value="relocate">Relocation Requested</option>
                  <option value="new">New Booking</option>
                </select>

                <select
                  className="adm-select"
                  value={payFilter}
                  onChange={(e) => setPayFilter(e.target.value)}
                >
                  <option value="all">All Payment Status</option>
                  <option value="paid">Paid</option>
                  <option value="unpaid">Unpaid</option>
                </select>
              </div>

              <div className="jsa-table-wrap">
                <table className="jsa-table adm-table">
                  <thead>
                    <tr>
                      <th>Reg No</th>
                      <th>Company & GSTIN</th>
                      <th>Contact Details</th>
                      <th>Req. Size</th>
                      <th>Location Pref</th>
                      <th>Allotted Stall</th>
                      <th>Payment</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan="9" style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>
                          No exhibitor records match the current filters.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((ex) => (
                        <tr key={ex.id}>
                          <td>
                            <span className="adm-reg-pill">{ex.reg_no}</span>
                          </td>
                          <td>
                            <div className="adm-company-name">{ex.company_name}</div>
                            <div className="adm-sub-meta">GST: {ex.company_gstin}</div>
                            {(ex.company_city || ex.company_state) && (
                              <div className="adm-sub-meta">
                                {[ex.company_city, ex.company_state].filter(Boolean).join(', ')}
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{ex.name}</div>
                            <div className="adm-sub-meta">{ex.mobile}</div>
                            {ex.email && <div className="adm-sub-meta">{ex.email}</div>}
                          </td>
                          <td>
                            <strong>{ex.stall_size}</strong> <span className="adm-sub-meta">Sq. Mtr.</span>
                          </td>
                          <td>
                            {ex.location_preference === 'relocate' ? (
                              <span className="jsa-badge pending">Relocation</span>
                            ) : ex.location_preference === 'same' ? (
                              <span className="jsa-badge approved">Same Location</span>
                            ) : (
                              <span className="adm-badge-neutral">New Booking</span>
                            )}
                          </td>
                          <td>
                            {ex.stall_no ? (
                              <div>
                                <strong style={{ color: '#0f172a' }}>{ex.stall_no}</strong>
                                {ex.section && <div className="adm-sub-meta">Sec: {ex.section}</div>}
                              </div>
                            ) : (
                              <span className="adm-sub-meta">Not Allotted</span>
                            )}
                          </td>
                          <td>
                            <span className={`jsa-badge ${ex.payment_status}`}>{ex.payment_status}</span>
                            {Number(ex.amount_paid || 0) > 0 && (
                              <div className="adm-sub-meta" style={{ marginTop: 4 }}>
                                ₹{Number(ex.amount_paid).toLocaleString('en-IN')}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`jsa-badge ${ex.status}`}>{ex.status}</span>
                          </td>
                          <td>
                            <div className="adm-row-actions">
                              <button
                                type="button"
                                className="adm-btn-view"
                                onClick={() => setViewModal(ex)}
                              >
                                Details
                              </button>
                              <button
                                type="button"
                                className="adm-btn-allot"
                                disabled={!settings?.allotment_active}
                                title={
                                  !settings?.allotment_active
                                    ? 'Enable "Activate Stall Allotments" in Settings tab first'
                                    : 'Allot or Update Stall'
                                }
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
                                {ex.stall_no ? 'Edit Stall' : 'Allot'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* TAB 2: PORTAL SETTINGS */}
          {tab === 'settings' && settings && (
            <form onSubmit={handleSaveSettings} className="adm-settings-form">
              <div className="adm-settings-grid">
                <label className="adm-toggle-card">
                  <div>
                    <strong>Activate Stall Allotments</strong>
                    <span>Enables the "Allot" button here and unlocks public "Check Allotment" lookup.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.allotment_active}
                    onChange={(e) => setSettings({ ...settings, allotment_active: e.target.checked })}
                  />
                </label>

                <label className="adm-toggle-card">
                  <div>
                    <strong>Enable Online Advance Payments</strong>
                    <span>Collect advance booking fee during Exhibitor Intent submission.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.payment_enabled}
                    onChange={(e) => setSettings({ ...settings, payment_enabled: e.target.checked })}
                  />
                </label>

                <label className="adm-toggle-card">
                  <div>
                    <strong>Mock Payment Mode (Testing)</strong>
                    <span>Simulates Razorpay checkout without live gateway charges.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.mock_payment_mode}
                    onChange={(e) => setSettings({ ...settings, mock_payment_mode: e.target.checked })}
                  />
                </label>
              </div>

              <div className="intent-grid-2" style={{ marginTop: 20 }}>
                <div className="intent-field">
                  <label>Base Price (₹ fixed component)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.base_price}
                    onChange={(e) => setSettings({ ...settings, base_price: e.target.value })}
                  />
                </div>
                <div className="intent-field">
                  <label>Rate Per Sq. Mtr. (₹ increment)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.price_increment}
                    onChange={(e) => setSettings({ ...settings, price_increment: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ marginTop: 22 }}>
                <button type="submit" className="intent-btn-submit" disabled={savingSettings}>
                  {savingSettings ? 'Saving Changes...' : 'Save Portal Settings'}
                </button>
              </div>
            </form>
          )}
        </section>
      </main>

      {/* FULL DETAILS MODAL */}
      {viewModal && (
        <div className="jsa-modal-backdrop" onClick={() => setViewModal(null)}>
          <div className="jsa-modal adm-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div>
                <span className="adm-reg-pill">{viewModal.reg_no}</span>
                <h3 style={{ margin: '6px 0 2px' }}>{viewModal.company_name}</h3>
                <div className="adm-sub-meta">GSTIN: {viewModal.company_gstin}</div>
              </div>
              <button type="button" className="adm-modal-close" onClick={() => setViewModal(null)}>
                ✕
              </button>
            </div>

            <div className="adm-detail-grid">
              <div>
                <label>Owner / Contact Person</label>
                <p>{viewModal.name || '—'}</p>
              </div>
              <div>
                <label>Mobile Number</label>
                <p>{viewModal.mobile || '—'}</p>
              </div>
              <div>
                <label>Email ID</label>
                <p>{viewModal.email || '—'}</p>
              </div>
              <div>
                <label>City & State</label>
                <p>{[viewModal.company_city, viewModal.company_state].filter(Boolean).join(', ') || '—'}</p>
              </div>
              <div>
                <label>Required Booth Size</label>
                <p><strong>{viewModal.stall_size} Sq. Mtr.</strong></p>
              </div>
              <div>
                <label>Location Preference</label>
                <p>
                  {viewModal.location_preference === 'relocate'
                    ? 'Option 2: Relocation'
                    : viewModal.location_preference === 'same'
                    ? 'Option 1: Same Location'
                    : 'New Exhibitor Booking'}
                </p>
              </div>
              <div>
                <label>Payment Status & Paid Amount</label>
                <p>
                  {viewModal.payment_status?.toUpperCase()} — ₹{Number(viewModal.amount_paid || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <label>Allotted Stall / Section</label>
                <p>
                  {viewModal.stall_no
                    ? `${viewModal.stall_no} ${viewModal.section ? `(${viewModal.section})` : ''}`
                    : 'Pending Allotment'}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
              <button type="button" className="adm-btn-view" onClick={() => setViewModal(null)}>
                Close
              </button>
              {settings?.allotment_active && (
                <button
                  type="button"
                  className="adm-btn-allot"
                  onClick={() => {
                    const target = viewModal;
                    setViewModal(null);
                    setAllotModal(target);
                    setAllotForm({
                      stall_no: target.stall_no || '',
                      section: target.section || '',
                      location: target.location || '',
                      status: target.status || 'approved',
                    });
                  }}
                >
                  Allot Stall
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STALL ALLOTMENT MODAL */}
      {allotModal && (
        <div className="jsa-modal-backdrop" onClick={() => setAllotModal(null)}>
          <div className="jsa-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-modal-head">
              <div>
                <h3 style={{ margin: 0 }}>Allot Booth — {allotModal.company_name}</h3>
                <div className="adm-sub-meta">
                  Req. Size: <strong>{allotModal.stall_size} Sq. Mtr.</strong> | Pref:{' '}
                  <strong>
                    {allotModal.location_preference === 'relocate'
                      ? 'Relocation'
                      : allotModal.location_preference === 'same'
                      ? 'Same Location'
                      : 'New'}
                  </strong>
                </div>
              </div>
              <button type="button" className="adm-modal-close" onClick={() => setAllotModal(null)}>
                ✕
              </button>
            </div>

            <form onSubmit={handleAllotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 16 }}>
              <div className="intent-field">
                <label>Stall / Booth Number *</label>
                <input
                  value={allotForm.stall_no}
                  onChange={(e) => setAllotForm({ ...allotForm, stall_no: e.target.value })}
                  placeholder="e.g. A17 or B48 - B49"
                  required
                />
              </div>
              <div className="intent-field">
                <label>Hall / Section</label>
                <input
                  value={allotForm.section}
                  onChange={(e) => setAllotForm({ ...allotForm, section: e.target.value })}
                  placeholder="e.g. Hall A / Silver Pavilion"
                />
              </div>
              <div className="intent-field">
                <label>Location Note</label>
                <input
                  value={allotForm.location}
                  onChange={(e) => setAllotForm({ ...allotForm, location: e.target.value })}
                  placeholder="e.g. Main Entrance Aisle"
                />
              </div>
              <div className="intent-field">
                <label>Booking Status</label>
                <select
                  value={allotForm.status}
                  onChange={(e) => setAllotForm({ ...allotForm, status: e.target.value })}
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
                <button type="button" className="adm-btn-view" onClick={() => setAllotModal(null)}>
                  Cancel
                </button>
                <button type="submit" className="intent-btn-submit" style={{ padding: '10px 22px' }} disabled={allotting}>
                  {allotting ? 'Saving...' : 'Save Allotment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}