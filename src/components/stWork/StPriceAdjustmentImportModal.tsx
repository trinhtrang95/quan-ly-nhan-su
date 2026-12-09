import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Tags,
  Upload,
  X,
} from 'lucide-react';
import { formatNumberVN } from '../../utils/errorAndSecurityService';
import { StNewProductStatus, StProduct } from '../../utils/stWorkLogic';
import {
  batchUpsertStPriceAdjustments,
  StPriceAdjustment,
  UpsertStPriceAdjustmentInput,
} from '../../services/stWorkService';
import {
  computePriceChangeRatePercent,
  formatAdjustmentDateVN,
  formatAdjustmentDecimalVN,
  formatAdjustmentPercentVN,
  roundAdjustmentPrice,
  roundAdjustmentRate,
  ST_PRICE_ADJUSTMENT_CATEGORIES,
} from '../../utils/stPriceAdjustmentsLogic';
import {
  analyzePriceAdjustmentImportWorkbooks,
  buildSmartMergedAdjustmentUpsertInputs,
  extractDetailedImportErrorMessage,
  PriceAdjustmentImportAnalysisResult,
  PriceAdjustmentImportDedupeMode,
  PriceAdjustmentPreviewItem,
} from '../../utils/stPriceAdjustmentLogic';

export interface StPriceAdjustmentImportModalProps {
  isOpen: boolean;
  products: ReadonlyArray<StProduct>;
  newProductStatuses: ReadonlyArray<StNewProductStatus>;
  existingAdjustments: ReadonlyArray<StPriceAdjustment>;
  categories: ReadonlyArray<string>;
  currentUserName?: string | null;
  onClose: () => void;
  onImportSuccess: (savedRows: StPriceAdjustment[]) => Promise<void> | void;
}

export const StPriceAdjustmentImportModal: React.FC<
  StPriceAdjustmentImportModalProps
