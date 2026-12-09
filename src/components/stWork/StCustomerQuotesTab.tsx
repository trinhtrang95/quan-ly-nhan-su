import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Link2,
  Loader2,
  Lock,
  MailPlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import {
  sanitizePublicImageUrl,
  uploadAttachmentToCloudflareR2,
} from '../../services/externalImageStorage';
import {
  batchCreateStCustomerQuotes,
  deleteStCustomerQuote,
  deleteStCustomerQuotes,
  getCachedStCustomerQuotes,
  getCachedStCustomers,
  saveStCustomerQuoteBatch,
  ST_CACHE_KEYS,
  StCustomerQuoteWriteInput,
  subscribeStWorkCache,
  updateStCustomerQuote,
} from '../../services/stWorkService';
import { CompanyDepartment, Employee, UserAccount } from '../../types/hr';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import { paginateItems } from '../../utils/paginationLogic';
import { exportCustomerQuotesExcel } from '../../utils/stWorkExportService';
import {
  buildQuoteAssigneeOptions,
  buildQuoteSourceDepartmentOptions,
  computeCustomerQuoteStatusBadge,
  extractAvailableYearsFromCustomerQuotes,
  filterCustomerQuotesBase,
  formatCompactQuoteStatusLabel,
  formatNumberVN,
  formatShortAssigneeName,
  formatStDateVN,
  generateNextQuoteCode,
  getLocalIsoDateToday,
  getQuotesInBatch,
  getStNewProductWeekOptions,
  normalizeStCustomerQuoteStatus,
  ST_CUSTOMER_QUOTE_STATUSES,
  StCustomer,
  StCustomerQuote,
  StCustomerQuoteStatus,
  StProduct,
  toIsoDateOnly,
} from '../../utils/stWorkLogic';
import { LightboxModal } from '../LightboxModal';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';

export interface StCustomerQuotesTabProps {
  customerQuotes?: StCustomerQuote[];
  customers?: StCustomer[];
  companyDepartments?: CompanyDepartment[];
  employees?: Employee[];
  currentUser?: UserAccount | null;
  products?: StProduct[]; // Giữ tương thích prop cũ, tuyệt đối không liên kết nghiệp vụ với st_products
  isLoading?: boolean;
  onRefresh?: () => Promise<void> | void;
  onQuotesCreated?: (created: StCustomerQuote[]) => void;
  onQuoteUpdated?: (updated: StCustomerQuote) => void;
  onBatchSaved?: (result: {
    updated: StCustomerQuote[];
    created: StCustomerQuote[];
  }) => void;
  onQuoteDeleted?: (deletedId: string) => void;
  onQuotesDeleted?: (deletedIds: string[]) => void;
  onShowToast?: (message: string) => void;
}

type DeleteConfirmTarget =
  | {
      mode: 'single_existing';
      quoteId: string;
      localKey: string;
      label: string;
      customerName: string;
    }
  | {
      mode: 'batch';
      quoteIds: string[];
      quoteCode: string;
      customerName: string;
      totalLines: number;
    };

interface DraftQuoteLine {
  localKey: string;
  product_query: string;
  spec_info: string;
  attachment_url: string;
}

interface BatchEditQuoteLine {
  localKey: string;
  existingId?: string;
  product_query: string;
  spec_info: string;
  attachment_url: string;
  quoted_at: string;
  status: StCustomerQuoteStatus;
  notes: string;
}

interface AttachmentPreviewTarget {
  url: string;
  title: string;
  subtitle?: string;
}

function createEmptyQuoteLine(): DraftQuoteLine {
  return {
    localKey: `qline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    product_query: '',
    spec_info: '',
    attachment_url: '',
  };
}

function createEmptyBatchEditLine(): BatchEditQuoteLine {
  return {
    localKey: `ebline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    product_query: '',
    spec_info: '',
    attachment_url: '',
    quoted_at: '',
    status: 'Chờ báo giá',
    notes: '',
  };
}

function isImageUrlLikely(url: string): boolean {
  const cleanPath = url.split('?')[0].split('#')[0].toLowerCase();
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(cleanPath);
}

type StatusFilterValue = 'ALL' | StCustomerQuoteStatus;

