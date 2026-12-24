import React, { useState, useEffect, useMemo, useCallback } from 'react';

import {
  API_BASE_URL,
  SID_NAME_MAP,
  SEVERITY_COLOR_MAP,
  getAlertName,
  getSeverityStyle,
  formatTimestamp,
} from './utils.js';

export {
  API_BASE_URL,
  SID_NAME_MAP,
  SEVERITY_COLOR_MAP,
  getAlertName,
  getSeverityStyle,
  formatTimestamp,
};

function ShieldCheckIcon({ className = 'icon-svg' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg className="icon-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

function ActivityIcon() {
  return (
    <svg className="icon-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

function FlameIcon() {
  return (
    <svg className="icon-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </svg>
  );
}

function InfoCircleIcon() {
  return (
    <svg className="icon-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}

function AlertTriangleIcon() {
  return (
    <svg className="icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg className="icon-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function RefreshIcon({ spinning = false }) {
  return (
    <svg className={`icon-svg-xs ${spinning ? 'spin-anim' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg className="icon-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="4" width="4" height="16" />
      <rect x="14" y="4" width="4" height="16" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg className="icon-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="icon-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

const SITE_LABELS = [
  { key: 'hq', label: 'Trụ sở (HQ)', barClass: 'bar-hq' },
  { key: 'serverfarm', label: 'Server Farm', barClass: 'bar-serverfarm' },
  { key: 'dmz', label: 'Vùng mạng DMZ', barClass: 'bar-dmz' },
];

const TOKEN_STORAGE_KEY = 'minisoc_token';
const USER_STORAGE_KEY = 'minisoc_user';

function readStoredSession() {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return { token: '', username: '' };
  }
  return {
    token: window.sessionStorage.getItem(TOKEN_STORAGE_KEY) || '',
    username: window.sessionStorage.getItem(USER_STORAGE_KEY) || '',
  };
}

function LogOutIcon() {
  return (
    <svg className="icon-svg-xs" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export default function App() {
  const [authToken, setAuthToken] = useState(() => readStoredSession().token);
  const [authUser, setAuthUser] = useState(() => readStoredSession().username);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [incidents, setIncidents] = useState([]);
  const [stats, setStats] = useState({
    total_incidents: 0,
    by_severity: {},
    by_status: {},
  });
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  // Operations controls (pause polling manually or when tab is hidden)
  const [isPaused, setIsPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(
    typeof document !== 'undefined' ? Boolean(document.hidden) : false
  );

  // Client-side filter states
  const [siteFilter, setSiteFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const handleLogout = useCallback((expiredMsg = null) => {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(USER_STORAGE_KEY);
    }
    setAuthToken('');
    setAuthUser('');
    setIncidents([]);
    setStats({ total_incidents: 0, by_severity: {}, by_status: {} });
    setError(null);
    setLoginPassword('');
    setLoginError(expiredMsg);
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    const trimmedUser = loginUsername.trim();
    if (!trimmedUser || !loginPassword) {
      setLoginError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password: loginPassword }),
      });

      if (!res.ok) {
        let detail = `Đăng nhập thất bại (HTTP ${res.status})`;
        try {
          const errData = await res.json();
          if (res.status === 401) {
            detail = 'Sai tên đăng nhập hoặc mật khẩu.';
          } else if (errData?.detail) {
            detail = String(errData.detail);
          }
        } catch (_) {
          // Ignore malformed JSON body
        }
        throw new Error(detail);
      }

      const data = await res.json();
      const token = data.access_token || '';
      const username = data.username || trimmedUser;
      if (!token) {
        throw new Error('Máy chủ không trả về token xác thực hợp lệ.');
      }
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
        window.sessionStorage.setItem(USER_STORAGE_KEY, username);
      }
      setAuthToken(token);
      setAuthUser(username);
      setLoginPassword('');
      setLoginError(null);
      setLoading(true);
    } catch (err) {
      setLoginError(err.message || 'Không thể kết nối tới máy chủ xác thực.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Fetch incidents & stats from Central API
  const fetchData = useCallback(async () => {
    if (!authToken) return;
    setIsRefreshing(true);
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const [incidentsRes, statsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/incidents?status=all&limit=50`, { headers }),
        fetch(`${API_BASE_URL}/api/v1/incidents/stats`, { headers }),
      ]);

      if (incidentsRes.status === 401 || statsRes.status === 401) {
        handleLogout('Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.');
        return;
      }
      if (!incidentsRes.ok) {
        throw new Error(`Lỗi tải incidents: HTTP ${incidentsRes.status}`);
      }
      if (!statsRes.ok) {
        throw new Error(`Lỗi tải thống kê: HTTP ${statsRes.status}`);
      }

      const incidentsData = await incidentsRes.json();
      const statsData = await statsRes.json();

      setIncidents(incidentsData);
      setStats(statsData);
      setError(null);
      setLastUpdated(new Date().toLocaleTimeString('vi-VN'));
    } catch (err) {
      setError(err.message || 'Không thể kết nối tới máy chủ Central API');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [authToken, handleLogout]);

  // Pause polling when page tab is offscreen/hidden
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleVisibility = () => {
      const hidden = Boolean(document.hidden);
      setIsTabHidden(hidden);
      if (!hidden && !isPaused && authToken) {
        fetchData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [fetchData, isPaused, authToken]);

  // Auto-polling every 5 seconds with pause/visibility/auth guard & cleanup
  useEffect(() => {
    if (authToken) {
      fetchData();
    }
  }, [fetchData, authToken]);

  useEffect(() => {
    if (!authToken || isPaused || isTabHidden) return undefined;
    const timer = setInterval(() => {
      fetchData();
    }, 5000);
    return () => clearInterval(timer);
  }, [fetchData, isPaused, isTabHidden, authToken]);

  // Client-side filtering (Site, Status, Severity, Search)
  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((item) => {
      const matchSite =
        siteFilter === 'all' ||
        String(item.site).toLowerCase() === siteFilter.toLowerCase();
      const matchStatus =
        statusFilter === 'all' ||
        String(item.status).toLowerCase() === statusFilter.toLowerCase();
      const matchSeverity =
        severityFilter === 'all' ||
        String(item.severity).toLowerCase() === severityFilter.toLowerCase();
      if (!matchSite || !matchStatus || !matchSeverity) {
        return false;
      }
      if (!q) return true;
      const attackName = getAlertName(item.sid).toLowerCase();
      const haystack = `${item.id} #${item.id} ${item.site} ${item.sid} ${attackName} ${item.src_ip || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [incidents, siteFilter, statusFilter, severityFilter, searchQuery]);

  // Per-site distribution for summary strip
  const siteBreakdown = useMemo(() => {
    const counts = { hq: 0, serverfarm: 0, dmz: 0 };
    for (const item of incidents) {
      const k = String(item.site || '').toLowerCase();
      if (k in counts) counts[k] += 1;
    }
    const maxSiteCount = Math.max(1, counts.hq, counts.serverfarm, counts.dmz);
    return { counts, maxSiteCount };
  }, [incidents]);

  const hasActiveFilters =
    siteFilter !== 'all' ||
    statusFilter !== 'all' ||
    severityFilter !== 'all' ||
    searchQuery.trim() !== '';

  const resetFilters = () => {
    setSiteFilter('all');
    setStatusFilter('all');
    setSeverityFilter('all');
    setSearchQuery('');
  };

  // Derived stats
  const totalCount = stats.total_incidents || incidents.length || 0;
  const openCount = stats.by_status?.open || 0;
  const criticalHighCount =
    (stats.by_severity?.critical || 0) + (stats.by_severity?.high || 0);
  const mediumLowCount =
    (stats.by_severity?.medium || 0) + (stats.by_severity?.low || 0);

  if (!authToken) {
    return (
      <div className="soc-auth-shell">
        <div className="auth-card">
          <div className="auth-brand">
            <div className="logo-badge">
              <ShieldCheckIcon />
            </div>
            <div>
              <h1>Mini-SOC Admin Portal</h1>
              <p className="subtitle">
                Đăng nhập quản trị viên để giám sát cảnh báo Snort IDS đa chi nhánh
              </p>
            </div>
          </div>

          {loginError && (
            <div className="auth-error-banner" role="alert">
              <AlertTriangleIcon />
              <span>{loginError}</span>
            </div>
          )}

          <form className="auth-form" onSubmit={handleLogin}>
            <div className="auth-field">
              <label htmlFor="soc-username">Tên đăng nhập</label>
              <input
                id="soc-username"
                type="text"
                autoComplete="username"
                placeholder="admin"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                disabled={isLoggingIn}
              />
            </div>

            <div className="auth-field">
              <label htmlFor="soc-password">Mật khẩu</label>
              <input
                id="soc-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                disabled={isLoggingIn}
              />
            </div>

            <button
              type="submit"
              className="ctrl-btn ctrl-btn-primary auth-submit-btn"
              disabled={isLoggingIn}
            >
              <LockIcon />
              <span>{isLoggingIn ? 'Đang xác thực...' : 'Đăng nhập'}</span>
            </button>
          </form>

          <div className="auth-footer-pills">
            <span className="sec-pill">PBKDF2-HMAC-SHA256</span>
            <span className="sec-pill">HS256 Bearer JWT</span>
            <span className="sec-pill">PostgreSQL admin_users</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="soc-container">
      {/* Header */}
      <header className="soc-header">
        <div className="header-brand">
          <div className="logo-badge">
            <ShieldCheckIcon />
          </div>
          <div>
            <h1>Mini-SOC Incident Management</h1>
            <p className="subtitle">
              Nền tảng giám sát và tương quan cảnh báo Snort IDS đa chi nhánh theo thời gian thực
            </p>
          </div>
        </div>

        <div className="header-actions">
          <div className="header-controls">
            <span className={`live-indicator ${isPaused ? 'live-paused' : error ? 'live-error' : ''}`}>
              <span className="live-dot"></span>
              {isPaused ? 'Đã tạm dừng' : error ? 'Mất kết nối API' : 'Live Polling (5s)'}
            </span>

            <button
              type="button"
              className="ctrl-btn"
              onClick={() => setIsPaused((prev) => !prev)}
              aria-pressed={isPaused}
              title={isPaused ? 'Tiếp tục tự động làm mới mỗi 5 giây' : 'Tạm dừng tự động làm mới'}
            >
              {isPaused ? <PlayIcon /> : <PauseIcon />}
              <span>{isPaused ? 'Tiếp tục' : 'Tạm dừng'}</span>
            </button>

            <button
              type="button"
              className="ctrl-btn ctrl-btn-primary"
              onClick={fetchData}
              disabled={isRefreshing}
              title="Làm mới dữ liệu ngay"
            >
              <RefreshIcon spinning={isRefreshing} />
              <span>Làm mới</span>
            </button>

            <span className="auth-user-pill" title="Tài khoản đang đăng nhập">
              Admin: {authUser || 'admin'}
            </span>

            <button
              type="button"
              className="ctrl-btn ctrl-btn-logout"
              onClick={() => handleLogout(null)}
              title="Đăng xuất khỏi bảng điều khiển"
            >
              <LogOutIcon />
              <span>Đăng xuất</span>
            </button>
          </div>

          {lastUpdated && (
            <span className="last-sync tabular-nums">Đồng bộ gần nhất: {lastUpdated}</span>
          )}
        </div>
      </header>

      {/* Error Alert Banner */}
      {error && (
        <div className="error-banner" role="alert">
          <div className="error-icon">
            <AlertTriangleIcon />
          </div>
          <div className="error-content">
            <strong>Mất kết nối tới Central Ingestion API!</strong>
            <p>{error} (Đích gọi: {API_BASE_URL}). Hệ thống đang thử lại tự động mỗi 5s...</p>
          </div>
          <button type="button" className="retry-btn" onClick={fetchData}>
            Thử lại ngay
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <section className="stats-grid" aria-label="Tổng quan sự cố">
        <div className="stat-card total-card">
          <div className="stat-header">
            <span className="stat-title">Tổng số Incidents</span>
            <span className="stat-icon icon-blue">
              <LayersIcon />
            </span>
          </div>
          <div className="stat-value tabular-nums">{totalCount}</div>
          <div className="stat-hint">Gộp từ toàn bộ sensor các site</div>
        </div>

        <div className="stat-card open-card">
          <div className="stat-header">
            <span className="stat-title">Đang hoạt động (Open)</span>
            <span className="stat-icon icon-red">
              <ActivityIcon />
            </span>
          </div>
          <div className="stat-value text-red tabular-nums">{openCount}</div>
          <div className="stat-hint">Tự đóng sau 10s không có alert mới</div>
        </div>

        <div className="stat-card high-card">
          <div className="stat-header">
            <span className="stat-title">Critical &amp; High</span>
            <span className="stat-icon icon-orange">
              <FlameIcon />
            </span>
          </div>
          <div className="stat-value text-orange tabular-nums">{criticalHighCount}</div>
          <div className="stat-hint tabular-nums">
            Critical: {stats.by_severity?.critical || 0} | High: {stats.by_severity?.high || 0}
          </div>
        </div>

        <div className="stat-card low-card">
          <div className="stat-header">
            <span className="stat-title">Medium &amp; Low</span>
            <span className="stat-icon icon-amber">
              <InfoCircleIcon />
            </span>
          </div>
          <div className="stat-value text-yellow tabular-nums">{mediumLowCount}</div>
          <div className="stat-hint tabular-nums">
            Medium: {stats.by_severity?.medium || 0} | Low: {stats.by_severity?.low || 0}
          </div>
        </div>
      </section>

      {/* Site Distribution & Security Posture Strip */}
      <section className="posture-grid" aria-label="Phân bố chi nhánh và Trạng thái bảo mật">
        <div className="posture-card">
          <div className="posture-title">Phân bố sự cố theo phân vùng mạng</div>
          <div className="site-bars">
            {SITE_LABELS.map(({ key, label, barClass }) => {
              const count = siteBreakdown.counts[key] || 0;
              const pct = Math.round((count / siteBreakdown.maxSiteCount) * 100);
              return (
                <div key={key} className="site-bar-row">
                  <span className="site-bar-label">{label}</span>
                  <div className="site-bar-track">
                    <div
                      className={`site-bar-fill ${barClass}`}
                      style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                    />
                  </div>
                  <span className="site-bar-count tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="posture-card security-card">
          <div className="posture-title">
            <LockIcon /> Kiểm soát bảo mật đang kích hoạt
          </div>
          <div className="security-pills">
            <span className="sec-pill">JWT Admin Login</span>
            <span className="sec-pill">X-API-Key Auth</span>
            <span className="sec-pill">Pydantic IP/Site Check</span>
            <span className="sec-pill">TRUNCATE Guard (403)</span>
            <span className="sec-pill">Strict CORS + CSP</span>
            <span className="sec-pill">4-Zone Docker Isolation</span>
          </div>
        </div>
      </section>

      {/* Main Content Card: Filter & Table */}
      <div className="content-card">
        {/* Filter Toolbar */}
        <div className="filter-toolbar">
          <div className="search-box">
            <SearchIcon />
            <input
              id="search-input"
              type="search"
              className="soc-search"
              placeholder="Tìm IP nguồn, loại tấn công, SID hoặc #ID..."
              aria-label="Tìm kiếm sự cố"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="filter-group">
            <label htmlFor="site-select">Chi nhánh:</label>
            <select
              id="site-select"
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="soc-select"
            >
              <option value="all">Tất cả chi nhánh</option>
              <option value="hq">Trụ sở (HQ)</option>
              <option value="serverfarm">Server Farm</option>
              <option value="dmz">Vùng mạng DMZ</option>
            </select>
          </div>

          <div className="filter-group">
            <label htmlFor="severity-select">Mức độ:</label>
            <select
              id="severity-select"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="soc-select"
            >
              <option value="all">Tất cả mức độ</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="filter-group">
            <label htmlFor="status-select">Trạng thái:</label>
            <select
              id="status-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="soc-select"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="open">Đang mở (Open)</option>
              <option value="closed">Đã đóng (Closed)</option>
            </select>
          </div>

          <div className="filter-actions">
            {hasActiveFilters && (
              <button type="button" className="reset-filter-btn" onClick={resetFilters}>
                Xóa bộ lọc
              </button>
            )}
            <div className="filter-summary tabular-nums">
              Hiển thị <strong>{filteredIncidents.length}</strong> / {incidents.length} sự cố
            </div>
          </div>
        </div>

        {/* Incidents Table */}
        <div className="table-responsive">
          <table className="soc-table">
            <thead>
              <tr>
                <th style={{ width: '64px' }}>ID</th>
                <th style={{ width: '130px' }}>Site</th>
                <th>Loại tấn công (SID)</th>
                <th style={{ width: '145px' }}>IP Nguồn (Attacker)</th>
                <th style={{ width: '120px' }}>Mức độ</th>
                <th style={{ width: '96px', textAlign: 'center' }}>Số Alert</th>
                <th style={{ width: '112px', textAlign: 'center' }}>Trạng thái</th>
                <th style={{ width: '180px' }}>Cảnh báo gần nhất</th>
              </tr>
            </thead>
            <tbody>
              {loading && incidents.length === 0 ? (
                <tr>
                  <td colSpan="8" className="empty-message">
                    Đang tải dữ liệu từ máy chủ Mini-SOC...
                  </td>
                </tr>
              ) : filteredIncidents.length === 0 ? (
                <tr>
                  <td colSpan="8" className="empty-message">
                    Không có sự cố nào khớp với điều kiện lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredIncidents.map((inc) => {
                  const sevStyle = getSeverityStyle(inc.severity);
                  const isClosed = String(inc.status).toLowerCase() === 'closed';

                  return (
                    <tr key={inc.id} className={!isClosed ? 'row-active' : ''}>
                      <td className="font-mono tabular-nums">#{inc.id}</td>
                      <td>
                        <span className={`site-tag site-${String(inc.site).toLowerCase()}`}>
                          {String(inc.site).toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <div className="attack-name">{getAlertName(inc.sid)}</div>
                        <div className="attack-sid font-mono tabular-nums">SID: {inc.sid}</div>
                      </td>
                      <td className="font-mono tabular-nums">{inc.src_ip || 'N/A'}</td>
                      <td>
                        <span
                          className="severity-badge"
                          style={{
                            backgroundColor: sevStyle.bg,
                            color: sevStyle.text,
                            borderColor: sevStyle.border,
                          }}
                        >
                          {String(inc.severity).toUpperCase()}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className="count-badge tabular-nums">{inc.alert_count}</span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span className={`status-badge status-${inc.status}`}>
                          {inc.status === 'open' ? '● OPEN' : '✓ CLOSED'}
                        </span>
                      </td>
                      <td className="timestamp-cell tabular-nums">
                        {formatTimestamp(inc.last_alert_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
