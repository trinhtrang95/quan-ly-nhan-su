import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Calendar,
  List,
  Search,
  FileSpreadsheet,
  FileText,
  Trash2,
  Pencil,
  RotateCcw,
  Eye,
  Printer,
  Download,
  X,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  Camera,
  Loader2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ListPlus,
  Plus,
  Upload,
} from 'lucide-react';
import {
  DepartmentGroup,
  Employee,
  LeaveRecord,
  LeaveRecordType,
  UserAccount,
} from '../../../types/hr';
import {
  formatDateVN,
  LEAVE_TYPE_META,
} from '../../../utils/hrCalculations';
import {
  compressImageClientSide,
  uploadImageToHrBucket,
} from '../../../services/hrService';
import { useAttendanceSymbols } from '../../../contexts/AttendanceSymbolsContext';
import {
  getSymbolBadgeClasses,
  getSymbolColorToken,
} from '../../../utils/attendanceSymbolsLogic';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
  PRIMARY_ADD_BTN_CLASS,
} from '../../common/DataTableCardShell';
import { ViewModeSwitcherBar } from '../../common/ViewModeSwitcherBar';
import { paginateItems } from '../../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../../hooks/useConfiguredPageSize';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';
import {
  formatIsoDate,
  resolveCurrentUserEmployee,
  resolveDefaultShiftStartTime,
  shiftCalendarMonth,
} from '../../../utils/leaveCalendarLogic';
import {
  fetchWorkShifts,
  getCachedWorkShifts,
} from '../../../services/settingsService';
import { subscribeToSyncDomain } from '../../../hooks/useGlobalRealtimeSync';
import { WorkShift } from '../../../utils/workScheduleLogic';
import { LeaveCalendarView } from './LeaveCalendarView';
import { LeaveExcelImportModal } from './LeaveExcelImportModal';
import {
  buildLeaveYearOptions,
  deriveYearMonthFromDateRange,
  doesLeaveRecordMatchTimeFilters,
} from '../../../utils/leaveFilterLogic';

interface LeaveLateLogViewProps {
  records: LeaveRecord[];
  employees: Employee[];
  groups: DepartmentGroup[];
  activeCompanyId?: string | null;
  currentUser?: UserAccount | null;
  isAdmin?: boolean;
  initialTypeFilter?: string;
  onOpenAddRecord: () => void;
  onOpenAddRecordForDate?: (dateStr: string) => void;
  onOpenBulkRecord: () => void;
  onBulkImportRecords?: (records: Omit<LeaveRecord, 'id'>[]) => Promise<void> | void;
  onOpenEditRecord: (rec: LeaveRecord) => void;
  onQuickUpdateRecord?: (
    rec: LeaveRecord,
    patch: Partial<Omit<LeaveRecord, 'id'>>
  ) => void;
  onDeleteRecord: (rec: LeaveRecord) => void;
  onInspectAttachment: (url: string, title: string) => void;
  onExportExcel: (filteredRecords: LeaveRecord[]) => void;
  onUpdateEmployeeShortName?: (emp: Employee, shortName: string) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}

type LeaveLogSortField =
  | 'employeeCode'
  | 'fullName'
  | 'department'
  | 'type'
  | 'startDate'
  | 'amount'
  | 'paperStatus'
  | null;

type SortDir = 'asc' | 'desc' | null;

