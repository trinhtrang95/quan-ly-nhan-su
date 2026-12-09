import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_SYNC_DOMAINS,
  createDomainDebounceScheduler,
  DOMAIN_TO_CACHE_PREFIXES,
  getCachePrefixesForSyncDomain,
  getCachePrefixesForTable,
  GLOBAL_REALTIME_CHANNEL_NAME,
  GLOBAL_SYNC_TABLES,
  mapTableToSyncDomains,
  REALTIME_DEBOUNCE_MS,
  shouldRevalidateOnVisibility,
  SyncDomainFlushEvent,
  VISIBILITY_REVALIDATE_COOLDOWN_MS,
} from './globalRealtimeSyncLogic';

test('GLOBAL_REALTIME_CHANNEL_NAME and table registry include all required business tables', () => {
  assert.equal(GLOBAL_REALTIME_CHANNEL_NAME, 'global-app-sync');
  assert.equal(REALTIME_DEBOUNCE_MS, 400);
  assert.equal(VISIBILITY_REVALIDATE_COOLDOWN_MS, 15_000);

  const requiredTables = [
    'employees',
    'departments',
    'company_departments',
    'leave_logs',
    'overtime_forms',
    'overtime_form_items',
    'overtime_glossary',
    'overtime_settings',
    'work_shifts',
    'company_holidays',
    'attendance_symbols',
    'ai_settings',
    'st_products',
    'st_new_product_status',
    'st_lines',
    'st_customers',
    'st_change_requests',
    'st_customer_quotes',
    'st_verification',
    'st_price_adjustments',
    'st_price_adjustment_categories',
  ];

  for (const table of requiredTables) {
    assert.ok(
      GLOBAL_SYNC_TABLES.includes(table),
      `Missing table ${table} in GLOBAL_SYNC_TABLES`
    );
    assert.ok(
      mapTableToSyncDomains(table).length > 0,
      `Table ${table} must map to at least one SyncDomain`
    );
  }
});

test('mapTableToSyncDomains isolates unrelated subsystems cleanly', () => {
  assert.deepEqual(mapTableToSyncDomains('st_products'), ['st_work']);
  assert.deepEqual(mapTableToSyncDomains('st_verification'), ['st_work']);
  assert.deepEqual(mapTableToSyncDomains('overtime_form_items'), ['overtime']);
  assert.deepEqual(mapTableToSyncDomains('overtime_forms'), ['overtime']);
  assert.deepEqual(mapTableToSyncDomains('employees'), ['hr_org', 'leave_logs']);
  assert.deepEqual(mapTableToSyncDomains('leave_logs'), ['leave_logs']);
  assert.deepEqual(mapTableToSyncDomains('unknown_table'), []);
});

test('createDomainDebounceScheduler coalesces 50 burst Excel overtime rows within 400ms into 1 single flush', async () => {
  const flushes: SyncDomainFlushEvent[] = [];
  const scheduler = createDomainDebounceScheduler((event) => {
    flushes.push(event);
  }, 40);

  for (let i = 0; i < 50; i++) {
    scheduler.enqueue({
      table: 'overtime_form_items',
      eventType: 'INSERT',
      newRow: { id: `item-${i}` },
      oldRow: null,
    });
  }
  scheduler.enqueue({
    table: 'overtime_forms',
    eventType: 'UPDATE',
    newRow: { id: 'form-1' },
    oldRow: null,
  });

  assert.equal(flushes.length, 0);
  assert.deepEqual(scheduler.getPendingDomains(), ['overtime']);
  assert.equal(scheduler.getPendingEventCount('overtime'), 51);

  await new Promise((resolve) => setTimeout(resolve, 90));

  assert.equal(flushes.length, 1);
  assert.equal(flushes[0].domain, 'overtime');
  assert.equal(flushes[0].source, 'realtime');
  assert.equal(flushes[0].events.length, 51);
  assert.deepEqual(scheduler.getPendingDomains(), []);
  scheduler.cancelAll();
});

test('createDomainDebounceScheduler isolates independent domains so ST change does not flush HR/Leave', async () => {
  const flushes: SyncDomainFlushEvent[] = [];
  const scheduler = createDomainDebounceScheduler((event) => {
    flushes.push(event);
  }, 30);

  scheduler.enqueue({
    table: 'st_customer_quotes',
    eventType: 'UPDATE',
    newRow: { id: 'q-1' },
    oldRow: null,
  });

  await new Promise((resolve) => setTimeout(resolve, 75));

  assert.equal(flushes.length, 1);
  assert.equal(flushes[0].domain, 'st_work');
  scheduler.cancelAll();
});

test('createDomainDebounceScheduler cancelAll stops pending flushes on unmount', async () => {
  const flushes: SyncDomainFlushEvent[] = [];
  const scheduler = createDomainDebounceScheduler((event) => {
    flushes.push(event);
  }, 30);

  scheduler.enqueue({
    table: 'leave_logs',
    eventType: 'INSERT',
    newRow: { id: 'l-1' },
    oldRow: null,
  });
  scheduler.cancelAll();

  await new Promise((resolve) => setTimeout(resolve, 65));
  assert.equal(flushes.length, 0);
});

test('shouldRevalidateOnVisibility enforces visible state and >15s cooldown', () => {
  const base = 1_700_000_000_000;

  // Hidden tab never revalidates
  assert.equal(
    shouldRevalidateOnVisibility({
      visibilityState: 'hidden',
      lastSyncedAt: base,
      now: base + 60_000,
    }),
    false
  );

  // Within 15s cooldown (exact 15s or 5s) does NOT revalidate
  assert.equal(
    shouldRevalidateOnVisibility({
      visibilityState: 'visible',
      lastSyncedAt: base,
      now: base + 5_000,
    }),
    false
  );
  assert.equal(
    shouldRevalidateOnVisibility({
      visibilityState: 'visible',
      lastSyncedAt: base,
      now: base + 15_000,
    }),
    false
  );

  // Strictly > 15s triggers revalidation
  assert.equal(
    shouldRevalidateOnVisibility({
      visibilityState: 'visible',
      lastSyncedAt: base,
      now: base + 15_001,
    }),
    true
  );
});

test('DOMAIN_TO_CACHE_PREFIXES covers all SyncDomains and maps tables to cache prefixes accurately', () => {
  for (const domain of ALL_SYNC_DOMAINS) {
    assert.ok(
      Array.isArray(DOMAIN_TO_CACHE_PREFIXES[domain]),
      `Missing cache prefix list for domain ${domain}`
    );
  }

  assert.deepEqual(getCachePrefixesForSyncDomain('overtime'), [
    'hr:overtime:forms:',
  ]);
  assert.deepEqual(getCachePrefixesForSyncDomain('department_kpi'), [
    'hr:dept_kpi:',
  ]);
  assert.deepEqual(getCachePrefixesForTable('st_price_adjustments'), ['st:']);
  assert.deepEqual(getCachePrefixesForTable('leave_logs'), [
    'hr:leaves:',
    'hr:overtime:leave_check',
  ]);
  assert.deepEqual(getCachePrefixesForTable('employees'), [
    'hr:companies',
    'hr:departments',
    'hr:positions',
    'hr:accounts',
    'hr:employees',
    'hr:leaves:',
    'hr:overtime:leave_check',
  ]);
});
