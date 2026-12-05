import {
  EffectiveR2StorageConfig,
  fetchR2StorageConfig,
  isValidHttpUrl,
  R2StorageConfig,
  resolveEffectiveR2Config,
  getEnvR2StorageConfig,
  sanitizePublicImageUrl,
} from './externalImageStorage';
import {
  getOvertimeSupabaseClient,
  overtimeSupabase,
} from '../utils/overtimeFormsService';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../utils/supabaseService';

export const CLOUD_SERVICES_STORAGE_KEY = 'hr_pro_cloud_services_config_v1';
export const CLOUD_SERVICES_SUPABASE_ID = 'cloud_services';

export const DEFAULT_SUPABASE_QUOTA_MB = 500;
export const DEFAULT_R2_QUOTA_MB = 10240; // 10 GB = 10,240 MB

export type CustomCloudServiceType =
  | 'Lưu trữ File'
  | 'Database'
  | 'Hosting'
  | 'API';

export type CustomCloudServiceStatus = 'active' | 'maintenance' | 'inactive';

export interface CustomCloudServiceItem {
  id: string;
  name: string;
  serviceType: CustomCloudServiceType;
  endpointUrl: string;
  noteOrKey: string;
  usedMb: number;
  totalMb: number;
  status: CustomCloudServiceStatus;
  updatedAt?: string;
}

export interface CloudServicesConfigState {
  supabaseQuotaMb: number;
  r2QuotaMb: number;
  customServices: CustomCloudServiceItem[];
  updatedAt?: string;
}

export interface SupabaseTableStorageStat {
  tableName: string;
  sizeBytes: number;
  sizeMb: number;
  rowCount?: number;
}

export interface SupabaseStorageStatsResult {
  totalBytes: number;
  totalMb: number;
  tables: SupabaseTableStorageStat[];
  source: 'rpc' | 'estimated';
  checkedAt: string;
  rpcMissing?: boolean;
}

export interface SupabaseConnectionCheckResult {
  connected: boolean;
  latencyMs: number;
  checkedAt: string;
  errorMessage?: string;
}

export interface R2StorageStatsResult {
  totalBytes: number;
  totalMb: number;
  objectCount: number;
  checkedAt: string;
  bucketName?: string;
}

export interface StorageQuotaMetrics {
  usedMb: number;
  totalMb: number;
  remainingMb: number;
  percent: number;
  severity: 'ok' | 'warning' | 'critical';
}

export const SUPABASE_STORAGE_STATS_RPC_SQL = `-- Tạo hàm RPC đo dung lượng Database & từng bảng (chạy 1 lần trong Supabase SQL Editor)
CREATE OR REPLACE FUNCTION public.get_db_storage_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  db_used_bytes bigint;
  tables_json jsonb;
BEGIN
  SELECT COALESCE(SUM(pg_total_relation_size(c.oid)), 0)
  INTO db_used_bytes
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r';

  SELECT COALESCE(
    jsonb_agg(row_data ORDER BY (row_data->>'size_bytes')::bigint DESC),
    '[]'::jsonb
  )
  INTO tables_json
  FROM (
    SELECT jsonb_build_object(
      'table_name', relname,
      'size_bytes', pg_total_relation_size(c.oid),
      'row_count', GREATEST(COALESCE(s.n_live_tup, 0), 0)
    ) AS row_data
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
  ) sub;

  RETURN jsonb_build_object(
    'used_bytes', COALESCE(db_used_bytes, 0),
    'top_tables', tables_json
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_db_storage_stats() TO anon, authenticated;`;

const PROGRESS_WIDTH_CLASSES = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-[50%]',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-[75%]',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

export function getStorageProgressWidthClass(percent: number): string {
  const safe = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  if (safe === 0) return PROGRESS_WIDTH_CLASSES[0];
  const stepIdx = Math.max(1, Math.min(20, Math.round(safe / 5)));
  return PROGRESS_WIDTH_CLASSES[stepIdx];
}

