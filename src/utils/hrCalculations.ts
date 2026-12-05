import {
  DashboardKPIs,
  DepartmentGroup,
  DistributionItem,
  Employee,
  EmployeeAnnualMatrixRow,
  LeaveAccrualMode,
  LeaveBalanceRecord,
  LeavePolicyConfig,
  LeaveRecord,
  LeaveRecordType,
  MonthCellData,
} from '../types/hr';
import { formatCommuneProvinceAddress } from './vnAddressData';
import {
  AttendanceSymbol,
  AttendanceSymbolColor,
  calculateMonthlyEffectiveWorkdays,
  DEFAULT_ATTENDANCE_SYMBOLS,
  resolveSymbolForLeaveRecord,
} from './attendanceSymbolsLogic';
import { doesLeaveRecordMatchYearMonth } from './leaveFilterLogic';
import { loadSavedThemeConfig } from './themeManager';

export const LEAVE_TYPE_META: Record<
  LeaveRecordType,
  { label: string; shortLabel: string; unit: 'ngày' | 'giờ'; color: string; bgLight: string; textColor: string }
> = {
  annual_leave: {
    label: 'Nghỉ phép năm',
    shortLabel: 'Phép năm',
    unit: 'ngày',
    color: '#0D9488',
    bgLight: '#F0FDFA',
    textColor: '#0F766E',
  },
  unpaid_leave: {
    label: 'Nghỉ không lương',
    shortLabel: 'Không lương',
    unit: 'ngày',
    color: '#D97706',
    bgLight: '#FFFBEB',
    textColor: '#B45309',
  },
  regime_leave: {
    label: 'Nghỉ chế độ (Ốm/Thai sản/Hiếu hỷ)',
    shortLabel: 'Chế độ',
    unit: 'ngày',
    color: '#0284C7',
    bgLight: '#F0F9FF',
    textColor: '#0369A1',
  },
  late_early: {
    label: 'Đi muộn',
    shortLabel: 'Đi muộn',
    unit: 'giờ',
    color: '#EF4444',
    bgLight: '#FEF2F2',
    textColor: '#DC2626',
  },
};

/**
- Formats YYYY-MM-DD or DD/MM/YYYY to DD/MM/YYYY for Vietnamese display
 */
export function formatDateVN(dateStr?: string | null): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return '';
  const { dateFormat } = loadSavedThemeConfig();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return dateFormat === 'YYYY-MM-DD'
      ? `${yyyy}-${mm}-${dd}`
      : `${dd}/${mm}/${yyyy}`;
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    return dateFormat === 'YYYY-MM-DD'
      ? `${yyyy}-${mm}-${dd}`
      : `${dd}/${mm}/${yyyy}`;
  }
  return trimmed;
}

/**
- Parses a date string (YYYY-MM-DD or DD/MM/YYYY) into a UTC timestamp for accurate sorting.
- Returns null if the string is empty or invalid so empty dates can be pushed to the bottom.
 */
export function parseComparableDate(raw?: string | null): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || s === '-' || s === '—') return null;

  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }

  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  }

  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

export type EmployeeSortField =
  | 'employeeCode'
  | 'fullName'
  | 'dob'
  | 'gender'
  | 'cccdDate'
  | 'department'
  | 'position'
  | 'address'
  | 'joinDate'
  | 'status'
  | null;

export type SortDirection = 'asc' | 'desc' | null;

export const DEPARTMENT_PRIORITY_ORDER: string[] = [
  'quản lý chung',
  'jig/auto 2',
  'me',
  'auto 1',
  'pe',
  'st',
  'document',
  'iot',
];

export const POSITION_PRIORITY_ORDER: string[] = [
  'trưởng bộ phận',
  'trưởng nhóm',
  'phó nhóm',
  'nhân viên',
];

const DEPT_PRIORITY_STORAGE_KEY = 'hr_pro_dept_priority_order_v1';
const POS_PRIORITY_STORAGE_KEY = 'hr_pro_pos_priority_order_v1';

function normalizeDeptKey(val?: string | null): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ');
}

function normalizePosKey(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

let customDepartmentOrder: string[] | null = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DEPT_PRIORITY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((s) => normalizeDeptKey(String(s))).filter(Boolean);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
})();

let customPositionOrder: string[] | null = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(POS_PRIORITY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((s) => normalizePosKey(String(s))).filter(Boolean);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
})();

export function setCustomDepartmentPriorityOrder(
  orderedNames: string[] | null
): void {
  if (!orderedNames || orderedNames.length === 0) {
    customDepartmentOrder = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(DEPT_PRIORITY_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
    return;
  }

  customDepartmentOrder = orderedNames
    .map((s) => normalizeDeptKey(s))
    .filter(Boolean);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        DEPT_PRIORITY_STORAGE_KEY,
        JSON.stringify(customDepartmentOrder)
      );
    }
  } catch {
    // Ignore
  }
}

export function setCustomPositionPriorityOrder(
  orderedNames: string[] | null
): void {
  if (!orderedNames || orderedNames.length === 0) {
    customPositionOrder = null;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(POS_PRIORITY_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
    return;
  }

  customPositionOrder = orderedNames
    .map((s) => normalizePosKey(s))
    .filter(Boolean);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        POS_PRIORITY_STORAGE_KEY,
        JSON.stringify(customPositionOrder)
      );
    }
  } catch {
    // Ignore
  }
}

export function getDepartmentPriorityRank(department?: string | null): number {
  const clean = normalizeDeptKey(department);
  if (!clean || clean === '-' || clean === '—') {
    return 999; // Chưa phân nhóm xếp ở cuối cùng
  }

  if (customDepartmentOrder && customDepartmentOrder.length > 0) {
    const customIdx = customDepartmentOrder.indexOf(clean);
    if (customIdx !== -1) {
      return customIdx;
    }
  }

  const idx = DEPARTMENT_PRIORITY_ORDER.indexOf(clean);
  if (idx !== -1) {
    return customDepartmentOrder && customDepartmentOrder.length > 0
      ? customDepartmentOrder.length + idx
      : idx;
  }
  return 100; // Các nhóm mới phát sinh xếp tiếp ngay sau các nhóm đã cấu hình
}

export function getPositionPriorityRank(position?: string | null): number {
  const clean = normalizePosKey(position);
  if (!clean || clean === '-' || clean === '—') return 99;

  if (customPositionOrder && customPositionOrder.length > 0) {
    const exactIdx = customPositionOrder.indexOf(clean);
    if (exactIdx !== -1) {
      return exactIdx + 1;
    }
    const partialIdx = customPositionOrder.findIndex(
      (p) => p && clean.includes(p)
    );
    if (partialIdx !== -1) {
      return partialIdx + 1;
    }
  }

  const offset =
    customPositionOrder && customPositionOrder.length > 0
      ? customPositionOrder.length
      : 0;
  if (clean.includes('trưởng bộ phận')) return offset + 1;
  if (clean.includes('trưởng nhóm')) return offset + 2;
  if (clean.includes('phó nhóm') || clean.includes('phó bộ phận'))
    return offset + 3;
  if (clean.includes('nhân viên')) return offset + 4;
  return offset + 5;
}

export function compareEmployeesByDefaultPriority(
  a: Employee,
  b: Employee
): number {
  // Tầng 1: Thứ tự ưu tiên Nhóm / Bộ phận
  // Quản lý chung > JIG/AUTO 2 > ME > AUTO 1 > PE > ST > DOCUMENT > IOT (hoặc theo thứ tự Kéo thả trong Cài đặt)
  const deptRankA = getDepartmentPriorityRank(a.department);
  const deptRankB = getDepartmentPriorityRank(b.department);
  if (deptRankA !== deptRankB) {
    return deptRankA - deptRankB;
  }

  // Nếu cả 2 cùng thuộc nhóm mới phát sinh (rank 100), xếp theo tên nhóm A-Z
  if (deptRankA === 100) {
    const deptCmp = (a.department || '').localeCompare(
      b.department || '',
      'vi',
      { sensitivity: 'base', numeric: true }
    );
    if (deptCmp !== 0) return deptCmp;
  }

  // Tầng 2: Thứ tự ưu tiên Chức vụ trong cùng 1 Nhóm
  // Trưởng bộ phận > Trưởng nhóm > Phó nhóm > Nhân viên
  const posRankA = getPositionPriorityRank(a.position);
  const posRankB = getPositionPriorityRank(b.position);
  if (posRankA !== posRankB) {
    return posRankA - posRankB;
  }

  // Tầng 3: Cùng chức vụ thì xếp theo Mã nhân viên tăng dần
  return (a.employeeCode || '').localeCompare(b.employeeCode || '', 'vi', {
    numeric: true,
    sensitivity: 'base',
  });
}

