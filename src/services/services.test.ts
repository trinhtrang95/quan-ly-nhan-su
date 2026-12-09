import test from 'node:test';
import assert from 'node:assert/strict';
import * as hrService from './hrService';
import * as settingsService from './settingsService';
import * as stWorkService from './stWorkService';
import * as departmentKpiSupabase from '../utils/departmentKpiSupabase';
import { getCacheGeneration, invalidateCache } from './appCache';
import { getSupabaseClient } from './supabaseClient';

test('services layer exposes HR, Settings, and ST Work CRUD & Realtime APIs', () => {
  assert.equal(typeof hrService.loadOrSeedSupabaseData, 'function');
  assert.equal(typeof hrService.createEmployeeInSupabase, 'function');
  assert.equal(typeof hrService.createLeaveLogInSupabase, 'function');
  assert.equal(typeof hrService.fetchOvertimeForms, 'function');
  assert.equal(typeof hrService.subscribeToOvertimeRealtime, 'function');
  assert.equal(typeof hrService.fetchOvertimeGlossary, 'function');
  assert.equal(typeof hrService.subscribeToOvertimeGlossaryRealtime, 'function');
  assert.equal(typeof hrService.fetchDepartmentsAndEmployeesFromSupabase, 'function');
  assert.equal(typeof hrService.subscribeToOrgChartRealtime, 'function');

  assert.equal(typeof settingsService.fetchWorkShifts, 'function');
  assert.equal(typeof settingsService.subscribeToWorkShiftsRealtime, 'function');
  assert.equal(typeof settingsService.fetchCompanyHolidays, 'function');
  assert.equal(typeof settingsService.subscribeToCompanyHolidaysRealtime, 'function');
  assert.equal(typeof settingsService.fetchOvertimeSettings, 'function');
  assert.equal(typeof settingsService.subscribeToOvertimeSettingsRealtime, 'function');
  assert.equal(typeof settingsService.fetchAttendanceSymbols, 'function');
  assert.equal(typeof settingsService.subscribeToAttendanceSymbolsRealtime, 'function');
  assert.equal(typeof settingsService.authenticateAppUserInSupabase, 'function');
  assert.equal(typeof settingsService.fetchCompanyDepartments, 'function');
  assert.equal(typeof settingsService.createCompanyDepartment, 'function');
  assert.equal(typeof settingsService.subscribeToCompanyDepartmentsRealtime, 'function');

  assert.equal(typeof stWorkService.fetchAllStWorkData, 'function');
  assert.equal(typeof stWorkService.fetchCompanyDepartments, 'function');
  assert.equal(typeof stWorkService.subscribeToCompanyDepartmentsRealtime, 'function');
  assert.equal(typeof stWorkService.createStLine, 'function');
  assert.equal(typeof stWorkService.createStCustomer, 'function');
  assert.equal(typeof stWorkService.createStProduct, 'function');
  assert.equal(typeof stWorkService.createStProductWithInitialStatus, 'function');
  assert.equal(typeof stWorkService.upsertStNewProductStatus, 'function');
  assert.equal(typeof stWorkService.createStChangeRequest, 'function');
  assert.equal(typeof stWorkService.batchCreateStChangeRequests, 'function');
  assert.equal(typeof stWorkService.fetchStVerifications, 'function');
  assert.equal(typeof stWorkService.ensureStVerificationForProducts, 'function');
  assert.equal(typeof stWorkService.ensureStVerificationForProduct, 'function');
  assert.equal(typeof stWorkService.updateStVerification, 'function');
  assert.equal(typeof stWorkService.subscribeToStWorkRealtime, 'function');
  assert.ok(stWorkService.ST_WORK_TABLES.includes('st_verification'));
  assert.equal(typeof stWorkService.compressImageClientSide, 'function');
  assert.equal(typeof stWorkService.uploadImageToHrBucket, 'function');
  assert.equal(typeof stWorkService.deleteImageFromHrBucket, 'function');
  assert.ok(stWorkService.SUPABASE_ST_NEW_PRODUCT_STATUS_SQL.includes('has_signing'));
  assert.ok(stWorkService.SUPABASE_ST_NEW_PRODUCT_STATUS_SQL.includes('signing_date'));
});

test('all domain services share the exact same Supabase client singleton', () => {
  const baseClient = getSupabaseClient();
  assert.equal(hrService.getSupabaseClient(), baseClient);
  assert.equal(settingsService.getSupabaseClient(), baseClient);
  assert.equal(stWorkService.getSupabaseClient(), baseClient);
});

test('upsertStNewProductStatus sends actual Supabase columns, preserves price_applied_at, and surfaces errors', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const capturedCalls: Array<{ path: string; method: string; body: Record<string, unknown> | null }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const parsedBody =
      typeof options.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : null;
    capturedCalls.push({
      path,
      method: options.method || 'GET',
      body: parsedBody,
    });

    if (options.method === 'PATCH' && parsedBody) {
      return [
        {
          id: 'status-row-1',
          ...parsedBody,
        },
      ] as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const saved = await stWorkService.upsertStNewProductStatus({
    id: 'status-row-1',
    product_id: 'prod-101',
    has_process_erp: true,
    process_erp_date: '2026-11-26',
    has_stage_win: true,
    stage_win_date: '2026-11-26',
    has_stage_cut: true,
    stage_cut_date: '2026-11-27',
    has_signing: true,
    signing_date: '2026-11-27',
    has_st: true,
    st_date: '2026-11-27',
    notes: 'Ghi chú test',
  });

  assert.equal(capturedCalls.length, 1);
  assert.equal(capturedCalls[0].method, 'PATCH');
  assert.ok(capturedCalls[0].path.includes('st_new_product_status?id=eq.status-row-1'));

  const sent = capturedCalls[0].body!;
  assert.equal(sent.has_process, true);
  assert.equal(sent.process_created_at, '2026-11-26');
  assert.equal(sent.has_signing, true);
  assert.equal(sent.signing_date, '2026-11-27');
  assert.equal(sent.has_unit_price, true);
  assert.equal(sent.price_applied_at, '2026-11-27');
  assert.ok(typeof sent.notes === 'string' && sent.notes.includes('[ST_STEPS_JSON:'));
  assert.equal('has_process_erp' in sent, false);
  assert.equal('has_stage_win' in sent, false);

  assert.equal(saved.has_signing, true);
  assert.equal(saved.signing_date, '2026-11-27');
  assert.equal(saved.has_stage_win, true);
  assert.equal(saved.has_stage_cut, true);
  assert.equal(saved.has_st, true);
  assert.equal(saved.st_date, '2026-11-27');
  assert.equal(saved.notes, 'Ghi chú test');

  // Verify errors are thrown rather than swallowed
  stWorkService.overtimeSupabase.request = (async () => {
    throw new Error('Supabase REST (403): RLS policy violation 42501');
  }) as typeof originalRequest;

  await assert.rejects(
    () =>
      stWorkService.upsertStNewProductStatus({
        id: 'status-row-1',
        product_id: 'prod-101',
        has_process_erp: true,
        process_erp_date: '2026-11-26',
        has_signing: true,
        signing_date: '2026-11-27',
        has_st: false,
        st_date: null,
        notes: null,
      }),
    /42501/
  );
});

test('batchCreateStChangeRequests sends request_code, assigned_group, process_stage and normalizes rows', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  let capturedBody: unknown = null;

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    _path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const parsed =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    capturedBody = parsed;
    return (Array.isArray(parsed) ? parsed : []).map((row, i) => ({
      id: `cr-mock-${i + 1}`,
      ...row,
    })) as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.batchCreateStChangeRequests([
    {
      request_code: 'YC-20261127-01',
      department: 'Sản xuất',
      assigned_group: 'ST',
      process_stage: 'WINDING',
      content: 'Cập nhật ST quấn dây',
      received_at: '2026-11-27',
      product_code: 'ALL MODEL',
      specification: 'Rotor line',
      status: 'Đang kiểm tra',
    },
    {
      request_code: 'YC-20261127-01',
      department: 'Sản xuất',
      assigned_group: 'ST',
      process_stage: 'SOLDER',
      content: 'Cập nhật ST hàn',
      received_at: '2026-11-27',
      product_code: '49013-029',
      specification: 'EE4716',
      status: 'Đã thay đổi',
      processed_at: '2026-11-27',
      applied_version: 'A22',
    },
  ]);

  assert.ok(Array.isArray(capturedBody));
  assert.equal((capturedBody as unknown[]).length, 2);
  assert.equal(created.length, 2);
  assert.equal(created[0].request_code, 'YC-20261127-01');
  assert.equal(created[0].assigned_group, 'ST');
  assert.equal(created[0].process_stage, 'WINDING');
  assert.equal(created[1].status, 'Đã thay đổi');
  assert.equal(created[1].applied_version, 'A22');
});

test('batchCreateStChangeRequests and updateStChangeRequestAttachment store only valid public image URLs', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  let capturedBodies: unknown[] = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    _path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const parsed =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    capturedBodies.push(parsed);
    if (Array.isArray(parsed)) {
      return parsed.map((row, i) => ({
        id: `cr-att-${i + 1}`,
        ...row,
      })) as unknown as T;
    }
    return [{ id: 'cr-att-1', ...(parsed as Record<string, unknown>) }] as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.batchCreateStChangeRequests([
    {
      request_code: 'YC-20261204-01',
      department: 'Sản xuất',
      content: 'Cập nhật định mức',
      received_at: '2026-12-04',
      product_code: '49013-029',
      specification: 'EE4716',
      status: 'Đang kiểm tra',
      attachment_url: 'https://pub-demo.r2.dev/slips/yc-01.jpg',
    },
  ]);

  assert.equal(created[0].attachment_url, 'https://pub-demo.r2.dev/slips/yc-01.jpg');

  const updated = await stWorkService.updateStChangeRequestAttachment(
    'cr-att-1',
    'https://pub-demo.r2.dev/slips/yc-01-updated.webp'
  );
  assert.equal(
    updated.attachment_url,
    'https://pub-demo.r2.dev/slips/yc-01-updated.webp'
  );
  assert.equal(capturedBodies.length, 2);

  await assert.rejects(() =>
    stWorkService.updateStChangeRequestAttachment(
      'cr-att-1',
      'data:image/png;base64,AAA'
    )
  );
});

