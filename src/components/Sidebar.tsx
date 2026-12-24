import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  LayoutDashboard,
  Users,
  Settings,
  ChevronRight,
  ChevronDown,
  CalendarRange,
  FileText,
  Clock,
  SlidersHorizontal,
  Briefcase,
  LayoutGrid,
  Package,
  PackageCheck,
  ClipboardList,
  FileSpreadsheet,
  BarChart3,
  Target,
  Building2,
  ShieldCheck,
  Palette,
  ArrowLeftRight,
  X,
} from 'lucide-react';
import {
  ActiveModule as BaseActiveModule,
  CompanyUnit,
  DashboardSubTab,
  UserAccount,
} from '../types/hr';
import { StWorkSubTab } from '../utils/stWorkLogic';
import { SettingsSubTabId } from '../utils/routeManager';
import { usePermission } from '../hooks/usePermission';

export type ActiveModule = BaseActiveModule | 'overtime';

export type LeaveSubTab = 'leave_requests' | 'leave_fund';
export type ReportSubTab =
  | 'monthly_summary'
  | 'annual_matrix'
  | 'leave_fund'
  | 'overtime_hours';

export type HomeChildMenuId = 'home_overview' | 'home_kpi';

export type HrChildMenuId =
  | 'employees_list'
  | 'leave_requests'
  | 'overtime'
  | 'summary_report'
  | 'general_settings';

export type StWorkChildMenuId =
  | 'st_overview'
  | 'st_products_catalog'
  | 'st_new_products'
  | 'st_price_adjustments'
  | 'st_change_requests'
  | 'st_customer_quotes'
  | 'st_reports';

export type SettingsChildMenuId =
  | 'settings_company_info'
  | 'settings_security_config'
  | 'settings_appearance';

export type NavChildMenuId =
  | HomeChildMenuId
  | HrChildMenuId
  | StWorkChildMenuId
  | SettingsChildMenuId;

export interface NavChildItem {
  id: NavChildMenuId;
  label: string;
  shortLabel: string;
  path: string;
  icon: React.FC<{ className?: string }>;
  testId: string;
}

export interface NavParentItem {
  id: 'dashboard' | 'hr_module' | 'st_work' | 'settings';
  label: string;
  shortLabel: string;
  path?: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
  children?: NavChildItem[];
}

export const CHILD_RESOURCE_MAP: Record<NavChildMenuId, string> = {
  home_overview: 'dashboard.overview',
  home_kpi: 'dashboard.kpi',
  employees_list: 'hr.employees',
  leave_requests: 'hr.leave_logs',
  overtime: 'hr.overtime',
  summary_report: 'hr.reports',
  general_settings: 'hr.general_setup',
  st_overview: 'st.overview',
  st_products_catalog: 'st.products',
  st_new_products: 'st.new_products',
  st_price_adjustments: 'st.price_adjustments',
  st_change_requests: 'st.requests',
  st_customer_quotes: 'st.quotes',
  st_reports: 'st.reports',
  settings_company_info: 'sys.company_info',
  settings_security_config: 'sys.security_config',
  settings_appearance: 'sys.appearance',
};

