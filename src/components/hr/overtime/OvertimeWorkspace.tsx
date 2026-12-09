import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
} from 'lucide-react';
import { DepartmentGroup, Employee, LeaveRecord } from '../../../types/hr';
import { formatNumberVN } from '../../../utils/errorAndSecurityService';
import { formatDateToFormStyle } from '../../../utils/overtimeExportService';
import {
  batchReplaceOvertimeFormsFromExcel,
  createOrOpenOvertimeShell,
  DEFAULT_OVERTIME_DEPARTMENT,
  fetchActiveLeaveRecordsForOvertimeCheck,
  fetchOvertimeForms,
  fetchOvertimeGlossary,
  formatOvertimeFormCodeDisplay,
  getCachedOvertimeForms,
  getCachedOvertimeGlossary,
  getCachedOvertimeLeaveCheckRecords,
  getLocalTodayIsoDate,
  isOvertimeFormLocked,
  lockOvertimeForm,
  normalizeTargetGroups,
  OVERTIME_EXCEL_BATCH_MAX_RETRIES,
  OVERTIME_EXCEL_BATCH_SIZE,
  OvertimeBlockInput,
  OvertimeExcelBatchProgress,
  OvertimeFormWithItems,
  OvertimeGlossaryEntry,
  OvertimeLeaveCheckEntry,
  OvertimeParticipantInput,
  OvertimeSupabaseActionError,
  reconstructBlocksFromItems,
  resolveOvertimeMainDepartment,
  softDeleteOvertimeForms,
  sortOvertimeBlocksByStandardOrder,
  sortParticipantsByReasonScope,
  unlockOvertimeForm,
  updateOvertimeFormInHistory,
} from '../../../services/hrService';
import {
  calculateActualOvertimeHours,
  CompanyHoliday,
  createDefaultAdminShift,
  DEFAULT_OVERTIME_SETTINGS,
  evaluateOvertimeDaySchedule,
  getWeekdayKeyFromIsoDate,
  normalize24hTime,
  OvertimeSettings,
  WorkShift,
} from '../../../utils/workScheduleLogic';
import {
  fetchAllCompanyHolidays,
  fetchOvertimeSettings,
  fetchWorkShifts,
  getCachedAllCompanyHolidays,
  getCachedOvertimeSettings,
  getCachedWorkShifts,
} from '../../../services/settingsService';
import { subscribeToSyncDomain } from '../../../hooks/useGlobalRealtimeSync';
import { GlossaryManagerModal } from './GlossaryManagerModal';
import { OvertimeLog } from './OvertimeLog';
import { ConfirmableOvertimeBlockPayload } from './ZaloScheduleScanModal';
import { GroupedOvertimeImportForm } from '../../../utils/overtimeExcelImport';
import {
  ViewModeSwitcherBar,
  ViewModeSwitcherItem,
} from '../../common/ViewModeSwitcherBar';

export type OvertimeTabId = 'log' | 'glossary';

export interface OvertimeWorkspaceProps {
  employees: Employee[];
  groups: DepartmentGroup[];
  leaveRecords?: LeaveRecord[];
  initialTab?: OvertimeTabId;
  quickActionSeq?: number;
  onShowToast?: (message: string) => void;
}

