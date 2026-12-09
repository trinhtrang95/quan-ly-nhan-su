import {
  dedupeCacheFetch,
  getCache,
  getCacheGeneration,
  invalidateCache,
  setCache,
} from '../services/appCache';
import {
  getOvertimeSupabaseClient,
  overtimeSupabase,
} from './overtimeFormsService';
import { translateLinesWithAiRouting } from '../services/aiSettingsService';

export interface OvertimeGlossaryEntry {
  id: string;
  reasonVi: string;
  reasonKr: string;
  target_groups?: string[];
  created_at?: string;
  updatedAt: string;
  deletedAt?: string | null;
  is_verified?: boolean;
  isVerified?: boolean;
}

export interface SupabaseGlossaryRow {
  id: string;
  reason_vi: string;
  reason_kr: string;
  target_groups?: string[] | string | null;
  updated_at?: string | null;
  created_at?: string | null;
  deleted_at?: string | null;
  is_verified?: boolean | null;
}

export const OVERTIME_GLOSSARY_STORAGE_KEY = 'hr_pro_overtime_glossary_v1';
export const OVERTIME_GLOSSARY_CACHE_KEY = 'hr:overtime:glossary';
export const OVERTIME_GLOSSARY_SELECT_COLUMNS =
  'id,reason_vi,reason_kr,target_groups,updated_at,created_at,deleted_at,is_verified';

export const DEFAULT_OVERTIME_GLOSSARY: OvertimeGlossaryEntry[] = [
  {
    id: 'default-glossary-1',
    reasonVi: 'Trực sản xuất',
    reasonKr: '생산 당직',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-2',
    reasonVi: 'Hỗ trợ sản xuất gấp',
    reasonKr: '긴급 생산 지원',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-3',
    reasonVi: 'Bảo trì, sửa chữa thiết bị',
    reasonKr: '설비 점검 및 수리',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-4',
    reasonVi: 'Kiểm tra chất lượng hàng',
    reasonKr: '품질 검사',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-5',
    reasonVi: 'Sửa máy',
    reasonKr: '설비 수리',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-6',
    reasonVi: 'Đổi model',
    reasonKr: '모델 교체',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-7',
    reasonVi: 'Đóng gói hàng gấp',
    reasonKr: '긴급 포장 작업',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-8',
    reasonVi: 'Vệ sinh nhà xưởng',
    reasonKr: '공장 청소',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-9',
    reasonVi: 'Họp sản xuất',
    reasonKr: '생산 회의',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
  {
    id: 'default-glossary-10',
    reasonVi: 'Kiểm kê kho',
    reasonKr: '재고 실사',
    target_groups: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  },
];

const FACTORY_PHRASE_FALLBACK: Array<[string, string]> = [
  ['trực sản xuất', '생산 당직'],
  ['hỗ trợ sản xuất gấp', '긴급 생산 지원'],
  ['bảo trì, sửa chữa thiết bị', '설비 점검 및 수리'],
  ['bảo trì thiết bị', '설비 보수'],
  ['bảo dưỡng máy', '설비 정기 보수'],
  ['bảo dưỡng', '정기 보수'],
  ['sửa chữa thiết bị', '설비 수리'],
  ['sửa máy', '설비 수리'],
  ['kiểm tra chất lượng hàng', '품질 검사'],
  ['kiểm tra chất lượng', '품질 검사'],
  ['kiểm tra hàng', '품질 검사'],
  ['kiểm tra', '점검'],
  ['đóng gói hàng gấp', '긴급 포장 작업'],
  ['đóng gói', '포장 작업'],
  ['hàng gấp', '긴급 생산'],
  ['xuất hàng', '출하 작업'],
  ['nhập kho', '입고 작업'],
  ['kiểm kê', '재고 실사'],
  ['đổi model', '모델 교체'],
  ['vệ sinh nhà xưởng', '공장 청소'],
  ['vệ sinh', '청소'],
  ['họp sản xuất', '생산 회의'],
  ['dây chuyền', '라인'],
  ['hỗ trợ', '지원'],
  ['sản xuất', '생산'],
];

/**
 * Pure helper: normalizes Vietnamese reason text for exact case/whitespace-insensitive matching.
 */
export function normalizeGlossaryKey(text: string): string {
  return (text || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Pure helper: finds an exact 100% match (ignoring case & extra spaces) in active glossary entries.
 * Prefers verified entries (`is_verified !== false`) when multiple entries share the same normalized key.
 */
export function findExactGlossaryMatch(
  entries: OvertimeGlossaryEntry[],
  reasonVi: string
): OvertimeGlossaryEntry | null {
  const targetKey = normalizeGlossaryKey(reasonVi);
  if (!targetKey) return null;
  let fallbackUnverified: OvertimeGlossaryEntry | null = null;
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    if (normalizeGlossaryKey(entry.reasonVi) === targetKey) {
      if (isGlossaryEntryVerified(entry)) {
        return entry;
      }
      if (!fallbackUnverified) {
        fallbackUnverified = entry;
      }
    }
  }
  return fallbackUnverified;
}

/**
 * Pure helper: finds an exact 100% match among verified (`is_verified !== false`) active glossary entries.
 */
export function findVerifiedGlossaryMatch(
  entries: OvertimeGlossaryEntry[],
  reasonVi: string
): OvertimeGlossaryEntry | null {
  const targetKey = normalizeGlossaryKey(reasonVi);
  if (!targetKey) return null;
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    if (!isGlossaryEntryVerified(entry)) continue;
    if (normalizeGlossaryKey(entry.reasonVi) === targetKey) {
      return entry;
    }
  }
  return null;
}

/**
 * Pure helper: extracts the active search keyword from the last line (after the final `\n`)
 * so users can select or filter a new reason on line 2+ without clearing earlier lines.
 */
export function extractComboboxLastLineQuery(searchText?: string): string {
  const raw = searchText || '';
  if (!raw) return '';
  const lines = raw.split(/\r?\n/);
  const lastLine = lines[lines.length - 1] || '';
  return lastLine.trim().toLowerCase();
}

/**
 * Pure helper: appends a selected glossary (reasonVi, reasonKr) pair onto existing multiline text.
 * - If empty: fills directly.
 * - If already present on any line (case/whitespace-insensitive): preserves without duplicating.
 * - If the trailing line is an unapproved partial keyword matching the selected item, replaces only that partial keyword line.
 * - Otherwise appends on a new line (`\n`) in both Vietnamese and Korean fields.
 */
export function appendGlossarySelectionToMultiline(params: {
  currentVi: string;
  currentKr: string;
  selectedVi: string;
  selectedKr: string;
  entries?: OvertimeGlossaryEntry[];
}): {
  reasonVi: string;
  reasonKr: string;
  alreadyPresent: boolean;
} {
  const selVi = (params.selectedVi || '').trim();
  const selKr = (params.selectedKr || '').trim();
  if (!selVi) {
    return {
      reasonVi: params.currentVi || '',
      reasonKr: params.currentKr || '',
      alreadyPresent: false,
    };
  }

  const viLinesRaw = (params.currentVi || '').split(/\r?\n/);
  const krLinesRaw = (params.currentKr || '').split(/\r?\n/);
  const existingNonEmptyVi = viLinesRaw.map((l) => l.trim()).filter(Boolean);
  const existingNonEmptyKr = krLinesRaw.map((l) => l.trim()).filter(Boolean);

  if (existingNonEmptyVi.length === 0) {
    return {
      reasonVi: selVi,
      reasonKr: selKr,
      alreadyPresent: false,
    };
  }

  const selKey = normalizeGlossaryKey(selVi);
  if (
    existingNonEmptyVi.some((line) => normalizeGlossaryKey(line) === selKey)
  ) {
    return {
      reasonVi: existingNonEmptyVi.join('\n'),
      reasonKr: existingNonEmptyKr.join('\n') || selKr,
      alreadyPresent: true,
    };
  }

  const lastRawLine = (viLinesRaw[viLinesRaw.length - 1] || '').trim();
  const isTrailingPartialQuery =
    lastRawLine.length > 0 &&
    selVi.toLowerCase().includes(lastRawLine.toLowerCase()) &&
    !(params.entries && findExactGlossaryMatch(params.entries, lastRawLine));

  if (isTrailingPartialQuery) {
    const keptVi = viLinesRaw
      .slice(0, -1)
      .map((l) => l.trim())
      .filter(Boolean);
    const keptKr = krLinesRaw
      .slice(0, keptVi.length)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      reasonVi: [...keptVi, selVi].join('\n'),
      reasonKr: [...keptKr, selKr].filter(Boolean).join('\n'),
      alreadyPresent: false,
    };
  }

  return {
    reasonVi: [...existingNonEmptyVi, selVi].join('\n'),
    reasonKr: [...existingNonEmptyKr, selKr].filter(Boolean).join('\n'),
    alreadyPresent: false,
  };
}

