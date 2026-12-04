import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  appendGlossarySelectionToMultiline,
  filterAndSortGlossaryForCombobox,
  normalizeTargetGroups,
  OvertimeGlossaryEntry,
  resolveAllVerifiedMultilineKorean,
} from '../../../services/hrService';
import {
  normalize24hTime,
  sanitize24hTimeInput,
} from '../../../utils/workScheduleLogic';

export interface InlineEmployeeOvertimeFieldsProps {
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  employeeDepartment?: string;
  selectedOrderNumber: number; // 1-based position in selectedEmployeeIds
  mode: 'per_person' | 'shared';
  startTime: string;
  endTime: string;
  defaultStartTime: string;
  defaultEndTime: string;
  reasonVi: string;
  reasonKr: string;
  krManuallyEdited: boolean;
  glossaryEntries: OvertimeGlossaryEntry[];
  canCopyFromAbove: boolean;
  aboveEmployeeName?: string;
  hasCustomReason: boolean;
  translateMultilineKorean: (
    reasonVi: string,
    glossaryEntries: OvertimeGlossaryEntry[]
  ) => Promise<string>;
  onChangeTime: (startTime: string, endTime: string) => void;
  onChangeReasonVi: (value: string) => void;
  onChangeReasonKr: (value: string, isManual: boolean) => void;
  onSelectGlossaryReason: (nextVi: string, nextKr: string) => void;
  onAutoTranslatedKorean: (translatedKr: string) => void;
  onCopyFromAbove: () => void;
  onClearCustomReason?: () => void;
  onCollapse?: () => void;
}

export const InlineEmployeeOvertimeFields: React.FC<
  InlineEmployeeOvertimeFieldsProps
