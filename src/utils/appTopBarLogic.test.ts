import test from 'node:test';
import assert from 'node:assert/strict';
import type { Employee, UserAccount } from '../types/hr.ts';
import {
  findMatchedEmployeeForUser,
  formatTopBarDate,
  formatTopBarDateTime,
  formatTopBarTimeWithSeconds,
  getBreadcrumbForState,
  getBreadcrumbNavigation,
  getMatchedEmployeeAvatarUrl,
  getQuickCreateActions,
  isValidAvatarUrl,
} from './appTopBarLogic.ts';

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    employeeCode: 'NV001',
    fullName: 'Trần Thu Trang',
    dob: '1995-01-01',
    gender: 'Nữ',
    cccd: '001095000001',
    phone: '0900000001',
    address: 'Hà Nội',
    department: 'Văn Phòng',
    joinDate: '2022-01-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: 'https://example.com/avatar.jpg',
    ...overrides,
  };
}

function makeUser(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    id: 'acc-1',
    username: 'trang',
    password: 'secret',
    fullName: 'Trần Thu Trang',
    role: 'admin',
    employeeCode: 'NV001',
    createdAt: '2026-01-01',
    ...overrides,
  };
}

test('getBreadcrumbForState maps every top-level module and ST sub-tab to Trang chủ > [Tab con]', () => {
  assert.deepEqual(getBreadcrumbForState('dashboard', 'overview', 'overview'), {
    parent: 'Trang chủ',
    current: 'Tổng quan hệ thống',
  });
  assert.deepEqual(getBreadcrumbForState('dashboard', 'overview', 'department_kpi'), {
    parent: 'Trang chủ',
    current: 'KPI Bộ phận',
  });
  assert.deepEqual(getBreadcrumbForState('org_chart'), {
    parent: 'Trang chủ',
    middle: 'Danh sách nhân sự',
    current: 'Sơ đồ tổ chức',
  });
  assert.deepEqual(getBreadcrumbForState('employees', 'overview', 'overview', 'list'), {
    parent: 'Trang chủ',
    middle: 'Nhân sự',
    current: 'Danh sách nhân sự',
  });
  assert.deepEqual(
    getBreadcrumbForState('employees', 'overview', 'overview', 'org_chart'),
    {
      parent: 'Trang chủ',
      middle: 'Danh sách nhân sự',
      current: 'Sơ đồ tổ chức',
    }
  );
  assert.deepEqual(getBreadcrumbForState('leave_logs'), {
    parent: 'Trang chủ',
    current: 'Đơn nghỉ',
  });
  assert.deepEqual(getBreadcrumbForState('overtime'), {
    parent: 'Trang chủ',
    current: 'Tăng ca',
  });
  assert.deepEqual(getBreadcrumbForState('annual_report'), {
    parent: 'Trang chủ',
    current: 'Báo cáo tổng hợp',
  });
  assert.deepEqual(getBreadcrumbForState('general_settings'), {
    parent: 'Trang chủ',
    current: 'Thiết lập chung',
  });

  assert.deepEqual(getBreadcrumbForState('st_work', 'overview'), {
    parent: 'Trang chủ',
    current: 'Tổng quan ST',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'products_catalog'), {
    parent: 'Trang chủ',
    current: 'Danh mục sản phẩm',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'new_products'), {
    parent: 'Trang chủ',
    current: 'Đơn giá mới',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'price_adjustments'), {
    parent: 'Trang chủ',
    current: 'Điều chỉnh đơn giá',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'change_requests'), {
    parent: 'Trang chủ',
    current: 'Phiếu yêu cầu',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'customer_quotes'), {
    parent: 'Trang chủ',
    current: 'Báo giá khách hàng',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'reports'), {
    parent: 'Trang chủ',
    current: 'Báo cáo ST',
  });

  assert.deepEqual(getBreadcrumbForState('settings'), {
    parent: 'Trang chủ',
    middle: 'Hệ thống / Cài đặt',
    current: 'Thông tin công ty',
  });
  assert.deepEqual(
    getBreadcrumbForState('settings', 'overview', 'overview', 'list', 'security_config'),
    {
      parent: 'Trang chủ',
      middle: 'Hệ thống / Cài đặt',
      current: 'Bảo mật và cấu hình',
    }
  );
  assert.deepEqual(
    getBreadcrumbForState('settings', 'overview', 'overview', 'list', 'appearance'),
    {
      parent: 'Trang chủ',
      middle: 'Hệ thống / Cài đặt',
      current: 'Giao diện & Hiển thị',
    }
  );
});

test('formatTopBarDate, formatTopBarTimeWithSeconds, and formatTopBarDateTime format properly', () => {
  const sampleTuesday = new Date(2026, 11, 1, 17, 46, 56);
  assert.equal(formatTopBarDate(sampleTuesday), 'Thứ 3, 01/12/2026');
  assert.equal(formatTopBarTimeWithSeconds(sampleTuesday), '17:46:56');
  assert.equal(formatTopBarDateTime(sampleTuesday), 'Thứ 3, 01/12/2026 • 17:46');

  const sampleSunday = new Date(2026, 11, 6, 8, 5, 9);
  assert.equal(formatTopBarDate(sampleSunday), 'CN, 06/12/2026');
  assert.equal(formatTopBarTimeWithSeconds(sampleSunday), '08:05:09');
});