> = ({
  isOpen,
  products,
  newProductStatuses,
  existingAdjustments,
  categories,
  currentUserName = null,
  onClose,
  onImportSuccess,
}) => {
  const categoryOptions = useMemo(
    () =>
      categories.length > 0
        ? [...categories]
        : [...ST_PRICE_ADJUSTMENT_CATEGORIES],
    [categories]
  );

  const [step, setStep] = useState<1 | 2>(1);
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [dedupeMode, setDedupeMode] =
    useState<PriceAdjustmentImportDedupeMode>('per_version');

  const [file1, setFile1] = useState<File | null>(null);
  const [file2, setFile2] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [analysisResult, setAnalysisResult] =
    useState<PriceAdjustmentImportAnalysisResult | null>(null);
  const [previewItems, setPreviewItems] = useState<
    PriceAdjustmentPreviewItem[]
  >([]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState<string>(
    () => categoryOptions[0] || 'Thay đổi định kỳ'
  );

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setFromDate('');
    setToDate('');
    setDedupeMode('per_version');
    setFile1(null);
    setFile2(null);
    setAnalysisResult(null);
    setPreviewItems([]);
    setSelectedKeys(new Set());
    setBulkCategory(categoryOptions[0] || 'Thay đổi định kỳ');
    setErrorMessage(null);
    setIsAnalyzing(false);
    setIsSaving(false);
  }, [isOpen, categoryOptions]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isAnalyzing && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isAnalyzing, isSaving, onClose]);

  const selectableItems = useMemo(
    () => previewItems.filter((i) => i.importAction !== 'skip_existing'),
    [previewItems]
  );

  const itemsToSave = useMemo(
    () =>
      previewItems.filter(
        (i) => i.importAction !== 'skip_existing' && selectedKeys.has(i.key)
      ),
    [previewItems, selectedKeys]
  );

  const liveSummary = useMemo(() => {
    const total = previewItems.length;
    const insertItems = previewItems.filter(
      (i) => i.importAction === 'insert'
    );
    const insertCount = insertItems.length;
    const insertA1Count = insertItems.filter((i) => i.versionNum === 1).length;
    const insertA2PlusCount = insertItems.filter(
      (i) => i.versionNum >= 2
    ).length;
    const skippedExistingCount = previewItems.filter(
      (i) => i.importAction === 'skip_existing'
    ).length;
    const updateCount = previewItems.filter(
      (i) => i.importAction === 'update'
    ).length;
    const waitingForFile2Count = previewItems.filter(
      (i) => i.waitingForFile2
    ).length;
    const smartMergedCount = previewItems.filter(
      (i) =>
        i.importAction !== 'skip_existing' &&
        (i.preservedExistingMetadata || i.preservedExistingPrices)
    ).length;
    const missingOldPriceCount = previewItems.filter(
      (i) => i.importAction !== 'skip_existing' && i.missingOldPrice
    ).length;
    const notInCatalogCount = previewItems.filter((i) => i.notInCatalog).length;
    return {
      total,
      insertCount,
      insertA1Count,
      insertA2PlusCount,
      skippedExistingCount,
      updateCount,
      waitingForFile2Count,
      smartMergedCount,
      missingOldPriceCount,
      notInCatalogCount,
    };
  }, [previewItems]);

  if (!isOpen) return null;

  const handleAnalyze = async () => {
    setErrorMessage(null);
    const cleanFrom = fromDate.trim();
    const cleanTo = toDate.trim();
    if (cleanFrom && cleanTo && cleanFrom > cleanTo) {
      setErrorMessage('Từ ngày không được lớn hơn Đến ngày.');
      return;
    }
    if (!file1 && !file2) {
      setErrorMessage(
        'Vui lòng tải lên ít nhất 1 file Excel (File 1 hoặc File 2).'
      );
      return;
    }

    setIsAnalyzing(true);
    try {
      const [buf1, buf2] = await Promise.all([
        file1 ? file1.arrayBuffer() : Promise.resolve(null),
        file2 ? file2.arrayBuffer() : Promise.resolve(null),
      ]);
      const result = analyzePriceAdjustmentImportWorkbooks({
        file1Buffer: buf1,
        file2Buffer: buf2,
        fromDate: cleanFrom,
        toDate: cleanTo,
        dedupeMode,
        products,
        newProductStatuses,
        existingAdjustments,
        defaultCategory: bulkCategory,
      });

      if (result.file1Meta && result.file1Meta.missingRequiredColumns.length > 0) {
        setErrorMessage(
          `File 1 thiếu cột bắt buộc ở Hàng 1: ${result.file1Meta.missingRequiredColumns.join(
            ', '
          )}.`
        );
        return;
      }

      if (result.file2Meta && result.file2Meta.missingRequiredColumns.length > 0) {
        setErrorMessage(
          `File 2 thiếu cột bắt buộc ở Hàng 2: ${result.file2Meta.missingRequiredColumns.join(
            ', '
          )}.`
        );
        return;
      }

      setAnalysisResult(result);
      setPreviewItems(result.items);
      setSelectedKeys(
        new Set(
          result.items
            .filter((item) => item.defaultSelected)
            .map((item) => item.key)
        )
      );
      setStep(2);
    } catch (err) {
      setErrorMessage(extractDetailedImportErrorMessage(err));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleSelectAll = () => {
    if (selectableItems.length === 0) return;
    if (selectedKeys.size === selectableItems.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(selectableItems.map((i) => i.key)));
    }
  };

  const handleToggleRowSelect = (key: string) => {
    const target = previewItems.find((i) => i.key === key);
    if (!target || target.importAction === 'skip_existing') return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApplyBulkCategory = (applyToAll: boolean) => {
    setPreviewItems((prev) =>
      prev.map((item) => {
        if (
          item.importAction === 'skip_existing' ||
          item.preservedExistingMetadata
        ) {
          return item;
        }
        if (!applyToAll && !selectedKeys.has(item.key)) {
          return item;
        }
        return {
          ...item,
          changeCategory: bulkCategory,
        };
      })
    );
  };

  const handleRowCategoryChange = (key: string, nextCategory: string) => {
    setPreviewItems((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, changeCategory: nextCategory } : item
      )
    );
  };

  const handleRowOldPriceChange = (key: string, rawValue: string) => {
    const parsed = rawValue.trim() === '' ? 0 : Number(rawValue);
    const safeOld =
      Number.isFinite(parsed) && parsed >= 0 ? roundAdjustmentPrice(parsed) : 0;

    setPreviewItems((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        const nextRate =
          item.newPrice === 0
            ? 0
            : roundAdjustmentRate(
                computePriceChangeRatePercent(safeOld, item.newPrice)
              );
        return {
          ...item,
          oldPrice: safeOld,
          changeRate: nextRate,
          missingOldPrice: safeOld <= 0,
        };
      })
    );
  };

  const handleRowContentChange = (key: string, value: string) => {
    setPreviewItems((prev) =>
      prev.map((item) =>
        item.key === key ? { ...item, changeContent: value } : item
      )
    );
  };

  const handleConfirmSave = async () => {
    if (itemsToSave.length === 0) return;
    setErrorMessage(null);
    setIsSaving(true);
    try {
      const importMode = analysisResult?.importMode ?? 'both';
      const inputs: UpsertStPriceAdjustmentInput[] =
        buildSmartMergedAdjustmentUpsertInputs({
          previewItems: itemsToSave,
          existingAdjustments,
          importMode,
          currentUserName,
        });

      const saved = await batchUpsertStPriceAdjustments(inputs, {
        importMode,
      });
      await onImportSuccess(saved);
    } catch (err) {
      setErrorMessage(extractDetailedImportErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="st-pa-import-modal-title"
      data-testid="st-pa-import-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isAnalyzing && !isSaving) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-7xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 text-[#14539E] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2
                id="st-pa-import-modal-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                Nhập dữ liệu Điều chỉnh đơn giá từ Excel (Tải 1 hoặc 2 file)
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {step === 1
                  ? 'Bước 1/2: Tải File 1, File 2 hoặc cả 2 file Excel (File 2 đọc đủ từ A1 đến A2+ và chỉ thêm mới bản chưa có)'
                  : 'Bước 2/2: Xem trước kết quả tính toán, gán hạng mục thay đổi & xác nhận lưu các phiên bản mới'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                step === 1
                  ? 'bg-[#14539E] text-white'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              1. Tải File
            </span>
            <span className="text-slate-300 text-xs">→</span>
            <span
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                step === 2
                  ? 'bg-[#14539E] text-white'
                  : 'bg-slate-100 text-slate-500 border border-slate-200'
              }`}
            >
              2. Xem trước &amp; Lưu
            </span>

            <button
              type="button"
              onClick={onClose}
              disabled={isAnalyzing || isSaving}
              aria-label="Đóng cửa sổ nhập Excel điều chỉnh đơn giá"
              className="ml-1 w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Pinned error alert so Supabase / validation errors are always visible */}
        {errorMessage && (
          <div
            role="alert"
            data-testid="st-pa-import-error"
            className="mx-5 mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start justify-between gap-2 shrink-0"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="Ẩn thông báo lỗi"
              className="text-rose-500 hover:text-rose-800 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {step === 1 ? (
            <div className="space-y-4">
              {/* Kỳ lọc Từ ngày - Đến ngày (Để trống mặc định để lấy 100% A2+) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-tight">
                      Lọc khoảng thời gian áp dụng (Tùy chọn)
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Để trống cả 2 ô để đọc <strong>100% toàn bộ</strong> các phiên bản hợp lệ trong file Excel (File 2 giữ đầy đủ cả <strong className="font-mono">A1</strong> và <strong className="font-mono">A2+</strong>, tự bỏ qua bản đã có).
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="st-pa-import-from-date"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Từ ngày:
                      </label>
                      <input
                        id="st-pa-import-from-date"
                        data-testid="st-pa-import-from-date"
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                      />
                    </div>
                    <span className="text-slate-400 text-xs">–</span>
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor="st-pa-import-to-date"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Đến ngày:
                      </label>
                      <input
                        id="st-pa-import-to-date"
                        data-testid="st-pa-import-to-date"
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                        className="h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                      />
                    </div>
                    {(fromDate || toDate) && (
                      <button
                        type="button"
                        data-testid="st-pa-import-clear-dates-btn"
                        onClick={() => {
                          setFromDate('');
                          setToDate('');
                        }}
                        className="h-8 px-2.5 text-[11px] font-semibold text-slate-600 hover:text-rose-600 bg-white border border-slate-300 hover:border-rose-200 rounded-lg cursor-pointer"
                      >
                        Xóa lọc ngày
                      </button>
                    )}
                  </div>
                </div>

                {/* Chế độ khử trùng */}
                <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-600">
                    Quy tắc xử lý khi 1 Mã hàng có nhiều lần điều chỉnh trong cùng kỳ:
                  </span>
                  <div className="inline-flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      data-testid="st-pa-import-dedupe-per-version"
                      onClick={() => setDedupeMode('per_version')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        dedupeMode === 'per_version'
                          ? 'bg-[#14539E] text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Giữ mọi phiên bản (nối chuỗi A12 → A13)
                    </button>
                    <button
                      type="button"
                      data-testid="st-pa-import-dedupe-per-product"
                      onClick={() => setDedupeMode('per_product')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        dedupeMode === 'per_product'
                          ? 'bg-[#14539E] text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Chỉ giữ 1 bản mới nhất / Mã hàng
                    </button>
                  </div>
                </div>
              </div>

              {/* Đúng 2 ô chọn file */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* File 1 */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#14539E]">
                        1. File 1 — Danh sách phiên bản &amp; ngày áp dụng
                      </span>
                      {file1 && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            <CheckCircle2 className="w-3 h-3" />
                            Đã chọn
                          </span>
                          <button
                            type="button"
                            data-testid="st-pa-import-clear-file1-btn"
                            onClick={() => setFile1(null)}
                            className="text-[10.5px] font-semibold text-slate-500 hover:text-rose-600 px-1.5 py-0.5 rounded border border-slate-200 hover:border-rose-200 cursor-pointer"
                          >
                            Bỏ chọn
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Tiêu đề ở <strong>Hàng 1</strong>: Khách hàng, Tên hàng, Mã Hàng, Quy cách, Phiên bản, Ngày lập, Ngày bắt đầu áp dụng, Người đăng ký, Ngày xác nhận, Người xác nhận. Có thể tải riêng để tạo danh sách chờ File 2 hoặc ghép bổ sung thông tin xác nhận.
                    </p>
                  </div>

                  <label className="block border-2 border-dashed border-slate-300 hover:border-[#14539E] rounded-xl p-4 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-blue-50/30">
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      data-testid="st-pa-import-file1-input"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setFile1(f);
                        setErrorMessage(null);
                      }}
                      className="sr-only"
                    />
                    <Upload className="w-5 h-5 text-[#14539E] mx-auto mb-1.5" />
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {file1 ? file1.name : 'Chọn File 1 (.xlsx, .xls) — Tùy chọn'}
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      {file1
                        ? `${Math.max(1, Math.round(file1.size / 1024))} KB`
                        : 'Chỉ đọc trên bộ nhớ trình duyệt, không lưu file gốc'}
                    </div>
                  </label>
                </div>

                {/* File 2 */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#14539E]">
                        2. File 2 — Trạng thái đơn giá tiêu chuẩn chi tiết
                      </span>
                      {file2 && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            <CheckCircle2 className="w-3 h-3" />
                            Đã chọn
                          </span>
                          <button
                            type="button"
                            data-testid="st-pa-import-clear-file2-btn"
                            onClick={() => setFile2(null)}
                            className="text-[10.5px] font-semibold text-slate-500 hover:text-rose-600 px-1.5 py-0.5 rounded border border-slate-200 hover:border-rose-200 cursor-pointer"
                          >
                            Bỏ chọn
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Hàng 1 là tiêu đề lớn; dòng tên cột thực tế ở <strong>Hàng 2</strong> (Mã Hàng, Phiên bản, Ngày bắt đầu áp dụng, Công đoạn, Giá, ST Auto, ST Manual...). Lấy toàn bộ phiên bản từ <strong>A1 → A2+</strong>, tự nối chuỗi đơn giá và chỉ thêm mới phiên bản chưa tồn tại trên hệ thống.
                    </p>
                  </div>

                  <label className="block border-2 border-dashed border-slate-300 hover:border-[#14539E] rounded-xl p-4 text-center cursor-pointer transition-colors bg-slate-50/50 hover:bg-blue-50/30">
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      data-testid="st-pa-import-file2-input"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setFile2(f);
                        setErrorMessage(null);
                      }}
                      className="sr-only"
                    />
                    <Upload className="w-5 h-5 text-[#14539E] mx-auto mb-1.5" />
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {file2 ? file2.name : 'Chọn File 2 (.xlsx, .xls) — Tùy chọn'}
                    </div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">
                      {file2
                        ? `${Math.max(1, Math.round(file2.size / 1024))} KB`
                        : 'Chỉ đọc trên bộ nhớ trình duyệt, không lưu file gốc'}
                    </div>
                  </label>
                </div>
              </div>
            </div>
          ) : (
            /* BƯỚC 2: BẢNG XEM TRƯỚC */
            <div className="space-y-3">
              {/* Thanh thống kê tóm tắt đợt upload */}
              <div
                data-testid="st-pa-import-summary-bar"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {analysisResult && (
                    <span
                      data-testid="st-pa-import-mode-badge"
                      className="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-semibold"
                    >
                      {analysisResult.importMode === 'file1_only'
                        ? 'Kịch bản A: Chỉ File 1'
                        : analysisResult.importMode === 'file2_only'
                        ? 'Kịch bản B: Chỉ File 2'
                        : 'Kịch bản C: Đủ File 1 + File 2'}
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-slate-700">
                    Tổng phiên bản đọc được:{' '}
                    <strong
                      data-testid="st-pa-import-sum-total"
                      className="font-mono text-[#14539E]"
                    >
                      {formatNumberVN(liveSummary.total)}
                    </strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-semibold text-emerald-700">
                    Thêm mới:{' '}
                    <strong
                      data-testid="st-pa-import-sum-insert"
                      className="font-mono"
                    >
                      {formatNumberVN(liveSummary.insertCount)}
                    </strong>{' '}
                    phiên bản (gồm{' '}
                    <span className="font-mono">
                      {formatNumberVN(liveSummary.insertA1Count)}
                    </span>{' '}
                    A1,{' '}
                    <span className="font-mono">
                      {formatNumberVN(liveSummary.insertA2PlusCount)}
                    </span>{' '}
                    A2+)
                  </span>
                  <span
                    data-testid="st-pa-import-sum-skip-existing"
                    className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 font-semibold text-slate-600"
                  >
                    Bỏ qua đã có:{' '}
                    <strong className="font-mono">
                      {formatNumberVN(liveSummary.skippedExistingCount)}
                    </strong>{' '}
                    phiên bản
                  </span>
                  {liveSummary.updateCount > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 font-semibold text-[#14539E]">
                      Cập nhật đè:{' '}
                      <strong
                        data-testid="st-pa-import-sum-update"
                        className="font-mono"
                      >
                        {formatNumberVN(liveSummary.updateCount)}
                      </strong>
                    </span>
                  )}
                  {liveSummary.waitingForFile2Count > 0 && (
                    <span
                      data-testid="st-pa-import-sum-waiting-f2"
                      className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 font-semibold text-amber-800"
                    >
                      Chưa có File 2:{' '}
                      <strong className="font-mono">
                        {formatNumberVN(liveSummary.waitingForFile2Count)}
                      </strong>
                    </span>
                  )}
                  {liveSummary.smartMergedCount > 0 && (
                    <span
                      data-testid="st-pa-import-sum-smart-merge"
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 font-semibold text-indigo-700"
                    >
                      Khớp nối Smart Merge:{' '}
                      <strong className="font-mono">
                        {formatNumberVN(liveSummary.smartMergedCount)}
                      </strong>
                    </span>
                  )}
                  {liveSummary.missingOldPriceCount > 0 && (
                    <span
                      data-testid="st-pa-import-sum-missing-old"
                      className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 font-semibold text-amber-800 inline-flex items-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        Thiếu đơn giá cũ:{' '}
                        <strong className="font-mono">
                          {formatNumberVN(liveSummary.missingOldPriceCount)}
                        </strong>
                      </span>
                    </span>
                  )}
                  {liveSummary.notInCatalogCount > 0 && (
                    <span
                      data-testid="st-pa-import-sum-not-catalog"
                      className="px-2.5 py-1 rounded-lg bg-orange-50 border border-orange-300 font-semibold text-orange-800 inline-flex items-center gap-1"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-orange-600" />
                      <span>
                        Chưa có trong Danh mục:{' '}
                        <strong className="font-mono">
                          {formatNumberVN(liveSummary.notInCatalogCount)}
                        </strong>
                      </span>
                    </span>
                  )}
                </div>

                {analysisResult && (
                  <span className="text-[11px] text-slate-500 font-mono">
                    {fromDate || toDate
                      ? `Lọc ${
                          fromDate ? `từ ${formatAdjustmentDateVN(fromDate)}` : 'đến'
                        }${toDate ? ` – ${formatAdjustmentDateVN(toDate)}` : ' trở đi'}`
                      : analysisResult.importMode === 'file1_only'
                      ? 'Đọc 100% A2+ (không lọc ngày)'
                      : 'Đọc 100% A1 → A2+ (không lọc ngày)'}
                    {analysisResult.summary.skippedA1Count > 0 ||
                    analysisResult.summary.outOfRangeCount > 0
                      ? ` (${[
                          analysisResult.summary.skippedA1Count > 0
                            ? `bỏ ${formatNumberVN(
                                analysisResult.summary.skippedA1Count
                              )} A1 File 1`
                            : null,
                          analysisResult.summary.outOfRangeCount > 0
                            ? `${formatNumberVN(
                                analysisResult.summary.outOfRangeCount
                              )} ngoài kỳ`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(', ')})`
                      : ''}
                  </span>
                )}
              </div>

              {/* Thanh gán nhanh Hạng mục thay đổi hàng loạt */}
              {previewItems.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/40 px-3.5 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#14539E]">
                      <Tags className="w-3.5 h-3.5" />
                      <span>Gán nhanh Hạng mục thay đổi:</span>
                    </span>
                    <select
                      data-testid="st-pa-import-bulk-category-select"
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value)}
                      aria-label="Chọn hạng mục gán hàng loạt"
                      className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                    >
                      {categoryOptions.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="st-pa-import-apply-selected-btn"
                      disabled={selectedKeys.size === 0}
                      onClick={() => handleApplyBulkCategory(false)}
                      className="h-8 px-2.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer transition-colors disabled:opacity-40"
                    >
                      Áp dụng dòng đã chọn ({selectedKeys.size})
                    </button>
                    <button
                      type="button"
                      data-testid="st-pa-import-apply-all-btn"
                      onClick={() => handleApplyBulkCategory(true)}
                      className="h-8 px-2.5 rounded-lg border border-[#14539E]/30 bg-white hover:bg-blue-50 text-[#14539E] text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Áp dụng tất cả
                    </button>
                  </div>

                  <span className="text-[11px] text-slate-500">
                    Có thể gõ sửa trực tiếp ô <strong>Đơn giá cũ</strong> để tính lại % tức thì
                  </span>
                </div>
              )}

              {/* Bảng Preview */}
              {previewItems.length === 0 ? (
                <div
                  data-testid="st-pa-import-empty-preview"
                  className="p-10 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2"
                >
                  <div className="text-xs font-bold text-slate-800">
                    {fromDate || toDate
                      ? `Không tìm thấy bản ghi A2+ nào trong khoảng ngày ${
                          fromDate ? formatAdjustmentDateVN(fromDate) : '...'
                        } – ${toDate ? formatAdjustmentDateVN(toDate) : '...'}`
                      : 'Không tìm thấy bản ghi phiên bản A2 trở lên nào trong file Excel'}
                  </div>
                  <p className="text-xs text-slate-500">
                    Hãy quay lại Bước 1 để xóa/điều chỉnh lọc ngày hoặc kiểm tra lại file Excel đã tải lên.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-[50vh]">
                  <table
                    data-testid="st-pa-import-preview-table"
                    className="w-full min-w-[1340px] border-collapse text-left text-xs"
                  >
                    <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight border-b border-slate-200">
                      <tr>
                        <th className="w-9 px-2 py-2 text-center border-r border-slate-200">
                          <input
                            type="checkbox"
                            aria-label="Chọn tất cả dòng xem trước"
                            disabled={selectableItems.length === 0}
                            checked={
                              selectableItems.length > 0 &&
                              selectedKeys.size === selectableItems.length
                            }
                            onChange={handleToggleSelectAll}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-[#14539E] cursor-pointer disabled:opacity-40"
                          />
                        </th>
                        <th className="w-10 px-2 py-2 text-center border-r border-slate-200">
                          STT
                        </th>
                        <th className="w-24 px-2 py-2 text-center border-r border-slate-200">
                          Ngày áp dụng
                        </th>
                        <th className="w-16 px-2 py-2 text-center border-r border-slate-200">
                          Line
                        </th>
                        <th className="w-28 px-2 py-2 border-r border-slate-200">
                          Khách hàng
                        </th>
                        <th className="w-36 px-2 py-2 border-r border-slate-200">
                          Mã hàng
                        </th>
                        <th className="w-40 px-2 py-2 border-r border-slate-200">
                          Tên hàng / Quy cách
                        </th>
                        <th className="w-16 px-2 py-2 text-center border-r border-slate-200">
                          PB
                        </th>
                        <th className="w-44 px-2 py-2 border-r border-slate-200">
                          Hạng mục thay đổi
                        </th>
                        <th className="w-40 px-2 py-2 border-r border-slate-200">
                          Nội dung thay đổi
                        </th>
                        <th className="w-28 px-2 py-2 text-right border-r border-slate-200">
                          Đơn giá cũ
                        </th>
                        <th className="w-24 px-2 py-2 text-right border-r border-slate-200">
                          Đơn giá mới
                        </th>
                        <th className="w-24 px-2 py-2 text-right border-r border-slate-200">
                          Tỷ lệ %
                        </th>
                        <th className="w-36 px-2 py-2 text-center">
                          Trạng thái / Cảnh báo
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {previewItems.map((item, idx) => {
                        const isDec = item.changeRate < -0.001;
                        const isInc = item.changeRate > 0.001;
                        const isSkippedExisting =
                          item.importAction === 'skip_existing';
                        const isRowSelected =
                          !isSkippedExisting && selectedKeys.has(item.key);
                        return (
                          <tr
                            key={item.key}
                            data-testid={`st-pa-import-preview-row-${item.productCode}-${item.version}`}
                            className={`transition-colors ${
                              isSkippedExisting
                                ? 'bg-slate-50/90 text-slate-400'
                                : item.missingOldPrice
                                ? 'bg-amber-50/40 hover:bg-amber-50/70'
                                : item.notInCatalog
                                ? 'bg-orange-50/30 hover:bg-orange-50/60'
                                : 'hover:bg-blue-50/30'
                            }`}
                          >
                            <td className="px-2 py-1.5 text-center border-r border-slate-100">
                              <input
                                type="checkbox"
                                checked={isRowSelected}
                                disabled={isSkippedExisting}
                                onChange={() => handleToggleRowSelect(item.key)}
                                aria-label={`Chọn ${item.productCode} ${item.version}`}
                                className="w-3.5 h-3.5 rounded border-slate-300 text-[#14539E] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center font-mono text-[11px] text-slate-500 border-r border-slate-100">
                              {idx + 1}
                            </td>
                            <td className="px-2 py-1.5 text-center font-mono text-[11px] text-slate-700 border-r border-slate-100 whitespace-nowrap">
                              {formatAdjustmentDateVN(item.appliedDate)}
                            </td>
                            <td className="px-2 py-1.5 text-center font-semibold text-slate-700 border-r border-slate-100">
                              {item.line || '—'}
                            </td>
                            <td className="px-2 py-1.5 font-medium text-slate-700 border-r border-slate-100 truncate max-w-[112px]">
                              {item.customer || '—'}
                            </td>
                            <td className="px-2 py-1.5 font-mono font-bold text-[#14539E] border-r border-slate-100 whitespace-nowrap">
                              {item.productCode}
                            </td>
                            <td className="px-2 py-1.5 border-r border-slate-100 max-w-[170px]">
                              <div
                                title={item.productName}
                                className="font-medium text-slate-800 truncate"
                              >
                                {item.productName || '—'}
                              </div>
                              <div
                                title={item.spec}
                                className="text-[10.5px] text-slate-500 truncate"
                              >
                                {item.spec || '—'}
                              </div>
                            </td>
                            <td className="px-2 py-1.5 text-center border-r border-slate-100">
                              <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-mono font-bold text-[11px]">
                                {item.version}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 border-r border-slate-100">
                              <select
                                data-testid={`st-pa-import-row-cat-${item.productCode}-${item.version}`}
                                value={item.changeCategory}
                                disabled={
                                  isSkippedExisting ||
                                  item.preservedExistingMetadata
                                }
                                title={
                                  isSkippedExisting
                                    ? 'Phiên bản đã tồn tại trên hệ thống (Bỏ qua)'
                                    : item.preservedExistingMetadata
                                    ? 'Giữ nguyên Hạng mục đã có từ File 1 (Smart Merge)'
                                    : undefined
                                }
                                onChange={(e) =>
                                  handleRowCategoryChange(item.key, e.target.value)
                                }
                                aria-label={`Hạng mục cho ${item.productCode} ${item.version}`}
                                className="w-full h-7 px-1.5 text-[11px] font-medium bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#14539E] cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                              >
                                {categoryOptions.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                                {!categoryOptions.includes(item.changeCategory) && (
                                  <option value={item.changeCategory}>
                                    {item.changeCategory}
                                  </option>
                                )}
                              </select>
                            </td>
                            <td className="px-2 py-1.5 border-r border-slate-100">
                              <input
                                type="text"
                                value={item.changeContent}
                                disabled={
                                  isSkippedExisting ||
                                  item.preservedExistingMetadata
                                }
                                title={
                                  isSkippedExisting
                                    ? 'Phiên bản đã tồn tại trên hệ thống (Bỏ qua)'
                                    : item.preservedExistingMetadata
                                    ? 'Giữ nguyên Nội dung đã có từ File 1 (Smart Merge)'
                                    : undefined
                                }
                                onChange={(e) =>
                                  handleRowContentChange(item.key, e.target.value)
                                }
                                placeholder="Ghi chú nội dung..."
                                aria-label={`Nội dung thay đổi ${item.productCode} ${item.version}`}
                                className="w-full h-7 px-2 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#14539E] disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-right border-r border-slate-100">
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                disabled={isSkippedExisting || item.isBaselineA1}
                                data-testid={`st-pa-import-row-old-price-${item.productCode}-${item.version}`}
                                value={item.oldPrice}
                                onChange={(e) =>
                                  handleRowOldPriceChange(item.key, e.target.value)
                                }
                                aria-label={`Đơn giá cũ ${item.productCode} ${item.version}`}
                                title={item.oldPriceSourceLabel}
                                className={`w-24 h-7 px-2 text-right font-mono text-[11px] font-semibold rounded-md border focus:outline-none disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed ${
                                  item.missingOldPrice
                                    ? 'bg-amber-50 border-amber-400 text-amber-900 focus:border-amber-600'
                                    : 'bg-white border-slate-300 text-slate-800 focus:border-[#14539E]'
                                }`}
                              />
                              <div className="text-[9.5px] text-slate-400 truncate mt-0.5">
                                {item.oldPriceSourceLabel}
                              </div>
                            </td>
                            <td className="px-2 py-1.5 text-right font-mono font-bold text-[#14539E] tabular-nums border-r border-slate-100 whitespace-nowrap">
                              {item.waitingForFile2 || item.newPrice === 0 ? (
                                <span
                                  data-testid={`st-pa-import-waiting-f2-${item.productCode}-${item.version}`}
                                  title="Chưa có dữ liệu đơn giá chi tiết từ File 2"
                                  className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold font-sans"
                                >
                                  Chờ File 2
                                </span>
                              ) : (
                                formatAdjustmentDecimalVN(item.newPrice)
                              )}
                            </td>
                            <td
                              data-testid={`st-pa-import-row-rate-${item.productCode}-${item.version}`}
                              className={`px-2 py-1.5 text-right font-mono font-bold tabular-nums border-r border-slate-100 whitespace-nowrap ${
                                isSkippedExisting
                                  ? 'text-slate-400'
                                  : isDec
                                  ? 'text-emerald-700'
                                  : isInc
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              {formatAdjustmentPercentVN(item.changeRate, {
                                signed: true,
                              })}
                            </td>
                            <td className="px-2 py-1.5 text-center space-y-1">
                              <div>
                                <span
                                  data-testid={
                                    isSkippedExisting
                                      ? `st-pa-import-status-skip-${item.productCode}-${item.version}`
                                      : `st-pa-import-status-${item.importAction}-${item.productCode}-${item.version}`
                                  }
                                  className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    isSkippedExisting
                                      ? 'bg-slate-100 text-slate-600 border border-slate-300'
                                      : item.importAction === 'update'
                                      ? 'bg-blue-50 text-[#14539E] border border-blue-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}
                                >
                                  {isSkippedExisting
                                    ? 'Đã có (Bỏ qua)'
                                    : item.importAction === 'update'
                                    ? 'Cập nhật đè'
                                    : 'Thêm mới'}
                                </span>
                              </div>
                              {!isSkippedExisting && item.isBaselineA1 && (
                                <div className="text-[10px] font-semibold text-slate-600">
                                  Mốc gốc A1
                                </div>
                              )}
                              {!isSkippedExisting && item.preservedExistingMetadata && (
                                <div className="text-[10px] font-semibold text-indigo-700">
                                  Giữ TT File 1
                                </div>
                              )}
                              {!isSkippedExisting && item.preservedExistingPrices && (
                                <div className="text-[10px] font-semibold text-indigo-700">
                                  Giữ giá File 2
                                </div>
                              )}
                              {!isSkippedExisting && item.missingOldPrice && (
                                <div className="text-[10px] font-semibold text-amber-700">
                                  Thiếu giá cũ
                                </div>
                              )}
                              {item.notInCatalog && (
                                <div className="text-[10px] font-semibold text-orange-700">
                                  Chưa có Danh mục
                                </div>
                              )}
                              {!isSkippedExisting && item.missingFile2Detail && (
                                <div className="text-[10px] font-semibold text-amber-700">
                                  Chưa có File 2
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            {step === 2 && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  setErrorMessage(null);
                  setStep(1);
                }}
                className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Chọn lại File</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isAnalyzing || isSaving}
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>

            {step === 1 ? (
              <button
                type="button"
                data-testid="st-pa-import-analyze-btn"
                disabled={isAnalyzing || (!file1 && !file2)}
                onClick={() => void handleAnalyze()}
                className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs disabled:opacity-50"
              >
                {isAnalyzing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                <span>Phân tích &amp; Tính toán</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="st-pa-import-confirm-save-btn"
                disabled={isSaving || itemsToSave.length === 0}
                onClick={() => void handleConfirmSave()}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>
                  Xác nhận lưu vào hệ thống ({formatNumberVN(itemsToSave.length)})
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
