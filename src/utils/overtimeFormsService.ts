import {
  createClient,
  RealtimePostgresChangesPayload,
  SupabaseClient,
} from '@supabase/supabase-js';
import {
  dedupeCacheFetch,
  getCache,
  getCacheGeneration,
  invalidateCache,
  setCache,
} from '../services/appCache';
import { Employee, LeaveRecord, LeaveRecordType } from '../types/hr';
import {
  mapSupabaseRowToLeaveRecord,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  SupabaseLeaveLogRow,
} from './supabaseService';
import {
  calculateActualOvertimeHours,
  DEFAULT_OVERTIME_SETTINGS,
  normalize24hTime,
} from './workScheduleLogic';

export const OVERTIME_CACHE_KEYS = {
  PREFIX: 'hr:overtime:',
  FORMS_PREFIX: 'hr:overtime:forms:',
  FORMS_ALL: 'hr:overtime:forms:ALL',
  LEAVE_CHECK: 'hr:overtime:leave_check',
} as const;

export const OVERTIME_FORMS_SELECT_COLUMNS =
  'id,form_code,department,overtime_date,total_blocks,total_employees,total_hours,status,is_locked,created_by,created_at,updated_at,deleted_at';
export const OVERTIME_FORMS_LEGACY_COLUMNS =
  'id,form_code,department,overtime_date,total_blocks,total_employees,total_hours,status,created_by,created_at,updated_at,deleted_at';
export const OVERTIME_FORM_ITEMS_SELECT_COLUMNS =
  'id,form_id,overtime_date,block_order,item_order,block_id,employee_id,employee_code,full_name,reason_vi,reason_kr,start_time,end_time,created_at,deleted_at';
export const OVERTIME_FORM_ITEMS_LEGACY_COLUMNS =
  'id,form_id,overtime_date,block_order,item_order,block_id,employee_id,employee_code,full_name,reason_vi,reason_kr,start_time,end_time,created_at';
export const OVERTIME_LEAVE_CHECK_SELECT_COLUMNS =
  'id,employee_id,leave_type,start_date,end_date,duration,reason,paper_status,deleted_at,is_deleted,created_at';
export const OVERTIME_LEAVE_CHECK_LEGACY_COLUMNS =
  'id,employee_id,leave_type,start_date,end_date,duration,reason,created_at';

function formatDateToFormStyleLocal(isoDate: string): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatTimeToFormStyleLocal(timeStr: string): string {
  if (!timeStr) return '';
  const cleaned = timeStr.trim();
  if (/^\d{1,2}h\d{2}$/i.test(cleaned)) {
    return cleaned.toLowerCase();
  }
  const match = cleaned.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return cleaned;
  return `${match[1].padStart(2, '0')}h${match[2]}`;
}

export function buildCombinedReasonText(
  reasonVi: string,
  reasonKr: string
): string {
  const viLines = (reasonVi || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const krLines = (reasonKr || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (viLines.length === 0 && krLines.length === 0) return '';
  if (viLines.length > 1 && viLines.length === krLines.length) {
    const interleaved: string[] = [];
    for (let i = 0; i < viLines.length; i += 1) {
      interleaved.push(viLines[i]);
      interleaved.push(`  ${krLines[i]}`);
    }
    return interleaved.join('\n');
  }

  return [viLines.join('\n'), krLines.join('\n')].filter(Boolean).join('\n');
}

export interface OvertimeParticipantInput {
  employeeId: string;
  startTime: string;
  endTime: string;
  totalHours?: number;
  reasonVi?: string;
  reasonKr?: string;
}

export interface OvertimeBlockInput {
  id: string;
  overtimeDate: string;
  reasonVi: string;
  reasonKr: string;
  startTime: string;
  endTime: string;
  selectedEmployeeIds: string[];
  participants: OvertimeParticipantInput[];
}

/**
 * Matches live Supabase `overtime_forms` columns plus derived UI fields.
 */
export interface OvertimeFormRecord {
  id: string;
  form_code: string;
  department: string;
  overtime_date: string;
  overtime_dates: string[];
  total_blocks: number;
  total_participants: number;
  total_hours: number;
  status: string;
  is_locked?: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
  deleted_at: string | null;
}

/**
 * Matches live Supabase `overtime_form_items` columns (`full_name`, `block_id`, etc.).
 */
export interface OvertimeFormItemRecord {
  id: string;
  form_id: string;
  overtime_date: string;
  block_order: number;
  item_order: number;
  block_id?: string | null;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  reason_vi: string;
  reason_kr: string;
  start_time: string;
  end_time: string;
  total_hours: number;
  deleted_at: string | null;
}

export interface OvertimeFormWithItems extends OvertimeFormRecord {
  items: OvertimeFormItemRecord[];
}

export const DEFAULT_OVERTIME_DEPARTMENT = 'Bộ phận Kỹ thuật';

export interface SaveOvertimeFormInput {
  department: string;
  overtimeDate: string;
  blocks: OvertimeBlockInput[];
  employees: Employee[];
  knownSubGroups?: string[];
  createdBy?: string | null;
}

export interface PrintableOvertimeRow {
  no: number;
  fullName: string;
  employeeCode: string;
  isFirstInBlock: boolean;
  rowSpan: number;
  combinedReason: string;
  startTimeFormatted: string;
  endTimeFormatted: string;
}

export interface PrintableOvertimeDateGroup {
  date: string;
  formattedDate: string;
  blocks: {
    blockId: string;
    rows: PrintableOvertimeRow[];
  }[];
}

interface SupabaseOvertimeFormRow {
  id: string;
  form_code: string;
  department: string | null;
  overtime_date: string | null;
  total_blocks: number | null;
  total_employees: number | null;
  total_hours: number | null;
  status: string | null;
  is_locked?: boolean | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
  deleted_at: string | null;
}

interface SupabaseOvertimeFormItemRow {
  id: string;
  form_id: string;
  overtime_date: string | null;
  block_order: number | null;
  item_order: number | null;
  block_id?: string | null;
  employee_id: string | null;
  employee_code: string | null;
  full_name: string | null;
  reason_vi: string | null;
  reason_kr: string | null;
  start_time: string | null;
  end_time: string | null;
  created_at?: string;
  deleted_at?: string | null;
}

export const OVERTIME_FORMS_STORAGE_KEY = 'hr_pro_overtime_forms_v1';
export const OVERTIME_FORMS_DELETED_KEY = 'hr_pro_overtime_forms_deleted_v1';
export const OVERTIME_FORMS_UPDATED_KEY = 'hr_pro_overtime_forms_updated_v1';

export const SUPABASE_OVERTIME_REALTIME_AND_SOFT_DELETE_SQL = `-- 1. Bổ sung cột deleted_at và is_locked cho bảng overtime_forms / overtime_form_items
ALTER TABLE public.overtime_forms ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE public.overtime_forms ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.overtime_form_items ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- 2. Chuẩn hóa RLS Policy (cho phép đọc/ghi/cập nhật deleted_at không bị chặn lỗi 42501)
ALTER TABLE public.overtime_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.overtime_form_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('overtime_forms', 'overtime_form_items')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

CREATE POLICY "Allow public full access on overtime_forms"
  ON public.overtime_forms
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow public full access on overtime_form_items"
  ON public.overtime_form_items
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

-- 3. Bật Supabase Realtime (INSERT, UPDATE, DELETE) cho cả 2 bảng
ALTER TABLE public.overtime_forms REPLICA IDENTITY FULL;
ALTER TABLE public.overtime_form_items REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'overtime_forms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.overtime_forms;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'overtime_form_items'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.overtime_form_items;
  END IF;
END $$;`;

export class OvertimeSupabaseActionError extends Error {
  code?: string;
  needsSqlFix: boolean;

  constructor(message: string, code?: string, needsSqlFix = false) {
    super(message);
    this.name = 'OvertimeSupabaseActionError';
    this.code = code;
    this.needsSqlFix = needsSqlFix;
  }
}

let cachedSupabaseClient: SupabaseClient | null = null;

export function getOvertimeSupabaseClient(): SupabaseClient {
  if (!cachedSupabaseClient) {
    cachedSupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return cachedSupabaseClient;
}

/**
 * Safe Supabase REST client wrapper for the Overtime module.
 * Reuses the app's configured SUPABASE_URL & SUPABASE_ANON_KEY (from env vars or defaults).
 */
export const overtimeSupabase = {
  url: SUPABASE_URL,
  anonKey: SUPABASE_ANON_KEY,
  async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), 7000)
      : null;

    try {
      const headers: Record<string, string> = {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      };

      const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        cache: 'no-store',
        ...options,
        headers,
        signal: controller?.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => res.statusText);
        throw new Error(`Supabase REST (${res.status}): ${errText}`);
      }

      if (res.status === 204) {
        return undefined as unknown as T;
      }

      const text = await res.text();
      return text ? (JSON.parse(text) as T) : (undefined as unknown as T);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  },
};

/**
 * Pure helper: returns true when a time string (HH:mm or HHhMM) is >= 20:10 (1210 minutes).
 */
export function isOvertimeTimeBold(timeStr: string): boolean {
  if (!timeStr) return false;
  const cleanTime = timeStr.trim().replace('h', ':');
  const [hours, minutes] = cleanTime.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return false;
  return hours * 60 + minutes >= 1210;
}

/**
 * Pure helper: calculates decimal hours between two 24h HH:mm timestamps.
 */
export function calculateHoursBetween(
  startTime: string,
  endTime: string
): number {
  if (!startTime || !endTime) return 0;
  const [startH, startM] = startTime.replace('h', ':').split(':').map(Number);
  const [endH, endM] = endTime.replace('h', ':').split(':').map(Number);
  if (
    Number.isNaN(startH) ||
    Number.isNaN(startM) ||
    Number.isNaN(endH) ||
    Number.isNaN(endM)
  ) {
    return 0;
  }
  const diffMinutes = endH * 60 + endM - (startH * 60 + startM);
  if (diffMinutes <= 0) return 0;
  return Number((diffMinutes / 60).toFixed(2));
}

/**
 * Pure helper: generates canonical overtime form code `TC-YYYYMMDD`
 * (fixed per date, e.g. `TC-20261121`).
 */
export function generateOvertimeFormCode(
  dateStr: string,
  _existingCodes: string[] = []
): string {
  const digits = (dateStr || '').replace(/\D/g, '');
  const datePart = digits.length === 8 ? digits : '20261116';
  return `TC-${datePart}`;
}

/**
 * Pure helper: formats a stored form code for display (preserving canonical `TC-YYYYMMDD`
 * while stripping any internal `-DEL-<timestamp>` soft-delete suffix).
 */
export function formatOvertimeFormCodeDisplay(formCode: string): string {
  const clean = (formCode || '').trim();
  if (!clean) return '';
  return clean.replace(/-DEL-\d+$/i, '').toUpperCase();
}

export type OvertimeStandardGroupId =
  | 'prev_day'
  | 'production_duty'
  | 'bao_tri'
  | 'jig_auto_2'
  | 'auto_1'
  | 'pe'
  | 'st'
  | 'iot'
  | 'van_phong';

export interface OvertimeStandardGroupDef {
  order: number;
  id: OvertimeStandardGroupId;
  label: string;
  presetType: 'prev_day' | 'production_duty' | 'group';
  targetGroupName?: string;
}

export const OVERTIME_STANDARD_GROUPS: readonly OvertimeStandardGroupDef[] = [
  { order: 1, id: 'prev_day', label: 'Phát sinh hôm trước', presetType: 'prev_day' },
  { order: 2, id: 'production_duty', label: 'Trực sản xuất', presetType: 'production_duty' },
  { order: 3, id: 'bao_tri', label: 'Bảo trì', presetType: 'group', targetGroupName: 'Bảo trì' },
  { order: 4, id: 'jig_auto_2', label: 'JIG/AUTO 2', presetType: 'group', targetGroupName: 'JIG/AUTO 2' },
  { order: 5, id: 'auto_1', label: 'AUTO 1', presetType: 'group', targetGroupName: 'AUTO 1' },
  { order: 6, id: 'pe', label: 'PE', presetType: 'group', targetGroupName: 'PE' },
  { order: 7, id: 'st', label: 'ST', presetType: 'group', targetGroupName: 'ST' },
  { order: 8, id: 'iot', label: 'IOT', presetType: 'group', targetGroupName: 'IOT' },
  { order: 9, id: 'van_phong', label: 'Văn phòng', presetType: 'group', targetGroupName: 'Văn phòng' },
] as const;

export interface OvertimeStandardGroupStatus {
  id: OvertimeStandardGroupId;
  order: number;
  label: string;
  isRegistered: boolean;
  count: number;
  badgeText: string;
  matchingBlockIndices: number[];
}

export function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const m = (isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  const dt = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  );
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

export function isValidIsoCalendarDate(isoDate: string): boolean {
  const m = (isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

export function resolveValidPrevDayDate(
  candidateDate: string,
  shellOvertimeDate: string
): string {
  const cleanShell = (shellOvertimeDate || '').trim().slice(0, 10);
  const effectiveShell = isValidIsoCalendarDate(cleanShell)
    ? cleanShell
    : getLocalTodayIsoDate();
  const fallbackD1 = shiftIsoDateDays(effectiveShell, -1);
  const cleanCandidate = (candidateDate || '').trim().slice(0, 10);
  if (!isValidIsoCalendarDate(cleanCandidate)) {
    return fallbackD1;
  }
  if (cleanCandidate >= effectiveShell) {
    return fallbackD1;
  }
  return cleanCandidate;
}

export function normalizeOvertimeGroupKey(name?: string | null): string {
  return normalizeSearchText(name || '')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ');
}

export function isProductionDutyReason(reasonVi?: string | null): boolean {
  const clean = (reasonVi || '').trim();
  if (!clean) return false;
  if (/trực\s*sản\s*xuất/i.test(clean)) return true;
  return normalizeSearchText(clean).includes('truc san xuat');
}

export function hasParticipantCustomReason(
  participant: Pick<OvertimeParticipantInput, 'reasonVi' | 'reasonKr'>,
  blockReasonVi: string,
  blockReasonKr: string
): boolean {
  const pVi = (participant.reasonVi || '').replace(/\r\n/g, '\n').trim();
  const pKr = (participant.reasonKr || '').replace(/\r\n/g, '\n').trim();
  if (!pVi && !pKr) return false;
  const bVi = (blockReasonVi || '').replace(/\r\n/g, '\n').trim();
  const bKr = (blockReasonKr || '').replace(/\r\n/g, '\n').trim();
  return pVi !== bVi || (Boolean(pKr) && pKr !== bKr);
}

/**
 * Pure helper: preserves the exact participant order within an overtime block
 * (employees with individual custom reasons stay in their selected/standard
 * position instead of being pushed to the bottom).
 */
export function sortParticipantsByReasonScope<
  T extends Pick<OvertimeParticipantInput, 'employeeId' | 'reasonVi' | 'reasonKr'>
>(
  participants: T[],
  _blockReasonVi?: string,
  _blockReasonKr?: string
): T[] {
  return Array.isArray(participants) ? [...participants] : [];
}

export interface ConsecutiveReasonRun<T> {
  startIndex: number;
  endIndex: number;
  rowSpan: number;
  reasonVi: string;
  reasonKr: string;
  items: T[];
}

export interface ConsecutiveReasonRowMeta {
  isFirstInRun: boolean;
  rowSpan: number;
  reasonVi: string;
  reasonKr: string;
}

/**
 * Pure helper: iterates sequentially over ordered items in a block and groups
 * adjacent items sharing identical (reasonVi, reasonKr) into consecutive runs.
 * Non-adjacent items with the same reason are kept in separate runs.
 */
export function computeConsecutiveReasonRuns<T>(
  items: T[],
  getReason: (item: T) => { reasonVi?: string | null; reasonKr?: string | null }
): {
  runs: ConsecutiveReasonRun<T>[];
  rowMeta: ConsecutiveReasonRowMeta[];
} {
  if (!Array.isArray(items) || items.length === 0) {
    return { runs: [], rowMeta: [] };
  }

  const runs: ConsecutiveReasonRun<T>[] = [];
  const rowMeta: ConsecutiveReasonRowMeta[] = new Array(items.length);

  for (let i = 0; i < items.length; i += 1) {
    const raw = getReason(items[i]);
    const cleanVi = (raw?.reasonVi || '').replace(/\r\n/g, '\n').trim();
    const cleanKr = (raw?.reasonKr || '').replace(/\r\n/g, '\n').trim();
    const prevRun = runs[runs.length - 1];

    if (prevRun && prevRun.reasonVi === cleanVi && prevRun.reasonKr === cleanKr) {
      prevRun.endIndex = i;
      prevRun.rowSpan += 1;
      prevRun.items.push(items[i]);
    } else {
      runs.push({
        startIndex: i,
        endIndex: i,
        rowSpan: 1,
        reasonVi: cleanVi,
        reasonKr: cleanKr,
        items: [items[i]],
      });
    }
  }

  for (const run of runs) {
    for (let idx = run.startIndex; idx <= run.endIndex; idx += 1) {
      rowMeta[idx] = {
        isFirstInRun: idx === run.startIndex,
        rowSpan: run.rowSpan,
        reasonVi: run.reasonVi,
        reasonKr: run.reasonKr,
      };
    }
  }

  return { runs, rowMeta };
}

/**
 * Pure helper: moves a selected employee ID one step up or down within `selectedIds`.
 */
export function moveSelectedEmployeeId(
  selectedIds: string[],
  empId: string,
  direction: 'up' | 'down'
): string[] {
  if (!Array.isArray(selectedIds) || selectedIds.length <= 1) {
    return Array.isArray(selectedIds) ? [...selectedIds] : [];
  }
  const index = selectedIds.indexOf(empId);
  if (index === -1) return [...selectedIds];
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= selectedIds.length) {
    return [...selectedIds];
  }
  const next = [...selectedIds];
  const temp = next[index];
  next[index] = next[targetIndex];
  next[targetIndex] = temp;
  return next;
}

/**
 * Pure helper: checks whether `selectedIds` already follows the order of `referenceOrderIds`
 * (ignoring IDs not present in `referenceOrderIds`).
 */
export function isSelectionMatchingReferenceOrder(
  selectedIds: string[],
  referenceOrderIds: string[]
): boolean {
  if (!Array.isArray(selectedIds) || selectedIds.length <= 1) return true;
  const rankMap = new Map<string, number>();
  referenceOrderIds.forEach((id, idx) => {
    if (!rankMap.has(id)) rankMap.set(id, idx);
  });
  let lastRank = -1;
  for (const id of selectedIds) {
    const rank = rankMap.get(id);
    if (rank === undefined) continue;
    if (rank < lastRank) return false;
    lastRank = rank;
  }
  return true;
}

/**
 * Pure helper: toggles or inserts newly selected employee IDs while preserving standard
 * reference order unless the user has manually reordered participants.
 */
export function insertSelectedEmployeeIdByReferenceOrder(
  selectedIds: string[],
  empId: string,
  referenceOrderIds: string[],
  preserveManualOrder: boolean
): string[] {
  if (selectedIds.includes(empId)) {
    return selectedIds.filter((id) => id !== empId);
  }
  const next = [...selectedIds, empId];
  if (preserveManualOrder) {
    return next;
  }
  const rankMap = new Map<string, number>();
  referenceOrderIds.forEach((id, idx) => {
    if (!rankMap.has(id)) rankMap.set(id, idx);
  });
  return next
    .map((id, idx) => ({ id, idx, rank: rankMap.get(id) }))
    .sort((a, b) => {
      const rA = a.rank ?? Number.MAX_SAFE_INTEGER;
      const rB = b.rank ?? Number.MAX_SAFE_INTEGER;
      if (rA !== rB) return rA - rB;
      return a.idx - b.idx;
    })
    .map((entry) => entry.id);
}

/**
 * Pure helper: renders modal employee list so checked employees appear in the exact order
 * of `selectedIds` across their occupied slots while unselected/disabled employees stay in place.
 */
export function orderEmployeesForModalDisplay<T extends { id: string }>(
  referenceEmployees: T[],
  selectedIds: string[]
): T[] {
  if (!Array.isArray(referenceEmployees) || referenceEmployees.length <= 1) {
    return Array.isArray(referenceEmployees) ? [...referenceEmployees] : [];
  }
  if (!Array.isArray(selectedIds) || selectedIds.length <= 1) {
    return [...referenceEmployees];
  }

  const empById = new Map(referenceEmployees.map((e) => [e.id, e]));
  const selectedInRefSet = new Set<string>();
  const orderedSelected: T[] = [];
  for (const id of selectedIds) {
    if (selectedInRefSet.has(id)) continue;
    const emp = empById.get(id);
    if (emp) {
      selectedInRefSet.add(id);
      orderedSelected.push(emp);
    }
  }

  if (orderedSelected.length <= 1) {
    return [...referenceEmployees];
  }

  let cursor = 0;
  return referenceEmployees.map((emp) => {
    if (!selectedInRefSet.has(emp.id)) {
      return emp;
    }
    const replacement = orderedSelected[cursor];
    cursor += 1;
    return replacement || emp;
  });
}

const STANDARD_GROUP_ORDER_MAP = new Map<string, number>(
  OVERTIME_STANDARD_GROUPS.filter((g) => g.targetGroupName).map((g) => [
    normalizeOvertimeGroupKey(g.targetGroupName),
    g.order,
  ])
);

function resolveBlockStandardOrderTier(
  block: {
    overtimeDate?: string;
    reasonVi: string;
    selectedEmployeeIds: string[];
    participants?: Array<{ employeeId: string }>;
  },
  shellDate: string,
  employeeMap: Map<string, Employee>
): { tier: number; dateKey: string } {
  const blockDate = (block.overtimeDate || '').trim().slice(0, 10);
  if (blockDate && shellDate && blockDate < shellDate) {
    return { tier: 1, dateKey: blockDate };
  }
  if (isProductionDutyReason(block.reasonVi)) {
    return { tier: 2, dateKey: blockDate || shellDate };
  }

  const empIds =
    Array.isArray(block.participants) && block.participants.length > 0
      ? block.participants.map((p) => p.employeeId)
      : block.selectedEmployeeIds || [];

  let bestOrder = 99;
  for (const empId of empIds) {
    const dept = employeeMap.get(empId)?.department;
    const matchedOrder = STANDARD_GROUP_ORDER_MAP.get(
      normalizeOvertimeGroupKey(dept)
    );
    if (matchedOrder !== undefined && matchedOrder < bestOrder) {
      bestOrder = matchedOrder;
    }
  }

  return { tier: bestOrder, dateKey: blockDate || shellDate };
}

/**
 * Pure helper: auto-sorts overtime blocks according to standard 1 -> 9 priority:
 * #1 Phát sinh hôm trước (chronological D-2 -> D-1), #2 Trực sản xuất,
 * #3 Bảo trì, #4 JIG/AUTO 2, #5 AUTO 1, #6 PE, #7 ST, #8 IOT, #9 Văn phòng, #10 Others.
 */
export function sortOvertimeBlocksByStandardOrder<
  T extends {
    overtimeDate?: string;
    reasonVi: string;
    selectedEmployeeIds: string[];
    participants?: Array<{ employeeId: string }>;
  }
>(
  blocks: T[],
  shellOvertimeDate: string,
  employeeMap: Map<string, Employee>
): T[] {
  if (!Array.isArray(blocks) || blocks.length <= 1) {
    return Array.isArray(blocks) ? [...blocks] : [];
  }
  const cleanShellDate = (shellOvertimeDate || '').trim().slice(0, 10);
  return blocks
    .map((block, index) => ({
      block,
      index,
      ...resolveBlockStandardOrderTier(block, cleanShellDate, employeeMap),
    }))
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.tier === 1 && a.dateKey !== b.dateKey) {
        return a.dateKey.localeCompare(b.dateKey);
      }
      return a.index - b.index;
    })
    .map((entry) => entry.block);
}

