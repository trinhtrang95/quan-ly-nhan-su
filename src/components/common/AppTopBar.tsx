import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Home,
  LogOut,
  Menu,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  UserPlus,
} from 'lucide-react';
import { DashboardSubTab, Employee, UserAccount } from '../../types/hr';
import {
  formatTopBarDate,
  formatTopBarTimeWithSeconds,
  getBreadcrumbForState,
  getMatchedEmployeeAvatarUrl,
  getQuickCreateActions,
  QuickCreateActionId,
  TopBarActiveModule,
} from '../../utils/appTopBarLogic';
import { StWorkSubTab } from '../../utils/stWorkLogic';
import { SettingsSubTabId } from '../../utils/routeManager';
import { THEME_CONFIG_CHANGE_EVENT } from '../../utils/themeManager';
import { usePermission } from '../../hooks/usePermission';

export interface AppTopBarProps {
  activeModule: TopBarActiveModule;
  dashboardSubTab?: DashboardSubTab;
  employeesViewMode?: 'list' | 'org_chart';
  stWorkSubTab: StWorkSubTab;
  settingsSubTab?: SettingsSubTabId;
  currentUser: UserAccount;
  employees?: Employee[];
  onQuickCreate: (actionId: QuickCreateActionId) => void;
  onNavigate?: (
    module: TopBarActiveModule,
    stWorkSubTab?: StWorkSubTab,
    dashboardSubTab?: DashboardSubTab,
    employeesViewMode?: 'list' | 'org_chart',
    settingsSubTab?: SettingsSubTabId
  ) => void;
  onOpenMobileMenu?: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onLogoutClick: () => void;
}

type OpenMenuType = 'quick' | 'notif' | 'account' | null;

const ACTION_ICONS: Record<
  QuickCreateActionId,
  React.FC<{ className?: string }>
> = {
  add_employee: UserPlus,
  add_leave: CalendarPlus,
  add_overtime: Clock,
  add_st_product: PackageCheck,
  add_st_request: ClipboardList,
};

