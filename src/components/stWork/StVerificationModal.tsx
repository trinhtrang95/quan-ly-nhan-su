import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  X,
} from 'lucide-react';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import {
  computeAutoVerificationStatus,
  ST_VERIFICATION_STATUSES,
  StLotResult,
  StVerification,
  StVerificationStatus,
  StVerificationWithProduct,
} from '../../utils/stWorkLogic';
import { saveStVerificationForProduct } from '../../services/stWorkService';

export interface StVerificationModalProps {
  item: StVerificationWithProduct | null;
  onClose: () => void;
  onSaved: (saved: StVerification) => void;
  onRefresh: () => Promise<void>;
  onShowToast?: (message: string) => void;
}

interface LotFormValues {
  lot1Result: StLotResult | null;
  lot2Result: StLotResult | null;
  lot3Result: StLotResult | null;
  lot1Note: string;
  lot2Note: string;
  lot3Note: string;
}

function toInputStr(num: number | null | undefined): string {
  if (num === null || num === undefined || Number.isNaN(num)) return '';
  return String(num);
}

function parseOptionalNumberInput(
  raw: string,
  fieldLabel: string
): { valid: boolean; value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      valid: false,
      value: null,
      error: `${fieldLabel} phải là số hợp lệ (>= 0).`,
    };
  }
  return { valid: true, value: parsed };
}