export const NAVIGATION_DATA: NavParentItem[] = [
  {
    id: 'dashboard',
    label: 'Trang chủ',
    shortLabel: 'Trang chủ',
    path: '/',
    icon: LayoutDashboard,
    children: [
      {
        id: 'home_overview',
        label: 'Tổng quan hệ thống',
        shortLabel: 'Tổng quan',
        path: '/',
        icon: LayoutDashboard,
        testId: 'sidebar-subnav-home-overview',
      },
      {
        id: 'home_kpi',
        label: 'KPI Bộ phận',
        shortLabel: 'KPI',
        path: '/kpi-bo-phan',
        icon: Target,
        testId: 'sidebar-subnav-home-kpi',
      },
    ],
  },
  {
    id: 'hr_module',
    label: 'Nhân sự',
    shortLabel: 'Nhân sự',
    icon: Users,
    children: [
      {
        id: 'employees_list',
        label: 'Danh sách nhân sự',
        shortLabel: 'Nhân sự',
        path: '/danh-sach-nhan-su',
        icon: Users,
        testId: 'sidebar-subnav-employees-list',
      },
      {
        id: 'leave_requests',
        label: 'Đơn nghỉ',
        shortLabel: 'Đơn nghỉ',
        path: '/don-nghi',
        icon: FileText,
        testId: 'sidebar-subnav-leave-requests',
      },
      {
        id: 'overtime',
        label: 'Tăng ca',
        shortLabel: 'Tăng ca',
        path: '/tang-ca',
        icon: Clock,
        testId: 'sidebar-subnav-overtime',
      },
      {
        id: 'summary_report',
        label: 'Báo cáo tổng hợp',
        shortLabel: 'Báo cáo',
        path: '/bao-cao-tong-hop',
        icon: CalendarRange,
        testId: 'sidebar-subnav-summary-report',
      },
      {
        id: 'general_settings',
        label: 'Thiết lập chung',
        shortLabel: 'Thiết lập',
        path: '/thiet-lap-chung',
        icon: SlidersHorizontal,
        testId: 'sidebar-subnav-general-settings',
      },
    ],
  },
  {
    id: 'st_work',
    label: 'Quản lý công việc ST',
    shortLabel: 'Công việc ST',
    icon: Briefcase,
    children: [
      {
        id: 'st_overview',
        label: 'Tổng quan ST',
        shortLabel: 'Tổng quan',
        path: '/quan-ly-cong-viec-st',
        icon: LayoutGrid,
        testId: 'sidebar-subnav-st-overview',
      },
      {
        id: 'st_products_catalog',
        label: 'Danh mục sản phẩm',
        shortLabel: 'Sản phẩm',
        path: '/st-danh-muc-san-pham',
        icon: Package,
        testId: 'sidebar-subnav-st-products-catalog',
      },
      {
        id: 'st_new_products',
        label: 'Đơn giá mới',
        shortLabel: 'Đơn giá mới',
        path: '/st-don-gia-moi',
        icon: PackageCheck,
        testId: 'sidebar-subnav-st-new-products',
      },
      {
        id: 'st_price_adjustments',
        label: 'Điều chỉnh đơn giá',
        shortLabel: 'Điều chỉnh',
        path: '/st-dieu-chinh-don-gia',
        icon: ArrowLeftRight,
        testId: 'sidebar-subnav-st-price-adjustments',
      },
      {
        id: 'st_change_requests',
        label: 'Phiếu yêu cầu',
        shortLabel: 'Phiếu YC',
        path: '/st-phieu-yeu-cau',
        icon: ClipboardList,
        testId: 'sidebar-subnav-st-change-requests',
      },
      {
        id: 'st_customer_quotes',
        label: 'Báo giá khách hàng',
        shortLabel: 'Báo giá',
        path: '/st-bao-gia',
        icon: FileSpreadsheet,
        testId: 'sidebar-subnav-st-customer-quotes',
      },
      {
        id: 'st_reports',
        label: 'Báo cáo ST',
        shortLabel: 'Báo cáo ST',
        path: '/st-bao-cao',
        icon: BarChart3,
        testId: 'sidebar-subnav-st-reports',
      },
    ],
  },
  {
    id: 'settings',
    label: 'Hệ thống / Cài đặt',
    shortLabel: 'Cài đặt',
    path: '/cai-dat',
    icon: Settings,
    adminOnly: true,
    children: [
      {
        id: 'settings_company_info',
        label: 'Thông tin công ty',
        shortLabel: 'Công ty',
        path: '/cai-dat-thong-tin-cong-ty',
        icon: Building2,
        testId: 'sidebar-subnav-settings-company-info',
      },
      {
        id: 'settings_security_config',
        label: 'Bảo mật và cấu hình',
        shortLabel: 'Bảo mật',
        path: '/cai-dat-bao-mat-cau-hinh',
        icon: ShieldCheck,
        testId: 'sidebar-subnav-settings-security-config',
      },
      {
        id: 'settings_appearance',
        label: 'Giao diện & Hiển thị',
        shortLabel: 'Giao diện',
        path: '/cai-dat-giao-dien',
        icon: Palette,
        testId: 'sidebar-subnav-settings-appearance',
      },
    ],
  },
];

