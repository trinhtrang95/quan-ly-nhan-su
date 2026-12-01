import React, { useEffect, useMemo, useState } from 'react';
import { Search, RotateCcw, Upload, FileSpreadsheet, Settings } from 'lucide-react';
import {
  CompanyUnit,
  DepartmentGroup,
  Employee,
  LeaveBalanceRecord,
  LeavePolicyConfig,
  LeaveRecord,
} from '../../../types/hr';
import {
  calculateLeaveAccrualBreakdown,
  calculateSeniorityText,
  calculateTotalQuota,
  formatDateVN,
  loadLeaveBalancesMap,
  loadLeavePolicyConfig,
  saveLeaveBalancesBatch,
  sortEmployees,
} from '../../../utils/hrCalculations';
import {
  exportAnnualLeaveFundToExcel,
  OpeningBalanceImportRow,
} from '../../../utils/exportUtils';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';
import { OpeningBalanceImportModal } from './OpeningBalanceImportModal';
import { AnnualLeaveRulesModal } from './AnnualLeaveRulesModal';

interface AnnualLeaveFundViewProps {
  employees: Employee[];
  records: LeaveRecord[];
  groups: DepartmentGroup[];
  companyUnits?: CompanyUnit[];
  activeCompanyId?: string;
  defaultAnnualLeaveQuota?: number;
  isAdmin?: boolean;
  onUpdateEmployeeQuota?: (employee: Employee, newQuota: number) => void;
  onUpdateCompanyQuota?: (companyId: string, newQuota: number) => void;
  onChangeDefaultAnnualLeaveQuota?: (newQuota: number) => void;
  onImportOpeningBalances?: (rows: OpeningBalanceImportRow[]) => void;
}