export const AppTopBar: React.FC<AppTopBarProps> = ({
  activeModule,
  dashboardSubTab = 'overview',
  employeesViewMode = 'list',
  stWorkSubTab,
  settingsSubTab = 'company_info',
  currentUser,
  employees = [],
  onQuickCreate,
  onNavigate,
  onOpenMobileMenu,
  sidebarCollapsed = true,
  onToggleSidebar,
  onLogoutClick,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const { activeRoleName } = usePermission(currentUser);
  const [openMenu, setOpenMenu] = useState<OpenMenuType>(null);
  const [now, setNow] = useState(() => new Date());
  const [themeRevision, setThemeRevision] = useState(0);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleThemeUpdate = () => {
      setThemeRevision((prev) => prev + 1);
    };
    window.addEventListener(THEME_CONFIG_CHANGE_EVENT, handleThemeUpdate);
    return () => {
      window.removeEventListener(THEME_CONFIG_CHANGE_EVENT, handleThemeUpdate);
    };
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (ev: MouseEvent) => {
      const target = ev.target as Node;
      const activeContainer =
        openMenu === 'quick'
          ? quickMenuRef.current
          : openMenu === 'notif'
            ? notifRef.current
            : accountMenuRef.current;
      if (activeContainer && !activeContainer.contains(target)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const breadcrumb = useMemo(
    () =>
      getBreadcrumbForState(
        activeModule,
        stWorkSubTab,
        dashboardSubTab,
        employeesViewMode,
        settingsSubTab
      ),
    [activeModule, stWorkSubTab, dashboardSubTab, employeesViewMode, settingsSubTab]
  );

  const quickActions = useMemo(
    () => getQuickCreateActions(isAdmin),
    [isAdmin]
  );
  const formattedDate = useMemo(
    () => formatTopBarDate(now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, themeRevision]
  );
  const formattedTime = useMemo(
    () => formatTopBarTimeWithSeconds(now),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, themeRevision]
  );

  const matchedAvatarUrl = useMemo(
    () => getMatchedEmployeeAvatarUrl(currentUser, employees),
    [currentUser, employees]
  );

  useEffect(() => {
    setAvatarLoadError(false);
  }, [matchedAvatarUrl]);

  const userInitials = useMemo(() => {
    const parts = (currentUser.fullName || 'U').trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
    }
    return (parts[0] || 'U').slice(0, 2).toUpperCase();
  }, [currentUser.fullName]);

  const showAvatarImage = Boolean(matchedAvatarUrl) && !avatarLoadError;

  const toggleMenu = (target: Exclude<OpenMenuType, null>) => {
    setOpenMenu((prev) => (prev === target ? null : target));
  };

  return (
    <header
      data-testid="app-top-bar"
      className="no-print relative z-50 h-12 w-full bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0"
    >
      {/* Left: Desktop Sidebar Toggle + Mobile Drawer Button + Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        {onToggleSidebar && (
          <button
            type="button"
            data-testid="topbar-sidebar-toggle-btn"
            onClick={() => {
              setOpenMenu(null);
              onToggleSidebar();
            }}
            title={sidebarCollapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
            aria-label={sidebarCollapsed ? 'Mở rộng sidebar' : 'Thu gọn sidebar'}
            aria-expanded={!sidebarCollapsed}
            className="hidden md:inline-flex w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-600 hover:text-[#14539E] items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
        {onOpenMobileMenu && (
          <button
            type="button"
            data-testid="topbar-mobile-menu-btn"
            aria-label="Mở menu điều hướng"
            onClick={() => {
              setOpenMenu(null);
              onOpenMobileMenu();
            }}
            className="md:hidden w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <nav
          aria-label="Đường dẫn trang hiện tại"
          data-testid="topbar-breadcrumb"
          className="flex items-center gap-1.5 min-w-0 text-xs"
        >
        {breadcrumb.current ? (
          <>
            <button
              type="button"
              data-testid="topbar-breadcrumb-home"
              onClick={() => {
                setOpenMenu(null);
                onNavigate?.('dashboard', undefined, 'overview');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#14539E] px-1.5 py-1 rounded-md hover:bg-slate-100/80 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 shrink-0" />
              <span>{breadcrumb.parent}</span>
            </button>

            <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />

            {breadcrumb.middle && (
              <>
                <button
                  type="button"
                  data-testid="topbar-breadcrumb-middle"
                  onClick={() => {
                    setOpenMenu(null);
                    if (activeModule === 'settings') {
                      onNavigate?.('settings', undefined, undefined, undefined, 'company_info');
                    } else {
                      onNavigate?.('employees', undefined, undefined, 'list');
                    }
                  }}
                  className="inline-flex items-center text-xs font-medium text-slate-500 hover:text-[#14539E] px-1.5 py-1 rounded-md hover:bg-slate-100/80 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                >
                  {breadcrumb.middle}
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </>
            )}

            <span
              data-testid="topbar-breadcrumb-current"
              className="px-2.5 py-1 rounded-md bg-slate-100 text-[#14539E] font-bold text-xs truncate whitespace-nowrap"
            >
              {breadcrumb.current}
            </span>
          </>
        ) : (
          <button
            type="button"
            data-testid="topbar-breadcrumb-home"
            onClick={() => {
              setOpenMenu(null);
              onNavigate?.('dashboard', undefined, 'overview');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#14539E] text-white font-bold text-xs whitespace-nowrap cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 shrink-0" />
            <span>{breadcrumb.parent}</span>
          </button>
        )}
        </nav>
      </div>

      {/* Right: + Tạo nhanh Dropdown, Live Date+Clock Pill, Notification Bell, 2-line Account Dropdown */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* + Tạo nhanh Dropdown */}
        <div className="relative" ref={quickMenuRef}>
          <button
            type="button"
            data-testid="topbar-quick-create-btn"
            onClick={() => toggleMenu('quick')}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'quick'}
            className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Tạo nhanh</span>
            <ChevronDown className="w-3.5 h-3.5 text-blue-100 shrink-0" />
          </button>

          {openMenu === 'quick' && (
            <div
              role="menu"
              data-testid="topbar-quick-create-menu"
              className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-[60]"
            >
              {quickActions.map((item) => {
                const Icon = ACTION_ICONS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    data-testid={`quick-create-${item.id}`}
                    onClick={() => {
                      setOpenMenu(null);
                      onQuickCreate(item.id);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 hover:text-[#14539E] flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#14539E] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Date & Clock Pill */}
        <div
          data-testid="topbar-live-clock"
          className="hidden lg:inline-flex items-center gap-2 h-8 pl-2 pr-1 rounded-lg border border-slate-200 bg-white shadow-2xs shrink-0"
        >
          <span className="w-6 h-6 rounded-md bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
            <Clock className="w-3.5 h-3.5" />
          </span>
          <span
            data-testid="topbar-live-date"
            className="text-xs font-medium text-slate-600 whitespace-nowrap"
          >
            {formattedDate}
          </span>
          <span
            data-testid="topbar-live-time"
            className="px-2 py-0.5 rounded-md bg-blue-50/90 border border-blue-200/80 font-mono text-xs font-bold text-[#14539E] tabular-nums whitespace-nowrap"
          >
            {formattedTime}
          </span>
        </div>

        {/* Notification Bell + Popover */}
        <div className="relative shrink-0" ref={notifRef}>
          <button
            type="button"
            data-testid="topbar-notification-btn"
            aria-label="Thông báo"
            aria-expanded={openMenu === 'notif'}
            onClick={() => toggleMenu('notif')}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 relative flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Bell className="w-4 h-4" />
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white absolute top-1.5 right-1.5"
            />
          </button>

          {openMenu === 'notif' && (
            <div
              role="dialog"
              aria-label="Thông báo"
              data-testid="topbar-notification-popover"
              className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-xl p-3 z-[60]"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 mb-1">
                <Bell className="w-3.5 h-3.5 text-[#14539E]" />
                <span>Thông báo</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Tính năng thông báo đang được phát triển
              </p>
            </div>
          )}
        </div>

        {/* Account Trigger (Rounded Square Avatar + 2-Line Info + Dropdown Logout) */}
        <div className="relative pl-1.5 border-l border-slate-200 shrink-0" ref={accountMenuRef}>
          <button
            type="button"
            data-testid="topbar-account-btn"
            aria-haspopup="menu"
            aria-expanded={openMenu === 'account'}
            onClick={() => toggleMenu('account')}
            className="flex items-center gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center justify-center relative shrink-0">
              {showAvatarImage && matchedAvatarUrl ? (
                <img
                  src={matchedAvatarUrl}
                  alt={currentUser.fullName}
                  referrerPolicy="no-referrer"
                  data-testid="topbar-user-avatar-img"
                  onError={() => setAvatarLoadError(true)}
                  className="w-full h-full object-cover rounded-lg"
                />
              ) : (
                <span data-testid="topbar-user-avatar-initials">{userInitials}</span>
              )}
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white absolute -bottom-0.5 -right-0.5"
              />
            </div>

            <div className="hidden sm:flex flex-col items-start text-left min-w-0">
              <span
                data-testid="topbar-user-name"
                className="text-xs font-bold text-slate-900 leading-tight truncate max-w-[150px]"
              >
                {currentUser.fullName}
              </span>
              <span
                data-testid="topbar-user-role"
                className="text-[11px] text-slate-500 leading-tight truncate max-w-[150px]"
              >
                {isAdmin ? 'Admin' : activeRoleName}
              </span>
            </div>

            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>

          {openMenu === 'account' && (
            <div
              role="menu"
              data-testid="topbar-account-menu"
              className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-[60]"
            >
              <div className="px-3 py-2 border-b border-slate-100">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {currentUser.fullName}
                </div>
                <div className="text-[11px] text-slate-500">
                  {activeRoleName}
                </div>
              </div>
              <button
                type="button"
                role="menuitem"
                data-testid="topbar-logout-btn"
                onClick={() => {
                  setOpenMenu(null);
                  onLogoutClick();
                }}
                className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors cursor-pointer mt-0.5"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
