import { Employee, LeaveRecord } from '../types/hr';
import {
  calculateHoursBetween,
  isOvertimeFormLocked,
  OvertimeFormWithItems,
} from './overtimeFormsService';
import {
  addDaysToIsoDate,
  CompanyHoliday,
  formatIsoDateParts,
  formatIsoToDDMM,
  WorkShift,
} from './workScheduleLogic';
import { getFormEffectiveTimestamp, parseIsoDateParts } from './overtimeReportService';
import { isEmployeeActiveOnDate } from './hrCalculations';

export type KpiPeriodMode = 'week' | 'month' | 'year';
export type KpiSubjectFilter = 'ALL' | 'MANAGER' | 'WORKER';
export type KpiOperator = '>=' | '<=';
export type KpiAutoSource =
  | 'WORK_HOURS_100_PCT'
  | 'WORK_HOURS_150_PCT'
  | 'WORK_HOURS_200_PCT'
  | 'WORK_HOURS_COMPLIANCE'
  | 'MANUAL';
export type KpiGrade = 'A' | 'B' | 'C';

export interface DepartmentKpiItem {
  id: string;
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
  is_active: boolean;
  created_at?: string;
}

export interface DepartmentKpiRecord {
  id: string;
  kpi_item_id: string;
  period_type: KpiPeriodMode;
  year: number;
  period_value: number; // 1..53 for week, 1..12 for month, 0 for year
  actual_value: number | null;
  note?: string | null;
  updated_at?: string | null;
}

export interface WorkHoursThresholds {
  adminMinPct: number; // Default 65
  ot150MaxPct: number; // Default 30
  ot200MaxPct: number; // Default 5
}

export type GroupThresholdsMap = Record<string, WorkHoursThresholds>;

export const DEFAULT_TECHNICAL_GROUPS = [
  'Bảo trì',
  'JIG/AUTO 2',
  'PE',
  'AUTO 1',
  'Văn Phòng',
  'ST',
  'IOT',
  'Quản lý chung',
] as const;

export const DEFAULT_WORK_HOURS_THRESHOLDS: WorkHoursThresholds = {
  adminMinPct: 65,
  ot150MaxPct: 30,
  ot200MaxPct: 5,
};

export interface GroupThresholdEntry {
  groupName: string;
  headcount: number;
  thresholds: WorkHoursThresholds;
}

export interface GroupThresholdsBalanceResult {
  totalHeadcount: number;
  weightedAdminMinPct: number;
  weightedOt150MaxPct: number;
  weightedOt200MaxPct: number;
  adminOk: boolean;
  ot150Ok: boolean;
  ot200Ok: boolean;
  adminDeficitPct: number; // > 0 when weightedAdminMinPct < deptTarget.adminMinPct
  ot150ExcessPct: number;  // > 0 when weightedOt150MaxPct > deptTarget.ot150MaxPct
  ot200ExcessPct: number;  // > 0 when weightedOt200MaxPct > deptTarget.ot200MaxPct
  isBalanced: boolean;
}

export const DEFAULT_DEPARTMENT_KPI_ITEMS: DepartmentKpiItem[] = [
  {
    id: '11111111-1111-1111-1111-111111111101',
    category_code: 'DEPT_COST',
    category_name: 'Chi phí bộ phận',
    item_order: 1,
    title_vi: '1) Tỷ lệ quản lý ngày làm việc bình thường, tăng ca, làm ngày lễ',
    title_kr: '1) 일상, 잔업, 특근 관리 비율',
    plan_vi: 'Thiết lập mục tiêu sau khi tính toán tỷ lệ ca làm 100%, 150%, 200%',
    plan_kr: '100%근무, 150%근무, 200% 근무 비율 산정후 목표 설정',
    unit: '%',
    weight: 30,
    operator: '>=',
    auto_source: 'WORK_HOURS_100_PCT',
    target_value: 65,
    is_active: true,
  },
  {
    id: '11111111-1111-1111-1111-111111111102',
    category_code: 'DEPT_COST',
    category_name: 'Chi phí bộ phận',
    item_order: 2,
    title_vi: '2) Ngày thường 65%, Tăng ca 30%, Làm ngày lễ 5%',
    title_kr: '2) 일상 65%, 잔업 30%, 특근 5%',
    plan_vi: 'Tỷ lệ theo từng nhóm, phân chia Quản lý / Công nhân',
    plan_kr: '부서별 비율, 관리자/작업자 구분',
    unit: '%',
    weight: 10,
    operator: '>=',
    auto_source: 'WORK_HOURS_COMPLIANCE',
    target_value: 90,
    is_active: true,
  },
  {
    id: '11111111-1111-1111-1111-111111111103',
    category_code: 'DEPT_COST',
    category_name: 'Chi phí bộ phận',
    item_order: 3,
    title_vi: '3) Giảm thiểu chi phí quản lý khác trong bộ phận',
    title_kr: '3) 기타 부서내 경비 비용 감소',
    plan_vi: 'Kiểm soát và cắt giảm chi phí phát sinh nội bộ',
    plan_kr: '기타 부서내 경비 비용 감소',
    unit: '%',
    weight: 10,
    operator: '>=',
    auto_source: 'MANUAL',
    target_value: 90,
    is_active: true,
  },
];

export interface KpiCategoryTab {
  code: string;
  name: string;
  count: number;
}

export interface KpiWeekOption {
  weekNumber: number;
  startDate: string; // YYYY-MM-DD (Saturday)
  endDate: string;   // YYYY-MM-DD (Friday)
  label: string;     // Tuần 48 (28/11 – 04/12)
  shortRange: string; // 28/11 – 04/12
}

export interface WorkHoursMetrics {
  adminHours: number;          // Giờ Hành chính quy đổi (adminRawHours * 1.0)
  ot150Hours: number;          // Giờ Tăng ca 150% quy đổi (ot150RawHours * 1.5)
  ot200Hours: number;          // Giờ Tăng ca 200% quy đổi (ot200RawHours * 2.0)
  totalHours: number;          // Tổng quỹ giờ quy đổi (adminHours + ot150Hours + ot200Hours)
  adminRawHours: number;       // Giờ Hành chính gốc (sau trừ KL/CĐ & bù muộn-OT)
  ot150RawHours: number;       // Giờ Tăng ca 150% gốc (sau bù muộn)
  ot200RawHours: number;       // Giờ Tăng ca 200% gốc (Chủ nhật / Ngày lễ)
  lateOtOffsetHours: number;   // Tổng giờ tăng ca đã bù trừ cho đi muộn/về sớm
  unpaidRegimeDeductedHours: number; // Tổng giờ đã trừ do nghỉ KL & CĐ
  fullPeriodStandardAdminHours: number; // Quỹ giờ hành chính chuẩn cả kỳ (T2–T7 × 8h, trừ Lễ/CN)
  ot150BudgetRawHours: number; // Trần giờ gốc tăng ca 150% cả kỳ
  ot200BudgetRawHours: number; // Trần giờ gốc tăng ca 200% cả kỳ
  ot150RemainingRawHours: number; // Còn lại (+) hoặc vượt trần (-) giờ gốc TC 150%
  ot200RemainingRawHours: number; // Còn lại (+) hoặc vượt trần (-) giờ gốc TC 200%
  ot150BudgetUsedPct: number;  // % đã dùng so với trần kỳ TC 150%
  ot200BudgetUsedPct: number;  // % đã dùng so với trần kỳ TC 200%
  adminPct: number;
  ot150Pct: number;
  ot200Pct: number;
  compliancePct: number;
  adminAlert: boolean;
  ot150Alert: boolean;
  ot200Alert: boolean;
  employeeCount: number;
}

export interface EmployeeWorkHoursDetail {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  position: string;
  department: string;
  adminHours: number;
  ot150RawHours: number;
  ot150Hours: number;
  ot200RawHours: number;
  ot200Hours: number;
  totalHours: number;
  unpaidDeductedHours: number;
  regimeDeductedHours: number;
  unpaidRegimeDeductedHours: number;
  lateRawHours: number;
  lateOtOffsetHours: number;
  lateUncompensatedHours: number;
  detailSummary: string;
}

