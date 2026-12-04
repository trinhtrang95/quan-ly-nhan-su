import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  Loader2,
  Package,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import {
  formatNumberVN,
  formatStDateVN,
  getLocalIsoDateToday,
  StCustomer,
  StLine,
  StNewProductStatus,
  StProduct,
  StProductWithStatus,
} from '../../utils/stWorkLogic';
import {
  parsePastedNewProductLines,
  PasteDateTargetField,
} from '../../utils/stNewProductPasteLogic';
import {
  batchCreateAndUpsertFromPaste,
  createStCustomer,
  createStLine,
  createStProductWithInitialStatus,
  uploadImageToHrBucket,
} from '../../services/stWorkService';

export interface StNewProductQuickCreateModalProps {
  isOpen: boolean;
  lines: StLine[];
  customers: StCustomer[];
  existingProductCodes: Set<string>;
  productsWithStatus?: StProductWithStatus[];
  onClose: () => void;
  onCreated: (product: StProduct, status: StNewProductStatus) => void;
  onLinesAndCustomersSynced?: (payload: {
    lines?: StLine[];
    customers?: StCustomer[];
  }) => void;
  onRefresh: () => Promise<void>;
  onOpenImport?: () => void;
  onShowToast?: (message: string) => void;
}

type QuickCreateModalMode = 'single' | 'paste';

export const StNewProductQuickCreateModal: React.FC<
  StNewProductQuickCreateModalProps