test('getBreadcrumbNavigation returns parent target and sibling tabs', () => {
  const hrNav = getBreadcrumbNavigation('employees');
  assert.deepEqual(hrNav.parentTarget, { module: 'employees' });
  assert.equal(hrNav.siblings.length, 5);
  assert.equal(hrNav.siblings.find((s) => s.isActive)?.id, 'employees');
  assert.equal(hrNav.siblings.some((s) => s.id === 'org_chart'), false);

  const stNav = getBreadcrumbNavigation('st_work', 'products_catalog');
  assert.deepEqual(stNav.parentTarget, {
    module: 'st_work',
    stWorkSubTab: 'overview',
  });
  assert.equal(stNav.siblings.length, 7);
  assert.equal(
    stNav.siblings.some((s) => s.stWorkSubTab === 'price_adjustments'),
    true
  );
  assert.equal(
    stNav.siblings.find((s) => s.isActive)?.stWorkSubTab,
    'products_catalog'
  );

  const dashNav = getBreadcrumbNavigation('dashboard', 'overview', 'department_kpi');
  assert.deepEqual(dashNav.parentTarget, {
    module: 'dashboard',
    dashboardSubTab: 'overview',
  });
  assert.equal(dashNav.siblings.length, 2);
  assert.equal(
    dashNav.siblings.find((s) => s.isActive)?.dashboardSubTab,
    'department_kpi'
  );
});

test('getQuickCreateActions filters admin-only actions for standard users', () => {
  const adminActions = getQuickCreateActions(true);
  assert.equal(adminActions.length, 5);
  assert.equal(adminActions[0].id, 'add_employee');

  const userActions = getQuickCreateActions(false);
  assert.equal(userActions.length, 4);
  assert.equal(
    userActions.some((a) => a.id === 'add_employee'),
    false
  );
});

test('isValidAvatarUrl accepts http/https/data-image/relative paths and rejects empty or placeholder strings', () => {
  assert.equal(isValidAvatarUrl('https://cdn.example.com/a.png'), true);
  assert.equal(isValidAvatarUrl('http://localhost:3000/avatar.jpg'), true);
  assert.equal(isValidAvatarUrl('data:image/svg+xml;utf8,%3Csvg%3E'), true);
  assert.equal(isValidAvatarUrl('/images/user.png'), true);

  assert.equal(isValidAvatarUrl(''), false);
  assert.equal(isValidAvatarUrl('   '), false);
  assert.equal(isValidAvatarUrl(null), false);
  assert.equal(isValidAvatarUrl(undefined), false);
  assert.equal(isValidAvatarUrl('null'), false);
  assert.equal(isValidAvatarUrl('undefined'), false);
  assert.equal(isValidAvatarUrl('not-a-url'), false);
});

test('findMatchedEmployeeForUser matches by id, employeeCode, email, and fullName in priority order', () => {
  const empById = makeEmployee({
    id: 'acc-1',
    employeeCode: 'NV999',
    fullName: 'Other Name',
    avatarUrl: 'https://example.com/by-id.png',
  });
  const empByCode = makeEmployee({
    id: 'emp-2',
    employeeCode: ' nv001 ',
    fullName: 'Another Name',
    avatarUrl: 'https://example.com/by-code.png',
  });
  const empByEmail = Object.assign(
    makeEmployee({
      id: 'emp-3',
      employeeCode: 'NV003',
      fullName: 'Email Match',
      avatarUrl: 'https://example.com/by-email.png',
    }),
    { email: 'tv.trang95@gmail.com' }
  );
  const empByName = makeEmployee({
    id: 'emp-4',
    employeeCode: 'NV004',
    fullName: '  trần thu trang ',
    avatarUrl: 'https://example.com/by-name.png',
  });

  // 1. Matches by id first
  assert.equal(
    findMatchedEmployeeForUser(makeUser(), [empByName, empByCode, empById])?.id,
    'acc-1'
  );

  // 2. Falls back to employeeCode (case-insensitive, trimmed)
  assert.equal(
    findMatchedEmployeeForUser(makeUser({ id: 'other-id' }), [empByName, empByCode])?.id,
    'emp-2'
  );

  // 3. Falls back to email (via user.email or user.username)
  const userWithEmail = Object.assign(
    makeUser({ id: 'other-id', employeeCode: '' }),
    { email: 'TV.TRANG95@GMAIL.COM' }
  );
  assert.equal(
    findMatchedEmployeeForUser(userWithEmail, [empByName, empByEmail])?.id,
    'emp-3'
  );
  const userWithEmailUsername = makeUser({
    id: 'other-id',
    employeeCode: '',
    username: 'tv.trang95@gmail.com',
    fullName: 'No Name Match',
  });
  assert.equal(
    findMatchedEmployeeForUser(userWithEmailUsername, [empByName, empByEmail])?.id,
    'emp-3'
  );

  // 4. Falls back to fullName (case-insensitive, trimmed)
  assert.equal(
    findMatchedEmployeeForUser(
      makeUser({ id: 'other-id', employeeCode: '' }),
      [empByName]
    )?.id,
    'emp-4'
  );
});

test('getMatchedEmployeeAvatarUrl returns trimmed valid URL or null when missing/invalid', () => {
  const user = makeUser({ id: 'u1', employeeCode: 'NV002', fullName: 'Trần Thu Trang' });
  const empValid = makeEmployee({
    id: 'e1',
    employeeCode: 'NV002',
    avatarUrl: '  https://example.com/trang.png  ',
  });
  const empInvalid = makeEmployee({
    id: 'e2',
    employeeCode: 'NV002',
    avatarUrl: '   ',
  });

  assert.equal(
    getMatchedEmployeeAvatarUrl(user, [empValid]),
    'https://example.com/trang.png'
  );
  assert.equal(getMatchedEmployeeAvatarUrl(user, [empInvalid]), null);
  assert.equal(getMatchedEmployeeAvatarUrl(user, []), null);
});