export interface WorkHoursBreakdownRow extends WorkHoursMetrics {
  key: string;
  label: string;
  subLabel?: string;
  thresholds: WorkHoursThresholds;
  employees: EmployeeWorkHoursDetail[];
}

export interface WorkHoursAllocationResult {
  startDate: string;
  endDate: string;
  effectiveAdminEndDate: string; // As-of cutoff date (yesterday for ongoing period, endDate for past period, '' if no elapsed day)
  isOngoingPeriod: boolean;
  activeThresholds: WorkHoursThresholds; // Thresholds applied to `overall` (specific group target if filtered, else dept overall)
  overall: WorkHoursMetrics;
  bySubject: WorkHoursBreakdownRow[]; // Legacy compatibility
  byDepartment: WorkHoursBreakdownRow[]; // Per Nhóm with per-employee details
}

export interface KpiGradeResult {
  ratio: number | null; // % achievement relative to target
  grade: KpiGrade | null;
}

export interface KpiEvaluationRow {
  item: DepartmentKpiItem;
  actualValue: number | null;
  isAuto: boolean;
  ratio: number | null;
  grade: KpiGrade | null;
  note: string;
}

export interface KpiAnnualMonthCell {
  month: number; // 1..12
  actualValue: number | null;
  ratio: number | null;
  grade: KpiGrade | null;
}

export interface KpiAnnualRow {
  item: DepartmentKpiItem;
  isAuto: boolean;
  months: Record<number, KpiAnnualMonthCell>;
  annualActual: number | null;
  annualRatio: number | null;
  annualGrade: KpiGrade | null;
}

