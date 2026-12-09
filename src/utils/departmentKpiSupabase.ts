import {
  dedupeCacheFetch,
  getCache,
  getCacheGeneration,
  invalidateCache,
  setCache,
} from '../services/appCache';
import { getOvertimeSupabaseClient, overtimeSupabase } from './overtimeFormsService';
import {
  DEFAULT_DEPARTMENT_KPI_ITEMS,
  DEFAULT_WORK_HOURS_THRESHOLDS,
  DepartmentKpiItem,
  DepartmentKpiRecord,
  GroupThresholdsMap,
  KpiAutoSource,
  KpiOperator,
  KpiPeriodMode,
  WorkHoursThresholds,
} from './departmentKpiLogic';

const KPI_ITEMS_STORAGE_KEY = 'hr_pro_department_kpi_items_v1';
const KPI_RECORDS_STORAGE_KEY = 'hr_pro_department_kpi_records_v1';
const KPI_THRESHOLDS_STORAGE_KEY = 'hr_pro_kpi_work_thresholds_v1';
const KPI_GROUP_THRESHOLDS_STORAGE_KEY = 'hr_pro_kpi_group_thresholds_v1';
const DEPARTMENT_OVERALL_GROUP_KEY = '__DEPARTMENT_OVERALL__';

export const DEPT_KPI_CACHE_KEYS = {
  PREFIX: 'hr:dept_kpi:',
  THRESHOLDS: 'hr:dept_kpi:thresholds',
  ITEMS: 'hr:dept_kpi:items',
  RECORDS_PREFIX: 'hr:dept_kpi:records:',
} as const;

export const DEPT_KPI_THRESHOLDS_SELECT_COLUMNS =
  'group_name,admin_min_pct,ot150_max_pct,ot200_max_pct,updated_at';
export const DEPT_KPI_ITEMS_SELECT_COLUMNS =
  'id,category_code,category_name,item_order,title_vi,title_kr,plan_vi,plan_kr,unit,weight,operator,auto_source,target_value,is_active,created_at';
export const DEPT_KPI_RECORDS_SELECT_COLUMNS =
  'id,kpi_item_id,period_type,year,period_value,actual_value,note,updated_at';

export interface DepartmentGroupThresholdsCacheEntry {
  overallThresholds: WorkHoursThresholds;
  groupThresholds: GroupThresholdsMap;
}

export function getDepartmentKpiRecordsCacheKey(
  year?: number,
  options?: { periodType?: KpiPeriodMode; periodValue?: number }
): string {
  const yearPart = typeof year === 'number' ? String(year) : 'ALL';
  if (options?.periodType && typeof options.periodValue === 'number') {
    return `${DEPT_KPI_CACHE_KEYS.RECORDS_PREFIX}${yearPart}:${options.periodType}:${options.periodValue}`;
  }
  if (options?.periodType) {
    return `${DEPT_KPI_CACHE_KEYS.RECORDS_PREFIX}${yearPart}:${options.periodType}`;
  }
  return `${DEPT_KPI_CACHE_KEYS.RECORDS_PREFIX}${yearPart}`;
}

export function getCachedDepartmentGroupThresholds(): DepartmentGroupThresholdsCacheEntry | null {
  return getCache<DepartmentGroupThresholdsCacheEntry>(
    DEPT_KPI_CACHE_KEYS.THRESHOLDS
  );
}

export function getCachedDepartmentKpiItems(): DepartmentKpiItem[] | null {
  return getCache<DepartmentKpiItem[]>(DEPT_KPI_CACHE_KEYS.ITEMS);
}

export function getCachedDepartmentKpiRecords(
  year?: number,
  options?: { periodType?: KpiPeriodMode; periodValue?: number }
): DepartmentKpiRecord[] | null {
  const exact = getCache<DepartmentKpiRecord[]>(
    getDepartmentKpiRecordsCacheKey(year, options)
  );
  if (exact) return exact;
  if (options?.periodType) {
    const yearAll = getCache<DepartmentKpiRecord[]>(
      getDepartmentKpiRecordsCacheKey(year)
    );
    if (yearAll) {
      return yearAll.filter(
        (r) =>
          r.period_type === options.periodType &&
          (options.periodValue === undefined ||
            r.period_value === options.periodValue)
      );
    }
  }
  return null;
}