/**
 * Pure helper: synchronously resolves multiline Vietnamese text when EVERY non-empty line
 * matches a verified (`is_verified !== false`) entry in the glossary. Returns `null` if any line requires translation.
 */
export function resolveAllVerifiedMultilineKorean(
  reasonVi: string,
  entries: OvertimeGlossaryEntry[]
): string | null {
  const lines = (reasonVi || '').split(/\r?\n/);
  const resolved: string[] = [];
  let hasNonEmpty = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      resolved.push('');
      continue;
    }
    hasNonEmpty = true;
    const match = findVerifiedGlossaryMatch(entries, trimmed);
    if (!match) {
      return null;
    }
    resolved.push(match.reasonKr);
  }

  return hasNonEmpty ? resolved.join('\n') : null;
}

export function normalizeTargetGroups(
  raw?: string[] | string | null
): string[] {
  let sourceList: unknown[] = [];

  if (Array.isArray(raw)) {
    sourceList = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        sourceList = parsed;
      } else if (typeof parsed === 'string') {
        sourceList = [parsed];
      } else {
        return [];
      }
    } catch {
      sourceList = [trimmed];
    }
  } else {
    return [];
  }

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of sourceList) {
    const clean = typeof item === 'string' ? item.trim().replace(/\s+/g, ' ') : '';
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(clean);
  }
  return normalized;
}

export function serializeTargetGroupsForSupabase(
  raw?: string[] | string | null
): string | null {
  const normalized = normalizeTargetGroups(raw);
  return normalized.length > 0 ? JSON.stringify(normalized) : null;
}

export function areTargetGroupsEqual(
  a?: string[] | string | null,
  b?: string[] | string | null
): boolean {
  const normA = normalizeTargetGroups(a).map((g) => g.toLowerCase()).sort();
  const normB = normalizeTargetGroups(b).map((g) => g.toLowerCase()).sort();
  if (normA.length !== normB.length) return false;
  return normA.every((val, idx) => val === normB[idx]);
}

export function isGlossaryEntryVerified(
  entry: Pick<OvertimeGlossaryEntry, 'is_verified' | 'isVerified'>
): boolean {
  if (entry.is_verified === false || entry.isVerified === false) {
    return false;
  }
  return true;
}

/**
 * Pure helper for CreateOvertimeForm Combobox:
 * - Only returns verified (`is_verified !== false`) and non-deleted entries.
 * - Filters by `selectedGroupFilter` (or `selectedEmployeeDepartments` when filter is 'ALL').
 * - When specific department(s) are active: prioritizes department-specific entries at the top,
 *   followed by shared entries (`target_groups` empty), and hides entries exclusive to other departments.
 * - When no specific department is active ('ALL' with no selected employee departments): shows all verified entries.
 */
export function filterAndSortGlossaryForCombobox(params: {
  entries: OvertimeGlossaryEntry[];
  selectedGroupFilter?: string;
  selectedEmployeeDepartments?: string[];
  searchText?: string;
}): OvertimeGlossaryEntry[] {
  const q = extractComboboxLastLineQuery(params.searchText);
  const verifiedEntries = params.entries.filter((entry) => {
    if (entry.deletedAt) return false;
    if (!isGlossaryEntryVerified(entry)) return false;
    if (!q) return true;
    return entry.reasonVi.toLowerCase().includes(q);
  });

  const filterGroup = (params.selectedGroupFilter || '').trim();
  const activeDepartments =
    filterGroup && filterGroup !== 'ALL'
      ? [filterGroup]
      : normalizeTargetGroups(params.selectedEmployeeDepartments);

  if (activeDepartments.length === 0) {
    return verifiedEntries;
  }

  const activeKeys = new Set(activeDepartments.map((d) => normalizeGlossaryKey(d)));
  const departmentSpecific: OvertimeGlossaryEntry[] = [];
  const shared: OvertimeGlossaryEntry[] = [];

  for (const entry of verifiedEntries) {
    const groups = normalizeTargetGroups(entry.target_groups);
    if (groups.length === 0) {
      shared.push(entry);
      continue;
    }
    const matchesActive = groups.some((g) =>
      activeKeys.has(normalizeGlossaryKey(g))
    );
    if (matchesActive) {
      departmentSpecific.push(entry);
    }
  }

  return [...departmentSpecific, ...shared];
}

export function formatGlossaryDateDDMMYYYY(
  isoDate?: string | null
): string {
  if (!isoDate) return '—';
  const trimmed = isoDate.trim();
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(parsed);
  const dd = parts.find((p) => p.type === 'day')?.value || '01';
  const mm = parts.find((p) => p.type === 'month')?.value || '01';
  const yyyy = parts.find((p) => p.type === 'year')?.value || '1970';
  return `${dd}/${mm}/${yyyy}`;
}