export const AnnualLeaveFundView: React.FC<AnnualLeaveFundViewProps> = ({
  employees,
  records,
  groups,
  companyUnits = [],
  activeCompanyId,
  defaultAnnualLeaveQuota = 12,
  onUpdateCompanyQuota,
  onChangeDefaultAnnualLeaveQuota,
  onImportOpeningBalances,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  // Tự động cập nhật ngay khi đồng hồ hệ thống bước sang ngày/tháng/năm mới (kể cả từ 00:00 ngày mùng 1)
  useEffect(() => {
    const syncClockIfNeeded = () => {
      const fresh = new Date();
      setNow((prev) =>
        prev.getFullYear() !== fresh.getFullYear() ||
        prev.getMonth() !== fresh.getMonth() ||
        prev.getDate() !== fresh.getDate()
          ? fresh
          : prev
      );
    };
    const timer = window.setInterval(syncClockIfNeeded, 60_000);
    window.addEventListener('focus', syncClockIfNeeded);
    document.addEventListener('visibilitychange', syncClockIfNeeded);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncClockIfNeeded);
      document.removeEventListener('visibilitychange', syncClockIfNeeded);
    };
  }, []);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [leavePolicy, setLeavePolicy] = useState<LeavePolicyConfig>(() =>
    loadLeavePolicyConfig()
  );
  const [leaveBalancesMap, setLeaveBalancesMap] = useState<
    Record<string, LeaveBalanceRecord>
  >(() => loadLeaveBalancesMap(currentYear));

  const [isOpeningBalanceModalOpen, setIsOpeningBalanceModalOpen] =
    useState<boolean>(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState<boolean>(false);

  // Đồng bộ thời gian thực khi thay đổi quy định ở modal "Quy định phép năm" hoặc khi Chốt số dư đầu kỳ
  useEffect(() => {
    setLeaveBalancesMap(loadLeaveBalancesMap(currentYear));
    const handlePolicyChange = (e: Event) => {
      const detail = (e as CustomEvent<LeavePolicyConfig>).detail;
      if (detail) {
        setLeavePolicy(detail);
      } else {
        setLeavePolicy(loadLeavePolicyConfig());
      }
    };
    const handleBalancesChange = () => {
      setLeaveBalancesMap(loadLeaveBalancesMap(currentYear));
      setLeavePolicy(loadLeavePolicyConfig());
    };
    window.addEventListener('hr-leave-policy-change', handlePolicyChange);
    window.addEventListener('hr-leave-balances-change', handleBalancesChange);
    return () => {
      window.removeEventListener('hr-leave-policy-change', handlePolicyChange);
      window.removeEventListener(
        'hr-leave-balances-change',
        handleBalancesChange
      );
    };
  }, [currentYear]);

  const departmentNames = useMemo(() => {
    const names = groups.map((g) => g.name).filter(Boolean);
    return Array.from(new Set(names));
  }, [groups]);

  const handleConfirmOpeningBalanceImport = (
    rows: OpeningBalanceImportRow[]
  ) => {
    const updatedMap = saveLeaveBalancesBatch(
      rows.map((r) => ({
        employeeCode: r.employeeCode,
        employeeId: r.employee.id,
        fullName: r.fullName,
        carried_over: r.carried_over,
        used_leave: r.used_leave,
        cutoffDate: `${currentYear}-10-31`,
      })),
      records,
      currentYear
    );
    setLeaveBalancesMap(updatedMap);
    setLeavePolicy(loadLeavePolicyConfig());
    if (onImportOpeningBalances) {
      onImportOpeningBalances(rows);
    }
  };

  // Tính toán bảng phương trình toán học minh bạch cho từng nhân sự
  const fundRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = sortEmployees(
      employees.filter((emp) => {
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

    return filtered.map((emp) => {
      const baseQuota = defaultAnnualLeaveQuota || emp.standardAnnualLeave || 12;
      const effectiveJoinDate = emp.join_date || emp.joinDate || '';
      const effectiveEmp: Employee = {
        ...emp,
        joinDate: effectiveJoinDate,
        join_date: effectiveJoinDate,
        standardAnnualLeave: baseQuota,
      };

      const breakdown = calculateLeaveAccrualBreakdown(
        effectiveEmp,
        records,
        currentYear,
        currentMonth,
        leavePolicy,
        baseQuota,
        leaveBalancesMap,
        now
      );

      const joinDateFormatted = formatDateVN(effectiveJoinDate) || '-';
      const seniorityText =
        breakdown.seniorityText || calculateSeniorityText(effectiveJoinDate, now);
      const totalQuota =
        breakdown.annualQuota || calculateTotalQuota(effectiveJoinDate, baseQuota, now);

      return {
        employee: effectiveEmp,
        joinDateFormatted,
        seniorityText,
        baseQuota: breakdown.baseQuota,
        bonusLeave: breakdown.bonusLeave,
        annualQuota: totalQuota,
        accruedThisYear: breakdown.accruedLeaveDays,
        carriedOverLastYear: breakdown.carriedOverLeaveDays,
        totalFund: breakdown.totalLeaveFund,
        usedLeave: breakdown.usedAnnualLeaveDays,
        remainingLeave: breakdown.remainingAnnualLeave,
        hasOpeningBalance: breakdown.hasOpeningBalance,
      };
    });
  }, [
    employees,
    records,
    departmentFilter,
    searchQuery,
    leavePolicy,
    leaveBalancesMap,
    defaultAnnualLeaveQuota,
    currentYear,
    currentMonth,
    now,
  ]);

  const fmtZero = (val: number) => formatNumberVN(val, true);

  return (
    <div className="space-y-3">
      {/* Thanh công cụ 1 hàng ngang: Trái (Tìm kiếm + Nhóm + Tích lũy) | Phải (3 nút thao tác) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs px-3 py-2">
        <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
          {/* Left: Search + Dept + Summary */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm Mã NV hoặc Họ tên..."
                aria-label="Tìm kiếm nhân sự trong quỹ phép năm"
                data-testid="leave-fund-search-input"
                className="w-full h-9 pl-8 pr-3 text-xs bg-slate-50/70 focus:bg-white rounded-lg border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#14539E] transition-colors"
              />
            </div>

            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="Lọc theo Nhóm"
              data-testid="leave-fund-dept-select"
              className="h-9 px-2.5 text-xs font-medium bg-slate-50/70 focus:bg-white rounded-lg border border-slate-200 text-slate-700 focus:outline-none focus:border-[#14539E] transition-colors cursor-pointer shrink-0 max-w-[180px]"
            >
              <option value="ALL">Tất cả Nhóm</option>
              {departmentNames.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            {(searchQuery.trim() !== '' || departmentFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDepartmentFilter('ALL');
                }}
                title="Đặt lại bộ lọc"
                aria-label="Đặt lại bộ lọc"
                className="h-9 w-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <span className="hidden md:inline-flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap pl-1">
              <strong className="font-semibold text-slate-800 font-mono">
                {formatNumberVN(fundRows.length)}
              </strong>{' '}
              nhân sự · Tích lũy{' '}
              <strong className="font-semibold text-[#14539E] font-mono">
                {String(currentMonth).padStart(2, '0')}/{currentYear}
              </strong>
            </span>
          </div>

          {/* Right: 3 nút thao tác */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsRulesModalOpen(true)}
              data-testid="open-rules-modal-btn"
              className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              <span>Quy định phép năm</span>
            </button>

            <button
              type="button"
              onClick={() => setIsOpeningBalanceModalOpen(true)}
              data-testid="open-opening-balance-modal-btn"
              className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Nhập từ file</span>
            </button>

            <button
              type="button"
              onClick={() => {
                exportAnnualLeaveFundToExcel(fundRows, currentYear);
              }}
              data-testid="export-leave-fund-excel-btn"
              className="h-9 px-3.5 rounded-lg bg-[#14539E] hover:bg-blue-600 text-white font-semibold text-xs inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất file</span>
            </button>
          </div>
        </div>
      </div>

      {/* HÀNG 2: BẢNG DỮ LIỆU PHƯƠNG TRÌNH TOÁN HỌC MINH BẠCH (Zero-Noise: 0 -> "-") */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
        <div className="max-h-[calc(100vh-220px)] overflow-y-auto overflow-x-auto relative">
          <table
            data-testid="annual-leave-fund-table"
            className="w-full text-left border-collapse text-xs"
          >
            <thead className="sticky top-0 z-20 bg-slate-50 shadow-2xs">
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="px-2 py-1.5 border-r border-slate-200 whitespace-nowrap w-24">
                  Mã NV
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 whitespace-nowrap">
                  Họ tên
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 whitespace-nowrap">
                  Nhóm
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-center whitespace-nowrap w-28">
                  Ngày vào làm
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-center whitespace-nowrap w-32">
                  Thâm niên
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-right whitespace-nowrap w-28">
                  Định mức/năm
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-right whitespace-nowrap w-32">
                  Tích lũy năm nay
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-right whitespace-nowrap w-28">
                  Tồn năm trước
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-right whitespace-nowrap w-32 text-slate-700 font-bold">
                  Tổng quỹ phép
                </th>
                <th className="px-2 py-1.5 border-r border-slate-200 text-right whitespace-nowrap w-24">
                  Đã nghỉ
                </th>
                <th className="px-2 py-1.5 text-right whitespace-nowrap w-28 text-[#14539E] font-bold">
                  Còn lại
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {fundRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="py-8 px-4 text-center text-slate-400 text-xs"
                  >
                    Không tìm thấy nhân sự phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                fundRows.map((row) => {
                  const emp = row.employee;
                  const bonusTooltip =
                    row.bonusLeave > 0
                      ? `${row.baseQuota} ngày cơ bản + ${row.bonusLeave} ngày thâm niên`
                      : undefined;
                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      {/* 1. Mã NV */}
                      <td className="px-2 py-1.5 border-r border-slate-200 font-mono font-semibold text-slate-700 align-middle whitespace-nowrap">
                        {emp.employeeCode}
                      </td>

                      {/* 2. Họ tên */}
                      <td className="px-2 py-1.5 border-r border-slate-200 font-medium text-slate-800 align-middle whitespace-nowrap">
                        {emp.fullName}
                      </td>

                      {/* 3. Nhóm */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-slate-600 align-middle whitespace-nowrap">
                        {emp.department || '-'}
                      </td>

                      {/* 4. Ngày vào làm (DD/MM/YYYY) */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-center font-mono tabular-nums text-slate-600 align-middle whitespace-nowrap">
                        {row.joinDateFormatted}
                      </td>

                      {/* 5. Thâm niên */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-center text-slate-600 align-middle whitespace-nowrap">
                        {row.seniorityText}
                      </td>

                      {/* 6. Định mức/năm (kèm Tooltip giải thích nếu > 12) */}
                      <td
                        title={bonusTooltip}
                        className="px-2 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600 align-middle whitespace-nowrap relative group"
                      >
                        {row.bonusLeave > 0 ? (
                          <span className="inline-flex items-center justify-end gap-1 font-semibold text-[#14539E] cursor-help underline decoration-dotted underline-offset-2">
                            {fmtZero(row.annualQuota)}
                            <span
                              role="tooltip"
                              className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full right-2 mb-1 z-20 px-2 py-1 rounded bg-slate-800 text-white text-[11px] font-sans font-medium whitespace-nowrap shadow-md"
                            >
                              {bonusTooltip}
                            </span>
                          </span>
                        ) : (
                          fmtZero(row.annualQuota)
                        )}
                      </td>

                      {/* 7. Tích lũy năm nay */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700 align-middle whitespace-nowrap">
                        {fmtZero(row.accruedThisYear)}
                      </td>

                      {/* 8. Tồn năm trước */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600 align-middle whitespace-nowrap">
                        {fmtZero(row.carriedOverLastYear)}
                      </td>

                      {/* 9. Tổng quỹ phép = [Tích lũy năm nay] + [Tồn năm trước] */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums font-bold text-slate-800 bg-slate-50/50 align-middle whitespace-nowrap">
                        {fmtZero(row.totalFund)}
                      </td>

                      {/* 10. Đã nghỉ */}
                      <td className="px-2 py-1.5 border-r border-slate-200 text-right font-mono tabular-nums text-slate-700 align-middle whitespace-nowrap">
                        {fmtZero(row.usedLeave)}
                      </td>

                      {/* 11. Còn lại = [Tổng quỹ phép] - [Đã nghỉ] */}
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums font-bold align-middle whitespace-nowrap ${
                          row.remainingLeave >= 0
                            ? 'text-[#14539E]'
                            : 'text-red-600'
                        }`}
                      >
                        {fmtZero(row.remainingLeave)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Chốt số dư phép đầu kỳ qua file Excel (.xlsx/.csv) */}
      <OpeningBalanceImportModal
        isOpen={isOpeningBalanceModalOpen}
        employees={employees}
        records={records}
        defaultAnnualLeaveQuota={defaultAnnualLeaveQuota}
        currentMonth={currentMonth}
        currentYear={currentYear}
        onClose={() => setIsOpeningBalanceModalOpen(false)}
        onConfirmImport={handleConfirmOpeningBalanceImport}
      />

      {/* Modal Quy định phép năm */}
      <AnnualLeaveRulesModal
        isOpen={isRulesModalOpen}
        companyUnits={companyUnits}
        activeCompanyId={activeCompanyId}
        defaultAnnualLeaveQuota={defaultAnnualLeaveQuota}
        isAdmin={true}
        onClose={() => setIsRulesModalOpen(false)}
        onUpdateCompanyQuota={onUpdateCompanyQuota || (() => {})}
        onChangeDefaultAnnualLeaveQuota={onChangeDefaultAnnualLeaveQuota}
      />
    </div>
  );
};
