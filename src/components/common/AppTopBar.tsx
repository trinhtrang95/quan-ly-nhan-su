import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  LogOut,
  PackageCheck,
  Plus,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { UserAccount } from '../../types/hr';
import {
  formatTopBarDateTime,
  getBreadcrumbForState,
  getQuickCreateActions,
  QuickCreateActionId,
  TopBarActiveModule,
} from '../../utils/appTopBarLogic';
import { StWorkSubTab } from '../../utils/stWorkLogic';

export interface AppTopBarProps {
  activeModule: TopBarActiveModule;
  stWorkSubTab: StWorkSubTab;
  currentUser: UserAccount;
  onQuickCreate: (actionId: QuickCreateActionId) => void;
  onLogoutClick: () => void;
}

const ACTION_ICONS: Record<QuickCreateActionId, React.FC<{ className?: string }>> = {
  add_employee: UserPlus,
  add_leave: CalendarPlus,
  add_overtime: Clock,
  add_st_product: PackageCheck,
  add_st_request: ClipboardList,
};

export const AppTopBar: React.FC<AppTopBarProps> = ({
  activeModule,
  stWorkSubTab,
  currentUser,
  onQuickCreate,
  onLogoutClick,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const quickMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isQuickOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (
        quickMenuRef.current &&
        !quickMenuRef.current.contains(ev.target as Node)
      ) {
        setIsQuickOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsQuickOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isQuickOpen]);

  const breadcrumb = useMemo(
    () => getBreadcrumbForState(activeModule, stWorkSubTab),
    [activeModule, stWorkSubTab]
  );

  const quickActions = useMemo(() => getQuickCreateActions(isAdmin), [isAdmin]);
  const formattedClock = useMemo(() => formatTopBarDateTime(now), [now]);

  const userInitials = useMemo(() => {
    const parts = (currentUser.fullName || 'U').trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
    }
    return (parts[0] || 'U').slice(0, 2).toUpperCase();
  }, [currentUser.fullName]);

  return (
    <header
      data-testid="app-top-bar"
      className="no-print h-12 w-full bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-3 shrink-0 z-30"
    >
      {/* Left: Dynamic Breadcrumb */}
      <nav
        aria-label="Đường dẫn trang hiện tại"
        data-testid="topbar-breadcrumb"
        className="flex items-center gap-1.5 min-w-0 text-xs sm:text-[13px]"
      >
        <span className="font-medium text-slate-500 truncate whitespace-nowrap">
          {breadcrumb.parent}
        </span>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span className="font-bold text-slate-900 truncate whitespace-nowrap">
          {breadcrumb.current}
        </span>
      </nav>

      {/* Right: + Tạo nhanh Dropdown, Live Clock, Logged-in Account & Logout */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* + Tạo nhanh Dropdown */}
        <div className="relative" ref={quickMenuRef}>
          <button
            type="button"
            data-testid="topbar-quick-create-btn"
            onClick={() => setIsQuickOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={isQuickOpen}
            className="h-8 px-2.5 sm:px-3 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Tạo nhanh</span>
            <ChevronDown className="w-3.5 h-3.5 text-blue-100 shrink-0" />
          </button>

          {isQuickOpen && (
            <div
              role="menu"
              data-testid="topbar-quick-create-menu"
              className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-50"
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
                      setIsQuickOpen(false);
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

        {/* Live Date & Time */}
        <div
          data-testid="topbar-live-clock"
          className="hidden lg:flex items-center gap-1.5 pl-2 border-l border-slate-200 text-xs font-mono font-medium text-slate-600 tabular-nums whitespace-nowrap"
        >
          <span>{formattedClock}</span>
        </div>

        {/* Logged-in Account & Quick Logout */}
        <div className="flex items-center gap-2 pl-2 border-l border-slate-200">
          <div className="w-7 h-7 rounded-full bg-[#14539E]/10 border border-[#14539E]/20 text-[#14539E] flex items-center justify-center text-[11px] font-bold shrink-0">
            {userInitials}
          </div>
          <div className="hidden sm:flex items-center gap-1.5 min-w-0">
            <span
              data-testid="topbar-user-name"
              className="text-xs font-bold text-slate-800 truncate max-w-[140px]"
            >
              {currentUser.fullName}
            </span>
            <span className="text-slate-300 text-xs">•</span>
            <span
              data-testid="topbar-user-role"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#14539E] whitespace-nowrap"
            >
              {isAdmin ? (
                <ShieldCheck className="w-3 h-3 shrink-0" />
              ) : (
                <UserCheck className="w-3 h-3 shrink-0" />
              )}
              <span>{isAdmin ? 'Admin' : 'User'}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onLogoutClick}
            data-testid="topbar-logout-btn"
            aria-label="Đăng xuất phiên làm việc"
            title="Đăng xuất"
            className="h-7 w-7 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
