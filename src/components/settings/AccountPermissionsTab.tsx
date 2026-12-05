import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Save,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  UsersRound,
  X,
} from 'lucide-react';
import {
  ALL_PERMISSION_ACTIONS,
  findResourceByKey,
  getAllResources,
  PERMISSION_SCOPES,
  PermissionAction,
  PermissionScope,
  PERMISSIONS_REGISTRY,
} from '../../config/permissionsRegistry';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import { usePermission } from '../../hooks/usePermission';
import {
  AccountStatus,
  DepartmentGroup,
  Employee,
  UserAccount,
  UserRole,
} from '../../types/hr';
import { paginateItems } from '../../utils/paginationLogic';
import {
  copyRolePermissions,
  deleteCustomRole,
  getRoleDisplayName,
  RBACConfig,
  RoleDefinition,
  upsertRoleDefinition,
} from '../../utils/permissionStorage';
import {
  DataTableCardShell,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';

export type AccountPermissionsSubView = 'matrix' | 'accounts';

export interface AccountPermissionsTabProps {
  accounts: UserAccount[];
  currentAccountId: string;
  employees: Employee[];
  groups: DepartmentGroup[];
  onAddAccount: (acc: Omit<UserAccount, 'id' | 'createdAt'>) => void;
  onUpdateAccountRole: (id: string, role: UserRole) => void;
  onResetAccountPassword?: (id: string, newPassword: string) => void;
  onUpdateAccountStatus?: (id: string, status: AccountStatus) => void;
  onDeleteAccount: (id: string) => void;
  onShowToast?: (message: string) => void;
}

interface TriStateCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  ariaLabel: string;
  testId?: string;
  onChange: (nextChecked: boolean) => void;
}