function roundTo(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatKpiNumberVN(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(roundTo(value, decimals));
}

function normalizeSearchKey(val?: string | null): string {
  return (val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase();
}

/**
 * Classifies an employee's position into 'MANAGER' (Quản lý) vs 'WORKER' (Công nhân).
 * Handles Vietnamese management titles such as Trưởng bộ phận, Trưởng nhóm, Phó nhóm,
 * Trưởng/Phó phòng, Giám đốc, Quản lý, Leader, Supervisor, Tổ trưởng, Tổ phó.
 */
export function classifyEmployeeSubject(
  position?: string | null
): 'MANAGER' | 'WORKER' {
  const norm = normalizeSearchKey(position);
  if (!norm) return 'WORKER';
  const managerKeywords = [
    'truong',
    'pho',
    'quan ly',
    'giam doc',
    'leader',
    'manager',
    'supervisor',
    'to truong',
    'to pho',
    'chu quan',
    'ql',
  ];
  return managerKeywords.some((kw) => norm.includes(kw)) ? 'MANAGER' : 'WORKER';
}

/**
 * Returns the Saturday starting Week 1 of `year` under the company's
 * Saturday -> Friday weekly cycle (anchored to the Sat-Fri week containing Jan 4,
 * guaranteeing >= 4 days in `year` and seamless continuity across years).
 * Example for 2026: Week 1 starts Sat 2026-01-03..Fri 2026-01-09,
 * and 2026-12-02 falls in Tuần 48 (28/11 – 04/12).
 */
function getFirstSaturdayOfCompanyYear(year: number): string {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const daysSinceSaturday = (jan4.getUTCDay() + 1) % 7; // Sat=0, Sun=1, Mon=2, ..., Fri=6
  const firstSat = new Date(jan4);
  firstSat.setUTCDate(jan4.getUTCDate() - daysSinceSaturday);
  return formatIsoDateParts(
    firstSat.getUTCFullYear(),
    firstSat.getUTCMonth() + 1,
    firstSat.getUTCDate()
  );
}

/**
 * Generates company week options (Week 1 .. Week 52/53) for `year`,
 * each starting on Saturday and ending on Friday (`Tuần XX (dd/MM – dd/MM)`).
 */
export function getCompanyWeeksOfYear(year: number): KpiWeekOption[] {
  const safeYear = Number.isFinite(year) ? year : 2026;
  const firstSaturday = getFirstSaturdayOfCompanyYear(safeYear);
  const nextYearFirstSaturday = getFirstSaturdayOfCompanyYear(safeYear + 1);

  const weeks: KpiWeekOption[] = [];
  let cursorStart = firstSaturday;
  let weekNum = 1;

  while (cursorStart < nextYearFirstSaturday && weekNum <= 53) {
    const endDate = addDaysToIsoDate(cursorStart, 6);
    const shortRange = `${formatIsoToDDMM(cursorStart)} – ${formatIsoToDDMM(endDate)}`;
    weeks.push({
      weekNumber: weekNum,
      startDate: cursorStart,
      endDate,
      label: `Tuần ${weekNum} (${shortRange})`,
      shortRange,
    });
    cursorStart = addDaysToIsoDate(cursorStart, 7);
    weekNum += 1;
  }

  return weeks;
}

export const getWeeksOfYear = getCompanyWeeksOfYear;

export function findWeekForIsoDate(
  isoDate: string,
  preferredYear?: number
): { year: number; weekNumber: number } {
  const clean = (isoDate || '').trim().slice(0, 10);
  const parsed = parseIsoDateParts(clean);
  const fallbackYear = preferredYear || parsed?.year || 2026;

  // Check preferredYear and adjacent years in case early-Jan or late-Dec belongs to adjacent week-year
  const candidateYears = [fallbackYear, fallbackYear - 1, fallbackYear + 1];
  for (const y of candidateYears) {
    const weeks = getCompanyWeeksOfYear(y);
    const match = weeks.find((w) => clean >= w.startDate && clean <= w.endDate);
    if (match) {
      return { year: y, weekNumber: match.weekNumber };
    }
  }
  return { year: fallbackYear, weekNumber: 1 };
}

export function getMonthDateRange(
  year: number,
  month: number
): { startDate: string; endDate: string } {
  const safeMonth = Math.min(12, Math.max(1, Math.round(month)));
  const lastDay = new Date(Date.UTC(year, safeMonth, 0)).getUTCDate();
  return {
    startDate: formatIsoDateParts(year, safeMonth, 1),
    endDate: formatIsoDateParts(year, safeMonth, lastDay),
  };
}

export function getYearDateRange(year: number): {
  startDate: string;
  endDate: string;
} {
  return {
    startDate: formatIsoDateParts(year, 1, 1),
    endDate: formatIsoDateParts(year, 12, 31),
  };
}

export function getPeriodDateRange(
  mode: KpiPeriodMode,
  year: number,
  periodValue: number
): { startDate: string; endDate: string } {
  if (mode === 'week') {
    const weeks = getCompanyWeeksOfYear(year);
    const matched = weeks.find((w) => w.weekNumber === periodValue) || weeks[0];
    return matched
      ? { startDate: matched.startDate, endDate: matched.endDate }
      : getMonthDateRange(year, 1);
  }
  if (mode === 'month') {
    return getMonthDateRange(year, periodValue);
  }
  return getYearDateRange(year);
}

/**
 * Extracts dynamic KPI category tabs from `items` preserving first-seen order.
 */
export function groupKpiCategories(items: DepartmentKpiItem[]): KpiCategoryTab[] {
  const map = new Map<string, KpiCategoryTab>();
  const activeItems = (items || []).filter((i) => i.is_active !== false);
  for (const item of activeItems) {
    const code = (item.category_code || 'DEPT_COST').trim() || 'DEPT_COST';
    const name = (item.category_name || 'Chi phí bộ phận').trim() || 'Chi phí bộ phận';
    const existing = map.get(code);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(code, { code, name, count: 1 });
    }
  }
  if (!map.has('DEPT_COST')) {
    return [
      { code: 'DEPT_COST', name: 'Chi phí bộ phận', count: 0 },
      ...Array.from(map.values()),
    ];
  }
  return Array.from(map.values());
}

function isEmployeeActiveForKpi(
  emp: Employee,
  periodStartIso?: string,
  periodEndIso?: string
): boolean {
  const joinIso = normalizeDateIso(emp.joinDate || emp.join_date);
  if (periodEndIso && joinIso && joinIso > periodEndIso) {
    return false;
  }
  if (emp.status === 'Đã nghỉ việc') {
    const resignIso = normalizeDateIso(emp.resignDate);
    if (periodStartIso && resignIso) {
      return resignIso > periodStartIso;
    }
    return false;
  }
  return emp.status === 'Đang làm việc' || emp.status === 'Đang thử việc';
}

function finalizeMetrics(params: {
  adminRawHours: number;
  ot150RawHours: number;
  ot200RawHours: number;
  lateOtOffsetHours: number;
  unpaidRegimeDeductedHours: number;
  fullPeriodStandardAdminHours: number;
  employeeCount: number;
  thresholds: WorkHoursThresholds;
}): WorkHoursMetrics {
  const adminRawHours = roundTo(Math.max(0, params.adminRawHours), 1);
  const ot150RawHours = roundTo(Math.max(0, params.ot150RawHours), 1);
  const ot200RawHours = roundTo(Math.max(0, params.ot200RawHours), 1);
  const lateOtOffsetHours = roundTo(Math.max(0, params.lateOtOffsetHours), 1);
  const unpaidRegimeDeductedHours = roundTo(
    Math.max(0, params.unpaidRegimeDeductedHours),
    1
  );
  const fullPeriodStandardAdminHours = roundTo(
    Math.max(0, params.fullPeriodStandardAdminHours),
    1
  );

  const adminHours = roundTo(adminRawHours * 1.0, 1);
  const ot150Hours = roundTo(ot150RawHours * 1.5, 1);
  const ot200Hours = roundTo(ot200RawHours * 2.0, 1);
  const totalHours = roundTo(adminHours + ot150Hours + ot200Hours, 1);

  const adminPct = totalHours > 0 ? roundTo((adminHours / totalHours) * 100, 1) : 0;
  const ot150Pct = totalHours > 0 ? roundTo((ot150Hours / totalHours) * 100, 1) : 0;
  const ot200Pct = totalHours > 0 ? roundTo((ot200Hours / totalHours) * 100, 1) : 0;

  const { adminMinPct, ot150MaxPct, ot200MaxPct } = params.thresholds;
  const safeAdminMinPct = adminMinPct > 0 ? adminMinPct : 65;

  // Full-period OT Allowance Budget (Raw hours):
  // TargetConvertedTotal = fullPeriodStandardAdminHours / (adminMinPct / 100)
  // MaxOT150Raw = (TargetConvertedTotal * (ot150MaxPct / 100)) / 1.5
  // MaxOT200Raw = (TargetConvertedTotal * (ot200MaxPct / 100)) / 2.0
  const ot150BudgetRawHours = roundTo(
    (fullPeriodStandardAdminHours * (Math.max(0, ot150MaxPct) / safeAdminMinPct)) /
      1.5,
    1
  );
  const ot200BudgetRawHours = roundTo(
    (fullPeriodStandardAdminHours * (Math.max(0, ot200MaxPct) / safeAdminMinPct)) /
      2.0,
    1
  );
  const ot150RemainingRawHours = roundTo(ot150BudgetRawHours - ot150RawHours, 1);
  const ot200RemainingRawHours = roundTo(ot200BudgetRawHours - ot200RawHours, 1);
  const ot150BudgetUsedPct =
    ot150BudgetRawHours > 0
      ? roundTo((ot150RawHours / ot150BudgetRawHours) * 100, 1)
      : ot150RawHours > 0
        ? 100
        : 0;
  const ot200BudgetUsedPct =
    ot200BudgetRawHours > 0
      ? roundTo((ot200RawHours / ot200BudgetRawHours) * 100, 1)
      : ot200RawHours > 0
        ? 100
        : 0;

  const adminAlert = totalHours > 0 && adminPct < adminMinPct;
  const ot150Alert = totalHours > 0 && ot150Pct > ot150MaxPct;
  const ot200Alert = totalHours > 0 && ot200Pct > ot200MaxPct;

  let compliancePct = 0;
  if (totalHours > 0) {
    const scoreAdmin =
      adminMinPct <= 0
        ? 100
        : adminPct >= adminMinPct
          ? 100
          : (adminPct / adminMinPct) * 100;
    const score150 =
      ot150Pct <= ot150MaxPct
        ? 100
        : ot150Pct > 0
          ? (ot150MaxPct / ot150Pct) * 100
          : 100;
    const score200 =
      ot200Pct <= ot200MaxPct
        ? 100
        : ot200Pct > 0
          ? (ot200MaxPct / ot200Pct) * 100
          : 100;
    compliancePct = roundTo((scoreAdmin + score150 + score200) / 3, 1);
  }

  return {
    adminHours,
    ot150Hours,
    ot200Hours,
    totalHours,
    adminRawHours,
    ot150RawHours,
    ot200RawHours,
    lateOtOffsetHours,
    unpaidRegimeDeductedHours,
    fullPeriodStandardAdminHours,
    ot150BudgetRawHours,
    ot200BudgetRawHours,
    ot150RemainingRawHours,
    ot200RemainingRawHours,
    ot150BudgetUsedPct,
    ot200BudgetUsedPct,
    adminPct,
    ot150Pct,
    ot200Pct,
    compliancePct,
    adminAlert,
    ot150Alert,
    ot200Alert,
    employeeCount: params.employeeCount,
  };
}

function normalizeDateIso(val?: string | null): string {
  const m = (val || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function enumerateIsoDates(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const dates: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 400) {
    dates.push(cursor);
    cursor = addDaysToIsoDate(cursor, 1);
    guard += 1;
  }
  return dates;
}

function isLeaveRecordSoftDeleted(rec: LeaveRecord): boolean {
  const raw = rec as LeaveRecord & {
    deleted_at?: string | null;
    is_deleted?: boolean | null;
  };
  return Boolean(raw.deleted_at) || raw.is_deleted === true;
}

export function resolveGroupThresholds(
  groupName: string,
  groupThresholds?: GroupThresholdsMap,
  fallback: WorkHoursThresholds = DEFAULT_WORK_HOURS_THRESHOLDS
): WorkHoursThresholds {
  if (!groupThresholds || !groupName) return { ...fallback };
  if (groupThresholds[groupName]) {
    return { ...groupThresholds[groupName] };
  }
  const targetNorm = normalizeSearchKey(groupName);
  for (const [key, val] of Object.entries(groupThresholds)) {
    if (normalizeSearchKey(key) === targetNorm && val) {
      return { ...val };
    }
  }
  return { ...fallback };
}

/**
 * Computes headcount-weighted average thresholds across groups and checks compliance
 * against the overall department target.
 */
export function evaluateGroupThresholdsBalance(
  deptTarget: WorkHoursThresholds,
  groups: GroupThresholdEntry[]
): GroupThresholdsBalanceResult {
  const safeGroups = Array.isArray(groups) ? groups : [];
  const rawTotalHeadcount = safeGroups.reduce(
    (sum, g) => sum + Math.max(0, Number(g.headcount) || 0),
    0
  );
  const useEqualWeights = rawTotalHeadcount <= 0 && safeGroups.length > 0;
  const weightSum = useEqualWeights ? safeGroups.length : rawTotalHeadcount;

  if (weightSum <= 0) {
    return {
      totalHeadcount: 0,
      weightedAdminMinPct: deptTarget.adminMinPct,
      weightedOt150MaxPct: deptTarget.ot150MaxPct,
      weightedOt200MaxPct: deptTarget.ot200MaxPct,
      adminOk: true,
      ot150Ok: true,
      ot200Ok: true,
      adminDeficitPct: 0,
      ot150ExcessPct: 0,
      ot200ExcessPct: 0,
      isBalanced: true,
    };
  }

  let sumAdmin = 0;
  let sumOt150 = 0;
  let sumOt200 = 0;

  for (const g of safeGroups) {
    const w = useEqualWeights ? 1 : Math.max(0, Number(g.headcount) || 0);
    if (w <= 0) continue;
    sumAdmin += w * (Number(g.thresholds.adminMinPct) || 0);
    sumOt150 += w * (Number(g.thresholds.ot150MaxPct) || 0);
    sumOt200 += w * (Number(g.thresholds.ot200MaxPct) || 0);
  }

  const weightedAdminMinPct = roundTo(sumAdmin / weightSum, 1);
  const weightedOt150MaxPct = roundTo(sumOt150 / weightSum, 1);
  const weightedOt200MaxPct = roundTo(sumOt200 / weightSum, 1);

  const adminDeficitPct =
    weightedAdminMinPct < deptTarget.adminMinPct
      ? roundTo(deptTarget.adminMinPct - weightedAdminMinPct, 1)
      : 0;
  const ot150ExcessPct =
    weightedOt150MaxPct > deptTarget.ot150MaxPct
      ? roundTo(weightedOt150MaxPct - deptTarget.ot150MaxPct, 1)
      : 0;
  const ot200ExcessPct =
    weightedOt200MaxPct > deptTarget.ot200MaxPct
      ? roundTo(weightedOt200MaxPct - deptTarget.ot200MaxPct, 1)
      : 0;

  const adminOk = adminDeficitPct === 0;
  const ot150Ok = ot150ExcessPct === 0;
  const ot200Ok = ot200ExcessPct === 0;

  return {
    totalHeadcount: rawTotalHeadcount,
    weightedAdminMinPct,
    weightedOt150MaxPct,
    weightedOt200MaxPct,
    adminOk,
    ot150Ok,
    ot200Ok,
    adminDeficitPct,
    ot150ExcessPct,
    ot200ExcessPct,
    isBalanced: adminOk && ot150Ok && ot200Ok,
  };
}

const LOW_OT_BUFFER_GROUP_KEYS = [
  'van phong',
  'quan ly chung',
  'st',
  'iot',
];

function isLowOtBufferGroup(groupName: string): boolean {
  const norm = normalizeSearchKey(groupName);
  return LOW_OT_BUFFER_GROUP_KEYS.some((k) => norm === k || norm.includes(k));
}

function clampPct(v: number): number {
  return roundTo(Math.max(0, Math.min(100, v)), 1);
}

/**
 * Automatically offsets OT ceiling excess / HC deficit by tightening low-OT groups
 * (Văn Phòng, Quản lý chung, ST, IOT first; then other lower-OT groups if needed)
 * so the headcount-weighted average across all groups satisfies `deptTarget`.
 */
export function autoBalanceGroupThresholds(
  deptTarget: WorkHoursThresholds,
  groups: GroupThresholdEntry[]
): GroupThresholdsMap {
  const working = groups.map((g) => ({
    groupName: g.groupName,
    headcount: Math.max(0, Number(g.headcount) || 0),
    thresholds: {
      adminMinPct: clampPct(g.thresholds.adminMinPct),
      ot150MaxPct: clampPct(g.thresholds.ot150MaxPct),
      ot200MaxPct: clampPct(g.thresholds.ot200MaxPct),
    },
  }));

  const rawTotalHeadcount = working.reduce((sum, g) => sum + g.headcount, 0);
  const useEqualWeights = rawTotalHeadcount <= 0 && working.length > 0;
  const getWeight = (g: { headcount: number }) =>
    useEqualWeights ? 1 : g.headcount;
  const totalW = working.reduce((sum, g) => sum + getWeight(g), 0);

  const toMap = (): GroupThresholdsMap => {
    const out: GroupThresholdsMap = {};
    for (const g of working) {
      out[g.groupName] = { ...g.thresholds };
    }
    return out;
  };

  if (totalW <= 0) return toMap();

  const tier1 = working.filter((g) => getWeight(g) > 0 && isLowOtBufferGroup(g.groupName));
  const tier2 = working
    .filter((g) => getWeight(g) > 0 && !isLowOtBufferGroup(g.groupName))
    .sort(
      (a, b) =>
        a.thresholds.ot150MaxPct +
        a.thresholds.ot200MaxPct -
        (b.thresholds.ot150MaxPct + b.thresholds.ot200MaxPct)
    );
  const orderedTiers = [tier1, tier2];

  // Helper to reduce a given OT cap ('ot150MaxPct' | 'ot200MaxPct') across tiers
  const reduceOtExcess = (field: 'ot150MaxPct' | 'ot200MaxPct', targetCap: number) => {
    const calcExcessPoints = () =>
      working.reduce((sum, g) => sum + getWeight(g) * g.thresholds[field], 0) -
      totalW * targetCap;

    let excessPoints = calcExcessPoints();
    if (excessPoints <= 0.001) return;

    for (const tier of orderedTiers) {
      if (excessPoints <= 0.001) break;
      const eligible = tier.filter((g) => g.thresholds[field] > 0);
      if (eligible.length === 0) continue;

      const tierCapacity = eligible.reduce(
        (sum, g) => sum + getWeight(g) * g.thresholds[field],
        0
      );
      if (tierCapacity <= 0) continue;

      if (tierCapacity <= excessPoints + 0.001) {
        // Drain entire tier OT cap to 0% and shift freed share into adminMinPct
        for (const g of eligible) {
          const delta = g.thresholds[field];
          g.thresholds[field] = 0;
          g.thresholds.adminMinPct = clampPct(g.thresholds.adminMinPct + delta);
        }
      } else {
        // Proportionally reduce each eligible group in this tier
        const ratio = excessPoints / tierCapacity;
        for (const g of eligible) {
          const reduction = Math.min(
            g.thresholds[field],
            roundTo(g.thresholds[field] * ratio, 1)
          );
          g.thresholds[field] = clampPct(g.thresholds[field] - reduction);
          g.thresholds.adminMinPct = clampPct(g.thresholds.adminMinPct + reduction);
        }
        // Fine-tune residual rounding points on the largest eligible group in tier
        let residual = calcExcessPoints();
        if (residual > 0.001) {
          const sortedByRoom = [...eligible].sort(
            (a, b) =>
              getWeight(b) * b.thresholds[field] - getWeight(a) * a.thresholds[field]
          );
          for (const g of sortedByRoom) {
            if (residual <= 0.001) break;
            const w = getWeight(g);
            const neededPerHead = Math.ceil((residual / w) * 10) / 10;
            const actualDrop = Math.min(g.thresholds[field], neededPerHead);
            if (actualDrop > 0) {
              g.thresholds[field] = clampPct(g.thresholds[field] - actualDrop);
              g.thresholds.adminMinPct = clampPct(g.thresholds.adminMinPct + actualDrop);
              residual = calcExcessPoints();
            }
          }
        }
      }

      excessPoints = calcExcessPoints();
    }
  };

  // Step 1: Compensate OT 200% and OT 150% excesses (each reduction raises adminMinPct accordingly)
  reduceOtExcess('ot200MaxPct', deptTarget.ot200MaxPct);
  reduceOtExcess('ot150MaxPct', deptTarget.ot150MaxPct);

  // Step 2: If weighted adminMinPct is still below deptTarget.adminMinPct, boost adminMinPct
  // across tiers (first using spare headroom up to 100 - ot150 - ot200, then trimming OT if needed)
  const calcAdminDeficitPoints = () =>
    totalW * deptTarget.adminMinPct -
    working.reduce((sum, g) => sum + getWeight(g) * g.thresholds.adminMinPct, 0);

  let deficitPoints = calcAdminDeficitPoints();
  if (deficitPoints > 0.001) {
    for (const tier of orderedTiers) {
      if (deficitPoints <= 0.001) break;
      for (const g of tier) {
        if (deficitPoints <= 0.001) break;
        const w = getWeight(g);
        const roomTo100 = clampPct(100 - g.thresholds.adminMinPct);
        if (roomTo100 <= 0) continue;
        const neededPerHead = Math.ceil((deficitPoints / w) * 10) / 10;
        const bump = Math.min(roomTo100, neededPerHead);
        g.thresholds.adminMinPct = clampPct(g.thresholds.adminMinPct + bump);

        // Keep admin + ot150 + ot200 <= 100 by trimming ot150 then ot200 if over 100
        const overflow = roundTo(
          g.thresholds.adminMinPct +
            g.thresholds.ot150MaxPct +
            g.thresholds.ot200MaxPct -
            100,
          1
        );
        if (overflow > 0) {
          const trim150 = Math.min(g.thresholds.ot150MaxPct, overflow);
          g.thresholds.ot150MaxPct = clampPct(g.thresholds.ot150MaxPct - trim150);
          const remOverflow = roundTo(overflow - trim150, 1);
          if (remOverflow > 0) {
            g.thresholds.ot200MaxPct = clampPct(
              g.thresholds.ot200MaxPct - Math.min(g.thresholds.ot200MaxPct, remOverflow)
            );
          }
        }
        deficitPoints = calcAdminDeficitPoints();
      }
    }
  }

  return toMap();
}

/**
 * Computes Work Hours Allocation & Salary-Converted Ratio (1.0 / 1.5 / 2.0):
 * 1. Standard admin schedule: Monday–Saturday (6 days/week), 8h/day (0h on Sundays and
 *    non-makeup company_holidays).
 * 2. Holidays (`company_holidays` where `holidayType !== 'makeup_work'`) & Sundays:
 *    0h admin, all locked OT -> 200% (`ot200RawHours`).
 * 3. Mon–Sat working days:
 *    - Subtract ONLY `unpaid_leave` & `regime_leave` (1.0 -> 0h, 0.5 -> 4h); never subtract `annual_leave`.
 *    - Offset `late_early` hours against same-day locked OT:
 *      `offsetHours = Math.min(lateHours, rawOtHours)`
 *      `adminDay = Math.max(0, standardAdminHours - lateHours + offsetHours)`
 *      `ot150Day = Math.max(0, rawOtHours - offsetHours)`
 * 4. Apply conversion multipliers: 100% × 1.0, 150% × 1.5, 200% × 2.0.
 */
export function calculateWorkHoursAllocation(params: {
  startDate: string;
  endDate: string;
  employees: Employee[];
  workShifts?: WorkShift[];
  holidays: CompanyHoliday[];
  leaveRecords: LeaveRecord[];
  overtimeForms: OvertimeFormWithItems[];
  groupNames?: string[];
  departmentFilter?: string; // 'ALL' or department name
  subjectFilter?: KpiSubjectFilter;
  thresholds?: WorkHoursThresholds;
  groupThresholds?: GroupThresholdsMap;
  referenceTodayIso?: string;
}): WorkHoursAllocationResult {
  const {
    startDate,
    endDate,
    employees,
    holidays,
    leaveRecords,
    overtimeForms,
    groupNames = [],
    departmentFilter = 'ALL',
    subjectFilter = 'ALL',
    thresholds = DEFAULT_WORK_HOURS_THRESHOLDS,
    groupThresholds,
    referenceTodayIso,
  } = params;

  const activeThresholds =
    departmentFilter && departmentFilter !== 'ALL'
      ? resolveGroupThresholds(departmentFilter, groupThresholds, thresholds)
      : { ...thresholds };

  const normalizedDeptFilter = normalizeSearchKey(
    departmentFilter === 'ALL' ? '' : departmentFilter
  );

  const activeEmployees = (employees || []).filter((emp) =>
    isEmployeeActiveForKpi(emp, startDate, endDate)
  );

  // Build quick lookup maps for OT items referencing employees
  const empById = new Map<string, Employee>();
  const empByCode = new Map<string, Employee>();
  for (const emp of employees || []) {
    empById.set(emp.id, emp);
    if (emp.employeeCode?.trim()) {
      empByCode.set(emp.employeeCode.trim().toUpperCase(), emp);
    }
  }

  // Index holidays by YYYY-MM-DD
  const holidayByDate = new Map<string, CompanyHoliday>();
  for (const h of holidays || []) {
    const hDate = normalizeDateIso(h?.holidayDate);
    if (!hDate) continue;
    holidayByDate.set(hDate, h);
  }

  const isHolidayOrSundayDate = (isoDate: string): boolean => {
    const h = holidayByDate.get(isoDate);
    if (h) {
      return h.holidayType !== 'makeup_work';
    }
    const dow = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
    return dow === 0; // Sunday
  };

  // Gather locked OT records reconciled per (memberKey, isoDate)
  interface OtDayWinner {
    hours: number;
    timestamp: number;
    isMultiDay: boolean;
    order: number;
    empId: string;
    employeeCode: string;
    employeeName: string;
    position: string;
    department: string;
    subject: 'MANAGER' | 'WORKER';
    matchedActiveEmp: boolean;
  }

  const activeEmpIdSet = new Set(activeEmployees.map((e) => e.id));
  const otWinnersByMemberDate = new Map<string, Map<string, OtDayWinner>>();

  const safeForms = Array.isArray(overtimeForms) ? overtimeForms : [];
  safeForms.forEach((form, formIndex) => {
    if (!form || form.deleted_at || !isOvertimeFormLocked(form)) return;
    const formItems = Array.isArray(form.items) ? form.items : [];
    const activeFormDates = new Set<string>();
    for (const item of formItems) {
      if (!item || item.deleted_at) continue;
      const d = normalizeDateIso(item.overtime_date || form.overtime_date);
      if (d) activeFormDates.add(d);
    }
    const isMultiDay =
      activeFormDates.size >= 2 ||
      (Array.isArray(form.overtime_dates) && form.overtime_dates.length >= 2);
    const formTimestamp = getFormEffectiveTimestamp(form);

    // Sum turns within THIS form per (memberKey, isoDate)
    const perFormMemberDate = new Map<
      string,
      Map<
        string,
        {
          hours: number;
          empId: string;
          employeeCode: string;
          employeeName: string;
          position: string;
          department: string;
          subject: 'MANAGER' | 'WORKER';
          matchedActiveEmp: boolean;
        }
      >
    >();

    for (const item of formItems) {
      if (!item || item.deleted_at) continue;
      const isoDate = normalizeDateIso(item.overtime_date || form.overtime_date);
      if (!isoDate || isoDate < startDate || isoDate > endDate) continue;

      const itemHours =
        typeof item.total_hours === 'number' &&
        Number.isFinite(item.total_hours) &&
        item.total_hours > 0
          ? item.total_hours
          : calculateHoursBetween(item.start_time, item.end_time);

      if (itemHours <= 0) continue;

      const normCode = (item.employee_code || '').trim().toUpperCase();
      const matchedEmp =
        (item.employee_id ? empById.get(item.employee_id) : undefined) ||
        (normCode ? empByCode.get(normCode) : undefined);

      const memberKey = matchedEmp
        ? matchedEmp.id
        : item.employee_id ||
          (normCode
            ? `code:${normCode}`
            : `name:${normalizeSearchKey(item.employee_name)}`);
      const department = (matchedEmp?.department || form.department || 'Khác').trim();
      const subject = classifyEmployeeSubject(matchedEmp?.position);
      const matchedActiveEmp = Boolean(matchedEmp && activeEmpIdSet.has(matchedEmp.id));

      if (!perFormMemberDate.has(memberKey)) {
        perFormMemberDate.set(memberKey, new Map());
      }
      const dateMap = perFormMemberDate.get(memberKey)!;
      const prev = dateMap.get(isoDate);
      if (prev) {
        prev.hours += itemHours;
      } else {
        dateMap.set(isoDate, {
          hours: itemHours,
          empId: matchedEmp?.id || memberKey,
          employeeCode: matchedEmp?.employeeCode || item.employee_code || '—',
          employeeName: matchedEmp?.fullName || item.employee_name || 'Nhân sự OT',
          position: matchedEmp?.position || 'Nhân viên',
          department,
          subject,
          matchedActiveEmp,
        });
      }
    }

    perFormMemberDate.forEach((dateMap, memberKey) => {
      if (!otWinnersByMemberDate.has(memberKey)) {
        otWinnersByMemberDate.set(memberKey, new Map());
      }
      const memberMap = otWinnersByMemberDate.get(memberKey)!;

      dateMap.forEach((entry, isoDate) => {
        const existing = memberMap.get(isoDate);
        const shouldReplace =
          !existing ||
          formTimestamp > existing.timestamp ||
          (formTimestamp === existing.timestamp &&
            ((isMultiDay && !existing.isMultiDay) ||
              (isMultiDay === existing.isMultiDay && formIndex > existing.order)));

        if (shouldReplace) {
          memberMap.set(isoDate, {
            hours: entry.hours,
            timestamp: formTimestamp,
            isMultiDay,
            order: formIndex,
            empId: entry.empId,
            employeeCode: entry.employeeCode,
            employeeName: entry.employeeName,
            position: entry.position,
            department: entry.department,
            subject: entry.subject,
            matchedActiveEmp: entry.matchedActiveEmp,
          });
        }
      });
    });
  });

  // Determine effectiveAdminEndDate under the "As-of Yesterday" rule:
  // - Completed period (endDate < todayIso): count full period [startDate .. endDate]
  // - Ongoing period (startDate <= todayIso <= endDate): count cumulative through yesterday (today - 1 day)
  // - Future period (startDate > todayIso): 0 elapsed days (actuals = 0), full-period budget still computed
  const todayIso =
    normalizeDateIso(referenceTodayIso) ||
    new Date().toISOString().slice(0, 10);
  const yesterdayIso = addDaysToIsoDate(todayIso, -1);
  const isOngoingPeriod = startDate <= todayIso && endDate >= todayIso;

  let effectiveAdminEndDate = endDate;
  if (endDate < todayIso) {
    effectiveAdminEndDate = endDate;
  } else if (isOngoingPeriod) {
    effectiveAdminEndDate = yesterdayIso >= startDate ? yesterdayIso : '';
  } else {
    // Future period (startDate > todayIso)
    effectiveAdminEndDate = '';
  }

  const periodDates =
    effectiveAdminEndDate && effectiveAdminEndDate >= startDate
      ? enumerateIsoDates(startDate, effectiveAdminEndDate)
      : [];
  const fullPeriodDates = enumerateIsoDates(startDate, endDate);

  // Index leave records by employeeId (excluding soft-deleted records)
  // Only `unpaid_leave` & `regime_leave` subtract standard admin hours; `late_early` feeds offset logic; `annual_leave` is never subtracted.
  const deductedLeavesByEmp = new Map<string, LeaveRecord[]>();
  const lateEarlyByEmp = new Map<string, LeaveRecord[]>();
  for (const rec of leaveRecords || []) {
    if (!rec || isLeaveRecordSoftDeleted(rec)) continue;
    if (rec.type === 'unpaid_leave' || rec.type === 'regime_leave') {
      const list = deductedLeavesByEmp.get(rec.employeeId) || [];
      list.push(rec);
      deductedLeavesByEmp.set(rec.employeeId, list);
    } else if (rec.type === 'late_early') {
      const list = lateEarlyByEmp.get(rec.employeeId) || [];
      list.push(rec);
      lateEarlyByEmp.set(rec.employeeId, list);
    }
  }

  interface BucketAcc {
    adminRawHours: number;
    ot150RawHours: number;
    ot200RawHours: number;
    lateOtOffsetHours: number;
    unpaidRegimeDeductedHours: number;
    fullPeriodStandardAdminHours: number;
    empIds: Set<string>;
    employees: EmployeeWorkHoursDetail[];
  }
  const createAcc = (): BucketAcc => ({
    adminRawHours: 0,
    ot150RawHours: 0,
    ot200RawHours: 0,
    lateOtOffsetHours: 0,
    unpaidRegimeDeductedHours: 0,
    fullPeriodStandardAdminHours: 0,
    empIds: new Set<string>(),
    employees: [],
  });

  const subjectAcc: Record<'MANAGER' | 'WORKER', BucketAcc> = {
    MANAGER: createAcc(),
    WORKER: createAcc(),
  };
  const deptAccMap = new Map<string, BucketAcc>();

  // Pre-seed configured groups so all 8 groups appear even if 0h when departmentFilter === 'ALL'
  if (!normalizedDeptFilter) {
    for (const rawName of groupNames) {
      const cleanName = (rawName || '').trim();
      if (cleanName && !deptAccMap.has(cleanName)) {
        deptAccMap.set(cleanName, createAcc());
      }
    }
  }

  const filteredAcc = createAcc();

  const matchesFilters = (dept: string, subject: 'MANAGER' | 'WORKER'): boolean => {
    if (normalizedDeptFilter && normalizeSearchKey(dept) !== normalizedDeptFilter) {
      return false;
    }
    if (subjectFilter !== 'ALL' && subject !== subjectFilter) {
      return false;
    }
    return true;
  };

  const buildEmployeeDetailSummary = (p: {
    unpaidDeductedHours: number;
    regimeDeductedHours: number;
    lateOtOffsetHours: number;
    lateUncompensatedHours: number;
  }): string => {
    const parts: string[] = [];
    if (p.unpaidDeductedHours > 0) {
      parts.push(`Trừ KL: ${formatKpiNumberVN(p.unpaidDeductedHours, 1)}h`);
    }
    if (p.regimeDeductedHours > 0) {
      parts.push(`Trừ CĐ: ${formatKpiNumberVN(p.regimeDeductedHours, 1)}h`);
    }
    if (p.lateOtOffsetHours > 0) {
      parts.push(`Bù muộn–OT: ${formatKpiNumberVN(p.lateOtOffsetHours, 1)}h`);
    }
    if (p.lateUncompensatedHours > 0) {
      parts.push(`Muộn trừ HC: ${formatKpiNumberVN(p.lateUncompensatedHours, 1)}h`);
    }
    return parts.join(' • ');
  };

  const addToBuckets = (
    empKey: string,
    dept: string,
    subject: 'MANAGER' | 'WORKER',
    adminRaw: number,
    ot150Raw: number,
    ot200Raw: number,
    offset: number,
    unpaidRegimeDeducted: number,
    fullPeriodStdAdmin: number,
    empDetail: EmployeeWorkHoursDetail
  ) => {
    const matchesDeptOnly =
      !normalizedDeptFilter || normalizeSearchKey(dept) === normalizedDeptFilter;
    if (matchesDeptOnly) {
      subjectAcc[subject].adminRawHours += adminRaw;
      subjectAcc[subject].ot150RawHours += ot150Raw;
      subjectAcc[subject].ot200RawHours += ot200Raw;
      subjectAcc[subject].lateOtOffsetHours += offset;
      subjectAcc[subject].unpaidRegimeDeductedHours += unpaidRegimeDeducted;
      subjectAcc[subject].fullPeriodStandardAdminHours += fullPeriodStdAdmin;
      subjectAcc[subject].empIds.add(empKey);
      subjectAcc[subject].employees.push(empDetail);
    }

    const matchesSubjectOnly = subjectFilter === 'ALL' || subject === subjectFilter;
    if (matchesSubjectOnly && (!normalizedDeptFilter || normalizeSearchKey(dept) === normalizedDeptFilter)) {
      if (!deptAccMap.has(dept)) deptAccMap.set(dept, createAcc());
      const dAcc = deptAccMap.get(dept)!;
      dAcc.adminRawHours += adminRaw;
      dAcc.ot150RawHours += ot150Raw;
      dAcc.ot200RawHours += ot200Raw;
      dAcc.lateOtOffsetHours += offset;
      dAcc.unpaidRegimeDeductedHours += unpaidRegimeDeducted;
      dAcc.fullPeriodStandardAdminHours += fullPeriodStdAdmin;
      dAcc.empIds.add(empKey);
      dAcc.employees.push(empDetail);
    }

    if (matchesFilters(dept, subject)) {
      filteredAcc.adminRawHours += adminRaw;
      filteredAcc.ot150RawHours += ot150Raw;
      filteredAcc.ot200RawHours += ot200Raw;
      filteredAcc.lateOtOffsetHours += offset;
      filteredAcc.unpaidRegimeDeductedHours += unpaidRegimeDeducted;
      filteredAcc.fullPeriodStandardAdminHours += fullPeriodStdAdmin;
      filteredAcc.empIds.add(empKey);
    }
  };

  for (const emp of activeEmployees) {
    const dept = (emp.department || 'Chưa phân nhóm').trim() || 'Chưa phân nhóm';
    const subject = classifyEmployeeSubject(emp.position);
    const empDeductedLeaves = deductedLeavesByEmp.get(emp.id) || [];
    const empLateRecords = lateEarlyByEmp.get(emp.id) || [];
    const empOtMap = otWinnersByMemberDate.get(emp.id);

    // Full-period standard admin hours (Mon-Sat non-holiday where isEmployeeActiveOnDate(emp, isoDate)) for OT Allowance Budget
    let empFullPeriodStdAdmin = 0;
    for (const isoDate of fullPeriodDates) {
      if (isHolidayOrSundayDate(isoDate)) continue;
      if (!isEmployeeActiveOnDate(emp, isoDate)) continue;
      empFullPeriodStdAdmin += 8;
    }

    let empAdminRaw = 0;
    let empOt150Raw = 0;
    let empOt200Raw = 0;
    let empOffset = 0;
    let empUnpaidDeducted = 0;
    let empRegimeDeducted = 0;
    let empLateRaw = 0;
    let empLateUncompensated = 0;

    for (const isoDate of periodDates) {
      const rawOtHours = empOtMap?.get(isoDate)?.hours ?? 0;

      if (isHolidayOrSundayDate(isoDate)) {
        // Sunday or non-makeup Holiday: 0h admin, all locked OT -> 200%
        empOt200Raw += rawOtHours;
        continue;
      }

      // Mon-Sat regular working day: only accrue standard 8h admin if active on isoDate
      if (!isEmployeeActiveOnDate(emp, isoDate)) {
        empOt150Raw += rawOtHours;
        continue;
      }

      // 1) Standard daily admin hours = 8h, minus ONLY unpaid_leave & regime_leave
      let unpaidFactor = 0;
      let regimeFactor = 0;
      for (const lv of empDeductedLeaves) {
        const s = normalizeDateIso(lv.startDate);
        const e = normalizeDateIso(lv.endDate) || s;
        if (!s || isoDate < s || isoDate > e) continue;
        const factor =
          s === e && typeof lv.amount === 'number' && lv.amount > 0 && lv.amount < 1
            ? lv.amount
            : 1;
        if (lv.type === 'unpaid_leave') {
          unpaidFactor += factor;
        } else {
          regimeFactor += factor;
        }
      }
      const clampedUnpaidFactor = Math.min(1, Math.max(0, unpaidFactor));
      const clampedTotalLeaveFactor = Math.min(
        1,
        Math.max(0, clampedUnpaidFactor + regimeFactor)
      );
      const clampedRegimeFactor = Math.max(
        0,
        clampedTotalLeaveFactor - clampedUnpaidFactor
      );
      const dayUnpaidDeducted = 8 * clampedUnpaidFactor;
      const dayRegimeDeducted = 8 * clampedRegimeFactor;
      const standardAdminHours = 8 * (1 - clampedTotalLeaveFactor);

      // 2) Late/early hours on exact day isoDate
      let lateHours = 0;
      for (const lr of empLateRecords) {
        const s = normalizeDateIso(lr.startDate);
        const e = normalizeDateIso(lr.endDate) || s;
        if (!s || isoDate < s || isoDate > e) continue;
        const amt = Number(lr.amount);
        if (Number.isFinite(amt) && amt > 0) {
          lateHours += amt;
        }
      }

      // 3) Offset late/early against same-day locked OT
      const offsetHours = Math.min(lateHours, rawOtHours);
      const dayAdminHours = Math.max(0, standardAdminHours - lateHours + offsetHours);
      const dayOt150Hours = Math.max(0, rawOtHours - offsetHours);
      const dayLateUncompensated = Math.max(0, standardAdminHours - dayAdminHours);

      empAdminRaw += dayAdminHours;
      empOt150Raw += dayOt150Hours;
      empOffset += offsetHours;
      empUnpaidDeducted += dayUnpaidDeducted;
      empRegimeDeducted += dayRegimeDeducted;
      empLateRaw += lateHours;
      empLateUncompensated += dayLateUncompensated;
    }

    const totalUnpaidRegimeDeducted = roundTo(empUnpaidDeducted + empRegimeDeducted, 1);
    const empOt150Conv = roundTo(empOt150Raw * 1.5, 1);
    const empOt200Conv = roundTo(empOt200Raw * 2.0, 1);
    const empAdminConv = roundTo(empAdminRaw * 1.0, 1);
    const empTotalConv = roundTo(empAdminConv + empOt150Conv + empOt200Conv, 1);

    const empDetail: EmployeeWorkHoursDetail = {
      employeeId: emp.id,
      employeeCode: emp.employeeCode || '—',
      fullName: emp.fullName || 'Chưa rõ tên',
      position: emp.position || 'Nhân viên',
      department: dept,
      adminHours: empAdminConv,
      ot150RawHours: roundTo(empOt150Raw, 1),
      ot150Hours: empOt150Conv,
      ot200RawHours: roundTo(empOt200Raw, 1),
      ot200Hours: empOt200Conv,
      totalHours: empTotalConv,
      unpaidDeductedHours: roundTo(empUnpaidDeducted, 1),
      regimeDeductedHours: roundTo(empRegimeDeducted, 1),
      unpaidRegimeDeductedHours: totalUnpaidRegimeDeducted,
      lateRawHours: roundTo(empLateRaw, 1),
      lateOtOffsetHours: roundTo(empOffset, 1),
      lateUncompensatedHours: roundTo(empLateUncompensated, 1),
      detailSummary: buildEmployeeDetailSummary({
        unpaidDeductedHours: roundTo(empUnpaidDeducted, 1),
        regimeDeductedHours: roundTo(empRegimeDeducted, 1),
        lateOtOffsetHours: roundTo(empOffset, 1),
        lateUncompensatedHours: roundTo(empLateUncompensated, 1),
      }),
    };

    addToBuckets(
      emp.id,
      dept,
      subject,
      empAdminRaw,
      empOt150Raw,
      empOt200Raw,
      empOffset,
      totalUnpaidRegimeDeducted,
      empFullPeriodStdAdmin,
      empDetail
    );
  }

  // Also include any locked OT records whose employee was not in activeEmployees (strictly within cutoff)
  if (effectiveAdminEndDate) {
    otWinnersByMemberDate.forEach((dateMap, memberKey) => {
      let extraOt150 = 0;
      let extraOt200 = 0;
      let meta: OtDayWinner | null = null;
      dateMap.forEach((winner, isoDate) => {
        if (winner.matchedActiveEmp) return;
        if (isoDate > effectiveAdminEndDate) return;
        meta = winner;
        if (isHolidayOrSundayDate(isoDate)) {
          extraOt200 += winner.hours;
        } else {
          extraOt150 += winner.hours;
        }
      });
      if (!meta || (extraOt150 === 0 && extraOt200 === 0)) return;
      const sample: OtDayWinner = meta;
      const ot150Conv = roundTo(extraOt150 * 1.5, 1);
      const ot200Conv = roundTo(extraOt200 * 2.0, 1);
      const detail: EmployeeWorkHoursDetail = {
        employeeId: sample.empId,
        employeeCode: sample.employeeCode,
        fullName: sample.employeeName,
        position: sample.position,
        department: sample.department || 'Chưa phân nhóm',
        adminHours: 0,
        ot150RawHours: roundTo(extraOt150, 1),
        ot150Hours: ot150Conv,
        ot200RawHours: roundTo(extraOt200, 1),
        ot200Hours: ot200Conv,
        totalHours: roundTo(ot150Conv + ot200Conv, 1),
        unpaidDeductedHours: 0,
        regimeDeductedHours: 0,
        unpaidRegimeDeductedHours: 0,
        lateRawHours: 0,
        lateOtOffsetHours: 0,
        lateUncompensatedHours: 0,
        detailSummary: 'Chỉ phát sinh tăng ca',
      };
      addToBuckets(
        memberKey,
        sample.department || 'Chưa phân nhóm',
        sample.subject,
        0,
        extraOt150,
        extraOt200,
        0,
        0,
        0,
        detail
      );
    });
  }

  const overall = finalizeMetrics({
    adminRawHours: filteredAcc.adminRawHours,
    ot150RawHours: filteredAcc.ot150RawHours,
    ot200RawHours: filteredAcc.ot200RawHours,
    lateOtOffsetHours: filteredAcc.lateOtOffsetHours,
    unpaidRegimeDeductedHours: filteredAcc.unpaidRegimeDeductedHours,
    fullPeriodStandardAdminHours: filteredAcc.fullPeriodStandardAdminHours,
    employeeCount: filteredAcc.empIds.size,
    thresholds: activeThresholds,
  });

  const sortEmployees = (list: EmployeeWorkHoursDetail[]) =>
    [...list].sort(
      (a, b) =>
        b.totalHours - a.totalHours ||
        a.employeeCode.localeCompare(b.employeeCode, 'vi')
    );

  const bySubject: WorkHoursBreakdownRow[] = [
    {
      key: 'MANAGER',
      label: 'Quản lý (관리자)',
      thresholds: activeThresholds,
      employees: sortEmployees(subjectAcc.MANAGER.employees),
      ...finalizeMetrics({
        adminRawHours: subjectAcc.MANAGER.adminRawHours,
        ot150RawHours: subjectAcc.MANAGER.ot150RawHours,
        ot200RawHours: subjectAcc.MANAGER.ot200RawHours,
        lateOtOffsetHours: subjectAcc.MANAGER.lateOtOffsetHours,
        unpaidRegimeDeductedHours: subjectAcc.MANAGER.unpaidRegimeDeductedHours,
        fullPeriodStandardAdminHours: subjectAcc.MANAGER.fullPeriodStandardAdminHours,
        employeeCount: subjectAcc.MANAGER.empIds.size,
        thresholds: activeThresholds,
      }),
    },
    {
      key: 'WORKER',
      label: 'Công nhân (작업자)',
      thresholds: activeThresholds,
      employees: sortEmployees(subjectAcc.WORKER.employees),
      ...finalizeMetrics({
        adminRawHours: subjectAcc.WORKER.adminRawHours,
        ot150RawHours: subjectAcc.WORKER.ot150RawHours,
        ot200RawHours: subjectAcc.WORKER.ot200RawHours,
        lateOtOffsetHours: subjectAcc.WORKER.lateOtOffsetHours,
        unpaidRegimeDeductedHours: subjectAcc.WORKER.unpaidRegimeDeductedHours,
        fullPeriodStandardAdminHours: subjectAcc.WORKER.fullPeriodStandardAdminHours,
        employeeCount: subjectAcc.WORKER.empIds.size,
        thresholds: activeThresholds,
      }),
    },
  ];

  const byDepartment: WorkHoursBreakdownRow[] = Array.from(deptAccMap.entries())
    .map(([deptName, acc]) => {
      const rowThresholds = resolveGroupThresholds(
        deptName,
        groupThresholds,
        thresholds
      );
      return {
        key: deptName,
        label: deptName,
        thresholds: rowThresholds,
        employees: sortEmployees(acc.employees),
        ...finalizeMetrics({
          adminRawHours: acc.adminRawHours,
          ot150RawHours: acc.ot150RawHours,
          ot200RawHours: acc.ot200RawHours,
          lateOtOffsetHours: acc.lateOtOffsetHours,
          unpaidRegimeDeductedHours: acc.unpaidRegimeDeductedHours,
          fullPeriodStandardAdminHours: acc.fullPeriodStandardAdminHours,
          employeeCount: acc.empIds.size,
          thresholds: rowThresholds,
        }),
      };
    })
    .sort((a, b) => b.totalHours - a.totalHours || a.label.localeCompare(b.label, 'vi'));

  return {
    startDate,
    endDate,
    effectiveAdminEndDate,
    isOngoingPeriod,
    activeThresholds,
    overall,
    bySubject,
    byDepartment,
  };
}

/**
 * Evaluates KPI Grade (A / B / C) according to exact rule:
 * - operator '>=': ratio = (actual / target) * 100
 * - operator '<=': if actual <= target => ratio = 100%, else ratio = (target / actual) * 100
 * - ratio >= 100% => 'A'
 * - 90% <= ratio < 100% => 'B'
 * - ratio < 90% => 'C'
 */
export function evaluateKpiGrade(
  actual: number | null | undefined,
  target: number,
  operator: KpiOperator
): KpiGradeResult {
  if (actual === null || actual === undefined || !Number.isFinite(actual)) {
    return { ratio: null, grade: null };
  }
  if (!Number.isFinite(target) || target <= 0) {
    const ok = operator === '>=' ? actual >= target : actual <= target;
    return { ratio: ok ? 100 : 0, grade: ok ? 'A' : 'C' };
  }

  let ratio: number;
  if (operator === '<=') {
    if (actual <= target) {
      ratio = 100;
    } else {
      ratio = actual > 0 ? (target / actual) * 100 : 0;
    }
  } else {
    ratio = (actual / target) * 100;
  }

  const roundedRatio = roundTo(Math.max(0, ratio), 1);
  let grade: KpiGrade;
  if (roundedRatio >= 100) {
    grade = 'A';
  } else if (roundedRatio >= 90) {
    grade = 'B';
  } else {
    grade = 'C';
  }

  return { ratio: roundedRatio, grade };
}

export function resolveAutoKpiActual(
  autoSource: KpiAutoSource,
  metrics: WorkHoursMetrics
): number | null {
  if (autoSource === 'MANUAL') return null;
  if (metrics.totalHours <= 0) return null;
  switch (autoSource) {
    case 'WORK_HOURS_100_PCT':
      return metrics.adminPct;
    case 'WORK_HOURS_150_PCT':
      return metrics.ot150Pct;
    case 'WORK_HOURS_200_PCT':
      return metrics.ot200Pct;
    case 'WORK_HOURS_COMPLIANCE':
      return metrics.compliancePct;
    default:
      return null;
  }
}

export function buildKpiEvaluationRows(params: {
  items: DepartmentKpiItem[];
  records: DepartmentKpiRecord[];
  periodType: KpiPeriodMode;
  year: number;
  periodValue: number;
  workHoursMetrics: WorkHoursMetrics;
}): KpiEvaluationRow[] {
  const { items, records, periodType, year, periodValue, workHoursMetrics } = params;
  const recordMap = new Map<string, DepartmentKpiRecord>();
  for (const r of records || []) {
    if (
      r.period_type === periodType &&
      r.year === year &&
      r.period_value === periodValue
    ) {
      recordMap.set(r.kpi_item_id, r);
    }
  }

  return (items || [])
    .filter((i) => i.is_active !== false)
    .sort((a, b) => a.item_order - b.item_order)
    .map((item) => {
      const isAuto = item.auto_source !== 'MANUAL';
      const rec = recordMap.get(item.id);
      const actualValue = isAuto
        ? resolveAutoKpiActual(item.auto_source, workHoursMetrics)
        : rec?.actual_value ?? null;
      const { ratio, grade } = evaluateKpiGrade(
        actualValue,
        item.target_value,
        item.operator
      );
      return {
        item,
        actualValue,
        isAuto,
        ratio,
        grade,
        note: rec?.note || '',
      };
    });
}

export function buildKpiAnnualMatrix(params: {
  items: DepartmentKpiItem[];
  records: DepartmentKpiRecord[];
  year: number;
  monthlyWorkMetrics: Record<number, WorkHoursMetrics>; // 1..12
}): KpiAnnualRow[] {
  const { items, records, year, monthlyWorkMetrics } = params;

  const manualMap = new Map<string, number | null>();
  for (const r of records || []) {
    if (r.period_type === 'month' && r.year === year) {
      manualMap.set(`${r.kpi_item_id}::${r.period_value}`, r.actual_value);
    }
  }

  return (items || [])
    .filter((i) => i.is_active !== false)
    .sort((a, b) => a.item_order - b.item_order)
    .map((item) => {
      const isAuto = item.auto_source !== 'MANUAL';
      const months: Record<number, KpiAnnualMonthCell> = {};
      const validValues: number[] = [];

      for (let m = 1; m <= 12; m += 1) {
        const metrics = monthlyWorkMetrics[m];
        const actualValue = isAuto
          ? metrics
            ? resolveAutoKpiActual(item.auto_source, metrics)
            : null
          : manualMap.get(`${item.id}::${m}`) ?? null;
        if (actualValue !== null && Number.isFinite(actualValue)) {
          validValues.push(actualValue);
        }
        const { ratio, grade } = evaluateKpiGrade(
          actualValue,
          item.target_value,
          item.operator
        );
        months[m] = {
          month: m,
          actualValue,
          ratio,
          grade,
        };
      }

      const annualActual =
        validValues.length > 0
          ? roundTo(
              validValues.reduce((sum, v) => sum + v, 0) / validValues.length,
              1
            )
          : null;
      const { ratio: annualRatio, grade: annualGrade } = evaluateKpiGrade(
        annualActual,
        item.target_value,
        item.operator
      );

      return {
        item,
        isAuto,
        months,
        annualActual,
        annualRatio,
        annualGrade,
      };
    });
}
