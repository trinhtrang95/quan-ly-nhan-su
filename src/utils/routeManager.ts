import { useEffect } from 'react';
import { ActiveModule as BaseActiveModule, DashboardSubTab } from '../types/hr';
import { LeaveSubTab, ReportSubTab } from '../components/Sidebar';
import { StWorkSubTab } from './stWorkLogic';

export type ActiveModule = BaseActiveModule | 'overtime';
export type EmployeesViewMode = 'list' | 'org_chart';
export type SettingsSubTabId = 'company_info' | 'security_config' | 'appearance';

export interface RouteState {
  module: ActiveModule;
  dashboardSubTab: DashboardSubTab;
  employeesViewMode: EmployeesViewMode;
  leaveSubTab: LeaveSubTab;
  reportSubTab: ReportSubTab;
  stWorkSubTab: StWorkSubTab;
  settingsSubTab: SettingsSubTabId;
}

function defaultRouteBase(): Omit<RouteState, 'module'> {
  return {
    dashboardSubTab: 'overview',
    employeesViewMode: 'list',
    leaveSubTab: 'leave_requests',
    reportSubTab: 'monthly_summary',
    stWorkSubTab: 'overview',
    settingsSubTab: 'company_info',
  };
}

/**
 * Lớp quản lý định tuyến (OOP Service) tách biệt hoàn toàn khỏi giao diện App.tsx
 * theo nguyên tắc Single Responsibility Principle (SRP).
 */
export class HRRouteManager {
  static resolveFromPathname(pathname: string): RouteState {
    const clean = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
    const base = defaultRouteBase();

    if (clean === '/kpi-bo-phan') {
      return { ...base, module: 'dashboard', dashboardSubTab: 'department_kpi' };
    }
    if (clean === '/so-do-to-chuc') {
      return { ...base, module: 'employees', employeesViewMode: 'org_chart' };
    }
    if (clean === '/danh-sach-nhan-su' || clean === '/nhan-su') {
      return { ...base, module: 'employees', employeesViewMode: 'list' };
    }
    if (clean === '/don-nghi') {
      return { ...base, module: 'leave_logs' };
    }
    if (clean === '/quy-phep-nam') {
      return { ...base, module: 'annual_report', reportSubTab: 'leave_fund' };
    }
    if (clean === '/bao-cao-tang-ca' || clean === '/gio-tang-ca') {
      return { ...base, module: 'annual_report', reportSubTab: 'overtime_hours' };
    }
    if (clean === '/bao-cao-tong-hop' || clean === '/bao-cao-thang') {
      return { ...base, module: 'annual_report', reportSubTab: 'monthly_summary' };
    }
    if (clean === '/bao-cao-nam') {
      return { ...base, module: 'annual_report', reportSubTab: 'annual_matrix' };
    }
    if (clean === '/tang-ca') {
      return { ...base, module: 'overtime' };
    }
    if (clean === '/thiet-lap-chung') {
      return { ...base, module: 'general_settings' };
    }
    if (clean === '/quan-ly-cong-viec-st' || clean === '/st-tong-quan') {
      return { ...base, module: 'st_work', stWorkSubTab: 'overview' };
    }
    if (clean === '/st-danh-muc-san-pham') {
      return { ...base, module: 'st_work', stWorkSubTab: 'products_catalog' };
    }
    if (clean === '/st-don-gia-moi' || clean === '/st-ma-hang') {
      return { ...base, module: 'st_work', stWorkSubTab: 'new_products' };
    }
    if (clean === '/st-dieu-chinh-don-gia') {
      return { ...base, module: 'st_work', stWorkSubTab: 'price_adjustments' };
    }
    if (clean === '/st-phieu-yeu-cau') {
      return { ...base, module: 'st_work', stWorkSubTab: 'change_requests' };
    }
    if (clean === '/st-bao-gia') {
      return { ...base, module: 'st_work', stWorkSubTab: 'customer_quotes' };
    }
    if (clean === '/st-bao-cao') {
      return { ...base, module: 'st_work', stWorkSubTab: 'reports' };
    }
    if (
      clean === '/cai-dat' ||
      clean === '/he-thong' ||
      clean === '/cai-dat-thong-tin-cong-ty'
    ) {
      return { ...base, module: 'settings', settingsSubTab: 'company_info' };
    }
    if (clean === '/cai-dat-bao-mat-cau-hinh') {
      return { ...base, module: 'settings', settingsSubTab: 'security_config' };
    }
    if (clean === '/cai-dat-giao-dien') {
      return { ...base, module: 'settings', settingsSubTab: 'appearance' };
    }
    return { ...base, module: 'dashboard' };
  }

