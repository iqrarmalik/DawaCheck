// Thin wrapper around fetch for the DawaCheck JSON API.
// Every request carries the X-Requested-With header that the server requires for
// state-changing calls (CSRF protection), and errors are normalised into ApiError.

export class ApiError extends Error {
  constructor(status, message, fields, data) {
    super(message);
    this.status = status;
    this.fields = fields || null;
    this.data = data || null;
  }
}

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const headers = { 'X-Requested-With': 'DawaCheck', Accept: 'application/json' };
  let payload;
  if (form) payload = form;                       // FormData (file uploads)
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + path, { method, headers, body: payload, credentials: 'same-origin', signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Network error. Check your connection and try again.');
  }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data?.error || `Request failed (${res.status}).`, data?.fields, data);
  return data;
}
