import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import App, {
  getAlertName,
  getSeverityStyle,
  formatTimestamp,
  SID_NAME_MAP,
  SEVERITY_COLOR_MAP,
} from './App.jsx';

describe('1. SID to Attack Name Mapping (getAlertName)', () => {
  it('maps SID 1000001 to ICMP Flood', () => {
    expect(getAlertName(1000001)).toBe('ICMP Flood');
  });

  it('maps SID 1000002 to SYN Port Scan', () => {
    expect(getAlertName(1000002)).toBe('SYN Port Scan');
  });

  it('maps SID 1000003 to SSH Brute Force', () => {
    expect(getAlertName(1000003)).toBe('SSH Brute Force');
  });

  it('handles string SID representations correctly', () => {
    expect(getAlertName('1000002')).toBe('SYN Port Scan');
  });

  it('falls back to readable label for undefined SID', () => {
    expect(getAlertName(9999999)).toBe('SID 9999999 (Chưa định nghĩa)');
  });
});

describe('2. Severity to Color Mapping (getSeverityStyle)', () => {
  it('maps critical severity to red colors', () => {
    const style = getSeverityStyle('critical');
    expect(style.text).toBe('#dc2626');
    expect(style.bg).toBe('#fee2e2');
  });

  it('maps high severity to orange colors', () => {
    const style = getSeverityStyle('high');
    expect(style.text).toBe('#ea580c');
    expect(style.bg).toBe('#ffedd5');
  });

  it('maps medium severity to yellow colors', () => {
    const style = getSeverityStyle('medium');
    expect(style.text).toBe('#ca8a04');
    expect(style.bg).toBe('#fef9c3');
  });

  it('maps low severity to gray colors', () => {
    const style = getSeverityStyle('low');
    expect(style.text).toBe('#4b5563');
    expect(style.bg).toBe('#f3f4f6');
  });

  it('defaults to low/gray for unknown severity', () => {
    const style = getSeverityStyle('unknown');
    expect(style).toEqual(SEVERITY_COLOR_MAP.low);
  });
});

describe('3. Timestamp Formatting (formatTimestamp)', () => {
  it('handles empty or null timestamp gracefully', () => {
    expect(formatTimestamp(null)).toBe('N/A');
    expect(formatTimestamp('')).toBe('N/A');
  });

  it('formats valid ISO timestamp into string', () => {
    const formatted = formatTimestamp('2026-10-04T08:00:00Z');
    expect(typeof formatted).toBe('string');
    expect(formatted.length).toBeGreaterThan(5);
  });
});

describe('4. Error Handling UI (Mock Fetch Failure)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.setItem('minisoc_token', 'test-jwt-token');
    window.sessionStorage.setItem('minisoc_user', 'admin');
  });

  afterEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('displays error banner when Central API connection fails', async () => {
    // Mock global fetch to simulate network error
    global.fetch = vi.fn().mockRejectedValue(new Error('Network connection refused'));

    render(<App />);

    // Check that error banner appears and contains informative message
    await waitFor(() => {
      const banner = screen.getByRole('alert');
      expect(banner).toBeDefined();
      expect(banner.textContent).toContain('Mất kết nối tới Central Ingestion API');
      expect(banner.textContent).toContain('Network connection refused');
    });
  });

  it('displays error banner when Central API returns HTTP 500 error', async () => {
    // Mock global fetch returning HTTP 500
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });

    render(<App />);

    await waitFor(() => {
      const banner = screen.getByRole('alert');
      expect(banner).toBeDefined();
      expect(banner.textContent).toContain('Lỗi tải incidents: HTTP 500');
    });
  });
});

