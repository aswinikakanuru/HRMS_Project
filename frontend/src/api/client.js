const envApiUrl = (process.env.REACT_APP_API_URL || '').trim().replace(/\/+$/, '');
if (!envApiUrl) {
  throw new Error('REACT_APP_API_URL is not configured in frontend/.env');
}

export const API_BASE = envApiUrl;

export async function api(endpoint, method = 'GET', body = null) {
  const token = sessionStorage.getItem('hrms_token');
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const config = { method, headers };
  if (body && method !== 'GET') config.body = isFormData ? body : JSON.stringify(body);

  const res = await fetch(`${API_BASE}${endpoint}`, config);
  const isLoginCall = typeof endpoint === 'string' && endpoint.startsWith('/auth/login');
  if (res.status === 401 && !isLoginCall) {
    if (sessionStorage.getItem('hrms_token')) {
      sessionStorage.removeItem('hrms_token');
      sessionStorage.removeItem('hrms_user');
      sessionStorage.removeItem('hrms_employee');
      sessionStorage.removeItem('hrms_active_tab');
      window.dispatchEvent(new Event('hrms-unauthorized'));
    }
    throw new Error('Session expired');
  }

  const contentType = res.headers.get('content-type');
  if (contentType && contentType.includes('text/csv')) return res.blob();

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Request failed' }));
    const msg = Array.isArray(err.detail)
      ? err.detail.map(d => d.msg || JSON.stringify(d)).join(', ')
      : (err.detail || 'An error occurred');
    throw new Error(msg);
  }
  return res.json();
}
