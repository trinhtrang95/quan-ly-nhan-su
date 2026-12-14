import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Table2,
  Users,
} from 'lucide-react';
import { DepartmentGroup, Employee, LeaveRecord } from '../../types/hr';
import {
  calculateWorkHoursAllocation,
  DEFAULT_TECHNICAL_GROUPS,
  findWeekForIsoDate,
  formatKpiNumberVN,
  getCompanyWeeksOfYear,
  getPeriodDateRange,
  GroupThresholdsMap,
  KpiPeriodMode,
  WorkHoursThresholds,
} from '../../utils/departmentKpiLogic';
import {
  getActiveEmployeesOnDate,
  isEmployeeActiveOnDate,
} from '../../utils/hrCalculations';
import {
  fetchDepartmentGroupThresholds,
  getCachedDepartmentGroupThresholds,
  loadLocalGroupThresholds,
  loadWorkHoursThresholds,
  saveDepartmentAndGroupThresholds,
} from '../../utils/departmentKpiSupabase';
import { exportDepartmentKpiToExcel } from '../../utils/departmentKpiExport';
import {
  fetchOvertimeForms,
  getCachedOvertimeForms,
  getLocalTodayIsoDate,
  OvertimeFormWithItems,
} from '../../utils/overtimeFormsService';
import { CompanyHoliday, WorkShift } from '../../utils/workScheduleLogic';
import {
  fetchAllCompanyHolidays,
  fetchWorkShifts,
  getCachedAllCompanyHolidays,
  getCachedWorkShifts,
} from '../../utils/workScheduleSupabase';
import { subscribeToSyncDomain } from '../../hooks/useGlobalRealtimeSync';
import { DataTableCardShell } from '../common/DataTableCardShell';
import { DepartmentEmployeeSubtable } from './DepartmentEmployeeSubtable';
import { DepartmentKpiChartPanel } from './DepartmentKpiChartPanel';
import { KpiThresholdSettingsModal } from './KpiModals';

export interface DepartmentKpiViewProps {
  employees: Employee[];
  groups: DepartmentGroup[];
  leaveRecords: LeaveRecord[];
  activeCompanyId?: string | null;
  isAdmin?: boolean;
  onShowToast?: (msg: string) => void;
}

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => idx + 1);

