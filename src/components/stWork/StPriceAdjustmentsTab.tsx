import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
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
  Settings,
  Upload,
  X,
} from 'lucide-react';
import {
  formatNumberVN,
  getFriendlyErrorMessage,
} from '../../utils/errorAndSecurityService';
import { paginateItems } from '../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import { emitSyncDomain } from '../../hooks/useGlobalRealtimeSync';
import { StNewProductStatus, StProduct } from '../../utils/stWorkLogic';
import {
  deleteStPriceAdjustment,
  fetchStNewProductStatuses,
  fetchStPriceAdjustmentCategories,
  fetchStPriceAdjustments,
  fetchStProducts,
  getCachedStNewProductStatuses,
  getCachedStPriceAdjustmentCategories,
  getCachedStPriceAdjustments,
  getCachedStProducts,
  isStWorkCacheFresh,
  saveStPriceAdjustmentCategories,
  ST_CACHE_KEYS,
  StPriceAdjustment,
  subscribeStWorkCache,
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
  extractUniqueAdjustmentLines,
  extractUniqueAdjustmentYears,
  filterAdjustmentsForDetailAndKpi,
  filterStPriceAdjustments,
  formatAdjustmentDateVN,
  formatAdjustmentDecimalVN,
  formatAdjustmentMonthNumber,
  formatAdjustmentPercentVN,
  getDefaultDetailColumnVisibility,
  getWeekOfMonthFromIsoDate,
  loadSavedDetailColumnVisibility,
  mapStPriceAdjustmentToRecord,
  mergePriceAdjustmentCategoryOptions,
  saveDetailColumnVisibility,
  sortStPriceAdjustmentsDesc,
  ST_PRICE_ADJUSTMENT_CATEGORIES,
  ST_PRICE_ADJUSTMENT_STANDARD_LINES,
  StPriceAdjustmentRecord,
  StPriceAdjustmentTrendFilter,
  StPriceAdjustmentViewMode,
  StPriceAdjustmentWeekFilter,
  TOGGLEABLE_DETAIL_COLUMNS,
  ToggleableDetailColumnKey,
} from '../../utils/stPriceAdjustmentsLogic';
import {
  DataTableCardShell,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';
import { ViewModeSwitcherBar } from '../common/ViewModeSwitcherBar';
import { StPriceAdjustmentCategoryManagerModal } from './StPriceAdjustmentCategoryManagerModal';
import { StPriceAdjustmentDetailDrawer } from './StPriceAdjustmentDetailDrawer';
import { StPriceAdjustmentImportModal } from './StPriceAdjustmentImportModal';
import { ProductCodeCopyButton } from './ProductCodeCopyButton';

function parseYearFilterValue(yearFilter: string): number | undefined {
  if (!yearFilter || yearFilter === 'ALL') return undefined;
  const parsed = Number(yearFilter);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : undefined;
}

function filterAdjustmentRowsByYear(
  rows: ReadonlyArray<StPriceAdjustment>,
  yearFilter: string
): StPriceAdjustment[] {
  const yearNum = parseYearFilterValue(yearFilter);
  if (yearNum === undefined) return [...rows];
  return rows.filter((r) => r.report_year === yearNum);
}

function haveAdjustmentRowsChanged(
  prev: ReadonlyArray<StPriceAdjustment>,
  next: ReadonlyArray<StPriceAdjustment>
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.updated_at !== b.updated_at ||
      a.product_code !== b.product_code ||
      a.version !== b.version ||
      a.change_category !== b.change_category ||
      a.change_content !== b.change_content ||
      a.applied_date !== b.applied_date ||
      a.old_price !== b.old_price ||
      a.new_price !== b.new_price
    ) {
      return true;
    }
  }
  return false;
}

function haveProductRowsChanged(
  prev: ReadonlyArray<StProduct>,
  next: ReadonlyArray<StProduct>
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.product_code !== b.product_code ||
      a.updated_at !== b.updated_at ||
      a.line_name !== b.line_name ||
      a.customer_short_name !== b.customer_short_name ||
      a.product_name !== b.product_name ||
      a.specification !== b.specification
    ) {
      return true;
    }
  }
  return false;
}

function haveStatusRowsChanged(
  prev: ReadonlyArray<StNewProductStatus>,
  next: ReadonlyArray<StNewProductStatus>
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.product_id !== b.product_id ||
      a.unit_price !== b.unit_price ||
      a.updated_at !== b.updated_at ||
      a.st_date !== b.st_date ||
      a.price_applied_at !== b.price_applied_at
    ) {
      return true;
    }
  }
  return false;
}

function haveCategoriesChanged(
  prev: ReadonlyArray<string>,
  next: ReadonlyArray<string>
): boolean {
  if (prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i += 1) {
    if (prev[i] !== next[i]) return true;
  }
  return false;
}

export interface StPriceAdjustmentsTabProps {
  products?: StProduct[];
  newProductStatuses?: StNewProductStatus[];
  initialPriceAdjustments?: StPriceAdjustment[];
  categories?: string[];
  isCatalogLoading?: boolean;
  currentUserName?: string | null;
  realtimeTick?: number;
  onAdjustmentsChanged?: (rows: StPriceAdjustment[]) => void;
  onCategoriesChanged?: (categories: string[]) => void;
  onNavigateToCatalog?: () => void;
  onShowToast?: (message: string) => void;
}

interface MatrixHoverTooltipState {
  record: EnrichedStPriceAdjustmentRecord;
  x: number;
  y: number;
  placement: 'top' | 'bottom';
}

interface InlineCategoryMenuState {
  recordId: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom';
  minWidth: number;
}