/**
 * Pure helper: evaluates registration status & count badges for all 9 standard overtime groups
 * against the active form's blocks and target shell date.
 */
export function analyzeOvertimeFormGroupStatus(
  blocks: OvertimeBlockInput[],
  shellOvertimeDate: string,
  employeeMap: Map<string, Employee>
): Record<OvertimeStandardGroupId, OvertimeStandardGroupStatus> {
  const cleanShellDate = (shellOvertimeDate || '').trim().slice(0, 10);
  const safeBlocks = Array.isArray(blocks) ? blocks : [];

  const prevDayDates = new Set<string>();
  const prevDayBlockIndices: number[] = [];

  const prodDutyEmpIds = new Set<string>();
  const prodDutyBlockIndices: number[] = [];

  const groupEmpSets = new Map<OvertimeStandardGroupId, Set<string>>();
  const groupBlockIndices = new Map<OvertimeStandardGroupId, number[]>();

  for (const def of OVERTIME_STANDARD_GROUPS) {
    if (def.presetType === 'group') {
      groupEmpSets.set(def.id, new Set<string>());
      groupBlockIndices.set(def.id, []);
    }
  }

  safeBlocks.forEach((block, idx) => {
    const blockDate = (block.overtimeDate || '').trim().slice(0, 10);
    const isPrevDay = Boolean(
      blockDate && cleanShellDate && blockDate < cleanShellDate
    );
    const isProdDuty = isProductionDutyReason(block.reasonVi);
    const empIds = Array.from(
      new Set(
        (Array.isArray(block.participants) && block.participants.length > 0
          ? block.participants.map((p) => p.employeeId)
          : block.selectedEmployeeIds || []
        ).filter(Boolean)
      )
    );

    if (isPrevDay) {
      prevDayDates.add(blockDate);
      prevDayBlockIndices.push(idx);
    }

    if (isProdDuty) {
      prodDutyBlockIndices.push(idx);
      for (const empId of empIds) {
        prodDutyEmpIds.add(empId);
      }
    }

    // Standard groups #3 -> #9 reflect current-date non-production-duty groups
    const isCurrentDay = !cleanShellDate || !blockDate || blockDate === cleanShellDate;
    if (isCurrentDay && !isProdDuty) {
      const matchedGroupsInBlock = new Set<OvertimeStandardGroupId>();
      for (const empId of empIds) {
        const deptKey = normalizeOvertimeGroupKey(
          employeeMap.get(empId)?.department
        );
        if (!deptKey) continue;
        for (const def of OVERTIME_STANDARD_GROUPS) {
          if (
            def.presetType === 'group' &&
            def.targetGroupName &&
            normalizeOvertimeGroupKey(def.targetGroupName) === deptKey
          ) {
            groupEmpSets.get(def.id)!.add(empId);
            matchedGroupsInBlock.add(def.id);
          }
        }
      }
      for (const gid of matchedGroupsInBlock) {
        groupBlockIndices.get(gid)!.push(idx);
      }
    }
  });

  const result = {} as Record<OvertimeStandardGroupId, OvertimeStandardGroupStatus>;

  for (const def of OVERTIME_STANDARD_GROUPS) {
    if (def.id === 'prev_day') {
      const count = prevDayDates.size;
      const isRegistered = prevDayBlockIndices.length > 0;
      result.prev_day = {
        id: 'prev_day',
        order: def.order,
        label: def.label,
        isRegistered,
        count,
        badgeText: isRegistered ? `${count} ngày` : '',
        matchingBlockIndices: prevDayBlockIndices,
      };
    } else if (def.id === 'production_duty') {
      const count = prodDutyEmpIds.size;
      const isRegistered = prodDutyBlockIndices.length > 0;
      result.production_duty = {
        id: 'production_duty',
        order: def.order,
        label: def.label,
        isRegistered,
        count,
        badgeText: isRegistered && count > 0 ? `${count} người` : '',
        matchingBlockIndices: prodDutyBlockIndices,
      };
    } else {
      const empSet = groupEmpSets.get(def.id)!;
      const blockIndices = groupBlockIndices.get(def.id)!;
      const count = empSet.size;
      const isRegistered = count > 0;
      result[def.id] = {
        id: def.id,
        order: def.order,
        label: def.label,
        isRegistered,
        count,
        badgeText: isRegistered ? `${count} người` : '',
        matchingBlockIndices: blockIndices,
      };
    }
  }

  return result;
}

export interface OvertimePrevDayGroupConfig {
  groupKey: string;
  department: string;
  startTime: string;
  endTime: string;
  reasonVi: string;
  reasonKr: string;
}

export interface SelectedDepartmentGroupBucket {
  groupKey: string;
  department: string;
  employeeIds: string[];
}

/**
 * Pure helper: groups selected employee IDs by normalized department name,
 * preserving first-appearance department order and member order within each group.
 */
export function groupSelectedEmployeesByDepartment(
  selectedEmployeeIds: string[],
  employeeMap: Map<string, Employee>
): SelectedDepartmentGroupBucket[] {
  if (!Array.isArray(selectedEmployeeIds) || selectedEmployeeIds.length === 0) {
    return [];
  }
  const buckets = new Map<string, SelectedDepartmentGroupBucket>();
  for (const empId of selectedEmployeeIds) {
    if (!empId) continue;
    const rawDept = (employeeMap.get(empId)?.department || '').trim();
    const groupKey = normalizeOvertimeGroupKey(rawDept) || '__other__';
    const existing = buckets.get(groupKey);
    if (existing) {
      if (!existing.employeeIds.includes(empId)) {
        existing.employeeIds.push(empId);
      }
    } else {
      buckets.set(groupKey, {
        groupKey,
        department: rawDept || 'Khác',
        employeeIds: [empId],
      });
    }
  }
  return Array.from(buckets.values());
}

/**
 * Pure helper: groups items belonging to `Phát sinh hôm trước` cleanly by department
 * (preserving first-appearance department order and internal order within each group)
 * so consecutive reason runs (`rowSpan`) merge cleanly per group across A4 Preview, PNG, and Excel.
 */
export function orderPrevDayItemsByDepartmentGroup<T>(
  items: T[],
  getEmployeeId: (item: T) => string,
  employeeMap: Map<string, Employee>
): T[] {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const empId = getEmployeeId(item);
    const rawDept = (employeeMap.get(empId)?.department || '').trim();
    const groupKey = normalizeOvertimeGroupKey(rawDept) || '__other__';
    const list = buckets.get(groupKey);
    if (list) {
      list.push(item);
    } else {
      buckets.set(groupKey, [item]);
    }
  }
  const ordered: T[] = [];
  for (const list of buckets.values()) {
    ordered.push(...list);
  }
  return ordered;
}

export interface BuildPrevDayMultiGroupPayloadParams {
  overtimeDate: string;
  selectedEmployeeIds: string[];
  employeeMap: Map<string, Employee>;
  sharedStartTime: string;
  sharedEndTime: string;
  sharedReasonVi: string;
  sharedReasonKr: string;
  groupConfigs: Record<string, OvertimePrevDayGroupConfig>;
  customTimes: Record<string, { startTime: string; endTime: string }>;
  customReasons: Record<string, { reasonVi: string; reasonKr: string }>;
  preserveManualOrder?: boolean;
}

export interface BuildPrevDayMultiGroupPayloadResult {
  payload: EditedGroupBlockInput;
  missingReasonGroupKeys: string[];
  missingReasonGroupLabels: string[];
}

/**
 * Pure helper: resolves 3-tier precedence (individual custom > per-group config > shared fallback)
 * for `Phát sinh hôm trước` with multiple groups in the same prior date, returning a clean
 * `EditedGroupBlockInput` ordered by department group for seamless `rowSpan` merging.
 */
export function buildPrevDayMultiGroupPayload(
  params: BuildPrevDayMultiGroupPayloadParams
): BuildPrevDayMultiGroupPayloadResult {
  const {
    overtimeDate,
    selectedEmployeeIds,
    employeeMap,
    sharedStartTime,
    sharedEndTime,
    sharedReasonVi,
    sharedReasonKr,
    groupConfigs,
    customTimes,
    customReasons,
    preserveManualOrder = false,
  } = params;

  const normSharedStart = normalize24hTime(sharedStartTime, '16:10');
  const normSharedEnd = normalize24hTime(sharedEndTime, '18:10');
  const cleanSharedVi = (sharedReasonVi || '').trim();
  const cleanSharedKr = (sharedReasonKr || '').trim();

  const orderedIds = preserveManualOrder
    ? [...selectedEmployeeIds]
    : orderPrevDayItemsByDepartmentGroup(
        selectedEmployeeIds,
        (id) => id,
        employeeMap
      );

  const missingReasonGroupKeys: string[] = [];
  const missingReasonGroupLabels: string[] = [];
  const missingKeySet = new Set<string>();

  const resolvedPerEmp = orderedIds.map((empId) => {
    const rawDept = (employeeMap.get(empId)?.department || '').trim();
    const groupKey = normalizeOvertimeGroupKey(rawDept) || '__other__';
    const grpCfg = groupConfigs[groupKey];

    const grpStart = grpCfg?.startTime
      ? normalize24hTime(grpCfg.startTime, normSharedStart)
      : normSharedStart;
    const grpEnd = grpCfg?.endTime
      ? normalize24hTime(grpCfg.endTime, normSharedEnd)
      : normSharedEnd;

    const grpVi = (grpCfg?.reasonVi || '').trim();
    const grpKr = (grpCfg?.reasonKr || '').trim();

    const baseVi = grpVi || cleanSharedVi;
    const baseKr = grpVi ? grpKr : cleanSharedKr;

    const indTime = customTimes[empId];
    const finalStart = indTime?.startTime
      ? normalize24hTime(indTime.startTime, grpStart)
      : grpStart;
    const finalEnd = indTime?.endTime
      ? normalize24hTime(indTime.endTime, grpEnd)
      : grpEnd;

    const indReason = customReasons[empId];
    const indVi = (indReason?.reasonVi || '').trim();
    const indKr = (indReason?.reasonKr || '').trim();

    const finalVi = indVi || baseVi;
    const finalKr = indVi || indKr ? indKr : baseKr;

    if (!finalVi && !missingKeySet.has(groupKey)) {
      missingKeySet.add(groupKey);
      missingReasonGroupKeys.push(groupKey);
      missingReasonGroupLabels.push(rawDept || 'Khác');
    }

    return {
      empId,
      startTime: finalStart,
      endTime: finalEnd,
      reasonVi: finalVi,
      reasonKr: finalKr,
    };
  });

  const primary = resolvedPerEmp[0];
  const blockStart = primary?.startTime || normSharedStart;
  const blockEnd = primary?.endTime || normSharedEnd;
  const blockReasonVi = primary?.reasonVi || cleanSharedVi;
  const blockReasonKr = primary?.reasonKr || cleanSharedKr;

  const outCustomTimes: Record<string, { startTime: string; endTime: string }> = {};
  const outCustomReasons: Record<string, { reasonVi: string; reasonKr: string }> = {};

  for (const item of resolvedPerEmp) {
    if (item.startTime !== blockStart || item.endTime !== blockEnd) {
      outCustomTimes[item.empId] = {
        startTime: item.startTime,
        endTime: item.endTime,
      };
    }
    if (
      item.reasonVi !== blockReasonVi ||
      (item.reasonKr && item.reasonKr !== blockReasonKr)
    ) {
      outCustomReasons[item.empId] = {
        reasonVi: item.reasonVi || blockReasonVi,
        reasonKr: item.reasonKr,
      };
    }
  }

  return {
    payload: {
      overtimeDate,
      startTime: blockStart,
      endTime: blockEnd,
      reasonVi: blockReasonVi,
      reasonKr: blockReasonKr,
      selectedEmployeeIds: orderedIds,
      customTimes: outCustomTimes,
      customReasons: outCustomReasons,
    },
    missingReasonGroupKeys,
    missingReasonGroupLabels,
  };
}

export interface BuildPrevDaySplitPayloadsResult {
  payloads: EditedGroupBlockInput[];
  isSplitByGroup: boolean;
  missingReasonGroupKeys: string[];
  missingReasonGroupLabels: string[];
}

/**
 * Pure helper: when `Phát sinh hôm trước` has >= 2 department groups configured separately
 * (or having distinct hours / reasons), splits them into independent `EditedGroupBlockInput`
 * payloads — one per department group — sharing the same `overtimeDate` so each group renders
 * as its own `OvertimeTaskBlock` with clean TV-PSGC2022 reason cell merging.
 * Otherwise falls back to a single unified payload via `buildPrevDayMultiGroupPayload`.
 */
export function buildPrevDaySplitPayloads(
  params: BuildPrevDayMultiGroupPayloadParams
): BuildPrevDaySplitPayloadsResult {
  const {
    overtimeDate,
    selectedEmployeeIds,
    employeeMap,
    sharedStartTime,
    sharedEndTime,
    sharedReasonVi,
    sharedReasonKr,
    groupConfigs,
    customTimes,
    customReasons,
    preserveManualOrder = false,
  } = params;

  const unified = buildPrevDayMultiGroupPayload(params);
  const orderedIds = unified.payload.selectedEmployeeIds;
  const buckets = groupSelectedEmployeesByDepartment(orderedIds, employeeMap);

  if (buckets.length < 2) {
    return {
      payloads: [unified.payload],
      isSplitByGroup: false,
      missingReasonGroupKeys: unified.missingReasonGroupKeys,
      missingReasonGroupLabels: unified.missingReasonGroupLabels,
    };
  }

  const normSharedStart = normalize24hTime(sharedStartTime, '16:10');
  const normSharedEnd = normalize24hTime(sharedEndTime, '18:10');
  const cleanSharedVi = (sharedReasonVi || '').trim();
  const cleanSharedKr = (sharedReasonKr || '').trim();

  const hasAnyExplicitGroupConfig = buckets.some((b) =>
    Boolean(groupConfigs[b.groupKey])
  );
  const signatures = new Set<string>();

  const perBucketPayloads: EditedGroupBlockInput[] = buckets.map((bucket) => {
    const grpCfg = groupConfigs[bucket.groupKey];
    const grpStart = grpCfg?.startTime
      ? normalize24hTime(grpCfg.startTime, normSharedStart)
      : normSharedStart;
    const grpEnd = grpCfg?.endTime
      ? normalize24hTime(grpCfg.endTime, normSharedEnd)
      : normSharedEnd;
    const grpVi = (grpCfg?.reasonVi || '').trim();
    const grpKr = (grpCfg?.reasonKr || '').trim();

    const baseVi = grpVi || cleanSharedVi;
    const baseKr = grpVi ? grpKr : cleanSharedKr;

    const resolvedInBucket = bucket.employeeIds.map((empId) => {
      const indTime = customTimes[empId];
      const finalStart = indTime?.startTime
        ? normalize24hTime(indTime.startTime, grpStart)
        : grpStart;
      const finalEnd = indTime?.endTime
        ? normalize24hTime(indTime.endTime, grpEnd)
        : grpEnd;

      const indReason = customReasons[empId];
      const indVi = (indReason?.reasonVi || '').trim();
      const indKr = (indReason?.reasonKr || '').trim();

      const finalVi = indVi || baseVi;
      const finalKr = indVi || indKr ? indKr : baseKr;

      return {
        empId,
        startTime: finalStart,
        endTime: finalEnd,
        reasonVi: finalVi,
        reasonKr: finalKr,
      };
    });

    const firstValid = resolvedInBucket[0];
    const blockStart = baseVi ? grpStart : firstValid?.startTime || grpStart;
    const blockEnd = baseVi ? grpEnd : firstValid?.endTime || grpEnd;
    const blockReasonVi = baseVi || firstValid?.reasonVi || '';
    const blockReasonKr = baseVi ? baseKr : firstValid?.reasonKr || '';

    const outCustomTimes: Record<string, { startTime: string; endTime: string }> =
      {};
    const outCustomReasons: Record<
      string,
      { reasonVi: string; reasonKr: string }
    > = {};

    for (const item of resolvedInBucket) {
      if (item.startTime !== blockStart || item.endTime !== blockEnd) {
        outCustomTimes[item.empId] = {
          startTime: item.startTime,
          endTime: item.endTime,
        };
      }
      if (
        item.reasonVi !== blockReasonVi ||
        (item.reasonKr && item.reasonKr !== blockReasonKr)
      ) {
        outCustomReasons[item.empId] = {
          reasonVi: item.reasonVi || blockReasonVi,
          reasonKr: item.reasonKr,
        };
      }
    }

    signatures.add(
      `${blockStart}|${blockEnd}|${blockReasonVi}|${blockReasonKr}`
    );

    return {
      overtimeDate,
      startTime: blockStart,
      endTime: blockEnd,
      reasonVi: blockReasonVi,
      reasonKr: blockReasonKr,
      selectedEmployeeIds: preserveManualOrder
        ? orderedIds.filter((id) => bucket.employeeIds.includes(id))
        : [...bucket.employeeIds],
      customTimes: outCustomTimes,
      customReasons: outCustomReasons,
    };
  });

  const hasCrossBucketCustomVariance =
    Object.keys(unified.payload.customReasons || {}).length > 0 ||
    Object.keys(unified.payload.customTimes || {}).length > 0;

  const shouldSplit =
    hasAnyExplicitGroupConfig ||
    signatures.size >= 2 ||
    hasCrossBucketCustomVariance;

  if (!shouldSplit) {
    return {
      payloads: [unified.payload],
      isSplitByGroup: false,
      missingReasonGroupKeys: unified.missingReasonGroupKeys,
      missingReasonGroupLabels: unified.missingReasonGroupLabels,
    };
  }

  return {
    payloads: perBucketPayloads,
    isSplitByGroup: true,
    missingReasonGroupKeys: unified.missingReasonGroupKeys,
    missingReasonGroupLabels: unified.missingReasonGroupLabels,
  };
}

export interface OvertimeGroupEditSeed {
  groupId: OvertimeStandardGroupId;
  editingBlockIndices: number[];
  overtimeDate: string;
  startTime: string;
  endTime: string;
  reasonVi: string;
  reasonKr: string;
  selectedEmployeeIds: string[];
  customTimes: Record<string, { startTime: string; endTime: string }>;
  customReasons: Record<string, { reasonVi: string; reasonKr: string }>;
  groupConfigs?: Record<string, OvertimePrevDayGroupConfig>;
  hasDistinctGroupConfigs?: boolean;
}

/**
 * Pure helper: extracts the current registered data of a standard overtime group
 * (shared times, shared Vietnamese/Korean reasons, selected employees, and per-employee
 * custom times/reasons) so the Manual Overtime Group Modal can reopen in Edit mode.
 */