> = ({
  isOpen,
  lines,
  customers,
  existingProductCodes,
  productsWithStatus = [],
  onClose,
  onCreated,
  onLinesAndCustomersSynced,
  onRefresh,
  onOpenImport,
  onShowToast,
}) => {
  const [mode, setMode] = useState<QuickCreateModalMode>('single');
  // Section 1: st_products fields
  const [lineName, setLineName] = useState<string>('');
  const [customerShort, setCustomerShort] = useState<string>('');
  const [productCode, setProductCode] = useState<string>('');
  const [productName, setProductName] = useState<string>('');
  const [specification, setSpecification] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [isUploadingImg, setIsUploadingImg] = useState<boolean>(false);

  // Section 2: st_new_product_status fields
  const [hasProcessErp, setHasProcessErp] = useState<boolean>(true);
  const [processErpDate, setProcessErpDate] = useState<string>(() =>
    getLocalIsoDateToday()
  );
  const [notes, setNotes] = useState<string>('');

  // Batch paste mode state
  const [pasteText, setPasteText] = useState<string>('');
  const [pasteDateTarget, setPasteDateTarget] =
    useState<PasteDateTargetField>('process_erp_date');
  const [pasteRowEdits, setPasteRowEdits] = useState<
    Record<number, { productName?: string; specification?: string }>
  >({});

  // Form submission & validation
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Quick-add Line sub-modal
  const [quickLineOpen, setQuickLineOpen] = useState<boolean>(false);
  const [quickLineName, setQuickLineName] = useState<string>('');
  const [quickLineDesc, setQuickLineDesc] = useState<string>('');
  const [isSavingLine, setIsSavingLine] = useState<boolean>(false);

  // Quick-add Customer sub-modal
  const [quickCustOpen, setQuickCustOpen] = useState<boolean>(false);
  const [quickCustShort, setQuickCustShort] = useState<string>('');
  const [quickCustFull, setQuickCustFull] = useState<string>('');
  const [isSavingCust, setIsSavingCust] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode('single');
    setLineName((prev) => prev || lines[0]?.name || '');
    setCustomerShort((prev) => prev || customers[0]?.short_name || '');
    setProductCode('');
    setProductName('');
    setSpecification('');
    setImageUrl('');
    setHasProcessErp(true);
    setProcessErpDate(getLocalIsoDateToday());
    setNotes('');
    setPasteText('');
    setPasteDateTarget('process_erp_date');
    setPasteRowEdits({});
    setFormError(null);
  }, [isOpen, lines, customers]);

  const effectiveLine = lineName || lines[0]?.name || '';
  const effectiveCustomer = customerShort || customers[0]?.short_name || '';

  const parsedPaste = useMemo(
    () =>
      parsePastedNewProductLines(pasteText, {
        existingItems: productsWithStatus,
        defaultLineName: effectiveLine,
        defaultCustomerShortName: effectiveCustomer,
      }),
    [pasteText, productsWithStatus, effectiveLine, effectiveCustomer]
  );

  if (!isOpen) return null;

  const handleUploadImage = async (file: File) => {
    setIsUploadingImg(true);
    try {
      const publicUrl = await uploadImageToHrBucket(file, 'st-products');
      setImageUrl(publicUrl);
      onShowToast?.('Đã nén và tải ảnh sản phẩm lên hệ thống.');
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsUploadingImg(false);
    }
  };

  const handleSaveQuickLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickLineName.trim()) {
      onShowToast?.('Vui lòng nhập tên Line.');
      return;
    }
    setIsSavingLine(true);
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
      setLineName(created.name);
      setQuickLineName('');
      setQuickLineDesc('');
      setQuickLineOpen(false);
      onShowToast?.(`Đã thêm nhanh Line "${created.name}".`);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsSavingLine(false);
    }
  };

  const handleSaveQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustShort.trim()) {
      onShowToast?.('Vui lòng nhập Tên viết tắt của khách hàng.');
      return;
    }
    setIsSavingCust(true);
    try {
      const created = await createStCustomer({
        short_name: quickCustShort.trim(),
        full_name: quickCustFull.trim() || quickCustShort.trim(),
        notes: null,
      });
      onLinesAndCustomersSynced?.({ customers: [created] });
      await onRefresh();
      setCustomerShort(created.short_name);
      setQuickCustShort('');
      setQuickCustFull('');
      setQuickCustOpen(false);
      onShowToast?.(`Đã thêm nhanh Khách hàng "${created.short_name}".`);
    } catch (err) {
      onShowToast?.(getFriendlyErrorMessage(err));
    } finally {
      setIsSavingCust(false);
    }
  };

  const handleBatchPasteSubmit = async () => {
    if (isSaving) return;

    const validRows = parsedPaste.rows.filter((r) => r.status === 'valid_a1');
    if (validRows.length === 0) {
      setFormError(
        'Chưa có dòng phiên bản A1 hợp lệ nào để lưu. Vui lòng dán dữ liệu từ Excel/ERP.'
      );
      return;
    }

    const needsDefaults = validRows.some((r) => !r.existsInCatalog);
    if (needsDefaults && !effectiveLine) {
      setFormError('Vui lòng chọn hoặc thêm Line mặc định cho mã hàng mới.');
      return;
    }
    if (needsDefaults && !effectiveCustomer) {
      setFormError('Vui lòng chọn hoặc thêm Khách hàng mặc định cho mã hàng mới.');
      return;
    }

    const payloadRows = validRows.map((row) => {
      const edit = pasteRowEdits[row.rowNumber];
      const finalName = !row.existsInCatalog
        ? (edit?.productName ?? row.productName).trim() || row.productCode
        : row.productName;
      const finalSpec = !row.existsInCatalog
        ? (edit?.specification ?? row.specification).trim()
        : row.specification;
      return {
        productCode: row.productCode,
        productName: finalName,
        specification: finalSpec,
        lineName: row.existsInCatalog ? row.lineName : effectiveLine,
        customerShortName: row.existsInCatalog
          ? row.customerShortName
          : effectiveCustomer,
        existingProductId: row.existingProduct ? row.existingProduct.id : null,
        existingStatus: row.existingStatus,
        isoDate: row.isoDate || getLocalIsoDateToday(),
      };
    });

    setFormError(null);
    setIsSaving(true);
    try {
      const result = await batchCreateAndUpsertFromPaste({
        rows: payloadRows,
        dateTargetField: pasteDateTarget,
      });

      onLinesAndCustomersSynced?.({
        lines: result.syncedLines,
        customers: result.syncedCustomers,
      });
      await onRefresh();
      onShowToast?.(
        `Đã lưu ${formatNumberVN(
          result.updatedStatusesCount
        )} mã đơn giá mới (A1)${
          result.createdProductsCount > 0
            ? ` — thêm mới ${formatNumberVN(
                result.createdProductsCount
              )} mã vào Danh mục sản phẩm`
            : ''
        }.`
      );
      onClose();
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setFormError(msg);
      onShowToast?.(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (mode === 'paste') {
      await handleBatchPasteSubmit();
      return;
    }

    const cleanCode = productCode.trim();
    const cleanName = productName.trim();
    if (!effectiveLine) {
      setFormError('Vui lòng chọn hoặc nhấn "+" để thêm Line sản xuất.');
      return;
    }
    if (!effectiveCustomer) {
      setFormError('Vui lòng chọn hoặc nhấn "+" để thêm Khách hàng.');
      return;
    }
    if (!cleanCode) {
      setFormError('Vui lòng nhập Mã hàng.');
      return;
    }
    if (!cleanName) {
      setFormError('Vui lòng nhập Tên hàng.');
      return;
    }
    if (existingProductCodes.has(cleanCode.toLowerCase())) {
      setFormError(`Mã hàng "${cleanCode}" đã tồn tại trong Danh mục sản phẩm.`);
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      const result = await createStProductWithInitialStatus({
        line_name: effectiveLine,
        customer_short_name: effectiveCustomer,
        product_code: cleanCode,
        product_name: cleanName,
        specification: specification.trim(),
        image_url: imageUrl.trim() || null,
        has_process_erp: hasProcessErp,
        process_erp_date: hasProcessErp
          ? processErpDate || getLocalIsoDateToday()
          : processErpDate || null,
        notes: notes.trim() || null,
      });

      onLinesAndCustomersSynced?.({
        lines: result.syncedLines,
        customers: result.syncedCustomers,
      });
      onCreated(result.product, result.status);
      await onRefresh();
      onShowToast?.(
        `Đã thêm mã hàng "${result.product.product_code}" và đồng bộ sang Danh mục sản phẩm.`
      );
      onClose();
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setFormError(msg);
      onShowToast?.(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thêm mã hàng mới"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && !isSaving) {
            onClose();
          }
        }}
        className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-4"
      >
        <form
          data-testid="st-quick-create-modal"
          onSubmit={handleSubmit}
          className={`w-full ${
            mode === 'paste' ? 'max-w-6xl' : 'max-w-2xl'
          } bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] transition-[max-width] duration-150`}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex items-start justify-between gap-2 bg-slate-50/80 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-[#14539E] inline-flex items-center justify-center shrink-0">
                  {mode === 'paste' ? (
                    <ClipboardPaste className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#14539E]">
                    {mode === 'paste'
                      ? 'Thêm mã hàng mới — Dán văn bản hàng loạt (Excel / ERP)'
                      : 'Thêm mã hàng mới'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {mode === 'paste'
                      ? 'Tự động lọc phiên bản A1 đưa vào Đơn giá mới, bỏ qua A2+ và tự động đồng bộ mã mới vào Danh mục sản phẩm'
                      : 'Lưu đồng thời vào Danh mục sản phẩm và bảng tiến độ Đơn giá mới'}
                  </p>
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              aria-label="Đóng cửa sổ thêm mã hàng mới"
              className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-4 overflow-y-auto space-y-4 text-xs">
            {formError && (
              <div
                data-testid="st-quick-create-error"
                className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
              >
                {formError}
              </div>
            )}

            {mode === 'single' ? (
              <>

            {/* Section 1: Thông tin danh mục sản phẩm (st_products) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Package className="w-3.5 h-3.5 text-[#14539E]" />
                <span>1. Thông tin danh mục sản phẩm</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Line + Quick Add */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Line sản xuất <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      data-testid="st-quick-create-line"
                      value={effectiveLine}
                      onChange={(e) => setLineName(e.target.value)}
                      aria-label="Chọn Line sản xuất"
                      className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                    >
                      {lines.length === 0 ? (
                        <option value="">-- Chưa có Line --</option>
                      ) : (
                        lines.map((l) => (
                          <option key={l.id} value={l.name}>
                            {l.name}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      data-testid="st-quick-create-add-line-btn"
                      onClick={() => setQuickLineOpen(true)}
                      title="Thêm nhanh Line mới"
                      aria-label="Thêm nhanh Line mới"
                      className="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:border-[#14539E] text-[#14539E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Khách hàng + Quick Add */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Khách hàng <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      data-testid="st-quick-create-customer"
                      value={effectiveCustomer}
                      onChange={(e) => setCustomerShort(e.target.value)}
                      aria-label="Chọn Khách hàng"
                      className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                    >
                      {customers.length === 0 ? (
                        <option value="">-- Chưa có Khách hàng --</option>
                      ) : (
                        customers.map((c) => (
                          <option key={c.id} value={c.short_name}>
                            {c.short_name}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      data-testid="st-quick-create-add-customer-btn"
                      onClick={() => setQuickCustOpen(true)}
                      title="Thêm nhanh Khách hàng mới"
                      aria-label="Thêm nhanh Khách hàng mới"
                      className="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:border-[#14539E] text-[#14539E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Mã hàng * */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Mã hàng <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="st-quick-create-code"
                    value={productCode}
                    onChange={(e) => setProductCode(e.target.value)}
                    placeholder="VD: 2026-ST-001"
                    className="w-full h-8 px-2.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                {/* Tên hàng * */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tên hàng <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="st-quick-create-name"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Nhập tên sản phẩm..."
                    className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Quy cách */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Quy cách
                  </label>
                  <input
                    type="text"
                    data-testid="st-quick-create-spec"
                    value={specification}
                    onChange={(e) => setSpecification(e.target.value)}
                    placeholder="VD: SUS304 1.2T"
                    className="w-full h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                {/* URL ảnh / Tải ảnh lên */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Hình ảnh sản phẩm
                  </label>
                  <div className="flex items-center gap-1.5">
                    {imageUrl && (
                      <div className="w-8 h-8 rounded-lg border border-slate-300 overflow-hidden bg-white shrink-0">
                        <img
                          src={imageUrl}
                          alt="Preview"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <input
                      type="text"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="URL ảnh hoặc tải ảnh lên..."
                      aria-label="URL ảnh sản phẩm mới"
                      className="flex-1 min-w-0 h-8 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                    />
                    <label
                      title="Tải ảnh từ máy tính"
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:border-[#14539E] text-slate-700 hover:text-[#14539E] inline-flex items-center gap-1 cursor-pointer shrink-0 font-medium"
                    >
                      {isUploadingImg ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Tải lên</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingImg}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadImage(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Thông tin quy trình ban đầu (st_new_product_status) */}
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-3.5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>2. Thông tin quy trình ban đầu</span>
              </div>

              <div className="rounded-lg border border-emerald-200/80 bg-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="st-quick-create-erp-check"
                    checked={hasProcessErp}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setHasProcessErp(checked);
                      setProcessErpDate((prev) =>
                        checked ? prev || getLocalIsoDateToday() : ''
                      );
                    }}
                    className="w-4 h-4 accent-[#14539E] rounded cursor-pointer"
                  />
                  <span>Đã có Quy trình ERP</span>
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">
                    Ngày tạo QT:
                  </span>
                  <input
                    type="date"
                    data-testid="st-quick-create-erp-date"
                    value={processErpDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProcessErpDate(val);
                      if (val) setHasProcessErp(true);
                    }}
                    aria-label="Ngày tạo QT ban đầu"
                    className="h-8 w-36 px-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Ghi chú
                </label>
                <textarea
                  rows={2}
                  data-testid="st-quick-create-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Nhập ghi chú xử lý ban đầu (nếu có)..."
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] resize-none"
                />
              </div>
            </div>
              </>
            ) : (
              /* Batch Paste Mode */
              <div data-testid="st-quick-create-paste-panel" className="space-y-3.5">
                {/* 1. Ô nhập liệu lớn (textarea) */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label
                      htmlFor="st-paste-textarea"
                      className="font-semibold text-slate-800"
                    >
                      Dán dữ liệu copy từ Excel / ERP (4 cột cách nhau bằng Tab)
                    </label>
                    {pasteText && (
                      <button
                        type="button"
                        onClick={() => {
                          setPasteText('');
                          setPasteRowEdits({});
                          setFormError(null);
                        }}
                        className="text-[11px] font-medium text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Xóa nội dung</span>
                      </button>
                    )}
                  </div>
                  <textarea
                    id="st-paste-textarea"
                    data-testid="st-paste-textarea"
                    rows={5}
                    value={pasteText}
                    onChange={(e) => {
                      setPasteText(e.target.value);
                      setPasteRowEdits({});
                      if (formError) setFormError(null);
                    }}
                    placeholder={
                      'Định dạng: [Mã hàng]  [Tên hàng / Quy cách]  [Phiên bản (A1, A2...)]  [Ngày (DD-MM-YYYY)]\nVí dụ:\n1421190-A01\tL55S8_FVD_COIL EED1412V\tA1\t04-12-2026\nDY-2045-B02\tDY24 CHOKE 220UH\tA2\t04-12-2026'
                    }
                    className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] resize-y leading-relaxed"
                  />
                </div>

                {/* 2. Tùy chọn mặc định & Ánh xạ cột 4 */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                  {/* Line mặc định */}
                  <div className="lg:col-span-3">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Line mặc định (mã mới)
                    </label>
                    <div className="flex items-center gap-1">
                      <select
                        data-testid="st-paste-default-line"
                        value={effectiveLine}
                        onChange={(e) => setLineName(e.target.value)}
                        aria-label="Line mặc định cho mã hàng mới"
                        className="flex-1 min-w-0 h-8 px-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                      >
                        {lines.length === 0 ? (
                          <option value="">-- Chưa có Line --</option>
                        ) : (
                          lines.map((l) => (
                            <option key={l.id} value={l.name}>
                              {l.name}
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => setQuickLineOpen(true)}
                        title="Thêm nhanh Line mới"
                        aria-label="Thêm nhanh Line mới"
                        className="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:border-[#14539E] text-[#14539E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Khách hàng mặc định */}
                  <div className="lg:col-span-3">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Khách hàng mặc định (mã mới)
                    </label>
                    <div className="flex items-center gap-1">
                      <select
                        data-testid="st-paste-default-customer"
                        value={effectiveCustomer}
                        onChange={(e) => setCustomerShort(e.target.value)}
                        aria-label="Khách hàng mặc định cho mã hàng mới"
                        className="flex-1 min-w-0 h-8 px-2 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                      >
                        {customers.length === 0 ? (
                          <option value="">-- Chưa có KH --</option>
                        ) : (
                          customers.map((c) => (
                            <option key={c.id} value={c.short_name}>
                              {c.short_name}
                            </option>
                          ))
                        )}
                      </select>
                      <button
                        type="button"
                        onClick={() => setQuickCustOpen(true)}
                        title="Thêm nhanh Khách hàng mới"
                        aria-label="Thêm nhanh Khách hàng mới"
                        className="w-8 h-8 rounded-lg bg-white border border-slate-300 hover:border-[#14539E] text-[#14539E] inline-flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Ánh xạ Cột 4 (Ngày) */}
                  <div className="lg:col-span-6">
                    <span className="block font-semibold text-slate-700 mb-1.5">
                      Ánh xạ Cột 4 (Ngày) vào cột tiến độ:
                    </span>
                    <div className="flex flex-wrap items-center gap-3 h-8">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-800 font-medium">
                        <input
                          type="radio"
                          name="st-paste-date-target"
                          value="process_erp_date"
                          data-testid="st-paste-target-erp"
                          checked={pasteDateTarget === 'process_erp_date'}
                          onChange={() => setPasteDateTarget('process_erp_date')}
                          className="accent-[#14539E] cursor-pointer"
                        />
                        <span>Ngày tạo QT (Quy trình ERP)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-800 font-medium">
                        <input
                          type="radio"
                          name="st-paste-date-target"
                          value="price_applied_at"
                          data-testid="st-paste-target-st"
                          checked={pasteDateTarget === 'price_applied_at'}
                          onChange={() => setPasteDateTarget('price_applied_at')}
                          className="accent-[#14539E] cursor-pointer"
                        />
                        <span>Ngày áp dụng ST</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* 3. Bảng xem trước thông minh (Auto-Filter A1 Preview) */}
                {parsedPaste.rows.length > 0 && (
                  <div className="space-y-2">
                    <div
                      data-testid="st-paste-summary"
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50/70 border border-blue-200/80 text-[11.5px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-700">
                        <span>
                          Tổng dán:{' '}
                          <strong className="text-slate-900">
                            {formatNumberVN(parsedPaste.summary.totalRows)} dòng
                          </strong>
                        </span>
                        <span className="text-slate-400">•</span>
                        <span>
                          Hợp lệ (A1):{' '}
                          <strong className="text-emerald-700">
                            {formatNumberVN(parsedPaste.summary.validA1Count)} mã
                          </strong>
                        </span>
                        <span className="text-slate-400">•</span>
                        <span>
                          Tự động bỏ qua (A2+):{' '}
                          <strong className="text-amber-700">
                            {formatNumberVN(parsedPaste.summary.skippedVersionCount)} dòng
                          </strong>
                        </span>
                        {parsedPaste.summary.invalidCount > 0 && (
                          <>
                            <span className="text-slate-400">•</span>
                            <span className="text-rose-700 inline-flex items-center gap-1 font-semibold">
                              <AlertTriangle className="w-3 h-3" />
                              Lỗi: {formatNumberVN(parsedPaste.summary.invalidCount)} dòng
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <span>
                          Mã mới: <strong className="text-slate-700">{parsedPaste.summary.newCatalogCount}</strong>
                        </span>
                        <span className="text-slate-400">•</span>
                        <span>
                          Đã có DM: <strong className="text-slate-700">{parsedPaste.summary.existingCatalogCount}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                      <div className="max-h-[260px] overflow-auto">
                        <table
                          data-testid="st-paste-preview-table"
                          className="w-full min-w-[820px] border-collapse text-left text-[11.5px]"
                        >
                          <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-600 uppercase border-b border-slate-200">
                            <tr>
                              <th className="px-2 py-2 w-10 text-center border-r border-slate-200">
                                #
                              </th>
                              <th className="px-2.5 py-2 w-36 border-r border-slate-200">
                                Mã hàng (Cột 1)
                              </th>
                              <th className="px-2 py-2 w-24 border-r border-slate-200">
                                Line / KH
                              </th>
                              <th className="px-2.5 py-2 min-w-[190px] border-r border-slate-200">
                                Tên hàng
                              </th>
                              <th className="px-2.5 py-2 min-w-[170px] border-r border-slate-200">
                                Quy cách
                              </th>
                              <th className="px-2 py-2 w-14 text-center border-r border-slate-200">
                                PB
                              </th>
                              <th className="px-2 py-2 w-24 text-center border-r border-slate-200">
                                Ngày
                              </th>
                              <th className="px-2.5 py-2 min-w-[175px]">
                                Trạng thái lọc
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {parsedPaste.rows.map((row) => {
                              const isValidA1 = row.status === 'valid_a1';
                              const isSkipped = row.status === 'skipped_version';
                              const edit = pasteRowEdits[row.rowNumber];
                              const displayName = edit?.productName ?? row.productName;
                              const displaySpec = edit?.specification ?? row.specification;

                              return (
                                <tr
                                  key={row.rowNumber}
                                  data-testid={`st-paste-row-${row.rowNumber}`}
                                  className={
                                    isValidA1
                                      ? 'bg-white hover:bg-blue-50/30'
                                      : isSkipped
                                      ? 'bg-amber-50/45 text-slate-500'
                                      : 'bg-rose-50/55 text-rose-800'
                                  }
                                >
                                  <td className="px-2 py-2 text-center font-mono text-slate-500 border-r border-slate-100">
                                    {row.rowNumber}
                                  </td>
                                  <td className="px-2.5 py-2 border-r border-slate-100">
                                    <div className="flex flex-col gap-0.5">
                                      <span
                                        className={`font-mono font-bold ${
                                          isValidA1 ? 'text-slate-900' : 'text-slate-500'
                                        }`}
                                      >
                                        {row.productCode || '—'}
                                      </span>
                                      {row.productCode && (isValidA1 || row.existsInCatalog) && (
                                        <span
                                          className={`inline-flex self-start px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                            row.existsInCatalog
                                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                              : 'bg-blue-50 text-[#14539E] border border-blue-200'
                                          }`}
                                        >
                                          {row.existsInCatalog
                                            ? 'Đã có trong DM'
                                            : 'Mã mới'}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-2 py-2 border-r border-slate-100 text-[11px] whitespace-nowrap">
                                    {isValidA1 || row.existsInCatalog ? (
                                      <>
                                        <div className="font-semibold text-slate-700">
                                          {row.lineName || '—'}
                                        </div>
                                        <div className="text-slate-500">
                                          {row.customerShortName || '—'}
                                        </div>
                                      </>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </td>
                                  <td className="px-2 py-1.5 border-r border-slate-100">
                                    {isValidA1 && !row.existsInCatalog ? (
                                      <input
                                        type="text"
                                        aria-label={`Tên hàng dòng ${row.rowNumber}`}
                                        value={displayName}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setPasteRowEdits((prev) => ({
                                            ...prev,
                                            [row.rowNumber]: {
                                              ...prev[row.rowNumber],
                                              productName: val,
                                            },
                                          }));
                                        }}
                                        className="w-full h-7 px-2 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14539E]"
                                      />
                                    ) : (
                                      <span className="text-slate-700">
                                        {displayName || '—'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-2 py-1.5 border-r border-slate-100">
                                    {isValidA1 && !row.existsInCatalog ? (
                                      <input
                                        type="text"
                                        aria-label={`Quy cách dòng ${row.rowNumber}`}
                                        value={displaySpec}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setPasteRowEdits((prev) => ({
                                            ...prev,
                                            [row.rowNumber]: {
                                              ...prev[row.rowNumber],
                                              specification: val,
                                            },
                                          }));
                                        }}
                                        className="w-full h-7 px-2 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-[#14539E]"
                                      />
                                    ) : (
                                      <span className="text-slate-600">
                                        {displaySpec || '—'}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-2 py-2 text-center border-r border-slate-100 font-mono">
                                    <span
                                      className={`inline-block px-1.5 py-0.5 rounded text-[10.5px] font-bold ${
                                        isValidA1
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : isSkipped
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-rose-100 text-rose-700'
                                      }`}
                                    >
                                      {row.versionRaw || '—'}
                                    </span>
                                  </td>
                                  <td className="px-2 py-2 text-center font-mono text-[11px] border-r border-slate-100 whitespace-nowrap">
                                    {row.isoDate
                                      ? formatStDateVN(row.isoDate)
                                      : row.dateRaw || '—'}
                                  </td>
                                  <td className="px-2.5 py-2 text-[11px]">
                                    {isValidA1 ? (
                                      <span className="text-emerald-700 font-semibold">
                                        {row.existsInCatalog
                                          ? 'Hợp lệ (A1) • Cập nhật tiến độ'
                                          : 'Hợp lệ (A1) • Tạo mới & tiến độ'}
                                      </span>
                                    ) : isSkipped ? (
                                      <span className="text-amber-800 font-medium">
                                        {row.skipOrErrorReason}
                                      </span>
                                    ) : (
                                      <span className="text-rose-700 font-medium">
                                        {row.skipOrErrorReason}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              {onOpenImport && (
                <button
                  type="button"
                  disabled={isSaving}
                  data-testid="st-quick-create-import-btn"
                  onClick={() => {
                    onClose();
                    onOpenImport();
                  }}
                  className="h-9 px-3 rounded-lg border border-[#14539E]/35 bg-white hover:bg-[#14539E] text-[#14539E] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Nhập từ file</span>
                </button>
              )}
              <button
                type="button"
                disabled={isSaving}
                data-testid="st-quick-create-paste-toggle-btn"
                onClick={() => {
                  setFormError(null);
                  setMode((prev) => (prev === 'single' ? 'paste' : 'single'));
                }}
                className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                  mode === 'paste'
                    ? 'border-[#14539E] bg-[#14539E] text-white'
                    : 'border-[#14539E]/35 bg-white hover:bg-[#14539E] text-[#14539E] hover:text-white'
                }`}
              >
                {mode === 'paste' ? (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nhập từng mã</span>
                  </>
                ) : (
                  <>
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Dán văn bản (Paste)</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50"
              >
                Hủy
              </button>
              {mode === 'paste' ? (
                <button
                  type="submit"
                  disabled={isSaving || parsedPaste.summary.validA1Count === 0}
                  data-testid="st-paste-save-btn"
                  className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Lưu {formatNumberVN(parsedPaste.summary.validA1Count)} mã đơn giá mới (A1)
                  </span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSaving}
                  data-testid="st-quick-create-save-btn"
                  className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Lưu mã hàng mới</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* Quick-add Line Modal */}
      {quickLineOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thêm nhanh Line mới"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              if (!isSavingLine) setQuickLineOpen(false);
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
                disabled={isSavingLine}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isSavingLine && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Lưu Line</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick-add Customer Modal */}
      {quickCustOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Thêm nhanh Khách hàng mới"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              e.stopPropagation();
              if (!isSavingCust) setQuickCustOpen(false);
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
                disabled={isSavingCust}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isSavingCust && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Lưu Khách hàng</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
