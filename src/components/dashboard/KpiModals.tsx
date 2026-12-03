import React, { useEffect, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { WorkHoursThresholds } from '../../utils/departmentKpiLogic';

interface KpiThresholdSettingsModalProps {
  isOpen: boolean;
  thresholds: WorkHoursThresholds;
  onClose: () => void;
  onSave: (thresholds: WorkHoursThresholds) => Promise<void> | void;
}

export const KpiThresholdSettingsModal: React.FC<KpiThresholdSettingsModalProps> = ({
  isOpen,
  thresholds,
  onClose,
  onSave,
}) => {
  const [adminMinPct, setAdminMinPct] = useState<string>(String(thresholds.adminMinPct));
  const [ot150MaxPct, setOt150MaxPct] = useState<string>(String(thresholds.ot150MaxPct));
  const [ot200MaxPct, setOt200MaxPct] = useState<string>(String(thresholds.ot200MaxPct));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAdminMinPct(String(thresholds.adminMinPct));
    setOt150MaxPct(String(thresholds.ot150MaxPct));
    setOt200MaxPct(String(thresholds.ot200MaxPct));
  }, [isOpen, thresholds]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const nextThresholds: WorkHoursThresholds = {
        adminMinPct: Math.max(0, Math.min(100, Number(adminMinPct) || 0)),
        ot150MaxPct: Math.max(0, Math.min(100, Number(ot150MaxPct) || 0)),
        ot200MaxPct: Math.max(0, Math.min(100, Number(ot200MaxPct) || 0)),
      };
      await onSave(nextThresholds);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kpi-threshold-modal-title"
      data-testid="kpi-threshold-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-200" />
            <h3 id="kpi-threshold-modal-title" className="text-sm font-bold">
              Cài đặt ngưỡng đánh giá Quỹ giờ (Tuần – Tháng – Năm)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt ngưỡng mục tiêu"
            className="p-1 rounded-lg hover:bg-white/15 text-blue-100 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 space-y-3">
            <div className="text-xs font-bold text-[#14539E]">
              Ngưỡng tỷ lệ quỹ giờ quy đổi (Hệ số 1.0 / 1.5 / 2.0)
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Dùng chung cho thẻ tổng hợp và đánh giá trạng thái Đạt / Vượt ngưỡng của từng nhóm trên kỳ Tuần, Tháng, Năm.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Hành chính 100% (&ge; %)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={adminMinPct}
                  onChange={(e) => setAdminMinPct(e.target.value)}
                  data-testid="threshold-input-admin"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tăng ca 150% (&le; %)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={ot150MaxPct}
                  onChange={(e) => setOt150MaxPct(e.target.value)}
                  data-testid="threshold-input-150"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tăng ca 200% (&le; %)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={ot200MaxPct}
                  onChange={(e) => setOt200MaxPct(e.target.value)}
                  data-testid="threshold-input-200"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="kpi-threshold-save-btn"
              className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSaving ? 'Đang lưu...' : 'Lưu ngưỡng'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
