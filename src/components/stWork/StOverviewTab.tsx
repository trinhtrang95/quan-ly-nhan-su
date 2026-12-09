import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Minus,
  TrendingDown,
} from 'lucide-react';
import { CompanyDepartment, DepartmentGroup } from '../../types/hr';
import {
  DEFAULT_COMPANY_DEPARTMENTS,
  getCachedStChangeRequests,
  getCachedStCustomerQuotes,
  getCachedStNewProductStatuses,
  getCachedStPriceAdjustmentCategories,
  getCachedStPriceAdjustments,
  getCachedStProducts,
  mergeCompanyDepartmentOptions,
  ST_CACHE_KEYS,
  StPriceAdjustment,
  subscribeStWorkCache,
} from '../../services/stWorkService';
import {
  computeStPriceAdjustmentPeriodAnalytics,
  formatAdjustmentDecimalVN,
  formatAdjustmentPercentVN,
  ST_PRICE_ADJUSTMENT_CATEGORIES,
} from '../../utils/stPriceAdjustmentsLogic';
import {
  computeStOverviewMetrics,
  formatNumberVN,
  formatStDateVN,
  getLocalYearMonth,
  mergeProductsWithStatus,
  resolveOverviewPeriodRange,
  ST_STATUS_BADGE_META,
  StChangeRequest,
  StCustomerQuote,
  StOverviewPeriodMode,
  StProductWithStatus,
  StWorkSubTab,
} from '../../utils/stWorkLogic';
import { StandardPageToolbar } from '../common/StandardPageToolbar';

export interface StOverviewTabProps {
  productsWithStatus: StProductWithStatus[];
  changeRequests: StChangeRequest[];
  customerQuotes: StCustomerQuote[];
  priceAdjustments?: StPriceAdjustment[];
  priceAdjustmentCategories?: string[];
  companyDepartments?: CompanyDepartment[];
  groups?: DepartmentGroup[];
  isLoading: boolean;
  onNavigateTab: (tab: StWorkSubTab) => void;
}