describe('5. Search, Severity Filter & Polling Controls', () => {
  const sampleIncidents = [
    {
      id: 101,
      site: 'dmz',
      sid: 1000003,
      src_ip: '172.19.0.3',
      severity: 'critical',
      alert_count: 2,
      status: 'open',
      last_alert_at: '2026-11-27T06:00:00Z',
    },
    {
      id: 102,
      site: 'hq',
      sid: 1000002,
      src_ip: '172.20.0.3',
      severity: 'high',
      alert_count: 1,
      status: 'closed',
      last_alert_at: '2026-11-27T05:59:00Z',
    },
  ];
  const sampleStats = {
    total_incidents: 2,
    by_severity: { critical: 1, high: 1 },
    by_status: { open: 1, closed: 1 },
  };

  beforeEach(() => {
    window.sessionStorage.setItem('minisoc_token', 'test-jwt-token');
    window.sessionStorage.setItem('minisoc_user', 'admin');
    global.fetch = vi.fn().mockImplementation((url) => {
      const data = String(url).includes('/stats') ? sampleStats : sampleIncidents;
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(data),
      });
    });
  });

  afterEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('filters incidents by search query and severity select', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('172.19.0.3')).toBeDefined();
      expect(screen.getByText('172.20.0.3')).toBeDefined();
    });

    const searchInput = screen.getByLabelText('Tìm kiếm sự cố');
    fireEvent.change(searchInput, { target: { value: '172.20.0.3' } });
    expect(screen.queryByText('172.19.0.3')).toBeNull();
    expect(screen.getByText('172.20.0.3')).toBeDefined();

    fireEvent.change(searchInput, { target: { value: '' } });
    const sevSelect = screen.getByLabelText('Mức độ:');
    fireEvent.change(sevSelect, { target: { value: 'critical' } });
    expect(screen.getByText('172.19.0.3')).toBeDefined();
    expect(screen.queryByText('172.20.0.3')).toBeNull();
  });

  it('toggles polling pause button state', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('172.19.0.3')).toBeDefined();
    });
    const pauseBtn = screen.getByRole('button', { name: /Tạm dừng/i });
    expect(pauseBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(pauseBtn);
    const resumeBtn = screen.getByRole('button', { name: /Tiếp tục/i });
    expect(resumeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Đã tạm dừng')).toBeDefined();
  });
});

describe('6. Admin Authentication Flow', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders admin login portal when no JWT session exists', () => {
    global.fetch = vi.fn();
    render(<App />);
    expect(screen.getByText('Mini-SOC Admin Portal')).toBeDefined();
    expect(screen.getByLabelText('Tên đăng nhập')).toBeDefined();
    expect(screen.getByLabelText('Mật khẩu')).toBeDefined();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('shows error banner when login credentials fail (HTTP 401)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ detail: 'Invalid username or password' }),
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), {
      target: { value: 'admin' },
    });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    await waitFor(() => {
      const alertBanner = screen.getByRole('alert');
      expect(alertBanner.textContent).toContain('Sai tên đăng nhập hoặc mật khẩu');
    });
  });

  it('authenticates, attaches Bearer token, and supports logout', async () => {
    global.fetch = vi.fn().mockImplementation((url) => {
      const u = String(url);
      if (u.includes('/api/v1/auth/login')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              access_token: 'jwt-abc-123',
              token_type: 'bearer',
              username: 'admin',
              expires_in: 28800,
            }),
        });
      }
      const data = u.includes('/stats')
        ? { total_incidents: 0, by_severity: {}, by_status: {} }
        : [];
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(data),
      });
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), {
      target: { value: 'admin' },
    });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), {
      target: { value: 'MiniSOC@Admin2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    await waitFor(() => {
      expect(screen.getByText('Mini-SOC Incident Management')).toBeDefined();
      expect(screen.getByText('Admin: admin')).toBeDefined();
    });

    expect(window.sessionStorage.getItem('minisoc_token')).toBe('jwt-abc-123');
    const incidentCall = global.fetch.mock.calls.find(([u]) =>
      String(u).includes('/api/v1/incidents?')
    );
    expect(incidentCall[1]?.headers?.Authorization).toBe('Bearer jwt-abc-123');

    fireEvent.click(screen.getByRole('button', { name: /Đăng xuất/i }));
    await waitFor(() => {
      expect(screen.getByText('Mini-SOC Admin Portal')).toBeDefined();
    });
    expect(window.sessionStorage.getItem('minisoc_token')).toBeNull();
  });

  it('redirects back to login when incident API returns HTTP 401', async () => {
    window.sessionStorage.setItem('minisoc_token', 'expired-jwt');
    window.sessionStorage.setItem('minisoc_user', 'admin');
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Mini-SOC Admin Portal')).toBeDefined();
      expect(screen.getByRole('alert').textContent).toContain('hết hạn');
    });
    expect(window.sessionStorage.getItem('minisoc_token')).toBeNull();
  });
});