interface SupabaseGroupKpiThresholdRow {
  group_name: string;
  admin_min_pct?: number | null;
  ot150_max_pct?: number | null;
  ot200_max_pct?: number | null;
  updated_at?: string | null;
}

interface SupabaseKpiItemRow {
  id: string;
  category_code?: string | null;
  category_name?: string | null;
  item_order?: number | null;
  title_vi?: string | null;
  title_kr?: string | null;
  plan_vi?: string | null;
  plan_kr?: string | null;
  unit?: string | null;
  weight?: number | null;
  operator?: string | null;
  auto_source?: string | null;
  target_value?: number | null;
  is_active?: boolean | null;
  created_at?: string | null;
}

interface SupabaseKpiRecordRow {
  id: string;
  kpi_item_id: string;
  period_type?: string | null;
  year?: number | null;
  period_value?: number | null;
  actual_value?: number | null;
  note?: string | null;
  updated_at?: string | null;
}

function normalizeOperator(raw?: string | null): KpiOperator {
  return (raw || '').trim() === '<=' ? '<=' : '>=';
}

function normalizeAutoSource(raw?: string | null): KpiAutoSource {
  const val = (raw || '').trim().toUpperCase();
  if (
    val === 'WORK_HOURS_100_PCT' ||
    val === 'WORK_HOURS_150_PCT' ||
    val === 'WORK_HOURS_200_PCT' ||
    val === 'WORK_HOURS_COMPLIANCE'
  ) {
    return val;
  }
  return 'MANUAL';
}

function normalizePeriodType(raw?: string | null): KpiPeriodMode {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'week' || val === 'month' || val === 'year') return val;
  return 'month';
}

export function mapSupabaseRowToKpiItem(row: SupabaseKpiItemRow): DepartmentKpiItem {
  return {
    id: row.id,
    category_code: (row.category_code || 'DEPT_COST').trim() || 'DEPT_COST',
    category_name: (row.category_name || 'Chi phí bộ phận').trim() || 'Chi phí bộ phận',
    item_order: Number(row.item_order ?? 1),
    title_vi: (row.title_vi || '').trim(),
    title_kr: (row.title_kr || '').trim(),
    plan_vi: (row.plan_vi || '').trim(),
    plan_kr: (row.plan_kr || '').trim(),
    unit: (row.unit || '%').trim() || '%',
    weight: Number(row.weight ?? 0),
    operator: normalizeOperator(row.operator),
    auto_source: normalizeAutoSource(row.auto_source),
    target_value: Number(row.target_value ?? 0),
    is_active: row.is_active !== false,
    created_at: row.created_at || undefined,
  };
}

export function mapSupabaseRowToKpiRecord(
  row: SupabaseKpiRecordRow
): DepartmentKpiRecord {
  return {
    id: row.id,
    kpi_item_id: row.kpi_item_id,
    period_type: normalizePeriodType(row.period_type),
    year: Number(row.year ?? 2026),
    period_value: Number(row.period_value ?? 1),
    actual_value:
      row.actual_value !== null && row.actual_value !== undefined
        ? Number(row.actual_value)
        : null,
    note: row.note ?? '',
    updated_at: row.updated_at || null,
  };
}

function readLocalItems(): DepartmentKpiItem[] {
  if (typeof window === 'undefined') return [...DEFAULT_DEPARTMENT_KPI_ITEMS];
  try {
    const raw = localStorage.getItem(KPI_ITEMS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_DEPARTMENT_KPI_ITEMS];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as DepartmentKpiItem[])
      : [...DEFAULT_DEPARTMENT_KPI_ITEMS];
  } catch {
    return [...DEFAULT_DEPARTMENT_KPI_ITEMS];
  }
}