/**
- Sorts employees by the specified column and direction.
- When field or direction is null, sorts by the 2-tier default priority (Department > Position > EmployeeCode).
- Empty values ("", null, undefined, "-") are ALWAYS pushed to the bottom of the list when sorting a specific column.
 */
export function sortEmployees(
  employees: Employee[],
  field: EmployeeSortField,
  direction: SortDirection
): Employee[] {
  if (!field || !direction) {
    return [...employees].sort(compareEmployeesByDefaultPriority);
  }

  const factor = direction === 'asc' ? 1 : -1;

  return [...employees].sort((a, b) => {
    if (field === 'joinDate' || field === 'dob' || field === 'cccdDate') {
      const tA = parseComparableDate(a[field]);
      const tB = parseComparableDate(b[field]);
      if (tA === null && tB === null) {
        return compareEmployeesByDefaultPriority(a, b);
      }
      if (tA === null) return 1; // Push empty to bottom
      if (tB === null) return -1; // Push empty to bottom
      if (tA !== tB) return (tA - tB) * factor;
      return compareEmployeesByDefaultPriority(a, b);
    }

    if (field === 'department') {
      const rankA = getDepartmentPriorityRank(a.department);
      const rankB = getDepartmentPriorityRank(b.department);
      if (rankA === 999 && rankB === 999) {
        return compareEmployeesByDefaultPriority(a, b);
      }
      if (rankA === 999) return 1; // Push empty to bottom
      if (rankB === 999) return -1; // Push empty to bottom
      if (rankA !== rankB) return (rankA - rankB) * factor;
      const cmpDept = (a.department || '').localeCompare(
        b.department || '',
        'vi',
        {
          numeric: true,
          sensitivity: 'base',
        }
      );
      if (cmpDept !== 0) return cmpDept * factor;
      return compareEmployeesByDefaultPriority(a, b);
    }

    if (field === 'position') {
      const rankA = getPositionPriorityRank(a.position);
      const rankB = getPositionPriorityRank(b.position);
      if (rankA === 99 && rankB === 99) {
        return compareEmployeesByDefaultPriority(a, b);
      }
      if (rankA === 99) return 1; // Push empty to bottom
      if (rankB === 99) return -1; // Push empty to bottom
      if (rankA !== rankB) return (rankA - rankB) * factor;
      const cmpPos = (a.position || '').localeCompare(b.position || '', 'vi', {
        numeric: true,
        sensitivity: 'base',
      });
      if (cmpPos !== 0) return cmpPos * factor;
      return compareEmployeesByDefaultPriority(a, b);
    }

    const rawA =
      field === 'address'
        ? formatCommuneProvinceAddress(a.address)
        : (a[field] || '').toString().trim();
    const rawB =
      field === 'address'
        ? formatCommuneProvinceAddress(b.address)
        : (b[field] || '').toString().trim();
    const emptyA = !rawA || rawA === '-' || rawA === '—';
    const emptyB = !rawB || rawB === '-' || rawB === '—';

    if (emptyA && emptyB) {
      return compareEmployeesByDefaultPriority(a, b);
    }
    if (emptyA) return 1; // Always push empty to bottom
    if (emptyB) return -1; // Always push empty to bottom

    const cmp = rawA.localeCompare(rawB, 'vi', {
      numeric: true,
      sensitivity: 'base',
    });
    if (cmp !== 0) return cmp * factor;

    return compareEmployeesByDefaultPriority(a, b);
  });
}

/**
- Parses year and month (1..12) from YYYY-MM-DD or DD/MM/YYYY
 */
export function getYearMonth(dateStr: string): { year: number; month: number } {
  const s = (dateStr || '').trim();
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return { year: Number(dmy[3]) || 2026, month: Number(dmy[2]) || 1 };
  }
  const ymd = s.match(/^(\d{4})[/-](\d{1,2})/);
  if (ymd) {
    return { year: Number(ymd[1]) || 2026, month: Number(ymd[2]) || 1 };
  }
  const [y, m] = s.split('-').map(Number);
  return { year: y || 2026, month: m || 1 };
}

/**
- Checks if a date YYYY-MM-DD falls within [startDate, endDate] inclusive
 */
export function isDateInRange(targetDate: string, startDate: string, endDate: string): boolean {
  return targetDate >= startDate && targetDate <= endDate;
}

const LEAVE_POLICY_STORAGE_KEY = 'hr_pro_leave_policy_v1';
const LEAVE_BALANCES_STORAGE_KEY = 'hr_pro_leave_balances_v1';

// In-memory fallback so unit tests in Node (without window.localStorage) work seamlessly
let inMemoryLeaveBalances: Record<string, LeaveBalanceRecord> = {};

export function loadLeaveBalancesMap(
  year: number = 2026
): Record<string, LeaveBalanceRecord> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LEAVE_BALANCES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, LeaveBalanceRecord>;
        if (parsed && typeof parsed === 'object') {
          let migrated = false;
          for (const key of Object.keys(parsed)) {
            const entry = parsed[key];
            if (
              entry &&
              Array.isArray(entry.baselineNovRecordIds) &&
              entry.baselineNovRecordIds.length > 0
            ) {
              entry.baselineNovRecordIds = [];
              migrated = true;
            }
          }
          if (migrated) {
            window.localStorage.setItem(
              LEAVE_BALANCES_STORAGE_KEY,
              JSON.stringify(parsed)
            );
          }
          inMemoryLeaveBalances = parsed;
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const result: Record<string, LeaveBalanceRecord> = {};
  for (const [k, v] of Object.entries(inMemoryLeaveBalances)) {
    if (v && v.year === year && v.employeeCode) {
      result[v.employeeCode.trim().toUpperCase()] = v;
      if (v.employeeId) {
        result[v.employeeId.trim()] = v;
      }
    } else if (k.startsWith(`${year}_`) && v) {
      result[k.slice(`${year}_`.length).toUpperCase()] = v;
      if (v.employeeId) {
        result[v.employeeId.trim()] = v;
      }
    }
  }
  return result;
}

export function saveLeaveBalancesBatch(
  entries: Array<{
    employeeCode: string;
    employeeId?: string;
    fullName: string;
    carried_over: number;
    used_leave: number;
    cutoffDate?: string;
  }>,
  _existingRecords: LeaveRecord[] = [],
  year: number = 2026
): Record<string, LeaveBalanceRecord> {
  const currentAll: Record<string, LeaveBalanceRecord> = {
    ...inMemoryLeaveBalances,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LEAVE_BALANCES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Object.assign(currentAll, parsed);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const nowIso = new Date().toISOString();

  for (const item of entries) {
    const code = item.employeeCode.trim().toUpperCase();
    if (!code) continue;
    const cutoffDate = item.cutoffDate || `${year}-10-31`;

    // `used_leave` là số ngày đã nghỉ chốt đến 31/10.
    // Tất cả các đơn nghỉ phép năm phát sinh từ 01/11 trở đi (dù nhập trước hay sau khi import file chốt)
    // đều luôn được cộng dồn vào cột [Đã nghỉ].
    const record: LeaveBalanceRecord = {
      employeeCode: code,
      employeeId: item.employeeId,
      fullName: item.fullName,
      year,
      carried_over: Number(Number(item.carried_over || 0).toFixed(2)),
      used_leave: Number(Number(item.used_leave || 0).toFixed(2)),
      cutoffDate,
      baselineNovRecordIds: [],
      updatedAt: nowIso,
    };

    currentAll[`${year}_${code}`] = record;
  }

  inMemoryLeaveBalances = currentAll;

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        LEAVE_BALANCES_STORAGE_KEY,
        JSON.stringify(currentAll)
      );
    }
  } catch {
    // Ignore storage write errors
  }

  // Ensure monthly accrual + allowCarryOver is active for Go-Live mid/late year equation
  saveLeavePolicyConfig({
    accrualMode: 'monthly',
    allowCarryOver: true,
  });

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('hr-leave-balances-change', {
          detail: loadLeaveBalancesMap(year),
        })
      );
    }
  } catch {
    // Ignore event errors
  }

  return loadLeaveBalancesMap(year);
}