function formatIsoToDDMMYYYY(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const DepartmentKpiView: React.FC<DepartmentKpiViewProps> = ({
  employees,
  groups,
  leaveRecords,
  activeCompanyId,
  onShowToast,
}) => {
  const todayInfo = useMemo(() => {
    const todayIso = getLocalTodayIsoDate();
    const [y, m] = todayIso.split('-').map(Number);
    const weekMatch = findWeekForIsoDate(todayIso, y || 2026);
    return {
      todayIso,
      year: Number.isFinite(y) ? y : 2026,
      month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 12,
      weekYear: weekMatch.year,
      weekNumber: weekMatch.weekNumber,
    };
  }, []);

  // Period & filter state — default to KPI Tuần (Sat -> Fri)
  const [periodMode, setPeriodMode] = useState<KpiPeriodMode>('week');
  const [selectedYear, setSelectedYear] = useState<number>(todayInfo.weekYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(todayInfo.month);
  const [selectedWeek, setSelectedWeek] = useState<number>(todayInfo.weekNumber);
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');

  const initialCachedThresholds = getCachedDepartmentGroupThresholds();
  const initialCachedShifts = getCachedWorkShifts();
  const initialCachedHolidays = getCachedAllCompanyHolidays();
  const initialOvertimeFilter = { year: todayInfo.weekYear };
  const initialCachedOvertime =
    getCachedOvertimeForms(initialOvertimeFilter) ?? getCachedOvertimeForms();

  const [thresholds, setThresholds] = useState<WorkHoursThresholds>(
    () => initialCachedThresholds?.overallThresholds ?? loadWorkHoursThresholds()
  );
  const [groupThresholds, setGroupThresholds] = useState<GroupThresholdsMap>(
    () => initialCachedThresholds?.groupThresholds ?? loadLocalGroupThresholds()
  );

  // Operational data for auto-computation
  const [workShifts, setWorkShifts] = useState<WorkShift[]>(
    () => initialCachedShifts ?? []
  );
  const [holidays, setHolidays] = useState<CompanyHoliday[]>(
    () => initialCachedHolidays ?? []
  );
  const [overtimeForms, setOvertimeForms] = useState<OvertimeFormWithItems[]>(
    () => initialCachedOvertime ?? []
  );

  // UI states
  const [isLoading, setIsLoading] = useState<boolean>(
    () =>
      initialCachedShifts === null ||
      initialCachedHolidays === null ||
      initialCachedOvertime === null
  );
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isThresholdModalOpen, setIsThresholdModalOpen] = useState<boolean>(false);
  const [detailViewMode, setDetailViewMode] = useState<'table' | 'chart'>('table');
  const [expandedDepts, setExpandedDepts] = useState<Record<string, boolean>>({});

  const activePeriodValueForFetch =
    periodMode === 'week'
      ? selectedWeek
      : periodMode === 'month'
        ? selectedMonth
        : 0;

  const periodRangeForFetch = useMemo(
    () => getPeriodDateRange(periodMode, selectedYear, activePeriodValueForFetch),
    [periodMode, selectedYear, activePeriodValueForFetch]
  );

  const overtimeFilter = useMemo(() => {
    if (periodMode === 'month') {
      return { year: selectedYear, month: selectedMonth };
    }
    if (periodMode === 'year') {
      return { year: selectedYear };
    }
    const startYear = Number(periodRangeForFetch.startDate.slice(0, 4));
    const endYear = Number(periodRangeForFetch.endDate.slice(0, 4));
    if (Number.isFinite(startYear) && startYear === endYear) {
      return { year: startYear };
    }
    return undefined;
  }, [
    periodMode,
    selectedYear,
    selectedMonth,
    periodRangeForFetch.startDate,
    periodRangeForFetch.endDate,
  ]);

  const onShowToastRef = useRef(onShowToast);
  onShowToastRef.current = onShowToast;

  const loadAllData = useCallback(
    async (notify = false, silent = false) => {
      if (!silent) {
        setIsLoading(true);
      }
      try {
        const [shiftsRes, holidaysRes, formsRes, thresholdsRes] = await Promise.all([
          fetchWorkShifts(activeCompanyId),
          fetchAllCompanyHolidays(),
          fetchOvertimeForms(overtimeFilter),
          fetchDepartmentGroupThresholds(),
        ]);
        setWorkShifts(shiftsRes.shifts);
        setHolidays(holidaysRes.holidays);
        setOvertimeForms(formsRes.forms);
        setThresholds(thresholdsRes.overallThresholds);
        setGroupThresholds(thresholdsRes.groupThresholds);

        if (notify) {
          onShowToastRef.current?.('Đã làm mới dữ liệu KPI Bộ phận mới nhất.');
        }
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [activeCompanyId, overtimeFilter]
  );

  useEffect(() => {
    const cachedForms = getCachedOvertimeForms(overtimeFilter);
    if (cachedForms) {
      setOvertimeForms(cachedForms);
    }
    const hasAllCached =
      getCachedWorkShifts() !== null &&
      getCachedAllCompanyHolidays() !== null &&
      cachedForms !== null;
    void loadAllData(false, hasAllCached);
  }, [loadAllData, overtimeFilter]);

  // Centralized global sync subscriptions for KPI thresholds, overtime forms, shifts, and holidays
  useEffect(() => {
    return subscribeToSyncDomain(
      ['department_kpi', 'overtime', 'work_schedule'],
      ({ domain }) => {
        if (domain === 'department_kpi') {
          void loadAllData(false, true);
          return;
        }
        if (domain === 'overtime') {
          void fetchOvertimeForms(overtimeFilter)
            .then((res) => setOvertimeForms(res.forms))
            .catch(() => {});
          return;
        }
        if (domain === 'work_schedule') {
          void Promise.all([
            fetchWorkShifts(activeCompanyId),
            fetchAllCompanyHolidays(),
          ])
            .then(([shiftsRes, holidaysRes]) => {
              setWorkShifts(shiftsRes.shifts);
              setHolidays(holidaysRes.holidays);
            })
            .catch(() => {});
        }
      }
    );
  }, [activeCompanyId, loadAllData, overtimeFilter]);

  const weekOptions = useMemo(
    () => getCompanyWeeksOfYear(selectedYear),
    [selectedYear]
  );

  useEffect(() => {
    if (selectedWeek > weekOptions.length && weekOptions.length > 0) {
      setSelectedWeek(weekOptions.length);
    }
  }, [selectedWeek, weekOptions.length]);

  const yearOptions = useMemo(() => {
    const base = new Set<number>([2025, 2026, 2027, selectedYear, todayInfo.year]);
    return Array.from(base).sort((a, b) => b - a);
  }, [selectedYear, todayInfo.year]);

  const departmentOptions = useMemo(() => {
    const map = new Map<string, string>();
    const register = (raw?: string | null) => {
      const clean = (raw || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    };
    groups.forEach((g) => register(g.name));
    employees.forEach((e) => {
      if (!isEmployeeActiveOnDate(e, todayInfo.todayIso)) return;
      register(e.department);
    });
    if (map.size === 0) {
      DEFAULT_TECHNICAL_GROUPS.forEach(register);
    }
    return Array.from(map.values());
  }, [groups, employees, todayInfo.todayIso]);

  useEffect(() => {
    if (
      departmentFilter !== 'ALL' &&
      departmentOptions.length > 0 &&
      !departmentOptions.some(
        (dept) => dept.trim().toLowerCase() === departmentFilter.trim().toLowerCase()
      )
    ) {
      setDepartmentFilter('ALL');
    }
  }, [departmentFilter, departmentOptions]);

  const modalGroupHeadcounts = useMemo(() => {
    const countByKey = new Map<string, number>();
    const activeToday = getActiveEmployeesOnDate(employees, todayInfo.todayIso);
    for (const emp of activeToday) {
      const deptKey = (emp.department || '').trim().toLowerCase();
      if (!deptKey) continue;
      countByKey.set(deptKey, (countByKey.get(deptKey) ?? 0) + 1);
    }
    return departmentOptions.map((groupName) => ({
      groupName,
      headcount: countByKey.get(groupName.trim().toLowerCase()) ?? 0,
    }));
  }, [departmentOptions, employees, todayInfo.todayIso]);

  const activePeriodValue =
    periodMode === 'week'
      ? selectedWeek
      : periodMode === 'month'
        ? selectedMonth
        : 0;

  const periodRange = useMemo(
    () => getPeriodDateRange(periodMode, selectedYear, activePeriodValue),
    [periodMode, selectedYear, activePeriodValue]
  );

  const periodLabel = useMemo(() => {
    if (periodMode === 'week') {
      const wk = weekOptions.find((w) => w.weekNumber === selectedWeek);
      return wk ? `${wk.label}` : `Tuần ${selectedWeek}/${selectedYear}`;
    }
    if (periodMode === 'month') {
      return `Tháng ${String(selectedMonth).padStart(2, '0')}/${selectedYear}`;
    }
    return `Năm ${selectedYear}`;
  }, [periodMode, selectedYear, selectedMonth, selectedWeek, weekOptions]);

  // Work hours allocation & OT allowance budgets (As-of Today inclusive for ongoing periods)
  const allocation = useMemo(
    () =>
      calculateWorkHoursAllocation({
        startDate: periodRange.startDate,
        endDate: periodRange.endDate,
        employees,
        workShifts,
        holidays,
        leaveRecords,
        overtimeForms,
        groupNames: departmentOptions,
        departmentFilter,
        subjectFilter: 'ALL',
        thresholds,
        groupThresholds,
        referenceTodayIso: todayInfo.todayIso,
      }),
    [
      periodRange.startDate,
      periodRange.endDate,
      employees,
      workShifts,
      holidays,
      leaveRecords,
      overtimeForms,
      departmentOptions,
      departmentFilter,
      thresholds,
      groupThresholds,
      todayInfo.todayIso,
    ]
  );

  const handleSaveThresholds = async (payload: {
    overallThresholds: WorkHoursThresholds;
    groupThresholds: GroupThresholdsMap;
  }) => {
    const saved = await saveDepartmentAndGroupThresholds(payload);
    setThresholds(saved.overallThresholds);
    setGroupThresholds(saved.groupThresholds);
    onShowToast?.(
      saved.source === 'supabase'
        ? 'Đã lưu ngưỡng mục tiêu chung & từng nhóm đồng bộ lên hệ thống.'
        : 'Đã cập nhật ngưỡng mục tiêu chung & từng nhóm (lưu cục bộ).'
    );
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      await exportDepartmentKpiToExcel({
        periodMode,
        periodLabel,
        selectedYear,
        selectedMonth,
        selectedWeek,
        departmentFilter,
        thresholds: allocation.activeThresholds,
        allocation,
        employees,
        overtimeForms,
      });
      onShowToast?.(`Đã xuất tệp Excel KPI Bộ phận (${periodLabel}).`);
    } catch (error) {
      console.error('Export Department KPI failed:', error);
      onShowToast?.('Không thể xuất file Excel KPI Bộ phận. Vui lòng thử lại.');
    } finally {
      setIsExporting(false);
    }
  };

  const toggleDeptExpanded = (deptKey: string) => {
    setExpandedDepts((prev) => ({
      ...prev,
      [deptKey]: !prev[deptKey],
    }));
  };

  const { overall, byDepartment, effectiveAdminEndDate, activeThresholds } = allocation;
  const isSingleGroupView = departmentFilter !== 'ALL';
  const hasHours = overall.totalHours > 0;
  const overallHasViolation =
    overall.adminAlert || overall.ot150Alert || overall.ot200Alert;

  const cutoffFull = formatIsoToDDMMYYYY(effectiveAdminEndDate);

  const ot150OverBudget = overall.ot150RemainingRawHours < 0;
  const ot200OverBudget = overall.ot200RemainingRawHours < 0;
  const ot150CardAlert = overall.ot150Alert || ot150OverBudget;
  const ot200CardAlert = overall.ot200Alert || ot200OverBudget;

  const ot150BarWidth = Math.min(100, Math.max(0, overall.ot150BudgetUsedPct));
  const ot200BarWidth = Math.min(100, Math.max(0, overall.ot200BudgetUsedPct));

  const renderRemainingCell = (
    rem150: number,
    rem200: number,
    hasBudget: boolean
  ) => {
    if (!hasBudget) {
      return <span className="text-slate-400 font-mono text-[11px]">—</span>;
    }
    const over150 = rem150 < 0;
    const over200 = rem200 < 0;
    return (
      <div className="font-mono tabular-nums text-[11px] leading-snug space-y-0.5 text-right">
        <div
          className={
            over150
              ? 'text-rose-600 font-bold'
              : 'text-emerald-700 font-semibold'
          }
        >
          <span className="text-slate-400 font-sans font-normal mr-1">
            150%:
          </span>
          {over150
            ? `Vượt +${formatKpiNumberVN(Math.abs(rem150), 1)}h`
            : `+${formatKpiNumberVN(rem150, 1)}h`}
        </div>
        <div
          className={
            over200
              ? 'text-rose-600 font-bold'
              : 'text-emerald-700 font-semibold'
          }
        >
          <span className="text-slate-400 font-sans font-normal mr-1">
            200%:
          </span>
          {over200
            ? `Vượt +${formatKpiNumberVN(Math.abs(rem200), 1)}h`
            : `+${formatKpiNumberVN(rem200, 1)}h`}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="department-kpi-view"
      className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 bg-slate-50"
    >
      {/* TẦNG 1: Thanh điều khiển 1 hàng ngang duy nhất */}
      <div
        data-testid="department-kpi-toolbar"
        className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* Cụm chuyển chu kỳ: KPI Tuần (mặc định) | KPI Tháng | KPI Năm */}
          <div
            role="tablist"
            aria-label="Chu kỳ theo dõi KPI"
            className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/80 shrink-0"
          >
            {(
              [
                { id: 'week', label: 'KPI Tuần' },
                { id: 'month', label: 'KPI Tháng' },
                { id: 'year', label: 'KPI Năm' },
              ] as const
            ).map((opt) => {
              const active = periodMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`kpi-period-tab-${opt.id}`}
                  onClick={() => setPeriodMode(opt.id)}
                  className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#14539E] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Chọn Năm */}
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            aria-label="Chọn năm KPI"
            data-testid="kpi-year-select"
            className="h-8 px-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {/* Chọn Tuần (Thứ 7 -> Thứ 6) */}
          {periodMode === 'week' && (
            <select
              value={selectedWeek}
              onChange={(e) => setSelectedWeek(Number(e.target.value))}
              aria-label="Chọn tuần KPI"
              data-testid="kpi-week-select"
              className="h-8 px-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[195px] shrink-0"
            >
              {weekOptions.map((w) => (
                <option key={w.weekNumber} value={w.weekNumber}>
                  {w.label}
                </option>
              ))}
            </select>
          )}

          {/* Chọn Tháng */}
          {periodMode === 'month' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              aria-label="Chọn tháng KPI"
              data-testid="kpi-month-select"
              className="h-8 px-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  Tháng {String(m).padStart(2, '0')}
                </option>
              ))}
            </select>
          )}

          {/* Lọc theo Nhóm */}
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Lọc theo Nhóm"
            data-testid="kpi-department-filter"
            className="h-8 px-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[160px] shrink-0"
          >
            <option value="ALL">Nhóm: Tất cả</option>
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadAllData(true)}
            title="Làm mới dữ liệu"
            aria-label="Làm mới dữ liệu KPI"
            className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
          </button>
          <button
            type="button"
            data-testid="btn-kpi-threshold-settings"
            onClick={() => setIsThresholdModalOpen(true)}
            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#14539E]" />
            <span>Cài đặt ngưỡng</span>
          </button>
          <button
            type="button"
            data-testid="btn-kpi-export-excel"
            disabled={isExporting}
            onClick={() => void handleExportExcel()}
            className="h-8 px-3 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Xuất Excel</span>
          </button>
        </div>
      </div>

      {/* TẦNG 2: Dải 4 Thẻ KPI Điều hành & Định mức Quỹ giờ */}
      <section
        aria-label="Tổng hợp định mức quỹ giờ làm việc 100%, 150%, 200%"
        data-testid="kpi-summary-cards"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        {/* Thẻ 1 — Giờ Hành chính (100%) */}
        <div
          data-testid="kpi-card-100"
          className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col justify-between gap-2 ${
            overall.adminAlert
              ? 'border-rose-300 bg-rose-50/30'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 truncate">
                Giờ Hành chính (100%)
              </div>
              <div data-testid="wh-100-target" className="text-[11px] text-slate-400">
                {isSingleGroupView ? 'Mục tiêu nhóm' : 'Chuẩn'} ≥{' '}
                {formatKpiNumberVN(activeThresholds.adminMinPct, 1)}%
              </div>
            </div>
            {hasHours && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                  overall.adminAlert
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {overall.adminAlert ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                )}
                {overall.adminAlert ? 'Chưa đạt' : 'Đạt'}
              </span>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div
              data-testid="wh-100-pct"
              className={`text-2xl font-extrabold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                overall.adminAlert ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {formatKpiNumberVN(overall.adminPct, 1)}%
            </div>
            <div
              data-testid="wh-100-hours"
              className={`text-xs font-mono font-bold tabular-nums whitespace-nowrap ${
                overall.adminAlert ? 'text-rose-600' : 'text-slate-700'
              }`}
            >
              {formatKpiNumberVN(overall.adminHours, 1)} h
            </div>
          </div>

          <div
            data-testid="wh-100-note"
            className="text-[10.5px] text-slate-500 leading-snug"
          >
            {cutoffFull
              ? `Tính đến hết ${cutoffFull} • Trừ KL/CĐ & bù ${formatKpiNumberVN(overall.lateOtOffsetHours, 1)}h muộn–OT`
              : 'Chưa có ngày hoàn tất trong kỳ'}
          </div>
        </div>

        {/* Thẻ 2 — Tăng ca 150% (× 1.5) + Ngân sách cả kỳ */}
        <div
          data-testid="kpi-card-150"
          className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col justify-between gap-2 ${
            ot150CardAlert
              ? 'border-rose-300 bg-rose-50/30'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 truncate">
                Tăng ca 150% (Ngày thường)
              </div>
              <div data-testid="wh-150-target" className="text-[11px] text-slate-400">
                {isSingleGroupView ? 'Trần nhóm' : 'Trần'} ≤{' '}
                {formatKpiNumberVN(activeThresholds.ot150MaxPct, 1)}%
              </div>
            </div>
            {hasHours && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                  ot150CardAlert
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {ot150CardAlert ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                )}
                {ot150CardAlert ? 'Vượt trần' : 'Đạt'}
              </span>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div
              data-testid="wh-150-pct"
              className={`text-2xl font-extrabold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                overall.ot150Alert ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {formatKpiNumberVN(overall.ot150Pct, 1)}%
            </div>
            <div className="text-right whitespace-nowrap">
              <span
                data-testid="wh-150-hours"
                className={`text-xs font-mono font-bold tabular-nums ${
                  overall.ot150Alert ? 'text-rose-600' : 'text-slate-800'
                }`}
              >
                {formatKpiNumberVN(overall.ot150Hours, 1)} h
              </span>
              <span className="ml-1 text-[10.5px] font-mono text-slate-400 tabular-nums">
                ({formatKpiNumberVN(overall.ot150RawHours, 1)}h × 1.5)
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                style={{ width: `${ot150BarWidth}%` }}
                className={`h-full rounded-full transition-all ${
                  ot150OverBudget
                    ? 'bg-rose-600'
                    : overall.ot150BudgetUsedPct >= 80
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
              />
            </div>
            <div
              data-testid="wh-150-budget"
              className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10.5px] tabular-nums text-slate-500 leading-tight"
            >
              <span>
                Dùng{' '}
                <strong className="font-semibold text-slate-700">
                  {formatKpiNumberVN(overall.ot150RawHours, 1)}h
                </strong>{' '}
                / Trần{' '}
                <strong className="font-semibold text-slate-700">
                  {formatKpiNumberVN(overall.ot150BudgetRawHours, 1)}h
                </strong>
              </span>
              <span
                className={
                  ot150OverBudget
                    ? 'text-rose-600 font-bold whitespace-nowrap'
                    : 'text-emerald-700 font-bold whitespace-nowrap'
                }
              >
                {ot150OverBudget
                  ? `Vượt trần: +${formatKpiNumberVN(Math.abs(overall.ot150RemainingRawHours), 1)}h`
                  : `Còn lại: +${formatKpiNumberVN(overall.ot150RemainingRawHours, 1)}h`}
              </span>
            </div>
          </div>
        </div>

        {/* Thẻ 3 — Tăng ca 200% (× 2.0) + Ngân sách cả kỳ */}
        <div
          data-testid="kpi-card-200"
          className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col justify-between gap-2 ${
            ot200CardAlert
              ? 'border-rose-300 bg-rose-50/30'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800 truncate">
                Tăng ca 200% (CN / Lễ)
              </div>
              <div data-testid="wh-200-target" className="text-[11px] text-slate-400">
                {isSingleGroupView ? 'Trần nhóm' : 'Trần'} ≤{' '}
                {formatKpiNumberVN(activeThresholds.ot200MaxPct, 1)}%
              </div>
            </div>
            {hasHours && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border whitespace-nowrap shrink-0 ${
                  ot200CardAlert
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {ot200CardAlert ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                )}
                {ot200CardAlert ? 'Vượt trần' : 'Đạt'}
              </span>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div
              data-testid="wh-200-pct"
              className={`text-2xl font-extrabold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                overall.ot200Alert ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {formatKpiNumberVN(overall.ot200Pct, 1)}%
            </div>
            <div className="text-right whitespace-nowrap">
              <span
                data-testid="wh-200-hours"
                className={`text-xs font-mono font-bold tabular-nums ${
                  overall.ot200Alert ? 'text-rose-600' : 'text-slate-800'
                }`}
              >
                {formatKpiNumberVN(overall.ot200Hours, 1)} h
              </span>
              <span className="ml-1 text-[10.5px] font-mono text-slate-400 tabular-nums">
                ({formatKpiNumberVN(overall.ot200RawHours, 1)}h × 2.0)
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                style={{ width: `${ot200BarWidth}%` }}
                className={`h-full rounded-full transition-all ${
                  ot200OverBudget
                    ? 'bg-rose-600'
                    : overall.ot200BudgetUsedPct >= 80
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
              />
            </div>
            <div
              data-testid="wh-200-budget"
              className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 text-[10.5px] tabular-nums text-slate-500 leading-tight"
            >
              <span>
                Dùng{' '}
                <strong className="font-semibold text-slate-700">
                  {formatKpiNumberVN(overall.ot200RawHours, 1)}h
                </strong>{' '}
                / Trần{' '}
                <strong className="font-semibold text-slate-700">
                  {formatKpiNumberVN(overall.ot200BudgetRawHours, 1)}h
                </strong>
              </span>
              <span
                className={
                  ot200OverBudget
                    ? 'text-rose-600 font-bold whitespace-nowrap'
                    : 'text-emerald-700 font-bold whitespace-nowrap'
                }
              >
                {ot200OverBudget
                  ? `Vượt trần: +${formatKpiNumberVN(Math.abs(overall.ot200RemainingRawHours), 1)}h`
                  : `Còn lại: +${formatKpiNumberVN(overall.ot200RemainingRawHours, 1)}h`}
              </span>
            </div>
          </div>
        </div>

        {/* Thẻ 4 — Tổng quỹ giờ quy đổi (100%) */}
        <div
          data-testid="kpi-card-total"
          className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3.5 shadow-2xs flex flex-col justify-between gap-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#14539E] truncate">
                Tổng quỹ giờ quy đổi
              </div>
              <div className="text-[11px] text-slate-500">
                {overall.employeeCount} nhân sự • Hệ số 1.0 / 1.5 / 2.0
              </div>
            </div>
            <Users className="w-4 h-4 text-[#14539E]/80 shrink-0" />
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div
              data-testid="wh-total-hours"
              className="text-2xl font-extrabold font-mono tabular-nums tracking-tight text-[#14539E] whitespace-nowrap"
            >
              {formatKpiNumberVN(overall.totalHours, 1)} h
            </div>
          </div>

          <div
            data-testid="wh-total-note"
            className="text-[10.5px] text-slate-500 font-mono tabular-nums truncate"
          >
            Gốc: {formatKpiNumberVN(overall.adminRawHours, 1)}h •{' '}
            {formatKpiNumberVN(overall.ot150RawHours, 1)}h (150%) •{' '}
            {formatKpiNumberVN(overall.ot200RawHours, 1)}h (200%)
          </div>
        </div>
      </section>

      {/* TẦNG 3: Thẻ Trung tâm — Chi tiết theo từng Nhóm (DataTableCardShell) */}
      <DataTableCardShell
        dataTestId="kpi-department-table-block"
        cardClassName={detailViewMode === 'chart' ? 'overflow-visible flex-none' : 'flex-none'}
        bodyClassName={detailViewMode === 'chart' ? 'overflow-visible' : 'overflow-x-auto'}
        toolbarClassName="bg-slate-50/90 rounded-t-xl"
        leftControls={
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900">
              Chi tiết theo từng Nhóm — {periodLabel}
            </h2>
            <span
              data-testid="kpi-cutoff-badge"
              className="text-[11px] font-medium text-slate-500 whitespace-nowrap"
            >
              ·{' '}
              {cutoffFull
                ? `Tính đến hết ${cutoffFull}`
                : 'Chưa có ngày hoàn tất'}
            </span>
          </div>
        }
        rightActions={
          <div
            role="tablist"
            aria-label="Chế độ xem chi tiết nhóm"
            className="inline-flex items-center bg-slate-200/70 p-0.5 rounded-lg border border-slate-200/90 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={detailViewMode === 'table'}
              data-testid="kpi-detail-mode-table"
              onClick={() => setDetailViewMode('table')}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                detailViewMode === 'table'
                  ? 'bg-[#14539E] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span>Bảng chi tiết</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={detailViewMode === 'chart'}
              data-testid="kpi-detail-mode-chart"
              onClick={() => setDetailViewMode('chart')}
              className={`h-7 px-2.5 rounded-md text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                detailViewMode === 'chart'
                  ? 'bg-[#14539E] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span>Biểu đồ</span>
            </button>
          </div>
        }
        footer={
          <div className="px-3.5 py-2 bg-slate-50/80 border-t border-slate-200 rounded-b-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div>
              Chu kỳ: <strong className="text-slate-700">{periodLabel}</strong> (
              {formatIsoToDDMMYYYY(allocation.startDate)} –{' '}
              {formatIsoToDDMMYYYY(allocation.endDate)}) • Quỹ giờ HC chuẩn cả kỳ:{' '}
              <strong className="text-slate-700 font-mono">
                {formatKpiNumberVN(overall.fullPeriodStandardAdminHours, 1)}h
              </strong>
            </div>
            <div>
              {isSingleGroupView ? `Ngưỡng nhóm ${departmentFilter}` : 'Ngưỡng chung'}: HC ≥{' '}
              {formatKpiNumberVN(activeThresholds.adminMinPct, 1)}% • TC 150% ≤{' '}
              {formatKpiNumberVN(activeThresholds.ot150MaxPct, 1)}% • TC 200% ≤{' '}
              {formatKpiNumberVN(activeThresholds.ot200MaxPct, 1)}% • Nguồn OT:{' '}
              <strong className="text-[#14539E]">Phiếu đã chốt</strong>
            </div>
          </div>
        }
      >
        {detailViewMode === 'chart' ? (
          <DepartmentKpiChartPanel
            byDepartment={byDepartment}
            overall={overall}
            thresholds={activeThresholds}
            expandedDepts={expandedDepts}
            onToggleDept={toggleDeptExpanded}
          />
        ) : (
          <table className="w-full min-w-[860px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#14539E] text-white font-semibold whitespace-nowrap">
                <th className="py-2.5 px-3 border-r border-white/15">Nhóm</th>
                <th className="py-2.5 px-2 border-r border-white/15 text-center w-16">
                  Nhân sự
                </th>
                <th className="py-2.5 px-2.5 border-r border-white/15 text-right">
                  Hành chính (×1.0)
                </th>
                <th className="py-2.5 px-2.5 border-r border-white/15 text-right">
                  Tăng ca 150% (×1.5)
                </th>
                <th className="py-2.5 px-2.5 border-r border-white/15 text-right">
                  Tăng ca 200% (×2.0)
                </th>
                <th className="py-2.5 px-2.5 border-r border-white/15 text-right w-24">
                  Tổng quy đổi
                </th>
                <th className="py-2.5 px-2.5 border-r border-white/15 text-right w-36">
                  Hạn mức OT còn lại
                </th>
                <th className="py-2.5 px-2.5 text-center w-[108px]">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {byDepartment.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 text-center text-xs text-slate-400"
                  >
                    Chưa có dữ liệu quỹ giờ làm việc cho kỳ đã chọn.
                  </td>
                </tr>
              ) : (
                byDepartment.map((dept) => {
                  const isExpanded = Boolean(expandedDepts[dept.key]);
                  const deptHasHours = dept.totalHours > 0;
                  const deptViolation =
                    dept.adminAlert ||
                    dept.ot150Alert ||
                    dept.ot200Alert ||
                    dept.ot150RemainingRawHours < 0 ||
                    dept.ot200RemainingRawHours < 0;

                  const adminNotes: string[] = [];
                  if (dept.unpaidRegimeDeductedHours > 0) {
                    adminNotes.push(
                      `Trừ KL/CĐ: ${formatKpiNumberVN(
                        dept.unpaidRegimeDeductedHours,
                        1
                      )}h`
                    );
                  }
                  if (dept.lateOtOffsetHours > 0) {
                    adminNotes.push(
                      `Bù muộn–OT: ${formatKpiNumberVN(
                        dept.lateOtOffsetHours,
                        1
                      )}h`
                    );
                  }

                  return (
                    <React.Fragment key={dept.key}>
                      <tr
                        data-testid={`kpi-dept-row-${dept.key}`}
                        onClick={() => toggleDeptExpanded(dept.key)}
                        className={`transition-colors cursor-pointer ${
                          isExpanded
                            ? 'bg-blue-50/50 hover:bg-blue-50/70'
                            : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td className="py-2 px-3 border-r border-slate-100">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`Xem chi tiết nhân sự nhóm ${dept.label}`}
                            data-testid={`kpi-dept-toggle-${dept.key}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDeptExpanded(dept.key);
                            }}
                            className="inline-flex items-center gap-1.5 font-bold text-slate-800 hover:text-[#14539E] text-left cursor-pointer whitespace-nowrap"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#14539E] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span>{dept.label}</span>
                          </button>
                          <div
                            data-testid={`kpi-dept-target-${dept.key}`}
                            className={`pl-5 text-[10px] font-mono tabular-nums tracking-tight mt-0.5 whitespace-nowrap ${
                              Math.abs(dept.thresholds.adminMinPct - thresholds.adminMinPct) > 0.01 ||
                              Math.abs(dept.thresholds.ot150MaxPct - thresholds.ot150MaxPct) > 0.01 ||
                              Math.abs(dept.thresholds.ot200MaxPct - thresholds.ot200MaxPct) > 0.01
                                ? 'text-[#14539E] font-medium'
                                : 'text-slate-400'
                            }`}
                          >
                            Mục tiêu: HC ≥ {formatKpiNumberVN(dept.thresholds.adminMinPct, 1)}% •
                            150% ≤ {formatKpiNumberVN(dept.thresholds.ot150MaxPct, 1)}% • 200% ≤{' '}
                            {formatKpiNumberVN(dept.thresholds.ot200MaxPct, 1)}%
                          </div>
                        </td>

                        <td className="py-2 px-2 border-r border-slate-100 text-center font-mono font-semibold text-slate-600 tabular-nums">
                          {dept.employeeCount}
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-100 text-right font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={
                              dept.adminAlert
                                ? 'text-rose-600 font-bold'
                                : 'text-slate-800 font-semibold'
                            }
                          >
                            {formatKpiNumberVN(dept.adminHours, 1)}h (
                            {formatKpiNumberVN(dept.adminPct, 1)}%)
                          </div>
                          {adminNotes.length > 0 && (
                            <div className="text-[10px] font-sans text-slate-500 mt-0.5">
                              {adminNotes.join(' • ')}
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-100 text-right font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={
                              dept.ot150Alert
                                ? 'text-rose-600 font-bold'
                                : 'text-slate-800 font-semibold'
                            }
                          >
                            {formatKpiNumberVN(dept.ot150Hours, 1)}h (
                            {formatKpiNumberVN(dept.ot150Pct, 1)}%)
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {formatKpiNumberVN(dept.ot150RawHours, 1)}h × 1.5
                          </div>
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-100 text-right font-mono tabular-nums whitespace-nowrap">
                          <div
                            className={
                              dept.ot200Alert
                                ? 'text-rose-600 font-bold'
                                : 'text-slate-800 font-semibold'
                            }
                          >
                            {formatKpiNumberVN(dept.ot200Hours, 1)}h (
                            {formatKpiNumberVN(dept.ot200Pct, 1)}%)
                          </div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              dept.ot200Alert
                                ? 'text-rose-500 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatKpiNumberVN(dept.ot200RawHours, 1)}h × 2.0
                          </div>
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-100 text-right font-mono font-extrabold text-[#14539E] tabular-nums whitespace-nowrap">
                          {formatKpiNumberVN(dept.totalHours, 1)}h
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-100 whitespace-nowrap">
                          {renderRemainingCell(
                            dept.ot150RemainingRawHours,
                            dept.ot200RemainingRawHours,
                            dept.fullPeriodStandardAdminHours > 0
                          )}
                        </td>

                        <td className="py-2 px-2.5 text-center whitespace-nowrap">
                          {!deptHasHours ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-400 border border-slate-200">
                              —
                            </span>
                          ) : deptViolation ? (
                            <span
                              data-testid={`kpi-dept-status-bad-${dept.key}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Vượt ngưỡng
                            </span>
                          ) : (
                            <span
                              data-testid={`kpi-dept-status-ok-${dept.key}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              Đạt
                            </span>
                          )}
                        </td>
                      </tr>

                      {/* Accordion chi tiết từng nhân sự trong nhóm */}
                      {isExpanded && (
                        <tr
                          data-testid={`kpi-dept-employees-${dept.key}`}
                          className="bg-slate-50/90"
                        >
                          <td colSpan={8} className="p-3 border-b border-blue-200">
                            <DepartmentEmployeeSubtable dept={dept} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>

            {/* Dòng TỔNG CỘNG BỘ PHẬN ở cuối bảng */}
            <tfoot>
              <tr
                data-testid="kpi-dept-total-row"
                className="bg-blue-50/75 border-t-2 border-blue-200 font-bold text-[#14539E]"
              >
                <td className="py-3 px-3.5 border-r border-blue-200/70 uppercase tracking-wide text-[11.5px] whitespace-nowrap">
                  TỔNG CỘNG BỘ PHẬN
                </td>
                <td className="py-3 px-2.5 border-r border-blue-200/70 text-center font-mono tabular-nums">
                  {overall.employeeCount}
                </td>
                <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono tabular-nums whitespace-nowrap">
                  <div
                    className={
                      overall.adminAlert ? 'text-rose-600' : 'text-[#14539E]'
                    }
                  >
                    {formatKpiNumberVN(overall.adminHours, 1)}h (
                    {formatKpiNumberVN(overall.adminPct, 1)}%)
                  </div>
                  {(overall.unpaidRegimeDeductedHours > 0 ||
                    overall.lateOtOffsetHours > 0) && (
                    <div className="text-[10.5px] font-sans font-medium text-slate-600 mt-0.5">
                      {[
                        overall.unpaidRegimeDeductedHours > 0
                          ? `Trừ KL/CĐ: ${formatKpiNumberVN(
                              overall.unpaidRegimeDeductedHours,
                              1
                            )}h`
                          : '',
                        overall.lateOtOffsetHours > 0
                          ? `Bù muộn–OT: ${formatKpiNumberVN(
                              overall.lateOtOffsetHours,
                              1
                            )}h`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  )}
                </td>
                <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono tabular-nums whitespace-nowrap">
                  <div
                    className={
                      overall.ot150Alert ? 'text-rose-600' : 'text-[#14539E]'
                    }
                  >
                    {formatKpiNumberVN(overall.ot150Hours, 1)}h (
                    {formatKpiNumberVN(overall.ot150Pct, 1)}%)
                  </div>
                  <div className="text-[10.5px] font-medium text-slate-500 mt-0.5">
                    {formatKpiNumberVN(overall.ot150RawHours, 1)}h × 1.5
                  </div>
                </td>
                <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono tabular-nums whitespace-nowrap">
                  <div
                    className={
                      overall.ot200Alert ? 'text-rose-600' : 'text-[#14539E]'
                    }
                  >
                    {formatKpiNumberVN(overall.ot200Hours, 1)}h (
                    {formatKpiNumberVN(overall.ot200Pct, 1)}%)
                  </div>
                  <div
                    className={`text-[10.5px] font-medium mt-0.5 ${
                      overall.ot200Alert ? 'text-rose-600' : 'text-slate-500'
                    }`}
                  >
                    {formatKpiNumberVN(overall.ot200RawHours, 1)}h × 2.0
                  </div>
                </td>
                <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono text-sm font-extrabold text-[#14539E] tabular-nums whitespace-nowrap">
                  {formatKpiNumberVN(overall.totalHours, 1)}h
                </td>
                <td className="py-2.5 px-3 border-r border-blue-200/70 whitespace-nowrap">
                  {renderRemainingCell(
                    overall.ot150RemainingRawHours,
                    overall.ot200RemainingRawHours,
                    overall.fullPeriodStandardAdminHours > 0
                  )}
                </td>
                <td className="py-3 px-3 text-center whitespace-nowrap">
                  {!hasHours ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-400 border border-slate-200">
                      —
                    </span>
                  ) : overallHasViolation || ot150OverBudget || ot200OverBudget ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      Vượt ngưỡng
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      Đạt
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </DataTableCardShell>

      <KpiThresholdSettingsModal
        isOpen={isThresholdModalOpen}
        overallThresholds={thresholds}
        groupThresholds={groupThresholds}
        groupHeadcounts={modalGroupHeadcounts}
        onClose={() => setIsThresholdModalOpen(false)}
        onSave={handleSaveThresholds}
      />
    </div>
  );
};
