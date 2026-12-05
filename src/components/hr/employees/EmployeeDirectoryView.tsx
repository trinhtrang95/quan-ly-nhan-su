import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  FileText,
  ClipboardCheck,
  FileSpreadsheet,
  Download,
  Upload,
  Plus,
  Search,
  Pencil,
  RotateCcw,
  AlertTriangle,
  X,
  Eye,
  Table,
  Network,
  Users,
} from 'lucide-react';
import {
  CompanyUnit,
  DepartmentGroup,
  Employee,
  LeaveRecord,
} from '../../../types/hr';
import {
  EmployeeSortField,
  filterEmployees,
  formatDateVN,
  getActiveEmployeesOnDate,
  getDepartmentPriorityRank,
  SortDirection,
  sortEmployees,
} from '../../../utils/hrCalculations';
import type { EmployeeActivityHistoryResult } from '../../../services/hrService';
import {
  ALL_EMPLOYEE_COLUMNS,
  calculateSeniorityLabel,
  EmployeeColumnDef,
  EmployeeColumnId,
  evaluateDossierCompleteness,
  getEmployeeColumnTextValue,
  loadVisibleEmployeeColumns,
  saveVisibleEmployeeColumns,
} from '../../../utils/employeeColumns';
import {
  EmployeeProfileDrawer,
  renderStatusBadge,
} from './EmployeeProfileDrawer';
import { EmployeeColumnVisibilityModal } from './EmployeeColumnVisibilityModal';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
  PRIMARY_ADD_BTN_CLASS,
} from '../../common/DataTableCardShell';
import { StandardPageToolbar } from '../../common/StandardPageToolbar';
import { OrgChartView } from '../orgChart/OrgChartView';
import { EmployeesViewMode } from '../../../utils/routeManager';
import { paginateItems } from '../../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../../hooks/useConfiguredPageSize';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';

interface EmployeeDirectoryViewProps {
  activeCompany: CompanyUnit;
  employees: Employee[];
  records?: LeaveRecord[];
  groups: DepartmentGroup[];
  isAdmin?: boolean;
  currentUsername?: string;
  selectedIds: string[];
  viewMode?: EmployeesViewMode;
  onViewModeChange?: (mode: EmployeesViewMode) => void;
  importErrorMsg?: string | null;
  onClearImportError?: () => void;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: (ids: string[]) => void;
  onDeleteSelected: () => void;
  onDeleteSingle: (emp: Employee) => void;
  onOpenAddEmployee: () => void;
  onOpenAddEmployeeForGroup?: (departmentName: string) => void;
  onOpenEditEmployee: (emp: Employee) => void;
  onUpdateGroupHeadcount?: (
    group: DepartmentGroup,
    nextHeadcount: number
  ) => Promise<void> | void;
  onAddGroup?: (group: Omit<DepartmentGroup, 'id'>) => Promise<void> | void;
  onExportPDF: (
    filteredEmployees: Employee[],
    visibleColumns?: EmployeeColumnId[]
  ) => void;
  onExportPDFSignList: (filteredEmployees: Employee[]) => void;
  onExportExcel: (
    filteredEmployees: Employee[],
    visibleColumns?: EmployeeColumnId[]
  ) => void;
  onDownloadTemplate: () => void;
  onImportExcelFile: (file: File) => void;
  onCheckEmployeeActivity?: (emp: Employee) => Promise<EmployeeActivityHistoryResult>;
  onQuickMarkResigned?: (emp: Employee) => Promise<void> | void;
  onInspectAttachment?: (url: string, title: string) => void;
}

