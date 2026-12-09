import {
  ActiveModule as BaseActiveModule,
  DashboardSubTab,
  Employee,
  UserAccount,
} from '../types/hr';
import { StWorkSubTab } from './stWorkLogic';
import { SettingsSubTabId } from './routeManager';
import {
  DateFormatMode,
  loadSavedThemeConfig,
  TimeFormatMode,
} from './themeManager';

export type TopBarActiveModule = BaseActiveModule | 'overtime';

export interface BreadcrumbTrail {
  parent: string;
  middle?: string | null;
  current: string | null;
}

type OptionalEmailHolder = {
  email?: string | null;
};

function normalizeMatchValue(value?: string | null): string {
  return (value ?? '').trim().toLowerCase();
}

export function isValidAvatarUrl(url?: string | null): boolean {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'none' || lower === '-') {
    return false;
  }
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('data:image/') ||
    trimmed.startsWith('/')
  );
}

export function findMatchedEmployeeForUser(
  currentUser: UserAccount,
  employees: Employee[]
): Employee | undefined {
  if (!currentUser || !Array.isArray(employees) || employees.length === 0) {
    return undefined;
  }

  const userId = (currentUser.id ?? '').trim();
  if (userId) {
    const byId = employees.find((emp) => (emp.id ?? '').trim() === userId);
    if (byId) return byId;
  }

  const userCode = normalizeMatchValue(currentUser.employeeCode);
  if (userCode) {
    const byCode = employees.find(
      (emp) => normalizeMatchValue(emp.employeeCode) === userCode
    );
    if (byCode) return byCode;
  }

  const userEmail = normalizeMatchValue(
    (currentUser as UserAccount & OptionalEmailHolder).email
  );
  const userNameAsEmail = currentUser.username?.includes('@')
    ? normalizeMatchValue(currentUser.username)
    : '';
  if (userEmail || userNameAsEmail) {
    const byEmail = employees.find((emp) => {
      const empEmail = normalizeMatchValue(
        (emp as Employee & OptionalEmailHolder).email
      );
      if (!empEmail) return false;
      return (
        (userEmail !== '' && empEmail === userEmail) ||
        (userNameAsEmail !== '' && empEmail === userNameAsEmail)
      );
    });
    if (byEmail) return byEmail;
  }

  const userFullName = normalizeMatchValue(currentUser.fullName);
  if (userFullName) {
    const byName = employees.find(
      (emp) => normalizeMatchValue(emp.fullName) === userFullName
    );
    if (byName) return byName;
  }

  return undefined;
}

export function getMatchedEmployeeAvatarUrl(
  currentUser: UserAccount,
  employees: Employee[]
): string | null {
  const matched = findMatchedEmployeeForUser(currentUser, employees);
  if (!matched || !isValidAvatarUrl(matched.avatarUrl)) {
    return null;
  }
  return matched.avatarUrl.trim();
}

export type QuickCreateActionId =
  | 'add_employee'
  | 'add_leave'
  | 'add_overtime'
  | 'add_st_product'
  | 'add_st_request';

export interface QuickCreateActionItem {
  id: QuickCreateActionId;
  label: string;
  adminOnly?: boolean;
}

const ST_SUBTAB_LABELS: Record<StWorkSubTab, string> = {
  overview: 'Tổng quan ST',
  products_catalog: 'Danh mục sản phẩm',
  new_products: 'Đơn giá mới',
  price_adjustments: 'Điều chỉnh đơn giá',
  change_requests: 'Phiếu yêu cầu',
  customer_quotes: 'Báo giá khách hàng',
  reports: 'Báo cáo ST',
};

const DASHBOARD_SUBTAB_LABELS: Record<DashboardSubTab, string> = {
  overview: 'Tổng quan hệ thống',
  department_kpi: 'KPI Bộ phận',
};

export const SETTINGS_SUBTAB_LABELS: Record<SettingsSubTabId, string> = {
  company_info: 'Thông tin công ty',
  security_config: 'Bảo mật và cấu hình',
  appearance: 'Giao diện & Hiển thị',
};