export function normalizeGlossaryRow(
  row: Partial<SupabaseGlossaryRow> & Record<string, unknown>
): OvertimeGlossaryEntry {
  const rawVerified =
    typeof row.is_verified === 'boolean' ? row.is_verified : undefined;
  const createdAt =
    typeof row.created_at === 'string' && row.created_at.trim()
      ? row.created_at
      : typeof row.updated_at === 'string' && row.updated_at.trim()
      ? row.updated_at
      : undefined;
  const updatedAt =
    typeof row.updated_at === 'string' && row.updated_at.trim()
      ? row.updated_at
      : createdAt || new Date().toISOString();

  return {
    id: typeof row.id === 'string' ? row.id : String(row.id || ''),
    reasonVi: typeof row.reason_vi === 'string' ? row.reason_vi.trim() : '',
    reasonKr: typeof row.reason_kr === 'string' ? row.reason_kr.trim() : '',
    target_groups: normalizeTargetGroups(
      row.target_groups as string[] | string | null | undefined
    ),
    created_at: createdAt,
    updatedAt,
    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
    is_verified: rawVerified,
    isVerified: rawVerified !== false,
  };
}

export function mapSupabaseGlossaryRowToEntry(
  row: SupabaseGlossaryRow
): OvertimeGlossaryEntry {
  return normalizeGlossaryRow(row as unknown as Record<string, unknown>);
}

/**
 * Pure helper: inserts or updates a (reasonVi, reasonKr) pair in an entries array,
 * deduplicating by normalized Vietnamese text and placing the latest entry at the top.
 * New entries default to `is_verified: false`; updates preserve the existing verification status.
 */
export function upsertGlossaryEntryInList(
  entries: OvertimeGlossaryEntry[],
  reasonVi: string,
  reasonKr: string,
  nowIso: string = new Date().toISOString(),
  options?: {
    isVerified?: boolean;
    targetGroups?: string[];
    skipIfActiveExists?: boolean;
  }
): {
  entries: OvertimeGlossaryEntry[];
  savedEntry: OvertimeGlossaryEntry;
  isUpdate: boolean;
} {
  const cleanVi = (reasonVi || '').trim().replace(/\s+/g, ' ');
  const cleanKr = (reasonKr || '').trim().replace(/\s+/g, ' ');
  const targetKey = normalizeGlossaryKey(cleanVi);
  const existing = entries.find(
    (e) => !e.deletedAt && normalizeGlossaryKey(e.reasonVi) === targetKey
  );

  if (existing) {
    if (options?.skipIfActiveExists) {
      return { entries, savedEntry: existing, isUpdate: true };
    }
    const preservedFlag =
      typeof existing.is_verified === 'boolean'
        ? existing.is_verified
        : typeof existing.isVerified === 'boolean'
        ? existing.isVerified
        : undefined;
    const updated: OvertimeGlossaryEntry = {
      ...existing,
      reasonVi: cleanVi,
      reasonKr: cleanKr,
      target_groups: normalizeTargetGroups(existing.target_groups),
      created_at: existing.created_at || existing.updatedAt || nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      is_verified: preservedFlag,
      isVerified: preservedFlag !== false,
    };
    const nextEntries = [
      updated,
      ...entries.filter((e) => e.id !== existing.id),
    ];
    return { entries: nextEntries, savedEntry: updated, isUpdate: true };
  }

  const defaultVerified = options?.isVerified === true;
  const created: OvertimeGlossaryEntry = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `glossary-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    reasonVi: cleanVi,
    reasonKr: cleanKr,
    target_groups: normalizeTargetGroups(options?.targetGroups),
    created_at: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    is_verified: defaultVerified,
    isVerified: defaultVerified,
  };

  return {
    entries: [created, ...entries],
    savedEntry: created,
    isUpdate: false,
  };
}

/**
 * Pure helper: creates a new manually-added glossary entry (`is_verified: true`) at the top of the list.
 * Throws if either field is empty or if an active entry with the same normalized Vietnamese text exists.
 */
export function createManualGlossaryEntryInList(
  entries: OvertimeGlossaryEntry[],
  reasonVi: string,
  reasonKr: string,
  nowIso: string = new Date().toISOString(),
  targetGroups?: string[]
): {
  entries: OvertimeGlossaryEntry[];
  createdEntry: OvertimeGlossaryEntry;
} {
  const cleanVi = (reasonVi || '').trim().replace(/\s+/g, ' ');
  const cleanKr = (reasonKr || '').trim().replace(/\s+/g, ' ');
  if (!cleanVi || !cleanKr) {
    throw new Error(
      'Vui lòng nhập đầy đủ cả Lý do (Tiếng Việt) và Bản dịch (Tiếng Hàn).'
    );
  }

  const targetKey = normalizeGlossaryKey(cleanVi);
  const duplicate = entries.find(
    (e) => !e.deletedAt && normalizeGlossaryKey(e.reasonVi) === targetKey
  );
  if (duplicate) {
    throw new Error(`Lý do "${cleanVi}" đã tồn tại trong từ điển.`);
  }

  const createdEntry: OvertimeGlossaryEntry = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `glossary-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    reasonVi: cleanVi,
    reasonKr: cleanKr,
    target_groups: normalizeTargetGroups(targetGroups),
    created_at: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    is_verified: true,
    isVerified: true,
  };

  return {
    entries: [createdEntry, ...entries],
    createdEntry,
  };
}

/**
 * Pure helper: updates Vietnamese reason, Korean translation, and optionally target_groups of an entry by id in memory.
 */
export function updateGlossaryEntryInList(
  entries: OvertimeGlossaryEntry[],
  id: string,
  newReasonVi: string,
  newReasonKr: string,
  nowIso: string = new Date().toISOString(),
  newTargetGroups?: string[]
): {
  entries: OvertimeGlossaryEntry[];
  updatedEntry: OvertimeGlossaryEntry | null;
} {
  const cleanVi = (newReasonVi || '').trim().replace(/\s+/g, ' ');
  const cleanKr = (newReasonKr || '').trim().replace(/\s+/g, ' ');
  const target = entries.find((e) => e.id === id);
  if (!target || !cleanVi || !cleanKr) {
    return { entries, updatedEntry: null };
  }
  const updatedEntry: OvertimeGlossaryEntry = {
    ...target,
    reasonVi: cleanVi,
    reasonKr: cleanKr,
    target_groups:
      newTargetGroups !== undefined
        ? normalizeTargetGroups(newTargetGroups)
        : normalizeTargetGroups(target.target_groups),
    updatedAt: nowIso,
  };
  return {
    entries: entries.map((e) => (e.id === id ? updatedEntry : e)),
    updatedEntry,
  };
}

/**
 * Pure helper: updates the Korean translation of an entry by id in memory.
 */
export function updateGlossaryEntryKrInList(
  entries: OvertimeGlossaryEntry[],
  id: string,
  newReasonKr: string,
  nowIso: string = new Date().toISOString()
): {
  entries: OvertimeGlossaryEntry[];
  updatedEntry: OvertimeGlossaryEntry | null;
} {
  const target = entries.find((e) => e.id === id);
  if (!target) {
    return { entries, updatedEntry: null };
  }
  return updateGlossaryEntryInList(entries, id, target.reasonVi, newReasonKr, nowIso);
}

/**
 * Pure helper: removes an entry by id from the in-memory list.
 */
