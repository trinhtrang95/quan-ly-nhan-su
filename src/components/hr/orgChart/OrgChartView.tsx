import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Pencil,
  Plus,
  Users,
  X,
} from 'lucide-react';
import {
  CompanyUnit,
  DepartmentGroup,
  Employee,
  LeaveRecord,
} from '../../../types/hr';
import {
  buildDepartmentCodeFromName,
  buildTier2OrgChartColumns,
  computeHeadcountStatus,
  isEmployeeNewHire,
  isEmployeeProbation,
  isPrimaryLeaderPosition,
  partitionOrgChartGroups,
  resolveGroupTargetHeadcount,
} from '../../../utils/orgChartLogic';
import { EmployeeProfileDrawer } from '../employees/EmployeeProfileDrawer';
import type { EmployeeActivityHistoryResult } from '../../../services/hrService';
import { getActiveEmployeesOnDate } from '../../../utils/hrCalculations';

const GROUP_COLOR_OPTIONS = [
  '#0D9488',
  '#0284C7',
  '#7C3AED',
  '#D97706',
  '#E11D48',
  '#16A34A',
];

interface OrgChartViewProps {
  activeCompany: CompanyUnit;
  groups: DepartmentGroup[];
  employees: Employee[];
  records: LeaveRecord[];
  isAdmin: boolean;
  onUpdateGroupHeadcount: (group: DepartmentGroup, nextHeadcount: number) => Promise<void> | void;
  onAddGroup: (group: Omit<DepartmentGroup, 'id'>) => Promise<void> | void;
  onOpenAddEmployeeForGroup: (departmentName: string) => void;
  onOpenEditEmployee: (emp: Employee) => void;
  onDeleteEmployee?: (emp: Employee) => void;
  onCheckEmployeeActivity?: (emp: Employee) => Promise<EmployeeActivityHistoryResult>;
  onQuickMarkResigned?: (emp: Employee) => Promise<void> | void;
  onInspectAttachment?: (url: string, title: string) => void;
  hideStatsBadge?: boolean;
}

