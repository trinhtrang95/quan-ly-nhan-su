import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Pencil,
  Plus,
  UserX,
  X,
} from 'lucide-react';
import { Employee, LeaveRecord, LeaveRecordType } from '../../../types/hr';
import {
  buildCalendarDayCopyText,
  buildLeaveCalendarGrid,
  LEAVE_CALENDAR_WEEKDAYS,
  LeaveCalendarCell,
} from '../../../utils/leaveCalendarLogic';
import { formatDateVN, LEAVE_TYPE_META } from '../../../utils/hrCalculations';
import { useAttendanceSymbols } from '../../../contexts/AttendanceSymbolsContext';
import {
  getSymbolBadgeClasses,
  getSymbolColorToken,
} from '../../../utils/attendanceSymbolsLogic';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';

export interface LeaveCalendarViewProps {
  year: number;
  month: number;
  todayIso: string;
  employees: Employee[];
  records: LeaveRecord[];
  departmentFilter?: string;
  searchQuery?: string;
  isAdmin?: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToday: () => void;
  onQuickAddForDate: (dateStr: string) => void;
  onEditRecord: (rec: LeaveRecord) => void;
  onInspectAttachment: (url: string, title: string) => void;
  onShowToast?: (msg: string) => void;
}

export const LeaveCalendarView: React.FC<LeaveCalendarViewProps> = ({
  year,
  month,
  todayIso,
  employees,
  records,
  departmentFilter = 'ALL',
  searchQuery = '',
  isAdmin = true,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
  onQuickAddForDate,
  onEditRecord,
  onInspectAttachment,
  onShowToast,
}) => {
  const { getSymbolForRecord } = useAttendanceSymbols();
  const [hoveredDateStr, setHoveredDateStr] = useState<string | null>(null);
  const [selectedDetailDateStr, setSelectedDetailDateStr] = useState<
    string | null
  >(null);
  const [copiedDateStr, setCopiedDateStr] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const cells = useMemo(
    () =>
      buildLeaveCalendarGrid({
        year,
        month,
        employees,
        records,
        todayIso,
        departmentFilter,
        searchQuery,
      }),
    [year, month, employees, records, todayIso, departmentFilter, searchQuery]
  );

  const rowCount = Math.max(4, Math.ceil(cells.length / 7));

  const monthStats = useMemo(() => {
    let totalLeaveSlots = 0;
    let totalLateSlots = 0;
    for (const cell of cells) {
      if (!cell.inCurrentMonth) continue;
      totalLeaveSlots += cell.leaveEntries.length;
      totalLateSlots += cell.lateEntries.length;
    }
    return { totalLeaveSlots, totalLateSlots };
  }, [cells]);

  const selectedDetailCell = useMemo<LeaveCalendarCell | null>(() => {
    if (!selectedDetailDateStr) return null;
    return cells.find((c) => c.dateStr === selectedDetailDateStr) || null;
  }, [cells, selectedDetailDateStr]);

  const unitLabel =
    departmentFilter && departmentFilter !== 'ALL'
      ? departmentFilter
      : 'Phòng kỹ thuật';

  const handleCopyDayReport = async (cell: LeaveCalendarCell) => {
    const text = buildCalendarDayCopyText(cell, unitLabel);
    let copied = false;

    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        textarea.style.top = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedDateStr(cell.dateStr);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedDateStr((prev) => (prev === cell.dateStr ? null : prev));
        copyTimerRef.current = null;
      }, 2000);
      onShowToast?.(
        `Đã copy báo cáo quân số ngày ${formatDateVN(cell.dateStr)}`
      );
    } else {
      onShowToast?.('Không thể sao chép vào clipboard. Vui lòng thử lại.');
    }
  };

  const formattedMonthHeader = `Tháng ${String(month).padStart(2, '0')} / ${year}`;

  return (
    <div
      data-testid="leave-calendar-container"
      className="flex-1 min-h-0 flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
    >
      {/* Calendar Top Header: Left (Tháng MM / YYYY + stats) | Right (< | Hôm nay | >) */}
      <div className="h-11 px-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h2
            data-testid="leave-calendar-month-title"
            className="text-sm font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap"
          >
            {formattedMonthHeader}
          </h2>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>
              Nghỉ:{' '}
              <strong className="font-mono tabular-nums text-rose-600">
                {formatNumberVN(monthStats.totalLeaveSlots)}
              </strong>{' '}
              lượt-ngày
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>
              Đi muộn:{' '}
              <strong className="font-mono tabular-nums text-amber-700">
                {formatNumberVN(monthStats.totalLateSlots)}
              </strong>{' '}
              lượt
            </span>
          </div>
        </div>

        {/* Navigation: < | Hôm nay | > */}
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden shadow-2xs shrink-0">
          <button
            type="button"
            onClick={onPrevMonth}
            aria-label="Tháng trước"
            data-testid="leave-calendar-prev-btn"
            className="h-7 w-7 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-[#14539E] border-r border-slate-200 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onJumpToday}
            data-testid="leave-calendar-today-btn"
            className="h-7 px-3 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#14539E] border-r border-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            Hôm nay
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Tháng sau"
            data-testid="leave-calendar-next-btn"
            className="h-7 w-7 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-[#14539E] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 7-Column Weekday Header (T2 -> CN) */}
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/90 shrink-0">
        {LEAVE_CALENDAR_WEEKDAYS.map((wd, idx) => (
          <div
            key={wd.key}
            className={`py-1.5 px-2 text-center text-[11px] font-bold tracking-wide ${
              idx < 6 ? 'border-r border-slate-200/80' : ''
            } ${wd.isSunday ? 'text-rose-500' : 'text-slate-600'}`}
          >
            {wd.label}
          </div>
        ))}
      </div>

      {/* Month Grid — fills remaining height cleanly */}
      <div
        data-testid="leave-calendar-grid"
        className="flex-1 min-h-0 grid grid-cols-7"
        style={{ gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` }}
      >
        {cells.map((cell, index) => {
          const colIdx = index % 7;
          const rowIdx = Math.floor(index / 7);
          const isLastCol = colIdx === 6;
          const isLastRow = rowIdx === rowCount - 1;
          const hasEvents =
            cell.leaveEntries.length > 0 || cell.lateEntries.length > 0;
          const isFullAttendance = cell.presentCount >= cell.totalActive;
          const isHovered = hoveredDateStr === cell.dateStr && hasEvents;

          // Smart tooltip placement to prevent clipping at viewport edges
          const alignRight = colIdx >= 4;
          const openUpward = rowIdx >= rowCount - 2;

          return (
            <div
              key={cell.dateStr}
              data-testid={`calendar-day-${cell.dateStr}`}
              data-in-month={cell.inCurrentMonth ? 'true' : 'false'}
              data-search-match={cell.hasSearchMatch ? 'true' : 'false'}
              onMouseEnter={() => {
                if (hasEvents) setHoveredDateStr(cell.dateStr);
              }}
              onMouseLeave={() => {
                if (hoveredDateStr === cell.dateStr) setHoveredDateStr(null);
              }}
              onClick={() => onQuickAddForDate(cell.dateStr)}
              role="button"
              tabIndex={0}
              aria-label={`Ngày ${formatDateVN(cell.dateStr)} — bấm để tạo đơn nghỉ hoặc đi muộn`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onQuickAddForDate(cell.dateStr);
                }
              }}
              className={`group relative flex flex-col p-1.5 sm:p-2 text-left transition-colors cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#14539E] ${
                !isLastCol ? 'border-r border-slate-200/80' : ''
              } ${!isLastRow ? 'border-b border-slate-200/80' : ''} ${
                cell.hasSearchMatch
                  ? 'bg-blue-50/70 ring-2 ring-inset ring-[#14539E]/70 hover:bg-blue-50/90'
                  : !cell.inCurrentMonth
                    ? 'bg-slate-50/75 text-slate-400 hover:bg-slate-100/70'
                    : cell.isToday
                      ? 'bg-blue-50/40 hover:bg-blue-50/70'
                      : cell.isSunday
                        ? 'bg-slate-50/45 hover:bg-slate-100/60'
                        : 'bg-white hover:bg-slate-50/80'
              }`}
            >
              {/* Day Header Row: Date Number + Copy + Quick Add icon */}
              <div className="flex items-center justify-between gap-1 mb-1 shrink-0">
                <span
                  data-testid={
                    cell.isToday ? 'calendar-today-badge' : undefined
                  }
                  className={
                    cell.isToday
                      ? 'w-6 h-6 rounded-full bg-[#14539E] text-white text-xs font-bold font-mono tabular-nums inline-flex items-center justify-center shadow-xs'
                      : `text-xs font-mono tabular-nums leading-6 px-1 ${
                          !cell.inCurrentMonth
                            ? 'text-slate-400 font-normal'
                            : cell.isSunday
                              ? 'text-rose-500 font-semibold'
                              : 'text-slate-700 font-semibold'
                        }`
                  }
                >
                  {cell.day}
                </span>

                {cell.showSummary && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      data-testid={`calendar-copy-btn-${cell.dateStr}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyDayReport(cell);
                      }}
                      title={`Copy báo cáo quân số ngày ${formatDateVN(cell.dateStr)}`}
                      aria-label={`Copy báo cáo quân số ngày ${formatDateVN(cell.dateStr)}`}
                      className={`w-5 h-5 rounded-md inline-flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                        copiedDateStr === cell.dateStr
                          ? 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 opacity-100'
                          : 'text-slate-400 hover:bg-blue-50 hover:text-[#14539E] opacity-75 group-hover:opacity-100'
                      }`}
                    >
                      {copiedDateStr === cell.dateStr ? (
                        <Check className="w-3 h-3 stroke-[2.5]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>

                    <span
                      title="Tạo đơn ngày này"
                      className="opacity-0 group-hover:opacity-100 transition-opacity w-5 h-5 rounded-md bg-blue-50 text-[#14539E] inline-flex items-center justify-center shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                    </span>
                  </div>
                )}
              </div>

              {/* 3-Line Attendance Summary Content */}
              {cell.showSummary && (
                <div className="flex-1 min-h-0 flex flex-col gap-0.5 overflow-hidden">
                  {/* Line 1: Phòng kỹ thuật : presentCount/totalActive */}
                  <div
                    data-testid={`calendar-headcount-${cell.dateStr}`}
                    className={`text-[11px] font-bold leading-tight truncate tabular-nums ${
                      isFullAttendance
                        ? 'text-emerald-700'
                        : cell.leaveEntries.length >= 3
                          ? 'text-amber-700'
                          : 'text-[#14539E]'
                    }`}
                  >
                    {unitLabel} :{' '}
                    <span className="font-mono">
                      {cell.presentCount}/{cell.totalActive}
                    </span>
                  </div>

                  {/* Line 2: Nghỉ : Mai, Thép (only if leaveEntries > 0) */}
                  {cell.leaveEntries.length > 0 && (
                    <button
                      type="button"
                      data-testid={`calendar-leave-line-${cell.dateStr}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDetailDateStr(cell.dateStr);
                      }}
                      className="flex items-start gap-1 text-left rounded px-0.5 -mx-0.5 hover:bg-rose-50/90 transition-colors cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 mt-[5px]"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] text-rose-600 font-medium leading-snug line-clamp-2">
                        Nghỉ :{' '}
                        {cell.leaveEntries.map((e) => e.shortName).join(', ')}
                      </span>
                    </button>
                  )}

                  {/* Line 3: Đi muộn : Chiến (08:30), Bằng (09:00) (only if lateEntries > 0) */}
                  {cell.lateEntries.length > 0 && (
                    <button
                      type="button"
                      data-testid={`calendar-late-line-${cell.dateStr}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDetailDateStr(cell.dateStr);
                      }}
                      className="flex items-start gap-1 text-left rounded px-0.5 -mx-0.5 hover:bg-amber-50/90 transition-colors cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-[5px]"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] text-amber-700 font-medium leading-snug line-clamp-2">
                        Đi muộn :{' '}
                        {cell.lateEntries
                          .map((e) => `${e.shortName} (${e.checkInTime})`)
                          .join(', ')}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* Hover Tooltip showing full names, groups, leave types & reasons */}
              {isHovered && (
                <div
                  role="tooltip"
                  data-testid={`calendar-tooltip-${cell.dateStr}`}
                  onClick={(e) => e.stopPropagation()}
                  className={`pointer-events-none absolute z-40 w-72 rounded-xl bg-white border border-slate-200 shadow-xl p-3 text-left ${
                    alignRight ? 'right-1' : 'left-1'
                  } ${openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
                >
                  <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-900 font-mono">
                      Ngày {formatDateVN(cell.dateStr)}
                    </span>
                    <span className="text-[11px] font-bold font-mono text-emerald-700">
                      Đi làm: {cell.presentCount}/{cell.totalActive}
                    </span>
                  </div>

                  <div className="space-y-2 max-h-[360px] overflow-y-auto">
                    {cell.leaveEntries.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">
                          Nghỉ ({cell.leaveEntries.length})
                        </div>
                        {cell.leaveEntries.map((entry) => {
                          const sym = getSymbolForRecord(entry.record);
                          return (
                            <div
                              key={entry.record.id}
                              className="text-[11px] leading-snug bg-rose-50/60 border border-rose-100 rounded-lg px-2 py-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-slate-900 truncate">
                                  {entry.employee.fullName}
                                </span>
                                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                  {entry.employee.department}
                                </span>
                              </div>
                              <div className="text-[10.5px] text-rose-700 font-medium">
                                {sym.name} ({entry.record.amount} ngày)
                              </div>
                              {entry.record.reason && (
                                <div className="text-[10px] text-slate-600 truncate">
                                  Lý do: {entry.record.reason}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {cell.lateEntries.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                          Đi muộn ({cell.lateEntries.length})
                        </div>
                        {cell.lateEntries.map((entry) => (
                          <div
                            key={entry.record.id}
                            className="text-[11px] leading-snug bg-amber-50/60 border border-amber-100 rounded-lg px-2 py-1"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-slate-900 truncate">
                                {entry.employee.fullName}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                {entry.employee.department}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-amber-800 font-medium font-mono">
                              Vào lúc {entry.checkInTime} ({entry.record.amount}{' '}
                              giờ)
                            </div>
                            {entry.record.reason && (
                              <div className="text-[10px] text-slate-600 truncate">
                                Lý do: {entry.record.reason}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Day Detail Modal (opened when clicking the Nghỉ / Đi muộn line in a day cell) */}
      {selectedDetailCell && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="calendar-day-detail-title"
          data-testid="calendar-day-detail-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedDetailDateStr(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3
                  id="calendar-day-detail-title"
                  className="text-sm font-bold text-slate-900"
                >
                  Chi tiết nghỉ phép &amp; đi muộn —{' '}
                  <span className="font-mono text-[#14539E]">
                    {formatDateVN(selectedDetailCell.dateStr)}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {unitLabel}: {selectedDetailCell.presentCount}/
                  {selectedDetailCell.totalActive} đi làm ·{' '}
                  {selectedDetailCell.leaveEntries.length} nghỉ ·{' '}
                  {selectedDetailCell.lateEntries.length} đi muộn
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailDateStr(null)}
                aria-label="Đóng chi tiết ngày"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {selectedDetailCell.leaveEntries.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700">
                    <UserX className="w-3.5 h-3.5" />
                    <span>
                      Danh sách nghỉ ({selectedDetailCell.leaveEntries.length})
                    </span>
                  </div>
                  <div className="space-y-2">
                    {selectedDetailCell.leaveEntries.map((entry) => {
                      const sym = getSymbolForRecord(entry.record);
                      const colorToken = getSymbolColorToken(sym.color);
                      const meta =
                        LEAVE_TYPE_META[entry.record.type as LeaveRecordType];
                      return (
                        <div
                          key={entry.record.id}
                          className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-900">
                                {entry.employee.fullName}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500">
                                ({entry.employee.employeeCode} ·{' '}
                                {entry.employee.department})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold leading-none ${getSymbolBadgeClasses(
                                  sym,
                                  true
                                )}`}
                              >
                                {sym.code}
                              </span>
                              <span
                                className={`text-xs font-semibold ${colorToken.textClass}`}
                              >
                                {sym.name}
                              </span>
                              <span className="text-xs font-mono font-bold text-slate-700">
                                · {entry.record.amount} {meta?.unit || 'ngày'}
                              </span>
                            </div>
                            {entry.record.reason && (
                              <div className="text-xs text-slate-600">
                                Lý do: {entry.record.reason}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {entry.record.attachmentUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectAttachment(
                                    entry.record.attachmentUrl!,
                                    entry.record.attachmentTitle ||
                                      `Giấy phép - ${entry.employee.fullName}`
                                  )
                                }
                                title="Xem ảnh giấy phép"
                                aria-label={`Xem ảnh giấy phép của ${entry.employee.fullName}`}
                                className="p-1.5 rounded-md border border-slate-200 bg-white text-[#14539E] hover:bg-blue-50 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDetailDateStr(null);
                                  onEditRecord(entry.record);
                                }}
                                title="Chỉnh sửa đơn"
                                aria-label={`Chỉnh sửa đơn của ${entry.employee.fullName}`}
                                className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-[#14539E] hover:bg-blue-50 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedDetailCell.lateEntries.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700">
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      Danh sách đi muộn ({selectedDetailCell.lateEntries.length}
                      )
                    </span>
                  </div>
                  <div className="space-y-2">
                    {selectedDetailCell.lateEntries.map((entry) => (
                      <div
                        key={entry.record.id}
                        className="p-3 rounded-lg border border-amber-200/80 bg-amber-50/40 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900">
                              {entry.employee.fullName}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              ({entry.employee.employeeCode} ·{' '}
                              {entry.employee.department})
                            </span>
                          </div>
                          <div className="text-xs font-mono font-semibold text-amber-800">
                            Giờ vào: {entry.checkInTime} (muộn{' '}
                            {entry.record.amount} giờ)
                          </div>
                          {entry.record.reason && (
                            <div className="text-xs text-slate-600">
                              Lý do: {entry.record.reason}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {entry.record.attachmentUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                onInspectAttachment(
                                  entry.record.attachmentUrl!,
                                  entry.record.attachmentTitle ||
                                    `Giấy phép - ${entry.employee.fullName}`
                                )
                              }
                              title="Xem ảnh giấy phép"
                              aria-label={`Xem ảnh giấy phép của ${entry.employee.fullName}`}
                              className="p-1.5 rounded-md border border-slate-200 bg-white text-[#14539E] hover:bg-blue-50 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDetailDateStr(null);
                                onEditRecord(entry.record);
                              }}
                              title="Chỉnh sửa đơn"
                              aria-label={`Chỉnh sửa đơn của ${entry.employee.fullName}`}
                              className="p-1.5 rounded-md border border-slate-200 bg-white text-slate-600 hover:text-[#14539E] hover:bg-blue-50 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetDate = selectedDetailCell.dateStr;
                    setSelectedDetailDateStr(null);
                    onQuickAddForDate(targetDate);
                  }}
                  className="h-8 px-3 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>+ Tạo đơn ngày {formatDateVN(selectedDetailCell.dateStr)}</span>
                </button>
                <button
                  type="button"
                  data-testid="calendar-modal-copy-btn"
                  onClick={() => void handleCopyDayReport(selectedDetailCell)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    copiedDateStr === selectedDetailCell.dateStr
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-white hover:bg-blue-50 hover:text-[#14539E] text-slate-700'
                  }`}
                >
                  {copiedDateStr === selectedDetailCell.dateStr ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedDateStr === selectedDetailCell.dateStr
                      ? 'Đã copy'
                      : 'Copy báo cáo'}
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailDateStr(null)}
                className="h-8 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
