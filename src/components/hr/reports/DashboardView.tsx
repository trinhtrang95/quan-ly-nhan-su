import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Calendar,
  CalendarPlus,
  Clock,
  ArrowUpRight,
  FileImage,
  AlertTriangle,
  Gift,
  Plus,
} from 'lucide-react';
import {
  ActiveModule,
  DashboardKPIs,
  DistributionItem,
  Employee,
  EmployeeAnnualMatrixRow,
  LeaveRecord,
  UserAccount,
} from '../../../types/hr';
import {
  formatDateVN,
  getActiveEmployeesOnDate,
  getHeadcountStatsOnDate,
  isDateInRange,
  LEAVE_TYPE_META,
} from '../../../utils/hrCalculations';
import { StandardPageToolbar } from '../../common/StandardPageToolbar';

interface DashboardViewProps {
  currentUser: UserAccount | null;
  kpis: DashboardKPIs;
  departmentDist: DistributionItem[];
  leaveTypeDist: DistributionItem[];
  employees: Employee[];
  records: LeaveRecord[];
  recentRecords: LeaveRecord[];
  matrixRows: EmployeeAnnualMatrixRow[];
  onNavigate: (mod: ActiveModule) => void;
  onFilterMissingPaper?: () => void;
  onOpenAddLeave: () => void;
  onOpenAddEmployee: () => void;
  onInspectAttachment: (url: string, title: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  kpis,
  employees,
  records,
  recentRecords,
  departmentDist,
  leaveTypeDist,
  onNavigate,
  onFilterMissingPaper,
  onOpenAddLeave,
  onInspectAttachment,
}) => {
  const empMap = useMemo(
    () => new Map<string, Employee>(employees.map((e) => [e.id, e])),
    [employees]
  );

  // Real-time reference date for KPI and birthday calculations
  const [currentTime, setCurrentTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Column 1 Bottom: Upcoming Birthdays filter state
  const [birthdayFilter, setBirthdayFilter] = useState<'next_30_days' | 'this_month'>('next_30_days');

  // Column 2 Bottom: Top Leave & Late state (default to ALL_YEAR = Cả năm 2026)
  const [topMonthFilter, setTopMonthFilter] = useState<string>('ALL_YEAR');
  const [topTab, setTopTab] = useState<'leave' | 'late'>('leave');

  const currentYear = currentTime.getFullYear();
  const currentMonth = currentTime.getMonth() + 1;
  const currentDay = currentTime.getDate();

  // Real-time today's YYYY-MM-DD
  const todayStr = useMemo(
    () =>
      `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(
        currentDay
      ).padStart(2, '0')}`,
    [currentYear, currentMonth, currentDay]
  );

  // 1. Active employees & working today calculation (100% synced via shared getHeadcountStatsOnDate)
  const todayHeadcount = useMemo(
    () => getHeadcountStatsOnDate(employees, records, todayStr),
    [employees, records, todayStr]
  );
  const activeEmployeesCount = todayHeadcount.totalCount;
  const activeHeadcountEmpIds = useMemo(
    () => new Set(todayHeadcount.activeEmployees.map((e) => e.id)),
    [todayHeadcount.activeEmployees]
  );
  const workingTodayCount = todayHeadcount.presentCount;

  // 2. Leave today records (Phép năm, Không lương, Chế độ)
  const leaveTodayRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          activeHeadcountEmpIds.has(r.employeeId) &&
          r.type !== 'late_early' &&
          isDateInRange(todayStr, r.startDate, r.endDate || r.startDate)
      ),
    [records, activeHeadcountEmpIds, todayStr]
  );
  const leaveTodayCount = leaveTodayRecords.length;

  // 3. Late today records (Đi muộn / Về sớm hôm nay)
  const lateTodayRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          activeHeadcountEmpIds.has(r.employeeId) &&
          r.type === 'late_early' &&
          isDateInRange(todayStr, r.startDate, r.endDate || r.startDate)
      ),
    [records, activeHeadcountEmpIds, todayStr]
  );
  const lateTodayCount = lateTodayRecords.length;

  // 4. Missing paper records ("Chưa có")
  const missingPaperRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          (r.paperStatus || (r.attachmentUrl ? 'Đã có' : 'Chưa có')) ===
          'Chưa có'
      ),
    [records]
  );
  const missingPaperCount = missingPaperRecords.length;

  const formatCompactDateRange = (startDate: string, endDate?: string) => {
    const s = formatDateVN(startDate);
    const e = formatDateVN(endDate || startDate);
    if (!s) return '';
    const [sD, sM, sY] = s.split('/');
    const [eD, eM, eY] = (e || s).split('/');
    if (!e || s === e || (sD === eD && sM === eM && sY === eY)) {
      return `${sD}/${sM}`;
    }
    if (sM === eM && sY === eY) {
      return `${sD}-${eD}/${sM}`;
    }
    return `${sD}/${sM}-${eD}/${eM}`;
  };

  const handleOpenMissingPaper = () => {
    if (onFilterMissingPaper) {
      onFilterMissingPaper();
    } else {
      onNavigate('leave_logs');
    }
  };

  // Prepare SVG Donut slices for Department Distribution
  const donutSlices = useMemo(() => {
    let cumulativePercent = 0;
    return departmentDist.map((item) => {
      const pct = item.percentage;
      const dashArray = `${Math.max(pct, 0.5)} ${100 - Math.max(pct, 0.5)}`;
      const dashOffset = -cumulativePercent;
      cumulativePercent += pct;
      return {
        ...item,
        dashArray,
        dashOffset,
      };
    });
  }, [departmentDist]);

  // Max value for bar chart scaling & clean Y-axis ticks
  const { yAxisMax, yTicks } = useMemo(() => {
    const rawMaxLeave = Math.max(...leaveTypeDist.map((d) => d.count), 0);
    const maxVal = Math.max(Math.ceil(rawMaxLeave / 4) * 4, 8);
    return {
      yAxisMax: maxVal,
      yTicks: [
        maxVal,
        Math.round(maxVal * 0.75),
        Math.round(maxVal * 0.5),
        Math.round(maxVal * 0.25),
        0,
      ],
    };
  }, [leaveTypeDist]);

  // Available Month/Year options for Column 2 Top Ranking filter
  const monthOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, idx) => {
        const m = idx + 1;
        const value = `${currentYear}-${String(m).padStart(2, '0')}`;
        return {
          value,
          label: `Tháng ${String(m).padStart(2, '0')}/${currentYear}`,
        };
      }),
    [currentYear]
  );

  // Compute Upcoming Birthdays for Column 1 Bottom
  const upcomingBirthdays = React.useMemo(() => {
    const todayMidnight = new Date(currentYear, currentMonth - 1, currentDay);
    const activeEmps = getActiveEmployeesOnDate(employees, todayStr);

    const parsed: {
      id: string;
      fullName: string;
      dayMonthStr: string;
      birthDay: number;
      birthMonth: number;
      daysUntil: number;
    }[] = [];

    for (const emp of activeEmps) {
      if (!emp.dob) continue;
      const formatted = formatDateVN(emp.dob);
      const parts = formatted.split('/');
      if (parts.length < 2) continue;
      const bDay = parseInt(parts[0], 10);
      const bMonth = parseInt(parts[1], 10);
      if (
        isNaN(bDay) ||
        isNaN(bMonth) ||
        bMonth < 1 ||
        bMonth > 12 ||
        bDay < 1 ||
        bDay > 31
      ) {
        continue;
      }

      const dayMonthStr = `${String(bDay).padStart(2, '0')}/${String(bMonth).padStart(2, '0')}`;

      if (birthdayFilter === 'next_30_days') {
        let nextBday = new Date(currentYear, bMonth - 1, bDay);
        if (nextBday < todayMidnight) {
          nextBday = new Date(currentYear + 1, bMonth - 1, bDay);
        }
        const diffDays = Math.round(
          (nextBday.getTime() - todayMidnight.getTime()) / 86400000
        );
        if (diffDays >= 0 && diffDays <= 30) {
          parsed.push({
            id: emp.id,
            fullName: emp.fullName,
            dayMonthStr,
            birthDay: bDay,
            birthMonth: bMonth,
            daysUntil: diffDays,
          });
        }
      } else {
        // 'this_month'
        if (bMonth === currentMonth) {
          const bdayThisYear = new Date(currentYear, bMonth - 1, bDay);
          const diffDays = Math.round(
            (bdayThisYear.getTime() - todayMidnight.getTime()) / 86400000
          );
          parsed.push({
            id: emp.id,
            fullName: emp.fullName,
            dayMonthStr,
            birthDay: bDay,
            birthMonth: bMonth,
            daysUntil: diffDays,
          });
        }
      }
    }

    parsed.sort((a, b) => {
      if (birthdayFilter === 'next_30_days') {
        return a.daysUntil - b.daysUntil || a.fullName.localeCompare(b.fullName, 'vi');
      }
      // For 'this_month': show today & upcoming first, then passed days in the month
      const aUpcoming = a.daysUntil >= 0 ? 0 : 1;
      const bUpcoming = b.daysUntil >= 0 ? 0 : 1;
      if (aUpcoming !== bUpcoming) return aUpcoming - bUpcoming;
      return a.birthDay - b.birthDay || a.fullName.localeCompare(b.fullName, 'vi');
    });

    return parsed;
  }, [employees, birthdayFilter, currentYear, currentMonth, currentDay]);

  // Compute Top Leave / Late Ranking for Column 2 Bottom
  const topRankingList = React.useMemo(() => {
    const filtered = records.filter((r) => {
      const matchMonth =
        topMonthFilter === 'ALL_YEAR'
          ? r.startDate.startsWith(String(currentYear))
          : r.startDate.slice(0, 7) === topMonthFilter ||
            Boolean(r.endDate && r.endDate.slice(0, 7) === topMonthFilter);
      if (!matchMonth) return false;
      return topTab === 'leave' ? r.type !== 'late_early' : r.type === 'late_early';
    });

    const grouped = new Map<
      string,
      {
        employeeId: string;
        fullName: string;
        employeeCode: string;
        department: string;
        totalAmount: number;
        recordCount: number;
      }
    >();

    for (const r of filtered) {
      const emp = empMap.get(r.employeeId);
      const existing = grouped.get(r.employeeId);
      if (existing) {
        existing.totalAmount = Number((existing.totalAmount + r.amount).toFixed(2));
        existing.recordCount += 1;
      } else {
        grouped.set(r.employeeId, {
          employeeId: r.employeeId,
          fullName: emp?.fullName || 'Nhân sự',
          employeeCode: emp?.employeeCode || '---',
          department: emp?.department || 'Chưa phân nhóm',
          totalAmount: Number(r.amount.toFixed(2)),
          recordCount: 1,
        });
      }
    }

    const list = Array.from(grouped.values());
    list.sort((a, b) => {
      if (topTab === 'leave') {
        return b.totalAmount - a.totalAmount || b.recordCount - a.recordCount;
      }
      return b.recordCount - a.recordCount || b.totalAmount - a.totalAmount;
    });
    return list;
  }, [records, topMonthFilter, topTab, currentYear, empMap]);

  return (
    <div className="h-full min-h-0 lg:overflow-hidden overflow-y-auto flex flex-col p-3">
      <StandardPageToolbar
        dataTestId="dashboard-toolbar"
        leftControls={
          <>
            <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
              Kỳ thống kê:
            </span>
            <select
              value={topMonthFilter}
              onChange={(e) => setTopMonthFilter(e.target.value)}
              aria-label="Chọn kỳ thống kê bảng điều khiển"
              className="h-8 px-2.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
            >
              <option value="ALL_YEAR">Cả năm {currentYear}</option>
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={birthdayFilter}
              onChange={(e) =>
                setBirthdayFilter(e.target.value as 'next_30_days' | 'this_month')
              }
              aria-label="Chọn bộ lọc sinh nhật"
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
            >
              <option value="next_30_days">Sinh nhật: 30 ngày tới</option>
              <option value="this_month">Sinh nhật: Tháng này</option>
            </select>
          </>
        }
        rightActions={
          <button
            type="button"
            onClick={onOpenAddLeave}
            title="Ghi nhận nghỉ / đi muộn"
            className="h-8 px-3 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm</span>
          </button>
        }
      />

      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3">
      {/* 2. DẢI 4 THẺ CHỈ SỐ KPI NHỎ GỌN (shrink-0) */}
      <section aria-label="Chỉ số KPI nhân sự tổng quan" className="shrink-0">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Thẻ 1 — Tổng số nhân sự hôm nay */}
          <div className="bg-white rounded-xl p-3 border border-slate-200/80 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500 font-medium truncate">
                Tổng số nhân sự hôm nay
              </div>
              <div
                data-testid="kpi-total-employees"
                className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight leading-tight mt-0.5"
              >
                {workingTodayCount}/{activeEmployeesCount}
              </div>
            </div>
          </div>

          {/* Thẻ 2 — Nghỉ phép hôm nay */}
          <div className="bg-white rounded-xl p-3 border border-slate-200/80 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500 font-medium truncate">
                Nghỉ phép hôm nay
              </div>
              <div
                data-testid="kpi-leave-today"
                className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight leading-tight mt-0.5"
              >
                {leaveTodayCount}
              </div>
            </div>
          </div>

          {/* Thẻ 3 — Đi muộn hôm nay */}
          <div className="bg-white rounded-xl p-3 border border-slate-200/80 shadow-sm flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-slate-500 font-medium truncate">
                Đi muộn hôm nay
              </div>
              <div
                data-testid="kpi-late-count"
                className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight leading-tight mt-0.5"
              >
                {lateTodayCount}
              </div>
            </div>
          </div>

          {/* Thẻ 4 — Cần bổ sung giấy phép (Clickable KPI Card -> Lọc Trạng thái giấy phép: "Chưa có") */}
          <button
            type="button"
            data-testid="kpi-card-missing-paper"
            onClick={handleOpenMissingPaper}
            title="Nhấn để xem danh sách các bản ghi Chưa có giấy phép"
            className="group text-left bg-white hover:bg-rose-50/60 active:scale-[0.99] rounded-xl p-3 border border-rose-200/90 hover:border-rose-300 shadow-sm hover:shadow-md flex items-center gap-3 transition-all cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-50 group-hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 transition-colors">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs text-slate-600 group-hover:text-rose-700 font-semibold truncate transition-colors">
                  Cần bổ sung giấy phép
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-400 group-hover:text-rose-600 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
              </div>
              <div
                data-testid="kpi-missing-paper"
                className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-rose-600 tracking-tight leading-tight mt-0.5"
              >
                {missingPaperCount}
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* 3. BỐ CỤC 3 CỘT ĐỀU NHAU BÊN DƯỚI (flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch) */}
      <section
        aria-label="Phân bổ nhân sự, Sinh nhật sắp tới, Thống kê loại hình nghỉ, Top Nghỉ phép Đi muộn và Nhật ký gần đây"
        className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-3 items-stretch"
      >
        {/* ================= CỘT 1 (BÊN TRÁI - NHÓM NHÂN SỰ): XẾP CHỒNG 2 KHỐI ================= */}
        <div className="flex flex-col gap-3 h-full min-h-0">
          {/* Khối trên (flex-1 min-h-0): Phân bổ nhân sự theo Bộ phận */}
          <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/80 shadow-sm p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 shrink-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                Phân bổ nhân sự theo Nhóm
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('employees')}
                className="text-xs font-semibold text-[#0D9488] hover:text-[#0F766E] transition-colors cursor-pointer shrink-0"
              >
                Chi tiết
              </button>
            </div>

            <div className="flex-1 min-h-0 flex items-center gap-3">
              {/* SVG Donut Chart nhỏ gọn bên trái */}
              <div className="relative w-24 h-24 xl:w-28 xl:h-28 shrink-0">
                <svg viewBox="0 0 36 36" className="w-full h-full transform -rotate-90">
                  {donutSlices.map((slice, idx) => (
                    <circle
                      key={idx}
                      cx="18"
                      cy="18"
                      r="15.9155"
                      fill="transparent"
                      stroke={slice.color}
                      strokeWidth="4.5"
                      strokeDasharray={slice.dashArray}
                      strokeDashoffset={slice.dashOffset}
                      className="transition-all duration-500 hover:opacity-90"
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="text-base xl:text-lg font-extrabold text-slate-900 font-mono leading-none">
                    {departmentDist.reduce((sum, item) => sum + item.count, 0) ||
                      kpis.totalEmployees}
                  </span>
                  <span className="text-[8px] font-semibold text-slate-500 uppercase tracking-wider mt-0.5">
                    Nhân sự
                  </span>
                </div>
              </div>

              {/* Danh sách đầy đủ cả 8 bộ phận bên phải */}
              <div className="flex-1 min-w-0 flex flex-col justify-center space-y-0.5">
                {departmentDist.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between text-[11px] leading-tight py-0.5"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span
                        className="font-medium text-slate-700 truncate"
                        title={item.label}
                      >
                        {item.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 font-mono tabular-nums pl-1.5">
                      <span className="font-bold text-slate-900">{item.count}</span>
                      <span className="text-slate-400 text-[10px]">
                        ({item.percentage}%)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Khối dưới (flex-1 min-h-0): Sinh nhật sắp tới */}
          <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/80 shadow-sm p-3.5 flex flex-col gap-2">
            {/* Header: Tiêu đề bên trái + Bộ lọc nhỏ gọn bên phải (mặc định 30 ngày tới) */}
            <div className="flex items-center justify-between gap-2 shrink-0">
              <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                Sinh nhật sắp tới
              </h2>
              <select
                value={birthdayFilter}
                onChange={(e) =>
                  setBirthdayFilter(e.target.value as 'next_30_days' | 'this_month')
                }
                aria-label="Chọn khoảng thời gian sinh nhật sắp tới"
                className="text-[16px] sm:text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 outline-none focus:border-[#0D9488] transition-colors cursor-pointer shrink-0"
              >
                <option value="next_30_days">30 ngày tới</option>
                <option value="this_month">Tháng này</option>
              </select>
            </div>

            {/* Nội dung danh sách sinh nhật (flex-1 min-h-0 overflow-y-auto) */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1.5">
              {upcomingBirthdays.length === 0 ? (
                <div
                  data-testid="empty-upcoming-birthdays"
                  className="h-full min-h-[100px] flex flex-col items-center justify-center text-center p-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50"
                >
                  <Gift
                    className="w-7 h-7 text-slate-300 mb-1.5 stroke-[1.5]"
                    aria-hidden="true"
                  />
                  <div className="text-xs font-medium text-slate-400">
                    {birthdayFilter === 'next_30_days'
                      ? 'Không có nhân sự nào có sinh nhật trong 30 ngày tới'
                      : `Không có nhân sự nào có sinh nhật trong tháng ${String(currentMonth).padStart(2, '0')}`}
                  </div>
                </div>
              ) : (
                upcomingBirthdays.map((b) => {
                  const isToday = b.daysUntil === 0;
                  const isPast = b.daysUntil < 0;

                  return (
                    <div
                      key={b.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                        isToday
                          ? 'bg-amber-50/70 border-amber-200/90'
                          : 'bg-slate-50/40 hover:bg-slate-50 border-slate-200/70'
                      }`}
                    >
                      {/* Bên trái: Icon bánh sinh nhật + Họ và tên nhân viên (chỉ ghi họ tên) */}
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-6 h-6 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center text-xs shrink-0 select-none"
                          aria-hidden="true"
                        >
                          🎂
                        </span>
                        <span
                          className="text-xs font-bold text-slate-900 truncate"
                          title={b.fullName}
                        >
                          {b.fullName}
                        </span>
                      </div>

                      {/* Bên phải: Ngày sinh (DD/MM) + Badge đếm ngược */}
                      <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                        <span className="text-[11px] font-bold text-slate-600">
                          {b.dayMonthStr}
                        </span>
                        {isToday ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                            🎂 Hôm nay
                          </span>
                        ) : isPast ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
                            Đã qua {Math.abs(b.daysUntil)} ngày
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200/80">
                            Còn {b.daysUntil} ngày
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ================= CỘT 2 (Ở GIỮA - NHÓM THỐNG KÊ NGHỈ & ĐI MUỘN): XẾP CHỒNG 2 KHỐI ================= */}
        <div className="flex flex-col gap-3 h-full min-h-0">
          {/* Khối trên (flex-1 min-h-0): Thống kê Nghỉ phép & Đi muộn trong tháng */}
          <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/80 shadow-sm p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <h2
                data-testid="dashboard-bar-chart-title"
                className="text-xs font-bold text-slate-900 truncate"
              >
                Thống kê Nghỉ phép &amp; Đi muộn trong tháng
              </h2>
              <button
                type="button"
                onClick={onOpenAddLeave}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D9488] hover:text-[#0F766E] transition-colors cursor-pointer shrink-0"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>+ Ghi nhận</span>
              </button>
            </div>

            {/* Biểu đồ cột có đường lưới ngang đứt nét và trục Y tự động co giãn */}
            <div className="flex-1 min-h-[110px] lg:min-h-0 flex flex-col justify-end pt-1">
              <div className="flex-1 min-h-0 flex items-stretch gap-2">
                {/* Y-Axis Labels */}
                <div className="flex flex-col justify-between text-[10px] font-mono text-slate-400 text-right pr-1 select-none">
                  {yTicks.map((tick, idx) => (
                    <span key={idx} className="leading-none">
                      {tick}
                    </span>
                  ))}
                </div>

                {/* Plot Area */}
                <div className="relative flex-1 flex items-end justify-around gap-3 px-2 border-b border-l border-slate-200">
                  {/* Horizontal Dashed Grid Lines */}
                  <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                    <div className="w-full border-b border-slate-100 border-dashed" />
                    <div className="w-full border-b border-slate-100 border-dashed" />
                    <div className="w-full border-b border-slate-100 border-dashed" />
                    <div className="w-full border-b border-slate-100 border-dashed" />
                    <div className="w-full" />
                  </div>

                  {leaveTypeDist.map((item) => {
                    const heightPct = Math.round((item.count / yAxisMax) * 100);
                    return (
                      <div
                        key={item.label}
                        className="flex-1 flex flex-col items-center h-full justify-end group z-10"
                      >
                        <span className="text-[10px] font-mono font-bold text-slate-700 mb-0.5">
                          {item.count}
                        </span>
                        <div
                          className="w-full max-w-[36px] rounded-t-md transition-all duration-500 group-hover:opacity-90 shadow-xs"
                          style={{
                            height: `${Math.max(heightPct, item.count > 0 ? 10 : 4)}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* X-Axis Labels */}
              <div className="flex justify-around gap-1.5 pt-1.5 pl-6 pr-1 text-center shrink-0">
                {leaveTypeDist.map((item) => {
                  const cleanLabel = item.label.includes('Nghỉ chế độ')
                    ? 'Nghỉ chế độ'
                    : item.label.includes('Đi muộn')
                      ? 'Đi muộn'
                      : item.label;
                  return (
                    <div key={item.label} className="flex-1 min-w-0">
                      <div
                        className="text-[10px] font-bold text-slate-800 truncate leading-tight"
                        title={cleanLabel}
                      >
                        {cleanLabel}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Khối dưới (flex-1 min-h-0): Top Nghỉ phép & Đi muộn */}
          <div className="flex-1 min-h-0 bg-white rounded-xl border border-slate-200/80 shadow-sm p-3.5 flex flex-col gap-2">
            {/* Header & Bộ lọc điều khiển (shrink-0 flex flex-col gap-1.5) */}
            <div className="shrink-0 flex flex-col gap-1.5">
              {/* Hàng trên: Tiêu đề + Dropdown chọn Năm/Tháng (mặc định Cả năm 2026) */}
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  Top Nghỉ phép &amp; Đi muộn
                </h2>
                <select
                  value={topMonthFilter}
                  onChange={(e) => setTopMonthFilter(e.target.value)}
                  aria-label="Chọn kỳ thống kê Top Nghỉ phép và Đi muộn"
                  className="text-[16px] sm:text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 outline-none focus:border-[#0D9488] transition-colors cursor-pointer shrink-0"
                >
                  <option value="ALL_YEAR">Cả năm {currentYear}</option>
                  {monthOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Hàng dưới: Thanh chuyển đổi nhanh (Segmented Control / Tabs) */}
              <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTopTab('leave')}
                  className={`py-1 px-2.5 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    topTab === 'leave'
                      ? 'bg-white text-[#0F232E] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>🏖️ Nghỉ phép</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTopTab('late')}
                  className={`py-1 px-2.5 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    topTab === 'late'
                      ? 'bg-white text-[#0F232E] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>⏰ Đi muộn</span>
                </button>
              </div>
            </div>

            {/* Danh sách xếp hạng Top nhân sự (flex-1 min-h-0 overflow-y-auto) */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1.5">
              {topRankingList.length === 0 ? (
                <div className="h-full min-h-[90px] flex flex-col items-center justify-center text-center p-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50">
                  <div className="text-xs font-medium text-slate-400">
                    Không có nhân sự nào phát sinh trong kỳ này
                  </div>
                </div>
              ) : (
                topRankingList.map((item, idx) => {
                  const rank = idx + 1;
                  // Sử dụng màu trung tính chuẩn ERP cho tất cả các thứ hạng (#1, #2, #3...)
                  const rankBadgeClass =
                    'bg-slate-100 text-slate-700 border border-slate-200/90';

                  return (
                    <div
                      key={item.employeeId}
                      className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl border border-slate-200/70 hover:border-slate-300 bg-slate-50/40 hover:bg-slate-50 transition-colors"
                    >
                      {/* Left: Rank Badge trung tính + Họ và tên nhân viên */}
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          data-testid={`top-rank-badge-${rank}`}
                          className={`w-6 h-6 rounded-lg font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${rankBadgeClass}`}
                        >
                          #{rank}
                        </div>
                        <div
                          className="text-xs font-bold text-slate-900 truncate"
                          title={item.fullName}
                        >
                          {item.fullName}
                        </div>
                      </div>

                      {/* Right: Đơn vị tự động đổi giữa "ngày" (Nghỉ phép) và "lượt" / "giờ" (Đi muộn) */}
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        {topTab === 'leave' ? (
                          <span className="text-xs font-extrabold text-teal-700 bg-teal-50 border border-teal-200/70 px-2 py-0.5 rounded-md inline-block">
                            {item.totalAmount} ngày
                          </span>
                        ) : (
                          <span
                            title={`${item.recordCount} lượt (${item.totalAmount} giờ)`}
                            className="text-xs font-extrabold text-amber-700 bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-md inline-block"
                          >
                            {item.recordCount} lượt ({item.totalAmount} giờ)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ================= CỘT 3 (BÊN PHẢI - NHẬT KÝ GẦN ĐÂY): 1 KHỐI TRẢI DÀI ================= */}
        <div className="h-full min-h-0 bg-white rounded-xl border border-slate-200/80 shadow-sm p-3.5 flex flex-col">
          {/* Header của Cột 3 */}
          <div className="flex items-center justify-between mb-2.5 shrink-0">
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              Nghỉ phép &amp; Đi muộn Gần đây
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('leave_logs')}
              className="text-xs font-semibold text-[#0D9488] hover:underline cursor-pointer inline-flex items-center gap-0.5 shrink-0"
            >
              <span>Xem toàn bộ ({recentRecords.length})</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Bảng dữ liệu 4 cột bên trong Cột 3 (flex-1 min-h-0 overflow-y-auto) */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto rounded-lg border border-slate-200/80">
            {recentRecords.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-4 text-xs text-slate-400">
                Chưa có bản ghi nghỉ phép hoặc đi muộn nào.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 text-slate-500 text-[10px] font-semibold tracking-tight uppercase border-b border-slate-200 z-10">
                  <tr>
                    <th className="py-2 px-1 bg-slate-50 whitespace-nowrap">Thời gian</th>
                    <th className="py-2 px-1 bg-slate-50 whitespace-nowrap">Nhân sự</th>
                    <th className="py-2 px-1 bg-slate-50 whitespace-nowrap">Loại hình</th>
                    <th className="py-2 px-1 text-center bg-slate-50 whitespace-nowrap">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentRecords.map((rec) => {
                    const emp = empMap.get(rec.employeeId);
                    const meta = LEAVE_TYPE_META[rec.type];
                    const hasPaper =
                      rec.paperStatus === 'Đã có' ||
                      (!rec.paperStatus && Boolean(rec.attachmentUrl));
                    const dateDisplay = formatCompactDateRange(
                      rec.startDate,
                      rec.endDate
                    );

                    return (
                      <tr
                        key={rec.id}
                        className="hover:bg-slate-50/90 transition-colors"
                      >
                        {/* 1. THỜI GIAN */}
                        <td className="py-2 px-1 whitespace-nowrap align-middle">
                          <div className="font-mono font-bold text-slate-800 text-[11px]">
                            {dateDisplay}
                          </div>
                        </td>

                        {/* 2. NHÂN SỰ (Chỉ hiển thị Họ và tên) */}
                        <td className="py-2 px-1 align-middle max-w-[92px]">
                          <div
                            className="font-semibold text-slate-900 truncate text-[11px]"
                            title={emp?.fullName || 'N/A'}
                          >
                            {emp?.fullName || 'N/A'}
                          </div>
                        </td>

                        {/* 3. LOẠI GIẤY PHÉP */}
                        <td className="py-2 px-1 whitespace-nowrap align-middle">
                          <span
                            className="inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold"
                            style={{
                              backgroundColor: meta.bgLight,
                              color: meta.textColor,
                            }}
                          >
                            {rec.type === 'annual_leave'
                              ? 'Phép năm'
                              : rec.type === 'unpaid_leave'
                                ? 'K.Lương'
                                : rec.type === 'regime_leave'
                                  ? 'Chế độ'
                                  : 'Đi muộn'}
                          </span>
                        </td>

                        {/* 4. GIẤY PHÉP */}
                        <td className="py-2 px-1 text-center whitespace-nowrap align-middle">
                          {rec.attachmentUrl ? (
                            <button
                              type="button"
                              onClick={() =>
                                onInspectAttachment(
                                  rec.attachmentUrl!,
                                  rec.attachmentTitle || `Chứng từ - ${emp?.fullName}`
                                )
                              }
                              aria-label={`Xem giấy phép của ${emp?.fullName}`}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                                hasPaper
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                              }`}
                            >
                              <FileImage className="w-3 h-3" />
                              <span>{hasPaper ? 'Đã có' : 'Chưa có'}</span>
                            </button>
                          ) : (
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                hasPaper
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-red-50 text-red-600 border border-red-200'
                              }`}
                            >
                              {hasPaper ? 'Đã có' : 'Chưa có'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>
      </div>
    </div>
  );
};