test('extractUniqueLineAndCustomerNames normalizes, trims, and deduplicates values', () => {
  const { lineNames, customerShortNames } =
    stWorkService.extractUniqueLineAndCustomerNames([
      { line_name: '  S  ', customer_short_name: ' POWERNET ' },
      { line_name: 's', customer_short_name: 'powernet' },
      { line_name: 'ROTOR', customer_short_name: '  ' },
      { line_name: '', customer_short_name: 'CANON' },
      { line_name: null, customer_short_name: 'canon ' },
    ]);

  assert.deepEqual(lineNames, ['S', 'ROTOR']);
  assert.deepEqual(customerShortNames, ['POWERNET', 'CANON']);
});

test('createStProduct upserts st_lines and st_customers before inserting st_products', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    path: string;
    method: string;
    prefer?: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const headers = (options.headers || {}) as Record<string, string>;
    const body =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({
      path,
      method: options.method || 'GET',
      prefer: headers.Prefer,
      body,
    });

    if (path.startsWith('st_lines?on_conflict=name')) {
      return [{ id: 'line-1', name: 'NEW_LINE', sort_order: 0, created_at: '2026-12-04T00:00:00Z' }] as unknown as T;
    }
    if (path.startsWith('st_customers?on_conflict=short_name')) {
      return [{ id: 'cust-1', short_name: 'NEW_CUST', full_name: 'NEW_CUST', created_at: '2026-12-04T00:00:00Z' }] as unknown as T;
    }
    if (path === 'st_products?select=*') {
      return [{
        id: 'prod-1',
        line_name: 'NEW_LINE',
        customer_short_name: 'NEW_CUST',
        product_name: 'Motor Coil',
        product_code: 'MC-001',
        specification: 'SPEC-1',
        image_url: null,
        created_at: '2026-12-04T00:00:00Z',
        updated_at: '2026-12-04T00:00:00Z',
      }] as unknown as T;
    }
    if (path.startsWith('st_new_product_status?product_id=')) {
      return [] as unknown as T;
    }
    if (path === 'st_new_product_status?select=*') {
      return [{ id: 'status-1', product_id: 'prod-1' }] as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const result = await stWorkService.createStProduct({
    line_name: ' NEW_LINE ',
    customer_short_name: ' NEW_CUST ',
    product_name: 'Motor Coil',
    product_code: 'MC-001',
    specification: 'SPEC-1',
  });

  assert.equal(calls[0].path, 'st_lines?on_conflict=name&select=*');
  assert.equal(calls[0].prefer, 'resolution=ignore-duplicates,return=representation');
  assert.deepEqual(calls[0].body, [{ name: 'NEW_LINE', sort_order: 0 }]);

  assert.equal(calls[1].path, 'st_customers?on_conflict=short_name&select=*');
  assert.equal(calls[1].prefer, 'resolution=ignore-duplicates,return=representation');
  assert.deepEqual(calls[1].body, [
    { short_name: 'NEW_CUST', full_name: 'NEW_CUST' },
  ]);

  assert.equal(calls[2].path, 'st_products?select=*');
  assert.equal(result.syncedLines.length, 1);
  assert.equal(result.syncedLines[0].name, 'NEW_LINE');
  assert.equal(result.syncedCustomers.length, 1);
  assert.equal(result.syncedCustomers[0].short_name, 'NEW_CUST');
});

test('batchImportStProducts syncs lines & customers first, inserts in skip mode, and upserts on product_code preserving UUID in overwrite mode', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    path: string;
    method: string;
    prefer?: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const headers = (options.headers || {}) as Record<string, string>;
    const body =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({
      path,
      method: (options.method || 'GET').toUpperCase(),
      prefer: headers.Prefer,
      body,
    });

    if (path.startsWith('st_lines?on_conflict=name')) {
      return [
        { id: 'l-1', name: 'LINE_A', sort_order: 0, created_at: '2026-12-04T00:00:00Z' },
        { id: 'l-2', name: 'LINE_B', sort_order: 0, created_at: '2026-12-04T00:00:00Z' },
      ] as unknown as T;
    }
    if (path.startsWith('st_customers?on_conflict=short_name')) {
      return [
        { id: 'c-1', short_name: 'CUST_X', full_name: 'CUST_X', created_at: '2026-12-04T00:00:00Z' },
        { id: 'c-2', short_name: 'CUST_Y', full_name: 'CUST_Y', created_at: '2026-12-04T00:00:00Z' },
      ] as unknown as T;
    }
    if (path === 'st_products?select=*') {
      const arr = Array.isArray(body) ? body : [];
      return arr.map((row, idx) => ({
        id: `p-skip-${idx + 1}`,
        ...row,
        image_url: null,
        created_at: '2026-12-06T00:00:00Z',
      })) as unknown as T;
    }
    if (path === 'st_products?on_conflict=product_code&select=*') {
      const arr = Array.isArray(body) ? body : [];
      return arr.map((row) => {
        if (row.product_code === 'P-2') {
          return {
            id: 'p-existing',
            ...row,
            image_url: 'https://cdn.example.com/p2.png',
          };
        }
        return {
          id: 'p-new-1',
          ...row,
          image_url: null,
        };
      }) as unknown as T;
    }
    if (path.startsWith('st_new_product_status?product_id=in.')) {
      return [
        {
          id: 'st-existing-p2',
          product_id: 'p-existing',
          has_process: false,
          has_unit_price: false,
          notes: '[ST_STEPS_JSON:{"sw":true,"swd":"2026-10-10"}]',
        },
      ] as unknown as T;
    }
    if (path.startsWith('st_new_product_status')) {
      const arr = Array.isArray(body) ? body : [body];
      return arr.map((item, idx) => ({
        id: item.id || `st-saved-${idx + 1}`,
        ...item,
        updated_at: '2026-12-06T00:00:00Z',
      })) as unknown as T;
    }
    if (path.startsWith('st_verification?product_id=in.')) {
      return [] as unknown as T;
    }
    if (path.startsWith('st_verification?on_conflict=product_id')) {
      const arr = Array.isArray(body) ? body : [];
      return arr.map((item, idx) => ({
        id: `ver-init-${idx + 1}`,
        ...item,
        created_at: '2026-12-06T00:00:00Z',
      })) as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  // 1. Overwrite mode:
  // - P-1 (new) has registration_date=null & process_erp_date='2026-12-02' -> syncs created_at + completed ST progress
  // - P-2 (existing) has blank line_name/customer_short_name/specification & blank registration_date/process_erp_date
  //   -> preserves existing Line/Customer/Spec & existing_created_at while updating unit_price + price_applied_at
  const overwriteRes = await stWorkService.batchImportStProducts({
    duplicateMode: 'overwrite',
    rowsToInsert: [
      {
        line_name: ' LINE_A ',
        customer_short_name: ' CUST_X ',
        product_code: ' p-1 ',
        product_name: 'Prod 1',
        specification: 'Spec 1',
        registration_date: null,
        process_erp_date: '2026-12-02',
        unit_price: 15500.5,
        price_applied_at: '2026-12-05',
        notes: '',
      },
    ],
    rowsToUpdate: [
      {
        existing_id: 'p-existing',
        existing_product_code: 'P-2',
        existing_line_name: 'LINE_B',
        existing_customer_short_name: 'CUST_Y',
        existing_specification: 'Spec Old',
        existing_image_url: 'https://cdn.example.com/p2.png',
        existing_created_at: '2026-11-01T00:00:00Z',
        line_name: '',
        customer_short_name: '',
        product_code: ' p-2 ',
        product_name: 'Prod 2 Updated',
        specification: '',
        registration_date: null,
        process_erp_date: null,
        unit_price: 22000,
        price_applied_at: '2026-12-06',
        notes: '',
      },
    ],
  });

  assert.equal(calls[0].path, 'st_lines?on_conflict=name&select=*');
  assert.deepEqual(calls[0].body, [
    { name: 'LINE_A', sort_order: 0 },
    { name: 'LINE_B', sort_order: 0 },
  ]);

  assert.equal(calls[1].path, 'st_customers?on_conflict=short_name&select=*');
  assert.deepEqual(calls[1].body, [
    { short_name: 'CUST_X', full_name: 'CUST_X' },
    { short_name: 'CUST_Y', full_name: 'CUST_Y' },
  ]);

  assert.equal(calls[2].path, 'st_products?on_conflict=product_code&select=*');
  assert.equal(calls[2].prefer, 'resolution=merge-duplicates,return=representation');
  const upsertSent = calls[2].body as Record<string, unknown>[];
  assert.equal(upsertSent.length, 2);
  assert.equal(upsertSent[0].product_code, 'P-1');
  assert.equal(upsertSent[0].created_at, '2026-12-02T12:00:00.000Z');
  assert.equal(upsertSent[1].product_code, 'P-2');
  // Blank optional fields in Excel preserved existing DB values!
  assert.equal(upsertSent[1].line_name, 'LINE_B');
  assert.equal(upsertSent[1].customer_short_name, 'CUST_Y');
  assert.equal(upsertSent[1].specification, 'Spec Old');
  // Both date columns empty -> preserved existing_created_at
  assert.equal(upsertSent[1].created_at, '2026-11-01T00:00:00Z');
  assert.equal('id' in upsertSent[0], false);
  assert.equal('id' in upsertSent[1], false);

  assert.equal(overwriteRes.insertedCount, 1);
  assert.equal(overwriteRes.updatedCount, 1);
  assert.equal(overwriteRes.syncedStatusCount, 2);
  assert.equal(overwriteRes.createdVerificationCount, 2);
  assert.equal(overwriteRes.updatedProducts[0].id, 'p-existing');
  assert.equal(overwriteRes.updatedProducts[0].image_url, 'https://cdn.example.com/p2.png');

  // Verify st_new_product_status updated existing P-2 (keeping existing stage WIN) & inserted P-1
  const statusUpdateCall = calls.find(
    (c) => c.path === 'st_new_product_status?on_conflict=id&select=*'
  );
  assert.ok(statusUpdateCall);
  const updStatusBody = statusUpdateCall.body as Record<string, unknown>[];
  assert.equal(updStatusBody[0].id, 'st-existing-p2');
  assert.equal(updStatusBody[0].unit_price, 22000);
  assert.equal(updStatusBody[0].has_unit_price, true);
  assert.equal(updStatusBody[0].price_applied_at, '2026-12-06');

  const statusInsertCall = calls.find(
    (c) => c.path === 'st_new_product_status?select=*' && c.method === 'POST'
  );
  assert.ok(statusInsertCall);
  const insStatusBody = statusInsertCall.body as Record<string, unknown>[];
  assert.equal(insStatusBody[0].product_id, 'p-new-1');
  assert.equal(insStatusBody[0].has_process, true);
  assert.equal(insStatusBody[0].process_created_at, '2026-12-02');
  assert.equal(insStatusBody[0].unit_price, 15500.5);
  assert.equal(insStatusBody[0].has_unit_price, true);
  assert.equal(insStatusBody[0].price_applied_at, '2026-12-05');

  // Completed items triggered Chưa kiểm tra verification auto-init
  const verCall = calls.find((c) => c.path.startsWith('st_verification?on_conflict=product_id'));
  assert.ok(verCall);
  assert.equal((verCall.body as Record<string, unknown>[]).length, 2);

  // 2. Skip mode: splits 250 new rows into batches of 200 + 50 via POST st_products?select=*
  calls.length = 0;
  const manyNewRows = Array.from({ length: 250 }, (_, i) => ({
    line_name: 'LINE_A',
    customer_short_name: 'CUST_X',
    product_code: `  batch-${i + 1} `,
    product_name: `Product ${i + 1}`,
    specification: 'SPEC',
    notes: '',
  }));

  const skipRes = await stWorkService.batchImportStProducts({
    duplicateMode: 'skip',
    rowsToInsert: manyNewRows,
    rowsToUpdate: [],
  });

  const productInsertCalls = calls.filter((c) => c.path === 'st_products?select=*');
  assert.equal(productInsertCalls.length, 2);
  assert.equal((productInsertCalls[0].body as unknown[]).length, 200);
  assert.equal((productInsertCalls[1].body as unknown[]).length, 50);
  assert.equal(
    (productInsertCalls[0].body as Record<string, unknown>[])[0].product_code,
    'BATCH-1'
  );
  assert.equal(skipRes.insertedCount, 250);
  assert.equal(skipRes.updatedCount, 0);
});

