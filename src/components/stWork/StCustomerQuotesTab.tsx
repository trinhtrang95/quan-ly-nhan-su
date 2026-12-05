import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Copy,
  FileSpreadsheet,
  Loader2,
  MailPlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import {
  batchCreateStCustomerQuotes,
  deleteStCustomerQuote,
  StCustomerQuoteWriteInput,
  updateStCustomerQuote,
} from '../../services/stWorkService';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import { paginateItems } from '../../utils/paginationLogic';
import { exportCustomerQuotesExcel } from '../../utils/stWorkExportService';
import {
  computeQuoteWaitDays,
  formatNumberVN,
  formatStDateVN,
  generateNextQuoteCode,
  getLocalIsoDateToday,
  normalizeStCustomerQuoteStatus,
  ST_CUSTOMER_QUOTE_STATUS_META,
  ST_CUSTOMER_QUOTE_STATUSES,
  StCustomer,
  StCustomerQuote,
  StCustomerQuoteStatus,
  StProduct,
  toIsoDateOnly,
} from '../../utils/stWorkLogic';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';

export interface StCustomerQuotesTabProps {
  customerQuotes?: StCustomerQuote[];
  customers?: StCustomer[];
  products?: StProduct[]; // Giữ tương thích prop cũ, tuyệt đối không liên kết nghiệp vụ với st_products
  isLoading?: boolean;
  onRefresh?: () => Promise<void> | void;
  onQuotesCreated?: (created: StCustomerQuote[]) => void;
  onQuoteUpdated?: (updated: StCustomerQuote) => void;
  onQuoteDeleted?: (deletedId: string) => void;
  onShowToast?: (message: string) => void;
}

interface DraftQuoteLine {
  localKey: string;
  product_query: string;
  spec_info: string;
  notes: string;
}

