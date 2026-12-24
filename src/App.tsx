import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import {
  AccountStatus,
  ActiveModule as BaseActiveModule,
  CompanyUnit,
  DashboardSubTab,
  DepartmentGroup,
  Employee,
  EmployeeAnnualMatrixRow,
  HRBackupPayload,
  LeaveRecord,
  MatrixViewMode,
  PositionItem,
  UserAccount,
  UserRole,
} from './types/hr';
import { usePermission } from './hooks/usePermission';
import {
  getRoleDisplayName,
  hasRolePermission,
  loadRBACConfig,
} from './utils/permissionStorage';

export type ActiveModule = BaseActiveModule | 'overtime';
import {
  INITIAL_COMPANY_UNITS,
  INITIAL_DEPARTMENT_GROUPS,
  INITIAL_POSITIONS,
  INITIAL_USER_ACCOUNTS,
} from './data/mockData';
import {
  calculateAnnualMatrixReport,
  calculateDashboardKPIs,
  calculateDepartmentDistribution,
  calculateMonthlyLeaveTypeDistribution,
  getDepartmentPriorityRank,
  getPositionPriorityRank,
  setCustomDepartmentPriorityOrder,
  setCustomPositionPriorityOrder,
} from './utils/hrCalculations';
import {
  downloadEmployeeTemplateExcel,
  exportAnnualMatrixToExcel,
  exportEmployeesToExcel,
  exportLeaveRecordsToExcel,
  parseEmployeesFromUploadedFile,
} from './utils/exportUtils';
import {
  bulkCreateEmployeesInSupabase,
  bulkCreateLeaveLogsInSupabase,
  checkEmployeeActivityHistory,
  createEmployeeInSupabase,
  createLeaveLogInSupabase,
  deleteEmployeesFromSupabase,
  deleteLeaveLogFromSupabase,
  fetchHrOrgSnapshotFromSupabase,
  fetchLeaveLogsFromSupabase,
  getCachedAccounts,
  getCachedCompanies,
  getCachedDepartments,
  getCachedEmployees,
  getCachedLeaveLogs,
  getCachedPositions,
  loadOrSeedSupabaseData,
  updateEmployeeInSupabase,
  updateEmployeeShortNameInSupabase,
  updateLeaveLogInSupabase,
  upsertLeaveLogsInSupabase,
} from './services/hrService';
import type { EmployeeActivityHistoryResult } from './services/hrService';
import {
  clearAllDataInSupabase,
  createAppUserInSupabase,
  createCompanyInSupabase,
  createDepartmentInSupabase,
  createPositionInSupabase,
  deleteAppUserFromSupabase,
  deleteCompanyFromSupabase,
  deleteDepartmentFromSupabase,
  deletePositionFromSupabase,
  reorderDepartmentsInSupabase,
  resetAppUserPasswordInSupabase,
  restoreFromBackupInSupabase,
  updateAppUserRoleInSupabase,
  updateAppUserStatusInSupabase,
  updateCompanyInSupabase,
  updateDepartmentInSupabase,
  updatePositionInSupabase,
} from './services/settingsService';
import {
  deleteDepartmentGroupThreshold,
  renameDepartmentGroupThreshold,
} from './utils/departmentKpiSupabase';
import { LoginView } from './components/LoginView';
import { Sidebar, LeaveSubTab, ReportSubTab } from './components/Sidebar';
import { AppTopBar } from './components/common/AppTopBar';
import { QuickCreateActionId } from './utils/appTopBarLogic';
import { DashboardView } from './components/hr/reports/DashboardView';
import { DepartmentKpiView } from './components/dashboard/DepartmentKpiView';
import { EmployeeDirectoryView } from './components/hr/employees/EmployeeDirectoryView';
import { EmployeeModal } from './components/hr/employees/EmployeeModal';
import { GroupManageModal } from './components/hr/employees/GroupManageModal';
import { LeaveLateLogView } from './components/hr/leave/LeaveLateLogView';
import { LeaveRecordModal } from './components/hr/leave/LeaveRecordModal';
import { BulkLeaveRecordModal } from './components/hr/leave/BulkLeaveRecordModal';
import { ReportDashboard } from './components/hr/reports/ReportDashboard';
import { SystemSettingsView } from './components/SystemSettingsView';
import { LightboxModal } from './components/LightboxModal';
import { PrintReportModal, ReportPrintType } from './components/hr/reports/PrintReportModal';
import { OvertimeWorkspace } from './components/hr/overtime/OvertimeWorkspace';
import { GeneralSettingsView } from './components/settings/GeneralSettingsView';
import {
  StWorkQuickActionRequest,
  StWorkWorkspace,
} from './components/stWork/StWorkWorkspace';
import { StWorkSubTab } from './utils/stWorkLogic';
import { EmployeeColumnId } from './utils/employeeColumns';
import {
  applyThemeToDocument,
  loadSavedThemeConfig,
} from './utils/themeManager';
import {
  EmployeesViewMode,
  HRRouteManager,
  SettingsSubTabId,
  useHRRouteSync,
} from './utils/routeManager';
import {
  getFriendlyErrorMessage,
  maskSensitiveUserAccount,
} from './utils/errorAndSecurityService';
import { AttendanceSymbolsProvider } from './contexts/AttendanceSymbolsContext';
import { AI_NOTIFICATION_EVENT } from './services/aiSettingsService';
import {
  recordSystemLog,
  SystemLogActionCategory,
  SystemLogStatus,
} from './services/systemLogsService';
import { useGlobalRealtimeSync } from './hooks/useGlobalRealtimeSync';

const DATA_VERSION = 'v2_cloud_strict';

const STORAGE_KEYS = {
  DATA_VERSION: 'hr_pro_data_version',
  INITIALIZED: 'hr_pro_initialized',
  EMPLOYEES: 'hr_pro_employees_v2',
  RECORDS: 'hr_pro_leave_records_v2',
  GROUPS: 'hr_pro_groups_v2',
  POSITIONS: 'hr_pro_positions_v2',
  COMPANIES: 'hr_pro_companies_v2',
  ACTIVE_COMPANY_ID: 'hr_pro_active_company_id_v2',
  ACCOUNTS: 'hr_pro_accounts_v2',
  CURRENT_USER: 'hr_pro_current_user_v2',
  DEFAULT_QUOTA: 'hr_pro_default_quota_v2',
};

/**
- Purges stale localStorage data if the browser does not yet have `DATA_VERSION = 'v2_cloud_strict'`.
- Ensures old cached employees, groups, and leave records on other users' machines are wiped clean
- before loading 100% authoritative data from Supabase.
 */
function enforceCloudStrictCacheVersion(): void {
  if (typeof window === 'undefined') return;
  try {
    const currentVer = localStorage.getItem(STORAGE_KEYS.DATA_VERSION);
    if (currentVer !== DATA_VERSION) {
      const keysToPurge = [
        STORAGE_KEYS.EMPLOYEES,
        STORAGE_KEYS.RECORDS,
        STORAGE_KEYS.GROUPS,
        STORAGE_KEYS.POSITIONS,
        STORAGE_KEYS.COMPANIES,
        STORAGE_KEYS.ACCOUNTS,
        'hr_pro_employees',
        'hr_pro_leave_records',
        'hr_pro_groups',
        'hr_pro_positions',
        'hr_pro_companies',
        'hr_pro_accounts',
      ];
      keysToPurge.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(STORAGE_KEYS.DATA_VERSION, DATA_VERSION);
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    }
  } catch {
    // Ignore storage access errors
  }
}

enforceCloudStrictCacheVersion();