const TriStateCheckbox: React.FC<TriStateCheckboxProps> = ({
  checked,
  indeterminate = false,
  disabled = false,
  ariaLabel,
  testId,
  onChange,
}) => {
  return (
    <input
      ref={(el) => {
        if (el) {
          el.indeterminate = indeterminate;
        }
      }}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={ariaLabel}
      data-testid={testId}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 rounded border-slate-300 text-[#14539E] focus:ring-[#14539E] accent-[#14539E] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
    />
  );
};

export const AccountPermissionsTab: React.FC<AccountPermissionsTabProps> = ({
  accounts,
  currentAccountId,
  employees,
  groups,
  onAddAccount,
  onUpdateAccountRole,
  onResetAccountPassword,
  onUpdateAccountStatus,
  onDeleteAccount,
  onShowToast,
}) => {
  const [subView, setSubView] = useState<AccountPermissionsSubView>('matrix');

  // =========================================================================
  // RBAC MATRIX STATE
  // =========================================================================
  const { config: savedConfig, saveConfig } = usePermission();
  const [draftConfig, setDraftConfig] = useState<RBACConfig>(savedConfig);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [isSavingMatrix, setIsSavingMatrix] = useState<boolean>(false);

  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const allResources = useMemo(() => getAllResources(PERMISSIONS_REGISTRY), []);
  const [selectedResourceKey, setSelectedResourceKey] = useState<string>(
    allResources[0]?.resource.key || 'dashboard.overview'
  );

  // Sync from persisted config when user hasn't made local unsaved edits
  useEffect(() => {
    if (!hasUnsavedChanges) {
      setDraftConfig(savedConfig);
    }
  }, [savedConfig, hasUnsavedChanges]);

  const filteredModules = useMemo(() => {
    if (moduleFilter === 'ALL') return PERMISSIONS_REGISTRY;
    return PERMISSIONS_REGISTRY.filter((m) => m.key === moduleFilter);
  }, [moduleFilter]);

  useEffect(() => {
    if (moduleFilter === 'ALL') return;
    const mod = PERMISSIONS_REGISTRY.find((m) => m.key === moduleFilter);
    if (!mod) return;
    const belongsToModule = mod.subGroups.some((sg) =>
      sg.resources.some((r) => r.key === selectedResourceKey)
    );
    if (!belongsToModule) {
      const firstRes = mod.subGroups[0]?.resources[0];
      if (firstRes) {
        setSelectedResourceKey(firstRes.key);
      }
    }
  }, [moduleFilter, selectedResourceKey]);

  const selectedEntry = useMemo(
    () =>
      findResourceByKey(selectedResourceKey, PERMISSIONS_REGISTRY) ||
      allResources[0],
    [selectedResourceKey, allResources]
  );

  const selectedResource = selectedEntry?.resource;
  const editableRoles = useMemo(
    () => draftConfig.roles.filter((r) => r.id !== 'admin'),
    [draftConfig.roles]
  );

  const updateDraftGrant = (
    roleId: string,
    resourceKey: string,
    updater: (current: {
      actions: Partial<Record<PermissionAction, boolean>>;
      scope: PermissionScope;
    }) => {
      actions: Partial<Record<PermissionAction, boolean>>;
      scope: PermissionScope;
    }
  ) => {
    if (roleId === 'admin') return;
    setDraftConfig((prev) => {
      const prevRoleMap = prev.rolePermissions[roleId] || {};
      const currentGrant = prevRoleMap[resourceKey] || {
        actions: {},
        scope: 'self' as PermissionScope,
      };
      const nextGrant = updater(currentGrant);
      return {
        ...prev,
        rolePermissions: {
          ...prev.rolePermissions,
          [roleId]: {
            ...prevRoleMap,
            [resourceKey]: nextGrant,
          },
        },
      };
    });
    setHasUnsavedChanges(true);
  };

  const handleToggleSingleAction = (
    roleId: string,
    action: PermissionAction,
    checked: boolean
  ) => {
    if (!selectedResource) return;
    updateDraftGrant(roleId, selectedResource.key, (curr) => ({
      ...curr,
      actions: {
        ...curr.actions,
        [action]: checked,
      },
    }));
  };

  const handleToggleRoleAllActions = (roleId: string, checked: boolean) => {
    if (!selectedResource) return;
    updateDraftGrant(roleId, selectedResource.key, (curr) => {
      const nextActions: Partial<Record<PermissionAction, boolean>> = {
        ...curr.actions,
      };
      for (const act of selectedResource.actions) {
        nextActions[act] = checked;
      }
      return {
        ...curr,
        actions: nextActions,
      };
    });
  };

  const handleChangeRoleScope = (roleId: string, scope: PermissionScope) => {
    if (!selectedResource) return;
    updateDraftGrant(roleId, selectedResource.key, (curr) => ({
      ...curr,
      scope,
    }));
  };

  const handleToggleColumnActionForAllRoles = (
    action: PermissionAction,
    checked: boolean
  ) => {
    if (!selectedResource) return;
    setDraftConfig((prev) => {
      const nextPerms = { ...prev.rolePermissions };
      for (const role of editableRoles) {
        const roleMap = { ...(nextPerms[role.id] || {}) };
        const grant = roleMap[selectedResource.key] || {
          actions: {},
          scope: 'self' as PermissionScope,
        };
        roleMap[selectedResource.key] = {
          ...grant,
          actions: {
            ...grant.actions,
            [action]: checked,
          },
        };
        nextPerms[role.id] = roleMap;
      }
      return { ...prev, rolePermissions: nextPerms };
    });
    setHasUnsavedChanges(true);
  };

  const handleToggleMasterAllForResource = (checked: boolean) => {
    if (!selectedResource) return;
    setDraftConfig((prev) => {
      const nextPerms = { ...prev.rolePermissions };
      for (const role of editableRoles) {
        const roleMap = { ...(nextPerms[role.id] || {}) };
        const grant = roleMap[selectedResource.key] || {
          actions: {},
          scope: 'self' as PermissionScope,
        };
        const nextActions: Partial<Record<PermissionAction, boolean>> = {};
        for (const act of selectedResource.actions) {
          nextActions[act] = checked;
        }
        roleMap[selectedResource.key] = {
          ...grant,
          actions: nextActions,
        };
        nextPerms[role.id] = roleMap;
      }
      return { ...prev, rolePermissions: nextPerms };
    });
    setHasUnsavedChanges(true);
  };

  const handleChangeMasterScope = (scope: PermissionScope) => {
    if (!selectedResource || !selectedResource.supportsScope) return;
    setDraftConfig((prev) => {
      const nextPerms = { ...prev.rolePermissions };
      for (const role of editableRoles) {
        const roleMap = { ...(nextPerms[role.id] || {}) };
        const grant = roleMap[selectedResource.key] || {
          actions: {},
          scope,
        };
        roleMap[selectedResource.key] = {
          ...grant,
          scope,
        };
        nextPerms[role.id] = roleMap;
      }
      return { ...prev, rolePermissions: nextPerms };
    });
    setHasUnsavedChanges(true);
  };

  const handleSaveMatrix = async () => {
    setIsSavingMatrix(true);
    try {
      const saved = await saveConfig(draftConfig);
      setDraftConfig(saved);
      setHasUnsavedChanges(false);
      onShowToast?.('Đã lưu cấu hình phân quyền RBAC và đồng bộ menu hệ thống.');
    } finally {
      setIsSavingMatrix(false);
    }
  };

  // Copy Permissions Modal State
  const [isCopyModalOpen, setIsCopyModalOpen] = useState<boolean>(false);
  const [copySourceRoleId, setCopySourceRoleId] = useState<string>('group_leader');
  const [copyTargetRoleId, setCopyTargetRoleId] = useState<string>('user');

  const handleConfirmCopyPermissions = (e: React.FormEvent) => {
    e.preventDefault();
    if (!copySourceRoleId || !copyTargetRoleId) return;
    if (copySourceRoleId === copyTargetRoleId) {
      onShowToast?.('Vui lòng chọn 2 vai trò khác nhau để sao chép.');
      return;
    }
    if (copyTargetRoleId === 'admin') {
      onShowToast?.('Vai trò Quản trị viên (Admin) luôn cố định toàn quyền.');
      return;
    }
    const next = copyRolePermissions(
      draftConfig,
      copySourceRoleId,
      copyTargetRoleId
    );
    setDraftConfig(next);
    setHasUnsavedChanges(true);
    setIsCopyModalOpen(false);
    onShowToast?.(
      `Đã sao chép ma trận quyền từ "${getRoleDisplayName(
        copySourceRoleId,
        draftConfig.roles
      )}" sang "${getRoleDisplayName(
        copyTargetRoleId,
        draftConfig.roles
      )}". Nhấn Lưu để áp dụng.`
    );
  };

  // Role Management Modal State
  const [isRoleModalOpen, setIsRoleModalOpen] = useState<boolean>(false);
  const [editingRoleId, setEditingRoleId] = useState<string | undefined>(undefined);
  const [roleNameInput, setRoleNameInput] = useState<string>('');
  const [roleDescInput, setRoleDescInput] = useState<string>('');
  const [roleFormError, setRoleFormError] = useState<string>('');

  const openCreateRoleForm = () => {
    setEditingRoleId(undefined);
    setRoleNameInput('');
    setRoleDescInput('');
    setRoleFormError('');
  };

  const startEditRole = (role: RoleDefinition) => {
    setEditingRoleId(role.id);
    setRoleNameInput(role.name);
    setRoleDescInput(role.description || '');
    setRoleFormError('');
  };

  const handleSaveRoleDefinition = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = roleNameInput.trim();
    if (!clean) {
      setRoleFormError('Vui lòng nhập tên vai trò.');
      return;
    }
    try {
      const { config: nextConfig, role } = upsertRoleDefinition(draftConfig, {
        id: editingRoleId,
        name: clean,
        description: roleDescInput,
      });
      setDraftConfig(nextConfig);
      setHasUnsavedChanges(true);
      setEditingRoleId(undefined);
      setRoleNameInput('');
      setRoleDescInput('');
      setRoleFormError('');
      onShowToast?.(
        editingRoleId
          ? `Đã cập nhật vai trò "${role.name}". Nhấn Lưu để áp dụng.`
          : `Đã thêm vai trò mới "${role.name}". Nhấn Lưu để áp dụng.`
      );
    } catch (err) {
      setRoleFormError(
        err instanceof Error ? err.message : 'Không thể lưu vai trò.'
      );
    }
  };

  const handleDeleteCustomRole = (role: RoleDefinition) => {
    if (role.isSystem) return;
    const isAssigned = accounts.some((acc) => acc.role === role.id);
    if (isAssigned) {
      onShowToast?.(
        `Không thể xóa vai trò "${role.name}" vì đang có tài khoản sử dụng.`
      );
      return;
    }
    const next = deleteCustomRole(draftConfig, role.id);
    setDraftConfig(next);
    setHasUnsavedChanges(true);
    onShowToast?.(`Đã xóa vai trò "${role.name}". Nhấn Lưu để áp dụng.`);
  };

  // =========================================================================
  // ACCOUNTS LIST STATE (`app_users`)
  // =========================================================================
  const [accSearch, setAccSearch] = useState<string>('');
  const [accRoleFilter, setAccRoleFilter] = useState<string>('ALL');
  const [accStatusFilter, setAccStatusFilter] = useState<string>('ALL');
  const [accPage, setAccPage] = useState<number>(1);
  const [accPageSize, setAccPageSize] = useConfiguredPageSize();

  const unassignedEmployees = useMemo(() => {
    const usedUsernames = new Set(
      accounts.map((a) => a.username.trim().toLowerCase())
    );
    return employees.filter(
      (e) =>
        e.status !== 'Đã nghỉ việc' &&
        !usedUsernames.has(e.employeeCode.trim().toLowerCase())
    );
  }, [accounts, employees]);

  // Create Account Modal
  const [isCreateAccModalOpen, setIsCreateAccModalOpen] =
    useState<boolean>(false);
  const [selectedEmpIdForAcc, setSelectedEmpIdForAcc] = useState<string>('');
  const [newAccPassword, setNewAccPassword] = useState<string>('');
  const [showNewAccPassword, setShowNewAccPassword] = useState<boolean>(false);
  const [newAccRole, setNewAccRole] = useState<UserRole>('user');
  const [newAccDepartment, setNewAccDepartment] = useState<string>('');
  const [createAccError, setCreateAccError] = useState<string>('');

  const selectedEmployeeForAccount = useMemo(
    () =>
      unassignedEmployees.find((e) => e.id === selectedEmpIdForAcc) ||
      unassignedEmployees[0] ||
      null,
    [unassignedEmployees, selectedEmpIdForAcc]
  );

  const openCreateAccountModal = () => {
    const first = unassignedEmployees[0] || null;
    setSelectedEmpIdForAcc(first?.id || '');
    setNewAccPassword('');
    setShowNewAccPassword(false);
    setNewAccRole('user');
    setNewAccDepartment(first?.department || groups[0]?.name || '');
    setCreateAccError('');
    setIsCreateAccModalOpen(true);
  };

  useEffect(() => {
    if (isCreateAccModalOpen && selectedEmployeeForAccount) {
      setNewAccDepartment(
        selectedEmployeeForAccount.department || groups[0]?.name || ''
      );
    }
  }, [isCreateAccModalOpen, selectedEmployeeForAccount, groups]);

  const handleSubmitCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployeeForAccount) {
      setCreateAccError('Chưa có nhân sự khả dụng để cấp tài khoản.');
      return;
    }
    if (newAccPassword.trim().length < 4) {
      setCreateAccError('Mật khẩu cần tối thiểu 4 ký tự.');
      return;
    }

    onAddAccount({
      username: selectedEmployeeForAccount.employeeCode,
      password: newAccPassword.trim(),
      fullName: selectedEmployeeForAccount.fullName,
      employeeCode: selectedEmployeeForAccount.employeeCode,
      department:
        newAccDepartment.trim() ||
        selectedEmployeeForAccount.department ||
        'Nhân viên Chấm công',
      role: newAccRole,
      status: 'Hoạt động',
    });
    setIsCreateAccModalOpen(false);
    setNewAccPassword('');
    setCreateAccError('');
  };

  // Reset Password Modal
  const [resetTargetAcc, setResetTargetAcc] = useState<UserAccount | null>(null);
  const [resetPassVal, setResetPassVal] = useState<string>('');
  const [resetPassConfirm, setResetPassConfirm] = useState<string>('');
  const [showResetPass, setShowResetPass] = useState<boolean>(false);
  const [resetPassError, setResetPassError] = useState<string>('');

  const openResetPasswordModal = (acc: UserAccount) => {
    setResetTargetAcc(acc);
    setResetPassVal('');
    setResetPassConfirm('');
    setShowResetPass(false);
    setResetPassError('');
  };

  const handleSubmitResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetAcc) return;
    if (resetPassVal.trim().length < 4) {
      setResetPassError('Mật khẩu mới phải có ít nhất 4 ký tự.');
      return;
    }
    if (resetPassVal !== resetPassConfirm) {
      setResetPassError('Mật khẩu xác nhận không khớp.');
      return;
    }
    if (onResetAccountPassword) {
      onResetAccountPassword(resetTargetAcc.id, resetPassVal.trim());
    }
    setResetTargetAcc(null);
  };

  // Delete Account Confirm Modal
  const [deleteTargetAcc, setDeleteTargetAcc] = useState<UserAccount | null>(
    null
  );

  // Filtered + paginated accounts
  const filteredAccounts = useMemo(() => {
    const q = accSearch.trim().toLowerCase();
    return accounts.filter((acc) => {
      const accStatus: AccountStatus =
        acc.status === 'Đã khóa' ? 'Đã khóa' : 'Hoạt động';
      if (accRoleFilter !== 'ALL' && acc.role !== accRoleFilter) {
        return false;
      }
      if (accStatusFilter !== 'ALL' && accStatus !== accStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        acc.username.toLowerCase().includes(q) ||
        acc.fullName.toLowerCase().includes(q) ||
        (acc.employeeCode || '').toLowerCase().includes(q) ||
        (acc.department || '').toLowerCase().includes(q)
      );
    });
  }, [accounts, accSearch, accRoleFilter, accStatusFilter]);

  useEffect(() => {
    setAccPage(1);
  }, [accSearch, accRoleFilter, accStatusFilter, accPageSize]);

  const paginatedAccounts = useMemo(
    () => paginateItems(filteredAccounts, accPage, accPageSize),
    [filteredAccounts, accPage, accPageSize]
  );

  // Compute column master states for selectedResource
  const masterStates = useMemo(() => {
    if (!selectedResource || editableRoles.length === 0) {
      return {
        allChecked: false,
        allIndeterminate: false,
        byAction: {} as Record<
          PermissionAction,
          { checked: boolean; indeterminate: boolean }
        >,
      };
    }

    const byAction = {} as Record<
      PermissionAction,
      { checked: boolean; indeterminate: boolean }
    >;

    for (const meta of ALL_PERMISSION_ACTIONS) {
      if (!selectedResource.actions.includes(meta.key)) {
        byAction[meta.key] = { checked: false, indeterminate: false };
        continue;
      }
      let trueCount = 0;
      for (const role of editableRoles) {
        const grant = draftConfig.rolePermissions[role.id]?.[selectedResource.key];
        if (grant?.actions?.[meta.key]) {
          trueCount += 1;
        }
      }
      byAction[meta.key] = {
        checked: trueCount === editableRoles.length,
        indeterminate: trueCount > 0 && trueCount < editableRoles.length,
      };
    }

    let totalCells = 0;
    let totalChecked = 0;
    for (const role of editableRoles) {
      const grant = draftConfig.rolePermissions[role.id]?.[selectedResource.key];
      for (const act of selectedResource.actions) {
        totalCells += 1;
        if (grant?.actions?.[act]) totalChecked += 1;
      }
    }

    return {
      allChecked: totalCells > 0 && totalChecked === totalCells,
      allIndeterminate: totalChecked > 0 && totalChecked < totalCells,
      byAction,
    };
  }, [selectedResource, editableRoles, draftConfig.rolePermissions]);

  return (
    <div className="space-y-4">
      {/* Top 2-Mode Switcher */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-2xs px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center text-[#14539E] shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900">
              Tài khoản &amp; Phân quyền Hệ thống (RBAC)
            </h3>
            <p className="text-xs text-slate-500">
              Thiết lập ma trận quyền theo phân hệ và quản lý tài khoản đăng nhập (app_users)
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Chế độ quản lý phân quyền và tài khoản"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'matrix'}
            data-testid="rbac-mode-matrix-btn"
            onClick={() => setSubView('matrix')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              subView === 'matrix'
                ? 'bg-[#14539E] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Phân quyền theo chức năng</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subView === 'accounts'}
            data-testid="rbac-mode-accounts-btn"
            onClick={() => setSubView('accounts')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
              subView === 'accounts'
                ? 'bg-[#14539E] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UsersRound className="w-3.5 h-3.5" />
            <span>Danh sách tài khoản (app_users)</span>
            <span
              className={`ml-0.5 tabular-nums text-[11px] font-bold ${
                subView === 'accounts' ? 'text-blue-100' : 'text-slate-500'
              }`}
            >
              ({accounts.length})
            </span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          MODE 1: PHÂN QUYỀN THEO CHỨC NĂNG (2-COLUMN TREE + MATRIX)
      ===================================================================== */}
      {subView === 'matrix' && (
        <div className="flex flex-col lg:flex-row gap-4 items-start">
          {/* LEFT PANEL: MODULE FILTER + 3-LEVEL TREE */}
          <aside
            aria-label="Cây chức năng phân quyền"
            className="w-full lg:w-72 shrink-0 bg-white rounded-2xl border border-slate-200 p-3 shadow-2xs lg:sticky lg:top-3 space-y-3"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="rbac-module-filter"
                className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1"
              >
                Lọc phân hệ
              </label>
              <select
                id="rbac-module-filter"
                data-testid="rbac-module-filter"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="w-full h-8 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-[#14539E] cursor-pointer"
              >
                <option value="ALL">
                  Tất cả phân hệ ({allResources.length} chức năng)
                </option>
                {PERMISSIONS_REGISTRY.map((mod) => {
                  const modCount = mod.subGroups.reduce(
                    (sum, sg) => sum + sg.resources.length,
                    0
                  );
                  return (
                    <option key={mod.key} value={mod.key}>
                      {mod.label} ({modCount})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-3 max-h-[68vh] overflow-y-auto pr-0.5">
              {filteredModules.map((mod) => {
                const modResourceCount = mod.subGroups.reduce(
                  (sum, sg) => sum + sg.resources.length,
                  0
                );
                return (
                  <div key={mod.key} className="space-y-1.5">
                    <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200/70">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-1 h-4 rounded-full bg-[#14539E] shrink-0"
                        />
                        <span className="text-[11px] font-extrabold tracking-wide text-[#14539E] truncate">
                          {mod.label}
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums shrink-0">
                        {modResourceCount}
                      </span>
                    </div>

                    <div className="space-y-2 pl-1">
                      {mod.subGroups.map((sg) => (
                        <div key={sg.key} className="space-y-1">
                          <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            {sg.label}
                          </div>
                          <div className="space-y-0.5">
                            {sg.resources.map((res) => {
                              const isSelected =
                                selectedResource?.key === res.key;
                              return (
                                <button
                                  key={res.key}
                                  type="button"
                                  data-testid={`rbac-tree-item-${res.key}`}
                                  onClick={() =>
                                    setSelectedResourceKey(res.key)
                                  }
                                  className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition-all cursor-pointer flex items-center justify-between gap-2 ${
                                    isSelected
                                      ? 'bg-blue-50/80 border border-blue-200 text-[#14539E] font-bold shadow-2xs'
                                      : 'border border-transparent text-slate-700 hover:bg-slate-50 font-medium'
                                  }`}
                                >
                                  <span className="truncate">{res.label}</span>
                                  <span
                                    className={`text-[10px] tabular-nums shrink-0 ${
                                      isSelected
                                        ? 'text-[#14539E]'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {res.actions.length} quyền
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          {/* RIGHT PANEL: ACTION & SCOPE MATRIX */}
          <section
            aria-label="Ma trận hành động và phạm vi dữ liệu"
            className="flex-1 min-w-0 w-full bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden"
          >
            {/* Header Bar */}
            <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#14539E]">
                    {selectedEntry?.moduleLabel}
                  </span>
                  <span className="text-slate-300">/</span>
                  <h4 className="text-sm font-bold text-slate-900">
                    {selectedResource?.label}
                  </h4>
                  <code className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                    {selectedResource?.key}
                  </code>
                </div>
                {selectedResource?.description && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedResource.description}
                  </p>
                )}
              </div>

              <div className="flex items-center flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="rbac-copy-permissions-btn"
                  onClick={() => {
                    const nonAdmin = editableRoles[0]?.id || 'user';
                    setCopySourceRoleId('group_leader');
                    setCopyTargetRoleId(nonAdmin);
                    setIsCopyModalOpen(true);
                  }}
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Sao chép quyền</span>
                </button>

                <button
                  type="button"
                  data-testid="rbac-manage-roles-btn"
                  onClick={() => {
                    openCreateRoleForm();
                    setIsRoleModalOpen(true);
                  }}
                  className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Settings2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Quản lý vai trò ({draftConfig.roles.length})</span>
                </button>

                <button
                  type="button"
                  data-testid="rbac-save-matrix-btn"
                  disabled={isSavingMatrix}
                  onClick={() => void handleSaveMatrix()}
                  className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingMatrix ? 'Đang lưu...' : 'Lưu'}</span>
                  {hasUnsavedChanges && (
                    <span
                      title="Có thay đổi chưa lưu"
                      className="w-2 h-2 rounded-full bg-amber-300"
                    />
                  )}
                </button>
              </div>
            </div>

            {hasUnsavedChanges && (
              <div className="px-4 py-2 bg-amber-50/90 border-b border-amber-200/80 flex items-center justify-between gap-2 text-xs text-amber-900">
                <span className="font-medium">
                  Bạn đang có thay đổi phân quyền chưa lưu. Nhấn <strong>Lưu</strong> để áp dụng ngay cho toàn hệ thống.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDraftConfig(savedConfig);
                    setHasUnsavedChanges(false);
                  }}
                  className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer shrink-0"
                >
                  Hoàn tác
                </button>
              </div>
            )}

            {/* Matrix Table */}
            {selectedResource && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      <th className="py-2.5 px-4 min-w-[210px]">Vai trò</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">
                        Toàn bộ
                      </th>
                      {ALL_PERMISSION_ACTIONS.map((act) => (
                        <th
                          key={act.key}
                          className="py-2.5 px-3 text-center whitespace-nowrap"
                        >
                          {act.shortLabel}
                        </th>
                      ))}
                      <th className="py-2.5 px-4 min-w-[180px]">
                        Phạm vi dữ liệu
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {/* Master "Chọn cả" Row */}
                    <tr className="bg-slate-50/70 font-semibold text-slate-700">
                      <td className="py-2.5 px-4">
                        <span>Chọn cả</span>
                        <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                          (các vai trò tùy chỉnh)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <TriStateCheckbox
                          checked={masterStates.allChecked}
                          indeterminate={masterStates.allIndeterminate}
                          ariaLabel="Chọn toàn bộ quyền cho tất cả vai trò"
                          testId="rbac-master-all"
                          onChange={handleToggleMasterAllForResource}
                        />
                      </td>
                      {ALL_PERMISSION_ACTIONS.map((act) => {
                        const supported = selectedResource.actions.includes(
                          act.key
                        );
                        const colState = masterStates.byAction[act.key];
                        return (
                          <td
                            key={act.key}
                            className="py-2.5 px-3 text-center"
                          >
                            {supported ? (
                              <TriStateCheckbox
                                checked={Boolean(colState?.checked)}
                                indeterminate={Boolean(colState?.indeterminate)}
                                ariaLabel={`Chọn quyền ${act.label} cho tất cả vai trò`}
                                testId={`rbac-master-${act.key}`}
                                onChange={(checked) =>
                                  handleToggleColumnActionForAllRoles(
                                    act.key,
                                    checked
                                  )
                                }
                              />
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-4">
                        {selectedResource.supportsScope ? (
                          <select
                            aria-label="Áp dụng phạm vi cho tất cả vai trò"
                            defaultValue=""
                            onChange={(e) => {
                              const val = e.target.value as PermissionScope | '';
                              if (val) {
                                handleChangeMasterScope(val);
                                e.target.value = '';
                              }
                            }}
                            className="w-full h-7 px-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-[#14539E] cursor-pointer"
                          >
                            <option value="">Áp dụng phạm vi chung...</option>
                            {PERMISSION_SCOPES.map((sc) => (
                              <option key={sc.key} value={sc.key}>
                                {sc.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[11px] font-normal text-slate-400">
                            Không phân phạm vi
                          </span>
                        )}
                      </td>
                    </tr>

                    {/* Per-Role Rows */}
                    {draftConfig.roles.map((role) => {
                      const isAdminRole = role.id === 'admin';
                      const grant =
                        draftConfig.rolePermissions[role.id]?.[
                          selectedResource.key
                        ];
                      const supportedCount = selectedResource.actions.length;
                      const enabledCount = selectedResource.actions.filter(
                        (a) => Boolean(grant?.actions?.[a])
                      ).length;
                      const rowAllChecked =
                        isAdminRole ||
                        (supportedCount > 0 && enabledCount === supportedCount);
                      const rowAllIndeterminate =
                        !isAdminRole &&
                        enabledCount > 0 &&
                        enabledCount < supportedCount;

                      return (
                        <tr
                          key={role.id}
                          data-testid={`rbac-role-row-${role.id}`}
                          className={
                            isAdminRole
                              ? 'bg-blue-50/35'
                              : 'hover:bg-slate-50/80 transition-colors'
                          }
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              {isAdminRole && (
                                <ShieldCheck className="w-4 h-4 text-[#14539E] shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                  <span>{role.name}</span>
                                  {isAdminRole && (
                                    <span className="text-[11px] font-semibold text-[#14539E]">
                                      · Toàn quyền
                                    </span>
                                  )}
                                </div>
                                {role.description && (
                                  <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                                    {role.description}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center">
                            <TriStateCheckbox
                              checked={rowAllChecked}
                              indeterminate={rowAllIndeterminate}
                              disabled={isAdminRole}
                              ariaLabel={`Chọn toàn bộ quyền của ${role.name}`}
                              testId={`rbac-row-all-${role.id}`}
                              onChange={(checked) =>
                                handleToggleRoleAllActions(role.id, checked)
                              }
                            />
                          </td>

                          {ALL_PERMISSION_ACTIONS.map((act) => {
                            const supported = selectedResource.actions.includes(
                              act.key
                            );
                            const isChecked =
                              isAdminRole ||
                              Boolean(grant?.actions?.[act.key]);
                            return (
                              <td
                                key={act.key}
                                className="py-3 px-3 text-center"
                              >
                                {supported ? (
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={isAdminRole}
                                    aria-label={`${role.name} - ${act.label}`}
                                    data-testid={`rbac-cell-${role.id}-${act.key}`}
                                    onChange={(e) =>
                                      handleToggleSingleAction(
                                        role.id,
                                        act.key,
                                        e.target.checked
                                      )
                                    }
                                    className="w-4 h-4 rounded border-slate-300 text-[#14539E] focus:ring-[#14539E] accent-[#14539E] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                  />
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            );
                          })}

                          <td className="py-3 px-4">
                            {isAdminRole ? (
                              <span className="text-xs font-semibold text-[#14539E]">
                                Toàn công ty (Cố định)
                              </span>
                            ) : selectedResource.supportsScope ? (
                              <select
                                aria-label={`Phạm vi dữ liệu cho ${role.name}`}
                                data-testid={`rbac-scope-${role.id}`}
                                value={grant?.scope || 'self'}
                                onChange={(e) =>
                                  handleChangeRoleScope(
                                    role.id,
                                    e.target.value as PermissionScope
                                  )
                                }
                                className="w-full h-8 px-2.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#14539E] cursor-pointer"
                              >
                                {PERMISSION_SCOPES.map((sc) => (
                                  <option key={sc.key} value={sc.key}>
                                    {sc.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Mặc định hệ thống
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
          MODE 2: DANH SÁCH TÀI KHOẢN (app_users)
      ===================================================================== */}
      {subView === 'accounts' && (
        <DataTableCardShell
          dataTestId="rbac-accounts-table-card"
          leftControls={
            <>
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={accSearch}
                  onChange={(e) => setAccSearch(e.target.value)}
                  placeholder="Tìm kiếm tên / mã NV..."
                  data-testid="accounts-search-input"
                  className="w-full h-8 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#14539E]"
                />
              </div>

              <select
                value={accRoleFilter}
                onChange={(e) => setAccRoleFilter(e.target.value)}
                aria-label="Lọc theo vai trò"
                data-testid="accounts-role-filter"
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
              >
                <option value="ALL">Tất cả vai trò</option>
                {draftConfig.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                value={accStatusFilter}
                onChange={(e) => setAccStatusFilter(e.target.value)}
                aria-label="Lọc theo trạng thái tài khoản"
                className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="Hoạt động">Hoạt động</option>
                <option value="Đã khóa">Đã khóa</option>
              </select>
            </>
          }
          rightActions={
            <button
              type="button"
              data-testid="accounts-create-btn"
              onClick={openCreateAccountModal}
              className={PRIMARY_ADD_BTN_CLASS}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Cấp tài khoản</span>
            </button>
          }
          footerProps={{
            totalItems: filteredAccounts.length,
            currentPage: paginatedAccounts.meta.currentPage,
            pageSize: accPageSize,
            onPageChange: setAccPage,
            onPageSizeChange: setAccPageSize,
            itemLabel: 'tài khoản',
            dataTestId: 'accounts-table-footer',
          }}
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">
                  Tên đăng nhập (Mã NV)
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap">Họ và tên</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Nhóm công tác</th>
                <th className="py-2.5 px-3 whitespace-nowrap">
                  Vai trò hiện tại
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap">Trạng thái</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {paginatedAccounts.slice.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-10 px-4 text-center text-xs text-slate-500"
                  >
                    Không tìm thấy tài khoản phù hợp với điều kiện lọc.
                  </td>
                </tr>
              ) : (
                paginatedAccounts.slice.map((acc) => {
                  const isSelf = acc.id === currentAccountId;
                  const isRootAdmin = acc.username.toLowerCase() === 'admin';
                  const accStatus: AccountStatus =
                    acc.status === 'Đã khóa' ? 'Đã khóa' : 'Hoạt động';
                  const isLocked = accStatus === 'Đã khóa';
                  const hasKnownRole = draftConfig.roles.some(
                    (r) => r.id === acc.role
                  );

                  return (
                    <tr
                      key={acc.id}
                      data-testid={`account-row-${acc.username}`}
                      className="hover:bg-slate-50/80"
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-[#14539E] whitespace-nowrap">
                        {acc.username}
                      </td>

                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-900">
                          {acc.fullName}
                        </span>
                        {isSelf && (
                          <span className="ml-1.5 text-[11px] font-medium text-[#14539E]">
                            (Đang đăng nhập)
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {acc.department || 'Toàn hệ thống'}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Vai trò của ${acc.username}`}
                          data-testid={`account-role-select-${acc.username}`}
                          disabled={isRootAdmin}
                          value={acc.role}
                          onChange={(e) =>
                            onUpdateAccountRole(acc.id, e.target.value)
                          }
                          className="h-7 px-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#14539E] cursor-pointer disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                        >
                          {!hasKnownRole && (
                            <option value={acc.role}>{acc.role}</option>
                          )}
                          {draftConfig.roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isSelf || isRootAdmin}
                          data-testid={`account-status-toggle-${acc.username}`}
                          title={
                            isSelf || isRootAdmin
                              ? 'Không thể khóa tài khoản quản trị gốc hoặc tài khoản đang đăng nhập'
                              : isLocked
                                ? 'Nhấn để mở khóa tài khoản'
                                : 'Nhấn để khóa tài khoản'
                          }
                          onClick={() =>
                            onUpdateAccountStatus?.(
                              acc.id,
                              isLocked ? 'Hoạt động' : 'Đã khóa'
                            )
                          }
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                            isLocked ? 'text-rose-600' : 'text-emerald-700'
                          } ${
                            isSelf || isRootAdmin
                              ? 'opacity-80 cursor-not-allowed'
                              : 'hover:underline cursor-pointer'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isLocked ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          <span>{accStatus}</span>
                          {!isSelf && !isRootAdmin && (
                            <span className="text-slate-400">
                              {isLocked ? (
                                <Unlock className="w-3 h-3" />
                              ) : (
                                <Lock className="w-3 h-3" />
                              )}
                            </span>
                          )}
                        </button>
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`account-reset-pw-${acc.username}`}
                            onClick={() => openResetPasswordModal(acc)}
                            className="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#14539E]" />
                            <span>Đặt lại mật khẩu</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || isRootAdmin}
                            data-testid={`account-delete-${acc.username}`}
                            onClick={() => setDeleteTargetAcc(acc)}
                            aria-label={`Xóa tài khoản ${acc.username}`}
                            className={`p-1.5 rounded-lg ${
                              isSelf || isRootAdmin
                                ? 'text-slate-300 cursor-not-allowed'
                                : 'text-[#EF4444] hover:bg-[#FEF2F2] cursor-pointer'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </DataTableCardShell>
      )}

      {/* =====================================================================
          MODAL: SAO CHÉP QUYỀN TỪ VAI TRÒ KHÁC
      ===================================================================== */}
      {isCopyModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sao chép quyền từ vai trò khác"
        >
          <form
            onSubmit={handleConfirmCopyPermissions}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Sao chép ma trận quyền
              </h4>
              <button
                type="button"
                onClick={() => setIsCopyModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sao chép từ vai trò nguồn
                </label>
                <select
                  value={copySourceRoleId}
                  onChange={(e) => setCopySourceRoleId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#14539E]"
                >
                  {draftConfig.roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Áp dụng cho vai trò đích
                </label>
                <select
                  value={copyTargetRoleId}
                  onChange={(e) => setCopyTargetRoleId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#14539E]"
                >
                  {editableRoles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCopyModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold cursor-pointer"
              >
                Sao chép
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL: QUẢN LÝ VAI TRÒ (THÊM / SỬA / XÓA VAI TRÒ TÙY CHỈNH)
      ===================================================================== */}
      {isRoleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quản lý vai trò"
        >
          <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Quản lý Vai trò Hệ thống &amp; Tùy chỉnh
              </h4>
              <button
                type="button"
                onClick={() => setIsRoleModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <form
                onSubmit={handleSaveRoleDefinition}
                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="font-bold text-slate-800">
                  {editingRoleId ? 'Cập nhật vai trò' : 'Thêm vai trò mới'}
                </div>
                {roleFormError && (
                  <div className="text-xs font-semibold text-rose-600">
                    {roleFormError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={roleNameInput}
                    onChange={(e) => setRoleNameInput(e.target.value)}
                    placeholder="Tên vai trò (VD: Kế toán tiền lương)..."
                    data-testid="rbac-role-name-input"
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                  <input
                    type="text"
                    value={roleDescInput}
                    onChange={(e) => setRoleDescInput(e.target.value)}
                    placeholder="Mô tả ngắn gọn phạm vi nhiệm vụ..."
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  {editingRoleId && (
                    <button
                      type="button"
                      onClick={openCreateRoleForm}
                      className="h-7 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
                    >
                      Hủy sửa
                    </button>
                  )}
                  <button
                    type="submit"
                    data-testid="rbac-role-save-btn"
                    className="h-7 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingRoleId ? 'Cập nhật' : 'Thêm vai trò'}</span>
                  </button>
                </div>
              </form>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {draftConfig.roles.map((role) => (
                  <div
                    key={role.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>{role.name}</span>
                        <code className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {role.id}
                        </code>
                        {role.isSystem && (
                          <span className="text-[10px] font-semibold text-[#14539E]">
                            Mặc định
                          </span>
                        )}
                      </div>
                      {role.description && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {role.description}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {role.id !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => startEditRole(role)}
                          aria-label={`Sửa vai trò ${role.name}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#14539E] hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!role.isSystem && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomRole(role)}
                          aria-label={`Xóa vai trò ${role.name}`}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: CẤP TÀI KHOẢN MỚI
      ===================================================================== */}
      {isCreateAccModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cấp tài khoản đăng nhập mới"
        >
          <form
            onSubmit={handleSubmitCreateAccount}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Cấp tài khoản đăng nhập mới
              </h4>
              <button
                type="button"
                onClick={() => setIsCreateAccModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {unassignedEmployees.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-amber-900">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Tất cả nhân sự đang làm việc đều đã có tài khoản đăng nhập, hoặc chưa có hồ sơ nhân viên mới trong danh sách Nhân sự.
                  </span>
                </div>
              ) : (
                <>
                  {createAccError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                      {createAccError}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="create-acc-employee"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Chọn nhân sự (Mã NV làm tên đăng nhập) *
                    </label>
                    <select
                      id="create-acc-employee"
                      value={selectedEmployeeForAccount?.id || ''}
                      onChange={(e) => setSelectedEmpIdForAcc(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#14539E]"
                    >
                      {unassignedEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employeeCode} — {emp.fullName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="create-acc-password"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Mật khẩu khởi tạo *
                    </label>
                    <div className="relative">
                      <input
                        id="create-acc-password"
                        type={showNewAccPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={newAccPassword}
                        onChange={(e) => setNewAccPassword(e.target.value)}
                        placeholder="Nhập mật khẩu tối thiểu 4 ký tự..."
                        data-testid="create-acc-password-input"
                        className="w-full h-9 pl-3 pr-9 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewAccPassword((prev) => !prev)}
                        aria-label={
                          showNewAccPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showNewAccPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="create-acc-role"
                        className="block font-semibold text-slate-700 mb-1"
                      >
                        Vai trò phân quyền
                      </label>
                      <select
                        id="create-acc-role"
                        value={newAccRole}
                        onChange={(e) => setNewAccRole(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#14539E]"
                      >
                        {draftConfig.roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="create-acc-dept"
                        className="block font-semibold text-slate-700 mb-1"
                      >
                        Nhóm công tác
                      </label>
                      <select
                        id="create-acc-dept"
                        value={newAccDepartment}
                        onChange={(e) => setNewAccDepartment(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                      >
                        <option value="Toàn hệ thống">Toàn hệ thống</option>
                        {groups.map((g) => (
                          <option key={g.id} value={g.name}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCreateAccModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Đóng
              </button>
              {unassignedEmployees.length > 0 && (
                <button
                  type="submit"
                  data-testid="create-acc-submit-btn"
                  className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold cursor-pointer"
                >
                  Tạo tài khoản
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL: ĐẶT LẠI MẬT KHẨU
      ===================================================================== */}
      {resetTargetAcc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Đặt lại mật khẩu tài khoản"
        >
          <form
            onSubmit={handleSubmitResetPassword}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Đặt lại mật khẩu ({resetTargetAcc.username})
              </h4>
              <button
                type="button"
                onClick={() => setResetTargetAcc(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="text-slate-600">
                Thiết lập mật khẩu mới cho nhân viên{' '}
                <strong className="text-slate-900">
                  {resetTargetAcc.fullName}
                </strong>
                .
              </div>
              {resetPassError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {resetPassError}
                </div>
              )}

              <div>
                <label
                  htmlFor="reset-pw-input"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Mật khẩu mới *
                </label>
                <div className="relative">
                  <input
                    id="reset-pw-input"
                    type={showResetPass ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={resetPassVal}
                    onChange={(e) => setResetPassVal(e.target.value)}
                    placeholder="Nhập mật khẩu mới..."
                    className="w-full h-9 pl-3 pr-9 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPass((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showResetPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-pw-confirm"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Xác nhận mật khẩu mới *
                </label>
                <input
                  id="reset-pw-confirm"
                  type={showResetPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={resetPassConfirm}
                  onChange={(e) => setResetPassConfirm(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTargetAcc(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold cursor-pointer"
              >
                Lưu mật khẩu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL: XÁC NHẬN XÓA TÀI KHOẢN
      ===================================================================== */}
      {deleteTargetAcc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa tài khoản"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Xác nhận xóa tài khoản
              </h4>
              <button
                type="button"
                onClick={() => setDeleteTargetAcc(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-600 space-y-2">
              <p>
                Bạn có chắc muốn xóa tài khoản{' '}
                <strong className="font-mono text-slate-900">
                  {deleteTargetAcc.username}
                </strong>{' '}
                ({deleteTargetAcc.fullName})?
              </p>
              <p className="text-slate-500">
                Hồ sơ nhân sự và dữ liệu chấm công quá khứ vẫn được giữ nguyên.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetAcc(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="confirm-delete-account-btn"
                onClick={() => {
                  onDeleteAccount(deleteTargetAcc.id);
                  setDeleteTargetAcc(null);
                }}
                className="h-8 px-4 rounded-lg bg-[#EF4444] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Xóa tài khoản
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
