import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  History,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getLocalIsoDateToday } from '../../utils/stWorkLogic';
import {
  fetchPriceHistoryByProductCode,
  StPriceAdjustment,
  UpsertStPriceAdjustmentInput,
} from '../../services/stWorkService';
import {
  buildProductVersionHistory,
  CatalogLookupIndex,
  CatalogProductMasterEntry,
  computePriceChangeRatePercent,
  computeSuggestedNextVersionAndOldPrice,
  EnrichedStPriceAdjustmentRecord,
  enrichAdjustmentsWithCatalog,
  findCatalogProductMatch,
  formatAdjustmentDateVN,
  formatAdjustmentDecimalVN,
  formatAdjustmentPercentVN,
  mapStPriceAdjustmentToRecord,
  normalizeAdjustmentVersion,
  normalizeExactProductCode,
  normalizeStPriceAdjustmentCategory,
  roundAdjustmentRate,
  roundUp2,
  ST_PRICE_ADJUSTMENT_CATEGORIES,
  StPriceAdjustmentCategory,
} from '../../utils/stPriceAdjustmentsLogic';
import { ProductCodeCopyButton } from './ProductCodeCopyButton';

export interface StPriceAdjustmentDetailDrawerProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  record: EnrichedStPriceAdjustmentRecord | null;
  catalogIndex: CatalogLookupIndex;
  allRevisions: EnrichedStPriceAdjustmentRecord[];
  categories?: ReadonlyArray<string>;
  isSubmitting?: boolean;
  onSelectHistoryRecord: (record: EnrichedStPriceAdjustmentRecord) => void;
  onSubmit: (payload: UpsertStPriceAdjustmentInput) => Promise<void>;
  onDelete: (record: EnrichedStPriceAdjustmentRecord) => Promise<void>;
  onClose: () => void;
  onShowToast?: (message: string) => void;
}

export const StPriceAdjustmentDetailDrawer: React.FC<
  StPriceAdjustmentDetailDrawerProps
