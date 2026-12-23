import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  Columns3,
  FileSpreadsheet,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  Maximize2,
  PackageOpen,
  Pencil,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import {
  calculateCompletionDays,
  classifyNewProductKanbanColumn,
  computeAutoVerificationStatus,
  computeNewProductStatusCounts,
  extractAvailableYearsFromNewProducts,
  filterCompletedVerificationsForExport,
  filterNewProductsList,
  formatNumberVN,
  formatStDateVN,
  getLocalIsoDateToday,
  getPendingWorkflowStep,
  getStNewProductWeekOptions,
  isNewProductCompleted,
  mergeProductsWithStatus,
  mergeVerificationsWithProducts,
  sanitizeSequentialLotValues,
  sortNewProductsList,
  ST_NEW_PRODUCT_SORT_OPTIONS,
  StCustomer,
  StLine,
  StNewProductKanbanColumnKey,
  StNewProductSortMode,
  StNewProductStatus,
  StProduct,
  StProductWithStatus,
  StVerification,
  StVerificationStatus,
  StVerificationWithProduct,
  StWorkflowBoolField,
  StWorkflowDateField,
  toIsoDateOnly,
} from '../../utils/stWorkLogic';
import {
  createStCustomer,
  createStLine,
  ensureStVerificationForProduct,
  getCachedStCustomers,
  getCachedStLines,
  getCachedStNewProductStatuses,
  getCachedStProducts,
  getCachedStVerifications,
  ST_CACHE_KEYS,
  subscribeStWorkCache,
  updateStProduct,
  uploadImageToHrBucket,
  upsertStNewProductStatus,
} from '../../services/stWorkService';
import { exportStVerificationExcel } from '../../utils/stVerificationExportService';
import { StNewProductProgressImportModal } from './StNewProductProgressImportModal';
import { StNewProductQuickCreateModal } from './StNewProductQuickCreateModal';
import { StNewProductsKanbanBoard } from './StNewProductsKanbanBoard';
import { StVerificationModal } from './StVerificationModal';
import { paginateItems } from '../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';
import { ViewModeSwitcherBar } from '../common/ViewModeSwitcherBar';
import { ProductCodeCopyButton } from './ProductCodeCopyButton';

function formatStSaveError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '').trim();
  if (!raw) return getFriendlyErrorMessage(err);
  if (raw.includes('42501') || raw.toLowerCase().includes('row-level security')) {
    return 'Lỗi phân quyền Supabase (RLS 42501): Không có quyền ghi bảng st_new_product_status.';
  }
  if (raw.includes('Failed to fetch') || raw.includes('AbortError')) {
    return 'Lỗi kết nối mạng tới Supabase. Vui lòng kiểm tra kết nối và thử lại.';
  }
  if (raw.includes('Supabase REST') || raw.includes('PGRST') || raw.includes('Thiếu')) {
    return `Lỗi lưu dữ liệu Supabase: ${raw.slice(0, 180)}`;
  }
  return `Không thể lưu tiến độ: ${raw.slice(0, 180)}`;
}

export interface StNewProductsTabProps {
  lines: StLine[];
  customers: StCustomer[];
  products?: StProduct[];
  productsWithStatus: StProductWithStatus[];
  verifications?: StVerification[];
  isLoading: boolean;
  onStatusUpdated: (saved: StNewProductStatus) => void;
  onProductAndStatusCreated?: (
    product: StProduct,
    status: StNewProductStatus
  ) => void;
  onProductUpdated?: (product: StProduct) => void;
  onVerificationUpdated?: (saved: StVerification) => void;
  onVerificationsCreated?: (created: StVerification[]) => void;
  onLinesAndCustomersSynced?: (payload: {
    lines?: StLine[];
    customers?: StCustomer[];
  }) => void;
  onRefresh: () => Promise<void>;
  onNavigateToCatalog?: () => void;
  quickActionSeq?: number;
  onShowToast?: (message: string) => void;
}

type StatusFilterMode = 'all' | 'completed' | 'in_progress';

interface ModalProgressState {
  has_process_erp: boolean;
  process_erp_date: string;
  has_st: boolean;
  st_date: string;
}

function toModalProgressState(
  status: StNewProductStatus | null
): ModalProgressState {
  return {
    has_process_erp: Boolean(status?.has_process_erp),
    process_erp_date: status?.process_erp_date || '',
    has_st: Boolean(status?.has_st),
    st_date: status?.st_date || '',
  };
}