export const OvertimeWorkspace: React.FC<OvertimeWorkspaceProps> = ({
  employees,
  groups,
  leaveRecords: propLeaveRecords = [],
  initialTab = 'log',
  quickActionSeq = 0,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<OvertimeTabId>(initialTab);
  const [forms, setForms] = useState<OvertimeFormWithItems[]>(
    () => getCachedOvertimeForms() ?? []
  );
  const [isLoadingForms, setIsLoadingForms] = useState<boolean>(
    () => getCachedOvertimeForms() === null
  );
  const [schemaNeedsMigration, setSchemaNeedsMigration] = useState<boolean>(false);
  const [glossaryEntries, setGlossaryEntries] = useState<OvertimeGlossaryEntry[]>(
    () => getCachedOvertimeGlossary() ?? []
  );
  const [isLoadingGlossary, setIsLoadingGlossary] = useState<boolean>(
    () => getCachedOvertimeGlossary() === null
  );
  const [supabaseLeaveRecords, setSupabaseLeaveRecords] = useState<
    OvertimeLeaveCheckEntry[] | null
  >(() => getCachedOvertimeLeaveCheckRecords());
  const [workShifts, setWorkShifts] = useState<WorkShift[]>(() => {
    const cached = getCachedWorkShifts();
    return cached && cached.length > 0 ? cached : [createDefaultAdminShift()];
  });
  const [companyHolidays, setCompanyHolidays] = useState<CompanyHoliday[]>(
    () => getCachedAllCompanyHolidays() ?? []
  );
  const [overtimeSettings, setOvertimeSettings] = useState<OvertimeSettings>(
    () => getCachedOvertimeSettings() ?? { ...DEFAULT_OVERTIME_SETTINGS }
  );

  const employeeMap = useMemo(
    () => new Map(employees.map((e) => [e.id, e])),
    [employees]
  );

  const loadScheduleData = useCallback(async () => {
    const [shiftsRes, holidaysRes, otSettingsRes] = await Promise.all([
      fetchWorkShifts(),
      fetchAllCompanyHolidays(),
      fetchOvertimeSettings(),
    ]);
    if (shiftsRes.shifts.length > 0) {
      setWorkShifts(shiftsRes.shifts);
    }
    setCompanyHolidays(holidaysRes.holidays);
    setOvertimeSettings(otSettingsRes.settings);
  }, []);

  const loadGlossary = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!silent) {
      setIsLoadingGlossary(true);
    }
    try {
      const loaded = await fetchOvertimeGlossary();
      setGlossaryEntries(loaded);
    } finally {
      if (!silent) {
        setIsLoadingGlossary(false);
      }
    }
  }, []);

  const handleRefreshGlossary = useCallback(
    () => loadGlossary({ silent: true }),
    [loadGlossary]
  );

  const handleSelectTab = useCallback(
    (nextTab: OvertimeTabId) => {
      setActiveTab(nextTab);
      if (nextTab === 'glossary' && glossaryEntries.length === 0) {
        void loadGlossary({ silent: true });
      }
    },
    [loadGlossary, glossaryEntries.length]
  );

  useEffect(() => {
    if (quickActionSeq > 0) {
      setActiveTab('log');
    }
  }, [quickActionSeq]);

  const knownSubGroups = useMemo(() => {
    const names = new Set<string>();
    groups.forEach((g) => {
      if (g.name?.trim()) names.add(g.name.trim());
    });
    employees.forEach((emp) => {
      if (emp.department?.trim()) names.add(emp.department.trim());
    });
    return Array.from(names);
  }, [groups, employees]);

  const employeesRef = useRef<Employee[]>(employees);
  employeesRef.current = employees;

  const loadLeaveRecords = useCallback(async () => {
    const res = await fetchActiveLeaveRecordsForOvertimeCheck(
      employeesRef.current
    );
    if (res.source === 'supabase') {
      setSupabaseLeaveRecords(res.records);
    }
  }, []);

  const effectiveLeaveRecords = useMemo<OvertimeLeaveCheckEntry[]>(() => {
    if (supabaseLeaveRecords !== null) {
      return supabaseLeaveRecords;
    }
    return propLeaveRecords;
  }, [supabaseLeaveRecords, propLeaveRecords]);

  const loadForms = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!silent) {
      setIsLoadingForms(true);
    }
    try {
      const res = await fetchOvertimeForms();
      setForms(res.forms);
      setSchemaNeedsMigration(Boolean(res.schemaNeedsMigration));
    } finally {
      if (!silent) {
        setIsLoadingForms(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadForms({ silent: getCachedOvertimeForms() !== null });
    void loadLeaveRecords();
    void loadGlossary({ silent: getCachedOvertimeGlossary() !== null });
    void loadScheduleData();

    return subscribeToSyncDomain(
      ['overtime', 'leave_logs', 'overtime_glossary', 'work_schedule'],
      ({ domain }) => {
        if (domain === 'overtime') {
          void loadForms({ silent: true });
          return;
        }
        if (domain === 'leave_logs') {
          void loadLeaveRecords();
          return;
        }
        if (domain === 'overtime_glossary') {
          void loadGlossary({ silent: true });
          return;
        }
        if (domain === 'work_schedule') {
          void loadScheduleData();
        }
      }
    );
  }, [loadForms, loadLeaveRecords, loadGlossary, loadScheduleData]);

  const upsertFormInState = useCallback((nextForm: OvertimeFormWithItems) => {
    setForms((prev) => {
      const exists = prev.some((f) => f.id === nextForm.id);
      if (exists) {
        return prev.map((f) => (f.id === nextForm.id ? nextForm : f));
      }
      return [nextForm, ...prev];
    });
  }, []);

  const handleCreateOrOpenShell = async (overtimeDate: string) => {
    const res = await createOrOpenOvertimeShell(overtimeDate, {
      department: DEFAULT_OVERTIME_DEPARTMENT,
      knownSubGroups,
    });

    upsertFormInState(res.form);

    const displayCode = formatOvertimeFormCodeDisplay(res.form.form_code);
    const displayDate = formatDateToFormStyle(res.form.overtime_date);

    if (res.action === 'created_new') {
      onShowToast?.(
        `Đã tạo vỏ phiếu mới ${displayCode} (Ngày ${displayDate}).`
      );
    } else if (res.action === 'opened_existing') {
      if (isOvertimeFormLocked(res.form)) {
        onShowToast?.(
          `Phiếu ${displayCode} (Ngày ${displayDate}) đã được chốt.`
        );
      } else {
        onShowToast?.(
          `Ngày ${displayDate} đã có phiếu ${displayCode} — đã mở trực tiếp.`
        );
      }
    } else {
      onShowToast?.(
        `Đã khôi phục vỏ phiếu ${displayCode} (Ngày ${displayDate}).`
      );
    }
  };

  const computeNetHoursForEmployee = useCallback(
    (isoDate: string, empId: string, startTime: string, endTime: string) => {
      const empDept = (employeeMap.get(empId)?.department || '').trim();
      const evalRes = evaluateOvertimeDaySchedule({
        isoDate,
        holidays: companyHolidays,
        shifts: workShifts,
        departmentName: empDept || 'ALL',
        employeeDepartments: empDept ? [empDept] : [],
      });
      const isWeekendOrHoliday =
        evalRes.dayKind === 'weekly_off' ||
        evalRes.dayKind === 'holiday' ||
        evalRes.dayKind === 'compensatory_off' ||
        (Boolean(isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) &&
          getWeekdayKeyFromIsoDate(isoDate) === 'sun');

      return calculateActualOvertimeHours(
        isoDate,
        startTime,
        endTime,
        isWeekendOrHoliday,
        overtimeSettings
      ).netHours;
    },
    [employeeMap, companyHolidays, workShifts, overtimeSettings]
  );

  const handleAppendBlocksToDate = async (
    fallbackDate: string,
    payloads: ConfirmableOvertimeBlockPayload[]
  ): Promise<OvertimeFormWithItems> => {
    if (!payloads || payloads.length === 0) {
      throw new Error('Không có nhóm tăng ca nào để ghi nhận.');
    }

    const targetDate =
      (fallbackDate || payloads[0]?.overtimeDate || '').trim() ||
      getLocalTodayIsoDate();

    // Tìm vỏ phiếu đang hoạt động của ngày đó hoặc tự động tạo/khôi phục vỏ phiếu TC-YYYYMMDD
    let targetForm = forms.find(
      (f) => !f.deleted_at && (f.overtime_date || '').trim() === targetDate
    );

    if (!targetForm) {
      const shellRes = await createOrOpenOvertimeShell(targetDate, {
        department: DEFAULT_OVERTIME_DEPARTMENT,
        knownSubGroups,
      });
      targetForm = shellRes.form;
      upsertFormInState(targetForm);
    }

    if (isOvertimeFormLocked(targetForm)) {
      throw new OvertimeSupabaseActionError(
        `Phiếu ${formatOvertimeFormCodeDisplay(
          targetForm.form_code
        )} đã chốt, không thể thêm nhóm tăng ca mới.`
      );
    }

    const existingBlocks = reconstructBlocksFromItems(
      targetForm.items || [],
      employees
    );

    const newBlocks: OvertimeBlockInput[] = payloads.map((payload, idx) => {
      const resolvedBlockDate =
        (payload.overtimeDate || targetDate).trim() || targetDate;
      const normStart = normalize24hTime(payload.startTime, '16:10');
      const normEnd = normalize24hTime(payload.endTime, '18:10');
      const cleanReasonVi = payload.reasonVi.trim();
      const cleanReasonKr = payload.reasonKr.trim();

      const rawParticipants: OvertimeParticipantInput[] =
        payload.selectedEmployeeIds.map((empId) => {
          const custom = payload.customTimes[empId];
          const pStart = custom?.startTime
            ? normalize24hTime(custom.startTime, normStart)
            : normStart;
          const pEnd = custom?.endTime
            ? normalize24hTime(custom.endTime, normEnd)
            : normEnd;
          const customReason = payload.customReasons?.[empId];
          const customVi = (customReason?.reasonVi || '').trim();
          const customKr = (customReason?.reasonKr || '').trim();
          const hasCustom = Boolean(
            (customVi && customVi !== cleanReasonVi) ||
              (customKr && customKr !== cleanReasonKr)
          );
          return {
            employeeId: empId,
            startTime: pStart,
            endTime: pEnd,
            totalHours: computeNetHoursForEmployee(
              resolvedBlockDate,
              empId,
              pStart,
              pEnd
            ),
            ...(hasCustom
              ? {
                  reasonVi: customVi || cleanReasonVi,
                  reasonKr: customKr,
                }
              : {}),
          };
        });

      const participants = sortParticipantsByReasonScope(
        rawParticipants,
        cleanReasonVi,
        cleanReasonKr
      );

      return {
        id: `ot-block-${Date.now()}-${idx}-${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        overtimeDate: resolvedBlockDate,
        reasonVi: cleanReasonVi,
        reasonKr: cleanReasonKr,
        startTime: normStart,
        endTime: normEnd,
        selectedEmployeeIds: participants.map((p) => p.employeeId),
        participants,
      };
    });

    const combinedBlocks = sortOvertimeBlocksByStandardOrder(
      [...existingBlocks, ...newBlocks],
      targetForm.overtime_date,
      employeeMap
    );
    const mainDepartment = resolveOvertimeMainDepartment(
      targetForm.department,
      knownSubGroups
    );

    const updatedForm = await updateOvertimeFormInHistory(targetForm, {
      department: mainDepartment,
      overtimeDate: targetForm.overtime_date,
      blocks: combinedBlocks,
      employees,
      knownSubGroups,
    });

    upsertFormInState(updatedForm);
    onShowToast?.(
      newBlocks.length > 1
        ? `Đã ghi nhận ${newBlocks.length} nhóm tăng ca vào phiếu ${formatOvertimeFormCodeDisplay(
            updatedForm.form_code
          )}.`
        : `Đã ghi nhận nhóm tăng ca vào phiếu ${formatOvertimeFormCodeDisplay(
            updatedForm.form_code
          )}.`
    );

    return updatedForm;
  };

  const handleUpdateFormBlocks = async (
    form: OvertimeFormWithItems,
    nextBlocks: OvertimeBlockInput[]
  ): Promise<OvertimeFormWithItems> => {
    if (isOvertimeFormLocked(form)) {
      throw new OvertimeSupabaseActionError(
        'Phiếu đã chốt, không thể thay đổi thứ tự hoặc nội dung nhóm.'
      );
    }

    const mainDepartment = resolveOvertimeMainDepartment(
      form.department,
      knownSubGroups
    );
    const updatedForm = await updateOvertimeFormInHistory(form, {
      department: mainDepartment,
      overtimeDate: form.overtime_date,
      blocks: nextBlocks,
      employees,
      knownSubGroups,
    });

    upsertFormInState(updatedForm);
    return updatedForm;
  };

  const handleSoftDeleteForms = async (formIds: string[]) => {
    const result = await softDeleteOvertimeForms(formIds);
    if (result.itemsSchemaMissing) {
      setSchemaNeedsMigration(true);
    }
    const deletedSet = new Set(result.deletedIds);
    setForms((prev) => prev.filter((f) => !deletedSet.has(f.id)));
  };

  const handleLockForm = async (form: OvertimeFormWithItems) => {
    const locked = await lockOvertimeForm(form.id);
    upsertFormInState(locked);
    onShowToast?.(
      `Đã chốt phiếu ${formatOvertimeFormCodeDisplay(
        locked.form_code
      )} (Ngày ${formatDateToFormStyle(
        locked.overtime_date
      )}). Dữ liệu đã được khóa và cập nhật vào báo cáo Giờ Tăng ca.`
    );
  };

  const handleUnlockForm = async (form: OvertimeFormWithItems) => {
    const unlocked = await unlockOvertimeForm(form);
    upsertFormInState(unlocked);
    onShowToast?.(
      `Đã mở khóa khẩn cấp phiếu ${formatOvertimeFormCodeDisplay(
        unlocked.form_code
      )}. Phiếu tạm thời không tính vào báo cáo Giờ Tăng ca cho đến khi chốt lại.`
    );
  };

  const handleImportExcelForms = async (
    groupedForms: GroupedOvertimeImportForm[],
    onProgress?: (progress: OvertimeExcelBatchProgress) => void
  ) => {
    if (!groupedForms || groupedForms.length === 0) return;

    const result = await batchReplaceOvertimeFormsFromExcel({
      forms: groupedForms.map((gf) => ({
        overtimeDate: gf.overtimeDate,
        formCode: gf.formCode,
        department: gf.department || DEFAULT_OVERTIME_DEPARTMENT,
        blocks: gf.blocks,
      })),
      employees,
      knownSubGroups,
      batchSize: OVERTIME_EXCEL_BATCH_SIZE,
      maxRetries: OVERTIME_EXCEL_BATCH_MAX_RETRIES,
      onProgress,
      onBatchComplete: (savedBatchForms) => {
        if (!savedBatchForms.length) return;
        setForms((prev) => {
          const byId = new Map(prev.map((f) => [f.id, f]));
          const nextForms = [...prev];
          for (const saved of savedBatchForms) {
            if (byId.has(saved.id)) {
              const idx = nextForms.findIndex((f) => f.id === saved.id);
              if (idx >= 0) nextForms[idx] = saved;
            } else {
              nextForms.unshift(saved);
            }
            byId.set(saved.id, saved);
          }
          return nextForms;
        });
      },
    });

    const totalForms = result.createdCount + result.replacedCount;
    const modeDetail =
      result.replacedCount > 0 && result.createdCount > 0
        ? ` (${result.createdCount} tạo mới, ${result.replacedCount} ghi đè phiếu cũ)`
        : result.replacedCount > 0
        ? ` (ghi đè ${result.replacedCount} phiếu cũ — không trùng lặp)`
        : '';

    onShowToast?.(
      `Đã nhập & chốt ${totalForms} phiếu tăng ca${modeDetail} • ${formatNumberVN(
        result.totalParticipants
      )} lượt • ${formatNumberVN(
        Number(result.totalHours.toFixed(2))
      )} giờ — đã đồng bộ vào KPI Bộ phận.`
    );
  };

  const activeFormsCount = forms.filter((f) => !f.deleted_at).length;

  const overtimeTabs: ViewModeSwitcherItem<OvertimeTabId>[] = useMemo(
    () => [
      {
        id: 'log',
        label: 'Nhật ký phiếu tăng ca',
        icon: <ClipboardList className="w-3.5 h-3.5" />,
        count: activeFormsCount,
      },
      {
        id: 'glossary',
        label: 'Quản lý từ điển (Việt - Hàn)',
        icon: <BookOpen className="w-3.5 h-3.5" />,
      },
    ],
    [activeFormsCount]
  );

  return (
    <div className="flex flex-col w-full h-full flex-1 min-h-0 overflow-hidden bg-slate-50 p-3 print:p-0">
      <ViewModeSwitcherBar
        items={overtimeTabs}
        activeId={activeTab}
        onChange={handleSelectTab}
        ariaLabel="Phân hệ Tăng ca"
        className="no-print"
        rightSlot={
          <div className="text-xs text-slate-500 shrink-0 whitespace-nowrap pr-1">
            Biểu mẫu chuẩn:{' '}
            <span className="font-mono font-semibold text-slate-700">
              TV-PSGC2022
            </span>
          </div>
        }
      />

      {/* Tab 1: Nhật ký phiếu tăng ca */}
      {activeTab === 'log' && (
        <div className="flex-1 min-h-0 h-full overflow-y-auto lg:overflow-hidden flex flex-col print:h-auto print:overflow-visible print:p-0">
          <OvertimeLog
            forms={forms}
            employees={employees}
            groups={groups}
            leaveRecords={effectiveLeaveRecords}
            glossaryEntries={glossaryEntries}
            workShifts={workShifts}
            companyHolidays={companyHolidays}
            overtimeSettings={overtimeSettings}
            isLoading={isLoadingForms}
            schemaNeedsMigration={schemaNeedsMigration}
            quickActionSeq={quickActionSeq}
            onRefresh={() => loadForms({ silent: false })}
            onCreateOrOpenShell={(dateStr) => handleCreateOrOpenShell(dateStr)}
            onAppendBlocksToDate={handleAppendBlocksToDate}
            onUpdateFormBlocks={handleUpdateFormBlocks}
            onGlossaryEntriesUpdated={setGlossaryEntries}
            onLeaveRecordsRefreshed={setSupabaseLeaveRecords}
            onLockForm={handleLockForm}
            onUnlockForm={handleUnlockForm}
            onImportExcelForms={handleImportExcelForms}
            onSoftDelete={handleSoftDeleteForms}
            onShowToast={onShowToast}
          />
        </div>
      )}

      {/* Tab 2: Quản lý từ điển (Việt - Hàn) toàn màn hình */}
      {activeTab === 'glossary' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <GlossaryManagerModal
            isActive={activeTab === 'glossary'}
            groups={groups}
            entries={glossaryEntries}
            isLoading={isLoadingGlossary}
            onEntriesUpdated={setGlossaryEntries}
            onRefreshGlossary={handleRefreshGlossary}
            onShowToast={onShowToast}
          />
        </div>
      )}
    </div>
  );
};

export default OvertimeWorkspace;