import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Lock,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { Employee } from '../../../types/hr';
import {
  formatOvertimeFormCodeDisplay,
  OvertimeFormWithItems,
} from '../../../services/hrService';
import {
  downloadOvertimeImportTemplate,
  GroupedOvertimeImportForm,
  OVERTIME_EXCEL_BATCH_SIZE,
  OvertimeExcelBatchProgress,
  OvertimeExcelParseResult,
  parseOvertimeExcelArrayBuffer,
} from '../../../utils/overtimeExcelImport';
import {
  CompanyHoliday,
  OvertimeSettings,
  WorkShift,
} from '../../../utils/workScheduleLogic';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';
import { formatIsoToDDMMYYYY } from '../../../utils/leaveExcelImport';

const PREVIEW_ROW_PAGE_SIZE = 200;

interface OvertimeExcelImportModalProps {
  isOpen: boolean;
  employees: Employee[];
  existingForms?: OvertimeFormWithItems[];
  workShifts?: WorkShift[];
  companyHolidays?: CompanyHoliday[];
  overtimeSettings?: OvertimeSettings;
  onClose: () => void;
  onImportForms: (
    groupedForms: GroupedOvertimeImportForm[],
    onProgress?: (progress: OvertimeExcelBatchProgress) => void
  ) => Promise<void>;
}