function createEmptyQuoteLine(): DraftQuoteLine {
  return {
    localKey: `qline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    product_query: '',
    spec_info: '',
    notes: '',
  };
}

type StatusFilterValue = 'ALL' | StCustomerQuoteStatus;

export const StCustomerQuotesTab: React.FC<StCustomerQuotesTabProps> = ({
  customerQuotes = [],
  customers = [],
  isLoading = false,
  onRefresh,
  onQuotesCreated,
  onQuoteUpdated,
  onQuoteDeleted,
  onShowToast,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('ALL');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Create Modal State ("1 Email / Phiếu báo giá — Nhiều dòng mã hàng")
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [createCustomerName, setCreateCustomerName] = useState<string>('');
  const [createReceivedAt, setCreateReceivedAt] = useState<string>('');
  const [createDueDate, setCreateDueDate] = useState<string>('');
  const [createQuoteCode, setCreateQuoteCode] = useState<string>('');
  const [createCommonNotes, setCreateCommonNotes] = useState<string>('');
  const [createLines, setCreateLines] = useState<DraftQuoteLine[]>([
    createEmptyQuoteLine(),
  ]);
  const [createErrorMsg, setCreateErrorMsg] = useState<string>('');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState<boolean>(false);
  const createWasOpenRef = useRef(false);

  // Edit Modal State
  const [editingQuote, setEditingQuote] = useState<StCustomerQuote | null>(null);
  const [editQuoteCode, setEditQuoteCode] = useState<string>('');
  const [editCustomerName, setEditCustomerName] = useState<string>('');
  const [editProductQuery, setEditProductQuery] = useState<string>('');
  const [editSpecInfo, setEditSpecInfo] = useState<string>('');
  const [editReceivedAt, setEditReceivedAt] = useState<string>('');
  const [editDueDate, setEditDueDate] = useState<string>('');
  const [editQuotedAt, setEditQuotedAt] = useState<string>('');
  const [editStatus, setEditStatus] =
    useState<StCustomerQuoteStatus>('Chờ báo giá');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editAutoStatusHint, setEditAutoStatusHint] = useState<boolean>(false);
  const [editErrorMsg, setEditErrorMsg] = useState<string>('');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState<boolean>(false);

  // Quick Status / Quote Date Modal State
  const [quickStatusQuote, setQuickStatusQuote] =
    useState<StCustomerQuote | null>(null);
  const [quickStatusVal, setQuickStatusVal] =
    useState<StCustomerQuoteStatus>('Đã báo giá');
  const [quickQuotedAt, setQuickQuotedAt] = useState<string>('');
  const [quickStatusNotes, setQuickStatusNotes] = useState<string>('');
  const [isSubmittingQuickStatus, setIsSubmittingQuickStatus] =
    useState<boolean>(false);

  // Delete Confirm Modal State
  const [deleteTargetQuote, setDeleteTargetQuote] =
    useState<StCustomerQuote | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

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

  // Base filter (search + customer) used so status buttons show exact counts
  const baseFilteredQuotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return customerQuotes.filter((q) => {
      if (
        customerFilter !== 'ALL' &&
        (q.customer_short_name || '').trim() !== customerFilter
      ) {
        return false;
      }
      if (query) {
        const hit =
          (q.quote_code || '').toLowerCase().includes(query) ||
          (q.customer_short_name || '').toLowerCase().includes(query) ||
          (q.product_query || '').toLowerCase().includes(query) ||
          (q.spec_info || '').toLowerCase().includes(query) ||
          (q.notes || '').toLowerCase().includes(query) ||
          (q.status || '').toLowerCase().includes(query);
        if (!hit) return false;
      }
      return true;
    });
  }, [customerQuotes, customerFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<StCustomerQuoteStatus, number> = {
      'Chờ báo giá': 0,
      'Đã báo giá': 0,
      'Khách chốt đơn': 0,
      'Từ chối / Hủy': 0,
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

  useEffect(() => {
    setPage(1);
  }, [searchQuery, customerFilter, statusFilter]);

  const { slice: paginatedQuotes, meta: paginationMeta } = useMemo(
    () => paginateItems(filteredQuotes, page, pageSize),
    [filteredQuotes, page, pageSize]
  );

  // Footer Summary Counts across filtered dataset
  const footerSummary = useMemo(() => {
    let quoted = 0;
    let pending = 0;
    let won = 0;
    for (const q of filteredQuotes) {
      const st = normalizeStCustomerQuoteStatus(q.status, q.quoted_at);
      if (st === 'Đã báo giá') quoted += 1;
      else if (st === 'Chờ báo giá') pending += 1;
      else if (st === 'Khách chốt đơn') won += 1;
    }
    return {
      total: filteredQuotes.length,
      quoted,
      pending,
      won,
    };
  }, [filteredQuotes]);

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
    setCreateReceivedAt(today);
    setCreateDueDate('');
    setCreateQuoteCode(generateNextQuoteCode(customerQuotes, today));
    setCreateCommonNotes('');
    setCreateLines([createEmptyQuoteLine()]);
    setCreateErrorMsg('');
  }, [isCreateModalOpen, customerQuotes]);

  const handleCreateReceivedAtChange = (nextDate: string) => {
    setCreateReceivedAt(nextDate);
    if (
      !createQuoteCode.trim() ||
      /^BG-\d{4}-\d{2}$/i.test(createQuoteCode.trim())
    ) {
      setCreateQuoteCode(generateNextQuoteCode(customerQuotes, nextDate));
    }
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
    const cleanCustomer = createCustomerName.trim();
    if (!cleanCustomer) {
      setCreateErrorMsg('Vui lòng chọn hoặc nhập tên Khách hàng.');
      return;
    }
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

    const effectiveReceivedAt = createReceivedAt || getLocalIsoDateToday();
    const effectiveCode =
      createQuoteCode.trim() ||
      generateNextQuoteCode(customerQuotes, effectiveReceivedAt);
    const commonNoteClean = createCommonNotes.trim();

    const payloads: StCustomerQuoteWriteInput[] = createLines.map((line) => {
      const lineNoteClean = line.notes.trim();
      const mergedNote = [commonNoteClean, lineNoteClean]
        .filter(Boolean)
        .join(' · ');
      return {
        quote_code: effectiveCode,
        customer_short_name: cleanCustomer,
        product_query: line.product_query.trim(),
        spec_info: line.spec_info.trim() || null,
        received_at: effectiveReceivedAt,
        due_date: createDueDate.trim() || null,
        quoted_at: null,
        status: 'Chờ báo giá',
        notes: mergedNote || null,
      };
    });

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

  // =========================================================================
  // EDIT MODAL HANDLERS
  // =========================================================================
  const openEditModal = (quote: StCustomerQuote) => {
    setEditingQuote(quote);
    setEditQuoteCode(quote.quote_code || '');
    setEditCustomerName(quote.customer_short_name || '');
    setEditProductQuery(quote.product_query || '');
    setEditSpecInfo(quote.spec_info || '');
    setEditReceivedAt(
      toIsoDateOnly(quote.received_at) ||
        toIsoDateOnly(quote.created_at) ||
        getLocalIsoDateToday()
    );
    setEditDueDate(toIsoDateOnly(quote.due_date) || '');
    setEditQuotedAt(toIsoDateOnly(quote.quoted_at) || '');
    setEditStatus(
      normalizeStCustomerQuoteStatus(quote.status, quote.quoted_at)
    );
    setEditNotes(quote.notes || '');
    setEditAutoStatusHint(false);
    setEditErrorMsg('');
  };

  const handleEditQuotedAtChange = (nextQuotedAt: string) => {
    setEditQuotedAt(nextQuotedAt);
    if (nextQuotedAt && editStatus === 'Chờ báo giá') {
      setEditStatus('Đã báo giá');
      setEditAutoStatusHint(true);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuote) return;
    const cleanCustomer = editCustomerName.trim();
    const cleanProduct = editProductQuery.trim();
    if (!cleanCustomer || !cleanProduct) {
      setEditErrorMsg(
        'Vui lòng nhập Khách hàng và Mã hàng / Tên hàng khách hỏi.'
      );
      return;
    }

    setIsSubmittingEdit(true);
    setEditErrorMsg('');
    try {
      const updated = await updateStCustomerQuote(editingQuote.id, {
        quote_code: editQuoteCode.trim() || null,
        customer_short_name: cleanCustomer,
        product_query: cleanProduct,
        spec_info: editSpecInfo.trim() || null,
        received_at: editReceivedAt || getLocalIsoDateToday(),
        due_date: editDueDate.trim() || null,
        quoted_at: editQuotedAt.trim() || null,
        status: editStatus,
        notes: editNotes.trim() || null,
      });
      onQuoteUpdated?.(updated);
      onShowToast?.(
        `Đã cập nhật báo giá "${updated.product_query || updated.quote_code || ''}".`
      );
      setEditingQuote(null);
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setEditErrorMsg(msg);
      onShowToast?.(msg);
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // =========================================================================
  // QUICK STATUS / QUOTE DATE MODAL HANDLERS
  // =========================================================================
  const openQuickStatusModal = (quote: StCustomerQuote) => {
    const currentStatus = normalizeStCustomerQuoteStatus(
      quote.status,
      quote.quoted_at
    );
    const nextSuggestedStatus: StCustomerQuoteStatus =
      currentStatus === 'Chờ báo giá' ? 'Đã báo giá' : currentStatus;
    setQuickStatusQuote(quote);
    setQuickStatusVal(nextSuggestedStatus);
    setQuickQuotedAt(
      toIsoDateOnly(quote.quoted_at) ||
        (nextSuggestedStatus === 'Đã báo giá' ||
        nextSuggestedStatus === 'Khách chốt đơn'
          ? getLocalIsoDateToday()
          : '')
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
        customer_short_name: quickStatusQuote.customer_short_name || 'Khách lẻ',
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
  // DELETE CONFIRM HANDLER
  // =========================================================================
  const handleConfirmDelete = async () => {
    if (!deleteTargetQuote) return;
    setIsDeleting(true);
    try {
      await deleteStCustomerQuote(deleteTargetQuote.id);
      onQuoteDeleted?.(deleteTargetQuote.id);
      onShowToast?.(
        `Đã xóa hồ sơ báo giá "${
          deleteTargetQuote.product_query ||
          deleteTargetQuote.quote_code ||
          deleteTargetQuote.id
        }".`
      );
      setDeleteTargetQuote(null);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsDeleting(false);
    }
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
      if (customerFilter !== 'ALL') {
        filterDescParts.push(`Khách hàng: ${customerFilter}`);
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

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden font-sans">
      <DataTableCardShell
        dataTestId="st-customer-quotes-card"
        toolbarTestId="st-customer-quotes-toolbar"
        leftControls={
          <>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã đợt, khách hàng, mã/tên hàng..."
                aria-label="Tìm kiếm báo giá khách hàng"
                data-testid="st-quotes-search-input"
                className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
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

            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              aria-label="Lọc báo giá theo Khách hàng"
              data-testid="st-quotes-customer-filter"
              className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả Khách hàng</option>
              {customerNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <div className="h-8 inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 overflow-x-auto max-w-full">
              <button
                type="button"
                data-testid="st-quotes-filter-all"
                onClick={() => setStatusFilter('ALL')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'Chờ báo giá'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chờ báo giá ({formatNumberVN(statusCounts['Chờ báo giá'])})
              </button>
              <button
                type="button"
                data-testid="st-quotes-filter-quoted"
                onClick={() => setStatusFilter('Đã báo giá')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'Đã báo giá'
                    ? 'bg-[#14539E] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đã báo giá ({formatNumberVN(statusCounts['Đã báo giá'])})
              </button>
              <button
                type="button"
                data-testid="st-quotes-filter-won"
                onClick={() => setStatusFilter('Khách chốt đơn')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'Khách chốt đơn'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Khách chốt đơn ({formatNumberVN(statusCounts['Khách chốt đơn'])})
              </button>
              <button
                type="button"
                data-testid="st-quotes-filter-cancelled"
                onClick={() => setStatusFilter('Từ chối / Hủy')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'Từ chối / Hủy'
                    ? 'bg-slate-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Từ chối / Hủy ({formatNumberVN(statusCounts['Từ chối / Hủy'])})
              </button>
            </div>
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
              <span className="text-slate-300">|</span>
              <span className="font-mono text-emerald-700">
                Khách chốt đơn:{' '}
                <strong>{formatNumberVN(footerSummary.won)}</strong>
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
          <table className="w-full min-w-[1100px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight shadow-[0_1px_0_0_rgba(203,213,225,1)]">
              <tr>
                <th className="px-2 py-2.5 w-11 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  STT
                </th>
                <th className="px-2.5 py-2.5 w-32 border-r border-b border-slate-200 whitespace-nowrap">
                  MÃ ĐỢT / EMAIL
                </th>
                <th className="px-2.5 py-2.5 w-32 border-r border-b border-slate-200 whitespace-nowrap">
                  KHÁCH HÀNG
                </th>
                <th className="px-2.5 py-2.5 min-w-[200px] border-r border-b border-slate-200 whitespace-nowrap">
                  MÃ HÀNG / TÊN HÀNG KHÁCH HỎI
                </th>
                <th className="px-2.5 py-2.5 min-w-[170px] border-r border-b border-slate-200 whitespace-nowrap">
                  QUY CÁCH / THÔNG TIN TẠM
                </th>
                <th className="px-2.5 py-2.5 w-28 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  NGÀY NHẬN
                </th>
                <th className="px-2.5 py-2.5 w-32 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  NGÀY GỬI BÁO GIÁ
                </th>
                <th className="px-2.5 py-2.5 w-28 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  SỐ NGÀY CHỜ
                </th>
                <th className="px-2.5 py-2.5 w-32 text-center border-r border-b border-slate-200 whitespace-nowrap">
                  TRẠNG THÁI
                </th>
                <th className="px-2.5 py-2.5 w-28 text-center border-b border-slate-200 whitespace-nowrap">
                  THAO TÁC
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {paginatedQuotes.map((q, idx) => {
                const status = normalizeStCustomerQuoteStatus(
                  q.status,
                  q.quoted_at
                );
                const statusMeta = ST_CUSTOMER_QUOTE_STATUS_META[status];
                const receivedIso =
                  toIsoDateOnly(q.received_at) || toIsoDateOnly(q.created_at);
                const waitInfo = computeQuoteWaitDays(q, todayIso);

                return (
                  <tr
                    key={q.id}
                    data-testid={`st-quote-row-${q.id}`}
                    className="hover:bg-[#F3F8FF] transition-colors"
                  >
                    <td className="px-2 py-2.5 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                      {formatNumberVN(paginationMeta.startIndex + idx + 1)}
                    </td>

                    <td className="px-2.5 py-2.5 border-r border-slate-100 whitespace-nowrap">
                      {q.quote_code ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#14539E] font-mono text-[11px] font-bold">
                          {q.quote_code}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="px-2.5 py-2.5 text-slate-800 font-semibold border-r border-slate-100 whitespace-nowrap">
                      {q.customer_short_name || '—'}
                    </td>

                    <td className="px-2.5 py-2.5 border-r border-slate-100">
                      <div className="font-semibold text-slate-900">
                        {q.product_query || '—'}
                      </div>
                      {q.notes && (
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {q.notes}
                        </div>
                      )}
                    </td>

                    <td className="px-2.5 py-2.5 text-slate-600 border-r border-slate-100">
                      {q.spec_info || '—'}
                    </td>

                    <td className="px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-700 tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {formatStDateVN(receivedIso)}
                    </td>

                    <td className="px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-700 tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {formatStDateVN(q.quoted_at)}
                    </td>

                    <td className="px-2.5 py-2.5 text-center font-mono text-[11px] tabular-nums border-r border-slate-100 whitespace-nowrap">
                      {waitInfo.days === null ? (
                        <span className="text-slate-400">—</span>
                      ) : waitInfo.isOverdueWarning ? (
                        <span
                          title="Chờ báo giá từ 3 ngày trở lên"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 font-bold"
                        >
                          <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                          <span>{formatNumberVN(waitInfo.days)} ngày</span>
                        </span>
                      ) : (
                        <span
                          className={
                            waitInfo.isQuoted
                              ? 'text-slate-600 font-medium'
                              : 'text-amber-700 font-semibold'
                          }
                        >
                          {formatNumberVN(waitInfo.days)} ngày
                        </span>
                      )}
                    </td>

                    <td className="px-2.5 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
                      >
                        {status}
                      </span>
                    </td>

                    <td className="px-2 py-2.5 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openQuickStatusModal(q)}
                          title="Cập nhật trạng thái / Ngày gửi báo giá"
                          aria-label={`Cập nhật trạng thái ${
                            q.product_query || q.quote_code || ''
                          }`}
                          data-testid={`st-quote-quick-status-${q.id}`}
                          className="p-1.5 rounded-md text-[#14539E] hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditModal(q)}
                          title="Sửa thông tin báo giá"
                          aria-label={`Sửa ${
                            q.product_query || q.quote_code || ''
                          }`}
                          data-testid={`st-quote-edit-${q.id}`}
                          className="p-1.5 rounded-md text-slate-600 hover:text-[#14539E] hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteTargetQuote(q)}
                          title="Xóa dòng báo giá"
                          aria-label={`Xóa ${
                            q.product_query || q.quote_code || ''
                          }`}
                          data-testid={`st-quote-delete-${q.id}`}
                          className="p-1.5 rounded-md text-[#EF4444] hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </DataTableCardShell>

      {/* Datalist khách hàng dùng chung cho Create & Edit */}
      <datalist id="st-quotes-customer-datalist">
        {customerNames.map((name) => (
          <option key={name} value={name} />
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
            if (e.target === e.currentTarget && !isSubmittingCreate) {
              setIsCreateModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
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
                disabled={isSubmittingCreate}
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
                  1. Thông tin chung của Email hỏi giá
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor="quote-create-customer"
                      className="block text-[11px] font-semibold text-slate-700 mb-1"
                    >
                      Khách hàng *
                    </label>
                    <input
                      id="quote-create-customer"
                      type="text"
                      list="st-quotes-customer-datalist"
                      required
                      value={createCustomerName}
                      onChange={(e) => setCreateCustomerName(e.target.value)}
                      placeholder="Chọn hoặc gõ tên khách..."
                      data-testid="st-quotes-create-customer"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                    />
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
                      Hạn báo giá (tùy chọn)
                    </label>
                    <input
                      id="quote-create-due"
                      type="date"
                      value={createDueDate}
                      onChange={(e) => setCreateDueDate(e.target.value)}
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
                    <input
                      id="quote-create-code"
                      type="text"
                      required
                      value={createQuoteCode}
                      onChange={(e) => setCreateQuoteCode(e.target.value)}
                      placeholder="VD: BG-0512-01"
                      data-testid="st-quotes-create-code"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono font-bold text-[#14539E] focus:outline-none focus:border-[#14539E]"
                    />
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
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#14539E]">
                    2. Danh sách mã hàng khách hỏi giá ({formatNumberVN(createLines.length)} dòng)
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
                    <span>Thêm dòng mã hàng</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {createLines.map((line, index) => (
                    <div
                      key={line.localKey}
                      className="p-3 rounded-xl border border-slate-200 bg-white shadow-2xs grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
                    >
                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          #{index + 1} · Mã / Tên hàng khách hỏi *
                        </label>
                        <input
                          type="text"
                          required
                          value={line.product_query}
                          onChange={(e) =>
                            updateCreateLine(line.localKey, {
                              product_query: e.target.value,
                            })
                          }
                          placeholder="VD: Cuộn cảm SM-220, Transformer T15..."
                          data-testid={`st-quotes-line-product-${index}`}
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                        />
                      </div>

                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Quy cách / Thông tin tạm
                        </label>
                        <input
                          type="text"
                          value={line.spec_info}
                          onChange={(e) =>
                            updateCreateLine(line.localKey, {
                              spec_info: e.target.value,
                            })
                          }
                          placeholder="Dây đồng 0.25mm, lõi Ferrite..."
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Ghi chú riêng
                        </label>
                        <input
                          type="text"
                          value={line.notes}
                          onChange={(e) =>
                            updateCreateLine(line.localKey, {
                              notes: e.target.value,
                            })
                          }
                          placeholder="MOQ, yêu cầu thêm..."
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                        />
                      </div>

                      <div className="md:col-span-1 flex items-center justify-end gap-1 h-8">
                        <button
                          type="button"
                          onClick={() => handleDuplicateCreateLine(line)}
                          title="Nhân bản dòng này"
                          aria-label={`Nhân bản dòng ${index + 1}`}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#14539E] hover:bg-blue-50 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={createLines.length <= 1}
                          onClick={() => handleRemoveCreateLine(line.localKey)}
                          title="Xóa dòng này"
                          aria-label={`Xóa dòng ${index + 1}`}
                          className={`p-1.5 rounded-lg border border-slate-200 ${
                            createLines.length <= 1
                              ? 'text-slate-300 cursor-not-allowed'
                              : 'text-rose-600 hover:bg-rose-50 cursor-pointer'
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

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <span className="text-xs text-slate-500">
                Mỗi dòng mã hàng sẽ lưu thành 1 hồ sơ thuộc đợt{' '}
                <strong className="font-mono text-[#14539E]">
                  {createQuoteCode || 'BG-DDMM-XX'}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSubmittingCreate}
                  onClick={() => setIsCreateModalOpen(false)}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCreate}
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
          MODAL 2: SỬA / CẬP NHẬT THÔNG TIN BÁO GIÁ
      ===================================================================== */}
      {editingQuote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cập nhật thông tin báo giá"
          data-testid="st-quotes-edit-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSubmittingEdit) {
              setEditingQuote(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
        >
          <form
            onSubmit={(e) => void handleEditSubmit(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Cập nhật Báo giá khách hàng
              </h3>
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setEditingQuote(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs">
              {editErrorMsg && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {editErrorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mã đợt / Email
                  </label>
                  <input
                    type="text"
                    value={editQuoteCode}
                    onChange={(e) => setEditQuoteCode(e.target.value)}
                    placeholder="VD: BG-0512-01"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono font-bold text-[#14539E] focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Khách hàng *
                  </label>
                  <input
                    type="text"
                    required
                    list="st-quotes-customer-datalist"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mã / Tên hàng khách hỏi *
                </label>
                <input
                  type="text"
                  required
                  value={editProductQuery}
                  onChange={(e) => setEditProductQuery(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Quy cách / Thông tin tạm
                </label>
                <input
                  type="text"
                  value={editSpecInfo}
                  onChange={(e) => setEditSpecInfo(e.target.value)}
                  placeholder="Mô tả kỹ thuật sơ bộ..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ngày nhận *
                  </label>
                  <input
                    type="date"
                    required
                    value={editReceivedAt}
                    onChange={(e) => setEditReceivedAt(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Hạn báo giá
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ngày gửi báo giá
                  </label>
                  <input
                    type="date"
                    value={editQuotedAt}
                    onChange={(e) => handleEditQuotedAtChange(e.target.value)}
                    data-testid="st-quotes-edit-quoted-at"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>

              {editAutoStatusHint && (
                <div className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-[#14539E] text-[11px] font-medium">
                  Đã tự động chuyển trạng thái sang <strong>Đã báo giá</strong> theo Ngày gửi báo giá vừa chọn.
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Trạng thái
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => {
                    setEditStatus(e.target.value as StCustomerQuoteStatus);
                    setEditAutoStatusHint(false);
                  }}
                  data-testid="st-quotes-edit-status"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                >
                  {ST_CUSTOMER_QUOTE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Ghi chú thêm về báo giá hoặc phản hồi khách hàng..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={() => setEditingQuote(null)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmittingEdit}
                data-testid="st-quotes-edit-submit"
                className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSubmittingEdit && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Lưu cập nhật</span>
              </button>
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
                <div className="text-slate-600">
                  Khách hàng:{' '}
                  <strong>{quickStatusQuote.customer_short_name || '—'}</strong>
                  {quickStatusQuote.quote_code && (
                    <span className="ml-2 font-mono text-[#14539E]">
                      ({quickStatusQuote.quote_code})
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
                    if (
                      (nextSt === 'Đã báo giá' || nextSt === 'Khách chốt đơn') &&
                      !quickQuotedAt
                    ) {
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
          MODAL 4: XÁC NHẬN XÓA HỒ SƠ BÁO GIÁ
      ===================================================================== */}
      {deleteTargetQuote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa báo giá khách hàng"
          data-testid="st-quotes-delete-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isDeleting) {
              setDeleteTargetQuote(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Xác nhận xóa báo giá
              </h3>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTargetQuote(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-600 space-y-2">
              <p>
                Bạn có chắc muốn xóa dòng báo giá{' '}
                <strong className="text-slate-900">
                  {deleteTargetQuote.product_query ||
                    deleteTargetQuote.quote_code ||
                    'này'}
                </strong>{' '}
                của khách hàng{' '}
                <strong className="text-slate-900">
                  {deleteTargetQuote.customer_short_name || '—'}
                </strong>
                ?
              </p>
              <p className="text-slate-500">
                Thao tác này không ảnh hưởng đến Danh mục sản phẩm (st_products).
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTargetQuote(null)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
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
                <span>Xóa báo giá</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