export function extractStandardGroupEditSeed(params: {
  blocks: OvertimeBlockInput[];
  groupDef: OvertimeStandardGroupDef;
  shellOvertimeDate: string;
  employeeMap: Map<string, Employee>;
  preferredPriorDate?: string;
}): OvertimeGroupEditSeed | null {
  const {
    blocks,
    groupDef,
    shellOvertimeDate,
    employeeMap,
    preferredPriorDate,
  } = params;
  const cleanShellDate = (shellOvertimeDate || '').trim().slice(0, 10);
  const statusMap = analyzeOvertimeFormGroupStatus(
    blocks,
    cleanShellDate,
    employeeMap
  );
  const groupStatus = statusMap[groupDef.id];
  if (
    !groupStatus ||
    !groupStatus.isRegistered ||
    groupStatus.matchingBlockIndices.length === 0
  ) {
    return null;
  }

  let editingBlockIndices = [...groupStatus.matchingBlockIndices];
  let resolvedDate = cleanShellDate;

  if (groupDef.id === 'prev_day') {
    const priorDates = Array.from(
      new Set(
        editingBlockIndices
          .map((idx) => (blocks[idx]?.overtimeDate || '').trim().slice(0, 10))
          .filter(Boolean)
      )
    ).sort();

    const d1 = shiftIsoDateDays(cleanShellDate, -1);
    const d2 = shiftIsoDateDays(cleanShellDate, -2);
    const cleanPref = (preferredPriorDate || '').trim().slice(0, 10);

    if (cleanPref && priorDates.includes(cleanPref)) {
      resolvedDate = cleanPref;
    } else if (priorDates.includes(d1)) {
      resolvedDate = d1;
    } else if (priorDates.includes(d2)) {
      resolvedDate = d2;
    } else {
      resolvedDate = priorDates[priorDates.length - 1] || d1;
    }

    const filteredIndices = editingBlockIndices.filter(
      (idx) => (blocks[idx]?.overtimeDate || '').trim().slice(0, 10) === resolvedDate
    );
    if (filteredIndices.length > 0) {
      editingBlockIndices = filteredIndices;
    }
  } else {
    const firstBlockDate = (
      blocks[editingBlockIndices[0]]?.overtimeDate || ''
    )
      .trim()
      .slice(0, 10);
    resolvedDate = firstBlockDate || cleanShellDate;
  }

  const targetDeptKey =
    groupDef.presetType === 'group' && groupDef.targetGroupName
      ? normalizeOvertimeGroupKey(groupDef.targetGroupName)
      : '';

  const primaryBlock = blocks[editingBlockIndices[0]];
  if (!primaryBlock) return null;

  const commonReasonVi = (primaryBlock.reasonVi || '').trim();
  const commonReasonKr = (primaryBlock.reasonKr || '').trim();
  const fallbackStart = normalize24hTime(
    (primaryBlock.startTime || '').replace(/h/i, ':'),
    '16:10'
  );
  const fallbackEnd = normalize24hTime(
    (primaryBlock.endTime || '').replace(/h/i, ':'),
    '18:10'
  );

  interface CollectedParticipant {
    employeeId: string;
    startTime: string;
    endTime: string;
    reasonVi: string;
    reasonKr: string;
    blockReasonVi: string;
    blockReasonKr: string;
  }

  const collected: CollectedParticipant[] = [];
  const seenEmpIds = new Set<string>();

  for (const idx of editingBlockIndices) {
    const block = blocks[idx];
    if (!block) continue;
    const blockStart = normalize24hTime(
      (block.startTime || '').replace(/h/i, ':'),
      fallbackStart
    );
    const blockEnd = normalize24hTime(
      (block.endTime || '').replace(/h/i, ':'),
      fallbackEnd
    );
    const rawParticipants: OvertimeParticipantInput[] =
      Array.isArray(block.participants) && block.participants.length > 0
        ? block.participants
        : (block.selectedEmployeeIds || []).map((id) => ({
            employeeId: id,
            startTime: blockStart,
            endTime: blockEnd,
          }));

    for (const p of rawParticipants) {
      if (!p.employeeId || seenEmpIds.has(p.employeeId)) continue;
      if (targetDeptKey) {
        const empDeptKey = normalizeOvertimeGroupKey(
          employeeMap.get(p.employeeId)?.department
        );
        if (empDeptKey !== targetDeptKey) continue;
      }
      seenEmpIds.add(p.employeeId);
      collected.push({
        employeeId: p.employeeId,
        startTime: normalize24hTime(
          (p.startTime || '').replace(/h/i, ':'),
          blockStart
        ),
        endTime: normalize24hTime(
          (p.endTime || '').replace(/h/i, ':'),
          blockEnd
        ),
        reasonVi: (p.reasonVi || '').trim(),
        reasonKr: (p.reasonKr || '').trim(),
        blockReasonVi: (block.reasonVi || '').trim(),
        blockReasonKr: (block.reasonKr || '').trim(),
      });
    }
  }

  // Pick the most frequent (startTime, endTime) pair as the common time range
  let commonStart = fallbackStart;
  let commonEnd = fallbackEnd;
  if (collected.length > 0) {
    const pairCounts = new Map<string, { count: number; start: string; end: string }>();
    for (const item of collected) {
      const key = `${item.startTime}::${item.endTime}`;
      const prev = pairCounts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        pairCounts.set(key, { count: 1, start: item.startTime, end: item.endTime });
      }
    }
    let bestCount = -1;
    const fallbackPairKey = `${fallbackStart}::${fallbackEnd}`;
    for (const [key, entry] of pairCounts.entries()) {
      if (
        entry.count > bestCount ||
        (entry.count === bestCount && key === fallbackPairKey)
      ) {
        bestCount = entry.count;
        commonStart = entry.start;
        commonEnd = entry.end;
      }
    }
  }

  const selectedEmployeeIds: string[] = [];
  const customTimes: Record<string, { startTime: string; endTime: string }> = {};
  const customReasons: Record<string, { reasonVi: string; reasonKr: string }> = {};

  // For `prev_day`, detect whether >= 2 department groups have distinct times or reasons
  let groupConfigs: Record<string, OvertimePrevDayGroupConfig> | undefined;
  let hasDistinctGroupConfigs = false;

  if (groupDef.id === 'prev_day' && collected.length > 0) {
    const byDept = new Map<
      string,
      { department: string; items: CollectedParticipant[] }
    >();
    for (const item of collected) {
      const rawDept = (employeeMap.get(item.employeeId)?.department || '').trim();
      const groupKey = normalizeOvertimeGroupKey(rawDept) || '__other__';
      const bucket = byDept.get(groupKey);
      if (bucket) {
        bucket.items.push(item);
      } else {
        byDept.set(groupKey, {
          department: rawDept || 'Khác',
          items: [item],
        });
      }
    }

    if (byDept.size >= 2) {
      const computedConfigs: Record<string, OvertimePrevDayGroupConfig> = {};
      const signatures = new Set<string>();

      for (const [groupKey, bucket] of byDept.entries()) {
        // Group modal time pair
        const tCounts = new Map<
          string,
          { count: number; start: string; end: string }
        >();
        for (const it of bucket.items) {
          const tk = `${it.startTime}::${it.endTime}`;
          const prev = tCounts.get(tk);
          if (prev) prev.count += 1;
          else tCounts.set(tk, { count: 1, start: it.startTime, end: it.endTime });
        }
        let gStart = bucket.items[0].startTime;
        let gEnd = bucket.items[0].endTime;
        let bestT = -1;
        for (const entry of tCounts.values()) {
          if (entry.count > bestT) {
            bestT = entry.count;
            gStart = entry.start;
            gEnd = entry.end;
          }
        }

        // Group modal reason pair
        const rCounts = new Map<
          string,
          { count: number; vi: string; kr: string }
        >();
        for (const it of bucket.items) {
          const effVi = it.reasonVi || it.blockReasonVi;
          const effKr =
            it.reasonVi || it.reasonKr ? it.reasonKr : it.blockReasonKr;
          const rk = `${effVi}::${effKr}`;
          const prev = rCounts.get(rk);
          if (prev) prev.count += 1;
          else rCounts.set(rk, { count: 1, vi: effVi, kr: effKr });
        }
        let gVi =
          bucket.items[0].reasonVi || bucket.items[0].blockReasonVi;
        let gKr =
          bucket.items[0].reasonVi || bucket.items[0].reasonKr
            ? bucket.items[0].reasonKr
            : bucket.items[0].blockReasonKr;
        let bestR = -1;
        for (const entry of rCounts.values()) {
          if (entry.count > bestR) {
            bestR = entry.count;
            gVi = entry.vi;
            gKr = entry.kr;
          }
        }

        computedConfigs[groupKey] = {
          groupKey,
          department: bucket.department,
          startTime: gStart,
          endTime: gEnd,
          reasonVi: gVi,
          reasonKr: gKr,
        };
        signatures.add(`${gStart}|${gEnd}|${gVi}|${gKr}`);
      }

      if (signatures.size >= 2) {
        hasDistinctGroupConfigs = true;
        groupConfigs = computedConfigs;
      }
    }
  }

  for (const item of collected) {
    selectedEmployeeIds.push(item.employeeId);
    const rawDept = (employeeMap.get(item.employeeId)?.department || '').trim();
    const groupKey = normalizeOvertimeGroupKey(rawDept) || '__other__';
    const grpCfg = hasDistinctGroupConfigs ? groupConfigs?.[groupKey] : undefined;

    const refStart = grpCfg ? grpCfg.startTime : commonStart;
    const refEnd = grpCfg ? grpCfg.endTime : commonEnd;
    const refVi = grpCfg ? grpCfg.reasonVi : commonReasonVi;
    const refKr = grpCfg ? grpCfg.reasonKr : commonReasonKr;

    if (item.startTime !== refStart || item.endTime !== refEnd) {
      customTimes[item.employeeId] = {
        startTime: item.startTime,
        endTime: item.endTime,
      };
    }

    const effectiveVi = item.reasonVi || item.blockReasonVi;
    const effectiveKr =
      item.reasonVi || item.reasonKr ? item.reasonKr : item.blockReasonKr;
    if (
      hasParticipantCustomReason(
        { reasonVi: effectiveVi, reasonKr: effectiveKr },
        refVi,
        refKr
      )
    ) {
      customReasons[item.employeeId] = {
        reasonVi: effectiveVi || refVi,
        reasonKr: effectiveKr,
      };
    }
  }

  return {
    groupId: groupDef.id,
    editingBlockIndices,
    overtimeDate: resolvedDate,
    startTime: commonStart,
    endTime: commonEnd,
    reasonVi: commonReasonVi,
    reasonKr: commonReasonKr,
    selectedEmployeeIds,
    customTimes,
    customReasons,
    ...(hasDistinctGroupConfigs && groupConfigs
      ? { groupConfigs, hasDistinctGroupConfigs: true }
      : {}),
  };
}

export type OvertimeModalReasonEntryMode = 'shared' | 'per_person';

/**
 * Pure helper: returns true when an existing overtime group edit seed contains
 * participants with distinct individual reasons (4-separate, 2-2 pairs, or 1 exception),
 * so Edit mode opens directly in `Nhập riêng từng người`.
 */
export function shouldOpenPerPersonModeFromEditSeed(
  editSeed?: OvertimeGroupEditSeed | null
): boolean {
  if (!editSeed) return false;
  return Object.keys(editSeed.customReasons || {}).length > 0;
}

/**
 * Pure helper: hydrates explicit per-employee time & reason entries for EVERY
 * selected employee in `editSeed` (falling back to groupConfig or block defaults)
 * so inline per-person fields never open blank when editing existing groups.
 */
export function hydratePerPersonStateFromEditSeed(
  editSeed: OvertimeGroupEditSeed,
  employeeMap: Map<string, Employee>
): {
  customTimes: Record<string, { startTime: string; endTime: string }>;
  customReasons: Record<string, { reasonVi: string; reasonKr: string }>;
  krManualFlags: Record<string, boolean>;
} {
  const customTimes: Record<string, { startTime: string; endTime: string }> = {};
  const customReasons: Record<string, { reasonVi: string; reasonKr: string }> =
    {};
  const krManualFlags: Record<string, boolean> = {};

  const fallbackStart = normalize24hTime(editSeed.startTime, '16:10');
  const fallbackEnd = normalize24hTime(editSeed.endTime, '18:10');
  const fallbackVi = (editSeed.reasonVi || '').replace(/\r\n/g, '\n').trim();
  const fallbackKr = (editSeed.reasonKr || '').replace(/\r\n/g, '\n').trim();

  for (const empId of editSeed.selectedEmployeeIds || []) {
    if (!empId) continue;
    const rawDept = (employeeMap.get(empId)?.department || '').trim();
    const deptKey = normalizeOvertimeGroupKey(rawDept) || '__other__';
    const grpCfg =
      editSeed.hasDistinctGroupConfigs && editSeed.groupConfigs
        ? editSeed.groupConfigs[deptKey]
        : undefined;

    const indTime = editSeed.customTimes?.[empId];
    customTimes[empId] = {
      startTime: normalize24hTime(
        indTime?.startTime || grpCfg?.startTime || fallbackStart,
        fallbackStart
      ),
      endTime: normalize24hTime(
        indTime?.endTime || grpCfg?.endTime || fallbackEnd,
        fallbackEnd
      ),
    };

    const indReason = editSeed.customReasons?.[empId];
    const resolvedVi = (
      indReason?.reasonVi ||
      grpCfg?.reasonVi ||
      fallbackVi
    )
      .replace(/\r\n/g, '\n')
      .trim();
    const resolvedKr = (
      indReason?.reasonVi || indReason?.reasonKr
        ? indReason?.reasonKr || ''
        : grpCfg?.reasonVi || grpCfg?.reasonKr
          ? grpCfg?.reasonKr || ''
          : fallbackKr
    )
      .replace(/\r\n/g, '\n')
      .trim();

    customReasons[empId] = {
      reasonVi: resolvedVi,
      reasonKr: resolvedKr,
    };
    krManualFlags[empId] = Boolean(resolvedKr);
  }

  return { customTimes, customReasons, krManualFlags };
}

/**
 * Pure helper: aggregates per-person time & reason selections into a canonical
 * block default (most frequent pair, tie-breaking on first participant) plus
 * minimal `customTimes` and `customReasons` diff maps, preserving `selectedEmployeeIds` order.
 */
export function buildPerPersonPayloadSummary(params: {
  selectedEmployeeIds: string[];
  customTimes: Record<string, { startTime: string; endTime: string }>;
  customReasons: Record<string, { reasonVi: string; reasonKr: string }>;
  defaultStartTime: string;
  defaultEndTime: string;
}): {
  startTime: string;
  endTime: string;
  reasonVi: string;
  reasonKr: string;
  customTimes: Record<string, { startTime: string; endTime: string }>;
  customReasons: Record<string, { reasonVi: string; reasonKr: string }>;
  missingReasonEmployeeIds: string[];
} {
  const {
    selectedEmployeeIds,
    customTimes,
    customReasons,
    defaultStartTime,
    defaultEndTime,
  } = params;
  const normDefaultStart = normalize24hTime(defaultStartTime, '16:10');
  const normDefaultEnd = normalize24hTime(defaultEndTime, '18:10');

  const resolvedRows = selectedEmployeeIds.map((empId) => {
    const t = customTimes[empId];
    const r = customReasons[empId];
    const pStart = normalize24hTime(
      t?.startTime || normDefaultStart,
      normDefaultStart
    );
    const pEnd = normalize24hTime(
      t?.endTime || normDefaultEnd,
      normDefaultEnd
    );
    const pVi = (r?.reasonVi || '').replace(/\r\n/g, '\n').trim();
    const pKr = (r?.reasonKr || '').replace(/\r\n/g, '\n').trim();
    return {
      empId,
      startTime: pStart,
      endTime: pEnd,
      reasonVi: pVi,
      reasonKr: pKr,
    };
  });

  const missingReasonEmployeeIds = resolvedRows
    .filter((r) => !r.reasonVi)
    .map((r) => r.empId);

  // Pick most frequent (startTime, endTime)
  const timeCounts = new Map<
    string,
    { count: number; startTime: string; endTime: string }
  >();
  for (const row of resolvedRows) {
    const key = `${row.startTime}::${row.endTime}`;
    const prev = timeCounts.get(key);
    if (prev) prev.count += 1;
    else
      timeCounts.set(key, {
        count: 1,
        startTime: row.startTime,
        endTime: row.endTime,
      });
  }
  let blockStart = normDefaultStart;
  let blockEnd = normDefaultEnd;
  let bestTimeCount = -1;
  for (const entry of timeCounts.values()) {
    if (entry.count > bestTimeCount) {
      bestTimeCount = entry.count;
      blockStart = entry.startTime;
      blockEnd = entry.endTime;
    }
  }

  // Pick most frequent (reasonVi, reasonKr) among non-empty entries
  const reasonCounts = new Map<
    string,
    { count: number; reasonVi: string; reasonKr: string }
  >();
  for (const row of resolvedRows) {
    if (!row.reasonVi && !row.reasonKr) continue;
    const key = `${row.reasonVi}::${row.reasonKr}`;
    const prev = reasonCounts.get(key);
    if (prev) prev.count += 1;
    else
      reasonCounts.set(key, {
        count: 1,
        reasonVi: row.reasonVi,
        reasonKr: row.reasonKr,
      });
  }
  let blockReasonVi = resolvedRows[0]?.reasonVi || '';
  let blockReasonKr = resolvedRows[0]?.reasonKr || '';
  let bestReasonCount = -1;
  for (const entry of reasonCounts.values()) {
    if (entry.count > bestReasonCount) {
      bestReasonCount = entry.count;
      blockReasonVi = entry.reasonVi;
      blockReasonKr = entry.reasonKr;
    }
  }

  const outCustomTimes: Record<string, { startTime: string; endTime: string }> =
    {};
  const outCustomReasons: Record<
    string,
    { reasonVi: string; reasonKr: string }
  > = {};

  for (const row of resolvedRows) {
    if (row.startTime !== blockStart || row.endTime !== blockEnd) {
      outCustomTimes[row.empId] = {
        startTime: row.startTime,
        endTime: row.endTime,
      };
    }
    if (
      row.reasonVi !== blockReasonVi ||
      (row.reasonKr && row.reasonKr !== blockReasonKr)
    ) {
      outCustomReasons[row.empId] = {
        reasonVi: row.reasonVi || blockReasonVi,
        reasonKr: row.reasonKr,
      };
    }
  }

  return {
    startTime: blockStart,
    endTime: blockEnd,
    reasonVi: blockReasonVi,
    reasonKr: blockReasonKr,
    customTimes: outCustomTimes,
    customReasons: outCustomReasons,
    missingReasonEmployeeIds,
  };
}

export interface EditedGroupBlockInput {
  overtimeDate: string;
  startTime: string;
  endTime: string;
  reasonVi: string;
  reasonKr: string;
  selectedEmployeeIds: string[];
  customTimes: Record<string, { startTime: string; endTime: string }>;
  customReasons?: Record<string, { reasonVi: string; reasonKr: string }>;
}

/**
 * Pure helper: overwrites the targeted `editingBlockIndices` in `existingBlocks`
 * with the edited group block (preserving block ID and any residual participants
 * belonging to other departments if a source block was mixed), without creating duplicates.
 */
export function applyEditedStandardGroupToBlocks(params: {
  existingBlocks: OvertimeBlockInput[];
  editingBlockIndices: number[];
  groupDef: OvertimeStandardGroupDef;
  editedPayload: EditedGroupBlockInput;
  editedPayloads?: EditedGroupBlockInput[];
  shellOvertimeDate: string;
  employeeMap: Map<string, Employee>;
  computeHours?: (
    isoDate: string,
    empId: string,
    startTime: string,
    endTime: string
  ) => number;
  preserveManualOrder?: boolean;
}): OvertimeBlockInput[] {
  const {
    existingBlocks,
    editingBlockIndices,
    groupDef,
    editedPayload,
    editedPayloads,
    shellOvertimeDate,
    employeeMap,
    computeHours,
    preserveManualOrder = false,
  } = params;

  const sortedIndices = Array.from(
    new Set(
      editingBlockIndices.filter(
        (idx) => Number.isInteger(idx) && idx >= 0 && idx < existingBlocks.length
      )
    )
  ).sort((a, b) => a - b);

  const firstEditIndex =
    sortedIndices.length > 0 ? sortedIndices[0] : existingBlocks.length;

  const sourcePayloads =
    Array.isArray(editedPayloads) && editedPayloads.length > 0
      ? editedPayloads
      : [editedPayload];

  const updatedBlocks: OvertimeBlockInput[] = [];
  sourcePayloads.forEach((payloadItem, pIdx) => {
    if (payloadItem.selectedEmployeeIds.length === 0) return;
    const origBlock =
      pIdx < sortedIndices.length
        ? existingBlocks[sortedIndices[pIdx]]
        : undefined;
    const resolvedDate =
      (payloadItem.overtimeDate || shellOvertimeDate).trim().slice(0, 10) ||
      shellOvertimeDate;
    const normStart = normalize24hTime(payloadItem.startTime, '16:10');
    const normEnd = normalize24hTime(payloadItem.endTime, '18:10');
    const cleanReasonVi = (payloadItem.reasonVi || '').trim();
    const cleanReasonKr = (payloadItem.reasonKr || '').trim();

    const rawParticipants: OvertimeParticipantInput[] =
      payloadItem.selectedEmployeeIds.map((empId) => {
        const custom = payloadItem.customTimes[empId];
        const pStart = custom?.startTime
          ? normalize24hTime(custom.startTime, normStart)
          : normStart;
        const pEnd = custom?.endTime
          ? normalize24hTime(custom.endTime, normEnd)
          : normEnd;
        const customReason = payloadItem.customReasons?.[empId];
        const customVi = (customReason?.reasonVi || '').trim();
        const customKr = (customReason?.reasonKr || '').trim();
        const hasCustom = Boolean(
          (customVi && customVi !== cleanReasonVi) ||
            (customKr && customKr !== cleanReasonKr)
        );

        return {
          employeeId: empId,
          startTime: pStart,
          endTime: pEnd,
          totalHours: computeHours
            ? computeHours(resolvedDate, empId, pStart, pEnd)
            : calculateHoursBetween(pStart, pEnd),
          ...(hasCustom
            ? {
                reasonVi: customVi || cleanReasonVi,
                reasonKr: customKr,
              }
            : {}),
        };
      });

    const sortedParticipants = sortParticipantsByReasonScope(
      rawParticipants,
      cleanReasonVi,
      cleanReasonKr
    );

    updatedBlocks.push({
      id:
        origBlock?.id ||
        `ot-block-${Date.now()}-${pIdx}-${Math.random().toString(36).slice(2, 6)}`,
      overtimeDate: resolvedDate,
      reasonVi: cleanReasonVi,
      reasonKr: cleanReasonKr,
      startTime: normStart,
      endTime: normEnd,
      selectedEmployeeIds: sortedParticipants.map((p) => p.employeeId),
      participants: sortedParticipants,
    });
  });

  // Preserve participants from other departments if an edited block happened to be mixed
  const residualBlocks: OvertimeBlockInput[] = [];
  if (groupDef.presetType === 'group' && groupDef.targetGroupName) {
    const targetDeptKey = normalizeOvertimeGroupKey(groupDef.targetGroupName);
    for (const idx of sortedIndices) {
      const orig = existingBlocks[idx];
      if (!orig) continue;
      const remainingParticipants = (orig.participants || []).filter((p) => {
        const deptKey = normalizeOvertimeGroupKey(
          employeeMap.get(p.employeeId)?.department
        );
        return deptKey !== targetDeptKey;
      });
      if (remainingParticipants.length > 0) {
        residualBlocks.push({
          ...orig,
          id: `${orig.id}-rem-${idx}`,
          selectedEmployeeIds: remainingParticipants.map((p) => p.employeeId),
          participants: remainingParticipants,
        });
      }
    }
  }

  const editingSet = new Set(sortedIndices);
  const nextBlocks: OvertimeBlockInput[] = [];
  let inserted = false;

  existingBlocks.forEach((block, idx) => {
    if (idx === firstEditIndex) {
      nextBlocks.push(...updatedBlocks);
      nextBlocks.push(...residualBlocks);
      inserted = true;
      return;
    }
    if (editingSet.has(idx)) {
      return;
    }
    nextBlocks.push(block);
  });

  if (!inserted) {
    nextBlocks.push(...updatedBlocks);
    nextBlocks.push(...residualBlocks);
  }

  return preserveManualOrder
    ? nextBlocks
    : sortOvertimeBlocksByStandardOrder(nextBlocks, shellOvertimeDate, employeeMap);
}

/**
 * Pure helper: converts UI task blocks into relational `overtime_form_items` rows,
 * preserving exact block_order, item_order, per-employee start/end times, and per-employee reasons.
 */
export function buildOvertimeFormItemsFromBlocks(
  formId: string,
  blocks: OvertimeBlockInput[],
  employees: Employee[],
  fallbackDate: string
): OvertimeFormItemRecord[] {
  const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
  const items: OvertimeFormItemRecord[] = [];

  blocks.forEach((block, blockIndex) => {
    const blockDate = block.overtimeDate || fallbackDate;
    const rawParticipants: OvertimeParticipantInput[] =
      Array.isArray(block.participants) && block.participants.length > 0
        ? block.participants
        : block.selectedEmployeeIds.map((id) => ({
            employeeId: id,
            startTime: block.startTime || '16:10',
            endTime: block.endTime || '20:10',
          }));

    const participants = sortParticipantsByReasonScope(
      rawParticipants,
      block.reasonVi || '',
      block.reasonKr || ''
    );

    participants.forEach((participant, itemIndex) => {
      const emp = empMap.get(participant.employeeId);
      const startTime = participant.startTime || block.startTime || '16:10';
      const endTime = participant.endTime || block.endTime || '20:10';
      const totalHours =
        typeof participant.totalHours === 'number' &&
        Number.isFinite(participant.totalHours)
          ? Number(Math.max(0, participant.totalHours).toFixed(2))
          : calculateHoursBetween(startTime, endTime);

      const resolvedReasonVi =
        (participant.reasonVi || '').trim() || (block.reasonVi || '').trim();
      const resolvedReasonKr =
        (participant.reasonVi || '').trim() || (participant.reasonKr || '').trim()
          ? (participant.reasonKr || '').trim()
          : (block.reasonKr || '').trim();

      items.push({
        id: `${formId}-b${blockIndex}-i${itemIndex}`,
        form_id: formId,
        overtime_date: blockDate,
        block_order: blockIndex,
        item_order: itemIndex,
        block_id: block.id || `block-${blockIndex}`,
        employee_id: participant.employeeId,
        employee_code: emp?.employeeCode || '',
        employee_name: emp?.fullName || 'Nhân sự',
        reason_vi: resolvedReasonVi,
        reason_kr: resolvedReasonKr,
        start_time: startTime,
        end_time: endTime,
        total_hours: totalHours,
        deleted_at: null,
      });
    });
  });

  return items;
}

/**
 * Pure helper: reconstructs `OvertimeBlockInput[]` from flat `overtime_form_items`
 * preserving custom participant times and individual custom reasons.
 */
