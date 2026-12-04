import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileEdit,
  Info,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DepartmentGroup,
  Employee,
} from '../../../types/hr';
import {
  appendGlossarySelectionToMultiline,
  buildOnLeaveEmployeeMapForDate,
  fetchActiveLeaveRecordsForOvertimeCheck,
  filterAndSortGlossaryForCombobox,
  getLeaveTypeShortLabel,
  getLocalTodayIsoDate,
  normalizeOvertimeGroupKey,
  normalizeTargetGroups,
  OvertimeBlockInput,
  OvertimeGlossaryEntry,
  OvertimeGroupEditSeed,
  OvertimeLeaveCheckEntry,
  resolveAllVerifiedMultilineKorean,
  saveBlockAndCustomReasonsToGlossary,
  shiftIsoDateDays,
} from '../../../services/hrService';
import {
  type CompanyHoliday,
  evaluateOvertimeDaySchedule,
  normalize24hTime,
  sanitize24hTimeInput,
  type WorkShift,
} from '../../../utils/workScheduleLogic';
import {
  ConfirmableOvertimeBlockPayload,
  OvertimeModalPresetContext,
} from './ZaloScheduleScanModal';
import {
  isEmployeeActiveOnDate,
  sortEmployees,
} from '../../../utils/hrCalculations';
import {
  buildPerPersonPayloadSummary,
  buildPrevDaySplitPayloads,
  filterEmployeesByQuery,
  groupSelectedEmployeesByDepartment,
  hydratePerPersonStateFromEditSeed,
  insertSelectedEmployeeIdByReferenceOrder,
  isSelectionMatchingReferenceOrder,
  moveSelectedEmployeeId,
  orderEmployeesForModalDisplay,
  type OvertimeModalReasonEntryMode,
  type OvertimePrevDayGroupConfig,
  shouldOpenPerPersonModeFromEditSeed,
} from '../../../utils/overtimeFormsService';
import { InlineEmployeeOvertimeFields } from './InlineEmployeeOvertimeFields';

export interface ManualOvertimeGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultDate: string;
  employees: Employee[];
  groups: DepartmentGroup[];
  leaveRecords: OvertimeLeaveCheckEntry[];
  existingBlocks: OvertimeBlockInput[];
  glossaryEntries: OvertimeGlossaryEntry[];
  workShifts: WorkShift[];
  companyHolidays: CompanyHoliday[];
  presetContext?: OvertimeModalPresetContext | null;
  editSeed?: OvertimeGroupEditSeed | null;
  onResolvePrevDayEditSeed?: (targetIsoDate: string) => OvertimeGroupEditSeed | null;
  translateMultilineKorean: (
    reasonVi: string,
    glossaryEntries: OvertimeGlossaryEntry[]
  ) => Promise<string>;
  onGlossaryEntriesUpdated?: (entries: OvertimeGlossaryEntry[]) => void;
  onLeaveRecordsRefreshed?: (records: OvertimeLeaveCheckEntry[]) => void;
  onConfirm: (
    payload: ConfirmableOvertimeBlockPayload,
    options?: { keepModalOpen?: boolean }
  ) => Promise<void>;
  onConfirmEdit?: (
    payload: ConfirmableOvertimeBlockPayload | ConfirmableOvertimeBlockPayload[],
    editingBlockIndices: number[]
  ) => Promise<void>;
  onConfirmMultiple?: (
    payloads: ConfirmableOvertimeBlockPayload[],
    options?: { keepModalOpen?: boolean }
  ) => Promise<void>;
}

const QUICK_END_PRESETS = ['18:10', '19:10', '20:10', '20:40'] as const;

