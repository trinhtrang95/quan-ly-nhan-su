import {
  getAllResources,
  PermissionAction,
  PermissionScope,
  PERMISSIONS_REGISTRY,
  ResourceItem,
} from '../config/permissionsRegistry';
import { getSupabaseClient } from '../services/supabaseClient';

export const RBAC_STORAGE_KEY = 'hr_pro_rbac_config_v1';
export const RBAC_CONFIG_CHANGED_EVENT = 'hr-rbac-config-changed';
const SUPABASE_RBAC_SETTING_KEY = 'rbac_config_v1';

let supabaseAppSettingsUnavailable = false;

export interface RoleDefinition {
  id: string;
  name: string;
  description?: string;
  isSystem?: boolean;
}

export interface ResourcePermissionGrant {
  actions: Partial<Record<PermissionAction, boolean>>;
  scope: PermissionScope;
}

/**
 * rolePermissions[roleId][resourceKey] = { actions, scope }
 */
export type RolePermissionsMap = Record<
  string,
  Record<string, ResourcePermissionGrant>
>;

export interface RBACConfig {
  version: number;
  updatedAt: string;
  roles: RoleDefinition[];
  rolePermissions: RolePermissionsMap;
}

export const DEFAULT_ROLES: RoleDefinition[] = [
  {
    id: 'admin',
    name: 'Quản trị viên (Admin)',
    description: 'Toàn quyền truy cập, cấu hình hệ thống và phân quyền',
    isSystem: true,
  },
  {
    id: 'group_leader',
    name: 'Trưởng nhóm / Tổ trưởng',
    description: 'Quản lý nhân sự, duyệt đơn nghỉ và tăng ca trong nhóm phụ trách',
    isSystem: true,
  },
  {
    id: 'specialist',
    name: 'Chuyên viên Nhân sự / ST',
    description: 'Vận hành nghiệp vụ nhân sự, chấm công và công việc ST',
    isSystem: true,
  },
  {
    id: 'user',
    name: 'Nhân viên xem',
    description: 'Xem thông tin tổng quan và tạo đề xuất cá nhân cơ bản',
    isSystem: true,
  },
];

function buildFullAdminGrant(resource: ResourceItem): ResourcePermissionGrant {
  const actions: Partial<Record<PermissionAction, boolean>> = {};
  for (const act of resource.actions) {
    actions[act] = true;
  }
  return {
    actions,
    scope: 'company',
  };
}

function buildDefaultGrantForRole(
  roleId: string,
  resource: ResourceItem
): ResourcePermissionGrant {
  if (roleId === 'admin') {
    return buildFullAdminGrant(resource);
  }

  const actions: Partial<Record<PermissionAction, boolean>> = {};
  const setActs = (list: PermissionAction[]) => {
    for (const a of list) {
      if (resource.actions.includes(a)) {
        actions[a] = true;
      }
    }
  };

  if (roleId === 'group_leader') {
    switch (resource.key) {
      case 'dashboard.overview':
      case 'dashboard.kpi':
      case 'hr.reports':
      case 'st.overview':
      case 'st.products':
      case 'st.reports':
        setActs(['view']);
        return { actions, scope: resource.supportsScope ? 'group' : 'company' };
      case 'hr.employees':
        setActs(['view', 'edit']);
        return { actions, scope: 'group' };
      case 'hr.leave_logs':
      case 'hr.overtime':
        setActs(['view', 'create', 'edit', 'approve']);
        return { actions, scope: 'group' };
      case 'hr.glossary':
        setActs(['view', 'create', 'edit']);
        return { actions, scope: 'company' };
      case 'st.new_products':
      case 'st.price_adjustments':
      case 'st.requests':
      case 'st.quotes':
        setActs(['view', 'create', 'edit', 'approve']);
        return { actions, scope: 'group' };
      default:
        return { actions: {}, scope: resource.supportsScope ? 'group' : 'company' };
    }
  }

  if (roleId === 'specialist') {
    switch (resource.key) {
      case 'dashboard.overview':
      case 'dashboard.kpi':
        setActs(['view']);
        return { actions, scope: 'company' };
      case 'hr.employees':
      case 'hr.leave_logs':
      case 'hr.overtime':
      case 'hr.glossary':
      case 'hr.reports':
      case 'hr.general_setup':
        setActs(resource.actions.filter((a) => a !== 'delete'));
        return { actions, scope: 'company' };
      case 'st.overview':
      case 'st.products':
      case 'st.new_products':
      case 'st.price_adjustments':
      case 'st.requests':
      case 'st.quotes':
      case 'st.reports':
        setActs(resource.actions.filter((a) => a !== 'delete'));
        return { actions, scope: 'company' };
      default:
        return { actions: {}, scope: 'company' };
    }
  }

  // 'user' or unknown default role
  switch (resource.key) {
    case 'dashboard.overview':
      setActs(['view']);
      return { actions, scope: 'group' };
    case 'hr.employees':
      setActs(['view']);
      return { actions, scope: 'group' };
    case 'hr.leave_logs':
    case 'hr.overtime':
      setActs(['view', 'create']);
      return { actions, scope: 'self' };
    case 'st.overview':
    case 'st.products':
      setActs(['view']);
      return { actions, scope: resource.supportsScope ? 'group' : 'company' };
    default:
      return { actions: {}, scope: resource.supportsScope ? 'self' : 'company' };
  }
}

