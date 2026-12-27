import { useEffect } from 'react';
import { useQueryClient, QueryClient } from '@tanstack/react-query';
import { API_DEMO_MODE, EVENTS_STREAM_URL } from '../api/client';

const CHANNEL_NAME = 'krishilink_marketplace';

export type MarketplaceEventType =
  | 'crop.created'
  | 'listing.created'
  | 'listing.updated'
  | 'listing.cancelled'
  | 'price.published';

const MARKETPLACE_EVENTS: MarketplaceEventType[] = [
  'crop.created',
  'listing.created',
  'listing.updated',
  'listing.cancelled',
  'price.published',
];

function invalidateMarketplaceQueries(queryClient: QueryClient, eventType?: string) {
  queryClient.invalidateQueries({ queryKey: ['crops'] });
  queryClient.invalidateQueries({ queryKey: ['crop'] });
  queryClient.invalidateQueries({ queryKey: ['marketplace_listings'] });
  queryClient.invalidateQueries({ queryKey: ['crop_listings'] });
  if (eventType === 'crop.created') return;
  queryClient.invalidateQueries({ queryKey: ['farmer_listings'] }); // a listing shows the price of its day
  if (eventType !== 'price.published') queryClient.invalidateQueries({ queryKey: ['dispatch_pool'] });
}

/**
 * Broadcasts a marketplace change across open browser tabs immediately
 * (zero-latency fallback alongside server SSE push).
 */
export function emitMarketplaceEvent(eventType: MarketplaceEventType, payload?: Record<string, unknown>) {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ event: eventType, data: payload ?? {}, timestamp: new Date().toISOString() });
    channel.close();
  } catch {
    // BroadcastChannel unavailable (e.g. restricted browsing context)
  }
}

/**
 * Subscribes a page (Farmer, Buyer, Admin) to live marketplace updates via:
 *   1. Backend Server-Sent Events (/api/v1/events/stream) for cross-device sync
 *   2. BroadcastChannel for instant same-browser cross-tab sync
 */
export function useMarketplaceEvents() {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channel.onmessage = (evt) => {
          invalidateMarketplaceQueries(queryClient, evt.data?.event);
        };
      } catch {
        channel = null;
      }
    }

    let eventSource: EventSource | null = null;
    if (!API_DEMO_MODE && typeof EventSource !== 'undefined') {
      try {
        eventSource = new EventSource(EVENTS_STREAM_URL);
        for (const eventName of MARKETPLACE_EVENTS) {
          eventSource.addEventListener(eventName, () => {
            invalidateMarketplaceQueries(queryClient, eventName);
          });
        }
        eventSource.onerror = () => {
          // Browser EventSource automatically reconnects with retry backoff;
          // polling refetchInterval keeps UI consistent if SSE is blocked by a proxy.
        };
      } catch {
        eventSource = null;
      }
    }

    return () => {
      if (channel) channel.close();
      if (eventSource) eventSource.close();
    };
  }, [queryClient]);
}
