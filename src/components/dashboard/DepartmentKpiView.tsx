import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { DepartmentGroup, Employee, LeaveRecord } from '../../types/hr';
import {
  calculateWorkHoursAllocation,
  findWeekForIsoDate,
  formatKpiNumberVN,
  getCompanyWeeksOfYear,
  getPeriodDateRange,
  KpiPeriodMode,
  WorkHoursThresholds,
} from '../../utils/departmentKpiLogic';
import {
  loadWorkHoursThresholds,
  saveWorkHoursThresholds,
  subscribeToDepartmentKpiRealtime,
} from '../../utils/departmentKpiSupabase';
import { exportDepartmentKpiToExcel } from '../../utils/departmentKpiExport';
import {
  fetchOvertimeForms,
  getLocalTodayIsoDate,
  OvertimeFormWithItems,
  subscribeToOvertimeRealtime,
} from '../../utils/overtimeFormsService';
import { CompanyHoliday, WorkShift } from '../../utils/workScheduleLogic';
import {
  fetchAllCompanyHolidays,
  fetchWorkShifts,
  subscribeToCompanyHolidaysRealtime,
  subscribeToWorkShiftsRealtime,
} from '../../utils/workScheduleSupabase';
import { DataTableCardShell } from '../common/DataTableCardShell';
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

  // Period & filter state
  const [periodMode, setPeriodMode] = useState<KpiPeriodMode>('month');
  const [selectedYear, setSelectedYear] = useState<number>(todayInfo.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(todayInfo.month);
  const [selectedWeek, setSelectedWeek] = useState<number>(todayInfo.weekNumber);
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');

  const [thresholds, setThresholds] = useState<WorkHoursThresholds>(() =>
    loadWorkHoursThresholds()
  );

  // Operational data for auto-computation
  const [workShifts, setWorkShifts] = useState<WorkShift[]>([]);
  const [holidays, setHolidays] = useState<CompanyHoliday[]>([]);
  const [overtimeForms, setOvertimeForms] = useState<OvertimeFormWithItems[]>([]);

  // UI states
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isThresholdModalOpen, setIsThresholdModalOpen] = useState<boolean>(false);
  const [expandedDepts, setExpandedDepts] = useState<Record<string, boolean>>({});

  const loadAllData = useCallback(
    async (notify = false) => {
      setIsLoading(true);
      try {
        const [shiftsRes, holidaysRes, formsRes] = await Promise.all([
          fetchWorkShifts(activeCompanyId),
          fetchAllCompanyHolidays(),
          fetchOvertimeForms(),
        ]);
        setWorkShifts(shiftsRes.shifts);
        setHolidays(holidaysRes.holidays);
        setOvertimeForms(formsRes.forms);

        if (notify) {
          onShowToast?.('Đã làm mới dữ liệu KPI Bộ phận mới nhất.');
        }
      } finally {
        setIsLoading(false);
      }
    },
    [activeCompanyId, onShowToast]
  );

  useEffect(() => {
    void loadAllData(false);
  }, [loadAllData]);

  // Realtime subscriptions across work_shifts, holidays, overtime_forms, and KPI tables
  useEffect(() => {
    const unsubKpi = subscribeToDepartmentKpiRealtime(() => {
      void loadAllData(false);
    });

    const unsubOt = subscribeToOvertimeRealtime(() => {
      void fetchOvertimeForms().then((res) => setOvertimeForms(res.forms));
    });

    const unsubShifts = subscribeToWorkShiftsRealtime(() => {
      void fetchWorkShifts(activeCompanyId).then((res) => setWorkShifts(res.shifts));
    });

    const unsubHolidays = subscribeToCompanyHolidaysRealtime(() => {
      void fetchAllCompanyHolidays().then((res) => setHolidays(res.holidays));
    });

    return () => {
      unsubKpi();
      unsubOt();
      unsubShifts();
      unsubHolidays();
    };
  }, [activeCompanyId, loadAllData]);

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
    const set = new Set<string>();
    groups.forEach((g) => {
      if (g.name?.trim()) set.add(g.name.trim());
    });
    employees.forEach((e) => {
      if (e.department?.trim()) set.add(e.department.trim());
    });
    return Array.from(set);
  }, [groups, employees]);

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
      return wk ? `${wk.label} - ${selectedYear}` : `Tuần ${selectedWeek}/${selectedYear}`;
    }
    if (periodMode === 'month') {
      return `Tháng ${String(selectedMonth).padStart(2, '0')}/${selectedYear}`;
    }
    return `Cả năm ${selectedYear}`;
  }, [periodMode, selectedYear, selectedMonth, selectedWeek, weekOptions]);

  // Work hours allocation for selected period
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
      todayInfo.todayIso,
    ]
  );

  const handleSaveThresholds = (nextThresholds: WorkHoursThresholds) => {
    setThresholds(nextThresholds);
    saveWorkHoursThresholds(nextThresholds);
    onShowToast?.('Đã cập nhật ngưỡng đánh giá quỹ giờ cho Tuần – Tháng – Năm.');
  };

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      await exportDepartmentKpiToExcel({
        periodMode,
        periodLabel,
        departmentFilter,
        thresholds,
        allocation,
      });
      onShowToast?.(`Đã xuất tệp Excel KPI Bộ phận (${periodLabel}).`);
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

  const { overall, byDepartment } = allocation;
  const hasHours = overall.totalHours > 0;
  const overallHasViolation =
    overall.adminAlert || overall.ot150Alert || overall.ot200Alert;

  return (
    <div
      data-testid="department-kpi-view"
      className="flex-1 min-h-0 flex flex-col overflow-hidden p-3 gap-2.5 bg-slate-50"
    >
      <DataTableCardShell
        toolbarTestId="department-kpi-toolbar"
        leftControls={
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {/* Bộ chuyển chu kỳ: KPI Tuần | KPI Tháng | KPI Năm */}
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
                    className={`h-7 px-2.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
                className="h-8 px-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[190px] shrink-0"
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
              className="h-8 px-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[155px] shrink-0"
            >
              <option value="ALL">Nhóm: Tất cả</option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        }
        rightActions={
          <>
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
          </>
        }
        footer={
          <div className="px-3.5 py-2 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div>
              Chu kỳ đang xem:{' '}
              <strong className="text-slate-700">{periodLabel}</strong> (
              {allocation.startDate.split('-').reverse().join('/')} –{' '}
              {allocation.endDate.split('-').reverse().join('/')}) • Nhân sự tính
              toán: <strong className="text-slate-700">{overall.employeeCount}</strong>
            </div>
            <div>
              Nguồn tăng ca: Chỉ tính phiếu{' '}
              <strong className="text-[#14539E]">Đã chốt</strong> • Dữ liệu đồng
              bộ Cloud Realtime
            </div>
          </div>
        }
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
          {/* 4 Thẻ KPI Tóm tắt trên cùng */}
          <section
            aria-label="Tổng hợp nhanh tỷ lệ giờ làm việc 100%, 150%, 200%"
            data-testid="kpi-summary-cards"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            {/* Card 1: Giờ Hành chính (100%) */}
            <div
              data-testid="kpi-card-100"
              className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col justify-between ${
                overall.adminAlert
                  ? 'border-rose-300 bg-rose-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Giờ Hành chính (100%)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Mục tiêu ≥ {formatKpiNumberVN(thresholds.adminMinPct, 1)}%
                  </div>
                </div>
                {hasHours && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0 ${
                      overall.adminAlert
                        ? 'bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {overall.adminAlert ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    {overall.adminAlert ? 'Chưa đạt' : 'Đạt'}
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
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
                  className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                    overall.adminAlert ? 'text-rose-600 font-bold' : 'text-slate-600'
                  }`}
                >
                  {formatKpiNumberVN(overall.adminHours, 1)} h
                </div>
              </div>
              <div
                data-testid="wh-100-note"
                className="mt-1.5 text-[10.5px] text-slate-500 leading-snug"
              >
                T2–T7 • Trừ KL/CĐ &amp; bù {formatKpiNumberVN(overall.lateOtOffsetHours, 1)}h muộn–OT
              </div>
            </div>

            {/* Card 2: Tăng ca 150% */}
            <div
              data-testid="kpi-card-150"
              className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col justify-between ${
                overall.ot150Alert
                  ? 'border-rose-300 bg-rose-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Tăng ca 150%
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Mục tiêu ≤ {formatKpiNumberVN(thresholds.ot150MaxPct, 1)}% • Ngày thường
                  </div>
                </div>
                {hasHours && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0 ${
                      overall.ot150Alert
                        ? 'bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {overall.ot150Alert ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    {overall.ot150Alert ? 'Chưa đạt' : 'Đạt'}
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
                <div
                  data-testid="wh-150-pct"
                  className={`text-2xl font-extrabold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                    overall.ot150Alert ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {formatKpiNumberVN(overall.ot150Pct, 1)}%
                </div>
                <div
                  data-testid="wh-150-hours"
                  className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                    overall.ot150Alert ? 'text-rose-600 font-bold' : 'text-slate-600'
                  }`}
                >
                  {formatKpiNumberVN(overall.ot150Hours, 1)} h
                </div>
              </div>
              <div
                data-testid="wh-150-note"
                className="mt-1.5 text-[11px] text-slate-500 font-mono leading-tight truncate"
              >
                {formatKpiNumberVN(overall.ot150RawHours, 1)}h × 1.5
              </div>
            </div>

            {/* Card 3: Tăng ca 200% */}
            <div
              data-testid="kpi-card-200"
              className={`rounded-xl border p-3.5 shadow-2xs transition-colors flex flex-col justify-between ${
                overall.ot200Alert
                  ? 'border-rose-300 bg-rose-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Tăng ca 200%
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Mục tiêu ≤ {formatKpiNumberVN(thresholds.ot200MaxPct, 1)}% • CN / Lễ
                  </div>
                </div>
                {hasHours && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0 ${
                      overall.ot200Alert
                        ? 'bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {overall.ot200Alert ? (
                      <AlertTriangle className="w-3 h-3" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    {overall.ot200Alert ? 'Chưa đạt' : 'Đạt'}
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
                <div
                  data-testid="wh-200-pct"
                  className={`text-2xl font-extrabold font-mono tabular-nums tracking-tight whitespace-nowrap ${
                    overall.ot200Alert ? 'text-rose-600 font-bold' : 'text-slate-900'
                  }`}
                >
                  {formatKpiNumberVN(overall.ot200Pct, 1)}%
                </div>
                <div
                  data-testid="wh-200-hours"
                  className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                    overall.ot200Alert ? 'text-rose-600 font-bold' : 'text-slate-600'
                  }`}
                >
                  {formatKpiNumberVN(overall.ot200Hours, 1)} h
                </div>
              </div>
              <div
                data-testid="wh-200-note"
                className={`mt-1.5 text-[11px] font-mono leading-tight truncate ${
                  overall.ot200Alert ? 'text-rose-600 font-semibold' : 'text-slate-500'
                }`}
              >
                {formatKpiNumberVN(overall.ot200RawHours, 1)}h × 2.0
              </div>
            </div>

            {/* Card 4: Tổng quỹ giờ quy đổi (không còn nút popup thừa) */}
            <div
              data-testid="kpi-card-total"
              className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3.5 shadow-2xs flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#14539E]">
                    Tổng quỹ giờ quy đổi
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {overall.employeeCount} nhân sự •{' '}
                    {hasHours ? 'Đã nhân hệ số 1.0 / 1.5 / 2.0' : 'Chưa phát sinh'}
                  </div>
                </div>
                <Users className="w-4 h-4 text-[#14539E]/80 shrink-0" />
              </div>

              <div className="mt-2 flex items-baseline justify-between gap-2">
                <div
                  data-testid="wh-total-hours"
                  className="text-2xl font-extrabold font-mono tabular-nums tracking-tight text-[#14539E] whitespace-nowrap"
                >
                  {formatKpiNumberVN(overall.totalHours, 1)} h
                </div>
              </div>

              <div
                data-testid="wh-total-note"
                className="mt-1.5 text-[10.5px] text-slate-500 font-mono leading-snug"
              >
                Gốc: {formatKpiNumberVN(overall.adminRawHours, 1)}h •{' '}
                {formatKpiNumberVN(overall.ot150RawHours, 1)}h (150%) •{' '}
                {formatKpiNumberVN(overall.ot200RawHours, 1)}h (200%)
              </div>
            </div>
          </section>

          {/* Bảng chính duy nhất: Chi tiết Quỹ giờ quy đổi theo từng Nhóm + Accordion nhân sự */}
          <section
            aria-label="Bảng chi tiết quỹ giờ quy đổi theo từng nhóm"
            data-testid="kpi-department-table-block"
            className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900">
                Chi tiết Quỹ giờ quy đổi theo từng Nhóm — {periodLabel}
              </h2>
              <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                <span>Bấm vào dòng Nhóm để xem từng nhân sự</span>
                <span className="hidden sm:inline text-slate-300">•</span>
                <span className="hidden sm:inline">
                  Ngưỡng: HC ≥ {formatKpiNumberVN(thresholds.adminMinPct, 1)}% • TC
                  150% ≤ {formatKpiNumberVN(thresholds.ot150MaxPct, 1)}% • TC 200% ≤{' '}
                  {formatKpiNumberVN(thresholds.ot200MaxPct, 1)}%
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#14539E] text-white font-semibold">
                    <th className="py-2.5 px-3.5 border-r border-white/15">
                      Nhóm
                    </th>
                    <th className="py-2.5 px-2.5 border-r border-white/15 text-center w-20">
                      Nhân sự
                    </th>
                    <th className="py-2.5 px-3 border-r border-white/15 text-right">
                      Hành chính (×1.0)
                    </th>
                    <th className="py-2.5 px-3 border-r border-white/15 text-right">
                      Tăng ca 150% (×1.5)
                    </th>
                    <th className="py-2.5 px-3 border-r border-white/15 text-right">
                      Tăng ca 200% (×2.0)
                    </th>
                    <th className="py-2.5 px-3 border-r border-white/15 text-right w-32">
                      Tổng quy đổi
                    </th>
                    <th className="py-2.5 px-3 text-center w-28">
                      Trạng thái
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {byDepartment.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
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
                        dept.adminAlert || dept.ot150Alert || dept.ot200Alert;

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
                            <td className="py-2.5 px-3.5 border-r border-slate-100">
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={`Xem chi tiết nhân sự nhóm ${dept.label}`}
                                data-testid={`kpi-dept-toggle-${dept.key}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleDeptExpanded(dept.key);
                                }}
                                className="inline-flex items-center gap-2 font-bold text-slate-800 hover:text-[#14539E] text-left cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-4 h-4 text-[#14539E] shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span>{dept.label}</span>
                              </button>
                            </td>

                            <td className="py-2.5 px-2.5 border-r border-slate-100 text-center font-mono font-semibold text-slate-600 tabular-nums">
                              {dept.employeeCount}
                            </td>

                            <td className="py-2.5 px-3 border-r border-slate-100 text-right font-mono tabular-nums">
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
                                <div className="text-[10.5px] font-sans text-slate-500 mt-0.5">
                                  {adminNotes.join(' • ')}
                                </div>
                              )}
                            </td>

                            <td className="py-2.5 px-3 border-r border-slate-100 text-right font-mono tabular-nums">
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
                              <div className="text-[10.5px] text-slate-400 mt-0.5">
                                {formatKpiNumberVN(dept.ot150RawHours, 1)}h × 1.5
                              </div>
                            </td>

                            <td className="py-2.5 px-3 border-r border-slate-100 text-right font-mono tabular-nums">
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
                                className={`text-[10.5px] mt-0.5 ${
                                  dept.ot200Alert
                                    ? 'text-rose-500 font-semibold'
                                    : 'text-slate-400'
                                }`}
                              >
                                {formatKpiNumberVN(dept.ot200RawHours, 1)}h × 2.0
                              </div>
                            </td>

                            <td className="py-2.5 px-3 border-r border-slate-100 text-right font-mono font-extrabold text-[#14539E] tabular-nums">
                              {formatKpiNumberVN(dept.totalHours, 1)}h
                            </td>

                            <td className="py-2.5 px-3 text-center">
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
                              <td colSpan={7} className="p-3 border-b border-blue-200">
                                <div className="rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs">
                                  <div className="px-3 py-2 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-[#14539E]">
                                      Chi tiết nhân sự nhóm {dept.label} (
                                      {dept.employees.length} nhân sự)
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      Tổng nhóm:{' '}
                                      <strong className="text-[#14539E] font-mono">
                                        {formatKpiNumberVN(dept.totalHours, 1)}h
                                      </strong>
                                    </span>
                                  </div>

                                  {dept.employees.length === 0 ? (
                                    <div className="py-5 text-center text-xs text-slate-400">
                                      Không có nhân sự phát sinh giờ làm việc trong nhóm này.
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto">
                                      <table className="w-full min-w-[760px] text-left border-collapse text-[11.5px]">
                                        <thead>
                                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold whitespace-nowrap">
                                            <th className="py-2 px-3 w-24">Mã NV</th>
                                            <th className="py-2 px-3 min-w-[155px]">
                                              Họ tên
                                            </th>
                                            <th className="py-2 px-3 min-w-[120px]">
                                              Chức vụ
                                            </th>
                                            <th className="py-2 px-3 text-right w-28">
                                              Hành chính (h)
                                            </th>
                                            <th className="py-2 px-3 text-right w-40">
                                              TC 150% (gốc / quy đổi)
                                            </th>
                                            <th className="py-2 px-3 text-right w-40">
                                              TC 200% (gốc / quy đổi)
                                            </th>
                                            <th className="py-2 px-3 text-right w-28">
                                              Tổng quy đổi (h)
                                            </th>
                                            <th className="py-2 px-3 min-w-[170px]">
                                              Chi tiết nghỉ / bù giờ
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {dept.employees.map((emp) => (
                                            <tr
                                              key={emp.employeeId}
                                              data-testid={`kpi-emp-row-${emp.employeeCode}`}
                                              className="hover:bg-blue-50/30"
                                            >
                                              <td className="py-2 px-3 font-mono font-semibold text-slate-700">
                                                {emp.employeeCode}
                                              </td>
                                              <td className="py-2 px-3 font-semibold text-slate-900">
                                                {emp.fullName}
                                              </td>
                                              <td className="py-2 px-3 text-slate-600">
                                                {emp.position}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                                                {formatKpiNumberVN(emp.adminHours, 1)}h
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                                {emp.ot150RawHours > 0 ? (
                                                  <span>
                                                    <span className="text-slate-500">
                                                      {formatKpiNumberVN(emp.ot150RawHours, 1)}h
                                                    </span>
                                                    {' / '}
                                                    <strong className="text-slate-900">
                                                      {formatKpiNumberVN(emp.ot150Hours, 1)}h
                                                    </strong>
                                                  </span>
                                                ) : (
                                                  <span className="text-slate-400">0h / 0h</span>
                                                )}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                                                {emp.ot200RawHours > 0 ? (
                                                  <span>
                                                    <span className="text-slate-500">
                                                      {formatKpiNumberVN(emp.ot200RawHours, 1)}h
                                                    </span>
                                                    {' / '}
                                                    <strong className="text-rose-600">
                                                      {formatKpiNumberVN(emp.ot200Hours, 1)}h
                                                    </strong>
                                                  </span>
                                                ) : (
                                                  <span className="text-slate-400">0h / 0h</span>
                                                )}
                                              </td>
                                              <td className="py-2 px-3 text-right font-mono font-bold text-[#14539E] tabular-nums">
                                                {formatKpiNumberVN(emp.totalHours, 1)}h
                                              </td>
                                              <td className="py-2 px-3 text-slate-600">
                                                {emp.detailSummary ? (
                                                  <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md inline-block">
                                                    {emp.detailSummary}
                                                  </span>
                                                ) : (
                                                  <span className="text-[11px] text-slate-400">
                                                    Đủ công chuẩn
                                                  </span>
                                                )}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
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
                    <td className="py-3 px-3.5 border-r border-blue-200/70 uppercase tracking-wide text-[11.5px]">
                      TỔNG CỘNG BỘ PHẬN
                    </td>
                    <td className="py-3 px-2.5 border-r border-blue-200/70 text-center font-mono tabular-nums">
                      {overall.employeeCount}
                    </td>
                    <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono tabular-nums">
                      <div className={overall.adminAlert ? 'text-rose-600' : 'text-[#14539E]'}>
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
                    <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono tabular-nums">
                      <div className={overall.ot150Alert ? 'text-rose-600' : 'text-[#14539E]'}>
                        {formatKpiNumberVN(overall.ot150Hours, 1)}h (
                        {formatKpiNumberVN(overall.ot150Pct, 1)}%)
                      </div>
                      <div className="text-[10.5px] font-medium text-slate-500 mt-0.5">
                        {formatKpiNumberVN(overall.ot150RawHours, 1)}h × 1.5
                      </div>
                    </td>
                    <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono tabular-nums">
                      <div className={overall.ot200Alert ? 'text-rose-600' : 'text-[#14539E]'}>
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
                    <td className="py-3 px-3 border-r border-blue-200/70 text-right font-mono text-sm font-extrabold text-[#14539E] tabular-nums">
                      {formatKpiNumberVN(overall.totalHours, 1)}h
                    </td>
                    <td className="py-3 px-3 text-center">
                      {!hasHours ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-400 border border-slate-200">
                          —
                        </span>
                      ) : overallHasViolation ? (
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
            </div>
          </section>
        </div>
      </DataTableCardShell>

      <KpiThresholdSettingsModal
        isOpen={isThresholdModalOpen}
        thresholds={thresholds}
        onClose={() => setIsThresholdModalOpen(false)}
        onSave={handleSaveThresholds}
      />
    </div>
  );
};
