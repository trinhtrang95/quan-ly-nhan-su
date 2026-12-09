export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve';

export type PermissionScope = 'company' | 'group' | 'self';

export interface PermissionActionMeta {
  key: PermissionAction;
  label: string;
  shortLabel: string;
}

export interface PermissionScopeMeta {
  key: PermissionScope;
  label: string;
}

export interface ResourceItem {
  key: string;
  label: string;
  description?: string;
  actions: PermissionAction[];
  supportsScope: boolean;
}

export interface SubGroup {
  key: string;
  label: string;
  resources: ResourceItem[];
}

export interface ModuleConfig {
  key: string;
  label: string;
  description?: string;
  subGroups: SubGroup[];
}

export const ALL_PERMISSION_ACTIONS: ReadonlyArray<PermissionActionMeta> = [
  { key: 'view', label: 'Xem', shortLabel: 'Xem' },
  { key: 'create', label: 'Thêm mới', shortLabel: 'Thêm' },
  { key: 'edit', label: 'Chỉnh sửa', shortLabel: 'Sửa' },
  { key: 'delete', label: 'Xóa dữ liệu', shortLabel: 'Xóa' },
  { key: 'approve', label: 'Phê duyệt', shortLabel: 'Duyệt' },
];

export const PERMISSION_SCOPES: ReadonlyArray<PermissionScopeMeta> = [
  { key: 'company', label: 'Toàn công ty' },
  { key: 'group', label: 'Chỉ nhóm của mình' },
  { key: 'self', label: 'Chỉ cá nhân' },
];

/**
 * Dynamic 3-level RBAC Module Registry (Module -> SubGroup -> ResourceItem).
 * Adding a new module, sub-group, or resource here automatically extends
 * both the permission tree and action matrix UI without code changes.
 */
