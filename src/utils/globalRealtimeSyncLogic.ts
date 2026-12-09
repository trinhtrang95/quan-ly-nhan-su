export const GLOBAL_REALTIME_CHANNEL_NAME = 'global-app-sync';
export const REALTIME_DEBOUNCE_MS = 400;
export const VISIBILITY_REVALIDATE_COOLDOWN_MS = 15_000;

export type SyncDomain =
  | 'hr_org'
  | 'leave_logs'
  | 'overtime'
  | 'overtime_glossary'
  | 'work_schedule'
  | 'attendance_symbols'
  | 'company_departments'
  | 'department_kpi'
  | 'ai_settings'
  | 'st_work';

export type SyncTriggerSource = 'realtime' | 'visibility' | 'manual';

export const ALL_SYNC_DOMAINS: readonly SyncDomain[] = [
  'hr_org',
  'leave_logs',
  'overtime',
  'overtime_glossary',
  'work_schedule',
  'attendance_symbols',
  'company_departments',
  'department_kpi',
  'ai_settings',
  'st_work',
] as const;

export const TABLE_TO_SYNC_DOMAINS: Record<string, readonly SyncDomain[]> = {
  // Khối Nhân sự & Cài đặt
  employees: ['hr_org', 'leave_logs'],
  departments: ['hr_org'],
  companies: ['hr_org'],
  positions: ['hr_org'],
  app_users: ['hr_org'],
  company_departments: ['company_departments'],
  leave_logs: ['leave_logs'],
  overtime_forms: ['overtime'],
  overtime_form_items: ['overtime'],
  overtime_glossary: ['overtime_glossary'],
  overtime_settings: ['work_schedule'],
  work_shifts: ['work_schedule'],
  company_holidays: ['work_schedule'],
  attendance_symbols: ['attendance_symbols'],
  ai_settings: ['ai_settings'],
  department_group_kpi_thresholds: ['department_kpi'],
  department_kpi_items: ['department_kpi'],
  department_kpi_records: ['department_kpi'],

  // Khối Quản lý công việc ST
  st_products: ['st_work'],
  st_new_product_status: ['st_work'],
  st_lines: ['st_work'],
  st_customers: ['st_work'],
  st_change_requests: ['st_work'],
  st_customer_quotes: ['st_work'],
  st_verification: ['st_work'],
  st_price_adjustments: ['st_work'],
  st_price_adjustment_categories: ['st_work'],
};

export const DOMAIN_TO_CACHE_PREFIXES: Record<SyncDomain, readonly string[]> = {
  hr_org: [
    'hr:companies',
    'hr:departments',
    'hr:positions',
    'hr:accounts',
    'hr:employees',
  ],
  leave_logs: ['hr:leaves:', 'hr:overtime:leave_check'],
  overtime: ['hr:overtime:forms:'],
  overtime_glossary: ['hr:overtime:glossary'],
  work_schedule: [
    'hr:work_shifts',
    'hr:company_holidays:',
    'hr:overtime_settings',
  ],
  attendance_symbols: ['hr:attendance_symbols'],
  company_departments: ['hr:company_departments'],
  department_kpi: ['hr:dept_kpi:'],
  ai_settings: [],
  st_work: ['st:'],
};

export const GLOBAL_SYNC_TABLES: readonly string[] = Object.keys(
  TABLE_TO_SYNC_DOMAINS
);

export type RealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE' | '*';

export interface RealtimeTableChangeEvent {
  table: string;
  eventType: RealtimeEventType;
  newRow: Record<string, unknown> | null;
  oldRow: Record<string, unknown> | null;
  receivedAt: number;
}

export interface SyncDomainFlushEvent {
  domain: SyncDomain;
  source: SyncTriggerSource;
  events: RealtimeTableChangeEvent[];
  flushedAt: number;
}