export const StOverviewTab: React.FC<StOverviewTabProps> = ({
  productsWithStatus: propProductsWithStatus,
  changeRequests: propChangeRequests,
  customerQuotes: propCustomerQuotes,
  priceAdjustments: propPriceAdjustments = [],
  priceAdjustmentCategories: propCategories = [...ST_PRICE_ADJUSTMENT_CATEGORIES],
  companyDepartments = DEFAULT_COMPANY_DEPARTMENTS,
  isLoading,
  onNavigateTab,
}) => {
  const [cachedFallback, setCachedFallback] = useState(() => ({
    productsWithStatus: mergeProductsWithStatus(
      getCachedStProducts('full') ?? getCachedStProducts('summary') ?? [],
      getCachedStNewProductStatuses('full') ??
        getCachedStNewProductStatuses('price_summary') ??
        []
    ),
    changeRequests: getCachedStChangeRequests() ?? [],
    customerQuotes: getCachedStCustomerQuotes() ?? [],
    priceAdjustments: getCachedStPriceAdjustments() ?? [],
    priceAdjustmentCategories: getCachedStPriceAdjustmentCategories(),
  }));

  useEffect(() => {
    const syncFromCache = () => {
      setCachedFallback({
        productsWithStatus: mergeProductsWithStatus(
          getCachedStProducts('full') ?? getCachedStProducts('summary') ?? [],
          getCachedStNewProductStatuses('full') ??
            getCachedStNewProductStatuses('price_summary') ??
            []
        ),
        changeRequests: getCachedStChangeRequests() ?? [],
        customerQuotes: getCachedStCustomerQuotes() ?? [],
        priceAdjustments: getCachedStPriceAdjustments() ?? [],
        priceAdjustmentCategories: getCachedStPriceAdjustmentCategories(),
      });
    };
    const unsubs = [
      subscribeStWorkCache(ST_CACHE_KEYS.PRODUCTS_FULL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.PRODUCTS_SUMMARY, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.STATUSES_FULL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.CHANGE_REQUESTS_ALL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.CUSTOMER_QUOTES_ALL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.PRICE_ADJUSTMENTS_ALL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.PRICE_CATEGORIES, syncFromCache),
    ];
    return () => unsubs.forEach((off) => off());
  }, []);

  const productsWithStatus =
    propProductsWithStatus.length > 0
      ? propProductsWithStatus
      : cachedFallback.productsWithStatus;
  const changeRequests =
    propChangeRequests.length > 0
      ? propChangeRequests
      : cachedFallback.changeRequests;
  const customerQuotes =
    propCustomerQuotes.length > 0
      ? propCustomerQuotes
      : cachedFallback.customerQuotes;
  const priceAdjustments =
    propPriceAdjustments.length > 0
      ? propPriceAdjustments
      : cachedFallback.priceAdjustments;
  const priceAdjustmentCategories =
    propCategories.length > 0
      ? propCategories
      : cachedFallback.priceAdjustmentCategories;

  const showPlaceholder =
    isLoading &&
    productsWithStatus.length === 0 &&
    changeRequests.length === 0 &&
    customerQuotes.length === 0 &&
    priceAdjustments.length === 0;

  const initialYM = useMemo(() => getLocalYearMonth(), []);
  const [periodMode, setPeriodMode] = useState<StOverviewPeriodMode>('last_month');
  const [customYear, setCustomYear] = useState<number>(initialYM.year);
  const [customMonth, setCustomMonth] = useState<number>(initialYM.month);

  const periodRange = useMemo(
    () => resolveOverviewPeriodRange(periodMode, customYear, customMonth),
    [periodMode, customYear, customMonth]
  );

  const departmentNames = useMemo(
    () =>
      mergeCompanyDepartmentOptions(
        companyDepartments,
        changeRequests.map((r) => r.department)
      ),
    [companyDepartments, changeRequests]
  );

  const metrics = useMemo(
    () =>
      computeStOverviewMetrics({
        productsWithStatus,
        changeRequests,
        quotes: customerQuotes,
        departments: departmentNames,
        currentStart: periodRange.currentStart,
        currentEnd: periodRange.currentEnd,
        prevStart: periodRange.prevStart,
        prevEnd: periodRange.prevEnd,
      }),
    [
      productsWithStatus,
      changeRequests,
      customerQuotes,
      departmentNames,
      periodRange,
    ]
  );

  const adjAnalytics = useMemo(
    () =>
      computeStPriceAdjustmentPeriodAnalytics({
        adjustments: priceAdjustments,
        currentStart: periodRange.currentStart,
        currentEnd: periodRange.currentEnd,
        prevStart: periodRange.prevStart,
        prevEnd: periodRange.prevEnd,
        configuredCategories: priceAdjustmentCategories,
      }),
    [priceAdjustments, priceAdjustmentCategories, periodRange]
  );

  const yearOptions = useMemo(() => {
    const start = Math.min(2024, initialYM.year - 2);
    const end = Math.max(2028, initialYM.year + 2);
    const arr: number[] = [];
    for (let y = start; y <= end; y++) arr.push(y);
    return arr;
  }, [initialYM.year]);

  return (
    <div className="space-y-3">
      {/* Tier 2: Standard 1-Row Toolbar */}
      <StandardPageToolbar
        dataTestId="st-overview-toolbar"
        leftControls={
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Kỳ xem: <strong className="text-[#14539E]">{periodRange.currentLabel}</strong>{' '}
            <span className="text-slate-400">
              ({formatStDateVN(periodRange.currentStart)} – {formatStDateVN(periodRange.currentEnd)})
            </span>{' '}
            <span className="hidden sm:inline text-slate-500">
              • So sánh với {periodRange.prevLabel}
            </span>
          </div>
        }
        rightActions={
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg h-8">
              <button
                type="button"
                onClick={() => setPeriodMode('last_month')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'last_month'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tháng vừa rồi
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('this_month')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'this_month'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tháng này
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('custom')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'custom'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tùy chỉnh
              </button>
            </div>

            {periodMode === 'custom' && (
              <div className="inline-flex items-center gap-1.5">
                <select
                  value={customMonth}
                  onChange={(e) => setCustomMonth(Number(e.target.value))}
                  aria-label="Chọn tháng xem tổng quan"
                  className="h-8 px-2.5 text-xs font-mono font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      Tháng {String(m).padStart(2, '0')}
                    </option>
                  ))}
                </select>
                <select
                  value={customYear}
                  onChange={(e) => setCustomYear(Number(e.target.value))}
                  aria-label="Chọn năm xem tổng quan"
                  className="h-8 px-2.5 text-xs font-mono font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        }
      />

      {/* 4 Main KPI Stat Blocks */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* KPI 1: Đơn giá mới hoàn thành */}
        <button
          type="button"
          onClick={() => onNavigateTab('new_products')}
          className="text-left bg-white border border-slate-200 hover:border-[#14539E]/50 rounded-xl p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Đơn giá mới hoàn thành
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                {showPlaceholder ? '—' : formatNumberVN(metrics.completedInPeriodCount)}
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 font-mono tabular-nums">
              Tháng trước: {formatNumberVN(metrics.completedInPrevPeriodCount)}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                metrics.completedDelta > 0
                  ? 'text-emerald-700'
                  : metrics.completedDelta < 0
                  ? 'text-rose-600'
                  : 'text-slate-500'
              }`}
            >
              {metrics.completedDelta > 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : metrics.completedDelta < 0 ? (
                <ArrowDownRight className="w-3.5 h-3.5" />
              ) : (
                <Minus className="w-3.5 h-3.5" />
              )}
              {metrics.completedDelta > 0
                ? `+${formatNumberVN(metrics.completedDelta)}`
                : formatNumberVN(metrics.completedDelta)}{' '}
              so với tháng trước
            </span>
          </div>
        </button>

        {/* KPI 2: Mã hàng đang làm */}
        <button
          type="button"
          onClick={() => onNavigateTab('new_products')}
          className="text-left bg-white border border-slate-200 hover:border-[#14539E]/50 rounded-xl p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Mã hàng đang làm
              </div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
                {showPlaceholder ? '—' : formatNumberVN(metrics.inProgressTotalCount)}
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px]">
            {metrics.pendingStepCounts.map((step) => (
              <div
                key={step.stepKey}
                className="flex items-center justify-between gap-2 text-slate-600"
              >
                <span className="leading-snug">{step.waitingLabel}</span>
                <span
                  className={`font-mono font-bold tabular-nums shrink-0 ${
                    step.count > 0 ? 'text-amber-700' : 'text-slate-400'
                  }`}
                >
                  {formatNumberVN(step.count)}
                </span>
              </div>
            ))}
          </div>
        </button>

        {/* KPI 3: Thời gian xử lý trung bình (Ngày) */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Thời gian xử lý trung bình (Ngày)
              </div>
              <div className="text-2xl font-bold text-[#14539E] font-mono tabular-nums mt-1.5">
                {showPlaceholder
                  ? '—'
                  : metrics.avgCompletionDaysInPeriod !== null
                  ? `${formatNumberVN(metrics.avgCompletionDaysInPeriod)} ngày`
                  : '—'}
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>Lũy kế toàn bộ mã hoàn thành:</span>
            <span className="font-mono font-semibold text-slate-700 tabular-nums">
              {metrics.avgCompletionDaysAllCompleted !== null
                ? `${formatNumberVN(metrics.avgCompletionDaysAllCompleted)} ngày`
                : 'Chưa có dữ liệu'}
            </span>
          </div>
        </div>

        {/* KPI 4: Phiếu yêu cầu tiếp nhận trong kỳ */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                Phiếu yêu cầu tiếp nhận trong kỳ
              </div>
              <div className="flex items-baseline gap-2 mt-1.5">
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                  {showPlaceholder ? '—' : formatNumberVN(metrics.requestsInPeriodCount)}
                </div>
                {!showPlaceholder && (
                  <span className="text-[11px] font-medium text-slate-500">
                    hạng mục ({formatNumberVN(metrics.requestsUniqueInPeriodCount)} tờ phiếu)
                  </span>
                )}
              </div>
            </div>
            <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 font-mono tabular-nums">
              Tháng trước: {formatNumberVN(metrics.requestsInPrevPeriodCount)} mục (
              {formatNumberVN(metrics.requestsUniqueInPrevPeriodCount)} tờ)
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('change_requests')}
              className="font-semibold text-[#14539E] hover:underline cursor-pointer"
            >
              Xem chi tiết
            </button>
          </div>
        </div>
      </div>

      {/* Quick Summary Block: Điều chỉnh đơn giá (A2+) */}
      <button
        type="button"
        data-testid="st-overview-price-adjustments-card"
        onClick={() => onNavigateTab('price_adjustments')}
        className="w-full text-left bg-white border border-slate-200 hover:border-[#14539E]/50 rounded-xl px-4 py-3 transition-colors cursor-pointer flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#14539E] border border-blue-200 flex items-center justify-center shrink-0">
            <TrendingDown className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900">
              Điều chỉnh đơn giá (A2+) — {periodRange.currentLabel}
            </div>
            <div className="text-[11px] text-slate-500">
              Kỳ trước: {formatNumberVN(adjAnalytics.prevTotalCount)} mã ·{' '}
              {adjAnalytics.countDelta > 0
                ? `+${formatNumberVN(adjAnalytics.countDelta)}`
                : formatNumberVN(adjAnalytics.countDelta)}{' '}
              so với kỳ trước
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5 text-slate-700">
            <span>Tổng mã điều chỉnh:</span>
            <strong
              data-testid="st-overview-pa-total"
              className="font-mono font-bold text-[#14539E] tabular-nums"
            >
              {showPlaceholder ? '—' : formatNumberVN(adjAnalytics.totalCount)}
            </strong>
            <span className="text-[11px] text-slate-400 font-mono">
              ({formatNumberVN(adjAnalytics.uniqueProductCount)} SP)
            </span>
          </div>

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold tabular-nums">
            <span>Giảm giá:</span>
            <strong data-testid="st-overview-pa-dec" className="font-mono">
              {showPlaceholder ? '—' : formatNumberVN(adjAnalytics.decreaseCount)}
            </strong>
          </span>

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-semibold tabular-nums">
            <span>Tăng giá:</span>
            <strong data-testid="st-overview-pa-inc" className="font-mono">
              {showPlaceholder ? '—' : formatNumberVN(adjAnalytics.increaseCount)}
            </strong>
          </span>

          <div className="inline-flex items-center gap-1.5 text-slate-700">
            <span>Biến động tổng:</span>
            <strong
              data-testid="st-overview-pa-rate"
              className={`font-mono font-bold tabular-nums ${
                adjAnalytics.totalChangeRatePercent < -0.001
                  ? 'text-emerald-700'
                  : adjAnalytics.totalChangeRatePercent > 0.001
                  ? 'text-rose-600'
                  : 'text-slate-700'
              }`}
            >
              {showPlaceholder
                ? '—'
                : formatAdjustmentPercentVN(
                    adjAnalytics.totalChangeRatePercent,
                    { signed: true }
                  )}
            </strong>
            <span className="hidden xl:inline text-[11px] font-mono text-slate-400">
              ({formatAdjustmentDecimalVN(adjAnalytics.totalOldPrice)} →{' '}
              {formatAdjustmentDecimalVN(adjAnalytics.totalNewPrice)})
            </span>
          </div>

          <span className="text-xs font-semibold text-[#14539E]">
            Xem chi tiết
          </span>
        </div>
      </button>

      {/* Bottom Analytical Row: Tình hình xử lý Phiếu yêu cầu (Theo Bộ phận & Tình trạng) + Báo giá khách hàng */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Phân bổ theo Bộ phận YC */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800">
              Phiếu yêu cầu theo Bộ phận YC ({periodRange.currentLabel})
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {formatNumberVN(metrics.requestsInPeriodCount)} mục ·{' '}
              {formatNumberVN(metrics.requestsUniqueInPeriodCount)} tờ
            </span>
          </div>
          <div className="p-3 overflow-y-auto max-h-80 divide-y divide-slate-100">
            {metrics.requestsByDepartment.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Chưa có bộ phận hoặc phiếu yêu cầu nào trong kỳ.
              </div>
            ) : (
              metrics.requestsByDepartment.map((item) => (
                <div
                  key={item.department}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-slate-700 truncate">
                    {item.department}
                  </span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatNumberVN(item.count)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Phân bổ theo Tình trạng xử lý */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800">
              Phiếu yêu cầu theo Tình trạng xử lý
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              3 trạng thái
            </span>
          </div>
          <div className="p-3 space-y-2">
            {metrics.requestsByStatus.map((item) => {
              const badge = ST_STATUS_BADGE_META[item.status];
              return (
                <div
                  key={item.status}
                  className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-b-0"
                >
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.bgClass} ${badge.textClass} ${badge.borderClass}`}
                  >
                    {item.status}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                    {formatNumberVN(item.count)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Thẻ tóm tắt Báo giá khách hàng */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between">
          <div>
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800">
                Báo giá khách hàng
              </h3>
              <FileSpreadsheet className="w-4 h-4 text-[#14539E]" />
            </div>
            <div className="p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-slate-500">Đã báo giá / Còn lại</span>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                  <span className="text-emerald-700">
                    {formatNumberVN(metrics.quotesQuotedCount)}
                  </span>
                  <span className="text-slate-400 mx-1">/</span>
                  <span className="text-amber-700">
                    {formatNumberVN(metrics.quotesRemainingCount)}
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {metrics.quotesTotalCount === 0
                  ? 'Chưa có dữ liệu báo giá khách hàng trên bảng st_customer_quotes (tạm hiển thị 0 / 0).'
                  : `Tổng số ${formatNumberVN(
                      metrics.quotesTotalCount
                    )} hồ sơ báo giá đang theo dõi trên hệ thống.`}
              </p>
            </div>
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/40 flex items-center justify-end">
            <button
              type="button"
              onClick={() => onNavigateTab('customer_quotes')}
              className="text-xs font-semibold text-[#14539E] hover:underline cursor-pointer"
            >
              Mở phân hệ Báo giá khách hàng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