export function createDefaultRBACConfig(): RBACConfig {
  const resources = getAllResources(PERMISSIONS_REGISTRY);
  const rolePermissions: RolePermissionsMap = {};

  for (const role of DEFAULT_ROLES) {
    rolePermissions[role.id] = {};
    for (const entry of resources) {
      rolePermissions[role.id][entry.resource.key] = buildDefaultGrantForRole(
        role.id,
        entry.resource
      );
    }
  }

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    roles: DEFAULT_ROLES.map((r) => ({ ...r })),
    rolePermissions,
  };
}

/**
 * Normalizes and reconciles any stored RBAC config with the latest PERMISSIONS_REGISTRY
 * so newly added modules/resources always have valid entries and 'admin' remains locked full-access.
 */
export function normalizeRBACConfig(raw: unknown): RBACConfig {
  const fallback = createDefaultRBACConfig();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const parsed = raw as Partial<RBACConfig>;
  const resources = getAllResources(PERMISSIONS_REGISTRY);

  // Merge system roles + custom roles preserving order
  const incomingRoles = Array.isArray(parsed.roles) ? parsed.roles : [];
  const roleMap = new Map<string, RoleDefinition>();

  for (const sysRole of DEFAULT_ROLES) {
    const existing = incomingRoles.find((r) => r && r.id === sysRole.id);
    roleMap.set(sysRole.id, {
      id: sysRole.id,
      name:
        existing && typeof existing.name === 'string' && existing.name.trim()
          ? existing.name.trim()
          : sysRole.name,
      description:
        existing && typeof existing.description === 'string'
          ? existing.description
          : sysRole.description,
      isSystem: true,
    });
  }

  for (const r of incomingRoles) {
    if (!r || typeof r.id !== 'string' || !r.id.trim()) continue;
    const cleanId = r.id.trim();
    if (!roleMap.has(cleanId)) {
      roleMap.set(cleanId, {
        id: cleanId,
        name:
          typeof r.name === 'string' && r.name.trim()
            ? r.name.trim()
            : cleanId,
        description:
          typeof r.description === 'string' ? r.description : undefined,
        isSystem: false,
      });
    }
  }

  const roles = Array.from(roleMap.values());
  const rawPerms =
    parsed.rolePermissions && typeof parsed.rolePermissions === 'object'
      ? parsed.rolePermissions
      : {};

  const rolePermissions: RolePermissionsMap = {};
  for (const role of roles) {
    const existingRolePerms =
      rawPerms[role.id] && typeof rawPerms[role.id] === 'object'
        ? rawPerms[role.id]
        : {};
    rolePermissions[role.id] = {};

    for (const entry of resources) {
      const res = entry.resource;
      if (role.id === 'admin') {
        rolePermissions[role.id][res.key] = buildFullAdminGrant(res);
        continue;
      }

      const defaultGrant = buildDefaultGrantForRole(role.id, res);
      const savedGrant = existingRolePerms[res.key];

      if (!savedGrant || typeof savedGrant !== 'object') {
        rolePermissions[role.id][res.key] = defaultGrant;
        continue;
      }

      const cleanActions: Partial<Record<PermissionAction, boolean>> = {};
      const savedActions =
        savedGrant.actions && typeof savedGrant.actions === 'object'
          ? savedGrant.actions
          : {};

      for (const act of res.actions) {
        if (typeof savedActions[act] === 'boolean') {
          cleanActions[act] = savedActions[act];
        }
      }

      const rawScope = savedGrant.scope;
      const cleanScope: PermissionScope = !res.supportsScope
        ? 'company'
        : rawScope === 'company' || rawScope === 'group' || rawScope === 'self'
          ? rawScope
          : defaultGrant.scope;

      rolePermissions[role.id][res.key] = {
        actions: cleanActions,
        scope: cleanScope,
      };
    }
  }

  return {
    version: 1,
    updatedAt:
      typeof parsed.updatedAt === 'string' && parsed.updatedAt
        ? parsed.updatedAt
        : fallback.updatedAt,
    roles,
    rolePermissions,
  };
}