test('batchCreateAndUpsertFromPaste inserts missing products and batch-upserts A1 statuses with chosen date target', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{ path: string; method: string; body: unknown }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const parsed =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({
      path,
      method: (options.method || 'GET').toUpperCase(),
      body: parsed,
    });

    if (path === 'st_lines?on_conflict=name&select=*') {
      return [{ id: 'l-1', name: 'M', sort_order: 0 }] as unknown as T;
    }
    if (path === 'st_customers?on_conflict=short_name&select=*') {
      return [{ id: 'c-1', short_name: 'DONGYANG', full_name: 'DONGYANG' }] as unknown as T;
    }
    if (path === 'st_products?select=*') {
      return [
        {
          id: 'p-new-99',
          line_name: 'M',
          customer_short_name: 'DONGYANG',
          product_code: 'NEW-99',
          product_name: 'New Pasted Prod',
          specification: 'Spec 99',
          image_url: null,
          created_at: '2026-12-04T00:00:00Z',
        },
      ] as unknown as T;
    }
    if (path.startsWith('st_new_product_status?product_id=in.')) {
      return [] as unknown as T;
    }
    if (path.startsWith('st_new_product_status')) {
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr.map((item, idx) => ({
        id: item.id || `st-new-${idx + 1}`,
        ...item,
        updated_at: '2026-12-04T00:00:00Z',
      })) as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const res = await stWorkService.batchCreateAndUpsertFromPaste({
    dateTargetField: 'process_erp_date',
    rows: [
      {
        productCode: 'EX-1',
        productName: 'Existing Prod',
        specification: 'Spec 1',
        lineName: 'S',
        customerShortName: 'POWERNET',
        existingProductId: 'p-existing-1',
        existingStatus: {
          id: 'st-existing-1',
          product_id: 'p-existing-1',
          has_process_erp: false,
          process_erp_date: null,
          has_stage_win: true,
          stage_win_date: '2026-11-10',
          has_stage_cut: false,
          stage_cut_date: null,
          has_stage_sol: false,
          stage_sol_date: null,
          has_stage_ass: false,
          stage_ass_date: null,
          has_stage_imp: false,
          stage_imp_date: null,
          has_stage_sol2: false,
          stage_sol2_date: null,
          has_stage_fin: false,
          stage_fin_date: null,
          has_signing: false,
          signing_date: null,
          has_st: false,
          st_date: null,
          notes: 'Existing note',
          updated_at: '2026-11-10T00:00:00Z',
        },
        isoDate: '2026-12-04',
      },
      {
        productCode: 'NEW-99',
        productName: 'New Pasted Prod',
        specification: 'Spec 99',
        lineName: 'M',
        customerShortName: 'DONGYANG',
        existingProductId: null,
        existingStatus: null,
        isoDate: '2026-12-03',
      },
    ],
  });

  assert.equal(res.createdProductsCount, 1);
  assert.equal(res.updatedStatusesCount, 2);
  assert.equal(res.syncedLines.length, 1);
  assert.equal(res.syncedCustomers.length, 1);

  const productInsertCall = calls.find((c) => c.path === 'st_products?select=*');
  assert.ok(productInsertCall);
  assert.equal((productInsertCall.body as unknown[]).length, 1);

  const statusUpdateCall = calls.find(
    (c) => c.path === 'st_new_product_status?on_conflict=id&select=*'
  );
  assert.ok(statusUpdateCall);
  const updateBody = statusUpdateCall.body as Record<string, unknown>[];
  assert.equal(updateBody[0].id, 'st-existing-1');
  assert.equal(updateBody[0].has_process, true);
  assert.equal(updateBody[0].process_created_at, '2026-12-04');

  const statusInsertCall = calls.find(
    (c) => c.path === 'st_new_product_status?select=*'
  );
  assert.ok(statusInsertCall);
  const insertBody = statusInsertCall.body as Record<string, unknown>[];
  assert.equal(insertBody[0].product_id, 'p-new-99');
  assert.equal(insertBody[0].has_process, true);
  assert.equal(insertBody[0].process_created_at, '2026-12-03');
});

test('createStProduct and updateStProduct allow blank line_name and customer_short_name without upserting st_lines/st_customers', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{ path: string; method: string; body: unknown }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const parsed =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({
      path,
      method: (options.method || 'GET').toUpperCase(),
      body: parsed,
    });

    if (path === 'st_products?select=*') {
      return [
        {
          id: 'p-blank-1',
          line_name: '',
          customer_short_name: '',
          product_code: 'BLK-01',
          product_name: 'Blank Line Cust Prod',
          specification: '',
          image_url: null,
          created_at: '2026-12-05T00:00:00Z',
          updated_at: '2026-12-05T00:00:00Z',
        },
      ] as unknown as T;
    }
    if (path.startsWith('st_new_product_status?product_id=')) {
      return [] as unknown as T;
    }
    if (path === 'st_new_product_status?select=*') {
      return [{ id: 'st-blank-1', product_id: 'p-blank-1' }] as unknown as T;
    }
    if (path === 'st_products?id=eq.p-blank-1&select=*') {
      return [
        {
          id: 'p-blank-1',
          line_name: '',
          customer_short_name: '',
          product_code: 'BLK-01',
          product_name: 'Updated Name',
          specification: 'Updated Spec',
          image_url: null,
          created_at: '2026-12-05T00:00:00Z',
          updated_at: '2026-12-05T01:00:00Z',
        },
      ] as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.createStProduct({
    line_name: '',
    customer_short_name: '',
    product_code: 'BLK-01',
    product_name: 'Blank Line Cust Prod',
    specification: '',
  });
  assert.equal(created.product.line_name, '');
  assert.equal(created.product.customer_short_name, '');
  assert.equal(created.syncedLines.length, 0);
  assert.equal(created.syncedCustomers.length, 0);
  assert.equal(
    calls.some((c) => c.path.startsWith('st_lines') || c.path.startsWith('st_customers')),
    false
  );

  const updated = await stWorkService.updateStProduct('p-blank-1', {
    line_name: '',
    customer_short_name: '',
    product_code: 'BLK-01',
    product_name: 'Updated Name',
    specification: 'Updated Spec',
  });
  assert.equal(updated.product_name, 'Updated Name');
  assert.equal(updated.specification, 'Updated Spec');
  assert.equal(updated.line_name, '');
  assert.equal(updated.customer_short_name, '');
});

test('ensureStVerificationForProducts creates rows only for missing product_ids and never overwrites existing rows', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    path: string;
    method: string;
    prefer?: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const headers = (options.headers || {}) as Record<string, string>;
    const body =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({
      path,
      method: (options.method || 'GET').toUpperCase(),
      prefer: headers.Prefer,
      body,
    });

    if (path.startsWith('st_verification?product_id=in.')) {
      // p-existing already exists in st_verification -> must NOT be overwritten
      return [{ product_id: 'p-existing' }] as unknown as T;
    }
    if (path.startsWith('st_verification?on_conflict=product_id')) {
      const arr = Array.isArray(body) ? body : [];
      return arr.map((item, idx) => ({
        id: `ver-new-${idx + 1}`,
        ...item,
        created_at: '2026-12-04T00:00:00Z',
        st_products: {
          id: item.product_id,
          product_name: 'Prod New',
          product_code: 'PN-01',
          customer_short_name: 'LG',
        },
      })) as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.ensureStVerificationForProducts([
    'p-existing',
    'p-new-1',
    'p-new-1',
  ]);

  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[1].method, 'POST');
  assert.equal(
    calls[1].prefer,
    'resolution=ignore-duplicates,return=representation'
  );
  const posted = calls[1].body as Record<string, unknown>[];
  assert.equal(posted.length, 1);
  assert.equal(posted[0].product_id, 'p-new-1');
  assert.equal(posted[0].st_status, 'Chưa kiểm tra');
  assert.equal(posted[0].lot1_result, null);
  assert.equal(posted[0].lot2_result, null);
  assert.equal(posted[0].lot3_result, null);
  assert.equal(posted[0].lot1_note, null);
  assert.equal(posted[0].lot2_note, null);
  assert.equal(posted[0].lot3_note, null);
  assert.equal(posted[0].standard_st, null);
  assert.equal(posted[0].actual_st, null);
  assert.equal(posted[0].standard_workers, null);
  assert.equal(posted[0].actual_workers, null);
  assert.equal(posted[0].conclusion, null);

  assert.equal(created.length, 1);
  assert.equal(created[0].product_id, 'p-new-1');
  assert.equal(created[0].st_status, 'Chưa kiểm tra');
});