export function maskSupabaseProjectUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return 'Chưa cấu hình URL';
  try {
    const parsed = new URL(trimmed);
    const hostParts = parsed.hostname.split('.');
    if (hostParts.length >= 3 && hostParts[0].length > 8) {
      const ref = hostParts[0];
      const maskedRef = `${ref.slice(0, 4)}••••••${ref.slice(-4)}`;
      return `${parsed.protocol}//${maskedRef}.${hostParts.slice(1).join('.')}`;
    }
    if (parsed.hostname.length > 10) {
      return `${parsed.protocol}//${parsed.hostname.slice(0, 4)}••••${parsed.hostname.slice(-6)}`;
    }
    return `${parsed.protocol}//${parsed.hostname}`;
  } catch {
    if (trimmed.length <= 14) return trimmed;
    return `${trimmed.slice(0, 8)}••••••${trimmed.slice(-6)}`;
  }
}

export function formatBytesToMb(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return bytes / (1024 * 1024);
}

export function computeStorageQuotaMetrics(
  usedMb: number,
  totalMb: number
): StorageQuotaMetrics {
  const safeUsed = Number.isFinite(usedMb) && usedMb > 0 ? usedMb : 0;
  const safeTotal = Number.isFinite(totalMb) && totalMb > 0 ? totalMb : 1;
  const remainingMb = Math.max(0, safeTotal - safeUsed);
  const rawPct = (safeUsed / safeTotal) * 100;
  const percent = Math.max(0, Math.min(100, Number(rawPct.toFixed(1))));
  const severity: StorageQuotaMetrics['severity'] =
    rawPct > 85 ? 'critical' : rawPct >= 70 ? 'warning' : 'ok';

  return {
    usedMb: safeUsed,
    totalMb: safeTotal,
    remainingMb,
    percent,
    severity,
  };
}

export function createDefaultCloudServicesConfig(): CloudServicesConfigState {
  return {
    supabaseQuotaMb: DEFAULT_SUPABASE_QUOTA_MB,
    r2QuotaMb: DEFAULT_R2_QUOTA_MB,
    customServices: [],
  };
}