export const StPriceAdjustmentsTab: React.FC<StPriceAdjustmentsTabProps> = ({
  products: propProducts,
  newProductStatuses: propStatuses,
  initialPriceAdjustments: propAdjustments,
  categories: propCategories,
  isCatalogLoading: propIsCatalogLoading = false,
  currentUserName = null,
  realtimeTick = 0,
  onAdjustmentsChanged,
  onCategoriesChanged,
  onNavigateToCatalog,
  onShowToast,
}) => {
  const [viewMode, setViewMode] =
    useState<StPriceAdjustmentViewMode>('detail');

  // Filter states (7-component standard bar; Year & Month default to current calendar period)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [yearFilter, setYearFilter] = useState<string>(() =>
    String(new Date().getFullYear())
  );
  const [monthFilter, setMonthFilter] = useState<string>(() =>
    String(new Date().getMonth() + 1)
  );
  const [weekFilter, setWeekFilter] =
    useState<StPriceAdjustmentWeekFilter>('ALL');
  const [lineFilter, setLineFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [trendFilter, setTrendFilter] =
    useState<StPriceAdjustmentTrendFilter>('ALL');

  const initialYearNum = useMemo(
    () => parseYearFilterValue(yearFilter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Hydrate tức thì 0ms từ SWR Cache hoặc props đã có trong Workspace (không bật spinner che bảng nếu đã có cache/props)
  const [catalogProducts, setCatalogProducts] = useState<StProduct[]>(() => {
    if (propProducts && propProducts.length > 0) return propProducts;
    return getCachedStProducts('summary') ?? [];
  });
  const [catalogStatuses, setCatalogStatuses] = useState<StNewProductStatus[]>(
    () => {
      if (propStatuses && propStatuses.length > 0) return propStatuses;
      return getCachedStNewProductStatuses('price_summary') ?? [];
    }
  );
  const [isFetchingCatalog, setIsFetchingCatalog] = useState<boolean>(() => {
    const hasProps = Boolean(propProducts && propProducts.length > 0);
    const hasCache = getCachedStProducts('summary') !== null;
    if (hasProps || hasCache) return false;
    if (propProducts !== undefined && !propIsCatalogLoading) return false;
    return true;
  });
  const [catalogFetchError, setCatalogFetchError] = useState<string | null>(
    null
  );

  // Dữ liệu thật bảng st_price_adjustments: hiển thị ngay từ SWR Cache / props
  const [rawAdjustments, setRawAdjustments] = useState<StPriceAdjustment[]>(
    () => {
      const cached = getCachedStPriceAdjustments(initialYearNum);
      if (cached !== null) return cached;
      if (propAdjustments && propAdjustments.length > 0) {
        return filterAdjustmentRowsByYear(propAdjustments, yearFilter);
      }
      return [];
    }
  );
  const [configuredCategories, setConfiguredCategories] = useState<string[]>(
    () => {
      if (propCategories && propCategories.length > 0) return propCategories;
      const cachedCats = getCachedStPriceAdjustmentCategories();
      return cachedCats.length > 0
        ? cachedCats
        : [...ST_PRICE_ADJUSTMENT_CATEGORIES];
    }
  );
  const [isLoadingAdjustments, setIsLoadingAdjustments] = useState<boolean>(
    () => {
      const hasCached = getCachedStPriceAdjustments(initialYearNum) !== null;
      const hasProps = Boolean(propAdjustments && propAdjustments.length > 0);
      if (hasCached || hasProps) return false;
      if (propAdjustments !== undefined && !propIsCatalogLoading) return false;
      return true;
    }
  );
  const [adjustmentsFetchError, setAdjustmentsFetchError] = useState<
    string | null
  >(null);

  const syncRequestSeqRef = useRef<number>(0);

  // Đồng bộ khi dữ liệu Danh mục / Hạng mục / Điều chỉnh từ Workspace cập nhật qua Realtime hoặc Snapshot
  useEffect(() => {
    if (propProducts && (propProducts.length > 0 || !propIsCatalogLoading)) {
      setCatalogProducts((prev) =>
        haveProductRowsChanged(prev, propProducts) ? propProducts : prev
      );
      setIsFetchingCatalog(false);
    }
  }, [propProducts, propIsCatalogLoading]);

  useEffect(() => {
    if (propStatuses && (propStatuses.length > 0 || !propIsCatalogLoading)) {
      setCatalogStatuses((prev) =>
        haveStatusRowsChanged(prev, propStatuses) ? propStatuses : prev
      );
    }
  }, [propStatuses, propIsCatalogLoading]);

  useEffect(() => {
    if (propCategories && propCategories.length > 0) {
      setConfiguredCategories((prev) =>
        haveCategoriesChanged(prev, propCategories) ? propCategories : prev
      );
    }
  }, [propCategories]);

  useEffect(() => {
    if (!propAdjustments) return;
    if (propAdjustments.length === 0 && propIsCatalogLoading) return;
    const filteredForSelectedYear = filterAdjustmentRowsByYear(
      propAdjustments,
      yearFilter
    );
    setRawAdjustments((prev) =>
      haveAdjustmentRowsChanged(prev, filteredForSelectedYear)
        ? sortStPriceAdjustmentsDesc(filteredForSelectedYear)
        : prev
    );
    setIsLoadingAdjustments(false);
  }, [propAdjustments, propIsCatalogLoading, yearFilter]);

  const syncTabData = useCallback(
    async (
      targetYearFilter: string,
      options?: { showSpinnerIfEmpty?: boolean }
    ) => {
      const reqId = ++syncRequestSeqRef.current;
      const targetYear = parseYearFilterValue(targetYearFilter);
      const cachedRows = getCachedStPriceAdjustments(targetYear);
      const cachedProducts = getCachedStProducts('summary');

      if (options?.showSpinnerIfEmpty) {
        if (cachedRows === null && rawAdjustments.length === 0) {
          setIsLoadingAdjustments(true);
        }
        if (cachedProducts === null && catalogProducts.length === 0) {
          setIsFetchingCatalog(true);
        }
      }

      setCatalogFetchError(null);
      setAdjustmentsFetchError(null);

      try {
        const [
          adjustmentsResult,
          productsResult,
          statusesResult,
          categoriesResult,
        ] = await Promise.all([
          fetchStPriceAdjustments(targetYear)
            .then((rows) => ({ ok: true as const, rows }))
            .catch((err) => ({ ok: false as const, err })),
          fetchStProducts({ selectMode: 'summary' })
            .then((rows) => ({ ok: true as const, rows }))
            .catch((err) => ({ ok: false as const, err })),
          fetchStNewProductStatuses({ selectMode: 'price_summary' })
            .then((rows) => ({ ok: true as const, rows }))
            .catch((err) => ({ ok: false as const, err })),
          propCategories && propCategories.length > 0
            ? Promise.resolve({ ok: true as const, rows: propCategories })
            : fetchStPriceAdjustmentCategories()
                .then((rows) => ({ ok: true as const, rows }))
                .catch((err) => ({ ok: false as const, err })),
        ]);

        if (syncRequestSeqRef.current !== reqId) return;

        if (adjustmentsResult.ok) {
          setRawAdjustments((prev) =>
            haveAdjustmentRowsChanged(prev, adjustmentsResult.rows)
              ? adjustmentsResult.rows
              : prev
          );
        } else {
          setAdjustmentsFetchError(
            getFriendlyErrorMessage(adjustmentsResult.err)
          );
        }

        if (productsResult.ok) {
          setCatalogProducts((prev) =>
            haveProductRowsChanged(prev, productsResult.rows)
              ? productsResult.rows
              : prev
          );
        } else {
          setCatalogFetchError(getFriendlyErrorMessage(productsResult.err));
        }

        if (statusesResult.ok) {
          setCatalogStatuses((prev) =>
            haveStatusRowsChanged(prev, statusesResult.rows)
              ? statusesResult.rows
              : prev
          );
        } else if (productsResult.ok) {
          setCatalogFetchError(getFriendlyErrorMessage(statusesResult.err));
        }

        if (categoriesResult.ok && categoriesResult.rows.length > 0) {
          setConfiguredCategories((prev) =>
            haveCategoriesChanged(prev, categoriesResult.rows)
              ? categoriesResult.rows
              : prev
          );
        }
      } finally {
        if (syncRequestSeqRef.current === reqId) {
          setIsLoadingAdjustments(false);
          setIsFetchingCatalog(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [propCategories]
  );

  // Đồng bộ nền song song (Promise.all) khi mở tab hoặc chuyển Năm lọc (bỏ qua nếu SWR cache còn mới)
  useEffect(() => {
    const yearNum = parseYearFilterValue(yearFilter);
    const cached = getCachedStPriceAdjustments(yearNum);
    if (cached !== null) {
      setRawAdjustments((prev) =>
        haveAdjustmentRowsChanged(prev, cached) ? cached : prev
      );
      setIsLoadingAdjustments(false);
    }
    const adjKey = `${ST_CACHE_KEYS.PRICE_ADJUSTMENTS_PREFIX}${
      yearNum !== undefined ? yearNum : 'ALL'
    }`;
    const isAdjFresh =
      isStWorkCacheFresh(adjKey) ||
      (yearNum !== undefined &&
        isStWorkCacheFresh(ST_CACHE_KEYS.PRICE_ADJUSTMENTS_ALL));
    const isProductsFresh =
      isStWorkCacheFresh(ST_CACHE_KEYS.PRODUCTS_SUMMARY) ||
      isStWorkCacheFresh(ST_CACHE_KEYS.PRODUCTS_FULL);
    const isStatusesFresh =
      isStWorkCacheFresh(ST_CACHE_KEYS.STATUSES_PRICE_SUMMARY) ||
      isStWorkCacheFresh(ST_CACHE_KEYS.STATUSES_FULL);
    const isCategoriesFresh = isStWorkCacheFresh(ST_CACHE_KEYS.PRICE_CATEGORIES);

    if (
      !(isAdjFresh && isProductsFresh && isStatusesFresh && isCategoriesFresh)
    ) {
      void syncTabData(yearFilter, { showSpinnerIfEmpty: false });
    }
  }, [yearFilter, syncTabData]);

  // Lắng nghe cập nhật từ Shared SWR Cache (vd. khi tab khác thêm/sửa sản phẩm hoặc hạng mục)
  useEffect(() => {
    const yearNum = parseYearFilterValue(yearFilter);
    const adjKey = `${ST_CACHE_KEYS.PRICE_ADJUSTMENTS_PREFIX}${
      yearNum !== undefined ? yearNum : 'ALL'
    }`;
    const unsubs = [
      subscribeStWorkCache<StProduct[]>(ST_CACHE_KEYS.PRODUCTS_SUMMARY, (data) => {
        if (!data) return;
        setCatalogProducts((prev) =>
          haveProductRowsChanged(prev, data) ? data : prev
        );
      }),
      subscribeStWorkCache<StProduct[]>(ST_CACHE_KEYS.PRODUCTS_FULL, (data) => {
        if (!data) return;
        setCatalogProducts((prev) =>
          haveProductRowsChanged(prev, data) ? data : prev
        );
      }),
      subscribeStWorkCache<StNewProductStatus[]>(
        ST_CACHE_KEYS.STATUSES_PRICE_SUMMARY,
        (data) => {
          if (!data) return;
          setCatalogStatuses((prev) =>
            haveStatusRowsChanged(prev, data) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<StNewProductStatus[]>(
        ST_CACHE_KEYS.STATUSES_FULL,
        (data) => {
          if (!data) return;
          setCatalogStatuses((prev) =>
            haveStatusRowsChanged(prev, data) ? data : prev
          );
        }
      ),
      subscribeStWorkCache<string[]>(ST_CACHE_KEYS.PRICE_CATEGORIES, (data) => {
        if (!data || data.length === 0) return;
        setConfiguredCategories((prev) =>
          haveCategoriesChanged(prev, data) ? data : prev
        );
      }),
      subscribeStWorkCache<StPriceAdjustment[]>(adjKey, (data) => {
        if (!data) return;
        setRawAdjustments((prev) =>
          haveAdjustmentRowsChanged(prev, data) ? data : prev
        );
      }),
    ];
    return () => unsubs.forEach((off) => off());
  }, [yearFilter]);

  // Đồng bộ Realtime âm thầm khi bảng st_price_adjustments thay đổi
  useEffect(() => {
    if (realtimeTick > 0) {
      void syncTabData(yearFilter, { showSpinnerIfEmpty: false });
    }
  }, [realtimeTick, yearFilter, syncTabData]);

  // Pagination (for Detail mode)
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();

  // Column visibility picker (persisted in localStorage, drop-up in footer)
  const [columnVisibility, setColumnVisibility] = useState<
    Record<ToggleableDetailColumnKey, boolean>
  >(() => loadSavedDetailColumnVisibility());
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState<boolean>(false);
  const columnPickerRef = useRef<HTMLDivElement | null>(null);

  // Category Manager Modal + Inline editing states
  const [isCategoryManagerOpen, setIsCategoryManagerOpen] =
    useState<boolean>(false);
  const [activeCategoryMenu, setActiveCategoryMenu] =
    useState<InlineCategoryMenuState | null>(null);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);
  const [editingContent, setEditingContent] = useState<{
    recordId: string;
    draft: string;
    original: string;
  } | null>(null);
  const inlineTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isCommittingContentRef = useRef<boolean>(false);
  const [savingInlineRowId, setSavingInlineRowId] = useState<string | null>(
    null
  );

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

  useEffect(() => {
    if (!activeCategoryMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        categoryMenuRef.current &&
        !categoryMenuRef.current.contains(target)
      ) {
        setActiveCategoryMenu(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveCategoryMenu(null);
      }
    };
    const handleScrollClose = (e: Event) => {
      if (
        categoryMenuRef.current &&
        categoryMenuRef.current.contains(e.target as Node)
      ) {
        return;
      }
      setActiveCategoryMenu(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    window.addEventListener('scroll', handleScrollClose, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('scroll', handleScrollClose, true);
    };
  }, [activeCategoryMenu]);

  useEffect(() => {
    if (!editingContent || !inlineTextareaRef.current) return;
    const el = inlineTextareaRef.current;
    el.style.height = 'auto';
    el.style.height = `${Math.max(40, el.scrollHeight)}px`;
  }, [editingContent?.recordId, editingContent?.draft]);

  const notifyUser = (message: string) => {
    if (onShowToast) {
      onShowToast(message);
    }
  };

  // 1. Chỉ mục & productMap tra cứu nhanh từ Danh mục sản phẩm (chỉ dựng lại khi danh mục đổi)
  const catalogIndex = useMemo(
    () => buildCatalogLookupIndex(catalogProducts, catalogStatuses),
    [catalogProducts, catalogStatuses]
  );

  const productMap = useMemo(
    () => catalogIndex.byExactCode,
    [catalogIndex]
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

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>(
      extractUniqueAdjustmentYears(revisionRecords)
    );
    if (propAdjustments) {
      for (const row of propAdjustments) {
        if (Number.isFinite(row.report_year) && row.report_year >= 2000) {
          yearSet.add(row.report_year);
        }
      }
    }
    const selectedYr = parseYearFilterValue(yearFilter);
    if (selectedYr !== undefined) {
      yearSet.add(selectedYr);
    }
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [revisionRecords, propAdjustments, yearFilter]);

  const uniqueLines = useMemo(
    () => extractUniqueAdjustmentLines(revisionRecords),
    [revisionRecords]
  );

  const lineFilterOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ln of ST_PRICE_ADJUSTMENT_STANDARD_LINES) {
      seen.add(ln.toUpperCase());
      list.push(ln);
    }
    for (const ln of uniqueLines) {
      if (!seen.has(ln.toUpperCase())) {
        seen.add(ln.toUpperCase());
        list.push(ln);
      }
    }
    return list;
  }, [uniqueLines]);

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
        weekFilter,
        fromDate: '',
        toDate: '',
        lineFilter,
        customerFilter: 'ALL',
        categoryFilter,
        trendFilter,
      }),
    [
      revisionRecords,
      searchQuery,
      yearFilter,
      monthFilter,
      weekFilter,
      lineFilter,
      categoryFilter,
      trendFilter,
    ]
  );

  // Lazy Compute: Chỉ tính nguồn & ma trận 12 tháng khi người dùng thực sự chuyển sang chế độ `Ma trận năm (12 tháng)`
  const matrixSourceRecords = useMemo(() => {
    if (viewMode !== 'matrix') return [];
    return filterStPriceAdjustments(revisionRecords, {
      searchQuery,
      yearFilter,
      monthFilter: 'ALL',
      weekFilter: 'ALL',
      fromDate: '',
      toDate: '',
      lineFilter,
      customerFilter: 'ALL',
      categoryFilter,
      trendFilter,
    });
  }, [
    viewMode,
    revisionRecords,
    searchQuery,
    yearFilter,
    lineFilter,
    categoryFilter,
    trendFilter,
  ]);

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

  // 5. Ma trận năm (12 tháng): chỉ tính khi viewMode === 'matrix'
  const matrixRows = useMemo(() => {
    if (viewMode !== 'matrix') return [];
    return buildAnnualPriceAdjustmentMatrix(
      matrixSourceRecords,
      effectiveMatrixYear,
      catalogIndex
    );
  }, [viewMode, matrixSourceRecords, effectiveMatrixYear, catalogIndex]);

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
    const next = getDefaultDetailColumnVisibility();
    for (const col of TOGGLEABLE_DETAIL_COLUMNS) {
      next[col.key] = true;
    }
    setColumnVisibility(next);
    saveDetailColumnVisibility(next);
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
    setActiveCategoryMenu(null);
    setEditingContent(null);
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

  const emitWorkspaceAdjustmentsChanged = useCallback(
    (
      nextDisplayedRows: StPriceAdjustment[],
      delta?: { upserted?: StPriceAdjustment[]; deletedId?: string }
    ) => {
      if (!onAdjustmentsChanged) return;
      if (yearFilter === 'ALL' || !propAdjustments) {
        onAdjustmentsChanged(nextDisplayedRows);
        return;
      }
      const byId = new Map<string, StPriceAdjustment>();
      for (const r of propAdjustments) {
        if (delta?.deletedId && r.id === delta.deletedId) continue;
        byId.set(r.id, r);
      }
      if (delta?.upserted) {
        for (const r of delta.upserted) {
          byId.set(r.id, r);
        }
      }
      onAdjustmentsChanged(sortStPriceAdjustmentsDesc(Array.from(byId.values())));
    },
    [onAdjustmentsChanged, propAdjustments, yearFilter]
  );

  const handleInlineUpdateRecord = async (
    item: EnrichedStPriceAdjustmentRecord,
    patch: { change_category?: string; change_content?: string },
    successMessage: string
  ) => {
    const rawRow = rawAdjustments.find((r) => r.id === item.id);
    setSavingInlineRowId(item.id);
    try {
      const saved = await upsertStPriceAdjustment(
        {
          id: item.id,
          line: rawRow?.line ?? item.line,
          customer: rawRow?.customer ?? item.customer,
          product_name: rawRow?.product_name ?? item.productName,
          product_code: rawRow?.product_code ?? item.productCode,
          spec: rawRow?.spec ?? item.spec,
          version: rawRow?.version ?? item.version,
          change_category:
            patch.change_category ?? rawRow?.change_category ?? item.category,
          change_content:
            patch.change_content ??
            rawRow?.change_content ??
            item.changeContent,
          applied_date: rawRow?.applied_date ?? item.appliedDate,
          old_price: rawRow?.old_price ?? item.oldPrice,
          new_price: rawRow?.new_price ?? item.newPrice,
          registered_by: rawRow?.registered_by ?? null,
          confirmed_date: rawRow?.confirmed_date ?? null,
          confirmed_by: rawRow?.confirmed_by ?? null,
        },
        { allowPendingPrice: true }
      );

      setRawAdjustments((prev) => {
        const next = sortStPriceAdjustmentsDesc(
          prev.map((r) => (r.id === saved.id ? saved : r))
        );
        emitWorkspaceAdjustmentsChanged(next, { upserted: [saved] });
        return next;
      });
      notifyUser(successMessage);
    } catch (err) {
      notifyUser(getFriendlyErrorMessage(err));
    } finally {
      setSavingInlineRowId(null);
    }
  };

  const handleOpenCategoryMenu = (
    el: HTMLElement,
    recordId: string
  ) => {
    if (activeCategoryMenu?.recordId === recordId) {
      setActiveCategoryMenu(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: 'top' | 'bottom' = spaceBelow < 260 ? 'top' : 'bottom';
    const x = Math.max(
      12,
      Math.min(window.innerWidth - 236, rect.left)
    );
    const y = placement === 'bottom' ? rect.bottom + 4 : rect.top - 4;
    setActiveCategoryMenu({
      recordId,
      x,
      y,
      placement,
      minWidth: Math.max(200, Math.round(rect.width)),
    });
  };

  const handleStartEditContent = (item: EnrichedStPriceAdjustmentRecord) => {
    setActiveCategoryMenu(null);
    setEditingContent({
      recordId: item.id,
      draft: item.changeContent || '',
      original: item.changeContent || '',
    });
  };

  const handleCommitInlineContent = async () => {
    if (isCommittingContentRef.current) return;
    const current = editingContent;
    if (!current) return;
    isCommittingContentRef.current = true;

    const nextDraft = current.draft.trim();
    const originalTrimmed = current.original.trim();
    setEditingContent(null);

    try {
      if (nextDraft !== originalTrimmed) {
        const target = revisionRecords.find((r) => r.id === current.recordId);
        if (target) {
          await handleInlineUpdateRecord(
            target,
            { change_content: nextDraft },
            `Đã cập nhật nội dung thay đổi cho ${target.productCode} (${target.version}).`
          );
        }
      }
    } finally {
      isCommittingContentRef.current = false;
    }
  };

  const handleSaveManagedCategories = async (nextCategories: string[]) => {
    const saved = await saveStPriceAdjustmentCategories(nextCategories);
    setConfiguredCategories(saved);
    onCategoriesChanged?.(saved);
    const now = Date.now();
    emitSyncDomain({
      domain: 'st_work',
      source: 'manual',
      events: [
        {
          table: 'app_settings',
          eventType: '*',
          newRow: null,
          oldRow: null,
          receivedAt: now,
        },
      ],
      flushedAt: now,
    });
    notifyUser('Đã cập nhật danh sách hạng mục thay đổi.');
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
        emitWorkspaceAdjustmentsChanged(next, { upserted: [saved] });
        return next;
      });

      // Tự đồng bộ bộ lọc Năm/Tháng/Tuần nếu bản ghi vừa lưu nằm ngoài kỳ đang chọn để hiển thị ngay
      if (
        yearFilter !== 'ALL' &&
        yearFilter !== String(saved.report_year)
      ) {
        setYearFilter(String(saved.report_year));
      }
      if (
        monthFilter !== 'ALL' &&
        monthFilter !== String(saved.report_month)
      ) {
        setMonthFilter(String(saved.report_month));
      }
      if (
        weekFilter !== 'ALL' &&
        String(getWeekOfMonthFromIsoDate(saved.applied_date) ?? '') !== weekFilter
      ) {
        setWeekFilter('ALL');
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
        emitWorkspaceAdjustmentsChanged(next, { deletedId: record.id });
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
      emitWorkspaceAdjustmentsChanged(next, { upserted: savedRows });
      return next;
    });
    const nextYearFilter =
      savedRows.length > 0 &&
      yearFilter !== 'ALL' &&
      !savedRows.some((r) => String(r.report_year) === yearFilter)
        ? String(savedRows[0].report_year)
        : yearFilter;
    if (nextYearFilter !== yearFilter) {
      setYearFilter(nextYearFilter);
    }
    if (
      savedRows.length > 0 &&
      monthFilter !== 'ALL' &&
      !savedRows.some((r) => String(r.report_month) === monthFilter)
    ) {
      setMonthFilter('ALL');
    }
    if (savedRows.length > 0 && weekFilter !== 'ALL') {
      setWeekFilter('ALL');
    }
    setPage(1);
    setIsImportModalOpen(false);
    notifyUser(
      `Đã nhập và lưu thành công ${formatNumberVN(
        savedRows.length
      )} bản ghi điều chỉnh đơn giá.`
    );
    void syncTabData(nextYearFilter, { showSpinnerIfEmpty: false });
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
  const currentDefaultMonth = String(new Date().getMonth() + 1);
  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    yearFilter !== currentDefaultYear ||
    monthFilter !== currentDefaultMonth ||
    weekFilter !== 'ALL' ||
    lineFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    trendFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchQuery('');
    setYearFilter(currentDefaultYear);
    setMonthFilter(currentDefaultMonth);
    setWeekFilter('ALL');
    setLineFilter('ALL');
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

  // Nếu cột Nội dung thay đổi bị ẩn, cột Tên hàng (nếu bật) tự động lấy không gian linh hoạt (w-auto)
  const contentColVisible = columnVisibility.changeContent;

  const activeCategoryRecord = useMemo(
    () =>
      activeCategoryMenu
        ? revisionRecords.find((r) => r.id === activeCategoryMenu.recordId) ??
          null
        : null,
    [activeCategoryMenu, revisionRecords]
  );

  const allExistingAdjustmentsForImport = useMemo(() => {
    if (!isImportModalOpen) return rawAdjustments;
    const cachedAll = getCachedStPriceAdjustments(null);
    const baseSource = cachedAll ?? propAdjustments ?? rawAdjustments;
    if (baseSource === rawAdjustments) return rawAdjustments;
    const byKey = new Map<string, StPriceAdjustment>();
    for (const r of baseSource) {
      byKey.set(`${r.product_code}::${r.version}`, r);
    }
    for (const r of rawAdjustments) {
      byKey.set(`${r.product_code}::${r.version}`, r);
    }
    return sortStPriceAdjustmentsDesc(Array.from(byKey.values()));
  }, [isImportModalOpen, propAdjustments, rawAdjustments]);

  return (
    <div
      data-testid="st-price-adjustments-tab"
      data-catalog-map-size={productMap.size}
      className="flex-1 min-h-0 flex flex-col font-sans overflow-hidden gap-2"
    >
      {/* HÀNG 1 (TRÊN CÙNG): Thanh chuyển đổi chế độ xem + Nhóm nút thao tác */}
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
            count: viewMode === 'matrix' ? matrixRows.length : undefined,
            testId: 'st-pa-mode-matrix',
          },
        ]}
        rightSlot={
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
        }
      />

      {/* 2. Data Card Shell: Bộ lọc 1 hàng 7 ô chuẩn + Bảng vừa khít + Tổng hợp & Phân trang ở chân bảng */}
      <DataTableCardShell
        dataTestId="st-pa-card"
        toolbarTestId="st-pa-toolbar"
        bodyTestId="st-pa-table-wrapper"
        bodyClassName="flex-1 min-h-0 overflow-auto"
        toolbarClassName="px-2.5 py-2 lg:flex-nowrap gap-1.5 relative z-20"
        leftControlsClassName="flex flex-wrap lg:flex-nowrap items-center gap-1.5 flex-1 min-w-0"
        leftControls={
          <>
            {/* 1. Ô tìm kiếm */}
            <div className="relative flex-1 min-w-[160px] max-w-[260px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="st-pa-search-input"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã hàng, tên, quy cách..."
                aria-label="Tìm mã hàng, tên, quy cách"
                className="w-full h-8 pl-8 pr-6 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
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
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 2. Năm */}
            <select
              data-testid="st-pa-year-filter"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Năm"
              className="h-8 px-2 w-auto text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả năm</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Năm {yr}
                </option>
              ))}
            </select>

            {/* 3. Tháng */}
            <select
              data-testid="st-pa-month-filter"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Tháng"
              className="h-8 px-2 w-auto text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả tháng</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={String(m)}>
                  Tháng {m}
                </option>
              ))}
            </select>

            {/* 4. Tuần (1-7, 8-14, 15-21, 22-28, 29-31) */}
            <select
              data-testid="st-pa-week-filter"
              value={weekFilter}
              onChange={(e) => {
                setWeekFilter(e.target.value as StPriceAdjustmentWeekFilter);
                setPage(1);
              }}
              aria-label="Lọc theo Tuần áp dụng"
              className="h-8 px-2 w-auto text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả tuần</option>
              <option value="1">Tuần 1 (1–7)</option>
              <option value="2">Tuần 2 (8–14)</option>
              <option value="3">Tuần 3 (15–21)</option>
              <option value="4">Tuần 4 (22–28)</option>
              <option value="5">Tuần 5 (29–31)</option>
            </select>

            {/* 5. Line */}
            <select
              data-testid="st-pa-line-filter"
              value={lineFilter}
              onChange={(e) => {
                setLineFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo Line"
              className="h-8 px-2 w-auto text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả Line</option>
              {lineFilterOptions.map((ln) => (
                <option key={ln} value={ln}>
                  Line {ln}
                </option>
              ))}
            </select>

            {/* 6. Hạng mục + nút Settings quản lý hạng mục */}
            <div className="inline-flex items-center gap-1 shrink-0">
              <select
                data-testid="st-pa-category-filter"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Lọc theo Hạng mục"
                className="h-8 px-2 w-auto max-w-[165px] text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
              >
                <option value="ALL">Tất cả hạng mục</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                data-testid="st-pa-open-category-manager-btn"
                onClick={() => setIsCategoryManagerOpen(true)}
                aria-label="Cài đặt danh sách hạng mục"
                title="Cài đặt danh sách hạng mục"
                className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 text-slate-500 hover:text-[#14539E] hover:border-blue-300 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 7. Biến động */}
            <select
              data-testid="st-pa-trend-filter"
              value={trendFilter}
              onChange={(e) => {
                setTrendFilter(e.target.value as StPriceAdjustmentTrendFilter);
                setPage(1);
              }}
              aria-label="Lọc theo Biến động"
              className="h-8 px-2 w-auto max-w-[160px] text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả biến động</option>
              <option value="decrease">Giảm giá</option>
              <option value="increase">Tăng giá</option>
              <option value="missing_old_price">Chưa có giá cũ</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                data-testid="st-pa-reset-filters-btn"
                onClick={handleResetFilters}
                title="Đặt lại bộ lọc về mặc định"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Xóa lọc</span>
              </button>
            )}
          </>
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
                extraLeftControls: (
                  <div ref={columnPickerRef} className="relative">
                    <button
                      type="button"
                      data-testid="st-pa-col-visibility-btn"
                      aria-expanded={isColumnPickerOpen}
                      aria-haspopup="dialog"
                      onClick={() => setIsColumnPickerOpen((prev) => !prev)}
                      title="Chọn cột hiển thị trên bảng chi tiết"
                      className={`h-7 px-2 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isColumnPickerOpen
                          ? 'border-blue-300 bg-blue-50 text-[#14539E]'
                          : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700 hover:text-slate-900'
                      }`}
                    >
                      <Columns3 className="w-3.5 h-3.5 shrink-0" />
                      <span>Cột hiển thị</span>
                    </button>

                    {isColumnPickerOpen && (
                      <div
                        role="dialog"
                        aria-label="Chọn cột hiển thị"
                        data-testid="st-pa-col-visibility-menu"
                        className="absolute bottom-full left-0 mb-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 z-50 space-y-2"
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

                        <div className="grid grid-cols-1 gap-0.5 max-h-60 overflow-y-auto">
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
                ),
                summaryItems: (
                  <>
                    <div
                      data-testid="st-pa-footer-summary-left"
                      className="flex flex-wrap items-center gap-3 text-[11px]"
                    >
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

                    <div
                      data-testid="st-pa-footer-summary-right"
                      className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums"
                    >
                      <span className="text-slate-600">
                        Tổng ĐG cũ:{' '}
                        <strong
                          data-testid="st-pa-footer-sum-old"
                          className="text-slate-800"
                        >
                          {formatAdjustmentDecimalVN(kpis.totalOldPrice)}
                        </strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-600">
                        Tổng ĐG mới:{' '}
                        <strong
                          data-testid="st-pa-footer-sum-new"
                          className="text-slate-900"
                        >
                          {formatAdjustmentDecimalVN(kpis.totalNewPrice)}
                        </strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span
                        className={
                          totalRateIsNegative
                            ? 'text-emerald-700'
                            : totalRateIsPositive
                            ? 'text-rose-600'
                            : 'text-slate-600'
                        }
                      >
                        Tỷ lệ thay đổi:{' '}
                        <strong data-testid="st-pa-footer-total-rate">
                          {formatAdjustmentPercentVN(
                            kpis.totalChangeRatePercent,
                            { signed: true }
                          )}
                        </strong>
                      </span>
                    </div>
                  </>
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
                void syncTabData(yearFilter, { showSpinnerIfEmpty: true });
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
                  : 'Không tìm thấy dữ liệu điều chỉnh đơn giá khớp bộ lọc hiện tại'}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {revisionRecords.length > 0 && monthFilter !== 'ALL' ? (
                  <>
                    Hiện đang lọc theo{' '}
                    <strong className="text-slate-700">
                      Tháng {monthFilter}
                      {yearFilter !== 'ALL' ? `/${yearFilter}` : ''}
                    </strong>
                    . Bạn có thể chọn{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setMonthFilter('ALL');
                        setWeekFilter('ALL');
                        setPage(1);
                      }}
                      className="text-[#14539E] font-semibold hover:underline cursor-pointer"
                    >
                      Tất cả tháng
                    </button>{' '}
                    hoặc thêm đợt điều chỉnh mới từ phiên bản A2 trở lên.
                  </>
                ) : (
                  <>
                    Hãy thêm đợt điều chỉnh từ phiên bản A2 trở lên bằng cách nhấn{' '}
                    <strong className="text-slate-700">+ Thêm thủ công</strong> hoặc{' '}
                    <strong className="text-slate-700">Nhập &amp; Tính từ Excel</strong>.
                  </>
                )}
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
            className={`w-full ${
              columnVisibility.productName ? 'min-w-[1220px]' : 'min-w-[1115px]'
            } table-fixed border-collapse text-left`}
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
                    className="w-[54px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 whitespace-nowrap"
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
                    className="w-[78px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight"
                  >
                    Khách hàng
                  </th>
                )}

                {/* (Tùy chọn) Tên hàng */}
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

                {/* 5. Mã hàng (Cố định) */}
                <th
                  data-testid="st-pa-detail-th-productCode"
                  className="w-[152px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200"
                >
                  Mã hàng
                </th>

                {/* 6. Quy cách */}
                {columnVisibility.spec && (
                  <th
                    data-testid="st-pa-detail-th-spec"
                    className="w-[68px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight"
                  >
                    Quy cách
                  </th>
                )}

                {/* 7. Phiên bản (Cố định) */}
                <th
                  data-testid="st-pa-detail-th-version"
                  className="w-[54px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 leading-tight"
                >
                  Phiên bản
                </th>

                {/* 8. Ngày áp dụng (ngay sau cột Phiên bản) */}
                {columnVisibility.appliedDate && (
                  <th
                    data-testid="st-pa-detail-th-appliedDate"
                    className="w-[80px] bg-slate-100 px-1 py-2 text-center border-r border-b border-slate-200 leading-tight"
                  >
                    Ngày áp dụng
                  </th>
                )}

                {/* 9. Hạng mục (Dropdown chọn nhanh trực tiếp trên bảng) */}
                {columnVisibility.category && (
                  <th
                    data-testid="st-pa-detail-th-category"
                    className="w-[225px] min-w-[215px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200 leading-tight"
                  >
                    Hạng mục
                  </th>
                )}

                {/* 10. Nội dung thay đổi (chiếm phần không gian linh hoạt còn lại, tự động xuống dòng & sửa tại chỗ) */}
                {columnVisibility.changeContent && (
                  <th
                    data-testid="st-pa-detail-th-changeContent"
                    className="w-auto bg-slate-100 px-2 py-2 border-r border-b border-slate-200"
                  >
                    Nội dung thay đổi
                  </th>
                )}

                {/* 11. Đơn giá cũ */}
                {columnVisibility.oldPrice && (
                  <th
                    data-testid="st-pa-detail-th-oldPrice"
                    className="w-[64px] bg-slate-100 px-1.5 py-2 text-right border-r border-b border-slate-200 leading-tight"
                  >
                    Đơn giá cũ
                  </th>
                )}

                {/* 12. Đơn giá mới */}
                {columnVisibility.newPrice && (
                  <th
                    data-testid="st-pa-detail-th-newPrice"
                    className="w-[66px] bg-slate-100 px-1.5 py-2 text-right border-r border-b border-slate-200 leading-tight"
                  >
                    Đơn giá mới
                  </th>
                )}

                {/* 13. Tỷ lệ % */}
                {columnVisibility.changeRate && (
                  <th
                    data-testid="st-pa-detail-th-changeRate"
                    className="w-[58px] bg-slate-100 px-1.5 py-2 text-right border-r border-b border-slate-200 leading-tight"
                  >
                    Tỷ lệ %
                  </th>
                )}

                {/* 14. Thao tác (Cố định) */}
                <th
                  data-testid="st-pa-detail-th-actions"
                  className="w-[46px] bg-slate-100 px-1 py-2 text-center border-b border-slate-200"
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
                const isSavingRow = savingInlineRowId === item.id;
                const isCategoryDropdownOpen =
                  activeCategoryMenu?.recordId === item.id;
                const isEditingRowContent =
                  editingContent?.recordId === item.id;

                return (
                  <tr
                    key={item.id}
                    data-testid={`st-pa-row-${item.id}`}
                    className="bg-white hover:bg-slate-50/80 transition-colors align-top"
                  >
                    {/* 1. STT */}
                    <td className="px-1 py-2 text-center font-mono text-[11px] text-slate-500 border-r border-b border-slate-200/80 tabular-nums align-middle">
                      {stt}
                    </td>

                    {/* 2. Tháng */}
                    {columnVisibility.month && (
                      <td className="px-1 py-2 text-center font-mono font-semibold text-slate-700 border-r border-b border-slate-200/80 tabular-nums align-middle">
                        {formatAdjustmentMonthNumber(item.appliedDate)}
                      </td>
                    )}

                    {/* 3. Line */}
                    {columnVisibility.line && (
                      <td
                        title={item.line}
                        className="px-1 py-2 text-center font-semibold text-slate-700 border-r border-b border-slate-200/80 overflow-hidden align-middle"
                      >
                        <span className="block truncate">{item.line}</span>
                      </td>
                    )}

                    {/* 4. Khách hàng */}
                    {columnVisibility.customer && (
                      <td
                        title={item.customer}
                        className="px-1.5 py-2 font-medium text-[11px] text-slate-700 border-r border-b border-slate-200/80 overflow-hidden align-middle"
                      >
                        <span className="block truncate">{item.customer}</span>
                      </td>
                    )}

                    {/* (Tùy chọn) Tên hàng */}
                    {columnVisibility.productName && (
                      <td className="px-1.5 py-2 text-slate-800 font-medium border-r border-b border-slate-200/80 overflow-hidden align-middle">
                        <span
                          className="block truncate text-[11px]"
                          title={item.productName}
                        >
                          {item.productName}
                        </span>
                      </td>
                    )}

                    {/* 5. Mã hàng */}
                    <td className="px-1.5 py-2 border-r border-b border-slate-200/80 overflow-hidden align-middle">
                      <div className="flex flex-col items-start min-w-0">
                        <div className="inline-flex items-center gap-1 min-w-0 max-w-full group/code">
                          <button
                            type="button"
                            onClick={() => handleOpenEditRecord(item.id)}
                            title={`Mở chi tiết & sửa lịch sử của ${item.productCode}`}
                            className="min-w-0 truncate font-mono text-[10.5px] font-bold text-[#14539E] hover:text-[#0F3E77] hover:underline cursor-pointer text-left"
                          >
                            {item.productCode}
                          </button>
                          <ProductCodeCopyButton
                            code={item.productCode}
                            iconSizeClass="w-3 h-3"
                            dataTestId={`st-pa-detail-copy-code-${item.id}`}
                            onCopied={(code) =>
                              onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                            }
                          />
                        </div>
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

                    {/* 6. Quy cách */}
                    {columnVisibility.spec && (
                      <td
                        title={item.spec}
                        className="px-1.5 py-2 text-[11px] text-slate-600 border-r border-b border-slate-200/80 overflow-hidden align-middle"
                      >
                        <span className="block truncate">{item.spec}</span>
                      </td>
                    )}

                    {/* 7. Phiên bản */}
                    <td className="px-1 py-2 text-center font-mono text-[11px] font-semibold text-slate-800 border-r border-b border-slate-200/80 tabular-nums align-middle">
                      {item.version}
                    </td>

                    {/* 8. Ngày áp dụng (ngay sau cột Phiên bản) */}
                    {columnVisibility.appliedDate && (
                      <td className="px-1 py-2 text-center font-mono text-[10.5px] text-slate-700 border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums align-middle">
                        {formatAdjustmentDateVN(item.appliedDate)}
                      </td>
                    )}

                    {/* 9. Hạng mục (chọn nhanh trực tiếp trên dòng) */}
                    {columnVisibility.category && (
                      <td className="min-w-[215px] px-1 py-1.5 border-r border-b border-slate-200/80 align-middle">
                        <button
                          type="button"
                          data-testid={`st-pa-inline-cat-btn-${item.id}`}
                          disabled={isSavingRow}
                          aria-expanded={isCategoryDropdownOpen}
                          aria-haspopup="listbox"
                          onClick={(e) =>
                            handleOpenCategoryMenu(e.currentTarget, item.id)
                          }
                          title={`Nhấp để đổi hạng mục (${item.category})`}
                          className={`w-full px-1.5 py-1 rounded-md border text-left text-[11px] font-medium inline-flex items-center justify-between gap-1.5 transition-colors cursor-pointer disabled:opacity-60 ${
                            isCategoryDropdownOpen
                              ? 'border-[#14539E] bg-blue-50/70 text-[#14539E]'
                              : 'border-transparent hover:border-slate-300 hover:bg-slate-100/80 text-slate-700'
                          }`}
                        >
                          <span className="whitespace-normal break-words leading-snug text-left">
                            {item.category}
                          </span>
                          {isSavingRow ? (
                            <Loader2 className="w-3 h-3 animate-spin text-[#14539E] shrink-0" />
                          ) : (
                            <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                          )}
                        </button>
                      </td>
                    )}

                    {/* 10. Nội dung thay đổi (tự động xuống dòng & sửa trực tiếp bằng <textarea>) */}
                    {columnVisibility.changeContent && (
                      <td className="px-1.5 py-1.5 text-slate-700 border-r border-b border-slate-200/80 align-middle">
                        {isEditingRowContent ? (
                          <textarea
                            ref={inlineTextareaRef}
                            autoFocus
                            rows={2}
                            data-testid={`st-pa-inline-content-input-${item.id}`}
                            value={editingContent.draft}
                            disabled={isSavingRow}
                            onFocus={(e) => {
                              const len = e.currentTarget.value.length;
                              e.currentTarget.setSelectionRange(len, len);
                            }}
                            onChange={(e) =>
                              setEditingContent((prev) =>
                                prev && prev.recordId === item.id
                                  ? { ...prev, draft: e.target.value }
                                  : prev
                              )
                            }
                            onKeyDown={(e) => {
                              if (
                                e.key === 'Enter' &&
                                !e.shiftKey &&
                                !e.nativeEvent.isComposing
                              ) {
                                e.preventDefault();
                                void handleCommitInlineContent();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                isCommittingContentRef.current = true;
                                setEditingContent(null);
                                window.setTimeout(() => {
                                  isCommittingContentRef.current = false;
                                }, 0);
                              }
                            }}
                            onBlur={() => {
                              void handleCommitInlineContent();
                            }}
                            placeholder="Nhập nội dung thay đổi..."
                            className="w-full px-2 py-1 text-[11.5px] leading-snug text-slate-800 bg-white border border-[#14539E] rounded-md shadow-2xs focus:outline-none resize-none overflow-hidden"
                          />
                        ) : (
                          <button
                            type="button"
                            data-testid={`st-pa-inline-content-btn-${item.id}`}
                            disabled={isSavingRow}
                            onClick={() => handleStartEditContent(item)}
                            title="Nhấp để sửa trực tiếp nội dung thay đổi"
                            className="w-full text-left px-1.5 py-1 rounded-md border border-transparent hover:border-slate-300 hover:bg-slate-100/70 transition-colors cursor-text disabled:opacity-60"
                          >
                            <div className="whitespace-normal break-words leading-snug text-[11.5px] text-slate-700">
                              {item.changeContent ? (
                                item.changeContent
                              ) : (
                                <span className="italic text-slate-400">
                                  Nhấp để nhập nội dung...
                                </span>
                              )}
                            </div>
                          </button>
                        )}
                      </td>
                    )}

                    {/* 11. Đơn giá cũ */}
                    {columnVisibility.oldPrice && (
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] text-slate-600 border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums align-middle">
                        {formatAdjustmentDecimalVN(item.oldPrice)}
                      </td>
                    )}

                    {/* 12. Đơn giá mới */}
                    {columnVisibility.newPrice && (
                      <td className="px-1.5 py-2 text-right font-mono text-[11px] font-bold text-slate-900 border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums align-middle">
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

                    {/* 13. Tỷ lệ % */}
                    {columnVisibility.changeRate && (
                      <td
                        className={`px-1.5 py-2 text-right font-mono text-[11px] font-bold border-r border-b border-slate-200/80 whitespace-nowrap tabular-nums align-middle ${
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

                    {/* 14. Thao tác (Chỉ giữ lại duy nhất 1 nút Sửa) */}
                    <td className="px-1 py-2 text-center border-b border-slate-200/80 align-middle">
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
                <th className="w-[152px] bg-slate-100 px-1.5 py-2 border-r border-b border-slate-200">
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
                      <div className="inline-flex items-center gap-1 min-w-0 max-w-full group/code">
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenEditByProductCode(row.productCode)
                          }
                          title={`Mở chi tiết & lịch sử phiên bản của ${row.productCode}`}
                          className="min-w-0 truncate font-mono text-[10.5px] font-bold text-[#14539E] hover:text-[#0F3E77] hover:underline cursor-pointer text-left"
                        >
                          {row.productCode}
                        </button>
                        <ProductCodeCopyButton
                          code={row.productCode}
                          iconSizeClass="w-3 h-3"
                          dataTestId={`st-pa-matrix-copy-code-${row.productCode}`}
                          onCopied={(code) =>
                            onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                          }
                        />
                      </div>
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
        onShowToast={onShowToast}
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
        existingAdjustments={allExistingAdjustmentsForImport}
        categories={categoryOptions}
        currentUserName={currentUserName}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={handleImportSuccess}
      />

      {/* Floating Fixed Inline Category Dropdown (never clipped by table overflow) */}
      {activeCategoryMenu && activeCategoryRecord && (
        <div
          ref={categoryMenuRef}
          role="listbox"
          aria-label="Chọn hạng mục thay đổi"
          data-testid="st-pa-inline-cat-menu"
          style={{
            left: `${activeCategoryMenu.x}px`,
            top: `${activeCategoryMenu.y}px`,
            minWidth: `${activeCategoryMenu.minWidth}px`,
            transform:
              activeCategoryMenu.placement === 'top'
                ? 'translateY(-100%)'
                : undefined,
          }}
          className="fixed z-50 w-56 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden text-xs"
        >
          <div className="max-h-52 overflow-y-auto py-1">
            {categoryOptions.map((cat) => {
              const isSelected = activeCategoryRecord.category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    const target = activeCategoryRecord;
                    setActiveCategoryMenu(null);
                    if (target.category !== cat) {
                      void handleInlineUpdateRecord(
                        target,
                        { change_category: cat },
                        `Đã đổi hạng mục ${target.productCode} (${target.version}) thành "${cat}".`
                      );
                    }
                  }}
                  className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 text-[#14539E] font-semibold'
                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className="truncate">{cat}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="border-t border-slate-100 bg-slate-50/70 p-1">
            <button
              type="button"
              data-testid="st-pa-inline-cat-manage-btn"
              onClick={() => {
                setActiveCategoryMenu(null);
                setIsCategoryManagerOpen(true);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-[11.5px] font-semibold text-[#14539E] hover:bg-blue-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 shrink-0" />
              <span>Cài đặt danh sách hạng mục</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal Quản lý Hạng mục thay đổi */}
      <StPriceAdjustmentCategoryManagerModal
        isOpen={isCategoryManagerOpen}
        categories={configuredCategories}
        onSaveCategories={handleSaveManagedCategories}
        onClose={() => setIsCategoryManagerOpen(false)}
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