function writeLocalItems(items: DepartmentKpiItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KPI_ITEMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalRecords(): DepartmentKpiRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KPI_RECORDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DepartmentKpiRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalRecords(records: DepartmentKpiRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KPI_RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWorkHoursThresholds(): WorkHoursThresholds {
  if (typeof window === 'undefined') return { ...DEFAULT_WORK_HOURS_THRESHOLDS };
  try {
    const raw = localStorage.getItem(KPI_THRESHOLDS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WORK_HOURS_THRESHOLDS };
    const parsed = JSON.parse(raw) as Partial<WorkHoursThresholds>;
    return {
      adminMinPct:
        typeof parsed.adminMinPct === 'number' && Number.isFinite(parsed.adminMinPct)
          ? parsed.adminMinPct
          : DEFAULT_WORK_HOURS_THRESHOLDS.adminMinPct,
      ot150MaxPct:
        typeof parsed.ot150MaxPct === 'number' && Number.isFinite(parsed.ot150MaxPct)
          ? parsed.ot150MaxPct
          : DEFAULT_WORK_HOURS_THRESHOLDS.ot150MaxPct,
      ot200MaxPct:
        typeof parsed.ot200MaxPct === 'number' && Number.isFinite(parsed.ot200MaxPct)
          ? parsed.ot200MaxPct
          : DEFAULT_WORK_HOURS_THRESHOLDS.ot200MaxPct,
    };
  } catch {
    return { ...DEFAULT_WORK_HOURS_THRESHOLDS };
  }
}

export function saveWorkHoursThresholds(thresholds: WorkHoursThresholds): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KPI_THRESHOLDS_STORAGE_KEY, JSON.stringify(thresholds));
  } catch {
    // Ignore storage errors
  }
}

function sanitizeThresholds(
  raw?: Partial<WorkHoursThresholds> | null,
  fallback: WorkHoursThresholds = DEFAULT_WORK_HOURS_THRESHOLDS
): WorkHoursThresholds {
  const toNum = (v: unknown, fb: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fb;
  };
  return {
    adminMinPct: toNum(raw?.adminMinPct, fallback.adminMinPct),
    ot150MaxPct: toNum(raw?.ot150MaxPct, fallback.ot150MaxPct),
    ot200MaxPct: toNum(raw?.ot200MaxPct, fallback.ot200MaxPct),
  };
}

export function loadLocalGroupThresholds(): GroupThresholdsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(KPI_GROUP_THRESHOLDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<WorkHoursThresholds>>;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: GroupThresholdsMap = {};
    for (const [groupName, val] of Object.entries(parsed)) {
      if (!groupName || groupName === DEPARTMENT_OVERALL_GROUP_KEY) continue;
      result[groupName] = sanitizeThresholds(val);
    }
    return result;
  } catch {
    return {};
  }
}

export function saveLocalGroupThresholds(groupThresholds: GroupThresholdsMap): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      KPI_GROUP_THRESHOLDS_STORAGE_KEY,
      JSON.stringify(groupThresholds)
    );
  } catch {
    // Ignore storage errors
  }
}

export async function fetchDepartmentGroupThresholds(): Promise<{
  overallThresholds: WorkHoursThresholds;
  groupThresholds: GroupThresholdsMap;
  source: 'supabase' | 'local';
}> {
  return dedupeCacheFetch(DEPT_KPI_CACHE_KEYS.THRESHOLDS, async () => {
    const startGen = getCacheGeneration(DEPT_KPI_CACHE_KEYS.THRESHOLDS);
    const localOverall = loadWorkHoursThresholds();
    const localGroups = loadLocalGroupThresholds();

    try {
      const rows = await overtimeSupabase.request<SupabaseGroupKpiThresholdRow[]>(
        `department_group_kpi_thresholds?select=${DEPT_KPI_THRESHOLDS_SELECT_COLUMNS}`
      );
      if (!Array.isArray(rows)) {
        return {
          overallThresholds: localOverall,
          groupThresholds: localGroups,
          source: 'local',
        };
      }

      let overallThresholds = { ...DEFAULT_WORK_HOURS_THRESHOLDS };
      const groupThresholds: GroupThresholdsMap = {};

      for (const row of rows) {
        const name = (row?.group_name || '').trim();
        if (!name) continue;
        const mapped: WorkHoursThresholds = sanitizeThresholds({
          adminMinPct: row.admin_min_pct ?? undefined,
          ot150MaxPct: row.ot150_max_pct ?? undefined,
          ot200MaxPct: row.ot200_max_pct ?? undefined,
        });
        if (name === DEPARTMENT_OVERALL_GROUP_KEY) {
          overallThresholds = mapped;
        } else {
          groupThresholds[name] = mapped;
        }
      }

      saveWorkHoursThresholds(overallThresholds);
      saveLocalGroupThresholds(groupThresholds);
      if (getCacheGeneration(DEPT_KPI_CACHE_KEYS.THRESHOLDS) === startGen) {
        setCache(
          DEPT_KPI_CACHE_KEYS.THRESHOLDS,
          { overallThresholds, groupThresholds },
          true
        );
      }

      return {
        overallThresholds,
        groupThresholds,
        source: 'supabase',
      };
    } catch {
      if (getCacheGeneration(DEPT_KPI_CACHE_KEYS.THRESHOLDS) === startGen) {
        setCache(
          DEPT_KPI_CACHE_KEYS.THRESHOLDS,
          { overallThresholds: localOverall, groupThresholds: localGroups },
          true
        );
      }
      return {
        overallThresholds: localOverall,
        groupThresholds: localGroups,
        source: 'local',
      };
    }
  });
}