export function loadRBACConfig(): RBACConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(RBAC_STORAGE_KEY);
      if (raw) {
        return normalizeRBACConfig(JSON.parse(raw));
      }
    }
  } catch {
    // Fallback to defaults if storage is unavailable or corrupted
  }
  return createDefaultRBACConfig();
}

export function saveRBACConfigLocalOnly(config: RBACConfig): RBACConfig {
  const normalized = normalizeRBACConfig({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RBAC_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage write quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(RBAC_CONFIG_CHANGED_EVENT, { detail: normalized })
    );
  }
  return normalized;
}

export async function saveRBACConfig(config: RBACConfig): Promise<RBACConfig> {
  const normalized = saveRBACConfigLocalOnly(config);

  // Optional non-blocking sync to Supabase `app_settings` if table exists
  if (!supabaseAppSettingsUnavailable) {
    try {
      const client = getSupabaseClient();
      const { error } = await client.from('app_settings').upsert(
        {
          key: SUPABASE_RBAC_SETTING_KEY,
          value: normalized,
          updated_at: normalized.updatedAt,
        },
        { onConflict: 'key' }
      );
      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (
          msg.includes('does not exist') ||
          msg.includes('could not find') ||
          error.code === '42P01' ||
          error.code === 'PGRST205'
        ) {
          supabaseAppSettingsUnavailable = true;
        }
      }
    } catch {
      // Silently fallback to localStorage
    }
  }

  return normalized;
}

export async function syncRBACConfigFromSupabase(): Promise<RBACConfig | null> {
  if (supabaseAppSettingsUnavailable) return null;
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('app_settings')
      .select('value, updated_at')
      .eq('key', SUPABASE_RBAC_SETTING_KEY)
      .maybeSingle();

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (
        msg.includes('does not exist') ||
        msg.includes('could not find') ||
        error.code === '42P01' ||
        error.code === 'PGRST205'
      ) {
        supabaseAppSettingsUnavailable = true;
      }
      return null;
    }

    if (data && data.value) {
      const local = loadRBACConfig();
      const remote = normalizeRBACConfig(data.value);
      const localTime = Date.parse(local.updatedAt) || 0;
      const remoteTime = Date.parse(remote.updatedAt) || 0;
      if (remoteTime >= localTime || typeof window === 'undefined') {
        return saveRBACConfigLocalOnly(remote);
      }
    }
  } catch {
    // Silent fallback
  }
  return null;
}

/**
 * Checks whether a role has permission to perform `action` on `resourceKey`.
 * Admin (`'admin'`) ALWAYS returns `true`.
 */
export function hasRolePermission(
  config: RBACConfig,
  roleId: string | undefined | null,
  resourceKey: string,
  action: PermissionAction
): boolean {
  const cleanRole = (roleId || 'user').trim() || 'user';
  if (cleanRole === 'admin') {
    return true;
  }
  const roleMap = config.rolePermissions[cleanRole];
  if (!roleMap) return false;
  const grant = roleMap[resourceKey];
  if (!grant) return false;
  return Boolean(grant.actions?.[action]);
}