export const StCustomerQuotesTab: React.FC<StCustomerQuotesTabProps> = ({
  customerQuotes: propCustomerQuotes = [],
  customers: propCustomers = [],
  companyDepartments = [],
  employees = [],
  currentUser = null,
  isLoading = false,
  onRefresh,
  onQuotesCreated,
  onQuoteUpdated,
  onBatchSaved,
  onQuoteDeleted,
  onQuotesDeleted,
  onShowToast,
}) => {
  const [cachedFallback, setCachedFallback] = useState(() => ({
    customerQuotes: getCachedStCustomerQuotes() ?? [],
    customers: getCachedStCustomers() ?? [],
  }));

  useEffect(() => {
    const syncFromCache = () => {
      setCachedFallback({
        customerQuotes: getCachedStCustomerQuotes() ?? [],
        customers: getCachedStCustomers() ?? [],
      });
    };
    const unsubs = [
      subscribeStWorkCache(ST_CACHE_KEYS.CUSTOMER_QUOTES_ALL, syncFromCache),
      subscribeStWorkCache(ST_CACHE_KEYS.CUSTOMERS, syncFromCache),
    ];
    return () => unsubs.forEach((off) => off());
  }, []);

  const customerQuotes =
    propCustomerQuotes.length > 0
      ? propCustomerQuotes
      : cachedFallback.customerQuotes;
  const customers =
    propCustomers.length > 0 ? propCustomers : cachedFallback.customers;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [yearFilter, setYearFilter] = useState<number>(() =>
    new Date().getFullYear()
  );
  const [monthFilter, setMonthFilter] = useState<number>(
    () => new Date().getMonth() + 1
  );
  const [weekFilter, setWeekFilter] = useState<string>('0');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [sourceDeptFilter, setSourceDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('ALL');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Create Modal State ("1 Email / Phiếu báo giá — Nhiều dòng mã hàng")
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [createCustomerName, setCreateCustomerName] = useState<string>('');
  const [createSourceDepartment, setCreateSourceDepartment] =
    useState<string>('');
  const [createAssigneeName, setCreateAssigneeName] = useState<string>('');
  const [createReceivedAt, setCreateReceivedAt] = useState<string>('');
  const [createDueDate, setCreateDueDate] = useState<string>('');
  const [createQuoteCode, setCreateQuoteCode] = useState<string>('');
  const [uploadingCreateLineKey, setUploadingCreateLineKey] = useState<
    string | null
  >(null);
  const [createCommonNotes, setCreateCommonNotes] = useState<string>('');
  const [createLines, setCreateLines] = useState<DraftQuoteLine[]>([
    createEmptyQuoteLine(),
  ]);
  const [createErrorMsg, setCreateErrorMsg] = useState<string>('');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState<boolean>(false);
  const createWasOpenRef = useRef(false);

  // Edit Batch Modal State ("Cập nhật đợt báo giá: [Mã đợt]")
  const [editBatchTriggerQuote, setEditBatchTriggerQuote] =
    useState<StCustomerQuote | null>(null);
  const [editBatchQuoteCode, setEditBatchQuoteCode] = useState<string>('');
  const [editBatchCustomerName, setEditBatchCustomerName] =
    useState<string>('');
  const [editBatchSourceDept, setEditBatchSourceDept] = useState<string>('');
  const [editBatchAssigneeName, setEditBatchAssigneeName] =
    useState<string>('');
  const [editBatchReceivedAt, setEditBatchReceivedAt] = useState<string>('');
  const [editBatchDueDate, setEditBatchDueDate] = useState<string>('');
  const [uploadingEditLineKey, setUploadingEditLineKey] = useState<
    string | null
  >(null);
  const [editBatchLines, setEditBatchLines] = useState<BatchEditQuoteLine[]>(
    []
  );
  const [editErrorMsg, setEditErrorMsg] = useState<string>('');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState<boolean>(false);
  const [editingLinkKey, setEditingLinkKey] = useState<string | null>(null);
  const lineFileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const isUploadingCreateFile = uploadingCreateLineKey !== null;
  const isUploadingEditFile = uploadingEditLineKey !== null;

  // Quick Status / Quote Date Modal State
  const [quickStatusQuote, setQuickStatusQuote] =
    useState<StCustomerQuote | null>(null);
  const [quickStatusVal, setQuickStatusVal] =
    useState<StCustomerQuoteStatus>('Đã báo giá');
  const [quickQuotedAt, setQuickQuotedAt] = useState<string>('');
  const [quickStatusNotes, setQuickStatusNotes] = useState<string>('');
  const [isSubmittingQuickStatus, setIsSubmittingQuickStatus] =
    useState<boolean>(false);

  // Delete Confirm Modal State (dùng bên trong Modal Cập nhật đợt báo giá)
  const [deleteConfirmTarget, setDeleteConfirmTarget] =
    useState<DeleteConfirmTarget | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Attachment Preview State (Image Lightbox or PDF/Document Preview Modal)
  const [previewTarget, setPreviewTarget] =
    useState<AttachmentPreviewTarget | null>(null);

  // Inline Quick-Assign Assignee Popover State (Nhóm ST)
  const [assigneePopoverState, setAssigneePopoverState] = useState<{
    quote: StCustomerQuote;
    top: number;
    left: number;
  } | null>(null);
  const [savingAssigneeQuoteId, setSavingAssigneeQuoteId] = useState<
    string | null
  >(null);
  const assigneePopoverRef = useRef<HTMLDivElement | null>(null);

  const todayIso = getLocalIsoDateToday();

  const customerNames = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (raw: string | null | undefined) => {
      const clean = (raw || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    customers.forEach((c) => push(c.short_name));
    customerQuotes.forEach((q) => push(q.customer_short_name));
    return list.sort((a, b) => a.localeCompare(b, 'vi'));
  }, [customers, customerQuotes]);

  const sourceDepartmentOptions = useMemo(
    () =>
      buildQuoteSourceDepartmentOptions(
        companyDepartments.map((d) => d.name),
        customerQuotes
      ),
    [companyDepartments, customerQuotes]
  );

  const assigneeOptions = useMemo(
    () => buildQuoteAssigneeOptions(employees, currentUser),
    [employees, currentUser]
  );

  useEffect(() => {
    if (!assigneePopoverState) return;
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (assigneePopoverRef.current?.contains(target)) return;
      if (target?.closest('[data-st-assignee-trigger]')) return;
      setAssigneePopoverState(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAssigneePopoverState(null);
    };
    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && assigneePopoverRef.current?.contains(target)) return;
      setAssigneePopoverState(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [assigneePopoverState]);

  const currentYearNum = new Date().getFullYear();
  const currentMonthNum = new Date().getMonth() + 1;

  const availableYears = useMemo(
    () =>
      extractAvailableYearsFromCustomerQuotes(customerQuotes, currentYearNum),
    [customerQuotes, currentYearNum]
  );

  // Tuần tính theo chu kỳ chung của hệ thống (Thứ 7 -> Thứ 6)
  const weekOptions = useMemo(
    () =>
      getStNewProductWeekOptions(
        yearFilter === 0 ? 'ALL' : String(yearFilter),
        monthFilter === 0 ? 'ALL' : String(monthFilter)
      ),
    [yearFilter, monthFilter]
  );

  useEffect(() => {
    if (
      weekFilter !== '0' &&
      !weekOptions.some((opt) => opt.key === weekFilter)
    ) {
      setWeekFilter('0');
    }
  }, [weekFilter, weekOptions]);

  const selectedWeekOption = useMemo(
    () =>
      weekFilter === '0'
        ? null
        : weekOptions.find((opt) => opt.key === weekFilter) || null,
    [weekFilter, weekOptions]
  );

  // Base filter (search + year/month/week on received_at + customer + source department)
  const baseFilteredQuotes = useMemo(
    () =>
      filterCustomerQuotesBase(customerQuotes, {
        searchQuery,
        yearFilter,
        monthFilter,
        weekRange: selectedWeekOption
          ? {
              startDate: selectedWeekOption.startDate,
              endDate: selectedWeekOption.endDate,
            }
          : null,
        customerFilter,
        sourceDeptFilter,
      }),
    [
      customerQuotes,
      searchQuery,
      yearFilter,
      monthFilter,
      selectedWeekOption,
      customerFilter,
      sourceDeptFilter,
    ]
  );

  const statusCounts = useMemo(() => {
    const counts: Record<StCustomerQuoteStatus, number> = {
      'Chờ báo giá': 0,
      'Đã báo giá': 0,
    };
    for (const q of baseFilteredQuotes) {
      const st = normalizeStCustomerQuoteStatus(q.status, q.quoted_at);
      counts[st] += 1;
    }
    return counts;
  }, [baseFilteredQuotes]);

  const filteredQuotes = useMemo(() => {
    if (statusFilter === 'ALL') return baseFilteredQuotes;
    return baseFilteredQuotes.filter(
      (q) =>
        normalizeStCustomerQuoteStatus(q.status, q.quoted_at) === statusFilter
    );
  }, [baseFilteredQuotes, statusFilter]);

  const hasCustomFilters =
    Boolean(searchQuery.trim()) ||
    yearFilter !== currentYearNum ||
    monthFilter !== currentMonthNum ||
    weekFilter !== '0' ||
    customerFilter !== 'ALL' ||
    sourceDeptFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchQuery('');
    setYearFilter(currentYearNum);
    setMonthFilter(currentMonthNum);
    setWeekFilter('0');
    setCustomerFilter('ALL');
    setSourceDeptFilter('ALL');
    setStatusFilter('ALL');
  };

  useEffect(() => {
    setPage(1);
  }, [
    searchQuery,
    yearFilter,
    monthFilter,
    weekFilter,
    customerFilter,
    sourceDeptFilter,
    statusFilter,
  ]);

  const { slice: paginatedQuotes, meta: paginationMeta } = useMemo(
    () => paginateItems(filteredQuotes, page, pageSize),
    [filteredQuotes, page, pageSize]
  );

  // Footer Summary Counts across filtered dataset
  const footerSummary = useMemo(() => {
    let quoted = 0;
    let pending = 0;
    for (const q of filteredQuotes) {
      const st = normalizeStCustomerQuoteStatus(q.status, q.quoted_at);
      if (st === 'Đã báo giá') quoted += 1;
      else pending += 1;
    }
    return {
      total: filteredQuotes.length,
      quoted,
      pending,
    };
  }, [filteredQuotes]);

  // =========================================================================
  // ATTACHMENT UPLOAD TO CLOUDFLARE R2 (PER PRODUCT LINE)
  // =========================================================================
  const handleUploadR2File = async (
    file: File | undefined | null,
    mode: 'create' | 'edit',
    localKey: string
  ) => {
    if (!file) return;
    if (mode === 'create') {
      setUploadingCreateLineKey(localKey);
      setCreateErrorMsg('');
    } else {
      setUploadingEditLineKey(localKey);
      setEditErrorMsg('');
    }
    try {
      const result = await uploadAttachmentToCloudflareR2(file, {
        folder: 'st-customer-quotes',
      });
      if (mode === 'create') {
        updateCreateLine(localKey, { attachment_url: result.url });
      } else {
        updateEditBatchLine(localKey, { attachment_url: result.url });
      }
      onShowToast?.(
        result.isPdf
          ? `Đã tải tệp PDF lên Cloudflare R2 (${formatNumberVN(
              result.originalSizeKB
            )} KB).`
          : `Đã nén & tải ảnh lên Cloudflare R2 (${formatNumberVN(
              result.compressedSizeKB
            )} KB).`
      );
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      if (mode === 'create') setCreateErrorMsg(msg);
      else setEditErrorMsg(msg);
      onShowToast?.(msg);
    } finally {
      if (mode === 'create') {
        setUploadingCreateLineKey((prev) => (prev === localKey ? null : prev));
      } else {
        setUploadingEditLineKey((prev) => (prev === localKey ? null : prev));
      }
      const inputEl = lineFileInputRefs.current[`${mode}:${localKey}`];
      if (inputEl) inputEl.value = '';
    }
  };

  // =========================================================================
  // CREATE MODAL HANDLERS
  // =========================================================================
  useEffect(() => {
    if (!isCreateModalOpen) {
      createWasOpenRef.current = false;
      return;
    }
    if (createWasOpenRef.current) return;
    createWasOpenRef.current = true;
    const today = getLocalIsoDateToday();
    setCreateCustomerName('');
    setCreateSourceDepartment('');
    setCreateAssigneeName('');
    setCreateReceivedAt(today);
    setCreateDueDate('');
    setCreateQuoteCode(generateNextQuoteCode(customerQuotes, today));
    setUploadingCreateLineKey(null);
    setEditingLinkKey(null);
    setCreateCommonNotes('');
    setCreateLines([createEmptyQuoteLine()]);
    setCreateErrorMsg('');
  }, [isCreateModalOpen, customerQuotes]);

  const handleCreateReceivedAtChange = (nextDate: string) => {
    setCreateReceivedAt(nextDate);
    setCreateQuoteCode(generateNextQuoteCode(customerQuotes, nextDate));
  };

  const updateCreateLine = (
    localKey: string,
    patch: Partial<DraftQuoteLine>
  ) => {
    setCreateLines((prev) =>
      prev.map((item) =>
        item.localKey === localKey ? { ...item, ...patch } : item
      )
    );
  };

  const handleDuplicateCreateLine = (source: DraftQuoteLine) => {
    const clone: DraftQuoteLine = {
      ...source,
      localKey: `qline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };
    setCreateLines((prev) => {
      const idx = prev.findIndex((i) => i.localKey === source.localKey);
      if (idx < 0) return [...prev, clone];
      return [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
    });
  };

  const handleRemoveCreateLine = (localKey: string) => {
    setCreateLines((prev) =>
      prev.length <= 1 ? prev : prev.filter((i) => i.localKey !== localKey)
    );
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCustomer = createCustomerName.trim() || null;
    if (createLines.length === 0) {
      setCreateErrorMsg('Vui lòng thêm ít nhất 1 dòng mã hàng khách hỏi giá.');
      return;
    }
    const missingIdx = createLines.findIndex(
      (line) => !line.product_query.trim()
    );
    if (missingIdx !== -1) {
      setCreateErrorMsg(
        `Dòng #${missingIdx + 1}: Vui lòng nhập Mã hàng / Tên hàng khách hỏi.`
      );
      return;
    }

    const resolvedAttachments: Array<string | null> = [];
    for (let i = 0; i < createLines.length; i += 1) {
      const rawAtt = createLines[i].attachment_url.trim();
      if (!rawAtt) {
        resolvedAttachments.push(null);
        continue;
      }
      const safeAtt = sanitizePublicImageUrl(rawAtt);
      if (!safeAtt) {
        setCreateErrorMsg(
          `Dòng #${i + 1}: Đường dẫn File thông số / Bản vẽ không hợp lệ (chỉ chấp nhận liên kết https:// hoặc http://).`
        );
        return;
      }
      resolvedAttachments.push(safeAtt);
    }

    const effectiveReceivedAt = createReceivedAt || getLocalIsoDateToday();
    const effectiveCode =
      createQuoteCode.trim() ||
      generateNextQuoteCode(customerQuotes, effectiveReceivedAt);
    const commonNoteClean = createCommonNotes.trim();

    const payloads: StCustomerQuoteWriteInput[] = createLines.map(
      (line, index) => ({
        quote_code: effectiveCode,
        customer_short_name: cleanCustomer,
        source_department: createSourceDepartment.trim() || null,
        assignee_name: createAssigneeName.trim() || null,
        attachment_url: resolvedAttachments[index],
        product_query: line.product_query.trim(),
        spec_info: line.spec_info.trim() || null,
        received_at: effectiveReceivedAt,
        due_date: createDueDate.trim() || null,
        quoted_at: null,
        status: 'Chờ báo giá',
        notes: commonNoteClean || null,
      })
    );

    setIsSubmittingCreate(true);
    setCreateErrorMsg('');
    try {
      const createdList = await batchCreateStCustomerQuotes(payloads);
      onQuotesCreated?.(createdList);
      onShowToast?.(
        `Đã lưu đợt báo giá ${effectiveCode} (${formatNumberVN(
          createdList.length
        )} mã hàng).`
      );
      setIsCreateModalOpen(false);
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setCreateErrorMsg(msg);
      onShowToast?.(msg);
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const quotesByCodeMap = useMemo(() => {
    const map = new Map<string, StCustomerQuote[]>();
    for (const q of customerQuotes) {
      const code = (q.quote_code || '').trim().toUpperCase();
      if (!code) continue;
      const list = map.get(code);
      if (list) list.push(q);
      else map.set(code, [q]);
    }
    return map;
  }, [customerQuotes]);

  // =========================================================================
  // EDIT BATCH MODAL HANDLERS ("Cập nhật đợt báo giá: [Mã đợt]")
  // =========================================================================
  const openEditBatchModal = (quote: StCustomerQuote) => {
    const normalizedCode = (quote.quote_code || '').trim().toUpperCase();
    const batchRows = normalizedCode
      ? quotesByCodeMap.get(normalizedCode) || getQuotesInBatch(customerQuotes, quote)
      : getQuotesInBatch(customerQuotes, quote);
    const firstNonEmpty = <T extends string | null | undefined>(
      getter: (item: StCustomerQuote) => T
    ): string => {
      for (const item of batchRows) {
        const val = getter(item);
        if (val && val.trim()) return val.trim();
      }
      return '';
    };

    const effectiveReceived =
      toIsoDateOnly(firstNonEmpty((i) => i.received_at)) ||
      toIsoDateOnly(quote.received_at) ||
      toIsoDateOnly(quote.created_at) ||
      getLocalIsoDateToday();

    setEditBatchTriggerQuote(quote);
    setEditBatchQuoteCode(
      quote.quote_code?.trim() ||
        generateNextQuoteCode(customerQuotes, effectiveReceived)
    );
    setEditBatchCustomerName(
      firstNonEmpty((i) => i.customer_short_name) ||
        quote.customer_short_name ||
        ''
    );
    setEditBatchSourceDept(firstNonEmpty((i) => i.source_department));
    setEditBatchAssigneeName(firstNonEmpty((i) => i.assignee_name));
    setEditBatchReceivedAt(effectiveReceived);
    setEditBatchDueDate(toIsoDateOnly(firstNonEmpty((i) => i.due_date)) || '');
    setUploadingEditLineKey(null);
    setEditingLinkKey(null);
    setEditBatchLines(
      batchRows.map((item) => {
        const normalizedStatus = normalizeStCustomerQuoteStatus(
          item.status,
          item.quoted_at
        );
        return {
          localKey: `existing-${item.id}`,
          existingId: item.id,
          product_query: item.product_query || '',
          spec_info: item.spec_info || '',
          attachment_url: item.attachment_url || '',
          quoted_at:
            normalizedStatus === 'Chờ báo giá'
              ? ''
              : toIsoDateOnly(item.quoted_at) || '',
          status: normalizedStatus,
          notes: item.notes || '',
        };
      })
    );
    setEditErrorMsg('');
  };

  const updateEditBatchLine = (
    localKey: string,
    patch: Partial<BatchEditQuoteLine>
  ) => {
    setEditBatchLines((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const next: BatchEditQuoteLine = { ...item, ...patch };
        if (patch.status !== undefined) {
          if (patch.status === 'Đã báo giá' && !next.quoted_at) {
            next.quoted_at = getLocalIsoDateToday();
          } else if (patch.status === 'Chờ báo giá') {
            next.quoted_at = '';
          }
        } else if (
          patch.quoted_at !== undefined &&
          patch.quoted_at &&
          item.status === 'Chờ báo giá'
        ) {
          next.status = 'Đã báo giá';
        }
        return next;
      })
    );
  };

  const handleDuplicateEditBatchLine = (source: BatchEditQuoteLine) => {
    const clone: BatchEditQuoteLine = {
      localKey: `ebline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      existingId: undefined, // Nhân bản thành dòng mới chưa lưu để insert chung đợt
      product_query: source.product_query,
      spec_info: source.spec_info,
      attachment_url: source.attachment_url,
      quoted_at: '',
      status: 'Chờ báo giá',
      notes: source.notes,
    };
    setEditBatchLines((prev) => {
      const idx = prev.findIndex((i) => i.localKey === source.localKey);
      if (idx < 0) return [...prev, clone];
      return [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
    });
  };

  const handleRemoveNewEditBatchLine = (localKey: string) => {
    setEditBatchLines((prev) =>
      prev.length <= 1
        ? prev
        : prev.filter((item) => item.localKey !== localKey || Boolean(item.existingId))
    );
  };

  const handleEditBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBatchTriggerQuote) return;
    const cleanCustomer = editBatchCustomerName.trim() || null;
    const missingIdx = editBatchLines.findIndex(
      (line) => !line.product_query.trim()
    );
    if (missingIdx !== -1) {
      setEditErrorMsg(
        `Dòng #${missingIdx + 1}: Vui lòng nhập Mã hàng / Tên hàng khách hỏi.`
      );
      return;
    }

    const resolvedAttachmentMap = new Map<string, string | null>();
    for (let i = 0; i < editBatchLines.length; i += 1) {
      const line = editBatchLines[i];
      const rawAtt = line.attachment_url.trim();
      if (!rawAtt) {
        resolvedAttachmentMap.set(line.localKey, null);
        continue;
      }
      const safeAtt = sanitizePublicImageUrl(rawAtt);
      if (!safeAtt) {
        setEditErrorMsg(
          `Dòng #${i + 1}: Đường dẫn File thông số / Bản vẽ không hợp lệ (chỉ chấp nhận liên kết https:// hoặc http://).`
        );
        return;
      }
      resolvedAttachmentMap.set(line.localKey, safeAtt);
    }

    const effectiveReceivedAt = editBatchReceivedAt || getLocalIsoDateToday();
    const effectiveCode =
      editBatchQuoteCode.trim() ||
      (editBatchLines.length > 1
        ? generateNextQuoteCode(customerQuotes, effectiveReceivedAt)
        : null);

    const buildLineInput = (
      line: BatchEditQuoteLine
    ): StCustomerQuoteWriteInput => ({
      quote_code: effectiveCode,
      customer_short_name: cleanCustomer,
      source_department: editBatchSourceDept.trim() || null,
      assignee_name: editBatchAssigneeName.trim() || null,
      attachment_url: resolvedAttachmentMap.get(line.localKey) ?? null,
      product_query: line.product_query.trim(),
      spec_info: line.spec_info.trim() || null,
      received_at: effectiveReceivedAt,
      due_date: editBatchDueDate.trim() || null,
      quoted_at:
        line.status === 'Chờ báo giá'
          ? null
          : line.quoted_at.trim() || getLocalIsoDateToday(),
      status: line.status,
      notes: line.notes.trim() || null,
    });

    const updates = editBatchLines
      .filter((line): line is BatchEditQuoteLine & { existingId: string } =>
        Boolean(line.existingId)
      )
      .map((line) => ({
        id: line.existingId,
        input: buildLineInput(line),
      }));

    const creates = editBatchLines
      .filter((line) => !line.existingId)
      .map(buildLineInput);

    setIsSubmittingEdit(true);
    setEditErrorMsg('');
    try {
      const result = await saveStCustomerQuoteBatch({ updates, creates });
      if (onBatchSaved) {
        onBatchSaved(result);
      } else {
        result.updated.forEach((u) => onQuoteUpdated?.(u));
        if (result.created.length > 0) {
          onQuotesCreated?.(result.created);
        }
      }
      const msgParts: string[] = [];
      if (result.updated.length > 0) {
        msgParts.push(`cập nhật ${formatNumberVN(result.updated.length)} dòng`);
      }
      if (result.created.length > 0) {
        msgParts.push(`thêm mới ${formatNumberVN(result.created.length)} dòng`);
      }
      onShowToast?.(
        `Đã lưu đợt báo giá ${effectiveCode || ''} (${msgParts.join(', ')}).`
      );
      setEditBatchTriggerQuote(null);
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setEditErrorMsg(msg);
      onShowToast?.(msg);
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // =========================================================================
  // QUICK STATUS / QUOTE DATE MODAL HANDLERS (Mở khi bấm Badge TRẠNG THÁI)
  // =========================================================================
  const openQuickStatusModal = (quote: StCustomerQuote) => {
    const currentStatus = normalizeStCustomerQuoteStatus(
      quote.status,
      quote.quoted_at
    );
    setQuickStatusQuote(quote);
    setQuickStatusVal(currentStatus);
    setQuickQuotedAt(
      currentStatus === 'Đã báo giá'
        ? toIsoDateOnly(quote.quoted_at) || getLocalIsoDateToday()
        : ''
    );
    setQuickStatusNotes(quote.notes || '');
  };

  const handleQuickStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickStatusQuote) return;
    setIsSubmittingQuickStatus(true);
    try {
      const updated = await updateStCustomerQuote(quickStatusQuote.id, {
        quote_code: quickStatusQuote.quote_code,
        customer_short_name: quickStatusQuote.customer_short_name || null,
        source_department: quickStatusQuote.source_department || null,
        assignee_name: quickStatusQuote.assignee_name || null,
        attachment_url: quickStatusQuote.attachment_url || null,
        product_query:
          quickStatusQuote.product_query ||
          quickStatusQuote.quote_code ||
          'Chưa ghi rõ mã hàng',
        spec_info: quickStatusQuote.spec_info || null,
        received_at:
          toIsoDateOnly(quickStatusQuote.received_at) ||
          toIsoDateOnly(quickStatusQuote.created_at) ||
          getLocalIsoDateToday(),
        due_date: toIsoDateOnly(quickStatusQuote.due_date) || null,
        quoted_at:
          quickStatusVal === 'Chờ báo giá'
            ? null
            : quickQuotedAt.trim() || getLocalIsoDateToday(),
        status: quickStatusVal,
        notes: quickStatusNotes.trim() || null,
      });
      onQuoteUpdated?.(updated);
      onShowToast?.(
        `Đã cập nhật trạng thái "${quickStatusVal}" cho ${
          updated.product_query || updated.quote_code || 'hồ sơ'
        }.`
      );
      setQuickStatusQuote(null);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsSubmittingQuickStatus(false);
    }
  };

  // =========================================================================
  // INLINE ASSIGNEE QUICK-ASSIGN HANDLER (Nhóm ST)
  // =========================================================================
  const handleToggleAssigneePopover = (
    e: React.MouseEvent<HTMLButtonElement>,
    quote: StCustomerQuote
  ) => {
    if (savingAssigneeQuoteId === quote.id) return;
    if (assigneePopoverState?.quote.id === quote.id) {
      setAssigneePopoverState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const popoverWidth = 248;
    const estimatedHeight = Math.min(
      280,
      62 + (assigneeOptions.length + 1) * 34
    );
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - popoverWidth - 8)
    );
    const hasSpaceBelow = window.innerHeight - rect.bottom >= estimatedHeight + 8;
    const top = hasSpaceBelow
      ? rect.bottom + 4
      : Math.max(8, rect.top - estimatedHeight - 4);
    setAssigneePopoverState({ quote, top, left });
  };

  const handleQuickAssigneeSelect = async (nextAssignee: string | null) => {
    const targetQuote = assigneePopoverState?.quote;
    if (!targetQuote) return;
    const currentClean = (targetQuote.assignee_name || '').trim();
    const nextClean = (nextAssignee || '').trim();
    setAssigneePopoverState(null);
    if (currentClean === nextClean) return;

    const normalizedStatus = normalizeStCustomerQuoteStatus(
      targetQuote.status,
      targetQuote.quoted_at
    );
    setSavingAssigneeQuoteId(targetQuote.id);
    try {
      const updated = await updateStCustomerQuote(targetQuote.id, {
        quote_code: targetQuote.quote_code,
        customer_short_name: targetQuote.customer_short_name || null,
        source_department: targetQuote.source_department || null,
        assignee_name: nextClean || null,
        attachment_url: targetQuote.attachment_url || null,
        product_query:
          targetQuote.product_query ||
          targetQuote.quote_code ||
          'Chưa ghi rõ mã hàng',
        spec_info: targetQuote.spec_info || null,
        received_at:
          toIsoDateOnly(targetQuote.received_at) ||
          toIsoDateOnly(targetQuote.created_at) ||
          getLocalIsoDateToday(),
        due_date: toIsoDateOnly(targetQuote.due_date) || null,
        quoted_at:
          normalizedStatus === 'Chờ báo giá'
            ? null
            : toIsoDateOnly(targetQuote.quoted_at) || getLocalIsoDateToday(),
        status: normalizedStatus,
        notes: targetQuote.notes || null,
      });
      onQuoteUpdated?.(updated);
      onShowToast?.(
        nextClean
          ? `Đã phân công "${nextClean}" phụ trách ${
              updated.product_query || updated.quote_code || 'báo giá'
            }.`
          : `Đã bỏ phân công người phụ trách cho ${
              updated.product_query || updated.quote_code || 'báo giá'
            }.`
      );
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setSavingAssigneeQuoteId((prev) =>
        prev === targetQuote.id ? null : prev
      );
    }
  };

  // =========================================================================
  // DELETE CONFIRM HANDLER (XÓA DÒNG HOẶC TOÀN BỘ ĐỢT TRONG MODAL SỬA)
  // =========================================================================
  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    setIsDeleting(true);
    try {
      if (deleteConfirmTarget.mode === 'single_existing') {
        await deleteStCustomerQuote(deleteConfirmTarget.quoteId);
        if (onQuotesDeleted) {
          onQuotesDeleted([deleteConfirmTarget.quoteId]);
        } else {
          onQuoteDeleted?.(deleteConfirmTarget.quoteId);
        }
        const remainingLines = editBatchLines.filter(
          (l) =>
            l.localKey !== deleteConfirmTarget.localKey &&
            l.existingId !== deleteConfirmTarget.quoteId
        );
        setEditBatchLines(remainingLines);
        if (remainingLines.length === 0) {
          setEditBatchTriggerQuote(null);
        } else if (
          editBatchTriggerQuote?.id === deleteConfirmTarget.quoteId
        ) {
          const nextExistingId = remainingLines.find(
            (l) => l.existingId
          )?.existingId;
          if (nextExistingId) {
            const nextTrigger = customerQuotes.find(
              (q) => q.id === nextExistingId
            );
            if (nextTrigger) setEditBatchTriggerQuote(nextTrigger);
          }
        }
        onShowToast?.(
          `Đã xóa dòng báo giá "${deleteConfirmTarget.label}".`
        );
      } else {
        if (deleteConfirmTarget.quoteIds.length > 0) {
          await deleteStCustomerQuotes(deleteConfirmTarget.quoteIds);
          if (onQuotesDeleted) {
            onQuotesDeleted(deleteConfirmTarget.quoteIds);
          } else {
            deleteConfirmTarget.quoteIds.forEach((id) => onQuoteDeleted?.(id));
          }
        }
        onShowToast?.(
          `Đã xóa toàn bộ đợt báo giá "${deleteConfirmTarget.quoteCode}" (${formatNumberVN(
            deleteConfirmTarget.totalLines
          )} dòng).`
        );
        setEditBatchTriggerQuote(null);
      }
      setDeleteConfirmTarget(null);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsDeleting(false);
    }
  };

  // =========================================================================
  // ATTACHMENT PREVIEW HANDLER
  // =========================================================================
  const openAttachmentPreview = (
    url: string | null | undefined,
    title: string,
    subtitle?: string
  ) => {
    const safe = sanitizePublicImageUrl(url);
    if (!safe) {
      onShowToast?.('Đường dẫn tài liệu đính kèm không hợp lệ.');
      return;
    }
    setPreviewTarget({ url: safe, title, subtitle });
  };

  // =========================================================================
  // EXCEL EXPORT HANDLER
  // =========================================================================
  const handleExportExcel = async () => {
    if (filteredQuotes.length === 0) {
      onShowToast?.('Không có dữ liệu báo giá để xuất Excel.');
      return;
    }
    setIsExporting(true);
    try {
      const filterDescParts: string[] = [];
      if (yearFilter !== 0) {
        filterDescParts.push(`Năm: ${yearFilter}`);
      }
      if (monthFilter !== 0) {
        filterDescParts.push(`Tháng: ${monthFilter}`);
      }
      if (selectedWeekOption) {
        filterDescParts.push(`Tuần: ${selectedWeekOption.label}`);
      }
      if (customerFilter !== 'ALL') {
        filterDescParts.push(`Khách hàng: ${customerFilter}`);
      }
      if (sourceDeptFilter !== 'ALL') {
        filterDescParts.push(`Nguồn / BP: ${sourceDeptFilter}`);
      }
      if (statusFilter !== 'ALL') {
        filterDescParts.push(`Trạng thái: ${statusFilter}`);
      }
      if (searchQuery.trim()) {
        filterDescParts.push(`Từ khóa: "${searchQuery.trim()}"`);
      }
      const subtitle =
        filterDescParts.length > 0
          ? `Bộ lọc: ${filterDescParts.join(' · ')} · Tổng: ${formatNumberVN(
              filteredQuotes.length
            )} dòng`
          : undefined;
      const filename = await exportCustomerQuotesExcel(filteredQuotes, subtitle);
      onShowToast?.(`Đã xuất file Excel "${filename}".`);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsExporting(false);
    }
  };

  const renderLineAttachmentCell = (params: {
    mode: 'create' | 'edit';
    lineKey: string;
    lineIndex: number;
    urlValue: string;
    onUrlChange: (next: string) => void;
    isThisLineUploading: boolean;
    isAnyUploading: boolean;
    previewTitle: string;
    previewSubtitle?: string;
  }) => {
    const safePreviewUrl = sanitizePublicImageUrl(params.urlValue);
    const hasRawValue = Boolean(params.urlValue.trim());
    const refKey = `${params.mode}:${params.lineKey}`;
    const isEditingLink = editingLinkKey === refKey;

    if (isEditingLink) {
      return (
        <div className="w-56 shrink-0 flex items-center gap-1.5">
          <input
            type="url"
            autoFocus
            value={params.urlValue}
            onChange={(e) => params.onUrlChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault();
                setEditingLinkKey(null);
              }
            }}
            placeholder="Dán link https://..."
            aria-label={`Dán link tài liệu dòng ${params.lineIndex + 1}`}
            data-testid={`st-quotes-${params.mode}-line-attachment-url-${params.lineIndex}`}
            className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[#14539E] bg-white text-[11px] font-mono text-slate-800 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setEditingLinkKey(null)}
            title="Xác nhận link"
            aria-label={`Xác nhận link dòng ${params.lineIndex + 1}`}
            className="w-8 h-8 shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 inline-flex items-center justify-center cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    if (safePreviewUrl) {
      const isImage = isImageUrlLikely(safePreviewUrl);
      const shortFileName = (() => {
        try {
          const pathname = new URL(safePreviewUrl).pathname;
          const last = pathname.split('/').filter(Boolean).pop();
          return last ? decodeURIComponent(last) : safePreviewUrl;
        } catch {
          return safePreviewUrl;
        }
      })();

      return (
        <div className="w-56 shrink-0 flex items-center gap-1.5">
          <span
            title={shortFileName}
            className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1 truncate"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isImage ? 'Đã đính kèm Ảnh' : 'Đã đính kèm PDF'}
            </span>
          </span>
          <button
            type="button"
            data-testid={`st-quotes-${params.mode}-line-preview-r2-btn-${params.lineIndex}`}
            onClick={() =>
              openAttachmentPreview(
                safePreviewUrl,
                params.previewTitle,
                params.previewSubtitle
              )
            }
            title="Xem trước tài liệu"
            aria-label={`Xem trước tài liệu dòng ${params.lineIndex + 1}`}
            className="w-8 h-8 shrink-0 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 inline-flex items-center justify-center cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => params.onUrlChange('')}
            title="Gỡ file đính kèm"
            aria-label={`Xóa file dòng ${params.lineIndex + 1}`}
            data-testid={`st-quotes-${params.mode}-line-clear-r2-btn-${params.lineIndex}`}
            className="w-8 h-8 shrink-0 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    if (hasRawValue) {
      return (
        <div className="w-56 shrink-0 flex items-center gap-1.5">
          <span
            title={params.urlValue}
            className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-[11px] font-semibold inline-flex items-center truncate"
          >
            <span className="truncate">Link chưa hợp lệ</span>
          </span>
          <button
            type="button"
            onClick={() => setEditingLinkKey(refKey)}
            title="Sửa link tài liệu"
            aria-label={`Sửa link tài liệu dòng ${params.lineIndex + 1}`}
            className="w-8 h-8 shrink-0 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 hover:text-[#14539E] inline-flex items-center justify-center cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => params.onUrlChange('')}
            title="Gỡ link"
            aria-label={`Xóa file dòng ${params.lineIndex + 1}`}
            data-testid={`st-quotes-${params.mode}-line-clear-r2-btn-${params.lineIndex}`}
            className="w-8 h-8 shrink-0 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    return (
      <div className="w-56 shrink-0 flex items-center gap-1.5">
        <input
          ref={(el) => {
            lineFileInputRefs.current[refKey] = el;
          }}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) =>
            void handleUploadR2File(
              e.target.files?.[0],
              params.mode,
              params.lineKey
            )
          }
        />
        <button
          type="button"
          disabled={params.isAnyUploading}
          data-testid={`st-quotes-${params.mode}-line-upload-r2-btn-${params.lineIndex}`}
          onClick={() => lineFileInputRefs.current[refKey]?.click()}
          title="Tải file PDF hoặc Ảnh (≤ 15MB) lên Cloudflare R2"
          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[#14539E]/35 bg-blue-50/70 hover:bg-blue-100/80 text-[#14539E] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          {params.isThisLineUploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Upload className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">
            {params.isThisLineUploading ? 'Đang tải R2...' : 'Tải PDF / Ảnh'}
          </span>
        </button>
        <button
          type="button"
          disabled={params.isAnyUploading}
          onClick={() => setEditingLinkKey(refKey)}
          title="Dán link tài liệu (PDF / Ảnh)"
          aria-label={`Dán link tài liệu dòng ${params.lineIndex + 1}`}
          data-testid={`st-quotes-${params.mode}-line-paste-link-btn-${params.lineIndex}`}
          className="w-8 h-8 shrink-0 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 hover:border-[#14539E]/50 text-slate-600 hover:text-[#14539E] inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
        >
          <Link2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden font-sans">
      <DataTableCardShell
        dataTestId="st-customer-quotes-card"
        toolbarTestId="st-customer-quotes-toolbar"
        bodyTestId="st-customer-quotes-table-wrapper"
        toolbarClassName="!flex-nowrap !gap-1.5 !px-2.5 !py-2"
        leftControlsClassName="flex items-center gap-1 flex-nowrap min-w-0 flex-1 overflow-x-auto"
        rightActionsClassName="ml-auto shrink-0 flex items-center gap-1.5 flex-nowrap"
        leftControls={
          <>
            <div className="relative flex-1 min-w-[128px] max-w-[176px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã đợt, tên hàng..."
                aria-label="Tìm kiếm báo giá khách hàng"
                data-testid="st-quotes-search-input"
                className="w-full h-8 pl-7 pr-6 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(Number(e.target.value))}
              aria-label="Lọc báo giá theo Năm"
              data-testid="st-quotes-year-filter"
              className="h-8 w-auto pl-1.5 pr-0.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value={0}>Tất cả Năm</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Năm {yr}
                </option>
              ))}
            </select>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(Number(e.target.value))}
              aria-label="Lọc báo giá theo Tháng"
              data-testid="st-quotes-month-filter"
              className="h-8 w-auto pl-1.5 pr-0.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value={0}>Tất cả Tháng</option>
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={m}>
                  Tháng {m}
                </option>
              ))}
            </select>

            <select
              value={weekFilter}
              disabled={yearFilter === 0 || weekOptions.length === 0}
              onChange={(e) => setWeekFilter(e.target.value)}
              aria-label="Lọc báo giá theo Tuần (Thứ 7 – Thứ 6)"
              title="Lọc theo Tuần (chu kỳ Thứ 7 – Thứ 6)"
              data-testid="st-quotes-week-filter"
              className="h-8 w-auto max-w-[84px] pl-1.5 pr-0.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed shrink-0"
            >
              <option value="0">Tuần</option>
              {weekOptions.map((wk) => (
                <option key={wk.key} value={wk.key}>
                  {wk.label}
                </option>
              ))}
            </select>

            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              aria-label="Lọc báo giá theo Khách hàng"
              data-testid="st-quotes-customer-filter"
              className="h-8 w-auto max-w-[108px] pl-1.5 pr-0.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Khách hàng</option>
              {customerNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={sourceDeptFilter}
              onChange={(e) => setSourceDeptFilter(e.target.value)}
              aria-label="Lọc báo giá theo Nguồn / Bộ phận gửi"
              data-testid="st-quotes-source-dept-filter"
              className="h-8 w-auto max-w-[102px] pl-1.5 pr-0.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Nguồn / BP</option>
              {sourceDepartmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <div className="h-8 inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
              <button
                type="button"
                data-testid="st-quotes-filter-all"
                onClick={() => setStatusFilter('ALL')}
                className={`h-full px-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'ALL'
                    ? 'bg-[#14539E] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả ({formatNumberVN(baseFilteredQuotes.length)})
              </button>
              <button
                type="button"
                data-testid="st-quotes-filter-pending"
                onClick={() => setStatusFilter('Chờ báo giá')}
                className={`h-full px-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'Chờ báo giá'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chờ BG ({formatNumberVN(statusCounts['Chờ báo giá'])})
              </button>
              <button
                type="button"
                data-testid="st-quotes-filter-quoted"
                onClick={() => setStatusFilter('Đã báo giá')}
                className={`h-full px-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'Đã báo giá'
                    ? 'bg-[#14539E] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đã BG ({formatNumberVN(statusCounts['Đã báo giá'])})
              </button>
            </div>

            {hasCustomFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                data-testid="st-quotes-reset-filters-btn"
                title="Xóa lọc"
                aria-label="Xóa lọc"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 transition-colors shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </>
        }
        rightActions={
          <>
            {onRefresh && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void onRefresh()}
                title="Làm mới dữ liệu báo giá khách hàng"
                aria-label="Làm mới dữ liệu báo giá khách hàng"
                data-testid="st-quotes-refresh-btn"
                className={ICON_ACTION_BTN_CLASS}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                />
              </button>
            )}

            <button
              type="button"
              disabled={isExporting || filteredQuotes.length === 0}
              onClick={() => void handleExportExcel()}
              title="Xuất danh sách đang lọc ra file Excel (.xlsx)"
              aria-label="Xuất Excel báo giá khách hàng"
              data-testid="st-quotes-export-btn"
              className={ICON_ACTION_BTN_CLASS}
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              data-testid="st-quotes-add-btn"
              className={PRIMARY_ADD_BTN_CLASS}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm báo giá</span>
            </button>
          </>
        }
        footerProps={{
          dataTestId: 'st-customer-quotes-footer',
          totalItems: filteredQuotes.length,
          currentPage: paginationMeta.currentPage,
          pageSize,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
          itemLabel: 'hồ sơ',
          summaryItems: (
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] tabular-nums">
              <span className="font-mono text-slate-700">
                Tổng hồ sơ: <strong>{formatNumberVN(footerSummary.total)}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-[#14539E]">
                Đã báo giá:{' '}
                <strong>{formatNumberVN(footerSummary.quoted)}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-amber-700">
                Chờ báo giá:{' '}
                <strong>{formatNumberVN(footerSummary.pending)}</strong>
              </span>
            </div>
          ),
        }}
      >
        {isLoading && customerQuotes.length === 0 ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
            <span>Đang tải dữ liệu báo giá khách hàng...</span>
          </div>
        ) : paginatedQuotes.length === 0 ? (
          <div className="h-full min-h-[260px] flex items-center justify-center p-8">
            <div className="max-w-md text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-[#14539E] flex items-center justify-center mx-auto">
                <MailPlus className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">
                Báo giá khách hàng
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {customerQuotes.length === 0
                  ? 'Chưa có hồ sơ báo giá khách hàng nào. Nhấn "+ Thêm báo giá" để nhập nhanh 1 email gồm nhiều mã hàng khách hỏi giá.'
                  : 'Không có hồ sơ báo giá nào khớp với bộ lọc hiện tại.'}
              </p>
              {customerQuotes.length === 0 && (
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(true)}
                  className={PRIMARY_ADD_BTN_CLASS}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm báo giá đầu tiên</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <table
            data-testid="st-customer-quotes-table"
            className="w-full table-fixed border-collapse text-left compact-matrix-table"
          >
            <colgroup>
              <col className="w-[3.5%]" />
              <col className="w-[10.5%]" />
              <col className="w-[7.5%]" />
              <col className="w-[8%]" />
              <col className="w-[7%]" />
              <col className="w-[14.5%]" />
              <col className="w-[12.5%]" />
              <col className="w-[8%]" />
              <col className="w-[7.5%]" />
              <col className="w-[7.5%]" />
              <col className="w-[13.5%]" />
            </colgroup>
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight leading-tight shadow-[0_1px_0_0_rgba(203,213,225,1)]">
              <tr>
                <th className="px-1.5 py-2 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  STT
                </th>
                <th className="px-1.5 py-2 border-r border-b border-slate-200">
                  MÃ ĐỢT / EMAIL
                </th>
                <th className="px-1.5 py-2 text-center border-r border-b border-slate-200">
                  NGÀY NHẬN
                </th>
                <th className="px-1.5 py-2 border-r border-b border-slate-200">
                  NGUỒN / BỘ PHẬN
                </th>
                <th className="px-1.5 py-2 border-r border-b border-slate-200">
                  KHÁCH HÀNG
                </th>
                <th className="px-2 py-2 border-r border-b border-slate-200">
                  TÊN HÀNG
                </th>
                <th className="px-2 py-2 border-r border-b border-slate-200">
                  QUY CÁCH
                </th>
                <th className="px-1.5 py-2 border-r border-b border-slate-200">
                  NGƯỜI PHỤ TRÁCH
                </th>
                <th className="px-1.5 py-2 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  DEADLINE
                </th>
                <th className="px-1.5 py-2 text-center border-r border-b border-slate-200">
                  NGÀY GỬI BG
                </th>
                <th className="px-1.5 py-2 text-center border-b border-slate-200 whitespace-nowrap">
                  TRẠNG THÁI
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedQuotes.map((q, idx) => {
                const statusBadge = computeCustomerQuoteStatusBadge(q, todayIso);
                const compactStatusLabel = formatCompactQuoteStatusLabel(
                  statusBadge.label
                );
                const shortAssignee = formatShortAssigneeName(q.assignee_name);
                const receivedIso =
                  toIsoDateOnly(q.received_at) || toIsoDateOnly(q.created_at);
                const safeAttachmentUrl = sanitizePublicImageUrl(
                  q.attachment_url
                );
                const isAssigneeSaving = savingAssigneeQuoteId === q.id;
                const isPopoverOpenForRow =
                  assigneePopoverState?.quote.id === q.id;

                return (
                  <tr
                    key={q.id}
                    data-testid={`st-quote-row-${q.id}`}
                    className="hover:bg-[#F3F8FF] transition-colors"
                  >
                    {/* 1. STT */}
                    <td className="px-1.5 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {formatNumberVN(paginationMeta.startIndex + idx + 1)}
                    </td>

                    {/* 2. MÃ ĐỢT / EMAIL (bấm để mở modal cập nhật đợt báo giá) */}
                    <td className="px-1.5 py-2 border-r border-slate-100 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditBatchModal(q)}
                        title="Bấm để sửa đợt báo giá / thêm mã hàng / xóa báo giá"
                        aria-label={`Sửa đợt báo giá ${
                          q.quote_code || q.product_query || ''
                        }`}
                        data-testid={`st-quote-edit-${q.id}`}
                        className={
                          q.quote_code
                            ? 'inline-flex items-center px-1.5 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 hover:border-[#14539E]/40 text-[#14539E] font-mono text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors max-w-full'
                            : 'inline-flex items-center px-1.5 py-0.5 rounded-md text-slate-400 hover:text-[#14539E] hover:bg-slate-100 text-[11px] cursor-pointer transition-colors'
                        }
                      >
                        {q.quote_code || '—'}
                      </button>
                    </td>

                    {/* 3. NGÀY NHẬN */}
                    <td className="px-1.5 py-2 text-center font-mono text-[11px] text-slate-700 tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {formatStDateVN(receivedIso)}
                    </td>

                    {/* 4. NGUỒN / BỘ PHẬN */}
                    <td className="px-1.5 py-2 border-r border-slate-100">
                      {q.source_department ? (
                        <span
                          className="inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-medium break-words leading-snug max-w-full"
                          title={q.source_department}
                        >
                          {q.source_department}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* 5. KHÁCH HÀNG */}
                    <td className="px-1.5 py-2 text-slate-800 font-semibold border-r border-slate-100 break-words leading-snug">
                      {q.customer_short_name || (
                        <span className="text-slate-400 font-normal">—</span>
                      )}
                    </td>

                    {/* 6. TÊN HÀNG (+ icon file đính kèm) */}
                    <td className="px-2 py-2 border-r border-slate-100">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-900 break-words leading-snug min-w-0 flex-1">
                          {q.product_query || '—'}
                        </span>
                        {safeAttachmentUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              openAttachmentPreview(
                                safeAttachmentUrl,
                                q.product_query || q.quote_code || 'Tài liệu báo giá',
                                `${q.quote_code || ''}${
                                  q.customer_short_name
                                    ? ` · ${q.customer_short_name}`
                                    : ''
                                }`
                              )
                            }
                            title="Xem file thông số PDF / Bản vẽ"
                            aria-label={`Xem tài liệu ${q.product_query || ''}`}
                            data-testid={`st-quote-view-doc-${q.id}`}
                            className="mt-0.5 shrink-0 text-rose-600 hover:text-[#14539E] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {q.notes && (
                        <div className="text-[11px] text-slate-500 mt-0.5 break-words line-clamp-2 leading-snug">
                          {q.notes}
                        </div>
                      )}
                    </td>

                    {/* 7. QUY CÁCH */}
                    <td className="px-2 py-2 text-slate-600 border-r border-slate-100 break-words leading-snug">
                      {q.spec_info || (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* 8. NGƯỜI PHỤ TRÁCH (hiển thị Tên chính, giữ popover chọn nhanh đầy đủ) */}
                    <td className="px-1.5 py-2 border-r border-slate-100 whitespace-nowrap">
                      <button
                        type="button"
                        data-st-assignee-trigger={q.id}
                        data-testid={`st-quote-assignee-btn-${q.id}`}
                        disabled={isAssigneeSaving}
                        onClick={(e) => handleToggleAssigneePopover(e, q)}
                        title={
                          q.assignee_name
                            ? `${q.assignee_name} — Bấm để chọn / đổi nhanh nhân sự ST phụ trách`
                            : 'Bấm để chọn / đổi nhanh nhân sự ST phụ trách'
                        }
                        aria-label={`Phân công người phụ trách ${
                          q.product_query || q.quote_code || ''
                        }`}
                        className={`w-full px-1 py-1 rounded-md inline-flex items-center justify-between gap-1 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                          isPopoverOpenForRow
                            ? 'bg-blue-50 text-[#14539E] ring-1 ring-[#14539E]/30'
                            : 'hover:bg-slate-100/90 text-slate-700'
                        }`}
                      >
                        <span className="truncate font-medium">
                          {shortAssignee || (
                            <span className="text-slate-400 font-normal">—</span>
                          )}
                        </span>
                        {isAssigneeSaving ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#14539E] shrink-0" />
                        ) : (
                          <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                      </button>
                    </td>

                    {/* 9. DEADLINE */}
                    <td className="px-1.5 py-2 text-center font-mono text-[11px] text-slate-700 tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {q.due_date ? (
                        formatStDateVN(q.due_date)
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* 10. NGÀY GỬI BG */}
                    <td className="px-1.5 py-2 text-center font-mono text-[11px] text-slate-700 tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {q.quoted_at ? (
                        formatStDateVN(q.quoted_at)
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* 11. TRẠNG THÁI */}
                    <td className="px-1.5 py-2 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openQuickStatusModal(q)}
                        title={`${statusBadge.label} — Bấm để cập nhật trạng thái & ngày gửi báo giá`}
                        aria-label={`Bấm để cập nhật trạng thái ${
                          q.product_query || q.quote_code || ''
                        }: ${compactStatusLabel}`}
                        data-testid={`st-quote-status-btn-${q.id}`}
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-all hover:shadow-sm hover:-translate-y-px hover:brightness-95 active:translate-y-0 ${statusBadge.bgClass} ${statusBadge.textClass} ${statusBadge.borderClass}`}
                      >
                        {compactStatusLabel}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </DataTableCardShell>

      {/* Popover chọn nhanh Người phụ trách (Nhóm ST) trực tiếp trên bảng */}
      {assigneePopoverState && (
        <div
          ref={assigneePopoverRef}
          role="listbox"
          aria-label="Chọn nhân sự ST phụ trách"
          data-testid="st-quotes-assignee-popover"
          style={{
            top: `${assigneePopoverState.top}px`,
            left: `${assigneePopoverState.left}px`,
          }}
          className="fixed z-50 w-[248px] bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden text-xs"
        >
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#14539E] uppercase tracking-wider">
              Người phụ trách (ST)
            </span>
            <button
              type="button"
              onClick={() => setAssigneePopoverState(null)}
              aria-label="Đóng chọn người phụ trách"
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            <button
              type="button"
              data-testid="st-quotes-assignee-option-unassigned"
              onClick={() => void handleQuickAssigneeSelect(null)}
              className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                !(assigneePopoverState.quote.assignee_name || '').trim()
                  ? 'bg-blue-50/70 text-[#14539E] font-semibold'
                  : 'text-slate-500'
              }`}
            >
              <span>-- Chưa phân công --</span>
              {!(assigneePopoverState.quote.assignee_name || '').trim() && (
                <Check className="w-3.5 h-3.5 text-[#14539E] shrink-0" />
              )}
            </button>

            {assigneeOptions.length === 0 ? (
              <div className="px-3 py-2 text-[11px] text-slate-400">
                Chưa có nhân sự thuộc nhóm ST trong danh sách nhân viên.
              </div>
            ) : (
              assigneeOptions.map((opt) => {
                const isSelected =
                  (assigneePopoverState.quote.assignee_name || '')
                    .trim()
                    .toLowerCase() === opt.value.toLowerCase();
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`st-quotes-assignee-option-${opt.value}`}
                    onClick={() => void handleQuickAssigneeSelect(opt.value)}
                    className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-blue-50/60 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50 text-[#14539E] font-semibold'
                        : 'text-slate-700'
                    }`}
                  >
                    <span className="truncate" title={opt.label}>
                      {opt.label}
                    </span>
                    {isSelected && (
                      <Check className="w-3.5 h-3.5 text-[#14539E] shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Datalists dùng chung cho Create & Edit */}
      <datalist id="st-quotes-customer-datalist">
        {customerNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <datalist id="st-quotes-source-dept-datalist">
        {sourceDepartmentOptions.map((dept) => (
          <option key={dept} value={dept} />
        ))}
      </datalist>

      {/* =====================================================================
          MODAL 1: THÊM BÁO GIÁ MỚI (1 EMAIL — NHIỀU DÒNG MÃ HÀNG)
      ===================================================================== */}
      {isCreateModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thêm báo giá khách hàng mới"
          data-testid="st-quotes-create-modal"
          onMouseDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !isSubmittingCreate &&
              !isUploadingCreateFile
            ) {
              setIsCreateModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-[95vw] max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#14539E]/10 text-[#14539E] flex items-center justify-center shrink-0">
                  <MailPlus className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Thêm Báo giá khách hàng (1 Email — Nhiều mã hàng)
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    Nhập tự do thông tin hàng khách hỏi báo giá (độc lập hoàn toàn với Danh mục sản phẩm)
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingCreate || isUploadingCreateFile}
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {createErrorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createErrorMsg}</span>
                </div>
              )}

              {/* Khối 1: Thông tin chung của Email */}
              <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#14539E]">
                  1. Thông tin chung của Email / Đợt hỏi giá
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="quote-create-customer"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Khách hàng
                    </label>
                    <input
                      id="quote-create-customer"
                      type="text"
                      list="st-quotes-customer-datalist"
                      value={createCustomerName}
                      onChange={(e) => setCreateCustomerName(e.target.value)}
                      placeholder="Chọn, gõ tên khách hoặc để trống..."
                      data-testid="st-quotes-create-customer"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quote-create-source-dept"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Bộ phận gửi / Nguồn YC
                    </label>
                    <input
                      id="quote-create-source-dept"
                      type="text"
                      list="st-quotes-source-dept-datalist"
                      value={createSourceDepartment}
                      onChange={(e) => setCreateSourceDepartment(e.target.value)}
                      placeholder="Kinh doanh, Ban Giám Đốc / Sếp..."
                      data-testid="st-quotes-create-source-dept"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-medium text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quote-create-assignee"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Người phụ trách (Nhóm ST)
                    </label>
                    <select
                      id="quote-create-assignee"
                      value={createAssigneeName}
                      onChange={(e) => setCreateAssigneeName(e.target.value)}
                      data-testid="st-quotes-create-assignee"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-900 focus:outline-none focus:border-[#14539E] cursor-pointer"
                    >
                      <option value="">-- Chưa phân công --</option>
                      {assigneeOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-create-received"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Ngày nhận email *
                    </label>
                    <input
                      id="quote-create-received"
                      type="date"
                      required
                      value={createReceivedAt}
                      onChange={(e) =>
                        handleCreateReceivedAtChange(e.target.value)
                      }
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quote-create-due"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Hạn báo giá (Deadline)
                    </label>
                    <input
                      id="quote-create-due"
                      type="date"
                      value={createDueDate}
                      onChange={(e) => setCreateDueDate(e.target.value)}
                      data-testid="st-quotes-create-due-date"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quote-create-code"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Mã đợt / Email *
                    </label>
                    <div
                      className="relative flex items-center"
                      title="Mã tự động cấp theo hệ thống, không được phép sửa"
                    >
                      <input
                        id="quote-create-code"
                        type="text"
                        required
                        readOnly
                        aria-readonly="true"
                        value={createQuoteCode}
                        title="Mã tự động cấp theo hệ thống, không được phép sửa"
                        data-testid="st-quotes-create-code"
                        className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 bg-slate-100 text-slate-600 font-mono font-bold cursor-not-allowed focus:outline-none select-all"
                      />
                      <Lock
                        className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="quote-create-common-notes"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    Ghi chú chung của email (nếu có)
                  </label>
                  <input
                    id="quote-create-common-notes"
                    type="text"
                    value={createCommonNotes}
                    onChange={(e) => setCreateCommonNotes(e.target.value)}
                    placeholder="VD: Email từ Mr. Kim yêu cầu báo giá gấp trong tuần..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>

              {/* Khối 2: Danh sách mã hàng khách hỏi giá */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#14539E]">
                    2. Danh sách các mã hàng trong đợt (
                    {formatNumberVN(createLines.length)} dòng)
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setCreateLines((prev) => [...prev, createEmptyQuoteLine()])
                    }
                    data-testid="st-quotes-add-line-btn"
                    className="h-8 px-3 rounded-lg border border-[#14539E]/30 bg-blue-50/70 hover:bg-blue-100/80 text-[#14539E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Thêm mã hàng vào đợt này</span>
                  </button>
                </div>

                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[740px] space-y-2">
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100/90 border border-slate-200 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight">
                      <div className="w-8 shrink-0 text-center">STT</div>
                      <div className="flex-[1.3] min-w-[200px]">
                        Mã / Tên hàng khách hỏi{' '}
                        <span className="text-rose-500">*</span>
                      </div>
                      <div className="flex-1 min-w-[160px]">
                        Quy cách / Thông tin tạm
                      </div>
                      <div className="w-56 shrink-0">
                        File thông số (PDF/Ảnh ≤ 15MB)
                      </div>
                      <div className="w-[68px] shrink-0 text-center">
                        Thao tác
                      </div>
                    </div>

                    {createLines.map((line, index) => (
                      <div
                        key={line.localKey}
                        data-testid={`st-quotes-create-line-${index}`}
                        className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-white shadow-2xs"
                      >
                        <div className="w-8 shrink-0 text-center font-mono text-xs font-bold text-[#14539E]">
                          #{index + 1}
                        </div>

                        <div className="flex-[1.3] min-w-[200px]">
                          <input
                            type="text"
                            required
                            value={line.product_query}
                            onChange={(e) =>
                              updateCreateLine(line.localKey, {
                                product_query: e.target.value,
                              })
                            }
                            aria-label={`Mã / Tên hàng khách hỏi dòng ${index + 1}`}
                            placeholder="VD: Cuộn cảm SM-220, Transformer T15..."
                            data-testid={`st-quotes-line-product-${index}`}
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                          />
                        </div>

                        <div className="flex-1 min-w-[160px]">
                          <input
                            type="text"
                            value={line.spec_info}
                            onChange={(e) =>
                              updateCreateLine(line.localKey, {
                                spec_info: e.target.value,
                              })
                            }
                            aria-label={`Quy cách / Thông tin tạm dòng ${index + 1}`}
                            placeholder="Dây đồng 0.25mm, lõi Ferrite..."
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                          />
                        </div>

                        {renderLineAttachmentCell({
                          mode: 'create',
                          lineKey: line.localKey,
                          lineIndex: index,
                          urlValue: line.attachment_url,
                          onUrlChange: (next) =>
                            updateCreateLine(line.localKey, {
                              attachment_url: next,
                            }),
                          isThisLineUploading:
                            uploadingCreateLineKey === line.localKey,
                          isAnyUploading: isUploadingCreateFile,
                          previewTitle:
                            line.product_query.trim() ||
                            `Tài liệu dòng #${index + 1}`,
                          previewSubtitle: `${createQuoteCode || 'Đợt mới'}${
                            createCustomerName.trim()
                              ? ` · ${createCustomerName.trim()}`
                              : ''
                          }`,
                        })}

                        <div className="w-[68px] shrink-0 flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDuplicateCreateLine(line)}
                            title="Nhân bản dòng này (kèm URL file đính kèm)"
                            aria-label={`Nhân bản dòng ${index + 1}`}
                            data-testid={`st-quotes-create-duplicate-line-${index}`}
                            className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#14539E] hover:border-[#14539E]/40 hover:bg-blue-50 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={createLines.length <= 1}
                            onClick={() => handleRemoveCreateLine(line.localKey)}
                            title="Xóa dòng này"
                            aria-label={`Xóa dòng ${index + 1}`}
                            className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center ${
                              createLines.length <= 1
                                ? 'border-slate-200 text-slate-300 cursor-not-allowed'
                                : 'border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-slate-500">
                Mỗi dòng mã hàng sẽ lưu thành 1 hồ sơ thuộc đợt{' '}
                <strong className="font-mono text-[#14539E]">
                  {createQuoteCode || 'BG-YYYYMMDD-XX'}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSubmittingCreate || isUploadingCreateFile}
                  onClick={() => setIsCreateModalOpen(false)}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCreate || isUploadingCreateFile}
                  data-testid="st-quotes-create-submit"
                  className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingCreate && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>
                    Lưu ({formatNumberVN(createLines.length)} mã hàng)
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: CẬP NHẬT ĐỢT BÁO GIÁ (NẠP TOÀN BỘ MÃ HÀNG CHUNG MÃ ĐỢT + THÊM MÃ MỚI)
      ===================================================================== */}
      {editBatchTriggerQuote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Cập nhật đợt báo giá ${editBatchQuoteCode || ''}`}
          data-testid="st-quotes-edit-modal"
          onMouseDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !isSubmittingEdit &&
              !isUploadingEditFile &&
              !deleteConfirmTarget
            ) {
              setEditBatchTriggerQuote(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={(e) => void handleEditBatchSubmit(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-[95vw] max-w-5xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-[#14539E]/10 text-[#14539E] flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    Cập nhật đợt báo giá:{' '}
                    <span className="font-mono text-[#14539E]">
                      {editBatchQuoteCode || 'Hồ sơ đơn lẻ'}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    Chỉnh sửa thông tin chung của email và quản lý / bổ sung mã hàng trong cùng đợt báo giá
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmittingEdit || isUploadingEditFile}
                onClick={() => setEditBatchTriggerQuote(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {editErrorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editErrorMsg}</span>
                </div>
              )}

              {/* Khối trên: Thông tin chung của đợt / Email */}
              <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#14539E]">
                  1. Thông tin chung của đợt / Email
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="quote-edit-code"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Mã đợt / Email
                    </label>
                    <div
                      className="relative flex items-center"
                      title="Mã tự động cấp theo hệ thống, không được phép sửa"
                    >
                      <input
                        id="quote-edit-code"
                        type="text"
                        readOnly
                        aria-readonly="true"
                        value={editBatchQuoteCode}
                        title="Mã tự động cấp theo hệ thống, không được phép sửa"
                        data-testid="st-quotes-edit-code"
                        className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 bg-slate-100 text-slate-600 font-mono font-bold cursor-not-allowed focus:outline-none select-all"
                      />
                      <Lock
                        className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 pointer-events-none"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Khách hàng
                    </label>
                    <input
                      type="text"
                      list="st-quotes-customer-datalist"
                      value={editBatchCustomerName}
                      onChange={(e) => setEditBatchCustomerName(e.target.value)}
                      placeholder="Chọn, gõ tên khách hoặc để trống..."
                      data-testid="st-quotes-edit-customer"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Bộ phận gửi / Nguồn YC
                    </label>
                    <input
                      type="text"
                      list="st-quotes-source-dept-datalist"
                      value={editBatchSourceDept}
                      onChange={(e) => setEditBatchSourceDept(e.target.value)}
                      placeholder="Kinh doanh, Ban Giám Đốc / Sếp..."
                      data-testid="st-quotes-edit-source-dept"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-medium text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Người phụ trách (Nhóm ST)
                    </label>
                    <select
                      value={editBatchAssigneeName}
                      onChange={(e) => setEditBatchAssigneeName(e.target.value)}
                      data-testid="st-quotes-edit-assignee"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-900 focus:outline-none focus:border-[#14539E] cursor-pointer"
                    >
                      <option value="">-- Chưa phân công --</option>
                      {editBatchAssigneeName &&
                        !assigneeOptions.some(
                          (opt) =>
                            opt.value.toLowerCase() ===
                            editBatchAssigneeName.trim().toLowerCase()
                        ) && (
                          <option value={editBatchAssigneeName}>
                            {editBatchAssigneeName}
                          </option>
                        )}
                      {assigneeOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Ngày nhận *
                    </label>
                    <input
                      type="date"
                      required
                      value={editBatchReceivedAt}
                      onChange={(e) => setEditBatchReceivedAt(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Hạn báo giá (Deadline)
                    </label>
                    <input
                      type="date"
                      value={editBatchDueDate}
                      onChange={(e) => setEditBatchDueDate(e.target.value)}
                      data-testid="st-quotes-edit-due-date"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
                  </div>
                </div>
              </div>

              {/* Khối dưới: Danh sách các mã hàng trong đợt */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#14539E]">
                    2. Danh sách các mã hàng trong đợt (
                    {formatNumberVN(editBatchLines.length)} dòng)
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditBatchLines((prev) => [
                        ...prev,
                        createEmptyBatchEditLine(),
                      ])
                    }
                    data-testid="st-quotes-edit-add-line-btn"
                    className="h-8 px-3 rounded-lg border border-[#14539E]/35 bg-blue-50/80 hover:bg-blue-100 text-[#14539E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Thêm mã hàng vào đợt này</span>
                  </button>
                </div>

                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[940px] space-y-2">
                    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100/90 border border-slate-200 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight">
                      <div className="w-8 shrink-0 text-center">STT</div>
                      <div className="flex-[1.3] min-w-[180px]">
                        Mã / Tên hàng khách hỏi{' '}
                        <span className="text-rose-500">*</span>
                      </div>
                      <div className="flex-1 min-w-[140px]">
                        Quy cách / Thông tin tạm
                      </div>
                      <div className="w-56 shrink-0">
                        File thông số (PDF/Ảnh ≤ 15MB)
                      </div>
                      <div className="w-32 shrink-0">Ngày gửi BG</div>
                      <div className="w-32 shrink-0">Trạng thái</div>
                      <div className="w-[68px] shrink-0 text-center">
                        Thao tác
                      </div>
                    </div>

                    {editBatchLines.map((line, index) => {
                      const isExisting = Boolean(line.existingId);
                      const isHighlighted =
                        isExisting && line.existingId === editBatchTriggerQuote.id;
                      return (
                        <div
                          key={line.localKey}
                          data-testid={`st-quotes-edit-line-${index}`}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border shadow-2xs ${
                            isHighlighted
                              ? 'border-[#14539E]/45 bg-blue-50/25'
                              : isExisting
                                ? 'border-slate-200 bg-white'
                                : 'border-emerald-300 bg-emerald-50/25'
                          }`}
                        >
                          <div
                            className="w-8 shrink-0 text-center font-mono text-xs font-bold text-[#14539E]"
                            title={isExisting ? 'Dòng đang lưu' : 'Dòng mới thêm'}
                          >
                            #{index + 1}
                          </div>

                          <div className="flex-[1.3] min-w-[180px]">
                            <input
                              type="text"
                              required
                              value={line.product_query}
                              onChange={(e) =>
                                updateEditBatchLine(line.localKey, {
                                  product_query: e.target.value,
                                })
                              }
                              aria-label={`Mã / Tên hàng khách hỏi dòng ${index + 1}`}
                              placeholder="VD: Cuộn cảm SM-220..."
                              data-testid={`st-quotes-edit-line-product-${index}`}
                              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                            />
                          </div>

                          <div className="flex-1 min-w-[140px]">
                            <input
                              type="text"
                              value={line.spec_info}
                              onChange={(e) =>
                                updateEditBatchLine(line.localKey, {
                                  spec_info: e.target.value,
                                })
                              }
                              aria-label={`Quy cách / Thông tin tạm dòng ${index + 1}`}
                              placeholder="Mô tả kỹ thuật sơ bộ..."
                              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                            />
                          </div>

                          {renderLineAttachmentCell({
                            mode: 'edit',
                            lineKey: line.localKey,
                            lineIndex: index,
                            urlValue: line.attachment_url,
                            onUrlChange: (next) =>
                              updateEditBatchLine(line.localKey, {
                                attachment_url: next,
                              }),
                            isThisLineUploading:
                              uploadingEditLineKey === line.localKey,
                            isAnyUploading: isUploadingEditFile,
                            previewTitle:
                              line.product_query.trim() ||
                              `Tài liệu dòng #${index + 1}`,
                            previewSubtitle: `${editBatchQuoteCode || 'Hồ sơ'}${
                              editBatchCustomerName.trim()
                                ? ` · ${editBatchCustomerName.trim()}`
                                : ''
                            }`,
                          })}

                          <div className="w-32 shrink-0">
                            <input
                              type="date"
                              value={line.quoted_at}
                              onChange={(e) =>
                                updateEditBatchLine(line.localKey, {
                                  quoted_at: e.target.value,
                                })
                              }
                              aria-label={`Ngày gửi báo giá dòng ${index + 1}`}
                              data-testid={
                                isHighlighted
                                  ? 'st-quotes-edit-quoted-at'
                                  : undefined
                              }
                              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white font-mono text-[11px] text-slate-900 focus:outline-none focus:border-[#14539E]"
                            />
                          </div>

                          <div className="w-32 shrink-0">
                            <select
                              value={line.status}
                              onChange={(e) =>
                                updateEditBatchLine(line.localKey, {
                                  status: e.target
                                    .value as StCustomerQuoteStatus,
                                })
                              }
                              aria-label={`Trạng thái dòng ${index + 1}`}
                              data-testid={
                                isHighlighted
                                  ? 'st-quotes-edit-status'
                                  : undefined
                              }
                              className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E] cursor-pointer"
                            >
                              {ST_CUSTOMER_QUOTE_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="w-[68px] shrink-0 flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDuplicateEditBatchLine(line)}
                              title="Nhân bản thành dòng mới trong đợt này"
                              aria-label={`Nhân bản dòng ${index + 1}`}
                              data-testid={`st-quotes-edit-duplicate-line-${index}`}
                              className="w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-[#14539E] hover:border-[#14539E]/40 hover:bg-blue-50 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {isExisting && line.existingId ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteConfirmTarget({
                                    mode: 'single_existing',
                                    quoteId: line.existingId!,
                                    localKey: line.localKey,
                                    label:
                                      line.product_query.trim() ||
                                      editBatchQuoteCode.trim() ||
                                      `Dòng #${index + 1}`,
                                    customerName:
                                      editBatchCustomerName.trim() || '—',
                                  })
                                }
                                title="Xóa dòng báo giá này khỏi đợt"
                                aria-label={`Xóa dòng báo giá ${index + 1}`}
                                data-testid={`st-quotes-edit-delete-line-${index}`}
                                className="w-8 h-8 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={editBatchLines.length <= 1}
                                onClick={() =>
                                  handleRemoveNewEditBatchLine(line.localKey)
                                }
                                title="Bỏ dòng mới thêm"
                                aria-label={`Bỏ dòng mới ${index + 1}`}
                                data-testid={`st-quotes-edit-remove-draft-${index}`}
                                className={`w-8 h-8 rounded-lg border inline-flex items-center justify-center ${
                                  editBatchLines.length <= 1
                                    ? 'border-slate-200 text-slate-300 cursor-not-allowed'
                                    : 'border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={
                    isSubmittingEdit || isUploadingEditFile || isDeleting
                  }
                  onClick={() => {
                    const existingIds = editBatchLines
                      .map((l) => l.existingId)
                      .filter((id): id is string => Boolean(id));
                    setDeleteConfirmTarget({
                      mode: 'batch',
                      quoteIds: existingIds,
                      quoteCode:
                        editBatchQuoteCode.trim() ||
                        editBatchTriggerQuote.quote_code ||
                        'Đợt báo giá',
                      customerName:
                        editBatchCustomerName.trim() ||
                        editBatchTriggerQuote.customer_short_name ||
                        '—',
                      totalLines: editBatchLines.length,
                    });
                  }}
                  data-testid="st-quotes-edit-delete-batch-btn"
                  className="h-9 px-3.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-xs font-bold text-rose-600 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa báo giá</span>
                </button>
                <span className="text-xs text-slate-500">
                  Tổng cộng{' '}
                  <strong className="text-[#14539E]">
                    {formatNumberVN(editBatchLines.length)} dòng mã hàng
                  </strong>{' '}
                  trong đợt{' '}
                  <strong className="font-mono text-[#14539E]">
                    {editBatchQuoteCode || '—'}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={
                    isSubmittingEdit || isUploadingEditFile || isDeleting
                  }
                  onClick={() => setEditBatchTriggerQuote(null)}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmittingEdit || isUploadingEditFile || isDeleting
                  }
                  data-testid="st-quotes-edit-submit"
                  className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSubmittingEdit && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>Lưu cập nhật</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: CẬP NHẬT NHANH TRẠNG THÁI / NGÀY GỬI BÁO GIÁ
      ===================================================================== */}
      {quickStatusQuote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cập nhật trạng thái và ngày gửi báo giá"
          data-testid="st-quotes-quick-status-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSubmittingQuickStatus) {
              setQuickStatusQuote(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleQuickStatusSubmit(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Xác nhận Trạng thái / Ngày gửi báo giá
              </h3>
              <button
                type="button"
                disabled={isSubmittingQuickStatus}
                onClick={() => setQuickStatusQuote(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-slate-900">
                  {quickStatusQuote.product_query || '—'}
                </div>
                <div className="text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>
                    Khách hàng:{' '}
                    <strong>{quickStatusQuote.customer_short_name || '—'}</strong>
                  </span>
                  {quickStatusQuote.quote_code && (
                    <span className="font-mono text-[#14539E]">
                      ({quickStatusQuote.quote_code})
                    </span>
                  )}
                  {quickStatusQuote.due_date && (
                    <span className="font-mono text-slate-500">
                      · Deadline: {formatStDateVN(quickStatusQuote.due_date)}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Trạng thái báo giá
                </label>
                <select
                  value={quickStatusVal}
                  onChange={(e) => {
                    const nextSt = e.target.value as StCustomerQuoteStatus;
                    setQuickStatusVal(nextSt);
                    if (nextSt === 'Đã báo giá' && !quickQuotedAt) {
                      setQuickQuotedAt(getLocalIsoDateToday());
                    } else if (nextSt === 'Chờ báo giá') {
                      setQuickQuotedAt('');
                    }
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                >
                  {ST_CUSTOMER_QUOTE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              {quickStatusVal !== 'Chờ báo giá' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ngày gửi báo giá
                  </label>
                  <input
                    type="date"
                    value={quickQuotedAt}
                    onChange={(e) => setQuickQuotedAt(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ghi chú
                </label>
                <input
                  type="text"
                  value={quickStatusNotes}
                  onChange={(e) => setQuickStatusNotes(e.target.value)}
                  placeholder="Ghi chú gửi báo giá hoặc phản hồi..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmittingQuickStatus}
                onClick={() => setQuickStatusQuote(null)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmittingQuickStatus}
                data-testid="st-quotes-quick-status-submit"
                className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSubmittingQuickStatus && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Xác nhận</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 4: XÁC NHẬN XÓA HỒ SƠ / ĐỢT BÁO GIÁ (HIỂN THỊ TRÊN MODAL SỬA)
      ===================================================================== */}
      {deleteConfirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa báo giá khách hàng"
          data-testid="st-quotes-delete-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setDeleteConfirmTarget(null);
            }
          }}
          className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50/60 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">
                  Xác nhận xóa báo giá
                </h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteConfirmTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-700 space-y-2.5">
              <p className="font-semibold text-slate-900 leading-relaxed">
                Bạn có chắc chắn muốn xóa báo giá này không? Hành động này không
                thể hoàn tác.
              </p>
              {deleteConfirmTarget.mode === 'single_existing' ? (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 space-y-1">
                  <div>
                    Mã / Tên hàng:{' '}
                    <strong className="text-slate-900">
                      {deleteConfirmTarget.label}
                    </strong>
                  </div>
                  <div>
                    Khách hàng:{' '}
                    <strong className="text-slate-900">
                      {deleteConfirmTarget.customerName}
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 text-slate-700 space-y-1">
                  <div>
                    Xóa toàn bộ đợt báo giá:{' '}
                    <strong className="font-mono text-rose-700">
                      {deleteConfirmTarget.quoteCode}
                    </strong>{' '}
                    ({formatNumberVN(deleteConfirmTarget.totalLines)} dòng mã
                    hàng)
                  </div>
                  <div>
                    Khách hàng:{' '}
                    <strong className="text-slate-900">
                      {deleteConfirmTarget.customerName}
                    </strong>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Thao tác này không ảnh hưởng đến Danh mục sản phẩm (st_products).
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteConfirmTarget(null)}
                data-testid="st-quotes-delete-cancel"
                className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                data-testid="st-quotes-delete-confirm"
                className="h-8 px-4 rounded-lg bg-[#EF4444] hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isDeleting && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 5: XEM TÀI LIỆU / FILE THÔNG SỐ (ẢNH -> LIGHTBOX, PDF/LINK -> PREVIEW)
      ===================================================================== */}
      {previewTarget && isImageUrlLikely(previewTarget.url) && (
        <LightboxModal
          imageUrl={previewTarget.url}
          title={previewTarget.title}
          subtitle={previewTarget.subtitle}
          onClose={() => setPreviewTarget(null)}
        />
      )}

      {previewTarget && !isImageUrlLikely(previewTarget.url) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem trước file thông số PDF / Tài liệu"
          data-testid="st-quotes-doc-preview-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setPreviewTarget(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex flex-col p-3 sm:p-5"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full h-full max-w-6xl mx-auto flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#0F232E] text-white flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-rose-500/20 text-rose-300 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">
                    {previewTarget.title}
                  </h3>
                  {previewTarget.subtitle && (
                    <p className="text-[11px] text-slate-300 truncate">
                      {previewTarget.subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewTarget.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="st-quotes-doc-open-tab"
                  className="h-8 px-3 rounded-lg bg-[#14539E] hover:bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở trong tab mới</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewTarget(null)}
                  aria-label="Đóng xem trước tài liệu"
                  className="p-2 rounded-lg bg-slate-800 hover:bg-rose-600 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 bg-slate-100 p-2">
              <iframe
                src={previewTarget.url}
                title={previewTarget.title}
                className="w-full h-full rounded-lg border border-slate-200 bg-white"
              />
            </div>

            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between gap-2 shrink-0">
              <span>
                Nếu trình duyệt hoặc liên kết bên thứ ba (Google Drive) chặn nhúng trực tiếp, vui lòng bấm{' '}
                <strong>Mở trong tab mới</strong> ở góc trên bên phải.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