export async function saveDepartmentAndGroupThresholds(params: {
  overallThresholds: WorkHoursThresholds;
  groupThresholds: GroupThresholdsMap;
}): Promise<{
  overallThresholds: WorkHoursThresholds;
  groupThresholds: GroupThresholdsMap;
  source: 'supabase' | 'local';
}> {
  const cleanOverall = sanitizeThresholds(params.overallThresholds);
  const cleanGroups: GroupThresholdsMap = {};
  for (const [groupName, val] of Object.entries(params.groupThresholds || {})) {
    const cleanName = groupName.trim();
    if (!cleanName || cleanName === DEPARTMENT_OVERALL_GROUP_KEY) continue;
    cleanGroups[cleanName] = sanitizeThresholds(val, cleanOverall);
  }

  saveWorkHoursThresholds(cleanOverall);
  saveLocalGroupThresholds(cleanGroups);

  const nowIso = new Date().toISOString();
  const groupRows = Object.entries(cleanGroups).map(([groupName, t]) => ({
    group_name: groupName,
    admin_min_pct: t.adminMinPct,
    ot150_max_pct: t.ot150MaxPct,
    ot200_max_pct: t.ot200MaxPct,
    updated_at: nowIso,
  }));

  try {
    if (groupRows.length > 0) {
      await overtimeSupabase.request<SupabaseGroupKpiThresholdRow[]>(
        `department_group_kpi_thresholds?on_conflict=group_name&select=${DEPT_KPI_THRESHOLDS_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify(groupRows),
        }
      );
    }

    // Best-effort sync of overall department threshold row as well
    try {
      await overtimeSupabase.request<SupabaseGroupKpiThresholdRow[]>(
        `department_group_kpi_thresholds?on_conflict=group_name&select=${DEPT_KPI_THRESHOLDS_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify([
            {
              group_name: DEPARTMENT_OVERALL_GROUP_KEY,
              admin_min_pct: cleanOverall.adminMinPct,
              ot150_max_pct: cleanOverall.ot150MaxPct,
              ot200_max_pct: cleanOverall.ot200MaxPct,
              updated_at: nowIso,
            },
          ]),
        }
      );
    } catch {
      // If DB enforces a constraint limiting group_name to technical groups, keep local overall cache
    }

    setCache(
      DEPT_KPI_CACHE_KEYS.THRESHOLDS,
      { overallThresholds: cleanOverall, groupThresholds: cleanGroups },
      true
    );

    return {
      overallThresholds: cleanOverall,
      groupThresholds: cleanGroups,
      source: 'supabase',
    };
  } catch {
    setCache(
      DEPT_KPI_CACHE_KEYS.THRESHOLDS,
      { overallThresholds: cleanOverall, groupThresholds: cleanGroups },
      true
    );
    return {
      overallThresholds: cleanOverall,
      groupThresholds: cleanGroups,
      source: 'local',
    };
  }
}

