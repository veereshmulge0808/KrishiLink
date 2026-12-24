import { StopStatus } from '../types';
import { ApiError, requestApi } from './api/client';

/** Driver actions saved on the phone while there is no network, then sent in the same order. */
export interface QueuedAction {
  id: string;
  userId: string;
  label: string;
  path: string;
  body?: unknown;
  /** What the stop will look like once this is sent. Lets the driver carry on meanwhile. */
  stop?: { id: string; status: StopStatus };
}

interface RejectedAction {
  label: string;
  reason: string;
}

export interface QueueState {
  pending: number;
  sending: boolean;
  rejected: RejectedAction[];
  /** Status of each stop after the saved actions, by stop id */
  stops: Record<string, StopStatus>;
  /** Status of each stop whose saved actions the server has accepted. Its trip can be a few seconds behind. */
  sentStops: Record<string, StopStatus>;
}

const STORAGE_KEY = 'krishilink_offline_actions';
const RETRY_CODES = ['NETWORK_ERROR', 'TIMEOUT'];

const isRetryable = (error: unknown) =>
  error instanceof ApiError && (RETRY_CODES.includes(error.code) || error.status === 401 || (error.status ?? 0) >= 500);

const currentUserId = (): string => {
  try {
    return JSON.parse(localStorage.getItem('krishilink_user') ?? '{}').id ?? '';
  } catch {
    return '';
  }
};

class OfflineQueue {
  private actions: QueuedAction[] = [];
  private rejected: RejectedAction[] = [];
  private sentStops: Record<string, StopStatus> = {};
  private sending = false;
  private listeners = new Set<(state: QueueState) => void>();

  constructor() {
    try {
      this.actions = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    } catch {
      this.actions = [];
    }
    window.addEventListener('online', () => void this.processQueue());
    window.setInterval(() => void this.processQueue(), 30_000);
  }

  /** Only the signed-in driver's own actions are shown and sent. */
  private mine(): QueuedAction[] {
    const userId = currentUserId();
    return this.actions.filter((action) => action.userId === userId);
  }

  getState(): QueueState {
    const mine = this.mine();
    return {
      pending: mine.length,
      sending: this.sending,
      rejected: this.rejected,
      stops: Object.fromEntries(mine.flatMap(({ stop }) => (stop ? [[stop.id, stop.status]] : []))),
      sentStops: { ...this.sentStops },
    };
  }

  subscribe(listener: (state: QueueState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  clearRejected(): void {
    this.rejected = [];
    this.changed();
  }

  private accepted(stop: QueuedAction['stop']): void {
    if (!stop) return;
    this.sentStops[stop.id] = stop.status;
    this.changed();
  }

  private changed(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.actions));
    this.listeners.forEach((listener) => listener(this.getState()));
  }

  /** Sends now when possible. Returns undefined when the action was saved for later. */
  async send<T>(label: string, path: string, body?: unknown, stop?: QueuedAction['stop']): Promise<T | undefined> {
    if (this.mine().length === 0) {
      try {
        const result = await requestApi<T>(path, 'POST', body);
        this.accepted(stop);
        return result;
      } catch (error) {
        if (!(error instanceof ApiError) || !RETRY_CODES.includes(error.code)) throw error;
      }
    }
    this.actions.push({ id: crypto.randomUUID(), userId: currentUserId(), label, path, body, stop });
    this.changed();
    void this.processQueue();
    return undefined;
  }

  async processQueue(): Promise<void> {
    if (this.sending || !navigator.onLine || this.mine().length === 0) return;
    this.sending = true;
    this.changed();
    try {
      for (let next = this.mine()[0]; next; next = this.mine()[0]) {
        const action = next;
        try {
          await requestApi(action.path, 'POST', action.body);
          this.accepted(action.stop);
        } catch (error) {
          if (isRetryable(error)) return; // keep it and everything after it
          this.rejected.push({ label: action.label, reason: error instanceof Error ? error.message : 'Unknown problem' });
        }
        this.actions = this.actions.filter(({ id }) => id !== action.id);
        this.changed();
      }
    } finally {
      this.sending = false;
      this.changed();
    }
  }
}

export const offlineQueue = new OfflineQueue();