/**
 * Resolves the data scope (`'company' | 'group' | 'self'`) for `roleId` on `resourceKey`.
 * Admin (`'admin'`) ALWAYS returns `'company'`.
 */
export function getRoleScope(
  config: RBACConfig,
  roleId: string | undefined | null,
  resourceKey: string
): PermissionScope {
  const cleanRole = (roleId || 'user').trim() || 'user';
  if (cleanRole === 'admin') {
    return 'company';
  }
  const roleMap = config.rolePermissions[cleanRole];
  const grant = roleMap?.[resourceKey];
  if (grant?.scope === 'company' || grant?.scope === 'group' || grant?.scope === 'self') {
    return grant.scope;
  }
  return 'self';
}

export function copyRolePermissions(
  config: RBACConfig,
  sourceRoleId: string,
  targetRoleId: string
): RBACConfig {
  if (!sourceRoleId || !targetRoleId || targetRoleId === 'admin') {
    return config;
  }
  if (sourceRoleId === targetRoleId) {
    return config;
  }
  const sourceMap = config.rolePermissions[sourceRoleId];
  if (!sourceMap) return config;

  const clonedTargetMap: Record<string, ResourcePermissionGrant> = {};
  for (const [resKey, grant] of Object.entries(sourceMap)) {
    clonedTargetMap[resKey] = {
      actions: { ...(grant.actions || {}) },
      scope: grant.scope,
    };
  }

  return normalizeRBACConfig({
    ...config,
    rolePermissions: {
      ...config.rolePermissions,
      [targetRoleId]: clonedTargetMap,
    },
  });
}

export function upsertRoleDefinition(
  config: RBACConfig,
  roleInput: { id?: string; name: string; description?: string }
): { config: RBACConfig; role: RoleDefinition } {
  const cleanName = roleInput.name.trim();
  if (!cleanName) {
    throw new Error('Tên vai trò không được để trống');
  }

  const existingById = roleInput.id
    ? config.roles.find((r) => r.id === roleInput.id)
    : undefined;

  if (existingById) {
    const updatedRole: RoleDefinition = {
      ...existingById,
      name: cleanName,
      description: roleInput.description?.trim() ?? existingById.description,
    };
    const nextConfig = normalizeRBACConfig({
      ...config,
      roles: config.roles.map((r) => (r.id === updatedRole.id ? updatedRole : r)),
    });
    return { config: nextConfig, role: updatedRole };
  }

  // Slugify custom role ID
  const slugBase = cleanName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_role';

  let candidateId = slugBase;
  let counter = 2;
  const existingIds = new Set(config.roles.map((r) => r.id));
  while (existingIds.has(candidateId)) {
    candidateId = `${slugBase}_${counter}`;
    counter += 1;
  }

  const newRole: RoleDefinition = {
    id: candidateId,
    name: cleanName,
    description: roleInput.description?.trim() || undefined,
    isSystem: false,
  };

  const nextConfig = normalizeRBACConfig({
    ...config,
    roles: [...config.roles, newRole],
  });

  return { config: nextConfig, role: newRole };
}

export function deleteCustomRole(
  config: RBACConfig,
  roleId: string
): RBACConfig {
  const target = config.roles.find((r) => r.id === roleId);
  if (!target || target.isSystem) {
    return config;
  }
  const nextPermissions = { ...config.rolePermissions };
  delete nextPermissions[roleId];

  return normalizeRBACConfig({
    ...config,
    roles: config.roles.filter((r) => r.id !== roleId),
    rolePermissions: nextPermissions,
  });
}

export function getRoleDisplayName(
  roleId: string | undefined | null,
  roles?: ReadonlyArray<RoleDefinition>
): string {
  const cleanId = (roleId || 'user').trim() || 'user';
  const list = roles && roles.length > 0 ? roles : loadRBACConfig().roles;
  const found = list.find((r) => r.id === cleanId);
  if (found) return found.name;
  if (cleanId === 'admin') return 'Quản trị viên (Admin)';
  if (cleanId === 'group_leader') return 'Trưởng nhóm / Tổ trưởng';
  if (cleanId === 'specialist') return 'Chuyên viên Nhân sự / ST';
  if (cleanId === 'user') return 'Nhân viên xem';
  return cleanId;
}
