import { ActiveModule as BaseActiveModule } from '../types/hr';
import { StWorkSubTab } from './stWorkLogic';

export type TopBarActiveModule = BaseActiveModule | 'overtime';

export interface BreadcrumbTrail {
  parent: string;
  current: string;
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
  change_requests: 'Phiếu yêu cầu',
  customer_quotes: 'Báo giá khách hàng',
  reports: 'Báo cáo ST',
};

export function getBreadcrumbForState(
  activeModule: TopBarActiveModule,
  stWorkSubTab: StWorkSubTab = 'overview'
): BreadcrumbTrail {
  switch (activeModule) {
    case 'dashboard':
      return { parent: 'Trang chủ', current: 'Tổng quan hệ thống' };
    case 'org_chart':
      return { parent: 'Nhân sự', current: 'Sơ đồ tổ chức' };
    case 'employees':
      return { parent: 'Nhân sự', current: 'Danh sách nhân sự' };
    case 'leave_logs':
      return { parent: 'Nhân sự', current: 'Đơn nghỉ' };
    case 'overtime':
      return { parent: 'Nhân sự', current: 'Tăng ca' };
    case 'annual_report':
      return { parent: 'Nhân sự', current: 'Báo cáo tổng hợp' };
    case 'general_settings':
      return { parent: 'Nhân sự', current: 'Thiết lập chung' };
    case 'st_work':
      return {
        parent: 'Quản lý công việc ST',
        current: ST_SUBTAB_LABELS[stWorkSubTab] || 'Tổng quan ST',
      };
    case 'settings':
      return { parent: 'Hệ thống', current: 'Cài đặt & Quản trị dữ liệu' };
    default:
      return { parent: 'Trang chủ', current: 'Tổng quan hệ thống' };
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

export function formatTopBarDateTime(date: Date): string {
  const dayLabel = WEEKDAY_LABELS_SHORT[date.getDay()] || 'Thứ 2';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dayLabel}, ${dd}/${mm}/${yyyy} • ${hh}:${min}`;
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
