import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTopBarDateTime,
  getBreadcrumbForState,
  getQuickCreateActions,
} from './appTopBarLogic.ts';

test('getBreadcrumbForState maps every top-level module and ST sub-tab', () => {
  assert.deepEqual(getBreadcrumbForState('dashboard', 'overview'), {
    parent: 'Trang chủ',
    current: 'Tổng quan hệ thống',
  });
  assert.deepEqual(getBreadcrumbForState('org_chart'), {
    parent: 'Nhân sự',
    current: 'Sơ đồ tổ chức',
  });
  assert.deepEqual(getBreadcrumbForState('employees'), {
    parent: 'Nhân sự',
    current: 'Danh sách nhân sự',
  });
  assert.deepEqual(getBreadcrumbForState('leave_logs'), {
    parent: 'Nhân sự',
    current: 'Đơn nghỉ',
  });
  assert.deepEqual(getBreadcrumbForState('overtime'), {
    parent: 'Nhân sự',
    current: 'Tăng ca',
  });
  assert.deepEqual(getBreadcrumbForState('annual_report'), {
    parent: 'Nhân sự',
    current: 'Báo cáo tổng hợp',
  });
  assert.deepEqual(getBreadcrumbForState('general_settings'), {
    parent: 'Nhân sự',
    current: 'Thiết lập chung',
  });

  assert.deepEqual(getBreadcrumbForState('st_work', 'overview'), {
    parent: 'Quản lý công việc ST',
    current: 'Tổng quan ST',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'products_catalog'), {
    parent: 'Quản lý công việc ST',
    current: 'Danh mục sản phẩm',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'new_products'), {
    parent: 'Quản lý công việc ST',
    current: 'Đơn giá mới',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'change_requests'), {
    parent: 'Quản lý công việc ST',
    current: 'Phiếu yêu cầu',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'customer_quotes'), {
    parent: 'Quản lý công việc ST',
    current: 'Báo giá khách hàng',
  });
  assert.deepEqual(getBreadcrumbForState('st_work', 'reports'), {
    parent: 'Quản lý công việc ST',
    current: 'Báo cáo ST',
  });

  assert.deepEqual(getBreadcrumbForState('settings'), {
    parent: 'Hệ thống',
    current: 'Cài đặt & Quản trị dữ liệu',
  });
});

test('formatTopBarDateTime produces Vietnamese weekday + DD/MM/YYYY • HH:mm', () => {
  const sampleTuesday = new Date(2026, 11, 1, 17, 15, 0); // 2026-12-01 is Tuesday
  assert.equal(formatTopBarDateTime(sampleTuesday), 'Thứ 3, 01/12/2026 • 17:15');

  const sampleSunday = new Date(2026, 11, 6, 8, 5, 0);
  assert.equal(formatTopBarDateTime(sampleSunday), 'CN, 06/12/2026 • 08:05');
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