> = ({
  isOpen,
  mode,
  record,
  catalogIndex,
  allRevisions,
  categories = ST_PRICE_ADJUSTMENT_CATEGORIES,
  isSubmitting = false,
  onSelectHistoryRecord,
  onSubmit,
  onDelete,
  onClose,
  onShowToast,
}) => {
  // Product selection (for 'create' mode)
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [isProductPickerOpen, setIsProductPickerOpen] = useState<boolean>(false);
  const [selectedCatalogEntry, setSelectedCatalogEntry] =
    useState<CatalogProductMasterEntry | null>(null);

  // Form fields
  const [version, setVersion] = useState<string>('A2');
  const [suggestedPrevLabel, setSuggestedPrevLabel] = useState<string>('A1');
  const [category, setCategory] =
    useState<StPriceAdjustmentCategory>('Cải tiến ST');
  const [changeContent, setChangeContent] = useState<string>('');
  const [appliedDate, setAppliedDate] = useState<string>(() =>
    getLocalIsoDateToday()
  );
  const [oldPriceStr, setOldPriceStr] = useState<string>('0');
  const [newPriceStr, setNewPriceStr] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  // Live product version history fetched from DB + merged with in-memory revisions
  const [remoteProductHistory, setRemoteProductHistory] = useState<
    StPriceAdjustment[] | null
  >(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  // Delete confirmation state
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] =
    useState<boolean>(false);

  const categoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const add = (val: string | null | undefined) => {
      const clean = (val || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    const source =
      categories.length > 0 ? categories : ST_PRICE_ADJUSTMENT_CATEGORIES;
    for (const c of source) add(c);
    if (record?.category) add(record.category);
    if (!seen.has('khác')) list.push('Khác');
    return list;
  }, [categories, record?.category]);

  const activeProductCode = useMemo(() => {
    if (mode === 'edit' && record) {
      return record.matchedCatalogProductCode || record.productCode;
    }
    return selectedCatalogEntry?.product.product_code || '';
  }, [mode, record, selectedCatalogEntry]);

  const activeMasterEntry = useMemo(() => {
    if (mode === 'create') return selectedCatalogEntry;
    if (!record) return null;
    return findCatalogProductMatch(catalogIndex, record.productCode);
  }, [mode, record, selectedCatalogEntry, catalogIndex]);

  // Reset form when opening or switching mode/record
  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setIsDeleteConfirmOpen(false);
    setRemoteProductHistory(null);

    if (mode === 'edit' && record) {
      setSelectedCatalogEntry(
        findCatalogProductMatch(catalogIndex, record.productCode)
      );
      setProductSearchQuery('');
      setIsProductPickerOpen(false);
      setVersion(record.version);
      setSuggestedPrevLabel(
        record.versionNumber > 2 ? `A${record.versionNumber - 1}` : 'A1'
      );
      setCategory(normalizeStPriceAdjustmentCategory(record.category));
      setChangeContent(
        record.changeContent === '—' ? '' : record.changeContent
      );
      setAppliedDate(record.appliedDate || getLocalIsoDateToday());
      setOldPriceStr(String(record.oldPrice));
      setNewPriceStr(String(record.newPrice));
      return;
    }

    // Create mode
    setSelectedCatalogEntry(null);
    setProductSearchQuery('');
    setIsProductPickerOpen(true);
    setVersion('A2');
    setSuggestedPrevLabel('A1');
    setCategory(
      categoryOptions.includes('Cải tiến ST')
        ? 'Cải tiến ST'
        : categoryOptions[0] || 'Khác'
    );
    setChangeContent('');
    setAppliedDate(getLocalIsoDateToday());
    setOldPriceStr('');
    setNewPriceStr('');
  }, [isOpen, mode, record, catalogIndex, categoryOptions]);

  // Fetch chronological version history for the active product code
  useEffect(() => {
    if (!isOpen || !activeProductCode) {
      setRemoteProductHistory(null);
      setIsLoadingHistory(false);
      return;
    }

    let cancelled = false;
    setIsLoadingHistory(true);
    void fetchPriceHistoryByProductCode(activeProductCode)
      .then((rows) => {
        if (!cancelled) {
          setRemoteProductHistory(rows);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRemoteProductHistory(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingHistory(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, activeProductCode]);

  // Escape key handling
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        if (isDeleteConfirmOpen) {
          setIsDeleteConfirmOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDeleteConfirmOpen, isSubmitting, onClose]);

  const filteredCatalogOptions = useMemo(() => {
    const q = productSearchQuery.trim().toLowerCase();
    const list = catalogIndex.entries;
    if (!q) return list.slice(0, 60);
    return list
      .filter((entry) => {
        const hay =
          `${entry.product.product_code} ${entry.product.product_name} ${entry.product.line_name} ${entry.product.customer_short_name} ${entry.product.specification}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 60);
  }, [catalogIndex.entries, productSearchQuery]);

  const handleSelectCatalogProduct = (entry: CatalogProductMasterEntry) => {
    setSelectedCatalogEntry(entry);
    setProductSearchQuery('');
    setIsProductPickerOpen(false);
    setFormError(null);

    const suggestion = computeSuggestedNextVersionAndOldPrice(
      entry.product.product_code,
      allRevisions,
      catalogIndex
    );
    setVersion(suggestion.suggestedVersion);
    setSuggestedPrevLabel(suggestion.previousVersionLabel);
    setOldPriceStr(
      suggestion.suggestedOldPrice > 0
        ? String(suggestion.suggestedOldPrice)
        : '0'
    );
  };

  // Refine suggestion when remoteProductHistory arrives in create mode
  useEffect(() => {
    if (
      !isOpen ||
      mode !== 'create' ||
      !selectedCatalogEntry ||
      !remoteProductHistory
    ) {
      return;
    }
    const mergedRevisions = enrichAdjustmentsWithCatalog(
      remoteProductHistory.map(mapStPriceAdjustmentToRecord),
      catalogIndex
    );
    const suggestion = computeSuggestedNextVersionAndOldPrice(
      selectedCatalogEntry.product.product_code,
      mergedRevisions.length > 0 ? mergedRevisions : allRevisions,
      catalogIndex
    );
    setVersion(suggestion.suggestedVersion);
    setSuggestedPrevLabel(suggestion.previousVersionLabel);
    setOldPriceStr((prev) => {
      if (prev === '' || prev === '0') {
        return suggestion.suggestedOldPrice > 0
          ? String(suggestion.suggestedOldPrice)
          : '0';
      }
      return suggestion.suggestedOldPrice > 0
        ? String(suggestion.suggestedOldPrice)
        : prev;
    });
  }, [
    isOpen,
    mode,
    selectedCatalogEntry,
    remoteProductHistory,
    catalogIndex,
    allRevisions,
  ]);

  const versionHistory = useMemo(() => {
    if (!activeProductCode) return [];
    const sourceRevisions =
      remoteProductHistory && remoteProductHistory.length > 0
        ? enrichAdjustmentsWithCatalog(
            remoteProductHistory.map(mapStPriceAdjustmentToRecord),
            catalogIndex
          )
        : allRevisions;
    return buildProductVersionHistory(
      activeProductCode,
      sourceRevisions,
      catalogIndex
    );
  }, [activeProductCode, remoteProductHistory, allRevisions, catalogIndex]);

  const parsedOldPrice = Number(oldPriceStr);
  const parsedNewPrice = Number(newPriceStr);
  const roundedPreviewOld = Number.isFinite(parsedOldPrice)
    ? roundUp2(parsedOldPrice)
    : 0;
  const roundedPreviewNew = Number.isFinite(parsedNewPrice)
    ? roundUp2(parsedNewPrice)
    : 0;

  const previewRate = useMemo(() => {
    if (
      !Number.isFinite(roundedPreviewOld) ||
      !Number.isFinite(roundedPreviewNew) ||
      roundedPreviewNew <= 0
    ) {
      return 0;
    }
    return roundAdjustmentRate(
      computePriceChangeRatePercent(roundedPreviewOld, roundedPreviewNew)
    );
  }, [roundedPreviewOld, roundedPreviewNew]);

  if (!isOpen) return null;
  if (mode === 'edit' && !record) return null;

  const displayMaster = {
    productCode:
      activeMasterEntry?.product.product_code || record?.productCode || '—',
    line: activeMasterEntry?.product.line_name || record?.line || '—',
    customer:
      activeMasterEntry?.product.customer_short_name ||
      record?.customer ||
      '—',
    productName:
      activeMasterEntry?.product.product_name || record?.productName || '—',
    spec: activeMasterEntry?.product.specification || record?.spec || '—',
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const targetCode =
      mode === 'edit' && record
        ? record.productCode
        : selectedCatalogEntry?.product.product_code || '';
    if (!normalizeExactProductCode(targetCode)) {
      setFormError('Vui lòng chọn Mã hàng từ Danh mục sản phẩm.');
      return;
    }

    const normalizedVer = normalizeAdjustmentVersion(version);
    if (!normalizedVer.version || normalizedVer.versionNum < 2) {
      setFormError(
        'Phiên bản điều chỉnh phải từ A2 trở lên (ví dụ: A2, A3, A4...).'
      );
      return;
    }

    if (!appliedDate) {
      setFormError('Vui lòng chọn Ngày áp dụng.');
      return;
    }

    if (!Number.isFinite(parsedOldPrice) || parsedOldPrice < 0) {
      setFormError('Đơn giá cũ phải là số hợp lệ (>= 0).');
      return;
    }

    if (!Number.isFinite(parsedNewPrice) || parsedNewPrice <= 0) {
      setFormError('Đơn giá mới phải là số lớn hơn 0.');
      return;
    }

    try {
      await onSubmit({
        id: mode === 'edit' && record ? record.id : undefined,
        line: displayMaster.line === '—' ? '' : displayMaster.line,
        customer: displayMaster.customer === '—' ? '' : displayMaster.customer,
        product_name:
          displayMaster.productName === '—' ? '' : displayMaster.productName,
        product_code: normalizeExactProductCode(targetCode),
        spec: displayMaster.spec === '—' ? '' : displayMaster.spec,
        version: normalizedVer.version,
        change_category: category,
        change_content: changeContent.trim(),
        applied_date: appliedDate,
        old_price: roundUp2(parsedOldPrice),
        new_price: roundUp2(parsedNewPrice),
      });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu bản ghi điều chỉnh đơn giá.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!record) return;
    try {
      await onDelete(record);
    } catch (err) {
      setIsDeleteConfirmOpen(false);
      setFormError(
        err instanceof Error
          ? err.message
          : 'Không thể xóa bản ghi điều chỉnh đơn giá.'
      );
    }
  };

  const previewIsDec = previewRate < -0.001;
  const previewIsInc = previewRate > 0.001;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="st-pa-drawer-title"
      data-testid="st-pa-detail-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          !isDeleteConfirmOpen &&
          !isSubmitting
        ) {
          onClose();
        }
      }}
    >
      <div className="bg-white border-l border-slate-200 shadow-2xl w-full max-w-2xl h-full flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-50 text-[#14539E] border border-blue-200 flex items-center justify-center shrink-0">
              {mode === 'create' ? (
                <Plus className="w-4 h-4" />
              ) : (
                <Pencil className="w-4 h-4" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id="st-pa-drawer-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                {mode === 'create' ? (
                  'Thêm điều chỉnh đơn giá thủ công (A2+)'
                ) : (
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    <span>Chi tiết &amp; Sửa điều chỉnh đơn giá —</span>
                    <span className="inline-flex items-center gap-1 group/code">
                      <span className="font-mono text-[#14539E]">
                        {record?.productCode}
                      </span>
                      <ProductCodeCopyButton
                        code={record?.productCode}
                        dataTestId={`st-pa-drawer-header-copy-${record?.productCode || 'code'}`}
                        onCopied={(code) =>
                          onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                        }
                      />
                    </span>
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {mode === 'create'
                  ? 'Chọn Mã hàng từ Danh mục sản phẩm để tự động điền thông tin gốc & đơn giá liền kề'
                  : `Phiên bản đang sửa: ${record?.version} · Ngày áp dụng ${formatAdjustmentDateVN(
                      record?.appliedDate || ''
                    )}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng bảng chi tiết điều chỉnh đơn giá"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            {/* Product Picker in CREATE mode */}
            {mode === 'create' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="st-pa-drawer-product-search"
                    className="text-[11px] font-bold text-slate-700 uppercase tracking-tight"
                  >
                    1. Chọn Mã hàng từ Danh mục sản phẩm *
                  </label>
                  {selectedCatalogEntry && (
                    <button
                      type="button"
                      data-testid="st-pa-drawer-change-product-btn"
                      onClick={() => setIsProductPickerOpen((prev) => !prev)}
                      className="text-[11px] font-semibold text-[#14539E] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>
                        {isProductPickerOpen ? 'Thu gọn danh sách' : 'Đổi mã hàng'}
                      </span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="st-pa-drawer-product-search"
                    data-testid="st-pa-drawer-product-search"
                    type="text"
                    value={productSearchQuery}
                    onFocus={() => setIsProductPickerOpen(true)}
                    onChange={(e) => {
                      setProductSearchQuery(e.target.value);
                      setIsProductPickerOpen(true);
                    }}
                    placeholder={
                      selectedCatalogEntry
                        ? `Đã chọn: ${selectedCatalogEntry.product.product_code} — Gõ để tìm mã hàng khác...`
                        : 'Tìm theo Mã hàng, Tên hàng, Line, Khách hàng...'
                    }
                    className="w-full h-9 pl-8.5 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                {isProductPickerOpen && (
                  <div
                    data-testid="st-pa-drawer-product-list"
                    className="border border-slate-200 rounded-xl bg-white shadow-sm overflow-hidden"
                  >
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>
                        Hiển thị {filteredCatalogOptions.length} /{' '}
                        {catalogIndex.entries.length} sản phẩm trong Danh mục
                      </span>
                      <span>Bấm chọn 1 mã hàng</span>
                    </div>
                    {filteredCatalogOptions.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        Không tìm thấy sản phẩm khớp từ khóa "{productSearchQuery}".
                      </div>
                    ) : (
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {filteredCatalogOptions.map((entry) => {
                          const isSelected =
                            selectedCatalogEntry?.product.id ===
                            entry.product.id;
                          return (
                            <button
                              key={entry.product.id}
                              type="button"
                              data-testid={`st-pa-drawer-product-option-${entry.product.product_code}`}
                              onClick={() => handleSelectCatalogProduct(entry)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50/90 text-[#14539E]'
                                  : 'hover:bg-slate-50 text-slate-700'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-[#14539E]">
                                    {entry.product.product_code}
                                  </span>
                                  <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    {entry.product.line_name || '—'}
                                  </span>
                                  <span className="text-[10.5px] text-slate-500 truncate">
                                    {entry.product.customer_short_name || '—'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 truncate mt-0.5">
                                  {entry.product.product_name}
                                  {entry.product.specification
                                    ? ` · ${entry.product.specification}`
                                    : ''}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="block text-[10px] text-slate-400">
                                  Giá gốc A1
                                </span>
                                <span className="font-mono font-semibold text-slate-800">
                                  {entry.catalogUnitPrice !== null
                                    ? formatAdjustmentDecimalVN(
                                        entry.catalogUnitPrice
                                      )
                                    : 'Chưa có'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Locked Master Data Read-Only Card synced from Catalog */}
            <div
              data-testid="st-pa-drawer-master-card"
              className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-slate-600 uppercase tracking-tight inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-400" />
                  <span>Thông tin sản phẩm đồng bộ từ Danh mục (Chỉ đọc)</span>
                </span>
                {displayMaster.productCode !== '—' && (
                  <div className="inline-flex items-center gap-1 group/code">
                    <span className="font-mono text-xs font-bold text-[#14539E]">
                      {displayMaster.productCode}
                    </span>
                    <ProductCodeCopyButton
                      code={displayMaster.productCode}
                      iconSizeClass="w-3 h-3"
                      dataTestId={`st-pa-drawer-master-copy-${displayMaster.productCode}`}
                      onCopied={(code) =>
                        onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                      }
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-3 gap-y-2 text-xs">
                <div>
                  <span className="block text-[10px] text-slate-500">
                    Line
                  </span>
                  <input
                    type="text"
                    readOnly
                    value={displayMaster.line}
                    data-testid="st-pa-drawer-readonly-line"
                    aria-label="Line (đồng bộ từ Danh mục)"
                    className="w-full mt-0.5 px-2 py-1 text-xs font-semibold text-slate-700 bg-slate-100/90 border border-slate-200 rounded-md cursor-not-allowed focus:outline-none"
                  />
                </div>
                <div>
                  <span className="block text-[10px] text-slate-500">
                    Khách hàng
                  </span>
                  <input
                    type="text"
                    readOnly
                    value={displayMaster.customer}
                    data-testid="st-pa-drawer-readonly-customer"
                    aria-label="Khách hàng (đồng bộ từ Danh mục)"
                    className="w-full mt-0.5 px-2 py-1 text-xs font-semibold text-slate-700 bg-slate-100/90 border border-slate-200 rounded-md cursor-not-allowed focus:outline-none"
                  />
                </div>
                <div>
                  <span className="block text-[10px] text-slate-500">
                    Tên hàng
                  </span>
                  <input
                    type="text"
                    readOnly
                    value={displayMaster.productName}
                    title={displayMaster.productName}
                    data-testid="st-pa-drawer-readonly-name"
                    aria-label="Tên hàng (đồng bộ từ Danh mục)"
                    className="w-full mt-0.5 px-2 py-1 text-xs font-semibold text-slate-700 bg-slate-100/90 border border-slate-200 rounded-md cursor-not-allowed focus:outline-none truncate"
                  />
                </div>
                <div>
                  <span className="block text-[10px] text-slate-500">
                    Quy cách
                  </span>
                  <input
                    type="text"
                    readOnly
                    value={displayMaster.spec}
                    title={displayMaster.spec}
                    data-testid="st-pa-drawer-readonly-spec"
                    aria-label="Quy cách (đồng bộ từ Danh mục)"
                    className="w-full mt-0.5 px-2 py-1 text-xs font-medium text-slate-600 bg-slate-100/90 border border-slate-200 rounded-md cursor-not-allowed focus:outline-none truncate"
                  />
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                data-testid="st-pa-drawer-error"
                className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Version, Category, Applied Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="st-pa-drawer-version"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Phiên bản *
                  {mode === 'create' && activeProductCode && (
                    <span className="ml-1 font-normal text-slate-400">
                      (kế tiếp {suggestedPrevLabel})
                    </span>
                  )}
                </label>
                <input
                  id="st-pa-drawer-version"
                  data-testid="st-pa-drawer-version"
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="VD: A2, A3..."
                  className="w-full h-9 px-3 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <label
                  htmlFor="st-pa-drawer-category"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Hạng mục thay đổi *
                </label>
                <select
                  id="st-pa-drawer-category"
                  data-testid="st-pa-drawer-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as StPriceAdjustmentCategory)
                  }
                  className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                >
                  {categoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="st-pa-drawer-date"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Ngày áp dụng *
                </label>
                <input
                  id="st-pa-drawer-date"
                  data-testid="st-pa-drawer-date"
                  type="date"
                  value={appliedDate}
                  onChange={(e) => setAppliedDate(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>

            {/* Prices & Auto-calculated Change Rate */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="st-pa-drawer-old-price"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Đơn giá cũ *
                  {mode === 'create' && activeProductCode && (
                    <span className="ml-1 font-normal text-slate-400">
                      (từ {suggestedPrevLabel})
                    </span>
                  )}
                </label>
                <input
                  id="st-pa-drawer-old-price"
                  data-testid="st-pa-drawer-old-price"
                  type="number"
                  step="0.001"
                  min="0"
                  value={oldPriceStr}
                  onChange={(e) => setOldPriceStr(e.target.value)}
                  placeholder="0.000"
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <label
                  htmlFor="st-pa-drawer-new-price"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Đơn giá mới *
                </label>
                <input
                  id="st-pa-drawer-new-price"
                  data-testid="st-pa-drawer-new-price"
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={newPriceStr}
                  onChange={(e) => setNewPriceStr(e.target.value)}
                  placeholder="Nhập đơn giá mới..."
                  className="w-full h-9 px-3 text-xs font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <span className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tỷ lệ % thay đổi (tự tính)
                </span>
                <div
                  data-testid="st-pa-drawer-rate-preview"
                  className={`h-9 px-3 rounded-lg border flex items-center justify-between text-xs font-mono font-bold tabular-nums ${
                    previewIsDec
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : previewIsInc
                      ? 'bg-rose-50 border-rose-200 text-rose-600'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <span>
                    {formatAdjustmentPercentVN(previewRate, { signed: true })}
                  </span>
                  <span className="text-[10px] font-sans font-normal text-slate-500">
                    (Mới−Cũ)/Cũ
                  </span>
                </div>
              </div>
            </div>

            {/* Change Content */}
            <div>
              <label
                htmlFor="st-pa-drawer-content"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Nội dung thay đổi
              </label>
              <textarea
                id="st-pa-drawer-content"
                data-testid="st-pa-drawer-content"
                rows={3}
                value={changeContent}
                onChange={(e) => setChangeContent(e.target.value)}
                placeholder="Mô tả nội dung thay đổi quy trình / định mức ST..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] resize-y"
              />
            </div>

            {/* Vertical Version History Timeline (Mới -> Cũ) */}
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-bold text-slate-700 uppercase tracking-tight inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-[#14539E]" />
                  <span>
                    Lịch sử các phiên bản (Mới → Cũ)
                    {activeProductCode ? ` — ${activeProductCode}` : ''}
                  </span>
                </h3>
                {isLoadingHistory ? (
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Đang tải...</span>
                  </span>
                ) : versionHistory.length > 0 ? (
                  <span className="text-[10.5px] text-slate-400">
                    Bấm vào phiên bản A2+ để chuyển sửa
                  </span>
                ) : null}
              </div>

              {!activeProductCode ? (
                <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center text-xs text-slate-500">
                  Chọn một Mã hàng ở trên để xem mốc gốc A1 và toàn bộ lịch sử
                  điều chỉnh đơn giá.
                </div>
              ) : versionHistory.length === 0 ? (
                <div className="p-3.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-center text-xs text-slate-500">
                  Chưa có phiên bản điều chỉnh nào cho mã hàng{' '}
                  <strong className="font-mono text-slate-700">
                    {activeProductCode}
                  </strong>
                  .
                </div>
              ) : (
                <div
                  data-testid="st-pa-drawer-history-timeline"
                  className="relative pl-4 space-y-1.5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200"
                >
                  {versionHistory.map((ver) => {
                    const isBase = ver.versionNumber === 1;
                    const isCurrent =
                      mode === 'edit' && record && ver.id === record.id;
                    const dec = ver.changeRate < -0.001;
                    const inc = ver.changeRate > 0.001;
                    const hasContent =
                      Boolean(ver.changeContent) && ver.changeContent !== '—';

                    return (
                      <div
                        key={ver.id}
                        data-testid={`st-pa-drawer-history-item-${ver.version}`}
                        onClick={() => {
                          if (!isBase && !isCurrent) {
                            onSelectHistoryRecord(ver);
                          }
                        }}
                        className={`relative rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                          isCurrent
                            ? 'bg-blue-50/90 border-blue-300'
                            : isBase
                            ? 'bg-slate-50 border-slate-200 text-slate-600'
                            : 'bg-white border-slate-200 hover:border-blue-300 hover:bg-slate-50/80 cursor-pointer'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute -left-[13px] top-2.5 w-2.5 h-2.5 rounded-full border-2 border-white ${
                            isCurrent
                              ? 'bg-[#14539E]'
                              : isBase
                              ? 'bg-slate-400'
                              : dec
                              ? 'bg-emerald-500'
                              : inc
                              ? 'bg-rose-500'
                              : 'bg-slate-500'
                          }`}
                        />

                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10.5px] font-bold shrink-0 ${
                                isCurrent
                                  ? 'bg-[#14539E] text-white'
                                  : isBase
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {ver.version}
                            </span>
                            {isBase ? (
                              <span className="text-[11px] font-medium text-slate-500 truncate">
                                Mốc gốc Danh mục
                              </span>
                            ) : (
                              <span
                                className="text-[11px] font-medium text-slate-700 truncate"
                                title={ver.category}
                              >
                                {ver.category}
                              </span>
                            )}
                            {isCurrent && (
                              <span className="text-[10px] font-semibold text-[#14539E] shrink-0">
                                (Đang sửa)
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums shrink-0">
                            <span className="text-slate-500">
                              {formatAdjustmentDateVN(ver.appliedDate)}
                            </span>
                            <span className="text-slate-300">|</span>
                            {isBase ? (
                              <strong className="text-slate-800">
                                {formatAdjustmentDecimalVN(ver.newPrice)}
                              </strong>
                            ) : (
                              <>
                                <span className="text-slate-500">
                                  {formatAdjustmentDecimalVN(ver.oldPrice)}
                                </span>
                                <ArrowRight className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                <strong className="text-slate-900">
                                  {formatAdjustmentDecimalVN(ver.newPrice)}
                                </strong>
                                <span
                                  className={`font-bold ${
                                    dec
                                      ? 'text-emerald-700'
                                      : inc
                                      ? 'text-rose-600'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  (
                                  {formatAdjustmentPercentVN(ver.changeRate, {
                                    signed: true,
                                  })}
                                  )
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {hasContent && (
                          <div
                            title={ver.changeContent}
                            className="mt-0.5 text-[10.5px] text-slate-500 truncate leading-snug"
                          >
                            {ver.changeContent}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Drawer Footer */}
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              {mode === 'edit' && record && (
                <button
                  type="button"
                  data-testid="st-pa-drawer-delete-btn"
                  disabled={isSubmitting}
                  onClick={() => setIsDeleteConfirmOpen(true)}
                  className="h-9 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa bản ghi</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                data-testid="st-pa-drawer-save-btn"
                className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>
                  {mode === 'create' ? 'Lưu điều chỉnh' : 'Lưu thay đổi'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Delete Confirmation Overlay */}
      {isDeleteConfirmOpen && mode === 'edit' && record && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="st-pa-delete-confirm-title"
          data-testid="st-pa-delete-confirm-dialog"
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/55 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div className="space-y-1">
                <h3
                  id="st-pa-delete-confirm-title"
                  className="text-sm font-bold text-slate-900"
                >
                  Xác nhận xóa bản ghi điều chỉnh
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bạn có chắc chắn muốn xóa phiên bản{' '}
                  <strong className="font-mono text-slate-900">
                    {record.version}
                  </strong>{' '}
                  của mã hàng{' '}
                  <strong className="font-mono text-[#14539E]">
                    {record.productCode}
                  </strong>{' '}
                  không? Thao tác này không thể hoàn tác.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmitting}
                data-testid="st-pa-delete-cancel-btn"
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                data-testid="st-pa-delete-confirm-btn"
                onClick={() => void handleConfirmDelete()}
                className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