export function deleteGlossaryEntryInList(
  entries: OvertimeGlossaryEntry[],
  id: string
): {
  entries: OvertimeGlossaryEntry[];
  deletedEntry: OvertimeGlossaryEntry | null;
} {
  const target = entries.find((e) => e.id === id) || null;
  if (!target) {
    return { entries, deletedEntry: null };
  }
  return {
    entries: entries.filter((e) => e.id !== id),
    deletedEntry: target,
  };
}

/**
 * Pure helper: marks an entry as verified (`is_verified: true`) by id in memory.
 */
export function approveGlossaryEntryInList(
  entries: OvertimeGlossaryEntry[],
  id: string,
  nowIso: string = new Date().toISOString()
): {
  entries: OvertimeGlossaryEntry[];
  updatedEntry: OvertimeGlossaryEntry | null;
} {
  const target = entries.find((e) => e.id === id);
  if (!target) {
    return { entries, updatedEntry: null };
  }
  const updatedEntry: OvertimeGlossaryEntry = {
    ...target,
    is_verified: true,
    isVerified: true,
    updatedAt: nowIso,
  };
  return {
    entries: entries.map((e) => (e.id === id ? updatedEntry : e)),
    updatedEntry,
  };
}

/**
 * Pure helper: normalizes machine-translated Korean into concise Korean factory overtime report style.
 */
export function cleanFactoryKoreanTranslation(rawKr: string): string {
  const cleaned = (rawKr || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.。!！]+$/, '')
    .replace(/(합니다|입니다|해요|하세요|하십시오|한다|됨)$/u, '')
    .trim();
  return cleaned || (rawKr || '').trim();
}

/**
 * Pure helper: Tier 1 exact lookup + Tier 2 offline factory-term composer fallback.
 */
export function composeLocalFactorySuggestion(
  reasonVi: string,
  entries: OvertimeGlossaryEntry[]
): string {
  const exact = findExactGlossaryMatch(entries, reasonVi);
  if (exact) return exact.reasonKr;

  const lower = normalizeGlossaryKey(reasonVi);
  if (!lower) return '';

  const matchedTerms: string[] = [];
  let remaining = lower;

  for (const [viTerm, krTerm] of FACTORY_PHRASE_FALLBACK) {
    if (remaining.includes(viTerm)) {
      if (!matchedTerms.includes(krTerm)) {
        matchedTerms.push(krTerm);
      }
      remaining = remaining.replace(viTerm, ' ').trim();
    }
  }

  if (matchedTerms.length > 0) {
    return matchedTerms.join(' · ');
  }

  return (reasonVi || '').trim();
}

function normalizeLocalGlossaryEntry(
  entry: OvertimeGlossaryEntry
): OvertimeGlossaryEntry {
  const resolvedFlag =
    typeof entry.is_verified === 'boolean'
      ? entry.is_verified
      : typeof entry.isVerified === 'boolean'
      ? entry.isVerified
      : entry.id?.startsWith('default-glossary-')
      ? true
      : undefined;

  return {
    ...entry,
    target_groups: normalizeTargetGroups(entry.target_groups),
    created_at: entry.created_at || entry.updatedAt,
    is_verified: resolvedFlag,
    isVerified: resolvedFlag !== false,
  };
}

/**
 * Reads glossary synchronously from localStorage (seeding defaults if empty).
 */
export function readLocalOvertimeGlossary(): OvertimeGlossaryEntry[] {
  if (typeof window === 'undefined') {
    return [...DEFAULT_OVERTIME_GLOSSARY];
  }
  try {
    const raw = localStorage.getItem(OVERTIME_GLOSSARY_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(
        OVERTIME_GLOSSARY_STORAGE_KEY,
        JSON.stringify(DEFAULT_OVERTIME_GLOSSARY)
      );
      return [...DEFAULT_OVERTIME_GLOSSARY];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return (parsed as OvertimeGlossaryEntry[])
        .filter((e) => !e.deletedAt)
        .map(normalizeLocalGlossaryEntry);
    }
  } catch {
    // Fallback cleanly to defaults
  }
  return [...DEFAULT_OVERTIME_GLOSSARY];
}

function writeLocalOvertimeGlossary(entries: OvertimeGlossaryEntry[]): void {
  setCache(OVERTIME_GLOSSARY_CACHE_KEY, entries, true);
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      OVERTIME_GLOSSARY_STORAGE_KEY,
      JSON.stringify(entries)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedOvertimeGlossary(): OvertimeGlossaryEntry[] | null {
  return getCache<OvertimeGlossaryEntry[]>(OVERTIME_GLOSSARY_CACHE_KEY);
}

// Tracks whether the optional Supabase `overtime_glossary` table is available in this session
let remoteGlossaryAvailable: boolean | null = null;

export interface OvertimeGlossaryRealtimeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRow: Record<string, unknown> | null;
  oldRow: Record<string, unknown> | null;
}

/**
 * Pure helper: applies a Supabase Realtime `postgres_changes` event (`INSERT`, `UPDATE`, `DELETE`)
 * to the current glossary list using `normalizeGlossaryRow(payload.new)`.
 */
export function applyRealtimeGlossaryPayload(
  currentEntries: OvertimeGlossaryEntry[],
  event: OvertimeGlossaryRealtimeEvent
): OvertimeGlossaryEntry[] {
  if (event.eventType === 'DELETE') {
    const oldId =
      event.oldRow && typeof event.oldRow.id === 'string'
        ? event.oldRow.id
        : '';
    if (!oldId) return currentEntries;
    return currentEntries.filter((item) => item.id !== oldId);
  }

  if (!event.newRow) return currentEntries;
  const normalized = normalizeGlossaryRow(event.newRow);
  if (!normalized.id) return currentEntries;

  if (normalized.deletedAt || !normalized.reasonVi || !normalized.reasonKr) {
    return currentEntries.filter((item) => item.id !== normalized.id);
  }

  const next = [
    normalized,
    ...currentEntries.filter((item) => item.id !== normalized.id),
  ];
  return next.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

/**
 * Subscribes to Supabase Realtime `postgres_changes` on `overtime_glossary`
 * so updates across any account/tab/device propagate immediately without page reload.
 */
export function subscribeToOvertimeGlossaryRealtime(
  onChange: (event: OvertimeGlossaryRealtimeEvent) => void,
  onStatusChange?: (status: string) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const client = getOvertimeSupabaseClient();
  const channelName = `overtime-glossary-realtime-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'overtime_glossary' },
      (payload) =>
        onChange({
          eventType: 'INSERT',
          newRow: (payload.new as Record<string, unknown>) || null,
          oldRow: (payload.old as Record<string, unknown>) || null,
        })
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'overtime_glossary' },
      (payload) =>
        onChange({
          eventType: 'UPDATE',
          newRow: (payload.new as Record<string, unknown>) || null,
          oldRow: (payload.old as Record<string, unknown>) || null,
        })
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'overtime_glossary' },
      (payload) =>
        onChange({
          eventType: 'DELETE',
          newRow: (payload.new as Record<string, unknown>) || null,
          oldRow: (payload.old as Record<string, unknown>) || null,
        })
    )
    .subscribe((status) => {
      onStatusChange?.(status);
    });

  return () => {
    void client.removeChannel(channel);
  };
}

/**
 * Fetches all active glossary entries (`deleted_at IS NULL`) directly from Supabase `overtime_glossary`.
 * Never reads or merges stale `localStorage` entries when online; only falls back to `localStorage` if offline/error.
 */
export async function fetchOvertimeGlossary(): Promise<OvertimeGlossaryEntry[]> {
  return dedupeCacheFetch(OVERTIME_GLOSSARY_CACHE_KEY, async () => {
    const startGen = getCacheGeneration(OVERTIME_GLOSSARY_CACHE_KEY);
    try {
      const rows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}&deleted_at=is.null&order=updated_at.desc`
      );
      remoteGlossaryAvailable = true;

      const remoteEntries = Array.isArray(rows)
        ? rows
            .filter((row) => !row.deleted_at && row.reason_vi && row.reason_kr)
            .map((row) =>
              normalizeGlossaryRow({
                ...(row as unknown as Record<string, unknown>),
                deleted_at: null,
              })
            )
        : [];

      if (getCacheGeneration(OVERTIME_GLOSSARY_CACHE_KEY) === startGen) {
        writeLocalOvertimeGlossary(remoteEntries);
      }
      return remoteEntries;
    } catch {
      remoteGlossaryAvailable = false;
      const local = readLocalOvertimeGlossary();
      if (getCacheGeneration(OVERTIME_GLOSSARY_CACHE_KEY) === startGen) {
        setCache(OVERTIME_GLOSSARY_CACHE_KEY, local, true);
      }
      return local;
    }
  });
}

