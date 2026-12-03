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

export const DEFAULT_WORK_HOURS_THRESHOLDS: WorkHoursThresholds = {
  adminMinPct: 65,
  ot150MaxPct: 30,
  ot200MaxPct: 5,
};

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
  adminPct: number;
  ot150Pct: number;
  ot200Pct: number;
  compliancePct: number;
  adminAlert: boolean;
  ot150Alert: boolean;
  ot200Alert: boolean;
  employeeCount: number;
}

export interface WorkHoursBreakdownRow extends WorkHoursMetrics {
  key: string;
  label: string;
  subLabel?: string;
}

export interface WorkHoursAllocationResult {
  startDate: string;
  endDate: string;
  effectiveAdminEndDate: string;
  overall: WorkHoursMetrics;
  bySubject: WorkHoursBreakdownRow[]; // Quản lý vs Công nhân
  byDepartment: WorkHoursBreakdownRow[]; // Per Nhóm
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

function isEmployeeActiveForKpi(emp: Employee): boolean {
  return emp.status === 'Đang làm việc' || emp.status === 'Đang thử việc';
}

function finalizeMetrics(params: {
  adminRawHours: number;
  ot150RawHours: number;
  ot200RawHours: number;
  lateOtOffsetHours: number;
  employeeCount: number;
  thresholds: WorkHoursThresholds;
}): WorkHoursMetrics {
  const adminRawHours = roundTo(Math.max(0, params.adminRawHours), 1);
  const ot150RawHours = roundTo(Math.max(0, params.ot150RawHours), 1);
  const ot200RawHours = roundTo(Math.max(0, params.ot200RawHours), 1);
  const lateOtOffsetHours = roundTo(Math.max(0, params.lateOtOffsetHours), 1);

  const adminHours = roundTo(adminRawHours * 1.0, 1);
  const ot150Hours = roundTo(ot150RawHours * 1.5, 1);
  const ot200Hours = roundTo(ot200RawHours * 2.0, 1);
  const totalHours = roundTo(adminHours + ot150Hours + ot200Hours, 1);

  const adminPct = totalHours > 0 ? roundTo((adminHours / totalHours) * 100, 1) : 0;
  const ot150Pct = totalHours > 0 ? roundTo((ot150Hours / totalHours) * 100, 1) : 0;
  const ot200Pct = totalHours > 0 ? roundTo((ot200Hours / totalHours) * 100, 1) : 0;

  const { adminMinPct, ot150MaxPct, ot200MaxPct } = params.thresholds;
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
  departmentFilter?: string; // 'ALL' or department name
  subjectFilter?: KpiSubjectFilter;
  thresholds?: WorkHoursThresholds;
  referenceTodayIso?: string;
}): WorkHoursAllocationResult {
  const {
    startDate,
    endDate,
    employees,
    holidays,
    leaveRecords,
    overtimeForms,
    departmentFilter = 'ALL',
    subjectFilter = 'ALL',
    thresholds = DEFAULT_WORK_HOURS_THRESHOLDS,
    referenceTodayIso,
  } = params;

  const normalizedDeptFilter = normalizeSearchKey(
    departmentFilter === 'ALL' ? '' : departmentFilter
  );

  const activeEmployees = (employees || []).filter(isEmployeeActiveForKpi);

  // Build quick lookup maps for OT items referencing employees
  const empById = new Map<string, Employee>();
  const empByCode = new Map<string, Employee>();
  for (const emp of employees || []) {
    empById.set(emp.id, emp);
    if (emp.employeeCode?.trim()) {
      empByCode.set(emp.employeeCode.trim().toUpperCase(), emp);
    }
  }

  // Index holidays by YYYY-MM-DD (if multiple on same date, non-makeup_work takes precedence unless explicitly makeup_work)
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
    department: string;
    subject: 'MANAGER' | 'WORKER';
    matchedActiveEmp: boolean;
  }

  const activeEmpIdSet = new Set(activeEmployees.map((e) => e.id));
  const otWinnersByMemberDate = new Map<string, Map<string, OtDayWinner>>();
  let latestLockedOtDateInRange = '';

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
          department,
          subject,
          matchedActiveEmp,
        });
      }

      if (isoDate > latestLockedOtDateInRange) {
        latestLockedOtDateInRange = isoDate;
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
            department: entry.department,
            subject: entry.subject,
            matchedActiveEmp: entry.matchedActiveEmp,
          });
        }
      });
    });
  });

  // Determine effectiveAdminEndDate so an ongoing month/week only counts elapsed working days
  const todayIso =
    normalizeDateIso(referenceTodayIso) ||
    new Date().toISOString().slice(0, 10);
  let effectiveAdminEndDate = endDate;
  if (endDate > todayIso) {
    if (startDate <= todayIso) {
      effectiveAdminEndDate =
        latestLockedOtDateInRange && latestLockedOtDateInRange > todayIso
          ? latestLockedOtDateInRange
          : todayIso;
    } else {
      // Pure future period
      effectiveAdminEndDate = latestLockedOtDateInRange || '';
    }
  }

  const periodDates =
    effectiveAdminEndDate && effectiveAdminEndDate >= startDate
      ? enumerateIsoDates(startDate, effectiveAdminEndDate)
      : [];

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
    empIds: Set<string>;
  }
  const createAcc = (): BucketAcc => ({
    adminRawHours: 0,
    ot150RawHours: 0,
    ot200RawHours: 0,
    lateOtOffsetHours: 0,
    empIds: new Set<string>(),
  });

  const subjectAcc: Record<'MANAGER' | 'WORKER', BucketAcc> = {
    MANAGER: createAcc(),
    WORKER: createAcc(),
  };
  const deptAccMap = new Map<string, BucketAcc>();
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

  const addToBuckets = (
    empKey: string,
    dept: string,
    subject: 'MANAGER' | 'WORKER',
    adminRaw: number,
    ot150Raw: number,
    ot200Raw: number,
    offset: number
  ) => {
    const matchesDeptOnly =
      !normalizedDeptFilter || normalizeSearchKey(dept) === normalizedDeptFilter;
    if (matchesDeptOnly) {
      subjectAcc[subject].adminRawHours += adminRaw;
      subjectAcc[subject].ot150RawHours += ot150Raw;
      subjectAcc[subject].ot200RawHours += ot200Raw;
      subjectAcc[subject].lateOtOffsetHours += offset;
      subjectAcc[subject].empIds.add(empKey);
    }

    const matchesSubjectOnly = subjectFilter === 'ALL' || subject === subjectFilter;
    if (matchesSubjectOnly) {
      if (!deptAccMap.has(dept)) deptAccMap.set(dept, createAcc());
      const dAcc = deptAccMap.get(dept)!;
      dAcc.adminRawHours += adminRaw;
      dAcc.ot150RawHours += ot150Raw;
      dAcc.ot200RawHours += ot200Raw;
      dAcc.lateOtOffsetHours += offset;
      dAcc.empIds.add(empKey);
    }

    if (matchesFilters(dept, subject)) {
      filteredAcc.adminRawHours += adminRaw;
      filteredAcc.ot150RawHours += ot150Raw;
      filteredAcc.ot200RawHours += ot200Raw;
      filteredAcc.lateOtOffsetHours += offset;
      filteredAcc.empIds.add(empKey);
    }
  };

  for (const emp of activeEmployees) {
    const dept = (emp.department || 'Chưa phân nhóm').trim() || 'Chưa phân nhóm';
    const subject = classifyEmployeeSubject(emp.position);
    const joinIso = normalizeDateIso(emp.joinDate || emp.join_date);
    const empDeductedLeaves = deductedLeavesByEmp.get(emp.id) || [];
    const empLateRecords = lateEarlyByEmp.get(emp.id) || [];
    const empOtMap = otWinnersByMemberDate.get(emp.id);

    let empAdminRaw = 0;
    let empOt150Raw = 0;
    let empOt200Raw = 0;
    let empOffset = 0;

    for (const isoDate of periodDates) {
      const rawOtHours = empOtMap?.get(isoDate)?.hours ?? 0;

      if (isHolidayOrSundayDate(isoDate)) {
        // Sunday or non-makeup Holiday: 0h admin, all locked OT -> 200%
        empOt200Raw += rawOtHours;
        continue;
      }

      // Mon-Sat regular working day: check joinDate first
      if (joinIso && isoDate < joinIso) {
        empOt150Raw += rawOtHours;
        continue;
      }

      // 1) Standard daily admin hours = 8h, minus ONLY unpaid_leave & regime_leave
      let leaveFactor = 0;
      for (const lv of empDeductedLeaves) {
        const s = normalizeDateIso(lv.startDate);
        const e = normalizeDateIso(lv.endDate) || s;
        if (!s || isoDate < s || isoDate > e) continue;
        if (s === e && typeof lv.amount === 'number' && lv.amount > 0 && lv.amount < 1) {
          leaveFactor += lv.amount;
        } else {
          leaveFactor += 1;
        }
      }
      const clampedLeaveFactor = Math.min(1, Math.max(0, leaveFactor));
      const standardAdminHours = 8 * (1 - clampedLeaveFactor);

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

      empAdminRaw += dayAdminHours;
      empOt150Raw += dayOt150Hours;
      empOffset += offsetHours;
    }

    // Handle any locked OT dates for this employee outside periodDates (if any exist in [startDate..endDate])
    if (empOtMap) {
      empOtMap.forEach((winner, isoDate) => {
        if (effectiveAdminEndDate && isoDate <= effectiveAdminEndDate) return;
        if (isHolidayOrSundayDate(isoDate)) {
          empOt200Raw += winner.hours;
        } else {
          empOt150Raw += winner.hours;
        }
      });
    }

    addToBuckets(
      emp.id,
      dept,
      subject,
      empAdminRaw,
      empOt150Raw,
      empOt200Raw,
      empOffset
    );
  }

  // Also include any locked OT records whose employee was not in activeEmployees
  otWinnersByMemberDate.forEach((dateMap, memberKey) => {
    dateMap.forEach((winner, isoDate) => {
      if (winner.matchedActiveEmp) return;
      const is200 = isHolidayOrSundayDate(isoDate);
      addToBuckets(
        memberKey,
        winner.department || 'Chưa phân nhóm',
        winner.subject,
        0,
        is200 ? 0 : winner.hours,
        is200 ? winner.hours : 0,
        0
      );
    });
  });

  const overall = finalizeMetrics({
    adminRawHours: filteredAcc.adminRawHours,
    ot150RawHours: filteredAcc.ot150RawHours,
    ot200RawHours: filteredAcc.ot200RawHours,
    lateOtOffsetHours: filteredAcc.lateOtOffsetHours,
    employeeCount: filteredAcc.empIds.size,
    thresholds,
  });

  const bySubject: WorkHoursBreakdownRow[] = [
    {
      key: 'MANAGER',
      label: 'Quản lý (관리자)',
      ...finalizeMetrics({
        adminRawHours: subjectAcc.MANAGER.adminRawHours,
        ot150RawHours: subjectAcc.MANAGER.ot150RawHours,
        ot200RawHours: subjectAcc.MANAGER.ot200RawHours,
        lateOtOffsetHours: subjectAcc.MANAGER.lateOtOffsetHours,
        employeeCount: subjectAcc.MANAGER.empIds.size,
        thresholds,
      }),
    },
    {
      key: 'WORKER',
      label: 'Công nhân (작업자)',
      ...finalizeMetrics({
        adminRawHours: subjectAcc.WORKER.adminRawHours,
        ot150RawHours: subjectAcc.WORKER.ot150RawHours,
        ot200RawHours: subjectAcc.WORKER.ot200RawHours,
        lateOtOffsetHours: subjectAcc.WORKER.lateOtOffsetHours,
        employeeCount: subjectAcc.WORKER.empIds.size,
        thresholds,
      }),
    },
  ];

  const byDepartment: WorkHoursBreakdownRow[] = Array.from(deptAccMap.entries())
    .map(([deptName, acc]) => ({
      key: deptName,
      label: deptName,
      ...finalizeMetrics({
        adminRawHours: acc.adminRawHours,
        ot150RawHours: acc.ot150RawHours,
        ot200RawHours: acc.ot200RawHours,
        lateOtOffsetHours: acc.lateOtOffsetHours,
        employeeCount: acc.empIds.size,
        thresholds,
      }),
    }))
    .sort((a, b) => b.totalHours - a.totalHours || a.label.localeCompare(b.label, 'vi'));

  return {
    startDate,
    endDate,
    effectiveAdminEndDate,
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
