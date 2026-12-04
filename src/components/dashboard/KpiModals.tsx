import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  Scale,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  autoBalanceGroupThresholds,
  evaluateGroupThresholdsBalance,
  formatKpiNumberVN,
  GroupThresholdEntry,
  GroupThresholdsMap,
  resolveGroupThresholds,
  WorkHoursThresholds,
} from '../../utils/departmentKpiLogic';

interface GroupHeadcountItem {
  groupName: string;
  headcount: number;
}

interface KpiThresholdSettingsModalProps {
  isOpen: boolean;
  overallThresholds: WorkHoursThresholds;
  groupThresholds: GroupThresholdsMap;
  groupHeadcounts: GroupHeadcountItem[];
  onClose: () => void;
  onSave: (payload: {
    overallThresholds: WorkHoursThresholds;
    groupThresholds: GroupThresholdsMap;
  }) => Promise<void> | void;
}

interface DraftThresholdInputs {
  adminMinPct: string;
  ot150MaxPct: string;
  ot200MaxPct: string;
}

function clampPctInput(raw: string): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

function toDraftStrings(t: WorkHoursThresholds): DraftThresholdInputs {
  return {
    adminMinPct: String(t.adminMinPct),
    ot150MaxPct: String(t.ot150MaxPct),
    ot200MaxPct: String(t.ot200MaxPct),
  };
}

function isDifferentFromOverall(
  group: WorkHoursThresholds,
  overall: WorkHoursThresholds
): boolean {
  return (
    Math.abs(group.adminMinPct - overall.adminMinPct) > 0.01 ||
    Math.abs(group.ot150MaxPct - overall.ot150MaxPct) > 0.01 ||
    Math.abs(group.ot200MaxPct - overall.ot200MaxPct) > 0.01
  );
}

