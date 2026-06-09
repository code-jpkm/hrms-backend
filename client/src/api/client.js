const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';

export function getToken() {
  return localStorage.getItem('hrms_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('hrms_token', token);
  else localStorage.removeItem('hrms_token');
}

export async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed: ${res.status}`;
    if (contentType.includes('application/json')) {
      const data = await res.json();
      message = data.message || message;
    }
    throw new Error(message);
  }
  if (contentType.includes('application/json')) return res.json();
  return res.blob();
}

export function post(path, body) {
  return api(path, { method: 'POST', body: JSON.stringify(body || {}) });
}

export function patch(path, body) {
  return api(path, { method: 'PATCH', body: JSON.stringify(body || {}) });
}

export function remove(path) {
  return api(path, { method: 'DELETE' });
}