export function reconstructBlocksFromItems(
  items: OvertimeFormItemRecord[],
  employees?: Employee[]
): OvertimeBlockInput[] {
  const byId = new Set<string>();
  const byCode = new Map<string, string>();
  const byName = new Map<string, string>();
  if (Array.isArray(employees)) {
    for (const emp of employees) {
      if (!emp.id) continue;
      byId.add(emp.id);
      const codeKey = (emp.employeeCode || '').trim().toUpperCase();
      if (codeKey && !byCode.has(codeKey)) {
        byCode.set(codeKey, emp.id);
      }
      const nameKey = normalizeSearchText(emp.fullName);
      if (nameKey && !byName.has(nameKey)) {
        byName.set(nameKey, emp.id);
      }
    }
  }

  const resolveEmployeeId = (item: OvertimeFormItemRecord): string => {
    if (employees && employees.length > 0) {
      if (item.employee_id && byId.has(item.employee_id)) {
        return item.employee_id;
      }
      const codeKey = (item.employee_code || '').trim().toUpperCase();
      if (codeKey && byCode.has(codeKey)) {
        return byCode.get(codeKey)!;
      }
      const nameKey = normalizeSearchText(item.employee_name);
      if (nameKey && byName.has(nameKey)) {
        return byName.get(nameKey)!;
      }
    }
    return item.employee_id;
  };

  const activeItems = items
    .filter((item) => !item.deleted_at)
    .slice()
    .sort((a, b) => {
      if (a.block_order !== b.block_order) return a.block_order - b.block_order;
      return a.item_order - b.item_order;
    });

  const groupedByKey = new Map<string, OvertimeFormItemRecord[]>();
  const orderedKeys: string[] = [];

  for (const item of activeItems) {
    const key = `${item.block_order}::${item.overtime_date}`;
    let list = groupedByKey.get(key);
    if (!list) {
      list = [];
      groupedByKey.set(key, list);
      orderedKeys.push(key);
    }
    list.push(item);
  }

  return orderedKeys.map((key) => {
    const blockItems = groupedByKey.get(key)!;
    const first = blockItems[0];

    // Pick the most frequent (reason_vi, reason_kr) pair as the block's shared reason
    // (tie-breaking in favor of "Trực sản xuất" or first occurrence) so custom reasons
    // on row #1 don't masquerade as the whole group's reason.
    const reasonCounts = new Map<
      string,
      { count: number; reasonVi: string; reasonKr: string; isDuty: boolean }
    >();
    for (const item of blockItems) {
      const rVi = (item.reason_vi || '').trim();
      const rKr = (item.reason_kr || '').trim();
      const rKey = `${rVi}::${rKr}`;
      const existing = reasonCounts.get(rKey);
      if (existing) {
        existing.count += 1;
      } else {
        reasonCounts.set(rKey, {
          count: 1,
          reasonVi: rVi,
          reasonKr: rKr,
          isDuty: isProductionDutyReason(rVi),
        });
      }
    }

    let commonReasonVi = (first.reason_vi || '').trim();
    let commonReasonKr = (first.reason_kr || '').trim();
    let bestCount = -1;
    let bestIsDuty = false;
    for (const entry of reasonCounts.values()) {
      if (
        entry.count > bestCount ||
        (entry.count === bestCount && entry.isDuty && !bestIsDuty)
      ) {
        bestCount = entry.count;
        bestIsDuty = entry.isDuty;
        commonReasonVi = entry.reasonVi;
        commonReasonKr = entry.reasonKr;
      }
    }

    const block: OvertimeBlockInput = {
      id: first.block_id || `block-${first.block_order}-${first.overtime_date}`,
      overtimeDate: first.overtime_date,
      reasonVi: commonReasonVi,
      reasonKr: commonReasonKr,
      startTime: first.start_time,
      endTime: first.end_time,
      selectedEmployeeIds: [],
      participants: [],
    };

    for (const item of blockItems) {
      const resolvedEmpId = resolveEmployeeId(item);
      const isCustomReason =
        (item.reason_vi || '').trim() !== commonReasonVi ||
        (item.reason_kr || '').trim() !== commonReasonKr;

      block.selectedEmployeeIds.push(resolvedEmpId);
      block.participants.push({
        employeeId: resolvedEmpId,
        startTime: item.start_time,
        endTime: item.end_time,
        totalHours: item.total_hours,
        ...(isCustomReason
          ? { reasonVi: item.reason_vi, reasonKr: item.reason_kr }
          : {}),
      });
    }

    return block;
  });
}

/**
 * Pure helper: swaps an overtime block with its adjacent neighbor (`up` or `down`)
 * and returns a new array preserving immutability.
 */
export function reorderOvertimeBlocks<T>(
  blocks: T[],
  index: number,
  direction: 'up' | 'down'
): T[] {
  if (!Array.isArray(blocks) || index < 0 || index >= blocks.length) {
    return Array.isArray(blocks) ? [...blocks] : [];
  }
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= blocks.length) {
    return [...blocks];
  }
  const next = [...blocks];
  const temp = next[index];
  next[index] = next[targetIndex];
  next[targetIndex] = temp;
  return next;
}