function normalizeCustomServiceItem(raw: unknown): CustomCloudServiceItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;

  const validTypes: CustomCloudServiceType[] = [
    'Lưu trữ File',
    'Database',
    'Hosting',
    'API',
  ];
  const serviceType: CustomCloudServiceType = validTypes.includes(
    obj.serviceType as CustomCloudServiceType
  )
    ? (obj.serviceType as CustomCloudServiceType)
    : 'Lưu trữ File';

  const validStatuses: CustomCloudServiceStatus[] = [
    'active',
    'maintenance',
    'inactive',
  ];
  const status: CustomCloudServiceStatus = validStatuses.includes(
    obj.status as CustomCloudServiceStatus
  )
    ? (obj.status as CustomCloudServiceStatus)
    : 'active';

  const usedMbRaw = Number(obj.usedMb);
  const totalMbRaw = Number(obj.totalMb);

  return {
    id:
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `svc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    serviceType,
    endpointUrl:
      typeof obj.endpointUrl === 'string' ? obj.endpointUrl.trim() : '',
    noteOrKey: typeof obj.noteOrKey === 'string' ? obj.noteOrKey.trim() : '',
    usedMb: Number.isFinite(usedMbRaw) && usedMbRaw >= 0 ? usedMbRaw : 0,
    totalMb:
      Number.isFinite(totalMbRaw) && totalMbRaw > 0 ? totalMbRaw : 1024,
    status,
    updatedAt:
      typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function normalizeCloudServicesConfig(
  raw: unknown
): CloudServicesConfigState {
  const defaults = createDefaultCloudServicesConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const supaQuota = Number(obj.supabaseQuotaMb);
  const r2Quota = Number(obj.r2QuotaMb);
  const rawList = Array.isArray(obj.customServices) ? obj.customServices : [];

  return {
    supabaseQuotaMb:
      Number.isFinite(supaQuota) && supaQuota > 0
        ? supaQuota
        : DEFAULT_SUPABASE_QUOTA_MB,
    r2QuotaMb:
      Number.isFinite(r2Quota) && r2Quota > 0 ? r2Quota : DEFAULT_R2_QUOTA_MB,
    customServices: rawList
      .map(normalizeCustomServiceItem)
      .filter((item): item is CustomCloudServiceItem => item !== null),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function readLocalCloudServicesConfig(): CloudServicesConfigState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createDefaultCloudServicesConfig();
  }
  try {
    const raw = window.localStorage.getItem(CLOUD_SERVICES_STORAGE_KEY);
    if (!raw) return createDefaultCloudServicesConfig();
    return normalizeCloudServicesConfig(JSON.parse(raw));
  } catch {
    return createDefaultCloudServicesConfig();
  }
}

export function writeLocalCloudServicesConfig(
  config: CloudServicesConfigState
): CloudServicesConfigState {
  const clean = normalizeCloudServicesConfig({
    ...config,
    updatedAt: config.updatedAt || new Date().toISOString(),
  });
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        CLOUD_SERVICES_STORAGE_KEY,
        JSON.stringify(clean)
      );
    } catch {
      // ignore localStorage quota errors
    }
  }
  return clean;
}

export async function fetchCloudServicesConfig(): Promise<{
  config: CloudServicesConfigState;
  source: 'supabase' | 'local';
}> {
  const local = readLocalCloudServicesConfig();
  try {
    const rows = await overtimeSupabase.request<
      Array<{ id: string; providers?: unknown; updated_at?: string | null }>
    >(`ai_settings?id=eq.${CLOUD_SERVICES_SUPABASE_ID}&select=*&limit=1`);
    if (Array.isArray(rows) && rows.length > 0) {
      const normalized = normalizeCloudServicesConfig({
        ...(rows[0]?.providers && typeof rows[0].providers === 'object'
          ? (rows[0].providers as Record<string, unknown>)
          : {}),
        updatedAt: rows[0]?.updated_at || undefined,
      });
      writeLocalCloudServicesConfig(normalized);
      return { config: normalized, source: 'supabase' };
    }
  } catch {
    // fallback gracefully to local
  }
  return { config: local, source: 'local' };
}

export async function saveCloudServicesConfig(
  next: CloudServicesConfigState
): Promise<{
  config: CloudServicesConfigState;
  source: 'supabase' | 'local';
}> {
  const nowIso = new Date().toISOString();
  const savedLocal = writeLocalCloudServicesConfig({
    ...next,
    updatedAt: nowIso,
  });

  try {
    await overtimeSupabase.request('ai_settings?on_conflict=id&select=*', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id: CLOUD_SERVICES_SUPABASE_ID,
        providers: {
          supabaseQuotaMb: savedLocal.supabaseQuotaMb,
          r2QuotaMb: savedLocal.r2QuotaMb,
          customServices: savedLocal.customServices,
        },
        usage_stats: {},
        updated_at: nowIso,
      }),
    });
    return { config: savedLocal, source: 'supabase' };
  } catch {
    return { config: savedLocal, source: 'local' };
  }
}

function parseNumericField(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeTableRow(raw: unknown): SupabaseTableStorageStat | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const tableNameRaw =
    obj.table_name ??
    obj.tableName ??
    obj.tablename ??
    obj.relname ??
    obj.name;
  const tableName =
    typeof tableNameRaw === 'string' ? tableNameRaw.trim() : '';
  if (!tableName) return null;

  const bytesVal =
    parseNumericField(obj.size_bytes) ??
    parseNumericField(obj.sizeBytes) ??
    parseNumericField(obj.used_bytes) ??
    parseNumericField(obj.usedBytes) ??
    parseNumericField(obj.total_bytes) ??
    parseNumericField(obj.table_bytes) ??
    parseNumericField(obj.bytes);
  const mbVal =
    parseNumericField(obj.size_mb) ??
    parseNumericField(obj.sizeMb) ??
    parseNumericField(obj.used_mb) ??
    parseNumericField(obj.usedMb);

  const sizeBytes =
    bytesVal !== null
      ? Math.max(0, Math.round(bytesVal))
      : mbVal !== null
        ? Math.max(0, Math.round(mbVal * 1024 * 1024))
        : 0;
  const sizeMb =
    mbVal !== null ? Math.max(0, mbVal) : formatBytesToMb(sizeBytes);

  const rowCountVal =
    parseNumericField(obj.row_count) ??
    parseNumericField(obj.rowCount) ??
    parseNumericField(obj.rows) ??
    parseNumericField(obj.n_live_tup) ??
    parseNumericField(obj.estimated_rows);

  return {
    tableName,
    sizeBytes,
    sizeMb,
    rowCount: rowCountVal !== null ? Math.max(0, Math.round(rowCountVal)) : undefined,
  };
}

export function normalizeSupabaseStorageStatsPayload(payload: unknown): {
  totalBytes: number;
  tables: SupabaseTableStorageStat[];
} {
  if (Array.isArray(payload)) {
    const tables = payload
      .map(normalizeTableRow)
      .filter((t): t is SupabaseTableStorageStat => t !== null)
      .sort((a, b) => b.sizeBytes - a.sizeBytes);

    let dbBytesFromFirst: number | null = null;
    if (payload.length > 0 && payload[0] && typeof payload[0] === 'object') {
      const first = payload[0] as Record<string, unknown>;
      dbBytesFromFirst =
        parseNumericField(first.used_bytes) ??
        parseNumericField(first.db_size_bytes) ??
        parseNumericField(first.database_bytes);
    }

    const sumBytes = tables.reduce((acc, item) => acc + item.sizeBytes, 0);
    return {
      totalBytes:
        dbBytesFromFirst !== null && dbBytesFromFirst > 0
          ? Math.round(dbBytesFromFirst)
          : sumBytes,
      tables,
    };
  }

  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const rawTables = Array.isArray(obj.top_tables)
      ? obj.top_tables
      : Array.isArray(obj.topTables)
        ? obj.topTables
        : Array.isArray(obj.tables)
          ? obj.tables
          : Array.isArray(obj.table_stats)
            ? obj.table_stats
            : Array.isArray(obj.details)
              ? obj.details
              : [];

    const tables = rawTables
      .map(normalizeTableRow)
      .filter((t): t is SupabaseTableStorageStat => t !== null)
      .sort((a, b) => b.sizeBytes - a.sizeBytes);

    const explicitBytes =
      parseNumericField(obj.used_bytes) ??
      parseNumericField(obj.usedBytes) ??
      parseNumericField(obj.total_bytes) ??
      parseNumericField(obj.totalBytes) ??
      parseNumericField(obj.db_size_bytes);
    const explicitMb =
      parseNumericField(obj.used_mb) ??
      parseNumericField(obj.usedMb) ??
      parseNumericField(obj.total_mb) ??
      parseNumericField(obj.totalMb);

    const sumBytes = tables.reduce((acc, item) => acc + item.sizeBytes, 0);
    const totalBytes =
      explicitBytes !== null && explicitBytes >= 0
        ? Math.round(explicitBytes)
        : explicitMb !== null && explicitMb >= 0
          ? Math.round(explicitMb * 1024 * 1024)
          : sumBytes;

    return { totalBytes, tables };
  }

  return { totalBytes: 0, tables: [] };
}

export async function checkSupabaseConnection(
  fetchFn: typeof fetch = fetch
): Promise<SupabaseConnectionCheckResult> {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), 7000)
    : null;

  try {
    const res = await fetchFn(
      `${SUPABASE_URL}/rest/v1/employees?select=id&limit=1`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        signal: controller?.signal,
      }
    );
    const latencyMs = Math.max(1, Date.now() - startedAt);
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      return {
        connected: false,
        latencyMs,
        checkedAt,
        errorMessage: `HTTP ${res.status}: ${errText.slice(0, 120)}`,
      };
    }
    return {
      connected: true,
      latencyMs,
      checkedAt,
    };
  } catch (err) {
    return {
      connected: false,
      latencyMs: Math.max(1, Date.now() - startedAt),
      checkedAt,
      errorMessage:
        err instanceof Error ? err.message : 'Không thể kết nối tới Supabase.',
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

const ESTIMATED_TABLE_WEIGHTS: ReadonlyArray<{
  tableName: string;
  avgBytesPerRow: number;
  baseBytes: number;
}> = [
  { tableName: 'overtime_form_items', avgBytesPerRow: 920, baseBytes: 65536 },
  { tableName: 'overtime_forms', avgBytesPerRow: 640, baseBytes: 49152 },
  { tableName: 'st_products', avgBytesPerRow: 1180, baseBytes: 98304 },
  { tableName: 'st_customer_quotes', avgBytesPerRow: 960, baseBytes: 49152 },
  { tableName: 'st_change_requests', avgBytesPerRow: 880, baseBytes: 49152 },
  { tableName: 'st_verifications', avgBytesPerRow: 900, baseBytes: 49152 },
  { tableName: 'leave_logs', avgBytesPerRow: 740, baseBytes: 65536 },
  { tableName: 'employees', avgBytesPerRow: 860, baseBytes: 49152 },
  { tableName: 'system_logs', avgBytesPerRow: 780, baseBytes: 49152 },
  { tableName: 'kpi_records', avgBytesPerRow: 640, baseBytes: 32768 },
  { tableName: 'user_accounts', avgBytesPerRow: 580, baseBytes: 32768 },
  { tableName: 'ai_settings', avgBytesPerRow: 4096, baseBytes: 32768 },
  { tableName: 'work_shifts', avgBytesPerRow: 520, baseBytes: 16384 },
  { tableName: 'company_holidays', avgBytesPerRow: 420, baseBytes: 16384 },
  { tableName: 'company_departments', avgBytesPerRow: 420, baseBytes: 16384 },
  { tableName: 'department_groups', avgBytesPerRow: 420, baseBytes: 16384 },
  { tableName: 'company_units', avgBytesPerRow: 520, baseBytes: 16384 },
];

function parseExactCountFromContentRange(headerVal: string | null): number {
  if (!headerVal) return 0;
  const slashIdx = headerVal.lastIndexOf('/');
  if (slashIdx === -1) return 0;
  const totalPart = headerVal.slice(slashIdx + 1).trim();
  const parsed = Number(totalPart);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

export async function fetchSupabaseStorageStats(options?: {
  rpcCaller?: () => Promise<{ data: unknown; error: unknown }>;
  fetchFn?: typeof fetch;
}): Promise<SupabaseStorageStatsResult> {
  const checkedAt = new Date().toISOString();

  // 1. Ưu tiên gọi RPC get_db_storage_stats trên Supabase
  try {
    const rpcRes = options?.rpcCaller
      ? await options.rpcCaller()
      : await getOvertimeSupabaseClient().rpc('get_db_storage_stats');

    if (!rpcRes.error && rpcRes.data !== null && rpcRes.data !== undefined) {
      const normalized = normalizeSupabaseStorageStatsPayload(rpcRes.data);
      return {
        totalBytes: normalized.totalBytes,
        totalMb: formatBytesToMb(normalized.totalBytes),
        tables: normalized.tables,
        source: 'rpc',
        checkedAt,
        rpcMissing: false,
      };
    }
  } catch {
    // Fallback an toàn xuống ước tính qua Content-Range
  }

  // 2. Fallback ước tính an toàn từ số bản ghi thực tế của từng bảng
  const fetchImpl = options?.fetchFn || fetch;
  const results = await Promise.all(
    ESTIMATED_TABLE_WEIGHTS.map(async (meta) => {
      try {
        const res = await fetchImpl(
          `${SUPABASE_URL}/rest/v1/${meta.tableName}?select=id&limit=1`,
          {
            method: 'GET',
            cache: 'no-store',
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
              Prefer: 'count=exact',
            },
          }
        );
        if (!res.ok) return null;
        const rowCount = parseExactCountFromContentRange(
          res.headers.get('content-range')
        );
        const sizeBytes = meta.baseBytes + rowCount * meta.avgBytesPerRow;
        return {
          tableName: meta.tableName,
          sizeBytes,
          sizeMb: formatBytesToMb(sizeBytes),
          rowCount,
        } as SupabaseTableStorageStat;
      } catch {
        return null;
      }
    })
  );

  const tables = results
    .filter((item): item is SupabaseTableStorageStat => item !== null)
    .sort((a, b) => b.sizeBytes - a.sizeBytes);

  // Postgres catalog & extension overhead (~18 MB trên project Supabase tiêu chuẩn)
  const POSTGRES_BASE_OVERHEAD_BYTES = 18 * 1024 * 1024;
  const tablesTotalBytes = tables.reduce((sum, t) => sum + t.sizeBytes, 0);
  const totalBytes =
    tables.length > 0 ? POSTGRES_BASE_OVERHEAD_BYTES + tablesTotalBytes : 0;

  return {
    totalBytes,
    totalMb: formatBytesToMb(totalBytes),
    tables,
    source: 'estimated',
    checkedAt,
    rpcMissing: true,
  };
}

export function normalizeR2StatsPayload(payload: unknown): {
  totalBytes: number;
  objectCount: number;
  bucketName?: string;
} {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Phản hồi thống kê R2 không đúng định dạng JSON.');
  }
  const root = payload as Record<string, unknown>;
  const dataObj =
    root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : root.result && typeof root.result === 'object'
        ? (root.result as Record<string, unknown>)
        : root;

  const bytesVal =
    parseNumericField(dataObj.totalBytes) ??
    parseNumericField(dataObj.total_bytes) ??
    parseNumericField(dataObj.bytes) ??
    parseNumericField(dataObj.usedBytes);

  const countVal =
    parseNumericField(dataObj.objectCount) ??
    parseNumericField(dataObj.object_count) ??
    parseNumericField(dataObj.count) ??
    parseNumericField(dataObj.totalObjects);

  if (bytesVal === null && countVal === null) {
    if (typeof root.error === 'string' && root.error.trim()) {
      throw new Error(root.error.trim());
    }
    throw new Error('Worker R2 chưa trả về trường totalBytes và objectCount.');
  }

  const bucketRaw =
    dataObj.bucketName ?? dataObj.bucket_name ?? dataObj.bucket;

  return {
    totalBytes: bytesVal !== null ? Math.max(0, Math.round(bytesVal)) : 0,
    objectCount: countVal !== null ? Math.max(0, Math.round(countVal)) : 0,
    bucketName: typeof bucketRaw === 'string' && bucketRaw.trim() ? bucketRaw.trim() : undefined,
  };
}

export function buildR2StatsUrl(workerUrl: string): string {
  const parsed = new URL(workerUrl.trim());
  parsed.searchParams.set('action', 'stats');
  return parsed.toString();
}

export async function fetchR2BucketStats(options?: {
  configOverride?: Partial<R2StorageConfig>;
  fetchFn?: typeof fetch;
}): Promise<R2StorageStatsResult> {
  const effective: EffectiveR2StorageConfig = options?.configOverride
    ? resolveEffectiveR2Config(options.configOverride, getEnvR2StorageConfig())
    : (await fetchR2StorageConfig()).effective;

  if (!effective.workerUrl || !isValidHttpUrl(effective.workerUrl)) {
    throw new Error('Chưa cấu hình Cloudflare R2 Worker URL.');
  }
  if (!effective.uploadToken) {
    throw new Error('Chưa cấu hình Upload Token (X-Upload-Token) cho Cloudflare R2.');
  }

  const statsUrl = buildR2StatsUrl(effective.workerUrl);
  const fetchImpl = options?.fetchFn || fetch;
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), 8000)
    : null;

  try {
    const res = await fetchImpl(statsUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'X-Upload-Token': effective.uploadToken,
      },
      signal: controller?.signal,
    });

    const text = await res.text();
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('Xác thực X-Upload-Token thất bại (401/403).');
      }
      if (res.status === 404 || res.status === 405) {
        throw new Error(
          'Worker R2 hiện tại chưa hỗ trợ endpoint GET ?action=stats.'
        );
      }
      throw new Error(
        `Không thể lấy thống kê R2 (HTTP ${res.status}): ${
          text.slice(0, 120) || res.statusText
        }`
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      throw new Error(
        'Worker R2 không trả về JSON hợp lệ cho ?action=stats.'
      );
    }

    const normalized = normalizeR2StatsPayload(parsedJson);
    return {
      totalBytes: normalized.totalBytes,
      totalMb: formatBytesToMb(normalized.totalBytes),
      objectCount: normalized.objectCount,
      bucketName: normalized.bucketName || 'st-attachments',
      checkedAt: new Date().toISOString(),
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export { sanitizePublicImageUrl };