test('updateStVerification patches verified fields and normalizes returned row', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const captured: {
    method: string;
    path: string;
    body: Record<string, unknown> | null;
  } = {
    method: '',
    path: '',
    body: null,
  };

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    captured.method = (options.method || 'GET').toUpperCase();
    captured.path = path;
    captured.body =
      typeof options.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : null;

    return [
      {
        id: 'ver-1',
        product_id: 'prod-1',
        ...captured.body,
        created_at: '2026-12-01T00:00:00Z',
        st_products: {
          id: 'prod-1',
          product_name: 'Coil A',
          product_code: 'CA-01',
          customer_short_name: 'SAMSUNG',
        },
      },
    ] as unknown as T;
  }) as typeof originalRequest;

  const saved = await stWorkService.updateStVerification('ver-1', {
    st_status: 'Đã kiểm tra',
    lot1_result: 'Chưa đạt',
    lot2_result: 'Đạt',
    lot3_result: null,
    lot1_note: ' Điều chỉnh đồ gá ',
    lot2_note: ' Đạt yêu cầu ',
    lot3_note: null,
    standard_st: 42.5,
    actual_st: 41,
    standard_workers: 4,
    actual_workers: 4,
    conclusion: ' Cố định ST ở LOT 2 ',
  });

  assert.equal(captured.method, 'PATCH');
  assert.ok(captured.path.startsWith('st_verification?id=eq.ver-1'));
  assert.ok(captured.body);
  assert.equal(captured.body.st_status, 'Đã kiểm tra');
  assert.equal(captured.body.lot1_result, 'Chưa đạt');
  assert.equal(captured.body.lot2_result, 'Đạt');
  assert.equal(captured.body.lot3_result, null);
  assert.equal(captured.body.lot1_note, 'Điều chỉnh đồ gá');
  assert.equal(captured.body.conclusion, 'Cố định ST ở LOT 2');

  assert.equal(saved.st_status, 'Đã kiểm tra');
  assert.equal(saved.lot2_result, 'Đạt');
  assert.equal(saved.standard_st, 42.5);
  assert.equal(saved.product?.product_code, 'CA-01');
});

test('saveStVerificationForProduct creates missing row when id is empty and patches when id exists', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const body =
      typeof options.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : null;
    calls.push({ method, path, body });

    if (method === 'GET') {
      return [] as unknown as T;
    }
    if (method === 'POST') {
      return [
        {
          id: 'ver-created-1',
          ...body,
          created_at: '2026-12-04T00:00:00Z',
          st_products: {
            id: 'prod-old-1',
            product_name: 'Model Old',
            product_code: 'OLD-01',
            customer_short_name: 'PATRON',
          },
        },
      ] as unknown as T;
    }
    if (method === 'PATCH') {
      return [
        {
          id: 'ver-created-1',
          product_id: 'prod-old-1',
          ...body,
          created_at: '2026-12-04T00:00:00Z',
        },
      ] as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.saveStVerificationForProduct(
    { id: '', product_id: 'prod-old-1' },
    {
      st_status: 'Đang kiểm tra',
      lot1_result: 'Chưa đạt',
      lot2_result: null,
      lot3_result: null,
      lot1_note: 'Điều chỉnh gá',
      lot2_note: null,
      lot3_note: null,
      standard_st: 30,
      actual_st: 34,
      standard_workers: 3,
      actual_workers: 3,
      conclusion: 'Chờ LOT 2',
    }
  );

  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[1].method, 'POST');
  assert.equal(created.id, 'ver-created-1');
  assert.equal(created.st_status, 'Đang kiểm tra');

  const updated = await stWorkService.saveStVerificationForProduct(
    { id: 'ver-created-1', product_id: 'prod-old-1' },
    {
      st_status: 'Đã kiểm tra',
      lot1_result: 'Chưa đạt',
      lot2_result: 'Đạt',
      lot3_result: null,
      lot1_note: 'Điều chỉnh gá',
      lot2_note: 'Đạt ST',
      lot3_note: null,
      standard_st: 30,
      actual_st: 29.5,
      standard_workers: 3,
      actual_workers: 3,
      conclusion: 'Cố định ST ở LOT 2',
    }
  );

  assert.equal(calls.length, 3);
  assert.equal(calls[2].method, 'PATCH');
  assert.equal(updated.st_status, 'Đã kiểm tra');
  assert.equal(updated.conclusion, 'Cố định ST ở LOT 2');
});

test('fetchStCustomerQuotes and updateStCustomerQuote normalize statuses to 2 canonical values and sync quoted_at', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{ method: string; path: string; body: Record<string, unknown> | null }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const body =
      typeof options.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : null;
    calls.push({ method, path, body });

    if (method === 'GET' && path.startsWith('st_customer_quotes')) {
      return [
        {
          id: 'q-legacy-1',
          customer_short_name: 'SAMSUNG',
          product_query: 'Coil 1',
          status: 'Khách chốt đơn',
          quoted_at: '2026-12-01',
          created_at: '2026-12-01T00:00:00Z',
        },
        {
          id: 'q-legacy-2',
          customer_short_name: 'LG',
          product_query: 'Coil 2',
          status: 'Từ chối / Hủy',
          quoted_at: null,
          created_at: '2026-12-02T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'PATCH' && path.startsWith('st_customer_quotes')) {
      return [
        {
          id: 'q-legacy-1',
          ...body,
          created_at: '2026-12-01T00:00:00Z',
        },
      ] as unknown as T;
    }

    return [] as unknown as T;
  }) as typeof originalRequest;

  const list = await stWorkService.fetchStCustomerQuotes();
  assert.equal(list.length, 2);
  assert.equal(list[0].status, 'Đã báo giá');
  assert.equal(list[1].status, 'Chờ báo giá');

  const reverted = await stWorkService.updateStCustomerQuote('q-legacy-1', {
    quote_code: 'BG-0112-01',
    customer_short_name: 'SAMSUNG',
    product_query: 'Coil 1',
    received_at: '2026-12-01',
    quoted_at: null,
    status: 'Chờ báo giá',
  });
  assert.equal(reverted.status, 'Chờ báo giá');
  assert.equal(reverted.quoted_at, null);
  assert.equal(calls[1].body?.status, 'Chờ báo giá');
  assert.equal(calls[1].body?.quoted_at, null);

  const quoted = await stWorkService.updateStCustomerQuote('q-legacy-1', {
    quote_code: 'BG-0112-01',
    customer_short_name: 'SAMSUNG',
    product_query: 'Coil 1',
    received_at: '2026-12-01',
    quoted_at: null,
    status: 'Đã báo giá',
  });
  assert.equal(quoted.status, 'Đã báo giá');
  assert.ok(quoted.quoted_at && /^\d{4}-\d{2}-\d{2}$/.test(quoted.quoted_at));
});

test('batchCreateStCustomerQuotes and saveStCustomerQuoteBatch preserve distinct attachment_url per line', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    method: string;
    path: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const body =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({ method, path, body });

    if (method === 'POST' && path.startsWith('st_customer_quotes')) {
      const rows = Array.isArray(body) ? body : [body];
      return rows.map((row, index) => ({
        id: `q-created-${calls.length}-${index + 1}`,
        ...row,
        created_at: '2026-12-05T00:00:00Z',
      })) as unknown as T;
    }

    if (method === 'PATCH' && path.startsWith('st_customer_quotes')) {
      const idMatch = /id=eq\.([^&]+)/.exec(path);
      const id = idMatch ? decodeURIComponent(idMatch[1]) : 'q-updated';
      return [
        {
          id,
          ...(body as Record<string, unknown>),
          created_at: '2026-12-05T00:00:00Z',
        },
      ] as unknown as T;
    }

    return [] as unknown as T;
  }) as typeof originalRequest;

  const createdBatch = await stWorkService.batchCreateStCustomerQuotes([
    {
      quote_code: 'BG-0512-01',
      customer_short_name: 'SAMSUNG',
      product_query: 'Coil A',
      received_at: '2026-12-05',
      status: 'Chờ báo giá',
      attachment_url: 'https://r2.example.com/st-customer-quotes/coil-a.pdf',
    },
    {
      quote_code: 'BG-0512-01',
      customer_short_name: 'SAMSUNG',
      product_query: 'Coil B',
      received_at: '2026-12-05',
      status: 'Chờ báo giá',
      attachment_url: 'https://r2.example.com/st-customer-quotes/coil-b.pdf',
    },
    {
      quote_code: 'BG-0512-01',
      customer_short_name: 'SAMSUNG',
      product_query: 'Coil C',
      received_at: '2026-12-05',
      status: 'Chờ báo giá',
      attachment_url: null,
    },
  ]);

  assert.equal(createdBatch.length, 3);
  assert.equal(
    createdBatch[0].attachment_url,
    'https://r2.example.com/st-customer-quotes/coil-a.pdf'
  );
  assert.equal(
    createdBatch[1].attachment_url,
    'https://r2.example.com/st-customer-quotes/coil-b.pdf'
  );
  assert.equal(createdBatch[2].attachment_url, null);

  const batchResult = await stWorkService.saveStCustomerQuoteBatch({
    updates: [
      {
        id: 'q-1',
        input: {
          quote_code: 'BG-0512-01',
          customer_short_name: 'SAMSUNG',
          product_query: 'Coil A',
          received_at: '2026-12-05',
          status: 'Chờ báo giá',
          attachment_url: null,
        },
      },
      {
        id: 'q-2',
        input: {
          quote_code: 'BG-0512-01',
          customer_short_name: 'SAMSUNG',
          product_query: 'Coil B',
          received_at: '2026-12-05',
          status: 'Đã báo giá',
          quoted_at: '2026-12-05',
          attachment_url: 'https://r2.example.com/st-customer-quotes/coil-b.pdf',
        },
      },
    ],
    creates: [
      {
        quote_code: 'BG-0512-01',
        customer_short_name: 'SAMSUNG',
        product_query: 'Coil D',
        received_at: '2026-12-05',
        status: 'Chờ báo giá',
        attachment_url: 'https://r2.example.com/st-customer-quotes/coil-d.pdf',
      },
    ],
  });

  assert.equal(batchResult.updated.length, 2);
  assert.equal(batchResult.updated[0].attachment_url, null);
  assert.equal(
    batchResult.updated[1].attachment_url,
    'https://r2.example.com/st-customer-quotes/coil-b.pdf'
  );
  assert.equal(batchResult.created.length, 1);
  assert.equal(
    batchResult.created[0].attachment_url,
    'https://r2.example.com/st-customer-quotes/coil-d.pdf'
  );
});

