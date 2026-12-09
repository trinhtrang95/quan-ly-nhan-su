import {
  AccountStatus,
  CompanyUnit,
  DepartmentGroup,
  Employee,
  Gender,
  HRBackupPayload,
  LeaveRecord,
  LeaveRecordType,
  PositionItem,
  RegimeSubtype,
  UserAccount,
  UserRole,
  WorkStatus,
} from '../types/hr';
import {
  createAvatarSvgDataUri,
  INITIAL_COMPANY_UNITS,
  INITIAL_EMPLOYEES,
  INITIAL_LEAVE_RECORDS,
  INITIAL_POSITIONS,
  INITIAL_USER_ACCOUNTS,
} from '../data/mockData';
import { formatDateVN, LEAVE_TYPE_META, loadLeaveBalancesMap } from './hrCalculations';
import { partitionLeaveRecordsForUpsert } from './leaveExcelImport';
import {
  dedupeCacheFetch,
  getCache,
  getCacheGeneration,
  invalidateCache,
  setCache,
  subscribeCache,
} from '../services/appCache';

export const HR_CACHE_KEYS = {
  PREFIX: 'hr:',
  COMPANIES: 'hr:companies',
  DEPARTMENTS: 'hr:departments',
  POSITIONS: 'hr:positions',
  ACCOUNTS: 'hr:accounts',
  EMPLOYEES: 'hr:employees',
  LEAVES_PREFIX: 'hr:leaves:',
  LEAVES_ALL: 'hr:leaves:ALL',
} as const;

export const COMPANIES_SELECT_COLUMNS =
  'id,code,name,logo_url,address,phone,default_leave_quota,is_initialized,created_at';
export const DEPARTMENTS_FULL_COLUMNS =
  'id,company_id,name,description,headcount,created_at';
export const DEPARTMENTS_LEGACY_COLUMNS =
  'id,company_id,name,description,created_at';
export const POSITIONS_SELECT_COLUMNS = 'id,company_id,name,created_at';
export const APP_USERS_FULL_COLUMNS =
  'id,username,password,full_name,role,status,department,company_id,created_at';
export const APP_USERS_LEGACY_COLUMNS =
  'id,username,password,full_name,role,company_id,created_at';
export const EMPLOYEES_SELECT_COLUMNS =
  'id,employee_code,full_name,short_name,dob,gender,cccd,cccd_date,phone,address,department,position,join_date,avatar_url,annual_leave_quota,carried_over_leave,opening_used_leave,status,resign_date,resign_reason,company_id,created_at';
export const EMPLOYEES_STANDARD_COLUMNS =
  'id,employee_code,full_name,dob,gender,cccd,cccd_date,phone,address,department,position,join_date,avatar_url,annual_leave_quota,status,resign_date,resign_reason,company_id,created_at';
export const EMPLOYEES_LEGACY_COLUMNS =
  'id,employee_code,full_name,dob,gender,cccd,cccd_date,phone,address,department,position,join_date,avatar_url,annual_leave_quota,status,company_id,created_at';
export const LEAVE_LOGS_FULL_COLUMNS =
  'id,employee_id,leave_type,start_date,end_date,duration,reason,proof_image_url,paper_status,created_at';
export const LEAVE_LOGS_STANDARD_COLUMNS =
  'id,employee_id,leave_type,start_date,end_date,duration,reason,proof_image_url,created_at';
export const LEAVE_LOGS_MINIMAL_COLUMNS =
  'id,employee_id,leave_type,start_date,duration,reason,created_at';
export const OVERTIME_RECORDS_SELECT_COLUMNS =
  'id,employee_id,employee_code,employee_name,department,overtime_date,reason_vi,reason_kr,start_time,end_time,total_hours,block_id,is_deleted,deleted_at,created_at';

export interface LeaveFetchFilter {
  year?: number;
  month?: number;
}

export function buildLeaveDateRangeQuery(filter?: LeaveFetchFilter): string {
  const yearNum = Number(filter?.year);
  if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2200) {
    return '';
  }
  const monthNum = Number(filter?.month);
  if (Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12) {
    const mm = String(monthNum).padStart(2, '0');
    const lastDay = String(
      new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate()
    ).padStart(2, '0');
    return `&start_date=gte.${yearNum}-${mm}-01&start_date=lte.${yearNum}-${mm}-${lastDay}`;
  }
  return `&start_date=gte.${yearNum}-01-01&start_date=lte.${yearNum}-12-31`;
}

export function getLeaveLogsCacheKey(filter?: LeaveFetchFilter): string {
  const yearNum = Number(filter?.year);
  if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2200) {
    return HR_CACHE_KEYS.LEAVES_ALL;
  }
  const monthNum = Number(filter?.month);
  if (Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12) {
    return `${HR_CACHE_KEYS.LEAVES_PREFIX}${yearNum}-${String(monthNum).padStart(
      2,
      '0'
    )}`;
  }
  return `${HR_CACHE_KEYS.LEAVES_PREFIX}${yearNum}`;
}

export function getCachedCompanies(): CompanyUnit[] | null {
  return getCache<CompanyUnit[]>(HR_CACHE_KEYS.COMPANIES);
}

export function getCachedDepartments(): DepartmentGroup[] | null {
  return getCache<DepartmentGroup[]>(HR_CACHE_KEYS.DEPARTMENTS);
}

export function getCachedPositions(): PositionItem[] | null {
  return getCache<PositionItem[]>(HR_CACHE_KEYS.POSITIONS);
}

export function getCachedAccounts(): UserAccount[] | null {
  return getCache<UserAccount[]>(HR_CACHE_KEYS.ACCOUNTS);
}

export function getCachedEmployees(): Employee[] | null {
  return getCache<Employee[]>(HR_CACHE_KEYS.EMPLOYEES);
}

export function getCachedLeaveLogs(filter?: LeaveFetchFilter): LeaveRecord[] | null {
  const key = getLeaveLogsCacheKey(filter);
  const direct = getCache<LeaveRecord[]>(key);
  if (direct) return direct;
  if (key !== HR_CACHE_KEYS.LEAVES_ALL) {
    const all = getCache<LeaveRecord[]>(HR_CACHE_KEYS.LEAVES_ALL);
    if (all) {
      const yearNum = Number(filter?.year);
      const monthNum = Number(filter?.month);
      if (Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12) {
        const ym = `${yearNum}-${String(monthNum).padStart(2, '0')}`;
        return all.filter((r) => (r.startDate || '').startsWith(ym));
      }
      if (Number.isInteger(yearNum)) {
        const yPrefix = `${yearNum}-`;
        return all.filter((r) => (r.startDate || '').startsWith(yPrefix));
      }
    }
  }
  return null;
}

export function invalidateHrCache(
  scope:
    | 'all'
    | 'org'
    | 'companies'
    | 'departments'
    | 'positions'
    | 'accounts'
    | 'employees'
    | 'leaves' = 'all'
): void {
  if (scope === 'all') {
    invalidateCache(HR_CACHE_KEYS.PREFIX);
    return;
  }
  if (scope === 'org') {
    invalidateCache(HR_CACHE_KEYS.COMPANIES);
    invalidateCache(HR_CACHE_KEYS.DEPARTMENTS);
    invalidateCache(HR_CACHE_KEYS.POSITIONS);
    invalidateCache(HR_CACHE_KEYS.ACCOUNTS);
    invalidateCache(HR_CACHE_KEYS.EMPLOYEES);
    return;
  }
  if (scope === 'companies') invalidateCache(HR_CACHE_KEYS.COMPANIES);
  if (scope === 'departments') invalidateCache(HR_CACHE_KEYS.DEPARTMENTS);
  if (scope === 'positions') invalidateCache(HR_CACHE_KEYS.POSITIONS);
  if (scope === 'accounts') invalidateCache(HR_CACHE_KEYS.ACCOUNTS);
  if (scope === 'employees') invalidateCache(HR_CACHE_KEYS.EMPLOYEES);
  if (scope === 'leaves') {
    invalidateCache(HR_CACHE_KEYS.LEAVES_PREFIX);
    invalidateCache('hr:overtime:leave_check');
  }
}

export function subscribeHrCache<T = unknown>(
  key: string,
  callback: (data: T | null) => void
): () => void {
  return subscribeCache<T>(key, callback);
}

function resolveEnvVar(key: string, defaultVal: string): string {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return String(process.env[key]);
  }
  if (
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    (import.meta.env as Record<string, string | undefined>)[key]
  ) {
    return String((import.meta.env as Record<string, string | undefined>)[key]);
  }
  return defaultVal;
}

export const SUPABASE_URL = resolveEnvVar(
  'VITE_SUPABASE_URL',
  'https://txhnuqhslalgrbritqtj.supabase.co'
);

export const SUPABASE_ANON_KEY = resolveEnvVar(
  'VITE_SUPABASE_ANON_KEY',
  'sb_publishable_3-67g0uGEgJ6OReOwxNnQQ_YjTz84eC'
);

export const HR_IMAGES_BUCKET = 'hr-images';

const DEPT_PALETTE = [
  '#0D9488',
  '#0284C7',
  '#7C3AED',
  '#D97706',
  '#E11D48',
  '#16A34A',
];

export const SUPABASE_LEAVE_LOGS_SQL = `-- 1. Tạo bảng leave_logs (nếu chưa tồn tại)
CREATE TABLE IF NOT EXISTS public.leave_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL DEFAULT 'annual_leave',
  start_date TEXT NOT NULL,
  end_date TEXT,
  duration NUMERIC NOT NULL DEFAULT 1,
  reason TEXT DEFAULT '',
  proof_image_url TEXT,
  paper_status TEXT DEFAULT 'Chưa có',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Bổ sung đầy đủ các cột còn thiếu vào bảng leave_logs hiện có
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE;
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS leave_type TEXT DEFAULT 'annual_leave';
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS start_date TEXT;
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS end_date TEXT;
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS duration NUMERIC DEFAULT 1;
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS reason TEXT DEFAULT '';
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS proof_image_url TEXT;
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS paper_status TEXT DEFAULT 'Chưa có';
ALTER TABLE public.leave_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- 3. Mở quyền truy cập (Row Level Security Policy) cho phép đọc/ghi dữ liệu
ALTER TABLE public.leave_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'leave_logs' AND policyname = 'Allow public full access on leave_logs'
  ) THEN
    CREATE POLICY "Allow public full access on leave_logs"
      ON public.leave_logs
      FOR ALL
      TO public
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;

-- 4. Làm mới bộ nhớ đệm Schema của Supabase API (PostgREST)
NOTIFY pgrst, 'reload schema';`;

export interface SupabaseCompanyRow {
  id: string;
  code: string;
  name: string;
  logo_url?: string | null;
  address: string | null;
  phone: string | null;
  default_leave_quota: number | null;
  is_initialized: boolean | null;
  created_at?: string;
}

export interface SupabaseDepartmentRow {
  id: string;
  company_id: string | null;
  name: string;
  description: string | null;
  headcount?: number | null;
  created_at?: string;
}

export interface SupabasePositionRow {
  id: string;
  company_id: string | null;
  name: string;
  created_at?: string;
}

export interface SupabaseAppUserRow {
  id: string;
  username: string;
  password: string;
  full_name: string;
  role: string;
  status?: string | null;
  department?: string | null;
  company_id: string | null;
  created_at?: string;
}

export interface SupabaseEmployeeRow {
  id: string;
  employee_code: string;
  full_name: string;
  short_name?: string | null;
  dob: string | null;
  gender: string | null;
  cccd: string | null;
  cccd_date?: string | null;
  phone: string | null;
  address: string | null;
  department: string | null;
  position?: string | null;
  join_date?: string | null;
  avatar_url: string | null;
  annual_leave_quota: number | null;
  carried_over_leave?: number | null;
  opening_used_leave?: number | null;
  status: string | null;
  resign_date?: string | null;
  resign_reason?: string | null;
  company_id?: string | null;
  created_at?: string;
}

export interface SupabaseLeaveLogRow {
  id: string;
  employee_id: string;
  leave_type: string;
  start_date: string;
  end_date: string | null;
  duration: number;
  reason: string | null;
  proof_image_url: string | null;
  paper_status?: string | null;
  created_at?: string;
}

/**
 * Helper for Supabase PostgREST API calls using pure native fetch with automatic retry
 */
async function supabaseRestFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        cache: 'no-store',
        ...options,
        headers,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        const err = new Error(`Supabase REST error (${res.status}): ${errText}`) as Error & {
          status?: number;
        };
        err.status = res.status;
        throw err;
      }

      if (res.status === 204) {
        return undefined as unknown as T;
      }

      const text = await res.text();
      return text ? (JSON.parse(text) as T) : (undefined as unknown as T);
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number } | null)?.status;
      // Never retry deterministic 4xx client/schema errors
      if (typeof status === 'number' && status >= 400 && status < 500) {
        throw err;
      }
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }
  }

  throw lastErr;
}

let resolvedDepartmentColumns: string | null = null;
let resolvedAppUserColumns: string | null = null;
let resolvedEmployeeColumns: string | null = null;
let resolvedLeaveLogColumns: string | null = null;

