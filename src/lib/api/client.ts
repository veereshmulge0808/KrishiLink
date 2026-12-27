/**
 * API client configuration and production network wrapper.
 * Supports:
 *   - Absolute or relative VITE_API_BASE_URL (e.g. https://api.krishilink.in/api/v1 or /api/v1)
 *   - Automatic single-flight JWT access-token refresh on 401
 *   - AbortController request timeouts
 *   - Structured ApiError envelopes matching backend 05_API_SPEC.md
 */

import { create } from 'zustand';
import { say } from '../../i18n/say';

const TOKEN_KEY = 'krishilink_token';
const REFRESH_KEY = 'krishilink_refresh_token';
const DEFAULT_TIMEOUT_MS = 15_000;
/** Sent to the window when the server no longer accepts this login */
export const SESSION_ENDED = 'krishilink:session-ended';

/** True while the server is very slow to answer. After a quiet time a free server needs about a minute to start. */
export const useServerStarting = create(() => ({ starting: false }));
const setStarting = (starting: boolean) => useServerStarting.setState({ starting });

const resolveApiBaseUrl = () => {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured && (configured.startsWith('http://') || configured.startsWith('https://') || configured.startsWith('/'))) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:8000/api/v1`;
  }
  return 'http://localhost:8000/api/v1';
};

const resolveWsBaseUrl = () => {
  const configured = import.meta.env.VITE_WS_URL?.trim();
  if (configured && (configured.startsWith('ws://') || configured.startsWith('wss://'))) {
    return configured.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined') {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.hostname}:8000/ws`;
  }
  return 'ws://localhost:8000/ws';
};

export const API_BASE_URL = resolveApiBaseUrl();
export const WS_BASE_URL = resolveWsBaseUrl();
export const EVENTS_STREAM_URL = `${API_BASE_URL}/events/stream`;
export const API_DEMO_MODE = import.meta.env.VITE_API_DEMO_MODE === 'true';

export interface ApiResponse<T> {
  data: T;
  status: number;
}

export class ApiError extends Error {
  public code: string;
  public status?: number;
  public details?: any;

  constructor(code: string, message: string, details?: any, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
    this.status = status;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefreshToken(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) window.dispatchEvent(new Event(SESSION_ENDED));
  if (!refreshToken || refreshToken.startsWith('mock_')) return false;

  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (response.status === 401) window.dispatchEvent(new Event(SESSION_ENDED));
      if (!response.ok) return false;
      const tokens = (await response.json()) as { access_token?: string; refresh_token?: string };
      if (!tokens.access_token) return false;
      localStorage.setItem(TOKEN_KEY, tokens.access_token);
      if (tokens.refresh_token) {
        localStorage.setItem(REFRESH_KEY, tokens.refresh_token);
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

function buildHeaders(body: unknown, idempotencyKey?: string): Headers {
  const token = typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
  const headers = new Headers({ Accept: 'application/json' });
  if (token && !token.startsWith('mock_jwt')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
  return headers;
}

export async function requestApi<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: unknown,
  options?: { timeoutMs?: number; skipAuthRefresh?: boolean; idempotencyKey?: string },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const canRefresh = !options?.skipAuthRefresh && !path.startsWith('/auth/');

  const execute = async (): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const timedOut = () => {
      setStarting(true);
      return new ApiError('TIMEOUT', say('The request timed out. Please check your connection and try again.'));
    };
    try {
      const answer = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: buildHeaders(body, options?.idempotencyKey),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      // The API never answers with a web page. The host does, while the server is still starting
      if (answer.headers.get('content-type')?.includes('text/html')) throw timedOut();
      setStarting(false);
      return answer;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if (err instanceof DOMException && err.name === 'AbortError') throw timedOut();
      setStarting(false);
      throw new ApiError('NETWORK_ERROR', say('KrishiLink cannot be reached. Check your network and try again.'));
    } finally {
      clearTimeout(timer);
    }
  };

  let response = await execute();

  if (response.status === 401 && canRefresh) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      response = await execute();
    }
  }

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const detail = error?.error ?? error?.detail?.error ?? error?.detail;
    const message =
      detail?.message ??
      (typeof detail === 'string' ? detail : response.statusText || 'Request failed');
    throw new ApiError(
      detail?.code ?? `HTTP_${response.status}`,
      message,
      detail?.details,
      response.status,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return response.json();
}

/** Waits up to two minutes for a server that is starting. Without a network it fails at once. */
export async function serverReady(): Promise<void> {
  const end = Date.now() + 120_000;
  for (;;) {
    try {
      await requestApi('/health', 'GET', undefined, { timeoutMs: 8_000, skipAuthRefresh: true });
      return;
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'TIMEOUT' || Date.now() > end) throw error;
      await delay(2_000);
    }
  }
}

// Simulates network latency for demo mode
export const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));