export function getBreadcrumbForState(
  activeModule: TopBarActiveModule,
  stWorkSubTab: StWorkSubTab = 'overview',
  dashboardSubTab: DashboardSubTab = 'overview',
  employeesViewMode: 'list' | 'org_chart' = 'list',
  settingsSubTab: SettingsSubTabId = 'company_info'
): BreadcrumbTrail {
  switch (activeModule) {
    case 'dashboard':
      return {
        parent: 'Trang chủ',
        current: DASHBOARD_SUBTAB_LABELS[dashboardSubTab] || 'Tổng quan hệ thống',
      };
    case 'org_chart':
      return {
        parent: 'Trang chủ',
        middle: 'Danh sách nhân sự',
        current: 'Sơ đồ tổ chức',
      };
    case 'employees':
      return employeesViewMode === 'org_chart'
        ? {
            parent: 'Trang chủ',
            middle: 'Danh sách nhân sự',
            current: 'Sơ đồ tổ chức',
          }
        : {
            parent: 'Trang chủ',
            middle: 'Nhân sự',
            current: 'Danh sách nhân sự',
          };
    case 'leave_logs':
      return { parent: 'Trang chủ', current: 'Đơn nghỉ' };
    case 'overtime':
      return { parent: 'Trang chủ', current: 'Tăng ca' };
    case 'annual_report':
      return { parent: 'Trang chủ', current: 'Báo cáo tổng hợp' };
    case 'general_settings':
      return { parent: 'Trang chủ', current: 'Thiết lập chung' };
    case 'st_work':
      return {
        parent: 'Trang chủ',
        current: ST_SUBTAB_LABELS[stWorkSubTab] || 'Tổng quan ST',
      };
    case 'settings':
      return {
        parent: 'Trang chủ',
        middle: 'Hệ thống / Cài đặt',
        current: SETTINGS_SUBTAB_LABELS[settingsSubTab] || 'Thông tin công ty',
      };
    default:
      return { parent: 'Trang chủ', current: null };
  }
}

const WEEKDAY_LABELS_SHORT = [
  'CN',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
];

export function formatTopBarDate(
  date: Date,
  options?: { dateFormat?: DateFormatMode; showWeekday?: boolean }
): string {
  const cfg = loadSavedThemeConfig();
  const dateFormat = options?.dateFormat ?? cfg.dateFormat;
  const showWeekday = options?.showWeekday ?? cfg.showWeekdayOnTopBar;

  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const datePart =
    dateFormat === 'YYYY-MM-DD' ? `${yyyy}-${mm}-${dd}` : `${dd}/${mm}/${yyyy}`;

  if (!showWeekday) {
    return datePart;
  }
  const dayLabel = WEEKDAY_LABELS_SHORT[date.getDay()] || 'Thứ 2';
  return `${dayLabel}, ${datePart}`;
}