async function fetchDepartmentRowsFromSupabase(): Promise<SupabaseDepartmentRow[]> {
  const tiers = resolvedDepartmentColumns
    ? [resolvedDepartmentColumns]
    : [DEPARTMENTS_FULL_COLUMNS, DEPARTMENTS_LEGACY_COLUMNS];
  let lastErr: unknown;
  for (const cols of tiers) {
    try {
      const rows =
        (await supabaseRestFetch<SupabaseDepartmentRow[]>(
          `departments?select=${cols}&order=created_at.asc`
        )) || [];
      resolvedDepartmentColumns = cols;
      return rows;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchAppUserRowsFromSupabase(
  querySuffix: string = '&order=created_at.asc'
): Promise<SupabaseAppUserRow[]> {
  const tiers = resolvedAppUserColumns
    ? [resolvedAppUserColumns]
    : [APP_USERS_FULL_COLUMNS, APP_USERS_LEGACY_COLUMNS];
  let lastErr: unknown;
  for (const cols of tiers) {
    try {
      const rows =
        (await supabaseRestFetch<SupabaseAppUserRow[]>(
          `app_users?select=${cols}${querySuffix}`
        )) || [];
      resolvedAppUserColumns = cols;
      return rows;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchEmployeeRowsFromSupabase(): Promise<SupabaseEmployeeRow[]> {
  const tiers = resolvedEmployeeColumns
    ? [resolvedEmployeeColumns]
    : [
        EMPLOYEES_SELECT_COLUMNS,
        EMPLOYEES_STANDARD_COLUMNS,
        EMPLOYEES_LEGACY_COLUMNS,
      ];
  let lastErr: unknown;
  for (const cols of tiers) {
    try {
      const rows =
        (await supabaseRestFetch<SupabaseEmployeeRow[]>(
          `employees?select=${cols}&order=employee_code.asc`
        )) || [];
      resolvedEmployeeColumns = cols;
      return rows;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchLeaveLogRowsFromSupabase(
  dateFilterQuery: string = ''
): Promise<SupabaseLeaveLogRow[]> {
  const columnTiers = resolvedLeaveLogColumns
    ? [resolvedLeaveLogColumns]
    : [
        LEAVE_LOGS_FULL_COLUMNS,
        LEAVE_LOGS_STANDARD_COLUMNS,
        LEAVE_LOGS_MINIMAL_COLUMNS,
      ];
  let lastErr: unknown;
  for (const cols of columnTiers) {
    try {
      const rows =
        (await supabaseRestFetch<SupabaseLeaveLogRow[]>(
          `leave_logs?select=${cols}${dateFilterQuery}&order=start_date.desc`
        )) || [];
      resolvedLeaveLogColumns = cols;
      return rows;
    } catch (err) {
      lastErr = err;
    }
  }
  for (const cols of columnTiers) {
    try {
      const rows =
        (await supabaseRestFetch<SupabaseLeaveLogRow[]>(
          `leave_logs?select=${cols}${dateFilterQuery}`
        )) || [];
      resolvedLeaveLogColumns = cols;
      return rows;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/**
 * Thực thi Xóa mềm (Soft Delete): UPDATE is_deleted = true, deleted_at = NOW()
 * Tự động fallback an toàn nếu bảng trên Cloud chưa bổ sung cột is_deleted.
 */
export async function softDeleteInSupabase(queryPath: string): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    await supabaseRestFetch<void>(queryPath, {
      method: 'PATCH',
      body: JSON.stringify({
        is_deleted: true,
        deleted_at: nowIso,
      }),
    });
  } catch {
    // Fallback nếu schema bảng trên Supabase chưa tạo cột is_deleted / deleted_at
    await supabaseRestFetch<void>(queryPath, {
      method: 'DELETE',
    });
  }
}

/**
 * Thực thi chuỗi thao tác GHI (Insert / Update / Soft-Delete) theo cơ chế Transaction Coordinator:
 * Nếu có bước thất bại sẽ tự động kích hoạt compensating rollback và chuẩn hóa lỗi.
 */
export async function executeTransactionalBatch<T>(
  steps: Array<{
    execute: () => Promise<unknown>;
    rollback?: () => Promise<unknown>;
  }>,
  finalResult: () => Promise<T>
): Promise<T> {
  const completedRollbacks: Array<() => Promise<unknown>> = [];
  try {
    for (const step of steps) {
      await step.execute();
      if (step.rollback) {
        completedRollbacks.unshift(step.rollback);
      }
    }
    return await finalResult();
  } catch (err) {
    for (const rb of completedRollbacks) {
      await rb().catch(() => {});
    }
    throw err;
  }
}

/**
 * Maps a Supabase `companies` row to `CompanyUnit`
 */
export function mapSupabaseRowToCompany(row: SupabaseCompanyRow): CompanyUnit {
  const code = row.code || 'UNIT';
  const shortName = 'TS';
  return {
    id: String(row.id),
    code,
    name: row.name || 'Đơn vị Mặc định',
    shortName,
    logoUrl: row.logo_url || undefined,
    address: row.address || '',
    phone: row.phone || '',
    defaultLeaveQuota:
      row.default_leave_quota !== null && row.default_leave_quota !== undefined
        ? Number(row.default_leave_quota)
        : 12,
    isInitialized: Boolean(row.is_initialized),
  };
}

/**
 * Maps a Supabase `departments` row to `DepartmentGroup`
 */
export function mapSupabaseRowToDepartment(
  row: SupabaseDepartmentRow,
  index: number = 0
): DepartmentGroup {
  const rawDesc = row.description || '';
  let code = '';
  let color = DEPT_PALETTE[index % DEPT_PALETTE.length];
  let description = rawDesc;
  let sortOrder: number | undefined = undefined;
  let fallbackHeadcount: number | undefined = undefined;

  const sortMatch = description.match(/<!--SORT:(\d+)-->/);
  if (sortMatch) {
    sortOrder = Number(sortMatch[1]);
    description = description.replace(/<!--SORT:\d+-->/g, '').trim();
  }

  const hcMatch = description.match(/<!--HEADCOUNT:(\d+)-->/);
  if (hcMatch) {
    fallbackHeadcount = Number(hcMatch[1]);
    description = description.replace(/<!--HEADCOUNT:\d+-->/g, '').trim();
  }

  if (description.includes('|')) {
    const parts = description.split('|');
    code = parts[0] || '';
    if (parts[1] && parts[1].startsWith('#')) {
      color = parts[1];
    }
    description = parts.slice(2).join('|') || '';
  }

  if (!code) {
    const words = (row.name || 'PB')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    code =
      words.length >= 2
        ? words
            .map((w) => w[0])
            .join('')
            .toUpperCase()
            .slice(0, 5)
        : (row.name || 'PB').slice(0, 4).toUpperCase();
  }

  const headcount =
    row.headcount !== null &&
    row.headcount !== undefined &&
    Number.isFinite(Number(row.headcount))
      ? Math.max(0, Math.round(Number(row.headcount)))
      : fallbackHeadcount;

  return {
    id: String(row.id),
    companyId: row.company_id || null,
    name: row.name,
    code,
    color,
    description,
    sortOrder,
    ...(headcount !== undefined ? { headcount } : {}),
  };
}

/**
 * Maps a Supabase `positions` row to `PositionItem`
 */
export function mapSupabaseRowToPosition(row: SupabasePositionRow): PositionItem {
  return {
    id: String(row.id),
    companyId: row.company_id || null,
    name: row.name || 'Nhân viên',
    createdAt: row.created_at,
  };
}

export const APP_USER_META_STORAGE_KEY = 'hr_pro_app_user_meta_v1';

interface AppUserLocalMeta {
  status?: AccountStatus;
  department?: string;
}

function readAppUserMetaMap(): Record<string, AppUserLocalMeta> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(APP_USER_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, AppUserLocalMeta>)
      : {};
  } catch {
    return {};
  }
}

export function saveAppUserMetaFallback(
  id: string,
  username: string | undefined,
  meta: AppUserLocalMeta
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const current = readAppUserMetaMap();
    const mergedById = { ...(current[id] || {}), ...meta };
    current[id] = mergedById;
    if (username) {
      const key = `u:${username.trim().toLowerCase()}`;
      current[key] = { ...(current[key] || {}), ...meta };
    }
    window.localStorage.setItem(
      APP_USER_META_STORAGE_KEY,
      JSON.stringify(current)
    );
  } catch {
    // Ignore storage write errors
  }
}

export function getAppUserMetaFallback(
  id: string,
  username?: string
): AppUserLocalMeta {
  const map = readAppUserMetaMap();
  const byId = map[id] || {};
  const byUser = username ? map[`u:${username.trim().toLowerCase()}`] || {} : {};
  return { ...byUser, ...byId };
}

/**
 * Maps a Supabase `app_users` row to `UserAccount`
 */
export function mapSupabaseRowToAppUser(row: SupabaseAppUserRow): UserAccount {
  const cleanRole: UserRole = (row.role || '').trim() || 'user';
  const rowId = String(row.id);
  const localMeta = getAppUserMetaFallback(rowId, row.username);
  const resolvedStatus: AccountStatus =
    row.status === 'Đã khóa' || localMeta.status === 'Đã khóa'
      ? 'Đã khóa'
      : 'Hoạt động';
  const resolvedDepartment =
    (typeof row.department === 'string' && row.department.trim()) ||
    localMeta.department ||
    (cleanRole === 'admin' ? 'Quản trị Hệ thống' : 'Nhân viên Chấm công');

  return {
    id: rowId,
    username: row.username,
    password: row.password || '',
    fullName: row.full_name || row.username,
    role: cleanRole,
    status: resolvedStatus,
    companyId: row.company_id || null,
    employeeCode: row.username.toUpperCase(),
    department: resolvedDepartment,
    createdAt: row.created_at ? row.created_at.slice(0, 10) : '2026-11-13',
  };
}

export const EMP_SHORT_NAMES_STORAGE_KEY = 'hr_pro_emp_short_names_v1';

export function readEmployeeShortNameMap(): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(EMP_SHORT_NAMES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.trim()) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function getEmployeeShortNameFromStorage(emp: {
  id?: string | null;
  employeeCode?: string | null;
}): string {
  const map = readEmployeeShortNameMap();
  const codeKey = emp.employeeCode
    ? `code:${emp.employeeCode.trim().toUpperCase()}`
    : '';
  const idKey = emp.id ? `id:${String(emp.id).trim()}` : '';
  if (codeKey && map[codeKey]) return map[codeKey];
  if (idKey && map[idKey]) return map[idKey];
  // Also support legacy unprefixed keys if any
  const rawCode = emp.employeeCode ? emp.employeeCode.trim().toUpperCase() : '';
  const rawId = emp.id ? String(emp.id).trim() : '';
  if (rawCode && map[rawCode]) return map[rawCode];
  if (rawId && map[rawId]) return map[rawId];
  return '';
}

export function saveEmployeeShortNameToStorage(
  emp: { id?: string | null; employeeCode?: string | null },
  shortName?: string | null
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const map = readEmployeeShortNameMap();
    const clean = (shortName || '').trim();
    const codeKey = emp.employeeCode
      ? `code:${emp.employeeCode.trim().toUpperCase()}`
      : '';
    const idKey = emp.id ? `id:${String(emp.id).trim()}` : '';
    const rawCode = emp.employeeCode
      ? emp.employeeCode.trim().toUpperCase()
      : '';
    const rawId = emp.id ? String(emp.id).trim() : '';

    if (clean) {
      if (codeKey) map[codeKey] = clean;
      if (idKey) map[idKey] = clean;
    } else {
      if (codeKey) delete map[codeKey];
      if (idKey) delete map[idKey];
      if (rawCode) delete map[rawCode];
      if (rawId) delete map[rawId];
    }
    window.localStorage.setItem(
      EMP_SHORT_NAMES_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota errors
  }
}

const FAMILY_META_PREFIX = ' <!--FAMILY:';
const FAMILY_META_SUFFIX = '-->';
const OPENING_LEAVE_META_PREFIX = ' <!--LEAVE_OPENING:';
const OPENING_LEAVE_META_SUFFIX = '-->';
const SHORT_NAME_META_PREFIX = ' <!--SHORT_NAME:';
const SHORT_NAME_META_SUFFIX = '-->';
const RESIGN_META_PREFIX = ' <!--RESIGN_META:';
const RESIGN_META_SUFFIX = '-->';

export interface EmployeeOpeningLeaveMeta {
  carriedOverLeave?: number;
  openingUsedLeave?: number;
  shortName?: string;
  resignDate?: string;
  resignReason?: string;
}

export function packPhoneWithFamilyInfo(
  phone?: string | null,
  familyInfo?: string | null,
  openingBalances?: EmployeeOpeningLeaveMeta
): string | null {
  const cleanPhone = (phone || '').trim();
  const cleanFamily = (familyInfo || '').trim();
  const cleanShortName = (openingBalances?.shortName || '').trim();
  const cleanResignDate = (openingBalances?.resignDate || '').trim();
  const cleanResignReason = (openingBalances?.resignReason || '').trim();

  const openingPayload: { c?: number; u?: number } = {};
  if (
    typeof openingBalances?.carriedOverLeave === 'number' &&
    Number.isFinite(openingBalances.carriedOverLeave)
  ) {
    openingPayload.c = Number(openingBalances.carriedOverLeave.toFixed(2));
  }
  if (
    typeof openingBalances?.openingUsedLeave === 'number' &&
    Number.isFinite(openingBalances.openingUsedLeave)
  ) {
    openingPayload.u = Number(openingBalances.openingUsedLeave.toFixed(2));
  }
  const hasOpeningMeta = Object.keys(openingPayload).length > 0;

  const resignPayload: { d?: string; r?: string } = {};
  if (cleanResignDate) resignPayload.d = cleanResignDate;
  if (cleanResignReason) resignPayload.r = cleanResignReason;
  const hasResignMeta = Object.keys(resignPayload).length > 0;

  if (
    !cleanPhone &&
    !cleanFamily &&
    !hasOpeningMeta &&
    !cleanShortName &&
    !hasResignMeta
  ) {
    return null;
  }

  let packed = cleanPhone;
  if (cleanFamily) {
    packed += `${FAMILY_META_PREFIX}${cleanFamily}${FAMILY_META_SUFFIX}`;
  }
  if (hasOpeningMeta) {
    packed += `${OPENING_LEAVE_META_PREFIX}${JSON.stringify(
      openingPayload
    )}${OPENING_LEAVE_META_SUFFIX}`;
  }
  if (cleanShortName) {
    packed += `${SHORT_NAME_META_PREFIX}${cleanShortName}${SHORT_NAME_META_SUFFIX}`;
  }
  if (hasResignMeta) {
    packed += `${RESIGN_META_PREFIX}${JSON.stringify(
      resignPayload
    )}${RESIGN_META_SUFFIX}`;
  }
  return packed;
}

export function unpackPhoneWithFamilyInfo(rawPhone?: string | null): {
  phone: string;
  familyInfo: string;
  carriedOverLeave?: number;
  openingUsedLeave?: number;
  shortName?: string;
  resignDate?: string;
  resignReason?: string;
} {
  if (!rawPhone) return { phone: '', familyInfo: '' };

  let working = rawPhone;
  let carriedOverLeave: number | undefined;
  let openingUsedLeave: number | undefined;
  let shortName: string | undefined;
  let resignDate: string | undefined;
  let resignReason: string | undefined;

  const resignMatch = working.match(
    /\s*<!--RESIGN_META:([\s\S]*?)-->/
  );
  if (resignMatch) {
    try {
      const parsed = JSON.parse(resignMatch[1]) as {
        d?: unknown;
        r?: unknown;
      };
      if (typeof parsed?.d === 'string' && parsed.d.trim()) {
        resignDate = parsed.d.trim();
      }
      if (typeof parsed?.r === 'string' && parsed.r.trim()) {
        resignReason = parsed.r.trim();
      }
    } catch {
      // Ignore malformed resign metadata
    }
    working = working.replace(resignMatch[0], '');
  }

  const shortNameMatch = working.match(
    /\s*<!--SHORT_NAME:([\s\S]*?)-->/
  );
  if (shortNameMatch) {
    const extracted = shortNameMatch[1].trim();
    if (extracted) {
      shortName = extracted;
    }
    working = working.replace(shortNameMatch[0], '');
  }

  const openingMatch = working.match(
    /\s*<!--LEAVE_OPENING:([\s\S]*?)-->/
  );
  if (openingMatch) {
    try {
      const parsed = JSON.parse(openingMatch[1]) as {
        c?: unknown;
        u?: unknown;
      };
      if (typeof parsed?.c === 'number' && Number.isFinite(parsed.c)) {
        carriedOverLeave = parsed.c;
      }
      if (typeof parsed?.u === 'number' && Number.isFinite(parsed.u)) {
        openingUsedLeave = parsed.u;
      }
    } catch {
      // Ignore malformed metadata
    }
    working = working.replace(openingMatch[0], '');
  }

  const idx = working.indexOf(FAMILY_META_PREFIX);
  if (idx === -1) {
    return {
      phone: working.trim(),
      familyInfo: '',
      ...(carriedOverLeave !== undefined ? { carriedOverLeave } : {}),
      ...(openingUsedLeave !== undefined ? { openingUsedLeave } : {}),
      ...(shortName ? { shortName } : {}),
      ...(resignDate ? { resignDate } : {}),
      ...(resignReason ? { resignReason } : {}),
    };
  }
  const phone = working.slice(0, idx).trim();
  const familyInfo = working
    .slice(
      idx + FAMILY_META_PREFIX.length,
      working.endsWith(FAMILY_META_SUFFIX)
        ? working.length - FAMILY_META_SUFFIX.length
        : undefined
    )
    .trim();
  return {
    phone,
    familyInfo,
    ...(carriedOverLeave !== undefined ? { carriedOverLeave } : {}),
    ...(openingUsedLeave !== undefined ? { openingUsedLeave } : {}),
    ...(shortName ? { shortName } : {}),
    ...(resignDate ? { resignDate } : {}),
    ...(resignReason ? { resignReason } : {}),
  };
}

/**
 * Maps a Supabase `employees` row to our frontend `Employee` model
 */
export function mapSupabaseRowToEmployee(row: SupabaseEmployeeRow): Employee {
  const fullName = row.full_name || 'Nhân sự';
  const parts = fullName.trim().split(' ').filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[parts.length - 2][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : fullName.slice(0, 2).toUpperCase();

  const {
    phone,
    familyInfo,
    carriedOverLeave: unpackedCarriedOver,
    openingUsedLeave: unpackedOpeningUsed,
    shortName: unpackedShortName,
    resignDate: unpackedResignDate,
    resignReason: unpackedResignReason,
  } = unpackPhoneWithFamilyInfo(row.phone);

  const carriedOverLeave =
    row.carried_over_leave !== null && row.carried_over_leave !== undefined
      ? Number(row.carried_over_leave)
      : unpackedCarriedOver;
  const openingUsedLeave =
    row.opening_used_leave !== null && row.opening_used_leave !== undefined
      ? Number(row.opening_used_leave)
      : unpackedOpeningUsed;
  const resolvedShortName =
    (row.short_name || '').trim() ||
    unpackedShortName ||
    getEmployeeShortNameFromStorage({
      id: String(row.id),
      employeeCode: row.employee_code,
    });
  const resolvedResignDate =
    (row.resign_date || '').trim() || unpackedResignDate || '';
  const resolvedResignReason =
    (row.resign_reason || '').trim() || unpackedResignReason || '';

  return {
    id: String(row.id),
    companyId: row.company_id || null,
    employeeCode: row.employee_code || 'NV000',
    fullName,
    ...(resolvedShortName ? { shortName: resolvedShortName } : {}),
    dob: row.dob || '',
    gender: (row.gender as Gender) || '',
    cccd: row.cccd || '',
    cccdDate: row.cccd_date || '',
    phone,
    familyInfo,
    address: row.address || '',
    department: row.department || '',
    position: row.position || '',
    joinDate: row.join_date || '',
    join_date: row.join_date || '',
    standardAnnualLeave:
      row.annual_leave_quota !== null && row.annual_leave_quota !== undefined
        ? Number(row.annual_leave_quota)
        : 12,
    ...(carriedOverLeave !== undefined ? { carriedOverLeave } : {}),
    ...(openingUsedLeave !== undefined ? { openingUsedLeave } : {}),
    status: (row.status as WorkStatus) || 'Đang làm việc',
    ...(resolvedResignDate ? { resignDate: resolvedResignDate } : {}),
    ...(resolvedResignReason ? { resignReason: resolvedResignReason } : {}),
    avatarUrl:
      row.avatar_url || createAvatarSvgDataUri(initials, '#0F232E', '#0D9488'),
  };
}

const FALLBACK_META_PREFIX = ' <!--HR_META:';
const FALLBACK_META_SUFFIX = '-->';

interface FallbackLeaveMeta {
  paperStatus?: 'Chưa có' | 'Đã có';
  attachmentUrl?: string;
  endDate?: string;
}

function packReasonWithFallbackMeta(
  cleanReason: string,
  meta: FallbackLeaveMeta
): string {
  const payload: FallbackLeaveMeta = {};
  if (meta.paperStatus) payload.paperStatus = meta.paperStatus;
  if (meta.attachmentUrl) payload.attachmentUrl = meta.attachmentUrl;
  if (meta.endDate) payload.endDate = meta.endDate;
  if (Object.keys(payload).length === 0) return cleanReason;
  return `${cleanReason}${FALLBACK_META_PREFIX}${JSON.stringify(payload)}${FALLBACK_META_SUFFIX}`;
}

function unpackReasonWithFallbackMeta(rawReason?: string | null): {
  cleanReason: string;
  meta: FallbackLeaveMeta;
} {
  if (!rawReason) return { cleanReason: '', meta: {} };
  const idx = rawReason.indexOf(FALLBACK_META_PREFIX);
  if (idx === -1) {
    return { cleanReason: rawReason, meta: {} };
  }
  const cleanReason = rawReason.slice(0, idx);
  const jsonPart = rawReason.slice(
    idx + FALLBACK_META_PREFIX.length,
    rawReason.endsWith(FALLBACK_META_SUFFIX)
      ? rawReason.length - FALLBACK_META_SUFFIX.length
      : undefined
  );
  try {
    const parsed = JSON.parse(jsonPart) as FallbackLeaveMeta;
    return { cleanReason, meta: parsed || {} };
  } catch {
    return { cleanReason: rawReason, meta: {} };
  }
}

/**
 * Encodes `type`, optional `regimeSubtype`, and optional `paperStatus` into `leave_type` column
 */
export function encodeLeaveTypeForDb(
  type: LeaveRecordType,
  regimeSubtype?: RegimeSubtype,
  paperStatus?: 'Chưa có' | 'Đã có',
  symbolCode?: string
): string {
  const sub = type === 'regime_leave' && regimeSubtype ? regimeSubtype : '';
  const cleanCode = (symbolCode || '').trim().toUpperCase();
  if (cleanCode) {
    return `${type}|${sub}|${paperStatus || 'Chưa có'}|${cleanCode}`;
  }
  if (paperStatus) {
    return `${type}|${sub}|${paperStatus}`;
  }
  if (sub) {
    return `${type}|${sub}`;
  }
  return type;
}

/**
 * Decodes `leave_type` column from Supabase into `{ type, regimeSubtype, encodedPaperStatus, symbolCode }`
 */
export function decodeLeaveTypeFromDb(rawType: string): {
  type: LeaveRecordType;
  regimeSubtype?: RegimeSubtype;
  encodedPaperStatus?: 'Chưa có' | 'Đã có';
  symbolCode?: string;
} {
  if (!rawType) return { type: 'annual_leave' };
  const parts = rawType.split('|');
  const baseType = parts[0];
  const subPart = parts[1] as RegimeSubtype | undefined;
  const statusPart = parts[2] as 'Chưa có' | 'Đã có' | undefined;
  const symbolPart = parts[3] ? parts[3].trim().toUpperCase() : undefined;
  const encodedPaperStatus =
    statusPart === 'Đã có' || statusPart === 'Chưa có' ? statusPart : undefined;

  if (
    baseType === 'annual_leave' ||
    baseType === 'unpaid_leave' ||
    baseType === 'regime_leave' ||
    baseType === 'late_early'
  ) {
    return {
      type: baseType,
      regimeSubtype:
        baseType === 'regime_leave'
          ? subPart || 'Ốm đau / Viện phí'
          : undefined,
      encodedPaperStatus,
      symbolCode: symbolPart || undefined,
    };
  }
  const lower = rawType.toLowerCase();
  if (lower.includes('muộn') || lower.includes('sớm') || lower.includes('late')) {
    return { type: 'late_early', encodedPaperStatus, symbolCode: symbolPart || undefined };
  }
  if (lower.includes('không lương') || lower.includes('unpaid')) {
    return { type: 'unpaid_leave', encodedPaperStatus, symbolCode: symbolPart || undefined };
  }
  if (lower.includes('chế độ') || lower.includes('ốm') || lower.includes('thai sản')) {
    return {
      type: 'regime_leave',
      regimeSubtype: 'Ốm đau / Viện phí',
      encodedPaperStatus,
      symbolCode: symbolPart || undefined,
    };
  }
  return { type: 'annual_leave', encodedPaperStatus, symbolCode: symbolPart || undefined };
}

/**
 * Maps a Supabase `leave_logs` row to our frontend `LeaveRecord` model
 */
export function mapSupabaseRowToLeaveRecord(
  row: SupabaseLeaveLogRow,
  empMap?: Map<string, Employee>
): LeaveRecord {
  const { type, regimeSubtype, encodedPaperStatus, symbolCode } = decodeLeaveTypeFromDb(
    row.leave_type
  );
  const { cleanReason, meta: reasonMeta } = unpackReasonWithFallbackMeta(
    row.reason
  );
  const emp = empMap?.get(String(row.employee_id));
  const meta = LEAVE_TYPE_META[type];
  const resolvedAttachmentUrl =
    row.proof_image_url || reasonMeta.attachmentUrl || undefined;
  const resolvedStartDate = row.start_date;
  const resolvedEndDate =
    row.end_date || reasonMeta.endDate || row.start_date;
  const resolvedPaperStatus: 'Chưa có' | 'Đã có' =
    (row.paper_status as 'Chưa có' | 'Đã có') ||
    encodedPaperStatus ||
    reasonMeta.paperStatus ||
    (resolvedAttachmentUrl ? 'Đã có' : 'Chưa có');

  return {
    id: String(row.id),
    employeeId: String(row.employee_id),
    type,
    ...(symbolCode ? { symbolCode } : {}),
    regimeSubtype,
    startDate: resolvedStartDate,
    endDate: resolvedEndDate,
    amount: Number(row.duration || 0),
    reason: cleanReason,
    attachmentUrl: resolvedAttachmentUrl,
    attachmentTitle: resolvedAttachmentUrl
      ? `${meta.shortLabel} - ${emp ? emp.fullName : ''} (${formatDateVN(resolvedStartDate)})`
      : undefined,
    paperStatus: resolvedPaperStatus,
    createdAt: row.created_at ? row.created_at.slice(0, 10) : resolvedStartDate,
    approvedBy: 'Quản trị viên',
  };
}

/**
 * Authenticates a user directly against the `app_users` table on Supabase
 */
export async function authenticateAppUserInSupabase(
  usernameInput: string,
  passwordInput: string
): Promise<UserAccount | null> {
  const cleanUser = usernameInput.trim();
  if (!cleanUser) return null;

  const rows = await fetchAppUserRowsFromSupabase(
    `&username=ilike.${encodeURIComponent(cleanUser)}`
  );

  if (!rows || rows.length === 0) {
    return null;
  }

  const matched = rows.find((r) => r.password === passwordInput);
  if (!matched) {
    return null;
  }

  return mapSupabaseRowToAppUser(matched);
}

/**
 * Compresses an image File on the client browser using HTML5 Canvas:
 * - Resizes width to at most `maxWidth` (default 1000px) while preserving aspect ratio
 * - Encodes as `image/jpeg` at `quality` (default 0.7), reducing 3-5MB photos to ~70KB-120KB
 */
export async function compressImageClientSide(
  file: File,
  maxWidth: number = 1000,
  quality: number = 0.7
): Promise<{
  compressedFile: File;
  dataUrl: string;
  compressedSizeKB: number;
  originalSizeKB: number;
}> {
  const originalSizeKB = Math.max(1, Math.round(file.size / 1024));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = (err) => reject(err);
    reader.onload = () => {
      const srcDataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = (err) => reject(err);
      img.onload = () => {
        try {
          let targetWidth = img.naturalWidth || img.width || maxWidth;
          let targetHeight = img.naturalHeight || img.height || maxWidth;

          if (targetWidth > maxWidth) {
            targetHeight = Math.max(
              1,
              Math.round((targetHeight * maxWidth) / targetWidth)
            );
            targetWidth = maxWidth;
          }

          const canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas 2D context not available');
          }

          // Fill white background so transparent PNGs render cleanly in JPEG
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

          const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);

          canvas.toBlob(
            (blob) => {
              if (!blob) {
                const approxBytes = Math.round(
                  ((compressedDataUrl.length -
                    'data:image/jpeg;base64,'.length) *
                    3) /
                    4
                );
                const fallbackSizeKB = Math.max(
                  1,
                  Math.round(approxBytes / 1024)
                );
                resolve({
                  compressedFile: file,
                  dataUrl: compressedDataUrl,
                  compressedSizeKB: fallbackSizeKB,
                  originalSizeKB,
                });
                return;
              }

              const baseName =
                file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') ||
                'giay_phep';
              const compressedFile = new File([blob], `${baseName}.jpg`, {
                type: 'image/jpeg',
                lastModified: Date.now(),
              });
              const compressedSizeKB = Math.max(1, Math.round(blob.size / 1024));

              resolve({
                compressedFile,
                dataUrl: compressedDataUrl,
                compressedSizeKB,
                originalSizeKB,
              });
            },
            'image/jpeg',
            quality
          );
        } catch (err) {
          reject(err);
        }
      };
      img.src = srcDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Deletes an uploaded image from Supabase Storage bucket `hr-images` if the URL points to the bucket
 */
export async function deleteImageFromHrBucket(publicUrl?: string): Promise<void> {
  if (!publicUrl) return;
  const marker = `/storage/v1/object/public/${HR_IMAGES_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return;
  const objectPath = publicUrl.slice(idx + marker.length);
  if (!objectPath) return;

  try {
    await fetch(`${SUPABASE_URL}/storage/v1/object/${HR_IMAGES_BUCKET}/${objectPath}`, {
      method: 'DELETE',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
    });
  } catch {
    // Ignore storage delete errors
  }
}

/**
 * Uploads an image File (avatar, leave proof photo, or company logo) to Supabase Storage bucket `hr-images`
 * using pure fetch and returns its Public URL. Automatically compresses the image via HTML5 Canvas first.
 * Falls back to the compressed Data URI if storage upload fails.
 */
export async function uploadImageToHrBucket(
  file: File,
  folder: 'avatars' | 'proofs' | 'logos' | 'st-products',
  alreadyCompressed: boolean = false,
  precomputedDataUrl: string = ''
): Promise<string> {
  const maxWidth = folder === 'proofs' || folder === 'st-products' ? 1000 : 600;
  const quality = 0.7;

  let targetFile = file;
  let fallbackDataUrl = precomputedDataUrl;

  if (!alreadyCompressed) {
    try {
      const compressed = await compressImageClientSide(file, maxWidth, quality);
      targetFile = compressed.compressedFile;
      fallbackDataUrl = compressed.dataUrl;
    } catch {
      // If compression fails on an unusual format, proceed with original file
    }
  }

  try {
    const ext = (targetFile.name.split('.').pop() || 'jpg').replace(
      /[^a-zA-Z0-9]/g,
      ''
    );
    const safeName = `${folder}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;

    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${HR_IMAGES_BUCKET}/${safeName}`;
    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': targetFile.type || 'image/jpeg',
        'x-upsert': 'true',
      },
      body: targetFile,
    });

    if (!res.ok) {
      throw new Error(`Storage upload failed (${res.status})`);
    }

    return `${SUPABASE_URL}/storage/v1/object/public/${HR_IMAGES_BUCKET}/${safeName}`;
  } catch {
    // Fallback to compressed Data URI for image upload
  }

  if (fallbackDataUrl) {
    return fallbackDataUrl;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(targetFile);
  });
}

let initPromise: Promise<{
  companies: CompanyUnit[];
  departments: DepartmentGroup[];
  positions: PositionItem[];
  accounts: UserAccount[];
  employees: Employee[];
  records: LeaveRecord[];
  isInitialized: boolean;
  connected: boolean;
}> | null = null;

/**
 * Helper to seed INITIAL_EMPLOYEES and INITIAL_LEAVE_RECORDS into Supabase
 */
export async function seedInitialDataToSupabase(
  companyId?: string | null
): Promise<{
  employees: Employee[];
  records: LeaveRecord[];
}> {
  const seedEmpPayloads = INITIAL_EMPLOYEES.map((emp) => ({
    employee_code: emp.employeeCode,
    full_name: emp.fullName,
    dob: emp.dob || null,
    gender: emp.gender || null,
    cccd: emp.cccd || null,
    cccd_date: emp.cccdDate || null,
    phone: emp.phone || null,
    address: emp.address || null,
    department: emp.department || null,
    position: emp.position || null,
    join_date: emp.joinDate || null,
    avatar_url: emp.avatarUrl || null,
    annual_leave_quota: emp.standardAnnualLeave,
    status: emp.status,
    company_id: companyId || null,
  }));

  const insertedEmps = await supabaseRestFetch<SupabaseEmployeeRow[]>(
    `employees?select=${EMPLOYEES_LEGACY_COLUMNS}`,
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(seedEmpPayloads),
    }
  );

  const sortedEmpRows = (insertedEmps || []).sort((a, b) =>
    (a.employee_code || '').localeCompare(b.employee_code || '')
  );

  const employees = sortedEmpRows.map(mapSupabaseRowToEmployee);
  const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));

  const codeToSupabaseId = new Map<string, string>();
  for (const e of employees) {
    codeToSupabaseId.set(e.employeeCode, e.id);
  }

  let finalLogRows: SupabaseLeaveLogRow[] = [];
  if (employees.length > 0) {
    const oldIdToCode = new Map<string, string>(
      INITIAL_EMPLOYEES.map((e) => [e.id, e.employeeCode])
    );

    const seedLogPayloads = INITIAL_LEAVE_RECORDS.map((rec) => {
      const code = oldIdToCode.get(rec.employeeId);
      const targetEmpId =
        (code && codeToSupabaseId.get(code)) || employees[0].id;
      return {
        employee_id: targetEmpId,
        leave_type: encodeLeaveTypeForDb(rec.type, rec.regimeSubtype),
        start_date: rec.startDate,
        end_date: rec.endDate,
        duration: rec.amount,
        reason: rec.reason,
        proof_image_url: rec.attachmentUrl || null,
      };
    });

    const insertedLogs = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?select=${LEAVE_LOGS_STANDARD_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(seedLogPayloads),
      }
    );

    if (insertedLogs) {
      finalLogRows = insertedLogs;
    }
  }

  const records = finalLogRows.map((row) =>
    mapSupabaseRowToLeaveRecord(row, empMap)
  );

  invalidateHrCache('employees');
  invalidateHrCache('leaves');
  setCache(HR_CACHE_KEYS.EMPLOYEES, employees, true);
  setCache(HR_CACHE_KEYS.LEAVES_ALL, records, true);

  return { employees, records };
}

/**
 * Loads `companies`, `departments`, `positions`, `app_users`, `employees`, and `leave_logs` from Supabase.
 * Strictly treats Supabase as the Single Source of Truth with SWR appCache hydration.
 */
export async function loadOrSeedSupabaseData(
  _localInitializedFlag: boolean = true,
  options?: { force?: boolean }
): Promise<{
  companies: CompanyUnit[];
  departments: DepartmentGroup[];
  positions: PositionItem[];
  accounts: UserAccount[];
  employees: Employee[];
  records: LeaveRecord[];
  isInitialized: boolean;
  connected: boolean;
}> {
  if (initPromise && !options?.force) return initPromise;

  const runBootstrap = async () => {
    const compGen = getCacheGeneration(HR_CACHE_KEYS.COMPANIES);
    const deptGen = getCacheGeneration(HR_CACHE_KEYS.DEPARTMENTS);
    const posGen = getCacheGeneration(HR_CACHE_KEYS.POSITIONS);
    const accGen = getCacheGeneration(HR_CACHE_KEYS.ACCOUNTS);
    const empGen = getCacheGeneration(HR_CACHE_KEYS.EMPLOYEES);
    const leaveGen = getCacheGeneration(HR_CACHE_KEYS.LEAVES_ALL);

    try {
      const [compRows, deptRows, posRows, userRows, empRows, logRows] =
        await Promise.all([
          supabaseRestFetch<SupabaseCompanyRow[]>(
            `companies?select=${COMPANIES_SELECT_COLUMNS}&order=created_at.asc`
          ).catch(() => [] as SupabaseCompanyRow[]),
          fetchDepartmentRowsFromSupabase().catch(
            () => [] as SupabaseDepartmentRow[]
          ),
          supabaseRestFetch<SupabasePositionRow[]>(
            `positions?select=${POSITIONS_SELECT_COLUMNS}&order=created_at.asc`
          ).catch(() => [] as SupabasePositionRow[]),
          fetchAppUserRowsFromSupabase('&order=created_at.asc').catch(
            () => [] as SupabaseAppUserRow[]
          ),
          fetchEmployeeRowsFromSupabase(),
          fetchLeaveLogRowsFromSupabase().catch(
            () => [] as SupabaseLeaveLogRow[]
          ),
        ]);

      // 1. Companies & is_initialized check
      let companies = (compRows || []).map(mapSupabaseRowToCompany);
      if (companies.length === 0) {
        const createdComp = await createCompanyInSupabase({
          code: 'HRPRO-HQ',
          name: 'Công ty Mặc định',
          shortName: 'HR',
          address: 'Việt Nam',
          phone: '',
          defaultLeaveQuota: 12,
          isInitialized: true,
        }).catch(() => INITIAL_COMPANY_UNITS[0]);
        companies = [createdComp];
      }

      // Ensure all companies have is_initialized = true on Supabase if not yet set
      if (!companies.some((c) => c.isInitialized === true)) {
        await supabaseRestFetch<void>('companies?id=not.is.null', {
          method: 'PATCH',
          body: JSON.stringify({ is_initialized: true }),
        }).catch(() => {});
        companies = companies.map((c) => ({ ...c, isInitialized: true }));
      }

      // 2. Accounts (`app_users`)
      const accounts =
        userRows && userRows.length > 0
          ? userRows.map(mapSupabaseRowToAppUser)
          : INITIAL_USER_ACCOUNTS;

      // 3. Employees & Leave Logs — Strictly use Supabase as Single Source of Truth
      const employees = (empRows || []).map(mapSupabaseRowToEmployee);
      const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
      const records = (logRows || []).map((row) =>
        mapSupabaseRowToLeaveRecord(row, empMap)
      );

      // 4. Departments (`departments`)
      const departments = (deptRows || []).map((r, i) =>
        mapSupabaseRowToDepartment(r, i)
      );

      // 5. Positions (`positions` table, seeded with 4 default positions if empty)
      let positions: PositionItem[] = [];
      if (posRows && posRows.length > 0) {
        positions = posRows.map(mapSupabaseRowToPosition);
      } else {
        try {
          const seedPosPayloads = INITIAL_POSITIONS.map((p) => ({
            company_id: companies[0]?.id || null,
            name: p.name,
          }));
          const insertedPos = await supabaseRestFetch<SupabasePositionRow[]>(
            `positions?select=${POSITIONS_SELECT_COLUMNS}`,
            {
              method: 'POST',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify(seedPosPayloads),
            }
          );
          positions =
            insertedPos && insertedPos.length > 0
              ? insertedPos.map(mapSupabaseRowToPosition)
              : INITIAL_POSITIONS;
        } catch {
          positions = INITIAL_POSITIONS;
        }
      }

      if (getCacheGeneration(HR_CACHE_KEYS.COMPANIES) === compGen) {
        setCache(HR_CACHE_KEYS.COMPANIES, companies, true);
      }
      if (getCacheGeneration(HR_CACHE_KEYS.DEPARTMENTS) === deptGen) {
        setCache(HR_CACHE_KEYS.DEPARTMENTS, departments, true);
      }
      if (getCacheGeneration(HR_CACHE_KEYS.POSITIONS) === posGen) {
        setCache(HR_CACHE_KEYS.POSITIONS, positions, true);
      }
      if (getCacheGeneration(HR_CACHE_KEYS.ACCOUNTS) === accGen) {
        setCache(HR_CACHE_KEYS.ACCOUNTS, accounts, true);
      }
      if (getCacheGeneration(HR_CACHE_KEYS.EMPLOYEES) === empGen) {
        setCache(HR_CACHE_KEYS.EMPLOYEES, employees, true);
      }
      if (getCacheGeneration(HR_CACHE_KEYS.LEAVES_ALL) === leaveGen) {
        setCache(HR_CACHE_KEYS.LEAVES_ALL, records, true);
      }

      return {
        companies,
        departments,
        positions,
        accounts,
        employees,
        records,
        isInitialized: true,
        connected: true,
      };
    } catch {
      return {
        companies: getCachedCompanies() || INITIAL_COMPANY_UNITS,
        departments: getCachedDepartments() || [],
        positions: getCachedPositions() || INITIAL_POSITIONS,
        accounts: getCachedAccounts() || INITIAL_USER_ACCOUNTS,
        employees: getCachedEmployees() || [],
        records: getCachedLeaveLogs() || [],
        isInitialized: true,
        connected: false,
      };
    } finally {
      if (!options?.force) {
        initPromise = null;
      }
    }
  };

  if (options?.force) {
    return runBootstrap();
  }

  const currentPromise = dedupeCacheFetch('hr:bootstrap_all', runBootstrap);
  initPromise = currentPromise;
  return currentPromise;
}

/* ============================================================================
   COMPANIES CRUD (`companies` table)
============================================================================ */
export async function createCompanyInSupabase(
  unit: Omit<CompanyUnit, 'id'>
): Promise<CompanyUnit> {
  const payload = {
    code: unit.code || `UNIT-${Date.now().toString().slice(-4)}`,
    name: unit.name,
    logo_url: unit.logoUrl || null,
    address: unit.address || null,
    phone: unit.phone || null,
    default_leave_quota: unit.defaultLeaveQuota ?? 12,
    is_initialized: true,
  };

  const rows = await supabaseRestFetch<SupabaseCompanyRow[]>(
    `companies?select=${COMPANIES_SELECT_COLUMNS}`,
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify([payload]),
    }
  );

  if (!rows || rows.length === 0) {
    throw new Error('Failed to create company in Supabase');
  }

  invalidateHrCache('companies');
  return mapSupabaseRowToCompany(rows[0]);
}

export async function updateCompanyInSupabase(
  id: string,
  updates: Partial<Omit<CompanyUnit, 'id'>>
): Promise<CompanyUnit> {
  const payload: Record<string, unknown> = {};
  if (updates.code !== undefined) payload.code = updates.code;
  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.logoUrl !== undefined) payload.logo_url = updates.logoUrl || null;
  if (updates.address !== undefined) payload.address = updates.address;
  if (updates.phone !== undefined) payload.phone = updates.phone;
  if (updates.defaultLeaveQuota !== undefined) {
    payload.default_leave_quota = updates.defaultLeaveQuota;
  }
  if (updates.isInitialized !== undefined) {
    payload.is_initialized = updates.isInitialized;
  }

  const rows = await supabaseRestFetch<SupabaseCompanyRow[]>(
    `companies?id=eq.${encodeURIComponent(id)}&select=${COMPANIES_SELECT_COLUMNS}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }
  );

  if (!rows || rows.length === 0) {
    throw new Error('Failed to update company in Supabase');
  }

  invalidateHrCache('companies');
  return mapSupabaseRowToCompany(rows[0]);
}

export async function deleteCompanyFromSupabase(id: string): Promise<void> {
  await softDeleteInSupabase(`companies?id=eq.${encodeURIComponent(id)}`);
  invalidateHrCache('companies');
}

/* ============================================================================
   DEPARTMENTS CRUD (`departments` table)
============================================================================ */
export async function createDepartmentInSupabase(
  grp: Omit<DepartmentGroup, 'id'>,
  companyId?: string | null
): Promise<DepartmentGroup> {
  const sortSuffix =
    grp.sortOrder !== undefined ? `<!--SORT:${grp.sortOrder}-->` : '';
  const hasHeadcount =
    typeof grp.headcount === 'number' && Number.isFinite(grp.headcount);
  const normalizedHeadcount = hasHeadcount
    ? Math.max(0, Math.round(Number(grp.headcount)))
    : undefined;
  const baseDescription = `${grp.code || ''}|${grp.color || '#0D9488'}|${grp.description || ''}${sortSuffix}`;
  const payload: Record<string, unknown> = {
    company_id: grp.companyId || companyId || null,
    name: grp.name,
    description: baseDescription,
    ...(normalizedHeadcount !== undefined
      ? { headcount: normalizedHeadcount }
      : {}),
  };

  let rows: SupabaseDepartmentRow[];
  try {
    rows = await supabaseRestFetch<SupabaseDepartmentRow[]>(
      `departments?select=${DEPARTMENTS_FULL_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([payload]),
      }
    );
  } catch (err) {
    if (normalizedHeadcount === undefined) throw err;
    const fallbackPayload = {
      company_id: grp.companyId || companyId || null,
      name: grp.name,
      description: `${baseDescription}<!--HEADCOUNT:${normalizedHeadcount}-->`,
    };
    rows = await supabaseRestFetch<SupabaseDepartmentRow[]>(
      `departments?select=${DEPARTMENTS_LEGACY_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([fallbackPayload]),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to create department in Supabase');
  }

  invalidateHrCache('departments');
  return mapSupabaseRowToDepartment(rows[0], 0);
}

export async function updateDepartmentInSupabase(
  id: string,
  grp: Omit<DepartmentGroup, 'id'>,
  companyId?: string | null
): Promise<DepartmentGroup> {
  const sortSuffix =
    grp.sortOrder !== undefined ? `<!--SORT:${grp.sortOrder}-->` : '';
  const hasHeadcount =
    typeof grp.headcount === 'number' && Number.isFinite(grp.headcount);
  const normalizedHeadcount = hasHeadcount
    ? Math.max(0, Math.round(Number(grp.headcount)))
    : undefined;
  const baseDescription = `${grp.code || ''}|${grp.color || '#0D9488'}|${grp.description || ''}${sortSuffix}`;
  const payload: Record<string, unknown> = {
    company_id: grp.companyId || companyId || null,
    name: grp.name,
    description: baseDescription,
    ...(normalizedHeadcount !== undefined
      ? { headcount: normalizedHeadcount }
      : {}),
  };

  let rows: SupabaseDepartmentRow[];
  try {
    rows = await supabaseRestFetch<SupabaseDepartmentRow[]>(
      `departments?id=eq.${encodeURIComponent(id)}&select=${DEPARTMENTS_FULL_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload),
      }
    );
  } catch (err) {
    if (normalizedHeadcount === undefined) throw err;
    const fallbackPayload = {
      company_id: grp.companyId || companyId || null,
      name: grp.name,
      description: `${baseDescription}<!--HEADCOUNT:${normalizedHeadcount}-->`,
    };
    rows = await supabaseRestFetch<SupabaseDepartmentRow[]>(
      `departments?id=eq.${encodeURIComponent(id)}&select=${DEPARTMENTS_LEGACY_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(fallbackPayload),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to update department in Supabase');
  }

  invalidateHrCache('departments');
  return mapSupabaseRowToDepartment(rows[0], 0);
}

export async function fetchDepartmentsAndEmployeesFromSupabase(): Promise<{
  departments: DepartmentGroup[];
  employees: Employee[];
}> {
  return dedupeCacheFetch('hr:dept_and_emp', async () => {
    const deptGen = getCacheGeneration(HR_CACHE_KEYS.DEPARTMENTS);
    const empGen = getCacheGeneration(HR_CACHE_KEYS.EMPLOYEES);

    const [deptRows, empRows] = await Promise.all([
      fetchDepartmentRowsFromSupabase(),
      fetchEmployeeRowsFromSupabase(),
    ]);

    const departments = (deptRows || []).map((r, i) =>
      mapSupabaseRowToDepartment(r, i)
    );
    const employees = (empRows || []).map(mapSupabaseRowToEmployee);

    if (getCacheGeneration(HR_CACHE_KEYS.DEPARTMENTS) === deptGen) {
      setCache(HR_CACHE_KEYS.DEPARTMENTS, departments, true);
    }
    if (getCacheGeneration(HR_CACHE_KEYS.EMPLOYEES) === empGen) {
      setCache(HR_CACHE_KEYS.EMPLOYEES, employees, true);
    }

    return { departments, employees };
  });
}

export async function fetchHrOrgSnapshotFromSupabase(): Promise<{
  companies: CompanyUnit[];
  departments: DepartmentGroup[];
  positions: PositionItem[];
  accounts: UserAccount[];
  employees: Employee[];
}> {
  return dedupeCacheFetch('hr:org_snapshot', async () => {
    const compGen = getCacheGeneration(HR_CACHE_KEYS.COMPANIES);
    const deptGen = getCacheGeneration(HR_CACHE_KEYS.DEPARTMENTS);
    const posGen = getCacheGeneration(HR_CACHE_KEYS.POSITIONS);
    const accGen = getCacheGeneration(HR_CACHE_KEYS.ACCOUNTS);
    const empGen = getCacheGeneration(HR_CACHE_KEYS.EMPLOYEES);

    const [compRows, deptRows, posRows, userRows, empRows] = await Promise.all([
      supabaseRestFetch<SupabaseCompanyRow[]>(
        `companies?select=${COMPANIES_SELECT_COLUMNS}&order=created_at.asc`
      ),
      fetchDepartmentRowsFromSupabase(),
      supabaseRestFetch<SupabasePositionRow[]>(
        `positions?select=${POSITIONS_SELECT_COLUMNS}&order=created_at.asc`
      ),
      fetchAppUserRowsFromSupabase('&order=created_at.asc'),
      fetchEmployeeRowsFromSupabase(),
    ]);

    const companies = (compRows || []).map(mapSupabaseRowToCompany);
    const departments = (deptRows || []).map((r, i) =>
      mapSupabaseRowToDepartment(r, i)
    );
    const positions =
      posRows && posRows.length > 0
        ? posRows.map(mapSupabaseRowToPosition)
        : INITIAL_POSITIONS;
    const accounts =
      userRows && userRows.length > 0
        ? userRows.map(mapSupabaseRowToAppUser)
        : INITIAL_USER_ACCOUNTS;
    const employees = (empRows || []).map(mapSupabaseRowToEmployee);

    if (getCacheGeneration(HR_CACHE_KEYS.COMPANIES) === compGen) {
      setCache(HR_CACHE_KEYS.COMPANIES, companies, true);
    }
    if (getCacheGeneration(HR_CACHE_KEYS.DEPARTMENTS) === deptGen) {
      setCache(HR_CACHE_KEYS.DEPARTMENTS, departments, true);
    }
    if (getCacheGeneration(HR_CACHE_KEYS.POSITIONS) === posGen) {
      setCache(HR_CACHE_KEYS.POSITIONS, positions, true);
    }
    if (getCacheGeneration(HR_CACHE_KEYS.ACCOUNTS) === accGen) {
      setCache(HR_CACHE_KEYS.ACCOUNTS, accounts, true);
    }
    if (getCacheGeneration(HR_CACHE_KEYS.EMPLOYEES) === empGen) {
      setCache(HR_CACHE_KEYS.EMPLOYEES, employees, true);
    }

    return { companies, departments, positions, accounts, employees };
  });
}

export async function fetchLeaveLogsFromSupabase(
  employeesList: Employee[] = [],
  filter?: LeaveFetchFilter
): Promise<LeaveRecord[]> {
  const cacheKey = getLeaveLogsCacheKey(filter);
  const dateFilterQuery = buildLeaveDateRangeQuery(filter);

  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    const logRows = await fetchLeaveLogRowsFromSupabase(dateFilterQuery);
    const empMap = new Map<string, Employee>(
      employeesList.map((e) => [e.id, e])
    );
    const mapped = logRows.map((row) =>
      mapSupabaseRowToLeaveRecord(row, empMap)
    );
    if (getCacheGeneration(cacheKey) === startGen) {
      setCache(cacheKey, mapped, true);
    }
    return mapped;
  });
}

export async function reorderDepartmentsInSupabase(
  orderedGroups: DepartmentGroup[],
  companyId?: string | null
): Promise<void> {
  await executeTransactionalBatch(
    orderedGroups.map((grp, idx) => ({
      execute: () =>
        updateDepartmentInSupabase(
          grp.id,
          {
            ...grp,
            sortOrder: idx,
          },
          grp.companyId || companyId || null
        ),
    })),
    async () => undefined
  ).catch(() => {});
  invalidateHrCache('departments');
}

export async function deleteDepartmentFromSupabase(id: string): Promise<void> {
  await softDeleteInSupabase(`departments?id=eq.${encodeURIComponent(id)}`);
  invalidateHrCache('departments');
}

/* ============================================================================
   POSITIONS CRUD (`positions` table)
============================================================================ */
export async function createPositionInSupabase(
  pos: Omit<PositionItem, 'id'>,
  companyId?: string | null
): Promise<PositionItem> {
  const payload = {
    company_id: pos.companyId || companyId || null,
    name: pos.name,
  };

  const rows = await supabaseRestFetch<SupabasePositionRow[]>(
    `positions?select=${POSITIONS_SELECT_COLUMNS}`,
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify([payload]),
    }
  );

  if (!rows || rows.length === 0) {
    throw new Error('Failed to create position in Supabase');
  }

  invalidateHrCache('positions');
  return mapSupabaseRowToPosition(rows[0]);
}

export async function updatePositionInSupabase(
  id: string,
  name: string,
  companyId?: string | null
): Promise<PositionItem> {
  const payload: Record<string, unknown> = { name };
  if (companyId !== undefined) {
    payload.company_id = companyId;
  }

  const rows = await supabaseRestFetch<SupabasePositionRow[]>(
    `positions?id=eq.${encodeURIComponent(id)}&select=${POSITIONS_SELECT_COLUMNS}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }
  );

  if (!rows || rows.length === 0) {
    throw new Error('Failed to update position in Supabase');
  }

  invalidateHrCache('positions');
  return mapSupabaseRowToPosition(rows[0]);
}

export async function deletePositionFromSupabase(id: string): Promise<void> {
  await softDeleteInSupabase(`positions?id=eq.${encodeURIComponent(id)}`);
  invalidateHrCache('positions');
}

/* ============================================================================
   APP USERS CRUD (`app_users` table)
============================================================================ */
export async function createAppUserInSupabase(
  acc: Omit<UserAccount, 'id' | 'createdAt'>,
  companyId?: string | null
): Promise<UserAccount> {
  const basePayload = {
    username: acc.username,
    password: acc.password,
    full_name: acc.fullName,
    role: acc.role,
    company_id: acc.companyId || companyId || null,
  };

  const extendedPayload = {
    ...basePayload,
    ...(acc.department ? { department: acc.department } : {}),
    ...(acc.status ? { status: acc.status } : {}),
  };

  let rows: SupabaseAppUserRow[] | null = null;
  try {
    rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?select=${APP_USERS_FULL_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([extendedPayload]),
      }
    );
  } catch {
    // Graceful fallback if optional columns (`department`, `status`) do not exist yet
    rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?select=${APP_USERS_LEGACY_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([basePayload]),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to create app_user in Supabase');
  }

  const createdId = String(rows[0].id);
  if (acc.department || acc.status) {
    saveAppUserMetaFallback(createdId, acc.username, {
      department: acc.department,
      status: acc.status,
    });
  }

  invalidateHrCache('accounts');
  return mapSupabaseRowToAppUser(rows[0]);
}

export async function updateAppUserRoleInSupabase(
  id: string,
  role: UserRole
): Promise<UserAccount> {
  let rows: SupabaseAppUserRow[] | null = null;
  try {
    rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?id=eq.${encodeURIComponent(id)}&select=${APP_USERS_FULL_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ role }),
      }
    );
  } catch {
    rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?id=eq.${encodeURIComponent(id)}&select=${APP_USERS_LEGACY_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ role }),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to update app_user role in Supabase');
  }

  invalidateHrCache('accounts');
  return mapSupabaseRowToAppUser(rows[0]);
}

export async function resetAppUserPasswordInSupabase(
  id: string,
  newPassword: string
): Promise<UserAccount> {
  let rows: SupabaseAppUserRow[] | null = null;
  try {
    rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?id=eq.${encodeURIComponent(id)}&select=${APP_USERS_FULL_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ password: newPassword }),
      }
    );
  } catch {
    rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?id=eq.${encodeURIComponent(id)}&select=${APP_USERS_LEGACY_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ password: newPassword }),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to reset app_user password in Supabase');
  }

  invalidateHrCache('accounts');
  return mapSupabaseRowToAppUser(rows[0]);
}

export async function updateAppUserStatusInSupabase(
  id: string,
  status: AccountStatus,
  usernameHint?: string
): Promise<UserAccount | null> {
  saveAppUserMetaFallback(id, usernameHint, { status });
  try {
    const rows = await supabaseRestFetch<SupabaseAppUserRow[]>(
      `app_users?id=eq.${encodeURIComponent(id)}&select=${APP_USERS_FULL_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status }),
      }
    );
    invalidateHrCache('accounts');
    if (!rows || rows.length === 0) {
      return null;
    }
    return mapSupabaseRowToAppUser(rows[0]);
  } catch {
    invalidateHrCache('accounts');
    // Graceful fallback when `status` column is not present on `app_users`
    return null;
  }
}

export async function deleteAppUserFromSupabase(id: string): Promise<void> {
  await softDeleteInSupabase(`app_users?id=eq.${encodeURIComponent(id)}`);
  invalidateHrCache('accounts');
}

/* ============================================================================
   DATA RESET & DEMO RESTORE
============================================================================ */
/**
 * Soft-deletes ALL employees and leave_logs in a single transactional batch and ensures companies.is_initialized = true
 */
export async function clearAllDataInSupabase(): Promise<void> {
  await executeTransactionalBatch(
    [
      {
        execute: () =>
          softDeleteInSupabase('leave_logs?id=not.is.null').catch(() => {}),
      },
      {
        execute: () => softDeleteInSupabase('employees?id=not.is.null'),
      },
      {
        execute: () =>
          supabaseRestFetch<void>('companies?id=not.is.null', {
            method: 'PATCH',
            body: JSON.stringify({ is_initialized: true }),
          }).catch(() => {}),
      },
    ],
    async () => undefined
  );
  invalidateHrCache('all');
}

/**
 * Restores data from a parsed HRBackupPayload (.json) into Supabase
 */
export async function restoreFromBackupInSupabase(
  backup: HRBackupPayload,
  fallbackCompanyId?: string | null
): Promise<{
  companies: CompanyUnit[];
  departments: DepartmentGroup[];
  positions: PositionItem[];
  employees: Employee[];
  records: LeaveRecord[];
  accounts: UserAccount[];
}> {
  await clearAllDataInSupabase().catch(() => {});

  // 1. Sync companies if provided
  let finalCompanies: CompanyUnit[] = Array.isArray(backup.companies)
    ? backup.companies
    : [];
  try {
    const existingComps = await supabaseRestFetch<SupabaseCompanyRow[]>(
      `companies?select=${COMPANIES_SELECT_COLUMNS}`
    );
    const existingIds = new Set((existingComps || []).map((c) => String(c.id)));
    for (const comp of finalCompanies) {
      if (existingIds.has(comp.id)) {
        await updateCompanyInSupabase(comp.id, comp).catch(() => {});
      } else {
        await createCompanyInSupabase(comp).catch(() => {});
      }
    }
    const refreshedComps = await supabaseRestFetch<SupabaseCompanyRow[]>(
      `companies?select=${COMPANIES_SELECT_COLUMNS}&order=created_at.asc`
    );
    if (refreshedComps && refreshedComps.length > 0) {
      finalCompanies = refreshedComps.map(mapSupabaseRowToCompany);
    }
  } catch {
    // Keep backup companies in local state
  }

  const targetCompId =
    finalCompanies[0]?.id || fallbackCompanyId || null;

  // 2. Sync departments if provided
  let finalDepartments: DepartmentGroup[] = Array.isArray(backup.departments)
    ? backup.departments
    : [];
  try {
    if (finalDepartments.length > 0) {
      await supabaseRestFetch<void>('departments?id=not.is.null', {
        method: 'DELETE',
      }).catch(() => {});

      const deptPayloads = finalDepartments.map((g) => ({
        company_id: g.companyId || targetCompId,
        name: g.name,
        description: `${g.code || ''}|${g.color || '#0D9488'}|${g.description || ''}`,
      }));
      const insertedDepts = await supabaseRestFetch<SupabaseDepartmentRow[]>(
        `departments?select=${DEPARTMENTS_LEGACY_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(deptPayloads),
        }
      );
      if (insertedDepts) {
        finalDepartments = insertedDepts.map((r, i) =>
          mapSupabaseRowToDepartment(r, i)
        );
      }
    }
  } catch {
    // Keep backup departments in local state
  }

  // 2b. Sync positions if provided
  let finalPositions: PositionItem[] =
    Array.isArray(backup.positions) && backup.positions.length > 0
      ? backup.positions
      : INITIAL_POSITIONS;
  try {
    if (Array.isArray(backup.positions) && backup.positions.length > 0) {
      await supabaseRestFetch<void>('positions?id=not.is.null', {
        method: 'DELETE',
      }).catch(() => {});
      const posPayloads = backup.positions.map((p) => ({
        company_id: p.companyId || targetCompId,
        name: p.name,
      }));
      const insertedPos = await supabaseRestFetch<SupabasePositionRow[]>(
        `positions?select=${POSITIONS_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(posPayloads),
        }
      );
      if (insertedPos && insertedPos.length > 0) {
        finalPositions = insertedPos.map(mapSupabaseRowToPosition);
      }
    }
  } catch {
    // Keep finalPositions
  }

  // 3. Insert employees and map old IDs / codes to new Supabase IDs
  const backupEmployees = Array.isArray(backup.employees)
    ? backup.employees
    : [];
  let finalEmployees: Employee[] = backupEmployees;
  const oldEmpIdToCode = new Map<string, string>();
  for (const e of backupEmployees) {
    oldEmpIdToCode.set(e.id, e.employeeCode);
  }

  try {
    if (backupEmployees.length > 0) {
      const empPayloads = backupEmployees.map((emp) => {
        const isResigned = emp.status === 'Đã nghỉ việc';
        const resignDate = isResigned ? (emp.resignDate || '').trim() : '';
        const resignReason = isResigned ? (emp.resignReason || '').trim() : '';
        return {
          employee_code: emp.employeeCode,
          full_name: emp.fullName,
          dob: emp.dob || null,
          gender: emp.gender || null,
          cccd: emp.cccd || null,
          cccd_date: emp.cccdDate || null,
          phone: packPhoneWithFamilyInfo(emp.phone, emp.familyInfo, {
            carriedOverLeave: emp.carriedOverLeave,
            openingUsedLeave: emp.openingUsedLeave,
            shortName: emp.shortName,
            resignDate: resignDate || undefined,
            resignReason: resignReason || undefined,
          }),
          address: emp.address || null,
          department: emp.department || null,
          position: emp.position || null,
          join_date: emp.joinDate || null,
          avatar_url: emp.avatarUrl || null,
          annual_leave_quota: emp.standardAnnualLeave,
          status: emp.status,
          resign_date: resignDate || null,
          resign_reason: resignReason || null,
          company_id: emp.companyId || targetCompId,
        };
      });

      let insertedEmps: SupabaseEmployeeRow[] | null = null;
      try {
        insertedEmps = await supabaseRestFetch<SupabaseEmployeeRow[]>(
          `employees?select=${EMPLOYEES_SELECT_COLUMNS}`,
          {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(empPayloads),
          }
        );
      } catch {
        const legacyPayloads = empPayloads.map(
          ({ resign_date: _d, resign_reason: _r, ...rest }) => rest
        );
        insertedEmps = await supabaseRestFetch<SupabaseEmployeeRow[]>(
          `employees?select=${EMPLOYEES_LEGACY_COLUMNS}`,
          {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(legacyPayloads),
          }
        );
      }
      if (insertedEmps) {
        finalEmployees = insertedEmps.map(mapSupabaseRowToEmployee);
      }
    } else {
      finalEmployees = [];
    }
  } catch {
    // Keep backupEmployees
  }

  const codeToNewEmpId = new Map<string, string>();
  const empMap = new Map<string, Employee>();
  for (const e of finalEmployees) {
    codeToNewEmpId.set(e.employeeCode, e.id);
    empMap.set(e.id, e);
  }

  // 4. Insert leave_logs
  const backupRecords = Array.isArray(backup.records) ? backup.records : [];
  let finalRecords: LeaveRecord[] = backupRecords;
  try {
    if (backupRecords.length > 0 && finalEmployees.length > 0) {
      const insertedList: LeaveRecord[] = [];
      for (const rec of backupRecords) {
        const code = oldEmpIdToCode.get(rec.employeeId);
        const mappedEmpId =
          (code && codeToNewEmpId.get(code)) ||
          (empMap.has(rec.employeeId) ? rec.employeeId : finalEmployees[0].id);
        try {
          const created = await createLeaveLogInSupabase(
            {
              ...rec,
              employeeId: mappedEmpId,
            },
            empMap
          );
          insertedList.push(created);
        } catch {
          // Keep original record if single insert fails
          insertedList.push({ ...rec, employeeId: mappedEmpId });
        }
      }
      finalRecords = insertedList;
    } else {
      finalRecords = [];
    }
  } catch {
    // Keep backupRecords
  }

  // 5. Sync app_users if provided
  let finalAccounts: UserAccount[] = Array.isArray(backup.accounts)
    ? backup.accounts
    : INITIAL_USER_ACCOUNTS;
  try {
    const existingUsers = await fetchAppUserRowsFromSupabase('');
    const existingUsernames = new Set(
      (existingUsers || []).map((u) => u.username.toLowerCase())
    );
    for (const acc of finalAccounts) {
      if (!existingUsernames.has(acc.username.toLowerCase())) {
        await createAppUserInSupabase(acc, targetCompId).catch(() => {});
      }
    }
    const refreshedUsers = await fetchAppUserRowsFromSupabase('&order=created_at.asc');
    if (refreshedUsers && refreshedUsers.length > 0) {
      finalAccounts = refreshedUsers.map(mapSupabaseRowToAppUser);
    }
  } catch {
    // Keep finalAccounts
  }

  invalidateHrCache('all');
  setCache(HR_CACHE_KEYS.COMPANIES, finalCompanies, true);
  setCache(HR_CACHE_KEYS.DEPARTMENTS, finalDepartments, true);
  setCache(HR_CACHE_KEYS.POSITIONS, finalPositions, true);
  setCache(HR_CACHE_KEYS.EMPLOYEES, finalEmployees, true);
  setCache(HR_CACHE_KEYS.LEAVES_ALL, finalRecords, true);
  setCache(HR_CACHE_KEYS.ACCOUNTS, finalAccounts, true);

  return {
    companies: finalCompanies,
    departments: finalDepartments,
    positions: finalPositions,
    employees: finalEmployees,
    records: finalRecords,
    accounts: finalAccounts,
  };
}

/* ============================================================================
   EMPLOYEES & LEAVE LOGS CRUD
============================================================================ */
function buildEmployeeDbPayload(empData: Omit<Employee, 'id'>) {
  const isResigned = empData.status === 'Đã nghỉ việc';
  const resignDate = isResigned ? (empData.resignDate || '').trim() : '';
  const resignReason = isResigned ? (empData.resignReason || '').trim() : '';
  return {
    employee_code: empData.employeeCode,
    full_name: empData.fullName,
    dob: empData.dob || null,
    gender: empData.gender || null,
    cccd: empData.cccd || null,
    cccd_date: empData.cccdDate || null,
    phone: packPhoneWithFamilyInfo(empData.phone, empData.familyInfo, {
      carriedOverLeave: empData.carriedOverLeave,
      openingUsedLeave: empData.openingUsedLeave,
      shortName: empData.shortName,
      resignDate: resignDate || undefined,
      resignReason: resignReason || undefined,
    }),
    address: empData.address || null,
    department: empData.department || null,
    position: empData.position || null,
    join_date: empData.joinDate || null,
    avatar_url: empData.avatarUrl || null,
    annual_leave_quota: empData.standardAnnualLeave,
    status: empData.status,
    resign_date: resignDate || null,
    resign_reason: resignReason || null,
  };
}

/**
 * Inserts a new employee into Supabase `employees`
 */
export async function createEmployeeInSupabase(
  empData: Omit<Employee, 'id'>
): Promise<Employee> {
  saveEmployeeShortNameToStorage(
    { employeeCode: empData.employeeCode },
    empData.shortName
  );
  const fullPayload = {
    ...buildEmployeeDbPayload(empData),
    company_id: empData.companyId || null,
  };

  let rows: SupabaseEmployeeRow[] | null = null;
  try {
    rows = await supabaseRestFetch<SupabaseEmployeeRow[]>(
      `employees?select=${EMPLOYEES_SELECT_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([fullPayload]),
      }
    );
  } catch {
    const { resign_date: _d, resign_reason: _r, ...legacyPayload } = fullPayload;
    rows = await supabaseRestFetch<SupabaseEmployeeRow[]>(
      `employees?select=${EMPLOYEES_LEGACY_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([legacyPayload]),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to insert employee into Supabase');
  }

  const mapped = mapSupabaseRowToEmployee(rows[0]);
  saveEmployeeShortNameToStorage(
    { id: mapped.id, employeeCode: mapped.employeeCode },
    empData.shortName
  );
  invalidateHrCache('employees');
  return mapped;
}

/**
 * Bulk inserts multiple employees into Supabase `employees`
 */
export async function bulkCreateEmployeesInSupabase(
  empList: Omit<Employee, 'id'>[]
): Promise<Employee[]> {
  empList.forEach((empData) => {
    if (empData.shortName) {
      saveEmployeeShortNameToStorage(
        { employeeCode: empData.employeeCode },
        empData.shortName
      );
    }
  });
  const payloads = empList.map((empData) => ({
    ...buildEmployeeDbPayload(empData),
    company_id: empData.companyId || null,
  }));

  let rows: SupabaseEmployeeRow[] | null = null;
  try {
    rows = await supabaseRestFetch<SupabaseEmployeeRow[]>(
      `employees?select=${EMPLOYEES_SELECT_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payloads),
      }
    );
  } catch {
    const legacyPayloads = payloads.map(
      ({ resign_date: _d, resign_reason: _r, ...rest }) => rest
    );
    rows = await supabaseRestFetch<SupabaseEmployeeRow[]>(
      `employees?select=${EMPLOYEES_LEGACY_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(legacyPayloads),
      }
    );
  }

  invalidateHrCache('employees');
  return (rows || []).map(mapSupabaseRowToEmployee);
}

/**
 * Updates an existing employee in Supabase `employees`
 */
export async function updateEmployeeInSupabase(
  id: string,
  empData: Omit<Employee, 'id'>
): Promise<Employee> {
  saveEmployeeShortNameToStorage(
    { id, employeeCode: empData.employeeCode },
    empData.shortName
  );
  const payload: Record<string, unknown> = {
    ...buildEmployeeDbPayload(empData),
  };
  if (empData.companyId !== undefined) {
    payload.company_id = empData.companyId;
  }

  let rows: SupabaseEmployeeRow[] | null = null;
  try {
    rows = await supabaseRestFetch<SupabaseEmployeeRow[]>(
      `employees?id=eq.${encodeURIComponent(id)}&select=${EMPLOYEES_SELECT_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload),
      }
    );
  } catch {
    const { resign_date: _d, resign_reason: _r, ...legacyPayload } = payload;
    rows = await supabaseRestFetch<SupabaseEmployeeRow[]>(
      `employees?id=eq.${encodeURIComponent(id)}&select=${EMPLOYEES_LEGACY_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(legacyPayload),
      }
    );
  }

  if (!rows || rows.length === 0) {
    throw new Error('Failed to update employee in Supabase');
  }

  invalidateHrCache('employees');
  return mapSupabaseRowToEmployee(rows[0]);
}

/**
 * Updates only an employee's shortName in localStorage (`hr_pro_emp_short_names_v1`)
 * and persists it safely into Supabase `employees` (via packed phone metadata so
 * missing `short_name` column never raises errors).
 */
export async function updateEmployeeShortNameInSupabase(
  emp: Employee,
  shortName: string
): Promise<Employee> {
  const cleanShortName = (shortName || '').trim();
  saveEmployeeShortNameToStorage(
    { id: emp.id, employeeCode: emp.employeeCode },
    cleanShortName
  );
  const { id, ...rest } = emp;
  const nextPayload: Omit<Employee, 'id'> = {
    ...rest,
    shortName: cleanShortName || undefined,
  };
  try {
    return await updateEmployeeInSupabase(id, nextPayload);
  } catch {
    invalidateHrCache('employees');
    return {
      ...emp,
      shortName: cleanShortName || undefined,
    };
  }
}

/**
 * Soft-deletes one or more employees (and their dependent leave_logs) in a transactional batch
 */
export async function deleteEmployeesFromSupabase(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const inClause = `(${ids.map((id) => `"${id}"`).join(',')})`;

  await executeTransactionalBatch(
    [
      {
        execute: () =>
          softDeleteInSupabase(
            `leave_logs?employee_id=in.${encodeURIComponent(inClause)}`
          ).catch(() => {}),
      },
      {
        execute: () =>
          softDeleteInSupabase(
            `employees?id=in.${encodeURIComponent(inClause)}`
          ),
      },
    ],
    async () => undefined
  );
  invalidateHrCache('employees');
  invalidateHrCache('leaves');
}

/**
 * Inserts a new leave/late record into Supabase `leave_logs` with smart column fallback
 */
export async function createLeaveLogInSupabase(
  recData: Omit<LeaveRecord, 'id'>,
  empMap?: Map<string, Employee>
): Promise<LeaveRecord> {
  const resolvedPaperStatus: 'Chưa có' | 'Đã có' =
    recData.paperStatus || (recData.attachmentUrl ? 'Đã có' : 'Chưa có');
  const encodedType = encodeLeaveTypeForDb(
    recData.type,
    recData.regimeSubtype,
    resolvedPaperStatus,
    recData.symbolCode
  );
  const safeEndDate = recData.endDate || recData.startDate;

  // Attempt 1: Full schema (including `paper_status` column)
  const fullPayload = {
    employee_id: recData.employeeId,
    leave_type: encodedType,
    start_date: recData.startDate,
    end_date: safeEndDate,
    duration: Number(recData.amount || 0),
    reason: recData.reason || '',
    proof_image_url: recData.attachmentUrl || null,
    paper_status: resolvedPaperStatus,
  };

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?select=${LEAVE_LOGS_FULL_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([fullPayload]),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return mapSupabaseRowToLeaveRecord(rows[0], empMap);
    }
  } catch (err1) {
    console.warn(
      'createLeaveLogInSupabase Attempt 1 (with paper_status) failed, retrying fallback without paper_status column:',
      err1
    );
  }

  // Attempt 2: Standard 7-column schema (without `paper_status` column; paperStatus is preserved in `leave_type` & `reason`)
  const packedReason = packReasonWithFallbackMeta(recData.reason || '', {
    paperStatus: resolvedPaperStatus,
  });
  const standardPayload = {
    employee_id: recData.employeeId,
    leave_type: encodedType,
    start_date: recData.startDate,
    end_date: safeEndDate,
    duration: Number(recData.amount || 0),
    reason: packedReason,
    proof_image_url: recData.attachmentUrl || null,
  };

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?select=${LEAVE_LOGS_STANDARD_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([standardPayload]),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return mapSupabaseRowToLeaveRecord(rows[0], empMap);
    }
  } catch (err2) {
    console.warn(
      'createLeaveLogInSupabase Attempt 2 failed, retrying minimal schema with JSON metadata in reason:',
      err2
    );
  }

  // Attempt 3: Minimal core schema (packs end_date, proof_image_url, paperStatus into `reason`)
  const fullPackedReason = packReasonWithFallbackMeta(recData.reason || '', {
    paperStatus: resolvedPaperStatus,
    attachmentUrl: recData.attachmentUrl,
    endDate: safeEndDate,
  });
  const minimalPayload = {
    employee_id: recData.employeeId,
    leave_type: encodedType,
    start_date: recData.startDate,
    duration: Number(recData.amount || 0),
    reason: fullPackedReason,
  };

  const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
    `leave_logs?select=${LEAVE_LOGS_MINIMAL_COLUMNS}`,
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify([minimalPayload]),
    }
  );

  if (!rows || rows.length === 0) {
    throw new Error('Failed to insert leave log into Supabase');
  }

  invalidateHrCache('leaves');
  return mapSupabaseRowToLeaveRecord(rows[0], empMap);
}

/**
 * Batch inserts multiple leave/late records into Supabase `leave_logs` in a single API call
 * with 3-tier smart column fallback
 */
export async function bulkCreateLeaveLogsInSupabase(
  recList: Omit<LeaveRecord, 'id'>[],
  empMap?: Map<string, Employee>
): Promise<LeaveRecord[]> {
  if (recList.length === 0) return [];

  // Attempt 1: Full schema (including `paper_status` column)
  const fullPayloads = recList.map((recData) => {
    const resolvedPaperStatus: 'Chưa có' | 'Đã có' =
      recData.paperStatus || (recData.attachmentUrl ? 'Đã có' : 'Chưa có');
    const encodedType = encodeLeaveTypeForDb(
      recData.type,
      recData.regimeSubtype,
      resolvedPaperStatus,
      recData.symbolCode
    );
    const safeEndDate = recData.endDate || recData.startDate;
    return {
      employee_id: recData.employeeId,
      leave_type: encodedType,
      start_date: recData.startDate,
      end_date: safeEndDate,
      duration: Number(recData.amount || 0),
      reason: recData.reason || '',
      proof_image_url: recData.attachmentUrl || null,
      paper_status: resolvedPaperStatus,
    };
  });

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?select=${LEAVE_LOGS_FULL_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(fullPayloads),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return rows.map((r) => mapSupabaseRowToLeaveRecord(r, empMap));
    }
  } catch (err1) {
    console.warn(
      'bulkCreateLeaveLogsInSupabase Attempt 1 (with paper_status) failed, retrying fallback without paper_status column:',
      err1
    );
  }

  // Attempt 2: Standard 7-column schema (without `paper_status` column)
  const standardPayloads = recList.map((recData) => {
    const resolvedPaperStatus: 'Chưa có' | 'Đã có' =
      recData.paperStatus || (recData.attachmentUrl ? 'Đã có' : 'Chưa có');
    const encodedType = encodeLeaveTypeForDb(
      recData.type,
      recData.regimeSubtype,
      resolvedPaperStatus,
      recData.symbolCode
    );
    const safeEndDate = recData.endDate || recData.startDate;
    const packedReason = packReasonWithFallbackMeta(recData.reason || '', {
      paperStatus: resolvedPaperStatus,
    });
    return {
      employee_id: recData.employeeId,
      leave_type: encodedType,
      start_date: recData.startDate,
      end_date: safeEndDate,
      duration: Number(recData.amount || 0),
      reason: packedReason,
      proof_image_url: recData.attachmentUrl || null,
    };
  });

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?select=${LEAVE_LOGS_STANDARD_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(standardPayloads),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return rows.map((r) => mapSupabaseRowToLeaveRecord(r, empMap));
    }
  } catch (err2) {
    console.warn(
      'bulkCreateLeaveLogsInSupabase Attempt 2 failed, retrying minimal schema with JSON metadata in reason:',
      err2
    );
  }

  // Attempt 3: Minimal core schema
  const minimalPayloads = recList.map((recData) => {
    const resolvedPaperStatus: 'Chưa có' | 'Đã có' =
      recData.paperStatus || (recData.attachmentUrl ? 'Đã có' : 'Chưa có');
    const encodedType = encodeLeaveTypeForDb(
      recData.type,
      recData.regimeSubtype,
      resolvedPaperStatus,
      recData.symbolCode
    );
    const safeEndDate = recData.endDate || recData.startDate;
    const fullPackedReason = packReasonWithFallbackMeta(recData.reason || '', {
      paperStatus: resolvedPaperStatus,
      attachmentUrl: recData.attachmentUrl,
      endDate: safeEndDate,
    });
    return {
      employee_id: recData.employeeId,
      leave_type: encodedType,
      start_date: recData.startDate,
      duration: Number(recData.amount || 0),
      reason: fullPackedReason,
    };
  });

  const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
    `leave_logs?select=${LEAVE_LOGS_MINIMAL_COLUMNS}`,
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(minimalPayloads),
    }
  );

  if (!rows || rows.length === 0) {
    throw new Error('Failed to bulk insert leave logs into Supabase');
  }

  invalidateHrCache('leaves');
  return rows.map((r) => mapSupabaseRowToLeaveRecord(r, empMap));
}