export const StNewProductsTab: React.FC<StNewProductsTabProps> = ({
  lines: propLines,
  customers: propCustomers,
  products: propProducts,
  productsWithStatus: propProductsWithStatus,
  verifications: propVerifications = [],
  isLoading,
  onStatusUpdated,
  onProductAndStatusCreated,
  onProductUpdated,
  onVerificationUpdated,
  onVerificationsCreated,
  onLinesAndCustomersSynced,
  onRefresh,
  onNavigateToCatalog,
  quickActionSeq = 0,
  onShowToast,
}) => {
  const [cachedFallback, setCachedFallback] = useState(() => {
    const cachedProds =
      getCachedStProducts('full') ?? getCachedStProducts('summary') ?? [];
    const cachedStatuses =
      getCachedStNewProductStatuses('full') ??
      getCachedStNewProductStatuses('price_summary') ??
      [];
    return {
      lines: getCachedStLines() ?? [],
      customers: getCachedStCustomers() ?? [],
      products: cachedProds,
      productsWithStatus: mergeProductsWithStatus(cachedProds, cachedStatuses),
      verifications: getCachedStVerifications() ?? [],
    };
  });

  useEffect(() => {
    const syncFromCache = () => {
      const cachedProds =
        getCachedStProducts('full') ?? getCachedStProducts('summary') ?? [];
      const cachedStatuses =
        getCachedStNewProductStatuses('full') ??
        getCachedStNewProductStatuses('price_summary') ??
        [];
      setCachedFallback({
        lines: getCachedStLines() ?? [],
        customers: getCachedStCustomers() ?? [],
        products: cachedProds,
        productsWithStatus: mergeProductsWithStatus(cachedProds, cachedStatuses),
        verifications: getCachedStVerifications() ?? [],
      });
    };
    const unsubs = [
      subscribeStWorkCache(ST_CACHE_KEYS.LINES, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.CUSTOMERS, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.PRODUCTS_FULL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.PRODUCTS_SUMMARY, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.STATUSES_FULL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.VERIFICATIONS, syncFromCache),
    ];
    return () => unsubs.forEach((off) => off());
  }, []);

  const lines = propLines.length > 0 ? propLines : cachedFallback.lines;
  const customers =
    propCustomers.length > 0 ? propCustomers : cachedFallback.customers;
  const products =
    propProducts && propProducts.length > 0
      ? propProducts
      : cachedFallback.products;
  const productsWithStatus =
    propProductsWithStatus.length > 0
      ? propProductsWithStatus
      : cachedFallback.productsWithStatus;
  const verifications =
    propVerifications.length > 0
      ? propVerifications
      : cachedFallback.verifications;

  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [savingKanbanProductId, setSavingKanbanProductId] = useState<
    string | null
  >(null);
  const [verificationModalItem, setVerificationModalItem] =
    useState<StVerificationWithProduct | null>(null);
  const [isExportingVerification, setIsExportingVerification] =
    useState<boolean>(false);

  // Filter, Search & Sort state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [lineFilter, setLineFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>(() =>
    new Date().getFullYear().toString()
  );
  const [monthFilter, setMonthFilter] = useState<string>(() =>
    (new Date().getMonth() + 1).toString()
  );
  const [weekFilter, setWeekFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterMode>('all');
  const [sortMode, setSortMode] =
    useState<StNewProductSortMode>('process_erp_desc');
  const [isSortMenuOpen, setIsSortMenuOpen] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();
  const sortMenuRef = useRef<HTMLDivElement | null>(null);

  // Modal A: Compact Mini Progress Modal (st_new_product_status)
  const [progressModalItem, setProgressModalItem] =
    useState<StProductWithStatus | null>(null);
  const [miniState, setMiniState] = useState<ModalProgressState>(() =>
    toModalProgressState(null)
  );
  const [miniNotes, setMiniNotes] = useState<string>('');
  const [miniError, setMiniError] = useState<string>('');
  const [isSavingMini, setIsSavingMini] = useState<boolean>(false);

  // Modal B: Product Detail + Inline Catalog Edit Modal (opened by clicking Mã hàng link)
  const [detailModalItem, setDetailModalItem] =
    useState<StProductWithStatus | null>(null);
  const [isDetailEditing, setIsDetailEditing] = useState<boolean>(false);
  const [editLine, setEditLine] = useState<string>('');
  const [editCustomer, setEditCustomer] = useState<string>('');
  const [editName, setEditName] = useState<string>('');
  const [editSpec, setEditSpec] = useState<string>('');
  const [editImageUrl, setEditImageUrl] = useState<string>('');
  const [isUploadingDetailImg, setIsUploadingDetailImg] =
    useState<boolean>(false);
  const [isSavingDetailEdit, setIsSavingDetailEdit] = useState<boolean>(false);
  const [detailEditError, setDetailEditError] = useState<string>('');

  // Quick-add Line & Customer sub-modals inside Detail Edit mode
  const [quickLineOpen, setQuickLineOpen] = useState<boolean>(false);
  const [quickLineName, setQuickLineName] = useState<string>('');
  const [quickLineDesc, setQuickLineDesc] = useState<string>('');
  const [isSavingQuickLine, setIsSavingQuickLine] = useState<boolean>(false);

  const [quickCustOpen, setQuickCustOpen] = useState<boolean>(false);
  const [quickCustShort, setQuickCustShort] = useState<string>('');
  const [quickCustFull, setQuickCustFull] = useState<string>('');
  const [isSavingQuickCust, setIsSavingQuickCust] = useState<boolean>(false);

  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    title: string;
  } | null>(null);

  // Modal C: Import Progress from Excel/CSV
  const [isProgressImportOpen, setIsProgressImportOpen] =
    useState<boolean>(false);

  // Modal D: 2-in-1 Quick Create Product + Initial Status
  const [isQuickCreateOpen, setIsQuickCreateOpen] = useState<boolean>(false);
  const [quickCreatePreset, setQuickCreatePreset] =
    useState<StNewProductKanbanColumnKey | null>(null);

  useEffect(() => {
    if (!isSortMenuOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (
        sortMenuRef.current &&
        !sortMenuRef.current.contains(ev.target as Node)
      ) {
        setIsSortMenuOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsSortMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSortMenuOpen]);

  useEffect(() => {
    if (quickActionSeq > 0) {
      setQuickCreatePreset(null);
      setIsQuickCreateOpen(true);
    }
  }, [quickActionSeq]);

  const lineNames = useMemo(() => {
    const set = new Set<string>(lines.map((l) => l.name));
    productsWithStatus.forEach((p) => {
      if (p.product.line_name) set.add(p.product.line_name);
    });
    return Array.from(set);
  }, [lines, productsWithStatus]);

  const customerNames = useMemo(() => {
    const set = new Set<string>(customers.map((c) => c.short_name));
    productsWithStatus.forEach((p) => {
      if (p.product.customer_short_name) {
        set.add(p.product.customer_short_name);
      }
    });
    return Array.from(set);
  }, [customers, productsWithStatus]);

  const currentYearNum = new Date().getFullYear();

  const availableYears = useMemo(
    () => extractAvailableYearsFromNewProducts(productsWithStatus, currentYearNum),
    [productsWithStatus, currentYearNum]
  );

  // Sat -> Fri week options computed from the system's common company weekly cycle
  const weekOptions = useMemo(
    () => getStNewProductWeekOptions(yearFilter, monthFilter),
    [yearFilter, monthFilter]
  );

  // Keep weekFilter valid when Year or Month changes
  useEffect(() => {
    if (
      weekFilter !== 'ALL' &&
      !weekOptions.some((opt) => opt.key === weekFilter)
    ) {
      setWeekFilter('ALL');
    }
  }, [weekFilter, weekOptions]);

  const selectedWeekOption = useMemo(
    () =>
      weekFilter === 'ALL'
        ? null
        : weekOptions.find((opt) => opt.key === weekFilter) || null,
    [weekFilter, weekOptions]
  );

  const existingProductCodes = useMemo(
    () =>
      new Set(
        productsWithStatus.map((item) =>
          item.product.product_code.trim().toLowerCase()
        )
      ),
    [productsWithStatus]
  );

  const preLineFilteredItems = useMemo(
    () =>
      filterNewProductsList(productsWithStatus, {
        searchQuery,
        lineFilter: 'ALL',
        customerFilter: 'ALL',
        yearFilter,
        monthFilter,
        weekRange: selectedWeekOption
          ? {
              startDate: selectedWeekOption.startDate,
              endDate: selectedWeekOption.endDate,
            }
          : null,
        statusFilter: 'all',
      }),
    [productsWithStatus, searchQuery, yearFilter, monthFilter, selectedWeekOption]
  );

  const linePillCounts = useMemo(() => {
    const byLine = new Map<string, number>();
    for (const name of lineNames) {
      byLine.set(name, 0);
    }
    for (const item of preLineFilteredItems) {
      const ln = item.product.line_name;
      if (ln) {
        byLine.set(ln, (byLine.get(ln) ?? 0) + 1);
      }
    }
    return {
      total: preLineFilteredItems.length,
      byLine,
    };
  }, [lineNames, preLineFilteredItems]);

  const preStatusFilteredItems = useMemo(() => {
    if (!lineFilter || lineFilter === 'ALL') return preLineFilteredItems;
    return preLineFilteredItems.filter(
      (item) => item.product.line_name === lineFilter
    );
  }, [preLineFilteredItems, lineFilter]);

  const summaryCounts = useMemo(
    () => computeNewProductStatusCounts(preStatusFilteredItems),
    [preStatusFilteredItems]
  );

  const filteredItems = useMemo(() => {
    const statusMatched =
      statusFilter === 'all'
        ? preStatusFilteredItems
        : preStatusFilteredItems.filter((item) =>
            statusFilter === 'completed' ? item.isCompleted : !item.isCompleted
          );
    return sortNewProductsList(statusMatched, sortMode);
  }, [preStatusFilteredItems, statusFilter, sortMode]);

  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    lineFilter,
    yearFilter,
    monthFilter,
    weekFilter,
    statusFilter,
    sortMode,
  ]);

  const { slice: paginatedItems, meta: paginationMeta } = useMemo(
    () => paginateItems(filteredItems, page, pageSize),
    [filteredItems, page, pageSize]
  );

  // Live preview inside Mini Progress Modal
  const miniLivePreview = useMemo(() => {
    const completed = isNewProductCompleted(miniState);
    const pendingStep = getPendingWorkflowStep(miniState);
    return {
      isCompleted: completed,
      pendingStep,
      waitingLabel: pendingStep ? pendingStep.waitingLabel : 'Hoàn thành',
    };
  }, [miniState]);

  const productWithStatusByIdMap = useMemo(() => {
    const map = new Map<string, StProductWithStatus>();
    for (const item of productsWithStatus) {
      map.set(item.product.id, item);
    }
    return map;
  }, [productsWithStatus]);

  // Keep open detail modal synchronized with latest Realtime data (O(1) lookup)
  const liveDetailItem = useMemo(() => {
    if (!detailModalItem) return null;
    return (
      productWithStatusByIdMap.get(detailModalItem.product.id) || detailModalItem
    );
  }, [detailModalItem, productWithStatusByIdMap]);

  const handleOpenProgressModal = (item: StProductWithStatus) => {
    setProgressModalItem(item);
    setMiniState(toModalProgressState(item.status));
    setMiniNotes(item.status?.notes || '');
    setMiniError('');
  };

  const handleCloseProgressModal = () => {
    if (isSavingMini) return;
    setMiniError('');
    setProgressModalItem(null);
  };

  const handleToggleMiniField = (
    boolField: StWorkflowBoolField,
    dateField: StWorkflowDateField,
    checked: boolean
  ) => {
    setMiniState((prev) => ({
      ...prev,
      [boolField]: checked,
      [dateField]: checked ? prev[dateField] || getLocalIsoDateToday() : '',
    }));
  };

  const handleChangeMiniDate = (
    boolField: StWorkflowBoolField,
    dateField: StWorkflowDateField,
    dateVal: string
  ) => {
    setMiniState((prev) => ({
      ...prev,
      [dateField]: dateVal,
      ...(dateVal ? { [boolField]: true } : {}),
    }));
  };

  const handleSaveMiniProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progressModalItem) return;

    const pid = progressModalItem.product.id;
    setMiniError('');
    setIsSavingMini(true);
    try {
      const savedStatus = await upsertStNewProductStatus({
        id: progressModalItem.status?.id || null,
        product_id: pid,
        has_process_erp: miniState.has_process_erp,
        process_erp_date: miniState.process_erp_date || null,
        has_st: miniState.has_st,
        st_date: miniState.st_date || null,
        ...(typeof progressModalItem.status?.has_kanban_verifying === 'boolean'
          ? {
              has_kanban_verifying:
                progressModalItem.status.has_kanban_verifying,
            }
          : {}),
        unit_price: progressModalItem.status?.unit_price ?? null,
        currency: progressModalItem.status?.currency || 'VND',
        notes: miniNotes.trim() || null,
      });

      onStatusUpdated(savedStatus);

      let pushedVerification: StVerification | null = null;
      if (isNewProductCompleted(savedStatus)) {
        try {
          pushedVerification = await ensureStVerificationForProduct(pid);
          if (pushedVerification) {
            onVerificationsCreated?.([pushedVerification]);
          }
        } catch (verifErr) {
          onShowToast?.(
            `Đã lưu tiến độ ST nhưng chưa thể tạo bản ghi Kiểm chứng ST: ${getFriendlyErrorMessage(
              verifErr
            )}`
          );
        }
      }

      await onRefresh();
      onShowToast?.(
        pushedVerification
          ? `Đã cập nhật tiến độ đơn giá mới cho mã "${progressModalItem.product.product_code}" và chuyển sang Kiểm chứng ST.`
          : `Đã cập nhật tiến độ đơn giá mới cho mã "${progressModalItem.product.product_code}".`
      );
      setProgressModalItem(null);
    } catch (err) {
      const msg = formatStSaveError(err);
      setMiniError(msg);
      onShowToast?.(msg);
    } finally {
      setIsSavingMini(false);
    }
  };

  // Detail Modal & Inline Catalog Editing handlers
  const handleOpenDetailModal = (item: StProductWithStatus) => {
    setDetailModalItem(item);
    setIsDetailEditing(false);
    setDetailEditError('');
  };

  const handleCloseDetailModal = () => {
    if (isSavingDetailEdit || isUploadingDetailImg) return;
    setIsDetailEditing(false);
    setDetailEditError('');
    setDetailModalItem(null);
  };

  const handleStartDetailEdit = () => {
    if (!liveDetailItem) return;
    const dp = liveDetailItem.product;
    setEditLine(dp.line_name || '');
    setEditCustomer(dp.customer_short_name || '');
    setEditName(dp.product_name || '');
    setEditSpec(dp.specification || '');
    setEditImageUrl(dp.image_url || '');
    setDetailEditError('');
    setIsDetailEditing(true);
  };

  const handleUploadDetailImage = async (file: File) => {
    if (!liveDetailItem) return;
    setIsUploadingDetailImg(true);
    try {
      const publicUrl = await uploadImageToHrBucket(file, 'st-products');
      setEditImageUrl(publicUrl);
      setBrokenImages((prev) => {
        const next = { ...prev };
        delete next[liveDetailItem.product.id];
        return next;
      });
      onShowToast?.('Đã nén và tải ảnh sản phẩm lên hệ thống.');
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsUploadingDetailImg(false);
    }
  };

  const handleSaveQuickLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickLineName.trim()) {
      onShowToast?.('Vui lòng nhập tên Line.');
      return;
    }
    setIsSavingQuickLine(true);
    try {
      const nextSort =
        lines.reduce((max, l) => Math.max(max, l.sort_order || 0), 0) + 1;
      const created = await createStLine({
        name: quickLineName.trim(),
        description: quickLineDesc.trim() || null,
        sort_order: nextSort,
      });
      onLinesAndCustomersSynced?.({ lines: [created] });
      await onRefresh();
      setEditLine(created.name);
      setQuickLineName('');
      setQuickLineDesc('');
      setQuickLineOpen(false);
      onShowToast?.(`Đã thêm nhanh Line "${created.name}".`);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsSavingQuickLine(false);
    }
  };

  const handleSaveQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustShort.trim()) {
      onShowToast?.('Vui lòng nhập Tên viết tắt của khách hàng.');
      return;
    }
    setIsSavingQuickCust(true);
    try {
      const created = await createStCustomer({
        short_name: quickCustShort.trim(),
        full_name: quickCustFull.trim() || quickCustShort.trim(),
        notes: null,
      });
      onLinesAndCustomersSynced?.({ customers: [created] });
      await onRefresh();
      setEditCustomer(created.short_name);
      setQuickCustShort('');
      setQuickCustFull('');
      setQuickCustOpen(false);
      onShowToast?.(`Đã thêm nhanh Khách hàng "${created.short_name}".`);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsSavingQuickCust(false);
    }
  };

  const handleSaveDetailCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveDetailItem || isSavingDetailEdit) return;

    const dp = liveDetailItem.product;
    const cleanName = editName.trim();
    if (!cleanName) {
      setDetailEditError('Tên hàng không được để trống.');
      return;
    }

    setDetailEditError('');
    setIsSavingDetailEdit(true);
    try {
      const updated = await updateStProduct(dp.id, {
        line_name: editLine.trim(),
        customer_short_name: editCustomer.trim(),
        product_name: cleanName,
        product_code: dp.product_code,
        specification: editSpec.trim(),
        image_url: editImageUrl.trim() || null,
      });

      setBrokenImages((prev) => {
        const next = { ...prev };
        delete next[dp.id];
        return next;
      });
      onProductUpdated?.(updated);
      setDetailModalItem((prev) =>
        prev ? { ...prev, product: updated } : prev
      );
      await onRefresh();
      setIsDetailEditing(false);
      onShowToast?.(
        `Đã cập nhật thông tin danh mục mã hàng "${updated.product_code}".`
      );
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setDetailEditError(msg);
      onShowToast?.(msg);
    } finally {
      setIsSavingDetailEdit(false);
    }
  };

  const activeSortOption = useMemo(
    () =>
      ST_NEW_PRODUCT_SORT_OPTIONS.find((opt) => opt.value === sortMode) ||
      ST_NEW_PRODUCT_SORT_OPTIONS[0],
    [sortMode]
  );

  const resolvedProducts = useMemo(
    () => products ?? productsWithStatus.map((item) => item.product),
    [products, productsWithStatus]
  );

  const verificationByProductId = useMemo(() => {
    const map = new Map<string, StVerification>();
    for (const v of verifications) {
      if (v.product_id && !map.has(v.product_id)) {
        map.set(v.product_id, v);
      }
    }
    return map;
  }, [verifications]);

  const handleOpenVerificationModal = (
    item: StProductWithStatus,
    verificationOverride?: StVerification | null
  ) => {
    const p = item.product;
    const existing =
      verificationOverride || verificationByProductId.get(p.id);
    const nowIso = new Date().toISOString();
    const verification: StVerification = existing ?? {
      id: '',
      product_id: p.id,
      st_status: 'Chưa kiểm tra',
      lot1_result: null,
      lot2_result: null,
      lot3_result: null,
      lot1_note: null,
      lot2_note: null,
      lot3_note: null,
      standard_st: null,
      actual_st: null,
      standard_workers: null,
      actual_workers: null,
      conclusion: null,
      created_at: nowIso,
      updated_at: nowIso,
      product: {
        id: p.id,
        line_name: p.line_name,
        customer_short_name: p.customer_short_name,
        product_name: p.product_name,
        product_code: p.product_code,
        specification: p.specification,
      },
    };
    setVerificationModalItem({
      verification,
      product: p,
      modelName: p.product_name,
      productCode: p.product_code,
      customerShortName: p.customer_short_name,
    });
  };

  const handleKanbanMoveToColumn = async (
    item: StProductWithStatus,
    targetColumn: StNewProductKanbanColumnKey
  ) => {
    const p = item.product;
    const st = item.status;
    if (savingKanbanProductId === p.id) return;

    const currentColumn = classifyNewProductKanbanColumn(
      item,
      verificationByProductId.get(p.id) || null
    );
    if (currentColumn === targetColumn) return;

    const todayIso = getLocalIsoDateToday();
    let nextProcessErp = Boolean(st?.has_process_erp);
    let nextProcessDate: string | null = st?.process_erp_date || null;
    let nextSt = Boolean(st?.has_st);
    let nextStDate: string | null = st?.st_date || null;
    const nextKanbanVerifying = targetColumn === 'st_verifying';

    if (targetColumn === 'new_product') {
      nextProcessErp = false;
      nextProcessDate = null;
      nextSt = false;
      nextStDate = null;
    } else if (targetColumn === 'process_created') {
      nextProcessErp = true;
      nextProcessDate = nextProcessDate || todayIso;
      nextSt = false;
      nextStDate = null;
    } else if (
      targetColumn === 'st_completed' ||
      targetColumn === 'st_verifying'
    ) {
      nextProcessErp = true;
      nextProcessDate = nextProcessDate || todayIso;
      nextSt = true;
      nextStDate = nextStDate || todayIso;
    }

    setSavingKanbanProductId(p.id);
    try {
      const savedStatus = await upsertStNewProductStatus({
        id: st?.id || null,
        product_id: p.id,
        has_process_erp: nextProcessErp,
        process_erp_date: nextProcessDate,
        has_st: nextSt,
        st_date: nextStDate,
        has_kanban_verifying: nextKanbanVerifying,
        unit_price: st?.unit_price ?? null,
        currency: st?.currency || 'VND',
        notes: st?.notes ?? null,
      });

      onStatusUpdated(savedStatus);

      let pushedVerification: StVerification | null = null;
      if (isNewProductCompleted(savedStatus)) {
        pushedVerification = await ensureStVerificationForProduct(p.id).catch(
          () => null
        );
        if (pushedVerification) {
          onVerificationsCreated?.([pushedVerification]);
        }
      }

      await onRefresh();

      if (targetColumn === 'st_verifying') {
        const nextItem: StProductWithStatus = {
          ...item,
          status: savedStatus,
          isCompleted: true,
          currentWaitingStep: null,
          waitingLabel: 'Hoàn thành',
        };
        handleOpenVerificationModal(nextItem, pushedVerification);
      } else {
        const msg =
          targetColumn === 'new_product'
            ? `Đã hoàn tác mã "${p.product_code}" về Mã hàng mới.`
            : targetColumn === 'process_created'
            ? `Đã cập nhật mã "${p.product_code}" sang Đã tạo quy trình.`
            : currentColumn === 'st_verifying'
            ? `Đã đưa mã "${p.product_code}" về Đã có ST.`
            : `Đã hoàn thành ST cho mã "${p.product_code}" và chuyển sang Đã có ST.`;
        onShowToast?.(msg);
      }
    } catch (err) {
      onShowToast?.(formatStSaveError(err));
    } finally {
      setSavingKanbanProductId(null);
    }
  };

  const handleExportVerificationExcel = async () => {
    if (isExportingVerification) return;
    setIsExportingVerification(true);
    try {
      const completedVerifications = filterCompletedVerificationsForExport(
        verifications,
        productsWithStatus
      );
      const items = mergeVerificationsWithProducts(
        completedVerifications,
        resolvedProducts
      );
      const filename = await exportStVerificationExcel(items);
      onShowToast?.(
        `Đã xuất file Excel "${filename}" (${formatNumberVN(
          items.length
        )} mã kiểm chứng ST).`
      );
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsExportingVerification(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col font-sans overflow-hidden">
      {/* Standalone View Mode Switcher Bar (Danh sách | Kanban) matching LeaveLateLogView */}
      <ViewModeSwitcherBar
        ariaLabel="Chế độ xem đơn giá mới"
        dataTestId="st-new-products-view-switcher"
        activeId={viewMode}
        onChange={setViewMode}
        items={[
          {
            id: 'list',
            label: 'Danh sách',
            icon: <LayoutList className="w-3.5 h-3.5" />,
            testId: 'st-view-mode-list',
          },
          {
            id: 'kanban',
            label: 'Kanban',
            icon: <Columns3 className="w-3.5 h-3.5" />,
            testId: 'st-view-mode-kanban',
          },
        ]}
      />

      <DataTableCardShell
        dataTestId="st-new-products-card"
        toolbarTestId="st-new-products-toolbar"
        bodyTestId="st-new-products-table-wrapper"
        toolbarClassName="xl:flex-nowrap"
        bodyClassName={
          viewMode === 'kanban'
            ? 'flex-1 min-h-0 overflow-y-auto xl:overflow-hidden p-3 bg-slate-50/40'
            : 'flex-1 min-h-0 overflow-auto'
        }
        leftControls={
          <>
            {/* 1. Ô tìm kiếm */}
            <div className="relative w-32 xl:w-36 2xl:w-44 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã, tên, QC..."
                aria-label="Tìm kiếm đơn giá mới"
                className="w-full h-8 pl-7 pr-6 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* 2. Năm */}
            <select
              data-testid="st-new-products-year-filter"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              aria-label="Lọc theo Năm"
              className="h-8 px-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả Năm</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Năm {yr}
                </option>
              ))}
            </select>

            {/* 3. Tháng */}
            <select
              data-testid="st-new-products-month-filter"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              aria-label="Lọc theo Tháng"
              className="h-8 px-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả Tháng</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={String(m)}>
                  Tháng {m}
                </option>
              ))}
            </select>

            {/* 4. Tuần (Chu kỳ Thứ 7 -> Thứ 6) */}
            <select
              data-testid="st-new-products-week-filter"
              value={weekFilter}
              disabled={yearFilter === 'ALL' || weekOptions.length === 0}
              onChange={(e) => setWeekFilter(e.target.value)}
              aria-label="Lọc theo Tuần (Thứ 7 – Thứ 6)"
              title="Lọc theo Tuần (chu kỳ Thứ 7 – Thứ 6)"
              className="h-8 px-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed max-w-[138px] shrink-0"
            >
              <option value="ALL">Tất cả Tuần</option>
              {weekOptions.map((wk) => (
                <option key={wk.key} value={wk.key}>
                  {wk.label}
                </option>
              ))}
            </select>

            {/* 5. Line (Segmented Pills) */}
            <div
              role="group"
              aria-label="Lọc theo Line"
              data-testid="st-new-products-line-pills"
              className="h-8 inline-flex items-center p-0.5 rounded-full bg-white border border-slate-200 max-w-full overflow-x-auto shrink-0"
            >
              <button
                type="button"
                data-testid="st-line-pill-ALL"
                onClick={() => setLineFilter('ALL')}
                className={`h-full px-2.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  lineFilter === 'ALL'
                    ? 'bg-[#14539E] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                Tất cả ({formatNumberVN(linePillCounts.total)})
              </button>
              {lineNames.map((name) => {
                const active = lineFilter === name;
                const count = linePillCounts.byLine.get(name) ?? 0;
                const displayName = /\bline\b/i.test(name.trim())
                  ? name.trim()
                  : `Line ${name.trim()}`;
                return (
                  <button
                    key={name}
                    type="button"
                    data-testid={`st-line-pill-${name}`}
                    onClick={() => setLineFilter(name)}
                    className={`h-full px-2.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#14539E] text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    {displayName} ({formatNumberVN(count)})
                  </button>
                );
              })}
            </div>

            {/* 6. Hiện trạng (chỉ hiển thị ở chế độ Danh sách) */}
            {viewMode === 'list' && (
              <div className="h-8 inline-flex items-center gap-0.5 p-0.5 bg-white border border-slate-300 rounded-lg shrink-0">
                <button
                  type="button"
                  data-testid="st-status-filter-all"
                  onClick={() => setStatusFilter('all')}
                  className={`h-full px-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === 'all'
                      ? 'bg-[#14539E] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tất cả ({formatNumberVN(summaryCounts.total)})
                </button>
                <button
                  type="button"
                  data-testid="st-status-filter-completed"
                  onClick={() => setStatusFilter('completed')}
                  className={`h-full px-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === 'completed'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hoàn thành ({formatNumberVN(summaryCounts.completed)})
                </button>
                <button
                  type="button"
                  data-testid="st-status-filter-in_progress"
                  onClick={() => setStatusFilter('in_progress')}
                  className={`h-full px-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === 'in_progress'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Đang làm ({formatNumberVN(summaryCounts.inProgress)})
                </button>
              </div>
            )}
          </>
        }
        rightActions={
          viewMode === 'list' ? (
            <>
              {/* Icon-only Sắp xếp theo */}
              <div className="relative shrink-0" ref={sortMenuRef}>
                <button
                  type="button"
                  data-testid="st-new-products-sort-btn"
                  onClick={() => setIsSortMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={isSortMenuOpen}
                  aria-label="Sắp xếp theo"
                  title={`Sắp xếp theo (${activeSortOption.label})`}
                  className={`${ICON_ACTION_BTN_CLASS} ${
                    isSortMenuOpen
                      ? 'border-[#14539E] bg-blue-50 text-[#14539E]'
                      : ''
                  }`}
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                </button>

                {isSortMenuOpen && (
                  <div
                    role="menu"
                    data-testid="st-new-products-sort-menu"
                    className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 z-30"
                  >
                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Sắp xếp danh sách
                    </div>
                    {ST_NEW_PRODUCT_SORT_OPTIONS.map((opt) => {
                      const active = sortMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          data-testid={`st-sort-option-${opt.value}`}
                          onClick={() => {
                            setSortMode(opt.value);
                            setIsSortMenuOpen(false);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            active
                              ? 'bg-blue-50/80 text-[#14539E] font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Icon-only Xuất Excel Kiểm chứng ST (Hàn – Việt) */}
              <button
                type="button"
                data-testid="st-verification-export-btn"
                disabled={isExportingVerification}
                onClick={() => void handleExportVerificationExcel()}
                title="Xuất Excel Kiểm chứng ST (Hàn – Việt)"
                aria-label="Xuất Excel Kiểm chứng ST (Hàn – Việt)"
                className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-emerald-700 hover:text-emerald-800 hover:border-emerald-300 inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isExportingVerification ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
              </button>

              {/* + Thêm */}
              <button
                type="button"
                data-testid="st-new-products-add-btn"
                onClick={() => {
                  setQuickCreatePreset(null);
                  setIsQuickCreateOpen(true);
                }}
                title="Thêm mã hàng mới"
                className={PRIMARY_ADD_BTN_CLASS}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm</span>
              </button>
            </>
          ) : undefined
        }
        footerProps={
          viewMode === 'list'
            ? {
                dataTestId: 'st-new-products-table-footer',
                totalItems: filteredItems.length,
                currentPage: paginationMeta.currentPage,
                pageSize,
                onPageChange: setPage,
                onPageSizeChange: (size) => {
                  setPageSize(size);
                  setPage(1);
                },
                itemLabel: 'mã hàng',
                summaryItems: (
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <span className="font-mono text-slate-700">
                      Tổng mã hàng:{' '}
                      <strong className="text-[#14539E]">
                        {formatNumberVN(summaryCounts.total)}
                      </strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="font-mono text-emerald-700">
                      Hoàn thành:{' '}
                      <strong>{formatNumberVN(summaryCounts.completed)}</strong>
                    </span>
                    <span className="text-slate-300">|</span>
                    <span className="font-mono text-amber-700">
                      Đang làm:{' '}
                      <strong>{formatNumberVN(summaryCounts.inProgress)}</strong>
                    </span>
                  </div>
                ),
              }
            : undefined
        }
      >
        {isLoading && productsWithStatus.length === 0 ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
            <span>Đang tải tiến độ đơn giá mới...</span>
          </div>
        ) : productsWithStatus.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <PackageOpen className="w-5 h-5" />
            </div>
            <p className="text-xs text-slate-600">
              Chưa có sản phẩm nào để theo dõi. Vui lòng thêm sản phẩm mới hoặc
              mở tab <strong>Danh mục sản phẩm</strong>.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuickCreatePreset(null);
                  setIsQuickCreateOpen(true);
                }}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm mã hàng mới</span>
              </button>
              {onNavigateToCatalog && (
                <button
                  type="button"
                  onClick={onNavigateToCatalog}
                  className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Mở Danh mục sản phẩm
                </button>
              )}
            </div>
          </div>
        ) : viewMode === 'kanban' ? (
          <StNewProductsKanbanBoard
            items={preStatusFilteredItems}
            verifications={verifications}
            savingProductId={savingKanbanProductId}
            onOpenDetailModal={handleOpenDetailModal}
            onOpenVerificationModal={(item) =>
              handleOpenVerificationModal(item)
            }
            onQuickAddForColumn={(col) => {
              setQuickCreatePreset(col);
              setIsQuickCreateOpen(true);
            }}
            onMoveToColumn={handleKanbanMoveToColumn}
            onShowToast={onShowToast}
          />
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Không có mã hàng nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <table
            data-testid="st-new-products-table"
            className="w-full border-collapse text-left"
          >
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight leading-tight shadow-[0_1px_0_0_rgba(203,213,225,1)]">
              <tr>
                <th className="sticky left-0 z-20 bg-slate-100 px-2 py-2.5 w-[40px] min-w-[40px] text-center border-r border-b border-slate-200 whitespace-nowrap">
                  STT
                </th>
                <th className="sticky left-[40px] z-20 bg-slate-100 px-2 py-2.5 w-[58px] min-w-[58px] border-r border-b border-slate-200 whitespace-nowrap">
                  LINE
                </th>
                <th className="sticky left-[98px] z-20 bg-slate-100 px-2.5 py-2.5 w-[90px] min-w-[90px] border-r border-b border-slate-200 whitespace-nowrap">
                  KHÁCH HÀNG
                </th>
                <th className="sticky left-[188px] z-20 bg-slate-100 px-2.5 py-2.5 min-w-[128px] border-r border-b border-slate-200 whitespace-nowrap">
                  MÃ HÀNG
                </th>
                <th className="px-2.5 py-2.5 min-w-[155px] border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  TÊN HÀNG
                </th>
                <th className="px-2.5 py-2.5 min-w-[125px] border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  QUY CÁCH
                </th>
                <th className="px-2 py-2.5 text-center border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  QUY TRÌNH ERP
                </th>
                <th className="px-2.5 py-2.5 text-center border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  NGÀY TẠO QT
                </th>
                <th className="px-2 py-2.5 text-center border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  ST
                </th>
                <th className="px-2.5 py-2.5 text-center border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  NGÀY ÁP DỤNG
                </th>
                <th className="px-2.5 py-2.5 text-center border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  HIỆN TRẠNG
                </th>
                <th className="px-2.5 py-2.5 text-center border-r border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  KIỂM TRA ST
                </th>
                <th className="px-2 py-2.5 w-[66px] text-center border-b border-slate-200 bg-slate-100 whitespace-nowrap">
                  THAO TÁC
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedItems.map((item, rowIdx) => {
                const p = item.product;
                const st = item.status;
                const hasProcessErp = Boolean(st?.has_process_erp);
                const hasStCompleted = Boolean(
                  st?.has_st && toIsoDateOnly(st?.st_date)
                );
                const isWaitingSt = hasProcessErp && !hasStCompleted;
                const existingVerification =
                  verificationByProductId.get(p.id) || null;
                const canVerifySt = item.isCompleted;
                const sanitizedLots = existingVerification
                  ? sanitizeSequentialLotValues({
                      lot1Result: existingVerification.lot1_result,
                      lot2Result: existingVerification.lot2_result,
                      lot3Result: existingVerification.lot3_result,
                      lot1Note: existingVerification.lot1_note || '',
                      lot2Note: existingVerification.lot2_note || '',
                      lot3Note: existingVerification.lot3_note || '',
                    })
                  : null;
                const verificationStatus: StVerificationStatus = sanitizedLots
                  ? computeAutoVerificationStatus(
                      sanitizedLots.lot1Result,
                      sanitizedLots.lot2Result,
                      sanitizedLots.lot3Result
                    )
                  : 'Chưa kiểm tra';
                const verificationBtnClass =
                  verificationStatus === 'Đã kiểm tra'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/80 hover:border-emerald-300'
                    : verificationStatus === 'Đang kiểm tra'
                    ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100/80 hover:border-amber-300'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/80 hover:border-slate-300';
                const stickyCellBg = item.isCompleted
                  ? 'bg-[#F4FBF7] group-hover:bg-[#EAF7F0]'
                  : 'bg-white group-hover:bg-[#F3F8FF]';

                return (
                  <tr
                    key={p.id}
                    className={`group transition-colors ${
                      item.isCompleted
                        ? 'bg-[#F4FBF7] hover:bg-[#EAF7F0]'
                        : 'bg-white hover:bg-[#F3F8FF]'
                    }`}
                  >
                    {/* 1. STT */}
                    <td
                      className={`sticky left-0 z-[5] px-2 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-200/80 transition-colors ${stickyCellBg}`}
                    >
                      {paginationMeta.startIndex + rowIdx + 1}
                    </td>

                    {/* 2. LINE (từ st_products, hiển thị '—' nếu trống) */}
                    <td
                      title={p.line_name || undefined}
                      className={`sticky left-[40px] z-[5] px-2 py-2 font-semibold text-slate-700 w-[58px] max-w-[58px] truncate border-r border-slate-200/80 transition-colors ${stickyCellBg}`}
                    >
                      {p.line_name || '—'}
                    </td>

                    {/* 3. KHÁCH HÀNG (từ st_products, hiển thị '—' nếu trống) */}
                    <td
                      title={p.customer_short_name || undefined}
                      className={`sticky left-[98px] z-[5] px-2.5 py-2 font-medium text-slate-700 w-[90px] max-w-[90px] truncate border-r border-slate-200/80 transition-colors ${stickyCellBg}`}
                    >
                      {p.customer_short_name || '—'}
                    </td>

                    {/* 4. MÃ HÀNG (khóa chính, link xanh đậm -> Product Detail Modal) */}
                    <td
                      className={`sticky left-[188px] z-[5] px-2.5 py-2 border-r border-slate-200/80 transition-colors ${stickyCellBg}`}
                    >
                      <div className="inline-flex items-center gap-1 whitespace-nowrap group/code">
                        <button
                          type="button"
                          data-testid={`st-product-code-btn-${p.product_code}`}
                          onClick={() => handleOpenDetailModal(item)}
                          title="Bấm để xem chi tiết thông tin sản phẩm"
                          className="font-mono text-[11.5px] font-bold text-[#14539E] hover:underline cursor-pointer text-left whitespace-nowrap"
                        >
                          {p.product_code}
                        </button>
                        <ProductCodeCopyButton
                          code={p.product_code}
                          dataTestId={`st-new-products-copy-code-${p.product_code}`}
                          onCopied={(code) =>
                            onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                          }
                        />
                      </div>
                    </td>

                    {/* 5. TÊN HÀNG (từ st_products) */}
                    <td
                      title={p.product_name || undefined}
                      className="px-2.5 py-2 border-r border-slate-100 text-[11.5px] font-medium text-slate-800 max-w-[210px] truncate"
                    >
                      {p.product_name || '—'}
                    </td>

                    {/* 6. QUY CÁCH (từ st_products) */}
                    <td
                      title={p.specification || undefined}
                      className="px-2.5 py-2 border-r border-slate-100 text-[11.5px] text-slate-600 max-w-[170px] truncate"
                    >
                      {p.specification || '—'}
                    </td>

                    {/* 7. QUY TRÌNH ERP (Icon-only) */}
                    <td className="px-2 py-2 border-r border-slate-100 text-center align-middle">
                      {hasProcessErp ? (
                        <span
                          title="Đã có Quy trình ERP"
                          aria-label="Quy trình ERP: Đã có"
                          className="inline-flex items-center justify-center"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        </span>
                      ) : (
                        <span
                          title="Đang chờ Quy trình ERP"
                          aria-label="Quy trình ERP: Đang chờ"
                          className="inline-flex items-center justify-center"
                        >
                          <Clock className="w-4 h-4 text-amber-500" />
                        </span>
                      )}
                    </td>

                    {/* 8. NGÀY TẠO QT */}
                    <td className="px-2.5 py-2 border-r border-slate-100 text-center font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                      {formatStDateVN(st?.process_erp_date)}
                    </td>

                    {/* 9. ST (Icon-only) */}
                    <td className="px-2 py-2 border-r border-slate-100 text-center align-middle">
                      {hasStCompleted ? (
                        <span
                          title="Đã hoàn thành ST"
                          aria-label="ST: Đã hoàn thành"
                          className="inline-flex items-center justify-center"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        </span>
                      ) : isWaitingSt ? (
                        <span
                          title="Đã có Quy trình ERP – đang chờ ST"
                          aria-label="ST: Đang chờ"
                          className="inline-flex items-center justify-center"
                        >
                          <Clock className="w-4 h-4 text-amber-500" />
                        </span>
                      ) : (
                        <span
                          aria-label="ST: Chưa tới"
                          className="text-slate-300 font-medium select-none"
                        >
                          —
                        </span>
                      )}
                    </td>

                    {/* 10. NGÀY ÁP DỤNG */}
                    <td className="px-2.5 py-2 border-r border-slate-100 text-center font-mono text-[11px] text-slate-700 tabular-nums whitespace-nowrap">
                      {formatStDateVN(st?.st_date)}
                    </td>

                    {/* 11. HIỆN TRẠNG (Auto Badge: Hoàn thành / Đang làm) */}
                    <td className="px-2.5 py-2 border-r border-slate-100 text-center align-middle whitespace-nowrap">
                      {item.isCompleted ? (
                        <span
                          data-testid={`st-row-status-${p.product_code}`}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          Hoàn thành
                        </span>
                      ) : (
                        <span
                          data-testid={`st-row-status-${p.product_code}`}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          Đang làm
                        </span>
                      )}
                    </td>

                    {/* 12. KIỂM TRA ST */}
                    <td className="px-2.5 py-2 border-r border-slate-100 text-center align-middle whitespace-nowrap">
                      {canVerifySt ? (
                        <button
                          type="button"
                          data-testid={`st-row-verification-btn-${p.product_code}`}
                          onClick={() => handleOpenVerificationModal(item)}
                          title="Bấm để xem / cập nhật kiểm chứng ST"
                          aria-label={`Kiểm chứng ST ${p.product_code}: ${verificationStatus}`}
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${verificationBtnClass}`}
                        >
                          {verificationStatus}
                        </button>
                      ) : (
                        <span
                          data-testid={`st-row-verification-empty-${p.product_code}`}
                          aria-label="Chưa hoàn thành ST"
                          className="text-slate-300 font-medium select-none"
                        >
                          —
                        </span>
                      )}
                    </td>

                    {/* 13. THAO TÁC (Icon-only Cập nhật tiến độ, NO delete button) */}
                    <td className="px-2 py-2 text-center align-middle">
                      <button
                        type="button"
                        data-testid={`st-product-progress-btn-${p.product_code}`}
                        onClick={() => handleOpenProgressModal(item)}
                        title={`Cập nhật tiến độ ${p.product_code}`}
                        aria-label={`Cập nhật tiến độ ${p.product_code}`}
                        className="w-6 h-6 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-[#14539E] hover:text-[#14539E] hover:bg-blue-50/50 inline-flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </DataTableCardShell>

      {/* MODAL A: Compact Mini Progress Modal (Quy trình ERP + ST) */}
      {progressModalItem && (() => {
        const mp = progressModalItem.product;
        const hasStDone = Boolean(
          miniState.has_st && toIsoDateOnly(miniState.st_date)
        );

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Cập nhật tiến độ mã hàng ${mp.product_code}`}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                handleCloseProgressModal();
              }
            }}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          >
            <form
              data-testid="st-mini-progress-modal"
              onSubmit={handleSaveMiniProgress}
              className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-slate-200 flex items-start justify-between gap-2 bg-slate-50/80 shrink-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 group/code">
                      <span className="font-mono text-sm font-bold text-[#14539E]">
                        {mp.product_code}
                      </span>
                      <ProductCodeCopyButton
                        code={mp.product_code}
                        dataTestId={`st-mini-copy-code-${mp.product_code}`}
                        onCopied={(code) =>
                          onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                        }
                      />
                    </span>
                    {miniLivePreview.isCompleted ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Hoàn thành
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-semibold">
                        <Clock className="w-3 h-3" />
                        {miniLivePreview.waitingLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-medium text-slate-700 mt-0.5 truncate">
                    {mp.product_name}
                    {mp.specification ? ` · ${mp.specification}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseProgressModal}
                  aria-label="Đóng cửa sổ cập nhật tiến độ"
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 overflow-y-auto space-y-3 text-xs">
                {/* 1. Quy trình ERP */}
                <div
                  className={`rounded-lg border px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    miniState.has_process_erp
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-amber-50/50 border-amber-200'
                  }`}
                >
                  <label className="inline-flex items-center gap-2.5 font-bold text-slate-900 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      data-testid="st-mini-check-process_erp"
                      checked={miniState.has_process_erp}
                      onChange={(e) =>
                        handleToggleMiniField(
                          'has_process_erp',
                          'process_erp_date',
                          e.target.checked
                        )
                      }
                      className="w-4 h-4 accent-[#14539E] rounded cursor-pointer shrink-0"
                    />
                    <span>1. Quy trình ERP</span>
                  </label>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                      Ngày tạo QT:
                    </span>
                    <input
                      type="date"
                      data-testid="st-mini-date-process_erp"
                      value={miniState.process_erp_date}
                      onChange={(e) =>
                        handleChangeMiniDate(
                          'has_process_erp',
                          'process_erp_date',
                          e.target.value
                        )
                      }
                      aria-label="Ngày tạo QT"
                      className="h-8 w-36 px-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                    />
                  </div>
                </div>

                {/* 2. ST */}
                <div
                  className={`rounded-lg border px-3 py-2.5 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    hasStDone
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : miniState.has_process_erp
                      ? 'bg-amber-50/50 border-amber-200'
                      : 'bg-slate-50/60 border-slate-200'
                  }`}
                >
                  <label className="inline-flex items-center gap-2.5 font-bold text-slate-900 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      data-testid="st-mini-check-st"
                      checked={miniState.has_st}
                      onChange={(e) =>
                        handleToggleMiniField(
                          'has_st',
                          'st_date',
                          e.target.checked
                        )
                      }
                      className="w-4 h-4 accent-[#14539E] rounded cursor-pointer shrink-0"
                    />
                    <span>2. ST (Áp dụng sản xuất)</span>
                  </label>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                      Ngày áp dụng:
                    </span>
                    <input
                      type="date"
                      data-testid="st-mini-date-st"
                      value={miniState.st_date}
                      onChange={(e) =>
                        handleChangeMiniDate(
                          'has_st',
                          'st_date',
                          e.target.value
                        )
                      }
                      aria-label="Ngày áp dụng"
                      className="h-8 w-36 px-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                    />
                  </div>
                </div>

                {/* Ghi chú */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ghi chú
                  </label>
                  <textarea
                    rows={2}
                    data-testid="st-mini-notes"
                    value={miniNotes}
                    onChange={(e) => setMiniNotes(e.target.value)}
                    placeholder="Nhập ghi chú xử lý..."
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] resize-none"
                  />
                </div>

                {miniError && (
                  <div
                    role="alert"
                    data-testid="st-mini-error"
                    className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{miniError}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCloseProgressModal}
                  className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingMini}
                  data-testid="st-mini-save-btn"
                  className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingMini ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu tiến độ</span>
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* MODAL B: Full Product Detail + Inline Catalog Edit Modal (opened by clicking Mã hàng link) */}
      {liveDetailItem && (() => {
        const dp = liveDetailItem.product;
        const st = liveDetailItem.status;
        const imgBroken = Boolean(brokenImages[dp.id]);
        const hasProcessErp = Boolean(st?.has_process_erp);
        const hasStCompleted = Boolean(st?.has_st && toIsoDateOnly(st?.st_date));
        const completionDays = liveDetailItem.isCompleted
          ? calculateCompletionDays(dp.created_at, st?.st_date)
          : null;

        const effectivePreviewUrl = isDetailEditing
          ? editImageUrl.trim()
          : dp.image_url || '';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết mã hàng ${dp.product_code}`}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                handleCloseDetailModal();
              }
            }}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          >
            <form
              data-testid="st-full-detail-modal"
              onSubmit={handleSaveDetailCatalog}
              className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/80 shrink-0">
                <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                  <span className="inline-flex items-center gap-1 group/code">
                    <span className="font-mono text-base font-bold text-[#14539E]">
                      {dp.product_code}
                    </span>
                    <ProductCodeCopyButton
                      code={dp.product_code}
                      dataTestId={`st-detail-header-copy-code-${dp.product_code}`}
                      onCopied={(code) =>
                        onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                      }
                    />
                  </span>
                  {isDetailEditing ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[#14539E] text-[11px] font-semibold">
                      <Pencil className="w-3 h-3" />
                      Chỉnh sửa danh mục mã hàng
                    </span>
                  ) : liveDetailItem.isCompleted ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      Hoàn thành
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold">
                      <Clock className="w-3 h-3" />
                      {liveDetailItem.waitingLabel}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCloseDetailModal}
                  disabled={isSavingDetailEdit}
                  aria-label="Đóng cửa sổ chi tiết"
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                {detailEditError && (
                  <div
                    role="alert"
                    data-testid="st-detail-edit-error"
                    className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{detailEditError}</span>
                  </div>
                )}

                {/* Product Info / Inline Catalog Editor (from st_products) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-4 space-y-2">
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                      {effectivePreviewUrl && !imgBroken ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImage({
                              url: effectivePreviewUrl,
                              title: `${dp.product_code} - ${
                                isDetailEditing ? editName || dp.product_name : dp.product_name
                              }`,
                            })
                          }
                          title="Phóng to hình ảnh"
                          className="relative w-full h-44 bg-white flex items-center justify-center cursor-pointer group overflow-hidden"
                        >
                          <img
                            src={effectivePreviewUrl}
                            alt={dp.product_name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [dp.id]: true,
                              }))
                            }
                            className="w-full h-full object-contain p-2 transition-transform duration-200 group-hover:scale-[1.02]"
                          />
                          <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-slate-900/75 text-white text-[10px] font-medium inline-flex items-center gap-1">
                            <Maximize2 className="w-3 h-3" />
                            Phóng to
                          </span>
                        </button>
                      ) : (
                        <div className="w-full h-44 flex flex-col items-center justify-center gap-1.5 text-slate-400 p-3 bg-slate-50">
                          <ImageIcon className="w-8 h-8 text-slate-300" />
                          <span className="text-[11px]">Chưa có hình ảnh</span>
                        </div>
                      )}
                    </div>

                    {isDetailEditing && (
                      <div className="space-y-1.5">
                        <label className="block font-semibold text-slate-700">
                          Hình ảnh sản phẩm
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            data-testid="st-detail-edit-image-url"
                            value={editImageUrl}
                            onChange={(e) => {
                              setEditImageUrl(e.target.value);
                              setBrokenImages((prev) => {
                                const next = { ...prev };
                                delete next[dp.id];
                                return next;
                              });
                            }}
                            placeholder="Dán URL ảnh..."
                            aria-label="URL hình ảnh sản phẩm"
                            className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                          />
                          <label
                            title="Tải ảnh lên"
                            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:border-[#14539E] text-slate-700 hover:text-[#14539E] inline-flex items-center gap-1 cursor-pointer shrink-0 font-semibold"
                          >
                            {isUploadingDetailImg ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>Tải lên</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={isUploadingDetailImg}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void handleUploadDetailImage(f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>

                  {isDetailEditing ? (
                    <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-600 mb-1">
                          Mã hàng
                        </div>
                        <div className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-100/80 font-mono font-bold text-[#14539E] flex items-center justify-between gap-2 group/code">
                          <span>{dp.product_code}</span>
                          <ProductCodeCopyButton
                            code={dp.product_code}
                            iconSizeClass="w-3.5 h-3.5"
                            onCopied={(code) =>
                              onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                            }
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Tên hàng <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          data-testid="st-detail-edit-name"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="Nhập tên sản phẩm..."
                          className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Line sản xuất
                        </label>
                        <div className="flex items-center gap-1.5">
                          <select
                            data-testid="st-detail-edit-line"
                            value={editLine}
                            onChange={(e) => setEditLine(e.target.value)}
                            aria-label="Chọn Line sản xuất"
                            className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                          >
                            <option value="">-- Chưa chọn --</option>
                            {lineNames.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            data-testid="st-detail-quick-add-line-btn"
                            onClick={() => setQuickLineOpen(true)}
                            title="Thêm nhanh Line mới"
                            aria-label="Thêm nhanh Line mới"
                            className="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:border-[#14539E] text-[#14539E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Khách hàng
                        </label>
                        <div className="flex items-center gap-1.5">
                          <select
                            data-testid="st-detail-edit-customer"
                            value={editCustomer}
                            onChange={(e) => setEditCustomer(e.target.value)}
                            aria-label="Chọn Khách hàng"
                            className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                          >
                            <option value="">-- Chưa chọn --</option>
                            {customerNames.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            data-testid="st-detail-quick-add-customer-btn"
                            onClick={() => setQuickCustOpen(true)}
                            title="Thêm nhanh Khách hàng mới"
                            aria-label="Thêm nhanh Khách hàng mới"
                            className="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:border-[#14539E] text-[#14539E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-700 mb-1">
                          Quy cách
                        </label>
                        <input
                          type="text"
                          data-testid="st-detail-edit-spec"
                          value={editSpec}
                          onChange={(e) => setEditSpec(e.target.value)}
                          placeholder="Nhập quy cách sản phẩm..."
                          className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="md:col-span-8 grid grid-cols-2 gap-3 content-start">
                      <div>
                        <div className="text-[11px] text-slate-500">Mã hàng</div>
                        <div className="font-mono font-bold text-[#14539E] text-sm mt-0.5 inline-flex items-center gap-1 group/code">
                          <span>{dp.product_code}</span>
                          <ProductCodeCopyButton
                            code={dp.product_code}
                            iconSizeClass="w-3.5 h-3.5"
                            onCopied={(code) =>
                              onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                            }
                          />
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Tên hàng</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {dp.product_name}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Line sản xuất
                        </div>
                        <div className="font-medium text-slate-800 mt-0.5">
                          {dp.line_name || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Khách hàng
                        </div>
                        <div className="font-medium text-slate-800 mt-0.5">
                          {dp.customer_short_name || '—'}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[11px] text-slate-500">Quy cách</div>
                        <div className="font-medium text-slate-800 mt-0.5">
                          {dp.specification || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Ngày đăng ký
                        </div>
                        <div className="font-mono font-semibold text-slate-800 mt-0.5 tabular-nums">
                          {formatStDateVN(dp.created_at)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">
                          Số ngày hoàn thành
                        </div>
                        <div
                          data-testid="st-detail-completion-days"
                          className={`font-mono font-bold mt-0.5 tabular-nums ${
                            completionDays !== null
                              ? 'text-emerald-700'
                              : 'text-slate-400'
                          }`}
                        >
                          {completionDays !== null
                            ? `${formatNumberVN(completionDays)} ngày`
                            : '—'}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Progress Summary (2 milestones: Quy trình ERP -> ST) */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold uppercase tracking-wide text-slate-700">
                      Tiến độ thực hiện đơn giá mới
                    </h4>
                    {liveDetailItem.isCompleted ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Hoàn thành
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        Đang làm
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div
                      className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 ${
                        hasProcessErp
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-amber-50/50 border-amber-200'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-800">
                          1. Quy trình ERP
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Ngày tạo QT
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-slate-900">
                        {hasProcessErp
                          ? formatStDateVN(st?.process_erp_date)
                          : 'Đang chờ'}
                      </span>
                    </div>

                    <div
                      className={`rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 ${
                        hasStCompleted
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : hasProcessErp
                          ? 'bg-amber-50/50 border-amber-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-800">
                          2. ST (Áp dụng sản xuất)
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Ngày áp dụng
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-slate-900">
                        {hasStCompleted
                          ? formatStDateVN(st?.st_date)
                          : hasProcessErp
                          ? 'Đang chờ'
                          : 'Chưa tới'}
                      </span>
                    </div>
                  </div>

                  {st?.notes && (
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-slate-700">
                      <span className="font-semibold">Ghi chú: </span>
                      {st.notes}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                {isDetailEditing ? (
                  <>
                    <span className="text-[11px] text-slate-500">
                      Cập nhật thông tin gốc trên Danh mục sản phẩm (st_products)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSavingDetailEdit}
                        onClick={() => {
                          setIsDetailEditing(false);
                          setDetailEditError('');
                        }}
                        className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 disabled:opacity-50"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingDetailEdit || isUploadingDetailImg}
                        data-testid="st-detail-save-catalog-btn"
                        className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isSavingDetailEdit ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Lưu thay đổi</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="st-detail-edit-catalog-btn"
                      onClick={handleStartDetailEdit}
                      className="h-8 px-3.5 rounded-lg border border-[#14539E]/30 bg-blue-50 text-[#14539E] hover:bg-blue-100/70 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Sửa danh mục mã hàng</span>
                    </button>
                    <button
                      type="button"
                      data-testid="st-detail-close-btn"
                      onClick={handleCloseDetailModal}
                      className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer"
                    >
                      Đóng
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        );
      })()}

      {/* Quick-add Line Modal (for Detail Edit Mode) */}
      {quickLineOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thêm nhanh Line mới"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              if (!isSavingQuickLine) setQuickLineOpen(false);
            }
          }}
          className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveQuickLine}
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-[#14539E]">
                Thêm nhanh Line mới
              </span>
              <button
                type="button"
                onClick={() => setQuickLineOpen(false)}
                aria-label="Đóng"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tên Line <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={quickLineName}
                  onChange={(e) => setQuickLineName(e.target.value)}
                  placeholder="VD: Line 5..."
                  className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mô tả
                </label>
                <input
                  type="text"
                  value={quickLineDesc}
                  onChange={(e) => setQuickLineDesc(e.target.value)}
                  placeholder="Ghi chú ngắn (nếu có)..."
                  className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickLineOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSavingQuickLine}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isSavingQuickLine && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Lưu Line</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick-add Customer Modal (for Detail Edit Mode) */}
      {quickCustOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thêm nhanh Khách hàng mới"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              if (!isSavingQuickCust) setQuickCustOpen(false);
            }
          }}
          className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveQuickCustomer}
            className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-[#14539E]">
                Thêm nhanh Khách hàng mới
              </span>
              <button
                type="button"
                onClick={() => setQuickCustOpen(false)}
                aria-label="Đóng"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tên viết tắt <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={quickCustShort}
                  onChange={(e) => setQuickCustShort(e.target.value)}
                  placeholder="VD: SAMSUNG, LG..."
                  className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tên đầy đủ
                </label>
                <input
                  type="text"
                  value={quickCustFull}
                  onChange={(e) => setQuickCustFull(e.target.value)}
                  placeholder="Tên công ty đầy đủ..."
                  className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickCustOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSavingQuickCust}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isSavingQuickCust && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Lưu Khách hàng</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Image Zoom Modal */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewImage.title}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewImage(null);
            }
          }}
          className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-6"
        >
          <div className="w-full max-w-5xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-bold text-slate-900 truncate">
                {previewImage.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Đóng xem ảnh"
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-900/5 flex items-center justify-center flex-1 min-h-0 overflow-auto">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                referrerPolicy="no-referrer"
                className="max-h-[80vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL C: Nhập tiến độ từ file Excel/CSV */}
      <StNewProductProgressImportModal
        isOpen={isProgressImportOpen}
        productsWithStatus={productsWithStatus}
        onClose={() => setIsProgressImportOpen(false)}
        onImported={onRefresh}
        onShowToast={onShowToast}
      />

      {/* MODAL D: Thêm mã hàng mới (2-trong-1: st_products + st_new_product_status) */}
      <StNewProductQuickCreateModal
        isOpen={isQuickCreateOpen}
        initialPreset={quickCreatePreset}
        lines={lines}
        customers={customers}
        existingProductCodes={existingProductCodes}
        productsWithStatus={productsWithStatus}
        onClose={() => {
          setIsQuickCreateOpen(false);
          setQuickCreatePreset(null);
        }}
        onCreated={(product, status) => {
          onProductAndStatusCreated?.(product, status);
        }}
        onVerificationsCreated={onVerificationsCreated}
        onLinesAndCustomersSynced={onLinesAndCustomersSynced}
        onRefresh={onRefresh}
        onOpenImport={() => setIsProgressImportOpen(true)}
        onShowToast={onShowToast}
      />

      {/* MODAL E: Kiểm chứng ST sản phẩm sản xuất lần đầu */}
      <StVerificationModal
        item={verificationModalItem}
        onClose={() => setVerificationModalItem(null)}
        onSaved={(saved) => onVerificationUpdated?.(saved)}
        onRefresh={onRefresh}
        onShowToast={onShowToast}
      />
    </div>
  );
};