export function clearLeaveBalancesStorage(): void {
  inMemoryLeaveBalances = {};
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEAVE_BALANCES_STORAGE_KEY);
      window.dispatchEvent(
        new CustomEvent('hr-leave-balances-change', { detail: {} })
      );
    }
  } catch {
    // Ignore errors
  }
}

function matchesEmployee(
  rId?: string | null,
  emp?: Employee,
  balanceRec?: LeaveBalanceRecord
): boolean {
  if (!rId || !emp) return false;
  const a = rId.trim();
  const id = (emp.id || '').trim();
  const code = (emp.employeeCode || '').trim();
  const balEmpId = (balanceRec?.employeeId || '').trim();
  return (
    a === id ||
    a.toUpperCase() === code.toUpperCase() ||
    (Boolean(balEmpId) && a === balEmpId)
  );
}

function isAfterCutoff(startDateStr?: string | null, cutoffDateStr?: string | null): boolean {
  if (!startDateStr || !cutoffDateStr) return false;
  const t1 = parseComparableDate(startDateStr);
  const t2 = parseComparableDate(cutoffDateStr);
  if (t1 !== null && t2 !== null) {
    return t1 > t2;
  }
  return startDateStr > cutoffDateStr;
}

/**
- Quét và đồng bộ hồi tố (Retroactive Data Sync):
- Tính TỔNG số ngày nghỉ phép năm (annual_leave) đã tồn tại từ cơ sở dữ liệu
- cộng với số chốt đầu kỳ (đến 31/10) để cho ra số [Đã nghỉ] chính xác tuyệt đối.
 */
const OPENING_BALANCE_ANCHOR_YEAR = 2026;

export function performRetroactiveLeaveScanAndSync(
  employees: Employee[],
  records: LeaveRecord[],
  year: number = new Date().getFullYear()
): Record<string, number> {
  const map = loadLeaveBalancesMap(year);
  const result: Record<string, number> = {};
  const appliesEmployeeOpeningFields = year === OPENING_BALANCE_ANCHOR_YEAR;

  for (const emp of employees) {
    const code = (emp.employeeCode || '').trim().toUpperCase();
    const empId = (emp.id || '').trim();
    if (!code && !empId) continue;

    const balanceRec = (code ? map[code] : undefined) || (empId ? map[empId] : undefined);
    const hasOpening =
      Boolean(balanceRec) ||
      (appliesEmployeeOpeningFields && typeof emp.openingUsedLeave === 'number');
    const baseUsed = balanceRec
      ? Number(balanceRec.used_leave || 0)
      : appliesEmployeeOpeningFields && typeof emp.openingUsedLeave === 'number'
      ? Number(emp.openingUsedLeave || 0)
      : 0;

    const cutoffDate = balanceRec?.cutoffDate || `${year}-10-31`;

    const scannedUsed = records
      .filter((r) => {
        if (
          !matchesEmployee(r.employeeId, emp, balanceRec) ||
          r.type !== 'annual_leave'
        ) {
          return false;
        }
        const { year: rYear, month: rMonth } = getYearMonth(r.startDate);
        if (rYear !== year) return false;
        return hasOpening
          ? rMonth >= 11 || isAfterCutoff(r.startDate, cutoffDate)
          : true;
      })
      .reduce((sum, r) => Number((sum + Number(r.amount || 0)).toFixed(2)), 0);

    const totalUsed = Number((baseUsed + scannedUsed).toFixed(2));
    if (code) result[code] = totalUsed;
  }

  return result;
}

export function loadLeavePolicyConfig(): LeavePolicyConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LEAVE_POLICY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const accrualMode: LeaveAccrualMode =
          parsed?.accrualMode === 'monthly' ? 'monthly' : 'upfront';
        const allowCarryOver =
          typeof parsed?.allowCarryOver === 'boolean'
            ? parsed.allowCarryOver
            : true;
        return { accrualMode, allowCarryOver };
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    accrualMode: 'monthly',
    allowCarryOver: true,
  };
}

export function saveLeavePolicyConfig(config: LeavePolicyConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        LEAVE_POLICY_STORAGE_KEY,
        JSON.stringify(config)
      );
      window.dispatchEvent(
        new CustomEvent('hr-leave-policy-change', { detail: config })
      );
    }
  } catch {
    // Ignore storage write errors
  }
}

function parseDatePartsYMD(
  raw?: string | Date | null
): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    return {
      year: raw.getFullYear(),
      month: raw.getMonth() + 1,
      day: raw.getDate(),
    };
  }
  const s = String(raw).trim();
  if (!s || s === '-' || s === '—') return null;

  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    return {
      day: Number(dmy[1]) || 1,
      month: Number(dmy[2]) || 1,
      year: Number(dmy[3]) || 2026,
    };
  }

  const ymd = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (ymd) {
    return {
      year: Number(ymd[1]) || 2026,
      month: Number(ymd[2]) || 1,
      day: Number(ymd[3]) || 1,
    };
  }

  return null;
}

export function resolveEffectiveAccrualMonth(
  targetYear: number,
  explicitUpToMonth?: number,
  referenceNow: Date = new Date()
): number {
  if (
    typeof explicitUpToMonth === 'number' &&
    Number.isFinite(explicitUpToMonth)
  ) {
    return Math.max(1, Math.min(12, Math.trunc(explicitUpToMonth)));
  }
  const nowYear = referenceNow.getFullYear();
  const nowMonth = referenceNow.getMonth() + 1;
  if (targetYear === nowYear) {
    return Math.max(1, Math.min(12, nowMonth));
  }
  return 12;
}

/**
- Tính số năm và số tháng thâm niên làm việc trọn vẹn tính từ `join_date` đến `referenceDate` (mặc định thời gian thực hệ thống).
 */