  static getPathnameForState(
    module: ActiveModule,
    _leaveSubTab: LeaveSubTab,
    reportSubTab?: ReportSubTab,
    stWorkSubTab?: StWorkSubTab,
    dashboardSubTab?: DashboardSubTab,
    employeesViewMode?: EmployeesViewMode,
    settingsSubTab?: SettingsSubTabId
  ): string {
    if (module === 'dashboard') {
      return dashboardSubTab === 'department_kpi' ? '/kpi-bo-phan' : '/';
    }
    if (module === 'org_chart') return '/danh-sach-nhan-su';
    if (module === 'employees') {
      return employeesViewMode === 'org_chart'
        ? '/so-do-to-chuc'
        : '/danh-sach-nhan-su';
    }
    if (module === 'leave_logs') return '/don-nghi';
    if (module === 'annual_report') {
      if (reportSubTab === 'leave_fund') return '/quy-phep-nam';
      if (reportSubTab === 'overtime_hours') return '/bao-cao-tang-ca';
      if (reportSubTab === 'annual_matrix') return '/bao-cao-nam';
      return '/bao-cao-tong-hop';
    }
    if (module === 'overtime') return '/tang-ca';
    if (module === 'general_settings') return '/thiet-lap-chung';
    if (module === 'st_work') {
      if (stWorkSubTab === 'products_catalog') return '/st-danh-muc-san-pham';
      if (stWorkSubTab === 'new_products') return '/st-don-gia-moi';
      if (stWorkSubTab === 'price_adjustments') return '/st-dieu-chinh-don-gia';
      if (stWorkSubTab === 'change_requests') return '/st-phieu-yeu-cau';
      if (stWorkSubTab === 'customer_quotes') return '/st-bao-gia';
      if (stWorkSubTab === 'reports') return '/st-bao-cao';
      return '/quan-ly-cong-viec-st';
    }
    if (module === 'settings') {
      if (settingsSubTab === 'security_config') return '/cai-dat-bao-mat-cau-hinh';
      if (settingsSubTab === 'appearance') return '/cai-dat-giao-dien';
      return '/cai-dat-thong-tin-cong-ty';
    }
    return '/';
  }
}

/**
 * Custom Hook đồng bộ hai chiều giữa State phân hệ ERP và URL trình duyệt
 */
export function useHRRouteSync(
  activeModule: ActiveModule,
  leaveSubTab: LeaveSubTab,
  reportSubTab: ReportSubTab,
  stWorkSubTab: StWorkSubTab,
  dashboardSubTab: DashboardSubTab,
  employeesViewMode: EmployeesViewMode,
  settingsSubTab: SettingsSubTabId,
  onRouteChanged: (state: RouteState) => void
): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const targetPath = HRRouteManager.getPathnameForState(
      activeModule,
      leaveSubTab,
      reportSubTab,
      stWorkSubTab,
      dashboardSubTab,
      employeesViewMode,
      settingsSubTab
    );
    if (window.location.pathname !== targetPath) {
      window.history.replaceState(
        null,
        '',
        `${targetPath}${window.location.search}${window.location.hash}`
      );
    }
  }, [
    activeModule,
    leaveSubTab,
    reportSubTab,
    stWorkSubTab,
    dashboardSubTab,
    employeesViewMode,
    settingsSubTab,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const resolved = HRRouteManager.resolveFromPathname(
        window.location.pathname
      );
      onRouteChanged(resolved);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [onRouteChanged]);
}