test('batchCreateStCustomerQuotes and updateStCustomerQuote allow blank customer_short_name with NOT NULL fallback', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    method: string;
    path: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  let rejectFirstNullCustomer = true;
  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const body =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({ method, path, body });

    if (method === 'POST' && path.startsWith('st_customer_quotes')) {
      const rows = Array.isArray(body) ? body : [body];
      if (rejectFirstNullCustomer && rows[0]?.customer_short_name === null) {
        rejectFirstNullCustomer = false;
        throw new Error(
          'null value in column "customer_short_name" violates not-null constraint'
        );
      }
      return rows.map((row, idx) => ({
        id: `q-opt-cust-${idx + 1}`,
        ...row,
        created_at: '2026-12-05T00:00:00Z',
      })) as unknown as T;
    }

    if (method === 'PATCH' && path.startsWith('st_customer_quotes')) {
      return [
        {
          id: 'q-opt-cust-1',
          ...(body as Record<string, unknown>),
          created_at: '2026-12-05T00:00:00Z',
        },
      ] as unknown as T;
    }

    return [] as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.batchCreateStCustomerQuotes([
    {
      quote_code: 'BG-0512-99',
      customer_short_name: null,
      assignee_name: null,
      product_query: 'Cuộn cảm mới chưa rõ khách',
      received_at: '2026-12-05',
      due_date: null,
      status: 'Chờ báo giá',
    },
  ]);

  assert.equal(calls.length, 2); // 1st with null -> 2nd fallback retry with ''
  assert.equal(created.length, 1);
  assert.equal(created[0].customer_short_name, null);
  assert.equal(created[0].assignee_name, null);

  const assigned = await stWorkService.updateStCustomerQuote('q-opt-cust-1', {
    quote_code: 'BG-0512-99',
    customer_short_name: null,
    assignee_name: 'Phạm Văn ST',
    product_query: 'Cuộn cảm mới chưa rõ khách',
    received_at: '2026-12-05',
    due_date: '2026-12-08',
    status: 'Chờ báo giá',
  });
  assert.equal(assigned.customer_short_name, null);
  assert.equal(assigned.assignee_name, 'Phạm Văn ST');
  assert.equal(assigned.due_date, '2026-12-08');
});

test('change requests clear processed_at when status is Đang kiểm tra, reject 0001-01-01, default assigned_group to ST, and delete cleanly', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    method: string;
    path: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const body =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    calls.push({ method, path, body });

    if (method === 'POST' && path.startsWith('st_change_requests')) {
      const rows = Array.isArray(body) ? body : [body];
      return rows.map((row, idx) => ({
        id: `cr-clean-${idx + 1}`,
        ...row,
        created_at: '2026-12-05T00:00:00Z',
        updated_at: '2026-12-05T00:00:00Z',
      })) as unknown as T;
    }

    if (method === 'PATCH' && path.startsWith('st_change_requests')) {
      return [
        {
          id: 'cr-clean-1',
          ...(body as Record<string, unknown>),
          created_at: '2026-12-05T00:00:00Z',
        },
      ] as unknown as T;
    }

    return undefined as unknown as T;
  }) as typeof originalRequest;

  const created = await stWorkService.batchCreateStChangeRequests([
    {
      request_code: 'YC-20261205-01',
      department: 'Sản xuất',
      content: 'Kiểm tra ST mới',
      received_at: '2026-12-05',
      product_code: '49013-029',
      specification: 'EE4716',
      status: 'Đang kiểm tra',
      processed_at: '2026-12-05',
    },
  ]);

  assert.equal(created[0].assigned_group, 'ST');
  assert.equal(created[0].processed_at, null);
  assert.equal((calls[0].body as Record<string, unknown>[])[0].processed_at, null);

  const updated = await stWorkService.updateStChangeRequest('cr-clean-1', {
    request_code: 'YC-20261205-01',
    department: 'Sản xuất',
    content: 'Kiểm tra ST mới',
    received_at: '2026-12-05',
    product_code: '49013-029',
    specification: 'EE4716',
    status: 'Đã thay đổi',
    processed_at: '0001-01-01',
  });
  assert.equal(updated.processed_at, null);

  await stWorkService.deleteStChangeRequest('cr-clean-1');
  assert.equal(calls[2].method, 'DELETE');
  assert.equal(calls[2].path, 'st_change_requests?id=eq.cr-clean-1');
});

test('stWorkService exposes st_price_adjustments CRUD, SQL schema, version normalization, and date/rate calculation', async (t) => {
  assert.ok(stWorkService.ST_WORK_TABLES.includes('st_price_adjustments'));
  assert.ok(
    stWorkService.SUPABASE_ST_PRICE_ADJUSTMENTS_SQL.includes(
      'idx_st_price_adj_code_version'
    )
  );
  assert.ok(
    stWorkService.SUPABASE_ST_PRICE_ADJUSTMENTS_SQL.includes(
      'idx_st_price_adj_year_month'
    )
  );

  const originalRequest = stWorkService.overtimeSupabase.request;
  const calls: Array<{
    method: string;
    path: string;
    prefer?: string;
    body: Record<string, unknown> | null;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const headers = (options.headers || {}) as Record<string, string>;
    const body =
      typeof options.body === 'string'
        ? (JSON.parse(options.body) as Record<string, unknown>)
        : null;
    calls.push({ method, path, prefer: headers.Prefer, body });

    if (method === 'GET' && path.startsWith('st_price_adjustments')) {
      return [
        {
          id: 'pa-1',
          report_month: 5,
          report_year: 2026,
          line: 'S',
          customer: 'VINFAST',
          product_name: 'Coil A',
          product_code: '1421190-A01',
          spec: 'Ø42',
          version: 'A2',
          version_num: 2,
          change_category: 'Cải tiến ST',
          change_content: 'Tối ưu quấn dây',
          applied_date: '2026-05-14',
          old_price: 20,
          new_price: 18,
          change_rate: -11.1,
          created_at: '2026-05-14T00:00:00Z',
          updated_at: '2026-05-14T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'POST' && path.startsWith('st_price_adjustments')) {
      return [
        {
          id: 'pa-created-1',
          ...body,
          created_at: '2026-06-10T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'PATCH' && path.startsWith('st_price_adjustments')) {
      return [
        {
          id: 'pa-created-1',
          ...body,
          created_at: '2026-06-10T00:00:00Z',
        },
      ] as unknown as T;
    }

    return undefined as unknown as T;
  }) as typeof originalRequest;

  const list = await stWorkService.fetchStPriceAdjustments(2026);
  assert.equal(list.length, 1);
  assert.ok(calls[0].path.includes('report_year=eq.2026'));
  assert.ok(calls[0].path.includes('order=applied_date.desc,version_num.desc'));

  const history = await stWorkService.fetchPriceHistoryByProductCode(
    '1421190-A01'
  );
  assert.equal(history.length, 1);
  assert.ok(calls[1].path.includes('order=version_num.asc,applied_date.asc'));

  const created = await stWorkService.upsertStPriceAdjustment({
    product_code: ' 1421190-a01 ',
    line: 'S',
    customer: 'VINFAST',
    product_name: 'Coil A',
    spec: 'Ø42',
    version: 'a3',
    change_category: 'Cải tiến ST',
    change_content: 'Cải tiến đồ gá mới',
    applied_date: '2026-06-18',
    old_price: 18.004,
    new_price: 15.004,
  });

  assert.equal(calls[2].method, 'POST');
  assert.equal(
    calls[2].path,
    'st_price_adjustments?on_conflict=product_code,version&select=*'
  );
  assert.equal(
    calls[2].prefer,
    'resolution=merge-duplicates,return=representation'
  );
  assert.equal(created.product_code, '1421190-A01');
  assert.equal(created.version, 'A3');
  assert.equal(created.version_num, 3);
  assert.equal(created.report_year, 2026);
  assert.equal(created.report_month, 6);
  assert.equal(created.old_price, 18.01);
  assert.equal(created.new_price, 15.01);
  assert.equal(created.change_rate, -16.7);

  const patched = await stWorkService.upsertStPriceAdjustment({
    id: 'pa-created-1',
    product_code: '1421190-A01',
    version: 'A3',
    applied_date: '2026-07-02',
    old_price: 18,
    new_price: 20,
  });
  assert.equal(calls[3].method, 'PATCH');
  assert.equal(patched.report_month, 7);
  assert.equal(patched.change_rate, 11.1);

  await stWorkService.deleteStPriceAdjustment('pa-created-1');
  assert.equal(calls[4].method, 'DELETE');
  assert.equal(calls[4].path, 'st_price_adjustments?id=eq.pa-created-1');

  // Verify version A1 is rejected for adjustments
  await assert.rejects(
    () =>
      stWorkService.upsertStPriceAdjustment({
        product_code: '1421190-A01',
        version: 'A1',
        applied_date: '2026-01-10',
        old_price: 10,
        new_price: 10,
      }),
    /A2 trở lên/
  );
});

test('upsertStPriceAdjustments enforces Insert-Only on File 2 imports, allows A1, preserves file1_only Smart Merge, and throws Supabase errors clearly', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const requests: Array<{
    method: string;
    path: string;
    prefer?: string;
    body: unknown;
  }> = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
  });

  // 1. file2_only Insert-Only: MRBAM029480-HCM::A2 already exists on Supabase -> skipped; new A1 is inserted with ignore-duplicates & clean 19 DB columns
  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const headers = (options.headers || {}) as Record<string, string>;
    const parsedBody =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    requests.push({ method, path, prefer: headers.Prefer, body: parsedBody });

    if (method === 'GET' && path.startsWith('st_price_adjustments')) {
      return [
        {
          id: 'db-f1',
          report_month: 8,
          report_year: 2026,
          line: 'L2-HCM',
          customer: 'KYOCERA',
          product_name: 'Coil HCM',
          product_code: 'MRBAM029480-HCM',
          spec: 'Spec',
          version: 'A2',
          version_num: 2,
          change_category: 'Cải tiến ST',
          change_content: 'Nội dung gốc File 1',
          applied_date: '2026-08-25',
          old_price: 36,
          new_price: 0,
          change_rate: 0,
          registered_by: 'lan',
          confirmed_date: '2026-08-26',
          confirmed_by: 'minh',
          created_at: '2026-08-25T00:00:00Z',
          updated_at: '2026-08-25T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'POST' && path.startsWith('st_price_adjustments')) {
      return (parsedBody as Record<string, unknown>[]).map((r, i) => ({
        id: `saved-${i}`,
        ...r,
        created_at: '2026-08-25T00:00:00Z',
      })) as unknown as T;
    }

    return undefined as unknown as T;
  }) as typeof originalRequest;

  const existingDirtyA2 = {
    product_code: 'mrbam029480-hcm',
    version: 'a2',
    applied_date: '25-08-2026',
    old_price: '36' as unknown as number,
    new_price: '30' as unknown as number,
    change_category: 'Khác',
    change_content: 'Ghi đè bị chặn',
    confirmed_date: '',
    missingOldPrice: true,
    notInCatalog: false,
    isUpdate: true,
    waitingFile2: false,
    selected: true,
  } as unknown as stWorkService.UpsertStPriceAdjustmentInput;

  const freshA1 = {
    product_code: 'mrbam029480-hcm',
    version: 'a1',
    applied_date: '01-08-2026',
    old_price: 10, // must be forced to 0 for A1
    new_price: 18.004,
    change_category: 'Thay đổi định kỳ',
    change_content: 'Mốc gốc A1',
    confirmed_date: '',
    missingOldPrice: false,
    selected: true,
  } as unknown as stWorkService.UpsertStPriceAdjustmentInput;

  const savedFile2 = await stWorkService.upsertStPriceAdjustments(
    [existingDirtyA2, freshA1],
    { importMode: 'file2_only' }
  );

  assert.equal(savedFile2.length, 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].method, 'GET');
  assert.equal(requests[1].method, 'POST');
  assert.equal(
    requests[1].prefer,
    'resolution=ignore-duplicates,return=representation'
  );
  const sentRows = requests[1].body as Array<Record<string, unknown>>;
  assert.equal(sentRows.length, 1);
  assert.equal(sentRows[0].product_code, 'MRBAM029480-HCM');
  assert.equal(sentRows[0].version, 'A1');
  assert.equal(sentRows[0].version_num, 1);
  assert.equal(sentRows[0].old_price, 0);
  assert.equal(sentRows[0].new_price, 18.01);
  assert.equal(sentRows[0].change_rate, 0);
  assert.equal(sentRows[0].applied_date, '2026-08-01');
  assert.equal('missingOldPrice' in sentRows[0], false);
  assert.equal('selected' in sentRows[0], false);

  // If all rows in file2_only already exist in DB, POST must not be called at all
  requests.length = 0;
  const savedNone = await stWorkService.upsertStPriceAdjustments(
    [existingDirtyA2],
    { importMode: 'file2_only' }
  );
  assert.equal(savedNone.length, 0);
  assert.equal(requests.length, 1); // GET check only, 0 POST calls

  // 2. Smart Merge for file1_only preserves existing File 2 prices (new_price=28) when File 1 payload has new_price=0
  requests.length = 0;
  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const headers = (options.headers || {}) as Record<string, string>;
    const parsedBody =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    requests.push({ method, path, prefer: headers.Prefer, body: parsedBody });
    if (method === 'GET' && path.startsWith('st_price_adjustments')) {
      return [
        {
          id: 'db-f2',
          report_month: 8,
          report_year: 2026,
          line: 'L2-HCM',
          customer: 'KYOCERA',
          product_name: 'Coil HCM',
          product_code: 'MRBAM029480-HCM',
          spec: 'Spec',
          version: 'A2',
          version_num: 2,
          change_category: 'Thay đổi định kỳ',
          change_content: '',
          applied_date: '2026-08-25',
          old_price: 36,
          new_price: 28,
          change_rate: -22.2,
          registered_by: null,
          confirmed_date: null,
          confirmed_by: null,
          created_at: '2026-08-25T00:00:00Z',
          updated_at: '2026-08-25T00:00:00Z',
        },
      ] as unknown as T;
    }
    if (method === 'POST' && path.startsWith('st_price_adjustments')) {
      return (parsedBody as Record<string, unknown>[]).map((r, i) => ({
        id: `saved-${i}`,
        ...r,
        created_at: '2026-08-25T00:00:00Z',
      })) as unknown as T;
    }
    return undefined as unknown as T;
  }) as typeof originalRequest;

  const file1OnlyRow = {
    product_code: 'mrbam029480-hcm',
    version: 'a2',
    applied_date: '26-08-2026',
    old_price: 36,
    new_price: 0,
    change_category: 'Cải tiến ST',
    change_content: 'Cập nhật từ File 1',
    registered_by: 'hoa',
  } as stWorkService.UpsertStPriceAdjustmentInput;

  const savedFile1Merge = await stWorkService.upsertStPriceAdjustments(
    [file1OnlyRow],
    { importMode: 'file1_only' }
  );
  assert.equal(savedFile1Merge.length, 1);
  assert.equal(requests[1].method, 'POST');
  assert.equal(
    requests[1].prefer,
    'resolution=merge-duplicates,return=representation'
  );
  const mergedSent = (requests[1].body as Array<Record<string, unknown>>)[0];
  assert.equal(mergedSent.old_price, 36);
  assert.equal(mergedSent.new_price, 28);
  assert.equal(mergedSent.change_category, 'Cải tiến ST');
  assert.equal(mergedSent.registered_by, 'hoa');

  // 3. Network / Supabase errors must NOT be swallowed silently into localStorage
  stWorkService.overtimeSupabase.request = (async (): Promise<never> => {
    throw new Error('Failed to fetch: connection refused');
  }) as typeof originalRequest;

  await assert.rejects(
    () =>
      stWorkService.upsertStPriceAdjustments([
        {
          product_code: 'MRBAM029480-HCM',
          version: 'A2',
          applied_date: '2026-08-25',
          old_price: 36,
          new_price: 30,
        },
      ]),
    /Failed to fetch: connection refused/
  );
});