interface SidebarProps {
  activeModule: ActiveModule;
  onSelectModule: (mod: ActiveModule) => void;
  dashboardSubTab?: DashboardSubTab;
  onSelectDashboardSubTab?: (subTab: DashboardSubTab) => void;
  leaveSubTab?: LeaveSubTab;
  onSelectLeaveSubTab?: (subTab: LeaveSubTab) => void;
  reportSubTab?: ReportSubTab;
  onSelectReportSubTab?: (subTab: ReportSubTab) => void;
  stWorkSubTab?: StWorkSubTab;
  onSelectStWorkSubTab?: (subTab: StWorkSubTab) => void;
  settingsSubTab?: SettingsSubTabId;
  onSelectSettingsSubTab?: (subTab: SettingsSubTabId) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  employeeCount: number;
  recordCount: number;
  currentUser: UserAccount;
  companyUnits: CompanyUnit[];
  activeCompanyId: string;
  isCloudConnected?: boolean;
  onSelectCompany: (id: string) => void;
  onLogoutClick: () => void;
}

const PARENT_TEST_ID_MAP: Record<NavParentItem['id'], string> = {
  dashboard: 'sidebar-nav-dashboard-parent',
  hr_module: 'sidebar-nav-hr-parent',
  st_work: 'sidebar-nav-st-work-parent',
  settings: 'sidebar-nav-settings-parent',
};