export interface UpsertLeaveLogsResult {
  inserted: LeaveRecord[];
  updated: LeaveRecord[];
  all: LeaveRecord[];
}

/**
 * Idempotent Excel import upsert into Supabase `leave_logs`:
 * - Fetches existing `leave_logs` for the affected employees on Supabase.
 * - Matches each incoming record by `(employee_id, type, start_date, end_date)`.
 * - Updates (`PATCH`) matched existing records in place instead of inserting duplicates.
 * - Batch inserts (`POST`) only genuinely new records.
 */
export async function upsertLeaveLogsInSupabase(
  recList: Omit<LeaveRecord, 'id'>[],
  empMap?: Map<string, Employee>
): Promise<UpsertLeaveLogsResult> {
  if (recList.length === 0) {
    return { inserted: [], updated: [], all: [] };
  }

  // 1. Query existing rows on Supabase for the affected employee IDs (fallback to full table read if needed)
  const affectedEmpIds = Array.from(
    new Set(recList.map((r) => (r.employeeId || '').trim()).filter(Boolean))
  );

  let existingRows: SupabaseLeaveLogRow[] = [];
  if (affectedEmpIds.length > 0 && affectedEmpIds.length <= 120) {
    const inClause = `(${affectedEmpIds.map((id) => `"${id}"`).join(',')})`;
    try {
      existingRows = await fetchLeaveLogRowsFromSupabase(
        `&employee_id=in.${encodeURIComponent(inClause)}`
      );
    } catch {
      existingRows = await fetchLeaveLogRowsFromSupabase().catch(
        () => [] as SupabaseLeaveLogRow[]
      );
    }
  } else {
    existingRows = await fetchLeaveLogRowsFromSupabase().catch(
      () => [] as SupabaseLeaveLogRow[]
    );
  }

  const activeExistingRecords = existingRows
    .filter((row) => !(row as SupabaseLeaveLogRow & { deleted_at?: string | null }).deleted_at)
    .map((row) => mapSupabaseRowToLeaveRecord(row, empMap));

  // 2. Partition into `toUpdate` vs `toInsert` by `(employee_id, type, start_date, end_date)`
  const { toInsert, toUpdate } = partitionLeaveRecordsForUpsert(
    recList,
    activeExistingRecords
  );

  // 3. Update matched records in small parallel chunks
  const updated: LeaveRecord[] = [];
  const CHUNK_SIZE = 5;
  for (let i = 0; i < toUpdate.length; i += CHUNK_SIZE) {
    const slice = toUpdate.slice(i, i + CHUNK_SIZE);
    const chunkResults = await Promise.all(
      slice.map((item) =>
        updateLeaveLogInSupabase(item.existingId, item.record, empMap)
      )
    );
    updated.push(...chunkResults);
  }

  // 4. Batch insert genuinely new records
  const inserted =
    toInsert.length > 0
      ? await bulkCreateLeaveLogsInSupabase(toInsert, empMap)
      : [];

  invalidateHrCache('leaves');
  return {
    inserted,
    updated,
    all: [...inserted, ...updated],
  };
}