> = ({
  employeeName,
  employeeCode,
  employeeDepartment,
  selectedOrderNumber,
  mode,
  startTime,
  endTime,
  defaultStartTime,
  defaultEndTime,
  reasonVi,
  reasonKr,
  krManuallyEdited,
  glossaryEntries,
  canCopyFromAbove,
  aboveEmployeeName,
  hasCustomReason,
  translateMultilineKorean,
  onChangeTime,
  onChangeReasonVi,
  onChangeReasonKr,
  onSelectGlossaryReason,
  onAutoTranslatedKorean,
  onCopyFromAbove,
  onClearCustomReason,
  onCollapse,
}) => {
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const latestReasonViRef = useRef(reasonVi);
  latestReasonViRef.current = reasonVi;
  const latestKrCallbackRef = useRef(onAutoTranslatedKorean);
  latestKrCallbackRef.current = onAutoTranslatedKorean;

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);

  const testSuffix = employeeCode || employeeName;

  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isDropdownOpen]);

  const filteredGlossary = useMemo(() => {
    const deptList = normalizeTargetGroups([employeeDepartment || '']);
    return filterAndSortGlossaryForCombobox({
      entries: glossaryEntries,
      selectedGroupFilter: employeeDepartment || 'ALL',
      selectedEmployeeDepartments: deptList,
      searchText: reasonVi,
    });
  }, [glossaryEntries, employeeDepartment, reasonVi]);

  // Auto-translate Vietnamese -> Korean when typing in this row
  useEffect(() => {
    if (krManuallyEdited) {
      setIsTranslating(false);
      return;
    }

    const cleanVi = reasonVi.trim();
    if (!cleanVi) {
      setIsTranslating(false);
      if (reasonKr) {
        latestKrCallbackRef.current('');
      }
      return;
    }

    const verifiedKr = resolveAllVerifiedMultilineKorean(
      reasonVi,
      glossaryEntries
    );
    if (verifiedKr !== null) {
      setIsTranslating(false);
      if (verifiedKr !== reasonKr) {
        latestKrCallbackRef.current(verifiedKr);
      }
      return;
    }

    let cancelled = false;
    setIsTranslating(true);
    const timer = window.setTimeout(async () => {
      try {
        const translated = await translateMultilineKorean(
          reasonVi,
          glossaryEntries
        );
        if (!cancelled && latestReasonViRef.current === reasonVi) {
          latestKrCallbackRef.current(translated);
        }
      } finally {
        if (!cancelled) {
          setIsTranslating(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    reasonVi,
    reasonKr,
    krManuallyEdited,
    glossaryEntries,
    translateMultilineKorean,
  ]);

  const handleForceTranslate = async () => {
    const cleanVi = reasonVi.trim();
    if (!cleanVi) return;
    setIsTranslating(true);
    try {
      const translated = await translateMultilineKorean(
        reasonVi,
        glossaryEntries
      );
      onChangeReasonKr(translated, false);
    } finally {
      setIsTranslating(false);
    }
  };

  const isPerPerson = mode === 'per_person';

  return (
    <div
      data-testid={
        isPerPerson
          ? `manual-per-person-editor-${testSuffix}`
          : 'manual-custom-reason-editor'
      }
      className={`px-3 pb-2.5 pt-2 border-t space-y-2 rounded-b-lg ${
        isPerPerson
          ? 'border-blue-200/80 bg-white/90'
          : 'border-amber-200/80 bg-amber-50/55'
      }`}
    >
      {/* Header row: Individual Start-End Time (in per_person mode) + Copy from above + actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {isPerPerson ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-100/80 text-[#14539E] text-[10px] font-bold tabular-nums">
              #{selectedOrderNumber}
            </span>
            <div className="flex items-center gap-1">
              <div className="relative">
                <Clock className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  aria-label={`Giờ bắt đầu của ${employeeName}`}
                  data-testid={`manual-emp-start-input-${testSuffix}`}
                  value={startTime}
                  onChange={(e) =>
                    onChangeTime(sanitize24hTimeInput(e.target.value), endTime)
                  }
                  onBlur={() =>
                    onChangeTime(
                      normalize24hTime(startTime, defaultStartTime),
                      endTime
                    )
                  }
                  className="w-[68px] h-7 pl-6 pr-1.5 text-[11px] font-mono font-semibold text-slate-800 rounded-md border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <span className="text-[11px] text-slate-400 font-semibold">
                –
              </span>
              <div className="relative">
                <Clock className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  aria-label={`Giờ kết thúc của ${employeeName}`}
                  data-testid={`manual-emp-end-input-${testSuffix}`}
                  value={endTime}
                  onChange={(e) =>
                    onChangeTime(startTime, sanitize24hTimeInput(e.target.value))
                  }
                  onBlur={() =>
                    onChangeTime(
                      startTime,
                      normalize24hTime(endTime, defaultEndTime)
                    )
                  }
                  className="w-[68px] h-7 pl-6 pr-1.5 text-[11px] font-mono font-semibold text-slate-800 rounded-md border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>
          </div>
        ) : (
          <span className="text-[10px] font-semibold text-amber-900">
            Lý do riêng (giữ đúng thứ tự &amp; tự gộp ô liền kề cùng lý do)
          </span>
        )}

        <div className="flex items-center gap-2 ml-auto">
          {canCopyFromAbove && (
            <button
              type="button"
              data-testid={`manual-copy-above-btn-${testSuffix}`}
              title={
                aboveEmployeeName
                  ? `Sao chép giờ và lý do từ ${aboveEmployeeName}`
                  : 'Sao chép giờ và lý do của người liền trên'
              }
              onClick={onCopyFromAbove}
              className="h-6 px-2 rounded-md border border-[#14539E]/35 bg-blue-50 hover:bg-[#14539E] text-[#14539E] hover:text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Copy className="w-3 h-3" />
              <span>Giống người trên</span>
            </button>
          )}

          <button
            type="button"
            disabled={isTranslating || !reasonVi.trim()}
            onClick={() => void handleForceTranslate()}
            className="text-[10px] font-semibold text-[#14539E] hover:underline inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {isTranslating ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3" />
            )}
            <span>{isTranslating ? 'Đang dịch...' : 'Dịch gợi ý'}</span>
          </button>

          {!isPerPerson && hasCustomReason && onClearCustomReason && (
            <button
              type="button"
              onClick={onClearCustomReason}
              className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer whitespace-nowrap"
            >
              Xóa
            </button>
          )}

          {!isPerPerson && onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="text-[10px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
            >
              Thu gọn
            </button>
          )}
        </div>
      </div>

      {/* Inline Vietnamese (with Glossary Combobox) + Korean (with Auto-translate) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div ref={dropdownRef} className="relative">
          <div className="relative">
            <textarea
              rows={2}
              aria-label={`Lý do tiếng Việt của ${employeeName}`}
              data-testid={
                isPerPerson
                  ? `manual-emp-reason-vi-${testSuffix}`
                  : 'manual-custom-reason-vi-input'
              }
              value={reasonVi}
              onFocus={() => setIsDropdownOpen(true)}
              onChange={(e) => {
                onChangeReasonVi(e.target.value);
                if (!isDropdownOpen) setIsDropdownOpen(true);
              }}
              placeholder={
                employeeDepartment
                  ? `Từ điển ${employeeDepartment} hoặc nhập lý do (VN)...`
                  : 'Chọn từ điển hoặc nhập lý do (Tiếng Việt)...'
              }
              className={`w-full pl-2.5 pr-6 py-1 text-[11px] leading-snug text-slate-800 placeholder:text-slate-400 rounded-md border bg-white focus:outline-none focus:border-[#14539E] resize-y ${
                isPerPerson ? 'border-slate-200' : 'border-amber-300'
              }`}
            />
            <button
              type="button"
              aria-label={`Mở từ điển lý do cho ${employeeName}`}
              onClick={() => setIsDropdownOpen((prev) => !prev)}
              className="absolute right-1 top-1 p-1 text-slate-400 hover:text-[#14539E] cursor-pointer"
            >
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform ${
                  isDropdownOpen ? 'rotate-180 text-[#14539E]' : ''
                }`}
              />
            </button>
          </div>

          {isDropdownOpen && filteredGlossary.length > 0 && (
            <div
              data-testid={`manual-emp-glossary-dropdown-${testSuffix}`}
              className="absolute left-0 right-0 top-full mt-1 z-40 rounded-lg border border-slate-200 bg-white shadow-xl max-h-44 overflow-y-auto p-1 space-y-0.5"
            >
              {filteredGlossary.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    const next = appendGlossarySelectionToMultiline({
                      currentVi: reasonVi,
                      currentKr: reasonKr,
                      selectedVi: item.reasonVi,
                      selectedKr: item.reasonKr,
                      entries: glossaryEntries,
                    });
                    onSelectGlossaryReason(next.reasonVi, next.reasonKr);
                    setIsDropdownOpen(false);
                  }}
                  className="w-full text-left px-2 py-1.5 rounded-md text-[11px] hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="line-clamp-2 text-slate-700 font-medium">
                    {item.reasonVi}
                  </span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <textarea
            rows={2}
            aria-label={`Lý do tiếng Hàn của ${employeeName}`}
            data-testid={
              isPerPerson
                ? `manual-emp-reason-kr-${testSuffix}`
                : 'manual-custom-reason-kr-input'
            }
            value={reasonKr}
            onChange={(e) => onChangeReasonKr(e.target.value, true)}
            placeholder="Lý do (Tiếng Hàn - tự động dịch gợi ý)..."
            className={`w-full px-2.5 py-1 text-[11px] leading-snug text-slate-800 placeholder:text-slate-400 rounded-md border bg-white focus:outline-none focus:border-[#14539E] resize-y ${
              isPerPerson ? 'border-slate-200' : 'border-amber-300'
            }`}
          />
        </div>
      </div>
    </div>
  );
};

export default InlineEmployeeOvertimeFields;
