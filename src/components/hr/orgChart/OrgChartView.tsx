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
  onInspectAttachment?: (url: string, title: string) => void;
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
  onInspectAttachment,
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
    const avatarSize = options.isTopTier ? 'w-9 h-9' : 'w-8 h-8';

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
        className={`w-full flex items-center rounded-lg hover:bg-slate-50/90 active:bg-slate-100/80 transition-colors text-left cursor-pointer group ${
          options.isTopTier ? 'gap-3 px-3.5 py-2' : 'gap-2 px-2 py-1.5'
        }`}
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
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
            <span
              className={`${
                options.isTopTier ? 'text-[13px]' : 'text-[12px]'
              } font-bold text-slate-900 leading-tight break-words group-hover:text-[#14539E] transition-colors`}
            >
              {emp.fullName}
            </span>
            {isNew && (
              <span className="bg-amber-400 text-slate-900 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none shrink-0">
                Mới
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 leading-snug mt-0.5 break-words">
            {emp.position || 'Nhân viên'}
          </div>
          {isProbation && (
            <div className="text-[11px] font-bold text-[#3D6B35] leading-tight mt-0.5">
              Thử việc
            </div>
          )}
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
            ? 'w-full max-w-[300px] mx-auto'
            : options.isStacked
              ? 'flex-1'
              : 'h-full'
        }`}
      >
        {/* Header thẻ nhóm */}
        <div
          className={`border-b border-slate-100 text-center ${
            options.isTopTier ? 'px-4 pt-3.5 pb-3' : 'px-2.5 pt-3 pb-2.5'
          }`}
        >
          <h3 className="text-[13px] sm:text-sm font-bold text-slate-900 truncate">
            {group.name}
          </h3>

          <div className="mt-1 flex items-center justify-center gap-1 text-xs text-slate-600 tabular-nums">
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
                  className="w-12 px-1.5 py-0.5 text-center text-xs font-bold text-slate-900 border border-[#4B7F38] rounded bg-white focus:outline-none"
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
            className="mt-2.5 h-1.5 w-full bg-[#E9ECE6] rounded-full overflow-hidden"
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
        <div className="flex-1 px-1.5 py-1.5 space-y-0.5">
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
              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left transition-colors ${
                isAdmin
                  ? 'hover:bg-[#EEF3EA]/60 cursor-pointer group'
                  : 'opacity-75 cursor-default'
              }`}
            >
              <span className="w-8 h-8 rounded-full border-2 border-dashed border-slate-300 group-hover:border-[#4B7F38] flex items-center justify-center text-slate-400 group-hover:text-[#4B7F38] shrink-0 transition-colors">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-slate-500 group-hover:text-[#2F4F2F] leading-tight transition-colors">
                  + Còn trống / Đang tuyển
                </div>
                {stats.shortage > 1 && (
                  <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                    Còn {stats.shortage} vị trí chưa lấp đầy
                  </div>
                )}
              </div>
            </button>
          )}

          {members.length === 0 && stats.shortage === 0 && (
            <div className="py-4 px-3 text-center text-xs text-slate-400">
              Chưa có nhân sự trong nhóm
            </div>
          )}
        </div>

        {/* Chân thẻ: Cảnh báo định biên */}
        {stats.status === 'shortage' && (
          <div
            data-testid={`org-footer-shortage-${group.id}`}
            className="mt-auto px-3 py-2 bg-[#EEF5EA] border-t border-[#D8E6D0] text-center text-[11px] font-semibold text-[#36612A] tabular-nums"
          >
            Thiếu {stats.shortage} so với định biên
          </div>
        )}
        {stats.status === 'excess' && (
          <div
            data-testid={`org-footer-excess-${group.id}`}
            className="mt-auto px-3 py-2 bg-amber-50 border-t border-amber-200/80 text-center text-[11px] font-semibold text-amber-800 tabular-nums"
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
    <div className="space-y-6 pb-8">
      {/* Tiêu đề trang nhẹ nhàng & thống kê nhanh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            Sơ đồ tổ chức
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cơ cấu nhân sự &amp; định biên trực thuộc{' '}
            <span className="font-semibold text-slate-700">{activeCompany.name}</span>
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-600 tabular-nums">
          <div className="flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[#4B7F38]" />
            <span>
              <strong className="font-bold text-slate-900">
                {employees.filter((e) => e.status !== 'Đã nghỉ việc').length}
              </strong>{' '}
              nhân sự đang làm việc
            </span>
          </div>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>
            <strong className="font-bold text-slate-900">{groups.length}</strong> nhóm
          </span>
        </div>
      </div>

      {/* Không gian Sơ đồ tổ chức */}
      <div className="w-full overflow-x-auto pt-2 pb-2">
        <div
          className={`flex flex-col items-center ${
            firstRowCount >= 6 ? 'min-w-[1060px] w-full' : 'min-w-0 w-full'
          }`}
        >
          {/* Nút gốc trên cùng (Root Node) */}
          <div
            data-testid="org-chart-root-node"
            className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-[#EEF3EA] border border-[#C5D3BA] text-[#2F4F2F] text-xs sm:text-sm font-bold uppercase tracking-wide shadow-2xs"
          >
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full bg-[#4B7F38] shrink-0"
            />
            <span>{activeCompany.name}</span>
          </div>

          {/* Đường kẻ nhánh từ Root xuống Khối Cấp 1 */}
          {topGroup && (
            <>
              <div
                aria-hidden="true"
                className="w-[1.5px] h-6 bg-[#B8C7AE]"
              />

              {/* Khối Cấp 1 — Ban Giám đốc / Quản lý chung */}
              <div className="w-full px-1">
                {renderGroupCard(topGroup, { isTopTier: true })}
              </div>
            </>
          )}

          {/* Đường kẻ nhánh phân tầng từ Khối Cấp 1 xuống Lưới 6 cột trên 1 hàng ngang */}
          {colCount > 0 && (
            <div className="w-full">
              {/* Thân dọc trung tâm */}
              <div
                aria-hidden="true"
                className="w-[1.5px] h-6 bg-[#B8C7AE] mx-auto"
              />

              {/* Thanh ngang phân nhánh nối tâm cả 6 cột (gap-3 = 12px => nửa gap = 6px / 1.5) */}
              <div
                aria-hidden="true"
                className={`grid gap-3 ${tier2GridColsClass}`}
              >
                {Array.from({ length: firstRowCount }).map((_, idx) => {
                  const isOnly = firstRowCount === 1;
                  const isFirst = idx === 0;
                  const isLast = idx === firstRowCount - 1;
                  return (
                    <div key={idx} className="relative h-5">
                      {!isOnly && (
                        <div
                          className={`absolute top-0 border-t-[1.5px] border-[#B8C7AE] ${
                            isFirst
                              ? 'left-1/2 -right-1.5'
                              : isLast
                                ? '-left-1.5 right-1/2'
                                : '-left-1.5 -right-1.5'
                          }`}
                        />
                      )}
                      <div className="mx-auto w-[1.5px] h-5 bg-[#B8C7AE]" />
                    </div>
                  );
                })}
              </div>

              {/* Lưới thẻ Nhóm Khối Cấp 2: đúng 6 cột trên 1 hàng ngang (IOT + Văn Phòng xếp dọc ở cột 6) */}
              <div
                data-testid="org-chart-tier2-grid"
                className={`grid gap-3 items-stretch ${tier2GridColsClass}`}
              >
                {tier2Columns.map((colGroups, colIdx) =>
                  colGroups.length > 1 ? (
                    <div
                      key={`org-col-stacked-${colIdx}`}
                      data-testid="org-col-stacked-iot-office"
                      className="flex flex-col gap-3 h-full"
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
            <div className="mt-6 w-full max-w-md rounded-xl border border-dashed border-[#B8C7AE] bg-white p-8 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Đơn vị {activeCompany.name} chưa có nhóm/phòng ban nào.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Bấm nút bên dưới để tạo phòng ban hoặc nhóm đầu tiên kèm định biên nhân sự.
              </p>
            </div>
          )}

          {/* Nhân sự chưa phân nhóm (nếu có) */}
          {unassignedEmployees.length > 0 && (
            <div className="w-full mt-6">
              <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Nhân sự chưa phân nhóm ({unassignedEmployees.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {unassignedEmployees.map((emp) => renderEmployeeRow(emp))}
                </div>
              </div>
            </div>
          )}

          {/* Nút + Thêm phòng ban ở đáy sơ đồ */}
          {isAdmin && (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                data-testid="org-add-department-btn"
                onClick={() => setIsAddGroupModalOpen(true)}
                className="inline-flex items-center gap-2 border border-dashed border-[#B8C7AE] bg-white hover:bg-[#EEF3EA] hover:border-[#4B7F38] text-[#2F4F2F] rounded-xl px-5 py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm phòng ban</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal thêm nhanh Phòng ban / Nhóm kèm định biên */}
      {isAddGroupModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="org-add-group-title"
          data-testid="org-add-group-modal"
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsAddGroupModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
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
        onInspectAttachment={onInspectAttachment}
      />
    </div>
  );
};