function formatIsoToCompactDDMM(isoDate: string): string {
  const m = (isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}`;
}

export function resolveOvertimeGroupBaseLabel(
  block: OvertimeBlockInput,
  formOvertimeDate: string,
  employeeMap: Map<string, Employee>
): { baseName: string; isSpecial: boolean } {
  const blockDate = (block.overtimeDate || '').trim().slice(0, 10);
  const formDate = (formOvertimeDate || '').trim().slice(0, 10);
  if (blockDate && formDate && blockDate !== formDate) {
    return {
      baseName: `Phát sinh (${formatIsoToCompactDDMM(blockDate)})`,
      isSpecial: true,
    };
  }

  const reason = (block.reasonVi || '').trim();
  if (/trực\s*sản\s*xuất/i.test(reason)) {
    return { baseName: 'Trực sản xuất', isSpecial: true };
  }

  const depts: string[] = [];
  const seen = new Set<string>();
  for (const p of block.participants || []) {
    const dept = employeeMap.get(p.employeeId)?.department?.trim();
    if (dept && !seen.has(dept)) {
      seen.add(dept);
      depts.push(dept);
    }
  }

  const baseName =
    depts.length > 0 ? depts.join(', ') : DEFAULT_OVERTIME_DEPARTMENT;
  const isOffice = depts.some((d) => /văn\s*phòng/i.test(d));
  return { baseName, isSpecial: isOffice };
}

/**
 * Pure helper: formats a compact 1-line label for an overtime group card.
 * Default: `#STT Tên nhóm`.
 * For special groups (`Trực sản xuất`, `Văn phòng`, out-of-date `Phát sinh (DD/MM)`)
 * or duplicate group names in the same form: `#STT Tên nhóm - Tên người tăng ca`.
 */
export function formatOvertimeGroupCompactLabel(params: {
  block: OvertimeBlockInput;
  index: number;
  formOvertimeDate: string;
  allBlocks: OvertimeBlockInput[];
  employeeMap: Map<string, Employee>;
  fallbackNamesById?: Map<string, string>;
}): string {
  const {
    block,
    index,
    formOvertimeDate,
    allBlocks,
    employeeMap,
    fallbackNamesById,
  } = params;
  const { baseName, isSpecial } = resolveOvertimeGroupBaseLabel(
    block,
    formOvertimeDate,
    employeeMap
  );

  const normalizedBase = baseName.trim().toLowerCase();
  let sameNameCount = 0;
  for (const b of allBlocks || []) {
    const res = resolveOvertimeGroupBaseLabel(b, formOvertimeDate, employeeMap);
    if (res.baseName.trim().toLowerCase() === normalizedBase) {
      sameNameCount += 1;
    }
  }

  const shouldIncludeNames = isSpecial || sameNameCount > 1;
  if (!shouldIncludeNames) {
    return `#${index + 1} ${baseName}`;
  }

  const names: string[] = [];
  const seenIds = new Set<string>();
  for (const p of block.participants || []) {
    if (!p.employeeId || seenIds.has(p.employeeId)) continue;
    seenIds.add(p.employeeId);
    const fullName =
      employeeMap.get(p.employeeId)?.fullName?.trim() ||
      fallbackNamesById?.get(p.employeeId)?.trim();
    if (fullName) {
      names.push(fullName);
    }
  }

  if (names.length === 0) {
    return `#${index + 1} ${baseName}`;
  }

  return `#${index + 1} ${baseName} - ${names.join(', ')}`;
}

/**
 * Pure helper: builds employee lookup entries from stored items merged with current employees
 * so historical forms keep accurate names even if an employee was later edited or removed.
 */
export function buildMergedEmployeesForExport(
  items: OvertimeFormItemRecord[],
  employees: Employee[],
  fallbackDepartment: string
): Employee[] {
  const byId = new Map<string, Employee>(employees.map((e) => [e.id, e]));
  const byCode = new Map<string, Employee>();
  const byName = new Map<string, Employee>();

  for (const emp of employees) {
    const codeKey = (emp.employeeCode || '').trim().toUpperCase();
    if (codeKey && !byCode.has(codeKey)) {
      byCode.set(codeKey, emp);
    }
    const nameKey = normalizeSearchText(emp.fullName);
    if (nameKey && !byName.has(nameKey)) {
      byName.set(nameKey, emp);
    }
  }

  const extra: Employee[] = [];

  for (const item of items) {
    if (item.deleted_at) continue;
    if (!item.employee_id || byId.has(item.employee_id)) continue;

    const codeKey = (item.employee_code || '').trim().toUpperCase();
    const nameKey = normalizeSearchText(item.employee_name);
    if ((codeKey && byCode.has(codeKey)) || (nameKey && byName.has(nameKey))) {
      continue;
    }

    const placeholder: Employee = {
      id: item.employee_id,
      employeeCode: item.employee_code || '',
      fullName: item.employee_name || 'Nhân sự',
      dob: '',
      gender: 'Nam',
      cccd: '',
      phone: '',
      address: '',
      department: fallbackDepartment || DEFAULT_OVERTIME_DEPARTMENT,
      position: 'Nhân viên',
      joinDate: '',
      avatarUrl: '',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      companyId: '',
    };
    byId.set(item.employee_id, placeholder);
    extra.push(placeholder);
  }

  return [...employees, ...extra];
}

export interface PrintableSourceParticipant {
  employeeId: string;
  startTime: string;
  endTime: string;
  reasonVi?: string;
  reasonKr?: string;
}

export interface PrintableSourceBlock {
  id: string;
  overtimeDate?: string;
  reasonVi: string;
  reasonKr: string;
  startTime: string;
  endTime: string;
  selectedEmployeeIds: string[];
  participants?: PrintableSourceParticipant[];
}

export interface BuildPrintableGroupsOptions {
  employees?: Employee[];
  shellOvertimeDate?: string;
  autoSortStandardOrder?: boolean;
}

export interface BuildPrintableGroupsFromBlocksOptions {
  employees?: Employee[];
  shellOvertimeDate?: string;
  autoSortStandardOrder?: boolean;
  emptyBlockFallback?: boolean;
  fallbackParticipantsById?: Map<
    string,
    { fullName?: string; employeeCode?: string }
  >;
}

/**
 * Canonical single-source-of-truth TV-PSGC2022 pipeline shared across
 * Web Preview / Print, Canvas PNG Image export, and Excel Export:
 * - Preserves ALL active blocks and participants (never drops custom/unassigned groups
 *   such as `Quản lý chung`, `TBP`, or unassigned staff)
 * - Optionally sorts blocks in standard priority (#1 Phát sinh hôm trước -> #2 Trực sản xuất ->
 *   #3 Bảo trì -> #4 JIG/AUTO 2 -> #5 AUTO 1 -> #6 PE -> #7 ST -> #8 IOT -> #9 Văn phòng -> remaining #99)
 * - Groups blocks chronologically by overtime date (D-2 -> D-1 -> D)
 * - Consolidates prior-day blocks cleanly by department group and computes consecutive reason `rowSpan` runs.
 */
export function buildPrintableDateGroupsFromBlocks(
  blocks: PrintableSourceBlock[],
  options?: BuildPrintableGroupsFromBlocksOptions
): PrintableOvertimeDateGroup[] {
  const empMap = new Map<string, Employee>(
    (options?.employees || []).map((e) => [e.id, e])
  );
  const cleanShellDate = (options?.shellOvertimeDate || '').trim().slice(0, 10);
  const emptyFallback = Boolean(options?.emptyBlockFallback);

  const rawEffectiveBlocks: PrintableSourceBlock[] =
    Array.isArray(blocks) && blocks.length > 0
      ? blocks
      : emptyFallback
        ? [
            {
              id: 'empty-block',
              overtimeDate: cleanShellDate || '2026-11-16',
              reasonVi: '',
              reasonKr: '',
              startTime: '16:10',
              endTime: '20:10',
              selectedEmployeeIds: [],
            },
          ]
        : [];

  if (rawEffectiveBlocks.length === 0) {
    return [];
  }

  const shouldSort = options?.autoSortStandardOrder !== false;
  const effectiveBlocks = shouldSort
    ? sortOvertimeBlocksByStandardOrder(
        rawEffectiveBlocks,
        cleanShellDate,
        empMap
      )
    : [...rawEffectiveBlocks];

  const resolveBlockParticipants = (
    block: PrintableSourceBlock
  ): PrintableSourceParticipant[] => {
    if (Array.isArray(block.participants) && block.participants.length > 0) {
      return block.participants;
    }
    if (
      Array.isArray(block.selectedEmployeeIds) &&
      block.selectedEmployeeIds.length > 0
    ) {
      return block.selectedEmployeeIds.map((id) => ({
        employeeId: id,
        startTime: block.startTime,
        endTime: block.endTime,
      }));
    }
    if (emptyFallback) {
      return [
        {
          employeeId: '__EMPTY__',
          startTime: block.startTime,
          endTime: block.endTime,
        },
      ];
    }
    return [];
  };

  const mapByDate = new Map<string, PrintableSourceBlock[]>();
  for (const b of effectiveBlocks) {
    if (resolveBlockParticipants(b).length === 0) continue;
    const dateKey = (b.overtimeDate || cleanShellDate || '').trim();
    if (!mapByDate.has(dateKey)) {
      mapByDate.set(dateKey, []);
    }
    mapByDate.get(dateKey)!.push(b);
  }

  const sortedDateKeys = Array.from(mapByDate.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  const result: PrintableOvertimeDateGroup[] = [];

  for (const dateKey of sortedDateKeys) {
    const dateBlocks = mapByDate.get(dateKey) || [];
    const isPrevDayDate = Boolean(
      cleanShellDate && dateKey && dateKey < cleanShellDate
    );

    let runningNo = 1;
    const groupedBlocks: PrintableOvertimeDateGroup['blocks'] = [];

    const resolveBlockRows = (block: PrintableSourceBlock) => {
      const baseVi = (block.reasonVi || '').trim();
      const baseKr = (block.reasonKr || '').trim();
      const orderedParticipants = sortParticipantsByReasonScope(
        resolveBlockParticipants(block),
        baseVi,
        baseKr
      );
      return orderedParticipants.map((p) => {
        const hasCustom = hasParticipantCustomReason(p, baseVi, baseKr);
        return {
          employeeId: p.employeeId,
          startTime: p.startTime || block.startTime,
          endTime: p.endTime || block.endTime,
          reasonVi: hasCustom ? (p.reasonVi || '').trim() || baseVi : baseVi,
          reasonKr: hasCustom ? (p.reasonKr || '').trim() : baseKr,
        };
      });
    };

    const toPrintableRows = (
      resolvedRows: Array<{
        employeeId: string;
        startTime: string;
        endTime: string;
        reasonVi: string;
        reasonKr: string;
      }>
    ): PrintableOvertimeRow[] => {
      const { rowMeta } = computeConsecutiveReasonRuns(resolvedRows, (p) => ({
        reasonVi: p.reasonVi,
        reasonKr: p.reasonKr,
      }));

      return resolvedRows.map((p, idx) => {
        const meta = rowMeta[idx];
        const emp = empMap.get(p.employeeId);
        const fallback = options?.fallbackParticipantsById?.get(p.employeeId);
        const fullName =
          p.employeeId === '__EMPTY__'
            ? ''
            : p.employeeId === '__EMPTY_PARTICIPANT__'
              ? '(Chưa chọn nhân sự)'
              : emp?.fullName || fallback?.fullName || 'Nhân sự';
        const employeeCode = emp?.employeeCode || fallback?.employeeCode || '';

        return {
          no: runningNo++,
          fullName,
          employeeCode,
          isFirstInBlock: meta.isFirstInRun,
          rowSpan: meta.rowSpan,
          combinedReason: buildCombinedReasonText(meta.reasonVi, meta.reasonKr),
          startTimeFormatted: formatTimeToFormStyleLocal(p.startTime),
          endTimeFormatted: formatTimeToFormStyleLocal(p.endTime),
        };
      });
    };

    if (isPrevDayDate && shouldSort) {
      const consolidatedItems = orderPrevDayItemsByDepartmentGroup(
        dateBlocks.flatMap((block) => resolveBlockRows(block)),
        (item) => item.employeeId,
        empMap
      );
      groupedBlocks.push({
        blockId: `${dateKey}-prev-day-grouped`,
        rows: toPrintableRows(consolidatedItems),
      });
    } else {
      dateBlocks.forEach((block, idx) => {
        const resolvedRows = resolveBlockRows(block);
        groupedBlocks.push({
          blockId: block.id || `${dateKey}-block-${idx}`,
          rows: toPrintableRows(resolvedRows),
        });
      });
    }

    result.push({
      date: dateKey,
      formattedDate: formatDateToFormStyleLocal(dateKey),
      blocks: groupedBlocks,
    });
  }

  return result;
}

/**
 * Pure helper: transforms saved `overtime_form_items` into multi-date printable A4 groups
 * using the exact same `reconstructBlocksFromItems` -> `buildMergedEmployeesForExport` ->
 * `buildPrintableDateGroupsFromBlocks` pipeline used by PNG and Excel export.
 */
export function buildPrintableDateGroupsFromItems(
  items: OvertimeFormItemRecord[],
  options?: BuildPrintableGroupsOptions
): PrintableOvertimeDateGroup[] {
  const activeItems = (items || []).filter((item) => !item.deleted_at);
  if (activeItems.length === 0) return [];

  const fallbackParticipantsById = new Map<
    string,
    { fullName?: string; employeeCode?: string }
  >();
  const baseEmployees = options?.employees || [];
  const blocks = reconstructBlocksFromItems(activeItems, baseEmployees);
  const mergedEmployees = buildMergedEmployeesForExport(
    activeItems,
    baseEmployees,
    DEFAULT_OVERTIME_DEPARTMENT
  );

  for (const item of activeItems) {
    if (item.employee_id && !fallbackParticipantsById.has(item.employee_id)) {
      fallbackParticipantsById.set(item.employee_id, {
        fullName: item.employee_name || 'Nhân sự',
        employeeCode: item.employee_code || '',
      });
    }
  }

  const autoSortStandardOrder =
    options?.autoSortStandardOrder !== undefined
      ? options.autoSortStandardOrder
      : baseEmployees.length > 0;

  return buildPrintableDateGroupsFromBlocks(blocks, {
    employees: mergedEmployees,
    shellOvertimeDate: options?.shellOvertimeDate,
    autoSortStandardOrder,
    fallbackParticipantsById,
  });
}

export type OvertimeA4DensityTier = 'spacious' | 'compact' | 'dense';

export interface OvertimeA4DensityProfile {
  tier: OvertimeA4DensityTier;
  cellPaddingClass: string;
  tableTextClass: string;
  signatureRowHeightClass: string;
  sheetSpaceClass: string;
  dateGroupMarginClass: string;
  footerClass: string;
  headerTitleBlockClass: string;
}

/**
 * Pure helper: computes A4 sheet vertical density classes based on total employee rows
 * so the 794px portrait sheet scales cleanly to fit 1 A4 page on print without shrinking horizontal margins.
 */
export function computeOvertimeA4Density(
  totalRows: number
): OvertimeA4DensityProfile {
  if (totalRows <= 12) {
    return {
      tier: 'spacious',
      cellPaddingClass: 'py-2',
      tableTextClass: 'text-[11.5px] leading-[1.35]',
      signatureRowHeightClass: 'h-16',
      sheetSpaceClass: 'space-y-3',
      dateGroupMarginClass: 'mb-3',
      footerClass: 'mt-2 text-[11px] space-y-0.5 leading-snug',
      headerTitleBlockClass: 'pt-2',
    };
  }
  if (totalRows <= 22) {
    return {
      tier: 'compact',
      cellPaddingClass: 'py-1',
      tableTextClass: 'text-[10.5px] leading-[1.25]',
      signatureRowHeightClass: 'h-13',
      sheetSpaceClass: 'space-y-2',
      dateGroupMarginClass: 'mb-2.5',
      footerClass: 'mt-1.5 text-[10.5px] space-y-0.5 leading-snug',
      headerTitleBlockClass: 'pt-1',
    };
  }
  return {
    tier: 'dense',
    cellPaddingClass: 'py-[2px]',
    tableTextClass: 'text-[9.5px] leading-[1.15]',
    signatureRowHeightClass: 'h-11',
    sheetSpaceClass: 'space-y-1.5',
    dateGroupMarginClass: 'mb-2',
    footerClass: 'mt-1 text-[10px] space-y-0 leading-tight',
    headerTitleBlockClass: 'pt-0.5',
  };
}

/**
 * Pure helper: normalizes Vietnamese text for accent-insensitive search.
 */
function normalizeSearchText(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

/**
 * Pure helper: filters employees by fullName (accent-insensitive) or employeeCode.
 */
export function filterEmployeesByQuery<
  T extends { fullName?: string | null; employeeCode?: string | null }
>(employees: T[], query: string): T[] {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return employees;
  return employees.filter((emp) => {
    const normName = normalizeSearchText(emp.fullName || '');
    const normCode = normalizeSearchText(emp.employeeCode || '');
    return normName.includes(normQuery) || normCode.includes(normQuery);
  });
}

/**
 * Pure helper: returns true when an overtime form is locked ("Đã chốt").
 */
export function isOvertimeFormLocked(
  form?: { is_locked?: boolean | null; status?: string | null } | null
): boolean {
  if (!form) return false;
  return form.is_locked === true || (form.status || '').trim() === 'Đã chốt';
}

/**
 * Pure helper: filters overtime form records by search query (form code or department)
 * and overtime date or month (`YYYY-MM` or `YYYY-MM-DD`), always excluding soft-deleted records.
 */
export function filterOvertimeForms(
  forms: OvertimeFormWithItems[],
  searchQuery: string,
  dateFilter: string,
  knownSubGroups: string[] = []
): OvertimeFormWithItems[] {
  const normalizedQuery = normalizeSearchText(searchQuery);
  const cleanDate = (dateFilter || '').trim();
  const isMonthFilter = /^\d{4}-\d{2}$/.test(cleanDate);

  return forms.filter((form) => {
    if (form.deleted_at) return false;

    if (cleanDate) {
      const primaryDate = (form.overtime_date || '').trim().slice(0, 10);
      const dates = (
        Array.isArray(form.overtime_dates) && form.overtime_dates.length > 0
          ? form.overtime_dates
          : [primaryDate]
      )
        .map((d) => (d || '').trim().slice(0, 10))
        .filter(Boolean);
      if (isMonthFilter) {
        const primaryMatches = primaryDate.startsWith(cleanDate);
        const anyItemMatches = dates.some((d) => d.startsWith(cleanDate));
        if (!primaryMatches && !anyItemMatches) {
          return false;
        }
      } else if (primaryDate !== cleanDate && !dates.includes(cleanDate)) {
        return false;
      }
    }

    if (normalizedQuery) {
      const codeNorm = normalizeSearchText(form.form_code);
      const displayCodeNorm = normalizeSearchText(
        formatOvertimeFormCodeDisplay(form.form_code)
      );
      const rawDeptNorm = normalizeSearchText(form.department);
      const mainDeptNorm = normalizeSearchText(
        resolveOvertimeMainDepartment(form.department, knownSubGroups)
      );
      if (
        !codeNorm.includes(normalizedQuery) &&
        !displayCodeNorm.includes(normalizedQuery) &&
        !rawDeptNorm.includes(normalizedQuery) &&
        !mainDeptNorm.includes(normalizedQuery)
      ) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Pure helper: formats ISO timestamp into DD/MM/YYYY HH:mm for display.
 */
export function formatCreatedAtVN(isoString: string): string {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function mapSupabaseItemRow(
  row: SupabaseOvertimeFormItemRow
): OvertimeFormItemRecord {
  const startTime = row.start_time || '16:10';
  const endTime = row.end_time || '20:10';
  const overtimeDate = row.overtime_date || '';
  const totalHours = calculateActualOvertimeHours(
    overtimeDate,
    startTime,
    endTime,
    false,
    DEFAULT_OVERTIME_SETTINGS
  ).netHours;
  return {
    id: row.id,
    form_id: row.form_id,
    overtime_date: overtimeDate,
    block_order: Number(row.block_order ?? 0),
    item_order: Number(row.item_order ?? 0),
    block_id: row.block_id || null,
    employee_id: row.employee_id || row.id,
    employee_code: row.employee_code || '',
    employee_name: row.full_name || 'Nhân sự',
    reason_vi: row.reason_vi || '',
    reason_kr: row.reason_kr || '',
    start_time: startTime,
    end_time: endTime,
    total_hours: totalHours,
    deleted_at: row.deleted_at ?? null,
  };
}

function createSampleOvertimeForms(): OvertimeFormWithItems[] {
  const form1Id = 'sample-ot-form-001';
  const form2Id = 'sample-ot-form-002';

  return [
    {
      id: form1Id,
      form_code: 'TC-20261116',
      department: DEFAULT_OVERTIME_DEPARTMENT,
      overtime_date: '2026-11-16',
      overtime_dates: ['2026-11-16', '2026-11-17'],
      total_blocks: 2,
      total_participants: 4,
      total_hours: 17.5,
      status: 'Đã lưu',
      created_at: '2026-11-16T08:30:00.000Z',
      deleted_at: null,
      items: [
        {
          id: `${form1Id}-b0-i0`,
          form_id: form1Id,
          overtime_date: '2026-11-16',
          block_order: 0,
          item_order: 0,
          employee_id: 'emp-sample-1',
          employee_code: 'NV001',
          employee_name: 'Nguyễn Văn An',
          reason_vi: 'Trực sản xuất & kiểm tra dây chuyền SMT',
          reason_kr: '생산 당직 및 SMT 라인 점검',
          start_time: '16:10',
          end_time: '20:10',
          total_hours: 4,
          deleted_at: null,
        },
        {
          id: `${form1Id}-b0-i1`,
          form_id: form1Id,
          overtime_date: '2026-11-16',
          block_order: 0,
          item_order: 1,
          employee_id: 'emp-sample-2',
          employee_code: 'NV002',
          employee_name: 'Trần Minh Đức',
          reason_vi: 'Trực sản xuất & kiểm tra dây chuyền SMT',
          reason_kr: '생산 당직 및 SMT 라인 점검',
          start_time: '16:10',
          end_time: '21:10',
          total_hours: 5,
          deleted_at: null,
        },
        {
          id: `${form1Id}-b1-i0`,
          form_id: form1Id,
          overtime_date: '2026-11-17',
          block_order: 1,
          item_order: 0,
          employee_id: 'emp-sample-3',
          employee_code: 'NV003',
          employee_name: 'Lê Hoàng Nam',
          reason_vi: 'Sửa máy ép khuôn số 03',
          reason_kr: '3호 금형 프레스 설비 수리',
          start_time: '16:10',
          end_time: '20:40',
          total_hours: 4.5,
          deleted_at: null,
        },
        {
          id: `${form1Id}-b1-i1`,
          form_id: form1Id,
          overtime_date: '2026-11-17',
          block_order: 1,
          item_order: 1,
          employee_id: 'emp-sample-4',
          employee_code: 'NV004',
          employee_name: 'Phạm Quốc Huy',
          reason_vi: 'Sửa máy ép khuôn số 03',
          reason_kr: '3호 금형 프레스 설비 수리',
          start_time: '16:10',
          end_time: '20:10',
          total_hours: 4,
          deleted_at: null,
        },
      ],
    },
    {
      id: form2Id,
      form_code: 'TC-20261114',
      department: 'Sản Xuất',
      overtime_date: '2026-11-14',
      overtime_dates: ['2026-11-14'],
      total_blocks: 1,
      total_participants: 2,
      total_hours: 7,
      status: 'Đã lưu',
      created_at: '2026-11-14T14:15:00.000Z',
      deleted_at: null,
      items: [
        {
          id: `${form2Id}-b0-i0`,
          form_id: form2Id,
          overtime_date: '2026-11-14',
          block_order: 0,
          item_order: 0,
          employee_id: 'emp-sample-5',
          employee_code: 'NV012',
          employee_name: 'Đỗ Thị Hương',
          reason_vi: 'Đóng gói hàng gấp xuất khẩu',
          reason_kr: '수출 긴급 물량 포장 작업',
          start_time: '16:10',
          end_time: '19:40',
          total_hours: 3.5,
          deleted_at: null,
        },
        {
          id: `${form2Id}-b0-i1`,
          form_id: form2Id,
          overtime_date: '2026-11-14',
          block_order: 0,
          item_order: 1,
          employee_id: 'emp-sample-6',
          employee_code: 'NV015',
          employee_name: 'Vũ Thị Mai',
          reason_vi: 'Đóng gói hàng gấp xuất khẩu',
          reason_kr: '수출 긴급 물량 포장 작업',
          start_time: '16:10',
          end_time: '19:40',
          total_hours: 3.5,
          deleted_at: null,
        },
      ],
    },
  ];
}

function readLocalForms(seedIfMissing: boolean): OvertimeFormWithItems[] {
  if (typeof window === 'undefined') {
    return seedIfMissing ? createSampleOvertimeForms() : [];
  }
  try {
    const raw = localStorage.getItem(OVERTIME_FORMS_STORAGE_KEY);
    if (!raw) {
      if (!seedIfMissing) return [];
      const seeded = createSampleOvertimeForms();
      localStorage.setItem(OVERTIME_FORMS_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as OvertimeFormWithItems[];
    }
  } catch {
    // Ignore malformed localStorage
  }
  return seedIfMissing ? createSampleOvertimeForms() : [];
}

function writeLocalForms(forms: OvertimeFormWithItems[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OVERTIME_FORMS_STORAGE_KEY, JSON.stringify(forms));
  } catch {
    // Ignore quota errors
  }
}

function readDeletedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(OVERTIME_FORMS_DELETED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function markIdDeletedLocally(formId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const deleted = readDeletedIds();
    deleted.add(formId);
    localStorage.setItem(
      OVERTIME_FORMS_DELETED_KEY,
      JSON.stringify(Array.from(deleted))
    );
  } catch {
    // Ignore storage errors
  }
}

function readLocalUpdatedMap(): Record<string, OvertimeFormWithItems> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(OVERTIME_FORMS_UPDATED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, OvertimeFormWithItems>)
      : {};
  } catch {
    return {};
  }
}

function saveLocalUpdatedForm(form: OvertimeFormWithItems): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readLocalUpdatedMap();
    current[form.id] = form;
    localStorage.setItem(OVERTIME_FORMS_UPDATED_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

function clearLocalUpdatedForm(formId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readLocalUpdatedMap();
    if (formId in current) {
      delete current[formId];
      localStorage.setItem(OVERTIME_FORMS_UPDATED_KEY, JSON.stringify(current));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Pure helper: returns local calendar date in YYYY-MM-DD format without UTC shift.
 */
export function getLocalTodayIsoDate(now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Pure helper: extracts sorted unique non-empty ISO dates from committed task blocks.
 */
export function extractUniqueBlockDates(blocks: OvertimeBlockInput[]): string[] {
  const dateSet = new Set<string>();
  for (const block of blocks) {
    const clean = (block?.overtimeDate || '').trim();
    if (clean) dateSet.add(clean);
  }
  return Array.from(dateSet).sort((a, b) => a.localeCompare(b));
}

/**
 * Pure helper: resolves the representative `overtime_date` for `overtime_forms`.
 * - Single unique date in blocks -> that exact date.
 * - Two or more unique dates in blocks -> today's date (`todayIso`, local YYYY-MM-DD).
 */
export function resolveRepresentativeOvertimeDate(
  blocks: OvertimeBlockInput[],
  fallbackDate?: string,
  todayIso?: string
): string {
  const uniqueDates = extractUniqueBlockDates(blocks);
  if (uniqueDates.length >= 2) {
    return todayIso || getLocalTodayIsoDate();
  }
  if (uniqueDates.length === 1) {
    return uniqueDates[0];
  }
  return (fallbackDate || '').trim() || todayIso || getLocalTodayIsoDate();
}

/**
 * Pure helper: normalizes department name for accent/case-insensitive equality.
 */
export function normalizeDepartmentKey(department: string): string {
  return normalizeSearchText(department || '');
}

/**
 * Pure helper: extracts actual active work dates recorded on an existing overtime form.
 * Uses non-deleted line items first so a multi-day form's representative date does not
 * falsely mark an unworked day as occupied.
 */
export function extractActiveFormWorkDates(
  form: OvertimeFormWithItems
): string[] {
  if (!form || form.deleted_at) return [];
  const activeItemDates = Array.isArray(form.items)
    ? form.items
        .filter((item) => item && !item.deleted_at && item.overtime_date)
        .map((item) => item.overtime_date.trim())
        .filter(Boolean)
    : [];

  if (activeItemDates.length > 0) {
    return Array.from(new Set(activeItemDates)).sort((a, b) =>
      a.localeCompare(b)
    );
  }

  if (Array.isArray(form.overtime_dates) && form.overtime_dates.length > 0) {
    return Array.from(
      new Set(form.overtime_dates.map((d) => (d || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
  }

  return form.overtime_date?.trim() ? [form.overtime_date.trim()] : [];
}

const TECHNICAL_DEPARTMENT_ALIASES = new Set<string>([
  '',
  'all',
  'tat ca',
  'tat ca nhom',
  'tat ca bo phan',
  'toan bo bo phan',
  'ky thuat',
  'bo phan ky thuat',
  'phong ky thuat',
]);

/**
 * Pure helper: resolves the canonical main department for an overtime form.
 * - Defaults to "Bộ phận Kỹ thuật" (including when empty, 'ALL', 'Kỹ Thuật',
 *   'Toàn bộ bộ phận', or when a sub-group name under Bộ phận Kỹ thuật such as
 *   IOT / ST / Bảo trì / PE is passed).
 * - Preserves an explicitly configured distinct top-level department (e.g. 'Sản Xuất')
 *   if it is not one of the known sub-groups under Bộ phận Kỹ thuật.
 */
export function resolveOvertimeMainDepartment(
  configuredDepartment?: string | null,
  knownSubGroups: string[] = []
): string {
  const trimmed = (configuredDepartment || '').trim();
  const norm = normalizeSearchText(trimmed);

  if (TECHNICAL_DEPARTMENT_ALIASES.has(norm)) {
    return DEFAULT_OVERTIME_DEPARTMENT;
  }

  if (knownSubGroups.length > 0) {
    const normalizedSubGroups = new Set(
      knownSubGroups
        .map((g) => normalizeSearchText(g))
        .filter((g) => g.length > 0)
    );
    if (normalizedSubGroups.has(norm)) {
      return DEFAULT_OVERTIME_DEPARTMENT;
    }
  }

  return trimmed;
}

/**
 * Pure helper: resolves the main department label for an overtime form.
 * Selecting a sub-group or employees from a sub-group NEVER overwrites "Bộ phận Kỹ thuật".
 */
export function resolveDepartmentLabel(
  department: string,
  _blocks: OvertimeBlockInput[],
  employees: Employee[],
  knownSubGroups: string[] = []
): string {
  const subGroupNames = new Set<string>(knownSubGroups);
  for (const emp of employees || []) {
    if (emp?.department?.trim()) {
      subGroupNames.add(emp.department.trim());
    }
  }
  return resolveOvertimeMainDepartment(department, Array.from(subGroupNames));
}

/**
 * Pure helper: formats the bilingual TV-PSGC2022 department header line.
 * Always keeps "Bộ phận 부서: Kỹ Thuật 기술" for Bộ phận Kỹ thuật and its sub-groups,
 * while preserving explicitly configured distinct top-level departments.
 */
export function formatOvertimeDepartmentHeaderLabel(
  department?: string | null,
  knownSubGroups: string[] = []
): string {
  const mainDept = resolveOvertimeMainDepartment(department, knownSubGroups);
  if (mainDept === DEFAULT_OVERTIME_DEPARTMENT) {
    return 'Bộ phận 부서: Kỹ Thuật 기술';
  }
  if (/^bộ phận\b/i.test(mainDept)) {
    return `${mainDept} / 부서`;
  }
  return `Bộ phận / 부서: ${mainDept}`;
}

export interface OvertimeDateConflictMatch {
  date: string;
  forms: Array<{
    id: string;
    form_code: string;
    department: string;
    overtime_date: string;
  }>;
}

export type OvertimeDateConflictMode =
  | 'none'
  | 'single_day_blocked'
  | 'representative_date_blocked'
  | 'multi_day_reminder';

export interface OvertimeDateConflictEvaluation {
  mode: OvertimeDateConflictMode;
  isBlocked: boolean;
  uniqueDates: string[];
  representativeDate: string;
  resolvedDepartment: string;
  conflicts: OvertimeDateConflictMatch[];
  conflictingForms: OvertimeFormWithItems[];
}

export interface EvaluateOvertimeDateConflictParams {
  blocks: OvertimeBlockInput[];
  selectedDepartment: string;
  employees: Employee[];
  existingForms: OvertimeFormWithItems[];
  editingFormId?: string | null;
  primaryOvertimeDate?: string;
  fallbackDate?: string;
  todayIso?: string;
}

/**
 * Pure helper: picks the default primary date among unique block dates
 * (prefers today's ISO date if present in `uniqueDates`, otherwise the latest date).
 */
export function resolveDefaultPrimaryOvertimeDate(
  uniqueDates: string[],
  todayIso: string = getLocalTodayIsoDate()
): string {
  const cleanDates = (uniqueDates || [])
    .map((d) => (d || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  if (cleanDates.length === 0) return todayIso;
  if (cleanDates.includes(todayIso)) return todayIso;
  return cleanDates[cleanDates.length - 1];
}

/**
 * Pure helper: finds all active (non-soft-deleted, non-self) forms occupying `targetDate`
 * (either via representative `overtime_date` or active line-item dates), across ALL departments.
 */
export function findActiveFormsByDate(
  existingForms: OvertimeFormWithItems[],
  targetDate: string,
  editingFormId?: string | null
): OvertimeFormWithItems[] {
  const cleanTarget = (targetDate || '').trim();
  if (!cleanTarget) return [];
  return (existingForms || []).filter((form) => {
    if (!form || form.deleted_at) return false;
    if (editingFormId && form.id === editingFormId) return false;
    if ((form.overtime_date || '').trim() === cleanTarget) return true;
    return extractActiveFormWorkDates(form).includes(cleanTarget);
  });
}

/**
 * Pure helper: evaluates duplicate primary overtime dates against active `overtime_forms`
 * (`deleted_at is null`), while allowing earlier-day adjustment blocks when the primary
 * date of the new form is free.
 * - Excludes soft-deleted forms (`deleted_at != null`) and the currently edited form (`editingFormId`).
 * - If an active form already exists with `overtime_date === primaryDate`: BLOCKS save (`isBlocked: true`).
 * - Otherwise, if any included block date overlaps an earlier active form: ALLOWS save
 *   (`multi_day_reminder`, `isBlocked: false`) with a clear non-double-counting notice.
 */
export function evaluateOvertimeDateConflict({
  blocks,
  selectedDepartment,
  employees,
  existingForms,
  editingFormId = null,
  primaryOvertimeDate,
  fallbackDate,
  todayIso,
}: EvaluateOvertimeDateConflictParams): OvertimeDateConflictEvaluation {
  const uniqueDates = extractUniqueBlockDates(blocks);
  const explicitPrimary = (primaryOvertimeDate || '').trim();
  const representativeDate =
    explicitPrimary ||
    resolveRepresentativeOvertimeDate(blocks, fallbackDate, todayIso);
  const resolvedDepartment = resolveDepartmentLabel(
    selectedDepartment,
    blocks,
    employees
  );

  const activeForms = (existingForms || []).filter((form) => {
    if (!form || form.deleted_at) return false;
    if (editingFormId && form.id === editingFormId) return false;
    return true;
  });

  // Check if the chosen Primary Date (Ngày tăng ca chính của phiếu) already has an active form
  if (representativeDate) {
    const primaryDateForms = activeForms.filter(
      (form) => (form.overtime_date || '').trim() === representativeDate
    );
    if (primaryDateForms.length > 0) {
      return {
        mode: 'representative_date_blocked',
        isBlocked: true,
        uniqueDates,
        representativeDate,
        resolvedDepartment,
        conflicts: [
          {
            date: representativeDate,
            forms: primaryDateForms.map((f) => ({
              id: f.id,
              form_code: formatOvertimeFormCodeDisplay(f.form_code),
              department: f.department,
              overtime_date: f.overtime_date,
            })),
          },
        ],
        conflictingForms: primaryDateForms,
      };
    }
  }

  if (uniqueDates.length === 0) {
    return {
      mode: 'none',
      isBlocked: false,
      uniqueDates,
      representativeDate,
      resolvedDepartment,
      conflicts: [],
      conflictingForms: [],
    };
  }

  const conflicts: OvertimeDateConflictMatch[] = [];
  const conflictingFormMap = new Map<string, OvertimeFormWithItems>();

  for (const date of uniqueDates) {
    const matchedForms = activeForms.filter(
      (form) =>
        (form.overtime_date || '').trim() === date ||
        extractActiveFormWorkDates(form).includes(date)
    );
    if (matchedForms.length > 0) {
      conflicts.push({
        date,
        forms: matchedForms.map((f) => ({
          id: f.id,
          form_code: formatOvertimeFormCodeDisplay(f.form_code),
          department: f.department,
          overtime_date: f.overtime_date,
        })),
      });
      for (const f of matchedForms) {
        conflictingFormMap.set(f.id, f);
      }
    }
  }

  const conflictingForms = Array.from(conflictingFormMap.values());

  if (conflicts.length > 0) {
    return {
      mode: 'multi_day_reminder',
      isBlocked: false,
      uniqueDates,
      representativeDate,
      resolvedDepartment,
      conflicts,
      conflictingForms,
    };
  }

  return {
    mode: 'none',
    isBlocked: false,
    uniqueDates,
    representativeDate,
    resolvedDepartment,
    conflicts: [],
    conflictingForms: [],
  };
}

/**
 * Pure helper: produces an updated OvertimeFormWithItems preserving id, form_code, fixed shell overtime_date, and created_at.
 */
export function buildUpdatedOvertimeForm(
  existingForm: OvertimeFormWithItems,
  input: SaveOvertimeFormInput,
  _todayIso?: string
): OvertimeFormWithItems {
  const fixedShellDate =
    (existingForm.overtime_date || '').trim() ||
    (input.overtimeDate || '').trim() ||
    input.blocks[0]?.overtimeDate ||
    getLocalTodayIsoDate();
  const uniqueDates = extractUniqueBlockDates(input.blocks);
  const departmentLabel = resolveDepartmentLabel(
    input.department,
    input.blocks,
    input.employees,
    input.knownSubGroups
  );
  const items = buildOvertimeFormItemsFromBlocks(
    existingForm.id,
    input.blocks,
    input.employees,
    fixedShellDate
  );
  const totalHours = Number(
    items.reduce((sum, item) => sum + item.total_hours, 0).toFixed(2)
  );
  const nowIso = new Date().toISOString();

  return {
    ...existingForm,
    department: departmentLabel,
    overtime_date: fixedShellDate,
    overtime_dates: uniqueDates.length > 0 ? uniqueDates : [fixedShellDate],
    total_blocks: input.blocks.length,
    total_participants: items.length,
    total_hours: totalHours,
    status: items.length > 0 ? 'Đã lưu' : 'Mới tạo',
    updated_at: nowIso,
    items,
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clearStaleLocalOvertimeOverrides(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(OVERTIME_FORMS_DELETED_KEY);
    localStorage.removeItem(OVERTIME_FORMS_UPDATED_KEY);
  } catch {
    // Ignore storage errors
  }
}

function hydrateOvertimeFormRow(
  f: SupabaseOvertimeFormRow,
  formItems: OvertimeFormItemRecord[]
): OvertimeFormWithItems {
  const activeItems = formItems.filter((item) => !item.deleted_at);
  const derivedDates = Array.from(
    new Set(activeItems.map((i) => i.overtime_date).filter(Boolean))
  );
  const computedHours = Number(
    activeItems.reduce((acc, item) => acc + item.total_hours, 0).toFixed(2)
  );
  const isLocked =
    Boolean(f.is_locked) || (f.status || '').trim() === 'Đã chốt';
  return {
    id: f.id,
    form_code: f.form_code,
    department: f.department || DEFAULT_OVERTIME_DEPARTMENT,
    overtime_date: f.overtime_date || derivedDates[0] || '',
    overtime_dates:
      derivedDates.length > 0
        ? derivedDates
        : f.overtime_date
          ? [f.overtime_date]
          : [],
    total_blocks: Number(f.total_blocks ?? 0),
    total_participants: Number(f.total_employees ?? activeItems.length),
    total_hours: Number(f.total_hours ?? computedHours),
    status: isLocked
      ? 'Đã chốt'
      : f.status || (activeItems.length > 0 ? 'Đã lưu' : 'Mới tạo'),
    is_locked: isLocked,
    created_by: f.created_by ?? null,
    created_at: f.created_at,
    updated_at: f.updated_at ?? null,
    deleted_at: f.deleted_at ?? null,
    items: activeItems,
  };
}

function isUndefinedColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    msg.includes('deleted_at') ||
    msg.includes('is_locked')
  );
}

const SUPABASE_OVERTIME_PAGE_SIZE = 1000;

async function fetchAllOvertimePagedRows<TRow>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{
    data: TRow[] | null;
    error: { code?: string; message?: string } | null;
  }>
): Promise<{
  data: TRow[];
  error: { code?: string; message?: string } | null;
}> {
  const rows: TRow[] = [];
  let offset = 0;

  while (true) {
    const res = await fetchPage(offset, offset + SUPABASE_OVERTIME_PAGE_SIZE - 1);
    if (res.error) {
      return { data: [], error: res.error };
    }
    const page = res.data || [];
    rows.push(...page);
    if (page.length < SUPABASE_OVERTIME_PAGE_SIZE) {
      break;
    }
    offset += SUPABASE_OVERTIME_PAGE_SIZE;
  }

  return { data: rows, error: null };
}

export function getOvertimeFormsCacheKey(filter?: {
  year?: number;
  month?: number;
}): string {
  if (!filter || typeof filter.year !== 'number') {
    return OVERTIME_CACHE_KEYS.FORMS_ALL;
  }
  if (typeof filter.month === 'number' && filter.month >= 1 && filter.month <= 12) {
    return `${OVERTIME_CACHE_KEYS.FORMS_PREFIX}${filter.year}-${String(
      filter.month
    ).padStart(2, '0')}`;
  }
  return `${OVERTIME_CACHE_KEYS.FORMS_PREFIX}${filter.year}`;
}

export function buildOvertimeDateRangeBounds(filter?: {
  year?: number;
  month?: number;
}): { startDate: string; endDate: string } | null {
  if (!filter || typeof filter.year !== 'number') return null;
  if (typeof filter.month === 'number' && filter.month >= 1 && filter.month <= 12) {
    const mm = String(filter.month).padStart(2, '0');
    const lastDay = new Date(filter.year, filter.month, 0).getDate();
    return {
      startDate: shiftIsoDateDays(`${filter.year}-${mm}-01`, -15),
      endDate: shiftIsoDateDays(
        `${filter.year}-${mm}-${String(lastDay).padStart(2, '0')}`,
        15
      ),
    };
  }
  return {
    startDate: shiftIsoDateDays(`${filter.year}-01-01`, -15),
    endDate: shiftIsoDateDays(`${filter.year}-12-31`, 15),
  };
}

export function getCachedOvertimeForms(filter?: {
  year?: number;
  month?: number;
}): OvertimeFormWithItems[] | null {
  const exact = getCache<OvertimeFormWithItems[]>(
    getOvertimeFormsCacheKey(filter)
  );
  if (exact) return exact;
  const all = getCache<OvertimeFormWithItems[]>(OVERTIME_CACHE_KEYS.FORMS_ALL);
  if (!all) return null;
  const bounds = buildOvertimeDateRangeBounds(filter);
  if (!bounds) return all;
  return all.filter((f) => {
    const d = (f.overtime_date || '').trim();
    if (d && d >= bounds.startDate && d <= bounds.endDate) return true;
    return (f.overtime_dates || []).some(
      (dt) => dt >= bounds.startDate && dt <= bounds.endDate
    );
  });
}

let resolvedOvertimeFormsUseLegacy = false;

/**
 * Fetches all non-deleted overtime forms with their active line items directly from Supabase
 * using `.is('deleted_at', null)` on both `overtime_forms` and `overtime_form_items`
 * with full 1,000-row pagination so high-order blocks are never silently truncated.
 */
export async function fetchOvertimeForms(filter?: {
  year?: number;
  month?: number;
}): Promise<{
  forms: OvertimeFormWithItems[];
  source: 'supabase' | 'local';
  schemaNeedsMigration?: boolean;
}> {
  const cacheKey = getOvertimeFormsCacheKey(filter);
  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    const client = getOvertimeSupabaseClient();
    const bounds = buildOvertimeDateRangeBounds(filter);
    let schemaNeedsMigration = resolvedOvertimeFormsUseLegacy;

    const queryFormsWithLegacy = () =>
      fetchAllOvertimePagedRows<SupabaseOvertimeFormRow>((from, to) => {
        let query = client
          .from('overtime_forms')
          .select(OVERTIME_FORMS_LEGACY_COLUMNS)
          .is('deleted_at', null);
        if (bounds) {
          query = query
            .gte('overtime_date', bounds.startDate)
            .lte('overtime_date', bounds.endDate);
        }
        return query
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);
      });

    try {
      let formsRes = resolvedOvertimeFormsUseLegacy
        ? await queryFormsWithLegacy()
        : await fetchAllOvertimePagedRows<SupabaseOvertimeFormRow>((from, to) => {
            let query = client
              .from('overtime_forms')
              .select(OVERTIME_FORMS_SELECT_COLUMNS)
              .is('deleted_at', null);
            if (bounds) {
              query = query
                .gte('overtime_date', bounds.startDate)
                .lte('overtime_date', bounds.endDate);
            }
            return query
              .order('created_at', { ascending: false })
              .order('id', { ascending: true })
              .range(from, to);
          });

      if (formsRes.error && isUndefinedColumnError(formsRes.error)) {
        schemaNeedsMigration = true;
        resolvedOvertimeFormsUseLegacy = true;
        formsRes = await queryFormsWithLegacy();
      }

      if (formsRes.error) {
        throw formsRes.error;
      }

      const formsRows = formsRes.data;
      const activeFormIds = Array.from(
        new Set(formsRows.filter((f) => !f.deleted_at).map((f) => f.id))
      );

      let itemRows: SupabaseOvertimeFormItemRow[] = [];
      if (bounds) {
        if (activeFormIds.length > 0) {
          for (const idChunk of chunkArray(activeFormIds, 100)) {
            let chunkRes =
              await fetchAllOvertimePagedRows<SupabaseOvertimeFormItemRow>(
                (from, to) =>
                  client
                    .from('overtime_form_items')
                    .select(OVERTIME_FORM_ITEMS_SELECT_COLUMNS)
                    .in('form_id', idChunk)
                    .is('deleted_at', null)
                    .order('block_order', { ascending: true })
                    .order('item_order', { ascending: true })
                    .order('id', { ascending: true })
                    .range(from, to)
              );

            if (chunkRes.error && isUndefinedColumnError(chunkRes.error)) {
              schemaNeedsMigration = true;
              chunkRes =
                await fetchAllOvertimePagedRows<SupabaseOvertimeFormItemRow>(
                  (from, to) =>
                    client
                      .from('overtime_form_items')
                      .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS)
                      .in('form_id', idChunk)
                      .order('block_order', { ascending: true })
                      .order('item_order', { ascending: true })
                      .order('id', { ascending: true })
                      .range(from, to)
                );
            }

            if (chunkRes.error) {
              throw chunkRes.error;
            }
            itemRows.push(...chunkRes.data);
          }
        }
      } else {
        let itemsRes =
          await fetchAllOvertimePagedRows<SupabaseOvertimeFormItemRow>(
            (from, to) =>
              client
                .from('overtime_form_items')
                .select(OVERTIME_FORM_ITEMS_SELECT_COLUMNS)
                .is('deleted_at', null)
                .order('block_order', { ascending: true })
                .order('item_order', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to)
          );

        if (itemsRes.error && isUndefinedColumnError(itemsRes.error)) {
          schemaNeedsMigration = true;
          itemsRes =
            await fetchAllOvertimePagedRows<SupabaseOvertimeFormItemRow>(
              (from, to) =>
                client
                  .from('overtime_form_items')
                  .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS)
                  .order('block_order', { ascending: true })
                  .order('item_order', { ascending: true })
                  .order('id', { ascending: true })
                  .range(from, to)
            );
        }

        if (itemsRes.error) {
          throw itemsRes.error;
        }
        itemRows = itemsRes.data;
      }

      const itemsByForm = new Map<string, OvertimeFormItemRecord[]>();
      for (const rawItem of itemRows) {
        if (rawItem.deleted_at) continue;
        const mapped = mapSupabaseItemRow(rawItem);
        if (mapped.deleted_at) continue;
        if (!itemsByForm.has(mapped.form_id)) {
          itemsByForm.set(mapped.form_id, []);
        }
        itemsByForm.get(mapped.form_id)!.push(mapped);
      }

      const hydrated: OvertimeFormWithItems[] = formsRows
        .filter((f) => !f.deleted_at)
        .map((f) => hydrateOvertimeFormRow(f, itemsByForm.get(f.id) || []));

      if (!bounds) {
        // Supabase is authoritative: clear legacy local delete/edit overrides so all users stay synced
        clearStaleLocalOvertimeOverrides();
        writeLocalForms(hydrated);
      }
      if (getCacheGeneration(cacheKey) === startGen) {
        setCache(cacheKey, hydrated, true);
      }
      return { forms: hydrated, source: 'supabase', schemaNeedsMigration };
    } catch {
      const localForms = readLocalForms(false)
        .filter((f) => !f.deleted_at)
        .filter((f) => {
          if (!bounds) return true;
          const d = (f.overtime_date || '').trim();
          if (d && d >= bounds.startDate && d <= bounds.endDate) return true;
          return (f.overtime_dates || []).some(
            (dt) => dt >= bounds.startDate && dt <= bounds.endDate
          );
        })
        .map((f) => ({
          ...f,
          items: (f.items || []).filter((item) => !item.deleted_at),
        }))
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      if (getCacheGeneration(cacheKey) === startGen) {
        setCache(cacheKey, localForms, true);
      }
      return { forms: localForms, source: 'local', schemaNeedsMigration };
    }
  });
}

/**
 * Fetches a single active overtime form and its active line items directly from Supabase
 * with `.is('deleted_at', null)` on both `overtime_forms` and `overtime_form_items`.
 * Returns `null` if the form has been soft-deleted or does not exist.
 */
export async function fetchOvertimeFormById(
  formId: string
): Promise<OvertimeFormWithItems | null> {
  const client = getOvertimeSupabaseClient();
  const cleanId = (formId || '').trim();
  if (!cleanId) return null;

  try {
    let formRes = await client
      .from('overtime_forms')
      .select(OVERTIME_FORMS_SELECT_COLUMNS)
      .eq('id', cleanId)
      .is('deleted_at', null)
      .maybeSingle();

    if (formRes.error && isUndefinedColumnError(formRes.error)) {
      formRes = await client
        .from('overtime_forms')
        .select(OVERTIME_FORMS_LEGACY_COLUMNS)
        .eq('id', cleanId)
        .is('deleted_at', null)
        .maybeSingle();
    }

    if (formRes.error) throw formRes.error;
    if (!formRes.data || (formRes.data as SupabaseOvertimeFormRow).deleted_at) {
      return null;
    }

    let itemsRes = await fetchAllOvertimePagedRows<SupabaseOvertimeFormItemRow>(
      (from, to) =>
        client
          .from('overtime_form_items')
          .select(OVERTIME_FORM_ITEMS_SELECT_COLUMNS)
          .eq('form_id', cleanId)
          .is('deleted_at', null)
          .order('block_order', { ascending: true })
          .order('item_order', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
    );

    if (itemsRes.error && isUndefinedColumnError(itemsRes.error)) {
      itemsRes = await fetchAllOvertimePagedRows<SupabaseOvertimeFormItemRow>(
        (from, to) =>
          client
            .from('overtime_form_items')
            .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS)
            .eq('form_id', cleanId)
            .order('block_order', { ascending: true })
            .order('item_order', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
      );
    }

    if (itemsRes.error) throw itemsRes.error;

    const mappedItems = itemsRes.data
      .filter((row) => !row.deleted_at)
      .map(mapSupabaseItemRow)
      .filter((item) => !item.deleted_at);

    return hydrateOvertimeFormRow(
      formRes.data as SupabaseOvertimeFormRow,
      mappedItems
    );
  } catch {
    const localMatch = readLocalForms(false).find(
      (f) => f.id === cleanId && !f.deleted_at
    );
    if (!localMatch) return null;
    return {
      ...localMatch,
      items: (localMatch.items || []).filter((item) => !item.deleted_at),
    };
  }
}

/**
 * Saves an overtime form header (`overtime_forms`) and its line items (`overtime_form_items`).
 * Matches the live Supabase schema and mirrors locally for offline resilience.
 */
export async function saveOvertimeFormToHistory(
  input: SaveOvertimeFormInput
): Promise<OvertimeFormWithItems> {
  const client = getOvertimeSupabaseClient();
  const existingLocal = readLocalForms(false);
  const explicitPrimaryDate = (input.overtimeDate || '').trim();
  const fallbackDate =
    explicitPrimaryDate || input.blocks[0]?.overtimeDate || getLocalTodayIsoDate();
  const uniqueDates = extractUniqueBlockDates(input.blocks);
  const representativeDate =
    explicitPrimaryDate ||
    resolveRepresentativeOvertimeDate(input.blocks, fallbackDate);
  const departmentLabel = resolveDepartmentLabel(
    input.department,
    input.blocks,
    input.employees,
    input.knownSubGroups
  );

  let activeFormCodes = existingLocal
    .filter((f) => !f.deleted_at)
    .map((f) => f.form_code);
  try {
    const activeCodesRes = await client
      .from('overtime_forms')
      .select('form_code');
    if (!activeCodesRes.error && Array.isArray(activeCodesRes.data)) {
      activeFormCodes = activeCodesRes.data
        .map((r) => String((r as { form_code?: string }).form_code || ''))
        .filter(Boolean);
    }
  } catch {
    // Fallback to local codes
  }

  const formId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `ot-form-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const formCode = generateOvertimeFormCode(
    representativeDate,
    activeFormCodes
  );

  const items = buildOvertimeFormItemsFromBlocks(
    formId,
    input.blocks,
    input.employees,
    fallbackDate
  );

  const totalHours = Number(
    items.reduce((sum, item) => sum + item.total_hours, 0).toFixed(2)
  );
  const nowIso = new Date().toISOString();

  const newForm: OvertimeFormWithItems = {
    id: formId,
    form_code: formCode,
    department: departmentLabel,
    overtime_date: representativeDate,
    overtime_dates: uniqueDates.length > 0 ? uniqueDates : [representativeDate],
    total_blocks: input.blocks.length,
    total_participants: items.length,
    total_hours: totalHours,
    status: 'Đã lưu',
    created_by: input.createdBy ?? null,
    created_at: nowIso,
    updated_at: nowIso,
    deleted_at: null,
    items,
  };

  try {
    let insertedForms: SupabaseOvertimeFormRow[] = [];
    let lastInsertError: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const insertedRes = await client
        .from('overtime_forms')
        .insert({
          id: newForm.id,
          form_code: newForm.form_code,
          department: newForm.department,
          overtime_date: newForm.overtime_date,
          total_blocks: newForm.total_blocks,
          total_employees: newForm.total_participants,
          total_hours: newForm.total_hours,
          status: newForm.status,
          created_by: newForm.created_by,
        })
        .select(OVERTIME_FORMS_LEGACY_COLUMNS);

      if (!insertedRes.error) {
        insertedForms = (insertedRes.data || []) as SupabaseOvertimeFormRow[];
        lastInsertError = null;
        break;
      }

      lastInsertError = insertedRes.error;
      if (insertedRes.error.code === '23505') {
        activeFormCodes = [...activeFormCodes, newForm.form_code];
        newForm.form_code = generateOvertimeFormCode(
          representativeDate,
          activeFormCodes
        );
        continue;
      }
      throw insertedRes.error;
    }

    if (lastInsertError) throw lastInsertError;

    const persistedFormId = insertedForms?.[0]?.id || newForm.id;
    newForm.id = persistedFormId;
    if (insertedForms?.[0]?.created_at) {
      newForm.created_at = insertedForms[0].created_at;
    }

    if (items.length > 0) {
      const insertedItemsRes = await client
        .from('overtime_form_items')
        .insert(
          items.map((item) => ({
            form_id: persistedFormId,
            overtime_date: item.overtime_date,
            block_order: item.block_order,
            item_order: item.item_order,
            block_id: item.block_id || `block-${item.block_order}`,
            employee_id: UUID_REGEX.test(item.employee_id)
              ? item.employee_id
              : null,
            employee_code: item.employee_code,
            full_name: item.employee_name,
            reason_vi: item.reason_vi,
            reason_kr: item.reason_kr,
            start_time: item.start_time,
            end_time: item.end_time,
          }))
        )
        .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS);

      if (!insertedItemsRes.error && insertedItemsRes.data?.length) {
        newForm.items = (
          insertedItemsRes.data as SupabaseOvertimeFormItemRow[]
        ).map(mapSupabaseItemRow);
      }
    }
  } catch {
    // Graceful fallback: local persistence below ensures uninterrupted UX
  }

  const updatedLocal = [
    newForm,
    ...existingLocal.filter((f) => f.id !== newForm.id),
  ];
  writeLocalForms(updatedLocal);
  invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);

  return newForm;
}

export type CreateOrOpenShellAction =
  | 'created_new'
  | 'opened_existing'
  | 'restored_deleted';

export interface CreateOrOpenOvertimeShellResult {
  form: OvertimeFormWithItems;
  action: CreateOrOpenShellAction;
}

/**
 * Creates or opens an overtime form shell (`TC-YYYYMMDD`) for a selected date.
 * 1. If an active (`deleted_at is null`) form already exists for `overtimeDate` or `TC-YYYYMMDD`,
 *    does NOT create a duplicate — fetches and returns it with `action: 'opened_existing'`.
 * 2. If a soft-deleted (`deleted_at != null`) record with `form_code = TC-YYYYMMDD` exists,
 *    restores/resets it (`deleted_at = null`, clears old items, zeroes totals) with `action: 'restored_deleted'`.
 * 3. Otherwise inserts a brand-new empty shell row (`total_employees = 0`, `total_hours = 0`)
 *    with `action: 'created_new'`.
 */
export async function createOrOpenOvertimeShell(
  overtimeDate: string,
  options?: {
    department?: string;
    knownSubGroups?: string[];
    createdBy?: string | null;
  }
): Promise<CreateOrOpenOvertimeShellResult> {
  const client = getOvertimeSupabaseClient();
  const cleanDate = (overtimeDate || '').trim() || getLocalTodayIsoDate();
  const canonicalCode = generateOvertimeFormCode(cleanDate);
  const departmentLabel = resolveOvertimeMainDepartment(
    options?.department || DEFAULT_OVERTIME_DEPARTMENT,
    options?.knownSubGroups || []
  );
  const nowIso = new Date().toISOString();

    const upsertLocalShell = (shell: OvertimeFormWithItems) => {
      clearLocalUpdatedForm(shell.id);
      const localForms = readLocalForms(false).filter((f) => f.id !== shell.id);
      writeLocalForms([shell, ...localForms]);
      invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);
    };

    const restoreDeletedRow = async (
      deletedRow: SupabaseOvertimeFormRow
    ): Promise<OvertimeFormWithItems> => {
      // Clear old items for the restored shell (hard-delete first, fallback to soft-delete)
      const hardDeleteItems = await client
        .from('overtime_form_items')
        .delete()
        .eq('form_id', deletedRow.id);

      if (hardDeleteItems.error) {
        await client
          .from('overtime_form_items')
          .update({ deleted_at: nowIso })
          .eq('form_id', deletedRow.id)
          .is('deleted_at', null);
      }

      const baseRestorePayload = {
        form_code: canonicalCode,
        department: departmentLabel,
        overtime_date: cleanDate,
        total_blocks: 0,
        total_employees: 0,
        total_hours: 0,
        status: 'Mới tạo',
        deleted_at: null,
        updated_at: nowIso,
      };

      let restoreRes = await client
        .from('overtime_forms')
        .update({ ...baseRestorePayload, is_locked: false })
        .eq('id', deletedRow.id)
        .select(OVERTIME_FORMS_SELECT_COLUMNS)
        .single();

      if (restoreRes.error && isUndefinedColumnError(restoreRes.error)) {
        restoreRes = await client
          .from('overtime_forms')
          .update(baseRestorePayload)
          .eq('id', deletedRow.id)
          .select(OVERTIME_FORMS_LEGACY_COLUMNS)
          .single();
      }

      if (restoreRes.error) {
        const code = restoreRes.error.code;
        const isRls =
          code === '42501' ||
          restoreRes.error.message.toLowerCase().includes('row-level security');
        if (isRls) {
          throw new OvertimeSupabaseActionError(
            'Supabase RLS đang chặn khôi phục vỏ phiếu trên bảng overtime_forms (lỗi 42501). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.',
            code,
            true
          );
        }
        throw restoreRes.error;
      }

      const hydrated = hydrateOvertimeFormRow(
        restoreRes.data as SupabaseOvertimeFormRow,
        []
      );
      upsertLocalShell(hydrated);
      return hydrated;
    };

  try {
    // 1. Check active (`deleted_at is null`) forms for this date or canonical code
    const activeRes = await client
      .from('overtime_forms')
      .select(OVERTIME_FORMS_LEGACY_COLUMNS)
      .is('deleted_at', null)
      .or(`overtime_date.eq.${cleanDate},form_code.eq.${canonicalCode}`)
      .order('created_at', { ascending: false })
      .limit(1);

    if (activeRes.error) {
      throw activeRes.error;
    }

    const existingActiveRow = (activeRes.data || [])[0] as
      | SupabaseOvertimeFormRow
      | undefined;

    if (existingActiveRow) {
      const fullForm =
        (await fetchOvertimeFormById(existingActiveRow.id)) ||
        hydrateOvertimeFormRow(existingActiveRow, []);
      upsertLocalShell(fullForm);
      return { form: fullForm, action: 'opened_existing' };
    }

    // 2. Check for soft-deleted record holding canonical `TC-YYYYMMDD`
    const deletedByCodeRes = await client
      .from('overtime_forms')
      .select(OVERTIME_FORMS_LEGACY_COLUMNS)
      .eq('form_code', canonicalCode)
      .not('deleted_at', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(1);

    if (!deletedByCodeRes.error && deletedByCodeRes.data?.length) {
      const restored = await restoreDeletedRow(
        deletedByCodeRes.data[0] as SupabaseOvertimeFormRow
      );
      return { form: restored, action: 'restored_deleted' };
    }

    // 3. Insert fresh empty shell (`TC-YYYYMMDD`)
    const formId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ot-form-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const insertRes = await client
      .from('overtime_forms')
      .insert({
        id: formId,
        form_code: canonicalCode,
        department: departmentLabel,
        overtime_date: cleanDate,
        total_blocks: 0,
        total_employees: 0,
        total_hours: 0,
        status: 'Mới tạo',
        created_by: options?.createdBy ?? null,
      })
      .select(OVERTIME_FORMS_LEGACY_COLUMNS)
      .single();

    if (insertRes.error) {
      // Handle race condition or unique constraint collision on `form_code`
      if (insertRes.error.code === '23505') {
        const collisionRes = await client
          .from('overtime_forms')
          .select(OVERTIME_FORMS_LEGACY_COLUMNS)
          .eq('form_code', canonicalCode)
          .limit(1);
        const collidedRow = (collisionRes.data || [])[0] as
          | SupabaseOvertimeFormRow
          | undefined;
        if (collidedRow) {
          if (collidedRow.deleted_at) {
            const restored = await restoreDeletedRow(collidedRow);
            return { form: restored, action: 'restored_deleted' };
          }
          const fullForm =
            (await fetchOvertimeFormById(collidedRow.id)) ||
            hydrateOvertimeFormRow(collidedRow, []);
          upsertLocalShell(fullForm);
          return { form: fullForm, action: 'opened_existing' };
        }
      }

      const code = insertRes.error.code;
      const isRls =
        code === '42501' ||
        insertRes.error.message.toLowerCase().includes('row-level security');
      if (isRls) {
        throw new OvertimeSupabaseActionError(
          'Supabase RLS đang chặn tạo vỏ phiếu mới trên bảng overtime_forms (lỗi 42501). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.',
          code,
          true
        );
      }
      throw insertRes.error;
    }

    const created = hydrateOvertimeFormRow(
      insertRes.data as SupabaseOvertimeFormRow,
      []
    );
    upsertLocalShell(created);
    return { form: created, action: 'created_new' };
  } catch (err) {
    if (err instanceof OvertimeSupabaseActionError) {
      throw err;
    }

    // Offline / local fallback
    const localForms = readLocalForms(false);
    const localActive = localForms.find(
      (f) =>
        !f.deleted_at &&
        ((f.overtime_date || '').trim() === cleanDate ||
          formatOvertimeFormCodeDisplay(f.form_code) === canonicalCode)
    );
    if (localActive) {
      return { form: localActive, action: 'opened_existing' };
    }

    const fallbackId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ot-form-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const localShell: OvertimeFormWithItems = {
      id: fallbackId,
      form_code: canonicalCode,
      department: departmentLabel,
      overtime_date: cleanDate,
      overtime_dates: [cleanDate],
      total_blocks: 0,
      total_participants: 0,
      total_hours: 0,
      status: 'Mới tạo',
      created_by: options?.createdBy ?? null,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
      items: [],
    };
    upsertLocalShell(localShell);
    return { form: localShell, action: 'created_new' };
  }
}

/**
 * Updates an existing overtime form header and replaces its active items in Supabase
 * (soft-deleting previous active items when `deleted_at` column is present).
 */
export async function updateOvertimeFormInHistory(
  existingForm: OvertimeFormWithItems,
  input: SaveOvertimeFormInput
): Promise<OvertimeFormWithItems> {
  if (isOvertimeFormLocked(existingForm)) {
    throw new OvertimeSupabaseActionError(
      'Phiếu tăng ca đã chốt, không thể chỉnh sửa hoặc lưu lại. Vui lòng thực hiện mở khóa khẩn cấp nếu cần cập nhật.',
      'FORM_LOCKED'
    );
  }

  const client = getOvertimeSupabaseClient();
  const updatedForm = buildUpdatedOvertimeForm(existingForm, input);
  const nowIso = updatedForm.updated_at || new Date().toISOString();

  let syncedToSupabase = false;
  try {
    // Kiểm tra lại trạng thái chốt mới nhất trên Supabase trước khi ghi đè
    let latestCheckRes = await client
      .from('overtime_forms')
      .select(OVERTIME_FORMS_SELECT_COLUMNS)
      .eq('id', existingForm.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (latestCheckRes.error && isUndefinedColumnError(latestCheckRes.error)) {
      latestCheckRes = await client
        .from('overtime_forms')
        .select(OVERTIME_FORMS_LEGACY_COLUMNS)
        .eq('id', existingForm.id)
        .is('deleted_at', null)
        .maybeSingle();
    }

    if (
      !latestCheckRes.error &&
      latestCheckRes.data &&
      isOvertimeFormLocked(latestCheckRes.data as SupabaseOvertimeFormRow)
    ) {
      throw new OvertimeSupabaseActionError(
        'Phiếu tăng ca đã được chốt trên hệ thống, không thể lưu thay đổi.',
        'FORM_LOCKED'
      );
    }

    const updateFormRes = await client
      .from('overtime_forms')
      .update({
        department: updatedForm.department,
        overtime_date: updatedForm.overtime_date,
        total_blocks: updatedForm.total_blocks,
        total_employees: updatedForm.total_participants,
        total_hours: updatedForm.total_hours,
        status: updatedForm.status,
        updated_at: nowIso,
      })
      .eq('id', existingForm.id)
      .is('deleted_at', null);

    if (updateFormRes.error) throw updateFormRes.error;

    const softDeleteItemsRes = await client
      .from('overtime_form_items')
      .update({ deleted_at: nowIso })
      .eq('form_id', existingForm.id)
      .is('deleted_at', null);

    if (softDeleteItemsRes.error) {
      if (isUndefinedColumnError(softDeleteItemsRes.error)) {
        const legacyDeleteRes = await client
          .from('overtime_form_items')
          .delete()
          .eq('form_id', existingForm.id);
        if (legacyDeleteRes.error) throw legacyDeleteRes.error;
      } else {
        throw softDeleteItemsRes.error;
      }
    }

    if (updatedForm.items.length > 0) {
      const insertedItemsRes = await client
        .from('overtime_form_items')
        .insert(
          updatedForm.items.map((item) => ({
            form_id: existingForm.id,
            overtime_date: item.overtime_date,
            block_order: item.block_order,
            item_order: item.item_order,
            block_id: item.block_id || `block-${item.block_order}`,
            employee_id: UUID_REGEX.test(item.employee_id)
              ? item.employee_id
              : null,
            employee_code: item.employee_code,
            full_name: item.employee_name,
            reason_vi: item.reason_vi,
            reason_kr: item.reason_kr,
            start_time: item.start_time,
            end_time: item.end_time,
          }))
        )
        .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS);

      if (insertedItemsRes.error) throw insertedItemsRes.error;
      if (insertedItemsRes.data && insertedItemsRes.data.length > 0) {
        updatedForm.items = (
          insertedItemsRes.data as SupabaseOvertimeFormItemRow[]
        ).map(mapSupabaseItemRow);
      }
    }
    syncedToSupabase = true;
  } catch (err) {
    if (err instanceof OvertimeSupabaseActionError) {
      throw err;
    }
    // Graceful fallback: local override ensures edits persist across reloads
  }

  if (syncedToSupabase) {
    clearLocalUpdatedForm(existingForm.id);
  } else {
    saveLocalUpdatedForm(updatedForm);
  }

  const localForms = readLocalForms(false);
  const existsLocally = localForms.some((f) => f.id === updatedForm.id);
  const nextLocal = existsLocally
    ? localForms.map((f) => (f.id === updatedForm.id ? updatedForm : f))
    : [updatedForm, ...localForms];
  writeLocalForms(nextLocal);
  invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);

  return updatedForm;
}

export interface ReplaceOvertimeFormFromExcelResult {
  form: OvertimeFormWithItems;
  replacedExisting: boolean;
}

/**
 * Idempotent Excel import saver for a single date (`TC-YYYYMMDD`):
 * 1. Checks Supabase for an existing `TC-YYYYMMDD` (or active form on `overtimeDate`).
 *    - If locked, unlocks temporarily so items can be replaced.
 * 2. Hard-deletes ALL old `overtime_form_items` belonging to that form (falling back
 *    to soft-delete only if RLS restricts hard DELETE), ensuring zero duplicate or
 *    accumulated records on repeated imports of the same Excel file.
 * 3. Inserts ONLY the new deduplicated Excel items, updates header totals, and locks
 *    the form (`is_locked = true`, `status = 'Đã chốt'`) for immediate KPI sync.
 */
export async function replaceOvertimeFormItemsFromExcel(
  input: SaveOvertimeFormInput
): Promise<ReplaceOvertimeFormFromExcelResult> {
  const client = getOvertimeSupabaseClient();
  const cleanDate = (input.overtimeDate || '').trim() || getLocalTodayIsoDate();
  const knownSubGroups = input.knownSubGroups || [];
  const departmentLabel = resolveOvertimeMainDepartment(
    input.department || DEFAULT_OVERTIME_DEPARTMENT,
    knownSubGroups
  );

  // 1. Find existing active form TC-YYYYMMDD, restore soft-deleted, or create shell
  const shellRes = await createOrOpenOvertimeShell(cleanDate, {
    department: departmentLabel,
    knownSubGroups,
  });
  let targetForm = shellRes.form;
  const replacedExisting = shellRes.action === 'opened_existing';

  if (isOvertimeFormLocked(targetForm)) {
    targetForm = await unlockOvertimeForm(targetForm);
  }

  // 2. Defensively deduplicate blocks so each employee in this date appears at most once per (date, employeeId, startTime, endTime)
  const employeeMap = new Map(input.employees.map((e) => [e.id, e]));
  const seenEmpSlotKeys = new Set<string>();
  const dedupedBlocks: OvertimeBlockInput[] = [];
  for (const blk of input.blocks) {
    const bDate = (blk.overtimeDate || cleanDate).trim();
    const uniqueParticipants = blk.participants.filter((p) => {
      const slotKey = `${bDate}|${p.employeeId}|${p.startTime}|${p.endTime}`;
      if (seenEmpSlotKeys.has(slotKey)) return false;
      seenEmpSlotKeys.add(slotKey);
      return true;
    });
    if (uniqueParticipants.length > 0) {
      dedupedBlocks.push({
        ...blk,
        overtimeDate: bDate,
        selectedEmployeeIds: uniqueParticipants.map((p) => p.employeeId),
        participants: uniqueParticipants,
      });
    }
  }

  const sortedBlocks = sortOvertimeBlocksByStandardOrder(
    dedupedBlocks,
    cleanDate,
    employeeMap
  );

  const updatedForm = buildUpdatedOvertimeForm(
    { ...targetForm, items: [] },
    {
      ...input,
      department: departmentLabel,
      overtimeDate: cleanDate,
      blocks: sortedBlocks,
    }
  );
  const nowIso = updatedForm.updated_at || new Date().toISOString();

  // 3. Wipe ALL old `overtime_form_items` of this form on Supabase before inserting fresh Excel rows
  const hardDeleteRes = await client
    .from('overtime_form_items')
    .delete()
    .eq('form_id', targetForm.id);

  if (hardDeleteRes.error) {
    const softDeleteRes = await client
      .from('overtime_form_items')
      .update({ deleted_at: nowIso })
      .eq('form_id', targetForm.id)
      .is('deleted_at', null);

    if (softDeleteRes.error) {
      throw softDeleteRes.error;
    }
  }

  // 4. Update parent form header totals
  const updateFormRes = await client
    .from('overtime_forms')
    .update({
      department: updatedForm.department,
      overtime_date: updatedForm.overtime_date,
      total_blocks: updatedForm.total_blocks,
      total_employees: updatedForm.total_participants,
      total_hours: updatedForm.total_hours,
      status: updatedForm.status,
      updated_at: nowIso,
    })
    .eq('id', targetForm.id)
    .is('deleted_at', null);

  if (updateFormRes.error) {
    throw updateFormRes.error;
  }

  // 5. Insert fresh items from Excel
  if (updatedForm.items.length > 0) {
    const insertedItemsRes = await client
      .from('overtime_form_items')
      .insert(
        updatedForm.items.map((item) => ({
          form_id: targetForm.id,
          overtime_date: item.overtime_date,
          block_order: item.block_order,
          item_order: item.item_order,
          block_id: item.block_id || `block-${item.block_order}`,
          employee_id: UUID_REGEX.test(item.employee_id)
            ? item.employee_id
            : null,
          employee_code: item.employee_code,
          full_name: item.employee_name,
          reason_vi: item.reason_vi,
          reason_kr: item.reason_kr,
          start_time: item.start_time,
          end_time: item.end_time,
        }))
      )
      .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS);

    if (insertedItemsRes.error) {
      throw insertedItemsRes.error;
    }
  }

  // 6. Lock form (`is_locked = true`, `status = 'Đã chốt'`) for KPI Bộ phận sync
  const lockedForm = await lockOvertimeForm(targetForm.id);
  invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);
  return {
    form: lockedForm,
    replacedExisting,
  };
}

export const OVERTIME_EXCEL_BATCH_SIZE = 5;
export const OVERTIME_EXCEL_BATCH_MAX_RETRIES = 2;

export interface OvertimeExcelBatchProgress {
  completedForms: number;
  totalForms: number;
  batchIndex: number; // 1-indexed
  totalBatches: number;
  currentBatchCodes: string[];
  retryAttempt?: number;
  maxRetries?: number;
}

export interface BatchOvertimeFormEntryInput {
  overtimeDate: string;
  formCode?: string;
  department?: string;
  blocks: OvertimeBlockInput[];
}

export interface BatchReplaceOvertimeFormsInput {
  forms: BatchOvertimeFormEntryInput[];
  employees: Employee[];
  knownSubGroups?: string[];
  batchSize?: number;
  maxRetries?: number;
  onProgress?: (progress: OvertimeExcelBatchProgress) => void;
  onBatchComplete?: (savedForms: OvertimeFormWithItems[]) => void;
}

export interface BatchReplaceOvertimeFormsResult {
  savedForms: OvertimeFormWithItems[];
  createdCount: number;
  replacedCount: number;
  totalParticipants: number;
  totalHours: number;
}

export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const safeSize = Math.max(1, Math.floor(chunkSize || 1));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    chunks.push(items.slice(i, i + safeSize));
  }
  return chunks;
}

export function isRetryableBatchError(err: unknown): boolean {
  if (!err) return true;
  const record = err as {
    code?: string;
    status?: number;
    message?: string;
    isRlsError?: boolean;
  };
  if (record.isRlsError) return false;
  const code = String(record.code || '').toUpperCase();
  if (
    code === '42501' ||
    code === 'FORM_LOCKED' ||
    code === '22P02' ||
    code === '23502'
  ) {
    return false;
  }
  const msg = String(
    record.message || (err instanceof Error ? err.message : String(err))
  ).toLowerCase();
  if (msg.includes('row-level security') || msg.includes('permission denied')) {
    return false;
  }
  return true;
}

export async function executeBatchWithRetry<T>(
  task: (attempt: number) => Promise<T>,
  options?: {
    maxRetries?: number;
    baseDelayMs?: number;
    onRetry?: (retryAttempt: number, maxRetries: number, err: unknown) => void;
  }
): Promise<T> {
  const maxRetries = Math.max(
    0,
    options?.maxRetries ?? OVERTIME_EXCEL_BATCH_MAX_RETRIES
  );
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? 600);
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await task(attempt);
    } catch (err) {
      lastError = err;
      const canRetry = attempt < maxRetries && isRetryableBatchError(err);
      if (!canRetry) {
        throw err;
      }
      const nextRetryNumber = attempt + 1;
      options?.onRetry?.(nextRetryNumber, maxRetries, err);
      if (baseDelayMs > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, baseDelayMs * nextRetryNumber)
        );
      }
    }
  }

  throw lastError;
}

/**
 * High-throughput, idempotent batch importer for large Overtime Excel files (>800 rows / 30-40+ forms):
 * - Splits `TC-YYYYMMDD` forms into batches of max 5 forms (`batchSize = 5`).
 * - Each batch automatically retries up to 2 times on transient network/timeout errors.
 * - Within each batch:
 *   1. Batch-looks up existing `overtime_forms` by `form_code` / active `overtime_date`.
 *   2. Batch-deletes ALL old `overtime_form_items` for every existing `form_id` in the batch.
 *   3. Batch-upserts `overtime_forms` with `is_locked = true` and `status = 'Đã chốt'`.
 *   4. Bulk-inserts all fresh deduplicated `overtime_form_items` (chunked at 250 items/POST).
 */
export async function batchReplaceOvertimeFormsFromExcel(
  input: BatchReplaceOvertimeFormsInput
): Promise<BatchReplaceOvertimeFormsResult> {
  const allFormsInput = input.forms || [];
  if (allFormsInput.length === 0) {
    return {
      savedForms: [],
      createdCount: 0,
      replacedCount: 0,
      totalParticipants: 0,
      totalHours: 0,
    };
  }

  const client = getOvertimeSupabaseClient();
  const knownSubGroups = input.knownSubGroups || [];
  const employeeMap = new Map(input.employees.map((e) => [e.id, e]));
  const batchSize = Math.max(
    1,
    input.batchSize ?? OVERTIME_EXCEL_BATCH_SIZE
  );
  const maxRetries = Math.max(
    0,
    input.maxRetries ?? OVERTIME_EXCEL_BATCH_MAX_RETRIES
  );

  const batches = chunkArray(allFormsInput, batchSize);
  const totalForms = allFormsInput.length;
  const totalBatches = batches.length;

  const allSavedForms: OvertimeFormWithItems[] = [];
  let createdCount = 0;
  let replacedCount = 0;
  let completedForms = 0;

  for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
    const batch = batches[bIdx];
    const batchNumber = bIdx + 1;
    const batchCodes = batch.map((entry) =>
      generateOvertimeFormCode((entry.overtimeDate || '').trim())
    );

    input.onProgress?.({
      completedForms,
      totalForms,
      batchIndex: batchNumber,
      totalBatches,
      currentBatchCodes: batchCodes,
    });

    const batchOutcome = await executeBatchWithRetry(
      async () => {
        const nowIso = new Date().toISOString();
        const normalizedEntries = batch.map((entry) => {
          const cleanDate =
            (entry.overtimeDate || '').trim() || getLocalTodayIsoDate();
          const canonicalCode = generateOvertimeFormCode(cleanDate);
          const departmentLabel = resolveOvertimeMainDepartment(
            entry.department || DEFAULT_OVERTIME_DEPARTMENT,
            knownSubGroups
          );

          // Defensively deduplicate blocks by (date, employeeId, startTime, endTime)
          const seenSlotKeys = new Set<string>();
          const dedupedBlocks: OvertimeBlockInput[] = [];
          for (const blk of entry.blocks) {
            const bDate = (blk.overtimeDate || cleanDate).trim();
            const uniqueParticipants = blk.participants.filter((p) => {
              const slotKey = `${bDate}|${p.employeeId}|${p.startTime}|${p.endTime}`;
              if (seenSlotKeys.has(slotKey)) return false;
              seenSlotKeys.add(slotKey);
              return true;
            });
            if (uniqueParticipants.length > 0) {
              dedupedBlocks.push({
                ...blk,
                overtimeDate: bDate,
                selectedEmployeeIds: uniqueParticipants.map(
                  (p) => p.employeeId
                ),
                participants: uniqueParticipants,
              });
            }
          }

          const sortedBlocks = sortOvertimeBlocksByStandardOrder(
            dedupedBlocks,
            cleanDate,
            employeeMap
          );

          return {
            cleanDate,
            canonicalCode,
            departmentLabel,
            sortedBlocks,
          };
        });

        const codesToQuery = Array.from(
          new Set(normalizedEntries.map((e) => e.canonicalCode))
        );
        const datesToQuery = Array.from(
          new Set(normalizedEntries.map((e) => e.cleanDate))
        );

        // 1. Batch lookup existing forms on Supabase (by canonical TC-YYYYMMDD and active date)
        const [byCodeRes, byDateRes] = await Promise.all([
          client
            .from('overtime_forms')
            .select(OVERTIME_FORMS_LEGACY_COLUMNS)
            .in('form_code', codesToQuery),
          client
            .from('overtime_forms')
            .select(OVERTIME_FORMS_LEGACY_COLUMNS)
            .is('deleted_at', null)
            .in('overtime_date', datesToQuery),
        ]);

        if (byCodeRes.error) throw byCodeRes.error;
        if (byDateRes.error) throw byDateRes.error;

        const rowsByCode = new Map<string, SupabaseOvertimeFormRow>();
        for (const r of (byCodeRes.data || []) as SupabaseOvertimeFormRow[]) {
          const prev = rowsByCode.get(r.form_code);
          // Prefer active row over soft-deleted row
          if (!prev || (prev.deleted_at && !r.deleted_at)) {
            rowsByCode.set(r.form_code, r);
          }
        }

        const activeRowsByDate = new Map<string, SupabaseOvertimeFormRow[]>();
        for (const r of (byDateRes.data || []) as SupabaseOvertimeFormRow[]) {
          const dt = (r.overtime_date || '').trim();
          const list = activeRowsByDate.get(dt) ?? [];
          list.push(r);
          activeRowsByDate.set(dt, list);
        }

        const existingIdsToClear = new Set<string>();
        let batchReplaced = 0;
        let batchCreated = 0;

        const preparedForms = normalizedEntries.map((entry) => {
          const byCodeRow = rowsByCode.get(entry.canonicalCode);
          const activeDateRows = activeRowsByDate.get(entry.cleanDate) || [];
          const matchedRow =
            (byCodeRow && !byCodeRow.deleted_at ? byCodeRow : undefined) ||
            activeDateRows[0] ||
            byCodeRow;

          const isActiveExisting = Boolean(matchedRow && !matchedRow.deleted_at);
          if (isActiveExisting) {
            batchReplaced += 1;
          } else {
            batchCreated += 1;
          }

          if (matchedRow?.id) {
            existingIdsToClear.add(matchedRow.id);
          }

          const formId =
            matchedRow?.id ||
            (typeof crypto !== 'undefined' &&
            typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `ot-form-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

          const seedForm: OvertimeFormWithItems = {
            id: formId,
            form_code: entry.canonicalCode,
            department: entry.departmentLabel,
            overtime_date: entry.cleanDate,
            overtime_dates: [entry.cleanDate],
            total_blocks: 0,
            total_participants: 0,
            total_hours: 0,
            status: 'Đã chốt',
            is_locked: true,
            created_by: matchedRow?.created_by ?? null,
            created_at: matchedRow?.created_at || nowIso,
            updated_at: nowIso,
            deleted_at: null,
            items: [],
          };

          const built = buildUpdatedOvertimeForm(seedForm, {
            department: entry.departmentLabel,
            overtimeDate: entry.cleanDate,
            blocks: entry.sortedBlocks,
            employees: input.employees,
            knownSubGroups,
          });

          return {
            formId,
            canonicalCode: entry.canonicalCode,
            built,
            createdBy: matchedRow?.created_by ?? null,
          };
        });

        // 2. Batch wipe ALL old `overtime_form_items` for matched existing form IDs in this batch
        const idsToClearArr = Array.from(existingIdsToClear);
        if (idsToClearArr.length > 0) {
          const hardDelRes = await client
            .from('overtime_form_items')
            .delete()
            .in('form_id', idsToClearArr);

          if (hardDelRes.error) {
            const softDelRes = await client
              .from('overtime_form_items')
              .update({ deleted_at: nowIso })
              .in('form_id', idsToClearArr)
              .is('deleted_at', null);

            if (softDelRes.error) {
              throw softDelRes.error;
            }
          }
        }

        // 3. Batch upsert `overtime_forms` with `is_locked = true` & `status = 'Đã chốt'`
        const baseHeaderPayloads = preparedForms.map((pf) => ({
          id: pf.formId,
          form_code: pf.canonicalCode,
          department: pf.built.department,
          overtime_date: pf.built.overtime_date,
          total_blocks: pf.built.total_blocks,
          total_employees: pf.built.total_participants,
          total_hours: pf.built.total_hours,
          status: 'Đã chốt',
          created_by: pf.createdBy,
          deleted_at: null,
          updated_at: nowIso,
        }));

        let upsertRes = await client
          .from('overtime_forms')
          .upsert(
            baseHeaderPayloads.map((p) => ({ ...p, is_locked: true })),
            { onConflict: 'id' }
          )
          .select(OVERTIME_FORMS_SELECT_COLUMNS);

        if (upsertRes.error && isUndefinedColumnError(upsertRes.error)) {
          upsertRes = await client
            .from('overtime_forms')
            .upsert(baseHeaderPayloads, { onConflict: 'id' })
            .select(OVERTIME_FORMS_LEGACY_COLUMNS);
        }

        if (upsertRes.error) {
          const code = upsertRes.error.code;
          const isRls =
            code === '42501' ||
            upsertRes.error.message
              .toLowerCase()
              .includes('row-level security');
          if (isRls) {
            throw new OvertimeSupabaseActionError(
              'Supabase RLS đang chặn lưu/chốt hàng loạt trên bảng overtime_forms (lỗi 42501). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.',
              code,
              true
            );
          }
          throw upsertRes.error;
        }

        // 4. Bulk insert all fresh `overtime_form_items` for the batch (sub-chunked at 250 items/POST)
        const allItemPayloads = preparedForms.flatMap((pf) =>
          pf.built.items.map((item) => ({
            form_id: pf.formId,
            overtime_date: item.overtime_date,
            block_order: item.block_order,
            item_order: item.item_order,
            block_id: item.block_id || `block-${item.block_order}`,
            employee_id: UUID_REGEX.test(item.employee_id)
              ? item.employee_id
              : null,
            employee_code: item.employee_code,
            full_name: item.employee_name,
            reason_vi: item.reason_vi,
            reason_kr: item.reason_kr,
            start_time: item.start_time,
            end_time: item.end_time,
          }))
        );

        const insertedItemRows: SupabaseOvertimeFormItemRow[] = [];
        for (const itemChunk of chunkArray(allItemPayloads, 250)) {
          const insertItemsRes = await client
            .from('overtime_form_items')
            .insert(itemChunk)
            .select(OVERTIME_FORM_ITEMS_LEGACY_COLUMNS);

          if (insertItemsRes.error) {
            throw insertItemsRes.error;
          }
          if (insertItemsRes.data && insertItemsRes.data.length > 0) {
            insertedItemRows.push(
              ...(insertItemsRes.data as SupabaseOvertimeFormItemRow[])
            );
          }
        }

        // 5. Hydrate all saved forms directly from batch response (zero extra SELECTs)
        const itemsByFormId = new Map<string, OvertimeFormItemRecord[]>();
        for (const rawItem of insertedItemRows) {
          const mapped = mapSupabaseItemRow(rawItem);
          const list = itemsByFormId.get(mapped.form_id) ?? [];
          list.push(mapped);
          itemsByFormId.set(mapped.form_id, list);
        }

        const upsertedRowById = new Map<string, SupabaseOvertimeFormRow>(
          ((upsertRes.data || []) as SupabaseOvertimeFormRow[]).map((r) => [
            r.id,
            r,
          ])
        );

        const hydratedBatchForms: OvertimeFormWithItems[] = preparedForms.map(
          (pf) => {
            const dbRow = upsertedRowById.get(pf.formId);
            const dbItems = itemsByFormId.get(pf.formId) ?? pf.built.items;
            const hydrated = dbRow
              ? hydrateOvertimeFormRow(dbRow, dbItems)
              : { ...pf.built, items: dbItems };
            return {
              ...hydrated,
              is_locked: true,
              status: 'Đã chốt',
            };
          }
        );

        // Sync local cache cleanly
        for (const saved of hydratedBatchForms) {
          clearLocalUpdatedForm(saved.id);
        }
        const savedIdSet = new Set(hydratedBatchForms.map((f) => f.id));
        const existingLocal = readLocalForms(false).filter(
          (f) => !savedIdSet.has(f.id)
        );
        writeLocalForms([...hydratedBatchForms, ...existingLocal]);
        invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);

        return {
          forms: hydratedBatchForms,
          created: batchCreated,
          replaced: batchReplaced,
        };
      },
      {
        maxRetries,
        baseDelayMs: 650,
        onRetry: (retryAttempt, totalRetries) => {
          input.onProgress?.({
            completedForms,
            totalForms,
            batchIndex: batchNumber,
            totalBatches,
            currentBatchCodes: batchCodes,
            retryAttempt,
            maxRetries: totalRetries,
          });
        },
      }
    );

    allSavedForms.push(...batchOutcome.forms);
    createdCount += batchOutcome.created;
    replacedCount += batchOutcome.replaced;
    completedForms += batch.length;

    input.onBatchComplete?.(batchOutcome.forms);
    input.onProgress?.({
      completedForms,
      totalForms,
      batchIndex: batchNumber,
      totalBatches,
      currentBatchCodes: batchCodes,
    });
  }

  const totalParticipants = allSavedForms.reduce(
    (sum, f) => sum + (f.total_participants || f.items.length || 0),
    0
  );
  const totalHours = Number(
    allSavedForms.reduce((sum, f) => sum + (f.total_hours || 0), 0).toFixed(2)
  );

  return {
    savedForms: allSavedForms,
    createdCount,
    replacedCount,
    totalParticipants,
    totalHours,
  };
}

/**
 * Locks an overtime form ("Chốt phiếu"): sets `is_locked = true` and `status = 'Đã chốt'`
 * in Supabase (`overtime_forms`), gracefully falling back to `status = 'Đã chốt'` if `is_locked`
 * column has not yet been migrated.
 */
export async function lockOvertimeForm(
  formId: string
): Promise<OvertimeFormWithItems> {
  const cleanId = (formId || '').trim();
  if (!cleanId) {
    throw new OvertimeSupabaseActionError('Không xác định được phiếu cần chốt.');
  }

  const client = getOvertimeSupabaseClient();
  const nowIso = new Date().toISOString();

  let updateRes = await client
    .from('overtime_forms')
    .update({
      is_locked: true,
      status: 'Đã chốt',
      updated_at: nowIso,
    })
    .eq('id', cleanId)
    .is('deleted_at', null)
    .select(OVERTIME_FORMS_SELECT_COLUMNS)
    .maybeSingle();

  if (updateRes.error && isUndefinedColumnError(updateRes.error)) {
    updateRes = await client
      .from('overtime_forms')
      .update({
        status: 'Đã chốt',
        updated_at: nowIso,
      })
      .eq('id', cleanId)
      .is('deleted_at', null)
      .select(OVERTIME_FORMS_LEGACY_COLUMNS)
      .maybeSingle();
  }

  if (updateRes.error) {
    const code = updateRes.error.code;
    const isRls =
      code === '42501' ||
      updateRes.error.message.toLowerCase().includes('row-level security');
    throw new OvertimeSupabaseActionError(
      isRls
        ? 'Supabase RLS đang chặn thao tác chốt phiếu trên bảng overtime_forms (lỗi 42501). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.'
        : `Không thể chốt phiếu trên Supabase: ${updateRes.error.message}`,
      code,
      isRls
    );
  }

  if (!updateRes.data) {
    const stillExists = await client
      .from('overtime_forms')
      .select('id')
      .eq('id', cleanId)
      .is('deleted_at', null)
      .maybeSingle();
    if (stillExists.data) {
      throw new OvertimeSupabaseActionError(
        'Supabase không cho phép cập nhật trạng thái chốt phiếu (RLS policy). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.',
        '42501',
        true
      );
    }
    throw new OvertimeSupabaseActionError(
      'Phiếu tăng ca không còn tồn tại hoặc đã bị xóa.'
    );
  }

  const freshForm =
    (await fetchOvertimeFormById(cleanId)) ||
    hydrateOvertimeFormRow(updateRes.data as SupabaseOvertimeFormRow, []);
  const lockedForm: OvertimeFormWithItems = {
    ...freshForm,
    is_locked: true,
    status: 'Đã chốt',
  };

  clearLocalUpdatedForm(cleanId);
  const localForms = readLocalForms(false);
  const nextLocal = localForms.some((f) => f.id === cleanId)
    ? localForms.map((f) => (f.id === cleanId ? lockedForm : f))
    : [lockedForm, ...localForms];
  writeLocalForms(nextLocal);
  invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);

  return lockedForm;
}

/**
 * Emergency unlock for a locked overtime form ("Mở khóa khẩn cấp"):
 * clears `is_locked = false` and restores status to `'Đã lưu'` (when form has items)
 * or `'Mới tạo'` (when empty).
 */
export async function unlockOvertimeForm(
  form: OvertimeFormWithItems
): Promise<OvertimeFormWithItems> {
  const cleanId = (form?.id || '').trim();
  if (!cleanId) {
    throw new OvertimeSupabaseActionError('Không xác định được phiếu cần mở khóa.');
  }

  const client = getOvertimeSupabaseClient();
  const nowIso = new Date().toISOString();
  const freshBefore = await fetchOvertimeFormById(cleanId);
  const activeItems = freshBefore?.items ?? form.items ?? [];
  const restoredStatus = activeItems.length > 0 ? 'Đã lưu' : 'Mới tạo';

  let updateRes = await client
    .from('overtime_forms')
    .update({
      is_locked: false,
      status: restoredStatus,
      updated_at: nowIso,
    })
    .eq('id', cleanId)
    .is('deleted_at', null)
    .select(OVERTIME_FORMS_SELECT_COLUMNS)
    .maybeSingle();

  if (updateRes.error && isUndefinedColumnError(updateRes.error)) {
    updateRes = await client
      .from('overtime_forms')
      .update({
        status: restoredStatus,
        updated_at: nowIso,
      })
      .eq('id', cleanId)
      .is('deleted_at', null)
      .select(OVERTIME_FORMS_LEGACY_COLUMNS)
      .maybeSingle();
  }

  if (updateRes.error) {
    const code = updateRes.error.code;
    const isRls =
      code === '42501' ||
      updateRes.error.message.toLowerCase().includes('row-level security');
    throw new OvertimeSupabaseActionError(
      isRls
        ? 'Supabase RLS đang chặn mở khóa phiếu trên bảng overtime_forms (lỗi 42501). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.'
        : `Không thể mở khóa phiếu trên Supabase: ${updateRes.error.message}`,
      code,
      isRls
    );
  }

  if (!updateRes.data) {
    const stillExists = await client
      .from('overtime_forms')
      .select('id')
      .eq('id', cleanId)
      .is('deleted_at', null)
      .maybeSingle();
    if (stillExists.data) {
      throw new OvertimeSupabaseActionError(
        'Supabase không cho phép mở khóa phiếu (RLS policy). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.',
        '42501',
        true
      );
    }
    throw new OvertimeSupabaseActionError(
      'Phiếu tăng ca không còn tồn tại hoặc đã bị xóa.'
    );
  }

  const hydrated = hydrateOvertimeFormRow(
    {
      ...(updateRes.data as SupabaseOvertimeFormRow),
      is_locked: false,
      status: restoredStatus,
    },
    activeItems
  );

  clearLocalUpdatedForm(cleanId);
  const localForms = readLocalForms(false);
  const nextLocal = localForms.some((f) => f.id === cleanId)
    ? localForms.map((f) => (f.id === cleanId ? hydrated : f))
    : [hydrated, ...localForms];
  writeLocalForms(nextLocal);
  invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);

  return hydrated;
}

export interface SoftDeleteOvertimeResult {
  deletedIds: string[];
  deletedAt: string;
  itemsSchemaMissing: boolean;
}

/**
 * Soft-deletes one or multiple overtime forms by setting `deleted_at = new Date().toISOString()`
 * on BOTH `overtime_forms` and related `overtime_form_items` rows (never hard-deleting).
 * Rejects soft-deletion of locked ("Đã chốt") forms.
 * Throws `OvertimeSupabaseActionError` if Supabase RLS/permissions reject the update so
 * callers never hide unsaved deletions only in local state.
 */
export async function softDeleteOvertimeForms(
  formIds: string[]
): Promise<SoftDeleteOvertimeResult> {
  const cleanIds = Array.from(
    new Set((formIds || []).map((id) => (id || '').trim()).filter(Boolean))
  );
  const deletedAt = new Date().toISOString();

  if (cleanIds.length === 0) {
    return { deletedIds: [], deletedAt, itemsSchemaMissing: false };
  }

  const client = getOvertimeSupabaseClient();
  let itemsSchemaMissing = false;

  // 0. Chặn xóa phiếu đã chốt trên Supabase
  const lockCheckRes = await client
    .from('overtime_forms')
    .select('id,status,is_locked')
    .in('id', cleanIds)
    .is('deleted_at', null);

  if (!lockCheckRes.error && Array.isArray(lockCheckRes.data)) {
    const lockedTargets = (lockCheckRes.data as SupabaseOvertimeFormRow[]).filter(
      (row) => isOvertimeFormLocked(row)
    );
    if (lockedTargets.length > 0) {
      throw new OvertimeSupabaseActionError(
        'Phiếu tăng ca đã chốt nên không thể xóa. Vui lòng thực hiện mở khóa khẩn cấp trước nếu cần xóa.',
        'FORM_LOCKED'
      );
    }
  }

  // 1. Soft-delete child records in overtime_form_items first
  const itemsUpdateRes = await client
    .from('overtime_form_items')
    .update({ deleted_at: deletedAt })
    .in('form_id', cleanIds)
    .is('deleted_at', null);

  if (itemsUpdateRes.error) {
    if (isUndefinedColumnError(itemsUpdateRes.error)) {
      itemsSchemaMissing = true;
    } else {
      const code = itemsUpdateRes.error.code;
      const isRls =
        code === '42501' ||
        itemsUpdateRes.error.message.toLowerCase().includes('row-level security');
      throw new OvertimeSupabaseActionError(
        isRls
          ? 'Supabase RLS đang chặn cập nhật deleted_at trên bảng overtime_form_items. Vui lòng chạy mã SQL chuẩn hóa trên Supabase.'
          : `Không thể xóa mềm chi tiết phiếu trên Supabase: ${itemsUpdateRes.error.message}`,
        code,
        isRls
      );
    }
  }

  // 2. Soft-delete parent records in overtime_forms
  const formsUpdateRes = await client
    .from('overtime_forms')
    .update({ deleted_at: deletedAt, updated_at: deletedAt })
    .in('id', cleanIds)
    .is('deleted_at', null)
    .select('id, deleted_at');

  if (formsUpdateRes.error) {
    const code = formsUpdateRes.error.code;
    const isRls =
      code === '42501' ||
      formsUpdateRes.error.message.toLowerCase().includes('row-level security');
    throw new OvertimeSupabaseActionError(
      isRls
        ? 'Supabase RLS đang chặn cập nhật deleted_at trên bảng overtime_forms (lỗi 42501). Vui lòng chạy mã SQL chuẩn hóa quyền UPDATE/Realtime trên Supabase.'
        : `Không thể xóa mềm phiếu trên Supabase: ${formsUpdateRes.error.message}`,
      code,
      isRls
    );
  }

  const updatedRows = (formsUpdateRes.data || []) as Array<{
    id: string;
    deleted_at: string | null;
  }>;
  if (updatedRows.length === 0) {
    // Verify whether rows are still active in Supabase (meaning RLS silently blocked update)
    const remainingRes = await client
      .from('overtime_forms')
      .select('id')
      .in('id', cleanIds)
      .is('deleted_at', null);
    if (!remainingRes.error && (remainingRes.data || []).length > 0) {
      throw new OvertimeSupabaseActionError(
        'Supabase không cho phép cập nhật deleted_at trên overtime_forms (RLS policy). Vui lòng chạy mã SQL chuẩn hóa trên Supabase.',
        '42501',
        true
      );
    }
  }

  for (const id of cleanIds) {
    clearLocalUpdatedForm(id);
  }
  const cleanSet = new Set(cleanIds);
  const localForms = readLocalForms(false).filter((form) => !cleanSet.has(form.id));
  writeLocalForms(localForms);
  invalidateCache(OVERTIME_CACHE_KEYS.FORMS_PREFIX);

  return {
    deletedIds: cleanIds,
    deletedAt,
    itemsSchemaMissing,
  };
}

/**
 * Convenience wrapper to soft-delete a single overtime form (`overtime_forms` + `overtime_form_items`).
 */
export async function softDeleteOvertimeForm(
  formId: string
): Promise<SoftDeleteOvertimeResult> {
  return softDeleteOvertimeForms([formId]);
}

export interface OvertimeRealtimeChangeEvent {
  table: 'overtime_forms' | 'overtime_form_items';
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>;
}

/**
 * Subscribes to Supabase Realtime `postgres_changes` (INSERT, UPDATE, DELETE)
 * on both `overtime_forms` and `overtime_form_items` so all connected users/tabs
 * automatically sync whenever a form is created, updated, or soft-deleted.
 */
export function subscribeToOvertimeRealtime(
  onChange: (event: OvertimeRealtimeChangeEvent) => void,
  onStatusChange?: (status: string) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const client = getOvertimeSupabaseClient();
  const channelName = `overtime-realtime-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'overtime_forms' },
      (payload) => onChange({ table: 'overtime_forms', eventType: 'INSERT', payload })
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'overtime_forms' },
      (payload) => onChange({ table: 'overtime_forms', eventType: 'UPDATE', payload })
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'overtime_forms' },
      (payload) => onChange({ table: 'overtime_forms', eventType: 'DELETE', payload })
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'overtime_form_items' },
      (payload) =>
        onChange({ table: 'overtime_form_items', eventType: 'INSERT', payload })
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'overtime_form_items' },
      (payload) =>
        onChange({ table: 'overtime_form_items', eventType: 'UPDATE', payload })
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'overtime_form_items' },
      (payload) =>
        onChange({ table: 'overtime_form_items', eventType: 'DELETE', payload })
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    void client.removeChannel(channel);
  };
}

export interface OvertimeLeaveCheckEntry extends LeaveRecord {
  employeeCode?: string;
  deletedAt?: string | null;
  isDeleted?: boolean;
}

function normalizeIsoDateOnly(value?: string | null): string {
  const clean = (value || '').trim();
  if (!clean) return '';
  const match = clean.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : clean.slice(0, 10);
}

const OVERTIME_LEAVE_TYPE_LABELS: Record<LeaveRecordType, string> = {
  annual_leave: 'Nghỉ Phép năm',
  unpaid_leave: 'Nghỉ Không lương',
  regime_leave: 'Nghỉ Chế độ',
  late_early: 'Đi muộn / Về sớm',
};

/**
 * Pure helper: returns a concise Vietnamese label for a leave record type.
 */
export function getLeaveTypeShortLabel(
  record: Pick<OvertimeLeaveCheckEntry, 'type' | 'regimeSubtype'>
): string {
  const baseLabel = OVERTIME_LEAVE_TYPE_LABELS[record.type] || 'Đang nghỉ';
  if (record.type === 'regime_leave' && record.regimeSubtype) {
    return `${baseLabel} (${record.regimeSubtype})`;
  }
  return baseLabel;
}

/**
 * Pure helper: returns true when an active (non-deleted), non-late/early leave record
 * covers `workDate` (`startDate <= workDate <= endDate`, using `startDate` when `endDate` is missing).
 */
export function isLeaveRecordCoveringDate(
  record: Pick<
    OvertimeLeaveCheckEntry,
    'type' | 'startDate' | 'endDate' | 'deletedAt' | 'isDeleted'
  >,
  workDate: string
): boolean {
  const targetDate = normalizeIsoDateOnly(workDate);
  if (!targetDate || !record) return false;
  if (record.deletedAt || record.isDeleted) return false;
  if (record.type === 'late_early') return false;

  const startDate = normalizeIsoDateOnly(record.startDate);
  if (!startDate) return false;
  const rawEndDate = normalizeIsoDateOnly(record.endDate);
  const endDate = rawEndDate && rawEndDate >= startDate ? rawEndDate : startDate;

  return targetDate >= startDate && targetDate <= endDate;
}

/**
 * Pure helper: builds a map of `employee.id -> OvertimeLeaveCheckEntry` for all employees
 * who have an active leave record covering `workDate`.
 * Matches employees by either `employee_id` or normalized `employee_code`.
 */
export function buildOnLeaveEmployeeMapForDate(
  workDate: string,
  leaveRecords: OvertimeLeaveCheckEntry[],
  employees: Employee[]
): Map<string, OvertimeLeaveCheckEntry> {
  const result = new Map<string, OvertimeLeaveCheckEntry>();
  const targetDate = normalizeIsoDateOnly(workDate);
  if (!targetDate || !Array.isArray(leaveRecords) || !Array.isArray(employees)) {
    return result;
  }

  const empById = new Map<string, Employee>();
  const employeesByCode = new Map<string, Employee[]>();
  for (const emp of employees) {
    if (!emp?.id) continue;
    empById.set(emp.id, emp);
    const codeKey = (emp.employeeCode || '').trim().toUpperCase();
    if (codeKey) {
      const list = employeesByCode.get(codeKey) || [];
      list.push(emp);
      employeesByCode.set(codeKey, list);
    }
  }

  for (const rec of leaveRecords) {
    if (!isLeaveRecordCoveringDate(rec, targetDate)) continue;

    const matchedIds = new Set<string>();
    const recEmpId = (rec.employeeId || '').trim();
    if (recEmpId && empById.has(recEmpId)) {
      matchedIds.add(recEmpId);
      const matchedCode = (empById.get(recEmpId)?.employeeCode || '')
        .trim()
        .toUpperCase();
      if (matchedCode && employeesByCode.has(matchedCode)) {
        for (const sameCodeEmp of employeesByCode.get(matchedCode)!) {
          matchedIds.add(sameCodeEmp.id);
        }
      }
    }

    const recCode = (rec.employeeCode || '').trim().toUpperCase();
    if (recCode && employeesByCode.has(recCode)) {
      for (const sameCodeEmp of employeesByCode.get(recCode)!) {
        matchedIds.add(sameCodeEmp.id);
      }
    }

    for (const empId of matchedIds) {
      if (!result.has(empId)) {
        result.set(empId, rec);
      }
    }
  }

  return result;
}

interface SupabaseLeaveLogQueryRow extends SupabaseLeaveLogRow {
  employee_code?: string | null;
  deleted_at?: string | null;
  is_deleted?: boolean | null;
}

export function getCachedOvertimeLeaveCheckRecords(): OvertimeLeaveCheckEntry[] | null {
  return getCache<OvertimeLeaveCheckEntry[]>(OVERTIME_CACHE_KEYS.LEAVE_CHECK);
}

/**
 * Fetches all active (`deleted_at is null` and `is_deleted !== true`) leave records
 * directly from Supabase `leave_logs` for cross-checking against overtime scheduling.
 * Excludes heavy proof_image_url payloads and gracefully falls back when optional columns are absent.
 */
export async function fetchActiveLeaveRecordsForOvertimeCheck(
  employees: Employee[] = []
): Promise<{
  records: OvertimeLeaveCheckEntry[];
  source: 'supabase' | 'error';
}> {
  return dedupeCacheFetch(OVERTIME_CACHE_KEYS.LEAVE_CHECK, async () => {
    const startGen = getCacheGeneration(OVERTIME_CACHE_KEYS.LEAVE_CHECK);
    const client = getOvertimeSupabaseClient();
    const empMap = new Map<string, Employee>(
      (employees || []).map((e) => [e.id, e])
    );

    try {
      let queryRes = await client
        .from('leave_logs')
        .select(OVERTIME_LEAVE_CHECK_SELECT_COLUMNS);

      if (queryRes.error) {
        queryRes = await client
          .from('leave_logs')
          .select(OVERTIME_LEAVE_CHECK_LEGACY_COLUMNS);
      }

      if (queryRes.error) {
        throw queryRes.error;
      }

      const rawRows = (queryRes.data || []) as SupabaseLeaveLogQueryRow[];
      const activeRows = rawRows.filter(
        (row) => !row.deleted_at && row.is_deleted !== true
      );

      const records: OvertimeLeaveCheckEntry[] = activeRows.map((row) => {
        const mapped = mapSupabaseRowToLeaveRecord(row, empMap);
        const emp = empMap.get(mapped.employeeId);
        return {
          ...mapped,
          employeeCode: row.employee_code || emp?.employeeCode || undefined,
          deletedAt: row.deleted_at ?? null,
          isDeleted: Boolean(row.is_deleted),
        };
      });

      if (getCacheGeneration(OVERTIME_CACHE_KEYS.LEAVE_CHECK) === startGen) {
        setCache(OVERTIME_CACHE_KEYS.LEAVE_CHECK, records, false);
      }

      return { records, source: 'supabase' };
    } catch {
      return { records: [], source: 'error' };
    }
  });
}

/**
 * Subscribes to Supabase Realtime changes on `leave_logs` so overtime editors
 * immediately reflect newly created or deleted leave requests.
 */
export function subscribeToLeaveLogsRealtime(onChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const client = getOvertimeSupabaseClient();
  const channelName = `overtime-leave-logs-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'leave_logs' },
      () => onChange()
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