test('stWorkService SWR cache, selective column queries (no select=*), in-flight dedup, and mutation invalidation work cleanly', async (t) => {
  stWorkService.invalidateStWorkCache('all');
  const originalRequest = stWorkService.overtimeSupabase.request;
  const getPaths: string[] = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
    stWorkService.invalidateStWorkCache('all');
  });

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const parsedBody =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;
    if (method === 'GET') {
      getPaths.push(path);
      // Small async yield so Promise.all tests concurrent in-flight dedup
      await new Promise((r) => setTimeout(r, 5));
    }

    if (method === 'GET' && path.startsWith('st_products')) {
      return [
        {
          id: 'prod-swr-1',
          line_name: 'S',
          customer_short_name: 'KYOCERA',
          product_name: 'Motor Coil SWR',
          product_code: 'SWR-001',
          specification: 'SPEC-SWR',
          created_at: '2026-01-10T00:00:00Z',
          updated_at: '2026-01-10T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'GET' && path.startsWith('st_new_product_status')) {
      return [
        {
          id: 'st-swr-1',
          product_id: 'prod-swr-1',
          unit_price: 42.5,
          price_applied_at: '2026-01-15',
          price_created_at: '2026-01-12',
          updated_at: '2026-01-15T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'GET' && path.startsWith('st_price_adjustments')) {
      const baseRows = [
        {
          id: 'pa-2026-1',
          report_month: 8,
          report_year: 2026,
          line: 'S',
          customer: 'KYOCERA',
          product_name: 'Motor Coil SWR',
          product_code: 'SWR-001',
          spec: 'SPEC-SWR',
          version: 'A2',
          version_num: 2,
          change_category: 'Cải tiến ST',
          change_content: 'SWR Optimization',
          applied_date: '2026-08-20',
          old_price: 42.5,
          new_price: 38,
          change_rate: -11.8,
          registered_by: 'admin',
          confirmed_date: null,
          confirmed_by: null,
          created_at: '2026-08-20T00:00:00Z',
          updated_at: '2026-08-20T00:00:00Z',
        },
        {
          id: 'pa-2025-1',
          report_month: 11,
          report_year: 2025,
          line: 'S',
          customer: 'KYOCERA',
          product_name: 'Motor Coil SWR',
          product_code: 'SWR-001',
          spec: 'SPEC-SWR',
          version: 'A2',
          version_num: 2,
          change_category: 'Thay đổi định kỳ',
          change_content: 'Old year row',
          applied_date: '2025-11-10',
          old_price: 50,
          new_price: 42.5,
          change_rate: -17.6,
          registered_by: 'admin',
          confirmed_date: null,
          confirmed_by: null,
          created_at: '2025-11-10T00:00:00Z',
          updated_at: '2025-11-10T00:00:00Z',
        },
      ];
      return (
        path.includes('report_year=eq.2026')
          ? baseRows.filter((r) => r.report_year === 2026)
          : baseRows
      ) as unknown as T;
    }

    if (method === 'PATCH' && path.startsWith('st_products')) {
      return [
        {
          id: 'prod-swr-1',
          ...(parsedBody as Record<string, unknown>),
          created_at: '2026-01-10T00:00:00Z',
        },
      ] as unknown as T;
    }

    if (method === 'POST' && path.startsWith('st_price_adjustments')) {
      const arr = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
      return arr.map((r, idx) => ({
        id: `pa-saved-${idx}`,
        ...r,
        created_at: '2026-09-01T00:00:00Z',
      })) as unknown as T;
    }

    return undefined as unknown as T;
  }) as typeof originalRequest;

  // 1. Concurrent calls dedup + selective columns (no select=*)
  const [prodsA, prodsB, statuses, adjs2026A, adjs2026B] = await Promise.all([
    stWorkService.fetchStProducts({ selectMode: 'summary' }),
    stWorkService.fetchStProducts({ selectMode: 'summary' }),
    stWorkService.fetchStNewProductStatuses({ selectMode: 'price_summary' }),
    stWorkService.fetchStPriceAdjustments(2026),
    stWorkService.fetchStPriceAdjustments(2026),
  ]);

  assert.equal(prodsA.length, 1);
  assert.equal(prodsB.length, 1);
  assert.equal(statuses.length, 1);
  assert.equal(statuses[0].unit_price, 42.5);
  assert.equal(adjs2026A.length, 1);
  assert.equal(adjs2026B.length, 1);

  // Deduplication: only 3 GET requests total instead of 5
  assert.equal(getPaths.length, 3);
  for (const p of getPaths) {
    assert.equal(p.includes('select=*'), false);
  }
  const adjPath = getPaths.find((p) => p.startsWith('st_price_adjustments'));
  assert.ok(adjPath?.includes('report_year=eq.2026'));

  // 2. Synchronous SWR cache hydration
  assert.equal(stWorkService.getCachedStProducts('summary')?.length, 1);
  assert.equal(
    stWorkService.getCachedStNewProductStatuses('price_summary')?.length,
    1
  );
  assert.equal(stWorkService.getCachedStPriceAdjustments(2026)?.length, 1);

  // 3. Mutation invalidates relevant cache scope cleanly
  await stWorkService.upsertStPriceAdjustment({
    product_code: 'SWR-001',
    version: 'A3',
    applied_date: '2026-09-01',
    old_price: 38,
    new_price: 35,
  });
  assert.equal(stWorkService.getCachedStPriceAdjustments(2026), null);
  assert.equal(stWorkService.getCachedStProducts('summary')?.length, 1);

  await stWorkService.updateStProduct('prod-swr-1', {
    line_name: 'S',
    customer_short_name: 'KYOCERA',
    product_code: 'SWR-001',
    product_name: 'Motor Coil SWR Updated',
    specification: 'SPEC-SWR',
  });
  assert.equal(stWorkService.getCachedStProducts('summary'), null);

  // 4. Fetching ALL years allows synchronous slicing for single year
  await stWorkService.fetchStPriceAdjustments();
  assert.equal(stWorkService.getCachedStPriceAdjustments(null)?.length, 2);
  assert.equal(stWorkService.getCachedStPriceAdjustments(2025)?.length, 1);
  assert.equal(stWorkService.getCachedStPriceAdjustments(2026)?.length, 1);

  await stWorkService.deleteStPriceAdjustment('pa-2026-1');
  assert.equal(stWorkService.getCachedStPriceAdjustments(null), null);
  assert.equal(stWorkService.getCachedStPriceAdjustments(2026), null);
});