const POPOVER_TEST_ID_MAP: Record<NavParentItem['id'], string> = {
  dashboard: 'sidebar-dashboard-children',
  hr_module: 'sidebar-hr-children',
  st_work: 'sidebar-st-work-children',
  settings: 'sidebar-settings-children',
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  dashboardSubTab = 'overview',
  onSelectDashboardSubTab,
  onSelectLeaveSubTab,
  reportSubTab = 'monthly_summary',
  onSelectReportSubTab,
  stWorkSubTab = 'overview',
  onSelectStWorkSubTab,
  settingsSubTab = 'company_info',
  onSelectSettingsSubTab,
  collapsed = true,
  mobileOpen = false,
  onCloseMobile,
  currentUser,
  isCloudConnected = true,
}) => {
  const { can, isAdmin } = usePermission(currentUser);
  const isCollapsed = collapsed;

  const visibleNavItems = useMemo(() => {
    return NAVIGATION_DATA.map((item) => {
      if (!item.children) {
        return !item.adminOnly || isAdmin ? item : null;
      }
      const allowedChildren = item.children.filter((child) => {
        const resourceKey = CHILD_RESOURCE_MAP[child.id];
        return isAdmin || (resourceKey ? can(resourceKey, 'view') : true);
      });
      if (allowedChildren.length === 0) {
        return null;
      }
      return {
        ...item,
        children: allowedChildren,
      };
    }).filter((item): item is NavParentItem => item !== null);
  }, [isAdmin, can]);

  const isInsideDashboardModule = activeModule === 'dashboard';
  const isInsideHrModule =
    activeModule === 'org_chart' ||
    activeModule === 'employees' ||
    activeModule === 'leave_logs' ||
    activeModule === 'overtime' ||
    activeModule === 'annual_report' ||
    activeModule === 'general_settings';
  const isInsideStWorkModule = activeModule === 'st_work';
  const isInsideSettingsModule = activeModule === 'settings';

  const isParentActive = useCallback(
    (parentId: NavParentItem['id']): boolean => {
      switch (parentId) {
        case 'dashboard':
          return isInsideDashboardModule;
        case 'hr_module':
          return isInsideHrModule;
        case 'st_work':
          return isInsideStWorkModule;
        case 'settings':
          return isInsideSettingsModule;
        default:
          return false;
      }
    },
    [
      isInsideDashboardModule,
      isInsideHrModule,
      isInsideStWorkModule,
      isInsideSettingsModule,
    ]
  );

  const isChildActive = useCallback(
    (childId: NavChildMenuId): boolean => {
      switch (childId) {
        case 'home_overview':
          return activeModule === 'dashboard' && dashboardSubTab === 'overview';
        case 'home_kpi':
          return (
            activeModule === 'dashboard' && dashboardSubTab === 'department_kpi'
          );
        case 'employees_list':
          return activeModule === 'employees' || activeModule === 'org_chart';
        case 'leave_requests':
          return activeModule === 'leave_logs';
        case 'overtime':
          return activeModule === 'overtime';
        case 'summary_report':
          return activeModule === 'annual_report';
        case 'general_settings':
          return activeModule === 'general_settings';
        case 'st_overview':
          return activeModule === 'st_work' && stWorkSubTab === 'overview';
        case 'st_products_catalog':
          return (
            activeModule === 'st_work' && stWorkSubTab === 'products_catalog'
          );
        case 'st_new_products':
          return activeModule === 'st_work' && stWorkSubTab === 'new_products';
        case 'st_price_adjustments':
          return (
            activeModule === 'st_work' && stWorkSubTab === 'price_adjustments'
          );
        case 'st_change_requests':
          return (
            activeModule === 'st_work' && stWorkSubTab === 'change_requests'
          );
        case 'st_customer_quotes':
          return (
            activeModule === 'st_work' && stWorkSubTab === 'customer_quotes'
          );
        case 'st_reports':
          return activeModule === 'st_work' && stWorkSubTab === 'reports';
        case 'settings_company_info':
          return (
            activeModule === 'settings' && settingsSubTab === 'company_info'
          );
        case 'settings_security_config':
          return (
            activeModule === 'settings' && settingsSubTab === 'security_config'
          );
        case 'settings_appearance':
          return activeModule === 'settings' && settingsSubTab === 'appearance';
        default:
          return false;
      }
    },
    [activeModule, dashboardSubTab, stWorkSubTab, settingsSubTab]
  );

  const handleSelectNavChild = useCallback(
    (childId: NavChildMenuId) => {
      switch (childId) {
        case 'home_overview':
          onSelectModule('dashboard');
          onSelectDashboardSubTab?.('overview');
          break;
        case 'home_kpi':
          onSelectModule('dashboard');
          onSelectDashboardSubTab?.('department_kpi');
          break;
        case 'employees_list':
          onSelectModule('employees');
          break;
        case 'leave_requests':
          onSelectModule('leave_logs');
          onSelectLeaveSubTab?.('leave_requests');
          break;
        case 'overtime':
          onSelectModule('overtime');
          break;
        case 'summary_report':
          onSelectModule('annual_report');
          onSelectReportSubTab?.(reportSubTab);
          break;
        case 'general_settings':
          onSelectModule('general_settings');
          break;
        case 'st_overview':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('overview');
          break;
        case 'st_products_catalog':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('products_catalog');
          break;
        case 'st_new_products':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('new_products');
          break;
        case 'st_price_adjustments':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('price_adjustments');
          break;
        case 'st_change_requests':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('change_requests');
          break;
        case 'st_customer_quotes':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('customer_quotes');
          break;
        case 'st_reports':
          onSelectModule('st_work');
          onSelectStWorkSubTab?.('reports');
          break;
        case 'settings_company_info':
          onSelectModule('settings');
          onSelectSettingsSubTab?.('company_info');
          break;
        case 'settings_security_config':
          onSelectModule('settings');
          onSelectSettingsSubTab?.('security_config');
          break;
        case 'settings_appearance':
          onSelectModule('settings');
          onSelectSettingsSubTab?.('appearance');
          break;
      }
    },
    [
      onSelectModule,
      onSelectDashboardSubTab,
      onSelectLeaveSubTab,
      onSelectReportSubTab,
      reportSubTab,
      onSelectStWorkSubTab,
      onSelectSettingsSubTab,
    ]
  );

  // Flyout Popover Menu State (used in collapsed rail mode)
  const [openParentId, setOpenParentId] = useState<NavParentItem['id'] | null>(
    null
  );
  const [popoverTop, setPopoverTop] = useState<number>(60);
  const railButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);

  // Expanded Accordion Group State (used in expanded sidebar mode)
  const [expandedGroups, setExpandedGroups] = useState<
    Record<NavParentItem['id'], boolean>
  >(() => ({
    dashboard: isInsideDashboardModule,
    hr_module: isInsideHrModule,
    st_work: isInsideStWorkModule,
    settings: isInsideSettingsModule,
  }));

  // Keep active group expanded when switching modules or expanding sidebar
  useEffect(() => {
    if (!isCollapsed) {
      setOpenParentId(null);
      setExpandedGroups((prev) => {
        const next = { ...prev };
        if (isInsideDashboardModule) next.dashboard = true;
        if (isInsideHrModule) next.hr_module = true;
        if (isInsideStWorkModule) next.st_work = true;
        if (isInsideSettingsModule) next.settings = true;
        return next;
      });
    }
  }, [
    isCollapsed,
    isInsideDashboardModule,
    isInsideHrModule,
    isInsideStWorkModule,
    isInsideSettingsModule,
  ]);

  const activePopoverItem = useMemo(
    () =>
      openParentId
        ? visibleNavItems.find((item) => item.id === openParentId) || null
        : null,
    [openParentId, visibleNavItems]
  );

  // If permissions change and open popover item disappears or drops to <=1 item, close popover
  useEffect(() => {
    if (
      openParentId &&
      (!activePopoverItem ||
        !activePopoverItem.children ||
        activePopoverItem.children.length <= 1)
    ) {
      setOpenParentId(null);
    }
  }, [openParentId, activePopoverItem]);

  // Smart vertical clamping so Flyout Popover never overflows the bottom of the viewport
  const updatePopoverPosition = useCallback(() => {
    if (!openParentId || typeof window === 'undefined') return;
    const anchorEl = railButtonRefs.current[openParentId];
    const popEl = popoverRef.current;
    const anchorTop = anchorEl ? anchorEl.getBoundingClientRect().top : 60;
    const popHeight = popEl ? popEl.offsetHeight : 280;
    const viewportHeight = window.innerHeight;
    const clampedTop = Math.max(
      12,
      Math.min(anchorTop, viewportHeight - popHeight - 12)
    );
    setPopoverTop(clampedTop);
  }, [openParentId]);

  useLayoutEffect(() => {
    if (!openParentId) return;
    updatePopoverPosition();
  }, [openParentId, activePopoverItem?.children?.length, updatePopoverPosition]);

  useEffect(() => {
    if (!openParentId) return;
    window.addEventListener('resize', updatePopoverPosition);
    return () => window.removeEventListener('resize', updatePopoverPosition);
  }, [openParentId, updatePopoverPosition]);

  // Close popover on click outside or Esc key
  useEffect(() => {
    if (!openParentId) return;

    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target;
      if (popoverRef.current && target instanceof Node && popoverRef.current.contains(target)) {
        return;
      }
      if (
        target instanceof Element &&
        target.closest('[data-sidebar-rail-btn="true"]')
      ) {
        return;
      }
      setOpenParentId(null);
    };

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpenParentId(null);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openParentId]);

  // Close mobile drawer on Esc
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onCloseMobile?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleParentRailClick = (item: NavParentItem) => {
    const children = item.children || [];
    if (children.length > 1) {
      if (openParentId === item.id) {
        setOpenParentId(null);
      } else {
        const anchorEl = railButtonRefs.current[item.id];
        if (anchorEl) {
          setPopoverTop(Math.max(12, anchorEl.getBoundingClientRect().top));
        }
        setOpenParentId(item.id);
      }
      return;
    }

    // Single item or no sub-tabs: navigate directly and close any open popover
    setOpenParentId(null);
    if (children.length === 1) {
      handleSelectNavChild(children[0].id);
    } else if (item.id === 'dashboard') {
      onSelectModule('dashboard');
      onSelectDashboardSubTab?.('overview');
    } else if (item.id === 'settings') {
      onSelectModule('settings');
    }
  };

  const handleBrandClick = () => {
    setOpenParentId(null);
    const dashboardItem = visibleNavItems.find((i) => i.id === 'dashboard');
    if (dashboardItem?.children && dashboardItem.children.length > 0) {
      handleSelectNavChild(dashboardItem.children[0].id);
    } else if (visibleNavItems[0]?.children?.[0]) {
      handleSelectNavChild(visibleNavItems[0].children[0].id);
    } else {
      onSelectModule('dashboard');
      onSelectDashboardSubTab?.('overview');
    }
  };

  const mainNavItems = useMemo(
    () => visibleNavItems.filter((item) => item.id !== 'settings'),
    [visibleNavItems]
  );

  const settingsNavItem = useMemo(
    () => visibleNavItems.find((item) => item.id === 'settings') || null,
    [visibleNavItems]
  );

  const renderRailItemButton = (item: NavParentItem) => {
    const Icon = item.icon;
    const hasMultipleChildren = Boolean(
      item.children && item.children.length > 1
    );
    const active = isParentActive(item.id);
    const isPopoverOpen = openParentId === item.id;
    const isHighlighted = active || isPopoverOpen;

    return (
      <button
        key={item.id}
        ref={(el) => {
          railButtonRefs.current[item.id] = el;
        }}
        type="button"
        data-sidebar-rail-btn="true"
        data-testid={PARENT_TEST_ID_MAP[item.id]}
        aria-haspopup={hasMultipleChildren ? 'menu' : undefined}
        aria-expanded={hasMultipleChildren ? isPopoverOpen : undefined}
        title={item.label}
        onClick={() => handleParentRailClick(item)}
        className={`relative w-full flex flex-col items-center justify-center gap-1 py-2.5 px-1.5 rounded-xl transition-all duration-150 cursor-pointer group ${
          active
            ? 'bg-blue-50 text-blue-600 font-semibold'
            : isPopoverOpen
              ? 'bg-blue-50/70 text-blue-600 font-semibold'
              : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 font-medium'
        }`}
      >
        {hasMultipleChildren && (
          <ChevronRight
            aria-hidden="true"
            className={`w-2.5 h-2.5 absolute top-1.5 right-1 transition-transform duration-150 ${
              isPopoverOpen
                ? 'text-blue-600 translate-x-0.5'
                : active
                  ? 'text-blue-500'
                  : 'text-slate-300 group-hover:text-slate-400'
            }`}
          />
        )}
        <Icon
          className={`w-[21px] h-[21px] shrink-0 transition-colors ${
            isHighlighted
              ? 'text-blue-600'
              : 'text-slate-500 group-hover:text-slate-800'
          }`}
        />
        <span
          className={`text-[10.5px] leading-[1.2] text-center break-words w-full ${
            isHighlighted
              ? 'text-blue-600 font-semibold'
              : 'text-slate-600 group-hover:text-slate-900'
          }`}
        >
          {item.shortLabel}
        </span>
      </button>
    );
  };

  const renderExpandedGroup = (item: NavParentItem) => {
    const Icon = item.icon;
    const children = item.children || [];
    const hasMultipleChildren = children.length > 1;
    const active = isParentActive(item.id);
    const isGroupOpen = Boolean(expandedGroups[item.id]);

    const handleExpandedParentClick = () => {
      if (hasMultipleChildren) {
        setExpandedGroups((prev) => ({
          ...prev,
          [item.id]: !prev[item.id],
        }));
        return;
      }
      if (children.length === 1) {
        handleSelectNavChild(children[0].id);
      } else if (item.id === 'dashboard') {
        onSelectModule('dashboard');
        onSelectDashboardSubTab?.('overview');
      } else if (item.id === 'settings') {
        onSelectModule('settings');
      }
    };

    return (
      <div key={item.id} className="space-y-1">
        <button
          type="button"
          data-testid={PARENT_TEST_ID_MAP[item.id]}
          aria-expanded={hasMultipleChildren ? isGroupOpen : undefined}
          onClick={handleExpandedParentClick}
          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer text-left ${
            active
              ? 'bg-blue-50 text-blue-600 font-semibold'
              : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-medium'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Icon
              className={`w-[18px] h-[18px] shrink-0 ${
                active ? 'text-blue-600' : 'text-slate-500'
              }`}
            />
            <span className="truncate">{item.label}</span>
          </span>
          {hasMultipleChildren && (
            <ChevronDown
              aria-hidden="true"
              className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                isGroupOpen ? 'rotate-180' : ''
              } ${active ? 'text-blue-600' : 'text-slate-400'}`}
            />
          )}
        </button>

        {hasMultipleChildren && isGroupOpen && (
          <div className="ml-3.5 pl-2.5 border-l border-slate-200/90 space-y-0.5">
            {children.map((child) => {
              const ChildIcon = child.icon;
              const childActive = isChildActive(child.id);
              return (
                <button
                  key={child.id}
                  type="button"
                  data-testid={child.testId}
                  onClick={() => handleSelectNavChild(child.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] transition-colors cursor-pointer text-left ${
                    childActive
                      ? 'bg-blue-50 text-blue-600 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-normal'
                  }`}
                >
                  <ChildIcon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      childActive ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{child.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* PC Collapsible/Expandable Sidebar (74px collapsed <-> 244px expanded) */}
      <aside
        data-sidebar-rail="true"
        data-sidebar-collapsed={String(isCollapsed)}
        aria-label="Thanh điều hướng chính"
        className={`no-print hidden md:flex flex-col shrink-0 bg-white border-r border-slate-200 select-none z-40 transition-[width] duration-200 ease-out overflow-hidden ${
          isCollapsed ? 'w-[74px]' : 'w-[244px]'
        }`}
      >
        {/* Brand Logo Header (h-12 = 48px aligned with AppTopBar) */}
        <div
          data-testid="sidebar-brand-header"
          className={`h-12 shrink-0 border-b border-slate-200 flex items-center ${
            isCollapsed ? 'justify-center px-2' : 'justify-start px-3 gap-2'
          }`}
        >
          <button
            type="button"
            onClick={handleBrandClick}
            title="Quản lý nhân sự"
            aria-label="Trang chủ Quản lý nhân sự"
            className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
          >
            <span className="w-8 h-8 rounded-xl overflow-hidden border border-slate-200 bg-blue-50 flex items-center justify-center shadow-2xs group-hover:border-blue-300 transition-colors shrink-0">
              <img
                src="/app-icon.svg"
                alt="Quản lý nhân sự"
                className="w-full h-full object-cover"
              />
            </span>
            {!isCollapsed && (
              <span className="text-sm font-bold text-slate-800 truncate">
                Quản lý nhân sự
              </span>
            )}
          </button>
        </div>

        {/* Navigation (Main Modules) */}
        <nav
          className={`flex-1 py-2.5 overflow-y-auto overflow-x-hidden ${
            isCollapsed ? 'px-1.5 space-y-1.5' : 'px-2.5 space-y-1.5'
          }`}
        >
          {mainNavItems.map((item) =>
            isCollapsed
              ? renderRailItemButton(item)
              : renderExpandedGroup(item)
          )}
        </nav>

        {/* Bottom Pinned Settings Module */}
        {settingsNavItem && (
          <div
            className={`mt-auto pt-2 pb-3 border-t border-slate-100 shrink-0 ${
              isCollapsed ? 'px-1.5' : 'px-2.5'
            }`}
          >
            {isCollapsed
              ? renderRailItemButton(settingsNavItem)
              : renderExpandedGroup(settingsNavItem)}
          </div>
        )}
      </aside>

      {/* Desktop Flyout Popover Menu (Collapsed Rail Only) */}
      {isCollapsed &&
        activePopoverItem &&
        activePopoverItem.children &&
        activePopoverItem.children.length > 1 && (
          <div
            ref={popoverRef}
            role="menu"
            aria-label={activePopoverItem.label}
            data-testid={POPOVER_TEST_ID_MAP[activePopoverItem.id]}
            style={{ top: `${popoverTop}px` }}
            className="no-print hidden md:block fixed left-[82px] min-w-[230px] max-w-[280px] max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-100 p-2.5 z-50"
          >
            {/* Popover Header */}
            <div className="flex items-center gap-2.5 px-1.5 pt-0.5 pb-2.5 mb-1.5 border-b border-slate-100">
              <div className="bg-blue-600 text-white rounded-xl p-2 shrink-0 shadow-xs">
                <activePopoverItem.icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-800 truncate">
                  {activePopoverItem.label}
                </div>
              </div>
            </div>

            {/* Popover Sub-tabs List */}
            <div className="space-y-0.5">
              {activePopoverItem.children.map((child) => {
                const ChildIcon = child.icon;
                const active = isChildActive(child.id);
                return (
                  <button
                    key={child.id}
                    type="button"
                    role="menuitem"
                    data-testid={child.testId}
                    onClick={() => {
                      handleSelectNavChild(child.id);
                      setOpenParentId(null);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-blue-50 text-blue-600 font-medium'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-normal'
                    }`}
                  >
                    <ChildIcon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{child.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {/* Mobile Navigation Drawer (< 768px) */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng"
          data-testid="sidebar-mobile-drawer"
          className="no-print fixed inset-0 z-[70] md:hidden flex"
        >
          <div
            aria-hidden="true"
            onClick={() => onCloseMobile?.()}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full bg-white border-r border-slate-200 shadow-2xl flex flex-col">
            <div className="h-12 px-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/app-icon.svg"
                  alt="Quản lý nhân sự"
                  className="w-7 h-7 rounded-lg object-cover border border-slate-200 shrink-0"
                />
                <span className="text-sm font-bold text-slate-800 truncate">
                  Quản lý nhân sự
                </span>
              </div>
              <button
                type="button"
                onClick={() => onCloseMobile?.()}
                aria-label="Đóng menu điều hướng"
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto p-3 space-y-4">
              {visibleNavItems.map((item) => {
                const ParentIcon = item.icon;
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex items-center gap-2 px-2 py-1 text-xs font-bold uppercase tracking-wider text-slate-400">
                      <ParentIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="space-y-0.5">
                      {(item.children || []).map((child) => {
                        const ChildIcon = child.icon;
                        const active = isChildActive(child.id);
                        return (
                          <button
                            key={child.id}
                            type="button"
                            onClick={() => {
                              handleSelectNavChild(child.id);
                              onCloseMobile?.();
                            }}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer text-left ${
                              active
                                ? 'bg-blue-50 text-blue-600 font-medium'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            <ChildIcon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-blue-600' : 'text-slate-400'
                              }`}
                            />
                            <span className="truncate">{child.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="text-slate-500">Trạng thái Cloud</span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  isCloudConnected ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isCloudConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                {isCloudConnected ? 'Đã kết nối' : 'Đang kết nối lại'}
              </span>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