export const LeaveLateLogView: React.FC<LeaveLateLogViewProps> = ({
  records,
  employees,
  groups,
  activeCompanyId = null,
  currentUser = null,
  isAdmin = true,
  initialTypeFilter = 'ALL',
  onOpenAddRecord,
  onOpenAddRecordForDate,
  onOpenBulkRecord,
  onBulkImportRecords,
  onOpenEditRecord,
  onQuickUpdateRecord,
  onDeleteRecord,
  onInspectAttachment,
  onExportExcel,
  onUpdateEmployeeShortName,
  onShowToast,
}) => {
  const { getSymbolForRecord, leaveSymbols } = useAttendanceSymbols();
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  const todayMeta = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    return {
      year: y,
      month: m,
      todayIso: formatIsoDate(y, m, d),
    };
  }, []);

  const [calendarYear, setCalendarYear] = useState<number>(todayMeta.year);
  const [calendarMonth, setCalendarMonth] = useState<number>(todayMeta.month);

  const [selectedYear, setSelectedYear] = useState<number>(() =>
    initialTypeFilter === 'PAPER_MISSING' ? 0 : todayMeta.year
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(() =>
    initialTypeFilter === 'PAPER_MISSING' ? 0 : todayMeta.month
  );
  const [startDateFilter, setStartDateFilter] = useState<string>('');
  const [endDateFilter, setEndDateFilter] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>(() =>
    initialTypeFilter === 'PAPER_MISSING' || initialTypeFilter === 'PAPER_READY'
      ? 'ALL'
      : initialTypeFilter
  );
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [paperFilter, setPaperFilter] = useState<string>(() => {
    if (initialTypeFilter === 'PAPER_MISSING') return 'Chưa có';
    if (initialTypeFilter === 'PAPER_READY') return 'Đã có';
    return 'ALL';
  });
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Column sorting state
  const [sortField, setSortField] = useState<LeaveLogSortField>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);

  // Quick 1-touch photo upload state per row
  const [uploadingRecordId, setUploadingRecordId] = useState<string | null>(null);
  const [targetUploadRec, setTargetUploadRec] = useState<LeaveRecord | null>(null);
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);

  const [isPdfModalOpen, setIsPdfModalOpen] = useState<boolean>(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState<boolean>(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();
  const exportDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialTypeFilter === 'PAPER_MISSING') {
      setPaperFilter('Chưa có');
      setTypeFilter('ALL');
      setSelectedYear(0);
      setSelectedMonth(0);
      setStartDateFilter('');
      setEndDateFilter('');
      setDepartmentFilter('ALL');
      setSearchQuery('');
    } else if (initialTypeFilter === 'PAPER_READY') {
      setPaperFilter('Đã có');
      setTypeFilter('ALL');
    } else {
      setTypeFilter(initialTypeFilter);
    }
  }, [initialTypeFilter]);

  const [workShifts, setWorkShifts] = useState<WorkShift[]>(
    () => getCachedWorkShifts() ?? []
  );

  useEffect(() => {
    let active = true;
    const loadShifts = async () => {
      try {
        const res = await fetchWorkShifts(activeCompanyId);
        if (active) {
          setWorkShifts(res.shifts);
        }
      } catch {
        // Fallback to 07:30 handled by resolveDefaultShiftStartTime
      }
    };
    void loadShifts();

    const unsubscribe = subscribeToSyncDomain('work_schedule', () => {
      void loadShifts();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeCompanyId]);

  const defaultShiftStartTime = useMemo(
    () => resolveDefaultShiftStartTime(workShifts),
    [workShifts]
  );

  const currentUserEmp = useMemo(
    () => resolveCurrentUserEmployee(currentUser, employees),
    [currentUser, employees]
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportDropdownRef.current &&
        !exportDropdownRef.current.contains(e.target as Node)
      ) {
        setIsExportDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const empMap = useMemo(
    () => new Map<string, Employee>(employees.map((e) => [e.id, e])),
    [employees]
  );

  const handleSortClick = (field: LeaveLogSortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortField(null);
      setSortDir(null);
    }
  };

  const renderSortIcon = (field: LeaveLogSortField) => {
    if (sortField !== field || !sortDir) {
      return <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-60 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#2DD4BF] shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#2DD4BF] shrink-0" />
    );
  };

  const yearOptions = useMemo(
    () => buildLeaveYearOptions(records, todayMeta.year, selectedYear),
    [records, todayMeta.year, selectedYear]
  );

  const filteredRecords = useMemo(() => {
    const filtered = records.filter((rec) => {
      const emp = empMap.get(rec.employeeId);
      if (!emp) return false;

      if (
        !doesLeaveRecordMatchTimeFilters(
          rec,
          selectedYear,
          selectedMonth,
          startDateFilter,
          endDateFilter
        )
      ) {
        return false;
      }

      if (typeFilter !== 'ALL') {
        if (typeFilter.startsWith('sym:')) {
          const targetCode = typeFilter.slice(4);
          if (getSymbolForRecord(rec).code !== targetCode) {
            return false;
          }
        } else if (rec.type !== typeFilter) {
          return false;
        }
      }

      if (departmentFilter !== 'ALL' && emp.department !== departmentFilter) {
        return false;
      }

      const currentPaper =
        rec.paperStatus || (rec.attachmentUrl ? 'Đã có' : 'Chưa có');
      if (paperFilter !== 'ALL' && currentPaper !== paperFilter) {
        return false;
      }

      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const matchName = emp.fullName.toLowerCase().includes(q);
        const matchCode = emp.employeeCode.toLowerCase().includes(q);
        const matchReason = (rec.reason || '').toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchReason) return false;
      }
      return true;
    });

    if (!sortField || !sortDir) {
      return filtered.sort((a, b) => b.startDate.localeCompare(a.startDate));
    }

    const mult = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const empA = empMap.get(a.employeeId);
      const empB = empMap.get(b.employeeId);

      switch (sortField) {
        case 'employeeCode':
          return (
            (empA?.employeeCode || '').localeCompare(
              empB?.employeeCode || '',
              'vi',
              { numeric: true }
            ) * mult
          );
        case 'fullName':
          return (
            (empA?.fullName || '').localeCompare(empB?.fullName || '', 'vi') *
            mult
          );
        case 'department':
          return (
            (empA?.department || '').localeCompare(
              empB?.department || '',
              'vi'
            ) * mult
          );
        case 'type':
          return a.type.localeCompare(b.type) * mult;
        case 'startDate':
          return a.startDate.localeCompare(b.startDate) * mult;
        case 'amount':
          return (a.amount - b.amount) * mult;
        case 'paperStatus': {
          const pA = a.paperStatus || (a.attachmentUrl ? 'Đã có' : 'Chưa có');
          const pB = b.paperStatus || (b.attachmentUrl ? 'Đã có' : 'Chưa có');
          return pA.localeCompare(pB, 'vi') * mult;
        }
        default:
          return 0;
      }
    });
  }, [
    records,
    empMap,
    selectedYear,
    selectedMonth,
    startDateFilter,
    endDateFilter,
    typeFilter,
    departmentFilter,
    paperFilter,
    searchQuery,
    sortField,
    sortDir,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    selectedYear,
    selectedMonth,
    startDateFilter,
    endDateFilter,
    typeFilter,
    departmentFilter,
    paperFilter,
    searchQuery,
    sortField,
    sortDir,
  ]);

  const { slice: paginatedRecords, meta: paginationMeta } = useMemo(
    () => paginateItems(filteredRecords, page, pageSize),
    [filteredRecords, page, pageSize]
  );

  // Quick summary metrics in Vietnamese
  const sumAnnual = filteredRecords
    .filter((r) => r.type === 'annual_leave')
    .reduce((acc, r) => Number((acc + r.amount).toFixed(2)), 0);
  const sumUnpaid = filteredRecords
    .filter((r) => r.type === 'unpaid_leave')
    .reduce((acc, r) => Number((acc + r.amount).toFixed(2)), 0);
  const sumRegime = filteredRecords
    .filter((r) => r.type === 'regime_leave')
    .reduce((acc, r) => Number((acc + r.amount).toFixed(2)), 0);
  const lateFiltered = filteredRecords.filter((r) => r.type === 'late_early');
  const lateCount = lateFiltered.length;
  const sumLateHours = lateFiltered.reduce(
    (acc, r) => Number((acc + r.amount).toFixed(2)),
    0
  );

  const hasActiveFilters =
    selectedYear !== todayMeta.year ||
    selectedMonth !== todayMeta.month ||
    Boolean(startDateFilter) ||
    Boolean(endDateFilter) ||
    typeFilter !== 'ALL' ||
    departmentFilter !== 'ALL' ||
    paperFilter !== 'ALL' ||
    Boolean(searchQuery.trim()) ||
    Boolean(sortField);

  const handleResetFilters = () => {
    setSelectedYear(todayMeta.year);
    setSelectedMonth(todayMeta.month);
    setStartDateFilter('');
    setEndDateFilter('');
    setTypeFilter('ALL');
    setDepartmentFilter('ALL');
    setPaperFilter('ALL');
    setSearchQuery('');
    setSortField(null);
    setSortDir(null);
  };

  const handleYearFilterChange = (nextYear: number) => {
    setSelectedYear(nextYear);
    if (startDateFilter || endDateFilter) {
      setStartDateFilter('');
      setEndDateFilter('');
    }
  };

  const handleMonthFilterChange = (nextMonth: number) => {
    setSelectedMonth(nextMonth);
    if (startDateFilter || endDateFilter) {
      setStartDateFilter('');
      setEndDateFilter('');
    }
  };

  const handleStartDateFilterChange = (nextStart: string) => {
    setStartDateFilter(nextStart);
    const synced = deriveYearMonthFromDateRange(nextStart, endDateFilter);
    if (synced) {
      setSelectedYear(synced.year);
      setSelectedMonth(synced.month);
    }
  };

  const handleEndDateFilterChange = (nextEnd: string) => {
    setEndDateFilter(nextEnd);
    const synced = deriveYearMonthFromDateRange(startDateFilter, nextEnd);
    if (synced) {
      setSelectedYear(synced.year);
      setSelectedMonth(synced.month);
    }
  };

  // 1-Touch Toggle Paper Status directly on table row
  const handleTogglePaperStatus = (rec: LeaveRecord) => {
    if (!onQuickUpdateRecord) return;
    const currentStat =
      rec.paperStatus || (rec.attachmentUrl ? 'Đã có' : 'Chưa có');
    const nextStat: 'Chưa có' | 'Đã có' =
      currentStat === 'Đã có' ? 'Chưa có' : 'Đã có';
    onQuickUpdateRecord(rec, { paperStatus: nextStat });
  };

  // 1-Touch Upload Proof Image directly on table row
  const handleTriggerRowPhotoUpload = (rec: LeaveRecord) => {
    setTargetUploadRec(rec);
    if (quickFileInputRef.current) {
      quickFileInputRef.current.value = '';
      quickFileInputRef.current.click();
    }
  };

  const handleQuickPhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !targetUploadRec || !onQuickUpdateRecord) return;

    const rec = targetUploadRec;
    const emp = empMap.get(rec.employeeId);
    setUploadingRecordId(rec.id);

    try {
      const compressed = await compressImageClientSide(file, 1000, 0.7);
      const publicUrl = await uploadImageToHrBucket(
        compressed.compressedFile,
        'proofs',
        true,
        compressed.dataUrl
      );

      onQuickUpdateRecord(rec, {
        attachmentUrl: publicUrl,
        attachmentTitle: `Ảnh giấy phép (${compressed.compressedSizeKB} KB) - ${
          emp?.fullName || ''
        } (${formatDateVN(rec.startDate)})`,
        paperStatus: 'Đã có',
      });
    } catch {
      // Ignore error
    } finally {
      setUploadingRecordId(null);
      setTargetUploadRec(null);
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const handleTriggerPrint = () => {
    window.print();
  };

  const handleDownloadPrintableHtml = () => {
    const contentEl = document.getElementById('leave-pdf-printable-sheet');
    if (!contentEl) return;

    const pageCss = `@page { size: A4 portrait; margin: 20mm 15mm 20mm 20mm; }
       body { font-family: "Times New Roman", Times, serif; font-size: 13pt; color: #000000; margin: 0; }
       h2 { font-family: "Times New Roman", Times, serif; font-size: 14pt; font-weight: bold; text-align: center; text-transform: uppercase; margin: 0 0 16px 0; }
       table { width: 100%; border-collapse: collapse; font-family: "Times New Roman", Times, serif; font-size: 12pt; }
       th { font-weight: bold; padding: 10px 8px; border: 1px solid #000000; text-align: center; background-color: #f8fafc; }
       td { padding: 10px 8px; border: 1px solid #000000; }
       .text-center { text-align: center; }
       .text-left { text-align: left; }`;

    const docTitle = 'Bang_Thong_Ke_Nghi_Phep_Va_Di_Muon_A4';

    const fullHtml = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${docTitle}</title>
  <style>
    ${pageCss}
  </style>
</head>
<body>
  ${contentEl.innerHTML}
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

    const blob = new Blob(['\uFEFF' + fullHtml], {
      type: 'text/html;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docTitle}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="h-full min-h-0 overflow-hidden flex flex-col">
      {/* Hidden File Input for 1-Touch Direct Row Photo Upload */}
      <input
        ref={quickFileInputRef}
        type="file"
        accept="image/*"
        onChange={handleQuickPhotoSelected}
        className="hidden"
        aria-label="Tải ảnh giấy phép nhanh"
      />

      {/* Tier 2: Standalone View Mode Switcher Bar (Danh sách | Lịch) */}
      <ViewModeSwitcherBar
        ariaLabel="Chế độ xem đơn nghỉ"
        dataTestId="leave-view-switcher"
        activeId={viewMode}
        onChange={setViewMode}
        items={[
          {
            id: 'list',
            label: 'Danh sách',
            icon: <List className="w-3.5 h-3.5" />,
            testId: 'leave-view-mode-list',
          },
          {
            id: 'calendar',
            label: 'Lịch',
            icon: <Calendar className="w-3.5 h-3.5" />,
            testId: 'leave-view-mode-calendar',
          },
        ]}
        rightSlot={
          viewMode === 'calendar' ? (
            <div className="relative w-64 sm:w-72 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="calendar-search-leave-input"
                data-testid="calendar-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm..."
                aria-label="Tìm kiếm nhân sự trên lịch"
                className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#14539E] text-slate-800 placeholder:text-slate-400 shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  data-testid="calendar-search-clear-btn"
                  onClick={() => setSearchQuery('')}
                  title="Xóa từ khóa tìm kiếm"
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : undefined
        }
      />

      {/* Tier 3 & 4: Either Full-Screen Calendar Grid OR Unified DataTableCardShell */}
      {viewMode === 'calendar' ? (
        <LeaveCalendarView
          year={calendarYear}
          month={calendarMonth}
          todayIso={todayMeta.todayIso}
          employees={employees}
          records={records}
          departmentFilter="ALL"
          searchQuery={searchQuery}
          defaultShiftStartTime={defaultShiftStartTime}
          currentUser={currentUser}
          currentUserEmp={currentUserEmp}
          isAdmin={isAdmin}
          onUpdateEmployeeShortName={onUpdateEmployeeShortName}
          onPrevMonth={() => {
            const next = shiftCalendarMonth(calendarYear, calendarMonth, -1);
            setCalendarYear(next.year);
            setCalendarMonth(next.month);
          }}
          onNextMonth={() => {
            const next = shiftCalendarMonth(calendarYear, calendarMonth, 1);
            setCalendarYear(next.year);
            setCalendarMonth(next.month);
          }}
          onJumpToday={() => {
            setCalendarYear(todayMeta.year);
            setCalendarMonth(todayMeta.month);
          }}
          onQuickAddForDate={(dateStr) => {
            if (onOpenAddRecordForDate) {
              onOpenAddRecordForDate(dateStr);
            } else {
              onOpenAddRecord();
            }
          }}
          onEditRecord={onOpenEditRecord}
          onInspectAttachment={onInspectAttachment}
          onShowToast={onShowToast}
        />
      ) : (
        <DataTableCardShell
          toolbarTestId="leave-logs-toolbar"
          toolbarClassName="xl:flex-nowrap xl:items-start"
          leftControls={
            <>
              <div className="relative flex-1 min-w-[95px] max-w-[130px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="search-leave-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên, mã..."
                  aria-label="Tìm kiếm nhật ký nghỉ phép"
                  className="w-full h-8 pl-7 pr-2 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <select
                id="year-filter-select"
                data-testid="leave-year-filter"
                value={selectedYear}
                onChange={(e) => handleYearFilterChange(Number(e.target.value))}
                aria-label="Lọc theo Năm"
                title="Lọc theo Năm"
                className="h-8 px-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#14539E] text-slate-700 font-medium cursor-pointer shrink-0 w-[98px]"
              >
                <option value={0}>Tất cả năm</option>
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    Năm {yr}
                  </option>
                ))}
              </select>

              <select
                id="month-filter-select"
                data-testid="leave-month-filter"
                value={selectedMonth}
                onChange={(e) => handleMonthFilterChange(Number(e.target.value))}
                aria-label="Lọc theo Tháng"
                title="Lọc theo Tháng"
                className="h-8 px-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#14539E] text-slate-700 font-medium cursor-pointer shrink-0 w-[102px]"
              >
                <option value={0}>Tất cả tháng</option>
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {m}
                  </option>
                ))}
              </select>

              <input
                id="start-date-filter"
                type="date"
                value={startDateFilter}
                onChange={(e) => handleStartDateFilterChange(e.target.value)}
                aria-label="Từ ngày"
                title="Từ ngày"
                className="h-8 w-[102px] px-1.5 text-[11px] font-mono rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] shrink-0"
              />

              <input
                id="end-date-filter"
                type="date"
                value={endDateFilter}
                onChange={(e) => handleEndDateFilterChange(e.target.value)}
                aria-label="Đến ngày"
                title="Đến ngày"
                className="h-8 w-[102px] px-1.5 text-[11px] font-mono rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] shrink-0"
              />

              <select
                id="type-filter-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Lọc theo Loại hình"
                className="h-8 px-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] text-slate-700 font-medium cursor-pointer shrink-0 w-[88px]"
              >
                <option value="ALL">Loại hình</option>
                <option value="annual_leave">Nghỉ phép năm</option>
                <option value="unpaid_leave">Nghỉ không lương</option>
                <option value="regime_leave">Nghỉ chế độ (BHXH)</option>
                <option value="late_early">Đi muộn</option>
                {leaveSymbols
                  .filter(
                    (sym) =>
                      sym.code !== 'PN' && sym.code !== 'KL' && sym.code !== 'CĐ'
                  )
                  .map((sym) => (
                    <option key={sym.id} value={`sym:${sym.code}`}>
                      [{sym.code}] {sym.name}
                    </option>
                  ))}
              </select>

              <select
                id="dept-filter-select"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                aria-label="Lọc nhật ký theo Nhóm"
                className="h-8 px-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] text-slate-700 font-medium cursor-pointer shrink-0 w-[74px]"
              >
                <option value="ALL">Nhóm</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>

              <select
                id="paper-filter-select"
                value={paperFilter}
                onChange={(e) => setPaperFilter(e.target.value)}
                aria-label="Lọc theo hiện trạng giấy phép"
                className={`h-8 px-1.5 text-xs rounded-lg border focus:outline-none focus:border-[#14539E] font-semibold cursor-pointer shrink-0 w-[88px] ${
                  paperFilter === 'Chưa có'
                    ? 'border-red-300 bg-red-50/60 text-red-700'
                    : paperFilter === 'Đã có'
                      ? 'border-emerald-300 bg-emerald-50/60 text-emerald-700'
                      : 'border-slate-200 bg-slate-50/60 text-slate-700'
                }`}
              >
                <option value="ALL">Giấy phép</option>
                <option value="Chưa có">Chưa có giấy phép</option>
                <option value="Đã có">Đã có giấy phép</option>
              </select>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  data-testid="leave-reset-filters-btn"
                  title="Xóa lọc"
                  aria-label="Xóa lọc"
                  className="h-8 px-2 inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Xóa lọc</span>
                </button>
              )}
            </>
          }
          rightActions={
            <>
              <button
                type="button"
                onClick={onOpenBulkRecord}
                title="Tạo đơn nghỉ hàng loạt"
                aria-label="Tạo đơn nghỉ hàng loạt"
                data-testid="leave-bulk-add-btn"
                className={ICON_ACTION_BTN_CLASS}
              >
                <ListPlus className="w-4 h-4 text-[#14539E]" />
              </button>

              {onBulkImportRecords && (
                <button
                  type="button"
                  onClick={() => setIsExcelImportOpen(true)}
                  title="Nhập danh sách đơn nghỉ từ file Excel (.xlsx)"
                  aria-label="Nhập đơn nghỉ từ Excel"
                  data-testid="leave-import-excel-btn"
                  className="h-8 px-2.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Nhập Excel</span>
                </button>
              )}

              <div className="relative shrink-0" ref={exportDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsExportDropdownOpen((prev) => !prev)}
                  title="Xuất Excel / PDF"
                  aria-label="Xuất Excel / PDF"
                  data-testid="leave-export-dropdown-btn"
                  className={ICON_ACTION_BTN_CLASS}
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                </button>

                {isExportDropdownOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs font-medium text-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setIsExportDropdownOpen(false);
                        onExportExcel(filteredRecords);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Xuất Excel</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsExportDropdownOpen(false);
                        setIsPdfModalOpen(true);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>Xuất PDF</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenAddRecord}
                title="Tạo đơn nghỉ mới"
                data-testid="leave-add-btn"
                className={PRIMARY_ADD_BTN_CLASS}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm</span>
              </button>
            </>
          }
          footerProps={{
            dataTestId: 'leave-logs-table-footer',
            totalItems: filteredRecords.length,
            currentPage: paginationMeta.currentPage,
            pageSize,
            onPageChange: setPage,
            onPageSizeChange: (size) => {
              setPageSize(size);
              setPage(1);
            },
            itemLabel: 'bản ghi',
            summaryItems: (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="px-2 py-0.5 rounded bg-teal-50 text-[#0F766E] border border-teal-200 font-mono whitespace-nowrap">
                  Tổng bản ghi: {formatNumberVN(filteredRecords.length)}
                </span>
                <span className="px-2 py-0.5 rounded bg-teal-50/70 text-[#0D9488] border border-teal-200/60 font-mono whitespace-nowrap">
                  Phép năm: {sumAnnual} ngày
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-mono whitespace-nowrap">
                  Không lương: {sumUnpaid} ngày
                </span>
                <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-mono whitespace-nowrap">
                  Chế độ: {sumRegime} ngày
                </span>
                <span className="px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-200 font-mono whitespace-nowrap">
                  Đi muộn: {lateCount} lượt ({sumLateHours} giờ)
                </span>
              </div>
            ),
          }}
        >
          <table className="w-full table-auto text-left border-collapse">
          <thead className="sticky top-0 z-20 bg-slate-50 text-slate-600 text-[11px] font-semibold tracking-tight uppercase border-b border-slate-200">
            <tr>
              <th className="py-2.5 px-1.5 w-9 text-center bg-slate-50 whitespace-nowrap">
                STT
              </th>
              <th
                onClick={() => handleSortClick('employeeCode')}
                className="py-2.5 px-1.5 bg-slate-50 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
              >
                <div className="inline-flex items-center gap-1">
                  <span>MÃ NV</span>
                  {renderSortIcon('employeeCode')}
                </div>
              </th>
              <th
                onClick={() => handleSortClick('fullName')}
                className="py-2.5 px-2 bg-slate-50 hover:bg-slate-100 whitespace-nowrap cursor-pointer select-none"
              >
                <div className="inline-flex items-center gap-1">
                  <span>HỌ TÊN</span>
                  {renderSortIcon('fullName')}
                </div>
              </th>
              <th
                onClick={() => handleSortClick('department')}
                className="py-2.5 px-1.5 bg-slate-50 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
              >
                <div className="inline-flex items-center gap-1">
                  <span>NHÓM</span>
                  {renderSortIcon('department')}
                </div>
              </th>
              <th
                onClick={() => handleSortClick('type')}
                className="py-2.5 px-1.5 bg-slate-50 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
              >
                <div className="inline-flex items-center gap-1">
                  <span>LOẠI HÌNH</span>
                  {renderSortIcon('type')}
                </div>
              </th>
              <th
                onClick={() => handleSortClick('startDate')}
                className="py-2.5 px-1.5 bg-slate-50 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
              >
                <div className="inline-flex items-center gap-1">
                  <span>THỜI GIAN</span>
                  {renderSortIcon('startDate')}
                </div>
              </th>
              <th
                onClick={() => handleSortClick('amount')}
                className="py-2.5 px-1.5 text-right bg-slate-50 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
              >
                <div className="inline-flex items-center justify-end gap-1 w-full">
                  <span>SỐ LƯỢNG</span>
                  {renderSortIcon('amount')}
                </div>
              </th>
              <th className="py-2.5 px-1.5 min-w-[85px] max-w-[130px] bg-slate-50 whitespace-nowrap">
                LÝ DO / GHI CHÚ
              </th>
              <th
                onClick={() => handleSortClick('paperStatus')}
                className="py-2.5 px-1.5 text-center bg-slate-50 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
              >
                <div className="inline-flex items-center justify-center gap-1">
                  <span>GIẤY PHÉP</span>
                  {renderSortIcon('paperStatus')}
                </div>
              </th>
              <th className="py-2.5 px-1.5 text-center bg-slate-50 whitespace-nowrap">
                ĐÍNH KÈM
              </th>
              <th className="py-2.5 px-1.5 w-16 text-center bg-slate-50 whitespace-nowrap">
                THAO TÁC
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 text-xs">
            {paginatedRecords.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-12 text-center text-slate-500">
                  Chưa có bản ghi nghỉ phép hoặc đi muộn nào phù hợp với bộ lọc.
                </td>
              </tr>
            ) : (
              paginatedRecords.map((rec, idx) => {
                const emp = empMap.get(rec.employeeId);
                const meta = LEAVE_TYPE_META[rec.type as LeaveRecordType];
                const resolvedSym = getSymbolForRecord(rec);
                const colorToken = getSymbolColorToken(resolvedSym.color);
                const paperStat =
                  rec.paperStatus || (rec.attachmentUrl ? 'Đã có' : 'Chưa có');
                const isUploadingThisRow = uploadingRecordId === rec.id;

                return (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50/90 transition-colors group"
                  >
                    <td className="py-2 px-1.5 text-center font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {paginationMeta.startIndex + idx + 1}
                    </td>
                    <td className="py-2 px-1.5 font-mono tabular-nums font-bold text-[#0D9488] whitespace-nowrap">
                      {emp?.employeeCode || 'N/A'}
                    </td>
                    <td className="py-2 px-2 font-bold text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {emp && (
                          <img
                            src={emp.avatarUrl}
                            alt={emp.fullName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover shrink-0 border border-slate-200"
                          />
                        )}
                        <span>{emp?.fullName || 'Nhân sự đã xóa'}</span>
                      </div>
                    </td>
                    <td className="py-2 px-1.5 text-slate-700 font-medium whitespace-nowrap">
                      {emp?.department || '-'}
                    </td>
                    <td className="py-2 px-1.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold leading-none ${getSymbolBadgeClasses(
                            resolvedSym,
                            true
                          )}`}
                        >
                          {resolvedSym.code}
                        </span>
                        <span className={`text-[11px] font-bold ${colorToken.textClass}`}>
                          {resolvedSym.name}
                        </span>
                      </div>
                      {rec.regimeSubtype && (
                        <span className="ml-1 text-[10px] text-slate-500">
                          ({rec.regimeSubtype})
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-1.5 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {rec.startDate === rec.endDate
                        ? formatDateVN(rec.startDate)
                        : `${formatDateVN(rec.startDate)} → ${formatDateVN(
                            rec.endDate
                          )}`}
                    </td>
                    <td className="py-2 px-1.5 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                      <span className={colorToken.textClass}>
                        {rec.amount} {meta.unit}
                      </span>
                    </td>
                    <td
                      className="py-2 px-1.5 text-slate-600 max-w-[130px] min-w-[85px]"
                      title={rec.reason}
                    >
                      <div className="truncate">{rec.reason}</div>
                    </td>

                    {/* 3A. CỘT GIẤY PHÉP: Bấm trực tiếp 1 chạm để đảo trạng thái Chưa có / Đã có */}
                    <td className="py-2 px-1.5 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleTogglePaperStatus(rec)}
                        title="Bấm để chuyển nhanh trạng thái Giấy phép (Chưa có / Đã có)"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                          paperStat === 'Đã có'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100'
                        }`}
                      >
                        {paperStat === 'Đã có' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>✓ Đã có</span>
                          </>
                        ) : (
                          <>
                            <AlertCircle className="w-3 h-3 text-red-500" />
                            <span>! Chưa có</span>
                          </>
                        )}
                      </button>
                    </td>

                    {/* 3B. CỘT ĐÍNH KÈM: Nếu chưa có ảnh hiện nút 📷 + Tải ảnh; nếu đã có hiện Thumbnail + Xem ảnh */}
                    <td className="py-2 px-1.5 text-center whitespace-nowrap">
                      {rec.attachmentUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            onInspectAttachment(
                              rec.attachmentUrl!,
                              rec.attachmentTitle ||
                                `Ảnh giấy phép - ${emp?.fullName} (${formatDateVN(
                                  rec.startDate
                                )})`
                            )
                          }
                          aria-label={`Phóng to ảnh giấy phép của ${emp?.fullName}`}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-teal-200 bg-teal-50/70 hover:bg-teal-100/80 text-[#0F766E] transition-colors cursor-pointer"
                        >
                          <img
                            src={rec.attachmentUrl}
                            alt="Thumbnail giấy phép"
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 object-cover rounded-xs border border-slate-300 bg-white shrink-0"
                          />
                          <span className="text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            Xem ảnh
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isUploadingThisRow}
                          onClick={() => handleTriggerRowPhotoUpload(rec)}
                          title="Chụp hoặc tải ảnh giấy phép lên ngay"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-dashed border-slate-300 hover:border-[#0D9488] bg-slate-50 hover:bg-teal-50/60 text-slate-600 hover:text-[#0F766E] text-[11px] font-semibold transition-colors cursor-pointer"
                        >
                          {isUploadingThisRow ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin text-[#0D9488]" />
                              <span>Đang tải...</span>
                            </>
                          ) : (
                            <>
                              <Camera className="w-3 h-3 text-[#0D9488]" />
                              <span>+ Tải ảnh</span>
                            </>
                          )}
                        </button>
                      )}
                    </td>

                    <td className="py-2 px-1.5 text-center whitespace-nowrap">
                      {isAdmin ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenEditRecord(rec)}
                            aria-label={`Sửa bản ghi của ${emp?.fullName}`}
                            title="Chỉnh sửa"
                            className="p-1.5 rounded-md text-slate-600 hover:text-[#0D9488] hover:bg-teal-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec)}
                            aria-label={`Xóa bản ghi của ${emp?.fullName}`}
                            title="Xóa bản ghi"
                            className="p-1.5 rounded-md text-[#EF4444] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Đã lưu</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
            </tbody>
          </table>
        </DataTableCardShell>
      )}

      {/* =====================================================================
          PDF EXPORT PREVIEW MODAL (A4 Portrait - Exactly 5 Columns)
      ===================================================================== */}
      {isPdfModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-pdf-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <style>
            {`@media print {
               @page { size: A4 portrait; margin: 20mm 15mm 20mm 20mm; }
               body { font-family: "Times New Roman", Times, serif !important; }
               .no-print { display: none !important; }
            }`}
          </style>

          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl overflow-hidden my-auto">
            {/* Modal Action Bar */}
            <div className="no-print bg-[#0F232E] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 id="leave-pdf-modal-title" className="text-sm font-bold">
                  Xem trước Bản in PDF — BẢNG THỐNG KÊ NGHỈ PHÉP &amp; ĐI MUỘN
                </h3>
                <p className="text-xs text-slate-300">
                  Khổ dọc A4 (5 cột chuẩn: STT, NGÀY/THÁNG, HỌ VÀ TÊN, LOẠI GIẤY PHÉP, KÝ/NHẬN)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTriggerPrint}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>In ngay / Lưu PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadPrintableHtml}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải bản in A4</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPdfModalOpen(false)}
                  aria-label="Đóng xem trước bản in"
                  className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Sheet (A4 Portrait - 5 columns) */}
            <div
              id="leave-pdf-printable-sheet"
              className="max-h-[78vh] overflow-y-auto bg-white text-black p-8"
              style={{ fontFamily: '"Times New Roman", Times, serif' }}
            >
              <div className="text-center mb-6">
                <h2 className="text-[14pt] font-bold text-black uppercase tracking-wide">
                  BẢNG THỐNG KÊ NGHỈ PHÉP &amp; ĐI MUỘN
                </h2>
              </div>

              <table
                className="w-full border-collapse border border-black text-[12pt] text-black"
                style={{ fontFamily: '"Times New Roman", Times, serif' }}
              >
                <thead>
                  <tr className="font-bold bg-slate-50">
                    <th style={{ width: '8%' }} className="py-2.5 px-2 border border-black text-center">
                      STT
                    </th>
                    <th style={{ width: '22%' }} className="py-2.5 px-2 border border-black text-center">
                      NGÀY/THÁNG
                    </th>
                    <th style={{ width: '32%' }} className="py-2.5 px-3 border border-black text-left">
                      HỌ VÀ TÊN
                    </th>
                    <th style={{ width: '23%' }} className="py-2.5 px-2 border border-black text-center">
                      LOẠI GIẤY PHÉP
                    </th>
                    <th style={{ width: '15%' }} className="py-2.5 px-2 border border-black text-center">
                      KÝ/NHẬN
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 border border-black text-center italic text-slate-500">
                        Không có bản ghi nào phù hợp với bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec, idx) => {
                      const emp = empMap.get(rec.employeeId);
                      const meta = LEAVE_TYPE_META[rec.type as LeaveRecordType];
                      const dateStr =
                        rec.startDate === rec.endDate
                          ? formatDateVN(rec.startDate)
                          : `${formatDateVN(rec.startDate)} - ${formatDateVN(rec.endDate)}`;
                      const resolvedSym = getSymbolForRecord(rec);
                      const leaveTypeName =
                        rec.type === 'late_early'
                          ? `${resolvedSym.name} (${rec.amount} giờ)`
                          : `${resolvedSym.name} (${rec.amount} ${meta.unit})`;

                      return (
                        <tr key={rec.id}>
                          <td style={{ padding: '10px 6px' }} className="border border-black text-center font-mono">
                            {idx + 1}
                          </td>
                          <td style={{ padding: '10px 6px' }} className="border border-black text-center font-mono">
                            {dateStr}
                          </td>
                          <td style={{ padding: '10px 10px' }} className="border border-black text-left font-semibold">
                            {emp?.fullName || 'Nhân sự đã xóa'}
                            {emp?.employeeCode && <span className="font-normal text-slate-600 text-[11pt]"> ({emp.employeeCode})</span>}
                          </td>
                          <td style={{ padding: '10px 8px' }} className="border border-black text-center">
                            {leaveTypeName}
                          </td>
                          <td style={{ padding: '10px 8px' }} className="border border-black text-center">
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {onBulkImportRecords && (
        <LeaveExcelImportModal
          isOpen={isExcelImportOpen}
          employees={employees}
          existingRecords={records}
          onClose={() => setIsExcelImportOpen(false)}
          onImportRecords={onBulkImportRecords}
        />
      )}
    </div>
  );
};