/**
 * Updates an existing leave/late record in Supabase `leave_logs` with smart column fallback.
 * If the record ID is a local temporary ID (`rec-...`) or not yet in Supabase, inserts it as a new row.
 */
export async function updateLeaveLogInSupabase(
  id: string,
  recData: Omit<LeaveRecord, 'id'>,
  empMap?: Map<string, Employee>
): Promise<LeaveRecord> {
  if (!id || id.startsWith('rec-')) {
    return createLeaveLogInSupabase(recData, empMap);
  }

  const resolvedPaperStatus: 'Chưa có' | 'Đã có' =
    recData.paperStatus || (recData.attachmentUrl ? 'Đã có' : 'Chưa có');
  const encodedType = encodeLeaveTypeForDb(
    recData.type,
    recData.regimeSubtype,
    resolvedPaperStatus,
    recData.symbolCode
  );
  const safeEndDate = recData.endDate || recData.startDate;

  // Attempt 1: Full schema (including `paper_status`)
  const fullPayload = {
    employee_id: recData.employeeId,
    leave_type: encodedType,
    start_date: recData.startDate,
    end_date: safeEndDate,
    duration: Number(recData.amount || 0),
    reason: recData.reason || '',
    proof_image_url: recData.attachmentUrl || null,
    paper_status: resolvedPaperStatus,
  };

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?id=eq.${encodeURIComponent(id)}&select=${LEAVE_LOGS_FULL_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(fullPayload),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return mapSupabaseRowToLeaveRecord(rows[0], empMap);
    }
  } catch (err1) {
    console.warn(
      'updateLeaveLogInSupabase Attempt 1 (with paper_status) failed, retrying fallback without paper_status column:',
      err1
    );
  }

  // Attempt 2: Standard 7-column schema (without `paper_status`)
  const packedReason = packReasonWithFallbackMeta(recData.reason || '', {
    paperStatus: resolvedPaperStatus,
  });
  const standardPayload = {
    employee_id: recData.employeeId,
    leave_type: encodedType,
    start_date: recData.startDate,
    end_date: safeEndDate,
    duration: Number(recData.amount || 0),
    reason: packedReason,
    proof_image_url: recData.attachmentUrl || null,
  };

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?id=eq.${encodeURIComponent(id)}&select=${LEAVE_LOGS_STANDARD_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(standardPayload),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return mapSupabaseRowToLeaveRecord(rows[0], empMap);
    }
  } catch (err2) {
    console.warn(
      'updateLeaveLogInSupabase Attempt 2 failed, retrying minimal schema:',
      err2
    );
  }

  // Attempt 3: Minimal core schema or fallback to insert if row was missing on cloud
  const fullPackedReason = packReasonWithFallbackMeta(recData.reason || '', {
    paperStatus: resolvedPaperStatus,
    attachmentUrl: recData.attachmentUrl,
    endDate: safeEndDate,
  });
  const minimalPayload = {
    employee_id: recData.employeeId,
    leave_type: encodedType,
    start_date: recData.startDate,
    duration: Number(recData.amount || 0),
    reason: fullPackedReason,
  };

  try {
    const rows = await supabaseRestFetch<SupabaseLeaveLogRow[]>(
      `leave_logs?id=eq.${encodeURIComponent(id)}&select=${LEAVE_LOGS_MINIMAL_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(minimalPayload),
      }
    );
    if (rows && rows.length > 0) {
      invalidateHrCache('leaves');
      return mapSupabaseRowToLeaveRecord(rows[0], empMap);
    }
  } catch {
    // Fall through to createLeaveLogInSupabase
  }

  return createLeaveLogInSupabase(recData, empMap);
}

/**
 * Soft-deletes a leave/late record from Supabase `leave_logs`
 */
export async function deleteLeaveLogFromSupabase(
  id: string,
  rec?: Pick<LeaveRecord, 'employeeId' | 'startDate' | 'amount'>
): Promise<void> {
  if (id && !id.startsWith('rec-')) {
    await softDeleteInSupabase(`leave_logs?id=eq.${encodeURIComponent(id)}`);
    invalidateHrCache('leaves');
    return;
  }
  if (rec && rec.employeeId && rec.startDate) {
    await softDeleteInSupabase(
      `leave_logs?employee_id=eq.${encodeURIComponent(rec.employeeId)}&start_date=eq.${encodeURIComponent(rec.startDate)}`
    );
    invalidateHrCache('leaves');
  }
}

/**
 * Pushes all local leave/late records (from localStorage / memory) to Supabase `leave_logs`,
 * avoiding duplicates and returning the complete, synchronized list of records from Supabase.
 */
export async function syncLocalLeaveLogsToSupabase(
  localRecords: LeaveRecord[],
  employees: Employee[]
): Promise<{
  syncedCount: number;
  records: LeaveRecord[];
}> {
  const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
  const existingRows = await fetchLeaveLogRowsFromSupabase().catch(
    () => [] as SupabaseLeaveLogRow[]
  );

  const existingIds = new Set((existingRows || []).map((r) => String(r.id)));
  const existingSignatures = new Set(
    (existingRows || []).map((r) => {
      const { type } = decodeLeaveTypeFromDb(r.leave_type);
      return `${r.employee_id}|${type}|${r.start_date}|${Number(r.duration || 0)}`;
    })
  );

  let syncedCount = 0;

  for (const rec of localRecords) {
    // Ensure employeeId exists in current employees list
    const validEmpId = empMap.has(rec.employeeId)
      ? rec.employeeId
      : employees[0]?.id;
    if (!validEmpId) continue;

    const sig = `${validEmpId}|${rec.type}|${rec.startDate}|${Number(rec.amount || 0)}`;
    const isAlreadyOnCloud =
      (!rec.id.startsWith('rec-') && existingIds.has(rec.id)) ||
      existingSignatures.has(sig);

    if (!isAlreadyOnCloud) {
      await createLeaveLogInSupabase(
        {
          ...rec,
          employeeId: validEmpId,
        },
        empMap
      );
      existingSignatures.add(sig);
      syncedCount += 1;
    } else if (!rec.id.startsWith('rec-') && existingIds.has(rec.id)) {
      await updateLeaveLogInSupabase(
        rec.id,
        {
          ...rec,
          employeeId: validEmpId,
        },
        empMap
      ).catch(() => {});
    }
  }

  const finalRows = await fetchLeaveLogRowsFromSupabase().catch(
    () => [] as SupabaseLeaveLogRow[]
  );

  const finalRecords = (finalRows || []).map((row) =>
    mapSupabaseRowToLeaveRecord(row, empMap)
  );

  invalidateHrCache('leaves');
  setCache(HR_CACHE_KEYS.LEAVES_ALL, finalRecords, true);

  return {
    syncedCount,
    records: finalRecords,
  };
}

/**
 * Cấu trúc dữ liệu bản ghi Tăng ca (OvertimeRecord) lưu vào bảng `overtime_records`
 */
export interface OvertimeRecord {
  id?: string;
  employee_id: string;
  employee_code?: string;
  employee_name?: string;
  department: string;
  overtime_date: string;
  reason_vi: string;
  reason_kr: string;
  start_time: string;
  end_time: string;
  total_hours: number;
  block_id?: string;
  is_deleted?: boolean;
  deleted_at?: string | null;
  created_at?: string;
}

export interface OvertimeParticipantForFlatten {
  employeeId: string;
  startTime: string;
  endTime: string;
}

export interface OvertimeBlockForFlatten {
  id: string;
  overtimeDate?: string;
  reasonVi: string;
  reasonKr: string;
  startTime: string;
  endTime: string;
  selectedEmployeeIds: string[];
  participants?: OvertimeParticipantForFlatten[];
}

/**
 * Thuật toán Flatten (Phẳng hóa):
 * Duyệt qua từng Block (Nhóm công việc), bóc tách danh sách nhân viên đã chọn
 * để tạo ra mảng các dòng riêng biệt (mỗi nhân viên 1 dòng) trước khi Insert/Update vào bảng `overtime_records`.
 * Hỗ trợ lấy đúng `block.overtimeDate` và giờ riêng từng cá nhân (participants) nếu được chỉnh sửa riêng.
 */
export function flattenOvertimeBlocksToRecords(
  blocks: OvertimeBlockForFlatten[],
  department: string,
  overtimeDate: string,
  employees: Employee[] = []
): OvertimeRecord[] {
  const empById = new Map<string, Employee>(employees.map((e) => [e.id, e]));
  const flattened: OvertimeRecord[] = [];

  for (const block of blocks) {
    const blockDate = block.overtimeDate || overtimeDate;

    const participantsList: OvertimeParticipantForFlatten[] =
      Array.isArray(block.participants) && block.participants.length > 0
        ? block.participants
        : block.selectedEmployeeIds.map((empId) => ({
            employeeId: empId,
            startTime: block.startTime,
            endTime: block.endTime,
          }));

    for (const p of participantsList) {
      const emp = empById.get(p.employeeId);
      const startT = p.startTime || block.startTime || '16:10';
      const endT = p.endTime || block.endTime || '20:10';

      const [startH, startM] = startT.split(':').map(Number);
      const [endH, endM] = endT.split(':').map(Number);
      const diffMinutes =
        !Number.isNaN(startH) &&
        !Number.isNaN(startM) &&
        !Number.isNaN(endH) &&
        !Number.isNaN(endM)
          ? endH * 60 + endM - (startH * 60 + startM)
          : 0;
      const totalHours =
        diffMinutes > 0 ? Number((diffMinutes / 60).toFixed(2)) : 0;

      flattened.push({
        employee_id: p.employeeId,
        employee_code: emp?.employeeCode || '',
        employee_name: emp?.fullName || '',
        department:
          department && department !== 'ALL'
            ? department
            : emp?.department || 'Kỹ Thuật',
        overtime_date: blockDate,
        reason_vi: block.reasonVi.trim(),
        reason_kr: block.reasonKr.trim(),
        start_time: startT,
        end_time: endT,
        total_hours: totalHours,
        block_id: block.id,
        is_deleted: false,
        deleted_at: null,
      });
    }
  }

  return flattened;
}

/**
 * Lưu danh sách các dòng tăng ca đã phẳng hóa (OvertimeRecord[]) vào bảng `overtime_records` trên Supabase.
 * Tự động đồng bộ an toàn kèm cơ chế lưu dự phòng localStorage nếu bảng `overtime_records` chưa được migrate trên Cloud.
 */
export async function insertOvertimeRecords(
  records: OvertimeRecord[]
): Promise<OvertimeRecord[]> {
  if (!Array.isArray(records) || records.length === 0) {
    return [];
  }

  const dbPayload = records.map((rec) => ({
    employee_id: rec.employee_id,
    employee_code: rec.employee_code || null,
    employee_name: rec.employee_name || null,
    department: rec.department,
    overtime_date: rec.overtime_date,
    reason_vi: rec.reason_vi,
    reason_kr: rec.reason_kr,
    start_time: rec.start_time,
    end_time: rec.end_time,
    total_hours: rec.total_hours,
    block_id: rec.block_id || null,
    is_deleted: false,
  }));

  try {
    const inserted = await supabaseRestFetch<OvertimeRecord[]>(
      `overtime_records?select=${OVERTIME_RECORDS_SELECT_COLUMNS}`,
      {
        method: 'POST',
        headers: {
          Prefer: 'return=representation,resolution=merge-duplicates',
        },
        body: JSON.stringify(dbPayload),
      }
    );

    if (inserted && inserted.length > 0) {
      return inserted;
    }
  } catch {
    // Fallback an toàn vào localStorage để đảm bảo luồng xuất Excel/PDF luôn hoạt động mượt mà
    try {
      const storageKey = 'hr_pro_overtime_records_v2';
      const existingRaw = localStorage.getItem(storageKey);
      const existingList: OvertimeRecord[] = existingRaw
        ? JSON.parse(existingRaw)
        : [];
      const stamped = records.map((r, idx) => ({
        ...r,
        id: r.id || `ot-rec-${Date.now()}-${idx}`,
        created_at: new Date().toISOString(),
      }));
      localStorage.setItem(
        storageKey,
        JSON.stringify([...stamped, ...existingList])
      );
      return stamped;
    } catch {
      // Ignore storage quota errors
    }
  }

  return records.map((r, idx) => ({
    ...r,
    id: r.id || `ot-rec-${Date.now()}-${idx}`,
    created_at: new Date().toISOString(),
  }));
}

export interface EmployeeActivityHistoryResult {
  hasActivity: boolean;
  reasons: string[];
  leaveLogCount: number;
  overtimeItemCount: number;
  leaveBalanceCount: number;
}

/**
 * Kiểm tra nhân sự đã từng có phát sinh dữ liệu lịch sử hay chưa
 * (`overtime_form_items` / `overtime_records`, `leave_logs`, `leave_balances`).
 * Nếu đã có phát sinh, KHÔNG cho phép xóa cứng để bảo toàn 100% báo cáo quá khứ.
 */
export async function checkEmployeeActivityHistory(
  employee: Pick<
    Employee,
    | 'id'
    | 'employeeCode'
    | 'fullName'
    | 'carriedOverLeave'
    | 'openingUsedLeave'
  >,
  localLeaveRecords: LeaveRecord[] = []
): Promise<EmployeeActivityHistoryResult> {
  const empId = String(employee.id || '').trim();
  const empCode = String(employee.employeeCode || '').trim();
  const empCodeUpper = empCode.toUpperCase();

  // 1. Check leave_logs (local state + Supabase)
  const localLeaveIds = new Set<string>();
  for (const r of localLeaveRecords) {
    if (r.employeeId === empId) {
      localLeaveIds.add(r.id);
    }
  }
  let remoteLeaveCount = 0;
  if (empId) {
    try {
      let rows: Array<{ id: string; deleted_at?: string | null }> = [];
      try {
        rows = await supabaseRestFetch<
          Array<{ id: string; deleted_at?: string | null }>
        >(
          `leave_logs?employee_id=eq.${encodeURIComponent(
            empId
          )}&select=id,deleted_at`
        );
      } catch {
        rows = await supabaseRestFetch<Array<{ id: string }>>(
          `leave_logs?employee_id=eq.${encodeURIComponent(empId)}&select=id`
        );
      }
      const activeRemote = (rows || []).filter((r) => !r.deleted_at);
      for (const r of activeRemote) {
        localLeaveIds.add(r.id);
      }
      remoteLeaveCount = activeRemote.length;
    } catch {
      // Offline / network fallback relies on localLeaveRecords
    }
  }
  const leaveLogCount = Math.max(localLeaveIds.size, remoteLeaveCount);

  // 2. Check overtime_form_items (+ parent overtime_forms) + overtime_records + local fallback
  let overtimeItemCount = 0;
  try {
    const matchedOtItems = new Map<
      string,
      { id: string; form_id?: string | null; deleted_at?: string | null }
    >();

    const fetchOtItemsByFilter = async (
      filter: string
    ): Promise<
      Array<{ id: string; form_id?: string | null; deleted_at?: string | null }>
    > => {
      try {
        return await supabaseRestFetch<
          Array<{ id: string; form_id?: string | null; deleted_at?: string | null }>
        >(`overtime_form_items?${filter}&select=id,form_id,deleted_at`);
      } catch {
        return await supabaseRestFetch<
          Array<{ id: string; form_id?: string | null; deleted_at?: string | null }>
        >(`overtime_form_items?${filter}&select=id,form_id`);
      }
    };

    if (empId) {
      const byId = await fetchOtItemsByFilter(
        `employee_id=eq.${encodeURIComponent(empId)}`
      ).catch(() => []);
      for (const row of byId || []) {
        if (!row.deleted_at) matchedOtItems.set(row.id, row);
      }
    }
    if (empCode) {
      const byCode = await fetchOtItemsByFilter(
        `employee_code=eq.${encodeURIComponent(empCode)}`
      ).catch(() => []);
      for (const row of byCode || []) {
        if (!row.deleted_at) matchedOtItems.set(row.id, row);
      }
    }

    if (matchedOtItems.size > 0) {
      const formIds = Array.from(
        new Set(
          Array.from(matchedOtItems.values())
            .map((it) => it.form_id)
            .filter((fid): fid is string => Boolean(fid))
        )
      );
      if (formIds.length > 0) {
        try {
          const inClause = `(${formIds.map((fid) => `"${fid}"`).join(',')})`;
          const forms = await supabaseRestFetch<
            Array<{ id: string; deleted_at?: string | null }>
          >(
            `overtime_forms?id=in.${encodeURIComponent(
              inClause
            )}&select=id,deleted_at`
          );
          const deletedFormIds = new Set(
            (forms || []).filter((f) => Boolean(f.deleted_at)).map((f) => f.id)
          );
          overtimeItemCount += Array.from(matchedOtItems.values()).filter(
            (it) => !it.form_id || !deletedFormIds.has(it.form_id)
          ).length;
        } catch {
          overtimeItemCount += matchedOtItems.size;
        }
      } else {
        overtimeItemCount += matchedOtItems.size;
      }
    }
  } catch {
    // Ignore network error
  }

  // Also check flattened overtime_records table if available
  if (empId) {
    try {
      const otRecs = await supabaseRestFetch<
        Array<{ id: string; deleted_at?: string | null; is_deleted?: boolean }>
      >(
        `overtime_records?employee_id=eq.${encodeURIComponent(
          empId
        )}&select=id,deleted_at,is_deleted`
      );
      const activeRecs = (otRecs || []).filter(
        (r) => !r.deleted_at && !r.is_deleted
      );
      if (activeRecs.length > overtimeItemCount) {
        overtimeItemCount = activeRecs.length;
      }
    } catch {
      // Table may not exist in all environments
    }
  }

  // Check localStorage fallback for overtime forms & overtime_records
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const localFormsRaw = window.localStorage.getItem(
        'hr_pro_overtime_forms_v1'
      );
      if (localFormsRaw) {
        const localForms = JSON.parse(localFormsRaw) as Array<{
          deleted_at?: string | null;
          items?: Array<{
            employee_id?: string;
            employee_code?: string;
            deleted_at?: string | null;
          }>;
        }>;
        if (Array.isArray(localForms)) {
          let localItems = 0;
          for (const f of localForms) {
            if (f?.deleted_at) continue;
            for (const item of f?.items || []) {
              if (item?.deleted_at) continue;
              if (
                (empId && item.employee_id === empId) ||
                (empCodeUpper &&
                  (item.employee_code || '').trim().toUpperCase() === empCodeUpper)
              ) {
                localItems += 1;
              }
            }
          }
          if (localItems > overtimeItemCount) {
            overtimeItemCount = localItems;
          }
        }
      }

      const localOtRecsRaw = window.localStorage.getItem(
        'hr_pro_overtime_records_v2'
      );
      if (localOtRecsRaw) {
        const localOtRecs = JSON.parse(localOtRecsRaw) as OvertimeRecord[];
        if (Array.isArray(localOtRecs)) {
          const matchedLocalRecs = localOtRecs.filter(
            (r) =>
              !r.deleted_at &&
              !r.is_deleted &&
              ((empId && r.employee_id === empId) ||
                (empCodeUpper &&
                  (r.employee_code || '').trim().toUpperCase() === empCodeUpper))
          ).length;
          if (matchedLocalRecs > overtimeItemCount) {
            overtimeItemCount = matchedLocalRecs;
          }
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  // 3. Check leave_balances (Supabase optional table + localStorage map + employee opening meta)
  let leaveBalanceCount = 0;
  try {
    if (empId) {
      const balById = await supabaseRestFetch<Array<{ id: string }>>(
        `leave_balances?employee_id=eq.${encodeURIComponent(empId)}&select=id`
      ).catch(() => []);
      leaveBalanceCount += (balById || []).length;
    }
    if (leaveBalanceCount === 0 && empCode) {
      const balByCode = await supabaseRestFetch<Array<{ id: string }>>(
        `leave_balances?employee_code=eq.${encodeURIComponent(
          empCode
        )}&select=id`
      ).catch(() => []);
      leaveBalanceCount += (balByCode || []).length;
    }
  } catch {
    // Table may not exist
  }

  try {
    const balMap = loadLeaveBalancesMap();
    const localBal =
      (empCodeUpper ? balMap[empCodeUpper] : undefined) ||
      (empId ? balMap[empId] : undefined);
    if (
      localBal &&
      (Number(localBal.carried_over || 0) > 0 ||
        Number(localBal.used_leave || 0) > 0)
    ) {
      leaveBalanceCount = Math.max(leaveBalanceCount, 1);
    }
  } catch {
    // Ignore storage errors
  }

  if (
    (typeof employee.carriedOverLeave === 'number' &&
      employee.carriedOverLeave > 0) ||
    (typeof employee.openingUsedLeave === 'number' &&
      employee.openingUsedLeave > 0)
  ) {
    leaveBalanceCount = Math.max(leaveBalanceCount, 1);
  }

  const reasons: string[] = [];
  if (leaveLogCount > 0) {
    reasons.push(`${leaveLogCount} đơn nghỉ phép / đi muộn`);
  }
  if (overtimeItemCount > 0) {
    reasons.push(`${overtimeItemCount} lượt tăng ca`);
  }
  if (leaveBalanceCount > 0) {
    reasons.push('Dữ liệu chốt số dư phép năm');
  }

  return {
    hasActivity:
      leaveLogCount > 0 || overtimeItemCount > 0 || leaveBalanceCount > 0,
    reasons,
    leaveLogCount,
    overtimeItemCount,
    leaveBalanceCount,
  };
}