export async function loadOvertimeGlossary(): Promise<OvertimeGlossaryEntry[]> {
  return fetchOvertimeGlossary();
}

/**
 * Saves or updates a (reasonVi, reasonKr) glossary pair directly on Supabase `overtime_glossary`
 * (and returns the latest authoritative list from Supabase).
 */
export async function upsertOvertimeGlossaryEntry(
  reasonVi: string,
  reasonKr: string,
  options?: {
    isVerified?: boolean;
    targetGroups?: string[];
    skipIfActiveExists?: boolean;
  }
): Promise<{
  entries: OvertimeGlossaryEntry[];
  savedEntry: OvertimeGlossaryEntry | null;
  isUpdate: boolean;
}> {
  const cleanVi = (reasonVi || '').trim().replace(/\s+/g, ' ');
  const cleanKr = (reasonKr || '').trim().replace(/\s+/g, ' ');
  if (!cleanVi || !cleanKr) {
    const entries = await fetchOvertimeGlossary();
    return {
      entries,
      savedEntry: null,
      isUpdate: false,
    };
  }

  const nowIso = new Date().toISOString();
  const defaultVerifiedOnInsert = options?.isVerified === true;
  const targetGroupsOnInsert = normalizeTargetGroups(options?.targetGroups);
  const normalizedVi = normalizeGlossaryKey(cleanVi);

  try {
    const existingRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
      `overtime_glossary?reason_vi_normalized=eq.${encodeURIComponent(
        normalizedVi
      )}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}&limit=1`
    );
    remoteGlossaryAvailable = true;
    const existingRemote = Array.isArray(existingRows)
      ? existingRows[0]
      : null;

    if (
      existingRemote?.id &&
      !existingRemote.deleted_at &&
      options?.skipIfActiveExists
    ) {
      const syncedEntries = await fetchOvertimeGlossary();
      return {
        entries: syncedEntries,
        savedEntry: normalizeGlossaryRow({
          ...(existingRemote as unknown as Record<string, unknown>),
          deleted_at: null,
        }),
        isUpdate: true,
      };
    }

    let persisted: SupabaseGlossaryRow | null = null;
    let resolvedIsUpdate = false;

    if (existingRemote?.id) {
      resolvedIsUpdate = !existingRemote.deleted_at;
      const patchBody: Record<string, unknown> = {
        reason_vi: cleanVi,
        reason_kr: cleanKr,
        updated_at: nowIso,
        deleted_at: null,
      };
      if (existingRemote.deleted_at) {
        patchBody.target_groups =
          serializeTargetGroupsForSupabase(targetGroupsOnInsert);
        patchBody.is_verified = defaultVerifiedOnInsert;
      }
      const patchedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?id=eq.${encodeURIComponent(
          existingRemote.id
        )}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'PATCH',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify(patchBody),
        }
      );
      persisted = Array.isArray(patchedRows) ? patchedRows[0] : existingRemote;
    } else {
      const insertedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            reason_vi: cleanVi,
            reason_vi_normalized: normalizedVi,
            reason_kr: cleanKr,
            target_groups: serializeTargetGroupsForSupabase(targetGroupsOnInsert),
            updated_at: nowIso,
            deleted_at: null,
            is_verified: defaultVerifiedOnInsert,
          }),
        }
      );
      persisted = Array.isArray(insertedRows) ? insertedRows[0] : null;
    }

    invalidateCache(OVERTIME_GLOSSARY_CACHE_KEY);
    const syncedEntries = await fetchOvertimeGlossary();
    const savedEntry = persisted?.id
      ? normalizeGlossaryRow({
          ...(persisted as unknown as Record<string, unknown>),
          deleted_at: null,
        })
      : syncedEntries.find(
          (item) => normalizeGlossaryKey(item.reasonVi) === normalizedVi
        ) || null;

    return {
      entries: syncedEntries,
      savedEntry,
      isUpdate: resolvedIsUpdate,
    };
  } catch {
    // Offline fallback only when Supabase fails
    const current = readLocalOvertimeGlossary();
    const fallback = upsertGlossaryEntryInList(
      current,
      cleanVi,
      cleanKr,
      nowIso,
      {
        isVerified: defaultVerifiedOnInsert,
        targetGroups: targetGroupsOnInsert,
        skipIfActiveExists: options?.skipIfActiveExists,
      }
    );
    writeLocalOvertimeGlossary(fallback.entries);
    return fallback;
  }
}

export interface MultilineGlossarySaveCandidate {
  reasonVi: string;
  reasonKr: string;
  needsTranslation: boolean;
}

/**
 * Pure planner: splits multiline Vietnamese & Korean overtime reasons line-by-line,
 * skips any line already present in `existingEntries` (especially verified `is_verified = true` entries)
 * and deduplicates within the same submission, returning only brand-new lines to insert individually.
 */
