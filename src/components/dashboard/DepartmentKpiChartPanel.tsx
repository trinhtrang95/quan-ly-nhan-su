import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  formatKpiNumberVN,
  WorkHoursBreakdownRow,
  WorkHoursMetrics,
  WorkHoursThresholds,
} from '../../utils/departmentKpiLogic';
import { DepartmentEmployeeSubtable } from './DepartmentEmployeeSubtable';

interface DepartmentKpiChartPanelProps {
  byDepartment: WorkHoursBreakdownRow[];
  overall: WorkHoursMetrics;
  thresholds: WorkHoursThresholds;
  expandedDepts: Record<string, boolean>;
  onToggleDept: (deptKey: string) => void;
}

export const DepartmentKpiChartPanel: React.FC<DepartmentKpiChartPanelProps> = ({
  byDepartment,
  overall,
  thresholds,
  expandedDepts,
  onToggleDept,
}) => {
  const [hoveredDeptKey, setHoveredDeptKey] = useState<string | null>(null);

  const thresholdPos = Math.max(0, Math.min(100, thresholds.adminMinPct));

  const renderStackedBarRow = (
    item: WorkHoursMetrics & {
      key: string;
      label: string;
      thresholds?: WorkHoursThresholds;
    },
    options: {
      isTotal?: boolean;
      isExpanded?: boolean;
      canExpand?: boolean;
    } = {}
  ) => {
    const { isTotal = false, isExpanded = false, canExpand = false } = options;
    const rowThresholds = isTotal ? thresholds : item.thresholds ?? thresholds;
    const rowThresholdPos = Math.max(0, Math.min(100, rowThresholds.adminMinPct));
    const hasHours = item.totalHours > 0;
    const hasViolation =
      item.adminAlert ||
      item.ot150Alert ||
      item.ot200Alert ||
      item.ot150RemainingRawHours < 0 ||
      item.ot200RemainingRawHours < 0;
    const isHovered = hoveredDeptKey === item.key;

    // Use exact converted hour ratios so 0h segments never produce floating-point slivers
    const w100 =
      hasHours && item.adminHours > 0
        ? (item.adminHours / item.totalHours) * 100
        : 0;
    const w150 =
      hasHours && item.ot150Hours > 0
        ? (item.ot150Hours / item.totalHours) * 100
        : 0;
    const w200 =
      hasHours && item.ot200Hours > 0
        ? (item.ot200Hours / item.totalHours) * 100
        : 0;

    return (
      <div
        className={`relative grid grid-cols-1 md:grid-cols-[270px_1fr_88px] items-center gap-2.5 md:gap-3 px-4 py-2.5 transition-colors ${
          isTotal
            ? 'bg-blue-50/75 border-t-2 border-blue-200'
            : canExpand
              ? isExpanded
                ? 'bg-blue-50/50 hover:bg-blue-50/70 cursor-pointer'
                : 'hover:bg-slate-50/90 cursor-pointer'
              : ''
        }`}
        data-testid={
          isTotal ? 'kpi-chart-total-row' : `kpi-chart-row-${item.key}`
        }
        onClick={canExpand ? () => onToggleDept(item.key) : undefined}
      >
        {/* Left column: Group name + employee count + Status badge */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          {canExpand ? (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-label={`Xem chi tiết nhân sự nhóm ${item.label}`}
              data-testid={`kpi-chart-toggle-${item.key}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleDept(item.key);
              }}
              className="inline-flex items-center gap-1.5 min-w-0 text-left cursor-pointer group"
            >
              {isExpanded ? (
                <ChevronDown className="w-4 h-4 text-[#14539E] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#14539E] shrink-0" />
              )}
              <span className="text-xs font-bold text-slate-800 group-hover:text-[#14539E] truncate">
                {item.label}
              </span>
              <span className="text-[11px] font-mono font-medium text-slate-400 shrink-0">
                ({item.employeeCount})
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-[#14539E] whitespace-nowrap">
                {item.label}
              </span>
              <span className="text-[11px] font-mono font-bold text-[#14539E]/80 shrink-0">
                ({item.employeeCount})
              </span>
            </div>
          )}

          {!hasHours ? (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10.5px] font-medium bg-slate-100 text-slate-400 border border-slate-200 shrink-0">
              —
            </span>
          ) : hasViolation ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              Vượt ngưỡng
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              Đạt
            </span>
          )}
        </div>

        {/* Middle column: Horizontal 100% Stacked Bar + 65% dashed marker + Hover Tooltip */}
        <div
          className="relative"
          data-testid={
            isTotal ? 'kpi-chart-bar-TOTAL' : `kpi-chart-bar-${item.key}`
          }
          onMouseEnter={() => setHoveredDeptKey(item.key)}
          onMouseLeave={() =>
            setHoveredDeptKey((prev) => (prev === item.key ? null : prev))
          }
        >
          <div className="relative h-8 w-full rounded-lg bg-slate-100 border border-slate-200/80 overflow-hidden flex">
            {hasHours ? (
              <>
                {/* Hành chính 100% (#14539E) */}
                {w100 > 0 && (
                  <div
                    style={{ width: `${w100}%` }}
                    className="h-full bg-[#14539E] text-white flex items-center justify-center text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap overflow-hidden transition-all"
                  >
                    {w100 >= 16 ? (
                      <span className="px-1.5">
                        {formatKpiNumberVN(item.adminPct, 1)}% (
                        {formatKpiNumberVN(item.adminHours, 1)}h)
                      </span>
                    ) : w100 >= 7 ? (
                      <span className="px-1">
                        {formatKpiNumberVN(item.adminPct, 1)}%
                      </span>
                    ) : null}
                  </div>
                )}

                {/* Tăng ca 150% (#F59E0B) */}
                {w150 > 0 && (
                  <div
                    style={{ width: `${w150}%` }}
                    className="h-full bg-[#F59E0B] text-white flex items-center justify-center text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap overflow-hidden transition-all border-l border-white/30"
                  >
                    {w150 >= 16 ? (
                      <span className="px-1.5">
                        {formatKpiNumberVN(item.ot150Pct, 1)}% (
                        {formatKpiNumberVN(item.ot150Hours, 1)}h)
                      </span>
                    ) : w150 >= 7 ? (
                      <span className="px-1">
                        {formatKpiNumberVN(item.ot150Pct, 1)}%
                      </span>
                    ) : null}
                  </div>
                )}

                {/* Tăng ca 200% (#E11D48) */}
                {w200 > 0 && (
                  <div
                    style={{ width: `${w200}%` }}
                    className="h-full bg-[#E11D48] text-white flex items-center justify-center text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap overflow-hidden transition-all border-l border-white/30"
                  >
                    {w200 >= 16 ? (
                      <span className="px-1.5">
                        {formatKpiNumberVN(item.ot200Pct, 1)}% (
                        {formatKpiNumberVN(item.ot200Hours, 1)}h)
                      </span>
                    ) : w200 >= 7 ? (
                      <span className="px-1">
                        {formatKpiNumberVN(item.ot200Pct, 1)}%
                      </span>
                    ) : null}
                  </div>
                )}
              </>
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-400">
                Chưa phát sinh giờ làm việc
              </div>
            )}

            {/* Vertical dashed marker at this row's HC threshold */}
            <div
              aria-hidden="true"
              style={{ left: `${rowThresholdPos}%` }}
              className="absolute inset-y-0 w-0 border-l-[1.5px] border-dashed border-slate-900/70 shadow-[0_0_0_1px_rgba(255,255,255,0.45)] pointer-events-none z-10"
            />
          </div>

          {/* Interactive Hover Tooltip (anchored above bar so expanded table below stays unobstructed) */}
          {isHovered && (
            <div
              role="tooltip"
              data-testid={`kpi-chart-tooltip-${item.key}`}
              className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 z-30 w-max max-w-[340px] rounded-xl bg-slate-900 text-white px-3 py-2.5 shadow-xl border border-slate-700 text-[11px] pointer-events-none"
            >
              <div className="font-bold text-xs text-white mb-1.5 flex items-center justify-between gap-4 border-b border-slate-700/80 pb-1">
                <span>{item.label}</span>
                <span className="font-mono text-blue-300">
                  {formatKpiNumberVN(item.totalHours, 1)}h quy đổi
                </span>
              </div>
              <div className="space-y-1 font-mono tabular-nums">
                <div className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 font-sans text-slate-200">
                    <span className="w-2 h-2 rounded-xs bg-[#14539E] ring-1 ring-white/40" />
                    Hành chính (×1.0):
                  </span>
                  <span
                    className={
                      item.adminAlert ? 'text-rose-300 font-bold' : 'text-white'
                    }
                  >
                    {formatKpiNumberVN(item.adminHours, 1)}h (
                    {formatKpiNumberVN(item.adminPct, 1)}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 font-sans text-slate-200">
                    <span className="w-2 h-2 rounded-xs bg-[#F59E0B]" />
                    Tăng ca 150% (×1.5):
                  </span>
                  <span
                    className={
                      item.ot150Alert ? 'text-rose-300 font-bold' : 'text-white'
                    }
                  >
                    {formatKpiNumberVN(item.ot150RawHours, 1)}h →{' '}
                    {formatKpiNumberVN(item.ot150Hours, 1)}h (
                    {formatKpiNumberVN(item.ot150Pct, 1)}%)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="inline-flex items-center gap-1.5 font-sans text-slate-200">
                    <span className="w-2 h-2 rounded-xs bg-[#E11D48]" />
                    Tăng ca 200% (×2.0):
                  </span>
                  <span
                    className={
                      item.ot200Alert ? 'text-rose-300 font-bold' : 'text-white'
                    }
                  >
                    {formatKpiNumberVN(item.ot200RawHours, 1)}h →{' '}
                    {formatKpiNumberVN(item.ot200Hours, 1)}h (
                    {formatKpiNumberVN(item.ot200Pct, 1)}%)
                  </span>
                </div>
              </div>
              <div
                data-testid={`kpi-chart-tooltip-target-${item.key}`}
                className="mt-1.5 pt-1 border-t border-slate-700/80 text-[10.5px] font-mono tabular-nums text-blue-200"
              >
                {isTotal ? 'Mục tiêu chung: ' : 'Mục tiêu nhóm: '}
                HC ≥ {formatKpiNumberVN(rowThresholds.adminMinPct, 1)}% • 150% ≤{' '}
                {formatKpiNumberVN(rowThresholds.ot150MaxPct, 1)}% • 200% ≤{' '}
                {formatKpiNumberVN(rowThresholds.ot200MaxPct, 1)}%
              </div>
              {item.fullPeriodStandardAdminHours > 0 && (
                <div className="mt-1.5 pt-1 border-t border-slate-700/80 text-[10.5px] font-mono tabular-nums space-y-0.5">
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-sans text-slate-300">Hạn mức OT 150%:</span>
                    <span
                      className={
                        item.ot150RemainingRawHours < 0
                          ? 'text-rose-300 font-bold'
                          : 'text-emerald-300 font-semibold'
                      }
                    >
                      {item.ot150RemainingRawHours < 0
                        ? `Vượt +${formatKpiNumberVN(Math.abs(item.ot150RemainingRawHours), 1)}h`
                        : `Còn +${formatKpiNumberVN(item.ot150RemainingRawHours, 1)}h`}{' '}
                      / {formatKpiNumberVN(item.ot150BudgetRawHours, 1)}h
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-sans text-slate-300">Hạn mức OT 200%:</span>
                    <span
                      className={
                        item.ot200RemainingRawHours < 0
                          ? 'text-rose-300 font-bold'
                          : 'text-emerald-300 font-semibold'
                      }
                    >
                      {item.ot200RemainingRawHours < 0
                        ? `Vượt +${formatKpiNumberVN(Math.abs(item.ot200RemainingRawHours), 1)}h`
                        : `Còn +${formatKpiNumberVN(item.ot200RemainingRawHours, 1)}h`}{' '}
                      / {formatKpiNumberVN(item.ot200BudgetRawHours, 1)}h
                    </span>
                  </div>
                </div>
              )}
              {(item.unpaidRegimeDeductedHours > 0 ||
                item.lateOtOffsetHours > 0) && (
                <div className="mt-1.5 pt-1 border-t border-slate-700/80 text-[10.5px] text-amber-300 font-sans">
                  {[
                    item.unpaidRegimeDeductedHours > 0
                      ? `Trừ KL/CĐ: ${formatKpiNumberVN(
                          item.unpaidRegimeDeductedHours,
                          1
                        )}h`
                      : '',
                    item.lateOtOffsetHours > 0
                      ? `Bù muộn–OT: ${formatKpiNumberVN(
                          item.lateOtOffsetHours,
                          1
                        )}h`
                      : '',
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right column: Total converted hours */}
        <div className="text-right font-mono font-extrabold text-[#14539E] text-xs tabular-nums whitespace-nowrap">
          {formatKpiNumberVN(item.totalHours, 1)}h
        </div>
      </div>
    );
  };

  return (
    <div data-testid="kpi-department-chart" className="divide-y divide-slate-200">
      {/* Legend + Scale Header */}
      <div className="px-4 py-2.5 bg-white flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <span className="w-3 h-3 rounded-xs bg-[#14539E] inline-block" />
              Hành chính (100%)
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <span className="w-3 h-3 rounded-xs bg-[#F59E0B] inline-block" />
              Tăng ca 150% (×1.5)
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <span className="w-3 h-3 rounded-xs bg-[#E11D48] inline-block" />
              Tăng ca 200% (×2.0)
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <span className="w-0 h-3.5 border-l-2 border-dashed border-slate-900 inline-block" />
              Mốc chuẩn HC {formatKpiNumberVN(thresholds.adminMinPct, 1)}%
            </span>
          </div>
          <span className="text-slate-400">
            Di chuột vào thanh để xem giờ gốc &amp; quy đổi
          </span>
        </div>

        {/* Aligned Scale Ruler matching the 3-column grid */}
        <div className="hidden md:grid grid-cols-[270px_1fr_88px] items-center gap-3 pt-1">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Nhóm / Trạng thái
          </div>
          <div className="relative h-4 text-[10px] font-mono text-slate-400">
            <span className="absolute left-0">0%</span>
            <span
              style={{ left: `${thresholdPos}%` }}
              className="absolute -translate-x-1/2 font-bold text-slate-800 bg-slate-100 px-1 rounded"
            >
              {formatKpiNumberVN(thresholds.adminMinPct, 1)}%
            </span>
            <span className="absolute right-0">100%</span>
          </div>
          <div className="text-right text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Tổng quy đổi
          </div>
        </div>
      </div>

      {byDepartment.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          Chưa có dữ liệu quỹ giờ làm việc cho kỳ đã chọn.
        </div>
      ) : (
        <>
          {byDepartment.map((dept) => {
            const isExpanded = Boolean(expandedDepts[dept.key]);
            return (
              <div key={dept.key}>
                {renderStackedBarRow(dept, {
                  isExpanded,
                  canExpand: true,
                })}
                {isExpanded && (
                  <div
                    data-testid={`kpi-dept-employees-${dept.key}`}
                    className="bg-slate-50/90 p-3 border-t border-b border-blue-200"
                  >
                    <DepartmentEmployeeSubtable dept={dept} />
                  </div>
                )}
              </div>
            );
          })}

          {renderStackedBarRow(
            {
              ...overall,
              key: 'TOTAL',
              label: 'TỔNG CỘNG BỘ PHẬN',
            },
            { isTotal: true }
          )}
        </>
      )}
    </div>
  );
};