export const KpiThresholdSettingsModal: React.FC<KpiThresholdSettingsModalProps> = ({
  isOpen,
  overallThresholds,
  groupThresholds,
  groupHeadcounts,
  onClose,
  onSave,
}) => {
  const [overallDraft, setOverallDraft] = useState<DraftThresholdInputs>(() =>
    toDraftStrings(overallThresholds)
  );
  const [groupDrafts, setGroupDrafts] = useState<Record<string, DraftThresholdInputs>>({});
  const [isSaving, setIsSaving] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setOverallDraft(toDraftStrings(overallThresholds));
    const initialGroups: Record<string, DraftThresholdInputs> = {};
    for (const item of groupHeadcounts) {
      const resolved = resolveGroupThresholds(
        item.groupName,
        groupThresholds,
        overallThresholds
      );
      initialGroups[item.groupName] = toDraftStrings(resolved);
    }
    setGroupDrafts(initialGroups);
  }, [isOpen, overallThresholds, groupThresholds, groupHeadcounts]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const parsedOverall: WorkHoursThresholds = useMemo(
    () => ({
      adminMinPct: clampPctInput(overallDraft.adminMinPct),
      ot150MaxPct: clampPctInput(overallDraft.ot150MaxPct),
      ot200MaxPct: clampPctInput(overallDraft.ot200MaxPct),
    }),
    [overallDraft]
  );

  const parsedGroupEntries: GroupThresholdEntry[] = useMemo(
    () =>
      groupHeadcounts.map((item) => {
        const draft = groupDrafts[item.groupName];
        return {
          groupName: item.groupName,
          headcount: item.headcount,
          thresholds: draft
            ? {
                adminMinPct: clampPctInput(draft.adminMinPct),
                ot150MaxPct: clampPctInput(draft.ot150MaxPct),
                ot200MaxPct: clampPctInput(draft.ot200MaxPct),
              }
            : { ...parsedOverall },
        };
      }),
    [groupHeadcounts, groupDrafts, parsedOverall]
  );

  const balance = useMemo(
    () => evaluateGroupThresholdsBalance(parsedOverall, parsedGroupEntries),
    [parsedOverall, parsedGroupEntries]
  );

  if (!isOpen) return null;

  const handleApplyCommonToAll = () => {
    const next: Record<string, DraftThresholdInputs> = {};
    for (const item of groupHeadcounts) {
      next[item.groupName] = toDraftStrings(parsedOverall);
    }
    setGroupDrafts(next);
  };

  const handleAutoBalance = () => {
    const balancedMap = autoBalanceGroupThresholds(parsedOverall, parsedGroupEntries);
    const next: Record<string, DraftThresholdInputs> = {};
    for (const item of groupHeadcounts) {
      const target = balancedMap[item.groupName] ?? parsedOverall;
      next[item.groupName] = toDraftStrings(target);
    }
    setGroupDrafts(next);
  };

  const handleGroupInputChange = (
    groupName: string,
    field: keyof DraftThresholdInputs,
    value: string
  ) => {
    setGroupDrafts((prev) => {
      const current = prev[groupName] ?? toDraftStrings(parsedOverall);
      return {
        ...prev,
        [groupName]: {
          ...current,
          [field]: value,
        },
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const nextGroupMap: GroupThresholdsMap = {};
      for (const entry of parsedGroupEntries) {
        nextGroupMap[entry.groupName] = { ...entry.thresholds };
      }
      await onSave({
        overallThresholds: parsedOverall,
        groupThresholds: nextGroupMap,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const deviationMessages: string[] = [];
  if (!balance.adminOk && balance.adminDeficitPct > 0) {
    deviationMessages.push(
      `HC thiếu ${formatKpiNumberVN(balance.adminDeficitPct, 1)}%`
    );
  }
  if (!balance.ot150Ok && balance.ot150ExcessPct > 0) {
    deviationMessages.push(
      `TC 150% vượt +${formatKpiNumberVN(balance.ot150ExcessPct, 1)}%`
    );
  }
  if (!balance.ot200Ok && balance.ot200ExcessPct > 0) {
    deviationMessages.push(
      `TC 200% vượt +${formatKpiNumberVN(balance.ot200ExcessPct, 1)}%`
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kpi-threshold-modal-title"
      data-testid="kpi-threshold-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-blue-200 shrink-0" />
            <h3 id="kpi-threshold-modal-title" className="text-sm font-bold truncate">
              Cài đặt ngưỡng đánh giá Quỹ giờ (Tuần – Tháng – Năm)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt ngưỡng mục tiêu"
            className="p-1 rounded-lg hover:bg-white/15 text-blue-100 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5">
            {/* PHẦN 1: Mục tiêu chung của toàn Bộ phận */}
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5 space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#14539E]">
                    1. Mục tiêu chung của toàn Bộ phận
                  </div>
                  <button
                    type="button"
                    data-testid="btn-apply-common-to-all-groups"
                    onClick={handleApplyCommonToAll}
                    className="h-7 px-2.5 rounded-lg border border-[#14539E]/35 bg-white hover:bg-blue-50 text-[#14539E] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CopyCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Áp dụng mức chung cho tất cả nhóm</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-600">
                  Áp dụng đánh giá 4 Thẻ KPI tổng hợp (khi lọc Nhóm: Tất cả) và dòng TỔNG CỘNG BỘ PHẬN.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Hành chính 100% (&ge; %)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={overallDraft.adminMinPct}
                    onChange={(e) =>
                      setOverallDraft((prev) => ({ ...prev, adminMinPct: e.target.value }))
                    }
                    data-testid="threshold-input-admin"
                    className="w-full h-8.5 px-3 rounded-lg border border-slate-300 text-xs font-mono font-bold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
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
                    value={overallDraft.ot150MaxPct}
                    onChange={(e) =>
                      setOverallDraft((prev) => ({ ...prev, ot150MaxPct: e.target.value }))
                    }
                    data-testid="threshold-input-150"
                    className="w-full h-8.5 px-3 rounded-lg border border-slate-300 text-xs font-mono font-bold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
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
                    value={overallDraft.ot200MaxPct}
                    onChange={(e) =>
                      setOverallDraft((prev) => ({ ...prev, ot200MaxPct: e.target.value }))
                    }
                    data-testid="threshold-input-200"
                    className="w-full h-8.5 px-3 rounded-lg border border-slate-300 text-xs font-mono font-bold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>
            </div>

            {/* PHẦN 2: Thanh Kiểm soát Cân đối Mục tiêu 8 Nhóm vs Mục tiêu chung Bộ phận */}
            {balance.isBalanced ? (
              <div
                data-testid="kpi-balance-status-ok"
                className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-800">
                      Đảm bảo mục tiêu chung Bộ phận
                    </div>
                    <div className="text-[11px] text-emerald-700/90 font-mono tabular-nums mt-0.5">
                      Bình quân theo nhân sự ({balance.totalHeadcount} NV): HC{' '}
                      <strong>{formatKpiNumberVN(balance.weightedAdminMinPct, 1)}%</strong> • TC
                      150%:{' '}
                      <strong>{formatKpiNumberVN(balance.weightedOt150MaxPct, 1)}%</strong> • TC
                      200%:{' '}
                      <strong>{formatKpiNumberVN(balance.weightedOt200MaxPct, 1)}%</strong>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div
                data-testid="kpi-balance-status-warn"
                className="rounded-xl border border-rose-200 bg-rose-50/85 px-3.5 py-2.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Vượt mục tiêu chung Bộ phận</span>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-auto-balance-groups"
                    onClick={handleAutoBalance}
                    className="h-7 px-2.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Scale className="w-3.5 h-3.5 shrink-0" />
                    <span>Tự động cân đối bù trừ</span>
                  </button>
                </div>
                <div className="text-[11px] text-rose-700 font-semibold">
                  Chênh lệch: {deviationMessages.join(' • ')}
                </div>
                <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                  Bình quân hiện tại ({balance.totalHeadcount} NV): HC{' '}
                  <strong className={!balance.adminOk ? 'text-rose-700' : 'text-slate-800'}>
                    {formatKpiNumberVN(balance.weightedAdminMinPct, 1)}%
                  </strong>{' '}
                  • TC 150%:{' '}
                  <strong className={!balance.ot150Ok ? 'text-rose-700' : 'text-slate-800'}>
                    {formatKpiNumberVN(balance.weightedOt150MaxPct, 1)}%
                  </strong>{' '}
                  • TC 200%:{' '}
                  <strong className={!balance.ot200Ok ? 'text-rose-700' : 'text-slate-800'}>
                    {formatKpiNumberVN(balance.weightedOt200MaxPct, 1)}%
                  </strong>
                </div>
              </div>
            )}

            {/* PHẦN 3: Bảng Mục tiêu riêng theo từng Nhóm */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800">
                  2. Mục tiêu riêng theo từng Nhóm ({parsedGroupEntries.length} nhóm)
                </div>
                <div className="text-[10.5px] text-slate-500">
                  Trọng số cân đối tính theo số nhân sự đang làm việc của từng nhóm
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px] whitespace-nowrap">
                      <th className="py-2 px-3">Nhóm</th>
                      <th className="py-2 px-2 text-center w-32">Hành chính (&ge; %)</th>
                      <th className="py-2 px-2 text-center w-36">Tăng ca 150% (&le; %)</th>
                      <th className="py-2 px-2 text-center w-36">Tăng ca 200% (&le; %)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {parsedGroupEntries.map((entry) => {
                      const draft =
                        groupDrafts[entry.groupName] ?? toDraftStrings(parsedOverall);
                      const isCustom = isDifferentFromOverall(
                        entry.thresholds,
                        parsedOverall
                      );

                      return (
                        <tr
                          key={entry.groupName}
                          data-testid={`group-threshold-row-${entry.groupName}`}
                          className={isCustom ? 'bg-blue-50/30' : 'hover:bg-slate-50/70'}
                        >
                          <td className="py-1.5 px-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800 whitespace-nowrap">
                                {entry.groupName}
                              </span>
                              <span className="text-[10.5px] font-mono text-slate-500 whitespace-nowrap">
                                {entry.headcount} NV
                              </span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-center">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              aria-label={`Hành chính nhóm ${entry.groupName}`}
                              data-testid={`group-threshold-admin-${entry.groupName}`}
                              value={draft.adminMinPct}
                              onChange={(e) =>
                                handleGroupInputChange(
                                  entry.groupName,
                                  'adminMinPct',
                                  e.target.value
                                )
                              }
                              className={`w-22 h-7.5 px-2 rounded-md border text-right font-mono tabular-nums text-xs focus:outline-none focus:border-[#14539E] ${
                                Math.abs(
                                  entry.thresholds.adminMinPct - parsedOverall.adminMinPct
                                ) > 0.01
                                  ? 'border-[#14539E]/60 bg-blue-50/50 font-bold text-[#14539E]'
                                  : 'border-slate-300 bg-white font-semibold text-slate-800'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-center">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              aria-label={`Tăng ca 150% nhóm ${entry.groupName}`}
                              data-testid={`group-threshold-150-${entry.groupName}`}
                              value={draft.ot150MaxPct}
                              onChange={(e) =>
                                handleGroupInputChange(
                                  entry.groupName,
                                  'ot150MaxPct',
                                  e.target.value
                                )
                              }
                              className={`w-22 h-7.5 px-2 rounded-md border text-right font-mono tabular-nums text-xs focus:outline-none focus:border-[#14539E] ${
                                Math.abs(
                                  entry.thresholds.ot150MaxPct - parsedOverall.ot150MaxPct
                                ) > 0.01
                                  ? 'border-[#14539E]/60 bg-blue-50/50 font-bold text-[#14539E]'
                                  : 'border-slate-300 bg-white font-semibold text-slate-800'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-center">
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="100"
                              aria-label={`Tăng ca 200% nhóm ${entry.groupName}`}
                              data-testid={`group-threshold-200-${entry.groupName}`}
                              value={draft.ot200MaxPct}
                              onChange={(e) =>
                                handleGroupInputChange(
                                  entry.groupName,
                                  'ot200MaxPct',
                                  e.target.value
                                )
                              }
                              className={`w-22 h-7.5 px-2 rounded-md border text-right font-mono tabular-nums text-xs focus:outline-none focus:border-[#14539E] ${
                                Math.abs(
                                  entry.thresholds.ot200MaxPct - parsedOverall.ot200MaxPct
                                ) > 0.01
                                  ? 'border-[#14539E]/60 bg-blue-50/50 font-bold text-[#14539E]'
                                  : 'border-slate-300 bg-white font-semibold text-slate-800'
                              }`}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] text-slate-500">
              Đồng bộ Realtime cho KPI Tuần – Tháng – Năm
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-8.5 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSaving}
                data-testid="kpi-threshold-save-btn"
                className="h-8.5 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'Đang lưu...' : 'Lưu ngưỡng'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