export function planMultilineGlossarySaves(params: {
  reasonVi: string;
  reasonKr: string;
  existingEntries: OvertimeGlossaryEntry[];
}): {
  skippedExistingKeys: string[];
  toInsert: MultilineGlossarySaveCandidate[];
} {
  const viLines = (params.reasonVi || '')
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const krLines = (params.reasonKr || '')
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter(Boolean);

  const seenKeys = new Set<string>();
  const skippedExistingKeys: string[] = [];
  const toInsert: MultilineGlossarySaveCandidate[] = [];

  for (let i = 0; i < viLines.length; i += 1) {
    const lineVi = viLines[i];
    const key = normalizeGlossaryKey(lineVi);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);

    const existing = findExactGlossaryMatch(params.existingEntries, lineVi);
    if (existing) {
      skippedExistingKeys.push(key);
      continue;
    }

    let lineKr = '';
    if (viLines.length === krLines.length && krLines[i]) {
      lineKr = krLines[i];
    } else if (viLines.length === 1 && krLines.length > 0) {
      lineKr = krLines.join(' ');
    }

    toInsert.push({
      reasonVi: lineVi,
      reasonKr: lineKr,
      needsTranslation: !lineKr,
    });
  }

  return { skippedExistingKeys, toInsert };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Updates Vietnamese reason (`reason_vi`), Korean translation (`reason_kr`), and optionally `target_groups`
 * directly on Supabase `overtime_glossary`, returning the fresh server list.
 */
