import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  FileSpreadsheet,
  Loader2,
  Minus,
} from 'lucide-react';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import { exportStWorkReportExcel } from '../../utils/stWorkExportService';
import {
  getCachedStChangeRequests,
  getCachedStCustomerQuotes,
  getCachedStNewProductStatuses,
  getCachedStPriceAdjustmentCategories,
  getCachedStPriceAdjustments,
  getCachedStProducts,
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
  computeStReportComparison,
  formatNumberVN,
  formatStDateVN,
  getLocalIsoDateToday,
  getLocalYearMonth,
  getPreviousYearMonth,
  mergeProductsWithStatus,
  resolveReportPeriodRange,
  shiftIsoDateByDays,
  StChangeRequest,
  StCustomerQuote,
  StProductWithStatus,
  StReportPeriodMode,
} from '../../utils/stWorkLogic';
import { paginateItems } from '../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
} from '../common/DataTableCardShell';

export interface StReportTabProps {
  productsWithStatus: StProductWithStatus[];
  changeRequests: StChangeRequest[];
  customerQuotes: StCustomerQuote[];
  priceAdjustments?: StPriceAdjustment[];
  priceAdjustmentCategories?: string[];
  onShowToast?: (message: string) => void;
}

export const StReportTab: React.FC<StReportTabProps> = ({
  productsWithStatus: propProductsWithStatus,
  changeRequests: propChangeRequests,
  customerQuotes: propCustomerQuotes,
  priceAdjustments: propPriceAdjustments = [],
  priceAdjustmentCategories: propCategories = [...ST_PRICE_ADJUSTMENT_CATEGORIES],
  onShowToast,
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

  const nowYM = useMemo(() => getLocalYearMonth(), []);
  const lastMonthYM = useMemo(
    () => getPreviousYearMonth(nowYM.year, nowYM.month),
    [nowYM]
  );
  const todayIso = useMemo(() => getLocalIsoDateToday(), []);

  // Default to Monthly report -> "Tháng vừa rồi"
  const [periodMode, setPeriodMode] = useState<StReportPeriodMode>('month');
  const [dayMode, setDayMode] = useState<'single' | 'range'>('single');
  const [singleDay, setSingleDay] = useState<string>(todayIso);
  const [weekAnchorDay, setWeekAnchorDay] = useState<string>(todayIso);
  const [rangeStart, setRangeStart] = useState<string>(todayIso);
  const [rangeEnd, setRangeEnd] = useState<string>(todayIso);
  const [selectedMonth, setSelectedMonth] = useState<number>(lastMonthYM.month);
  const [selectedYear, setSelectedYear] = useState<number>(lastMonthYM.year);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();

  const periodRange = useMemo(
    () =>
      resolveReportPeriodRange(periodMode, {
        dayMode,
        singleDay: periodMode === 'week' ? weekAnchorDay : singleDay,
        rangeStart,
        rangeEnd,
        year: selectedYear,
        month: selectedMonth,
      }),
    [
      periodMode,
      dayMode,
      weekAnchorDay,
      singleDay,
      rangeStart,
      rangeEnd,
      selectedYear,
      selectedMonth,
    ]
  );

  const comparisonRows = useMemo(
    () =>
      computeStReportComparison({
        productsWithStatus,
        changeRequests,
        quotes: customerQuotes,
        currentStart: periodRange.currentStart,
        currentEnd: periodRange.currentEnd,
        prevStart: periodRange.prevStart,
        prevEnd: periodRange.prevEnd,
      }),
    [productsWithStatus, changeRequests, customerQuotes, periodRange]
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

  const { slice: paginatedRows, meta: paginationMeta } = useMemo(
    () => paginateItems(comparisonRows, page, pageSize),
    [comparisonRows, page, pageSize]
  );

  const liveProductBreakdown = useMemo(() => {
    const completed = productsWithStatus.filter((p) => p.isCompleted).length;
    const waitingProcessErp = productsWithStatus.filter(
      (p) => !p.isCompleted && p.currentWaitingStep === 'process_erp'
    ).length;
    const waitingSt = productsWithStatus.filter(
      (p) => !p.isCompleted && p.currentWaitingStep === 'st'
    ).length;
    return {
      total: productsWithStatus.length,
      completed,
      inProgress: waitingProcessErp + waitingSt,
      waitingProcessErp,
      waitingSt,
    };
  }, [productsWithStatus]);

  const yearOptions = useMemo(() => {
    const start = Math.min(2024, nowYM.year - 2);
    const end = Math.max(2028, nowYM.year + 2);
    const arr: number[] = [];
    for (let y = start; y <= end; y++) arr.push(y);
    return arr;
  }, [nowYM.year]);

  const handleExportExcel = async () => {
    setIsExporting(true);
    try {
      const filename = await exportStWorkReportExcel({
        periodRange,
        comparisonRows,
        productsWithStatus,
        changeRequests,
        customerQuotes,
        priceAdjustments,
        adjustmentCategories: priceAdjustmentCategories,
      });
      onShowToast?.(`Đã xuất báo cáo Excel 5 sheet: ${filename}`);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsExporting(false);
    }
  };

  const isLastMonthSelected =
    periodMode === 'month' &&
    selectedMonth === lastMonthYM.month &&
    selectedYear === lastMonthYM.year;

  const isThisMonthSelected =
    periodMode === 'month' &&
    selectedMonth === nowYM.month &&
    selectedYear === nowYM.year;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <DataTableCardShell
        dataTestId="st-report-card"
        toolbarTestId="st-report-toolbar"
        leftControls={
          <>
            {/* 4 Period Mode Buttons */}
            <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg h-8 shrink-0">
              <button
                type="button"
                data-testid="st-report-mode-day"
                onClick={() => setPeriodMode('day')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'day'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Báo cáo Ngày
              </button>
              <button
                type="button"
                data-testid="st-report-mode-week"
                onClick={() => setPeriodMode('week')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'week'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Báo cáo Tuần
              </button>
              <button
                type="button"
                data-testid="st-report-mode-month"
                onClick={() => setPeriodMode('month')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'month'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Báo cáo Tháng
              </button>
              <button
                type="button"
                data-testid="st-report-mode-year"
                onClick={() => setPeriodMode('year')}
                className={`h-full px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  periodMode === 'year'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Báo cáo Năm
              </button>
            </div>

          {/* Period Sub-Controls */}
          {periodMode === 'day' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-0.5 bg-white border border-slate-300 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDayMode('single')}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer ${
                    dayMode === 'single'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1 ngày
                </button>
                <button
                  type="button"
                  onClick={() => setDayMode('range')}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer ${
                    dayMode === 'range'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Khoảng ngày
                </button>
              </div>

              {dayMode === 'single' ? (
                <input
                  type="date"
                  value={singleDay}
                  onChange={(e) => setSingleDay(e.target.value)}
                  aria-label="Chọn ngày báo cáo"
                  className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="date"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                    aria-label="Từ ngày"
                    className="h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                  <span className="text-xs text-slate-400">–</span>
                  <input
                    type="date"
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                    aria-label="Đến ngày"
                    className="h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              )}
            </div>
          )}

          {periodMode === 'week' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setWeekAnchorDay(todayIso)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  weekAnchorDay === todayIso
                    ? 'bg-blue-50 text-[#14539E] border-[#14539E]/40'
                    : 'bg-white text-slate-600 border-slate-300 hover:border-[#14539E]'
                }`}
              >
                Tuần này
              </button>
              <button
                type="button"
                onClick={() => setWeekAnchorDay(shiftIsoDateByDays(todayIso, -7))}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  weekAnchorDay === shiftIsoDateByDays(todayIso, -7)
                    ? 'bg-blue-50 text-[#14539E] border-[#14539E]/40'
                    : 'bg-white text-slate-600 border-slate-300 hover:border-[#14539E]'
                }`}
              >
                Tuần trước
              </button>
              <input
                type="date"
                data-testid="st-report-week-anchor-input"
                value={weekAnchorDay}
                onChange={(e) => setWeekAnchorDay(e.target.value)}
                aria-label="Chọn một ngày thuộc tuần báo cáo"
                className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
            </div>
          )}

          {periodMode === 'month' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(lastMonthYM.month);
                  setSelectedYear(lastMonthYM.year);
                }}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  isLastMonthSelected
                    ? 'bg-blue-50 text-[#14539E] border-[#14539E]/40'
                    : 'bg-white text-slate-600 border-slate-300 hover:border-[#14539E]'
                }`}
              >
                Tháng vừa rồi
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(nowYM.month);
                  setSelectedYear(nowYM.year);
                }}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  isThisMonthSelected
                    ? 'bg-blue-50 text-[#14539E] border-[#14539E]/40'
                    : 'bg-white text-slate-600 border-slate-300 hover:border-[#14539E]'
                }`}
              >
                Tháng này
              </button>

              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                aria-label="Chọn tháng báo cáo"
                className="h-8 min-w-[112px] px-2.5 pr-6 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>

              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="Chọn năm báo cáo"
                className="h-8 px-2.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodMode === 'year' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              aria-label="Chọn năm báo cáo"
              className="h-8 px-3 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  Năm {y}
                </option>
              ))}
            </select>
          )}
          </>
        }
        rightActions={
          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportExcel()}
            data-testid="st-report-export-excel-btn"
            title="Xuất báo cáo ST ra Excel (.xlsx)"
            aria-label="Xuất báo cáo ST ra Excel (.xlsx)"
            className={ICON_ACTION_BTN_CLASS}
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            )}
          </button>
        }
        subHeader={
          <div className="px-3 py-2.5 bg-slate-50/70 space-y-2">
            {/* Period Banner */}
            <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-700 font-medium">
                <Calendar className="w-4 h-4 text-[#14539E] shrink-0" />
                <span>
                  Kỳ báo cáo:{' '}
                  <strong className="text-[#14539E]">
                    {periodRange.currentLabel}
                  </strong>{' '}
                  <span className="font-mono text-slate-500 tabular-nums">
                    ({formatStDateVN(periodRange.currentStart)} –{' '}
                    {formatStDateVN(periodRange.currentEnd)})
                  </span>
                </span>
              </div>
              <div className="text-slate-600 font-mono text-[11px] tabular-nums">
                So sánh với: <strong>{periodRange.prevLabel}</strong> (
                {formatStDateVN(periodRange.prevStart)} –{' '}
                {formatStDateVN(periodRange.prevEnd)})
              </div>
            </div>

            {/* Live New-Product Pipeline Breakdown */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Hoàn thành
                </span>
                <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                  {formatNumberVN(liveProductBreakdown.completed)}
                </span>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Tổng đang làm
                </span>
                <span className="font-mono text-sm font-bold text-amber-700 tabular-nums">
                  {formatNumberVN(liveProductBreakdown.inProgress)}
                </span>
              </div>
              <div className="bg-white border border-amber-200/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Chưa tạo Quy trình ERP
                </span>
                <span className="font-mono text-sm font-bold text-amber-700 tabular-nums">
                  {formatNumberVN(liveProductBreakdown.waitingProcessErp)}
                </span>
              </div>
              <div className="bg-white border border-amber-200/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Đã có Quy trình ERP – đang chờ ST
                </span>
                <span className="font-mono text-sm font-bold text-amber-700 tabular-nums">
                  {formatNumberVN(liveProductBreakdown.waitingSt)}
                </span>
              </div>
            </div>

            {/* Price Adjustment Summary Strip */}
            <div
              data-testid="st-report-pa-summary"
              className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span className="font-bold text-slate-800">
                Điều chỉnh đơn giá ST (A2+) trong kỳ:
              </span>
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                <span className="text-slate-700">
                  Tổng:{' '}
                  <strong className="text-[#14539E]">
                    {formatNumberVN(adjAnalytics.totalCount)}
                  </strong>{' '}
                  mã ({formatNumberVN(adjAnalytics.uniqueProductCount)} SP)
                </span>
                <span className="text-emerald-700">
                  Giảm: <strong>{formatNumberVN(adjAnalytics.decreaseCount)}</strong>
                </span>
                <span className="text-rose-600">
                  Tăng: <strong>{formatNumberVN(adjAnalytics.increaseCount)}</strong>
                </span>
                <span className="text-slate-600">
                  ST cũ → ST mới:{' '}
                  <strong>
                    {formatAdjustmentDecimalVN(adjAnalytics.totalOldPrice)} →{' '}
                    {formatAdjustmentDecimalVN(adjAnalytics.totalNewPrice)}
                  </strong>
                </span>
                <span
                  className={`font-bold ${
                    adjAnalytics.totalChangeRatePercent < -0.001
                      ? 'text-emerald-700'
                      : adjAnalytics.totalChangeRatePercent > 0.001
                      ? 'text-rose-600'
                      : 'text-slate-600'
                  }`}
                >
                  Biến động:{' '}
                  {formatAdjustmentPercentVN(
                    adjAnalytics.totalChangeRatePercent,
                    { signed: true }
                  )}
                </span>
              </div>
            </div>
          </div>
        }
        footerProps={{
          dataTestId: 'st-report-table-footer',
          totalItems: comparisonRows.length,
          currentPage: paginationMeta.currentPage,
          pageSize,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
          itemLabel: 'chỉ tiêu',
          summaryItems: (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full text-[11px]">
              <span className="font-mono text-slate-700">
                Tổng chỉ tiêu so sánh:{' '}
                <strong className="text-[#14539E]">
                  {formatNumberVN(comparisonRows.length)}
                </strong>
              </span>
              <span className="font-mono text-slate-600">
                Tổng mã hàng đang theo dõi:{' '}
                <strong>{formatNumberVN(liveProductBreakdown.total)}</strong> (Hoàn
                thành: {formatNumberVN(liveProductBreakdown.completed)} • Đang làm:{' '}
                {formatNumberVN(liveProductBreakdown.inProgress)})
              </span>
            </div>
          ),
        }}
      >
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
              <tr>
                <th className="px-2.5 py-2.5 w-12 text-center border-r border-slate-200/70">
                  STT
                </th>
                <th className="px-3 py-2.5 w-[28%] border-r border-slate-200/70">
                  Hạng mục
                </th>
                <th className="px-3 py-2.5 w-28 text-right border-r border-slate-200/70">
                  Kỳ này
                </th>
                <th className="px-3 py-2.5 w-28 text-right border-r border-slate-200/70">
                  Kỳ trước
                </th>
                <th className="px-3 py-2.5 w-28 text-right border-r border-slate-200/70">
                  Chênh lệch
                </th>
                <th className="px-3 py-2.5 w-24 text-center border-r border-slate-200/70">
                  Đơn vị
                </th>
                <th className="px-3 py-2.5">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedRows.map((row, idx) => {
                const isTimeMetric = row.key === 'avg_completion_days';
                const deltaColor =
                  row.delta === 0
                    ? 'text-slate-500'
                    : isTimeMetric
                    ? row.delta < 0
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                    : row.delta > 0
                    ? 'text-emerald-700'
                    : 'text-rose-600';

                return (
                  <tr
                    key={row.key}
                    className="hover:bg-blue-50/30 transition-colors"
                  >
                    <td className="px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                      {formatNumberVN(paginationMeta.startIndex + idx + 1)}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 border-r border-slate-100">
                      {row.label}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-[#14539E] tabular-nums border-r border-slate-100">
                      {formatNumberVN(row.currentValue)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-600 tabular-nums border-r border-slate-100">
                      {formatNumberVN(row.previousValue)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums border-r border-slate-100 ${deltaColor}`}
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        {row.delta > 0 ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : row.delta < 0 ? (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
                        )}
                        {row.delta > 0
                          ? `+${formatNumberVN(row.delta)}`
                          : formatNumberVN(row.delta)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-600 border-r border-slate-100">
                      {row.unit}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500">{row.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Price Adjustment Breakdown by Category */}
          <div
            data-testid="st-report-pa-category-section"
            className="border-t-2 border-slate-200 bg-slate-50/40"
          >
            <div className="px-3.5 py-2 border-b border-slate-200 bg-slate-100/80 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-tight">
                Cơ cấu điều chỉnh đơn giá theo Hạng mục thay đổi (
                {periodRange.currentLabel})
              </h3>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {formatNumberVN(adjAnalytics.categoryBreakdown.length)} hạng mục ·{' '}
                {formatNumberVN(adjAnalytics.totalCount)} lần điều chỉnh
              </span>
            </div>
            <table
              data-testid="st-report-pa-category-table"
              className="w-full border-collapse text-left"
            >
              <thead className="bg-slate-100/70 border-b border-slate-200 text-[10.5px] font-bold text-slate-600 uppercase">
                <tr>
                  <th className="px-2.5 py-2 w-12 text-center border-r border-slate-200/70">
                    STT
                  </th>
                  <th className="px-3 py-2 border-r border-slate-200/70">
                    Hạng mục thay đổi
                  </th>
                  <th className="px-3 py-2 w-24 text-right border-r border-slate-200/70">
                    Số lần sửa
                  </th>
                  <th className="px-3 py-2 w-24 text-right border-r border-slate-200/70">
                    Tỷ trọng
                  </th>
                  <th className="px-3 py-2 w-28 text-center border-r border-slate-200/70">
                    Giảm / Tăng
                  </th>
                  <th className="px-3 py-2 w-32 text-right border-r border-slate-200/70">
                    Tổng ST cũ
                  </th>
                  <th className="px-3 py-2 w-32 text-right border-r border-slate-200/70">
                    Tổng ST mới
                  </th>
                  <th className="px-3 py-2 w-28 text-right">Biến động %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs bg-white">
                {adjAnalytics.categoryBreakdown.map((cat, idx) => (
                  <tr
                    key={cat.category}
                    className="hover:bg-blue-50/30 transition-colors"
                  >
                    <td className="px-2.5 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-800 border-r border-slate-100">
                      {cat.category}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-[#14539E] tabular-nums border-r border-slate-100">
                      {formatNumberVN(cat.count)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600 tabular-nums border-r border-slate-100">
                      {cat.sharePercent.toFixed(1)}%
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-[11px] tabular-nums border-r border-slate-100">
                      <span className="text-emerald-700 font-semibold">
                        {formatNumberVN(cat.decreaseCount)}
                      </span>
                      <span className="text-slate-300 mx-1">/</span>
                      <span className="text-rose-600 font-semibold">
                        {formatNumberVN(cat.increaseCount)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600 tabular-nums border-r border-slate-100">
                      {formatAdjustmentDecimalVN(cat.totalOldPrice)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 tabular-nums border-r border-slate-100">
                      {formatAdjustmentDecimalVN(cat.totalNewPrice)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                        cat.changeRatePercent < -0.001
                          ? 'text-emerald-700'
                          : cat.changeRatePercent > 0.001
                          ? 'text-rose-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {formatAdjustmentPercentVN(cat.changeRatePercent, {
                        signed: true,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
      </DataTableCardShell>
    </div>
  );
};
