/*
 * Optional account sync for the desktop app. Every request is explicit, uses a
 * Bearer token and only runs when the user presses a "save" action. Local
 * verdicts are never replaced by the server response.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function normalizeApiBase(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!value) throw new ApiError('Enter the FutureX Lab API address.');

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError('That API address is not a valid URL. Example: https://your-futurex-host.example');
  }

  if (url.username || url.password) {
    throw new ApiError('Do not put credentials in the API address.');
  }
  if (!['https:', 'http:'].includes(url.protocol)) {
    throw new ApiError('The API address must start with https:// (or http:// for localhost).');
  }
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
    throw new ApiError('Use HTTPS for a remote API so the token and analysis requests stay encrypted.');
  }

  const basePath = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${basePath}`;
}

function friendlyNetworkError(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    return 'The server did not respond in time. Check the address and connection.';
  }
  return 'Could not reach the FutureX Lab server. Check the address and connection.';
}

async function request(base, token, endpoint, { method = 'GET', body = null, timeout = 20000 } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`${base}${endpoint}`, {
      method,
      redirect: 'error',
      headers,
      body: body === null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout)
    });
  } catch (error) {
    throw new ApiError(friendlyNetworkError(error));
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.error || `The server returned ${response.status}.`, response.status);
  }
  return data;
}

export async function testToken(base, token) {
  const data = await request(base, token, '/api/auth/me');
  if (!data?.user) throw new ApiError('The server did not return an account for that token.', 401);
  return data.user;
}

export async function listHistory(base, token, { type = 'all', limit = 30 } = {}) {
  const params = new URLSearchParams({ type: String(type), limit: String(limit) });
  return request(base, token, `/api/history?${params.toString()}`);
}

const ENDPOINTS = {
  message: '/api/analyze/message',
  link: '/api/analyze/link',
  text: '/api/analyze/text',
  image: '/api/analyze/image',
  video: '/api/analyze/video',
  document: '/api/analyze/document'
};

export async function saveAnalysis(base, token, kind, payload) {
  const endpoint = ENDPOINTS[kind];
  if (!endpoint) throw new ApiError(`Unsupported analysis kind: ${kind}`);
  const data = await request(base, token, endpoint, { method: 'POST', body: payload, timeout: 60000 });
  if (!data?.analysis) throw new ApiError('The server saved no analysis result.');
  return data.analysis;
}