export async function updateGlossaryEntry(
  id: string,
  newReasonVi: string,
  newReasonKr: string,
  newTargetGroups?: string[]
): Promise<{
  entries: OvertimeGlossaryEntry[];
  updatedEntry: OvertimeGlossaryEntry | null;
}> {
  const cleanVi = (newReasonVi || '').trim().replace(/\s+/g, ' ');
  const cleanKr = (newReasonKr || '').trim().replace(/\s+/g, ' ');
  if (!cleanVi || !cleanKr) {
    throw new Error(
      'Lý do (Tiếng Việt) và Bản dịch (Tiếng Hàn) không được để trống.'
    );
  }

  const nowIso = new Date().toISOString();
  const newNormalizedVi = normalizeGlossaryKey(cleanVi);

  try {
    if (UUID_REGEX.test(id)) {
      const duplicateRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?reason_vi_normalized=eq.${encodeURIComponent(
          newNormalizedVi
        )}&deleted_at=is.null&id=neq.${encodeURIComponent(id)}&select=id&limit=1`
      );
      remoteGlossaryAvailable = true;
      if (Array.isArray(duplicateRows) && duplicateRows.length > 0) {
        throw new Error(`Lý do "${cleanVi}" đã tồn tại trong từ điển.`);
      }

      const patchBody: Record<string, unknown> = {
        reason_vi: cleanVi,
        reason_vi_normalized: newNormalizedVi,
        reason_kr: cleanKr,
        updated_at: nowIso,
      };
      if (newTargetGroups !== undefined) {
        patchBody.target_groups =
          serializeTargetGroupsForSupabase(newTargetGroups);
      }

      const patchedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?id=eq.${encodeURIComponent(id)}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'PATCH',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify(patchBody),
        }
      );
      const persisted = Array.isArray(patchedRows) ? patchedRows[0] : null;
      invalidateCache(OVERTIME_GLOSSARY_CACHE_KEY);
      const syncedEntries = await fetchOvertimeGlossary();
      const updatedEntry = persisted?.id
        ? normalizeGlossaryRow({
            ...(persisted as unknown as Record<string, unknown>),
            deleted_at: null,
          })
        : syncedEntries.find((item) => item.id === id) || null;

      return {
        entries: syncedEntries,
        updatedEntry,
      };
    }

    // Legacy non-UUID entry: match by normalized text or insert
    const existingRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
      `overtime_glossary?reason_vi_normalized=eq.${encodeURIComponent(
        newNormalizedVi
      )}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}&limit=1`
    );
    remoteGlossaryAvailable = true;
    const existingRemote = Array.isArray(existingRows) ? existingRows[0] : null;
    const patchBody: Record<string, unknown> = {
      reason_vi: cleanVi,
      reason_vi_normalized: newNormalizedVi,
      reason_kr: cleanKr,
      updated_at: nowIso,
      deleted_at: null,
    };
    if (newTargetGroups !== undefined) {
      patchBody.target_groups = serializeTargetGroupsForSupabase(newTargetGroups);
    }

    let persisted: SupabaseGlossaryRow | null = null;
    if (existingRemote?.id) {
      const patchedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?id=eq.${encodeURIComponent(
          existingRemote.id
        )}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(patchBody),
        }
      );
      persisted = Array.isArray(patchedRows) ? patchedRows[0] : existingRemote;
    } else {
      const insertedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            ...patchBody,
            is_verified: true,
          }),
        }
      );
      persisted = Array.isArray(insertedRows) ? insertedRows[0] : null;
    }

    invalidateCache(OVERTIME_GLOSSARY_CACHE_KEY);
    const syncedEntries = await fetchOvertimeGlossary();
    const updatedEntry = persisted?.id
      ? normalizeGlossaryRow({
          ...(persisted as unknown as Record<string, unknown>),
          deleted_at: null,
        })
      : null;

    return {
      entries: syncedEntries,
      updatedEntry,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('đã tồn tại trong từ điển')) {
      throw err;
    }
    const current = readLocalOvertimeGlossary();
    const duplicate = current.find(
      (e) =>
        e.id !== id &&
        !e.deletedAt &&
        normalizeGlossaryKey(e.reasonVi) === newNormalizedVi
    );
    if (duplicate) {
      throw new Error(`Lý do "${cleanVi}" đã tồn tại trong từ điển.`);
    }
    const result = updateGlossaryEntryInList(
      current,
      id,
      cleanVi,
      cleanKr,
      nowIso,
      newTargetGroups
    );
    if (result.updatedEntry) {
      writeLocalOvertimeGlossary(result.entries);
    }
    return result;
  }
}

/**
 * Updates the Korean translation (`reason_kr`) of an existing glossary entry.
 */
export async function updateGlossaryEntryKr(
  id: string,
  newReasonKr: string
): Promise<{
  entries: OvertimeGlossaryEntry[];
  updatedEntry: OvertimeGlossaryEntry | null;
}> {
  const cleanKr = (newReasonKr || '').trim().replace(/\s+/g, ' ');
  if (!cleanKr) {
    throw new Error('Bản dịch tiếng Hàn không được để trống.');
  }
  const current = await fetchOvertimeGlossary();
  const target = current.find((e) => e.id === id);
  if (!target) {
    return { entries: current, updatedEntry: null };
  }
  return updateGlossaryEntry(id, target.reasonVi, cleanKr);
}

/**
 * Approves a glossary entry by setting `is_verified = true` directly on Supabase and refreshing from server.
 */
export async function approveGlossaryEntry(id: string): Promise<{
  entries: OvertimeGlossaryEntry[];
  updatedEntry: OvertimeGlossaryEntry | null;
}> {
  const nowIso = new Date().toISOString();

  try {
    if (UUID_REGEX.test(id)) {
      const patchedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?id=eq.${encodeURIComponent(id)}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'PATCH',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            is_verified: true,
            updated_at: nowIso,
          }),
        }
      );
      remoteGlossaryAvailable = true;
      const persisted = Array.isArray(patchedRows) ? patchedRows[0] : null;
      invalidateCache(OVERTIME_GLOSSARY_CACHE_KEY);
      const syncedEntries = await fetchOvertimeGlossary();
      const updatedEntry = persisted?.id
        ? normalizeGlossaryRow({
            ...(persisted as unknown as Record<string, unknown>),
            is_verified: true,
            deleted_at: null,
          })
        : syncedEntries.find((item) => item.id === id) || null;

      return {
        entries: syncedEntries,
        updatedEntry,
      };
    }

    const syncedEntries = await fetchOvertimeGlossary();
    return {
      entries: syncedEntries,
      updatedEntry: syncedEntries.find((item) => item.id === id) || null,
    };
  } catch {
    const current = readLocalOvertimeGlossary();
    const result = approveGlossaryEntryInList(current, id, nowIso);
    if (result.updatedEntry) {
      writeLocalOvertimeGlossary(result.entries);
    }
    return result;
  }
}

/**
 * Manually creates a new glossary entry (`is_verified: true`) directly on Supabase `overtime_glossary`
 * and reloads the authoritative list from Supabase.
 */
export async function createManualGlossaryEntry(
  reasonVi: string,
  reasonKr: string,
  targetGroups?: string[]
): Promise<{
  entries: OvertimeGlossaryEntry[];
  createdEntry: OvertimeGlossaryEntry;
}> {
  const cleanVi = (reasonVi || '').trim().replace(/\s+/g, ' ');
  const cleanKr = (reasonKr || '').trim().replace(/\s+/g, ' ');
  if (!cleanVi || !cleanKr) {
    throw new Error(
      'Vui lòng nhập đầy đủ cả Lý do (Tiếng Việt) và Bản dịch (Tiếng Hàn).'
    );
  }

  const nowIso = new Date().toISOString();
  const normalizedGroups = normalizeTargetGroups(targetGroups);
  const normalizedVi = normalizeGlossaryKey(cleanVi);

  try {
    const existingRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
      `overtime_glossary?reason_vi_normalized=eq.${encodeURIComponent(
        normalizedVi
      )}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}&limit=1`
    );
    remoteGlossaryAvailable = true;
    const existingRemote = Array.isArray(existingRows) ? existingRows[0] : null;

    if (existingRemote?.id && !existingRemote.deleted_at) {
      throw new Error(`Lý do "${cleanVi}" đã tồn tại trong từ điển.`);
    }

    let persisted: SupabaseGlossaryRow | null = null;
    if (existingRemote?.id) {
      const patchedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?id=eq.${encodeURIComponent(
          existingRemote.id
        )}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'PATCH',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            reason_vi: cleanVi,
            reason_kr: cleanKr,
            target_groups: serializeTargetGroupsForSupabase(normalizedGroups),
            updated_at: nowIso,
            deleted_at: null,
            is_verified: true,
          }),
        }
      );
      persisted = Array.isArray(patchedRows) ? patchedRows[0] : existingRemote;
    } else {
      const insertedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'POST',
          headers: {
            Prefer: 'return=representation',
          },
          body: JSON.stringify({
            reason_vi: cleanVi,
            reason_vi_normalized: normalizedVi,
            reason_kr: cleanKr,
            target_groups: serializeTargetGroupsForSupabase(normalizedGroups),
            updated_at: nowIso,
            deleted_at: null,
            is_verified: true,
          }),
        }
      );
      persisted = Array.isArray(insertedRows) ? insertedRows[0] : null;
    }

    invalidateCache(OVERTIME_GLOSSARY_CACHE_KEY);
    const syncedEntries = await fetchOvertimeGlossary();
    const createdEntry = persisted?.id
      ? normalizeGlossaryRow({
          ...(persisted as unknown as Record<string, unknown>),
          is_verified: true,
          deleted_at: null,
        })
      : syncedEntries.find(
          (item) => normalizeGlossaryKey(item.reasonVi) === normalizedVi
        ) || {
          id: `glossary-${Date.now()}`,
          reasonVi: cleanVi,
          reasonKr: cleanKr,
          target_groups: normalizedGroups,
          created_at: nowIso,
          updatedAt: nowIso,
          deletedAt: null,
          is_verified: true,
          isVerified: true,
        };

    return {
      entries: syncedEntries,
      createdEntry,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('đã tồn tại trong từ điển')) {
      throw err;
    }
    const current = readLocalOvertimeGlossary();
    const fallback = createManualGlossaryEntryInList(
      current,
      cleanVi,
      cleanKr,
      nowIso,
      normalizedGroups
    );
    writeLocalOvertimeGlossary(fallback.entries);
    return fallback;
  }
}

/**
 * Hard-deletes a glossary entry directly on Supabase `overtime_glossary` and refreshes from server.
 */
export async function deleteGlossaryEntry(id: string): Promise<{
  entries: OvertimeGlossaryEntry[];
  deletedEntry: OvertimeGlossaryEntry | null;
}> {
  try {
    let deletedEntry: OvertimeGlossaryEntry | null = null;
    if (UUID_REGEX.test(id)) {
      const deletedRows = await overtimeSupabase.request<SupabaseGlossaryRow[]>(
        `overtime_glossary?id=eq.${encodeURIComponent(id)}&select=${OVERTIME_GLOSSARY_SELECT_COLUMNS}`,
        {
          method: 'DELETE',
          headers: {
            Prefer: 'return=representation',
          },
        }
      );
      remoteGlossaryAvailable = true;
      if (Array.isArray(deletedRows) && deletedRows[0]) {
        deletedEntry = normalizeGlossaryRow(
          deletedRows[0] as unknown as Record<string, unknown>
        );
      }
    }

    invalidateCache(OVERTIME_GLOSSARY_CACHE_KEY);
    const syncedEntries = await fetchOvertimeGlossary();
    return {
      entries: syncedEntries,
      deletedEntry,
    };
  } catch {
    const current = readLocalOvertimeGlossary();
    const result = deleteGlossaryEntryInList(current, id);
    if (result.deletedEntry) {
      writeLocalOvertimeGlossary(result.entries);
    }
    return result;
  }
}

/**
 * 4-tier translation suggestion:
 * - Tier 1: Exact match in internal glossary (instant, standard factory phrasing)
 * - Tier 2: Configured AI routing (DeepL API Free -> Groq -> Gemini -> Mistral -> OpenRouter)
 * - Tier 3: Unauthenticated contextual translate.googleapis.com fallback
 * - Tier 4: Offline built-in factory phrase dictionary composer
 */
export async function suggestFactoryKoreanTranslation(
  reasonVi: string,
  entries: OvertimeGlossaryEntry[]
): Promise<{ translation: string; source: 'glossary' | 'contextual' }> {
  const cleanVi = (reasonVi || '').trim();
  if (!cleanVi) {
    return { translation: '', source: 'glossary' };
  }

  // Tier 1: Exact match in verified internal glossary
  const exact = findVerifiedGlossaryMatch(entries, cleanVi);
  if (exact) {
    return { translation: exact.reasonKr, source: 'glossary' };
  }

  // Tier 2: Smart AI routing (DeepL Free -> Groq -> Gemini -> Mistral -> OpenRouter)
  try {
    const routed = await translateLinesWithAiRouting([cleanVi]);
    const aiTranslated = routed?.translations?.[0]?.trim();
    if (aiTranslated) {
      const refined = cleanFactoryKoreanTranslation(aiTranslated);
      if (refined) {
        return { translation: refined, source: 'contextual' };
      }
    }
  } catch {
    // Fall through to legacy contextual translation
  }

  // Tier 3: Contextual translation for concise factory overtime reasons
  try {
    // Contextual hint wrapper helps MT pick manufacturing/overtime vocabulary, then strip the prefix cleanly
    const delimiter = ' | ';
    const contextualQuery = `Lý do làm thêm giờ nhà máy sản xuất${delimiter}${cleanVi}`;
    const response = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=vi&tl=ko&dt=t&q=${encodeURIComponent(
        contextualQuery
      )}`
    );
    if (response.ok) {
      const data = await response.json();
      const fullTranslated = Array.isArray(data?.[0])
        ? data[0]
            .map((item: [string]) => item?.[0] || '')
            .join('')
        : '';

      if (fullTranslated) {
        const pipeIdx = fullTranslated.indexOf('|');
        const extracted =
          pipeIdx !== -1
            ? fullTranslated.slice(pipeIdx + 1).trim()
            : fullTranslated.trim();
        const refined = cleanFactoryKoreanTranslation(extracted);
        if (refined) {
          return { translation: refined, source: 'contextual' };
        }
      }
    }
  } catch {
    // Fall back cleanly to direct translation or offline factory dictionary
  }

  // Direct fallback call if contextual delimiter failed
  try {
    const response = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=vi&tl=ko&dt=t&q=${encodeURIComponent(
        cleanVi
      )}`
    );
    if (response.ok) {
      const data = await response.json();
      const raw = Array.isArray(data?.[0])
        ? data[0].map((item: [string]) => item?.[0] || '').join('')
        : '';
      if (raw.trim()) {
        return {
          translation: cleanFactoryKoreanTranslation(raw),
          source: 'contextual',
        };
      }
    }
  } catch {
    // Fall through to offline factory dictionary composer
  }

  return {
    translation: composeLocalFactorySuggestion(cleanVi, entries),
    source: 'contextual',
  };
}

/**
 * Translates multiline Vietnamese overtime reason text into Korean line-by-line,
 * checking exact glossary entries first, batching remaining lines through configured AI routing,
 * and falling back to Google/offline factory Korean translation per line if needed.
 */
export async function translateMultilineKorean(
  reasonVi: string,
  glossaryEntries: OvertimeGlossaryEntry[]
): Promise<string> {
  const lines = (reasonVi || '').split(/\r?\n/);
  const resolvedLines = new Array<string>(lines.length).fill('');
  const pendingIndices: number[] = [];
  const pendingTexts: string[] = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      resolvedLines[idx] = '';
      return;
    }
    const exact = findVerifiedGlossaryMatch(glossaryEntries, trimmed);
    if (exact) {
      resolvedLines[idx] = exact.reasonKr;
      return;
    }
    pendingIndices.push(idx);
    pendingTexts.push(trimmed);
  });

  if (pendingTexts.length > 0) {
    try {
      const routed = await translateLinesWithAiRouting(pendingTexts);
      if (
        routed &&
        Array.isArray(routed.translations) &&
        routed.translations.length === pendingTexts.length
      ) {
        pendingIndices.forEach((lineIdx, pos) => {
          const cleaned = cleanFactoryKoreanTranslation(
            routed.translations[pos] || ''
          );
          if (cleaned) {
            resolvedLines[lineIdx] = cleaned;
          }
        });
      }
    } catch {
      // Ignore and fall back per line below
    }

    await Promise.all(
      pendingIndices.map(async (lineIdx, pos) => {
        if (resolvedLines[lineIdx]) return;
        const { translation } = await suggestFactoryKoreanTranslation(
          pendingTexts[pos],
          glossaryEntries
        );
        resolvedLines[lineIdx] = translation.replace(/\s*\n\s*/g, ' ').trim();
      })
    );
  }

  return resolvedLines.join('\n');
}

/**
 * Splits a multiline overtime reason pair by line and saves ONLY brand-new lines individually
 * to `overtime_glossary` as `is_verified = false` with `targetGroups`.
 * Existing entries (especially verified ones) are left completely untouched.
 */
export async function saveNewMultilineGlossaryLines(params: {
  reasonVi: string;
  reasonKr: string;
  existingEntries: OvertimeGlossaryEntry[];
  targetGroups?: string[];
}): Promise<{
  entries: OvertimeGlossaryEntry[];
  insertedCount: number;
}> {
  const { toInsert } = planMultilineGlossarySaves({
    reasonVi: params.reasonVi,
    reasonKr: params.reasonKr,
    existingEntries: params.existingEntries,
  });

  if (toInsert.length === 0) {
    return { entries: params.existingEntries, insertedCount: 0 };
  }

  let runningEntries = params.existingEntries;
  let insertedCount = 0;

  for (const item of toInsert) {
    let resolvedKr = item.reasonKr.trim();
    if (!resolvedKr) {
      resolvedKr = (
        await translateMultilineKorean(item.reasonVi, runningEntries)
      )
        .replace(/\s*\n\s*/g, ' ')
        .trim();
    }
    if (!resolvedKr) continue;

    const result = await upsertOvertimeGlossaryEntry(item.reasonVi, resolvedKr, {
      isVerified: false,
      targetGroups: params.targetGroups,
      skipIfActiveExists: true,
    });
    runningEntries = result.entries;
    if (!result.isUpdate && result.savedEntry) {
      insertedCount += 1;
    }
  }

  return { entries: runningEntries, insertedCount };
}

/**
 * Saves brand-new lines from both a group overtime reason and any individual custom reasons
 * into `overtime_glossary` one sentence per entry (`is_verified = false`), leaving all existing entries untouched.
 */
export async function saveBlockAndCustomReasonsToGlossary(params: {
  groupReasonVi: string;
  groupReasonKr: string;
  groupTargetGroups?: string[];
  customReasons?: Array<{
    reasonVi: string;
    reasonKr: string;
    targetGroups?: string[];
  }>;
  existingEntries: OvertimeGlossaryEntry[];
}): Promise<OvertimeGlossaryEntry[]> {
  let runningEntries = params.existingEntries;

  const groupResult = await saveNewMultilineGlossaryLines({
    reasonVi: params.groupReasonVi,
    reasonKr: params.groupReasonKr,
    existingEntries: runningEntries,
    targetGroups: params.groupTargetGroups,
  });
  runningEntries = groupResult.entries;

  for (const custom of params.customReasons || []) {
    if (!custom.reasonVi?.trim()) continue;
    const customResult = await saveNewMultilineGlossaryLines({
      reasonVi: custom.reasonVi,
      reasonKr: custom.reasonKr,
      existingEntries: runningEntries,
      targetGroups:
        custom.targetGroups && custom.targetGroups.length > 0
          ? custom.targetGroups
          : params.groupTargetGroups,
    });
    runningEntries = customResult.entries;
  }

  return runningEntries;
}