export function calculateSeniorityBreakdown(
  join_date?: string | Date | null,
  referenceDate: string | Date = new Date()
): {
  years: number;
  months: number;
  totalMonths: number;
  isValid: boolean;
} {
  const joinParts = parseDatePartsYMD(join_date);
  const now = new Date();
  const refParts = parseDatePartsYMD(referenceDate) || {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };

  if (!joinParts) {
    return { years: 0, months: 0, totalMonths: 0, isValid: false };
  }

  let totalMonths =
    (refParts.year - joinParts.year) * 12 + (refParts.month - joinParts.month);
  if (refParts.day < joinParts.day) {
    totalMonths -= 1;
  }

  if (totalMonths < 0) {
    return { years: 0, months: 0, totalMonths: 0, isValid: true };
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  return { years, months, totalMonths, isValid: true };
}

/**
- Hàm 1: Tính Thâm niên hiển thị (`calculateSeniorityText`)
- - Dưới 1 năm trả về số tháng (VD: `5 tháng`)
- - Từ 1 năm trở lên trả về số năm và tháng (VD: `5 năm 2 tháng`)
 */
export function calculateSeniorityText(
  join_date?: string | Date | null,
  referenceDate: string | Date = new Date()
): string {
  const { years, months, isValid } = calculateSeniorityBreakdown(
    join_date,
    referenceDate
  );
  if (!isValid) return '-';

  if (years < 1) {
    return `${Math.max(1, months)} tháng`;
  }

  if (months === 0) {
    return `${years} năm`;
  }

  return `${years} năm ${months} tháng`;
}

/**
- Hàm 2: Tính Phép định mức theo thâm niên (`calculateTotalQuota`)
- - Luật Lao động: Cứ đủ 5 năm làm việc cộng thêm 1 ngày phép (`bonus_leave = Math.floor(years / 5)`)
- - Output: `base_quota + bonus_leave`
 */
export function calculateTotalQuota(
  join_date?: string | Date | null,
  base_quota: number = 12,
  referenceDate: string | Date = new Date()
): number {
  const { years, isValid } = calculateSeniorityBreakdown(
    join_date,
    referenceDate
  );
  const bonus_leave = isValid ? Math.floor(Math.max(0, years) / 5) : 0;
  return base_quota + bonus_leave;
}

/**
- Calculates Leave Accrual & Carryover breakdown for an employee:
- Tổng quỹ phép = [Tích lũy năm nay] + [Tồn năm trước]
- Còn lại = [Tổng quỹ phép] - [Đã nghỉ (Chốt đầu kỳ đến 31/10 + phát sinh mới từ 01/11 trở đi)]
 */
export function calculateLeaveAccrualBreakdown(
  employee: Employee,
  records: LeaveRecord[],
  year: number,
  upToMonth?: number,
  policyOverride?: LeavePolicyConfig,
  defaultQuotaFallback: number = 12,
  balancesMapOverride?: Record<string, LeaveBalanceRecord>,
  referenceNow: Date = new Date()
): {
  baseQuota: number;
  bonusLeave: number;
  annualQuota: number;
  seniorityText: string;
  accruedLeaveDays: number;
  carriedOverLeaveDays: number;
  totalLeaveFund: number;
  usedAnnualLeaveDays: number;
  remainingAnnualLeave: number;
  hasOpeningBalance?: boolean;
} {
  const policy = policyOverride || loadLeavePolicyConfig();
  const clampedMonth = resolveEffectiveAccrualMonth(
    year,
    upToMonth,
    referenceNow
  );
  const balancesMap = balancesMapOverride || loadLeaveBalancesMap(year);
  const empCodeKey = (employee.employeeCode || '').trim().toUpperCase();
  const empIdKey = (employee.id || '').trim();
  const rawBalanceRec =
    (empCodeKey ? balancesMap[empCodeKey] : undefined) ||
    (empIdKey ? balancesMap[empIdKey] : undefined);
  const balanceRec =
    rawBalanceRec && rawBalanceRec.year === year ? rawBalanceRec : undefined;
  const appliesEmployeeOpeningFields = year === OPENING_BALANCE_ANCHOR_YEAR;
  const hasOpeningBalance =
    Boolean(balanceRec) ||
    (appliesEmployeeOpeningFields && typeof employee.openingUsedLeave === 'number');

  const baseQuota = hasOpeningBalance
    ? defaultQuotaFallback || 12
    : typeof employee.standardAnnualLeave === 'number' &&
        employee.standardAnnualLeave > 0
      ? employee.standardAnnualLeave
      : defaultQuotaFallback || 12;

  const rawJoinDate =
    employee.join_date || employee.joinDate || balanceRec?.join_date || '';
  const isCurrentRealTimeMonth =
    year === referenceNow.getFullYear() &&
    clampedMonth === referenceNow.getMonth() + 1;
  const referenceDateObj: Date = isCurrentRealTimeMonth
    ? referenceNow
    : new Date(year, clampedMonth, 0);
  const seniorityInfo = calculateSeniorityBreakdown(
    rawJoinDate,
    referenceDateObj
  );
  const bonusLeave = seniorityInfo.isValid
    ? Math.floor(Math.max(0, seniorityInfo.years) / 5)
    : 0;
  const quota = calculateTotalQuota(rawJoinDate, baseQuota, referenceDateObj);
  const seniorityText = calculateSeniorityText(rawJoinDate, referenceDateObj);

  // 1. Tính Phép tích lũy năm nay (Theo tháng & Áp dụng Quy tắc 2 tháng thử việc)
  let accruedLeaveDays = quota;
  if (policy.accrualMode === 'monthly') {
    let workingMonthsInYear = clampedMonth;
    let isProbation = false;

    // Tính toán số tháng làm việc dựa trên ngày vào công ty
    if (rawJoinDate && rawJoinDate.trim() && rawJoinDate.trim() !== '-') {
      const { year: joinYear, month: joinMonth } = getYearMonth(rawJoinDate);
      if (joinYear > year) {
        workingMonthsInYear = 0;
      } else if (joinYear === year) {
        workingMonthsInYear = Math.max(0, clampedMonth - joinMonth + 1);
        
        // QUY TẮC THỬ VIỆC: Mới vào trong năm nay và làm <= 2 tháng
        if (workingMonthsInYear <= 2) {
          isProbation = true;
        }
      } else {
        workingMonthsInYear = clampedMonth;
        // Nếu nhân sự mới vào cuối năm trước (VD: tháng 12/2026) và sang đầu năm mới vẫn trong 2 tháng thử việc
        const totalMonthsSinceJoin =
          (year - joinYear) * 12 + (clampedMonth - joinMonth) + 1;
        if (totalMonthsSinceJoin <= 2) {
          isProbation = true;
        }
      }
    }

    if (isProbation) {
      // Trong thời gian thử việc: Tích lũy = 0
      accruedLeaveDays = 0;
    } else {
      // Đã qua thử việc (hoặc làm từ các năm trước): 
      // Tính bình thường theo số tháng (Tự động cộng dồn hồi tố cả 2 tháng thử việc)
      const baseAccrued = Number(((baseQuota / 12) * workingMonthsInYear).toFixed(2));
      accruedLeaveDays = workingMonthsInYear > 0 ? Number((baseAccrued + bonusLeave).toFixed(2)) : 0;
    }
  }
  // 2. Tính Phép năm cũ dồn sang (Tồn năm trước - carried_over)
  let carriedOverLeaveDays = 0;
  if (balanceRec) {
    carriedOverLeaveDays = policy.allowCarryOver
      ? Number(balanceRec.carried_over.toFixed(2))
      : 0;
  } else if (policy.allowCarryOver) {
    if (
      appliesEmployeeOpeningFields &&
      typeof employee.carriedOverLeave === 'number' &&
      !Number.isNaN(employee.carriedOverLeave)
    ) {
      carriedOverLeaveDays = Number(employee.carriedOverLeave.toFixed(2));
    } else {
      const prevYear = year - 1;
      const parsedJoin =
        rawJoinDate && rawJoinDate.trim() && rawJoinDate.trim() !== '-'
          ? getYearMonth(rawJoinDate)
          : null;
      const joinedAfterPrevYear = Boolean(
        parsedJoin && parsedJoin.year > prevYear
      );

      if (!joinedAfterPrevYear) {
        if (year > OPENING_BALANCE_ANCHOR_YEAR) {
          // Sang năm mới (VD: 2027): lấy chính xác số phép "Còn lại" thực tế của cuối năm trước (year - 1, tháng 12)
          const prevBreakdown = calculateLeaveAccrualBreakdown(
            employee,
            records,
            prevYear,
            12,
            policy,
            defaultQuotaFallback,
            undefined,
            referenceNow
          );
          carriedOverLeaveDays = Math.max(
            0,
            Number(prevBreakdown.remainingAnnualLeave.toFixed(2))
          );
        } else {
          // Với năm <= 2026 chưa chốt tay: chỉ tính chuyển giao nếu có đơn phép năm ở năm trước
          const hasPrevYearRecords = records.some((r) => {
            if (
              !matchesEmployee(r.employeeId, employee, balanceRec) ||
              r.type !== 'annual_leave'
            ) {
              return false;
            }
            return getYearMonth(r.startDate).year === prevYear;
          });
          if (hasPrevYearRecords) {
            const prevBreakdown = calculateLeaveAccrualBreakdown(
              employee,
              records,
              prevYear,
              12,
              policy,
              defaultQuotaFallback,
              undefined,
              referenceNow
            );
            carriedOverLeaveDays = Math.max(
              0,
              Number(prevBreakdown.remainingAnnualLeave.toFixed(2))
            );
          }
        }
      }
    }
  }

  // 3. Tổng quỹ phép = [Tích lũy năm nay] + [Tồn năm trước]
  const totalLeaveFund = Number(
    (accruedLeaveDays + carriedOverLeaveDays).toFixed(2)
  );

  // 4. Tính Số đã nghỉ (used_leave) theo cơ chế Dynamic Aggregation:
  // - Nếu đã Chốt số dư đầu kỳ cho đúng năm `year` (hoặc `openingUsedLeave` ở năm chốt 2026):
  //   lấy số dư chốt đến 31/10 + các đơn nghỉ phép năm phát sinh sau ngày chốt trong năm `year`
  // - Sang năm mới (VD: 2027): reset sạch về 0, chỉ cộng các đơn `annual_leave` phát sinh trong năm `year`
  let usedAnnualLeaveDays = 0;
  if (
    balanceRec ||
    (appliesEmployeeOpeningFields && typeof employee.openingUsedLeave === 'number')
  ) {
    const baseUsed = balanceRec
      ? Number(balanceRec.used_leave || 0)
      : Number(employee.openingUsedLeave || 0);
    const cutoffDate = balanceRec?.cutoffDate || `${year}-10-31`;

    const postCutoffUsed = records
      .filter((r) => {
        if (
          !matchesEmployee(r.employeeId, employee, balanceRec) ||
          r.type !== 'annual_leave' // <-- LỌC CHỈ TÍNH PHÉP NĂM
        ) {
          return false;
        }
        const { year: rYear, month: rMonth } = getYearMonth(r.startDate);
        return (
          rYear === year &&
          (rMonth >= 11 || isAfterCutoff(r.startDate, cutoffDate))
        );
      })
      .reduce((sum, r) => Number((sum + Number(r.amount || 0)).toFixed(2)), 0);

    usedAnnualLeaveDays = Number((baseUsed + postCutoffUsed).toFixed(2));
  } else {
    usedAnnualLeaveDays = records
      .filter((r) => {
        if (!matchesEmployee(r.employeeId, employee) || r.type !== 'annual_leave') { // <-- LỌC CHỈ TÍNH PHÉP NĂM
          return false;
        }
        const { year: rYear, month: rMonth } = getYearMonth(r.startDate);
        return rYear === year && rMonth <= clampedMonth;
      })
      .reduce((sum, r) => Number((sum + Number(r.amount || 0)).toFixed(2)), 0);
  }

  // 5. Còn lại = [Tổng quỹ phép] - [Đã nghỉ]
  // Thêm Math.max(0, ...) để ngăn không cho âm
  const calculatedRemaining = totalLeaveFund - usedAnnualLeaveDays;
  const remainingAnnualLeave = Math.max(0, Number(calculatedRemaining.toFixed(2)));

  return {
    baseQuota,
    bonusLeave,
    annualQuota: quota,
    seniorityText,
    accruedLeaveDays,
    carriedOverLeaveDays,
    totalLeaveFund,
    usedAnnualLeaveDays,
    remainingAnnualLeave,
    hasOpeningBalance,
  };
}

/**
- Builds the 12-month Annual Matrix Report rows for a given year and optional department filter
 */
export function calculateAnnualMatrixReport(
  employees: Employee[],
  records: LeaveRecord[],
  year: number,
  departmentFilter: string = 'ALL',
  policyOverride?: LeavePolicyConfig,
  upToMonth?: number,
  referenceNow: Date = new Date()
): EmployeeAnnualMatrixRow[] {
  const policy = policyOverride || loadLeavePolicyConfig();
  const effectiveUpToMonth = resolveEffectiveAccrualMonth(
    year,
    upToMonth,
    referenceNow
  );
  const filteredEmployees =
    departmentFilter === 'ALL'
      ? employees
      : employees.filter((e) => e.department === departmentFilter);

  return filteredEmployees.map((employee) => {
    const months: Record<number, MonthCellData> = {};
    for (let m = 1; m <= 12; m++) {
      months[m] = {
        month: m,
        annualLeaveDays: 0,
        unpaidLeaveDays: 0,
        regimeLeaveDays: 0,
        lateHours: 0,
        lateCount: 0,
        records: [],
      };
    }

    let totalAnnualUsed = 0;
    let totalUnpaidDays = 0;
    let totalRegimeDays = 0;
    let totalLateHours = 0;
    let totalLateCount = 0;

    const empRecords = records.filter((r) => {
      if (r.employeeId !== employee.id) return false;
      const { year: rYear } = getYearMonth(r.startDate);
      return rYear === year;
    });

    for (const rec of empRecords) {
      const { month } = getYearMonth(rec.startDate);
      const cell = months[month];
      if (!cell) continue;

      cell.records.push(rec);

      if (rec.type === 'annual_leave') {
        cell.annualLeaveDays = Number((cell.annualLeaveDays + rec.amount).toFixed(2));
        totalAnnualUsed = Number((totalAnnualUsed + rec.amount).toFixed(2));
      } else if (rec.type === 'unpaid_leave') {
        cell.unpaidLeaveDays = Number((cell.unpaidLeaveDays + rec.amount).toFixed(2));
        totalUnpaidDays = Number((totalUnpaidDays + rec.amount).toFixed(2));
      } else if (rec.type === 'regime_leave') {
        cell.regimeLeaveDays = Number((cell.regimeLeaveDays + rec.amount).toFixed(2));
        totalRegimeDays = Number((totalRegimeDays + rec.amount).toFixed(2));
      } else if (rec.type === 'late_early') {
        cell.lateHours = Number((cell.lateHours + rec.amount).toFixed(2));
        cell.lateCount += 1;
        totalLateHours = Number((totalLateHours + rec.amount).toFixed(2));
        totalLateCount += 1;
      }
    }

    const breakdown = calculateLeaveAccrualBreakdown(
      employee,
      records,
      year,
      effectiveUpToMonth,
      policy,
      12,
      undefined,
      referenceNow
    );

    return {
      employee,
      months,
      accruedLeaveDays: breakdown.accruedLeaveDays,
      carriedOverLeaveDays: breakdown.carriedOverLeaveDays,
      totalAnnualUsed: breakdown.usedAnnualLeaveDays,
      remainingAnnualLeave: breakdown.remainingAnnualLeave,
      totalUnpaidDays,
      totalRegimeDays,
      totalLateHours,
      totalLateCount,
    };
  });
}

export interface MonthlyDayColumnMeta {
  day: number; // 1..31
  dayLabel: string; // '01'..'31'
  dateStr: string; // 'YYYY-MM-DD'
  weekdayLabel: string; // 'CN', 'T2'..'T7'
  isSunday: boolean;
  isWeekend: boolean;
  isToday: boolean;
}

export interface MonthlyDayBadge {
  id: string;
  type: LeaveRecordType;
  code: string; // Dynamic symbol code from attendance_symbols (e.g. PN, CĐ, KL, NB, ĐM)
  symbolName?: string;
  color?: AttendanceSymbolColor;
  durationText: string; // e.g. '30p', '1.5h', '3h', '1 ngày', '0.5 ngày'
  tooltip: string;
  record: LeaveRecord;
}

export interface EmployeeMonthlyAttendanceRow {
  employee: Employee;
  accruedLeaveDays: number;      // Phép tích lũy theo tháng làm việc hiện tại
  carriedOverLeaveDays: number;  // Phép năm cũ dồn sang
  usedAnnualLeaveDays: number;   // Số đã nghỉ
  remainingAnnualLeave: number;  // = accruedLeaveDays + carriedOverLeaveDays - usedAnnualLeaveDays
  monthAnnualDays: number;
  monthRegimeDays: number;
  monthAnnualAndRegimeDays: number;
  monthAnnualAndRegimeCount: number;
  monthUnpaidDays: number;
  monthUnpaidCount: number;
  monthLateHours: number;
  monthLateCount: number;
  monthEffectiveWorkdays?: number;
  standardWorkingDays?: number;
  hasAnyActivityInMonth: boolean;
  monthRecords: LeaveRecord[];
  dayBadges: Record<number, MonthlyDayBadge[]>; // day 1..daysInMonth -> badges
}

export interface MonthlyAttendanceSummaryReport {
  year: number;
  month: number;
  daysInMonth: number;
  dayColumns: MonthlyDayColumnMeta[];
  rows: EmployeeMonthlyAttendanceRow[];
  kpi: {
    totalAnnualAndRegimeDays: number;
    totalAnnualAndRegimeCount: number;
    totalUnpaidDays: number;
    totalUnpaidCount: number;
    totalLateHours: number;
    totalLateCount: number;
    employeesWithActivityCount: number;
    totalEmployeesCount: number;
  };
}

/**
- Formats late hours into a compact badge code (e.g. 0.5 -> '30p', 0.25 -> '15p', 1 -> '1h', 1.5 -> '1.5h')
 */
export function formatLateDurationBadge(hours: number): string {
  if (hours <= 0) return '0p';
  if (hours < 1) {
    return `${Math.round(hours * 60)}p`;
  }
  return `${Number(hours.toFixed(2))}h`;
}

/**
- Returns a short group/department code (e.g. PE, ST, ME, IOT, DOC, JIG 2, AUTO 1, QLC)
 */
export function getShortGroupCode(
  department?: string | null,
  groups?: DepartmentGroup[]
): string {
  const raw = (department || '').trim();
  if (!raw || raw === '-' || raw === '—') return '-';

  if (groups && groups.length > 0) {
    const matched = groups.find(
      (g) => g.name.trim().toLowerCase() === raw.toLowerCase()
    );
    if (matched && matched.code && matched.code.trim()) {
      return matched.code.trim().toUpperCase();
    }
  }

  const lower = raw.toLowerCase();
  if (lower.includes('quản lý chung')) return 'QLC';
  if (lower.includes('document')) return 'DOC';
  if (lower.includes('jig/auto 2')) return 'JIG 2';
  if (lower.includes('auto 1')) return 'AUTO 1';
  if (raw.length <= 8) return raw.toUpperCase();

  // Extract uppercase acronym for longer department names
  const words = raw.split(/[\s/&,-]+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 6);
  }
  return raw.slice(0, 6).toUpperCase();
}