export const PERMISSIONS_REGISTRY: ReadonlyArray<ModuleConfig> = [
  {
    key: 'dashboard',
    label: 'TRANG CHỦ',
    description: 'Tổng hợp số liệu điều hành và KPI bộ phận',
    subGroups: [
      {
        key: 'dashboard.main',
        label: 'Tổng quan & Chỉ số',
        resources: [
          {
            key: 'dashboard.overview',
            label: 'Tổng quan hệ thống',
            description: 'Xem quân số, biến động nghỉ phép và cảnh báo hàng ngày',
            actions: ['view'],
            supportsScope: true,
          },
          {
            key: 'dashboard.kpi',
            label: 'KPI Bộ phận',
            description: 'Theo dõi và hiệu chỉnh chỉ tiêu KPI từng nhóm',
            actions: ['view', 'edit'],
            supportsScope: true,
          },
        ],
      },
    ],
  },
  {
    key: 'hr',
    label: 'NHÂN SỰ',
    description: 'Quản lý hồ sơ nhân viên, đơn nghỉ, tăng ca và báo cáo',
    subGroups: [
      {
        key: 'hr.operations',
        label: 'Hồ sơ & Chấm công',
        resources: [
          {
            key: 'hr.employees',
            label: 'Danh sách nhân sự',
            description: 'Hồ sơ nhân viên, sơ đồ tổ chức và trạng thái công tác',
            actions: ['view', 'create', 'edit', 'delete'],
            supportsScope: true,
          },
          {
            key: 'hr.leave_logs',
            label: 'Đơn nghỉ',
            description: 'Đơn xin nghỉ phép, đi muộn/về sớm và lịch nghỉ',
            actions: ['view', 'create', 'edit', 'delete', 'approve'],
            supportsScope: true,
          },
          {
            key: 'hr.overtime',
            label: 'Tăng ca',
            description: 'Phiếu đăng ký tăng ca, phát sinh hôm trước và xuất biểu mẫu',
            actions: ['view', 'create', 'edit', 'delete', 'approve'],
            supportsScope: true,
          },
          {
            key: 'hr.glossary',
            label: 'Từ điển tăng ca (Việt - Hàn)',
            description: 'Quản lý cặp lý do tăng ca song ngữ Việt - Hàn',
            actions: ['view', 'create', 'edit', 'delete'],
            supportsScope: false,
          },
        ],
      },
      {
        key: 'hr.reporting_setup',
        label: 'Báo cáo & Thiết lập',
        resources: [
          {
            key: 'hr.reports',
            label: 'Báo cáo tổng hợp',
            description: 'Tổng hợp công tháng, tồn phép năm và đối chiếu dữ liệu',
            actions: ['view'],
            supportsScope: true,
          },
          {
            key: 'hr.general_setup',
            label: 'Thiết lập chung',
            description: 'Ca làm việc, lịch nghỉ lễ, quy định tăng ca và ký hiệu công',
            actions: ['view', 'edit'],
            supportsScope: false,
          },
        ],
      },
    ],
  },
  {
    key: 'st',
    label: 'QUẢN LÝ CÔNG VIỆC ST',
    description: 'Quản lý sản phẩm, đơn giá mới, phiếu yêu cầu và báo giá ST',
    subGroups: [
      {
        key: 'st.workflow',
        label: 'Nghiệp vụ ST',
        resources: [
          {
            key: 'st.overview',
            label: 'Tổng quan ST',
            description: 'Bảng điều hành tiến độ và công việc ST',
            actions: ['view'],
            supportsScope: true,
          },
          {
            key: 'st.products',
            label: 'Danh mục sản phẩm',
            description: 'Quản lý danh mục sản phẩm, khách hàng và line sản xuất',
            actions: ['view', 'create', 'edit', 'delete'],
            supportsScope: false,
          },
          {
            key: 'st.new_products',
            label: 'Đơn giá mới',
            description: 'Lập, cập nhật và phê duyệt đơn giá ST sản phẩm mới',
            actions: ['view', 'create', 'edit', 'delete', 'approve'],
            supportsScope: true,
          },
          {
            key: 'st.price_adjustments',
            label: 'Điều chỉnh đơn giá',
            description: 'Quản lý thay đổi và điều chỉnh đơn giá ST từ phiên bản A2 trở lên',
            actions: ['view', 'create', 'edit', 'delete', 'approve'],
            supportsScope: true,
          },
          {
            key: 'st.requests',
            label: 'Phiếu yêu cầu',
            description: 'Tiếp nhận, xử lý và duyệt phiếu yêu cầu thay đổi ST',
            actions: ['view', 'create', 'edit', 'delete', 'approve'],
            supportsScope: true,
          },
          {
            key: 'st.quotes',
            label: 'Báo giá khách hàng',
            description: 'Lập và phê duyệt báo giá khách hàng',
            actions: ['view', 'create', 'edit', 'delete', 'approve'],
            supportsScope: true,
          },
          {
            key: 'st.reports',
            label: 'Báo cáo ST',
            description: 'Thống kê sản lượng và hiệu suất xử lý ST',
            actions: ['view'],
            supportsScope: true,
          },
        ],
      },
    ],
  },
  {
    key: 'sys',
    label: 'HỆ THỐNG / CÀI ĐẶT',
    description: 'Cấu hình đơn vị, bảo mật tài khoản, phân quyền và giao diện',
    subGroups: [
      {
        key: 'sys.admin',
        label: 'Quản trị hệ thống',
        resources: [
          {
            key: 'sys.company_info',
            label: 'Thông tin công ty',
            description: 'Đơn vị, bộ phận, nhóm & quỹ phép, chức danh',
            actions: ['view', 'create', 'edit', 'delete'],
            supportsScope: false,
          },
          {
            key: 'sys.security_config',
            label: 'Bảo mật và cấu hình',
            description: 'Tài khoản, phân quyền RBAC, AI, R2, nhật ký và sao lưu',
            actions: ['view', 'create', 'edit', 'delete'],
            supportsScope: false,
          },
          {
            key: 'sys.appearance',
            label: 'Giao diện & Hiển thị',
            description: 'Chủ đề sáng/tối, màu sắc, định dạng ngày giờ và số',
            actions: ['view', 'edit'],
            supportsScope: false,
          },
        ],
      },
    ],
  },
];

export interface FlattenedResourceEntry {
  moduleKey: string;
  moduleLabel: string;
  subGroupKey: string;
  subGroupLabel: string;
  resource: ResourceItem;
}

export function getAllResources(
  registry: ReadonlyArray<ModuleConfig> = PERMISSIONS_REGISTRY
): FlattenedResourceEntry[] {
  const result: FlattenedResourceEntry[] = [];
  for (const mod of registry) {
    for (const sub of mod.subGroups) {
      for (const res of sub.resources) {
        result.push({
          moduleKey: mod.key,
          moduleLabel: mod.label,
          subGroupKey: sub.key,
          subGroupLabel: sub.label,
          resource: res,
        });
      }
    }
  }
  return result;
}

export function findResourceByKey(
  resourceKey: string,
  registry: ReadonlyArray<ModuleConfig> = PERMISSIONS_REGISTRY
): FlattenedResourceEntry | undefined {
  for (const mod of registry) {
    for (const sub of mod.subGroups) {
      for (const res of sub.resources) {
        if (res.key === resourceKey) {
          return {
            moduleKey: mod.key,
            moduleLabel: mod.label,
            subGroupKey: sub.key,
            subGroupLabel: sub.label,
            resource: res,
          };
        }
      }
    }
  }
  return undefined;
}