export const StVerificationModal: React.FC<StVerificationModalProps> = ({
  item,
  onClose,
  onSaved,
  onRefresh,
  onShowToast,
}) => {
  const [stStatus, setStStatus] =
    useState<StVerificationStatus>('Chưa kiểm tra');
  const [lots, setLots] = useState<LotFormValues>({
    lot1Result: null,
    lot2Result: null,
    lot3Result: null,
    lot1Note: '',
    lot2Note: '',
    lot3Note: '',
  });
  const [standardSt, setStandardSt] = useState<string>('');
  const [actualSt, setActualSt] = useState<string>('');
  const [standardWorkers, setStandardWorkers] = useState<string>('');
  const [actualWorkers, setActualWorkers] = useState<string>('');
  const [conclusion, setConclusion] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!item) return;
    const v = item.verification;
    setStStatus(v.st_status);
    setLots({
      lot1Result: v.lot1_result,
      lot2Result: v.lot2_result,
      lot3Result: v.lot3_result,
      lot1Note: v.lot1_note || '',
      lot2Note: v.lot2_note || '',
      lot3Note: v.lot3_note || '',
    });
    setStandardSt(toInputStr(v.standard_st));
    setActualSt(toInputStr(v.actual_st));
    setStandardWorkers(toInputStr(v.standard_workers));
    setActualWorkers(toInputStr(v.actual_workers));
    setConclusion(v.conclusion || '');
    setErrorMsg('');
  }, [item]);

  if (!item) return null;

  const handleClose = () => {
    if (isSaving) return;
    setErrorMsg('');
    onClose();
  };

  const handleSelectLotResult = (
    lotIndex: 1 | 2 | 3,
    nextResult: StLotResult | null
  ) => {
    setLots((prev) => {
      const next: LotFormValues = {
        ...prev,
        lot1Result: lotIndex === 1 ? nextResult : prev.lot1Result,
        lot2Result: lotIndex === 2 ? nextResult : prev.lot2Result,
        lot3Result: lotIndex === 3 ? nextResult : prev.lot3Result,
      };
      const autoStatus = computeAutoVerificationStatus(
        next.lot1Result,
        next.lot2Result,
        next.lot3Result
      );
      setStStatus(autoStatus);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const stdStParsed = parseOptionalNumberInput(
      standardSt,
      'ST tiêu chuẩn (sec)'
    );
    if (!stdStParsed.valid) {
      setErrorMsg(stdStParsed.error || '');
      return;
    }
    const actStParsed = parseOptionalNumberInput(actualSt, 'ST thực tế (sec)');
    if (!actStParsed.valid) {
      setErrorMsg(actStParsed.error || '');
      return;
    }
    const stdWorkersParsed = parseOptionalNumberInput(
      standardWorkers,
      'Số người ST'
    );
    if (!stdWorkersParsed.valid) {
      setErrorMsg(stdWorkersParsed.error || '');
      return;
    }
    const actWorkersParsed = parseOptionalNumberInput(
      actualWorkers,
      'Số người thực tế'
    );
    if (!actWorkersParsed.valid) {
      setErrorMsg(actWorkersParsed.error || '');
      return;
    }

    setErrorMsg('');
    setIsSaving(true);
    try {
      const saved = await saveStVerificationForProduct(
        {
          id: item.verification.id || null,
          product_id: item.verification.product_id,
        },
        {
          st_status: stStatus,
          lot1_result: lots.lot1Result,
          lot2_result: lots.lot2Result,
          lot3_result: lots.lot3Result,
          lot1_note: lots.lot1Note.trim() || null,
          lot2_note: lots.lot2Note.trim() || null,
          lot3_note: lots.lot3Note.trim() || null,
          standard_st: stdStParsed.value,
          actual_st: actStParsed.value,
          standard_workers: stdWorkersParsed.value,
          actual_workers: actWorkersParsed.value,
          conclusion: conclusion.trim() || null,
        }
      );

      onSaved(saved);
      await onRefresh();
      onShowToast?.(
        `Đã cập nhật kiểm chứng ST cho mã "${
          item.productCode || item.modelName || item.verification.product_id
        }".`
      );
      onClose();
    } catch (err) {
      const msg = getFriendlyErrorMessage(err);
      setErrorMsg(msg);
      onShowToast?.(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const lotCards: Array<{
    index: 1 | 2 | 3;
    title: string;
    result: StLotResult | null;
    note: string;
    onNoteChange: (val: string) => void;
  }> = [
    {
      index: 1,
      title: 'LOT 1',
      result: lots.lot1Result,
      note: lots.lot1Note,
      onNoteChange: (val) => setLots((p) => ({ ...p, lot1Note: val })),
    },
    {
      index: 2,
      title: 'LOT 2',
      result: lots.lot2Result,
      note: lots.lot2Note,
      onNoteChange: (val) => setLots((p) => ({ ...p, lot2Note: val })),
    },
    {
      index: 3,
      title: 'LOT 3',
      result: lots.lot3Result,
      note: lots.lot3Note,
      onNoteChange: (val) => setLots((p) => ({ ...p, lot3Note: val })),
    },
  ];

  const statusBadgeClass =
    stStatus === 'Đã kiểm tra'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
      : stStatus === 'Đang kiểm tra'
      ? 'bg-amber-50 border-amber-200 text-amber-700'
      : 'bg-slate-100 border-slate-300 text-slate-700';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cập nhật kiểm chứng ST ${item.productCode || item.modelName}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <form
        data-testid="st-verification-modal"
        onSubmit={handleSubmit}
        className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex items-start justify-between gap-2 bg-slate-50/80 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-blue-50 border border-blue-200 text-[#14539E] inline-flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-3.5 h-3.5" />
              </span>
              <h2 className="text-sm font-bold text-slate-900">
                Kiểm chứng ST sản phẩm sản xuất lần đầu
              </h2>
              <span
                data-testid="st-verification-modal-status-badge"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${statusBadgeClass}`}
              >
                {stStatus === 'Đã kiểm tra' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                <span>{stStatus}</span>
              </span>
            </div>
            <div className="text-xs font-medium text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span>
                CODE / Mã hàng:{' '}
                <strong className="font-mono font-bold text-[#14539E]">
                  {item.productCode || '—'}
                </strong>
              </span>
              <span>
                MODEL / Tên hàng:{' '}
                <strong className="text-slate-800">{item.modelName || '—'}</strong>
              </span>
              <span>
                Khách hàng:{' '}
                <strong className="text-slate-800">
                  {item.customerShortName || '—'}
                </strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            aria-label="Đóng cửa sổ kiểm chứng ST"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 overflow-y-auto space-y-2.5 text-xs">
          {/* Phần 1 — Kết quả kiểm chứng sau 3 LOT & Nội dung thay đổi / điều chỉnh */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <h3 className="text-[11.5px] font-bold text-slate-800 uppercase tracking-tight">
                Phần 1 — Kết quả kiểm chứng sau 3 LOT &amp; Nội dung thay đổi / điều chỉnh
              </h3>
              <div className="flex items-center gap-1.5 shrink-0">
                <label
                  htmlFor="st-verification-status-select"
                  className="text-[11px] font-semibold text-slate-600 whitespace-nowrap"
                >
                  Trạng thái kiểm tra:
                </label>
                <select
                  id="st-verification-status-select"
                  data-testid="st-verification-status-select"
                  value={stStatus}
                  onChange={(e) =>
                    setStStatus(e.target.value as StVerificationStatus)
                  }
                  className="h-7 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
                >
                  {ST_VERIFICATION_STATUSES.map((statusOpt) => (
                    <option key={statusOpt} value={statusOpt}>
                      {statusOpt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              {lotCards.map((lot) => (
                <div
                  key={lot.index}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-800 text-xs">
                      {lot.title}
                    </span>

                    <div
                      role="group"
                      aria-label={`Kết quả ${lot.title}`}
                      className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-50 p-0.5 gap-0.5"
                    >
                      <button
                        type="button"
                        data-testid={`st-verif-lot${lot.index}-empty`}
                        onClick={() => handleSelectLotResult(lot.index, null)}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          lot.result === null
                            ? 'bg-slate-700 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                        }`}
                      >
                        Chưa nhập (Trống)
                      </button>
                      <button
                        type="button"
                        data-testid={`st-verif-lot${lot.index}-pass`}
                        onClick={() => handleSelectLotResult(lot.index, 'Đạt')}
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          lot.result === 'Đạt'
                            ? 'bg-emerald-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        Đạt
                      </button>
                      <button
                        type="button"
                        data-testid={`st-verif-lot${lot.index}-fail`}
                        onClick={() =>
                          handleSelectLotResult(lot.index, 'Chưa đạt')
                        }
                        className={`h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          lot.result === 'Chưa đạt'
                            ? 'bg-rose-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        Chưa đạt
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`st-verif-lot${lot.index}-note`}
                      className="block text-[11px] font-medium text-slate-600 mb-0.5"
                    >
                      Nội dung thay đổi / điều chỉnh ({lot.title})
                    </label>
                    <input
                      id={`st-verif-lot${lot.index}-note`}
                      data-testid={`st-verif-lot${lot.index}-note`}
                      type="text"
                      value={lot.note}
                      onChange={(e) => lot.onNoteChange(e.target.value)}
                      placeholder={`Nhập nội dung thay đổi / điều chỉnh ${lot.title} (nếu có)...`}
                      className="w-full h-7 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Phần 2 — Thông số ST & Nhân lực */}
          <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Phần 2 — Thông số ST & Nhân lực
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="st-verif-standard-st"
                  className="block font-semibold text-slate-700 mb-0.5"
                >
                  ST tiêu chuẩn (sec)
                </label>
                <input
                  id="st-verif-standard-st"
                  data-testid="st-verif-standard-st"
                  type="number"
                  step="any"
                  min="0"
                  value={standardSt}
                  onChange={(e) => setStandardSt(e.target.value)}
                  placeholder="VD: 45.5"
                  className="w-full h-7 px-2.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <label
                  htmlFor="st-verif-actual-st"
                  className="block font-semibold text-slate-700 mb-0.5"
                >
                  ST thực tế (sec)
                </label>
                <input
                  id="st-verif-actual-st"
                  data-testid="st-verif-actual-st"
                  type="number"
                  step="any"
                  min="0"
                  value={actualSt}
                  onChange={(e) => setActualSt(e.target.value)}
                  placeholder="VD: 42.0"
                  className="w-full h-7 px-2.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <label
                  htmlFor="st-verif-standard-workers"
                  className="block font-semibold text-slate-700 mb-0.5"
                >
                  Số người ST
                </label>
                <input
                  id="st-verif-standard-workers"
                  data-testid="st-verif-standard-workers"
                  type="number"
                  step="any"
                  min="0"
                  value={standardWorkers}
                  onChange={(e) => setStandardWorkers(e.target.value)}
                  placeholder="VD: 4"
                  className="w-full h-7 px-2.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>

              <div>
                <label
                  htmlFor="st-verif-actual-workers"
                  className="block font-semibold text-slate-700 mb-0.5"
                >
                  Số người thực tế
                </label>
                <input
                  id="st-verif-actual-workers"
                  data-testid="st-verif-actual-workers"
                  type="number"
                  step="any"
                  min="0"
                  value={actualWorkers}
                  onChange={(e) => setActualWorkers(e.target.value)}
                  placeholder="VD: 4"
                  className="w-full h-7 px-2.5 font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="st-verif-conclusion"
                className="block font-semibold text-slate-700 mb-0.5"
              >
                Kết luận
              </label>
              <textarea
                id="st-verif-conclusion"
                data-testid="st-verif-conclusion"
                rows={2}
                value={conclusion}
                onChange={(e) => setConclusion(e.target.value)}
                placeholder="VD: Cố định ST ở LOT 2, ST OK / Cố định ST..."
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] resize-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="st-verification-modal-error"
              className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleClose}
            className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving}
            data-testid="st-verification-save-btn"
            className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>Lưu kiểm chứng ST</span>
          </button>
        </div>
      </form>
    </div>
  );
};