function formatIsoToDDMMYYYY(isoDate: string): string {
  const m = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatIsoToDDMM(isoDate: string): string {
  const m = (isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}`;
}

function isPrevDaySelectionGroupedCleanly(
  selectedIds: string[],
  employeeMap: Map<string, Employee>,
  referenceAllIds: string[]
): boolean {
  if (selectedIds.length <= 1) return true;
  const closedDepts = new Set<string>();
  let currentDept: string | null = null;
  for (const id of selectedIds) {
    const deptKey =
      normalizeOvertimeGroupKey(employeeMap.get(id)?.department) || '__other__';
    if (deptKey !== currentDept) {
      if (closedDepts.has(deptKey)) return false;
      if (currentDept !== null) closedDepts.add(currentDept);
      currentDept = deptKey;
    }
  }
  const rankMap = new Map<string, number>();
  referenceAllIds.forEach((id, idx) => {
    if (!rankMap.has(id)) rankMap.set(id, idx);
  });
  let prevDept: string | null = null;
  let lastRank = -1;
  for (const id of selectedIds) {
    const deptKey =
      normalizeOvertimeGroupKey(employeeMap.get(id)?.department) || '__other__';
    if (deptKey !== prevDept) {
      prevDept = deptKey;
      lastRank = -1;
    }
    const rank = rankMap.get(id);
    if (rank !== undefined) {
      if (rank < lastRank) return false;
      lastRank = rank;
    }
  }
  return true;
}

export const ManualOvertimeGroupModal: React.FC<ManualOvertimeGroupModalProps> = ({
  isOpen,
  onClose,
  defaultDate,
  employees,
  groups,
  leaveRecords,
  existingBlocks,
  glossaryEntries,
  workShifts,
  companyHolidays,
  presetContext = null,
  editSeed = null,
  onResolvePrevDayEditSeed,
  translateMultilineKorean,
  onGlossaryEntriesUpdated,
  onLeaveRecordsRefreshed,
  onConfirm,
  onConfirmEdit,
  onConfirmMultiple,
}) => {
  const reasonDropdownRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);
  const wasPrevDayMultiGroupRef = useRef(false);
  const lastEditSeedRef = useRef<OvertimeGroupEditSeed | null>(null);
  const [activeEditSeed, setActiveEditSeed] =
    useState<OvertimeGroupEditSeed | null>(editSeed);
  const [syncedPropEditSeed, setSyncedPropEditSeed] =
    useState<OvertimeGroupEditSeed | null>(null);
  const isEditMode = Boolean(activeEditSeed);

  const [overtimeDate, setOvertimeDate] = useState(
    defaultDate || getLocalTodayIsoDate()
  );
  const [selectedGroupFilter, setSelectedGroupFilter] = useState('ALL');
  const [employeeSearchQuery, setEmployeeSearchQuery] = useState('');

  const [reasonEntryMode, setReasonEntryMode] =
    useState<OvertimeModalReasonEntryMode>('shared');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [customTimes, setCustomTimes] = useState<
    Record<string, { startTime: string; endTime: string }>
  >({});
  const [editingTimeEmpId, setEditingTimeEmpId] = useState<string | null>(null);
  const [customReasons, setCustomReasons] = useState<
    Record<string, { reasonVi: string; reasonKr: string }>
  >({});
  const [perPersonKrManual, setPerPersonKrManual] = useState<
    Record<string, boolean>
  >({});
  const [editingReasonEmpId, setEditingReasonEmpId] = useState<string | null>(
    null
  );
  const [includeTwoConsecutivePrevDays, setIncludeTwoConsecutivePrevDays] =
    useState(false);
  const [hasManuallyReordered, setHasManuallyReordered] = useState(false);

  const [startTime, setStartTime] = useState('16:10');
  const [endTime, setEndTime] = useState('18:10');
  const [isStartManuallyEdited, setIsStartManuallyEdited] = useState(false);
  const [isEndManuallyEdited, setIsEndManuallyEdited] = useState(false);

  const [reasonVi, setReasonVi] = useState('');
  const [reasonKr, setReasonKr] = useState('');
  const [isKrManuallyEdited, setIsKrManuallyEdited] = useState(false);
  const [prevDayGroupConfigs, setPrevDayGroupConfigs] = useState<
    Record<string, OvertimePrevDayGroupConfig>
  >({});
  const [prevDayGroupKrManual, setPrevDayGroupKrManual] = useState<
    Record<string, boolean>
  >({});
  const [activePrevDayScope, setActivePrevDayScope] = useState<string>('ALL');
  const [isReasonDropdownOpen, setIsReasonDropdownOpen] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<
    'close' | 'continue' | null
  >(null);
  const isConfirming = submittingAction !== null;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [continueSuccessMessage, setContinueSuccessMessage] = useState<
    string | null
  >(null);

  const employeeMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const baseShellDate = defaultDate || getLocalTodayIsoDate();
  const prevDayD1 = useMemo(
    () => shiftIsoDateDays(baseShellDate, -1),
    [baseShellDate]
  );
  const prevDayD2 = useMemo(
    () => shiftIsoDateDays(baseShellDate, -2),
    [baseShellDate]
  );
  const isPrevDayMode = presetContext?.presetType === 'prev_day';

  const allDateEligibleEmployees = useMemo(() => {
    const activeSeedSet = new Set(activeEditSeed?.selectedEmployeeIds || []);
    const selectedSet = new Set(selectedEmployeeIds);
    const subset = employees.filter((e) => {
      const isEligibleOnTargetDates =
        isPrevDayMode && includeTwoConsecutivePrevDays
          ? isEmployeeActiveOnDate(e, prevDayD1) ||
            isEmployeeActiveOnDate(e, prevDayD2)
          : isEmployeeActiveOnDate(e, overtimeDate || baseShellDate);
      return (
        isEligibleOnTargetDates ||
        activeSeedSet.has(e.id) ||
        selectedSet.has(e.id)
      );
    });
    return sortEmployees(subset, null, null);
  }, [
    employees,
    activeEditSeed?.selectedEmployeeIds,
    selectedEmployeeIds,
    isPrevDayMode,
    includeTwoConsecutivePrevDays,
    prevDayD1,
    prevDayD2,
    overtimeDate,
    baseShellDate,
  ]);

  const departmentOptions = useMemo(() => {
    const byKey = new Map<string, string>();
    groups.forEach((g) => {
      const clean = g.name?.trim();
      const key = normalizeOvertimeGroupKey(clean);
      if (clean && key && !byKey.has(key)) {
        byKey.set(key, clean);
      }
    });
    allDateEligibleEmployees.forEach((emp) => {
      const clean = emp.department?.trim();
      const key = normalizeOvertimeGroupKey(clean);
      if (clean && key && !byKey.has(key)) {
        byKey.set(key, clean);
      }
    });
    return Array.from(byKey.values());
  }, [groups, allDateEligibleEmployees]);

  const selectedCountByGroupKey = useMemo(() => {
    const counts = new Map<string, number>();
    for (const empId of selectedEmployeeIds) {
      const deptKey = normalizeOvertimeGroupKey(
        employeeMap.get(empId)?.department
      );
      if (!deptKey) continue;
      counts.set(deptKey, (counts.get(deptKey) || 0) + 1);
    }
    return counts;
  }, [selectedEmployeeIds, employeeMap]);

  const selectedDepartmentGroups = useMemo(
    () => groupSelectedEmployeesByDepartment(selectedEmployeeIds, employeeMap),
    [selectedEmployeeIds, employeeMap]
  );
  const isPrevDayMultiGroupActive =
    isPrevDayMode && selectedDepartmentGroups.length >= 2;
  const activePrevDayGroupBucket = useMemo(() => {
    if (!isPrevDayMultiGroupActive || activePrevDayScope === 'ALL') return null;
    return (
      selectedDepartmentGroups.find(
        (b) => b.groupKey === activePrevDayScope
      ) || null
    );
  }, [isPrevDayMultiGroupActive, activePrevDayScope, selectedDepartmentGroups]);

  const activeGroupKey = activePrevDayGroupBucket?.groupKey || null;
  const activeGroupConfig = activeGroupKey
    ? prevDayGroupConfigs[activeGroupKey]
    : undefined;
  const displayedStartTime = activeGroupConfig?.startTime ?? startTime;
  const displayedEndTime = activeGroupConfig?.endTime ?? endTime;
  const displayedReasonVi =
    activeGroupConfig !== undefined ? activeGroupConfig.reasonVi : reasonVi;
  const displayedReasonKr =
    activeGroupConfig !== undefined ? activeGroupConfig.reasonKr : reasonKr;
  const displayedIsKrManuallyEdited = activeGroupKey
    ? Boolean(prevDayGroupKrManual[activeGroupKey])
    : isKrManuallyEdited;

  const dayEvaluation = useMemo(() => {
    const empDepts = selectedEmployeeIds
      .map((id) => employeeMap.get(id)?.department?.trim() || '')
      .filter(Boolean);
    return evaluateOvertimeDaySchedule({
      isoDate: overtimeDate || getLocalTodayIsoDate(),
      holidays: companyHolidays,
      shifts: workShifts,
      departmentName: selectedGroupFilter,
      employeeDepartments: empDepts,
    });
  }, [
    overtimeDate,
    companyHolidays,
    workShifts,
    selectedGroupFilter,
    selectedEmployeeIds,
    employeeMap,
  ]);

  // Reset form only when modal opens (or editSeed changes), ignoring background prop updates while open
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      wasPrevDayMultiGroupRef.current = false;
      lastEditSeedRef.current = null;
      setSyncedPropEditSeed(null);
      setActiveEditSeed(null);
      return;
    }

    const justOpened = !wasOpenRef.current;
    const editSeedChanged = editSeed !== lastEditSeedRef.current;
    if (!justOpened && !editSeedChanged) {
      return;
    }

    wasOpenRef.current = true;
    lastEditSeedRef.current = editSeed;
    setSyncedPropEditSeed(editSeed);

    const baseDate = defaultDate || getLocalTodayIsoDate();
    let initialGroup = 'ALL';

    if (
      presetContext?.presetType === 'group' &&
      presetContext.targetGroupName
    ) {
      const targetKey = normalizeOvertimeGroupKey(
        presetContext.targetGroupName
      );
      const matchedOpt = departmentOptions.find(
        (opt) => normalizeOvertimeGroupKey(opt) === targetKey
      );
      initialGroup = matchedOpt || presetContext.targetGroupName;
    }

    const referenceAllIds = sortEmployees(employees, null, null).map(
      (e) => e.id
    );

    if (editSeed) {
      setActiveEditSeed(editSeed);
      setOvertimeDate(editSeed.overtimeDate || baseDate);
      setSelectedGroupFilter(initialGroup);
      setEmployeeSearchQuery('');
      setIncludeTwoConsecutivePrevDays(false);
      setSelectedEmployeeIds([...editSeed.selectedEmployeeIds]);
      setHasManuallyReordered(
        presetContext?.presetType === 'prev_day'
          ? !isPrevDaySelectionGroupedCleanly(
              editSeed.selectedEmployeeIds,
              employeeMap,
              referenceAllIds
            )
          : !isSelectionMatchingReferenceOrder(
              editSeed.selectedEmployeeIds,
              referenceAllIds
            )
      );
      const autoPerPerson = shouldOpenPerPersonModeFromEditSeed(editSeed);
      setReasonEntryMode(autoPerPerson ? 'per_person' : 'shared');
      if (autoPerPerson) {
        const hydrated = hydratePerPersonStateFromEditSeed(
          editSeed,
          employeeMap
        );
        setCustomTimes(hydrated.customTimes);
        setCustomReasons(hydrated.customReasons);
        setPerPersonKrManual(hydrated.krManualFlags);
      } else {
        setCustomTimes({ ...editSeed.customTimes });
        setCustomReasons({ ...editSeed.customReasons });
        const krFlags: Record<string, boolean> = {};
        for (const [empId, r] of Object.entries(editSeed.customReasons || {})) {
          krFlags[empId] = Boolean((r.reasonKr || '').trim());
        }
        setPerPersonKrManual(krFlags);
      }
      setEditingTimeEmpId(null);
      setEditingReasonEmpId(null);
      setStartTime(editSeed.startTime || '16:10');
      setEndTime(editSeed.endTime || '18:10');
      setIsStartManuallyEdited(true);
      setIsEndManuallyEdited(true);
      setReasonVi(editSeed.reasonVi || '');
      setReasonKr(editSeed.reasonKr || '');
      setIsKrManuallyEdited(Boolean((editSeed.reasonKr || '').trim()));
      if (
        presetContext?.presetType === 'prev_day' &&
        editSeed.hasDistinctGroupConfigs &&
        editSeed.groupConfigs
      ) {
        const clonedConfigs: Record<string, OvertimePrevDayGroupConfig> = {};
        const krManualFlags: Record<string, boolean> = {};
        for (const [gKey, cfg] of Object.entries(editSeed.groupConfigs)) {
          clonedConfigs[gKey] = { ...cfg };
          krManualFlags[gKey] = Boolean((cfg.reasonKr || '').trim());
        }
        const initialBuckets = groupSelectedEmployeesByDepartment(
          editSeed.selectedEmployeeIds,
          employeeMap
        );
        const firstGroupKey =
          initialBuckets[0]?.groupKey || Object.keys(clonedConfigs)[0] || 'ALL';
        setPrevDayGroupConfigs(clonedConfigs);
        setPrevDayGroupKrManual(krManualFlags);
        setActivePrevDayScope(firstGroupKey);
      } else {
        setPrevDayGroupConfigs({});
        setPrevDayGroupKrManual({});
        setActivePrevDayScope('ALL');
      }
      setIsReasonDropdownOpen(false);
      setIsTranslating(false);
      setSubmittingAction(null);
      setErrorMessage(null);
      setContinueSuccessMessage(null);
      return;
    }

    setActiveEditSeed(null);
    setHasManuallyReordered(false);
    let targetDate = baseDate;
    let initialReasonVi = '';
    let initialReasonKr = '';

    if (presetContext?.presetType === 'prev_day') {
      targetDate = shiftIsoDateDays(baseDate, -1);
    } else if (presetContext?.presetType === 'production_duty') {
      initialReasonVi = 'Trực sản xuất';
      initialReasonKr = '생산 당직';
    }

    const initialEval = evaluateOvertimeDaySchedule({
      isoDate: targetDate,
      holidays: companyHolidays,
      shifts: workShifts,
      departmentName: initialGroup,
      employeeDepartments: [],
    });

    setReasonEntryMode('shared');
    setOvertimeDate(targetDate);
    setSelectedGroupFilter(initialGroup);
    setEmployeeSearchQuery('');
    setIncludeTwoConsecutivePrevDays(false);
    setSelectedEmployeeIds([]);
    setCustomTimes({});
    setEditingTimeEmpId(null);
    setCustomReasons({});
    setPerPersonKrManual({});
    setEditingReasonEmpId(null);
    setStartTime(initialEval.suggestedStartTime || '16:10');
    setEndTime(initialEval.suggestedDefaultEndTime || '18:10');
    setIsStartManuallyEdited(false);
    setIsEndManuallyEdited(false);
    setReasonVi(initialReasonVi);
    setReasonKr(initialReasonKr);
    setIsKrManuallyEdited(false);
    setPrevDayGroupConfigs({});
    setPrevDayGroupKrManual({});
    setActivePrevDayScope('ALL');
    setIsReasonDropdownOpen(false);
    setIsTranslating(false);
    setSubmittingAction(null);
    setErrorMessage(null);
    setContinueSuccessMessage(null);
  }, [
    isOpen,
    editSeed,
    defaultDate,
    presetContext,
    departmentOptions,
    companyHolidays,
    workShifts,
    employees,
    employeeMap,
  ]);

  // Sync suggested start/end when schedule shifts and user hasn't manually overridden (Create mode only)
  useEffect(() => {
    if (!isOpen || isEditMode || editSeed) return;
    if (!isStartManuallyEdited && dayEvaluation.suggestedStartTime) {
      setStartTime(dayEvaluation.suggestedStartTime);
    }
    if (!isEndManuallyEdited && dayEvaluation.suggestedDefaultEndTime) {
      setEndTime(dayEvaluation.suggestedDefaultEndTime);
    }
  }, [
    isOpen,
    isEditMode,
    editSeed,
    dayEvaluation.suggestedStartTime,
    dayEvaluation.suggestedDefaultEndTime,
    isStartManuallyEdited,
    isEndManuallyEdited,
  ]);

  // Keep activePrevDayScope valid and promote single remaining group's config if shrinking from >=2 to 1 group
  useEffect(() => {
    const wasMultiGroup = wasPrevDayMultiGroupRef.current;
    wasPrevDayMultiGroupRef.current = isPrevDayMultiGroupActive;

    if (!isPrevDayMultiGroupActive) {
      if (isPrevDayMode && selectedDepartmentGroups.length === 1) {
        const onlyBucket = selectedDepartmentGroups[0];
        const onlyCfg = prevDayGroupConfigs[onlyBucket.groupKey];
        if (
          onlyCfg &&
          (wasMultiGroup ||
            activePrevDayScope === onlyBucket.groupKey ||
            (!reasonVi.trim() && Boolean(onlyCfg.reasonVi.trim())))
        ) {
          if (onlyCfg.startTime) {
            setStartTime(onlyCfg.startTime);
            setIsStartManuallyEdited(true);
          }
          if (onlyCfg.endTime) {
            setEndTime(onlyCfg.endTime);
            setIsEndManuallyEdited(true);
          }
          setReasonVi(onlyCfg.reasonVi);
          setReasonKr(onlyCfg.reasonKr);
          setIsKrManuallyEdited(
            Boolean(prevDayGroupKrManual[onlyBucket.groupKey])
          );
          setPrevDayGroupConfigs((prev) => {
            if (!prev[onlyBucket.groupKey]) return prev;
            const next = { ...prev };
            delete next[onlyBucket.groupKey];
            return next;
          });
          setPrevDayGroupKrManual((prev) => {
            if (!(onlyBucket.groupKey in prev)) return prev;
            const next = { ...prev };
            delete next[onlyBucket.groupKey];
            return next;
          });
        }
      }
      if (activePrevDayScope !== 'ALL') {
        setActivePrevDayScope('ALL');
      }
      return;
    }
    if (
      activePrevDayScope !== 'ALL' &&
      !selectedDepartmentGroups.some((b) => b.groupKey === activePrevDayScope)
    ) {
      setActivePrevDayScope('ALL');
    }
  }, [
    isPrevDayMode,
    isPrevDayMultiGroupActive,
    activePrevDayScope,
    selectedDepartmentGroups,
    prevDayGroupConfigs,
    prevDayGroupKrManual,
    reasonVi,
  ]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        reasonDropdownRef.current &&
        !reasonDropdownRef.current.contains(e.target as Node)
      ) {
        setIsReasonDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const editingBlockIndexSet = useMemo(
    () => new Set((activeEditSeed ?? editSeed)?.editingBlockIndices || []),
    [activeEditSeed, editSeed]
  );

  const getAlreadyRecordedIdsForDate = (isoDate: string) => {
    const target = (isoDate || '').trim().slice(0, 10);
    const seedForExclusion = activeEditSeed ?? editSeed;
    const seedSelectedSet =
      seedForExclusion &&
      (seedForExclusion.overtimeDate || '').trim().slice(0, 10) === target
        ? new Set(seedForExclusion.selectedEmployeeIds)
        : null;

    const set = new Set<string>();
    (existingBlocks || []).forEach((block, idx) => {
      if (editingBlockIndexSet.has(idx)) return;
      const blockDate = (block.overtimeDate || baseShellDate || '')
        .trim()
        .slice(0, 10);
      if (blockDate === target) {
        for (const p of block.participants || []) {
          if (p.employeeId && !seedSelectedSet?.has(p.employeeId)) {
            set.add(p.employeeId);
          }
        }
        for (const id of block.selectedEmployeeIds || []) {
          if (id && !seedSelectedSet?.has(id)) {
            set.add(id);
          }
        }
      }
    });
    return set;
  };

  const alreadyRecordedIds = useMemo(() => {
    if (isPrevDayMode && includeTwoConsecutivePrevDays) {
      const s1 = getAlreadyRecordedIdsForDate(prevDayD1);
      const s2 = getAlreadyRecordedIdsForDate(prevDayD2);
      const both = new Set<string>();
      for (const id of s1) {
        if (s2.has(id)) both.add(id);
      }
      return both;
    }
    return getAlreadyRecordedIdsForDate(overtimeDate);
  }, [
    existingBlocks,
    editingBlockIndexSet,
    activeEditSeed,
    editSeed,
    baseShellDate,
    overtimeDate,
    isPrevDayMode,
    includeTwoConsecutivePrevDays,
    prevDayD1,
    prevDayD2,
  ]);

  const onLeaveMap = useMemo(() => {
    if (isPrevDayMode && includeTwoConsecutivePrevDays) {
      const m1 = buildOnLeaveEmployeeMapForDate(prevDayD1, leaveRecords, employees);
      const m2 = buildOnLeaveEmployeeMapForDate(prevDayD2, leaveRecords, employees);
      const both = new Map<string, (typeof leaveRecords)[number]>();
      for (const [id, rec] of m1.entries()) {
        if (m2.has(id)) both.set(id, rec);
      }
      return both;
    }
    return buildOnLeaveEmployeeMapForDate(overtimeDate, leaveRecords, employees);
  }, [
    overtimeDate,
    leaveRecords,
    employees,
    isPrevDayMode,
    includeTwoConsecutivePrevDays,
    prevDayD1,
    prevDayD2,
  ]);

  // Drop selected employees who have an active leave or were already recorded on date change
  useEffect(() => {
    if (!isOpen) return;
    if (editSeed !== syncedPropEditSeed) return;
    if (
      activeEditSeed &&
      (overtimeDate || '').trim().slice(0, 10) !==
        (activeEditSeed.overtimeDate || '').trim().slice(0, 10)
    ) {
      return;
    }

    const activeSeedSet = new Set(activeEditSeed?.selectedEmployeeIds || []);
    setSelectedEmployeeIds((prev) => {
      const next = prev.filter((id) => {
        if (onLeaveMap.has(id)) return false;
        if (activeEditSeed && activeSeedSet.has(id)) return true;
        return !alreadyRecordedIds.has(id);
      });
      return next.length === prev.length ? prev : next;
    });
  }, [
    isOpen,
    editSeed,
    syncedPropEditSeed,
    activeEditSeed,
    overtimeDate,
    onLeaveMap,
    alreadyRecordedIds,
  ]);

  const filteredEmployees = useMemo(() => {
    const normGroupKey = normalizeOvertimeGroupKey(selectedGroupFilter);
    if (!normGroupKey || selectedGroupFilter === 'ALL') {
      return allDateEligibleEmployees;
    }
    return allDateEligibleEmployees.filter(
      (e) => normalizeOvertimeGroupKey(e.department) === normGroupKey
    );
  }, [allDateEligibleEmployees, selectedGroupFilter]);

  const selectableFilteredEmployees = useMemo(
    () =>
      filteredEmployees.filter(
        (e) => !onLeaveMap.has(e.id) && !alreadyRecordedIds.has(e.id)
      ),
    [filteredEmployees, onLeaveMap, alreadyRecordedIds]
  );

  const orderedFilteredEmployees = useMemo(
    () => orderEmployeesForModalDisplay(filteredEmployees, selectedEmployeeIds),
    [filteredEmployees, selectedEmployeeIds]
  );

  const displayedEmployees = useMemo(
    () => filterEmployeesByQuery(orderedFilteredEmployees, employeeSearchQuery),
    [orderedFilteredEmployees, employeeSearchQuery]
  );

  const selectableDisplayedEmployees = useMemo(
    () =>
      displayedEmployees.filter(
        (e) => !onLeaveMap.has(e.id) && !alreadyRecordedIds.has(e.id)
      ),
    [displayedEmployees, onLeaveMap, alreadyRecordedIds]
  );

  const selectedGroupsForCombobox = useMemo(() => {
    if (activePrevDayGroupBucket) {
      return normalizeTargetGroups([activePrevDayGroupBucket.department]);
    }
    const fromSelected = normalizeTargetGroups(
      selectedEmployeeIds.map((id) => employeeMap.get(id)?.department || '')
    );
    if (fromSelected.length > 0) return fromSelected;
    if (selectedGroupFilter && selectedGroupFilter !== 'ALL') {
      return [selectedGroupFilter];
    }
    return [];
  }, [
    activePrevDayGroupBucket,
    selectedEmployeeIds,
    employeeMap,
    selectedGroupFilter,
  ]);

  const filteredGlossary = useMemo(
    () =>
      filterAndSortGlossaryForCombobox({
        entries: glossaryEntries,
        selectedGroupFilter: activePrevDayGroupBucket
          ? activePrevDayGroupBucket.department
          : selectedGroupFilter,
        selectedEmployeeDepartments: selectedGroupsForCombobox,
        searchText: displayedReasonVi,
      }),
    [
      glossaryEntries,
      activePrevDayGroupBucket,
      selectedGroupFilter,
      selectedGroupsForCombobox,
      displayedReasonVi,
    ]
  );

  // Auto-translate reasonVi -> reasonKr (for active group tab or shared 'Tất cả')
  useEffect(() => {
    if (
      !isOpen ||
      reasonEntryMode !== 'shared' ||
      displayedIsKrManuallyEdited
    ) {
      setIsTranslating(false);
      return;
    }
    const targetGroupKey = activeGroupKey;
    const targetDepartment = activePrevDayGroupBucket?.department || '';
    const applyKr = (nextKr: string) => {
      if (!targetGroupKey) {
        setReasonKr(nextKr);
        return;
      }
      setPrevDayGroupConfigs((prev) => {
        const existing = prev[targetGroupKey];
        if (!existing && nextKr === reasonKr) return prev;
        const base = existing || {
          groupKey: targetGroupKey,
          department: targetDepartment,
          startTime,
          endTime,
          reasonVi,
          reasonKr,
        };
        if (base.reasonKr === nextKr) return prev;
        return {
          ...prev,
          [targetGroupKey]: {
            ...base,
            reasonKr: nextKr,
          },
        };
      });
    };

    const cleanVi = displayedReasonVi.trim();
    if (!cleanVi) {
      setIsTranslating(false);
      if (
        targetGroupKey
          ? Boolean(prevDayGroupConfigs[targetGroupKey]?.reasonKr)
          : Boolean(reasonKr)
      ) {
        applyKr('');
      }
      return;
    }
    const allVerifiedKr = resolveAllVerifiedMultilineKorean(
      displayedReasonVi,
      glossaryEntries
    );
    if (allVerifiedKr !== null) {
      setIsTranslating(false);
      applyKr(allVerifiedKr);
      return;
    }

    let cancelled = false;
    setIsTranslating(true);
    const timer = window.setTimeout(async () => {
      try {
        const translated = await translateMultilineKorean(
          displayedReasonVi,
          glossaryEntries
        );
        if (!cancelled) applyKr(translated);
      } finally {
        if (!cancelled) setIsTranslating(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    isOpen,
    reasonEntryMode,
    activeGroupKey,
    activePrevDayGroupBucket?.department,
    displayedReasonVi,
    displayedIsKrManuallyEdited,
    glossaryEntries,
    translateMultilineKorean,
  ]);

  const handleSwitchReasonEntryMode = (nextMode: OvertimeModalReasonEntryMode) => {
    if (nextMode === reasonEntryMode) return;
    setErrorMessage(null);
    setIsReasonDropdownOpen(false);
    setEditingTimeEmpId(null);
    setEditingReasonEmpId(null);

    if (nextMode === 'per_person') {
      const nextTimes = { ...customTimes };
      const nextReasons = { ...customReasons };
      const nextKrManual = { ...perPersonKrManual };

      for (const empId of selectedEmployeeIds) {
        const empDeptKey =
          normalizeOvertimeGroupKey(employeeMap.get(empId)?.department) ||
          '__other__';
        const grpCfg = isPrevDayMultiGroupActive
          ? prevDayGroupConfigs[empDeptKey]
          : undefined;
        const baseStart = grpCfg?.startTime || startTime;
        const baseEnd = grpCfg?.endTime || endTime;
        const baseVi = (grpCfg?.reasonVi || reasonVi).trim();
        const baseKr = (grpCfg?.reasonVi ? grpCfg.reasonKr : reasonKr).trim();

        if (!nextTimes[empId]) {
          nextTimes[empId] = { startTime: baseStart, endTime: baseEnd };
        }
        const currR = nextReasons[empId];
        if (!currR || !(currR.reasonVi || '').trim()) {
          if (baseVi) {
            nextReasons[empId] = { reasonVi: baseVi, reasonKr: baseKr };
            nextKrManual[empId] = Boolean(baseKr);
          }
        } else {
          nextKrManual[empId] = Boolean((currR.reasonKr || '').trim());
        }
      }

      setCustomTimes(nextTimes);
      setCustomReasons(nextReasons);
      setPerPersonKrManual(nextKrManual);
    }

    setReasonEntryMode(nextMode);
  };

  const handleToggleEmployee = (empId: string) => {
    if (onLeaveMap.has(empId) || alreadyRecordedIds.has(empId)) return;
    setContinueSuccessMessage(null);
    const referenceIds = allDateEligibleEmployees.map((e) => e.id);
    setSelectedEmployeeIds((prev) => {
      const exists = prev.includes(empId);
      if (exists) {
        setCustomTimes((ct) => {
          if (!ct[empId]) return ct;
          const next = { ...ct };
          delete next[empId];
          return next;
        });
        setCustomReasons((cr) => {
          if (!cr[empId]) return cr;
          const next = { ...cr };
          delete next[empId];
          return next;
        });
        setPerPersonKrManual((km) => {
          if (!(empId in km)) return km;
          const next = { ...km };
          delete next[empId];
          return next;
        });
        if (editingTimeEmpId === empId) setEditingTimeEmpId(null);
        if (editingReasonEmpId === empId) setEditingReasonEmpId(null);
        return prev.filter((id) => id !== empId);
      }
      if (reasonEntryMode === 'per_person') {
        setCustomTimes((ct) =>
          ct[empId]
            ? ct
            : {
                ...ct,
                [empId]: {
                  startTime: normalize24hTime(
                    startTime,
                    dayEvaluation.suggestedStartTime || '16:10'
                  ),
                  endTime: normalize24hTime(
                    endTime,
                    dayEvaluation.suggestedDefaultEndTime || '18:10'
                  ),
                },
              }
        );
      }
      return insertSelectedEmployeeIdByReferenceOrder(
        prev,
        empId,
        referenceIds,
        hasManuallyReordered
      );
    });
  };

  const handleMoveSelectedEmployee = (
    empId: string,
    direction: 'up' | 'down'
  ) => {
    setHasManuallyReordered(true);
    setSelectedEmployeeIds((prev) =>
      moveSelectedEmployeeId(prev, empId, direction)
    );
  };

  const handleUpdateCustomReason = (
    empId: string,
    field: 'reasonVi' | 'reasonKr',
    value: string,
    krManualFlag?: boolean
  ) => {
    setCustomReasons((prev) => {
      const curr = prev[empId] || { reasonVi: '', reasonKr: '' };
      return {
        ...prev,
        [empId]: { ...curr, [field]: value },
      };
    });
    if (krManualFlag !== undefined) {
      setPerPersonKrManual((prev) => ({ ...prev, [empId]: krManualFlag }));
    } else if (field === 'reasonVi') {
      setPerPersonKrManual((prev) => ({ ...prev, [empId]: false }));
    }
  };

  const handleSelectCustomGlossaryReason = (
    empId: string,
    nextVi: string,
    nextKr: string
  ) => {
    setCustomReasons((prev) => ({
      ...prev,
      [empId]: { reasonVi: nextVi, reasonKr: nextKr },
    }));
    setPerPersonKrManual((prev) => ({ ...prev, [empId]: false }));
  };

  const handleClearCustomReason = (empId: string) => {
    setCustomReasons((prev) => {
      if (!prev[empId]) return prev;
      const next = { ...prev };
      delete next[empId];
      return next;
    });
    setPerPersonKrManual((prev) => {
      if (!(empId in prev)) return prev;
      const next = { ...prev };
      delete next[empId];
      return next;
    });
    if (editingReasonEmpId === empId) {
      setEditingReasonEmpId(null);
    }
  };

  const handleCopyFromAbove = (empId: string) => {
    const idx = selectedEmployeeIds.indexOf(empId);
    if (idx <= 0) return;
    const prevEmpId = selectedEmployeeIds[idx - 1];
    const prevDeptKey =
      normalizeOvertimeGroupKey(employeeMap.get(prevEmpId)?.department) ||
      '__other__';
    const prevGrpCfg = isPrevDayMultiGroupActive
      ? prevDayGroupConfigs[prevDeptKey]
      : undefined;

    const prevStart =
      customTimes[prevEmpId]?.startTime || prevGrpCfg?.startTime || startTime;
    const prevEnd =
      customTimes[prevEmpId]?.endTime || prevGrpCfg?.endTime || endTime;
    const prevReasonVi = (
      customReasons[prevEmpId]?.reasonVi ||
      (reasonEntryMode === 'shared' ? prevGrpCfg?.reasonVi || reasonVi : '')
    ).trim();
    const prevReasonKr = (
      customReasons[prevEmpId]?.reasonVi || customReasons[prevEmpId]?.reasonKr
        ? customReasons[prevEmpId]?.reasonKr || ''
        : reasonEntryMode === 'shared'
          ? prevGrpCfg?.reasonKr || reasonKr
          : ''
    ).trim();

    if (!prevReasonVi) return;

    setCustomTimes((prev) => ({
      ...prev,
      [empId]: { startTime: prevStart, endTime: prevEnd },
    }));
    setCustomReasons((prev) => ({
      ...prev,
      [empId]: { reasonVi: prevReasonVi, reasonKr: prevReasonKr },
    }));
    setPerPersonKrManual((prev) => ({
      ...prev,
      [empId]: Boolean(prevReasonKr),
    }));
  };

  const areAllSelectableSelected =
    selectableDisplayedEmployees.length > 0 &&
    selectableDisplayedEmployees.every((e) => selectedEmployeeIds.includes(e.id));

  const handleSelectAllFiltered = () => {
    setContinueSuccessMessage(null);
    const visibleIds = selectableDisplayedEmployees.map((e) => e.id);
    if (areAllSelectableSelected) {
      setSelectedEmployeeIds((prev) =>
        prev.filter((id) => !visibleIds.includes(id))
      );
    } else {
      const referenceIds = allDateEligibleEmployees.map((e) => e.id);
      if (reasonEntryMode === 'per_person') {
        const defStart = normalize24hTime(
          startTime,
          dayEvaluation.suggestedStartTime || '16:10'
        );
        const defEnd = normalize24hTime(
          endTime,
          dayEvaluation.suggestedDefaultEndTime || '18:10'
        );
        setCustomTimes((ct) => {
          const next = { ...ct };
          let changed = false;
          for (const id of visibleIds) {
            if (!next[id]) {
              next[id] = { startTime: defStart, endTime: defEnd };
              changed = true;
            }
          }
          return changed ? next : ct;
        });
      }
      setSelectedEmployeeIds((prev) => {
        let next = [...prev];
        for (const id of visibleIds) {
          next = insertSelectedEmployeeIdByReferenceOrder(
            next,
            id,
            referenceIds,
            hasManuallyReordered
          );
        }
        return next;
      });
    }
  };

  const handleClearAllSelected = () => {
    setHasManuallyReordered(false);
    setSelectedEmployeeIds([]);
    setCustomTimes({});
    setEditingTimeEmpId(null);
    setCustomReasons({});
    setPerPersonKrManual({});
    setEditingReasonEmpId(null);
    setPrevDayGroupConfigs({});
    setPrevDayGroupKrManual({});
    setActivePrevDayScope('ALL');
  };

  const updateActiveScopeConfig = (
    patch: Partial<
      Pick<
        OvertimePrevDayGroupConfig,
        'startTime' | 'endTime' | 'reasonVi' | 'reasonKr'
      >
    >,
    krManualFlag?: boolean
  ) => {
    if (!activePrevDayGroupBucket) {
      if (patch.startTime !== undefined) {
        setIsStartManuallyEdited(true);
        setStartTime(patch.startTime);
      }
      if (patch.endTime !== undefined) {
        setIsEndManuallyEdited(true);
        setEndTime(patch.endTime);
      }
      if (patch.reasonVi !== undefined) {
        setReasonVi(patch.reasonVi);
        if (isEditMode && krManualFlag === undefined) {
          setIsKrManuallyEdited(false);
        }
      }
      if (patch.reasonKr !== undefined) {
        setReasonKr(patch.reasonKr);
      }
      if (krManualFlag !== undefined) {
        setIsKrManuallyEdited(krManualFlag);
      }
      return;
    }

    const gKey = activePrevDayGroupBucket.groupKey;
    const gDept = activePrevDayGroupBucket.department;
    setPrevDayGroupConfigs((prev) => {
      const existing = prev[gKey] || {
        groupKey: gKey,
        department: gDept,
        startTime,
        endTime,
        reasonVi,
        reasonKr,
      };
      return {
        ...prev,
        [gKey]: {
          ...existing,
          department: gDept,
          ...patch,
        },
      };
    });
    if (krManualFlag !== undefined) {
      setPrevDayGroupKrManual((prev) => ({ ...prev, [gKey]: krManualFlag }));
    } else if (patch.reasonVi !== undefined && isEditMode) {
      setPrevDayGroupKrManual((prev) => ({ ...prev, [gKey]: false }));
    }
  };

  const handleRetranslate = async () => {
    if (!displayedReasonVi.trim()) return;
    const targetGroupKey = activeGroupKey;
    const targetDepartment = activePrevDayGroupBucket?.department || '';
    setIsTranslating(true);
    try {
      const translated = await translateMultilineKorean(
        displayedReasonVi,
        glossaryEntries
      );
      if (!targetGroupKey) {
        setReasonKr(translated);
        setIsKrManuallyEdited(false);
      } else {
        setPrevDayGroupConfigs((prev) => {
          const existing = prev[targetGroupKey] || {
            groupKey: targetGroupKey,
            department: targetDepartment,
            startTime,
            endTime,
            reasonVi,
            reasonKr,
          };
          return {
            ...prev,
            [targetGroupKey]: {
              ...existing,
              reasonKr: translated,
            },
          };
        });
        setPrevDayGroupKrManual((prev) => ({
          ...prev,
          [targetGroupKey]: false,
        }));
      }
    } finally {
      setIsTranslating(false);
    }
  };

  const buildPayloadForDate = async (
    targetIsoDate: string,
    candidateEmployeeIds: string[],
    normStart: string,
    normEnd: string,
    cleanVi: string,
    finalKr: string,
    normalizedCustomReasons: Record<
      string,
      { reasonVi: string; reasonKr: string }
    >
  ): Promise<ConfirmableOvertimeBlockPayload> => {
    const normalizedCustomTimes: Record<
      string,
      { startTime: string; endTime: string }
    > = {};
    const filteredCustomReasons: Record<
      string,
      { reasonVi: string; reasonKr: string }
    > = {};

    for (const empId of candidateEmployeeIds) {
      const c = customTimes[empId];
      if (c) {
        const pStart = normalize24hTime(c.startTime, normStart);
        const pEnd = normalize24hTime(c.endTime, normEnd);
        if (pStart !== normStart || pEnd !== normEnd) {
          normalizedCustomTimes[empId] = { startTime: pStart, endTime: pEnd };
        }
      }
      if (normalizedCustomReasons[empId]) {
        filteredCustomReasons[empId] = normalizedCustomReasons[empId];
      }
    }

    return {
      overtimeDate: targetIsoDate,
      startTime: normStart,
      endTime: normEnd,
      reasonVi: cleanVi,
      reasonKr: finalKr,
      selectedEmployeeIds: [...candidateEmployeeIds],
      customTimes: normalizedCustomTimes,
      customReasons: filteredCustomReasons,
    };
  };

  const isClearingGroupInEditMode =
    isEditMode && selectedEmployeeIds.length === 0;

  const handleSwitchPrevDayDate = (targetDate: string) => {
    setIncludeTwoConsecutivePrevDays(false);
    setErrorMessage(null);
    setContinueSuccessMessage(null);
    setEmployeeSearchQuery('');
    setEditingTimeEmpId(null);
    setEditingReasonEmpId(null);

    if (isEditMode) {
      const nextSeed = onResolvePrevDayEditSeed?.(targetDate) || null;
      if (nextSeed) {
        setActiveEditSeed(nextSeed);
        setOvertimeDate(nextSeed.overtimeDate);
        setStartTime(nextSeed.startTime);
        setEndTime(nextSeed.endTime);
        setIsStartManuallyEdited(true);
        setIsEndManuallyEdited(true);
        setReasonVi(nextSeed.reasonVi);
        setReasonKr(nextSeed.reasonKr);
        setIsKrManuallyEdited(Boolean(nextSeed.reasonKr.trim()));
        setSelectedEmployeeIds([...nextSeed.selectedEmployeeIds]);
        setHasManuallyReordered(
          !isPrevDaySelectionGroupedCleanly(
            nextSeed.selectedEmployeeIds,
            employeeMap,
            sortEmployees(employees, null, null).map((e) => e.id)
          )
        );
        const autoPerPerson = shouldOpenPerPersonModeFromEditSeed(nextSeed);
        setReasonEntryMode(autoPerPerson ? 'per_person' : 'shared');
        if (autoPerPerson) {
          const hydrated = hydratePerPersonStateFromEditSeed(
            nextSeed,
            employeeMap
          );
          setCustomTimes(hydrated.customTimes);
          setCustomReasons(hydrated.customReasons);
          setPerPersonKrManual(hydrated.krManualFlags);
        } else {
          setCustomTimes({ ...nextSeed.customTimes });
          setCustomReasons({ ...nextSeed.customReasons });
          setPerPersonKrManual({});
        }
        if (nextSeed.hasDistinctGroupConfigs && nextSeed.groupConfigs) {
          const clonedConfigs: Record<string, OvertimePrevDayGroupConfig> = {};
          const krManualFlags: Record<string, boolean> = {};
          for (const [gKey, cfg] of Object.entries(nextSeed.groupConfigs)) {
            clonedConfigs[gKey] = { ...cfg };
            krManualFlags[gKey] = Boolean((cfg.reasonKr || '').trim());
          }
          const initialBuckets = groupSelectedEmployeesByDepartment(
            nextSeed.selectedEmployeeIds,
            employeeMap
          );
          setPrevDayGroupConfigs(clonedConfigs);
          setPrevDayGroupKrManual(krManualFlags);
          setActivePrevDayScope(
            initialBuckets[0]?.groupKey ||
              Object.keys(clonedConfigs)[0] ||
              'ALL'
          );
        } else {
          setPrevDayGroupConfigs({});
          setPrevDayGroupKrManual({});
          setActivePrevDayScope('ALL');
        }
        return;
      }

      const evalTarget = evaluateOvertimeDaySchedule({
        isoDate: targetDate,
        holidays: companyHolidays,
        shifts: workShifts,
        departmentName: selectedGroupFilter,
        employeeDepartments: [],
      });
      const defStart = evalTarget.suggestedStartTime || '16:10';
      const defEnd = evalTarget.suggestedDefaultEndTime || '18:10';
      setActiveEditSeed({
        groupId: activeEditSeed?.groupId || 'prev_day',
        editingBlockIndices: [],
        overtimeDate: targetDate,
        startTime: defStart,
        endTime: defEnd,
        reasonVi: '',
        reasonKr: '',
        selectedEmployeeIds: [],
        customTimes: {},
        customReasons: {},
      });
      setReasonEntryMode('shared');
      setOvertimeDate(targetDate);
      setStartTime(defStart);
      setEndTime(defEnd);
      setIsStartManuallyEdited(true);
      setIsEndManuallyEdited(true);
      setReasonVi('');
      setReasonKr('');
      setIsKrManuallyEdited(false);
      setPrevDayGroupConfigs({});
      setPrevDayGroupKrManual({});
      setActivePrevDayScope('ALL');
      setHasManuallyReordered(false);
      setSelectedEmployeeIds([]);
      setCustomTimes({});
      setCustomReasons({});
      setPerPersonKrManual({});
      return;
    }

    setOvertimeDate(targetDate);
  };

  const resetSelectionAfterContinueSave = (
    savedPayloads: ConfirmableOvertimeBlockPayload[]
  ) => {
    const totalSavedPeople = savedPayloads.reduce(
      (sum, p) => sum + p.selectedEmployeeIds.length,
      0
    );
    const keepDate = overtimeDate || defaultDate || getLocalTodayIsoDate();
    const keepEval = evaluateOvertimeDaySchedule({
      isoDate: keepDate,
      holidays: companyHolidays,
      shifts: workShifts,
      departmentName: 'ALL',
      employeeDepartments: [],
    });

    setSelectedGroupFilter('ALL');
    setEmployeeSearchQuery('');
    setSelectedEmployeeIds([]);
    setCustomTimes({});
    setEditingTimeEmpId(null);
    setCustomReasons({});
    setPerPersonKrManual({});
    setEditingReasonEmpId(null);
    setHasManuallyReordered(false);
    setStartTime(keepEval.suggestedStartTime || '16:10');
    setEndTime(keepEval.suggestedDefaultEndTime || '18:10');
    setIsStartManuallyEdited(false);
    setIsEndManuallyEdited(false);
    setReasonVi('');
    setReasonKr('');
    setIsKrManuallyEdited(false);
    setPrevDayGroupConfigs({});
    setPrevDayGroupKrManual({});
    setActivePrevDayScope('ALL');
    setIsReasonDropdownOpen(false);
    setErrorMessage(null);
    setContinueSuccessMessage(
      `Đã lưu ${totalSavedPeople} nhân sự (${savedPayloads.length} nhóm/khối) cho ngày ${formatIsoToDDMMYYYY(
        keepDate
      )} — mời chọn tiếp nhóm phát sinh khác.`
    );
  };

  const handleSubmit = async (actionMode: 'close' | 'continue' = 'close') => {
    if (isConfirming) return;
    setErrorMessage(null);
    setContinueSuccessMessage(null);

    if (!isEditMode && selectedEmployeeIds.length === 0) {
      setErrorMessage('Vui lòng chọn ít nhất 1 nhân sự tham gia nhóm.');
      return;
    }

    if (isClearingGroupInEditMode && activeEditSeed && onConfirmEdit) {
      setSubmittingAction('close');
      try {
        const resolvedDate =
          overtimeDate || defaultDate || getLocalTodayIsoDate();
        const normStart = normalize24hTime(
          startTime,
          dayEvaluation.suggestedStartTime || '16:10'
        );
        const normEnd = normalize24hTime(
          endTime,
          dayEvaluation.suggestedDefaultEndTime || '18:10'
        );
        await onConfirmEdit(
          {
            overtimeDate: resolvedDate,
            startTime: normStart,
            endTime: normEnd,
            reasonVi: reasonVi.trim(),
            reasonKr: reasonKr.trim(),
            selectedEmployeeIds: [],
            customTimes: {},
            customReasons: {},
          },
          activeEditSeed.editingBlockIndices
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Không thể đặt lại trạng thái không tăng ca cho nhóm.'
        );
      } finally {
        setSubmittingAction(null);
      }
      return;
    }

    if (reasonEntryMode === 'per_person') {
      const precheck = buildPerPersonPayloadSummary({
        selectedEmployeeIds,
        customTimes,
        customReasons,
        defaultStartTime: startTime,
        defaultEndTime: endTime,
      });
      if (precheck.missingReasonEmployeeIds.length > 0) {
        const missingNames = precheck.missingReasonEmployeeIds
          .slice(0, 3)
          .map((id) => employeeMap.get(id)?.fullName || id)
          .join(', ');
        setErrorMessage(
          `Vui lòng nhập Lý do tăng ca (Tiếng Việt) cho: ${missingNames}${
            precheck.missingReasonEmployeeIds.length > 3
              ? ` và ${precheck.missingReasonEmployeeIds.length - 3} người khác`
              : ''
          }.`
        );
        return;
      }
    } else if (isPrevDayMultiGroupActive) {
      const missingBuckets = selectedDepartmentGroups.filter((bucket) => {
        const cfg = prevDayGroupConfigs[bucket.groupKey];
        const hasGroupReason = cfg
          ? Boolean(cfg.reasonVi.trim())
          : Boolean(reasonVi.trim());
        const allMembersHaveIndividual = bucket.employeeIds.every((id) =>
          Boolean((customReasons[id]?.reasonVi || '').trim())
        );
        return !hasGroupReason && !allMembersHaveIndividual;
      });
      if (missingBuckets.length > 0) {
        setActivePrevDayScope(missingBuckets[0].groupKey);
        setErrorMessage(
          `Vui lòng nhập Lý do tăng ca (Tiếng Việt) cho nhóm: ${missingBuckets
            .map((b) => b.department)
            .join(', ')}.`
        );
        return;
      }
    } else if (!reasonVi.trim()) {
      setErrorMessage('Vui lòng nhập Lý do tăng ca (Tiếng Việt).');
      return;
    }

    setSubmittingAction(actionMode);
    try {
      const latestCheck = await fetchActiveLeaveRecordsForOvertimeCheck(
        employees
      ).catch(() => null);
      const activeLeaves =
        latestCheck && latestCheck.source === 'supabase'
          ? latestCheck.records
          : leaveRecords;
      if (latestCheck && latestCheck.source === 'supabase') {
        onLeaveRecordsRefreshed?.(latestCheck.records);
      }

      const normStart = normalize24hTime(
        startTime,
        dayEvaluation.suggestedStartTime || '16:10'
      );
      const normEnd = normalize24hTime(
        endTime,
        dayEvaluation.suggestedDefaultEndTime || '18:10'
      );

      if (reasonEntryMode === 'per_person') {
        const fullPerPersonReasons: Record<
          string,
          { reasonVi: string; reasonKr: string }
        > = {};
        const fullPerPersonTimes: Record<
          string,
          { startTime: string; endTime: string }
        > = {};
        const glossaryCustomItems: Array<{
          reasonVi: string;
          reasonKr: string;
          targetGroups?: string[];
        }> = [];

        for (const empId of selectedEmployeeIds) {
          const r = customReasons[empId];
          const rVi = (r?.reasonVi || '').trim();
          let rKr = (r?.reasonKr || '').trim();
          if (rVi && !rKr) {
            rKr = (await translateMultilineKorean(rVi, glossaryEntries)).trim();
          }
          fullPerPersonReasons[empId] = { reasonVi: rVi, reasonKr: rKr };
          const t = customTimes[empId];
          fullPerPersonTimes[empId] = {
            startTime: normalize24hTime(t?.startTime || normStart, normStart),
            endTime: normalize24hTime(t?.endTime || normEnd, normEnd),
          };
          if (rVi && rKr) {
            glossaryCustomItems.push({
              reasonVi: rVi,
              reasonKr: rKr,
              targetGroups: normalizeTargetGroups([
                employeeMap.get(empId)?.department || '',
              ]),
            });
          }
        }

        const summary = buildPerPersonPayloadSummary({
          selectedEmployeeIds,
          customTimes: fullPerPersonTimes,
          customReasons: fullPerPersonReasons,
          defaultStartTime: normStart,
          defaultEndTime: normEnd,
        });

        if (glossaryCustomItems.length > 0) {
          void saveBlockAndCustomReasonsToGlossary({
            groupReasonVi: summary.reasonVi,
            groupReasonKr: summary.reasonKr,
            groupTargetGroups: normalizeTargetGroups(
              selectedEmployeeIds.map(
                (id) => employeeMap.get(id)?.department || ''
              )
            ),
            customReasons: glossaryCustomItems,
            existingEntries: glossaryEntries,
          }).then((entries) => onGlossaryEntriesUpdated?.(entries));
        }

        const toConfirmableFromSplit = (
          list: ReturnType<typeof buildPrevDaySplitPayloads>['payloads']
        ): ConfirmableOvertimeBlockPayload[] =>
          list.map((p) => ({
            overtimeDate: p.overtimeDate,
            startTime: p.startTime,
            endTime: p.endTime,
            reasonVi: p.reasonVi,
            reasonKr: p.reasonKr,
            selectedEmployeeIds: p.selectedEmployeeIds,
            customTimes: p.customTimes,
            customReasons: p.customReasons || {},
          }));

        if (isPrevDayMode && includeTwoConsecutivePrevDays) {
          const targetDates = [prevDayD2, prevDayD1];
          const payloadsToSave: ConfirmableOvertimeBlockPayload[] = [];
          for (const d of targetDates) {
            const leaveForDay = buildOnLeaveEmployeeMapForDate(
              d,
              activeLeaves,
              employees
            );
            const dupForDay = getAlreadyRecordedIdsForDate(d);
            const validForDay = selectedEmployeeIds.filter(
              (id) => !leaveForDay.has(id) && !dupForDay.has(id)
            );
            if (validForDay.length > 0) {
              if (groupSelectedEmployeesByDepartment(validForDay, employeeMap).length >= 2) {
                const daySplit = buildPrevDaySplitPayloads({
                  overtimeDate: d,
                  selectedEmployeeIds: validForDay,
                  employeeMap,
                  sharedStartTime: normStart,
                  sharedEndTime: normEnd,
                  sharedReasonVi: '',
                  sharedReasonKr: '',
                  groupConfigs: {},
                  customTimes: fullPerPersonTimes,
                  customReasons: fullPerPersonReasons,
                  preserveManualOrder: hasManuallyReordered,
                });
                payloadsToSave.push(...toConfirmableFromSplit(daySplit.payloads));
              } else {
                const daySummary = buildPerPersonPayloadSummary({
                  selectedEmployeeIds: validForDay,
                  customTimes: fullPerPersonTimes,
                  customReasons: fullPerPersonReasons,
                  defaultStartTime: normStart,
                  defaultEndTime: normEnd,
                });
                payloadsToSave.push({
                  overtimeDate: d,
                  startTime: daySummary.startTime,
                  endTime: daySummary.endTime,
                  reasonVi: daySummary.reasonVi,
                  reasonKr: daySummary.reasonKr,
                  selectedEmployeeIds: [...validForDay],
                  customTimes: daySummary.customTimes,
                  customReasons: daySummary.customReasons,
                });
              }
            }
          }
          if (payloadsToSave.length === 0) {
            setErrorMessage(
              `Tất cả nhân sự đã chọn đều đang nghỉ hoặc đã có lịch trong cả 2 ngày ${formatIsoToDDMM(
                prevDayD2
              )} & ${formatIsoToDDMM(prevDayD1)}.`
            );
            return;
          }
          const keepOpen = actionMode === 'continue';
          if (onConfirmMultiple) {
            await onConfirmMultiple(payloadsToSave, { keepModalOpen: keepOpen });
          } else {
            for (const p of payloadsToSave) {
              await onConfirm(p, { keepModalOpen: keepOpen });
            }
          }
          if (keepOpen) {
            resetSelectionAfterContinueSave(payloadsToSave);
          }
          return;
        }

        const resolvedDate =
          overtimeDate || defaultDate || getLocalTodayIsoDate();
        const freshLeaveMap = buildOnLeaveEmployeeMapForDate(
          resolvedDate,
          activeLeaves,
          employees
        );
        const conflictIds = selectedEmployeeIds.filter((id) =>
          freshLeaveMap.has(id)
        );
        if (conflictIds.length > 0) {
          const conflictSet = new Set(conflictIds);
          setSelectedEmployeeIds((prev) =>
            prev.filter((id) => !conflictSet.has(id))
          );
          const names = conflictIds
            .slice(0, 3)
            .map((id) => employeeMap.get(id)?.fullName || id)
            .join(', ');
          setErrorMessage(
            `Không thể ghi nhận: ${names}${
              conflictIds.length > 3
                ? ` và ${conflictIds.length - 3} người khác`
                : ''
            } đang có đơn nghỉ ngày ${formatIsoToDDMMYYYY(resolvedDate)}.`
          );
          return;
        }

        if (isPrevDayMultiGroupActive) {
          const splitRes = buildPrevDaySplitPayloads({
            overtimeDate: resolvedDate,
            selectedEmployeeIds,
            employeeMap,
            sharedStartTime: normStart,
            sharedEndTime: normEnd,
            sharedReasonVi: '',
            sharedReasonKr: '',
            groupConfigs: {},
            customTimes: fullPerPersonTimes,
            customReasons: fullPerPersonReasons,
            preserveManualOrder: hasManuallyReordered,
          });
          const splitPayloads = toConfirmableFromSplit(splitRes.payloads);
          if (activeEditSeed && onConfirmEdit && actionMode === 'close') {
            await onConfirmEdit(
              splitPayloads,
              activeEditSeed.editingBlockIndices
            );
          } else {
            const keepOpen = actionMode === 'continue';
            if (onConfirmMultiple) {
              await onConfirmMultiple(splitPayloads, { keepModalOpen: keepOpen });
            } else {
              for (const p of splitPayloads) {
                await onConfirm(p, { keepModalOpen: keepOpen });
              }
            }
            if (keepOpen) {
              resetSelectionAfterContinueSave(splitPayloads);
            }
          }
          return;
        }

        const singlePerPersonPayload: ConfirmableOvertimeBlockPayload = {
          overtimeDate: resolvedDate,
          startTime: summary.startTime,
          endTime: summary.endTime,
          reasonVi: summary.reasonVi,
          reasonKr: summary.reasonKr,
          selectedEmployeeIds: [...selectedEmployeeIds],
          customTimes: summary.customTimes,
          customReasons: summary.customReasons,
        };
        if (activeEditSeed && onConfirmEdit && actionMode === 'close') {
          await onConfirmEdit(
            singlePerPersonPayload,
            activeEditSeed.editingBlockIndices
          );
        } else {
          const keepOpen = actionMode === 'continue';
          await onConfirm(singlePerPersonPayload, { keepModalOpen: keepOpen });
          if (keepOpen) {
            resetSelectionAfterContinueSave([singlePerPersonPayload]);
          }
        }
        return;
      }

      const cleanVi = reasonVi.trim();
      const finalKr = reasonKr.trim()
        ? reasonKr.trim()
        : cleanVi
          ? await translateMultilineKorean(cleanVi, glossaryEntries)
          : '';

      if (isPrevDayMultiGroupActive) {
        const resolvedGroupConfigs: Record<
          string,
          OvertimePrevDayGroupConfig
        > = {};
        for (const bucket of selectedDepartmentGroups) {
          const rawCfg = prevDayGroupConfigs[bucket.groupKey];
          if (!rawCfg) continue;
          const gVi = rawCfg.reasonVi.trim();
          let gKr = rawCfg.reasonKr.trim();
          if (gVi && !gKr) {
            gKr = (await translateMultilineKorean(gVi, glossaryEntries)).trim();
          }
          resolvedGroupConfigs[bucket.groupKey] = {
            groupKey: bucket.groupKey,
            department: bucket.department,
            startTime: normalize24hTime(rawCfg.startTime, normStart),
            endTime: normalize24hTime(rawCfg.endTime, normEnd),
            reasonVi: gVi,
            reasonKr: gKr,
          };
        }

        const resolvedCustomReasons: Record<
          string,
          { reasonVi: string; reasonKr: string }
        > = {};
        for (const empId of selectedEmployeeIds) {
          const r = customReasons[empId];
          if (!r) continue;
          const rVi = (r.reasonVi || '').trim();
          let rKr = (r.reasonKr || '').trim();
          if (rVi && !rKr) {
            rKr = (await translateMultilineKorean(rVi, glossaryEntries)).trim();
          }
          if (!rVi && !rKr) continue;
          const empDeptKey =
            normalizeOvertimeGroupKey(employeeMap.get(empId)?.department) ||
            '__other__';
          const grpCfg = resolvedGroupConfigs[empDeptKey];
          const baseVi = (grpCfg?.reasonVi || cleanVi).trim();
          const baseKr = (grpCfg ? grpCfg.reasonKr : finalKr).trim();
          if (rVi !== baseVi || (rKr && rKr !== baseKr)) {
            resolvedCustomReasons[empId] = {
              reasonVi: rVi || baseVi,
              reasonKr: rKr,
            };
          }
        }

        const previewSplit = buildPrevDaySplitPayloads({
          overtimeDate: overtimeDate || defaultDate || getLocalTodayIsoDate(),
          selectedEmployeeIds,
          employeeMap,
          sharedStartTime: normStart,
          sharedEndTime: normEnd,
          sharedReasonVi: cleanVi,
          sharedReasonKr: finalKr,
          groupConfigs: resolvedGroupConfigs,
          customTimes,
          customReasons: resolvedCustomReasons,
          preserveManualOrder: hasManuallyReordered,
        });

        let latestGlossary = glossaryEntries;
        for (const p of previewSplit.payloads) {
          if (p.reasonVi && p.reasonKr) {
            const deptSet = new Set<string>();
            for (const empId of p.selectedEmployeeIds) {
              if (!p.customReasons?.[empId]) {
                const dept = employeeMap.get(empId)?.department || '';
                if (dept) deptSet.add(dept);
              }
            }
            const customGlossaryItems = Object.entries(p.customReasons || {})
              .filter(([, r]) => r.reasonVi?.trim() && r.reasonKr?.trim())
              .map(([empId, r]) => ({
                reasonVi: r.reasonVi,
                reasonKr: r.reasonKr,
                targetGroups: normalizeTargetGroups([
                  employeeMap.get(empId)?.department || '',
                ]),
              }));

            latestGlossary = await saveBlockAndCustomReasonsToGlossary({
              groupReasonVi: p.reasonVi,
              groupReasonKr: p.reasonKr,
              groupTargetGroups: normalizeTargetGroups(Array.from(deptSet)),
              customReasons: customGlossaryItems,
              existingEntries: latestGlossary,
            }).catch(() => latestGlossary);
          }
        }
        if (latestGlossary !== glossaryEntries) {
          onGlossaryEntriesUpdated?.(latestGlossary);
        }

        const toConfirmablePayloads = (
          list: ReturnType<typeof buildPrevDaySplitPayloads>['payloads']
        ): ConfirmableOvertimeBlockPayload[] =>
          list.map((p) => ({
            overtimeDate: p.overtimeDate,
            startTime: p.startTime,
            endTime: p.endTime,
            reasonVi: p.reasonVi,
            reasonKr: p.reasonKr,
            selectedEmployeeIds: p.selectedEmployeeIds,
            customTimes: p.customTimes,
            customReasons: p.customReasons || {},
          }));

        if (includeTwoConsecutivePrevDays) {
          const targetDates = [prevDayD2, prevDayD1];
          const payloadsToSave: ConfirmableOvertimeBlockPayload[] = [];
          for (const d of targetDates) {
            const leaveForDay = buildOnLeaveEmployeeMapForDate(
              d,
              activeLeaves,
              employees
            );
            const dupForDay = getAlreadyRecordedIdsForDate(d);
            const validForDay = selectedEmployeeIds.filter(
              (id) => !leaveForDay.has(id) && !dupForDay.has(id)
            );
            if (validForDay.length > 0) {
              const daySplit = buildPrevDaySplitPayloads({
                overtimeDate: d,
                selectedEmployeeIds: validForDay,
                employeeMap,
                sharedStartTime: normStart,
                sharedEndTime: normEnd,
                sharedReasonVi: cleanVi,
                sharedReasonKr: finalKr,
                groupConfigs: resolvedGroupConfigs,
                customTimes,
                customReasons: resolvedCustomReasons,
                preserveManualOrder: hasManuallyReordered,
              });
              payloadsToSave.push(...toConfirmablePayloads(daySplit.payloads));
            }
          }
          if (payloadsToSave.length === 0) {
            setErrorMessage(
              `Tất cả nhân sự đã chọn đều đang nghỉ hoặc đã có lịch trong cả 2 ngày ${formatIsoToDDMM(
                prevDayD2
              )} & ${formatIsoToDDMM(prevDayD1)}.`
            );
            return;
          }
          const keepOpen = actionMode === 'continue';
          if (onConfirmMultiple) {
            await onConfirmMultiple(payloadsToSave, { keepModalOpen: keepOpen });
          } else {
            for (const p of payloadsToSave) {
              await onConfirm(p, { keepModalOpen: keepOpen });
            }
          }
          if (keepOpen) {
            resetSelectionAfterContinueSave(payloadsToSave);
          }
          return;
        }

        const resolvedDate =
          overtimeDate || defaultDate || getLocalTodayIsoDate();
        const freshLeaveMap = buildOnLeaveEmployeeMapForDate(
          resolvedDate,
          activeLeaves,
          employees
        );
        const conflictIds = selectedEmployeeIds.filter((id) =>
          freshLeaveMap.has(id)
        );
        if (conflictIds.length > 0) {
          const conflictSet = new Set(conflictIds);
          setSelectedEmployeeIds((prev) =>
            prev.filter((id) => !conflictSet.has(id))
          );
          const names = conflictIds
            .slice(0, 3)
            .map((id) => employeeMap.get(id)?.fullName || id)
            .join(', ');
          setErrorMessage(
            `Không thể ghi nhận: ${names}${
              conflictIds.length > 3
                ? ` và ${conflictIds.length - 3} người khác`
                : ''
            } đang có đơn nghỉ ngày ${formatIsoToDDMMYYYY(resolvedDate)}.`
          );
          return;
        }

        const singleSplit = buildPrevDaySplitPayloads({
          overtimeDate: resolvedDate,
          selectedEmployeeIds,
          employeeMap,
          sharedStartTime: normStart,
          sharedEndTime: normEnd,
          sharedReasonVi: cleanVi,
          sharedReasonKr: finalKr,
          groupConfigs: resolvedGroupConfigs,
          customTimes,
          customReasons: resolvedCustomReasons,
          preserveManualOrder: hasManuallyReordered,
        });
        const splitPayloads = toConfirmablePayloads(singleSplit.payloads);

        if (activeEditSeed && onConfirmEdit && actionMode === 'close') {
          await onConfirmEdit(splitPayloads, activeEditSeed.editingBlockIndices);
        } else {
          const keepOpen = actionMode === 'continue';
          if (onConfirmMultiple) {
            await onConfirmMultiple(splitPayloads, { keepModalOpen: keepOpen });
          } else {
            for (const p of splitPayloads) {
              await onConfirm(p, { keepModalOpen: keepOpen });
            }
          }
          if (keepOpen) {
            resetSelectionAfterContinueSave(splitPayloads);
          }
        }
        return;
      }

      const normalizedCustomReasons: Record<
        string,
        { reasonVi: string; reasonKr: string }
      > = {};
      const customGlossaryItems: Array<{
        reasonVi: string;
        reasonKr: string;
        targetGroups?: string[];
      }> = [];

      for (const empId of selectedEmployeeIds) {
        const r = customReasons[empId];
        if (!r) continue;
        const rVi = (r.reasonVi || '').trim();
        let rKr = (r.reasonKr || '').trim();
        if (rVi && !rKr) {
          rKr = (await translateMultilineKorean(rVi, glossaryEntries)).trim();
        }
        if ((rVi || rKr) && (rVi !== cleanVi || (rKr && rKr !== finalKr))) {
          const resolvedCustomVi = rVi || cleanVi;
          normalizedCustomReasons[empId] = {
            reasonVi: resolvedCustomVi,
            reasonKr: rKr,
          };
          if (resolvedCustomVi && rKr) {
            const empDept = employeeMap.get(empId)?.department || '';
            customGlossaryItems.push({
              reasonVi: resolvedCustomVi,
              reasonKr: rKr,
              targetGroups: normalizeTargetGroups([empDept]),
            });
          }
        }
      }

      if ((cleanVi && finalKr) || customGlossaryItems.length > 0) {
        const depts = normalizeTargetGroups(
          selectedEmployeeIds.map(
            (id) => employeeMap.get(id)?.department || ''
          )
        );
        void saveBlockAndCustomReasonsToGlossary({
          groupReasonVi: cleanVi,
          groupReasonKr: finalKr,
          groupTargetGroups: depts,
          customReasons: customGlossaryItems,
          existingEntries: glossaryEntries,
        }).then((entries) => onGlossaryEntriesUpdated?.(entries));
      }

      if (isPrevDayMode && includeTwoConsecutivePrevDays) {
        const targetDates = [prevDayD2, prevDayD1]; // D-2 trước, D-1 sau (theo thứ tự thời gian)
        const payloadsToSave: ConfirmableOvertimeBlockPayload[] = [];
        for (const d of targetDates) {
          const leaveForDay = buildOnLeaveEmployeeMapForDate(
            d,
            activeLeaves,
            employees
          );
          const dupForDay = getAlreadyRecordedIdsForDate(d);
          const validForDay = selectedEmployeeIds.filter(
            (id) => !leaveForDay.has(id) && !dupForDay.has(id)
          );
          if (validForDay.length > 0) {
            payloadsToSave.push(
              await buildPayloadForDate(
                d,
                validForDay,
                normStart,
                normEnd,
                cleanVi,
                finalKr,
                normalizedCustomReasons
              )
            );
          }
        }
        if (payloadsToSave.length === 0) {
          setErrorMessage(
            `Tất cả nhân sự đã chọn đều đang nghỉ hoặc đã có lịch trong cả 2 ngày ${formatIsoToDDMM(
              prevDayD2
            )} & ${formatIsoToDDMM(prevDayD1)}.`
          );
          return;
        }
        const keepOpen = actionMode === 'continue';
        if (onConfirmMultiple) {
          await onConfirmMultiple(payloadsToSave, { keepModalOpen: keepOpen });
        } else {
          for (const p of payloadsToSave) {
            await onConfirm(p, { keepModalOpen: keepOpen });
          }
        }
        if (keepOpen) {
          resetSelectionAfterContinueSave(payloadsToSave);
        }
        return;
      }

      const resolvedDate = overtimeDate || defaultDate || getLocalTodayIsoDate();
      const freshLeaveMap = buildOnLeaveEmployeeMapForDate(
        resolvedDate,
        activeLeaves,
        employees
      );
      const conflictIds = selectedEmployeeIds.filter((id) =>
        freshLeaveMap.has(id)
      );
      if (conflictIds.length > 0) {
        const conflictSet = new Set(conflictIds);
        setSelectedEmployeeIds((prev) =>
          prev.filter((id) => !conflictSet.has(id))
        );
        const names = conflictIds
          .slice(0, 3)
          .map((id) => employeeMap.get(id)?.fullName || id)
          .join(', ');
        setErrorMessage(
          `Không thể ghi nhận: ${names}${
            conflictIds.length > 3 ? ` và ${conflictIds.length - 3} người khác` : ''
          } đang có đơn nghỉ ngày ${formatIsoToDDMMYYYY(resolvedDate)}.`
        );
        return;
      }

      const singlePayload = await buildPayloadForDate(
        resolvedDate,
        selectedEmployeeIds,
        normStart,
        normEnd,
        cleanVi,
        finalKr,
        normalizedCustomReasons
      );
      if (activeEditSeed && onConfirmEdit && actionMode === 'close') {
        await onConfirmEdit(singlePayload, activeEditSeed.editingBlockIndices);
      } else {
        const keepOpen = actionMode === 'continue';
        await onConfirm(singlePayload, { keepModalOpen: keepOpen });
        if (keepOpen) {
          resetSelectionAfterContinueSave([singlePayload]);
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Không thể ghi nhận nhóm tăng ca.'
      );
    } finally {
      setSubmittingAction(null);
    }
  };

  if (!isOpen) return null;

  const leaveCount = filteredEmployees.filter((e) => onLeaveMap.has(e.id)).length;
  const dupCount = filteredEmployees.filter(
    (e) => !onLeaveMap.has(e.id) && alreadyRecordedIds.has(e.id)
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isConfirming) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-ot-group-modal-title"
        data-testid="manual-overtime-group-modal"
        className="max-w-5xl w-[95vw] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden"
      >
        {/* HEADER */}
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2.5 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-100 text-[#14539E] flex items-center justify-center shrink-0">
              {isEditMode ? (
                <Pencil className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4 stroke-[2.5]" />
              )}
            </span>
            <div className="min-w-0">
              <h3
                id="manual-ot-group-modal-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                {isEditMode
                  ? presetContext?.label
                    ? `Sửa nhóm: ${presetContext.label} • Ngày ${formatIsoToDDMMYYYY(
                        baseShellDate
                      )}`
                    : `Sửa nhóm tăng ca • Ngày ${formatIsoToDDMMYYYY(
                        baseShellDate
                      )}`
                  : presetContext?.label
                    ? `Đăng ký nhóm: ${presetContext.label} • Ngày ${formatIsoToDDMMYYYY(
                        baseShellDate
                      )}`
                    : `Thêm nhóm tăng ca thủ công • Ngày ${formatIsoToDDMMYYYY(
                        baseShellDate
                      )}`}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {isPrevDayMode && includeTwoConsecutivePrevDays ? (
                  <>
                    Ghi nhận phát sinh cả 2 ngày{' '}
                    <strong className="font-mono text-[#14539E]">
                      {formatIsoToDDMM(prevDayD2)} &amp; {formatIsoToDDMM(prevDayD1)}
                    </strong>{' '}
                    vào phiếu{' '}
                    <strong className="font-mono text-slate-700">
                      {formatIsoToDDMMYYYY(baseShellDate)}
                    </strong>
                  </>
                ) : isPrevDayMode ? (
                  <>
                    Ghi nhận phát sinh ngày{' '}
                    <strong className="font-mono text-[#14539E]">
                      {formatIsoToDDMMYYYY(overtimeDate)}
                    </strong>{' '}
                    vào phiếu{' '}
                    <strong className="font-mono text-slate-700">
                      {formatIsoToDDMMYYYY(baseShellDate)}
                    </strong>
                  </>
                ) : (
                  <>
                    Thiết lập khung giờ, lý do và tích chọn trực tiếp nhân sự tham gia
                    cho phiếu ngày{' '}
                    <strong className="font-mono text-[#14539E]">
                      {formatIsoToDDMMYYYY(overtimeDate)}
                    </strong>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Đóng cửa sổ thêm nhóm thủ công"
            disabled={isConfirming}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer transition-colors disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY: BỐ CỤC 2 CỘT (TRÁI 5/12 CẤU HÌNH | PHẢI 7/12 LIST DỌC KHÔNG CUỘN) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {dayEvaluation.bannerTone !== 'none' && (
            <div
              role="status"
              className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
                dayEvaluation.bannerTone === 'holiday'
                  ? 'border-purple-300 bg-purple-50 text-purple-900'
                  : dayEvaluation.bannerTone === 'compensatory'
                    ? 'border-violet-300 bg-violet-50 text-violet-900'
                    : dayEvaluation.bannerTone === 'weekly_off'
                      ? 'border-orange-200 bg-orange-50 text-orange-900'
                      : 'border-blue-200 bg-blue-50/80 text-[#14539E]'
              }`}
            >
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="font-semibold leading-snug">
                {dayEvaluation.bannerText}
              </span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              data-testid="manual-group-modal-error"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {continueSuccessMessage && (
            <div
              role="status"
              data-testid="manual-group-modal-continue-success"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-semibold truncate">
                  {continueSuccessMessage}
                </span>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo đã lưu"
                onClick={() => setContinueSuccessMessage(null)}
                className="p-0.5 rounded text-emerald-600 hover:bg-emerald-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* KHỐI TRÁI (5/12): NGÀY PHÁT SINH (NẾU CÓ) + GIỜ CHUNG + LÝ DO VIỆT / HÀN */}
            <div className="lg:col-span-5 space-y-3.5">
              {isPrevDayMode && (
                <div
                  data-testid="manual-prev-day-bar"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-2.5 py-2 text-[11px]"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="manual-prev-d1-btn"
                      onClick={() => handleSwitchPrevDayDate(prevDayD1)}
                      className={`px-2.5 py-1 rounded-lg font-mono font-semibold border cursor-pointer transition-colors ${
                        !includeTwoConsecutivePrevDays && overtimeDate === prevDayD1
                          ? 'bg-[#14539E] text-white border-[#14539E]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#14539E]'
                      }`}
                    >
                      Hôm qua ({formatIsoToDDMM(prevDayD1)})
                    </button>
                    <button
                      type="button"
                      data-testid="manual-prev-d2-btn"
                      onClick={() => handleSwitchPrevDayDate(prevDayD2)}
                      className={`px-2.5 py-1 rounded-lg font-mono font-semibold border cursor-pointer transition-colors ${
                        !includeTwoConsecutivePrevDays && overtimeDate === prevDayD2
                          ? 'bg-[#14539E] text-white border-[#14539E]'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#14539E]'
                      }`}
                    >
                      Hôm kia ({formatIsoToDDMM(prevDayD2)})
                    </button>
                  </div>
                  {!isEditMode && (
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[#14539E] cursor-pointer select-none whitespace-nowrap">
                      <input
                        type="checkbox"
                        data-testid="manual-prev-two-days-checkbox"
                        checked={includeTwoConsecutivePrevDays}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIncludeTwoConsecutivePrevDays(checked);
                          if (checked) setOvertimeDate(prevDayD1);
                        }}
                        className="w-3.5 h-3.5 rounded border-blue-300 text-[#14539E] focus:ring-[#14539E] cursor-pointer"
                      />
                      <span>Cả 2 ngày</span>
                    </label>
                  )}
                </div>
              )}

              {/* Bộ chuyển chế độ nhập liệu: Chung cả nhóm / Nhập riêng từng người */}
              <div
                data-testid="manual-reason-mode-segmented"
                role="tablist"
                aria-label="Chế độ nhập giờ và lý do tăng ca"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-slate-200 bg-slate-100/80"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={reasonEntryMode === 'shared'}
                  data-testid="manual-mode-shared"
                  onClick={() => handleSwitchReasonEntryMode('shared')}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    reasonEntryMode === 'shared'
                      ? 'bg-[#14539E] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  Chung cả nhóm
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={reasonEntryMode === 'per_person'}
                  data-testid="manual-mode-per-person"
                  onClick={() => handleSwitchReasonEntryMode('per_person')}
                  className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    reasonEntryMode === 'per_person'
                      ? 'bg-[#14539E] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  Nhập riêng từng người
                </button>
              </div>

              {reasonEntryMode === 'shared' && isPrevDayMultiGroupActive && (
                <div
                  data-testid="manual-prev-day-group-scope-bar"
                  className="rounded-xl border border-slate-200 bg-slate-50/80 p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Phạm vi giờ &amp; lý do theo nhóm
                    </span>
                    {activePrevDayGroupBucket &&
                      prevDayGroupConfigs[activePrevDayGroupBucket.groupKey] && (
                        <button
                          type="button"
                          onClick={() => {
                            const gKey = activePrevDayGroupBucket.groupKey;
                            setPrevDayGroupConfigs((prev) => {
                              const next = { ...prev };
                              delete next[gKey];
                              return next;
                            });
                            setPrevDayGroupKrManual((prev) => {
                              const next = { ...prev };
                              delete next[gKey];
                              return next;
                            });
                          }}
                          className="text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          Dùng theo Áp dụng chung
                        </button>
                      )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="manual-prev-day-scope-all"
                      onClick={() => {
                        setActivePrevDayScope('ALL');
                        setIsReasonDropdownOpen(false);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                        activePrevDayScope === 'ALL'
                          ? 'bg-[#14539E] text-white border-[#14539E] shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-[#14539E] hover:text-[#14539E]'
                      }`}
                    >
                      Áp dụng chung (Tổng {selectedEmployeeIds.length} người)
                    </button>
                    {selectedDepartmentGroups.map((bucket) => {
                      const isActive = activePrevDayScope === bucket.groupKey;
                      const cfg = prevDayGroupConfigs[bucket.groupKey];
                      const hasOwnConfig = Boolean(
                        cfg &&
                          (cfg.reasonVi.trim() !== reasonVi.trim() ||
                            cfg.startTime !== startTime ||
                            cfg.endTime !== endTime ||
                            (Boolean(cfg.reasonVi.trim()) && !reasonVi.trim()))
                      );
                      return (
                        <button
                          key={bucket.groupKey}
                          type="button"
                          data-testid={`manual-prev-day-scope-${bucket.groupKey}`}
                          onClick={() => {
                            setActivePrevDayScope(bucket.groupKey);
                            setIsReasonDropdownOpen(false);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                            isActive
                              ? 'bg-[#14539E] text-white border-[#14539E] shadow-2xs'
                              : hasOwnConfig
                                ? 'bg-blue-50/80 text-[#14539E] border-[#14539E]/40 hover:border-[#14539E]'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-[#14539E] hover:text-[#14539E]'
                          }`}
                        >
                          <span>
                            {bucket.department} ({bucket.employeeIds.length})
                          </span>
                          {hasOwnConfig && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isActive ? 'bg-emerald-300' : 'bg-emerald-500'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* HÀNG 1: Giờ bắt đầu & Giờ kết thúc (chung/mặc định hoặc theo nhóm đang chọn) */}
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
                {reasonEntryMode === 'per_person' && (
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Giờ khởi tạo mặc định khi tích chọn nhân sự mới. Lý do và giờ
                    từng người nhập trực tiếp ở cột bên phải.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="manual-group-start-time"
                      className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                    >
                      {reasonEntryMode === 'per_person'
                        ? 'Giờ bắt đầu (mặc định)'
                        : activePrevDayGroupBucket
                          ? `Giờ bắt đầu (${activePrevDayGroupBucket.department})`
                          : 'Giờ bắt đầu (chung)'}
                    </label>
                    <div className="relative">
                      <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="manual-group-start-time"
                        data-testid="manual-group-start-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={
                          reasonEntryMode === 'per_person'
                            ? startTime
                            : displayedStartTime
                        }
                        onChange={(e) => {
                          const sanitized = sanitize24hTimeInput(e.target.value);
                          if (reasonEntryMode === 'per_person') {
                            setIsStartManuallyEdited(true);
                            setStartTime(sanitized);
                          } else {
                            updateActiveScopeConfig({ startTime: sanitized });
                          }
                        }}
                        onBlur={() => {
                          const normalized = normalize24hTime(
                            reasonEntryMode === 'per_person'
                              ? startTime
                              : displayedStartTime,
                            dayEvaluation.suggestedStartTime || '16:10'
                          );
                          if (reasonEntryMode === 'per_person') {
                            setIsStartManuallyEdited(true);
                            setStartTime(normalized);
                          } else {
                            updateActiveScopeConfig({ startTime: normalized });
                          }
                        }}
                        className="w-full h-9 pl-8 pr-2.5 text-xs font-mono font-medium text-slate-800 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="manual-group-end-time"
                      className="block text-[11px] font-semibold text-slate-600 mb-1 truncate"
                    >
                      {reasonEntryMode === 'per_person'
                        ? 'Giờ kết thúc (mặc định)'
                        : activePrevDayGroupBucket
                          ? `Giờ kết thúc (${activePrevDayGroupBucket.department})`
                          : 'Giờ kết thúc (chung)'}
                    </label>
                    <div className="relative">
                      <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="manual-group-end-time"
                        data-testid="manual-group-end-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={
                          reasonEntryMode === 'per_person'
                            ? endTime
                            : displayedEndTime
                        }
                        onChange={(e) => {
                          const sanitized = sanitize24hTimeInput(e.target.value);
                          if (reasonEntryMode === 'per_person') {
                            setIsEndManuallyEdited(true);
                            setEndTime(sanitized);
                          } else {
                            updateActiveScopeConfig({ endTime: sanitized });
                          }
                        }}
                        onBlur={() => {
                          const normalized = normalize24hTime(
                            reasonEntryMode === 'per_person'
                              ? endTime
                              : displayedEndTime,
                            dayEvaluation.suggestedDefaultEndTime || '18:10'
                          );
                          if (reasonEntryMode === 'per_person') {
                            setIsEndManuallyEdited(true);
                            setEndTime(normalized);
                          } else {
                            updateActiveScopeConfig({ endTime: normalized });
                          }
                        }}
                        className="w-full h-9 pl-8 pr-2.5 text-xs font-mono font-medium text-slate-800 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                    Chọn nhanh giờ ra:
                  </span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {QUICK_END_PRESETS.map((t) => {
                      const activeEnd =
                        reasonEntryMode === 'per_person'
                          ? endTime
                          : displayedEndTime;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            if (reasonEntryMode === 'per_person') {
                              setIsEndManuallyEdited(true);
                              setEndTime(t);
                            } else {
                              updateActiveScopeConfig({ endTime: t });
                            }
                          }}
                          className={`h-7 px-2.5 text-[11px] font-mono font-semibold rounded-lg border transition-colors cursor-pointer ${
                            activeEnd === t
                              ? 'bg-[#14539E] text-white border-[#14539E]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-[#14539E]'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* HÀNG 2: Lý do (Tiếng Việt & Tiếng Hàn) — chỉ hiển thị ở chế độ Chung cả nhóm */}
              {reasonEntryMode === 'shared' && (
                <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
                  <div ref={reasonDropdownRef} className="relative">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <label
                          htmlFor="manual-group-reason-vi"
                          className="text-[11px] font-semibold text-slate-600 shrink-0"
                        >
                          Lý do (Tiếng Việt)
                        </label>
                        {activePrevDayGroupBucket && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-[#14539E] font-bold truncate">
                            {activePrevDayGroupBucket.department}
                          </span>
                        )}
                      </div>
                      {isTranslating && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#14539E]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Đang dịch...</span>
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <textarea
                        id="manual-group-reason-vi"
                        data-testid="manual-group-reason-vi"
                        rows={3}
                        value={displayedReasonVi}
                        onFocus={() => setIsReasonDropdownOpen(true)}
                        onChange={(e) => {
                          updateActiveScopeConfig({ reasonVi: e.target.value });
                          if (!isReasonDropdownOpen) setIsReasonDropdownOpen(true);
                        }}
                        placeholder={
                          activePrevDayGroupBucket
                            ? `Chọn từ điển hoặc nhập lý do riêng cho ${activePrevDayGroupBucket.department}...`
                            : 'Chọn từ điển hoặc nhập lý do tăng ca...'
                        }
                        className="w-full pl-2.5 pr-7 py-1.5 text-xs leading-snug text-slate-800 placeholder:text-slate-400 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E] resize-y"
                      />
                      <button
                        type="button"
                        aria-label="Mở từ điển lý do"
                        onClick={() => setIsReasonDropdownOpen((prev) => !prev)}
                        className="absolute right-1.5 top-1.5 p-1 text-slate-400 hover:text-[#14539E] cursor-pointer"
                      >
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${
                            isReasonDropdownOpen ? 'rotate-180 text-[#14539E]' : ''
                          }`}
                        />
                      </button>
                      {isReasonDropdownOpen && filteredGlossary.length > 0 && (
                        <div className="absolute left-0 right-0 top-full mt-1 z-40 rounded-lg border border-slate-200 bg-white shadow-xl max-h-48 overflow-y-auto p-1 space-y-0.5">
                          {filteredGlossary.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                const next = appendGlossarySelectionToMultiline({
                                  currentVi: displayedReasonVi,
                                  currentKr: displayedReasonKr,
                                  selectedVi: item.reasonVi,
                                  selectedKr: item.reasonKr,
                                  entries: glossaryEntries,
                                });
                                updateActiveScopeConfig(
                                  {
                                    reasonVi: next.reasonVi,
                                    reasonKr: next.reasonKr,
                                  },
                                  false
                                );
                                setIsReasonDropdownOpen(false);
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
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <label
                          htmlFor="manual-group-reason-kr"
                          className="text-[11px] font-semibold text-slate-600 shrink-0"
                        >
                          Lý do (Tiếng Hàn)
                        </label>
                        {activePrevDayGroupBucket && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-[#14539E] font-bold truncate">
                            {activePrevDayGroupBucket.department}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRetranslate()}
                        className="text-[10px] font-medium text-[#14539E] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Dịch gợi ý</span>
                      </button>
                    </div>
                    <textarea
                      id="manual-group-reason-kr"
                      data-testid="manual-group-reason-kr"
                      rows={3}
                      value={displayedReasonKr}
                      onChange={(e) => {
                        updateActiveScopeConfig(
                          { reasonKr: e.target.value },
                          true
                        );
                      }}
                      placeholder="생산 당직 (Tự động gợi ý từ từ điển)..."
                      className="w-full px-2.5 py-1.5 text-xs leading-snug text-slate-800 placeholder:text-slate-400 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E] resize-y"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* KHỐI PHẢI (7/12): DANH SÁCH NHÂN SỰ DẠNG LIST DỌC 1 CỘT (MỞ TOÀN BỘ KHÔNG CUỘN) */}
            <div className="lg:col-span-7 space-y-2.5 overflow-visible">
              <div className="space-y-2 pb-2 border-b border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800">
                      Nhân sự trong nhóm ({selectedEmployeeIds.length}/
                      {selectableFilteredEmployees.length} đã chọn)
                    </span>
                    {leaveCount > 0 && (
                      <span className="text-[11px] text-rose-600 font-medium">
                        • {leaveCount} đang nghỉ
                      </span>
                    )}
                    {dupCount > 0 && (
                      <span className="text-[11px] text-amber-700 font-medium">
                        • {dupCount} đã có lịch
                      </span>
                    )}
                  </div>
                </div>

                {presetContext?.presetType !== 'group' &&
                  departmentOptions.length > 0 && (
                    <div
                      data-testid="manual-emp-group-pills"
                      role="group"
                      aria-label="Lọc nhanh nhân sự theo Nhóm"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <button
                        type="button"
                        data-testid="manual-emp-group-pill-ALL"
                        onClick={() => setSelectedGroupFilter('ALL')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                          selectedGroupFilter === 'ALL'
                            ? 'bg-[#14539E] text-white border-[#14539E] shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#14539E] hover:text-[#14539E]'
                        }`}
                      >
                        <span>Tất cả</span>
                        {selectedEmployeeIds.length > 0 && (
                          <span className="font-mono text-[10px] opacity-90">
                            ({selectedEmployeeIds.length})
                          </span>
                        )}
                      </button>

                      {departmentOptions.map((deptName) => {
                        const deptKey = normalizeOvertimeGroupKey(deptName);
                        const isActive =
                          normalizeOvertimeGroupKey(selectedGroupFilter) ===
                          deptKey;
                        const selectedInGroup =
                          selectedCountByGroupKey.get(deptKey) || 0;
                        return (
                          <button
                            key={deptKey}
                            type="button"
                            data-testid={`manual-emp-group-pill-${deptKey}`}
                            onClick={() => setSelectedGroupFilter(deptName)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                              isActive
                                ? 'bg-[#14539E] text-white border-[#14539E] shadow-2xs'
                                : selectedInGroup > 0
                                  ? 'bg-blue-50/80 text-[#14539E] border-[#14539E]/45 hover:border-[#14539E]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-[#14539E] hover:text-[#14539E]'
                            }`}
                          >
                            <span>{deptName}</span>
                            {selectedInGroup > 0 && (
                              <span
                                className={`font-mono text-[10px] font-bold ${
                                  isActive ? 'text-blue-100' : 'text-[#14539E]'
                                }`}
                              >
                                ({selectedInGroup})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={employeeSearchQuery}
                      onChange={(e) => setEmployeeSearchQuery(e.target.value)}
                      data-testid="manual-emp-search-input"
                      aria-label="Tìm kiếm nhân sự theo tên hoặc mã nhân viên"
                      placeholder="Tìm tên hoặc mã NV..."
                      className="w-full h-8 pl-7 pr-6 text-xs text-slate-800 placeholder:text-slate-400 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                    />
                    {employeeSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setEmployeeSearchQuery('')}
                        data-testid="manual-emp-search-clear-btn"
                        aria-label="Xóa từ khóa tìm kiếm"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={selectableDisplayedEmployees.length === 0}
                    onClick={handleSelectAllFiltered}
                    data-testid="manual-select-all-btn"
                    className="h-8 px-2.5 rounded-lg border border-[#14539E]/30 bg-blue-50/70 hover:bg-blue-100 text-[#14539E] text-[11px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    {areAllSelectableSelected ? 'Bỏ chọn hết' : 'Chọn tất cả'}
                  </button>
                  {!employeeSearchQuery.trim() &&
                    selectedEmployeeIds.length > 0 &&
                    !areAllSelectableSelected && (
                      <button
                        type="button"
                        onClick={handleClearAllSelected}
                        data-testid="manual-clear-all-btn"
                        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                      >
                        {selectedGroupFilter !== 'ALL'
                          ? `Xóa tất cả (${selectedEmployeeIds.length})`
                          : 'Bỏ chọn hết'}
                      </button>
                    )}
                </div>
              </div>

              {isClearingGroupInEditMode && (
                <div
                  role="status"
                  data-testid="manual-edit-empty-reset-notice"
                  className="rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-800 flex items-center gap-2"
                >
                  <Info className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="font-medium">
                    Đã bỏ chọn hết nhân sự — bấm Lưu để đặt lại nhóm này không tăng ca.
                  </span>
                </div>
              )}

              {filteredEmployees.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                  Không có nhân sự nào thuộc nhóm này.
                </div>
              ) : displayedEmployees.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 space-y-1.5">
                  <div>
                    Không tìm thấy nhân sự phù hợp với &ldquo;
                    <strong className="text-slate-700">{employeeSearchQuery.trim()}</strong>
                    &rdquo;.
                  </div>
                  <button
                    type="button"
                    onClick={() => setEmployeeSearchQuery('')}
                    className="text-[11px] font-semibold text-[#14539E] hover:underline cursor-pointer"
                  >
                    Xóa từ khóa tìm kiếm
                  </button>
                </div>
              ) : (
                <div
                  data-testid="manual-employees-list"
                  className="flex flex-col gap-1.5 overflow-visible"
                >
                  {displayedEmployees.map((emp) => {
                    const leave = onLeaveMap.get(emp.id);
                    const isLeave = Boolean(leave);
                    const isDup = !isLeave && alreadyRecordedIds.has(emp.id);
                    const isDisabled = isLeave || isDup;
                    const isSelected =
                      !isDisabled && selectedEmployeeIds.includes(emp.id);
                    const selectedIdx = isSelected
                      ? selectedEmployeeIds.indexOf(emp.id)
                      : -1;

                    const empDeptKey =
                      normalizeOvertimeGroupKey(emp.department) || '__other__';
                    const empGroupCfg = isPrevDayMultiGroupActive
                      ? prevDayGroupConfigs[empDeptKey]
                      : undefined;
                    const groupDefaultStart =
                      empGroupCfg?.startTime || startTime;
                    const groupDefaultEnd = empGroupCfg?.endTime || endTime;

                    const empStart =
                      customTimes[emp.id]?.startTime || groupDefaultStart;
                    const empEnd =
                      customTimes[emp.id]?.endTime || groupDefaultEnd;
                    const isCustomTime = Boolean(customTimes[emp.id]);
                    const isEditingTime = editingTimeEmpId === emp.id;

                    const customReasonEntry = customReasons[emp.id];
                    const hasCustomReason = Boolean(
                      customReasonEntry &&
                        ((customReasonEntry.reasonVi || '').trim() ||
                          (customReasonEntry.reasonKr || '').trim())
                    );
                    const isEditingReason = editingReasonEmpId === emp.id;
                    const entry = customReasonEntry || {
                      reasonVi: '',
                      reasonKr: '',
                    };

                    const prevSelectedEmpId =
                      selectedIdx > 0
                        ? selectedEmployeeIds[selectedIdx - 1]
                        : null;
                    const prevSelectedEmp = prevSelectedEmpId
                      ? employeeMap.get(prevSelectedEmpId)
                      : undefined;
                    const prevEmpDeptKey = prevSelectedEmp
                      ? normalizeOvertimeGroupKey(prevSelectedEmp.department) ||
                        '__other__'
                      : '';
                    const prevEmpGroupCfg =
                      isPrevDayMultiGroupActive && prevEmpDeptKey
                        ? prevDayGroupConfigs[prevEmpDeptKey]
                        : undefined;
                    const prevSelectedReasonVi = prevSelectedEmpId
                      ? (
                          customReasons[prevSelectedEmpId]?.reasonVi ||
                          (reasonEntryMode === 'shared'
                            ? prevEmpGroupCfg?.reasonVi || reasonVi
                            : '')
                        ).trim()
                      : '';
                    const canCopyFromAbove = Boolean(
                      isSelected &&
                        selectedIdx > 0 &&
                        prevSelectedReasonVi.length > 0
                    );
                    const isInlineExpanded =
                      isSelected &&
                      (reasonEntryMode === 'per_person' || isEditingReason);

                    return (
                      <div
                        key={emp.id}
                        data-testid={`manual-emp-card-${emp.employeeCode || emp.id}`}
                        data-selected={isSelected ? 'true' : 'false'}
                        className={`w-full rounded-lg border transition-colors ${
                          isDisabled
                            ? 'border-slate-200 bg-slate-50/90 opacity-60'
                            : isSelected
                              ? reasonEntryMode === 'per_person'
                                ? 'border-[#14539E] bg-blue-50/55 shadow-2xs'
                                : isCustomTime || hasCustomReason
                                  ? 'border-amber-300 bg-amber-50/75 shadow-2xs'
                                  : 'border-[#14539E] bg-blue-50/70 shadow-2xs'
                              : 'border-slate-200 bg-white hover:border-[#14539E]/55 hover:bg-blue-50/25'
                        }`}
                      >
                        <div className="w-full flex items-center justify-between gap-2 px-3 py-2">
                          <button
                            type="button"
                            disabled={isDisabled}
                            data-testid={`manual-emp-option-${emp.employeeCode || emp.id}`}
                            onClick={() => handleToggleEmployee(emp.id)}
                            className={`flex-1 min-w-0 text-left flex items-center gap-2.5 ${
                              isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                isSelected
                                  ? 'bg-[#14539E] border-[#14539E] text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && (
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              )}
                            </span>
                            <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              {isSelected &&
                                (reasonEntryMode === 'per_person' ||
                                  selectedEmployeeIds.length >= 2) && (
                                  <span className="text-[10px] font-mono font-bold text-[#14539E] shrink-0">
                                    #{selectedIdx + 1}
                                  </span>
                                )}
                              <span
                                className={`text-xs truncate ${
                                  isSelected
                                    ? 'font-bold text-slate-900'
                                    : 'font-semibold text-slate-700'
                                }`}
                              >
                                {emp.fullName}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                                {emp.employeeCode}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-medium shrink-0">
                                {emp.department}
                              </span>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isLeave ? (
                              <span
                                title={getLeaveTypeShortLabel(leave!)}
                                className="text-[10px] px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold whitespace-nowrap"
                              >
                                Đang nghỉ
                              </span>
                            ) : isDup ? (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold whitespace-nowrap">
                                Đã có lịch
                              </span>
                            ) : isSelected ? (
                              <>
                                {reasonEntryMode === 'shared' && (
                                  <>
                                    {isEditingTime ? (
                                      <div className="flex items-center gap-0.5 bg-white px-1.5 py-0.5 rounded-md border border-[#14539E]">
                                        <input
                                          type="text"
                                          maxLength={5}
                                          aria-label={`Giờ bắt đầu của ${emp.fullName}`}
                                          value={empStart}
                                          onChange={(e) =>
                                            setCustomTimes((prev) => ({
                                              ...prev,
                                              [emp.id]: {
                                                startTime: sanitize24hTimeInput(
                                                  e.target.value
                                                ),
                                                endTime:
                                                  prev[emp.id]?.endTime ||
                                                  groupDefaultEnd,
                                              },
                                            }))
                                          }
                                          onBlur={() =>
                                            setCustomTimes((prev) => ({
                                              ...prev,
                                              [emp.id]: {
                                                startTime: normalize24hTime(
                                                  empStart,
                                                  groupDefaultStart
                                                ),
                                                endTime:
                                                  prev[emp.id]?.endTime ||
                                                  groupDefaultEnd,
                                              },
                                            }))
                                          }
                                          className="w-11 h-5 text-[10px] font-mono text-center border border-slate-200 rounded"
                                        />
                                        <span className="text-[10px] text-slate-400">
                                          -
                                        </span>
                                        <input
                                          type="text"
                                          maxLength={5}
                                          aria-label={`Giờ kết thúc của ${emp.fullName}`}
                                          value={empEnd}
                                          onChange={(e) =>
                                            setCustomTimes((prev) => ({
                                              ...prev,
                                              [emp.id]: {
                                                startTime:
                                                  prev[emp.id]?.startTime ||
                                                  groupDefaultStart,
                                                endTime: sanitize24hTimeInput(
                                                  e.target.value
                                                ),
                                              },
                                            }))
                                          }
                                          onBlur={() =>
                                            setCustomTimes((prev) => ({
                                              ...prev,
                                              [emp.id]: {
                                                startTime:
                                                  prev[emp.id]?.startTime ||
                                                  groupDefaultStart,
                                                endTime: normalize24hTime(
                                                  empEnd,
                                                  groupDefaultEnd
                                                ),
                                              },
                                            }))
                                          }
                                          className="w-11 h-5 text-[10px] font-mono text-center border border-slate-200 rounded"
                                        />
                                        <button
                                          type="button"
                                          aria-label="Xong chỉnh giờ riêng"
                                          onClick={() =>
                                            setEditingTimeEmpId(null)
                                          }
                                          className="p-0.5 text-emerald-600 cursor-pointer"
                                        >
                                          <Check className="w-3 h-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        title="Bấm để chỉnh giờ riêng cho người này"
                                        onClick={() =>
                                          setEditingTimeEmpId(emp.id)
                                        }
                                        className={`text-[11px] font-mono px-2 py-0.5 rounded-md border cursor-pointer transition-colors whitespace-nowrap ${
                                          isCustomTime
                                            ? 'border-amber-400 bg-amber-100 text-amber-900 font-bold'
                                            : 'border-slate-200 bg-white text-slate-600 hover:border-[#14539E] hover:text-[#14539E]'
                                        }`}
                                      >
                                        {empStart} - {empEnd}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      title="Thêm lý do tăng ca riêng cho người này"
                                      aria-label={`Thêm lý do tăng ca riêng cho ${emp.fullName}`}
                                      data-testid={`manual-custom-reason-btn-${emp.employeeCode || emp.id}`}
                                      onClick={() =>
                                        setEditingReasonEmpId((prev) =>
                                          prev === emp.id ? null : emp.id
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                                        hasCustomReason || isEditingReason
                                          ? 'border-amber-400 bg-amber-100 text-amber-800'
                                          : 'border-slate-200 bg-white text-slate-500 hover:text-[#14539E] hover:border-[#14539E]'
                                      }`}
                                    >
                                      <FileEdit className="w-3 h-3" />
                                      {hasCustomReason && <span>Riêng</span>}
                                    </button>
                                  </>
                                )}

                                {selectedEmployeeIds.length >= 2 && (
                                  <div
                                    className="inline-flex items-center rounded-md border border-slate-200 bg-white overflow-hidden"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      disabled={selectedIdx <= 0}
                                      title="Đưa lên trên trong nhóm"
                                      aria-label={`Đưa ${emp.fullName} lên trên`}
                                      data-testid={`manual-emp-move-up-${emp.employeeCode || emp.id}`}
                                      onClick={() =>
                                        handleMoveSelectedEmployee(emp.id, 'up')
                                      }
                                      className="w-5 h-5 flex items-center justify-center text-slate-500 hover:text-[#14539E] hover:bg-blue-50 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors border-r border-slate-200"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        selectedIdx === -1 ||
                                        selectedIdx >=
                                          selectedEmployeeIds.length - 1
                                      }
                                      title="Đưa xuống dưới trong nhóm"
                                      aria-label={`Đưa ${emp.fullName} xuống dưới`}
                                      data-testid={`manual-emp-move-down-${emp.employeeCode || emp.id}`}
                                      onClick={() =>
                                        handleMoveSelectedEmployee(
                                          emp.id,
                                          'down'
                                        )
                                      }
                                      className="w-5 h-5 flex items-center justify-center text-slate-500 hover:text-[#14539E] hover:bg-blue-50 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </>
                            ) : null}
                          </div>
                        </div>

                        {isInlineExpanded && (
                          <InlineEmployeeOvertimeFields
                            employeeId={emp.id}
                            employeeName={emp.fullName}
                            employeeCode={emp.employeeCode}
                            employeeDepartment={emp.department}
                            selectedOrderNumber={selectedIdx + 1}
                            mode={reasonEntryMode}
                            startTime={empStart}
                            endTime={empEnd}
                            defaultStartTime={groupDefaultStart}
                            defaultEndTime={groupDefaultEnd}
                            reasonVi={entry.reasonVi}
                            reasonKr={entry.reasonKr}
                            krManuallyEdited={Boolean(
                              perPersonKrManual[emp.id]
                            )}
                            glossaryEntries={glossaryEntries}
                            canCopyFromAbove={canCopyFromAbove}
                            aboveEmployeeName={prevSelectedEmp?.fullName}
                            hasCustomReason={hasCustomReason}
                            translateMultilineKorean={translateMultilineKorean}
                            onChangeTime={(nextStart, nextEnd) =>
                              setCustomTimes((prev) => ({
                                ...prev,
                                [emp.id]: {
                                  startTime: nextStart,
                                  endTime: nextEnd,
                                },
                              }))
                            }
                            onChangeReasonVi={(val) =>
                              handleUpdateCustomReason(
                                emp.id,
                                'reasonVi',
                                val,
                                false
                              )
                            }
                            onChangeReasonKr={(val, isManual) =>
                              handleUpdateCustomReason(
                                emp.id,
                                'reasonKr',
                                val,
                                isManual
                              )
                            }
                            onSelectGlossaryReason={(nextVi, nextKr) =>
                              handleSelectCustomGlossaryReason(
                                emp.id,
                                nextVi,
                                nextKr
                              )
                            }
                            onAutoTranslatedKorean={(translatedKr) =>
                              setCustomReasons((prev) => ({
                                ...prev,
                                [emp.id]: {
                                  reasonVi:
                                    prev[emp.id]?.reasonVi ?? entry.reasonVi,
                                  reasonKr: translatedKr,
                                },
                              }))
                            }
                            onCopyFromAbove={() => handleCopyFromAbove(emp.id)}
                            onClearCustomReason={() =>
                              handleClearCustomReason(emp.id)
                            }
                            onCollapse={() => setEditingReasonEmpId(null)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
          <div className="text-xs text-slate-600">
            Đã chọn{' '}
            <strong className="text-[#14539E] tabular-nums">
              {selectedEmployeeIds.length}
            </strong>{' '}
            nhân sự
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isConfirming}
              onClick={onClose}
              className="h-9 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              Đóng
            </button>
            {!isEditMode && (isPrevDayMode || !presetContext) && (
              <button
                type="button"
                disabled={isConfirming || selectedEmployeeIds.length === 0}
                data-testid="confirm-and-continue-manual-overtime-btn"
                onClick={() => void handleSubmit('continue')}
                className="h-9 px-4 rounded-xl border border-[#14539E] bg-blue-50 hover:bg-blue-100 text-[#14539E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
              >
                {submittingAction === 'continue' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                )}
                <span>Ghi nhận &amp; Nhập tiếp</span>
              </button>
            )}
            <button
              type="button"
              disabled={
                isConfirming || (!isEditMode && selectedEmployeeIds.length === 0)
              }
              data-testid="confirm-manual-overtime-group-btn"
              onClick={() => void handleSubmit('close')}
              className="h-9 px-5 rounded-xl bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
            >
              {submittingAction === 'close' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              )}
              <span>
                {isClearingGroupInEditMode
                  ? 'Lưu (Không tăng ca)'
                  : isEditMode
                    ? 'Cập nhật & Lưu nhóm'
                    : isPrevDayMode && includeTwoConsecutivePrevDays
                      ? 'Ghi nhận 2 ngày liên tiếp'
                      : 'Xác nhận & Ghi nhận nhóm'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ManualOvertimeGroupModal;
