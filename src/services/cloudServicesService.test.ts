import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildR2StatsUrl,
  computeStorageQuotaMetrics,
  fetchR2BucketStats,
  fetchSupabaseStorageStats,
  getStorageProgressWidthClass,
  maskSupabaseProjectUrl,
  normalizeCloudServicesConfig,
  normalizeR2StatsPayload,
  normalizeSupabaseStorageStatsPayload,
} from './cloudServicesService';

describe('cloudServicesService helpers & storage monitors', () => {
  it('masks Supabase project ref in URL cleanly', () => {
    assert.equal(
      maskSupabaseProjectUrl('https://txhnuqhslalgrbritqtj.supabase.co'),
      'https://txhn••••••tqtj.supabase.co'
    );
    assert.equal(maskSupabaseProjectUrl(''), 'Chưa cấu hình URL');
  });

  it('computes storage quota metrics and severity thresholds (<70, 70-85, >85)', () => {
    const ok = computeStorageQuotaMetrics(120, 500);
    assert.equal(ok.remainingMb, 380);
    assert.equal(ok.percent, 24);
    assert.equal(ok.severity, 'ok');
    assert.equal(getStorageProgressWidthClass(ok.percent), 'w-[25%]');

    const warn = computeStorageQuotaMetrics(400, 500);
    assert.equal(warn.percent, 80);
    assert.equal(warn.severity, 'warning');

    const crit = computeStorageQuotaMetrics(450, 500);
    assert.equal(crit.percent, 90);
    assert.equal(crit.severity, 'critical');
  });

  it('normalizes both object and array RPC payloads from get_db_storage_stats', () => {
    const fromObj = normalizeSupabaseStorageStatsPayload({
      total_bytes: 52428800,
      tables: [
        { table_name: 'leave_logs', size_bytes: 1048576, row_count: 100 },
        {
          table_name: 'overtime_form_items',
          size_bytes: 5242880,
          row_count: 1500,
        },
      ],
    });
    assert.equal(fromObj.totalBytes, 52428800);
    assert.equal(fromObj.tables[0].tableName, 'overtime_form_items');
    assert.equal(fromObj.tables[0].rowCount, 1500);

    const fromRows = normalizeSupabaseStorageStatsPayload([
      { table_name: 'st_products', size_bytes: 2097152, row_count: 1800 },
      { table_name: 'st_customer_quotes', size_bytes: 524288, row_count: 45 },
    ]);
    assert.equal(fromRows.totalBytes, 2621440);
    assert.equal(fromRows.tables.length, 2);

    const manyTables = Array.from({ length: 15 }, (_, idx) => ({
      table_name: `table_${idx + 1}`,
      size_bytes: (15 - idx) * 102400,
      row_count: (15 - idx) * 10,
    }));
    const fromTopTables = normalizeSupabaseStorageStatsPayload({
      used_bytes: 18874368,
      top_tables: manyTables,
    });
    assert.equal(fromTopTables.totalBytes, 18874368);
    assert.equal(fromTopTables.tables.length, 15);
    assert.equal(fromTopTables.tables[0].tableName, 'table_1');
  });

  it('fetchSupabaseStorageStats uses RPC when available and falls back safely to exact counts', async () => {
    const rpcStats = await fetchSupabaseStorageStats({
      rpcCaller: async () => ({
        data: {
          total_bytes: 31457280,
          tables: [
            {
              table_name: 'overtime_form_items',
              size_bytes: 4194304,
              row_count: 2500,
            },
          ],
        },
        error: null,
      }),
    });
    assert.equal(rpcStats.source, 'rpc');
    assert.equal(rpcStats.rpcMissing, false);
    assert.equal(Math.round(rpcStats.totalMb), 30);
    assert.equal(rpcStats.tables[0].tableName, 'overtime_form_items');

    const fallbackFetch: typeof fetch = async (input) => {
      const url = String(input);
      const count = url.includes('st_products')
        ? 2000
        : url.includes('overtime_form_items')
          ? 1200
          : 10;
      return new Response('[]', {
        status: 200,
        headers: {
          'content-range': `0-0/${count}`,
        },
      });
    };

    const estStats = await fetchSupabaseStorageStats({
      rpcCaller: async () => ({
        data: null,
        error: { code: 'PGRST202', message: 'function not found' },
      }),
      fetchFn: fallbackFetch,
    });
    assert.equal(estStats.source, 'estimated');
    assert.equal(estStats.rpcMissing, true);
    assert.ok(estStats.totalMb > 18);
    assert.ok(estStats.tables.length > 0);
  });

  it('builds R2 stats URL and fetches GET ?action=stats with X-Upload-Token', async () => {
    assert.equal(
      buildR2StatsUrl('https://r2-worker.example.com/upload'),
      'https://r2-worker.example.com/upload?action=stats'
    );

    let capturedUrl = '';
    let capturedMethod = '';
    let capturedToken = '';

    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedMethod = init?.method || 'GET';
      capturedToken = (init?.headers as Record<string, string>)['X-Upload-Token'];
      return new Response(
        JSON.stringify({
          totalBytes: 25 * 1024 * 1024,
          objectCount: 42,
          bucketName: 'st-attachments',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const r2Stats = await fetchR2BucketStats({
      configOverride: {
        workerUrl: 'https://r2-worker.example.com/upload',
        uploadToken: 'secret-token-123',
      },
      fetchFn: fakeFetch,
    });

    assert.equal(
      capturedUrl,
      'https://r2-worker.example.com/upload?action=stats'
    );
    assert.equal(capturedMethod, 'GET');
    assert.equal(capturedToken, 'secret-token-123');
    assert.equal(r2Stats.objectCount, 42);
    assert.equal(Math.round(r2Stats.totalMb), 25);
    assert.equal(r2Stats.bucketName, 'st-attachments');

    const snakeNorm = normalizeR2StatsPayload({
      data: { total_bytes: 10485760, object_count: 8 },
    });
    assert.equal(snakeNorm.totalBytes, 10485760);
    assert.equal(snakeNorm.objectCount, 8);
  });

  it('normalizes custom cloud services config cleanly', () => {
    const cfg = normalizeCloudServicesConfig({
      supabaseQuotaMb: 8192,
      customServices: [
        {
          id: 'svc-1',
          name: 'Google Drive',
          serviceType: 'Lưu trữ File',
          endpointUrl: 'https://drive.google.com',
          noteOrKey: 'drive@company.vn',
          usedMb: 2048,
          totalMb: 15360,
          status: 'active',
        },
        { name: '   ' },
      ],
    });
    assert.equal(cfg.supabaseQuotaMb, 8192);
    assert.equal(cfg.customServices.length, 1);
    assert.equal(cfg.customServices[0].name, 'Google Drive');
  });
});
