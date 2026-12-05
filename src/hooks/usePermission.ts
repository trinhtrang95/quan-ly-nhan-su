import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  PermissionAction,
  PermissionScope,
} from '../config/permissionsRegistry';
import { UserAccount } from '../types/hr';
import {
  getRoleDisplayName,
  getRoleScope,
  hasRolePermission,
  loadRBACConfig,
  RBAC_CONFIG_CHANGED_EVENT,
  RBAC_STORAGE_KEY,
  RBACConfig,
  RoleDefinition,
  RolePermissionsMap,
  saveRBACConfig,
  syncRBACConfigFromSupabase,
} from '../utils/permissionStorage';

const CURRENT_USER_STORAGE_KEY = 'hr_pro_current_user_v1';

function readStoredUserRole(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(CURRENT_USER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserAccount>;
        if (parsed && typeof parsed.role === 'string' && parsed.role.trim()) {
          return parsed.role.trim();
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return 'user';
}

export interface UsePermissionResult {
  config: RBACConfig;
  roles: RoleDefinition[];
  rolePermissions: RolePermissionsMap;
  activeRole: string;
  activeRoleName: string;
  isAdmin: boolean;
  can: (resourceKey: string, action: PermissionAction) => boolean;
  getScope: (resourceKey: string) => PermissionScope;
  saveConfig: (nextConfig: RBACConfig) => Promise<RBACConfig>;
  reload: () => void;
}

export function usePermission(
  userOrRole?: UserAccount | string | null
): UsePermissionResult {
  const [config, setConfig] = useState<RBACConfig>(() => loadRBACConfig());

  const reload = useCallback(() => {
    setConfig(loadRBACConfig());
  }, []);

  useEffect(() => {
    let active = true;
    void syncRBACConfigFromSupabase().then((remote) => {
      if (active && remote) {
        setConfig(remote);
      }
    });

    const handleChanged = (e: Event) => {
      const custom = e as CustomEvent<RBACConfig | undefined>;
      if (custom.detail) {
        setConfig(custom.detail);
      } else {
        setConfig(loadRBACConfig());
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === RBAC_STORAGE_KEY) {
        setConfig(loadRBACConfig());
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(RBAC_CONFIG_CHANGED_EVENT, handleChanged);
      window.addEventListener('storage', handleStorage);
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(RBAC_CONFIG_CHANGED_EVENT, handleChanged);
        window.removeEventListener('storage', handleStorage);
      }
    };
  }, []);

  const activeRole = useMemo(() => {
    if (typeof userOrRole === 'string' && userOrRole.trim()) {
      return userOrRole.trim();
    }
    if (
      userOrRole &&
      typeof userOrRole === 'object' &&
      typeof userOrRole.role === 'string' &&
      userOrRole.role.trim()
    ) {
      return userOrRole.role.trim();
    }
    return readStoredUserRole();
  }, [userOrRole]);

  const can = useCallback(
    (resourceKey: string, action: PermissionAction): boolean => {
      return hasRolePermission(config, activeRole, resourceKey, action);
    },
    [config, activeRole]
  );

  const getScope = useCallback(
    (resourceKey: string): PermissionScope => {
      return getRoleScope(config, activeRole, resourceKey);
    },
    [config, activeRole]
  );

  const handleSaveConfig = useCallback(async (nextConfig: RBACConfig) => {
    const saved = await saveRBACConfig(nextConfig);
    setConfig(saved);
    return saved;
  }, []);

  const activeRoleName = useMemo(
    () => getRoleDisplayName(activeRole, config.roles),
    [activeRole, config.roles]
  );

  return {
    config,
    roles: config.roles,
    rolePermissions: config.rolePermissions,
    activeRole,
    activeRoleName,
    isAdmin: activeRole === 'admin',
    can,
    getScope,
    saveConfig: handleSaveConfig,
    reload,
  };
}