export async function deleteDepartmentGroupThreshold(
  groupName: string
): Promise<void> {
  const cleanName = (groupName || '').trim();
  if (!cleanName || cleanName === DEPARTMENT_OVERALL_GROUP_KEY) return;

  const localGroups = loadLocalGroupThresholds();
  const nextLocal: GroupThresholdsMap = {};
  const targetKey = cleanName.toLowerCase();
  for (const [key, val] of Object.entries(localGroups)) {
    if (key.trim().toLowerCase() !== targetKey) {
      nextLocal[key] = val;
    }
  }
  saveLocalGroupThresholds(nextLocal);
  invalidateCache(DEPT_KPI_CACHE_KEYS.THRESHOLDS);

  try {
    await overtimeSupabase.request(
      `department_group_kpi_thresholds?group_name=eq.${encodeURIComponent(cleanName)}`,
      { method: 'DELETE' }
    );
  } catch {
    // Ignore if table or row does not exist
  }
}

export async function renameDepartmentGroupThreshold(
  oldGroupName: string,
  newGroupName: string
): Promise<void> {
  const oldClean = (oldGroupName || '').trim();
  const newClean = (newGroupName || '').trim();
  if (
    !oldClean ||
    !newClean ||
    oldClean.toLowerCase() === newClean.toLowerCase()
  ) {
    return;
  }

  const localGroups = loadLocalGroupThresholds();
  const existingLocal = Object.entries(localGroups).find(
    ([key]) => key.trim().toLowerCase() === oldClean.toLowerCase()
  )?.[1];
  if (existingLocal) {
    const nextLocal: GroupThresholdsMap = {};
    for (const [key, val] of Object.entries(localGroups)) {
      if (key.trim().toLowerCase() !== oldClean.toLowerCase()) {
        nextLocal[key] = val;
      }
    }
    nextLocal[newClean] = existingLocal;
    saveLocalGroupThresholds(nextLocal);
  }

  invalidateCache(DEPT_KPI_CACHE_KEYS.THRESHOLDS);

  try {
    const existingRows = await overtimeSupabase.request<SupabaseGroupKpiThresholdRow[]>(
      `department_group_kpi_thresholds?group_name=eq.${encodeURIComponent(oldClean)}&select=${DEPT_KPI_THRESHOLDS_SELECT_COLUMNS}&limit=1`
    );
    const oldRow = Array.isArray(existingRows) ? existingRows[0] : null;
    if (oldRow) {
      await overtimeSupabase.request<SupabaseGroupKpiThresholdRow[]>(
        `department_group_kpi_thresholds?on_conflict=group_name&select=${DEPT_KPI_THRESHOLDS_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify([
            {
              group_name: newClean,
              admin_min_pct: oldRow.admin_min_pct ?? DEFAULT_WORK_HOURS_THRESHOLDS.adminMinPct,
              ot150_max_pct: oldRow.ot150_max_pct ?? DEFAULT_WORK_HOURS_THRESHOLDS.ot150MaxPct,
              ot200_max_pct: oldRow.ot200_max_pct ?? DEFAULT_WORK_HOURS_THRESHOLDS.ot200MaxPct,
              updated_at: new Date().toISOString(),
            },
          ]),
        }
      );
      await overtimeSupabase.request(
        `department_group_kpi_thresholds?group_name=eq.${encodeURIComponent(oldClean)}`,
        { method: 'DELETE' }
      );
    }
  } catch {
    // Ignore network or missing row errors
  }
}

export async function fetchDepartmentKpiItems(): Promise<{
  items: DepartmentKpiItem[];
  source: 'supabase' | 'local';
}> {
  return dedupeCacheFetch(DEPT_KPI_CACHE_KEYS.ITEMS, async () => {
    const startGen = getCacheGeneration(DEPT_KPI_CACHE_KEYS.ITEMS);
    try {
      const rows = await overtimeSupabase.request<SupabaseKpiItemRow[]>(
        `department_kpi_items?select=${DEPT_KPI_ITEMS_SELECT_COLUMNS}&order=item_order.asc,created_at.asc`
      );
      if (Array.isArray(rows) && rows.length > 0) {
        const mapped = rows.map(mapSupabaseRowToKpiItem);
        writeLocalItems(mapped);
        if (getCacheGeneration(DEPT_KPI_CACHE_KEYS.ITEMS) === startGen) {
          setCache(DEPT_KPI_CACHE_KEYS.ITEMS, mapped, true);
        }
        return { items: mapped, source: 'supabase' };
      }

      // Seed defaults if table exists but empty
      const seededPayload = DEFAULT_DEPARTMENT_KPI_ITEMS.map((item) => ({
        id: item.id,
        category_code: item.category_code,
        category_name: item.category_name,
        item_order: item.item_order,
        title_vi: item.title_vi,
        title_kr: item.title_kr,
        plan_vi: item.plan_vi,
        plan_kr: item.plan_kr,
        unit: item.unit,
        weight: item.weight,
        operator: item.operator,
        auto_source: item.auto_source,
        target_value: item.target_value,
        is_active: item.is_active,
      }));
      const inserted = await overtimeSupabase.request<SupabaseKpiItemRow[]>(
        `department_kpi_items?select=${DEPT_KPI_ITEMS_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(seededPayload),
        }
      );
      const mapped = (
        Array.isArray(inserted) && inserted.length > 0
          ? inserted.map(mapSupabaseRowToKpiItem)
          : [...DEFAULT_DEPARTMENT_KPI_ITEMS]
      ).sort((a, b) => a.item_order - b.item_order);
      writeLocalItems(mapped);
      if (getCacheGeneration(DEPT_KPI_CACHE_KEYS.ITEMS) === startGen) {
        setCache(DEPT_KPI_CACHE_KEYS.ITEMS, mapped, true);
      }
      return { items: mapped, source: 'supabase' };
    } catch {
      const local = readLocalItems();
      if (getCacheGeneration(DEPT_KPI_CACHE_KEYS.ITEMS) === startGen) {
        setCache(DEPT_KPI_CACHE_KEYS.ITEMS, local, true);
      }
      return { items: local, source: 'local' };
    }
  });
}