export const OvertimeExcelImportModal: React.FC<OvertimeExcelImportModalProps> = ({
  isOpen,
  employees,
  existingForms = [],
  workShifts,
  companyHolidays,
  overtimeSettings,
  onClose,
  onImportForms,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [parseResult, setParseResult] = useState<OvertimeExcelParseResult | null>(null);
  const [previewTab, setPreviewTab] = useState<'forms' | 'rows'>('forms');
  const [showErrorsOnly, setShowErrorsOnly] = useState<boolean>(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<OvertimeExcelBatchProgress | null>(null);
  const [visibleRowLimit, setVisibleRowLimit] = useState<number>(PREVIEW_ROW_PAGE_SIZE);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFileName('');
    setParseResult(null);
    setPreviewTab('forms');
    setShowErrorsOnly(false);
    setBatchProgress(null);
    setVisibleRowLimit(PREVIEW_ROW_PAGE_SIZE);
    setSaveError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSaving, onClose]);

  const existingFormCodeSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of existingForms) {
      if (f.deleted_at) continue;
      const code = formatOvertimeFormCodeDisplay(f.form_code);
      if (code) set.add(code);
      if (f.overtime_date) {
        set.add(`TC-${f.overtime_date.replace(/-/g, '')}`);
      }
    }
    return set;
  }, [existingForms]);

  const overwriteFormCount = useMemo(() => {
    if (!parseResult) return 0;
    return parseResult.groupedForms.filter((gf) =>
      existingFormCodeSet.has(gf.formCode)
    ).length;
  }, [parseResult, existingFormCodeSet]);

  const displayedRows = useMemo(() => {
    if (!parseResult) return [];
    return showErrorsOnly
      ? parseResult.rows.filter((r) => r.errors.length > 0 || r.isDuplicate)
      : parseResult.rows;
  }, [parseResult, showErrorsOnly]);

  const visibleRows = useMemo(
    () => displayedRows.slice(0, visibleRowLimit),
    [displayedRows, visibleRowLimit]
  );

  if (!isOpen) return null;

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    try {
      await downloadOvertimeImportTemplate(employees);
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveError(null);
    setFileName(file.name);
    const buffer = await file.arrayBuffer();
    const parsed = parseOvertimeExcelArrayBuffer(buffer, employees, {
      holidays: companyHolidays,
      workShifts,
      overtimeSettings,
    });
    setParseResult(parsed);
    setShowErrorsOnly(false);
    setVisibleRowLimit(PREVIEW_ROW_PAGE_SIZE);
    setPreviewTab(parsed.errorCount > 0 ? 'rows' : 'forms');
  };

  const handleConfirmImport = async () => {
    if (!parseResult || parseResult.groupedForms.length === 0) return;
    const totalForms = parseResult.groupedForms.length;
    const totalBatches = Math.max(1, Math.ceil(totalForms / OVERTIME_EXCEL_BATCH_SIZE));
    setIsSaving(true);
    setSaveError(null);
    setBatchProgress({
      completedForms: 0,
      totalForms,
      batchIndex: 1,
      totalBatches,
      currentBatchCodes: parseResult.groupedForms
        .slice(0, OVERTIME_EXCEL_BATCH_SIZE)
        .map((gf) => gf.formCode),
    });
    try {
      await onImportForms(parseResult.groupedForms, (progress) => {
        setBatchProgress(progress);
      });
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Có lỗi xảy ra khi lưu phiếu tăng ca lên Supabase.'
      );
    } finally {
      setIsSaving(false);
      setBatchProgress(null);
    }
  };

  const progressPercent = batchProgress && batchProgress.totalForms > 0
    ? Math.min(100, Math.round((batchProgress.completedForms / batchProgress.totalForms) * 100))
    : 0;
  const plannedBatchCount = parseResult
    ? Math.ceil(parseResult.groupedForms.length / OVERTIME_EXCEL_BATCH_SIZE)
    : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="overtime-excel-import-title"
      data-testid="overtime-excel-import-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-4 h-4 text-emerald-300 shrink-0" />
            <h3 id="overtime-excel-import-title" className="text-sm font-bold truncate">
              Nhập Nhật ký Phiếu tăng ca từ Excel (.xlsx)
            </h3>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Đóng hộp thoại nhập Excel tăng ca"
            className="p-1 rounded-lg hover:bg-white/15 text-blue-100 hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {/* Upload & Download Template Bar */}
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-bold text-[#14539E]">
                Bước 1: Tải file mẫu chuẩn &amp; chọn file Excel tăng ca lịch sử
              </div>
              <p className="text-[11px] text-slate-600">
                Cột chuẩn: <span className="font-semibold">Ngày tăng ca</span> (DD/MM/YYYY),{' '}
                <span className="font-semibold">Mã NV</span>,{' '}
                <span className="font-semibold">Họ và tên</span>,{' '}
                <span className="font-semibold">Giờ bắt đầu</span> (HH:mm),{' '}
                <span className="font-semibold">Giờ kết thúc</span> (HH:mm),{' '}
                <span className="font-semibold">Số giờ tăng ca</span>,{' '}
                <span className="font-semibold">Lý do tăng ca</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isDownloadingTemplate}
                onClick={() => void handleDownloadTemplate()}
                data-testid="overtime-download-template-btn"
                className="h-8.5 px-3 rounded-lg border border-[#14539E]/35 bg-white hover:bg-blue-50 text-[#14539E] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isDownloadingTemplate ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Tải File Excel mẫu</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => void handleFileChange(e)}
                data-testid="overtime-excel-file-input"
                className="hidden"
                aria-label="Chọn tệp Excel tăng ca"
              />
              <button
                type="button"
                disabled={isSaving}
                onClick={() => fileInputRef.current?.click()}
                data-testid="overtime-choose-excel-btn"
                className="h-8.5 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{fileName ? 'Chọn file khác' : 'Chọn file Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {saveError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {!parseResult ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border-2 border-dashed border-slate-300 hover:border-[#14539E]/60 bg-slate-50/70 hover:bg-blue-50/30 py-10 px-6 text-center cursor-pointer transition-colors"
            >
              <FileSpreadsheet className="w-10 h-10 text-emerald-600/80 mx-auto mb-2.5" />
              <div className="text-xs font-bold text-slate-800">
                Nhấn để chọn file Excel (.xlsx / .xls) dữ liệu Tăng ca
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Hệ thống tự động gom từng ngày thành mã phiếu <span className="font-mono font-semibold text-[#14539E]">TC-YYYYMMDD</span> (Bộ phận Kỹ thuật) và tự động bật trạng thái <strong>Đã chốt</strong> để tính ngay vào KPI Bộ phận.
              </div>
            </div>
          ) : parseResult.headerError ? (
            <div
              data-testid="overtime-excel-header-error"
              className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">File Excel chưa đúng cấu trúc mẫu ({fileName})</div>
                <div className="mt-0.5">{parseResult.headerError}</div>
              </div>
            </div>
          ) : (
            <>
              {/* Summary & Preview Tab Bar */}
              <div
                data-testid="overtime-excel-summary"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-slate-700">
                    Tệp: <span className="text-[#14539E]">{fileName}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#14539E]">
                    <Lock className="w-3.5 h-3.5" />
                    Gom thành {parseResult.groupedForms.length} phiếu
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Hợp lệ: {parseResult.validCount} dòng
                  </span>
                  {parseResult.duplicateCount > 0 && (
                    <span
                      data-testid="overtime-excel-duplicate-badge"
                      className="inline-flex items-center gap-1 font-bold text-amber-700"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Đã lọc trùng: {parseResult.duplicateCount} dòng
                    </span>
                  )}
                  {parseResult.errorCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-bold text-rose-600">
                      <AlertCircle className="w-3.5 h-3.5" />
                      Lỗi: {parseResult.errorCount} dòng
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="inline-flex bg-slate-200/70 p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPreviewTab('forms')}
                      data-testid="overtime-excel-tab-forms"
                      className={`h-6.5 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        previewTab === 'forms'
                          ? 'bg-[#14539E] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Theo phiếu ({parseResult.groupedForms.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewTab('rows')}
                      data-testid="overtime-excel-tab-rows"
                      className={`h-6.5 px-2.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        previewTab === 'rows'
                          ? 'bg-[#14539E] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Chi tiết dòng ({parseResult.rows.length})
                    </button>
                  </div>

                  {previewTab === 'rows' &&
                    (parseResult.errorCount > 0 || parseResult.duplicateCount > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowErrorsOnly((prev) => !prev);
                          setVisibleRowLimit(PREVIEW_ROW_PAGE_SIZE);
                        }}
                        className={`h-7 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          showErrorsOnly
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                        }`}
                      >
                        Lỗi/Trùng ({parseResult.errorCount + parseResult.duplicateCount})
                      </button>
                    )}
                </div>
              </div>

              {/* Duplicate / Overwrite Warning Banner */}
              {(parseResult.duplicateCount > 0 || overwriteFormCount > 0) && (
                <div
                  data-testid="overtime-excel-duplicate-warning"
                  className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs text-amber-900 space-y-1"
                >
                  {parseResult.duplicateCount > 0 && (
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Đã tự động loại bỏ{' '}
                        <strong className="font-bold">
                          {parseResult.duplicateCount} dòng trùng lặp
                        </strong>{' '}
                        trong file Excel (cùng <em>Ngày tăng ca + Mã NV + Khung giờ</em>) để tránh cộng dồn giờ tăng ca.
                      </span>
                    </div>
                  )}
                  {overwriteFormCount > 0 && (
                    <div className="flex items-start gap-2">
                      <RefreshCw className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Có <strong className="font-bold">{overwriteFormCount} mã phiếu</strong> đã tồn tại trên hệ thống — khi xác nhận sẽ{' '}
                        <strong>xóa sạch chi tiết cũ và ghi đè theo file Excel mới</strong> (không nhân đôi dữ liệu).
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="max-h-[340px] overflow-auto">
                  {previewTab === 'forms' ? (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-[#14539E] text-white font-semibold whitespace-nowrap text-[11px]">
                          <th className="py-2 px-3 text-center w-12">STT</th>
                          <th className="py-2 px-3">Mã phiếu</th>
                          <th className="py-2 px-3 text-center">Ngày tăng ca</th>
                          <th className="py-2 px-3">Bộ phận</th>
                          <th className="py-2 px-3 text-center">Số lượt NV</th>
                          <th className="py-2 px-3 text-right">Tổng giờ</th>
                          <th className="py-2 px-3 text-center">Trạng thái sau nhập</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {parseResult.groupedForms.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              Chưa có phiếu tăng ca hợp lệ nào được gom.
                            </td>
                          </tr>
                        ) : (
                          parseResult.groupedForms.map((gf, idx) => {
                            const willOverwrite = existingFormCodeSet.has(gf.formCode);
                            return (
                              <tr
                                key={gf.formCode}
                                data-testid={`overtime-excel-group-${gf.formCode}`}
                                className="hover:bg-slate-50"
                              >
                                <td className="py-2 px-3 text-center font-mono text-slate-500">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3 font-mono font-bold text-[#14539E] whitespace-nowrap">
                                  {gf.formCode}
                                </td>
                                <td className="py-2 px-3 text-center font-mono text-slate-800 whitespace-nowrap">
                                  {formatIsoToDDMMYYYY(gf.overtimeDate)}
                                </td>
                                <td className="py-2 px-3 font-medium text-slate-700">
                                  {gf.department}
                                </td>
                                <td className="py-2 px-3 text-center font-mono font-semibold text-slate-800">
                                  {gf.totalParticipants}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-bold text-[#14539E]">
                                  {formatNumberVN(gf.totalHours)} h
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                                    {willOverwrite && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-bold whitespace-nowrap">
                                        <RefreshCw className="w-2.5 h-2.5" />
                                        Ghi đè phiếu cũ
                                      </span>
                                    )}
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#14539E]/10 text-[#14539E] border border-[#14539E]/25 text-[10.5px] font-bold whitespace-nowrap">
                                      <Lock className="w-3 h-3" />
                                      Đã chốt (KPI)
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-[#14539E] text-white font-semibold whitespace-nowrap text-[11px]">
                          <th className="py-2 px-2.5 text-center w-14">Dòng</th>
                          <th className="py-2 px-2.5 text-center w-24">Ngày TC</th>
                          <th className="py-2 px-2.5 w-24">Mã NV</th>
                          <th className="py-2 px-2.5">Nhân sự</th>
                          <th className="py-2 px-2.5 text-center w-28">Khung giờ</th>
                          <th className="py-2 px-2.5 text-right w-18">Số giờ</th>
                          <th className="py-2 px-2.5">Lý do / Kiểm tra</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {visibleRows.map((row) => {
                          const hasErr = row.errors.length > 0;
                          const isDup = Boolean(row.isDuplicate);
                          return (
                            <tr
                              key={row.rowNumber}
                              data-testid={`overtime-excel-row-${row.rowNumber}`}
                              className={
                                hasErr
                                  ? 'bg-rose-50/70'
                                  : isDup
                                  ? 'bg-amber-50/70'
                                  : 'hover:bg-slate-50'
                              }
                            >
                              <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                                {row.rowNumber}
                              </td>
                              <td className="py-2 px-2.5 text-center font-mono text-[11px] text-slate-700 whitespace-nowrap">
                                {row.rawDate || '—'}
                              </td>
                              <td className="py-2 px-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                                {row.employeeCode || '—'}
                              </td>
                              <td className="py-2 px-2.5">
                                <div className="font-semibold text-slate-800">
                                  {row.matchedEmployee?.fullName || row.excelFullName || '—'}
                                </div>
                                {row.matchedEmployee?.department && (
                                  <div className="text-[10.5px] text-slate-500">
                                    {row.matchedEmployee.department}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2.5 text-center font-mono text-[11px] text-slate-700 whitespace-nowrap">
                                {row.rawStartTime || '—'} – {row.rawEndTime || '—'}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono font-bold text-[#14539E] whitespace-nowrap">
                                {row.totalHours !== undefined
                                  ? `${formatNumberVN(row.totalHours)}h`
                                  : row.rawTotalHours || '—'}
                              </td>
                              <td className="py-2 px-2.5">
                                {hasErr ? (
                                  <div className="text-[11px] font-semibold text-rose-700 space-y-0.5">
                                    {row.errors.map((err, i) => (
                                      <div key={i} className="flex items-start gap-1">
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                        <span>{err}</span>
                                      </div>
                                    ))}
                                  </div>
                                ) : isDup ? (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 line-through truncate max-w-[180px]">
                                      {row.reasonVi}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10.5px] font-bold shrink-0">
                                      <AlertTriangle className="w-3 h-3" />
                                      Trùng dòng {row.duplicateOfRow} (đã bỏ)
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-600 truncate max-w-[200px]">
                                      {row.reasonVi}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700 shrink-0">
                                      <CheckCircle2 className="w-3 h-3" />
                                      Hợp lệ
                                    </span>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                        {displayedRows.length > visibleRowLimit && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={7} className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                data-testid="overtime-excel-load-more-rows-btn"
                                onClick={() =>
                                  setVisibleRowLimit((prev) => prev + PREVIEW_ROW_PAGE_SIZE)
                                }
                                className="h-7.5 px-3.5 rounded-lg border border-[#14539E]/30 bg-white hover:bg-blue-50 text-[#14539E] text-[11.5px] font-semibold cursor-pointer transition-colors"
                              >
                                Hiển thị thêm{' '}
                                {Math.min(
                                  PREVIEW_ROW_PAGE_SIZE,
                                  displayedRows.length - visibleRowLimit
                                )}{' '}
                                dòng (đang xem {visibleRows.length} / {displayedRows.length})
                              </button>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 space-y-2.5 shrink-0">
          {isSaving && batchProgress && (
            <div
              data-testid="overtime-excel-progress-bar"
              className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <span className="font-bold text-[#14539E]">
                  Đang xử lý Lô {batchProgress.batchIndex} / {batchProgress.totalBatches}{' '}
                  ({batchProgress.completedForms} / {batchProgress.totalForms} phiếu)
                </span>
                <span className="font-mono font-bold text-[#14539E]">{progressPercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
                <div
                  className="h-full bg-[#14539E] transition-all duration-300 ease-out rounded-full"
                  style={{ width: `${Math.max(4, progressPercent)}%` }}
                />
              </div>
              {batchProgress.retryAttempt ? (
                <div className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    Lô {batchProgress.batchIndex}/{batchProgress.totalBatches} gặp lỗi mạng tạm thời, đang tự động thử lại (lần {batchProgress.retryAttempt}/{batchProgress.maxRetries ?? 2})...
                  </span>
                </div>
              ) : (
                <div className="text-[10.5px] text-slate-600 truncate">
                  Đang ghi đè &amp; chốt: {batchProgress.currentBatchCodes.join(', ')}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {plannedBatchCount > 1 && !isSaving
                ? `Tự động chia thành ${plannedBatchCount} lô (tối đa ${OVERTIME_EXCEL_BATCH_SIZE} phiếu/lô, tự thử lại khi rớt mạng) • Tự ghi đè phiếu cũ & chốt phiếu`
                : 'Phiếu TC-YYYYMMDD đã tồn tại sẽ tự xóa chi tiết cũ và ghi đè mới — mặc định chốt phiếu (is_locked = true)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="h-8.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={
                  isSaving || !parseResult || parseResult.groupedForms.length === 0
                }
                onClick={() => void handleConfirmImport()}
                data-testid="overtime-excel-confirm-import-btn"
                className="h-8.5 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSaving && batchProgress
                    ? `Đang nhập & chốt: ${batchProgress.completedForms} / ${batchProgress.totalForms} phiếu...`
                    : isSaving
                    ? 'Đang nhập & chốt...'
                    : `Nhập & Chốt ${parseResult?.groupedForms.length ?? 0} phiếu`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