export function mapTableToSyncDomains(tableName: string): SyncDomain[] {
  const clean = (tableName || '').trim().toLowerCase();
  if (!clean) return [];
  const mapped = TABLE_TO_SYNC_DOMAINS[clean];
  return mapped ? [...mapped] : [];
}

export function getCachePrefixesForSyncDomain(domain: SyncDomain): string[] {
  const prefixes = DOMAIN_TO_CACHE_PREFIXES[domain];
  return prefixes ? [...prefixes] : [];
}

export function getCachePrefixesForTable(tableName: string): string[] {
  const domains = mapTableToSyncDomains(tableName);
  const unique = new Set<string>();
  for (const domain of domains) {
    for (const prefix of getCachePrefixesForSyncDomain(domain)) {
      unique.add(prefix);
    }
  }
  return Array.from(unique);
}

export interface VisibilityRevalidateCheckInput {
  visibilityState: string;
  lastSyncedAt: number;
  now: number;
  cooldownMs?: number;
}

export function shouldRevalidateOnVisibility({
  visibilityState,
  lastSyncedAt,
  now,
  cooldownMs = VISIBILITY_REVALIDATE_COOLDOWN_MS,
}: VisibilityRevalidateCheckInput): boolean {
  if (visibilityState !== 'visible') return false;
  if (!Number.isFinite(now) || !Number.isFinite(lastSyncedAt)) return false;
  return now - lastSyncedAt > cooldownMs;
}

export interface DomainDebounceScheduler {
  enqueue: (event: Omit<RealtimeTableChangeEvent, 'receivedAt'> & { receivedAt?: number }) => SyncDomain[];
  getPendingDomains: () => SyncDomain[];
  getPendingEventCount: (domain: SyncDomain) => number;
  flushDomainNow: (domain: SyncDomain) => void;
  cancelAll: () => void;
}

export function createDomainDebounceScheduler(
  onFlush: (flushEvent: SyncDomainFlushEvent) => void,
  delayMs: number = REALTIME_DEBOUNCE_MS
): DomainDebounceScheduler {
  const timers = new Map<SyncDomain, ReturnType<typeof setTimeout>>();
  const bufferedEvents = new Map<SyncDomain, RealtimeTableChangeEvent[]>();

  const flushDomainNow = (domain: SyncDomain) => {
    const existingTimer = timers.get(domain);
    if (existingTimer !== undefined) {
      clearTimeout(existingTimer);
      timers.delete(domain);
    }

    const events = bufferedEvents.get(domain) || [];
    bufferedEvents.delete(domain);
    if (events.length === 0) return;

    onFlush({
      domain,
      source: 'realtime',
      events,
      flushedAt: Date.now(),
    });
  };

  const enqueue: DomainDebounceScheduler['enqueue'] = (rawEvent) => {
    const domains = mapTableToSyncDomains(rawEvent.table);
    if (domains.length === 0) return [];

    const normalizedEvent: RealtimeTableChangeEvent = {
      table: rawEvent.table.trim().toLowerCase(),
      eventType: rawEvent.eventType,
      newRow: rawEvent.newRow ?? null,
      oldRow: rawEvent.oldRow ?? null,
      receivedAt: rawEvent.receivedAt ?? Date.now(),
    };

    for (const domain of domains) {
      const list = bufferedEvents.get(domain) || [];
      list.push(normalizedEvent);
      bufferedEvents.set(domain, list);

      const prevTimer = timers.get(domain);
      if (prevTimer !== undefined) {
        clearTimeout(prevTimer);
      }
      const nextTimer = setTimeout(() => {
        flushDomainNow(domain);
      }, delayMs);
      timers.set(domain, nextTimer);
    }

    return domains;
  };

  const cancelAll = () => {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
    bufferedEvents.clear();
  };

  return {
    enqueue,
    getPendingDomains: () => Array.from(bufferedEvents.keys()),
    getPendingEventCount: (domain: SyncDomain) =>
      (bufferedEvents.get(domain) || []).length,
    flushDomainNow,
    cancelAll,
  };
}