export interface CreateDepartmentKpiItemInput {
  category_code: string;
  category_name: string;
  item_order: number;
  title_vi: string;
  title_kr: string;
  plan_vi: string;
  plan_kr: string;
  unit: string;
  weight: number;
  operator: KpiOperator;
  auto_source: KpiAutoSource;
  target_value: number;
}

export async function createDepartmentKpiItem(
  input: CreateDepartmentKpiItemInput,
  existingItems: DepartmentKpiItem[]
): Promise<{
  items: DepartmentKpiItem[];
  created: DepartmentKpiItem;
  source: 'supabase' | 'local';
}> {
  const newId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `kpi-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const payload = {
    id: newId,
    category_code: input.category_code.trim().toUpperCase(),
    category_name: input.category_name.trim(),
    item_order: Number(input.item_order) || existingItems.length + 1,
    title_vi: input.title_vi.trim(),
    title_kr: input.title_kr.trim(),
    plan_vi: input.plan_vi.trim(),
    plan_kr: input.plan_kr.trim(),
    unit: (input.unit || '%').trim() || '%',
    weight: Number(input.weight) || 0,
    operator: input.operator,
    auto_source: input.auto_source,
    target_value: Number(input.target_value) || 0,
    is_active: true,
  };

  try {
    const inserted = await overtimeSupabase.request<SupabaseKpiItemRow[]>(
      `department_kpi_items?select=${DEPT_KPI_ITEMS_SELECT_COLUMNS}`,
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload),
      }
    );
    const created =
      Array.isArray(inserted) && inserted[0]
        ? mapSupabaseRowToKpiItem(inserted[0])
        : mapSupabaseRowToKpiItem(payload);
    invalidateCache(DEPT_KPI_CACHE_KEYS.ITEMS);
    const fresh = await fetchDepartmentKpiItems();
    return { items: fresh.items, created, source: fresh.source };
  } catch {
    const created = mapSupabaseRowToKpiItem({
      ...payload,
      created_at: new Date().toISOString(),
    });
    const next = [...existingItems, created].sort(
      (a, b) => a.item_order - b.item_order
    );
    writeLocalItems(next);
    setCache(DEPT_KPI_CACHE_KEYS.ITEMS, next, true);
    return { items: next, created, source: 'local' };
  }
}

export async function updateDepartmentKpiItemTarget(
  itemId: string,
  targetValue: number,
  existingItems: DepartmentKpiItem[]
): Promise<{
  items: DepartmentKpiItem[];
  source: 'supabase' | 'local';
}> {
  const numericTarget = Number(targetValue);
  try {
    await overtimeSupabase.request<SupabaseKpiItemRow[]>(
      `department_kpi_items?id=eq.${encodeURIComponent(itemId)}&select=${DEPT_KPI_ITEMS_SELECT_COLUMNS}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ target_value: numericTarget }),
      }
    );
    invalidateCache(DEPT_KPI_CACHE_KEYS.ITEMS);
    const fresh = await fetchDepartmentKpiItems();
    return { items: fresh.items, source: fresh.source };
  } catch {
    const next = existingItems.map((it) =>
      it.id === itemId ? { ...it, target_value: numericTarget } : it
    );
    writeLocalItems(next);
    setCache(DEPT_KPI_CACHE_KEYS.ITEMS, next, true);
    return { items: next, source: 'local' };
  }
}

