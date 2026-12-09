import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findResourceByKey,
  getAllResources,
  PERMISSIONS_REGISTRY,
} from '../config/permissionsRegistry';
import {
  copyRolePermissions,
  createDefaultRBACConfig,
  DEFAULT_ROLES,
  deleteCustomRole,
  getRoleDisplayName,
  getRoleScope,
  hasRolePermission,
  normalizeRBACConfig,
  upsertRoleDefinition,
} from './permissionStorage';

test('PERMISSIONS_REGISTRY exposes all 4 modules and 18 unique resources', () => {
  assert.equal(PERMISSIONS_REGISTRY.length, 4);
  const all = getAllResources();
  const keys = all.map((r) => r.resource.key);
  assert.equal(keys.length, 18);
  assert.equal(new Set(keys).size, 18);

  for (const requiredKey of [
    'dashboard.overview',
    'dashboard.kpi',
    'hr.employees',
    'hr.leave_logs',
    'hr.overtime',
    'hr.glossary',
    'hr.reports',
    'hr.general_setup',
    'st.overview',
    'st.products',
    'st.new_products',
    'st.price_adjustments',
    'st.requests',
    'st.quotes',
    'st.reports',
    'sys.company_info',
    'sys.security_config',
    'sys.appearance',
  ]) {
    assert.ok(findResourceByKey(requiredKey), `Missing key ${requiredKey}`);
  }
});

test('admin role always has full permissions and company scope across all resources', () => {
  const cfg = createDefaultRBACConfig();
  assert.equal(DEFAULT_ROLES.length, 4);

  for (const entry of getAllResources()) {
    for (const act of entry.resource.actions) {
      assert.equal(
        hasRolePermission(cfg, 'admin', entry.resource.key, act),
        true
      );
    }
    assert.equal(getRoleScope(cfg, 'admin', entry.resource.key), 'company');
  }
  assert.equal(
    hasRolePermission(cfg, 'admin', 'future.unknown_resource', 'approve'),
    true
  );
});

test('group_leader, specialist, and user defaults reflect scoped access', () => {
  const cfg = createDefaultRBACConfig();

  assert.equal(hasRolePermission(cfg, 'group_leader', 'hr.leave_logs', 'approve'), true);
  assert.equal(getRoleScope(cfg, 'group_leader', 'hr.leave_logs'), 'group');
  assert.equal(hasRolePermission(cfg, 'group_leader', 'sys.security_config', 'view'), false);

  assert.equal(hasRolePermission(cfg, 'specialist', 'hr.employees', 'edit'), true);
  assert.equal(hasRolePermission(cfg, 'specialist', 'hr.employees', 'delete'), false);
  assert.equal(getRoleScope(cfg, 'specialist', 'hr.employees'), 'company');

  assert.equal(hasRolePermission(cfg, 'user', 'dashboard.overview', 'view'), true);
  assert.equal(hasRolePermission(cfg, 'user', 'hr.leave_logs', 'create'), true);
  assert.equal(hasRolePermission(cfg, 'user', 'hr.leave_logs', 'approve'), false);
  assert.equal(getRoleScope(cfg, 'user', 'hr.leave_logs'), 'self');
});

test('custom role creation, copyRolePermissions, and deletion protect system roles', () => {
  const initial = createDefaultRBACConfig();
  const { config: withCustom, role } = upsertRoleDefinition(initial, {
    name: 'Kế toán tiền lương',
    description: 'Kiểm tra công và tăng ca cuối tháng',
  });

  assert.ok(role.id.startsWith('ke_toan_tien_luong'));
  assert.equal(role.isSystem, false);
  assert.equal(
    getRoleDisplayName(role.id, withCustom.roles),
    'Kế toán tiền lương'
  );

  const copied = copyRolePermissions(withCustom, 'specialist', role.id);
  assert.equal(hasRolePermission(copied, role.id, 'hr.reports', 'view'), true);
  assert.equal(getRoleScope(copied, role.id, 'hr.reports'), 'company');

  // Cannot overwrite admin via copy
  const adminSafe = copyRolePermissions(copied, 'user', 'admin');
  assert.equal(
    hasRolePermission(adminSafe, 'admin', 'sys.security_config', 'delete'),
    true
  );

  // Cannot delete system role, can delete custom role
  const afterProtectedDelete = deleteCustomRole(copied, 'group_leader');
  assert.ok(afterProtectedDelete.roles.some((r) => r.id === 'group_leader'));

  const afterCustomDelete = deleteCustomRole(copied, role.id);
  assert.equal(
    afterCustomDelete.roles.some((r) => r.id === role.id),
    false
  );
});

test('normalizeRBACConfig merges legacy configs safely and preserves admin lock', () => {
  const normalized = normalizeRBACConfig({
    roles: [{ id: 'admin', name: 'Hacked' }, { id: 'qa_lead', name: 'QA Lead' }],
    rolePermissions: {
      admin: { 'hr.employees': { actions: { view: false }, scope: 'self' } },
      qa_lead: { 'st.products': { actions: { view: true, edit: true }, scope: 'group' } },
    },
  });

  assert.equal(hasRolePermission(normalized, 'admin', 'hr.employees', 'view'), true);
  assert.equal(getRoleScope(normalized, 'admin', 'hr.employees'), 'company');
  assert.equal(hasRolePermission(normalized, 'qa_lead', 'st.products', 'edit'), true);
  assert.equal(hasRolePermission(normalized, 'qa_lead', 'st.products', 'delete'), false);
});