export function formatTopBarTimeWithSeconds(
  date: Date,
  options?: { timeFormat?: TimeFormatMode }
): string {
  const cfg = loadSavedThemeConfig();
  const timeFormat = options?.timeFormat ?? cfg.timeFormat;
  const hours24 = date.getHours();
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');

  if (timeFormat === '12h') {
    const suffix = hours24 >= 12 ? 'PM' : 'AM';
    const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${String(h12).padStart(2, '0')}:${min}:${sec} ${suffix}`;
  }

  const hh = String(hours24).padStart(2, '0');
  return `${hh}:${min}:${sec}`;
}

export function formatTopBarDateTime(
  date: Date,
  options?: {
    dateFormat?: DateFormatMode;
    timeFormat?: TimeFormatMode;
    showWeekday?: boolean;
  }
): string {
  const cfg = loadSavedThemeConfig();
  const timeFormat = options?.timeFormat ?? cfg.timeFormat;
  const hours24 = date.getHours();
  const min = String(date.getMinutes()).padStart(2, '0');

  if (timeFormat === '12h') {
    const suffix = hours24 >= 12 ? 'PM' : 'AM';
    const h12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
    return `${formatTopBarDate(date, options)} • ${String(h12).padStart(2, '0')}:${min} ${suffix}`;
  }

  const hh = String(hours24).padStart(2, '0');
  return `${formatTopBarDate(date, options)} • ${hh}:${min}`;
}

export interface BreadcrumbTarget {
  module: TopBarActiveModule;
  stWorkSubTab?: StWorkSubTab;
  dashboardSubTab?: DashboardSubTab;
  settingsSubTab?: SettingsSubTabId;
}

export interface BreadcrumbSiblingItem {
  id: string;
  label: string;
  module: TopBarActiveModule;
  stWorkSubTab?: StWorkSubTab;
  dashboardSubTab?: DashboardSubTab;
  settingsSubTab?: SettingsSubTabId;
  isActive: boolean;
}

export interface BreadcrumbNavigationConfig {
  parentTarget: BreadcrumbTarget;
  siblings: BreadcrumbSiblingItem[];
}

const DASHBOARD_SIBLING_ITEMS: Array<{
  id: string;
  label: string;
  dashboardSubTab: DashboardSubTab;
}> = [
  { id: 'overview', label: 'Tổng quan hệ thống', dashboardSubTab: 'overview' },
  { id: 'department_kpi', label: 'KPI Bộ phận', dashboardSubTab: 'department_kpi' },
];

const HR_SIBLING_ITEMS: Array<{
  id: string;
  label: string;
  module: TopBarActiveModule;
}> = [
  { id: 'employees', label: 'Danh sách nhân sự', module: 'employees' },
  { id: 'leave_logs', label: 'Đơn nghỉ', module: 'leave_logs' },
  { id: 'overtime', label: 'Tăng ca', module: 'overtime' },
  { id: 'annual_report', label: 'Báo cáo tổng hợp', module: 'annual_report' },
  { id: 'general_settings', label: 'Thiết lập chung', module: 'general_settings' },
];

const ST_SIBLING_ITEMS: Array<{
  id: string;
  label: string;
  stWorkSubTab: StWorkSubTab;
}> = [
  { id: 'overview', label: 'Tổng quan ST', stWorkSubTab: 'overview' },
  {
    id: 'products_catalog',
    label: 'Danh mục sản phẩm',
    stWorkSubTab: 'products_catalog',
  },
  { id: 'new_products', label: 'Đơn giá mới', stWorkSubTab: 'new_products' },
  {
    id: 'price_adjustments',
    label: 'Điều chỉnh đơn giá',
    stWorkSubTab: 'price_adjustments',
  },
  {
    id: 'change_requests',
    label: 'Phiếu yêu cầu',
    stWorkSubTab: 'change_requests',
  },
  {
    id: 'customer_quotes',
    label: 'Báo giá khách hàng',
    stWorkSubTab: 'customer_quotes',
  },
  { id: 'reports', label: 'Báo cáo ST', stWorkSubTab: 'reports' },
];

const SETTINGS_SIBLING_ITEMS: Array<{
  id: string;
  label: string;
  settingsSubTab: SettingsSubTabId;
}> = [
  { id: 'company_info', label: 'Thông tin công ty', settingsSubTab: 'company_info' },
  {
    id: 'security_config',
    label: 'Bảo mật và cấu hình',
    settingsSubTab: 'security_config',
  },
  { id: 'appearance', label: 'Giao diện & Hiển thị', settingsSubTab: 'appearance' },
];

export function getBreadcrumbNavigation(
  activeModule: TopBarActiveModule,
  stWorkSubTab: StWorkSubTab = 'overview',
  dashboardSubTab: DashboardSubTab = 'overview',
  settingsSubTab: SettingsSubTabId = 'company_info'
): BreadcrumbNavigationConfig {
  if (
    activeModule === 'org_chart' ||
    activeModule === 'employees' ||
    activeModule === 'leave_logs' ||
    activeModule === 'overtime' ||
    activeModule === 'annual_report' ||
    activeModule === 'general_settings'
  ) {
    const normalizedModule =
      activeModule === 'org_chart' ? 'employees' : activeModule;
    return {
      parentTarget: { module: 'employees' },
      siblings: HR_SIBLING_ITEMS.map((item) => ({
        id: item.id,
        label: item.label,
        module: item.module,
        isActive: item.module === normalizedModule,
      })),
    };
  }

  if (activeModule === 'st_work') {
    return {
      parentTarget: { module: 'st_work', stWorkSubTab: 'overview' },
      siblings: ST_SIBLING_ITEMS.map((item) => ({
        id: item.id,
        label: item.label,
        module: 'st_work',
        stWorkSubTab: item.stWorkSubTab,
        isActive: item.stWorkSubTab === stWorkSubTab,
      })),
    };
  }

  if (activeModule === 'settings') {
    return {
      parentTarget: { module: 'settings', settingsSubTab: 'company_info' },
      siblings: SETTINGS_SIBLING_ITEMS.map((item) => ({
        id: item.id,
        label: item.label,
        module: 'settings',
        settingsSubTab: item.settingsSubTab,
        isActive: item.settingsSubTab === settingsSubTab,
      })),
    };
  }

  return {
    parentTarget: { module: 'dashboard', dashboardSubTab: 'overview' },
    siblings: DASHBOARD_SIBLING_ITEMS.map((item) => ({
      id: item.id,
      label: item.label,
      module: 'dashboard',
      dashboardSubTab: item.dashboardSubTab,
      isActive: item.dashboardSubTab === dashboardSubTab,
    })),
  };
}

export const ALL_QUICK_CREATE_ACTIONS: QuickCreateActionItem[] = [
  { id: 'add_employee', label: 'Thêm nhân sự', adminOnly: true },
  { id: 'add_leave', label: 'Tạo đơn nghỉ' },
  { id: 'add_overtime', label: 'Tạo phiếu tăng ca' },
  { id: 'add_st_product', label: 'Thêm mã hàng ST' },
  { id: 'add_st_request', label: 'Tạo phiếu yêu cầu ST' },
];

export function getQuickCreateActions(isAdmin: boolean): QuickCreateActionItem[] {
  return ALL_QUICK_CREATE_ACTIONS.filter((item) => !item.adminOnly || isAdmin);
}