export async function deleteDepartmentKpiItem(
  itemId: string,
  existingItems: DepartmentKpiItem[]
): Promise<{
  items: DepartmentKpiItem[];
  source: 'supabase' | 'local';
}> {
  try {
    await overtimeSupabase.request(
      `department_kpi_items?id=eq.${encodeURIComponent(itemId)}`,
      {
        method: 'DELETE',
      }
    );
    invalidateCache(DEPT_KPI_CACHE_KEYS.ITEMS);
    const fresh = await fetchDepartmentKpiItems();
    return { items: fresh.items, source: fresh.source };
  } catch {
    const next = existingItems.filter((it) => it.id !== itemId);
    writeLocalItems(next);
    setCache(DEPT_KPI_CACHE_KEYS.ITEMS, next, true);
    return { items: next, source: 'local' };
  }
}

export async function fetchDepartmentKpiRecords(
  year?: number,
  options?: { periodType?: KpiPeriodMode; periodValue?: number }
): Promise<{
  records: DepartmentKpiRecord[];
  source: 'supabase' | 'local';
}> {
  const cacheKey = getDepartmentKpiRecordsCacheKey(year, options);
  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    try {
      const filters: string[] = [];
      if (typeof year === 'number') filters.push(`year=eq.${year}`);
      if (options?.periodType) {
        filters.push(`period_type=eq.${encodeURIComponent(options.periodType)}`);
      }
      if (typeof options?.periodValue === 'number') {
        filters.push(`period_value=eq.${options.periodValue}`);
      }
      const filterStr = filters.length > 0 ? `${filters.join('&')}&` : '';
      const rows = await overtimeSupabase.request<SupabaseKpiRecordRow[]>(
        `department_kpi_records?${filterStr}select=${DEPT_KPI_RECORDS_SELECT_COLUMNS}`
      );
      const mapped = (Array.isArray(rows) ? rows : []).map(
        mapSupabaseRowToKpiRecord
      );
      if (typeof year === 'number' && !options?.periodType) {
        const existingOtherYears = readLocalRecords().filter(
          (r) => r.year !== year
        );
        writeLocalRecords([...existingOtherYears, ...mapped]);
      } else if (typeof year !== 'number' && !options?.periodType) {
        writeLocalRecords(mapped);
      }
      if (getCacheGeneration(cacheKey) === startGen) {
        setCache(cacheKey, mapped, true);
      }
      return { records: mapped, source: 'supabase' };
    } catch {
      const local = readLocalRecords().filter((r) => {
        if (typeof year === 'number' && r.year !== year) return false;
        if (options?.periodType && r.period_type !== options.periodType) {
          return false;
        }
        if (
          typeof options?.periodValue === 'number' &&
          r.period_value !== options.periodValue
        ) {
          return false;
        }
        return true;
      });
      if (getCacheGeneration(cacheKey) === startGen) {
        setCache(cacheKey, local, true);
      }
      return {
        records: local,
        source: 'local',
      };
    }
  });
}

