const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000/api';

export async function apiRequest(path, options = {}) {
  const { headers = {}, ...restOptions } = options;

  const isFormData = restOptions.body instanceof FormData;
  const finalHeaders = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...headers,
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...restOptions,
    headers: finalHeaders,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.detail || 'Request failed');
  }
  return data;
}