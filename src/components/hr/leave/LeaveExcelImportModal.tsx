import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { Employee, LeaveRecord } from '../../../types/hr';
import {
  buildLeaveRecordDedupKey,
  downloadLeaveImportTemplate,
  LeaveExcelParseResult,
  parseLeaveExcelArrayBuffer,
} from '../../../utils/leaveExcelImport';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';

interface LeaveExcelImportModalProps {
  isOpen: boolean;
  employees: Employee[];
  existingRecords?: LeaveRecord[];
  onClose: () => void;
  onImportRecords: (records: Omit<LeaveRecord, 'id'>[]) => Promise<void> | void;
}

export const LeaveExcelImportModal: React.FC<LeaveExcelImportModalProps> = ({
  isOpen,
  employees,
  existingRecords = [],
  onClose,
  onImportRecords,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [parseResult, setParseResult] = useState<LeaveExcelParseResult | null>(null);
  const [showErrorsOnly, setShowErrorsOnly] = useState<boolean>(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFileName('');
    setParseResult(null);
    setShowErrorsOnly(false);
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

  const existingKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const rec of existingRecords) {
      if (rec.id && !rec.id.startsWith('rec-')) {
        set.add(buildLeaveRecordDedupKey(rec));
      }
    }
    return set;
  }, [existingRecords]);

  const overwriteCount = useMemo(() => {
    if (!parseResult) return 0;
    return parseResult.validRecords.filter((rec) =>
      existingKeySet.has(buildLeaveRecordDedupKey(rec))
    ).length;
  }, [parseResult, existingKeySet]);

  if (!isOpen) return null;

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    try {
      await downloadLeaveImportTemplate(employees);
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
    const parsed = parseLeaveExcelArrayBuffer(buffer, employees);
    setParseResult(parsed);
    setShowErrorsOnly(false);
  };

  const handleConfirmImport = async () => {
    if (!parseResult || parseResult.validRecords.length === 0) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onImportRecords(parseResult.validRecords);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Có lỗi xảy ra khi lưu dữ liệu lên Supabase.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const displayedRows = parseResult
    ? showErrorsOnly
      ? parseResult.rows.filter((r) => r.errors.length > 0 || r.isDuplicate)
      : parseResult.rows
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-excel-import-title"
      data-testid="leave-excel-import-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="w-4 h-4 text-emerald-300 shrink-0" />
            <h3 id="leave-excel-import-title" className="text-sm font-bold truncate">
              Nhập Đơn nghỉ &amp; Đi muộn từ Excel (.xlsx)
            </h3>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Đóng hộp thoại nhập Excel đơn nghỉ"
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
                Bước 1: Tải file mẫu chuẩn &amp; chọn file Excel cần nhập
              </div>
              <p className="text-[11px] text-slate-600">
                Cột chuẩn: <span className="font-semibold">Mã NV</span>,{' '}
                <span className="font-semibold">Họ và tên</span>,{' '}
                <span className="font-semibold">Loại đơn</span> (Nghỉ phép năm | Nghỉ không lương | Nghỉ chế độ | Đi muộn),{' '}
                <span className="font-semibold">Từ ngày</span>,{' '}
                <span className="font-semibold">Đến ngày</span> (DD/MM/YYYY),{' '}
                <span className="font-semibold">Số lượng</span>,{' '}
                <span className="font-semibold">Lý do</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isDownloadingTemplate}
                onClick={() => void handleDownloadTemplate()}
                data-testid="leave-download-template-btn"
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
                data-testid="leave-excel-file-input"
                className="hidden"
                aria-label="Chọn tệp Excel đơn nghỉ"
              />
              <button
                type="button"
                disabled={isSaving}
                onClick={() => fileInputRef.current?.click()}
                data-testid="leave-choose-excel-btn"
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
                Nhấn để chọn file Excel (.xlsx / .xls) danh sách Đơn nghỉ &amp; Đi muộn
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Hệ thống tự động đối chiếu Mã NV với danh sách nhân sự và báo lỗi chi tiết theo từng dòng.
              </div>
            </div>
          ) : parseResult.headerError ? (
            <div
              data-testid="leave-excel-header-error"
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
              {/* Parse Summary Bar */}
              <div
                data-testid="leave-excel-summary"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-slate-700">
                    Tệp: <span className="text-[#14539E]">{fileName}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Hợp lệ: {parseResult.validCount} dòng
                  </span>
                  {overwriteCount > 0 && (
                    <span
                      data-testid="leave-excel-overwrite-badge"
                      className="inline-flex items-center gap-1 font-bold text-[#14539E]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Ghi đè: {overwriteCount} đơn đã có
                    </span>
                  )}
                  {parseResult.duplicateCount > 0 && (
                    <span
                      data-testid="leave-excel-duplicate-badge"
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

                {(parseResult.errorCount > 0 || parseResult.duplicateCount > 0) && (
                  <button
                    type="button"
                    onClick={() => setShowErrorsOnly((prev) => !prev)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      showErrorsOnly
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                    }`}
                  >
                    {showErrorsOnly
                      ? `Đang lọc ${parseResult.errorCount + parseResult.duplicateCount} dòng lỗi/trùng`
                      : `Chỉ xem lỗi/trùng (${parseResult.errorCount + parseResult.duplicateCount})`}
                  </button>
                )}
              </div>

              {(parseResult.duplicateCount > 0 || overwriteCount > 0) && (
                <div
                  data-testid="leave-excel-duplicate-warning"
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
                        trong file Excel (cùng <em>Mã NV + Loại đơn + Từ ngày + Đến ngày</em>).
                      </span>
                    </div>
                  )}
                  {overwriteCount > 0 && (
                    <div className="flex items-start gap-2">
                      <RefreshCw className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Có <strong className="font-bold">{overwriteCount} đơn</strong> trùng với dữ liệu hiện có trên hệ thống — sẽ tự động{' '}
                        <strong>cập nhật ghi đè</strong> thay vì chèn thêm bản ghi trùng.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Preview Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="max-h-[340px] overflow-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-[#14539E] text-white font-semibold whitespace-nowrap text-[11px]">
                        <th className="py-2 px-2.5 text-center w-14">Dòng</th>
                        <th className="py-2 px-2.5 w-24">Mã NV</th>
                        <th className="py-2 px-2.5">Nhân sự</th>
                        <th className="py-2 px-2.5 w-32">Loại đơn</th>
                        <th className="py-2 px-2.5 text-center w-36">Thời gian</th>
                        <th className="py-2 px-2.5 text-right w-20">Số lượng</th>
                        <th className="py-2 px-2.5">Lý do / Kết quả kiểm tra</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {displayedRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            Không có dòng dữ liệu nào để hiển thị.
                          </td>
                        </tr>
                      ) : (
                        displayedRows.map((row) => {
                          const hasErr = row.errors.length > 0;
                          const isDup = Boolean(row.isDuplicate);
                          const willUpdate =
                            Boolean(row.record) &&
                            existingKeySet.has(buildLeaveRecordDedupKey(row.record!));
                          const unit = row.leaveType === 'late_early' ? 'giờ' : 'ngày';
                          return (
                            <tr
                              key={row.rowNumber}
                              data-testid={`leave-excel-row-${row.rowNumber}`}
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
                              <td className="py-2 px-2.5 whitespace-nowrap">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                                    hasErr && !row.leaveType
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {row.leaveTypeLabel || '—'}
                                </span>
                              </td>
                              <td className="py-2 px-2.5 text-center font-mono text-[11px] text-slate-700 whitespace-nowrap">
                                {row.rawStartDate === row.rawEndDate || !row.rawEndDate
                                  ? row.rawStartDate || '—'
                                  : `${row.rawStartDate} → ${row.rawEndDate}`}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-800 whitespace-nowrap">
                                {row.amount !== undefined
                                  ? `${formatNumberVN(row.amount)} ${unit}`
                                  : row.rawAmount || '—'}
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
                                      {row.reason || '—'}
                                    </span>
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10.5px] font-bold shrink-0">
                                      <AlertTriangle className="w-3 h-3" />
                                      Trùng dòng {row.duplicateOfRow} (đã bỏ)
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-600 truncate max-w-[195px]">
                                      {row.reason || '—'}
                                    </span>
                                    {willUpdate ? (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-[#14539E] border border-blue-200 text-[10.5px] font-bold shrink-0">
                                        <RefreshCw className="w-2.5 h-2.5" />
                                        Cập nhật ghi đè
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700 shrink-0">
                                        <CheckCircle2 className="w-3 h-3" />
                                        Hợp lệ
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            Trùng (Nhân sự, Loại đơn, Từ ngày, Đến ngày) trên <code className="font-mono font-semibold text-slate-700">leave_logs</code> sẽ tự cập nhật ghi đè, không tạo trùng lặp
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
              disabled={isSaving || !parseResult || parseResult.validCount === 0}
              onClick={() => void handleConfirmImport()}
              data-testid="leave-excel-confirm-import-btn"
              className="h-8.5 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isSaving
                  ? 'Đang lưu...'
                  : `Nhập ${parseResult?.validCount ?? 0} đơn hợp lệ`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
