export class ApiError extends Error {
  status: number;
  details?: { field: string; message: string }[];

  constructor(status: number, message: string, details?: { field: string; message: string }[]) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const TOKEN_KEY = 'voxa_token';
const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '');

export function getToken(): string | null {
  // Prefer tab-scoped sessionStorage so two tabs logged into different accounts
  // in the same browser never overwrite each other's active session.
  const tabToken = sessionStorage.getItem(TOKEN_KEY);
  if (tabToken) return tabToken;
  const saved = localStorage.getItem(TOKEN_KEY);
  if (saved) {
    sessionStorage.setItem(TOKEN_KEY, saved);
  }
  return saved;
}

export function setToken(token: string | null) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
    res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the VOXA service. Check your connection and try again.');
  }

  let json: { success?: boolean; data?: T; error?: string; details?: { field: string; message: string }[] } = {};
  try {
    json = await res.json();
  } catch {
    // non-JSON response (e.g. empty body)
  }

  if (!res.ok) {
    throw new ApiError(res.status, json.error ?? `Request failed (${res.status})`, json.details);
  }
  return json.data as T;
}
