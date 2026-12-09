import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  Columns3,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  LayoutList,
  Loader2,
  Lock,
  Package,
  PackageOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  formatNumberVN,
  getFriendlyErrorMessage,
} from '../../utils/errorAndSecurityService';
import { paginateItems } from '../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import { StNewProductStatus, StProduct } from '../../utils/stWorkLogic';
import {
  deleteStPriceAdjustment,
  fetchStNewProductStatuses,
  fetchStPriceAdjustmentCategories,
  fetchStPriceAdjustments,
  fetchStProducts,
  StPriceAdjustment,
  upsertStPriceAdjustment,
  UpsertStPriceAdjustmentInput,
} from '../../services/stWorkService';
import {
  exportPriceAdjustmentsDetailExcel,
  exportPriceAdjustmentsMatrixExcel,
} from '../../utils/stWorkExportService';
import {
  buildAnnualPriceAdjustmentMatrix,
  buildCatalogLookupIndex,
  computeStPriceAdjustmentKpis,
  enrichAdjustmentsWithCatalog,
  EnrichedStPriceAdjustmentRecord,
  extractUniqueAdjustmentCustomers,
  extractUniqueAdjustmentLines,
  extractUniqueAdjustmentYears,
  filterAdjustmentsForDetailAndKpi,
  filterStPriceAdjustments,
  formatAdjustmentDateVN,
  formatAdjustmentDecimalVN,
  formatAdjustmentMonthNumber,
  formatAdjustmentPercentVN,
  getDefaultDetailColumnVisibility,
  loadSavedDetailColumnVisibility,
  mapStPriceAdjustmentToRecord,
  mergePriceAdjustmentCategoryOptions,
  saveDetailColumnVisibility,
  sortStPriceAdjustmentsDesc,
  ST_PRICE_ADJUSTMENT_CATEGORIES,
  StPriceAdjustmentRecord,
  StPriceAdjustmentTrendFilter,
  StPriceAdjustmentViewMode,
  TOGGLEABLE_DETAIL_COLUMNS,
  ToggleableDetailColumnKey,
} from '../../utils/stPriceAdjustmentsLogic';
import {
  DataTableCardShell,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';
import { ViewModeSwitcherBar } from '../common/ViewModeSwitcherBar';
import { StPriceAdjustmentDetailDrawer } from './StPriceAdjustmentDetailDrawer';
import { StPriceAdjustmentImportModal } from './StPriceAdjustmentImportModal';

export interface StPriceAdjustmentsTabProps {
  products?: StProduct[];
  newProductStatuses?: StNewProductStatus[];
  categories?: string[];
  isCatalogLoading?: boolean;
  currentUserName?: string | null;
  realtimeTick?: number;
  onAdjustmentsChanged?: (rows: StPriceAdjustment[]) => void;
  onNavigateToCatalog?: () => void;
  onShowToast?: (message: string) => void;
}

interface MatrixHoverTooltipState {
  record: EnrichedStPriceAdjustmentRecord;
  x: number;
  y: number;
  placement: 'top' | 'bottom';
}

export const StPriceAdjustmentsTab: React.FC<StPriceAdjustmentsTabProps> = ({
  products: propProducts,
  newProductStatuses: propStatuses,
  categories: propCategories,
  isCatalogLoading: propIsCatalogLoading = false,
  currentUserName = null,
  realtimeTick = 0,
  onAdjustmentsChanged,
  onNavigateToCatalog,
  onShowToast,
}) => {
  const [catalogProducts, setCatalogProducts] = useState<StProduct[]>(
    () => propProducts ?? []
  );
  const [catalogStatuses, setCatalogStatuses] = useState<StNewProductStatus[]>(
    () => propStatuses ?? []
  );
  const [isFetchingCatalog, setIsFetchingCatalog] = useState<boolean>(
    () => (propProducts ? propIsCatalogLoading : true)
  );
  const [catalogFetchError, setCatalogFetchError] = useState<string | null>(
    null
  );

  // Dữ liệu thật bảng st_price_adjustments (từ Supabase hoặc fallback localStorage)
  const [rawAdjustments, setRawAdjustments] = useState<StPriceAdjustment[]>([]);
  const [configuredCategories, setConfiguredCategories] = useState<string[]>(
    () => propCategories ?? [...ST_PRICE_ADJUSTMENT_CATEGORIES]
  );
  const [isLoadingAdjustments, setIsLoadingAdjustments] =
    useState<boolean>(true);
  const [adjustmentsFetchError, setAdjustmentsFetchError] = useState<
    string | null
  >(null);

  // Đồng bộ khi dữ liệu Danh mục hoặc Hạng mục từ Workspace cập nhật qua Realtime
  useEffect(() => {
    if (propProducts) {
      setCatalogProducts(propProducts);
    }
  }, [propProducts]);

  useEffect(() => {
    if (propStatuses) {
      setCatalogStatuses(propStatuses);
    }
  }, [propStatuses]);

  useEffect(() => {
    if (propCategories && propCategories.length > 0) {
      setConfiguredCategories(propCategories);
    }
  }, [propCategories]);

  const loadCatalogMasterData = useCallback(async () => {
    setIsFetchingCatalog(true);
    setCatalogFetchError(null);
    try {
      const [fetchedProducts, fetchedStatuses] = await Promise.all([
        fetchStProducts(),
        fetchStNewProductStatuses(),
      ]);
      setCatalogProducts(fetchedProducts);
      setCatalogStatuses(fetchedStatuses);
    } catch (err) {
      setCatalogFetchError(getFriendlyErrorMessage(err));
    } finally {
      setIsFetchingCatalog(false);
    }
  }, []);

  const loadAdjustmentsData = useCallback(async (silent: boolean = false) => {
    if (!silent) {
      setIsLoadingAdjustments(true);
    }
    setAdjustmentsFetchError(null);
    try {
      const [rows, cats] = await Promise.all([
        fetchStPriceAdjustments(),
        propCategories ? Promise.resolve(propCategories) : fetchStPriceAdjustmentCategories(),
      ]);
      setRawAdjustments(rows);
      if (!propCategories && cats.length > 0) {
        setConfiguredCategories(cats);
      }
    } catch (err) {
      setAdjustmentsFetchError(getFriendlyErrorMessage(err));
    } finally {
      if (!silent) {
        setIsLoadingAdjustments(false);
      }
    }
  }, [propCategories]);

  // Tải đồng thời Danh mục sản phẩm & dữ liệu Điều chỉnh đơn giá khi mở tab
  useEffect(() => {
    void loadCatalogMasterData();
    void loadAdjustmentsData(false);
  }, [loadCatalogMasterData, loadAdjustmentsData]);

  // Đồng bộ Realtime khi bảng st_price_adjustments thay đổi
  useEffect(() => {
    if (realtimeTick > 0) {
      void loadAdjustmentsData(true);
    }
  }, [realtimeTick, loadAdjustmentsData]);

  const [viewMode, setViewMode] =
    useState<StPriceAdjustmentViewMode>('detail');

  // Filter states
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [yearFilter, setYearFilter] = useState<string>(() =>
    String(new Date().getFullYear())
  );
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [lineFilter, setLineFilter] = useState<string>('ALL');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [trendFilter, setTrendFilter] =
    useState<StPriceAdjustmentTrendFilter>('ALL');

  // Pagination (for Detail mode)
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();

  // Column visibility picker (persisted in localStorage)
  const [columnVisibility, setColumnVisibility] = useState<
    Record<ToggleableDetailColumnKey, boolean>
  >(() => loadSavedDetailColumnVisibility());
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState<boolean>(false);
  const columnPickerRef = useRef<HTMLDivElement | null>(null);

  // Shared Detail Drawer state for Create & Edit
  const [drawerState, setDrawerState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    recordId: string | null;
  }>({
    isOpen: false,
    mode: 'create',
    recordId: null,
  });
  const [isSubmittingDrawer, setIsSubmittingDrawer] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Matrix hover tooltip
  const [hoveredBadge, setHoveredBadge] =
    useState<MatrixHoverTooltipState | null>(null);

  useEffect(() => {
    if (!isColumnPickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        columnPickerRef.current &&
        !columnPickerRef.current.contains(e.target as Node)
      ) {
        setIsColumnPickerOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsColumnPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isColumnPickerOpen]);

  const notifyUser = (message: string) => {
    if (onShowToast) {
      onShowToast(message);
    }
  };

  // 1. Chỉ mục Master Data từ Danh mục sản phẩm
  const catalogIndex = useMemo(
    () => buildCatalogLookupIndex(catalogProducts, catalogStatuses),
    [catalogProducts, catalogStatuses]
  );

  // 2. Chuyển đổi dữ liệu thật từ DB sang format hiển thị
  const rawAdjustmentRecords = useMemo<StPriceAdjustmentRecord[]>(
    () => rawAdjustments.map(mapStPriceAdjustmentToRecord),
    [rawAdjustments]
  );

  // 3. Ánh xạ trực tiếp Line, Khách hàng, Tên hàng, Quy cách từ Danh mục sản phẩm theo Mã hàng
  const enrichedRecords = useMemo(
    () => enrichAdjustmentsWithCatalog(rawAdjustmentRecords, catalogIndex),
    [rawAdjustmentRecords, catalogIndex]
  );

  // 4. Tách bạch mốc gốc A1: Bảng chi tiết & KPI tổng hợp chỉ tính từ phiên bản A2 trở lên
  const revisionRecords = useMemo(
    () => filterAdjustmentsForDetailAndKpi(enrichedRecords),
    [enrichedRecords]
  );

  const availableYears = useMemo(
    () => extractUniqueAdjustmentYears(revisionRecords),
    [revisionRecords]
  );

  const uniqueLines = useMemo(
    () => extractUniqueAdjustmentLines(revisionRecords),
    [revisionRecords]
  );

  const uniqueCustomers = useMemo(
    () => extractUniqueAdjustmentCustomers(revisionRecords),
    [revisionRecords]
  );

  const categoryOptions = useMemo(
    () =>
      mergePriceAdjustmentCategoryOptions(
        configuredCategories,
        rawAdjustments
      ),
    [configuredCategories, rawAdjustments]
  );

  const filteredRecords = useMemo(
    () =>
      filterStPriceAdjustments(revisionRecords, {
        searchQuery,
        yearFilter,
        monthFilter,
        fromDate,
        toDate,
        lineFilter,
        customerFilter,
        categoryFilter,
        trendFilter,
      }),
    [
      revisionRecords,
      searchQuery,
      yearFilter,
      monthFilter,
      fromDate,
      toDate,
      lineFilter,
      customerFilter,
      categoryFilter,
      trendFilter,
    ]
  );

  const kpis = useMemo(
    () => computeStPriceAdjustmentKpis(filteredRecords),
    [filteredRecords]
  );

  const effectiveMatrixYear = useMemo(() => {
    if (yearFilter !== 'ALL') {
      const parsed = Number(yearFilter);
      if (Number.isFinite(parsed)) return parsed;
    }
    return availableYears[0] ?? 2026;
  }, [yearFilter, availableYears]);

  // 5. Ma trận năm (12 tháng): kéo mốc gốc A1 từ Danh mục sản phẩm làm mốc khởi đầu + nối tiếp A2+
  const matrixRows = useMemo(
    () =>
      buildAnnualPriceAdjustmentMatrix(
        filteredRecords,
        effectiveMatrixYear,
        catalogIndex
      ),
    [filteredRecords, effectiveMatrixYear, catalogIndex]
  );

  const { slice: paginatedRecords, meta: paginationMeta } = useMemo(
    () => paginateItems(filteredRecords, page, pageSize),
    [filteredRecords, page, pageSize]
  );

  const drawerRecord = useMemo(
    () =>
      drawerState.mode === 'edit' && drawerState.recordId
        ? revisionRecords.find((r) => r.id === drawerState.recordId) ?? null
        : null,
    [drawerState, revisionRecords]
  );

  const hiddenColumnCount = useMemo(
    () =>
      TOGGLEABLE_DETAIL_COLUMNS.filter((c) => !columnVisibility[c.key]).length,
    [columnVisibility]
  );

  const handleToggleColumnVisibility = (key: ToggleableDetailColumnKey) => {
    setColumnVisibility((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveDetailColumnVisibility(next);
      return next;
    });
  };

  const handleShowAllColumns = () => {
    const defaults = getDefaultDetailColumnVisibility();
    setColumnVisibility(defaults);
    saveDetailColumnVisibility(defaults);
  };

  const handleOpenCreateDrawer = () => {
    if (catalogProducts.length === 0) {
      notifyUser(
        'Vui lòng thêm sản phẩm vào Danh mục sản phẩm trước khi tạo điều chỉnh đơn giá.'
      );
      return;
    }
    setDrawerState({
      isOpen: true,
      mode: 'create',
      recordId: null,
    });
  };

  const handleOpenEditRecord = (recordId: string) => {
    setDrawerState({
      isOpen: true,
      mode: 'edit',
      recordId,
    });
  };

  const handleOpenEditByProductCode = (productCode: string) => {
    const matching = revisionRecords
      .filter(
        (r) =>
          r.matchedCatalogProductCode === productCode ||
          r.productCode === productCode
      )
      .slice()
      .sort((a, b) => {
        if (a.versionNumber !== b.versionNumber) {
          return a.versionNumber - b.versionNumber;
        }
        return a.appliedDate.localeCompare(b.appliedDate);
      });
    const latest = matching[matching.length - 1];
    if (latest) {
      handleOpenEditRecord(latest.id);
    }
  };

  const handleSubmitDrawer = async (payload: UpsertStPriceAdjustmentInput) => {
    setIsSubmittingDrawer(true);
    try {
      const saved = await upsertStPriceAdjustment({
        ...payload,
        registered_by: currentUserName || payload.registered_by || null,
      });

      setRawAdjustments((prev) => {
        const exists = prev.some((r) => r.id === saved.id);
        const next = sortStPriceAdjustmentsDesc(
          exists
            ? prev.map((r) => (r.id === saved.id ? saved : r))
            : [saved, ...prev]
        );
        onAdjustmentsChanged?.(next);
        return next;
      });

      // Nếu bản ghi vừa lưu thuộc năm khác năm đang lọc -> tự chuyển bộ lọc Năm để người dùng thấy ngay
      if (
        yearFilter !== 'ALL' &&
        yearFilter !== String(saved.report_year)
      ) {
        setYearFilter(String(saved.report_year));
      }
      setPage(1);
      setDrawerState({ isOpen: false, mode: 'create', recordId: null });
      notifyUser(
        payload.id
          ? `Đã cập nhật phiên bản ${saved.version} của mã hàng ${saved.product_code}.`
          : `Đã thêm điều chỉnh ${saved.version} cho mã hàng ${saved.product_code}.`
      );
    } finally {
      setIsSubmittingDrawer(false);
    }
  };

  const handleDeleteDrawerRecord = async (
    record: EnrichedStPriceAdjustmentRecord
  ) => {
    setIsSubmittingDrawer(true);
    try {
      await deleteStPriceAdjustment(record.id);
      setRawAdjustments((prev) => {
        const next = prev.filter((r) => r.id !== record.id);
        onAdjustmentsChanged?.(next);
        return next;
      });
      setDrawerState({ isOpen: false, mode: 'create', recordId: null });
      notifyUser(
        `Đã xóa phiên bản ${record.version} của mã hàng ${record.productCode}.`
      );
    } finally {
      setIsSubmittingDrawer(false);
    }
  };

  const handleImportSuccess = async (savedRows: StPriceAdjustment[]) => {
    setRawAdjustments((prev) => {
      const byKey = new Map<string, StPriceAdjustment>();
      for (const r of prev) {
        byKey.set(`${r.product_code}::${r.version}`, r);
      }
      for (const r of savedRows) {
        byKey.set(`${r.product_code}::${r.version}`, r);
      }
      const next = sortStPriceAdjustmentsDesc(Array.from(byKey.values()));
      onAdjustmentsChanged?.(next);
      return next;
    });
    if (
      savedRows.length > 0 &&
      yearFilter !== 'ALL' &&
      !savedRows.some((r) => String(r.report_year) === yearFilter)
    ) {
      setYearFilter(String(savedRows[0].report_year));
    }
    setPage(1);
    setIsImportModalOpen(false);
    notifyUser(
      `Đã nhập và lưu thành công ${formatNumberVN(
        savedRows.length
      )} bản ghi điều chỉnh đơn giá.`
    );
    void loadAdjustmentsData(true);
  };

  const handleExportExcel = async () => {
    if (
      (viewMode === 'detail' && filteredRecords.length === 0) ||
      (viewMode === 'matrix' && matrixRows.length === 0)
    ) {
      notifyUser('Chưa có dữ liệu điều chỉnh đơn giá để xuất Excel.');
      return;
    }
    setIsExporting(true);
    try {
      const filename =
        viewMode === 'matrix'
          ? await exportPriceAdjustmentsMatrixExcel(
              matrixRows,
              effectiveMatrixYear
            )
          : await exportPriceAdjustmentsDetailExcel(
              filteredRecords,
              kpis,
              yearFilter
            );
      notifyUser(`Đã xuất file Excel: ${filename}`);
    } catch (err) {
      notifyUser(getFriendlyErrorMessage(err));
    } finally {
      setIsExporting(false);
    }
  };

  const currentDefaultYear = String(new Date().getFullYear());
  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    yearFilter !== currentDefaultYear ||
    monthFilter !== 'ALL' ||
    fromDate !== '' ||
    toDate !== '' ||
    lineFilter !== 'ALL' ||
    customerFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    trendFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchQuery('');
    setYearFilter(currentDefaultYear);
    setMonthFilter('ALL');
    setFromDate('');
    setToDate('');
    setLineFilter('ALL');
    setCustomerFilter('ALL');
    setCategoryFilter('ALL');
    setTrendFilter('ALL');
    setPage(1);
  };

  const openHoverTooltip = (
    el: HTMLElement,
    record: EnrichedStPriceAdjustmentRecord
  ) => {
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const clampedX = Math.max(175, Math.min(window.innerWidth - 175, centerX));
    const placement: 'top' | 'bottom' = rect.top > 240 ? 'top' : 'bottom';
    const y = placement === 'top' ? rect.top - 8 : rect.bottom + 8;
    setHoveredBadge({ record, x: clampedX, y, placement });
  };

  const totalRateIsNegative = kpis.totalChangeRatePercent < -0.001;
  const totalRateIsPositive = kpis.totalChangeRatePercent > 0.001;

  // Nếu cột Nội dung thay đổi bị ẩn, cột Tên hàng tự động lấy không gian linh hoạt (w-auto) để bảng luôn vừa khít 100%
  const contentColVisible = columnVisibility.changeContent;

  return (
    <div
      data-testid="st-price-adjustments-tab"
      className="flex-1 min-h-0 flex flex-col font-sans overflow-hidden gap-2"
    >
      {/* HÀNG 1 (TRÊN CÙNG): Thanh chuyển đổi chế độ xem */}
      <ViewModeSwitcherBar
        ariaLabel="Chế độ xem điều chỉnh đơn giá"
        dataTestId="st-pa-view-switcher"
        className="mb-0!"
        activeId={viewMode}
        onChange={(mode) => {
          setViewMode(mode);
          setHoveredBadge(null);
          setIsColumnPickerOpen(false);
        }}
        items={[
          {
            id: 'detail',
            label: 'Bảng chi tiết (Tuần / Tháng)',
            icon: <LayoutList className="w-3.5 h-3.5" />,
            count: filteredRecords.length,
            testId: 'st-pa-mode-detail',
          },
          {
            id: 'matrix',
            label: 'Ma trận năm (12 tháng)',
            icon: <LayoutGrid className="w-3.5 h-3.5" />,
            count: matrixRows.length,
            testId: 'st-pa-mode-matrix',
          },
        ]}
      />

      {/* HÀNG 2: Thanh chỉ số KPI rút gọn (trái) + Nhóm nút thao tác (phải) trên 1 hàng ngang duy nhất */}
      <div
        data-testid="st-pa-kpi-actions-row"
        className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 shrink-0"
      >
        {/* Thanh chỉ số KPI rút gọn (bên trái) */}
        <div
          data-testid="st-pa-kpi-strip"
          className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 min-h-[38px] flex flex-wrap lg:flex-nowrap items-center gap-x-2.5 gap-y-1 shadow-2xs flex-1 min-w-0 text-[11px] xl:text-[11.5px]"
        >
          <span
            data-testid="st-pa-kpi-total-changed"
            className="inline-flex items-center gap-1 text-slate-600 font-medium whitespace-nowrap"
          >
            <span>Tổng mã sửa:</span>
            <strong className="font-mono font-bold text-[#14539E] tabular-nums">
              {formatNumberVN(kpis.totalChangedItems)} (
              {formatNumberVN(kpis.uniqueProductCount)} SP)
            </strong>
          </span>

          <span
            data-testid="st-pa-kpi-decrease"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold whitespace-nowrap"
          >
            <span>Giảm giá:</span>
            <strong className="font-mono font-bold tabular-nums">
              {formatNumberVN(kpis.decreaseCount)}
            </strong>
          </span>

          <span
            data-testid="st-pa-kpi-increase"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200 text-[10.5px] font-semibold whitespace-nowrap"
          >
            <span>Tăng giá:</span>
            <strong className="font-mono font-bold tabular-nums">
              {formatNumberVN(kpis.increaseCount)}
            </strong>
          </span>

          <span
            className="hidden sm:inline-block h-3.5 w-px bg-slate-200 shrink-0"
            aria-hidden="true"
          />

          <span className="inline-flex items-center gap-1 text-slate-600 font-medium whitespace-nowrap">
            <span>ST cũ:</span>
            <strong
              data-testid="st-pa-kpi-old-price"
              className="font-mono font-bold text-slate-800 tabular-nums"
            >
              {formatAdjustmentDecimalVN(kpis.totalOldPrice)}
            </strong>
          </span>

          <span className="inline-flex items-center gap-1 text-slate-600 font-medium whitespace-nowrap">
            <span>ST mới:</span>
            <strong
              data-testid="st-pa-kpi-new-price"
              className="font-mono font-bold text-[#14539E] tabular-nums"
            >
              {formatAdjustmentDecimalVN(kpis.totalNewPrice)}
            </strong>
          </span>

          <span className="inline-flex items-center gap-1 text-slate-600 font-medium whitespace-nowrap">
            <span>Biến động tổng:</span>
            <strong
              data-testid="st-pa-kpi-total-rate"
              className={`font-mono font-bold tabular-nums inline-flex items-center gap-0.5 ${
                totalRateIsNegative
                  ? 'text-emerald-700'
                  : totalRateIsPositive
                  ? 'text-rose-600'
                  : 'text-slate-700'
              }`}
            >
              {totalRateIsNegative && (
                <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
              )}
              {totalRateIsPositive && (
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              )}
              {formatAdjustmentPercentVN(kpis.totalChangeRatePercent, {
                signed: true,
              })}
            </strong>
          </span>
        </div>

        {/* Nhóm nút thao tác (bên phải) */}
        <div
          data-testid="st-pa-action-buttons"
          className="flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            data-testid="st-pa-export-excel-btn"
            disabled={isExporting}
            onClick={() => void handleExportExcel()}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-emerald-700 hover:border-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>Xuất Excel</span>
          </button>

          <button
            type="button"
            data-testid="st-pa-import-excel-btn"
            onClick={() => setIsImportModalOpen(true)}
            className="h-8 px-2.5 rounded-lg border border-[#14539E]/30 bg-white hover:bg-blue-50 text-[#14539E] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Nhập &amp; Tính từ Excel</span>
          </button>

          <button
            type="button"
            data-testid="st-pa-add-manual-btn"
            onClick={handleOpenCreateDrawer}
            className={PRIMARY_ADD_BTN_CLASS}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Thêm thủ công</span>
          </button>
        </div>
      </div>

      {/* 3. Data Card Shell: Bộ lọc 1 hàng + Cột hiển thị + Bảng vừa khít 100% chiều rộng (không cuộn ngang) */}
      <DataTableCardShell
        dataTestId="st-pa-card"
        toolbarTestId="st-pa-toolbar"
        bodyTestId="st-pa-table-wrapper"
        bodyClassName="flex-1 min-h-0 overflow-y-auto overflow-x-hidden"
        toolbarClassName="px-2.5 py-1.5 lg:flex-nowrap gap-1.5 relative z-20"
        leftControlsClassName="flex flex-wrap lg:flex-nowrap items-center gap-1 flex-1 min-w-0"
        rightActionsClassName="flex items-center gap-1 shrink-0"
        leftControls={
          <>
            {/* Tìm kiếm nhanh */}
            <div className="relative flex-1 min-w-[100px] max-w-[148px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="st-pa-search-input"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã, tên, QC..."
                aria-label="Tìm kiếm điều chỉnh đơn giá"
                className="w-full h-8 pl-6.5 pr-5 text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Năm */}
            <select
              data-testid="st-pa-year-filter"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Năm"
              className="h-8 px-1.5 w-auto text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả năm</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Năm {yr}
                </option>
              ))}
            </select>

            {/* Tháng */}
            <select
              data-testid="st-pa-month-filter"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Tháng"
              className="h-8 px-1.5 w-auto text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tháng: Tất cả</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={String(m)}>
                  Tháng {String(m).padStart(2, '0')}
                </option>
              ))}
            </select>

            {/* Khoảng ngày áp dụng (Từ ngày – Đến ngày) */}
            <div
              title="Khoảng ngày áp dụng (Từ ngày – Đến ngày)"
              className="inline-flex items-center gap-0.5 px-1.5 h-8 bg-white border border-slate-300 rounded-lg shrink-0"
            >
              <CalendarRange className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden 2xl:block mr-0.5" />
              <input
                type="date"
                data-testid="st-pa-from-date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                aria-label="Ngày áp dụng từ ngày"
                title="Từ ngày"
                className="h-6 w-[86px] text-[10.5px] font-mono text-slate-700 bg-transparent border-0 focus:outline-none cursor-pointer"
              />
              <span className="text-slate-300 text-xs">–</span>
              <input
                type="date"
                data-testid="st-pa-to-date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                aria-label="Ngày áp dụng đến ngày"
                title="Đến ngày"
                className="h-6 w-[86px] text-[10.5px] font-mono text-slate-700 bg-transparent border-0 focus:outline-none cursor-pointer"
              />
            </div>

            {/* Line */}
            <select
              data-testid="st-pa-line-filter"
              value={lineFilter}
              onChange={(e) => {
                setLineFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Line"
              className="h-8 px-1.5 w-auto text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Line: Tất cả</option>
              {uniqueLines.map((ln) => (
                <option key={ln} value={ln}>
                  Line {ln}
                </option>
              ))}
            </select>

            {/* Khách hàng */}
            <select
              data-testid="st-pa-customer-filter"
              value={customerFilter}
              onChange={(e) => {
                setCustomerFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Khách hàng"
              className="h-8 px-1.5 w-auto max-w-[104px] text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">KH: Tất cả</option>
              {uniqueCustomers.map((cust) => (
                <option key={cust} value={cust}>
                  {cust}
                </option>
              ))}
            </select>

            {/* Hạng mục thay đổi */}
            <select
              data-testid="st-pa-category-filter"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Hạng mục thay đổi"
              className="h-8 px-1.5 w-auto max-w-[116px] text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Mục: Tất cả</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            {/* Biến động */}
            <select
              data-testid="st-pa-trend-filter"
              value={trendFilter}
              onChange={(e) => {
                setTrendFilter(e.target.value as StPriceAdjustmentTrendFilter);
                setPage(1);
              }}
              aria-label="Lọc theo chiều biến động"
              className="h-8 px-1.5 w-auto max-w-[140px] text-[11px] font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Biến động: Tất cả</option>
              <option value="decrease">Giảm đơn giá (&lt; 0%)</option>
              <option value="increase">Tăng đơn giá (&gt; 0%)</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                data-testid="st-pa-reset-filters-btn"
                onClick={handleResetFilters}
                title="Đặt lại toàn bộ bộ lọc"
                className="h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <X className="w-3 h-3" />
                <span>Xóa lọc</span>
              </button>
            )}
          </>
        }
        rightActions={
          viewMode === 'detail' ? (
            <div ref={columnPickerRef} className="relative">
              <button
                type="button"
                data-testid="st-pa-col-visibility-btn"
                aria-expanded={isColumnPickerOpen}
                aria-haspopup="dialog"
                onClick={() => setIsColumnPickerOpen((prev) => !prev)}
                title="Chọn cột hiển thị trên bảng chi tiết"
                className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isColumnPickerOpen || hiddenColumnCount > 0
                    ? 'border-blue-300 bg-blue-50/80 text-[#14539E] hover:bg-blue-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5 shrink-0" />
                <span>Cột hiển thị</span>
                {hiddenColumnCount > 0 && (
                  <span className="px-1 py-0.2 rounded bg-[#14539E] text-white font-mono text-[10px] leading-tight">
                    {TOGGLEABLE_DETAIL_COLUMNS.length - hiddenColumnCount}/
                    {TOGGLEABLE_DETAIL_COLUMNS.length}
                  </span>
                )}
              </button>

              {isColumnPickerOpen && (
                <div
                  role="dialog"
                  aria-label="Chọn cột hiển thị"
                  data-testid="st-pa-col-visibility-menu"
                  className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 z-50 space-y-2"
                >
                  <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                    <span className="text-[11px] font-bold text-slate-800 uppercase tracking-tight">
                      Chọn cột hiển thị
                    </span>
                    {hiddenColumnCount > 0 && (
                      <button
                        type="button"
                        data-testid="st-pa-col-visibility-reset-btn"
                        onClick={handleShowAllColumns}
                        className="text-[11px] font-semibold text-[#14539E] hover:underline cursor-pointer"
                      >
                        Hiện tất cả
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-0.5 max-h-64 overflow-y-auto">
                    {TOGGLEABLE_DETAIL_COLUMNS.map((col) => {
                      const checked = columnVisibility[col.key];
                      return (
                        <label
                          key={col.key}
                          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 text-xs text-slate-700 cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            data-testid={`st-pa-col-toggle-${col.key}`}
                            checked={checked}
                            onChange={() =>
                              handleToggleColumnVisibility(col.key)
                            }
                            className="w-3.5 h-3.5 rounded border-slate-300 text-[#14539E] focus:ring-[#14539E] cursor-pointer"
                          />
                          <span className="font-medium">{col.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  <div className="pt-1.5 border-t border-slate-100 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>
                      Cố định: STT, Mã hàng, Phiên bản, Thao tác
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : undefined
        }
        footerProps={
          viewMode === 'detail'
            ? {
                dataTestId: 'st-pa-detail-footer',
                totalItems: filteredRecords.length,
                currentPage: paginationMeta.currentPage,
                pageSize,
                onPageChange: setPage,
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setPage(1);
                },
                itemLabel: 'bản ghi điều chỉnh',
                summaryItems: (
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <span className="font-mono text-slate-700">
                      Hiển thị:{' '}
                      <strong className="text-[#14539E]">
                        {formatNumberVN(filteredRecords.length)}
                      </strong>{' '}
                      bản ghi ({formatNumberVN(kpis.uniqueProductCount)} mã hàng)
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="font-mono text-emerald-700">
                      Giảm giá: <strong>{formatNumberVN(kpis.decreaseCount)}</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="font-mono text-rose-600">
                      Tăng giá: <strong>{formatNumberVN(kpis.increaseCount)}</strong>
                    </span>
                  </div>
                ),
              }
            : undefined
        }
        footer={
          viewMode === 'matrix' ? (
            <div
              data-testid="st-pa-matrix-footer"
              className="px-3 py-2 bg-slate-50/90 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600"
            >
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                <span>
                  Ma trận năm{' '}
                  <strong className="text-[#14539E]">{effectiveMatrixYear}</strong>:{' '}
                  <strong className="text-slate-900">
                    {formatNumberVN(matrixRows.length)}
                  </strong>{' '}
                  mã hàng
                </span>
                <span className="text-slate-300">|</span>
                <span className="inline-flex items-center gap-1.5 font-sans">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-slate-200 border border-slate-300" />
                  Mốc gốc A1
                </span>
                <span className="inline-flex items-center gap-1.5 font-sans text-emerald-700">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-emerald-100 border border-emerald-300" />
                  Giảm đơn giá
                </span>
                <span className="inline-flex items-center gap-1.5 font-sans text-rose-600">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-rose-100 border border-rose-300" />
                  Tăng đơn giá
                </span>
              </div>
              <span className="text-slate-500">
                Rê chuột vào từng thẻ phiên bản để xem chi tiết thay đổi đơn giá
              </span>
            </div>
          ) : undefined
        }
      >
        {/* Loading / Error / Empty Catalog / Empty State */}
        {(isFetchingCatalog && catalogProducts.length === 0) ||
        (isLoadingAdjustments && rawAdjustments.length === 0) ? (
          <div
            data-testid="st-pa-loading-state"
            className="p-12 flex flex-col items-center justify-center gap-2.5 text-xs text-slate-500"
          >
            <Loader2 className="w-5 h-5 animate-spin text-[#14539E]" />
            <span>Đang tải dữ liệu điều chỉnh đơn giá...</span>
          </div>
        ) : (catalogFetchError && catalogProducts.length === 0) ||
          (adjustmentsFetchError && rawAdjustments.length === 0) ? (
          <div
            data-testid="st-pa-error-state"
            className="p-10 text-center space-y-2.5"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-rose-700">
              Không thể tải dữ liệu:{' '}
              {catalogFetchError || adjustmentsFetchError}
            </div>
            <button
              type="button"
              onClick={() => {
                void loadCatalogMasterData();
                void loadAdjustmentsData(false);
              }}
              className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-[#14539E] cursor-pointer inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Thử tải lại</span>
            </button>
          </div>
        ) : catalogProducts.length === 0 && rawAdjustments.length === 0 ? (
          <div
            data-testid="st-pa-empty-catalog-state"
            className="p-10 text-center space-y-3"
          >
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
              <PackageOpen className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <div className="text-xs font-bold text-slate-800">
                Danh mục sản phẩm hiện đang trống
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Vui lòng thêm sản phẩm vào{' '}
                <strong className="text-slate-700">Danh mục sản phẩm</strong>{' '}
                trước để hệ thống tự động liên kết Line, Khách hàng, Tên hàng, Quy cách và mốc đơn giá gốc A1.
              </p>
            </div>
            {onNavigateToCatalog && (
              <button
                type="button"
                data-testid="st-pa-goto-catalog-btn"
                onClick={onNavigateToCatalog}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors"
              >
                <Package className="w-3.5 h-3.5" />
                <span>Mở Danh mục sản phẩm</span>
              </button>
            )}
          </div>
        ) : (viewMode === 'detail' && filteredRecords.length === 0) ||
          (viewMode === 'matrix' && matrixRows.length === 0) ? (
          <div
            data-testid="st-pa-empty-state"
            className="p-10 text-center space-y-3"
          >
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <div className="text-xs font-bold text-slate-800">
                {revisionRecords.length === 0
                  ? 'Chưa có bản ghi điều chỉnh đơn giá nào'
                  : yearFilter !== 'ALL' && !hasActiveFilters
                  ? `Chưa có đợt điều chỉnh nào trong Năm ${yearFilter}`
                  : 'Không tìm thấy dữ liệu điều chỉnh đơn giá khớp bộ lọc hiện tại'}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Hãy thêm đợt điều chỉnh từ phiên bản A2 trở lên bằng cách nhấn{' '}
                <strong className="text-slate-700">+ Thêm thủ công</strong> hoặc{' '}
                <strong className="text-slate-700">Nhập &amp; Tính từ Excel</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                data-testid="st-pa-empty-add-btn"
                onClick={handleOpenCreateDrawer}
                className={PRIMARY_ADD_BTN_CLASS}
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Thêm thủ công</span>
              </button>
              <button
                type="button"
                data-testid="st-pa-empty-import-btn"
                onClick={() => setIsImportModalOpen(true)}
                className="h-8 px-3 rounded-lg border border-[#14539E]/30 bg-white hover:bg-blue-50 text-[#14539E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Nhập &amp; Tính từ Excel</span>
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Đặt lại bộ lọc</span>
                </button>
              )}
            </div>
          </div>
        ) : viewMode === 'detail' ? (
          /* CHẾ ĐỘ 1: BẢNG CHI TIẾT VỪA KHÍT 100% CHIỀU RỘNG (không cuộn ngang, hỗ trợ chọn cột hiển thị) */
          <table
            data-testid="st-pa-detail-table"
            className="w-full table-fixed border-collapse text-left"
          >
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-bold text-slate-600 uppercase tracking-tight">
              <tr>
                {/* 1. STT (Cố định) */}
                <th
                  data-testid="st-pa-detail-th-stt"
                  className="w-[36px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200"
                >
                  STT
                </th>

                {/* 2. Tháng */}
                {columnVisibility.month && (
                  <th
                    data-testid="st-pa-detail-th-month"
                    className="w-[52px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 whitespace-nowrap"
                  >
                    Tháng
                  </th>
                )}

                {/* 3. Line */}
                {columnVisibility.line && (
                  <th
                    data-testid="st-pa-detail-th-line"
                    className="w-[44px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 whitespace-nowrap"
                  >
                    Line
                  </th>
                )}

                {/* 4. Khách hàng */}
                {columnVisibility.customer && (
                  <th
                    data-testid="st-pa-detail-th-customer"
                    className="w-[82px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight"
                  >
                    Khách hàng
                  </th>
                )}

                {/* 5. Tên hàng */}
                {columnVisibility.productName && (
                  <th
                    data-testid="st-pa-detail-th-productName"
                    className={`${
                      contentColVisible ? 'w-[88px]' : 'w-auto'
                    } bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200`}
                  >
                    Tên hàng
                  </th>
                )}

                {/* 6. Mã hàng (Cố định) */}
                <th
                  data-testid="st-pa-detail-th-productCode"
                  className="w-[116px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200"
                >
                  Mã hàng
                </th>

                {/* 7. Quy cách */}
                {columnVisibility.spec && (
                  <th
                    data-testid="st-pa-detail-th-spec"
                    className="w-[68px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight"
                  >
                    Quy cách
                  </th>
                )}

                {/* 8. Phiên bản (Cố định) */}
                <th
                  data-testid="st-pa-detail-th-version"
                  className="w-[56px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 leading-tight"
                >
                  Phiên bản
                </th>

                {/* 9. Hạng mục */}
                {columnVisibility.category && (
                  <th
                    data-testid="st-pa-detail-th-category"
                    className="w-[96px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight"
                  >
                    Hạng mục
                  </th>
                )}

                {/* 10. Nội dung thay đổi (chiếm phần không gian linh hoạt còn lại) */}
                {columnVisibility.changeContent && (
                  <th
                    data-testid="st-pa-detail-th-changeContent"
                    className="w-auto bg-slate-100 px-2 py-2 border-r border-b border-slate-200"
                  >
                    Nội dung thay đổi
                  </th>
                )}

                {/* 11. Ngày áp dụng */}
                {columnVisibility.appliedDate && (
                  <th
                    data-testid="st-pa-detail-th-appliedDate"
                    className="w-[80px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 leading-tight"
                  >
                    Ngày áp dụng
                  </th>
                )}

                {/* 12. Đơn giá cũ */}
                {columnVisibility.oldPrice && (
                  <th
                    data-testid="st-pa-detail-th-oldPrice"
                    className="w-[62px] bg-slate-100 px-1.5 py-2 text-right border-r border-b border-slate-200 leading-tight"
                  >
                    Đơn giá cũ
                  </th>
                )}

                {/* 13. Đơn giá mới */}
                {columnVisibility.newPrice && (
                  <th
                    data-testid="st-pa-detail-th-newPrice"
                    className="w-[62px] bg-slate-100 px-1.5 py-2 text-right border-r border-b border-slate-200 leading-tight"
                  >
                    Đơn giá mới
                  </th>
                )}

                {/* 14. Tỷ lệ % */}
                {columnVisibility.changeRate && (
                  <th
                    data-testid="st-pa-detail-th-changeRate"
                    className="w-[58px] bg-slate-100 px-1.5 py-2 text-right border-r border-b border-slate-200 leading-tight"
                  >
                    Tỷ lệ %
                  </th>
                )}

                {/* 15. Thao tác (Cố định - chỉ 1 nút Sửa) */}
                <th
                  data-testid="st-pa-detail-th-actions"
                  className="w-[48px] bg-slate-100 px-1 py-2 text-center border-b border-slate-200"
                >
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="text-[11.5px]">
              {paginatedRecords.map((item, idx) => {
                const stt =
                  (paginationMeta.currentPage - 1) * pageSize + idx + 1;
                const isDecrease = item.changeRate < -0.001;
                const isIncrease = item.changeRate > 0.001;

                return (
                  <tr
                    key={item.id}
                    data-testid={`st-pa-row-${item.id}`}
                    className="bg-white hover:bg-slate-50 transition-colors"
                  >
                    {/* 1. STT */}
                    <td className="px-1 py-2 text-center font-mono text-[11px] text-slate-500 border-r border-b border-slate-200/80 tabular-nums">
                      {stt}
                    </td>

                    {/* 2. Tháng */}
                    {columnVisibility.month && (
                      <td className="px-1 py-2 text-center font-mono font-semibold text-slate-700 border-r border-b border-slate-200/80 tabular-nums">
                        {formatAdjustmentMonthNumber(item.appliedDate)}
                      </td>
                    )}

                    {/* 3. Line */}
                    {columnVisibility.line && (
                      <td
                        title={item.line}
                        className="px-1 py-2 text-center font-semibold text-slate-700 border-r border-b border-slate-200/80 overflow-hidden"
                      >
                        <span className="block truncate">{item.line}</span>
                      </td>
                    )}

                    {/* 4. Khách hàng */}
                    {columnVisibility.customer && (
                      <td
                        title={item.customer}
                        className="px-1.5 py-2 font-medium text-[11px] text-slate-700 border-r border-b border-slate-200/80 overflow-hidden"
                      >
                        <span className="block truncate">{item.customer}</span>
                      </td>
                    )}

                    {/* 5. Tên hàng */}
                    {columnVisibility.productName && (
                      <td className="px-1.5 py-2 text-slate-800 font-medium border-r border-b border-slate-200/80 overflow-hidden">
                        <span
                          className="block truncate text-[11px]"
                          title={item.productName}
                        >
                          {item.productName}
                        </span>
                      </td>
                    )}

                    {/* 6. Mã hàng */}
                    <td className="px-1.5 py-2 border-r border-b border-slate-200/80 overflow-hidden">
                      <div className="flex flex-col items-start min-w-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEditRecord(item.id)}
                          title={`Mở chi tiết & sửa lịch sử của ${item.productCode}`}
                          className="max-w-full truncate font-mono text-[10.5px] font-bold text-[#14539E] hover:text-[#0F3E77] hover:underline cursor-pointer text-left"
                        >
                          {item.productCode}
                        </button>
                        {!item.catalogMatched && (
                          <span
                            data-testid="st-pa-unmatched-badge"
                            title="Chưa có trong Danh mục sản phẩm"
                            className="mt-0.5 max-w-full truncate inline-flex items-center px-1 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9.5px] font-medium whitespace-nowrap"
                          >
                            Chưa có trong DM
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 7. Quy cách */}
                    {columnVisibility.spec && (
                      <td
                        title={item.spec}
                        className="px-1.5 py-2 text-[11px] text-slate-600 border-r border-b border-slate-200/80 overflow-hidden"
                      >
                        <span className="block truncate">{item.spec}</span>
                      </td>
                    )}

                    {/* 8. Phiên bản (Định dạng tối giản: văn bản bình thường, bỏ badge & dòng phụ) */}
                    <td className="px-1 py-2 text-center font-mono text-[11px] font-semibold text-slate-800 border-r border-b border-slate-200/80 tabular-nums">
                      {item.version}
                    </td>

                    {/* 9. Hạng mục (Định dạng tối giản: văn bản bình thường, bỏ badge màu) */}
                    {columnVisibility.category && (
                      <td
                        title={item.category}
                        className="px-1.5 py-2 text-[11px] text-slate-700 border-r border-b border-slate-200/80 overflow-hidden"
                      >
                        <span className="block truncate">{item.category}</span>
                      </td>
                    )}

                    {/* 10. Nội dung thay đổi (chiếm không gian linh hoạt còn lại, cắt gọn 1 dòng + tooltip) */}
                    {columnVisibility.changeContent && (
                      <td className="px-2 py-2 text-slate-600 border-r border-b border-slate-200/80 overflow-hidden">
                        <p
                          className="truncate text-[11.5px]"
                          title={item.changeContent}
                        >
                          {item.changeContent}
                        </p>
                      </td>
                    )}

                    {/* 11. Ngày áp dụng */}
                    {columnVisibility.appliedDate && (
                      <td className="px-1 py-2 text-center font-mono text-[10.5px] text-slate-700 border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums">
                        {formatAdjustmentDateVN(item.appliedDate)}
                      </td>
                    )}

                    {/* 12. Đơn giá cũ */}
                    {columnVisibility.oldPrice && (
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] text-slate-600 border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums">
                        {formatAdjustmentDecimalVN(item.oldPrice)}
                      </td>
                    )}

                    {/* 13. Đơn giá mới */}
                    {columnVisibility.newPrice && (
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] font-bold text-slate-900 border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums">
                        {item.newPrice <= 0 ? (
                          <span
                            data-testid={`st-pa-waiting-file2-${item.id}`}
                            title="Mới nhập từ File 1, đang chờ dữ liệu đơn giá chi tiết từ File 2"
                            className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold font-sans"
                          >
                            Chờ File 2
                          </span>
                        ) : (
                          formatAdjustmentDecimalVN(item.newPrice)
                        )}
                      </td>
                    )}

                    {/* 14. Tỷ lệ % */}
                    {columnVisibility.changeRate && (
                      <td
                        className={`px-1.5 py-2 text-right font-mono text-[11px] font-bold border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums ${
                          isDecrease
                            ? 'text-emerald-700'
                            : isIncrease
                            ? 'text-rose-600'
                            : 'text-slate-500 font-medium'
                        }`}
                      >
                        {formatAdjustmentPercentVN(item.changeRate, {
                          signed: true,
                        })}
                      </td>
                    )}

                    {/* 15. Thao tác (Chỉ giữ lại duy nhất 1 nút Sửa) */}
                    <td className="px-1 py-2 text-center border-b border-slate-200/80">
                      <button
                        type="button"
                        data-testid={`st-pa-edit-btn-${item.id}`}
                        onClick={() => handleOpenEditRecord(item.id)}
                        aria-label={`Sửa ${item.productCode} phiên bản ${item.version}`}
                        title="Sửa / Xem chi tiết bản ghi"
                        className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-blue-50 text-slate-600 hover:text-[#14539E] hover:border-blue-200 inline-flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          /* CHẾ ĐỘ 2: MA TRẬN TỔNG QUAN NĂM (12 THÁNG - vừa khít 100% khung nhìn, không cuộn ngang) */
          <table
            data-testid="st-pa-matrix-table"
            className="w-full table-fixed border-collapse text-left"
          >
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-bold text-slate-600 uppercase tracking-tight">
              <tr>
                <th className="w-[34px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200">
                  STT
                </th>
                <th className="w-[38px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200">
                  Line
                </th>
                <th className="w-[80px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight">
                  Khách hàng
                </th>
                <th className="w-[114px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200">
                  Mã hàng
                </th>
                <th className="w-auto bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200">
                  Tên hàng
                </th>
                <th className="w-[72px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight">
                  Quy cách
                </th>
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <th
                    key={m}
                    className="w-[44px] bg-slate-100 px-0.5 py-2 text-center border-r border-b border-slate-200"
                  >
                    T{String(m).padStart(2, '0')}
                  </th>
                ))}
                <th className="w-[52px] bg-slate-100 px-1 py-2 text-center border-b border-slate-200 leading-tight">
                  Tổng sửa
                </th>
              </tr>
            </thead>
            <tbody className="text-[11.5px]">
              {matrixRows.map((row, idx) => (
                <tr
                  key={row.productCode}
                  data-testid={`st-pa-matrix-row-${row.productCode}`}
                  className="bg-white hover:bg-slate-50 transition-colors"
                >
                  <td className="px-1 py-2 text-center font-mono text-[11px] text-slate-500 border-r border-b border-slate-200/80 tabular-nums">
                    {idx + 1}
                  </td>
                  <td
                    title={row.line}
                    className="px-1 py-2 text-center font-semibold text-slate-700 border-r border-b border-slate-200/80 overflow-hidden"
                  >
                    <span className="block truncate">{row.line}</span>
                  </td>
                  <td
                    title={row.customer}
                    className="px-1.5 py-2 font-medium text-[11px] text-slate-700 border-r border-b border-slate-200/80 overflow-hidden"
                  >
                    <span className="block truncate">{row.customer}</span>
                  </td>
                  <td className="px-1.5 py-2 border-r border-b border-slate-200/80 overflow-hidden">
                    <div className="flex flex-col items-start min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenEditByProductCode(row.productCode)
                        }
                        title={`Mở chi tiết & lịch sử phiên bản của ${row.productCode}`}
                        className="max-w-full truncate font-mono text-[10.5px] font-bold text-[#14539E] hover:text-[#0F3E77] hover:underline cursor-pointer text-left"
                      >
                        {row.productCode}
                      </button>
                      {!row.catalogMatched && (
                        <span
                          title="Chưa có trong Danh mục sản phẩm"
                          className="mt-0.5 max-w-full truncate inline-flex items-center px-1 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9.5px] font-medium whitespace-nowrap"
                        >
                          Chưa có trong DM
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-1.5 py-2 text-slate-800 font-medium border-r border-b border-slate-200/80 overflow-hidden">
                    <span
                      className="block truncate text-[11px]"
                      title={row.productName}
                    >
                      {row.productName}
                    </span>
                  </td>
                  <td
                    title={row.spec}
                    className="px-1.5 py-2 text-[11px] text-slate-600 border-r border-b border-slate-200/80 overflow-hidden"
                  >
                    <span className="block truncate">{row.spec}</span>
                  </td>
                  {Array.from({ length: 12 }, (_, mIdx) => mIdx + 1).map(
                    (month) => {
                      const versions = row.months[month] || [];
                      return (
                        <td
                          key={month}
                          className="px-0.5 py-1.5 text-center border-r border-b border-slate-200/80 align-middle"
                        >
                          {versions.length === 0 ? (
                            <span className="text-slate-300 select-none">—</span>
                          ) : (
                            <div className="flex flex-wrap items-center justify-center gap-0.5">
                              {versions.map((ver) => {
                                const isBase =
                                  ver.version.trim().toUpperCase() === 'A1';
                                const isDec = ver.changeRate < -0.001;
                                const isInc = ver.changeRate > 0.001;
                                const badgeStyle = isBase
                                  ? 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200/80'
                                  : isDec
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                  : isInc
                                  ? 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                                  : 'bg-blue-50 text-[#14539E] border-blue-200 hover:bg-blue-100';

                                return (
                                  <button
                                    key={ver.id}
                                    type="button"
                                    data-testid={`st-pa-matrix-badge-${ver.productCode}-${ver.version}`}
                                    onMouseEnter={(e) =>
                                      openHoverTooltip(e.currentTarget, ver)
                                    }
                                    onMouseLeave={() => setHoveredBadge(null)}
                                    onFocus={(e) =>
                                      openHoverTooltip(e.currentTarget, ver)
                                    }
                                    onBlur={() => setHoveredBadge(null)}
                                    onClick={() => {
                                      if (!isBase) {
                                        handleOpenEditRecord(ver.id);
                                      }
                                    }}
                                    aria-label={`${ver.productCode} phiên bản ${ver.version} ngày ${formatAdjustmentDateVN(ver.appliedDate)}`}
                                    className={`px-1 py-0.5 rounded border font-mono text-[10px] font-bold cursor-pointer transition-colors tabular-nums ${badgeStyle}`}
                                  >
                                    {ver.version}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    }
                  )}
                  <td className="px-1 py-2 text-center font-mono font-bold text-[#14539E] border-b border-slate-200/80 tabular-nums">
                    {formatNumberVN(row.totalAdjustments)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataTableCardShell>

      {/* Shared Detail Drawer: Thêm thủ công + Sửa + Lịch sử A1->An + Xóa có xác nhận */}
      <StPriceAdjustmentDetailDrawer
        isOpen={drawerState.isOpen}
        mode={drawerState.mode}
        record={drawerRecord}
        catalogIndex={catalogIndex}
        allRevisions={revisionRecords}
        categories={categoryOptions}
        isSubmitting={isSubmittingDrawer}
        onSelectHistoryRecord={(rec) => handleOpenEditRecord(rec.id)}
        onSubmit={handleSubmitDrawer}
        onDelete={handleDeleteDrawerRecord}
        onClose={() => {
          if (!isSubmittingDrawer) {
            setDrawerState({ isOpen: false, mode: 'create', recordId: null });
          }
        }}
      />

      {/* Two-file Excel Import & Preview Modal */}
      <StPriceAdjustmentImportModal
        isOpen={isImportModalOpen}
        products={catalogProducts}
        newProductStatuses={catalogStatuses}
        existingAdjustments={rawAdjustments}
        categories={categoryOptions}
        currentUserName={currentUserName}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={handleImportSuccess}
      />

      {/* Floating Fixed Hover Tooltip for Matrix Version Badges */}
      {hoveredBadge && (
        <div
          role="tooltip"
          data-testid="st-pa-matrix-tooltip"
          style={{
            left: `${hoveredBadge.x}px`,
            top: `${hoveredBadge.y}px`,
            transform:
              hoveredBadge.placement === 'bottom'
                ? 'translate(-50%, 0)'
                : 'translate(-50%, -100%)',
          }}
          className="fixed z-50 w-80 pointer-events-none bg-slate-900 text-white rounded-xl border border-slate-700 shadow-2xl p-3 text-xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/80">
            <span className="font-mono font-bold text-white">
              {hoveredBadge.record.productCode} · Phiên bản{' '}
              {hoveredBadge.record.version}
            </span>
            <span className="text-[11px] font-medium text-blue-200">
              {hoveredBadge.record.category}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400">Ngày áp dụng:</span>
            <span className="font-mono font-semibold text-slate-100 tabular-nums">
              {formatAdjustmentDateVN(hoveredBadge.record.appliedDate)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400">Đơn giá:</span>
            <span className="font-mono font-semibold tabular-nums">
              <span className="text-slate-300">
                {formatAdjustmentDecimalVN(hoveredBadge.record.oldPrice)}
              </span>{' '}
              <span className="text-slate-500">→</span>{' '}
              <span className="text-white font-bold">
                {hoveredBadge.record.newPrice <= 0
                  ? 'Chờ File 2'
                  : formatAdjustmentDecimalVN(hoveredBadge.record.newPrice)}
              </span>{' '}
              <span
                className={
                  hoveredBadge.record.changeRate < -0.001
                    ? 'text-emerald-400 font-bold'
                    : hoveredBadge.record.changeRate > 0.001
                    ? 'text-rose-400 font-bold'
                    : 'text-slate-300'
                }
              >
                (
                {formatAdjustmentPercentVN(hoveredBadge.record.changeRate, {
                  signed: true,
                })}
                )
              </span>
            </span>
          </div>

          <div className="pt-1 border-t border-slate-700/80 text-[11px] text-slate-200 leading-relaxed">
            <span className="text-slate-400 block mb-0.5">
              Nội dung thay đổi:
            </span>
            {hoveredBadge.record.changeContent}
          </div>
        </div>
      )}
    </div>
  );
};