export async function upsertDepartmentKpiRecord(params: {
  kpiItemId: string;
  periodType: KpiPeriodMode;
  year: number;
  periodValue: number;
  actualValue: number | null;
  note?: string;
  existingRecords: DepartmentKpiRecord[];
}): Promise<{
  records: DepartmentKpiRecord[];
  saved: DepartmentKpiRecord;
  source: 'supabase' | 'local';
}> {
  const {
    kpiItemId,
    periodType,
    year,
    periodValue,
    actualValue,
    note = '',
    existingRecords,
  } = params;
  const nowIso = new Date().toISOString();

  try {
    const existingRows = await overtimeSupabase.request<SupabaseKpiRecordRow[]>(
      `department_kpi_records?kpi_item_id=eq.${encodeURIComponent(
        kpiItemId
      )}&period_type=eq.${encodeURIComponent(
        periodType
      )}&year=eq.${year}&period_value=eq.${periodValue}&select=${DEPT_KPI_RECORDS_SELECT_COLUMNS}&limit=1`
    );

    let savedRow: SupabaseKpiRecordRow | null = null;
    if (Array.isArray(existingRows) && existingRows.length > 0) {
      const targetId = existingRows[0].id;
      const patched = await overtimeSupabase.request<SupabaseKpiRecordRow[]>(
        `department_kpi_records?id=eq.${encodeURIComponent(targetId)}&select=${DEPT_KPI_RECORDS_SELECT_COLUMNS}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            actual_value: actualValue,
            note,
            updated_at: nowIso,
          }),
        }
      );
      savedRow = Array.isArray(patched) ? patched[0] : existingRows[0];
    } else {
      const newId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `kpi-rec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const inserted = await overtimeSupabase.request<SupabaseKpiRecordRow[]>(
        `department_kpi_records?select=${DEPT_KPI_RECORDS_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            id: newId,
            kpi_item_id: kpiItemId,
            period_type: periodType,
            year,
            period_value: periodValue,
            actual_value: actualValue,
            note,
            updated_at: nowIso,
          }),
        }
      );
      savedRow = Array.isArray(inserted) ? inserted[0] : null;
    }

    const saved = savedRow
      ? mapSupabaseRowToKpiRecord(savedRow)
      : {
          id: `local-${Date.now()}`,
          kpi_item_id: kpiItemId,
          period_type: periodType,
          year,
          period_value: periodValue,
          actual_value: actualValue,
          note,
          updated_at: nowIso,
        };
    invalidateCache(DEPT_KPI_CACHE_KEYS.RECORDS_PREFIX);
    const fresh = await fetchDepartmentKpiRecords(year);
    return { records: fresh.records, saved, source: fresh.source };
  } catch {
    const existingMatch = existingRecords.find(
      (r) =>
        r.kpi_item_id === kpiItemId &&
        r.period_type === periodType &&
        r.year === year &&
        r.period_value === periodValue
    );
    const saved: DepartmentKpiRecord = {
      id: existingMatch?.id || `local-kpi-${Date.now()}`,
      kpi_item_id: kpiItemId,
      period_type: periodType,
      year,
      period_value: periodValue,
      actual_value: actualValue,
      note,
      updated_at: nowIso,
    };
    const next = [
      ...existingRecords.filter((r) => r.id !== saved.id),
      saved,
    ];
    writeLocalRecords(next);
    invalidateCache(DEPT_KPI_CACHE_KEYS.RECORDS_PREFIX);
    setCache(getDepartmentKpiRecordsCacheKey(year), next, true);
    return { records: next, saved, source: 'local' };
  }
}

export function subscribeToDepartmentKpiRealtime(
  onChange: () => void,
  onStatusChange?: (status: string) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const client = getOvertimeSupabaseClient();
  const channelName = `dept-kpi-realtime-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'department_kpi_items' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'department_kpi_records' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'department_group_kpi_thresholds' },
      () => onChange()
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    void client.removeChannel(channel);
  };
}