export const OrgChartView: React.FC<OrgChartViewProps> = ({
  activeCompany,
  groups,
  employees,
  records,
  isAdmin,
  onUpdateGroupHeadcount,
  onAddGroup,
  onOpenAddEmployeeForGroup,
  onOpenEditEmployee,
  onDeleteEmployee,
  onCheckEmployeeActivity,
  onQuickMarkResigned,
  onInspectAttachment,
  hideStatsBadge = false,
}) => {
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [editingHeadcountGroupId, setEditingHeadcountGroupId] = useState<string | null>(null);
  const [headcountDraft, setHeadcountDraft] = useState<string>('1');
  const [savingHeadcountId, setSavingHeadcountId] = useState<string | null>(null);

  const [isAddGroupModalOpen, setIsAddGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupCode, setNewGroupCode] = useState('');
  const [hasEditedCodeManually, setHasEditedCodeManually] = useState(false);
  const [newGroupHeadcount, setNewGroupHeadcount] = useState<string>('1');
  const [newGroupColor, setNewGroupColor] = useState<string>(GROUP_COLOR_OPTIONS[0]);
  const [addGroupError, setAddGroupError] = useState('');
  const [isSavingNewGroup, setIsSavingNewGroup] = useState(false);

  const nowRef = useMemo(() => new Date(), []);

  const {
    topGroup,
    tier2Groups,
    employeesByGroupId,
    unassignedEmployees,
  } = useMemo(
    () => partitionOrgChartGroups(groups, employees),
    [groups, employees]
  );

  const tier2Columns = useMemo(
    () => buildTier2OrgChartColumns(tier2Groups),
    [tier2Groups]
  );

  const drawerEmployee = useMemo(
    () =>
      selectedEmployeeId
        ? employees.find((e) => e.id === selectedEmployeeId) || null
        : null,
    [employees, selectedEmployeeId]
  );

  useEffect(() => {
    if (!isAddGroupModalOpen) return;
    setNewGroupName('');
    setNewGroupCode('');
    setHasEditedCodeManually(false);
    setNewGroupHeadcount('1');
    setNewGroupColor(GROUP_COLOR_OPTIONS[groups.length % GROUP_COLOR_OPTIONS.length]);
    setAddGroupError('');
  }, [isAddGroupModalOpen, groups.length]);

  const startInlineHeadcountEdit = (group: DepartmentGroup, currentTarget: number) => {
    if (!isAdmin) return;
    setEditingHeadcountGroupId(group.id);
    setHeadcountDraft(String(currentTarget));
  };

  const cancelInlineHeadcountEdit = () => {
    setEditingHeadcountGroupId(null);
    setHeadcountDraft('1');
  };

  const commitInlineHeadcountEdit = async (group: DepartmentGroup) => {
    const parsed = Number(headcountDraft);
    const sanitized =
      Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
    setSavingHeadcountId(group.id);
    try {
      await onUpdateGroupHeadcount(group, sanitized);
      setEditingHeadcountGroupId(null);
    } finally {
      setSavingHeadcountId(null);
    }
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newGroupName.trim();
    if (!cleanName) {
      setAddGroupError('Vui lòng nhập tên phòng ban / nhóm.');
      return;
    }

    const duplicated = groups.some(
      (g) => g.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicated) {
      setAddGroupError(`Nhóm "${cleanName}" đã tồn tại trong đơn vị.`);
      return;
    }

    const parsedHc = Number(newGroupHeadcount);
    const safeHeadcount =
      Number.isFinite(parsedHc) && parsedHc >= 0 ? Math.round(parsedHc) : 1;
    const finalCode =
      newGroupCode.trim().toUpperCase() || buildDepartmentCodeFromName(cleanName);

    setIsSavingNewGroup(true);
    try {
      await onAddGroup({
        companyId: activeCompany.id,
        name: cleanName,
        code: finalCode,
        color: newGroupColor,
        sortOrder: groups.length,
        headcount: safeHeadcount,
      });
      setIsAddGroupModalOpen(false);
    } finally {
      setIsSavingNewGroup(false);
    }
  };

  const renderEmployeeRow = (
    emp: Employee,
    options: { isTopTier?: boolean } = {}
  ) => {
    const isProbation = isEmployeeProbation(emp, nowRef);
    const isNew = isEmployeeNewHire(emp, nowRef);
    const isLeader = options.isTopTier || isPrimaryLeaderPosition(emp.position);
    const avatarSize = 'w-7 h-7 text-[10px]';

    const avatarWrapperClass = isProbation
      ? `${avatarSize} rounded-full border-2 border-dashed border-emerald-600 p-0.5 shrink-0 bg-white`
      : isLeader
        ? `${avatarSize} rounded-full ring-2 ring-amber-400 ring-offset-1 shrink-0 bg-white`
        : `${avatarSize} rounded-full border border-slate-200 shrink-0 bg-white`;

    return (
      <button
        key={emp.id}
        type="button"
        data-testid={`org-employee-${emp.employeeCode || emp.id}`}
        onClick={() => setSelectedEmployeeId(emp.id)}
        className="w-full flex items-center gap-1.5 px-1 py-0.5 rounded-lg hover:bg-slate-50/90 active:bg-slate-100/80 transition-colors text-left cursor-pointer group"
      >
        <div className={avatarWrapperClass}>
          <img
            src={emp.avatarUrl}
            alt={emp.fullName}
            referrerPolicy="no-referrer"
            className="w-full h-full rounded-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div
            className={`${
              options.isTopTier
                ? 'text-xs font-bold'
                : 'text-[11.5px] font-semibold'
            } text-slate-900 leading-tight truncate group-hover:text-[#14539E] transition-colors`}
            title={emp.fullName}
          >
            {emp.fullName}
          </div>
          <div className="flex items-center gap-1 min-w-0 text-[10px] text-slate-500 leading-tight">
            <span className="truncate">{emp.position || 'Nhân viên'}</span>
            {isNew && (
              <span className="bg-amber-400 text-slate-900 rounded-full px-1 py-0 text-[9px] font-bold leading-tight shrink-0">
                Mới
              </span>
            )}
            {isProbation && (
              <span className="bg-[#EEF5EA] text-[#3D6B35] border border-[#C5D3BA] rounded-full px-1 py-0 text-[9px] font-bold leading-tight shrink-0">
                Thử việc
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  const renderGroupCard = (
    group: DepartmentGroup,
    options: { isTopTier?: boolean; isStacked?: boolean } = {}
  ) => {
    const members = employeesByGroupId[group.id] || [];
    const targetHeadcount = resolveGroupTargetHeadcount(group, members.length);
    const stats = computeHeadcountStatus(members.length, targetHeadcount);
    const isEditingHc = editingHeadcountGroupId === group.id;
    const isSavingHc = savingHeadcountId === group.id;

    const cardBorderClass =
      stats.status === 'excess'
        ? 'border border-amber-400/70'
        : 'border border-slate-200';

    return (
      <article
        key={group.id}
        data-testid={`org-card-${group.code || group.id}`}
        className={`flex flex-col bg-white rounded-xl shadow-xs overflow-hidden transition-colors ${cardBorderClass} ${
          options.isTopTier
            ? 'w-[250px] p-2.5 mx-auto'
            : options.isStacked
              ? 'flex-1 min-h-0'
              : 'h-full min-h-0'
        }`}
      >
        {/* Header thẻ nhóm */}
        <div
          className={`border-b border-slate-100 text-center ${
            options.isTopTier ? 'pb-1.5 mb-1.5' : 'p-2 pb-1.5'
          }`}
        >
          <h3 className="text-xs font-bold text-slate-900 truncate">
            {group.name}
          </h3>

          <div className="mt-0.5 flex items-center justify-center gap-1 text-[11px] text-slate-600 tabular-nums">
            <strong className="font-bold text-slate-900">{stats.actual}</strong>
            <span>/</span>
            {isEditingHc ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void commitInlineHeadcountEdit(group);
                }}
                className="inline-flex items-center gap-1"
              >
                <input
                  type="number"
                  min={0}
                  max={999}
                  autoFocus
                  aria-label={`Định biên nhân sự nhóm ${group.name}`}
                  data-testid={`headcount-input-${group.id}`}
                  value={headcountDraft}
                  onChange={(e) => setHeadcountDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelInlineHeadcountEdit();
                    }
                  }}
                  className="w-11 px-1 py-0 text-center text-[11px] font-bold text-slate-900 border border-[#4B7F38] rounded bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isSavingHc}
                  aria-label={`Lưu định biên nhóm ${group.name}`}
                  data-testid={`headcount-save-${group.id}`}
                  className="p-0.5 rounded bg-[#4B7F38] text-white hover:bg-[#3A652A] cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={cancelInlineHeadcountEdit}
                  aria-label="Hủy sửa định biên"
                  className="p-0.5 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            ) : isAdmin ? (
              <button
                type="button"
                onClick={() => startInlineHeadcountEdit(group, stats.target)}
                title="Bấm để chỉnh sửa nhanh định biên nhóm này"
                aria-label={`Sửa định biên nhóm ${group.name}, hiện tại ${stats.target} người`}
                data-testid={`headcount-edit-btn-${group.id}`}
                className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#2F4F2F] hover:underline decoration-dashed underline-offset-2 cursor-pointer px-1 rounded hover:bg-[#EEF3EA]"
              >
                <span>{stats.target}</span>
                <Pencil className="w-2.5 h-2.5 text-slate-400" />
              </button>
            ) : (
              <span className="font-semibold text-slate-700">{stats.target}</span>
            )}
            <span>người</span>
          </div>

          {/* Thanh tiến độ lấp đầy */}
          <div
            className="my-1 h-1 w-full bg-[#E9ECE6] rounded-full overflow-hidden"
            role="progressbar"
            aria-valuenow={stats.fillPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Tỷ lệ nhân sự nhóm ${group.name}`}
          >
            <div
              className="h-full bg-[#4B7F38] rounded-full transition-all duration-300"
              style={{ width: `${stats.fillPercent}%` }}
            />
          </div>
        </div>

        {/* Thân thẻ: Danh sách nhân sự & vị trí đang tuyển */}
        <div
          className={`flex-1 min-h-0 space-y-1.5 ${
            options.isTopTier ? 'px-0.5 py-0.5' : 'px-1.5 py-1.5'
          }`}
        >
          {members.map((emp) =>
            renderEmployeeRow(emp, { isTopTier: options.isTopTier })
          )}

          {stats.shortage > 0 && (
            <button
              type="button"
              disabled={!isAdmin}
              data-testid={`org-vacant-slot-${group.id}`}
              onClick={() => {
                if (!isAdmin) return;
                onOpenAddEmployeeForGroup(group.name);
              }}
              title={
                isAdmin
                  ? `Thêm nhân sự mới vào nhóm ${group.name}`
                  : 'Chỉ Quản trị viên mới có thể thêm nhân sự mới'
              }
              className={`w-full flex items-center gap-2 px-1 py-0.5 rounded-lg text-left transition-colors ${
                isAdmin
                  ? 'hover:bg-[#EEF3EA]/60 cursor-pointer group'
                  : 'opacity-75 cursor-default'
              }`}
            >
              <span className="w-7 h-7 rounded-full border-2 border-dashed border-slate-300 group-hover:border-[#4B7F38] flex items-center justify-center text-slate-400 group-hover:text-[#4B7F38] shrink-0 transition-colors">
                <Plus className="w-3 h-3" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-medium text-slate-500 group-hover:text-[#2F4F2F] leading-tight truncate transition-colors">
                  + Còn trống / Đang tuyển
                </div>
                {stats.shortage > 1 && (
                  <div className="text-[9.5px] text-slate-400 tabular-nums leading-tight">
                    Còn {stats.shortage} vị trí chưa lấp đầy
                  </div>
                )}
              </div>
            </button>
          )}

          {members.length === 0 && stats.shortage === 0 && (
            <div className="py-2 px-2 text-center text-[11px] text-slate-400">
              Chưa có nhân sự trong nhóm
            </div>
          )}
        </div>

        {/* Chân thẻ: Cảnh báo định biên */}
        {stats.status === 'shortage' && (
          <div
            data-testid={`org-footer-shortage-${group.id}`}
            className="mt-auto px-2 py-1 bg-[#EEF5EA] border-t border-[#D8E6D0] text-center text-[10.5px] font-semibold text-[#36612A] tabular-nums"
          >
            Thiếu {stats.shortage} so với định biên
          </div>
        )}
        {stats.status === 'excess' && (
          <div
            data-testid={`org-footer-excess-${group.id}`}
            className="mt-auto px-2 py-1 bg-amber-50 border-t border-amber-200/80 text-center text-[10.5px] font-semibold text-amber-800 tabular-nums"
          >
            Vượt định biên {stats.excess}
          </div>
        )}
      </article>
    );
  };

  const colCount = tier2Columns.length;
  const firstRowCount = Math.min(6, colCount);
  const tier2GridColsClass =
    firstRowCount === 1
      ? 'grid-cols-1'
      : firstRowCount === 2
        ? 'grid-cols-2'
        : firstRowCount === 3
          ? 'grid-cols-3'
          : firstRowCount === 4
            ? 'grid-cols-4'
            : firstRowCount === 5
              ? 'grid-cols-5'
              : 'grid-cols-6';

  return (
    <div
      data-testid="org-chart-viewport"
      className={`h-full flex-1 min-h-0 relative flex flex-col justify-between overflow-hidden ${
        hideStatsBadge ? 'px-2.5 py-2' : 'px-3 py-2'
      }`}
    >
      {/* Thống kê gọn góc trên bên phải sơ đồ (chỉ hiển thị khi đứng độc lập ngoài Toolbar) */}
      {!hideStatsBadge && (
        <div
          data-testid="org-chart-stats"
          className="absolute top-2.5 right-3.5 z-10 flex items-center gap-2 text-[11px] text-slate-600 tabular-nums pointer-events-none"
        >
          <div className="flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#4B7F38]" />
            <span>
              <strong className="font-bold text-slate-900">
                {getActiveEmployeesOnDate(employees).length}
              </strong>{' '}
              nhân sự đang làm việc
            </span>
          </div>
          <span aria-hidden="true" className="text-slate-300">
            •
          </span>
          <span>
            <strong className="font-bold text-slate-900">{groups.length}</strong> nhóm
          </span>
        </div>
      )}

      {/* Không gian Sơ đồ tổ chức */}
      <div className="flex-1 min-h-0 w-full overflow-x-auto overflow-y-hidden flex flex-col justify-between">
        <div
          className={`flex-1 min-h-0 flex flex-col items-center ${
            firstRowCount >= 6 ? 'min-w-[1060px] w-full' : 'min-w-0 w-full'
          }`}
        >
          {/* Nút gốc trên cùng (Root Node) */}
          <div
            data-testid="org-chart-root-node"
            className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#EEF3EA] border border-[#C5D3BA] text-[#2F4F2F] text-[11px] font-bold uppercase tracking-wide shadow-2xs shrink-0"
          >
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#4B7F38] shrink-0"
            />
            <span>PHÒNG KỸ THUẬT</span>
          </div>

          {/* Đường kẻ nhánh từ Root xuống Khối Cấp 1 */}
          {topGroup && (
            <>
              <div
                aria-hidden="true"
                className="w-[1.5px] h-3 bg-[#B8C7AE] shrink-0"
              />

              {/* Khối Cấp 1 — Quản lý chung */}
              <div className="w-full px-1 shrink-0">
                {renderGroupCard(topGroup, { isTopTier: true })}
              </div>
            </>
          )}

          {/* Đường kẻ nhánh phân tầng từ Khối Cấp 1 xuống Lưới 6 cột trên 1 hàng ngang */}
          {colCount > 0 && (
            <div className="w-full flex-1 min-h-0 flex flex-col">
              {/* Thân dọc trung tâm */}
              <div
                aria-hidden="true"
                className="w-[1.5px] h-3 bg-[#B8C7AE] mx-auto shrink-0"
              />

              {/* Thanh ngang phân nhánh nối tâm cả 6 cột (gap-2.5 = 10px => nửa gap = 5px) */}
              <div
                aria-hidden="true"
                className={`grid gap-2.5 shrink-0 ${tier2GridColsClass}`}
              >
                {Array.from({ length: firstRowCount }).map((_, idx) => {
                  const isOnly = firstRowCount === 1;
                  const isFirst = idx === 0;
                  const isLast = idx === firstRowCount - 1;
                  return (
                    <div key={idx} className="relative h-3">
                      {!isOnly && (
                        <div
                          className={`absolute top-0 border-t-[1.5px] border-[#B8C7AE] ${
                            isFirst
                              ? 'left-1/2 -right-[5px]'
                              : isLast
                                ? '-left-[5px] right-1/2'
                                : '-left-[5px] -right-[5px]'
                          }`}
                        />
                      )}
                      <div className="mx-auto w-[1.5px] h-3 bg-[#B8C7AE]" />
                    </div>
                  );
                })}
              </div>

              {/* Lưới thẻ Nhóm Khối Cấp 2: đúng 6 cột trên 1 hàng ngang (Văn Phòng trên, IOT dưới ở cột 6) */}
              <div
                data-testid="org-chart-tier2-grid"
                className={`grid gap-2.5 items-stretch flex-1 min-h-0 ${tier2GridColsClass}`}
              >
                {tier2Columns.map((colGroups, colIdx) =>
                  colGroups.length > 1 ? (
                    <div
                      key={`org-col-stacked-${colIdx}`}
                      data-testid="org-col-stacked-iot-office"
                      className="flex flex-col gap-2 h-full min-h-0"
                    >
                      {colGroups.map((grp) =>
                        renderGroupCard(grp, { isStacked: true })
                      )}
                    </div>
                  ) : (
                    renderGroupCard(colGroups[0])
                  )
                )}
              </div>
            </div>
          )}

          {/* Trường hợp chưa có nhóm nào */}
          {!topGroup && tier2Groups.length === 0 && (
            <div className="mt-4 w-full max-w-md rounded-xl border border-dashed border-[#B8C7AE] bg-white p-6 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Đơn vị Phòng Kỹ thuật chưa có nhóm/phòng ban nào.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Bấm nút bên dưới để tạo phòng ban hoặc nhóm đầu tiên kèm định biên nhân sự.
              </p>
            </div>
          )}

          {/* Nhân sự chưa phân nhóm (nếu có) */}
          {unassignedEmployees.length > 0 && (
            <div className="w-full mt-2 shrink-0">
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-2.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Nhân sự chưa phân nhóm ({unassignedEmployees.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                  {unassignedEmployees.map((emp) => renderEmployeeRow(emp))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Nút + Thêm phòng ban ở đáy sơ đồ */}
        {isAdmin && (
          <div className="mt-1.5 flex justify-center shrink-0">
            <button
              type="button"
              data-testid="org-add-department-btn"
              onClick={() => setIsAddGroupModalOpen(true)}
              className="inline-flex items-center gap-1.5 border border-dashed border-[#B8C7AE] bg-white hover:bg-[#EEF3EA] hover:border-[#4B7F38] text-[#2F4F2F] rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm phòng ban</span>
            </button>
          </div>
        )}
      </div>

      {/* Modal thêm nhanh Phòng ban / Nhóm kèm định biên */}
      {isAddGroupModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="org-add-group-title"
          data-testid="org-add-group-modal"
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setIsAddGroupModalOpen(false);
            }
          }}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3
                  id="org-add-group-title"
                  className="text-sm sm:text-base font-bold text-slate-900"
                >
                  Thêm phòng ban / nhóm mới
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Lưu trực tiếp vào bảng departments của {activeCompany.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddGroupModalOpen(false)}
                aria-label="Đóng cửa sổ thêm phòng ban"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroupSubmit} className="p-5 space-y-4">
              {addGroupError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {addGroupError}
                </div>
              )}

              <div>
                <label
                  htmlFor="org-new-group-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Tên phòng ban / Nhóm <span className="text-rose-500">*</span>
                </label>
                <input
                  id="org-new-group-name"
                  type="text"
                  autoFocus
                  required
                  value={newGroupName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewGroupName(val);
                    setAddGroupError('');
                    if (!hasEditedCodeManually) {
                      setNewGroupCode(buildDepartmentCodeFromName(val));
                    }
                  }}
                  placeholder="VD: QC / Kiểm tra chất lượng"
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 focus:outline-none focus:border-[#4B7F38]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="org-new-group-code"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Mã viết tắt
                  </label>
                  <input
                    id="org-new-group-code"
                    type="text"
                    value={newGroupCode}
                    onChange={(e) => {
                      setHasEditedCodeManually(true);
                      setNewGroupCode(e.target.value.toUpperCase());
                    }}
                    placeholder="VD: QC"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono uppercase rounded-lg border border-slate-200 focus:outline-none focus:border-[#4B7F38]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="org-new-group-headcount"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Định biên nhân sự
                  </label>
                  <input
                    id="org-new-group-headcount"
                    type="number"
                    min={0}
                    max={999}
                    value={newGroupHeadcount}
                    onChange={(e) => setNewGroupHeadcount(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-lg border border-slate-200 focus:outline-none focus:border-[#4B7F38]"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">
                  Màu định danh
                </div>
                <div className="flex items-center gap-2.5">
                  {GROUP_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewGroupColor(c)}
                      aria-label={`Chọn màu ${c}`}
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer ${
                        newGroupColor === c
                          ? 'scale-115 ring-2 ring-offset-2 ring-slate-500'
                          : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddGroupModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingNewGroup}
                  data-testid="org-submit-new-group-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4B7F38] hover:bg-[#3A652A] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isSavingNewGroup ? 'Đang lưu...' : 'Tạo phòng ban'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ngăn kéo hồ sơ nhân sự khi bấm vào một nhân sự bất kỳ trên sơ đồ */}
      <EmployeeProfileDrawer
        employee={drawerEmployee}
        records={records}
        isAdmin={isAdmin}
        onClose={() => setSelectedEmployeeId(null)}
        onEditEmployee={(emp) => {
          setSelectedEmployeeId(null);
          onOpenEditEmployee(emp);
        }}
        onDeleteEmployee={onDeleteEmployee}
        onCheckEmployeeActivity={onCheckEmployeeActivity}
        onQuickMarkResigned={onQuickMarkResigned}
        onInspectAttachment={onInspectAttachment}
      />
    </div>
  );
};
