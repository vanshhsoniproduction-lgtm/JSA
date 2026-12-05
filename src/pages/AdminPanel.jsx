import React, { useEffect, useState } from 'react';
import { apiRequest } from '../services/api';
import '../styles/JsaPortal.css';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000/api';

export default function AdminPanel({ onNavigate }) {
  const [token, setToken] = useState(() => localStorage.getItem('jsa_admin_token') || '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [tab, setTab] = useState('exhibitors'); // 'exhibitors' | 'compare' | 'settings'
  const [compareSubTab, setCompareSubTab] = useState('excel_all'); // 'excel_all' | 'returned' | 'mismatch_new_users' | 'not_returned' | 'brand_new'

  const [exhibitors, setExhibitors] = useState([]);
  const [compareData, setCompareData] = useState(null);
  const [settings, setSettings] = useState(null);

  const [search, setSearch] = useState('');
  const [payFilter, setPayFilter] = useState('all');
  const [compareSearch, setCompareSearch] = useState('');

  const [viewModal, setViewModal] = useState(null);
  const [allotModal, setAllotModal] = useState(null);
  const [allotForm, setAllotForm] = useState({
    stall_no: '',
    section: '',
    location: '',
    status: 'approved',
  });

  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const authHeaders = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const loadData = async () => {
    if (!token) return;
    setError('');
    const results = await Promise.allSettled([
      apiRequest('/admin/exhibitors/', { headers: authHeaders }),
      apiRequest('/admin/settings/', { headers: authHeaders }),
      apiRequest('/admin/exhibitors/compare-2026/', { headers: authHeaders }),
    ]);

    const [exRes, setRes, cmpRes] = results;

    if (exRes.status === 'fulfilled') {
      setExhibitors(exRes.value.exhibitors || []);
    } else {
      if (exRes.reason?.message?.toLowerCase().includes('unauthorized')) {
        localStorage.removeItem('jsa_admin_token');
        setToken('');
        return;
      }
      setError(exRes.reason?.message || 'Failed to load 2027 bookings.');
    }

    if (setRes.status === 'fulfilled') {
      setSettings(setRes.value);
    }

    if (cmpRes.status === 'fulfilled') {
      setCompareData(cmpRes.value);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/admin/login/', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password: password.trim() }),
      });
      localStorage.setItem('jsa_admin_token', res.token);
      setToken(res.token);
    } catch (err) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleExportExcel = async () => {
    setError('');
    try {
      const res = await fetch(`${API_BASE}/admin/exhibitors/export/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'JSA_2027_Exhibitors_DB.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setSavingSettings(true);
    try {
      const payload = {
        allotment_active: Boolean(settings.allotment_active),
        payment_enabled: Boolean(settings.payment_enabled),
        mock_payment_mode: Boolean(settings.mock_payment_mode),
        base_price: settings.base_price,
        price_increment: settings.price_increment,
      };

      const updated = await apiRequest('/admin/settings/', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify(payload),
      });
      setSettings(updated);
      setMsg('Portal settings updated successfully.');
    } catch (err) {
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
    try {
      await apiRequest(`/admin/exhibitors/${allotModal.id}/allot/`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(allotForm),
      });
      const companyName = allotModal.company_name;
      setAllotModal(null);
      setMsg(`Stall ${allotForm.stall_no} allotted to ${companyName}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!token) {
    return (
      <div className="adm-login-bg">
        <div className="adm-login-card">
          <div className="adm-login-brand">
            <img src="/Logo_01.png" alt="JSA Logo" className="adm-login-logo" />
            <span className="adm-kicker">ORGANISER PORTAL</span>
            <h1>JSA 2027 Admin Login</h1>
            <p>Sign in to manage 2027 bookings, stall allotments, and 2026 Excel comparisons.</p>
          </div>

          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}

          <form onSubmit={handleLogin} className="adm-login-form">
            <div className="intent-field">
              <label>Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter admin username"
                required
              />
            </div>

            <div className="intent-field">
              <label>Password</label>
              <div className="adm-pass-wrap">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  required
                />
                <button
                  type="button"
                  className="adm-pass-toggle"
                  onClick={() => setShowPass((v) => !v)}
                >
                  {showPass ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" className="intent-btn-submit" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign In to Dashboard'}
            </button>
          </form>

          <div className="adm-login-footer">
            <span>JSA Silver Show 2027</span>
            <a
              href="/"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('home');
                }
              }}
            >
              ← Back to Website
            </a>
          </div>
        </div>
      </div>
    );
  }

  const paidCount = exhibitors.filter((e) => e.payment_status === 'paid').length;
  const unpaidCount = exhibitors.length - paidCount;
  const allottedCount = exhibitors.filter((e) => Boolean(e.stall_no)).length;
  const totalSqm = exhibitors.reduce((acc, e) => acc + (Number(e.stall_size) || 0), 0);

  const filteredExhibitors = exhibitors.filter((ex) => {
    if (payFilter !== 'all' && ex.payment_status !== payFilter) return false;
    const q = search.toLowerCase();
    return (
      (ex.company_name || '').toLowerCase().includes(q) ||
      (ex.company_gstin || '').toLowerCase().includes(q) ||
      (ex.reg_no || '').toLowerCase().includes(q) ||
      (ex.name || '').toLowerCase().includes(q) ||
      (ex.mobile || '').toLowerCase().includes(q)
    );
  });

  const filterCompareRows = (rows) => {
    if (!rows) return [];
    const q = compareSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  };

  return (
    <div className="adm-page-bg">
      <header className="adm-navbar">
        <div className="adm-navbar-inner">
          <div className="adm-nav-left">
            <img src="/Logo_01.png" alt="JSA" className="adm-nav-logo" />
            <div>
              <div className="adm-nav-title">JSA Silver Show 2027 — Admin Dashboard</div>
              <div className="adm-nav-sub">
                Live 2027 Database • 2026 Excel Comparison • Stall Allotment
              </div>
            </div>
          </div>

          <div className="adm-nav-actions">
            <a
              href="/"
              className="adm-btn-ghost"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('home');
                }
              }}
            >
              Website
            </a>
            <button
              type="button"
              className="adm-btn-logout"
              onClick={() => {
                localStorage.removeItem('jsa_admin_token');
                setToken('');
              }}
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <div className="adm-container">
        {/* KPI Summary Cards */}
        <div className="adm-stats-grid">
          <div className="adm-stat-card">
            <span className="stat-label">2027 DB Records</span>
            <span className="stat-val">{exhibitors.length}</span>
            <span className="stat-hint">Total 2027 entries</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Paid & Confirmed</span>
            <span className="stat-val text-emerald">{paidCount}</span>
            <span className="stat-hint">Completed payments</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Unpaid / Pending</span>
            <span className="stat-val text-amber">{unpaidCount}</span>
            <span className="stat-hint">Awaiting payment</span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Stalls Allotted</span>
            <span className="stat-val text-pink">{allottedCount}</span>
            <span className="stat-hint">
              Public view: {settings?.allotment_active ? 'LIVE' : 'HIDDEN'}
            </span>
          </div>
          <div className="adm-stat-card">
            <span className="stat-label">Total Booked Area</span>
            <span className="stat-val">{totalSqm}</span>
            <span className="stat-hint">sq. meters booked</span>
          </div>
        </div>

        <div className="adm-main-card">
          <div className="adm-tabs-bar">
            <div className="adm-tabs">
              <button
                type="button"
                className={`adm-tab ${tab === 'exhibitors' ? 'active' : ''}`}
                onClick={() => {
                  setTab('exhibitors');
                  setError('');
                  setMsg('');
                }}
              >
                2027 Database ({exhibitors.length})
              </button>
              <button
                type="button"
                className={`adm-tab ${tab === 'compare' ? 'active' : ''}`}
                onClick={() => {
                  setTab('compare');
                  setError('');
                  setMsg('');
                }}
              >
                2026 Excel & Comparison
              </button>
              <button
                type="button"
                className={`adm-tab ${tab === 'settings' ? 'active' : ''}`}
                onClick={() => {
                  setTab('settings');
                  setError('');
                  setMsg('');
                }}
              >
                Settings & Razorpay
              </button>
            </div>

            <button type="button" className="adm-btn-export" onClick={handleExportExcel}>
              ⬇ Export 2027 DB (.xlsx)
            </button>
          </div>

          {error && <div className="jsa-alert jsa-alert-error">{error}</div>}
          {msg && <div className="jsa-alert jsa-alert-success">{msg}</div>}

          {/* TAB 1: LIVE 2027 DATABASE */}
          {tab === 'exhibitors' && (
            <>
              <div className="adm-filter-bar">
                <input
                  type="text"
                  className="adm-search-input"
                  placeholder="Search 2027 DB by Company, GSTIN, Reg No, Name, or Mobile..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  className="adm-select"
                  value={payFilter}
                  onChange={(e) => setPayFilter(e.target.value)}
                >
                  <option value="all">All Payment Statuses</option>
                  <option value="paid">Paid Only</option>
                  <option value="unpaid">Unpaid Only</option>
                </select>
              </div>

              <div className="jsa-table-wrap">
                <table className="jsa-table adm-table">
                  <thead>
                    <tr>
                      <th>Reg No</th>
                      <th>Company & Applicant</th>
                      <th>GSTIN</th>
                      <th>Source</th>
                      <th>2027 Size</th>
                      <th>Allotted Stall</th>
                      <th>Payment</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExhibitors.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                          No 2027 database records match your filter.
                        </td>
                      </tr>
                    ) : (
                      filteredExhibitors.map((ex) => (
                        <tr key={ex.id}>
                          <td>
                            <span className="adm-reg-pill">{ex.reg_no}</span>
                          </td>
                          <td>
                            <div className="adm-company-name">{ex.company_name}</div>
                            <div className="adm-sub-meta">
                              {ex.name} • {ex.mobile}
                            </div>
                          </td>
                          <td>
                            <strong>{ex.company_gstin}</strong>
                          </td>
                          <td>
                            <span className="adm-badge-neutral">
                              {ex.is_existing_imported ? '2026 Existing' : 'New User'}
                            </span>
                          </td>
                          <td>
                            <strong>{ex.stall_size} sqm</strong>
                          </td>
                          <td>
                            {ex.stall_no ? (
                              <strong style={{ color: '#059669' }}>{ex.stall_no}</strong>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>Not Allotted</span>
                            )}
                          </td>
                          <td>
                            <span className={`jsa-badge ${ex.payment_status}`}>
                              {ex.payment_status} (₹{ex.amount_paid})
                            </span>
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
                                onClick={() => {
                                  setAllotModal(ex);
                                  setAllotForm({
                                    stall_no: ex.stall_no || '',
                                    section: ex.section || '',
                                    location: ex.location || '',
                                    status: ex.status === 'pending' ? 'approved' : ex.status,
                                  });
                                }}
                              >
                                {ex.stall_no ? 'Edit Stall' : 'Allot Stall'}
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

          {/* TAB 2: 2026 EXCEL ARCHIVE & COMPARISON */}
          {tab === 'compare' && (
            <div>
              {!compareData ? (
                <p style={{ color: '#64748b' }}>Loading 2026 Excel comparison...</p>
              ) : (
                <>
                  {!compareData.excel_found && (
                    <div className="jsa-alert jsa-alert-error">
                      2026 Excel file was not found in the backend <code>data/</code> directory. Place your 2026 Excel file in <code>backend/data/exhibitors.xlsx</code>.
                    </div>
                  )}

                  <div className="adm-filter-bar">
                    <div className="adm-tabs">
                      <button
                        type="button"
                        className={`adm-tab ${compareSubTab === 'excel_all' ? 'active' : ''}`}
                        onClick={() => setCompareSubTab('excel_all')}
                      >
                        2026 Excel Sheet ({compareData.total_2026})
                      </button>
                      <button
                        type="button"
                        className={`adm-tab ${compareSubTab === 'returned' ? 'active' : ''}`}
                        onClick={() => setCompareSubTab('returned')}
                      >
                        Returned in 2027 ({compareData.returned.length})
                      </button>
                      <button
                        type="button"
                        className={`adm-tab ${compareSubTab === 'mismatch_new_users' ? 'active' : ''}`}
                        onClick={() => setCompareSubTab('mismatch_new_users')}
                      >
                        2026 via New User / Mismatched ({compareData.mismatch_new_users.length})
                      </button>
                      <button
                        type="button"
                        className={`adm-tab ${compareSubTab === 'not_returned' ? 'active' : ''}`}
                        onClick={() => setCompareSubTab('not_returned')}
                      >
                        Not Returned Yet ({compareData.not_returned.length})
                      </button>
                      <button
                        type="button"
                        className={`adm-tab ${compareSubTab === 'brand_new' ? 'active' : ''}`}
                        onClick={() => setCompareSubTab('brand_new')}
                      >
                        Brand New 2027 ({compareData.brand_new.length})
                      </button>
                    </div>

                    <input
                      type="text"
                      className="adm-search-input"
                      placeholder="Filter comparison table by Company, GSTIN, Name, Mobile, or Stall..."
                      value={compareSearch}
                      onChange={(e) => setCompareSearch(e.target.value)}
                    />
                  </div>

                  {/* Sub-tab 1: Full 2026 Excel Sheet */}
                  {compareSubTab === 'excel_all' && (
                    <div className="jsa-table-wrap">
                      <table className="jsa-table adm-table">
                        <thead>
                          <tr>
                            <th>2026 Reg</th>
                            <th>Company (2026 Excel)</th>
                            <th>GSTIN</th>
                            <th>Name & Mobile</th>
                            <th>2026 Stall No</th>
                            <th>2026 Size</th>
                            <th>2027 Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filterCompareRows(compareData.excel_all).map((r) => (
                            <tr key={r.company_gstin}>
                              <td>{r.reg_no_2026 || '—'}</td>
                              <td>
                                <div className="adm-company-name">{r.company_name}</div>
                                <div className="adm-sub-meta">{r.company_city}</div>
                              </td>
                              <td>{r.company_gstin}</td>
                              <td>
                                <div>{r.name}</div>
                                <div className="adm-sub-meta">{r.mobile}</div>
                              </td>
                              <td>{r.stall_no_2026 || '—'}</td>
                              <td>
                                <strong>{r.stall_size} sqm</strong>
                              </td>
                              <td>
                                {r.returned_2027 ? (
                                  <span className="jsa-badge approved">
                                    Returned ({r.reg_no_2027} • {r.stall_size_2027} sqm)
                                  </span>
                                ) : (
                                  <span className="jsa-badge pending">Not Returned</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Sub-tab 2: Returned Exhibitors + Size Comparison */}
                  {compareSubTab === 'returned' && (
                    <div className="jsa-table-wrap">
                      <table className="jsa-table adm-table">
                        <thead>
                          <tr>
                            <th>GSTIN</th>
                            <th>Company (2026 → 2027)</th>
                            <th>2026 Size</th>
                            <th>2027 Size</th>
                            <th>Size Change</th>
                            <th>Booked Via</th>
                            <th>Detail Mismatches</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filterCompareRows(compareData.returned).map((r) => (
                            <tr key={r.gstin}>
                              <td>
                                <strong>{r.gstin}</strong>
                              </td>
                              <td>
                                <div className="adm-sub-meta">2026: {r.company_2026}</div>
                                <div className="adm-company-name">2027: {r.company_2027}</div>
                              </td>
                              <td>{r.stall_size_2026} sqm</td>
                              <td>
                                <strong>{r.stall_size_2027} sqm</strong>
                              </td>
                              <td>
                                {r.size_diff === 0 && <span className="adm-badge-neutral">Same Size</span>}
                                {r.size_diff > 0 && (
                                  <span className="jsa-badge approved">+{r.size_diff} sqm (Upgraded)</span>
                                )}
                                {r.size_diff < 0 && (
                                  <span className="jsa-badge pending">{r.size_diff} sqm (Downgraded)</span>
                                )}
                              </td>
                              <td>
                                <span className="adm-badge-neutral">{r.booked_via}</span>
                              </td>
                              <td>
                                {r.mismatches.length > 0 ? (
                                  <span style={{ color: '#b91c1c', fontWeight: 600, fontSize: '0.82rem' }}>
                                    {r.mismatches.join(' | ')}
                                  </span>
                                ) : (
                                  <span style={{ color: '#059669', fontSize: '0.82rem' }}>Exact Match</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Sub-tab 3: 2026 Exhibitors who registered as New User or had Detail Mismatches */}
                  {compareSubTab === 'mismatch_new_users' && (
                    <div className="jsa-table-wrap">
                      <table className="jsa-table adm-table">
                        <thead>
                          <tr>
                            <th>GSTIN</th>
                            <th>2026 Excel Details</th>
                            <th>2027 Submitted Details</th>
                            <th>Size (2026 → 2027)</th>
                            <th>Registration Mode</th>
                            <th>Detected Differences</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filterCompareRows(compareData.mismatch_new_users).length === 0 ? (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                                No mismatched or New-Form re-registrations from 2026 exhibitors found.
                              </td>
                            </tr>
                          ) : (
                            filterCompareRows(compareData.mismatch_new_users).map((r, i) => (
                              <tr key={`${r.gstin}-${i}`}>
                                <td>
                                  <strong>{r.gstin}</strong>
                                </td>
                                <td>
                                  <div className="adm-company-name">{r.company_2026}</div>
                                  <div className="adm-sub-meta">
                                    {r.name_2026} • {r.mobile_2026}
                                  </div>
                                </td>
                                <td>
                                  <div className="adm-company-name">{r.company_2027}</div>
                                  <div className="adm-sub-meta">
                                    {r.name_2027} • {r.mobile_2027}
                                  </div>
                                </td>
                                <td>
                                  {r.stall_size_2026} sqm → <strong>{r.stall_size_2027} sqm</strong>
                                </td>
                                <td>
                                  <span className="jsa-badge pending">{r.booked_via}</span>
                                </td>
                                <td style={{ color: '#b91c1c', fontWeight: 600, fontSize: '0.82rem' }}>
                                  {r.mismatches.length ? r.mismatches.join(' | ') : 'Booked via New User tab'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Sub-tab 4: Not Returned Yet */}
                  {compareSubTab === 'not_returned' && (
                    <div className="jsa-table-wrap">
                      <table className="jsa-table adm-table">
                        <thead>
                          <tr>
                            <th>2026 Reg</th>
                            <th>GSTIN</th>
                            <th>Company (2026)</th>
                            <th>Contact Person</th>
                            <th>Mobile</th>
                            <th>City</th>
                            <th>2026 Stall</th>
                            <th>2026 Size</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filterCompareRows(compareData.not_returned).map((r) => (
                            <tr key={r.gstin}>
                              <td>{r.reg_no_2026 || '—'}</td>
                              <td>{r.gstin}</td>
                              <td className="adm-company-name">{r.company_2026}</td>
                              <td>{r.name_2026}</td>
                              <td>{r.mobile_2026}</td>
                              <td>{r.city_2026 || '—'}</td>
                              <td>{r.stall_no_2026 || '—'}</td>
                              <td>{r.stall_size_2026} sqm</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Sub-tab 5: Brand New 2027 */}
                  {compareSubTab === 'brand_new' && (
                    <div className="jsa-table-wrap">
                      <table className="jsa-table adm-table">
                        <thead>
                          <tr>
                            <th>2027 Reg No</th>
                            <th>GSTIN</th>
                            <th>Company</th>
                            <th>Applicant</th>
                            <th>Mobile</th>
                            <th>City</th>
                            <th>2027 Size</th>
                            <th>Payment</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filterCompareRows(compareData.brand_new).map((r) => (
                            <tr key={r.gstin}>
                              <td>
                                <span className="adm-reg-pill">{r.reg_no_2027}</span>
                              </td>
                              <td>{r.gstin}</td>
                              <td className="adm-company-name">{r.company_2027}</td>
                              <td>{r.name_2027}</td>
                              <td>{r.mobile_2027}</td>
                              <td>{r.city_2027 || '—'}</td>
                              <td>
                                <strong>{r.stall_size_2027} sqm</strong>
                              </td>
                              <td>
                                <span className={`jsa-badge ${r.payment_status}`}>{r.payment_status}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: SETTINGS & RAZORPAY */}
          {tab === 'settings' && settings && (
            <form onSubmit={handleSaveSettings} className="adm-settings-form">
              <div className="adm-settings-grid">
                <label className="adm-toggle-card">
                  <div>
                    <strong>Publish Stall Allotments to Exhibitors</strong>
                    <span>
                      When enabled, exhibitors can view their allotted stall numbers on the Check Allotment page.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.allotment_active}
                    onChange={(e) => setSettings({ ...settings, allotment_active: e.target.checked })}
                  />
                </label>

                <label className="adm-toggle-card">
                  <div>
                    <strong>Enable Online Payments</strong>
                    <span>Require online payment during 2027 exhibitor stall booking.</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.payment_enabled}
                    onChange={(e) => setSettings({ ...settings, payment_enabled: e.target.checked })}
                  />
                </label>

                <label className="adm-toggle-card">
                  <div>
                    <strong>Mock Payment Mode (Testing Only)</strong>
                    <span>
                      Turn OFF to use live/test Razorpay Checkout keys configured in your backend environment.
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.mock_payment_mode}
                    onChange={(e) => setSettings({ ...settings, mock_payment_mode: e.target.checked })}
                  />
                </label>
              </div>

              <div className="intent-grid-2" style={{ marginTop: 18 }}>
                <div className="intent-field">
                  <label>Base Price (₹ for 1 sqm)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.base_price}
                    onChange={(e) => setSettings({ ...settings, base_price: e.target.value })}
                  />
                </div>
                <div className="intent-field">
                  <label>Price Increment (₹ per sqm)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={settings.price_increment}
                    onChange={(e) => setSettings({ ...settings, price_increment: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ marginTop: 20 }}>
                <button type="submit" className="intent-btn-submit" disabled={savingSettings}>
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Exhibitor Details Modal */}
      {viewModal && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal adm-detail-modal">
            <div className="adm-modal-head">
              <div>
                <span className="adm-reg-pill">{viewModal.reg_no}</span>
                <h3 style={{ margin: '6px 0 0' }}>{viewModal.company_name}</h3>
              </div>
              <button
                type="button"
                className="adm-modal-close"
                onClick={() => setViewModal(null)}
              >
                ✕
              </button>
            </div>

            <div className="adm-detail-grid">
              <div>
                <label>GSTIN</label>
                <p>{viewModal.company_gstin}</p>
              </div>
              <div>
                <label>Applicant Name</label>
                <p>{viewModal.name}</p>
              </div>
              <div>
                <label>Mobile / Coordinator</label>
                <p>
                  {viewModal.mobile} {viewModal.coordinator_mobile ? `/ ${viewModal.coordinator_mobile}` : ''}
                </p>
              </div>
              <div>
                <label>Email</label>
                <p>{viewModal.email || viewModal.company_email || '—'}</p>
              </div>
              <div>
                <label>City / State</label>
                <p>
                  {viewModal.company_city}, {viewModal.company_state}
                </p>
              </div>
              <div>
                <label>Stall Size & Preference</label>
                <p>
                  {viewModal.stall_size} sqm ({viewModal.location_preference || 'new'})
                </p>
              </div>
              <div>
                <label>Payment Status</label>
                <p>
                  {viewModal.payment_status} — ₹{viewModal.amount_paid}
                </p>
              </div>
              <div>
                <label>Allotted Stall</label>
                <p>{viewModal.stall_no || 'Not yet allotted'}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Allot Stall Modal */}
      {allotModal && (
        <div className="jsa-modal-backdrop">
          <div className="jsa-modal">
            <h3 style={{ marginTop: 0 }}>Allot Stall — {allotModal.company_name}</h3>
            <p style={{ fontSize: '0.85rem', color: '#64748b', marginTop: -6 }}>
              Reg No: <strong>{allotModal.reg_no}</strong> • Requested Size:{' '}
              <strong>{allotModal.stall_size} sqm</strong>
            </p>
            <form onSubmit={handleAllotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="intent-field">
                <label>Stall Number(s) *</label>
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
                  placeholder="e.g. Hall A"
                />
              </div>
              <div className="intent-field">
                <label>Location / Zone</label>
                <input
                  value={allotForm.location}
                  onChange={(e) => setAllotForm({ ...allotForm, location: e.target.value })}
                  placeholder="e.g. Main Aisle"
                />
              </div>
              <div className="intent-field">
                <label>Application Status</label>
                <select
                  value={allotForm.status}
                  onChange={(e) => setAllotForm({ ...allotForm, status: e.target.value })}
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
                <button
                  type="button"
                  className="jsa-btn jsa-btn-secondary"
                  onClick={() => setAllotModal(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="jsa-btn">
                  Save Allotment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}