test('ALL 7 ST tables use selective columns (zero select=*), support DB year filter, and invalidate scoped caches on mutation', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const getPaths: string[] = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
    stWorkService.invalidateStWorkCache('all');
  });

  stWorkService.invalidateStWorkCache('all');

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> => {
    const method = (options.method || 'GET').toUpperCase();
    const parsedBody =
      typeof options.body === 'string' ? JSON.parse(options.body) : null;

    if (method === 'GET') {
      getPaths.push(path);
      if (path.startsWith('st_lines')) {
        return [{ id: 'l-1', name: 'S', description: null, sort_order: 1 }] as unknown as T;
      }
      if (path.startsWith('st_customers')) {
        return [{ id: 'c-1', short_name: 'KYOCERA', full_name: null, notes: null }] as unknown as T;
      }
      if (path.startsWith('st_change_requests')) {
        return [
          {
            id: 'cr-1',
            request_code: 'YC-20261201-01',
            department: 'Sản xuất',
            assigned_group: 'ST',
            process_stage: 'ASS',
            content: 'Test CR',
            received_at: '2026-12-01',
            product_code: 'SWR-001',
            specification: 'SPEC',
            status: 'Đang kiểm tra',
            processed_at: null,
            applied_version: null,
            notes: null,
            attachment_url: null,
            created_at: '2026-12-01T00:00:00Z',
          },
        ] as unknown as T;
      }
      if (path.startsWith('st_customer_quotes')) {
        return [
          {
            id: 'cq-1',
            quote_code: 'BG-20261201-01',
            customer_short_name: 'KYOCERA',
            source_department: 'Kinh doanh',
            assignee_name: 'An',
            attachment_url: null,
            product_query: 'Q-01',
            spec_info: 'SPEC-Q',
            received_at: '2026-12-01',
            due_date: '2026-12-03',
            quoted_at: null,
            status: 'Chờ báo giá',
            notes: null,
            created_at: '2026-12-01T00:00:00Z',
          },
        ] as unknown as T;
      }
      if (path.startsWith('st_verification')) {
        return [
          {
            id: 'ver-1',
            product_id: 'prod-1',
            st_status: 'Chưa kiểm tra',
            lot1_result: null,
            lot2_result: null,
            lot3_result: null,
            lot1_note: null,
            lot2_note: null,
            lot3_note: null,
            standard_st: null,
            actual_st: null,
            standard_workers: null,
            actual_workers: null,
            conclusion: null,
            created_at: '2026-12-01T00:00:00Z',
          },
        ] as unknown as T;
      }
      return [] as unknown as T;
    }

    if (method === 'POST' && path.startsWith('st_lines')) {
      return [{ id: 'l-new', ...(parsedBody as Record<string, unknown>) }] as unknown as T;
    }
    if (method === 'POST' && path.startsWith('st_change_requests')) {
      return [
        {
          id: 'cr-new',
          ...(parsedBody as Record<string, unknown>),
          created_at: '2026-12-02T00:00:00Z',
        },
      ] as unknown as T;
    }
    if (method === 'PATCH' && path.startsWith('st_customer_quotes')) {
      return [
        {
          id: 'cq-1',
          quote_code: 'BG-20261201-01',
          customer_short_name: 'KYOCERA',
          product_query: 'Q-01',
          status: 'Đã báo giá',
          quoted_at: '2026-12-02',
          ...(parsedBody as Record<string, unknown>),
          created_at: '2026-12-01T00:00:00Z',
        },
      ] as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const [lines, customers, crs2026, quotes2026, verifs] = await Promise.all([
    stWorkService.fetchStLines(),
    stWorkService.fetchStCustomers(),
    stWorkService.fetchStChangeRequests(2026),
    stWorkService.fetchStCustomerQuotes(2026),
    stWorkService.fetchStVerifications(),
  ]);

  assert.equal(lines.length, 1);
  assert.equal(customers.length, 1);
  assert.equal(crs2026.length, 1);
  assert.equal(quotes2026.length, 1);
  assert.equal(verifs.length, 1);

  for (const p of getPaths) {
    assert.equal(p.includes('select=*'), false, `Unexpected select=* in ${p}`);
  }
  const crPath = getPaths.find((p) => p.startsWith('st_change_requests'));
  const cqPath = getPaths.find((p) => p.startsWith('st_customer_quotes'));
  assert.ok(crPath?.includes('received_at=gte.2026-01-01'));
  assert.ok(crPath?.includes('received_at=lte.2026-12-31'));
  assert.ok(cqPath?.includes('2026-01-01'));

  assert.equal(stWorkService.getCachedStLines()?.length, 1);
  assert.equal(stWorkService.getCachedStCustomers()?.length, 1);
  assert.equal(stWorkService.getCachedStChangeRequests(2026)?.length, 1);
  assert.equal(stWorkService.getCachedStCustomerQuotes(2026)?.length, 1);
  assert.equal(stWorkService.getCachedStVerifications()?.length, 1);

  // Scoped invalidation on createStLine keeps customers & quotes cached
  await stWorkService.createStLine({ name: 'U1' });
  assert.equal(stWorkService.getCachedStLines(), null);
  assert.equal(stWorkService.getCachedStCustomers()?.length, 1);
  assert.equal(stWorkService.getCachedStCustomerQuotes(2026)?.length, 1);

  // Scoped invalidation on updateStCustomerQuote clears customer_quotes only
  await stWorkService.updateStCustomerQuote('cq-1', {
    product_query: 'Q-01',
    received_at: '2026-12-01',
    status: 'Đã báo giá',
  });
  assert.equal(stWorkService.getCachedStCustomerQuotes(2026), null);
  assert.equal(stWorkService.getCachedStChangeRequests(2026)?.length, 1);

  // Scoped invalidation on createStChangeRequest clears change_requests only
  await stWorkService.createStChangeRequest({
    request_code: 'YC-20261202-01',
    received_at: '2026-12-02',
    department: 'Sản xuất',
    assigned_group: 'ST',
    product_code: 'SWR-001',
    specification: 'SPEC',
    content: 'New CR',
    status: 'Đang kiểm tra',
    processed_at: null,
    applied_version: null,
    notes: null,
  });
  assert.equal(stWorkService.getCachedStChangeRequests(2026), null);
  assert.equal(stWorkService.getCachedStVerifications()?.length, 1);
});

test('HR, Settings, Overtime, and Department KPI select constants contain zero wildcards and builders generate expected queries/keys', () => {
  const selectColumnConstants = [
    hrService.COMPANIES_SELECT_COLUMNS,
    hrService.DEPARTMENTS_FULL_COLUMNS,
    hrService.DEPARTMENTS_LEGACY_COLUMNS,
    hrService.POSITIONS_SELECT_COLUMNS,
    hrService.APP_USERS_FULL_COLUMNS,
    hrService.APP_USERS_LEGACY_COLUMNS,
    hrService.EMPLOYEES_SELECT_COLUMNS,
    hrService.EMPLOYEES_LEGACY_COLUMNS,
    hrService.LEAVE_LOGS_FULL_COLUMNS,
    hrService.LEAVE_LOGS_STANDARD_COLUMNS,
    hrService.LEAVE_LOGS_MINIMAL_COLUMNS,
    hrService.OVERTIME_RECORDS_SELECT_COLUMNS,
    hrService.OVERTIME_FORMS_SELECT_COLUMNS,
    hrService.OVERTIME_FORMS_LEGACY_COLUMNS,
    hrService.OVERTIME_FORM_ITEMS_SELECT_COLUMNS,
    hrService.OVERTIME_FORM_ITEMS_LEGACY_COLUMNS,
    hrService.OVERTIME_LEAVE_CHECK_SELECT_COLUMNS,
    hrService.OVERTIME_LEAVE_CHECK_LEGACY_COLUMNS,
    hrService.OVERTIME_GLOSSARY_SELECT_COLUMNS,
    settingsService.WORK_SHIFTS_SELECT_COLUMNS,
    settingsService.COMPANY_HOLIDAYS_SELECT_COLUMNS,
    settingsService.OVERTIME_SETTINGS_SELECT_COLUMNS,
    settingsService.ATTENDANCE_SYMBOLS_SELECT_COLUMNS,
    settingsService.COMPANY_DEPARTMENTS_SELECT_COLUMNS,
    departmentKpiSupabase.DEPT_KPI_THRESHOLDS_SELECT_COLUMNS,
    departmentKpiSupabase.DEPT_KPI_ITEMS_SELECT_COLUMNS,
    departmentKpiSupabase.DEPT_KPI_RECORDS_SELECT_COLUMNS,
  ];

  for (const cols of selectColumnConstants) {
    assert.equal(typeof cols, 'string');
    assert.ok(cols.trim().length > 0);
    assert.equal(cols.includes('*'), false, `Select columns must not contain "*": ${cols}`);
  }

  assert.equal(
    hrService.getLeaveLogsCacheKey(),
    hrService.HR_CACHE_KEYS.LEAVES_ALL
  );
  assert.equal(hrService.getLeaveLogsCacheKey({ year: 2026 }), 'hr:leaves:2026');
  assert.equal(
    hrService.getLeaveLogsCacheKey({ year: 2026, month: 5 }),
    'hr:leaves:2026-05'
  );
  assert.equal(
    hrService.buildLeaveDateRangeQuery({ year: 2026, month: 2 }),
    '&start_date=gte.2026-02-01&start_date=lte.2026-02-28'
  );
  assert.equal(
    hrService.buildLeaveDateRangeQuery({ year: 2026 }),
    '&start_date=gte.2026-01-01&start_date=lte.2026-12-31'
  );

  assert.equal(
    hrService.getOvertimeFormsCacheKey(),
    hrService.OVERTIME_CACHE_KEYS.FORMS_ALL
  );
  assert.equal(
    hrService.getOvertimeFormsCacheKey({ year: 2026, month: 12 }),
    'hr:overtime:forms:2026-12'
  );
  assert.deepEqual(
    hrService.buildOvertimeDateRangeBounds({ year: 2026, month: 12 }),
    { startDate: '2026-11-16', endDate: '2027-01-15' }
  );

  assert.equal(
    departmentKpiSupabase.getDepartmentKpiRecordsCacheKey(2026, {
      periodType: 'month',
      periodValue: 12,
    }),
    'hr:dept_kpi:records:2026:month:12'
  );
  assert.equal(
    settingsService.getCompanyHolidaysCacheKey(2026),
    'hr:company_holidays:2026'
  );
});

