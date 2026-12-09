import { useEffect, useRef } from 'react';
import { getSupabaseClient } from '../services/supabaseClient';
import { invalidateCache } from '../services/appCache';
import {
  ALL_SYNC_DOMAINS,
  createDomainDebounceScheduler,
  getCachePrefixesForSyncDomain,
  GLOBAL_REALTIME_CHANNEL_NAME,
  GLOBAL_SYNC_TABLES,
  REALTIME_DEBOUNCE_MS,
  RealtimeEventType,
  shouldRevalidateOnVisibility,
  SyncDomain,
  SyncDomainFlushEvent,
  VISIBILITY_REVALIDATE_COOLDOWN_MS,
} from '../utils/globalRealtimeSyncLogic';

export type SyncDomainListener = (event: SyncDomainFlushEvent) => void;

const domainListeners = new Map<SyncDomain, Set<SyncDomainListener>>();

export function subscribeToSyncDomain(
  domains: SyncDomain | readonly SyncDomain[],
  listener: SyncDomainListener
): () => void {
  const list = Array.isArray(domains) ? domains : [domains];
  for (const domain of list) {
    let set = domainListeners.get(domain);
    if (!set) {
      set = new Set<SyncDomainListener>();
      domainListeners.set(domain, set);
    }
    set.add(listener);
  }

  return () => {
    for (const domain of list) {
      const set = domainListeners.get(domain);
      if (!set) continue;
      set.delete(listener);
      if (set.size === 0) {
        domainListeners.delete(domain);
      }
    }
  };
}

export function emitSyncDomain(event: SyncDomainFlushEvent): void {
  const set = domainListeners.get(event.domain);
  if (!set || set.size === 0) return;
  for (const listener of Array.from(set)) {
    try {
      listener(event);
    } catch {
      // Isolate individual listener errors
    }
  }
}

export function getActiveRealtimeChannelNames(): string[] {
  try {
    const client = getSupabaseClient();
    return client.getChannels().map((ch) => ch.topic);
  } catch {
    return [];
  }
}

export interface UseGlobalRealtimeSyncOptions {
  enabled?: boolean;
  onSyncHrOrg: () => Promise<void> | void;
  onSyncLeaveLogs: () => Promise<void> | void;
  onVisibilityRevalidate: () => Promise<void> | void;
  onConnectionChange?: (connected: boolean) => void;
}

export function useGlobalRealtimeSync({
  enabled = true,
  onSyncHrOrg,
  onSyncLeaveLogs,
  onVisibilityRevalidate,
  onConnectionChange,
}: UseGlobalRealtimeSyncOptions): { markSyncedNow: () => void } {
  const lastSyncedAtRef = useRef<number>(Date.now());
  const isRevalidatingVisibilityRef = useRef<boolean>(false);

  const handlersRef = useRef({
    onSyncHrOrg,
    onSyncLeaveLogs,
    onVisibilityRevalidate,
    onConnectionChange,
  });
  handlersRef.current = {
    onSyncHrOrg,
    onSyncLeaveLogs,
    onVisibilityRevalidate,
    onConnectionChange,
  };

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    const client = getSupabaseClient();

    // Remove any leftover channel with the exact same name before creating the single global channel
    for (const existing of client.getChannels()) {
      if (
        existing.topic === GLOBAL_REALTIME_CHANNEL_NAME ||
        existing.topic === `realtime:${GLOBAL_REALTIME_CHANNEL_NAME}`
      ) {
        void client.removeChannel(existing);
      }
    }

    const scheduler = createDomainDebounceScheduler((flushEvent) => {
      if (!active) return;
      lastSyncedAtRef.current = Date.now();

      for (const prefix of getCachePrefixesForSyncDomain(flushEvent.domain)) {
        invalidateCache(prefix);
      }

      if (flushEvent.domain === 'hr_org') {
        void Promise.resolve(handlersRef.current.onSyncHrOrg()).catch(() => {});
      } else if (flushEvent.domain === 'leave_logs') {
        void Promise.resolve(handlersRef.current.onSyncLeaveLogs()).catch(() => {});
      }

      emitSyncDomain(flushEvent);
    }, REALTIME_DEBOUNCE_MS);

    let channel = client.channel(GLOBAL_REALTIME_CHANNEL_NAME);

    for (const table of GLOBAL_SYNC_TABLES) {
      channel = channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          if (!active) return;
          const eventType = ((payload.eventType || '*') as string).toUpperCase() as RealtimeEventType;
          const newRow =
            payload.new && typeof payload.new === 'object'
              ? (payload.new as Record<string, unknown>)
              : null;
          const oldRow =
            payload.old && typeof payload.old === 'object'
              ? (payload.old as Record<string, unknown>)
              : null;

          scheduler.enqueue({
            table,
            eventType,
            newRow,
            oldRow,
          });
        }
      );
    }

    channel.subscribe((status) => {
      if (!active) return;
      if (status === 'SUBSCRIBED') {
        handlersRef.current.onConnectionChange?.(true);
      }
    });

    const handleVisibilityChange = () => {
      if (!active) return;
      const now = Date.now();
      const shouldRevalidate = shouldRevalidateOnVisibility({
        visibilityState: document.visibilityState,
        lastSyncedAt: lastSyncedAtRef.current,
        now,
        cooldownMs: VISIBILITY_REVALIDATE_COOLDOWN_MS,
      });
      if (!shouldRevalidate || isRevalidatingVisibilityRef.current) return;

      isRevalidatingVisibilityRef.current = true;
      lastSyncedAtRef.current = now;

      void (async () => {
        try {
          for (const domain of ALL_SYNC_DOMAINS) {
            for (const prefix of getCachePrefixesForSyncDomain(domain)) {
              invalidateCache(prefix);
            }
          }
          await handlersRef.current.onVisibilityRevalidate();
          if (!active) return;
          for (const domain of ALL_SYNC_DOMAINS) {
            if (domain === 'hr_org' || domain === 'leave_logs') continue;
            emitSyncDomain({
              domain,
              source: 'visibility',
              events: [],
              flushedAt: Date.now(),
            });
          }
        } catch {
          // Silent background revalidation: keep current UI intact on network blip
        } finally {
          isRevalidatingVisibilityRef.current = false;
        }
      })();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      scheduler.cancelAll();
      void client.removeChannel(channel);
    };
  }, [enabled]);

  return {
    markSyncedNow: () => {
      lastSyncedAtRef.current = Date.now();
    },
  };
}