/**
- Builds the Monthly Attendance & Leave Matrix Report for a given year, month (1..12),
- department filter, and search query.
 */
export function calculateMonthlyAttendanceMatrix(
  employees: Employee[],
  records: LeaveRecord[],
  year: number,
  month: number,
  departmentFilter: string = 'ALL',
  searchQuery: string = '',
  todayDateStr?: string,
  policyOverride?: LeavePolicyConfig,
  symbolsOverride?: AttendanceSymbol[]
): MonthlyAttendanceSummaryReport {
  const policy = policyOverride || loadLeavePolicyConfig();
  const activeSymbols =
    symbolsOverride && symbolsOverride.length > 0
      ? symbolsOverride
      : DEFAULT_ATTENDANCE_SYMBOLS;
  const resolvedToday =
    todayDateStr ||
    (() => {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      const d = String(now.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    })();

  const daysInMonth = new Date(year, month, 0).getDate();
  const weekdayMap = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const monthPadded = String(month).padStart(2, '0');

  const dayColumns: MonthlyDayColumnMeta[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dayLabel = String(d).padStart(2, '0');
    const dateStr = `${year}-${monthPadded}-${dayLabel}`;
    const dt = new Date(year, month - 1, d);
    const dow = dt.getDay();
    dayColumns.push({
      day: d,
      dayLabel,
      dateStr,
      weekdayLabel: weekdayMap[dow],
      isSunday: dow === 0,
      isWeekend: dow === 0 || dow === 6,
      isToday: dateStr === resolvedToday,
    });
  }

  const monthStartStr = `${year}-${monthPadded}-01`;
  const monthEndStr = `${year}-${monthPadded}-${String(daysInMonth).padStart(2, '0')}`;

  const empIdsWithMonthRecords = new Set<string>();
  for (const rec of records) {
    if (!rec || isLeaveRecordDeleted(rec)) continue;
    const start = normalizeComparableIsoDate(rec.startDate) || rec.startDate;
    const end = normalizeComparableIsoDate(rec.endDate) || start;
    if (start && start <= monthEndStr && end >= monthStartStr) {
      empIdsWithMonthRecords.add(rec.employeeId);
    }
  }

  // Filter employees by period activity (or historical leave records in month), department, and searchQuery
  const q = searchQuery.trim().toLowerCase();
  const filteredEmployees = sortEmployees(
    employees.filter((emp) => {
      if (!empIdsWithMonthRecords.has(emp.id)) {
        const joinIso = normalizeComparableIsoDate(emp.joinDate || emp.join_date);
        if (joinIso && joinIso > monthEndStr) {
          return false;
        }
        if (emp.status === 'Đã nghỉ việc') {
          const resignIso = normalizeComparableIsoDate(emp.resignDate);
          if (!resignIso || resignIso <= monthStartStr) {
            return false;
          }
        }
      }
      if (departmentFilter !== 'ALL' && emp.department !== departmentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.employeeCode.toLowerCase().includes(q) ||
        emp.fullName.toLowerCase().includes(q) ||
        (emp.department || '').toLowerCase().includes(q)
      );
    }),
    null,
    null
  );

  let totalAnnualAndRegimeDays = 0;
  let totalAnnualAndRegimeCount = 0;
  let totalUnpaidDays = 0;
  let totalUnpaidCount = 0;
  let totalLateHours = 0;
  let totalLateCount = 0;
  let employeesWithActivityCount = 0;

  const rows: EmployeeMonthlyAttendanceRow[] = filteredEmployees.map((employee) => {
    const breakdown = calculateLeaveAccrualBreakdown(
      employee,
      records,
      year,
      policy.accrualMode === 'monthly' ? month : 12,
      policy
    );

    const dayBadges: Record<number, MonthlyDayBadge[]> = {};
    const dayRecordsMap: Record<number, LeaveRecord[]> = {};
    for (let d = 1; d <= daysInMonth; d++) {
      dayBadges[d] = [];
      dayRecordsMap[d] = [];
    }

    // Find all records for this employee that overlap with this month
    const empMonthRecords = records.filter((rec) => {
      if (rec.employeeId !== employee.id) return false;
      const start = rec.startDate;
      const end = rec.endDate || rec.startDate;
      return start <= monthEndStr && end >= monthStartStr;
    });

    let monthAnnualDays = 0;
    let monthRegimeDays = 0;
    let monthAnnualAndRegimeCount = 0;
    let monthUnpaidDays = 0;
    let monthUnpaidCount = 0;
    let monthLateHours = 0;
    let monthLateCount = 0;

    for (const rec of empMonthRecords) {
      const { year: rYear, month: rMonth } = getYearMonth(rec.startDate);
      if (rYear === year && rMonth === month) {
        if (rec.type === 'annual_leave') {
          monthAnnualDays = Number((monthAnnualDays + rec.amount).toFixed(2));
          monthAnnualAndRegimeCount += 1;
        } else if (rec.type === 'regime_leave') {
          monthRegimeDays = Number((monthRegimeDays + rec.amount).toFixed(2));
          monthAnnualAndRegimeCount += 1;
        } else if (rec.type === 'unpaid_leave') {
          monthUnpaidDays = Number((monthUnpaidDays + rec.amount).toFixed(2));
          monthUnpaidCount += 1;
        } else if (rec.type === 'late_early') {
          monthLateHours = Number((monthLateHours + rec.amount).toFixed(2));
          monthLateCount += 1;
        }
      }

      // Populate daily badges for each day in the month covered by [rec.startDate, rec.endDate]
      const start = rec.startDate;
      const end = rec.endDate || rec.startDate;
      const resolvedSym = resolveSymbolForLeaveRecord(activeSymbols, rec);

      for (const col of dayColumns) {
        if (isDateInRange(col.dateStr, start, end)) {
          const durationText =
            rec.type === 'late_early'
              ? formatLateDurationBadge(rec.amount)
              : `${rec.amount} ngày`;

          const meta = LEAVE_TYPE_META[rec.type];
          dayRecordsMap[col.day].push(rec);
          dayBadges[col.day].push({
            id: `${rec.id}-${col.day}`,
            type: rec.type,
            code: resolvedSym.code,
            symbolName: resolvedSym.name,
            color: resolvedSym.color,
            durationText,
            tooltip:
              rec.type === 'late_early'
                ? `${resolvedSym.name}: ${durationText}${rec.reason ? ` — ${rec.reason}` : ''}`
                : `${resolvedSym.name}: ${rec.amount} ${meta.unit}${rec.reason ? ` — ${rec.reason}` : ''}`,
            record: rec,
          });
        }
      }
    }

    const { effectiveWorkdays, standardWorkingDays } =
      calculateMonthlyEffectiveWorkdays({
        year,
        month,
        dayRecordsMap,
        symbols: activeSymbols,
      });

    const monthAnnualAndRegimeDays = Number(
      (monthAnnualDays + monthRegimeDays).toFixed(2)
    );
    const hasAnyActivityInMonth =
      monthAnnualAndRegimeDays > 0 ||
      monthUnpaidDays > 0 ||
      monthLateHours > 0 ||
      empMonthRecords.length > 0;

    totalAnnualAndRegimeDays = Number(
      (totalAnnualAndRegimeDays + monthAnnualAndRegimeDays).toFixed(2)
    );
    totalAnnualAndRegimeCount += monthAnnualAndRegimeCount;
    totalUnpaidDays = Number((totalUnpaidDays + monthUnpaidDays).toFixed(2));
    totalUnpaidCount += monthUnpaidCount;
    totalLateHours = Number((totalLateHours + monthLateHours).toFixed(2));
    totalLateCount += monthLateCount;
    if (hasAnyActivityInMonth) {
      employeesWithActivityCount += 1;
    }

    return {
      employee,
      accruedLeaveDays: breakdown.accruedLeaveDays,
      carriedOverLeaveDays: breakdown.carriedOverLeaveDays,
      usedAnnualLeaveDays: breakdown.usedAnnualLeaveDays,
      remainingAnnualLeave: breakdown.remainingAnnualLeave,
      monthAnnualDays,
      monthRegimeDays,
      monthAnnualAndRegimeDays,
      monthAnnualAndRegimeCount,
      monthUnpaidDays,
      monthUnpaidCount,
      monthLateHours,
      monthLateCount,
      monthEffectiveWorkdays: effectiveWorkdays,
      standardWorkingDays,
      hasAnyActivityInMonth,
      monthRecords: empMonthRecords,
      dayBadges,
    };
  });

  return {
    year,
    month,
    daysInMonth,
    dayColumns,
    rows,
    kpi: {
      totalAnnualAndRegimeDays,
      totalAnnualAndRegimeCount,
      totalUnpaidDays,
      totalUnpaidCount,
      totalLateHours,
      totalLateCount,
      employeesWithActivityCount,
      totalEmployeesCount: filteredEmployees.length,
    },
  };
}

/**
 * Chuẩn hóa ngày (YYYY-MM-DD, DD/MM/YYYY, hoặc Date) về chuỗi thuần YYYY-MM-DD
 * theo giờ địa phương để so sánh chính xác từng ngày mà không lệch múi giờ UTC.
 */
export function normalizeComparableIsoDate(
  input?: string | Date | null
): string {
  if (!input) return '';
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return '';
    const y = input.getFullYear();
    const m = String(input.getMonth() + 1).padStart(2, '0');
    const d = String(input.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const raw = String(input).trim();
  if (!raw || raw === '-' || raw === '—') return '';

  const isoPrefix = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T|\s)/);
  if (isoPrefix) {
    const [, y, m, d] = isoPrefix;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const slashYmd = raw.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (slashYmd) {
    const [, y, m, d] = slashYmd;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const dmy = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return '';
}

function isLeaveRecordDeleted(rec: LeaveRecord): boolean {
  const ext = rec as LeaveRecord & {
    deleted_at?: string | null;
    deletedAt?: string | null;
    is_deleted?: boolean | null;
  };
  return Boolean(ext.deleted_at || ext.deletedAt || ext.is_deleted === true);
}

/**
 * Kiểm tra nhân sự có được tính vào quân số tại một ngày `targetDate` cụ thể hay không.
 * - Điều kiện 1 (Đã vào làm): Nếu có `joinDate` và `targetDate < joinDate` => `false`.
 * - Điều kiện 2 (Chưa nghỉ việc tại `targetDate`):
 *   + Nếu `status === 'Đã nghỉ việc'`:
 *     * Nếu có `resignDate`: trả về `targetDate < resignDate` (trước ngày nghỉ việc vẫn tính; từ ngày `resignDate` trở đi mới loại ra).
 *     * Nếu không có `resignDate`: trả về `false`.
 *   + Ngược lại (`Đang làm việc` / `Đang thử việc`) => `true`.
 */
export function isEmployeeActiveOnDate(
  emp: Pick<Employee, 'status' | 'joinDate' | 'join_date' | 'resignDate'>,
  targetDate: string | Date = new Date()
): boolean {
  const targetIso =
    normalizeComparableIsoDate(targetDate) ||
    normalizeComparableIsoDate(new Date());

  const joinIso = normalizeComparableIsoDate(emp.joinDate || emp.join_date);
  if (joinIso && targetIso < joinIso) {
    return false;
  }

  if (emp.status === 'Đã nghỉ việc') {
    const resignIso = normalizeComparableIsoDate(emp.resignDate);
    if (resignIso) {
      return targetIso < resignIso;
    }
    return false;
  }

  return emp.status === 'Đang làm việc' || emp.status === 'Đang thử việc';
}

export function getActiveEmployeesOnDate(
  employees: Employee[],
  targetDate: string | Date = new Date()
): Employee[] {
  return (employees || []).filter((emp) =>
    isEmployeeActiveOnDate(emp, targetDate)
  );
}

export interface HeadcountStatsOnDate {
  targetDate: string;
  activeEmployees: Employee[];
  totalCount: number;
  absentEmployees: Employee[];
  presentCount: number;
}

/**
 * Hàm chuẩn hóa dùng chung tính quân số (Đi làm / Tổng quân số) theo từng ngày `targetDate`.
 * Dùng chung cho Trang chủ, Đơn nghỉ (Lịch & Copy báo cáo), KPI Bộ phận và Báo cáo tổng hợp.
 * Chỉ trừ các đơn nghỉ nguyên/nửa ngày (`annual_leave`, `unpaid_leave`, `regime_leave`),
 * không trừ `late_early` (Đi muộn / Về sớm) và bỏ qua bản ghi đã xóa mềm.
 */
export function getHeadcountStatsOnDate(
  employees: Employee[],
  leaveLogs: LeaveRecord[],
  targetDate: string | Date = new Date()
): HeadcountStatsOnDate {
  const targetIso =
    normalizeComparableIsoDate(targetDate) ||
    normalizeComparableIsoDate(new Date());

  const activeEmployees = getActiveEmployeesOnDate(employees, targetIso);
  const totalCount = activeEmployees.length;
  const activeEmpIds = new Set(activeEmployees.map((e) => e.id));

  const absentEmpIds = new Set<string>();
  for (const rec of leaveLogs || []) {
    if (!rec || isLeaveRecordDeleted(rec)) continue;
    if (!activeEmpIds.has(rec.employeeId)) continue;
    if (rec.type === 'late_early') continue;

    const startIso = normalizeComparableIsoDate(rec.startDate) || rec.startDate;
    const endIso = normalizeComparableIsoDate(rec.endDate) || startIso;
    if (!startIso) continue;

    if (targetIso >= startIso && targetIso <= endIso) {
      absentEmpIds.add(rec.employeeId);
    }
  }

  const absentEmployees = activeEmployees.filter((e) => absentEmpIds.has(e.id));
  const presentCount = Math.max(0, totalCount - absentEmployees.length);

  return {
    targetDate: targetIso,
    activeEmployees,
    totalCount,
    absentEmployees,
    presentCount,
  };
}

/**
- Calculates the 5 KPI stat cards on the Dashboard
- Low leave threshold: remaining annual leave <= 2 days
 */
export function calculateDashboardKPIs(
  employees: Employee[],
  records: LeaveRecord[],
  todayDateStr?: string,
  currentMonth?: number,
  currentYear?: number
): DashboardKPIs {
  const now = new Date();
  const resolvedYear = currentYear ?? now.getFullYear();
  const resolvedMonth = currentMonth ?? now.getMonth() + 1;
  const resolvedTodayStr =
    normalizeComparableIsoDate(todayDateStr) ||
    normalizeComparableIsoDate(now);

  const headcount = getHeadcountStatsOnDate(
    employees,
    records,
    resolvedTodayStr
  );
  const currentHeadcountEmployees = headcount.activeEmployees;
  const totalEmployees = headcount.totalCount;
  const activeEmployees = headcount.totalCount;
  const onLeaveTodayNames = headcount.absentEmployees.map((e) => e.fullName);

  // Late count & total hours in resolvedMonth / resolvedYear
  let lateCountInMonth = 0;
  let lateHoursInMonth = 0;
  for (const rec of records) {
    if (!rec || isLeaveRecordDeleted(rec)) continue;
    if (rec.type === 'late_early') {
      const { year, month } = getYearMonth(rec.startDate);
      if (year === resolvedYear && month === resolvedMonth) {
        lateCountInMonth += 1;
        lateHoursInMonth = Number((lateHoursInMonth + rec.amount).toFixed(2));
      }
    }
  }

  // Employees with remaining annual leave <= 2 days in resolvedYear (only active staff on resolvedTodayStr)
  const matrixRows = calculateAnnualMatrixReport(
    currentHeadcountEmployees,
    records,
    resolvedYear,
    'ALL',
    undefined,
    resolvedMonth
  );
  const lowLeaveRows = matrixRows.filter((row) => row.remainingAnnualLeave <= 2);

  return {
    totalEmployees,
    activeEmployees,
    onLeaveToday: headcount.absentEmployees.length,
    onLeaveTodayNames,
    lateCountInMonth,
    lateHoursInMonth,
    lowLeaveEmployeesCount: lowLeaveRows.length,
    lowLeaveEmployeeNames: lowLeaveRows.map(
      (r) => `${r.employee.fullName} (còn ${r.remainingAnnualLeave} ngày)`
    ),
  };
}

/**
- Calculates horizontal bar distribution of employees by Department/Group (using shared getActiveEmployeesOnDate)
 */
export function calculateDepartmentDistribution(
  employees: Employee[],
  groups: DepartmentGroup[],
  referenceDateStr?: string | Date
): DistributionItem[] {
  const resolvedRefDate =
    normalizeComparableIsoDate(referenceDateStr) ||
    normalizeComparableIsoDate(new Date());
  const scopedEmployees = getActiveEmployeesOnDate(employees, resolvedRefDate);
  const total = scopedEmployees.length || 1;
  const countsMap = new Map<string, number>();

  for (const emp of scopedEmployees) {
    const key = (emp.department || '').trim();
    countsMap.set(key, (countsMap.get(key) || 0) + 1);
  }

  const result: DistributionItem[] = [];
  const palette = [
    '#0D9488',
    '#0284C7',
    '#7C3AED',
    '#D97706',
    '#E11D48',
    '#10B981',
    '#F59E0B',
    '#6366F1',
    '#EC4899',
    '#14B8A6',
  ];

  // Include all defined groups first
  groups.forEach((grp, idx) => {
    const count = countsMap.get(grp.name) || 0;
    countsMap.delete(grp.name);
    result.push({
      label: grp.name,
      count,
      percentage: Math.round((count / total) * 100),
      color: grp.color || palette[idx % palette.length],
      subLabel: `${count} nhân sự`,
    });
  });

  // Include any remaining active employees whose department is not in `groups` so totals match 100%
  let extraIdx = 0;
  countsMap.forEach((count, rawName) => {
    if (count <= 0) return;
    result.push({
      label: rawName || 'Chưa phân nhóm',
      count,
      percentage: Math.round((count / total) * 100),
      color: palette[(groups.length + extraIdx) % palette.length],
      subLabel: `${count} nhân sự`,
    });
    extraIdx += 1;
  });

  return result.sort((a, b) => b.count - a.count);
}

/**
- Calculates horizontal bar distribution of leave & late types in a given month/year (or full year if month === 0)
 */
export function calculateMonthlyLeaveTypeDistribution(
  records: LeaveRecord[],
  month: number,
  year: number
): DistributionItem[] {
  const filtered = records.filter((r) => {
    const { year: rYear, month: rMonth } = getYearMonth(r.startDate);
    if (rYear !== year) return false;
    return month === 0 ? true : rMonth === month;
  });

  const types: { type: LeaveRecordType; displayLabel: string }[] = [
    { type: 'annual_leave', displayLabel: 'Nghỉ phép năm' },
    { type: 'unpaid_leave', displayLabel: 'Nghỉ không lương' },
    { type: 'regime_leave', displayLabel: 'Nghỉ chế độ' },
    { type: 'late_early', displayLabel: 'Đi muộn' },
  ];

  const totalRecords = filtered.length || 1;

  return types.map(({ type: t, displayLabel }) => {
    const matching = filtered.filter((r) => r.type === t);
    const count = matching.length;
    const totalAmount = matching.reduce((acc, item) => Number((acc + item.amount).toFixed(2)), 0);
    const meta = LEAVE_TYPE_META[t];
    return {
      label: displayLabel,
      count,
      percentage: filtered.length === 0 ? 0 : Math.round((count / totalRecords) * 100),
      color: meta.color,
      subLabel: t === 'late_early' ? `${count} lượt` : `${count} lượt (${totalAmount} ${meta.unit})`,
    };
  });
}

/**
- Filters employees by search query, department, and gender/status
 */
export function filterEmployees(
  employees: Employee[],
  searchQuery: string,
  departmentFilter: string,
  genderOrStatusFilter: string
): Employee[] {
  const q = searchQuery.trim().toLowerCase();
  return employees.filter((emp) => {
    if (departmentFilter !== 'ALL') {
      if (departmentFilter === '__EMPTY__') {
        if ((emp.department || '').trim() !== '') return false;
      } else if (emp.department !== departmentFilter) {
        return false;
      }
    }
    if (genderOrStatusFilter === 'ACTIVE') {
      if (emp.status !== 'Đang làm việc' && emp.status !== 'Đang thử việc') {
        return false;
      }
    } else if (genderOrStatusFilter !== 'ALL') {
      if (
        emp.gender !== genderOrStatusFilter &&
        emp.status !== genderOrStatusFilter
      ) {
        return false;
      }
    }
    if (!q) return true;
    return (
      emp.fullName.toLowerCase().includes(q) ||
      emp.employeeCode.toLowerCase().includes(q) ||
      (emp.cccd || '').toLowerCase().includes(q) ||
      (emp.cccdDate || '').toLowerCase().includes(q) ||
      (emp.joinDate || '').toLowerCase().includes(q) ||
      (emp.position || '').toLowerCase().includes(q) ||
      (emp.phone || '').toLowerCase().includes(q) ||
      (emp.address || '').toLowerCase().includes(q)
    );
  });
}

/**
- Filters leave/late records by month, year, type, department, and search query
 */
export function filterLeaveRecords(
  records: LeaveRecord[],
  employees: Employee[],
  monthFilter: number, // 0 = All months
  yearFilter: number,
  typeFilter: string, // 'ALL' or LeaveRecordType
  departmentFilter: string, // 'ALL' or department name
  searchQuery: string
): LeaveRecord[] {
  const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
  const q = searchQuery.trim().toLowerCase();

  return records
    .filter((rec) => {
      const emp = empMap.get(rec.employeeId);
      if (!emp) return false;

      if (!doesLeaveRecordMatchYearMonth(rec, yearFilter, monthFilter)) return false;
      if (typeFilter !== 'ALL' && rec.type !== typeFilter) return false;
      if (departmentFilter !== 'ALL' && emp.department !== departmentFilter) return false;

      if (!q) return true;
      return (
        emp.fullName.toLowerCase().includes(q) ||
        emp.employeeCode.toLowerCase().includes(q) ||
        rec.reason.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
}