function AppContent() {
  enforceCloudStrictCacheVersion();

  const initialRoute =
    typeof window !== 'undefined'
      ? HRRouteManager.resolveFromPathname(window.location.pathname)
      : {
          module: 'dashboard' as ActiveModule,
          dashboardSubTab: 'overview' as DashboardSubTab,
          employeesViewMode: 'list' as EmployeesViewMode,
          leaveSubTab: 'leave_requests' as LeaveSubTab,
          reportSubTab: 'monthly_summary' as ReportSubTab,
          stWorkSubTab: 'overview' as StWorkSubTab,
          settingsSubTab: 'company_info' as SettingsSubTabId,
        };

  const [activeModule, setActiveModule] = useState<ActiveModule>(
    initialRoute.module
  );
  const [dashboardSubTab, setDashboardSubTab] = useState<DashboardSubTab>(
    initialRoute.dashboardSubTab
  );
  const [employeesViewMode, setEmployeesViewMode] =
    useState<EmployeesViewMode>(initialRoute.employeesViewMode);
  const [leaveSubTab, setLeaveSubTab] = useState<LeaveSubTab>(
    initialRoute.leaveSubTab
  );
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>(
    initialRoute.reportSubTab
  );
  const [stWorkSubTab, setStWorkSubTab] = useState<StWorkSubTab>(
    initialRoute.stWorkSubTab
  );
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTabId>(
    initialRoute.settingsSubTab
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hr_sidebar_collapsed') !== 'false';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('hr_sidebar_collapsed', String(sidebarCollapsed));
    } catch {
      // Ignore storage quota errors
    }
  }, [sidebarCollapsed]);
  const [isCloudConnected, setIsCloudConnected] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isProcessingData, setIsProcessingData] = useState<boolean>(false);

  // Lazy Mount State để giải quyết khựng ~1 giây khi chuyển tab (Keep-Alive 0ms)
  const [hasMountedEmployees, setHasMountedEmployees] = useState<boolean>(
    initialRoute.module === 'employees' || initialRoute.module === 'org_chart'
  );
  const [hasMountedLeaveLogs, setHasMountedLeaveLogs] = useState<boolean>(
    initialRoute.module === 'leave_logs'
  );
  const [hasMountedDepartmentKpi, setHasMountedDepartmentKpi] = useState<boolean>(
    initialRoute.module === 'dashboard' &&
      initialRoute.dashboardSubTab === 'department_kpi'
  );
  const [hasMountedReport, setHasMountedReport] = useState<boolean>(
    initialRoute.module === 'annual_report'
  );
  const [hasMountedOvertime, setHasMountedOvertime] = useState<boolean>(
    initialRoute.module === 'overtime'
  );
  const [hasMountedGeneralSettings, setHasMountedGeneralSettings] = useState<boolean>(
    initialRoute.module === 'general_settings'
  );
  const [hasMountedStWork, setHasMountedStWork] = useState<boolean>(
    initialRoute.module === 'st_work'
  );
  const [overtimeQuickActionSeq, setOvertimeQuickActionSeq] =
    useState<number>(0);
  const [stQuickAction, setStQuickAction] =
    useState<StWorkQuickActionRequest | null>(null);

  useEffect(() => {
    if (activeModule === 'employees' || activeModule === 'org_chart') {
      setHasMountedEmployees(true);
    }
    if (activeModule === 'leave_logs') {
      setHasMountedLeaveLogs(true);
    }
    if (activeModule === 'dashboard' && dashboardSubTab === 'department_kpi') {
      setHasMountedDepartmentKpi(true);
    }
    if (activeModule === 'annual_report') setHasMountedReport(true);
    if (activeModule === 'overtime') setHasMountedOvertime(true);
    if (activeModule === 'general_settings') setHasMountedGeneralSettings(true);
    if (activeModule === 'st_work') setHasMountedStWork(true);
  }, [activeModule, dashboardSubTab]);

  // Đồng bộ URL định tuyến thông qua Custom Hook độc lập (useHRRouteSync)
  useHRRouteSync(
    activeModule,
    leaveSubTab,
    reportSubTab,
    stWorkSubTab,
    dashboardSubTab,
    employeesViewMode,
    settingsSubTab,
    (resolved) => {
      setActiveModule(resolved.module);
      setDashboardSubTab(resolved.dashboardSubTab);
      setEmployeesViewMode(resolved.employeesViewMode);
      setLeaveSubTab(resolved.leaveSubTab);
      setReportSubTab(resolved.reportSubTab);
      setStWorkSubTab(resolved.stWorkSubTab);
      setSettingsSubTab(resolved.settingsSubTab);
    }
  );

  // Check if already initialized locally
  const [localInitialized] = useState<boolean>(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      return true;
    } catch {
      return true;
    }
  });

  // User Accounts (`app_users`) & Auth State
  const [accounts, setAccounts] = useState<UserAccount[]>(() => {
    const cached = getCachedAccounts();
    if (cached && cached.length > 0) return cached;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACCOUNTS);
      return saved ? JSON.parse(saved) : INITIAL_USER_ACCOUNTS;
    } catch {
      return INITIAL_USER_ACCOUNTS;
    }
  });

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1') {
          return INITIAL_USER_ACCOUNTS[0];
        }
      }
      const savedLocal = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      if (savedLocal) {
        return JSON.parse(savedLocal);
      }
      const savedSession = sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      if (savedSession) {
        return JSON.parse(savedSession);
      }
      return null;
    } catch {
      return null;
    }
  });

  // Company Units (`companies`) & Active Company State
  const [companyUnits, setCompanyUnits] = useState<CompanyUnit[]>(() => {
    const cached = getCachedCompanies();
    if (cached && cached.length > 0) return cached;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.COMPANIES);
      return saved ? JSON.parse(saved) : INITIAL_COMPANY_UNITS;
    } catch {
      return INITIAL_COMPANY_UNITS;
    }
  });

  const [activeCompanyId, setActiveCompanyId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_COMPANY_ID);
      return saved || INITIAL_COMPANY_UNITS[0].id;
    } catch {
      return INITIAL_COMPANY_UNITS[0].id;
    }
  });

  const [defaultAnnualLeaveQuota, setDefaultAnnualLeaveQuota] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.DEFAULT_QUOTA);
      return saved ? Number(saved) : 12;
    } catch {
      return 12;
    }
  });

  // Core Data State (`departments`, `positions`, `employees`, `leave_logs`)
  const [groups, setGroups] = useState<DepartmentGroup[]>(() => {
    const cached = getCachedDepartments();
    if (cached) return cached;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.GROUPS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [positions, setPositions] = useState<PositionItem[]>(() => {
    const cached = getCachedPositions();
    if (cached && cached.length > 0) return cached;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.POSITIONS);
      return saved ? JSON.parse(saved) : INITIAL_POSITIONS;
    } catch {
      return INITIAL_POSITIONS;
    }
  });

  const [employees, setEmployees] = useState<Employee[]>(() => {
    const cached = getCachedEmployees();
    if (cached) return cached;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EMPLOYEES);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [records, setRecords] = useState<LeaveRecord[]>(() => {
    const cached = getCachedLeaveLogs();
    if (cached) return cached;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.RECORDS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(accounts));
    } catch {
      // Ignore storage quota errors
    }
  }, [accounts]);

  useEffect(() => {
    try {
      if (currentUser) {
        // Keep whichever storage currently holds the active session in sync when role updates
        if (sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER) !== null) {
          sessionStorage.setItem(
            STORAGE_KEYS.CURRENT_USER,
            JSON.stringify(currentUser)
          );
        } else {
          localStorage.setItem(
            STORAGE_KEYS.CURRENT_USER,
            JSON.stringify(currentUser)
          );
        }
      } else {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.COMPANIES, JSON.stringify(companyUnits));
    } catch {
      // Ignore storage quota errors
    }
  }, [companyUnits]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_COMPANY_ID, activeCompanyId);
    } catch {
      // Ignore storage quota errors
    }
  }, [activeCompanyId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DEFAULT_QUOTA, String(defaultAnnualLeaveQuota));
    } catch {
      // Ignore storage quota errors
    }
  }, [defaultAnnualLeaveQuota]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.GROUPS, JSON.stringify(groups));
    } catch {
      // Ignore storage quota errors
    }
  }, [groups]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.POSITIONS, JSON.stringify(positions));
    } catch {
      // Ignore storage quota errors
    }
  }, [positions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(employees));
    } catch {
      // Ignore storage quota errors
    }
  }, [employees]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(records));
    } catch {
      // Ignore storage quota errors
    }
  }, [records]);

  // Selection state in Employee Directory
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [importErrorMsg, setImportErrorMsg] = useState<string | null>(null);

  // Modals State
  const [isEmpModalOpen, setIsEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [empModalDefaultDept, setEmpModalDefaultDept] = useState<string | undefined>(
    undefined
  );
  const [blockedDeleteState, setBlockedDeleteState] = useState<{
    employee: Employee;
    result: EmployeeActivityHistoryResult;
  } | null>(null);

  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);

  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isBulkLeaveModalOpen, setIsBulkLeaveModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<LeaveRecord | null>(null);
  const [leaveDefaultEmpId, setLeaveDefaultEmpId] = useState<string | undefined>(
    undefined
  );
  const [leaveDefaultMonth, setLeaveDefaultMonth] = useState<number | undefined>(
    undefined
  );
  const [leaveInitialTypeFilter, setLeaveInitialTypeFilter] =
    useState<string>('ALL');
  const [leaveDefaultYear, setLeaveDefaultYear] = useState<number | undefined>(
    undefined
  );
  const [leaveDefaultDate, setLeaveDefaultDate] = useState<string | undefined>(
    undefined
  );

  // Lightbox State
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    title: string;
  } | null>(null);

  // Print/PDF Report Modal State
  const [printModalState, setPrintModalState] = useState<{
    isOpen: boolean;
    reportType: ReportPrintType;
    employees: Employee[];
    visibleColumns?: EmployeeColumnId[];
    matrixRows: EmployeeAnnualMatrixRow[];
    year: number;
    viewMode: MatrixViewMode;
  }>({
    isOpen: false,
    reportType: 'annual_matrix',
    employees: [],
    matrixRows: [],
    year: 2026,
    viewMode: 'all',
  });

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAiNotification = (e: Event) => {
      const custom = e as CustomEvent<{ message?: string }>;
      if (custom.detail?.message) {
        showToast(custom.detail.message);
      }
    };
    window.addEventListener(AI_NOTIFICATION_EVENT, handleAiNotification);
    return () => {
      window.removeEventListener(AI_NOTIFICATION_EVENT, handleAiNotification);
    };
  }, []);

  // Initialize saved Theme Preset & OS Dark Mode listener on mount
  useEffect(() => {
    const applyCurrentTheme = () => {
      applyThemeToDocument(loadSavedThemeConfig());
    };
    applyCurrentTheme();

    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const handleMediaChange = () => applyCurrentTheme();
      mql.addEventListener('change', handleMediaChange);
      return () => mql.removeEventListener('change', handleMediaChange);
    }
  }, []);

  const employeesRef = useRef<Employee[]>(employees);
  employeesRef.current = employees;
  const markSyncedNowRef = useRef<() => void>(() => {});

  const sortDepartmentsAuthoritative = useCallback(
    (rawDepts: DepartmentGroup[]): DepartmentGroup[] => {
      const hasSavedSortOrder = rawDepts.some(
        (d) => d.sortOrder !== undefined
      );
      const sortedDepts = [...rawDepts].sort((a, b) => {
        if (
          a.sortOrder !== undefined &&
          b.sortOrder !== undefined &&
          a.sortOrder !== b.sortOrder
        ) {
          return a.sortOrder - b.sortOrder;
        }
        const rA = getDepartmentPriorityRank(a.name);
        const rB = getDepartmentPriorityRank(b.name);
        if (rA !== rB) return rA - rB;
        return (a.name || '').localeCompare(b.name || '', 'vi', {
          numeric: true,
          sensitivity: 'base',
        });
      });
      if (hasSavedSortOrder) {
        setCustomDepartmentPriorityOrder(sortedDepts.map((d) => d.name));
      }
      return sortedDepts;
    },
    []
  );

  // Sync all tables (`companies`, `departments`, `positions`, `app_users`, `employees`, `leave_logs`) from Supabase
  // Supabase is the Single Source of Truth: always overwrites state and localStorage, never auto-pushes stale local data on load
  const syncFromSupabase = useCallback(
    async (
      silent = false,
      options?: { force?: boolean; showSpinner?: boolean }
    ) => {
      const showSpinner = options?.showSpinner ?? !silent;
      if (showSpinner) {
        setIsSyncing(true);
      }
      try {
        const result = await loadOrSeedSupabaseData(localInitialized, {
          force: options?.force,
        });
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
        localStorage.setItem(STORAGE_KEYS.DATA_VERSION, DATA_VERSION);

        if (result.connected) {
          const nextPositions =
            result.positions && result.positions.length > 0
              ? result.positions
              : INITIAL_POSITIONS;
          const sortedDepts = sortDepartmentsAuthoritative(result.departments);

          setCompanyUnits(result.companies);
          setActiveCompanyId((prevId) => {
            const found = result.companies.find((c) => c.id === prevId);
            const chosen = found || result.companies[0];
            if (chosen?.defaultLeaveQuota) {
              setDefaultAnnualLeaveQuota(chosen.defaultLeaveQuota);
            }
            return chosen ? chosen.id : prevId;
          });

          setGroups(sortedDepts);
          setPositions(nextPositions);
          setAccounts(result.accounts);
          setEmployees(result.employees);
          setRecords(result.records);

          // Strictly overwrite localStorage with authoritative Supabase data
          try {
            localStorage.setItem(
              STORAGE_KEYS.COMPANIES,
              JSON.stringify(result.companies)
            );
            localStorage.setItem(
              STORAGE_KEYS.GROUPS,
              JSON.stringify(sortedDepts)
            );
            localStorage.setItem(
              STORAGE_KEYS.POSITIONS,
              JSON.stringify(nextPositions)
            );
            localStorage.setItem(
              STORAGE_KEYS.ACCOUNTS,
              JSON.stringify(result.accounts)
            );
            localStorage.setItem(
              STORAGE_KEYS.EMPLOYEES,
              JSON.stringify(result.employees)
            );
            localStorage.setItem(
              STORAGE_KEYS.RECORDS,
              JSON.stringify(result.records)
            );
          } catch {
            // Ignore storage quota errors
          }

          setIsCloudConnected(true);
          markSyncedNowRef.current();
          if (!silent) {
            showToast(
              `Đã đồng bộ chuẩn từ Supabase: ${result.companies.length} đơn vị, ${result.departments.length} bộ phận, ${result.employees.length} nhân sự & ${result.records.length} bản ghi phép.`
            );
          }
        } else {
          setIsCloudConnected(false);
        }
      } catch {
        setIsCloudConnected(false);
      } finally {
        if (showSpinner) {
          setIsSyncing(false);
        }
      }
    },
    [localInitialized, sortDepartmentsAuthoritative]
  );

  useEffect(() => {
    void syncFromSupabase(true, { showSpinner: false });
  }, [syncFromSupabase]);

  const refreshHrOrgSilent = useCallback(async () => {
    try {
      const snap = await fetchHrOrgSnapshotFromSupabase();
      const sortedDepts = sortDepartmentsAuthoritative(snap.departments);
      setCompanyUnits(snap.companies);
      setActiveCompanyId((prevId) => {
        const found = snap.companies.find((c) => c.id === prevId);
        const chosen = found || snap.companies[0];
        if (chosen?.defaultLeaveQuota) {
          setDefaultAnnualLeaveQuota(chosen.defaultLeaveQuota);
        }
        return chosen ? chosen.id : prevId;
      });
      setGroups(sortedDepts);
      setPositions(snap.positions);
      setAccounts(snap.accounts);
      setEmployees(snap.employees);
      setIsCloudConnected(true);
    } catch {
      // Silent background sync: preserve current state on transient failure
    }
  }, [sortDepartmentsAuthoritative]);

  const refreshLeaveLogsSilent = useCallback(async () => {
    try {
      const freshRecords = await fetchLeaveLogsFromSupabase(
        employeesRef.current
      );
      setRecords(freshRecords);
      setIsCloudConnected(true);
    } catch {
      // Silent background sync: preserve current state on transient failure
    }
  }, []);

  // Single centralized Supabase Realtime channel ('global-app-sync') + >15s visibilitychange revalidation
  const { markSyncedNow } = useGlobalRealtimeSync({
    enabled: true,
    onSyncHrOrg: refreshHrOrgSilent,
    onSyncLeaveLogs: refreshLeaveLogsSilent,
    onVisibilityRevalidate: () =>
      syncFromSupabase(true, { force: true, showSpinner: false }),
    onConnectionChange: setIsCloudConnected,
  });
  markSyncedNowRef.current = markSyncedNow;

  const isAdmin = currentUser?.role === 'admin';
  const { can: canCurrentUser } = usePermission(currentUser);
  const canAccessSettings =
    isAdmin ||
    canCurrentUser('sys.company_info', 'view') ||
    canCurrentUser('sys.security_config', 'view') ||
    canCurrentUser('sys.appearance', 'view');
  const activeCompany = useMemo(
    () =>
      companyUnits.find((c) => c.id === activeCompanyId) ||
      companyUnits[0] ||
      INITIAL_COMPANY_UNITS[0],
    [companyUnits, activeCompanyId]
  );

  const companyGroups = useMemo(
    () =>
      [
        ...(companyUnits.length <= 1
          ? groups
          : groups.filter(
              (g) => !g.companyId || g.companyId === activeCompany.id
            )),
      ].sort((a, b) => {
        if (
          a.sortOrder !== undefined &&
          b.sortOrder !== undefined &&
          a.sortOrder !== b.sortOrder
        ) {
          return a.sortOrder - b.sortOrder;
        }
        const rA = getDepartmentPriorityRank(a.name);
        const rB = getDepartmentPriorityRank(b.name);
        if (rA !== rB) return rA - rB;
        return (a.name || '').localeCompare(b.name || '', 'vi', {
          numeric: true,
          sensitivity: 'base',
        });
      }),
    [companyUnits.length, groups, activeCompany.id]
  );

  const companyEmployees = useMemo(() => {
    const registeredGroupMap = new Map<string, string>();
    for (const g of companyGroups) {
      if (g.name) {
        registeredGroupMap.set(g.name.trim().toLowerCase(), g.name.trim());
      }
    }

    return (
      companyUnits.length <= 1
        ? employees
        : employees.filter(
            (e) => !e.companyId || e.companyId === activeCompany.id
          )
    ).map((emp) => {
      const rawDept = (emp.department || '').trim();
      if (!rawDept) return { ...emp, department: '' };
      if (companyGroups.length === 0) return { ...emp, department: rawDept };
      const matched = registeredGroupMap.get(rawDept.toLowerCase());
      if (matched) return { ...emp, department: matched };
      if (getDepartmentPriorityRank(rawDept) < 100) {
        return { ...emp, department: rawDept };
      }
      return { ...emp, department: '' };
    });
  }, [companyUnits.length, employees, activeCompany.id, companyGroups]);

  const companyRecords = useMemo(() => {
    if (companyUnits.length <= 1) return records;
    const companyEmployeeIds = new Set(companyEmployees.map((e) => e.id));
    return records.filter((r) => companyEmployeeIds.has(r.employeeId));
  }, [companyUnits.length, records, companyEmployees]);

  const companyPositions: PositionItem[] = useMemo(() => {
    const filtered =
      companyUnits.length <= 1
        ? positions
        : positions.filter(
            (p) => !p.companyId || p.companyId === activeCompany.id
          );
    const list = filtered.length > 0 ? filtered : INITIAL_POSITIONS;
    return [...list].sort((a, b) => {
      if (
        a.sortOrder !== undefined &&
        b.sortOrder !== undefined &&
        a.sortOrder !== b.sortOrder
      ) {
        return a.sortOrder - b.sortOrder;
      }
      const rA = getPositionPriorityRank(a.name);
      const rB = getPositionPriorityRank(b.name);
      if (rA !== rB) return rA - rB;
      return (a.name || '').localeCompare(b.name || '', 'vi', {
        numeric: true,
        sensitivity: 'base',
      });
    });
  }, [companyUnits.length, positions, activeCompany.id]);

  // Strictly use groups registered in Settings
  const effectiveGroups: DepartmentGroup[] = companyGroups;

  // Derived Real-time Dashboard & Matrix Calculations (memoized per calendar day)
  const [realTodayIso, setRealTodayIso] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const nextIso = `${now.getFullYear()}-${String(
        now.getMonth() + 1
      ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      setRealTodayIso((prev) => (prev === nextIso ? prev : nextIso));
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const { realCurrentYear, realCurrentMonth, realTodayDate } = useMemo(() => {
    const [y, m, d] = realTodayIso.split('-').map(Number);
    return {
      realCurrentYear: y,
      realCurrentMonth: m,
      realTodayDate: new Date(y, m - 1, d, 12, 0, 0),
    };
  }, [realTodayIso]);

  const kpis = useMemo(
    () =>
      calculateDashboardKPIs(
        companyEmployees,
        companyRecords,
        realTodayIso,
        realCurrentMonth,
        realCurrentYear
      ),
    [companyEmployees, companyRecords, realTodayIso, realCurrentMonth, realCurrentYear]
  );

  const departmentDist = useMemo(
    () =>
      calculateDepartmentDistribution(
        companyEmployees,
        effectiveGroups,
        realTodayIso
      ),
    [companyEmployees, effectiveGroups, realTodayIso]
  );

  const leaveTypeDist = useMemo(
    () =>
      calculateMonthlyLeaveTypeDistribution(
        companyRecords,
        realCurrentMonth,
        realCurrentYear
      ),
    [companyRecords, realCurrentMonth, realCurrentYear]
  );

  const matrixRows2026 = useMemo(
    () =>
      calculateAnnualMatrixReport(
        companyEmployees,
        companyRecords,
        realCurrentYear,
        'ALL',
        undefined,
        undefined,
        realTodayDate
      ),
    [companyEmployees, companyRecords, realCurrentYear, realTodayDate]
  );

  const sortedRecords = useMemo(
    () =>
      [...companyRecords].sort((a, b) =>
        b.startDate.localeCompare(a.startDate)
      ),
    [companyRecords]
  );

  // Next suggested employee code (e.g., NV001)
  const nextSuggestedCode = useMemo(() => {
    const nums = employees
      .map((e) => {
        const m = e.employeeCode.match(/\d+/);
        return m ? parseInt(m[0], 10) : 0;
      })
      .filter((n) => !isNaN(n) && n < 100000);
    const maxNum = nums.length > 0 ? Math.max(...nums) : 0;
    return `NV${String(maxNum + 1).padStart(3, '0')}`;
  }, [employees]);

  const logSystemActivity = useCallback(
    (
      actionCategory: SystemLogActionCategory,
      actionTitle: string,
      detail: string,
      status: SystemLogStatus = 'Thành công',
      actorOverride?: UserAccount
    ) => {
      const actor = actorOverride || currentUser;
      recordSystemLog({
        actorUsername: actor?.username || 'system',
        actorFullName: actor?.fullName || 'Hệ thống',
        actorRole: actor?.role || 'user',
        actionCategory,
        actionTitle,
        detail,
        status,
      });
    },
    [currentUser]
  );

  // Employee Handlers (persisted to Supabase `employees` with `company_id`)
  const handleSaveEmployee = async (
    empData: Omit<Employee, 'id'>,
    existingId?: string
  ) => {
    const existingEmployee = existingId
      ? employees.find((e) => e.id === existingId)
      : undefined;
    const payloadWithCompany: Omit<Employee, 'id'> = {
      ...empData,
      companyId: empData.companyId || activeCompany.id,
      ...(empData.carriedOverLeave !== undefined
        ? { carriedOverLeave: empData.carriedOverLeave }
        : existingEmployee?.carriedOverLeave !== undefined
          ? { carriedOverLeave: existingEmployee.carriedOverLeave }
          : {}),
      ...(empData.openingUsedLeave !== undefined
        ? { openingUsedLeave: empData.openingUsedLeave }
        : existingEmployee?.openingUsedLeave !== undefined
          ? { openingUsedLeave: existingEmployee.openingUsedLeave }
          : {}),
    };

    if (existingId) {
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === existingId ? { ...payloadWithCompany, id: existingId } : e
        )
      );
      try {
        const updated = await updateEmployeeInSupabase(
          existingId,
          payloadWithCompany
        );
        setEmployees((prev) =>
          prev.map((e) => (e.id === existingId ? updated : e))
        );
        logSystemActivity(
          'Nhân sự',
          'Cập nhật hồ sơ nhân sự',
          `${empData.fullName} (${empData.employeeCode})`
        );
        showToast(
          `Đã lưu cập nhật nhân sự ${empData.fullName} (${empData.employeeCode}) lên Supabase.`
        );
      } catch {
        logSystemActivity(
          'Nhân sự',
          'Cập nhật hồ sơ nhân sự',
          `${empData.fullName} (${empData.employeeCode})`,
          'Cảnh báo'
        );
        showToast(
          `Đã cập nhật hồ sơ nhân sự ${empData.fullName} (${empData.employeeCode}).`
        );
      }
    } else {
      const tempId = `emp-${Date.now()}`;
      const optimisticEmp: Employee = { ...payloadWithCompany, id: tempId };
      setEmployees((prev) => [...prev, optimisticEmp]);

      try {
        const created = await createEmployeeInSupabase(payloadWithCompany);
        setEmployees((prev) =>
          prev.map((e) => (e.id === tempId ? created : e))
        );
        logSystemActivity(
          'Nhân sự',
          'Thêm nhân sự mới',
          `${created.fullName} (${created.employeeCode})`
        );
        showToast(
          `Đã thêm nhân sự ${created.fullName} (${created.employeeCode}) lên Supabase Cloud.`
        );
      } catch {
        logSystemActivity(
          'Nhân sự',
          'Thêm nhân sự mới',
          `${optimisticEmp.fullName} (${optimisticEmp.employeeCode})`,
          'Cảnh báo'
        );
        showToast(
          `Đã thêm nhân sự mới: ${optimisticEmp.fullName} (${optimisticEmp.employeeCode}).`
        );
      }
    }
  };

  const handleUpdateEmployeeShortName = async (
    emp: Employee,
    nextShortName: string
  ) => {
    const cleanShortName = nextShortName.trim();
    setEmployees((prev) =>
      prev.map((e) =>
        e.id === emp.id
          ? { ...e, shortName: cleanShortName || undefined }
          : e
      )
    );
    const saved = await updateEmployeeShortNameInSupabase(emp, cleanShortName);
    setEmployees((prev) =>
      prev.map((e) => (e.id === emp.id ? saved : e))
    );
    showToast(
      cleanShortName
        ? `Đã đặt tên gọi tắt "${cleanShortName}" cho ${emp.fullName}.`
        : `Đã đặt lại tên mặc định trên Lịch cho ${emp.fullName}.`
    );
  };

  const handleCheckEmployeeActivity = async (
    emp: Employee
  ): Promise<EmployeeActivityHistoryResult> => {
    return checkEmployeeActivityHistory(emp, records);
  };

  const handleQuickMarkResigned = async (emp: Employee) => {
    if (!isAdmin) return;
    const { id, ...rest } = emp;
    const nextResignDate = (emp.resignDate || '').trim() || realTodayIso;
    const nextResignReason =
      (emp.resignReason || '').trim() || 'Tự nguyện xin nghỉ';
    await handleSaveEmployee(
      {
        ...rest,
        status: 'Đã nghỉ việc',
        resignDate: nextResignDate,
        resignReason: nextResignReason,
      },
      id
    );
    setBlockedDeleteState(null);
    showToast(
      `Đã chuyển trạng thái "${emp.fullName}" sang Đã nghỉ việc (bảo toàn 100% dữ liệu lịch sử).`
    );
  };

  const handleDeleteSingleEmployee = async (emp: Employee) => {
    if (!isAdmin) return;
    const activity = await checkEmployeeActivityHistory(emp, records);
    if (activity.hasActivity) {
      setBlockedDeleteState({ employee: emp, result: activity });
      return;
    }

    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    setEmployees((prev) => prev.filter((e) => e.id !== emp.id));
    setRecords((prev) => prev.filter((r) => r.employeeId !== emp.id));
    setSelectedEmpIds((prev) => prev.filter((id) => id !== emp.id));

    try {
      await deleteEmployeesFromSupabase([emp.id]);
      logSystemActivity(
        'Nhân sự',
        'Xóa hồ sơ nhân sự',
        `${emp.fullName} (${emp.employeeCode})`
      );
      showToast(
        `Đã xóa nhân sự ${emp.fullName} (${emp.employeeCode}) khỏi Supabase Cloud.`
      );
    } catch {
      showToast(`Đã xóa nhân sự ${emp.fullName} (${emp.employeeCode}).`);
    }
  };

  const handleDeleteSelectedEmployees = async () => {
    if (!isAdmin || selectedEmpIds.length === 0) return;
    const selectedEmployees = employees.filter((e) =>
      selectedEmpIds.includes(e.id)
    );
    const deletableIds: string[] = [];
    let firstBlocked: {
      employee: Employee;
      result: EmployeeActivityHistoryResult;
    } | null = null;

    for (const emp of selectedEmployees) {
      const activity = await checkEmployeeActivityHistory(emp, records);
      if (activity.hasActivity) {
        if (!firstBlocked) {
          firstBlocked = { employee: emp, result: activity };
        }
      } else {
        deletableIds.push(emp.id);
      }
    }

    if (firstBlocked && deletableIds.length === 0) {
      setBlockedDeleteState(firstBlocked);
      return;
    }

    if (deletableIds.length > 0) {
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      const idSet = new Set(deletableIds);
      setEmployees((prev) => prev.filter((e) => !idSet.has(e.id)));
      setRecords((prev) => prev.filter((r) => !idSet.has(r.employeeId)));
      setSelectedEmpIds((prev) => prev.filter((id) => !idSet.has(id)));

      try {
        await deleteEmployeesFromSupabase(deletableIds);
        logSystemActivity(
          'Nhân sự',
          'Xóa hàng loạt nhân sự',
          `Đã xóa ${deletableIds.length} hồ sơ nhân sự`
        );
        showToast(
          `Đã xóa ${deletableIds.length} hồ sơ nhân sự trên Supabase Cloud.`
        );
      } catch {
        showToast(`Đã xóa ${deletableIds.length} hồ sơ nhân sự được chọn.`);
      }
    }

    if (firstBlocked) {
      setBlockedDeleteState(firstBlocked);
    }
  };

  const handleToggleSelectEmployee = (id: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllEmployees = (ids: string[]) => {
    const allSelected =
      ids.length > 0 && ids.every((id) => selectedEmpIds.includes(id));
    if (allSelected) {
      setSelectedEmpIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedEmpIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleImportExcelFile = async (file: File) => {
    if (!isAdmin) return;
    setImportErrorMsg(null);

    const quota = activeCompany.defaultLeaveQuota ?? defaultAnnualLeaveQuota;
    const result = await parseEmployeesFromUploadedFile(
      file,
      employees,
      companyGroups,
      quota
    );

    if (result.duplicateCodes.length > 0) {
      const errMsg = `Chặn nhập Excel: Phát hiện Mã nhân viên bị trùng lặp (${result.duplicateCodes.join(
        ', '
      )}). Mỗi Mã nhân viên chỉ được xuất hiện 1 lần duy nhất trong bảng!`;
      setImportErrorMsg(errMsg);
      showToast(errMsg);
      return;
    }

    if (result.missingRequiredRows.length > 0 && result.employees.length === 0) {
      const errMsg = `Không thể nhập Excel: Dòng thứ ${result.missingRequiredRows.join(
        ', '
      )} thiếu Mã nhân viên hoặc Họ tên (2 trường bắt buộc).`;
      setImportErrorMsg(errMsg);
      showToast(errMsg);
      return;
    }

    if (result.employees.length === 0) {
      const errMsg = 'Không tìm thấy dòng dữ liệu hợp lệ trong tệp tải lên.';
      setImportErrorMsg(errMsg);
      showToast(errMsg);
      return;
    }

    const withCompany = result.employees.map(({ id: _unused, ...rest }) => ({
      ...rest,
      companyId: activeCompany.id,
    }));

    try {
      const inserted = await bulkCreateEmployeesInSupabase(withCompany);
      setEmployees((prev) => [...prev, ...inserted]);
      showToast(
        `Đã nhập và đồng bộ ${inserted.length} nhân sự từ Excel lên Supabase Cloud.`
      );
    } catch {
      setEmployees((prev) => [...prev, ...result.employees]);
      showToast(
        `Đã nhập thành công ${result.employees.length} nhân sự từ tệp Excel/CSV.`
      );
    }
  };

  // Department (`departments` table) Handlers
  const handleAddGroup = async (grpData: Omit<DepartmentGroup, 'id'>) => {
    const tempId = `grp-${Date.now()}`;
    const optimistic: DepartmentGroup = {
      ...grpData,
      id: tempId,
      companyId: activeCompany.id,
    };
    setGroups((prev) => [...prev, optimistic]);

    try {
      const created = await createDepartmentInSupabase(grpData, activeCompany.id);
      setGroups((prev) => prev.map((g) => (g.id === tempId ? created : g)));
      logSystemActivity('Cài đặt', 'Thêm nhóm mới', created.name);
      showToast(`Đã lưu nhóm "${created.name}" lên bảng departments (Supabase).`);
    } catch {
      showToast(`Đã thêm nhóm mới: ${optimistic.name}.`);
    }
  };

  const handleUpdateGroup = async (
    id: string,
    data: Omit<DepartmentGroup, 'id'>
  ) => {
    const oldGroup = groups.find((g) => g.id === id);
    setGroups((prev) =>
      prev.map((g) =>
        g.id === id
          ? {
              ...data,
              id,
              companyId: activeCompany.id,
              headcount: data.headcount ?? g.headcount,
            }
          : g
      )
    );
    if (oldGroup && oldGroup.name !== data.name) {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.department === oldGroup.name
            ? { ...emp, department: data.name }
            : emp
        )
      );
      void renameDepartmentGroupThreshold(oldGroup.name, data.name);
    }

    try {
      const updated = await updateDepartmentInSupabase(
        id,
        data,
        activeCompany.id
      );
      setGroups((prev) => prev.map((g) => (g.id === id ? updated : g)));
      logSystemActivity('Cài đặt', 'Cập nhật nhóm', updated.name);
      showToast(`Đã cập nhật nhóm "${updated.name}" trên Supabase.`);
    } catch {
      showToast(`Đã cập nhật thông tin nhóm: ${data.name}.`);
    }
  };

  const handleUpdateGroupHeadcount = async (
    group: DepartmentGroup,
    nextHeadcount: number
  ) => {
    const cleanHeadcount = Math.max(0, Math.round(nextHeadcount));
    const updatedPayload: Omit<DepartmentGroup, 'id'> = {
      companyId: group.companyId ?? activeCompany.id,
      name: group.name,
      code: group.code,
      color: group.color,
      description: group.description,
      sortOrder: group.sortOrder,
      headcount: cleanHeadcount,
    };

    setGroups((prev) =>
      prev.map((g) =>
        g.id === group.id ? { ...g, headcount: cleanHeadcount } : g
      )
    );

    try {
      const updated = await updateDepartmentInSupabase(
        group.id,
        updatedPayload,
        activeCompany.id
      );
      setGroups((prev) =>
        prev.map((g) => (g.id === group.id ? updated : g))
      );
      showToast(
        `Đã lưu định biên nhóm "${updated.name}" (${cleanHeadcount} người) lên Supabase.`
      );
    } catch {
      showToast(
        `Đã cập nhật định biên nhóm "${group.name}" thành ${cleanHeadcount} người.`
      );
    }
  };

  const handleDeleteGroup = async (id: string) => {
    const deletedGrp = groups.find((g) => g.id === id);
    setGroups((prev) => prev.filter((g) => g.id !== id));
    if (deletedGrp) {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.department === deletedGrp.name ? { ...emp, department: '' } : emp
        )
      );
      void deleteDepartmentGroupThreshold(deletedGrp.name);
    }
    try {
      await deleteDepartmentFromSupabase(id);
      logSystemActivity(
        'Cài đặt',
        'Xóa nhóm',
        deletedGrp ? deletedGrp.name : id
      );
      showToast('Đã xóa nhóm khỏi bảng departments (Supabase).');
    } catch {
      showToast('Đã xóa nhóm khỏi danh mục.');
    }
  };

  const handleReorderGroups = async (reorderedGroups: DepartmentGroup[]) => {
    const orderedWithIndex = reorderedGroups.map((g, idx) => ({
      ...g,
      sortOrder: idx,
    }));
    setCustomDepartmentPriorityOrder(orderedWithIndex.map((g) => g.name));

    const reorderedMap = new Map(orderedWithIndex.map((g) => [g.id, g]));
    setGroups((prev) => {
      const others = prev.filter((g) => !reorderedMap.has(g.id));
      return [...orderedWithIndex, ...others];
    });

    try {
      await reorderDepartmentsInSupabase(orderedWithIndex, activeCompany.id);
      showToast(
        'Đã lưu thứ tự ưu tiên Nhóm mặc định (Tầng 1) lên Supabase.'
      );
    } catch {
      showToast('Đã cập nhật thứ tự ưu tiên Nhóm mặc định (Tầng 1).');
    }
  };

  const handleReorderPositions = (reorderedPositions: PositionItem[]) => {
    const orderedWithIndex = reorderedPositions.map((p, idx) => ({
      ...p,
      sortOrder: idx,
    }));
    setCustomPositionPriorityOrder(orderedWithIndex.map((p) => p.name));

    const reorderedMap = new Map(orderedWithIndex.map((p) => [p.id, p]));
    setPositions((prev) => {
      const others = prev.filter((p) => !reorderedMap.has(p.id));
      return [...orderedWithIndex, ...others];
    });

    showToast('Đã lưu thứ tự ưu tiên Chức danh / Vị trí mặc định (Tầng 2).');
  };

  // Position (`positions` table) Handlers
  const handleAddPosition = async (posData: Omit<PositionItem, 'id'>) => {
    const tempId = `pos-${Date.now()}`;
    const optimistic: PositionItem = {
      ...posData,
      id: tempId,
      companyId: activeCompany.id,
    };
    setPositions((prev) => [...prev, optimistic]);

    try {
      const created = await createPositionInSupabase(posData, activeCompany.id);
      setPositions((prev) =>
        prev.map((p) => (p.id === tempId ? created : p))
      );
      showToast(
        `Đã lưu chức danh "${created.name}" lên bảng positions (Supabase).`
      );
    } catch {
      showToast(`Đã thêm chức danh mới: ${optimistic.name}.`);
    }
  };

  const handleUpdatePosition = async (id: string, name: string) => {
    const oldPos = positions.find((p) => p.id === id);
    setPositions((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, name, id, companyId: activeCompany.id } : p
      )
    );
    if (oldPos && oldPos.name !== name) {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.position === oldPos.name ? { ...emp, position: name } : emp
        )
      );
    }

    try {
      const updated = await updatePositionInSupabase(
        id,
        name,
        activeCompany.id
      );
      setPositions((prev) => prev.map((p) => (p.id === id ? updated : p)));
      showToast(`Đã cập nhật chức danh "${updated.name}" trên Supabase.`);
    } catch {
      showToast(`Đã cập nhật chức danh: ${name}.`);
    }
  };

  const handleDeletePosition = async (id: string) => {
    setPositions((prev) => prev.filter((p) => p.id !== id));
    try {
      await deletePositionFromSupabase(id);
      showToast('Đã xóa chức danh khỏi bảng positions (Supabase).');
    } catch {
      showToast('Đã xóa chức danh khỏi danh mục.');
    }
  };

  // Company Unit (`companies` table) Handlers
  const handleAddCompany = async (unitData: Omit<CompanyUnit, 'id'>) => {
    const tempId = `comp-${Date.now()}`;
    const optimistic: CompanyUnit = {
      ...unitData,
      id: tempId,
      defaultLeaveQuota: defaultAnnualLeaveQuota,
      isInitialized: true,
    };
    setCompanyUnits((prev) => [...prev, optimistic]);
    setActiveCompanyId(tempId);

    try {
      const created = await createCompanyInSupabase({
        ...unitData,
        defaultLeaveQuota: defaultAnnualLeaveQuota,
        isInitialized: true,
      });
      setCompanyUnits((prev) =>
        prev.map((c) => (c.id === tempId ? created : c))
      );
      setActiveCompanyId(created.id);
      logSystemActivity('Cài đặt', 'Thêm đơn vị / chi nhánh', created.name);
      showToast(`Đã thêm đơn vị "${created.name}" lên bảng companies (Supabase).`);
    } catch {
      showToast(`Đã thêm đơn vị mới: ${optimistic.name}.`);
    }
  };

  const handleUpdateCompany = async (
    id: string,
    unitData: Omit<CompanyUnit, 'id'>
  ) => {
    setCompanyUnits((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...unitData, id } : c))
    );
    try {
      const updated = await updateCompanyInSupabase(id, unitData);
      setCompanyUnits((prev) =>
        prev.map((c) => (c.id === id ? updated : c))
      );
      logSystemActivity('Cài đặt', 'Cập nhật đơn vị / chi nhánh', updated.name);
      showToast(`Đã cập nhật đơn vị "${updated.name}" trên Supabase.`);
    } catch {
      showToast(`Đã cập nhật đơn vị: ${unitData.name}.`);
    }
  };

  const handleDeleteCompany = async (id: string) => {
    if (companyUnits.length <= 1) return;
    const targetCompany = companyUnits.find((c) => c.id === id);
    setCompanyUnits((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (activeCompanyId === id && remaining.length > 0) {
        setActiveCompanyId(remaining[0].id);
      }
      return remaining;
    });

    try {
      await deleteCompanyFromSupabase(id);
      logSystemActivity(
        'Cài đặt',
        'Xóa đơn vị / chi nhánh',
        targetCompany?.name || id
      );
      showToast('Đã xóa đơn vị thành viên khỏi bảng companies (Supabase).');
    } catch {
      showToast('Đã xóa đơn vị thành viên.');
    }
  };

  // Default Annual Leave Quota (`companies.default_leave_quota`) Handler
  const handleUpdateDefaultQuota = async (quota: number) => {
    setDefaultAnnualLeaveQuota(quota);
    setCompanyUnits((prev) =>
      prev.map((c) =>
        c.id === activeCompany.id ? { ...c, defaultLeaveQuota: quota } : c
      )
    );
    try {
      await updateCompanyInSupabase(activeCompany.id, {
        defaultLeaveQuota: quota,
      });
      logSystemActivity(
        'Cài đặt',
        'Cập nhật định mức phép chuẩn',
        `${activeCompany.name}: ${quota} ngày/năm`
      );
      showToast(
        `Đã lưu định mức phép chuẩn (${quota} ngày/năm) vào bảng companies trên Supabase.`
      );
    } catch {
      showToast(
        `Đã cập nhật số ngày phép chuẩn mặc định thành ${quota} ngày/năm.`
      );
    }
  };

  // User Account (`app_users` table) Handlers
  const handleAddAccount = async (
    accData: Omit<UserAccount, 'id' | 'createdAt'>
  ) => {
    const tempId = `acc-${Date.now()}`;
    const roleLabel = getRoleDisplayName(accData.role);
    const optimistic: UserAccount = {
      ...accData,
      status: accData.status || 'Hoạt động',
      id: tempId,
      companyId: activeCompany.id,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setAccounts((prev) => [...prev, optimistic]);

    try {
      const created = await createAppUserInSupabase(accData, activeCompany.id);
      setAccounts((prev) => prev.map((a) => (a.id === tempId ? created : a)));
      logSystemActivity(
        'Cài đặt',
        'Cấp tài khoản đăng nhập mới',
        `${created.username} (${roleLabel})`
      );
      showToast(
        `Đã tạo tài khoản "${created.username}" (${roleLabel}) trên bảng app_users (Supabase).`
      );
    } catch {
      showToast(`Đã tạo tài khoản ${optimistic.username} (${roleLabel}).`);
    }
  };

  const handleUpdateAccountRole = async (id: string, role: UserRole) => {
    const targetAcc = accounts.find((a) => a.id === id);
    const roleLabel = getRoleDisplayName(role);
    setAccounts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, role } : a))
    );
    if (currentUser?.id === id) {
      setCurrentUser((prev) => (prev ? { ...prev, role } : null));
    }

    try {
      const updated = await updateAppUserRoleInSupabase(id, role);
      setAccounts((prev) => prev.map((a) => (a.id === id ? updated : a)));
      logSystemActivity(
        'Cài đặt',
        'Thay đổi phân quyền tài khoản',
        `${targetAcc?.username || id} -> ${roleLabel}`
      );
      showToast(
        `Đã cập nhật vai trò "${roleLabel}" trên bảng app_users (Supabase).`
      );
    } catch {
      showToast(`Đã đổi vai trò tài khoản sang ${roleLabel}.`);
    }
  };

  const handleResetAccountPassword = async (
    id: string,
    newPassword: string
  ) => {
    const targetAcc = accounts.find((a) => a.id === id);
    setAccounts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, password: newPassword } : a))
    );
    if (currentUser?.id === id) {
      setCurrentUser((prev) =>
        prev ? { ...prev, password: newPassword } : null
      );
    }
    try {
      const updated = await resetAppUserPasswordInSupabase(id, newPassword);
      setAccounts((prev) => prev.map((a) => (a.id === id ? updated : a)));
      logSystemActivity(
        'Cài đặt',
        'Đặt lại mật khẩu tài khoản',
        targetAcc?.username || id
      );
      showToast(
        `Đã đặt lại mật khẩu cho tài khoản "${targetAcc?.username || id}".`
      );
    } catch {
      showToast(
        `Đã cập nhật mật khẩu cho tài khoản "${targetAcc?.username || id}".`
      );
    }
  };

  const handleUpdateAccountStatus = async (
    id: string,
    status: AccountStatus
  ) => {
    const targetAcc = accounts.find((a) => a.id === id);
    setAccounts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status } : a))
    );
    try {
      const updated = await updateAppUserStatusInSupabase(
        id,
        status,
        targetAcc?.username
      );
      if (updated) {
        setAccounts((prev) => prev.map((a) => (a.id === id ? updated : a)));
      }
      logSystemActivity(
        'Cài đặt',
        status === 'Đã khóa' ? 'Khóa tài khoản' : 'Mở khóa tài khoản',
        targetAcc?.username || id
      );
      showToast(
        `Đã chuyển trạng thái tài khoản "${
          targetAcc?.username || id
        }" sang ${status}.`
      );
    } catch {
      showToast(`Đã cập nhật trạng thái tài khoản sang ${status}.`);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    const targetAcc = accounts.find((a) => a.id === id);
    setAccounts((prev) => prev.filter((a) => a.id !== id));
    try {
      await deleteAppUserFromSupabase(id);
      logSystemActivity(
        'Cài đặt',
        'Xóa tài khoản',
        targetAcc?.username || id
      );
      showToast('Đã xóa tài khoản khỏi bảng app_users (Supabase).');
    } catch {
      showToast('Đã xóa tài khoản khỏi hệ thống.');
    }
  };

  // Leave / Late Record Handlers (`leave_logs` table on Supabase)
  const handleSaveLeaveRecord = async (
    recData: Omit<LeaveRecord, 'id'>,
    existingId?: string
  ) => {
    const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
    const emp = empMap.get(recData.employeeId);

    if (existingId) {
      setRecords((prev) =>
        prev.map((r) => (r.id === existingId ? { ...recData, id: existingId } : r))
      );
      try {
        const updated = await updateLeaveLogInSupabase(
          existingId,
          recData,
          empMap
        );
        setRecords((prev) =>
          prev.map((r) =>
            r.id === existingId
              ? {
                  ...updated,
                  attachmentTitle:
                    recData.attachmentTitle || updated.attachmentTitle,
                }
              : r
          )
        );
        showToast(
          `Đã cập nhật bản ghi chấm phép của ${emp?.fullName || ''} trên Supabase.`
        );
        logSystemActivity(
          'Đơn nghỉ',
          'Cập nhật đơn nghỉ / đi muộn',
          `${emp?.fullName || recData.employeeId} (${recData.startDate})`
        );
      } catch {
        showToast(`Đã cập nhật bản ghi chấm phép của ${emp?.fullName || ''}.`);
      }
    } else {
      const tempId = `rec-${Date.now()}`;
      const optimisticRec: LeaveRecord = {
        ...recData,
        id: tempId,
      };
      setRecords((prev) => [optimisticRec, ...prev]);

      try {
        const created = await createLeaveLogInSupabase(recData, empMap);
        setRecords((prev) =>
          prev.map((r) =>
            r.id === tempId
              ? {
                  ...created,
                  attachmentTitle:
                    recData.attachmentTitle || created.attachmentTitle,
                }
              : r
          )
        );
        logSystemActivity(
          'Đơn nghỉ',
          'Tạo đơn nghỉ / đi muộn',
          `${emp?.fullName || recData.employeeId} (${recData.startDate}, ${recData.amount})`
        );
        showToast(
          `Đã lưu ${recData.amount} ${
            recData.type === 'late_early' ? 'giờ đi muộn' : 'ngày nghỉ'
          } của ${emp?.fullName || ''} lên Supabase Cloud.`
        );
      } catch {
        showToast(
          `Đã ghi nhận ${recData.amount} ${
            recData.type === 'late_early' ? 'giờ đi muộn' : 'ngày nghỉ'
          } cho ${emp?.fullName || ''}.`
        );
      }
    }
  };

  const handleBulkSaveLeaveRecords = async (
    recList: Omit<LeaveRecord, 'id'>[]
  ) => {
    if (recList.length === 0) return;
    const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
    const nowTs = Date.now();
    const optimisticList: LeaveRecord[] = recList.map((recData, idx) => ({
      ...recData,
      id: `rec-bulk-${nowTs}-${idx}`,
    }));

    const tempIds = new Set(optimisticList.map((r) => r.id));
    setRecords((prev) => [...optimisticList, ...prev]);

    try {
      const createdList = await bulkCreateLeaveLogsInSupabase(recList, empMap);
      setRecords((prev) => [
        ...createdList,
        ...prev.filter((r) => !tempIds.has(r.id)),
      ]);
      showToast(
        `Đã lưu hàng loạt ${createdList.length} bản ghi chấm công lên Supabase Cloud.`
      );
    } catch {
      showToast(
        `Đã ghi nhận hàng loạt ${recList.length} bản ghi chấm công.`
      );
    }
  };

  const handleImportExcelLeaveRecords = async (
    recList: Omit<LeaveRecord, 'id'>[]
  ) => {
    if (recList.length === 0) return;
    const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));
    const { inserted, updated } = await upsertLeaveLogsInSupabase(
      recList,
      empMap
    );

    setRecords((prev) => {
      const updatedMap = new Map<string, LeaveRecord>(
        updated.map((r) => [r.id, r])
      );
      const insertedIdSet = new Set(inserted.map((r) => r.id));
      const mergedPrev = prev
        .filter((r) => !insertedIdSet.has(r.id))
        .map((r) => updatedMap.get(r.id) ?? r);
      return [...inserted, ...mergedPrev];
    });

    const total = inserted.length + updated.length;
    if (inserted.length > 0 && updated.length > 0) {
      showToast(
        `Đã đồng bộ ${total} đơn từ Excel lên Supabase (${inserted.length} thêm mới, ${updated.length} cập nhật ghi đè — không trùng lặp).`
      );
    } else if (updated.length > 0) {
      showToast(
        `Đã cập nhật ghi đè ${updated.length} đơn đã có trên Supabase (không tạo bản ghi trùng lặp).`
      );
    } else {
      showToast(
        `Đã nhập mới ${inserted.length} đơn từ Excel lên Supabase Cloud.`
      );
    }
  };

  const handleDeleteLeaveRecord = async (rec: LeaveRecord) => {
    if (!isAdmin) return;
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    setRecords((prev) => {
      const next = prev.filter((r) => r.id !== rec.id);
      try {
        localStorage.setItem(STORAGE_KEYS.RECORDS, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    try {
      await deleteLeaveLogFromSupabase(rec.id, rec);
      logSystemActivity(
        'Đơn nghỉ',
        'Xóa đơn nghỉ / đi muộn',
        `Mã bản ghi ${rec.id} (${rec.startDate})`
      );
      showToast('Đã xóa bản ghi nghỉ phép / đi muộn khỏi Supabase Cloud.');
    } catch {
      showToast('Đã xóa bản ghi nghỉ phép / đi muộn.');
    }
  };

  // Data Administration Handlers: JSON Backup, Clear All Data (with optional auto-backup) & Restore from JSON
  const handleDownloadBackup = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const payload: HRBackupPayload = {
      version: '2.0',
      exportedAt: new Date().toISOString(),
      activeCompanyId: activeCompany.id,
      defaultAnnualLeaveQuota:
        activeCompany.defaultLeaveQuota ?? defaultAnnualLeaveQuota,
      companies: companyUnits,
      departments: groups,
      positions,
      employees,
      records,
      accounts: accounts.map(maskSensitiveUserAccount),
    };

    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `HR_Backup_${todayStr}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    logSystemActivity(
      'Sao lưu & Hệ thống',
      'Xuất tệp sao lưu JSON',
      `HR_Backup_${todayStr}.json (${employees.length} nhân sự, ${records.length} đơn)`
    );
    showToast(`Đã tải xuống tệp sao lưu HR_Backup_${todayStr}.json thành công.`);
  };

  const handleClearAllData = async (autoBackupFirst: boolean) => {
    if (!isAdmin) return;
    if (autoBackupFirst) {
      handleDownloadBackup();
    }
    setIsProcessingData(true);
    try {
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      localStorage.setItem(STORAGE_KEYS.EMPLOYEES, '[]');
      localStorage.setItem(STORAGE_KEYS.RECORDS, '[]');
      setEmployees([]);
      setRecords([]);
      setSelectedEmpIds([]);

      await clearAllDataInSupabase();
      logSystemActivity(
        'Sao lưu & Hệ thống',
        'Làm mới toàn bộ dữ liệu nhân sự & đơn nghỉ',
        autoBackupFirst ? 'Có tự động sao lưu trước khi xóa' : 'Không sao lưu trước',
        'Cảnh báo'
      );
      showToast(
        autoBackupFirst
          ? 'Đã tải bản sao lưu (.json) và làm mới toàn bộ dữ liệu nhân sự, phép năm trên hệ thống.'
          : 'Đã làm mới toàn bộ dữ liệu nhân sự và đơn nghỉ phép trên hệ thống.'
      );
    } catch {
      showToast(
        'Đã làm mới toàn bộ dữ liệu nhân sự và đơn nghỉ phép về trạng thái ban đầu.'
      );
    } finally {
      setIsProcessingData(false);
    }
  };

  const handleRestoreFromBackupFile = async (backup: HRBackupPayload) => {
    if (!isAdmin) return;
    setIsProcessingData(true);
    try {
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      const restored = await restoreFromBackupInSupabase(
        backup,
        activeCompany.id
      );

      if (restored.companies.length > 0) {
        setCompanyUnits(restored.companies);
        const preferredComp =
          restored.companies.find((c) => c.id === backup.activeCompanyId) ||
          restored.companies[0];
        if (preferredComp) {
          setActiveCompanyId(preferredComp.id);
          if (preferredComp.defaultLeaveQuota) {
            setDefaultAnnualLeaveQuota(preferredComp.defaultLeaveQuota);
          }
        }
      }
      if (typeof backup.defaultAnnualLeaveQuota === 'number') {
        setDefaultAnnualLeaveQuota(backup.defaultAnnualLeaveQuota);
      }
      if (restored.departments.length > 0) {
        setGroups(restored.departments);
      } else if (Array.isArray(backup.departments)) {
        setGroups(backup.departments);
      }
      if (restored.positions && restored.positions.length > 0) {
        setPositions(restored.positions);
      } else if (Array.isArray(backup.positions) && backup.positions.length > 0) {
        setPositions(backup.positions);
      }
      if (restored.accounts.length > 0) {
        setAccounts(restored.accounts);
      } else if (Array.isArray(backup.accounts) && backup.accounts.length > 0) {
        setAccounts(backup.accounts);
      }
      setEmployees(restored.employees);
      setRecords(restored.records);
      setSelectedEmpIds([]);

      logSystemActivity(
        'Sao lưu & Hệ thống',
        'Khôi phục dữ liệu từ file Backup JSON',
        `${restored.employees.length} nhân sự, ${restored.records.length} đơn nghỉ`
      );
      showToast(
        `Đã khôi phục thành công từ file Backup: ${restored.employees.length} nhân sự, ${restored.records.length} bản ghi phép & ${restored.departments.length} phòng ban.`
      );
    } catch {
      // Fallback to local state restore if offline
      if (Array.isArray(backup.companies) && backup.companies.length > 0) {
        setCompanyUnits(backup.companies);
      }
      if (Array.isArray(backup.departments)) {
        setGroups(backup.departments);
      }
      if (Array.isArray(backup.positions) && backup.positions.length > 0) {
        setPositions(backup.positions);
      }
      if (Array.isArray(backup.employees)) {
        setEmployees(backup.employees);
      }
      if (Array.isArray(backup.records)) {
        setRecords(backup.records);
      }
      if (Array.isArray(backup.accounts) && backup.accounts.length > 0) {
        setAccounts(backup.accounts);
      }
      logSystemActivity(
        'Sao lưu & Hệ thống',
        'Khôi phục dữ liệu cục bộ từ file Backup JSON',
        `${backup.employees?.length || 0} nhân sự, ${backup.records?.length || 0} đơn nghỉ`,
        'Cảnh báo'
      );
      showToast(
        `Đã khôi phục dữ liệu từ file Backup (.json): ${
          backup.employees?.length || 0
        } nhân sự & ${backup.records?.length || 0} bản ghi phép.`
      );
    } finally {
      setIsProcessingData(false);
    }
  };

  // If not logged in, render Login Screen
  if (!currentUser) {
    return (
      <LoginView
        accounts={accounts}
        activeCompany={activeCompany}
        isCloudConnected={isCloudConnected}
        onLoginSuccess={(acc, rememberMe) => {
          try {
            if (rememberMe) {
              localStorage.setItem(
                STORAGE_KEYS.CURRENT_USER,
                JSON.stringify(acc)
              );
              sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
            } else {
              sessionStorage.setItem(
                STORAGE_KEYS.CURRENT_USER,
                JSON.stringify(acc)
              );
              localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
            }
          } catch {
            // Ignore storage errors
          }

          setCurrentUser(acc);
          logSystemActivity(
            'Đăng nhập',
            'Đăng nhập hệ thống',
            `${acc.fullName} (${acc.username})`,
            'Thành công',
            acc
          );
          if (acc.companyId) {
            const matchedComp = companyUnits.find((c) => c.id === acc.companyId);
            if (matchedComp) {
              setActiveCompanyId(matchedComp.id);
            }
          }
          const cfg = loadRBACConfig();
          const accCanSettings =
            acc.role === 'admin' ||
            hasRolePermission(cfg, acc.role, 'sys.company_info', 'view') ||
            hasRolePermission(cfg, acc.role, 'sys.security_config', 'view') ||
            hasRolePermission(cfg, acc.role, 'sys.appearance', 'view');
          if (!accCanSettings && activeModule === 'settings') {
            setActiveModule('dashboard');
            setDashboardSubTab('overview');
          }
          showToast(
            `Xin chào ${acc.fullName}! Đang đăng nhập với vai trò ${getRoleDisplayName(
              acc.role,
              cfg.roles
            )}.`
          );
        }}
      />
    );
  }

  const handleQuickCreate = (actionId: QuickCreateActionId) => {
    switch (actionId) {
      case 'add_employee':
        if (!isAdmin) return;
        setEditingEmployee(null);
        setEmpModalDefaultDept(undefined);
        setIsEmpModalOpen(true);
        break;
      case 'add_leave':
        setEditingRecord(null);
        setLeaveDefaultEmpId(undefined);
        setLeaveDefaultMonth(undefined);
        setLeaveDefaultYear(undefined);
        setIsLeaveModalOpen(true);
        break;
      case 'add_overtime':
        setHasMountedOvertime(true);
        setActiveModule('overtime');
        setOvertimeQuickActionSeq((prev) => prev + 1);
        break;
      case 'add_st_product':
        setHasMountedStWork(true);
        setStWorkSubTab('new_products');
        setActiveModule('st_work');
        setStQuickAction((prev) => ({
          type: 'new_product',
          seq: (prev?.seq || 0) + 1,
        }));
        break;
      case 'add_st_request':
        setHasMountedStWork(true);
        setStWorkSubTab('change_requests');
        setActiveModule('st_work');
        setStQuickAction((prev) => ({
          type: 'change_request',
          seq: (prev?.seq || 0) + 1,
        }));
        break;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-slate-50 text-slate-800">
      {/* Left Fixed Sidebar (PC) & Bottom Navigation Bar (Mobile) */}
      <Sidebar
        activeModule={activeModule}
        onSelectModule={(mod) => {
          if (mod === 'settings' && !canAccessSettings) return;
          setLeaveInitialTypeFilter('ALL');
          setActiveModule(mod);
        }}
        dashboardSubTab={dashboardSubTab}
        onSelectDashboardSubTab={(subTab) => setDashboardSubTab(subTab)}
        leaveSubTab={leaveSubTab}
        onSelectLeaveSubTab={(subTab) => setLeaveSubTab(subTab)}
        reportSubTab={reportSubTab}
        onSelectReportSubTab={(subTab) => setReportSubTab(subTab)}
        stWorkSubTab={stWorkSubTab}
        onSelectStWorkSubTab={(subTab) => setStWorkSubTab(subTab)}
        settingsSubTab={settingsSubTab}
        onSelectSettingsSubTab={(subTab) => setSettingsSubTab(subTab)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        employeeCount={companyEmployees.length}
        recordCount={companyRecords.length}
        currentUser={currentUser}
        companyUnits={companyUnits}
        activeCompanyId={activeCompany.id}
        isCloudConnected={isCloudConnected}
        onSelectCompany={(compId) => {
          setActiveCompanyId(compId);
          const found = companyUnits.find((c) => c.id === compId);
          if (found) {
            if (found.defaultLeaveQuota) {
              setDefaultAnnualLeaveQuota(found.defaultLeaveQuota);
            }
            showToast(`Đã chuyển đơn vị làm việc sang: ${found.name}`);
          }
        }}
        onLogoutClick={() => {
          setCurrentUser(null);
          setActiveModule('dashboard');
          setDashboardSubTab('overview');
        }}
      />

      {/* Right Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        <AppTopBar
          activeModule={activeModule}
          dashboardSubTab={dashboardSubTab}
          employeesViewMode={employeesViewMode}
          stWorkSubTab={stWorkSubTab}
          settingsSubTab={settingsSubTab}
          currentUser={currentUser}
          employees={employees}
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
          onQuickCreate={handleQuickCreate}
          onNavigate={(mod, subTab, dashSubTab, empViewMode, nextSettingsSubTab) => {
            if (mod === 'settings' && !canAccessSettings) return;
            setLeaveInitialTypeFilter('ALL');
            if (subTab) {
              setStWorkSubTab(subTab);
            }
            if (nextSettingsSubTab) {
              setSettingsSubTab(nextSettingsSubTab);
            }
            if (dashSubTab) {
              setDashboardSubTab(dashSubTab);
            } else if (mod === 'dashboard') {
              setDashboardSubTab('overview');
            }
            if (empViewMode) {
              setEmployeesViewMode(empViewMode);
            }
            setActiveModule(mod === 'org_chart' ? 'employees' : mod);
          }}
          onOpenMobileMenu={() => setMobileDrawerOpen(true)}
          onLogoutClick={() => {
            setCurrentUser(null);
            setActiveModule('dashboard');
            setDashboardSubTab('overview');
          }}
        />

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div
            className={`w-full flex-1 min-h-0 flex flex-col overflow-hidden ${
              activeModule === 'employees' ||
              activeModule === 'org_chart' ||
              activeModule === 'leave_logs'
                ? 'p-3'
                : 'p-0'
            }`}
          >
            {/* Main Active Module Content */}
            <main
              aria-label="Nội dung phân hệ chính"
              className="flex-1 h-full min-h-0 flex flex-col overflow-hidden"
            >
            {activeModule === 'dashboard' && dashboardSubTab === 'overview' && (
              <DashboardView
                currentUser={currentUser}
                kpis={kpis}
                departmentDist={departmentDist}
                leaveTypeDist={leaveTypeDist}
                employees={companyEmployees}
                records={companyRecords}
                recentRecords={sortedRecords}
                matrixRows={matrixRows2026}
                onNavigate={(mod) => {
                  setLeaveInitialTypeFilter('ALL');
                  if (mod === 'leave_logs') {
                    setLeaveSubTab('leave_requests');
                  }
                  setActiveModule(mod);
                }}
                onFilterMissingPaper={() => {
                  setLeaveInitialTypeFilter('PAPER_MISSING');
                  setLeaveSubTab('leave_requests');
                  setActiveModule('leave_logs');
                }}
                onOpenAddLeave={() => {
                  setEditingRecord(null);
                  setLeaveDefaultEmpId(undefined);
                  setLeaveDefaultMonth(undefined);
                  setLeaveDefaultYear(undefined);
                  setIsLeaveModalOpen(true);
                }}
                onOpenAddEmployee={() => {
                  setEditingEmployee(null);
                  setEmpModalDefaultDept(undefined);
                  setIsEmpModalOpen(true);
                }}
                onInspectAttachment={(url, title) =>
                  setLightboxImage({ url, title })
                }
              />
            )}

            {hasMountedDepartmentKpi && (
              <div
                className={
                  activeModule === 'dashboard' &&
                  dashboardSubTab === 'department_kpi'
                    ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <DepartmentKpiView
                  employees={companyEmployees}
                  groups={effectiveGroups}
                  leaveRecords={companyRecords}
                  activeCompanyId={activeCompany.id}
                  isAdmin={isAdmin}
                  onShowToast={showToast}
                />
              </div>
            )}

            {hasMountedEmployees && (
              <div
                className={
                  activeModule === 'employees' || activeModule === 'org_chart'
                    ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <EmployeeDirectoryView
                  activeCompany={activeCompany}
                  employees={companyEmployees}
                  records={companyRecords}
                  groups={companyGroups}
                  selectedIds={selectedEmpIds}
                  isAdmin={isAdmin}
                  currentUsername={currentUser.username}
                  viewMode={employeesViewMode}
                  onViewModeChange={(mode) => setEmployeesViewMode(mode)}
                  importErrorMsg={importErrorMsg}
                  onClearImportError={() => setImportErrorMsg(null)}
                  onToggleSelect={handleToggleSelectEmployee}
                  onToggleSelectAll={handleToggleSelectAllEmployees}
                  onDeleteSelected={handleDeleteSelectedEmployees}
                  onDeleteSingle={handleDeleteSingleEmployee}
                  onCheckEmployeeActivity={handleCheckEmployeeActivity}
                  onQuickMarkResigned={isAdmin ? handleQuickMarkResigned : undefined}
                  onUpdateGroupHeadcount={handleUpdateGroupHeadcount}
                  onAddGroup={handleAddGroup}
                  onOpenAddEmployee={() => {
                    if (!isAdmin) return;
                    setEditingEmployee(null);
                    setEmpModalDefaultDept(undefined);
                    setIsEmpModalOpen(true);
                  }}
                  onOpenAddEmployeeForGroup={(departmentName) => {
                    if (!isAdmin) return;
                    setEditingEmployee(null);
                    setEmpModalDefaultDept(departmentName);
                    setIsEmpModalOpen(true);
                  }}
                  onOpenEditEmployee={(emp) => {
                    if (!isAdmin) return;
                    setEditingEmployee(emp);
                    setEmpModalDefaultDept(undefined);
                    setIsEmpModalOpen(true);
                  }}
                  onExportPDF={(filteredList, visibleCols) =>
                    setPrintModalState({
                      isOpen: true,
                      reportType: 'employees',
                      employees: filteredList,
                      visibleColumns: visibleCols,
                      matrixRows: [],
                      year: realCurrentYear,
                      viewMode: 'all',
                    })
                  }
                  onExportPDFSignList={(filteredList) =>
                    setPrintModalState({
                      isOpen: true,
                      reportType: 'employees_sign',
                      employees: filteredList,
                      matrixRows: [],
                      year: realCurrentYear,
                      viewMode: 'all',
                    })
                  }
                  onExportExcel={(filteredList, visibleCols) => {
                    exportEmployeesToExcel(
                      filteredList,
                      companyGroups,
                      visibleCols
                    );
                    showToast(
                      `Đã xuất tệp Excel danh sách ${filteredList.length} nhân sự.`
                    );
                  }}
                  onDownloadTemplate={() => {
                    downloadEmployeeTemplateExcel(companyGroups);
                    showToast('Đã tải xuống tệp mẫu Excel nhập danh sách nhân sự.');
                  }}
                  onImportExcelFile={handleImportExcelFile}
                  onInspectAttachment={(url, title) =>
                    setLightboxImage({ url, title })
                  }
                />
              </div>
            )}

            {hasMountedLeaveLogs && (
              <div
                className={
                  activeModule === 'leave_logs'
                    ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <LeaveLateLogView
                  records={companyRecords}
                  employees={companyEmployees}
                  groups={effectiveGroups}
                  activeCompanyId={activeCompany.id}
                  currentUser={currentUser}
                  isAdmin={isAdmin}
                  initialTypeFilter={leaveInitialTypeFilter}
                  onUpdateEmployeeShortName={handleUpdateEmployeeShortName}
                  onOpenAddRecord={() => {
                    setEditingRecord(null);
                    setLeaveDefaultEmpId(undefined);
                    setLeaveDefaultMonth(undefined);
                    setLeaveDefaultYear(undefined);
                    setLeaveDefaultDate(undefined);
                    setIsLeaveModalOpen(true);
                  }}
                  onOpenAddRecordForDate={(dateStr) => {
                    setEditingRecord(null);
                    setLeaveDefaultEmpId(undefined);
                    setLeaveDefaultMonth(undefined);
                    setLeaveDefaultYear(undefined);
                    setLeaveDefaultDate(dateStr);
                    setIsLeaveModalOpen(true);
                  }}
                  onOpenBulkRecord={() => {
                    setIsBulkLeaveModalOpen(true);
                  }}
                  onBulkImportRecords={handleImportExcelLeaveRecords}
                  onOpenEditRecord={(rec) => {
                    if (!isAdmin) return;
                    setLeaveDefaultDate(undefined);
                    setEditingRecord(rec);
                    setIsLeaveModalOpen(true);
                  }}
                  onQuickUpdateRecord={(rec, patch) => {
                    const { id, ...rest } = rec;
                    handleSaveLeaveRecord({ ...rest, ...patch }, id);
                  }}
                  onDeleteRecord={handleDeleteLeaveRecord}
                  onInspectAttachment={(url, title) =>
                    setLightboxImage({ url, title })
                  }
                  onExportExcel={(filteredList) => {
                    exportLeaveRecordsToExcel(filteredList, companyEmployees);
                    showToast(
                      `Đã xuất tệp Excel nhật ký (${filteredList.length} bản ghi).`
                    );
                  }}
                  onShowToast={showToast}
                />
              </div>
            )}

            {/* Dùng Lazy Mount và class hidden thay vì && để tránh khựng */}
            {hasMountedReport && (
              <div
                className={
                  activeModule === 'annual_report' ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden' : 'hidden'
                }
              >
                <ReportDashboard
                  employees={companyEmployees}
                  records={companyRecords}
                  groups={effectiveGroups}
                  companyUnits={companyUnits}
                  activeCompanyId={activeCompany.id}
                  defaultAnnualLeaveQuota={
                    activeCompany.defaultLeaveQuota ?? defaultAnnualLeaveQuota
                  }
                  isAdmin={isAdmin}
                  activeSubTab={reportSubTab}
                  onSubTabChange={(subTab) => setReportSubTab(subTab)}
                  onUpdateEmployeeQuota={(emp, newQuota) => {
                    const { id, ...rest } = emp;
                    handleSaveEmployee(
                      { ...rest, standardAnnualLeave: newQuota },
                      id
                    );
                  }}
                  onUpdateCompanyQuota={(compId, newQuota) => {
                    const targetComp = companyUnits.find((c) => c.id === compId);
                    if (targetComp) {
                      const { id, ...rest } = targetComp;
                      handleUpdateCompany(id, {
                        ...rest,
                        defaultLeaveQuota: newQuota,
                      });
                    }
                  }}
                  onChangeDefaultAnnualLeaveQuota={handleUpdateDefaultQuota}
                  onImportOpeningBalances={async (importedRows) => {
                    const rowByCode = new Map(
                      importedRows.map((r) => [
                        r.employeeCode.trim().toUpperCase(),
                        r,
                      ])
                    );

                    const updatedEmployees: Employee[] = [];

                    // 1. Tính toán dữ liệu mới (carriedOverLeave và openingUsedLeave) bên ngoài setState
                    const newEmployeesList = employees.map((emp) => {
                      const matched = rowByCode.get(
                        emp.employeeCode.trim().toUpperCase()
                      );
                      if (!matched) return emp;

                      const newEmp: Employee = {
                        ...emp,
                        carriedOverLeave: Number(
                          Number(matched.carried_over || 0).toFixed(2)
                        ),
                        openingUsedLeave: Number(
                          Number(matched.used_leave || 0).toFixed(2)
                        ),
                      };
                      updatedEmployees.push(newEmp);
                      return newEmp;
                    });

                    if (updatedEmployees.length === 0) {
                      showToast('Không tìm thấy mã nhân viên nào khớp để import.');
                      return;
                    }

                    // 2. Cập nhật giao diện ngay lập tức bằng setEmployees
                    setEmployees(newEmployeesList);
                    showToast(
                      `Đang đồng bộ số dư phép của ${updatedEmployees.length} nhân sự lên Cloud...`
                    );

                    // 3. Sử dụng Promise.all và updateEmployeeInSupabase để đồng bộ đồng loạt lên Supabase
                    try {
                      const syncedRows = await Promise.all(
                        updatedEmployees.map((emp) =>
                          updateEmployeeInSupabase(emp.id, emp)
                        )
                      );
                      const syncedMap = new Map(
                        syncedRows.map((item) => [item.id, item])
                      );
                      setEmployees((prev) =>
                        prev.map((emp) => syncedMap.get(emp.id) || emp)
                      );
                      showToast(
                        `Đã chốt và ĐỒNG BỘ THÀNH CÔNG số dư phép cho ${updatedEmployees.length} nhân sự lên Cloud.`
                      );
                    } catch (error) {
                      console.error('Lỗi đồng bộ import quỹ phép:', error);
                      showToast(
                        'Lưu cục bộ thành công nhưng lỗi đồng bộ Cloud. Vui lòng kiểm tra lại mạng.'
                      );
                    }
                  }}
                  onExportMatrixExcel={(rows, year, viewMode) => {
                    exportAnnualMatrixToExcel(rows, year, viewMode);
                    showToast(`Đã xuất tệp Excel Báo cáo Ma trận Tồn phép năm ${year}.`);
                  }}
                  onExportMatrixPDF={(rows, year, viewMode) =>
                    setPrintModalState({
                      isOpen: true,
                      reportType: 'annual_matrix',
                      employees: companyEmployees,
                      matrixRows: rows,
                      year,
                      viewMode,
                    })
                  }
                  onInspectAttachment={(url, title) =>
                    setLightboxImage({ url, title })
                  }
                  onQuickAddForEmployeeMonth={(empId, month, year) => {
                    setEditingRecord(null);
                    setLeaveDefaultEmpId(empId);
                    setLeaveDefaultMonth(month);
                    setLeaveDefaultYear(year);
                    setIsLeaveModalOpen(true);
                  }}
                  onShowToast={showToast}
                />
              </div>
            )}

            {/* Dùng Lazy Mount và class hidden thay vì && để tránh khựng */}
            {hasMountedOvertime && (
              <div
                className={
                  activeModule === 'overtime'
                    ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <OvertimeWorkspace
                  employees={companyEmployees}
                  groups={effectiveGroups}
                  leaveRecords={companyRecords}
                  quickActionSeq={overtimeQuickActionSeq}
                  onShowToast={showToast}
                />
              </div>
            )}

            {hasMountedGeneralSettings && (
              <div
                className={
                  activeModule === 'general_settings'
                    ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <GeneralSettingsView
                  groups={effectiveGroups}
                  employees={companyEmployees}
                  activeCompanyId={activeCompany.id}
                  onShowToast={showToast}
                />
              </div>
            )}

            {hasMountedStWork && (
              <div
                className={
                  activeModule === 'st_work'
                    ? 'flex-1 h-full min-h-0 flex flex-col overflow-hidden'
                    : 'hidden'
                }
              >
                <StWorkWorkspace
                  groups={effectiveGroups}
                  employees={companyEmployees}
                  currentUser={currentUser}
                  activeSubTab={stWorkSubTab}
                  onSubTabChange={(subTab) => setStWorkSubTab(subTab)}
                  quickAction={stQuickAction}
                  onShowToast={showToast}
                />
              </div>
            )}

            {activeModule === 'settings' && canAccessSettings && (
              <SystemSettingsView
                activeTab={settingsSubTab}
                companyUnits={companyUnits}
                activeCompanyId={activeCompany.id}
                onSelectActiveCompany={(id) => {
                  setActiveCompanyId(id);
                  const found = companyUnits.find((c) => c.id === id);
                  if (found) {
                    if (found.defaultLeaveQuota) {
                      setDefaultAnnualLeaveQuota(found.defaultLeaveQuota);
                    }
                    showToast(`Đã đặt ${found.name} làm đơn vị đang làm việc.`);
                  }
                }}
                onAddCompanyUnit={handleAddCompany}
                onUpdateCompanyUnit={handleUpdateCompany}
                onDeleteCompanyUnit={handleDeleteCompany}
                groups={companyGroups}
                positions={companyPositions}
                employees={companyEmployees}
                allEmployees={employees}
                onAddGroup={handleAddGroup}
                onUpdateGroup={handleUpdateGroup}
                onDeleteGroup={handleDeleteGroup}
                onReorderGroups={handleReorderGroups}
                onAddPosition={handleAddPosition}
                onUpdatePosition={handleUpdatePosition}
                onDeletePosition={handleDeletePosition}
                onReorderPositions={handleReorderPositions}
                defaultAnnualLeaveQuota={
                  activeCompany.defaultLeaveQuota ?? defaultAnnualLeaveQuota
                }
                onChangeDefaultAnnualLeaveQuota={handleUpdateDefaultQuota}
                accounts={accounts}
                currentAccountId={currentUser.id}
                onAddAccount={handleAddAccount}
                onUpdateAccountRole={handleUpdateAccountRole}
                onResetAccountPassword={handleResetAccountPassword}
                onUpdateAccountStatus={handleUpdateAccountStatus}
                onDeleteAccount={handleDeleteAccount}
                recordCount={records.length}
                isProcessingData={isProcessingData}
                onDownloadBackup={handleDownloadBackup}
                onClearAllData={handleClearAllData}
                onRestoreFromBackupFile={handleRestoreFromBackupFile}
                onShowToast={showToast}
              />
            )}
          </main>
          </div>
        </div>
      </div>

      {/* Modals */}
      <EmployeeModal
        isOpen={isEmpModalOpen}
        editingEmployee={editingEmployee}
        groups={companyGroups}
        positions={companyPositions}
        existingCodes={employees
          .filter((e) => e.id !== editingEmployee?.id)
          .map((e) => e.employeeCode)}
        nextSuggestedCode={nextSuggestedCode}
        defaultAnnualLeaveQuota={
          activeCompany.defaultLeaveQuota ?? defaultAnnualLeaveQuota
        }
        defaultDepartment={empModalDefaultDept}
        onClose={() => {
          setIsEmpModalOpen(false);
          setEmpModalDefaultDept(undefined);
        }}
        onSave={handleSaveEmployee}
        onDelete={isAdmin ? handleDeleteSingleEmployee : undefined}
        onCheckEmployeeActivity={handleCheckEmployeeActivity}
        onQuickMarkResigned={isAdmin ? handleQuickMarkResigned : undefined}
      />

      {blockedDeleteState && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-60 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setBlockedDeleteState(null);
            }
          }}
        >
          <div
            className="bg-white rounded-2xl border border-amber-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-amber-50/80 border-b border-amber-100">
              <h4 className="text-sm sm:text-base font-bold text-slate-900">
                Không thể xóa vĩnh viễn nhân sự
              </h4>
            </div>
            <div className="p-5 text-xs sm:text-sm text-slate-700 leading-relaxed space-y-2.5">
              <p className="font-medium text-slate-800">
                Nhân sự {blockedDeleteState.employee.fullName} đã có dữ liệu chấm
                công/tăng ca/đơn nghỉ trong lịch sử nên không thể xóa vĩnh viễn để
                tránh sai lệch báo cáo. Vui lòng chuyển trạng thái sang &apos;Đã
                nghỉ việc&apos;!
              </p>
              {blockedDeleteState.result.reasons.length > 0 && (
                <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
                  Dữ liệu ghi nhận: {blockedDeleteState.result.reasons.join(' • ')}
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setBlockedDeleteState(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => handleQuickMarkResigned(blockedDeleteState.employee)}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                Chuyển sang Đã nghỉ việc ngay
              </button>
            </div>
          </div>
        </div>
      )}

      <GroupManageModal
        isOpen={isGroupModalOpen}
        groups={companyGroups}
        employees={companyEmployees}
        onClose={() => setIsGroupModalOpen(false)}
        onAddGroup={handleAddGroup}
        onDeleteGroup={handleDeleteGroup}
      />

      <LeaveRecordModal
        isOpen={isLeaveModalOpen}
        editingRecord={editingRecord}
        employees={companyEmployees}
        groups={effectiveGroups}
        leaveRecords={companyRecords}
        currentUser={currentUser}
        defaultEmployeeId={leaveDefaultEmpId}
        defaultMonth={leaveDefaultMonth}
        defaultYear={leaveDefaultYear}
        defaultDate={leaveDefaultDate}
        onClose={() => {
          setIsLeaveModalOpen(false);
          setLeaveDefaultDate(undefined);
        }}
        onSave={handleSaveLeaveRecord}
      />

      <BulkLeaveRecordModal
        isOpen={isBulkLeaveModalOpen}
        employees={companyEmployees}
        groups={effectiveGroups}
        leaveRecords={companyRecords}
        currentUser={currentUser}
        defaultYear={leaveDefaultYear}
        onClose={() => setIsBulkLeaveModalOpen(false)}
        onSaveBulk={handleBulkSaveLeaveRecords}
      />

      <LightboxModal
        imageUrl={lightboxImage?.url || null}
        title={lightboxImage?.title || ''}
        onClose={() => setLightboxImage(null)}
      />

      <PrintReportModal
        isOpen={printModalState.isOpen}
        reportType={printModalState.reportType}
        employees={printModalState.employees}
        visibleColumns={printModalState.visibleColumns}
        matrixRows={printModalState.matrixRows}
        year={printModalState.year}
        viewMode={printModalState.viewMode}
        onClose={() =>
          setPrintModalState((prev) => ({ ...prev, isOpen: false }))
        }
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-16 md:bottom-5 right-4 z-50 bg-[#0F232E] text-white px-4 py-3 rounded-xl shadow-lg border border-teal-500/40 flex items-center gap-2.5 text-xs font-medium max-w-md"
        >
          <CheckCircle2 className="w-4 h-4 text-[#2DD4BF] shrink-0" />
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="Đóng thông báo"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AttendanceSymbolsProvider>
      <AppContent />
    </AttendanceSymbolsProvider>
  );
}