test('HR & Overtime fetches use selective queries, hydrate appCache, dedupe concurrent fetches, and respect scoped invalidation', async (t) => {
  const originalFetch = globalThis.fetch;
  const fetchedUrls: string[] = [];

  t.after(() => {
    globalThis.fetch = originalFetch;
    invalidateCache('hr:');
  });

  invalidateCache('hr:');

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    fetchedUrls.push(url);

    let payload: unknown = [];
    if (url.includes('/rest/v1/companies?')) {
      payload = [
        {
          id: 'comp-1',
          code: 'HQ',
          name: 'Cong ty A',
          short_name: 'CTA',
          address: 'HN',
          phone: '',
          default_leave_quota: 12,
          is_initialized: true,
        },
      ];
    } else if (url.includes('/rest/v1/departments?')) {
      payload = [
        {
          id: 'dept-1',
          company_id: 'comp-1',
          name: 'ST',
          code: 'ST',
          color: '#0D9488',
          sort_order: 0,
        },
      ];
    } else if (url.includes('/rest/v1/positions?')) {
      payload = [{ id: 'pos-1', company_id: 'comp-1', name: 'Nhân viên' }];
    } else if (url.includes('/rest/v1/app_users?')) {
      payload = [
        {
          id: 'u-1',
          username: 'admin',
          full_name: 'Admin',
          role: 'admin',
          status: 'active',
        },
      ];
    } else if (url.includes('/rest/v1/employees?')) {
      payload = [
        {
          id: 'emp-1',
          company_id: 'comp-1',
          employee_code: 'NV001',
          full_name: 'Nguyen Van A',
          department: 'ST',
          position: 'Nhân viên',
          annual_leave_quota: 12,
          status: 'Đang làm việc',
        },
      ];
    } else if (url.includes('/rest/v1/leave_logs?')) {
      if (url.includes('start_date=gte.2026-12-01')) {
        payload = [
          {
            id: 'lv-12',
            employee_id: 'emp-1',
            leave_type: 'annual_leave',
            start_date: '2026-12-05',
            end_date: '2026-12-05',
            duration: 1,
            reason: 'Nghi phep',
            paper_status: 'Đã có',
          },
        ];
      } else {
        payload = [
          {
            id: 'lv-11',
            employee_id: 'emp-1',
            leave_type: 'annual_leave',
            start_date: '2026-11-10',
            end_date: '2026-11-10',
            duration: 1,
            reason: 'Nghi thang 11',
            paper_status: 'Đã có',
          },
          {
            id: 'lv-12',
            employee_id: 'emp-1',
            leave_type: 'annual_leave',
            start_date: '2026-12-05',
            end_date: '2026-12-05',
            duration: 1,
            reason: 'Nghi phep',
            paper_status: 'Đã có',
          },
        ];
      }
    } else if (url.includes('/rest/v1/overtime_forms?')) {
      payload = [
        {
          id: 'ot-form-1',
          form_code: 'TC-20261205',
          department: 'Kỹ thuật',
          overtime_date: '2026-12-05',
          total_blocks: 1,
          total_employees: 1,
          total_hours: 2,
          status: 'active',
          is_locked: false,
          created_at: '2026-12-05T08:00:00Z',
          deleted_at: null,
        },
      ];
    } else if (url.includes('/rest/v1/overtime_form_items?')) {
      payload = [
        {
          id: 'ot-item-1',
          form_id: 'ot-form-1',
          overtime_date: '2026-12-05',
          block_order: 0,
          item_order: 0,
          block_id: 'blk-1',
          employee_id: 'emp-1',
          employee_code: 'NV001',
          full_name: 'Nguyen Van A',
          reason_vi: 'Hỗ trợ SX',
          reason_kr: '생산 지원',
          start_time: '17:00',
          end_time: '19:00',
          deleted_at: null,
        },
      ];
    }

    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof globalThis.fetch;

  const bootstrap = await hrService.loadOrSeedSupabaseData(true, { force: true });
  assert.equal(bootstrap.connected, true);
  assert.equal(bootstrap.employees.length, 1);
  assert.equal(bootstrap.records.length, 2);

  // Verify appCache hydrated across all HR tables and synchronous slicing works
  assert.equal(hrService.getCachedCompanies()?.length, 1);
  assert.equal(hrService.getCachedDepartments()?.length, 1);
  assert.equal(hrService.getCachedPositions()?.length, 1);
  assert.equal(hrService.getCachedAccounts()?.length, 1);
  assert.equal(hrService.getCachedEmployees()?.length, 1);
  assert.equal(hrService.getCachedLeaveLogs()?.length, 2);
  assert.equal(hrService.getCachedLeaveLogs({ year: 2026, month: 11 })?.length, 1);

  // Concurrent deduplicated month leave fetch
  const prevGen = getCacheGeneration('hr:leaves:2026-12');
  const leaveFetchCountBefore = fetchedUrls.filter((u) =>
    u.includes('/rest/v1/leave_logs?')
  ).length;
  const [decA, decB] = await Promise.all([
    hrService.fetchLeaveLogsFromSupabase(bootstrap.employees, {
      year: 2026,
      month: 12,
    }),
    hrService.fetchLeaveLogsFromSupabase(bootstrap.employees, {
      year: 2026,
      month: 12,
    }),
  ]);
  const leaveFetchCountAfter = fetchedUrls.filter((u) =>
    u.includes('/rest/v1/leave_logs?')
  ).length;
  assert.equal(decA.length, 1);
  assert.equal(decB.length, 1);
  assert.equal(leaveFetchCountAfter - leaveFetchCountBefore, 1);
  assert.equal(hrService.getCachedLeaveLogs({ year: 2026, month: 12 })?.length, 1);

  // Overtime period-filtered fetch
  const otRes = await hrService.fetchOvertimeForms({ year: 2026, month: 12 });
  assert.equal(otRes.source, 'supabase');
  assert.equal(otRes.forms.length, 1);
  assert.equal(
    hrService.getCachedOvertimeForms({ year: 2026, month: 12 })?.length,
    1
  );

  // Zero select=* / select=%2A anywhere
  for (const url of fetchedUrls) {
    assert.equal(
      url.includes('select=*') || url.includes('select=%2A'),
      false,
      `Forbidden wildcard select in ${url}`
    );
  }

  // Scoped invalidation clears leave caches and bumps generation while keeping employees intact
  hrService.invalidateHrCache('leaves');
  assert.ok(getCacheGeneration('hr:leaves:2026-12') > prevGen);
  assert.equal(hrService.getCachedLeaveLogs(), null);
  assert.equal(hrService.getCachedLeaveLogs({ year: 2026, month: 12 }), null);
  assert.equal(hrService.getCachedEmployees()?.length, 1);
});

test('Department KPI service uses selective columns, DB period filters, and caches thresholds & records', async (t) => {
  const originalRequest = stWorkService.overtimeSupabase.request;
  const requestPaths: string[] = [];

  t.after(() => {
    stWorkService.overtimeSupabase.request = originalRequest;
    invalidateCache('hr:dept_kpi:');
  });

  invalidateCache('hr:dept_kpi:');

  stWorkService.overtimeSupabase.request = (async <T>(
    path: string
  ): Promise<T> => {
    requestPaths.push(path);
    if (path.startsWith('department_group_kpi_thresholds')) {
      return [
        {
          group_name: '__DEPARTMENT_OVERALL__',
          admin_min_pct: 70,
          ot150_max_pct: 20,
          ot200_max_pct: 10,
        },
        {
          group_name: 'ST',
          admin_min_pct: 75,
          ot150_max_pct: 18,
          ot200_max_pct: 7,
        },
      ] as unknown as T;
    }
    if (path.startsWith('department_kpi_records')) {
      return [
        {
          id: 'kpi-rec-1',
          kpi_item_id: 'item-1',
          period_type: 'month',
          year: 2026,
          period_value: 12,
          actual_value: 98.5,
          note: 'Good',
          updated_at: '2026-12-05T00:00:00Z',
        },
      ] as unknown as T;
    }
    return [] as unknown as T;
  }) as typeof originalRequest;

  const [thresholdsRes, recordsRes] = await Promise.all([
    departmentKpiSupabase.fetchDepartmentGroupThresholds(),
    departmentKpiSupabase.fetchDepartmentKpiRecords(2026, {
      periodType: 'month',
      periodValue: 12,
    }),
  ]);

  assert.equal(thresholdsRes.source, 'supabase');
  assert.equal(thresholdsRes.overallThresholds.adminMinPct, 70);
  assert.equal(thresholdsRes.groupThresholds.ST.adminMinPct, 75);
  assert.equal(recordsRes.source, 'supabase');
  assert.equal(recordsRes.records.length, 1);

  for (const p of requestPaths) {
    assert.equal(p.includes('select=*'), false, `Unexpected select=* in ${p}`);
  }
  const recPath = requestPaths.find((p) => p.startsWith('department_kpi_records'));
  assert.ok(recPath?.includes('year=eq.2026'));
  assert.ok(recPath?.includes('period_type=eq.month'));
  assert.ok(recPath?.includes('period_value=eq.12'));

  assert.equal(
    departmentKpiSupabase.getCachedDepartmentGroupThresholds()?.overallThresholds
      .adminMinPct,
    70
  );
  assert.equal(
    departmentKpiSupabase.getCachedDepartmentKpiRecords(2026, {
      periodType: 'month',
      periodValue: 12,
    })?.length,
    1
  );
});