export const EmployeeDirectoryView: React.FC<EmployeeDirectoryViewProps> = ({
  activeCompany,
  employees,
  records = [],
  groups,
  isAdmin = true,
  currentUsername,
  viewMode: controlledViewMode,
  onViewModeChange,
  importErrorMsg,
  onClearImportError,
  onDeleteSingle,
  onOpenAddEmployee,
  onOpenAddEmployeeForGroup,
  onOpenEditEmployee,
  onUpdateGroupHeadcount,
  onAddGroup,
  onExportPDF,
  onExportPDFSignList,
  onExportExcel,
  onDownloadTemplate,
  onImportExcelFile,
  onCheckEmployeeActivity,
  onQuickMarkResigned,
  onInspectAttachment,
}) => {
  const [internalViewMode, setInternalViewMode] =
    useState<EmployeesViewMode>('list');
  const viewMode = controlledViewMode ?? internalViewMode;
  const handleChangeViewMode = (nextMode: EmployeesViewMode) => {
    setInternalViewMode(nextMode);
    onViewModeChange?.(nextMode);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [genderStatusFilter, setGenderStatusFilter] = useState('ACTIVE');
  const [sortField, setSortField] = useState<EmployeeSortField>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);
  const [drawerEmployeeId, setDrawerEmployeeId] = useState<string | null>(null);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<EmployeeColumnId[]>(() =>
    loadVisibleEmployeeColumns(currentUsername)
  );
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();

  const exportDropdownRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reload visible columns when currentUsername changes
  useEffect(() => {
    setVisibleColumns(loadVisibleEmployeeColumns(currentUsername));
  }, [currentUsername]);

  const handleApplyVisibleColumns = (nextCols: EmployeeColumnId[]) => {
    setVisibleColumns(nextCols);
    saveVisibleEmployeeColumns(nextCols, currentUsername);
  };

  // Resolve full column definitions in canonical order
  const visibleColumnDefs = useMemo<EmployeeColumnDef[]>(() => {
    const colMap = new Map<EmployeeColumnId, EmployeeColumnDef>(
      ALL_EMPLOYEE_COLUMNS.map((c) => [c.id, c])
    );
    return visibleColumns
      .map((id) => colMap.get(id))
      .filter((c): c is EmployeeColumnDef => Boolean(c));
  }, [visibleColumns]);

  // Check if any selected dynamic column is naturally expandable for Auto-fill layout
  const hasExpandableDynamicColumn = useMemo(
    () => visibleColumnDefs.some((c) => c.isExpandable),
    [visibleColumnDefs]
  );

  // Close export dropdown when clicking outside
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

  // Sort groups by priority: Quản lý chung > JIG/AUTO 2 > ME > AUTO 1 > PE > ST > DOCUMENT > IOT > other groups
  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      const rA = getDepartmentPriorityRank(a.name);
      const rB = getDepartmentPriorityRank(b.name);
      if (rA !== rB) return rA - rB;
      return (a.name || '').localeCompare(b.name || '', 'vi', {
        numeric: true,
        sensitivity: 'base',
      });
    });
  }, [groups]);

  // Map of registered group names (lowercased & trimmed -> canonical name)
  const registeredGroupMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of groups) {
      if (g.name) {
        map.set(g.name.trim().toLowerCase(), g.name.trim());
      }
    }
    return map;
  }, [groups]);

  // Normalize employees while preserving priority departments and registered groups
  const normalizedEmployees = useMemo(
    () =>
      employees.map((emp) => {
        const rawDept = (emp.department || '').trim();
        if (!rawDept) return { ...emp, department: '' };
        if (groups.length === 0) return { ...emp, department: rawDept };
        const matched = registeredGroupMap.get(rawDept.toLowerCase());
        if (matched) return { ...emp, department: matched };
        if (getDepartmentPriorityRank(rawDept) < 100) {
          return { ...emp, department: rawDept };
        }
        return { ...emp, department: '' };
      }),
    [employees, groups.length, registeredGroupMap]
  );

  const filteredEmployees = useMemo(
    () =>
      filterEmployees(
        normalizedEmployees,
        searchQuery,
        departmentFilter,
        genderStatusFilter
      ),
    [normalizedEmployees, searchQuery, departmentFilter, genderStatusFilter]
  );

  const sortedEmployees = useMemo(
    () => sortEmployees(filteredEmployees, sortField, sortDirection),
    [filteredEmployees, sortField, sortDirection]
  );

  useEffect(() => {
    setPage(1);
  }, [searchQuery, departmentFilter, genderStatusFilter, sortField, sortDirection]);

  const { slice: paginatedEmployees, meta: paginationMeta } = useMemo(
    () => paginateItems(sortedEmployees, page, pageSize),
    [sortedEmployees, page, pageSize]
  );

  const activeEmployeesInViewCount = useMemo(
    () =>
      sortedEmployees.filter((e) => e.status !== 'Đã nghỉ việc').length,
    [sortedEmployees]
  );

  const activeDrawerEmployee = useMemo(
    () =>
      drawerEmployeeId
        ? normalizedEmployees.find((e) => e.id === drawerEmployeeId) || null
        : null,
    [drawerEmployeeId, normalizedEmployees]
  );

  const handleSortClick = (field: EmployeeSortField) => {
    if (!field) return;
    if (sortField !== field) {
      setSortField(field);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else {
      setSortField(null);
      setSortDirection(null);
    }
  };

  const renderSortIndicator = (field: EmployeeSortField) => {
    if (!field) return null;
    const isActive = sortField === field && sortDirection !== null;
    if (!isActive) {
      return (
        <span
          aria-hidden="true"
          className="text-[9px] text-slate-300/80 group-hover/th:text-teal-300 transition-colors ml-1"
        >
          ▲▼
        </span>
      );
    }
    return (
      <span
        aria-hidden="true"
        className="text-[10px] text-[#2DD4BF] font-bold ml-1"
      >
        {sortDirection === 'asc' ? '▲' : '▼'}
      </span>
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportExcelFile(file);
      e.target.value = '';
    }
  };

  const renderDynamicCell = (
    emp: Employee,
    col: EmployeeColumnDef,
    isLastDynamicCol: boolean
  ) => {
    const shouldExpand =
      col.isExpandable || (!hasExpandableDynamicColumn && isLastDynamicCol);
    const val = getEmployeeColumnTextValue(emp, col.id);
    const isDash = val === '-';
    const alignClass =
      col.align === 'center' || isDash
        ? 'text-center'
        : col.align === 'right'
        ? 'text-right'
        : 'text-left';

    if (col.id === 'status') {
      const showResignSubDate =
        (genderStatusFilter === 'Đã nghỉ việc' ||
          genderStatusFilter === 'ALL') &&
        emp.status === 'Đã nghỉ việc' &&
        Boolean(emp.resignDate);
      return (
        <td
          key={col.id}
          className={`py-1.5 px-3 text-center whitespace-nowrap ${
            shouldExpand ? 'w-auto' : ''
          }`}
        >
          <div className="inline-flex flex-col items-center">
            {renderStatusBadge(emp.status)}
            {showResignSubDate && emp.resignDate && (
              <span className="text-[10px] font-mono text-rose-600 mt-0.5">
                Ngày nghỉ: {formatDateVN(emp.resignDate)}
              </span>
            )}
          </div>
        </td>
      );
    }

    if (col.id === 'department') {
      return (
        <td
          key={col.id}
          className={`py-1.5 px-3 whitespace-nowrap ${col.minWidthClass || ''} ${
            isDash
              ? 'text-center text-slate-400 font-medium'
              : 'font-semibold text-slate-800'
          }`}
        >
          {val}
        </td>
      );
    }

    if (col.id === 'position' || col.id === 'jobTitle') {
      const lower = val.toLowerCase();
      const posColor = isDash
        ? 'text-center text-slate-400'
        : lower.includes('trưởng bộ phận')
        ? 'font-semibold text-[#0F766E]'
        : lower.includes('trưởng nhóm')
        ? 'font-semibold text-[#0D9488]'
        : lower.includes('phó nhóm')
        ? 'font-semibold text-teal-600'
        : 'font-medium text-slate-700';

      return (
        <td
          key={col.id}
          className={`py-1.5 px-3 whitespace-nowrap ${col.minWidthClass || ''} ${posColor}`}
        >
          {val}
        </td>
      );
    }

    if (col.id === 'joinDate') {
      const seniority = calculateSeniorityLabel(emp.joinDate);
      return (
        <td
          key={col.id}
          className="py-1.5 px-3 text-center font-mono tabular-nums text-slate-600 whitespace-nowrap"
          title={seniority ? `Thâm niên: ${seniority}` : undefined}
        >
          {val}
        </td>
      );
    }

    if (col.id === 'dossierStatus') {
      const check = evaluateDossierCompleteness(emp);
      return (
        <td key={col.id} className="py-1.5 px-3 text-center whitespace-nowrap">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
              check.isComplete
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {check.label}
          </span>
        </td>
      );
    }

    return (
      <td
        key={col.id}
        className={`py-1.5 px-3 ${alignClass} ${col.minWidthClass || ''} ${
          shouldExpand ? 'whitespace-normal break-words' : 'whitespace-nowrap'
        } ${
          isDash
            ? 'text-slate-400'
            : col.id === 'cccd' ||
              col.id === 'cccdDate' ||
              col.id === 'dob' ||
              col.id === 'phone' ||
              col.id === 'emergencyContactPhone' ||
              col.id === 'attendanceCode'
            ? 'font-mono tabular-nums text-slate-700'
            : 'text-slate-700 font-medium'
        }`}
      >
        {val}
      </td>
    );
  };

  const totalTableColumns = 4 + visibleColumnDefs.length;
  const activeWorkingEmployeesCount = useMemo(
    () => getActiveEmployeesOnDate(employees).length,
    [employees]
  );

  const viewSwitcherControl = (
    <div
      role="tablist"
      aria-label="Chế độ hiển thị nhân sự"
      data-testid="employees-view-switcher"
      className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0"
    >
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'list'}
        data-testid="employees-view-tab-list"
        onClick={() => handleChangeViewMode('list')}
        className={`h-7 px-2.5 text-xs rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          viewMode === 'list'
            ? 'bg-[#14539E] text-white font-semibold shadow-2xs'
            : 'text-slate-600 hover:text-slate-900 font-medium'
        }`}
      >
        <Table className="w-3.5 h-3.5 shrink-0" />
        <span>Danh sách</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={viewMode === 'org_chart'}
        data-testid="employees-view-tab-org-chart"
        onClick={() => handleChangeViewMode('org_chart')}
        className={`h-7 px-2.5 text-xs rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          viewMode === 'org_chart'
            ? 'bg-[#14539E] text-white font-semibold shadow-2xs'
            : 'text-slate-600 hover:text-slate-900 font-medium'
        }`}
      >
        <Network className="w-3.5 h-3.5 shrink-0" />
        <span>Sơ đồ tổ chức</span>
      </button>
    </div>
  );

  return (
    <div className="h-full min-h-0 overflow-hidden flex flex-col">
      {/* Hidden file input for Excel/CSV Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xls,.xlsx,.txt"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Tải tệp Excel nhập nhân sự"
      />

      {/* Import / Duplicate Code Error Banner */}
      {viewMode === 'list' && importErrorMsg && (
        <div
          role="alert"
          data-testid="employee-import-error-banner"
          className="mb-2.5 bg-[#FEF2F2] border border-red-300 text-[#B91C1C] px-4 py-3 rounded-xl flex items-start justify-between gap-3 text-xs font-medium shadow-xs shrink-0"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
            <div>{importErrorMsg}</div>
          </div>
          {onClearImportError && (
            <button
              type="button"
              onClick={onClearImportError}
              aria-label="Đóng thông báo lỗi"
              className="p-1 rounded-md text-red-500 hover:bg-red-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Tier 1: StandardPageToolbar with Segmented View Switcher + View-adaptive Filters & Actions */}
      <StandardPageToolbar
        dataTestId="employees-toolbar"
        leftControls={
          <>
            {viewSwitcherControl}

            {viewMode === 'list' && (
              <>
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm Họ tên, Mã NV, CCCD, SĐT..."
                    aria-label="Tìm kiếm nhân sự"
                    className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] transition-colors"
                  />
                </div>

                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  aria-label="Lọc theo Nhóm"
                  className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] text-slate-700 font-medium cursor-pointer shrink-0 max-w-[180px]"
                >
                  <option value="ALL">
                    Tất cả Nhóm ({sortedGroups.length})
                  </option>
                  {sortedGroups.map((grp) => (
                    <option key={grp.id} value={grp.name}>
                      {grp.name}
                    </option>
                  ))}
                  <option value="__EMPTY__">Chưa phân nhóm (-)</option>
                </select>

                <select
                  value={genderStatusFilter}
                  onChange={(e) => setGenderStatusFilter(e.target.value)}
                  aria-label="Lọc theo Trạng thái hoặc Giới tính"
                  className="h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] text-slate-700 font-medium cursor-pointer shrink-0 max-w-[205px]"
                >
                  <option value="ACTIVE">Đang làm việc (Mặc định)</option>
                  <option value="Đã nghỉ việc">Đã nghỉ việc</option>
                  <option value="ALL">Tất cả nhân sự</option>
                  <optgroup label="Theo Giới tính">
                    <option value="Nam">Giới tính: Nam</option>
                    <option value="Nữ">Giới tính: Nữ</option>
                  </optgroup>
                  <optgroup label="Trạng thái chi tiết">
                    <option value="Đang làm việc">Đang làm việc</option>
                    <option value="Đang thử việc">Đang thử việc</option>
                    <option value="Tạm nghỉ">Tạm nghỉ</option>
                    <option value="Nghỉ thai sản">Nghỉ thai sản</option>
                  </optgroup>
                </select>

                {(searchQuery ||
                  departmentFilter !== 'ALL' ||
                  genderStatusFilter !== 'ACTIVE') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setDepartmentFilter('ALL');
                      setGenderStatusFilter('ACTIVE');
                    }}
                    aria-label="Đặt lại bộ lọc"
                    title="Đặt lại bộ lọc"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                {sortField !== null && sortDirection !== null && (
                  <button
                    type="button"
                    data-testid="btn-reset-default-sort"
                    onClick={() => {
                      setSortField(null);
                      setSortDirection(null);
                    }}
                    className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#14539E] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                  >
                    <span>↺ Mặc định</span>
                  </button>
                )}
              </>
            )}
          </>
        }
        rightActions={
          viewMode === 'list' ? (
            <>
              {/* Icon-only: Chọn hiển thị cột */}
              <button
                type="button"
                data-testid="btn-open-column-visibility"
                onClick={() => setIsColumnModalOpen(true)}
                title={`Chọn hiển thị cột (${visibleColumnDefs.length} cột)`}
                aria-label={`Chọn hiển thị cột (${visibleColumnDefs.length} cột)`}
                className={ICON_ACTION_BTN_CLASS}
              >
                <Eye className="w-4 h-4 text-[#14539E]" />
              </button>

              {/* Icon-only Dropdown: Xuất / Nhập Excel & PDF */}
              <div className="relative" ref={exportDropdownRef}>
                <button
                  type="button"
                  data-testid="btn-export-import-dropdown"
                  onClick={() => setIsExportDropdownOpen((prev) => !prev)}
                  title="Xuất / Nhập Excel & PDF"
                  aria-label="Xuất / Nhập Excel & PDF"
                  className={ICON_ACTION_BTN_CLASS}
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                </button>

                {isExportDropdownOpen && (
                  <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-50 text-xs font-medium text-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setIsExportDropdownOpen(false);
                        onExportPDF(sortedEmployees, visibleColumns);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>Xuất PDF (Theo cột hiển thị)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsExportDropdownOpen(false);
                        onExportPDFSignList(sortedEmployees);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <ClipboardCheck className="w-4 h-4 text-[#14539E] shrink-0" />
                      <span>Xuất PDF Danh sách (Ký nhận)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsExportDropdownOpen(false);
                        onExportExcel(sortedEmployees, visibleColumns);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Xuất Excel</span>
                    </button>

                    {isAdmin && (
                      <>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setIsExportDropdownOpen(false);
                            onDownloadTemplate();
                          }}
                          className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                        >
                          <Download className="w-4 h-4 text-sky-600 shrink-0" />
                          <span>Tải file mẫu Excel</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsExportDropdownOpen(false);
                            fileInputRef.current?.click();
                          }}
                          className="w-full text-left px-3.5 py-2 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 cursor-pointer transition-colors"
                        >
                          <Upload className="w-4 h-4 text-indigo-600 shrink-0" />
                          <span>Nhập từ Excel</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  data-testid="btn-add-employee"
                  onClick={onOpenAddEmployee}
                  title="Thêm nhân sự mới"
                  className={PRIMARY_ADD_BTN_CLASS}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm</span>
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3 shrink-0">
              <div
                data-testid="org-chart-stats"
                className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 tabular-nums whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-[#14539E] shrink-0" />
                <span>
                  <strong className="font-bold text-slate-900">
                    {formatNumberVN(activeWorkingEmployeesCount)}
                  </strong>{' '}
                  nhân sự đang làm việc
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  •
                </span>
                <span>
                  <strong className="font-bold text-slate-900">
                    {formatNumberVN(groups.length)}
                  </strong>{' '}
                  nhóm
                </span>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  data-testid="btn-add-employee"
                  onClick={onOpenAddEmployee}
                  title="Thêm nhân sự mới"
                  className={PRIMARY_ADD_BTN_CLASS}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm</span>
                </button>
              )}
            </div>
          )
        }
      />

      {viewMode === 'org_chart' ? (
        <div
          data-testid="employees-org-chart-container"
          className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden flex flex-col"
        >
          <OrgChartView
            activeCompany={activeCompany}
            groups={groups}
            employees={employees}
            records={records}
            isAdmin={isAdmin}
            hideStatsBadge
            onUpdateGroupHeadcount={
              onUpdateGroupHeadcount || (async () => undefined)
            }
            onAddGroup={onAddGroup || (async () => undefined)}
            onOpenAddEmployeeForGroup={
              onOpenAddEmployeeForGroup || (() => onOpenAddEmployee())
            }
            onOpenEditEmployee={onOpenEditEmployee}
            onDeleteEmployee={isAdmin ? onDeleteSingle : undefined}
            onCheckEmployeeActivity={onCheckEmployeeActivity}
            onQuickMarkResigned={onQuickMarkResigned}
            onInspectAttachment={onInspectAttachment}
          />
        </div>
      ) : (
        <DataTableCardShell
          bodyClassName="flex-1 min-h-0 overflow-y-auto overflow-x-auto relative"
          footerProps={{
            dataTestId: 'employees-table-footer',
            totalItems: sortedEmployees.length,
            currentPage: paginationMeta.currentPage,
            pageSize,
            onPageChange: setPage,
            onPageSizeChange: (size) => {
              setPageSize(size);
              setPage(1);
            },
            itemLabel: 'nhân sự',
            summaryItems: (
              <div className="flex flex-wrap items-center gap-3 w-full justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono tabular-nums text-slate-700">
                    Tổng số nhân sự:{' '}
                    <strong className="text-[#14539E]">
                      {formatNumberVN(sortedEmployees.length)}
                    </strong>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    Đang làm việc / Thử việc:{' '}
                    <strong>{formatNumberVN(activeEmployeesInViewCount)}</strong>
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-normal">
                  Đang hiển thị {visibleColumnDefs.length} cột thông tin
                </span>
              </div>
            ),
          }}
        >
          <table
            data-testid="employees-table"
            className="w-full table-auto text-left border-collapse"
          >
            <thead>
              <tr className="sticky top-0 z-30 bg-slate-50 text-slate-600 text-[11px] font-semibold tracking-wider uppercase select-none border-b border-slate-200">
                {/* 1. STT (Cố định) */}
                <th className="sticky top-0 z-30 bg-slate-50 py-2.5 px-2.5 w-12 text-center whitespace-nowrap">
                  STT
                </th>
                {/* 2. Mã nhân viên (Cố định - Sortable) */}
                <th
                  data-testid="th-sort-code"
                  onClick={() => handleSortClick('employeeCode')}
                  className="sticky top-0 z-30 bg-slate-50 py-2.5 px-3 w-28 cursor-pointer hover:bg-slate-100 transition-colors group/th whitespace-nowrap"
                >
                  <div className="inline-flex items-center">
                    <span>Mã nhân viên</span>
                    {renderSortIndicator('employeeCode')}
                  </div>
                </th>
                {/* 3. Họ tên (Cố định - Sortable, tự giãn rộng khi không có cột động) */}
                <th
                  data-testid="th-sort-name"
                  onClick={() => handleSortClick('fullName')}
                  className={`sticky top-0 z-30 bg-slate-50 py-2.5 px-3 cursor-pointer hover:bg-slate-100 transition-colors group/th whitespace-nowrap ${
                    visibleColumnDefs.length === 0
                      ? 'w-full min-w-[200px]'
                      : 'min-w-[170px]'
                  }`}
                >
                  <div className="inline-flex items-center">
                    <span>Họ tên</span>
                    {renderSortIndicator('fullName')}
                  </div>
                </th>

                {/* Các cột động được chọn trong Modal "Chọn hiển thị" (Auto-fill) */}
                {visibleColumnDefs.map((col, colIdx) => {
                  const isLastDynamicCol =
                    colIdx === visibleColumnDefs.length - 1;
                  const shouldExpand =
                    col.isExpandable ||
                    (!hasExpandableDynamicColumn && isLastDynamicCol);
                  const isSortable = Boolean(col.sortField);
                  const alignClass =
                    col.align === 'center'
                      ? 'text-center'
                      : col.align === 'right'
                      ? 'text-right'
                      : 'text-left';

                  const testId =
                    col.id === 'department'
                      ? 'th-sort-department'
                      : col.id === 'position'
                      ? 'th-sort-position'
                      : col.id === 'address'
                      ? 'th-sort-address'
                      : col.id === 'joinDate'
                      ? 'th-sort-join-date'
                      : col.id === 'status'
                      ? 'th-sort-status'
                      : `th-col-${col.id}`;

                  return (
                    <th
                      key={col.id}
                      data-testid={testId}
                      onClick={() =>
                        col.sortField && handleSortClick(col.sortField)
                      }
                      className={`sticky top-0 z-30 bg-slate-50 py-2.5 px-3 ${alignClass} ${
                        col.minWidthClass || ''
                      } ${shouldExpand ? 'w-auto' : 'w-px'} ${
                        isSortable
                          ? 'cursor-pointer hover:bg-slate-100 transition-colors group/th'
                          : ''
                      } whitespace-nowrap`}
                    >
                      <div
                        className={`inline-flex items-center ${
                          col.align === 'center' ? 'justify-center' : ''
                        }`}
                      >
                        <span>{col.tableHeaderLabel}</span>
                        {col.sortField && renderSortIndicator(col.sortField)}
                      </div>
                    </th>
                  );
                })}

                {/* Cột cuối cố định: Thao tác */}
                <th className="sticky top-0 z-30 bg-slate-50 py-2.5 px-3 w-24 text-center whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 text-xs">
              {paginatedEmployees.length === 0 ? (
                <tr>
                  <td
                    colSpan={totalTableColumns}
                    className="py-12 text-center text-slate-500"
                  >
                    Không tìm thấy nhân sự nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                paginatedEmployees.map((emp, idx) => {
                  const isDrawerOpen = drawerEmployeeId === emp.id;

                  return (
                    <tr
                      key={emp.id}
                      className={`transition-colors group ${
                        isDrawerOpen
                          ? 'bg-teal-50/90'
                          : 'hover:bg-slate-50/90'
                      }`}
                    >
                      {/* 1. STT */}
                      <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {paginationMeta.startIndex + idx + 1}
                      </td>
                      {/* 2. Mã nhân viên */}
                      <td className="py-1.5 px-3 font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                        {emp.employeeCode || '-'}
                      </td>
                      {/* 3. Họ tên (Vị trí duy nhất click mở Chi tiết nhân sự: text-teal-600 cursor-pointer hover:underline) */}
                      <td className="py-1.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          data-testid={`btn-open-emp-detail-${emp.employeeCode}`}
                          onClick={() => setDrawerEmployeeId(emp.id)}
                          className="inline-flex items-center gap-2 text-left group/name cursor-pointer"
                        >
                          {emp.avatarUrl && (
                            <img
                              src={emp.avatarUrl}
                              alt={emp.fullName}
                              referrerPolicy="no-referrer"
                              className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0 text-xs"
                            />
                          )}
                          <span className="font-bold text-teal-600 group-hover/name:text-teal-700 hover:underline group-hover/name:underline transition-colors cursor-pointer">
                            {emp.fullName || '-'}
                          </span>
                        </button>
                      </td>

                      {/* Các cột động theo cấu hình "Chọn hiển thị" */}
                      {visibleColumnDefs.map((col, colIdx) =>
                        renderDynamicCell(
                          emp,
                          col,
                          colIdx === visibleColumnDefs.length - 1
                        )
                      )}

                      {/* Cột cố định cuối: Thao tác (Đã gỡ bỏ nút Xóa nhanh, chỉ giữ nút Sửa) */}
                      <td
                        className="py-1.5 px-3 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isAdmin ? (
                          <div className="inline-flex items-center justify-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenEditEmployee(emp);
                              }}
                              aria-label={`Sửa nhân sự ${emp.fullName}`}
                              title="Sửa thông tin"
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#0D9488] hover:bg-teal-50 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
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

      {/* Modal "Chọn hiển thị" */}
      <EmployeeColumnVisibilityModal
        isOpen={isColumnModalOpen}
        visibleColumns={visibleColumns}
        onClose={() => setIsColumnModalOpen(false)}
        onApply={handleApplyVisibleColumns}
      />

      {/* Ngăn kéo Hồ sơ Chi tiết (Slide-over Profile Drawer) */}
      <EmployeeProfileDrawer
        employee={activeDrawerEmployee}
        records={records}
        isAdmin={isAdmin}
        onClose={() => setDrawerEmployeeId(null)}
        onEditEmployee={onOpenEditEmployee}
        onDeleteEmployee={onDeleteSingle}
        onCheckEmployeeActivity={onCheckEmployeeActivity}
        onQuickMarkResigned={onQuickMarkResigned}
        onInspectAttachment={onInspectAttachment}
      />
    </div>
  );
};
