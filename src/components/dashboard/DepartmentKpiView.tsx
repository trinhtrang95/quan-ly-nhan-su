import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import { DepartmentGroup, Employee, LeaveRecord } from '../../types/hr';
import {
  buildKpiAnnualMatrix,
  buildKpiEvaluationRows,
  calculateWorkHoursAllocation,
  DEFAULT_DEPARTMENT_KPI_ITEMS,
  DepartmentKpiItem,
  DepartmentKpiRecord,
  findWeekForIsoDate,
  formatKpiNumberVN,
  getCompanyWeeksOfYear,
  getMonthDateRange,
  getPeriodDateRange,
  groupKpiCategories,
  KpiGrade,
  KpiPeriodMode,
  KpiSubjectFilter,
  WorkHoursMetrics,
  WorkHoursThresholds,
} from '../../utils/departmentKpiLogic';
import {
  createDepartmentKpiItem,
  CreateDepartmentKpiItemInput,
  deleteDepartmentKpiItem,
  fetchDepartmentKpiItems,
  fetchDepartmentKpiRecords,
  loadWorkHoursThresholds,
  saveWorkHoursThresholds,
  subscribeToDepartmentKpiRealtime,
  updateDepartmentKpiItemTarget,
  upsertDepartmentKpiRecord,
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
import { ViewModeSwitcherBar } from '../common/ViewModeSwitcherBar';
import { DataTableCardShell } from '../common/DataTableCardShell';
import {
  AddKpiItemModal,
  KpiThresholdSettingsModal,
  WorkHoursBreakdownModal,
} from './KpiModals';

export interface DepartmentKpiViewProps {
  employees: Employee[];
  groups: DepartmentGroup[];
  leaveRecords: LeaveRecord[];
  activeCompanyId?: string | null;
  isAdmin?: boolean;
  onShowToast?: (msg: string) => void;
}

const MONTH_OPTIONS = Array.from({ length: 12 }, (_, idx) => idx + 1);

function GradeBadge({ grade }: { grade: KpiGrade | null }) {
  if (!grade) {
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-400 border border-slate-200">
        —
      </span>
    );
  }
  const styles: Record<KpiGrade, string> = {
    A: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    B: 'bg-blue-50 text-[#14539E] border-blue-300',
    C: 'bg-rose-50 text-rose-600 border-rose-300',
  };
  return (
    <span
      data-testid={`kpi-grade-badge-${grade}`}
      className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-extrabold border ${styles[grade]}`}
    >
      {grade}
    </span>
  );
}

export const DepartmentKpiView: React.FC<DepartmentKpiViewProps> = ({
  employees,
  groups,
  leaveRecords,
  activeCompanyId,
  isAdmin = true,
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
  const [subjectFilter, setSubjectFilter] = useState<KpiSubjectFilter>('ALL');

  // Dynamic KPI schema & records
  const [kpiItems, setKpiItems] = useState<DepartmentKpiItem[]>(
    DEFAULT_DEPARTMENT_KPI_ITEMS
  );
  const [kpiRecords, setKpiRecords] = useState<DepartmentKpiRecord[]>([]);
  const [activeCategoryCode, setActiveCategoryCode] = useState<string>('DEPT_COST');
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
  const [isBreakdownModalOpen, setIsBreakdownModalOpen] = useState<boolean>(false);
  const [isThresholdModalOpen, setIsThresholdModalOpen] = useState<boolean>(false);
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState<boolean>(false);
  const [manualDrafts, setManualDrafts] = useState<Record<string, string>>({});
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  const loadAllData = useCallback(
    async (notify = false) => {
      setIsLoading(true);
      try {
        const [itemsRes, recordsRes, shiftsRes, holidaysRes, formsRes] =
          await Promise.all([
            fetchDepartmentKpiItems(),
            fetchDepartmentKpiRecords(selectedYear),
            fetchWorkShifts(activeCompanyId),
            fetchAllCompanyHolidays(),
            fetchOvertimeForms(),
          ]);
        setKpiItems(itemsRes.items);
        setKpiRecords(recordsRes.records);
        setWorkShifts(shiftsRes.shifts);
        setHolidays(holidaysRes.holidays);
        setOvertimeForms(formsRes.forms);

        const item100 = itemsRes.items.find(
          (i) => i.auto_source === 'WORK_HOURS_100_PCT'
        );
        if (item100 && Number.isFinite(item100.target_value)) {
          setThresholds((prev) => {
            if (prev.adminMinPct === item100.target_value) return prev;
            const next = { ...prev, adminMinPct: item100.target_value };
            saveWorkHoursThresholds(next);
            return next;
          });
        }

        if (notify) {
          onShowToast?.('Đã làm mới dữ liệu KPI Bộ phận mới nhất.');
        }
      } finally {
        setIsLoading(false);
      }
    },
    [selectedYear, activeCompanyId, onShowToast]
  );

  useEffect(() => {
    void loadAllData(false);
  }, [loadAllData]);

  // Realtime subscriptions across KPI tables, work_shifts, holidays, and overtime_forms
  useEffect(() => {
    const unsubKpi = subscribeToDepartmentKpiRealtime(() => {
      void Promise.all([
        fetchDepartmentKpiItems(),
        fetchDepartmentKpiRecords(selectedYear),
      ]).then(([itemsRes, recRes]) => {
        setKpiItems(itemsRes.items);
        setKpiRecords(recRes.records);
      });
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
  }, [selectedYear, activeCompanyId]);

  const categories = useMemo(() => groupKpiCategories(kpiItems), [kpiItems]);

  useEffect(() => {
    if (!categories.some((c) => c.code === activeCategoryCode)) {
      setActiveCategoryCode(categories[0]?.code || 'DEPT_COST');
    }
  }, [categories, activeCategoryCode]);

  const activeCategory = useMemo(
    () =>
      categories.find((c) => c.code === activeCategoryCode) || {
        code: 'DEPT_COST',
        name: 'Chi phí bộ phận',
        count: 0,
      },
    [categories, activeCategoryCode]
  );

  const categoryItems = useMemo(
    () =>
      kpiItems
        .filter(
          (i) => i.is_active !== false && i.category_code === activeCategory.code
        )
        .sort((a, b) => a.item_order - b.item_order),
    [kpiItems, activeCategory.code]
  );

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
        departmentFilter,
        subjectFilter,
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
      departmentFilter,
      subjectFilter,
      thresholds,
      todayInfo.todayIso,
    ]
  );

  // Annual 12-month work hours metrics when periodMode === 'year'
  const monthlyWorkMetrics = useMemo(() => {
    const map: Record<number, WorkHoursMetrics> = {};
    if (periodMode !== 'year') return map;
    for (let m = 1; m <= 12; m += 1) {
      const range = getMonthDateRange(selectedYear, m);
      map[m] = calculateWorkHoursAllocation({
        startDate: range.startDate,
        endDate: range.endDate,
        employees,
        workShifts,
        holidays,
        leaveRecords,
        overtimeForms,
        departmentFilter,
        subjectFilter,
        thresholds,
        referenceTodayIso: todayInfo.todayIso,
      }).overall;
    }
    return map;
  }, [
    periodMode,
    selectedYear,
    employees,
    workShifts,
    holidays,
    leaveRecords,
    overtimeForms,
    departmentFilter,
    subjectFilter,
    thresholds,
    todayInfo.todayIso,
  ]);

  const evaluationRows = useMemo(
    () =>
      buildKpiEvaluationRows({
        items: categoryItems,
        records: kpiRecords,
        periodType: periodMode,
        year: selectedYear,
        periodValue: activePeriodValue,
        workHoursMetrics: allocation.overall,
      }),
    [
      categoryItems,
      kpiRecords,
      periodMode,
      selectedYear,
      activePeriodValue,
      allocation.overall,
    ]
  );

  const annualRows = useMemo(
    () =>
      periodMode === 'year'
        ? buildKpiAnnualMatrix({
            items: categoryItems,
            records: kpiRecords,
            year: selectedYear,
            monthlyWorkMetrics,
          })
        : [],
    [periodMode, categoryItems, kpiRecords, selectedYear, monthlyWorkMetrics]
  );

  useEffect(() => {
    const drafts: Record<string, string> = {};
    for (const row of evaluationRows) {
      if (!row.isAuto) {
        drafts[`${row.item.id}::${periodMode}::${selectedYear}::${activePeriodValue}`] =
          row.actualValue !== null && row.actualValue !== undefined
            ? String(row.actualValue)
            : '';
      }
    }
    setManualDrafts(drafts);
  }, [evaluationRows, periodMode, selectedYear, activePeriodValue]);

  const totalWeight = useMemo(
    () => categoryItems.reduce((sum, item) => sum + (Number(item.weight) || 0), 0),
    [categoryItems]
  );

  const handleSaveManualActual = async (
    kpiItemId: string,
    targetPeriodType: KpiPeriodMode,
    targetPeriodValue: number,
    rawStr: string
  ) => {
    const trimmed = rawStr.trim();
    const numericVal = trimmed === '' ? null : Number(trimmed.replace(',', '.'));
    if (trimmed !== '' && !Number.isFinite(numericVal)) {
      onShowToast?.('Vui lòng nhập số hợp lệ cho giá trị thực tế.');
      return;
    }
    setSavingItemId(`${kpiItemId}::${targetPeriodValue}`);
    try {
      const res = await upsertDepartmentKpiRecord({
        kpiItemId,
        periodType: targetPeriodType,
        year: selectedYear,
        periodValue: targetPeriodValue,
        actualValue: numericVal,
        existingRecords: kpiRecords,
      });
      setKpiRecords(res.records);
      onShowToast?.('Đã lưu kết quả thực tế KPI.');
    } finally {
      setSavingItemId(null);
    }
  };

  const handleSaveThresholdsAndTargets = async (params: {
    thresholds: WorkHoursThresholds;
    updatedTargets: Record<string, number>;
  }) => {
    setThresholds(params.thresholds);
    saveWorkHoursThresholds(params.thresholds);

    let currentItems = [...kpiItems];
    for (const item of currentItems) {
      const newTarget = params.updatedTargets[item.id];
      if (typeof newTarget === 'number' && newTarget !== item.target_value) {
        const res = await updateDepartmentKpiItemTarget(
          item.id,
          newTarget,
          currentItems
        );
        currentItems = res.items;
      }
    }
    setKpiItems(currentItems);
    onShowToast?.('Đã cập nhật ngưỡng mục tiêu chung cho Tuần – Tháng – Năm.');
  };

  const handleCreateKpiItem = async (input: CreateDepartmentKpiItemInput) => {
    const res = await createDepartmentKpiItem(input, kpiItems);
    setKpiItems(res.items);
    setActiveCategoryCode(res.created.category_code);
    onShowToast?.(`Đã thêm hạng mục KPI "${res.created.title_vi}".`);
  };

  const handleDeleteCustomItem = async (item: DepartmentKpiItem) => {
    const res = await deleteDepartmentKpiItem(item.id, kpiItems);
    setKpiItems(res.items);
    onShowToast?.(`Đã xóa hạng mục "${item.title_vi}".`);
  };

  const subjectLabel =
    subjectFilter === 'ALL'
      ? 'Tất cả đối tượng'
      : subjectFilter === 'MANAGER'
        ? 'Quản lý'
        : 'Công nhân';

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      await exportDepartmentKpiToExcel({
        categoryName: activeCategory.name,
        periodMode,
        periodLabel,
        departmentFilter,
        subjectLabel,
        thresholds,
        allocation,
        evaluationRows,
        annualRows,
        year: selectedYear,
      });
      onShowToast?.(`Đã xuất tệp Excel KPI Bộ phận (${periodLabel}).`);
    } finally {
      setIsExporting(false);
    }
  };

  const { overall } = allocation;
  const isDefaultSeededId = (id: string) =>
    id.startsWith('11111111-1111-1111-1111-');

  const hasHours = overall.totalHours > 0;

  return (
    <div
      data-testid="department-kpi-view"
      className="flex-1 min-h-0 flex flex-col overflow-hidden p-3 gap-2.5 bg-slate-50"
    >
      {/* Chỉ hiển thị thanh chuyển nhóm KPI khi có từ 2 nhóm trở lên */}
      {categories.length >= 2 && (
        <ViewModeSwitcherBar
          dataTestId="kpi-category-switcher"
          items={categories.map((cat) => ({
            id: cat.code,
            label: cat.name,
            count: cat.count,
          }))}
          activeId={activeCategory.code}
          onChange={(id) => setActiveCategoryCode(id)}
        />
      )}

      {/* Khung thẻ chuẩn DataTableCardShell (Toolbar 1 hàng + Vùng nội dung gọn 1 màn hình) */}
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
                    className={`h-7 px-2 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
              className="h-8 px-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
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
                className="h-8 px-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[178px] shrink-0"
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
              className="h-8 px-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[125px] shrink-0"
            >
              <option value="ALL">Nhóm: Tất cả</option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            {/* Lọc theo Đối tượng */}
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value as KpiSubjectFilter)}
              aria-label="Lọc theo Đối tượng"
              data-testid="kpi-subject-filter"
              className="h-8 px-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer max-w-[132px] shrink-0"
            >
              <option value="ALL">Đối tượng: Tất cả</option>
              <option value="MANAGER">Quản lý</option>
              <option value="WORKER">Công nhân</option>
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
              className="h-8 px-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#14539E]" />
              <span>Cài đặt ngưỡng</span>
            </button>
            <button
              type="button"
              data-testid="btn-add-kpi-item"
              onClick={() => setIsAddItemModalOpen(true)}
              className="h-8 px-2 rounded-lg border border-[#14539E]/30 bg-blue-50/70 hover:bg-blue-100/80 text-xs font-semibold text-[#14539E] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Thêm KPI</span>
            </button>
            <button
              type="button"
              data-testid="btn-kpi-export-excel"
              disabled={isExporting}
              onClick={() => void handleExportExcel()}
              className="h-8 px-2.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1 shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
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
          {/* 4 Thẻ tóm tắt KPI ngang (thay thế hoàn toàn Khối A & bảng đối chiếu dài) */}
          {activeCategory.code === 'DEPT_COST' && (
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
                      overall.adminAlert
                        ? 'text-rose-600'
                        : 'text-emerald-700'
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
                  6 ngày/tuần (T2–T7) • Trừ KL/CĐ &amp; bù{' '}
                  {formatKpiNumberVN(overall.lateOtOffsetHours, 1)}h muộn–OT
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

              {/* Card 4: Tổng quỹ giờ quy đổi + Nút mở Modal chi tiết */}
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

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
                  <div
                    data-testid="wh-total-hours"
                    className="text-lg xl:text-xl font-extrabold font-mono tabular-nums tracking-tight text-[#14539E] whitespace-nowrap"
                  >
                    {formatKpiNumberVN(overall.totalHours, 1)} h
                  </div>
                  <button
                    type="button"
                    data-testid="btn-open-work-hours-breakdown"
                    onClick={() => setIsBreakdownModalOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-blue-50 border border-blue-200 text-[10.5px] font-semibold text-[#14539E] shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Chi tiết Nhóm/QL</span>
                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Bảng Đánh giá KPI Trung tâm */}
          <section
            aria-label="Bảng đánh giá chỉ tiêu KPI bộ phận"
            data-testid="kpi-evaluation-block"
            className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden"
          >
            <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  {periodMode === 'year'
                    ? `Theo dõi & Đánh giá KPI cả năm ${selectedYear} — ${activeCategory.name}`
                    : `Bảng đánh giá chỉ tiêu KPI — ${activeCategory.name} (${periodLabel})`}
                </h2>
              </div>
              <div className="text-[11px] text-slate-500 hidden sm:block shrink-0">
                <span className="font-semibold text-emerald-700">A</span> ≥ 100%
                {' • '}
                <span className="font-semibold text-[#14539E]">B</span> 90–99%
                {' • '}
                <span className="font-semibold text-rose-600">C</span> &lt; 90%
              </div>
            </div>

            {periodMode === 'year' ? (
              /* KPI Năm: Ma trận 12 tháng T1 -> T12 */
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#14539E] text-white font-semibold">
                      <th className="py-2.5 px-3 border-r border-white/15 w-36 text-center">
                        Nhóm KPI
                      </th>
                      <th className="py-2.5 px-3.5 border-r border-white/15 min-w-[230px]">
                        Hạng mục chỉ tiêu
                      </th>
                      {MONTH_OPTIONS.map((m) => (
                        <th
                          key={m}
                          className="py-2.5 px-1.5 text-center border-r border-white/15 w-14"
                        >
                          T{m}
                        </th>
                      ))}
                      <th className="py-2.5 px-2 text-center border-r border-white/15 w-24">
                        TB / Năm
                      </th>
                      <th className="py-2.5 px-2 text-center border-r border-white/15 w-24">
                        Mục tiêu
                      </th>
                      <th className="py-2.5 px-2.5 text-center w-20">Đánh giá</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {annualRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={17}
                          className="py-8 text-center text-xs text-slate-400"
                        >
                          Chưa có hạng mục KPI nào trong nhóm này. Bấm &ldquo;+
                          Thêm KPI&rdquo; để khởi tạo.
                        </td>
                      </tr>
                    ) : (
                      annualRows.map((ar, idx) => (
                        <tr key={ar.item.id} className="hover:bg-slate-50/70">
                          {idx === 0 && (
                            <td
                              rowSpan={annualRows.length}
                              className="py-3 px-3 align-middle text-center font-bold text-[#14539E] bg-slate-50/80 border-l-4 border-l-[#14539E] border-r border-slate-200"
                            >
                              {activeCategory.name}
                            </td>
                          )}
                          <td className="py-2.5 px-3.5 border-r border-slate-100">
                            <div className="text-[13px] font-semibold text-slate-800 leading-snug">
                              {ar.item.title_vi}
                            </div>
                            {ar.item.title_kr && (
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                {ar.item.title_kr}
                              </div>
                            )}
                          </td>
                          {MONTH_OPTIONS.map((m) => {
                            const cell = ar.months[m];
                            const valColor =
                              cell?.grade === 'A'
                                ? 'text-emerald-700 font-bold'
                                : cell?.grade === 'B'
                                  ? 'text-[#14539E] font-semibold'
                                  : cell?.grade === 'C'
                                    ? 'text-rose-600 font-bold'
                                    : 'text-slate-400';
                            return (
                              <td
                                key={m}
                                className={`py-2.5 px-1 text-center font-mono tabular-nums border-r border-slate-100 ${valColor}`}
                              >
                                {cell?.actualValue !== null &&
                                cell?.actualValue !== undefined
                                  ? `${formatKpiNumberVN(cell.actualValue, 1)}${ar.item.unit}`
                                  : '—'}
                              </td>
                            );
                          })}
                          <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-900 bg-slate-50/80 border-r border-slate-100">
                            {ar.annualActual !== null
                              ? `${formatKpiNumberVN(ar.annualActual, 1)}${ar.item.unit}`
                              : '—'}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono font-semibold text-slate-700 border-r border-slate-100">
                            {ar.item.operator}{' '}
                            {formatKpiNumberVN(ar.item.target_value, 1)}
                            {ar.item.unit}
                          </td>
                          <td className="py-2.5 px-2.5 text-center">
                            <GradeBadge grade={ar.annualGrade} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              /* KPI Tuần & KPI Tháng */
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#14539E] text-white font-semibold">
                      <th className="py-2.5 px-3 border-r border-white/15 w-36 text-center">
                        Nhóm KPI
                      </th>
                      <th className="py-2.5 px-4 border-r border-white/15 min-w-[240px]">
                        Hạng mục chỉ tiêu
                      </th>
                      <th className="py-2.5 px-4 border-r border-white/15 min-w-[230px]">
                        Kế hoạch thực hiện
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-white/15 text-center w-16">
                        Đơn vị
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-white/15 text-center w-20">
                        Trọng số
                      </th>
                      <th className="py-2.5 px-2.5 border-r border-white/15 text-center w-28">
                        Mục tiêu chung
                      </th>
                      <th className="py-2.5 px-3 border-r border-white/15 text-center w-32">
                        Thực tế
                      </th>
                      <th className="py-2.5 px-3 text-center w-24">
                        Đánh giá
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {evaluationRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-8 text-center text-xs text-slate-400"
                        >
                          Chưa có hạng mục KPI nào trong nhóm này. Bấm &ldquo;+
                          Thêm KPI&rdquo; để khởi tạo.
                        </td>
                      </tr>
                    ) : (
                      evaluationRows.map((row, idx) => {
                        const draftKey = `${row.item.id}::${periodMode}::${selectedYear}::${activePeriodValue}`;
                        const isSavingThis =
                          savingItemId === `${row.item.id}::${activePeriodValue}`;
                        const canDelete =
                          isAdmin && !isDefaultSeededId(row.item.id);

                        return (
                          <tr
                            key={row.item.id}
                            data-testid={`kpi-eval-row-${idx + 1}`}
                            className="hover:bg-slate-50/70 transition-colors"
                          >
                            {idx === 0 && (
                              <td
                                rowSpan={evaluationRows.length}
                                className="py-3 px-3 align-middle text-center font-bold text-[#14539E] bg-slate-50/80 border-l-4 border-l-[#14539E] border-r border-slate-200"
                              >
                                {activeCategory.name}
                              </td>
                            )}
                            <td className="py-3 px-4 border-r border-slate-100 align-top">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <div className="text-[13px] font-semibold text-slate-800 leading-snug">
                                    {row.item.title_vi}
                                  </div>
                                  {row.item.title_kr && (
                                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                      {row.item.title_kr}
                                    </div>
                                  )}
                                </div>
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteCustomItem(row.item)}
                                    title={`Xóa hạng mục ${row.item.title_vi}`}
                                    aria-label={`Xóa hạng mục ${row.item.title_vi}`}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-4 border-r border-slate-100 align-top">
                              <div className="text-xs text-slate-600 leading-snug">
                                {row.item.plan_vi}
                              </div>
                              {row.item.plan_kr && (
                                <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                                  {row.item.plan_kr}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2.5 border-r border-slate-100 text-center font-semibold text-slate-600">
                              {row.item.unit}
                            </td>
                            <td className="py-3 px-2.5 border-r border-slate-100 text-center font-mono font-bold text-slate-800">
                              {formatKpiNumberVN(row.item.weight, 0)}
                            </td>
                            <td className="py-3 px-2.5 border-r border-slate-100 text-center font-mono font-semibold text-slate-800">
                              {row.item.operator}{' '}
                              {formatKpiNumberVN(row.item.target_value, 1)}
                              {row.item.unit}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-100 text-center">
                              {row.isAuto ? (
                                <span
                                  data-testid={`kpi-actual-auto-${idx + 1}`}
                                  title="Tự động tổng hợp từ dữ liệu hệ thống"
                                  className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-900 font-mono font-bold tabular-nums"
                                >
                                  {row.actualValue !== null
                                    ? `${formatKpiNumberVN(row.actualValue, 1)}${row.item.unit}`
                                    : '—'}
                                </span>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label={`Thực tế ${row.item.title_vi}`}
                                    data-testid={`kpi-actual-manual-input-${idx + 1}`}
                                    value={manualDrafts[draftKey] ?? ''}
                                    placeholder="Nhập..."
                                    onChange={(e) =>
                                      setManualDrafts((prev) => ({
                                        ...prev,
                                        [draftKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={(e) => {
                                      const currentValStr =
                                        row.actualValue !== null &&
                                        row.actualValue !== undefined
                                          ? String(row.actualValue)
                                          : '';
                                      if (e.target.value.trim() !== currentValStr) {
                                        void handleSaveManualActual(
                                          row.item.id,
                                          periodMode,
                                          activePeriodValue,
                                          e.target.value
                                        );
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        (e.target as HTMLInputElement).blur();
                                      }
                                    }}
                                    className="w-20 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono font-bold text-right text-slate-900 focus:outline-none focus:border-[#14539E]"
                                  />
                                  {isSavingThis && (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <GradeBadge grade={row.grade} />
                            </td>
                          </tr>
                        );
                      })
                    )}

                    {/* Footer Total Weight Row */}
                    {evaluationRows.length > 0 && (
                      <tr className="bg-blue-50/60 border-t border-blue-200 font-bold text-[#14539E]">
                        <td
                          colSpan={4}
                          className="py-2.5 px-4 text-right uppercase tracking-wide text-[11px]"
                        >
                          Tổng cộng trọng số
                        </td>
                        <td
                          data-testid="kpi-total-weight"
                          className="py-2.5 px-2.5 text-center font-mono text-sm"
                        >
                          {formatKpiNumberVN(totalWeight, 0)}
                        </td>
                        <td
                          colSpan={3}
                          className="py-2.5 px-4 text-[11px] font-medium text-slate-500"
                        >
                          Hạng mục tự động cập nhật Realtime khi dữ liệu Tăng ca /
                          Đơn nghỉ thay đổi
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </DataTableCardShell>

      <WorkHoursBreakdownModal
        isOpen={isBreakdownModalOpen}
        onClose={() => setIsBreakdownModalOpen(false)}
        periodLabel={periodLabel}
        startDate={allocation.startDate}
        endDate={allocation.endDate}
        thresholds={thresholds}
        bySubject={allocation.bySubject}
        byDepartment={allocation.byDepartment}
      />

      <KpiThresholdSettingsModal
        isOpen={isThresholdModalOpen}
        thresholds={thresholds}
        items={kpiItems}
        onClose={() => setIsThresholdModalOpen(false)}
        onSave={handleSaveThresholdsAndTargets}
      />

      <AddKpiItemModal
        isOpen={isAddItemModalOpen}
        categories={categories}
        activeCategoryCode={activeCategory.code}
        existingItemsCount={categoryItems.length}
        onClose={() => setIsAddItemModalOpen(false)}
        onSubmit={handleCreateKpiItem}
      />
    </div>
  );
};
