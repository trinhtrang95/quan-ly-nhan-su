import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDashboardKPIs,
  formatDateVN,
  parseComparableDate,
  sortEmployees,
} from './hrCalculations';
import { parseEmployeesFromCsvText } from './exportUtils';
import {
  composeAddressFromParts,
  DEFAULT_COMMUNES_BY_PROVINCE,
  parseAddressIntoParts,
  VN_28_PROVINCES,
  VN_34_PROVINCES,
  VN_6_CENTRAL_CITIES,
} from './vnAddressData';
import {
  INITIAL_EMPLOYEES,
  INITIAL_LEAVE_RECORDS,
} from '../data/mockData';
import { Employee, LeaveRecord } from '../types/hr';

test('formatDateVN converts YYYY-MM-DD and DD/MM/YYYY into DD/MM/YYYY accurately', () => {
  assert.equal(formatDateVN('2026-11-12'), '12/11/2026');
  assert.equal(formatDateVN('1995-04-05'), '05/04/1995');
  assert.equal(formatDateVN('5/4/1995'), '05/04/1995');
  assert.equal(formatDateVN(''), '');
  assert.equal(formatDateVN('-'), '');
});

test('VN_34_PROVINCES contains exact 6 central cities + 28 provinces = 34 unique post-merger units and round-trips addresses cleanly', () => {
  assert.equal(VN_6_CENTRAL_CITIES.length, 6);
  assert.deepEqual(VN_6_CENTRAL_CITIES, [
    'Hà Nội',
    'TP. Hồ Chí Minh',
    'Hải Phòng',
    'Đà Nẵng',
    'Cần Thơ',
    'Huế',
  ]);
  assert.equal(VN_28_PROVINCES.length, 28);
  assert.equal(VN_34_PROVINCES.length, 34);
  assert.equal(new Set(VN_34_PROVINCES).size, 34);

  // Every single one of the 34 provinces/cities has commune suggestions configured
  for (const prov of VN_34_PROVINCES) {
    assert.ok(
      Array.isArray(DEFAULT_COMMUNES_BY_PROVINCE[prov]) &&
        DEFAULT_COMMUNES_BY_PROVINCE[prov].length > 0,
      `Missing communes for ${prov}`
    );
  }

  const composed = composeAddressFromParts(
    'Thôn Đồng Tiến',
    'Xã Lương Sơn',
    'Phú Thọ'
  );
  assert.equal(composed, 'Thôn Đồng Tiến, Xã Lương Sơn, Phú Thọ');

  const parsed = parseAddressIntoParts(composed);
  assert.deepEqual(parsed, {
    detail: 'Thôn Đồng Tiến',
    commune: 'Xã Lương Sơn',
    province: 'Phú Thọ',
  });

  // Also handles "Tỉnh Phú Thọ" or merged province "Tỉnh Hòa Bình" prefix when splitting existing addresses
  const parsedWithPrefix = parseAddressIntoParts(
    'KCN Lương Sơn, Xã Hòa Sơn, Tỉnh Phú Thọ'
  );
  assert.deepEqual(parsedWithPrefix, {
    detail: 'KCN Lương Sơn',
    commune: 'Xã Hòa Sơn',
    province: 'Phú Thọ',
  });

  const parsedMergedAlias = parseAddressIntoParts(
    'Xóm 2, Xã Lương Sơn, Tỉnh Hòa Bình'
  );
  assert.deepEqual(parsedMergedAlias, {
    detail: 'Xóm 2',
    commune: 'Xã Lương Sơn',
    province: 'Hòa Bình',
  });

  // Empty or "-" address returns empty parts
  assert.deepEqual(parseAddressIntoParts('-'), {
    detail: '',
    commune: '',
    province: '',
  });
});

test('sortEmployees sorts by department, status, and joinDate and pushes empty "-" values to bottom', () => {
  assert.ok(
    (parseComparableDate('2022-05-10') || 0) <
      (parseComparableDate('15/08/2023') || 0)
  );

  const sample: Employee[] = [
    {
      ...INITIAL_EMPLOYEES[0],
      id: '1',
      employeeCode: 'NV001',
      fullName: 'An',
      department: '',
      joinDate: '',
      status: 'Tạm nghỉ',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: '2',
      employeeCode: 'NV002',
      fullName: 'Bình',
      department: 'Tổ Cơ khí',
      joinDate: '15/08/2024',
      status: 'Đang làm việc',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: '3',
      employeeCode: 'NV003',
      fullName: 'Cường',
      department: 'Ban Giám đốc',
      joinDate: '2021-03-01',
      status: 'Đã nghỉ việc',
    },
  ];

  const deptAsc = sortEmployees(sample, 'department', 'asc');
  assert.deepEqual(
    deptAsc.map((e) => e.employeeCode),
    ['NV003', 'NV002', 'NV001']
  );

  const joinAsc = sortEmployees(sample, 'joinDate', 'asc');
  assert.deepEqual(
    joinAsc.map((e) => e.employeeCode),
    ['NV003', 'NV002', 'NV001']
  );

  const statusAsc = sortEmployees(sample, 'status', 'asc');
  assert.equal(statusAsc.length, 3);

  const prioritySample: Employee[] = [
    {
      ...INITIAL_EMPLOYEES[0],
      id: 'p1',
      employeeCode: 'NV010',
      fullName: 'Nhân viên ME',
      department: 'ME',
      position: 'Nhân viên',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: 'p2',
      employeeCode: 'NV009',
      fullName: 'Phó nhóm ME',
      department: 'ME',
      position: 'Phó nhóm',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: 'p3',
      employeeCode: 'NV008',
      fullName: 'Trưởng nhóm ME',
      department: 'ME',
      position: 'Trưởng nhóm',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: 'p4',
      employeeCode: 'NV007',
      fullName: 'Trưởng bộ phận ME',
      department: 'ME',
      position: 'Trưởng bộ phận',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: 'p5',
      employeeCode: 'NV002',
      fullName: 'Nhân viên JIG 2',
      department: 'JIG/AUTO 2',
      position: 'Nhân viên',
    },
    {
      ...INITIAL_EMPLOYEES[0],
      id: 'p6',
      employeeCode: 'NV001',
      fullName: 'Quản lý chung',
      department: 'Quản lý chung',
      position: 'Trưởng bộ phận',
    },
  ];

  const defaultSorted = sortEmployees(prioritySample, null, null);
  assert.deepEqual(
    defaultSorted.map((e) => e.id),
    ['p6', 'p5', 'p4', 'p3', 'p2', 'p1']
  );
});

test('parseEmployeesFromCsvText supports full 12-column template and enforces unique employeeCode and registered groups', () => {
  const registeredGroups = [
    { id: 'g1', name: 'Phòng Kỹ thuật & CNTT', code: 'KT', color: '#0D9488' },
  ];

  const csvValid = [
    'STT,Mã nhân viên,Họ tên,Ngày sinh,Giới tính,Địa chỉ,Số CCCD,Ngày cấp CCCD,Nhóm / Bộ phận,Chức danh,Ngày vào,Trạng thái',
    '1,NV101,Nguyễn Văn A,,,"Thôn 1, Xã Lương Sơn, Phú Thọ",,,Phòng Kỹ thuật & CNTT,Trưởng nhóm,2024-02-10,Đang làm việc',
    '2,NV102,Trần Thị B,,,,,,Nhóm Chưa Đăng Ký,,,Tạm nghỉ',
  ].join('\n');

  const res1 = parseEmployeesFromCsvText(csvValid, [], registeredGroups, 12);
  assert.equal(res1.duplicateCodes.length, 0);
  assert.equal(res1.employees.length, 2);
  assert.equal(res1.employees[0].department, 'Phòng Kỹ thuật & CNTT');
  assert.equal(res1.employees[0].position, 'Trưởng nhóm');
  assert.equal(res1.employees[0].joinDate, '2024-02-10');
  assert.equal(res1.employees[0].address, 'Thôn 1, Xã Lương Sơn, Phú Thọ');
  assert.equal(res1.employees[0].status, 'Đang làm việc');

  // NV102 has unregistered group -> automatically cleared to ""
  assert.equal(res1.employees[1].department, '');
  assert.equal(res1.employees[1].status, 'Tạm nghỉ');

  // Duplicate check against existingEmployees
  const resDup = parseEmployeesFromCsvText(
    csvValid,
    [res1.employees[0]],
    registeredGroups,
    12
  );
  assert.deepEqual(resDup.duplicateCodes, ['NV101']);
});

test('calculateDashboardKPIs computes accurate KPI metrics from seed data', () => {
  const kpis = calculateDashboardKPIs(
    INITIAL_EMPLOYEES,
    INITIAL_LEAVE_RECORDS,
    '2026-11-12',
    11,
    2026
  );

  assert.equal(kpis.totalEmployees, 8);
  assert.equal(kpis.activeEmployees, 8);
  assert.equal(kpis.onLeaveToday, 2);
  assert.equal(kpis.lateCountInMonth, 4);
  assert.equal(kpis.lateHoursInMonth, 5);
  assert.equal(kpis.lowLeaveEmployeesCount, 3);
});

test('Supabase row mapping preserves empty optional fields without fake defaults', async () => {
  const { mapSupabaseRowToEmployee } = await import('./supabaseService');

  const emp = mapSupabaseRowToEmployee({
    id: 'uuid-123',
    employee_code: 'NV099',
    full_name: 'Đỗ Hoàng Sơn',
    dob: null,
    gender: null,
    cccd: null,
    cccd_date: null,
    phone: null,
    address: null,
    department: null,
    position: null,
    join_date: '2025-01-15',
    avatar_url: null,
    annual_leave_quota: 14,
    status: 'Đang làm việc',
  });

  assert.equal(emp.id, 'uuid-123');
  assert.equal(emp.employeeCode, 'NV099');
  assert.equal(emp.dob, '');
  assert.equal(emp.gender, '');
  assert.equal(emp.department, '');
  assert.equal(emp.position, '');
  assert.equal(emp.joinDate, '2025-01-15');
});

test('employeeColumns catalog defines all 6 groups and extracts accurate values for table and Excel export', async () => {
  const {
    EMPLOYEE_COLUMN_GROUPS,
    DEFAULT_VISIBLE_EMPLOYEE_COLUMNS,
    getEmployeeColumnTextValue,
    parseFamilyInfoParts,
  } = await import('./employeeColumns');

  assert.equal(EMPLOYEE_COLUMN_GROUPS.length, 6);
  assert.deepEqual(DEFAULT_VISIBLE_EMPLOYEE_COLUMNS, [
    'department',
    'position',
    'address',
    'joinDate',
    'status',
  ]);

  const parsedFam = parseFamilyInfoParts('Vợ: Nguyễn Thị Lan - 0987654321');
  assert.equal(parsedFam.relation, 'Vợ');
  assert.equal(parsedFam.name, 'Nguyễn Thị Lan');
  assert.equal(parsedFam.phone, '0987654321');

  const sampleEmp: Employee = {
    ...INITIAL_EMPLOYEES[0],
    dob: '1996-05-10',
    joinDate: '2023-11-01',
    familyInfo: 'Vợ: Nguyễn Thị Lan - 0987654321',
  };
  assert.equal(getEmployeeColumnTextValue(sampleEmp, 'age'), '30 tuổi');
  assert.equal(
    getEmployeeColumnTextValue(sampleEmp, 'emergencyContactName'),
    'Nguyễn Thị Lan'
  );
  assert.equal(
    getEmployeeColumnTextValue(sampleEmp, 'emergencyContactRelation'),
    'Vợ'
  );
  assert.equal(
    getEmployeeColumnTextValue(sampleEmp, 'emergencyContactPhone'),
    '0987654321'
  );
});

test('calculateMonthlyAttendanceMatrix generates accurate 30/31 day columns, today highlight, short group codes, and standardized PN/CĐ/KL/ĐM badges', async () => {
  const {
    calculateMonthlyAttendanceMatrix,
    formatLateDurationBadge,
    getShortGroupCode,
  } = await import('./hrCalculations');

  assert.equal(formatLateDurationBadge(0.5), '30p');
  assert.equal(formatLateDurationBadge(0.25), '15p');
  assert.equal(formatLateDurationBadge(1.5), '1.5h');
  assert.equal(formatLateDurationBadge(2), '2h');

  assert.equal(getShortGroupCode('PE'), 'PE');
  assert.equal(getShortGroupCode('ST'), 'ST');
  assert.equal(getShortGroupCode('Quản lý chung'), 'QLC');
  assert.equal(getShortGroupCode('JIG/AUTO 2'), 'JIG 2');
  assert.equal(getShortGroupCode('DOCUMENT'), 'DOC');

  const report = calculateMonthlyAttendanceMatrix(
    INITIAL_EMPLOYEES,
    INITIAL_LEAVE_RECORDS,
    2026,
    11,
    'ALL',
    '',
    '2026-11-15'
  );

  assert.equal(report.year, 2026);
  assert.equal(report.month, 11);
  assert.equal(report.daysInMonth, 30);
  assert.equal(report.dayColumns.length, 30);
  assert.equal(report.dayColumns[14].dayLabel, '15');
  assert.equal(report.dayColumns[14].isToday, true);
  assert.equal(report.rows.length, INITIAL_EMPLOYEES.length);

  // Verify standardized badge codes are strictly in ['PN', 'CĐ', 'KL', 'ĐM']
  const allBadges = report.rows.flatMap((r) =>
    Object.values(r.dayBadges).flat()
  );
  assert.ok(allBadges.length > 0);
  for (const b of allBadges) {
    assert.ok(['PN', 'CĐ', 'KL', 'ĐM'].includes(b.code));
    assert.ok(b.durationText.length > 0);
  }
});

test('calculateLeaveAccrualBreakdown accurately computes [Phép tích lũy] + [Phép năm cũ dồn sang] - [Đã nghỉ]', async () => {
  const { calculateLeaveAccrualBreakdown } = await import('./hrCalculations');

  const emp: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-accrual-1',
    joinDate: '2024-01-01',
    standardAnnualLeave: 12,
    carriedOverLeave: 2,
  };

  // Monthly accrual up to November (month 11) with carryover enabled:
  // Accrued = 11, Carryover = 2, Used = 3 -> Remaining = 11 + 2 - 3 = 10
  const monthlyWithCarry = calculateLeaveAccrualBreakdown(
    emp,
    [
      {
        id: 'rec-1',
        employeeId: 'emp-accrual-1',
        type: 'annual_leave',
        startDate: '2026-05-10',
        endDate: '2026-05-12',
        amount: 3,
        reason: 'Nghỉ phép năm',
        createdAt: '2026-05-01',
        approvedBy: 'Admin',
      },
    ],
    2026,
    11,
    { accrualMode: 'monthly', allowCarryOver: true }
  );

  assert.equal(monthlyWithCarry.accruedLeaveDays, 11);
  assert.equal(monthlyWithCarry.carriedOverLeaveDays, 2);
  assert.equal(monthlyWithCarry.usedAnnualLeaveDays, 3);
  assert.equal(monthlyWithCarry.remainingAnnualLeave, 10);

  // Upfront accrual without carryover:
  // Accrued = 12, Carryover = 0, Used = 3 -> Remaining = 12 + 0 - 3 = 9
  const upfrontNoCarry = calculateLeaveAccrualBreakdown(
    emp,
    [
      {
        id: 'rec-1',
        employeeId: 'emp-accrual-1',
        type: 'annual_leave',
        startDate: '2026-05-10',
        endDate: '2026-05-12',
        amount: 3,
        reason: 'Nghỉ phép năm',
        createdAt: '2026-05-01',
        approvedBy: 'Admin',
      },
    ],
    2026,
    11,
    { accrualMode: 'upfront', allowCarryOver: false }
  );

  assert.equal(upfrontNoCarry.accruedLeaveDays, 12);
  assert.equal(upfrontNoCarry.carriedOverLeaveDays, 0);
  assert.equal(upfrontNoCarry.usedAnnualLeaveDays, 3);
  assert.equal(upfrontNoCarry.remainingAnnualLeave, 9);
});

test('Go-Live Tháng 11/2026: Chốt số dư phép đầu kỳ (Tồn 2025 = 2, Đã nghỉ đến 31/10 = 5) hoàn thiện phương trình 11 + 2 = 13, Còn lại = 13 - 5 = 8 và cộng dồn đơn mới từ tháng 11', async () => {
  const {
    calculateLeaveAccrualBreakdown,
    saveLeaveBalancesBatch,
    clearLeaveBalancesStorage,
  } = await import('./hrCalculations');
  const { parseOpeningLeaveBalanceText } = await import('./exportUtils');

  clearLeaveBalancesStorage();

  const csvTemplateContent = [
    'Mã NV,Họ và tên,Tồn phép năm cũ (2025),Đã nghỉ (đến 31/10)',
    'NV001,Trịnh Quốc Khánh,2,5',
    'NV002,Lương Thị Mai Hương,1.5,4',
  ].join('\n');

  const parsed = parseOpeningLeaveBalanceText(
    csvTemplateContent,
    INITIAL_EMPLOYEES
  );
  assert.equal(parsed.matchedRows.length, 2);
  assert.equal(parsed.matchedRows[0].employeeCode, 'NV001');
  assert.equal(parsed.matchedRows[0].carried_over, 2);
  assert.equal(parsed.matchedRows[0].used_leave, 5);

  // Overwrite balances in leave_balances without creating any fake leave_logs
  const balancesMap = saveLeaveBalancesBatch(
    parsed.matchedRows.map((r) => ({
      employeeCode: r.employeeCode,
      employeeId: r.employee.id,
      fullName: r.fullName,
      carried_over: r.carried_over,
      used_leave: r.used_leave,
      cutoffDate: '2026-10-31',
    })),
    INITIAL_LEAVE_RECORDS,
    2026
  );

  // Verify November (month 11) equation for NV001 (with <5 years seniority):
  // Tích lũy năm nay = 11, Tồn năm trước = 2, Tổng quỹ phép = 13, Đã nghỉ = 5, Còn lại = 8
  const nv001Under5Y: Employee = {
    ...INITIAL_EMPLOYEES[0],
    joinDate: '2023-01-10',
  };
  const nv001Breakdown = calculateLeaveAccrualBreakdown(
    nv001Under5Y,
    INITIAL_LEAVE_RECORDS,
    2026,
    11,
    { accrualMode: 'monthly', allowCarryOver: true },
    12,
    balancesMap
  );

  assert.equal(nv001Breakdown.accruedLeaveDays, 11);
  assert.equal(nv001Breakdown.carriedOverLeaveDays, 2);
  assert.equal(nv001Breakdown.totalLeaveFund, 13);
  assert.equal(nv001Breakdown.usedAnnualLeaveDays, 5);
  assert.equal(nv001Breakdown.remainingAnnualLeave, 8);

  // Now simulate a new leave record arising in November 2026 (after the 31/10 cutoff)
  const recordsWithNewNovLeave = [
    ...INITIAL_LEAVE_RECORDS,
    {
      id: 'rec-new-nov-2026',
      employeeId: nv001Under5Y.id,
      type: 'annual_leave' as const,
      startDate: '2026-11-20',
      endDate: '2026-11-21',
      amount: 2,
      reason: 'Nghỉ phép phát sinh mới tháng 11',
      createdAt: '2026-11-20',
      approvedBy: 'HR',
    },
  ];

  const afterNewNovLeave = calculateLeaveAccrualBreakdown(
    nv001Under5Y,
    recordsWithNewNovLeave,
    2026,
    11,
    { accrualMode: 'monthly', allowCarryOver: true },
    12,
    balancesMap
  );

  assert.equal(afterNewNovLeave.usedAnnualLeaveDays, 7); // 5 + 2
  assert.equal(afterNewNovLeave.remainingAnnualLeave, 6); // 13 - 7

  clearLeaveBalancesStorage();
});

test('Kịch bản kiểm thử (Acceptance Criteria): Nguyễn Thị Mai (Tồn năm trước = 0, Tích lũy = 1 -> Tổng = 1). Tạo đơn nghỉ 1 ngày -> Đã nghỉ = 1, Còn lại = 0; NV mới tháng 11 thử việc = 0', async () => {
  const { calculateLeaveAccrualBreakdown } = await import('./hrCalculations');

  const maiEmp: Employee = {
    ...INITIAL_EMPLOYEES[1],
    id: 'emp-mai-test',
    employeeCode: 'NV999',
    fullName: 'Nguyễn Thị Mai',
    joinDate: '2025-01-01',
    join_date: '2025-01-01',
    standardAnnualLeave: 12,
    carriedOverLeave: 0,
  };

  // Tháng 1 với nhân sự đã qua thử việc (vào từ năm trước): 12/12 * 1 = 1 ngày tích lũy
  const breakdownBefore = calculateLeaveAccrualBreakdown(
    maiEmp,
    [],
    2026,
    1,
    { accrualMode: 'monthly', allowCarryOver: false },
    12
  );

  assert.equal(breakdownBefore.carriedOverLeaveDays, 0);
  assert.equal(breakdownBefore.accruedLeaveDays, 1);
  assert.equal(breakdownBefore.totalLeaveFund, 1);
  assert.equal(breakdownBefore.usedAnnualLeaveDays, 0);
  assert.equal(breakdownBefore.remainingAnnualLeave, 1);

  // Thao tác 1: HR tạo 1 đơn nghỉ phép năm (Số ngày = 1) cho Mai -> Còn lại = 0
  const recordsWithMaiLeave = [
    {
      id: 'rec-mai-1',
      employeeId: 'emp-mai-test',
      type: 'annual_leave' as const,
      startDate: '2026-01-15',
      endDate: '2026-01-15',
      amount: 1,
      reason: 'Nghỉ phép năm',
      createdAt: '2026-01-15',
      approvedBy: 'Admin',
    },
  ];

  const breakdownAfter = calculateLeaveAccrualBreakdown(
    maiEmp,
    recordsWithMaiLeave,
    2026,
    1,
    { accrualMode: 'monthly', allowCarryOver: false },
    12
  );

  assert.equal(breakdownAfter.carriedOverLeaveDays, 0);
  assert.equal(breakdownAfter.accruedLeaveDays, 1);
  assert.equal(breakdownAfter.totalLeaveFund, 1);
  assert.equal(breakdownAfter.usedAnnualLeaveDays, 1);
  assert.equal(breakdownAfter.remainingAnnualLeave, 0);

  // Nhân sự mới vào ngày 01/11/2026 vẫn trong 2 tháng thử việc tại tháng 11 -> Tích lũy = 0
  const maiJoinNov: Employee = {
    ...maiEmp,
    joinDate: '2026-11-01',
    join_date: '2026-11-01',
  };
  const probationNov = calculateLeaveAccrualBreakdown(
    maiJoinNov,
    [],
    2026,
    11,
    { accrualMode: 'monthly', allowCarryOver: true },
    12
  );
  assert.equal(probationNov.accruedLeaveDays, 0);
});

test('Kiểm thử Nguyễn Thị Mai: Chốt số đầu kỳ đã nghỉ 10 ngày (đến 31/10) + 1 ngày nghỉ ngày 16/11 (kể cả khi đơn 16/11 đã tồn tại trước khi import) -> Tổng đã nghỉ = 11', async () => {
  const {
    calculateLeaveAccrualBreakdown,
    performRetroactiveLeaveScanAndSync,
    saveLeaveBalancesBatch,
    clearLeaveBalancesStorage,
  } = await import('./hrCalculations');

  clearLeaveBalancesStorage();

  const maiEmp: Employee = {
    ...INITIAL_EMPLOYEES[1],
    id: '765601c8-65cd-46f5-b394-f1bb2bfe3259',
    employeeCode: '23041003',
    fullName: 'Nguyễn Thị Mai',
    joinDate: '2023-04-10',
    standardAnnualLeave: 12,
  };

  // Đơn nghỉ phép ngày 16/11 đã tồn tại trong bảng Đơn nghỉ (leave_logs)
  const novRecords = [
    {
      id: 'ae95161d-5030-492d-956a-797c5511ce45',
      employeeId: '765601c8-65cd-46f5-b394-f1bb2bfe3259',
      type: 'annual_leave' as const,
      startDate: '2026-11-16',
      endDate: '2026-11-16',
      amount: 1,
      reason: 'Nghỉ phép ngày 16/11',
      createdAt: '2026-11-16',
      approvedBy: 'HR',
    },
  ];

  // Import file chốt số đầu kỳ đến 31/10 (với used_leave = 10) trong khi novRecords đã tồn tại
  const balancesMap = saveLeaveBalancesBatch(
    [
      {
        employeeCode: '23041003',
        employeeId: '765601c8-65cd-46f5-b394-f1bb2bfe3259',
        fullName: 'Nguyễn Thị Mai',
        carried_over: 2,
        used_leave: 10,
        cutoffDate: '2026-10-31',
      },
    ],
    novRecords,
    2026
  );

  const breakdown = calculateLeaveAccrualBreakdown(
    maiEmp,
    novRecords,
    2026,
    11,
    { accrualMode: 'monthly', allowCarryOver: true },
    12,
    balancesMap
  );

  assert.equal(breakdown.usedAnnualLeaveDays, 11); // 10 (chốt đến 31/10) + 1 (ngày 16/11) = 11
  assert.equal(breakdown.accruedLeaveDays, 11); // Tích lũy tháng 11 cho định mức 12 = 11
  assert.equal(breakdown.carriedOverLeaveDays, 2); // Tồn cũ = 2
  assert.equal(breakdown.totalLeaveFund, 13); // 11 + 2 = 13
  assert.equal(breakdown.remainingAnnualLeave, 2); // 13 - 11 = 2

  const scannedMap = performRetroactiveLeaveScanAndSync([maiEmp], novRecords, 2026);
  assert.equal(scannedMap['23041003'], 11);

  clearLeaveBalancesStorage();
});

test('calculateSeniorityText & calculateTotalQuota: Luật Lao động 5 năm + 1 ngày phép và Cascading Calculation sang Tích lũy, Tổng quỹ phép, Còn lại', async () => {
  const {
    calculateSeniorityText,
    calculateTotalQuota,
    calculateLeaveAccrualBreakdown,
  } = await import('./hrCalculations');

  // 1. Dưới 1 năm -> hiển thị số tháng (VD: 5 tháng)
  assert.equal(
    calculateSeniorityText('2026-06-10', '2026-11-16'),
    '5 tháng'
  );
  assert.equal(calculateTotalQuota('2026-06-10', 12, '2026-11-16'), 12);

  // 2. Từ 1 năm trở lên (< 5 năm) -> hiển thị năm và tháng, định mức = 12
  assert.equal(
    calculateSeniorityText('2023-04-10', '2026-11-16'),
    '3 năm 7 tháng'
  );
  assert.equal(calculateTotalQuota('2023-04-10', 12, '2026-11-16'), 12);

  // 3. Đủ 5 năm trở lên (VD: 5 năm 2 tháng) -> bonus_leave = 1 -> định mức = 13
  assert.equal(
    calculateSeniorityText('2021-09-10', '2026-11-16'),
    '5 năm 2 tháng'
  );
  assert.equal(calculateTotalQuota('2021-09-10', 12, '2026-11-16'), 13);

  // 4. Đủ 10 năm trở lên (VD: Đoàn Văn Chiến 2013-01-06 -> 13 năm 10 tháng) -> bonus_leave = 2 -> định mức = 14
  assert.equal(
    calculateSeniorityText('2013-01-06', '2026-11-16'),
    '13 năm 10 tháng'
  );
  assert.equal(calculateTotalQuota('2013-01-06', 12, '2026-11-16'), 14);

  // 5. Cascading Calculation: Nhân sự có thâm niên 13 năm (Định mức = 14)
  const seniorEmp: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-senior-10y',
    employeeCode: '13010601',
    fullName: 'Đoàn Văn Chiến',
    joinDate: '2013-01-06',
    join_date: '2013-01-06',
    standardAnnualLeave: 12,
    carriedOverLeave: 1,
  };

  // Upfront mode: Tích lũy năm nay = 14, Tồn = 1 -> Tổng = 15, Đã nghỉ = 4 -> Còn lại = 11
  const upfrontSenior = calculateLeaveAccrualBreakdown(
    seniorEmp,
    [
      {
        id: 'rec-senior-1',
        employeeId: 'emp-senior-10y',
        type: 'annual_leave',
        startDate: '2026-08-10',
        endDate: '2026-08-13',
        amount: 4,
        reason: 'Nghỉ phép năm',
        createdAt: '2026-08-10',
        approvedBy: 'HR',
      },
    ],
    2026,
    11,
    { accrualMode: 'upfront', allowCarryOver: true },
    12
  );

  assert.equal(upfrontSenior.baseQuota, 12);
  assert.equal(upfrontSenior.bonusLeave, 2);
  assert.equal(upfrontSenior.annualQuota, 14);
  assert.equal(upfrontSenior.accruedLeaveDays, 14);
  assert.equal(upfrontSenior.carriedOverLeaveDays, 1);
  assert.equal(upfrontSenior.totalLeaveFund, 15);
  assert.equal(upfrontSenior.usedAnnualLeaveDays, 4);
  assert.equal(upfrontSenior.remainingAnnualLeave, 11);

  // Monthly mode at month 11: 11 base months + 2 seniority bonus days = 13 accrued days
  const monthlySenior = calculateLeaveAccrualBreakdown(
    seniorEmp,
    [],
    2026,
    11,
    { accrualMode: 'monthly', allowCarryOver: true },
    12
  );
  assert.equal(monthlySenior.annualQuota, 14);
  assert.equal(monthlySenior.accruedLeaveDays, 13);
  assert.equal(monthlySenior.totalLeaveFund, 14); // 13 + 1 carried over
});

test('Quỹ phép năm tự động cập nhật ngay ngày mùng 1 sang tháng mới (30/11 -> 01/12/2026 nhảy lên 12 tháng tích lũy) và giữ nguyên thử việc / tồn / đã nghỉ', async () => {
  const {
    resolveEffectiveAccrualMonth,
    calculateLeaveAccrualBreakdown,
    calculateAnnualMatrixReport,
  } = await import('./hrCalculations');

  const nov30 = new Date(2026, 10, 30, 23, 59, 0);
  const dec01 = new Date(2026, 11, 1, 0, 1, 0);
  const jan01Next = new Date(2027, 0, 1, 0, 1, 0);

  // 1. Tự động lấy tháng thực tế của hệ thống khi xem năm hiện tại
  assert.equal(resolveEffectiveAccrualMonth(2026, undefined, nov30), 11);
  assert.equal(resolveEffectiveAccrualMonth(2026, undefined, dec01), 12);
  assert.equal(resolveEffectiveAccrualMonth(2027, undefined, jan01Next), 1);
  assert.equal(resolveEffectiveAccrualMonth(2026, undefined, jan01Next), 12);

  // 2. Nhân sự làm từ đầu năm (hoặc trước 2026): ngày 01/12/2026 nhảy lên 12 + thâm niên
  const regularEmp: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-dec-regular',
    employeeCode: 'NV_DEC_1',
    fullName: 'Trần Văn An',
    joinDate: '2024-01-10',
    standardAnnualLeave: 12,
    carriedOverLeave: 2,
  };
  const seniorEmp10Y: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-dec-senior',
    employeeCode: 'NV_DEC_2',
    fullName: 'Đoàn Văn Chiến',
    joinDate: '2013-01-06',
    standardAnnualLeave: 12,
    carriedOverLeave: 1,
  };

  const mixedRecords = [
    {
      id: 'rec-dec-annual',
      employeeId: regularEmp.id,
      type: 'annual_leave' as const,
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 3,
      reason: 'Nghỉ phép năm',
      createdAt: '2026-12-01',
      approvedBy: 'HR',
    },
    {
      id: 'rec-dec-unpaid',
      employeeId: regularEmp.id,
      type: 'unpaid_leave' as const,
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 2,
      reason: 'Nghỉ không lương',
      createdAt: '2026-12-01',
      approvedBy: 'HR',
    },
    {
      id: 'rec-dec-regime',
      employeeId: regularEmp.id,
      type: 'regime_leave' as const,
      startDate: '2026-11-10',
      endDate: '2026-11-10',
      amount: 1,
      reason: 'Nghỉ chế độ',
      createdAt: '2026-11-10',
      approvedBy: 'HR',
    },
    {
      id: 'rec-dec-late',
      employeeId: regularEmp.id,
      type: 'late_early' as const,
      startDate: '2026-11-12',
      endDate: '2026-11-12',
      amount: 1.5,
      reason: 'Đi muộn',
      createdAt: '2026-11-12',
      approvedBy: 'HR',
    },
  ];

  const novBreakdown = calculateLeaveAccrualBreakdown(
    regularEmp,
    mixedRecords,
    2026,
    undefined,
    { accrualMode: 'monthly', allowCarryOver: true },
    12,
    undefined,
    nov30
  );
  assert.equal(novBreakdown.accruedLeaveDays, 11);

  const decBreakdown = calculateLeaveAccrualBreakdown(
    regularEmp,
    mixedRecords,
    2026,
    undefined,
    { accrualMode: 'monthly', allowCarryOver: true },
    12,
    undefined,
    dec01
  );
  assert.equal(decBreakdown.accruedLeaveDays, 12);
  assert.equal(decBreakdown.carriedOverLeaveDays, 2);
  assert.equal(decBreakdown.totalLeaveFund, 14); // 2 + 12 = 14
  assert.equal(decBreakdown.usedAnnualLeaveDays, 3); // Chỉ tính annual_leave
  assert.equal(decBreakdown.remainingAnnualLeave, 11); // 14 - 3 = 11

  const seniorDecBreakdown = calculateLeaveAccrualBreakdown(
    seniorEmp10Y,
    [],
    2026,
    undefined,
    { accrualMode: 'monthly', allowCarryOver: true },
    12,
    undefined,
    dec01
  );
  assert.equal(seniorDecBreakdown.bonusLeave, 2);
  assert.equal(seniorDecBreakdown.accruedLeaveDays, 14); // 12 + 2 thâm niên
  assert.equal(seniorDecBreakdown.totalLeaveFund, 15); // 14 + 1 tồn cũ

  // 3. Nhân sự mới vào trong năm (quy tắc 2 tháng thử việc -> tháng thứ 3 hồi tố đủ số tháng)
  const octHire: Employee = {
    ...regularEmp,
    id: 'emp-oct-hire',
    employeeCode: 'NV_OCT',
    joinDate: '2026-10-15',
    carriedOverLeave: 0,
  };
  const novHire: Employee = {
    ...regularEmp,
    id: 'emp-nov-hire',
    employeeCode: 'NV_NOV',
    joinDate: '2026-11-01',
    carriedOverLeave: 0,
  };

  // Tháng 11: NV vào tháng 10 mới có 2 tháng làm việc -> Tích lũy = 0
  assert.equal(
    calculateLeaveAccrualBreakdown(
      octHire,
      [],
      2026,
      undefined,
      { accrualMode: 'monthly', allowCarryOver: true },
      12,
      undefined,
      nov30
    ).accruedLeaveDays,
    0
  );
  // Ngày 01/12/2026: bước sang tháng thứ 3 -> hồi tố đủ 3 ngày phép
  assert.equal(
    calculateLeaveAccrualBreakdown(
      octHire,
      [],
      2026,
      undefined,
      { accrualMode: 'monthly', allowCarryOver: true },
      12,
      undefined,
      dec01
    ).accruedLeaveDays,
    3
  );
  // Ngày 01/12/2026: NV vào tháng 11 mới có 2 tháng -> vẫn = 0
  assert.equal(
    calculateLeaveAccrualBreakdown(
      novHire,
      [],
      2026,
      undefined,
      { accrualMode: 'monthly', allowCarryOver: true },
      12,
      undefined,
      dec01
    ).accruedLeaveDays,
    0
  );

  // 4. Báo cáo ma trận năm cũng tự cập nhật lên 12 khi không truyền upToMonth cứng
  const matrixNov = calculateAnnualMatrixReport(
    [regularEmp],
    mixedRecords,
    2026,
    'ALL',
    { accrualMode: 'monthly', allowCarryOver: true },
    undefined,
    nov30
  );
  const matrixDec = calculateAnnualMatrixReport(
    [regularEmp],
    mixedRecords,
    2026,
    'ALL',
    { accrualMode: 'monthly', allowCarryOver: true },
    undefined,
    dec01
  );
  assert.equal(matrixNov[0].accruedLeaveDays, 11);
  assert.equal(matrixDec[0].accruedLeaveDays, 12);
});

test('Chuyển giao Quỹ phép năm sang năm mới (2026 -> 01/01/2027): Tồn năm trước lấy đúng Còn lại 2026, Đã nghỉ reset về 0, giữ nguyên thử việc & mốc thâm niên', async () => {
  const {
    calculateLeaveAccrualBreakdown,
    calculateAnnualMatrixReport,
    performRetroactiveLeaveScanAndSync,
    saveLeaveBalancesBatch,
    clearLeaveBalancesStorage,
  } = await import('./hrCalculations');

  clearLeaveBalancesStorage();

  const dec31_2026 = new Date(2026, 11, 31, 23, 59, 0);
  const jan01_2027 = new Date(2027, 0, 1, 0, 1, 0);
  const feb01_2027 = new Date(2027, 1, 1, 8, 0, 0);
  const mar01_2027 = new Date(2027, 2, 1, 8, 0, 0);
  const policyOn = { accrualMode: 'monthly' as const, allowCarryOver: true };
  const policyOff = { accrualMode: 'monthly' as const, allowCarryOver: false };

  // 1. Nhân sự có dữ liệu chốt đầu kỳ 2026 (carriedOverLeave=2 từ 2025, openingUsedLeave=5 đến 31/10/2026) + đơn T11 & T12/2026
  const empGoLive: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-2027-golive',
    employeeCode: 'NV_2027_1',
    fullName: 'Nguyễn Văn Hùng',
    joinDate: '2024-01-10',
    join_date: '2024-01-10',
    standardAnnualLeave: 12,
    carriedOverLeave: 2,
    openingUsedLeave: 5,
  };

  const leaveRecords2026And2027 = [
    {
      id: 'r-2026-nov',
      employeeId: empGoLive.id,
      type: 'annual_leave' as const,
      startDate: '2026-11-20',
      endDate: '2026-11-21',
      amount: 2,
      reason: 'Phép T11/2026',
      createdAt: '2026-11-20',
      approvedBy: 'HR',
    },
    {
      id: 'r-2026-dec',
      employeeId: empGoLive.id,
      type: 'annual_leave' as const,
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      amount: 1,
      reason: 'Phép T12/2026',
      createdAt: '2026-12-10',
      approvedBy: 'HR',
    },
    {
      id: 'r-2026-unpaid',
      employeeId: empGoLive.id,
      type: 'unpaid_leave' as const,
      startDate: '2026-12-15',
      endDate: '2026-12-15',
      amount: 3,
      reason: 'Không lương 2026',
      createdAt: '2026-12-15',
      approvedBy: 'HR',
    },
  ];

  // Cuối năm 2026 (31/12/2026): Tích lũy = 12, Tồn 2025 = 2 -> Tổng = 14; Đã nghỉ = 5 + 2 + 1 = 8 -> Còn lại = 6
  const end2026 = calculateLeaveAccrualBreakdown(
    empGoLive,
    leaveRecords2026And2027,
    2026,
    undefined,
    policyOn,
    12,
    undefined,
    dec31_2026
  );
  assert.equal(end2026.accruedLeaveDays, 12);
  assert.equal(end2026.carriedOverLeaveDays, 2);
  assert.equal(end2026.totalLeaveFund, 14);
  assert.equal(end2026.usedAnnualLeaveDays, 8);
  assert.equal(end2026.remainingAnnualLeave, 6);

  // Sang 01/01/2027:
  // - Tồn năm trước = đúng Còn lại cuối 2026 = 6 (KHÔNG lấy nhầm 2 của 2025 hay bỏ sót openingUsedLeave=5)
  // - Đã nghỉ reset sạch về 0 (openingUsedLeave=5 và đơn 2026 không bị cộng sang 2027)
  // - Tích lũy năm nay (T1/2027) = 1 -> Tổng quỹ = 7, Còn lại = 7
  const start2027 = calculateLeaveAccrualBreakdown(
    empGoLive,
    leaveRecords2026And2027,
    2027,
    undefined,
    policyOn,
    12,
    undefined,
    jan01_2027
  );
  assert.equal(start2027.accruedLeaveDays, 1);
  assert.equal(start2027.carriedOverLeaveDays, 6);
  assert.equal(start2027.totalLeaveFund, 7);
  assert.equal(start2027.usedAnnualLeaveDays, 0);
  assert.equal(start2027.remainingAnnualLeave, 7);

  // Kiểm tra performRetroactiveLeaveScanAndSync cho năm 2027 cũng reset về 0
  const synced2027 = performRetroactiveLeaveScanAndSync(
    [empGoLive],
    leaveRecords2026And2027,
    2027
  );
  assert.equal(synced2027['NV_2027_1'], 0);

  // Khi phát sinh đơn nghỉ phép năm mới trong năm 2027 (2 ngày), chỉ trừ vào 2027
  const recordsWith2027Leave = [
    ...leaveRecords2026And2027,
    {
      id: 'r-2027-jan',
      employeeId: empGoLive.id,
      type: 'annual_leave' as const,
      startDate: '2027-01-15',
      endDate: '2027-01-16',
      amount: 2,
      reason: 'Nghỉ phép đầu năm 2027',
      createdAt: '2027-01-15',
      approvedBy: 'HR',
    },
  ];
  const afterJan2027Leave = calculateLeaveAccrualBreakdown(
    empGoLive,
    recordsWith2027Leave,
    2027,
    undefined,
    policyOn,
    12,
    undefined,
    jan01_2027
  );
  assert.equal(afterJan2027Leave.carriedOverLeaveDays, 6);
  assert.equal(afterJan2027Leave.usedAnnualLeaveDays, 2);
  assert.equal(afterJan2027Leave.remainingAnnualLeave, 5); // 7 - 2 = 5

  // Khi tắt chuyển phép (allowCarryOver = false) -> Tồn năm trước = 0
  const noCarry2027 = calculateLeaveAccrualBreakdown(
    empGoLive,
    recordsWith2027Leave,
    2027,
    undefined,
    policyOff,
    12,
    undefined,
    jan01_2027
  );
  assert.equal(noCarry2027.carriedOverLeaveDays, 0);
  assert.equal(noCarry2027.totalLeaveFund, 1);
  assert.equal(noCarry2027.usedAnnualLeaveDays, 2);
  assert.equal(noCarry2027.remainingAnnualLeave, 0);

  // 2. Nhân sự có LeaveBalanceRecord lưu cho năm 2026 trong localStorage -> năm 2027 tự động lấy Còn lại 2026 và reset Đã nghỉ
  const empBal2026: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-bal-2026',
    employeeCode: 'NV_BAL_26',
    fullName: 'Phạm Thị Lan',
    joinDate: '2023-03-01',
    join_date: '2023-03-01',
    standardAnnualLeave: 12,
  };
  const balRecords = [
    {
      id: 'r-bal-2026-nov',
      employeeId: empBal2026.id,
      type: 'annual_leave' as const,
      startDate: '2026-11-25',
      endDate: '2026-11-25',
      amount: 1,
      reason: 'Phép T11',
      createdAt: '2026-11-25',
      approvedBy: 'HR',
    },
  ];
  saveLeaveBalancesBatch(
    [
      {
        employeeCode: 'NV_BAL_26',
        employeeId: empBal2026.id,
        fullName: 'Phạm Thị Lan',
        carried_over: 3,
        used_leave: 6,
        cutoffDate: '2026-10-31',
      },
    ],
    balRecords,
    2026
  );
  // 2026: 12 + 3 - (6 + 1) = 8 còn lại -> sang 01/01/2027: Tồn năm trước = 8, Tích lũy = 1, Đã nghỉ = 0, Còn lại = 9
  const balIn2027 = calculateLeaveAccrualBreakdown(
    empBal2026,
    balRecords,
    2027,
    undefined,
    policyOn,
    12,
    undefined,
    jan01_2027
  );
  assert.equal(balIn2027.carriedOverLeaveDays, 8);
  assert.equal(balIn2027.accruedLeaveDays, 1);
  assert.equal(balIn2027.usedAnnualLeaveDays, 0);
  assert.equal(balIn2027.remainingAnnualLeave, 9);
  clearLeaveBalancesStorage();

  // 3. Nhân sự đang thử việc cuối năm 2026 (không có tích lũy 2026) -> Tồn 2026 chuyển sang 2027 phải = 0 (không phải 12)
  const nov2026Hire: Employee = {
    ...empGoLive,
    id: 'emp-prob-nov26',
    employeeCode: 'NV_PROB_NOV26',
    joinDate: '2026-11-15',
    join_date: '2026-11-15',
    carriedOverLeave: undefined,
    openingUsedLeave: undefined,
  };
  const novHireEnd2026 = calculateLeaveAccrualBreakdown(
    nov2026Hire,
    [],
    2026,
    undefined,
    policyOn,
    12,
    undefined,
    dec31_2026
  );
  assert.equal(novHireEnd2026.accruedLeaveDays, 0);
  assert.equal(novHireEnd2026.remainingAnnualLeave, 0);

  const novHireStart2027 = calculateLeaveAccrualBreakdown(
    nov2026Hire,
    [],
    2027,
    undefined,
    policyOn,
    12,
    undefined,
    jan01_2027
  );
  assert.equal(novHireStart2027.carriedOverLeaveDays, 0);
  assert.equal(novHireStart2027.accruedLeaveDays, 1); // T11, T12/2026, T1/2027 = tháng thứ 3
  assert.equal(novHireStart2027.remainingAnnualLeave, 1);

  // Nhân sự vào tháng 12/2026: sang 01/01/2027 mới được 2 tháng (vẫn thử việc = 0), sang 01/02/2027 đủ 3 tháng hồi tố = 2 ngày
  const dec2026Hire: Employee = {
    ...nov2026Hire,
    id: 'emp-prob-dec26',
    employeeCode: 'NV_PROB_DEC26',
    joinDate: '2026-12-05',
    join_date: '2026-12-05',
  };
  assert.equal(
    calculateLeaveAccrualBreakdown(
      dec2026Hire,
      [],
      2027,
      undefined,
      policyOn,
      12,
      undefined,
      jan01_2027
    ).accruedLeaveDays,
    0
  );
  assert.equal(
    calculateLeaveAccrualBreakdown(
      dec2026Hire,
      [],
      2027,
      undefined,
      policyOn,
      12,
      undefined,
      feb01_2027
    ).accruedLeaveDays,
    2
  );

  // 4. Nhân sự mới vào trong năm 2027: áp dụng quy tắc 2 tháng thử việc, tháng thứ 3 hồi tố đủ
  const jan2027Hire: Employee = {
    ...nov2026Hire,
    id: 'emp-hire-2027',
    employeeCode: 'NV_2027_NEW',
    joinDate: '2027-01-10',
    join_date: '2027-01-10',
  };
  assert.equal(
    calculateLeaveAccrualBreakdown(
      jan2027Hire,
      [],
      2027,
      undefined,
      policyOn,
      12,
      undefined,
      jan01_2027
    ).accruedLeaveDays,
    0
  );
  assert.equal(
    calculateLeaveAccrualBreakdown(
      jan2027Hire,
      [],
      2027,
      undefined,
      policyOn,
      12,
      undefined,
      feb01_2027
    ).accruedLeaveDays,
    0
  );
  assert.equal(
    calculateLeaveAccrualBreakdown(
      jan2027Hire,
      [],
      2027,
      undefined,
      policyOn,
      12,
      undefined,
      mar01_2027
    ).accruedLeaveDays,
    3
  );

  // 5. Nhân sự tròn mốc 5 năm thâm niên đúng ngày 01/01/2027 -> tự cộng thêm +1 ngày phép thâm niên
  const fiveYearMilestoneEmp: Employee = {
    ...empGoLive,
    id: 'emp-5y-2027',
    employeeCode: 'NV_5Y_2027',
    joinDate: '2022-01-01',
    join_date: '2022-01-01',
    carriedOverLeave: 0,
    openingUsedLeave: 4,
  };
  const fiveYearEnd2026 = calculateLeaveAccrualBreakdown(
    fiveYearMilestoneEmp,
    [],
    2026,
    undefined,
    policyOn,
    12,
    undefined,
    dec31_2026
  );
  assert.equal(fiveYearEnd2026.bonusLeave, 0);
  assert.equal(fiveYearEnd2026.annualQuota, 12);
  assert.equal(fiveYearEnd2026.remainingAnnualLeave, 8); // 12 - 4

  const fiveYearStart2027 = calculateLeaveAccrualBreakdown(
    fiveYearMilestoneEmp,
    [],
    2027,
    undefined,
    policyOn,
    12,
    undefined,
    jan01_2027
  );
  assert.equal(fiveYearStart2027.bonusLeave, 1);
  assert.equal(fiveYearStart2027.annualQuota, 13);
  assert.equal(fiveYearStart2027.accruedLeaveDays, 2); // 1 tháng (T1/2027) + 1 thâm niên
  assert.equal(fiveYearStart2027.carriedOverLeaveDays, 8);
  assert.equal(fiveYearStart2027.totalLeaveFund, 10);
  assert.equal(fiveYearStart2027.usedAnnualLeaveDays, 0);
  assert.equal(fiveYearStart2027.remainingAnnualLeave, 10);

  // 6. Kiểm tra đồng bộ với calculateAnnualMatrixReport khi sang 01/01/2027
  const matrix2027 = calculateAnnualMatrixReport(
    [empGoLive, fiveYearMilestoneEmp],
    recordsWith2027Leave,
    2027,
    'ALL',
    policyOn,
    undefined,
    jan01_2027
  );
  assert.equal(matrix2027[0].accruedLeaveDays, 1);
  assert.equal(matrix2027[0].carriedOverLeaveDays, 6);
  assert.equal(matrix2027[0].totalAnnualUsed, 2);
  assert.equal(matrix2027[0].remainingAnnualLeave, 5);

  assert.equal(matrix2027[1].accruedLeaveDays, 2);
  assert.equal(matrix2027[1].carriedOverLeaveDays, 8);
  assert.equal(matrix2027[1].totalAnnualUsed, 0);
  assert.equal(matrix2027[1].remainingAnnualLeave, 10);
});

test('Quản lý nhân sự nghỉ việc: pack/unpack RESIGN_META, cột bảng, bộ lọc ACTIVE, KPI & Lịch chấm công theo resignDate, và bảo vệ xóa cứng', async () => {
  const {
    calculateDepartmentDistribution,
    filterEmployees,
    isEmployeeActiveOnDate,
  } = await import('./hrCalculations');
  const {
    packPhoneWithFamilyInfo,
    unpackPhoneWithFamilyInfo,
    mapSupabaseRowToEmployee,
    checkEmployeeActivityHistory,
  } = await import('./supabaseService');
  const { getEmployeeColumnTextValue } = await import('./employeeColumns');
  const { buildLeaveCalendarGrid } = await import('./leaveCalendarLogic');
  const { prepareScannedOvertimeBlock } = await import('./overtimeImageImportLogic');

  // 1. Metadata fallback packing/unpacking preserves phone, familyInfo, shortName, resignDate & resignReason
  const packed = packPhoneWithFamilyInfo('0912345678', 'Bố: Nguyễn Văn A', {
    carriedOverLeave: 1,
    openingUsedLeave: 2,
    shortName: 'Thép',
    resignDate: '2026-11-15',
    resignReason: 'Tự nguyện xin nghỉ',
  });
  const unpacked = unpackPhoneWithFamilyInfo(packed);
  assert.equal(unpacked.phone, '0912345678');
  assert.equal(unpacked.familyInfo, 'Bố: Nguyễn Văn A');
  assert.equal(unpacked.shortName, 'Thép');
  assert.equal(unpacked.resignDate, '2026-11-15');
  assert.equal(unpacked.resignReason, 'Tự nguyện xin nghỉ');

  const mappedFromFallback = mapSupabaseRowToEmployee({
    id: 'emp-resign-1',
    employee_code: 'NV888',
    full_name: 'Đinh Nguyên Thép',
    dob: null,
    gender: 'Nam',
    cccd: null,
    phone: packed,
    address: null,
    department: 'AUTO 1',
    position: 'Nhân viên',
    join_date: '2023-01-01',
    avatar_url: null,
    annual_leave_quota: 12,
    status: 'Đã nghỉ việc',
  });
  assert.equal(mappedFromFallback.resignDate, '2026-11-15');
  assert.equal(mappedFromFallback.resignReason, 'Tự nguyện xin nghỉ');
  assert.equal(
    getEmployeeColumnTextValue(mappedFromFallback, 'resignDate'),
    '15/11/2026'
  );
  assert.equal(
    getEmployeeColumnTextValue(mappedFromFallback, 'resignReason'),
    'Tự nguyện xin nghỉ'
  );

  // 2. Filter ACTIVE excludes resigned & temporary-off employees; 'Đã nghỉ việc' shows resigned only
  const empActive: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'emp-act-1',
    department: 'AUTO 1',
    status: 'Đang làm việc',
  };
  const empProbation: Employee = {
    ...INITIAL_EMPLOYEES[1],
    id: 'emp-prob-1',
    department: 'AUTO 1',
    status: 'Đang thử việc',
  };
  const empResigned = mappedFromFallback;
  const allSample = [empActive, empProbation, empResigned];

  assert.deepEqual(
    filterEmployees(allSample, '', 'ALL', 'ACTIVE').map((e) => e.id),
    ['emp-act-1', 'emp-prob-1']
  );
  assert.deepEqual(
    filterEmployees(allSample, '', 'ALL', 'Đã nghỉ việc').map((e) => e.id),
    ['emp-resign-1']
  );
  assert.equal(filterEmployees(allSample, '', 'ALL', 'ALL').length, 3);

  // 3. Date-aware headcount & Dashboard KPIs (trước ngày resignDate vẫn tính; từ ngày resignDate trở đi loại ra)
  assert.equal(isEmployeeActiveOnDate(empResigned, '2026-11-14'), true);
  assert.equal(isEmployeeActiveOnDate(empResigned, '2026-11-15'), false);

  const kpisAfterResign = calculateDashboardKPIs(
    allSample,
    [],
    '2026-11-20',
    11,
    2026
  );
  assert.equal(kpisAfterResign.totalEmployees, 2);
  assert.equal(kpisAfterResign.activeEmployees, 2);

  const distAfterResign = calculateDepartmentDistribution(
    allSample,
    [{ id: 'g-auto1', name: 'AUTO 1', code: 'A1', color: '#0D9488' }],
    '2026-11-20'
  );
  assert.equal(distAfterResign[0].count, 2);

  // 4. Calendar grid updates daily headcount before vs after resignDate
  const calCells = buildLeaveCalendarGrid({
    year: 2026,
    month: 11,
    employees: allSample,
    records: [],
    todayIso: '2026-11-20',
  });
  const nov14 = calCells.find((c) => c.dateStr === '2026-11-14')!;
  const nov15 = calCells.find((c) => c.dateStr === '2026-11-15')!;
  assert.equal(nov14.totalActive, 3);
  assert.equal(nov15.totalActive, 2);

  // 5. Overtime AI scan skips resigned employees
  const preparedOt = prepareScannedOvertimeBlock({
    block: {
      reasonVi: 'Tăng ca bảo trì',
      reasonKr: '',
      startTime: '16:10',
      endTime: '18:10',
      matchedParticipants: [
        { rawName: empActive.fullName, employeeId: empActive.id, startTime: '16:10', endTime: '18:10' },
        { rawName: empResigned.fullName, employeeId: empResigned.id, startTime: '16:10', endTime: '18:10' },
      ],
      unmatchedNames: [],
    },
    employees: allSample,
    glossaryEntries: [],
    leaveRecords: [],
    defaultDate: '2026-11-20',
  });
  assert.ok(preparedOt);
  assert.deepEqual(preparedOt.selectedEmployeeIds, [empActive.id]);

  // 6. Hard-delete guard catches historical leave records
  const hasLeaveHistory = await checkEmployeeActivityHistory(empResigned, [
    {
      id: 'leave-hist-1',
      employeeId: empResigned.id,
      type: 'annual_leave',
      startDate: '2026-11-10',
      endDate: '2026-11-10',
      amount: 1,
      reason: 'Nghỉ phép',
      createdAt: '2026-11-10',
      approvedBy: 'HR',
    },
  ]);
  assert.equal(hasLeaveHistory.hasActivity, true);
  assert.ok(hasLeaveHistory.leaveLogCount >= 1);
});

test('Chuẩn hóa quân số dùng chung (isEmployeeActiveOnDate & getHeadcountStatsOnDate): đồng bộ 100% giữa Dashboard, Lịch nghỉ, KPI Bộ phận & Báo cáo', async () => {
  const {
    calculateDashboardKPIs,
    calculateDepartmentDistribution,
    getActiveEmployeesOnDate,
    getHeadcountStatsOnDate,
    isEmployeeActiveOnDate,
  } = await import('./hrCalculations');
  const { buildLeaveCalendarGrid } = await import('./leaveCalendarLogic');
  const { calculateWorkHoursAllocation, DEFAULT_WORK_HOURS_THRESHOLDS } =
    await import('./departmentKpiLogic');
  const { calculateMonthlyOvertimeReport } = await import('./overtimeReportService');
  const { createDefaultAdminShift } = await import('./workScheduleLogic');

  const empCore: Employee = {
    ...INITIAL_EMPLOYEES[0],
    id: 'hc-1',
    employeeCode: 'NV101',
    fullName: 'Nguyễn Văn Chính',
    department: 'PE',
    joinDate: '2024-01-01',
    status: 'Đang làm việc',
  };
  const empFutureJoin: Employee = {
    ...INITIAL_EMPLOYEES[1],
    id: 'hc-2',
    employeeCode: 'NV102',
    fullName: 'Trần Văn Mới',
    department: 'PE',
    joinDate: '2026-11-18',
    status: 'Đang thử việc',
  };
  const empResignedMidMonth: Employee = {
    ...INITIAL_EMPLOYEES[2],
    id: 'hc-3',
    employeeCode: 'NV103',
    fullName: 'Lê Thị Nghỉ',
    department: 'ST',
    joinDate: '2023-05-01',
    status: 'Đã nghỉ việc',
    resignDate: '2026-11-16',
  };
  const staff = [empCore, empFutureJoin, empResignedMidMonth];

  // 1. Kiểm tra isEmployeeActiveOnDate thuần theo ngày (không lệch múi giờ) với joinDate & resignDate (<)
  assert.equal(isEmployeeActiveOnDate(empFutureJoin, '2026-11-17'), false);
  assert.equal(isEmployeeActiveOnDate(empFutureJoin, '2026-11-18'), true);
  assert.equal(isEmployeeActiveOnDate(empFutureJoin, new Date(2026, 10, 17)), false);
  assert.equal(isEmployeeActiveOnDate(empFutureJoin, new Date(2026, 10, 18)), true);

  assert.equal(isEmployeeActiveOnDate(empResignedMidMonth, '2026-11-15'), true);
  assert.equal(isEmployeeActiveOnDate(empResignedMidMonth, '2026-11-16'), false);
  assert.equal(isEmployeeActiveOnDate(empResignedMidMonth, '15/11/2026'), true);
  assert.equal(isEmployeeActiveOnDate(empResignedMidMonth, '16/11/2026'), false);

  // 2. Đơn nghỉ ngày 2026-11-18 (1 nghỉ phép, 1 đi muộn, 1 bản ghi xóa mềm)
  const leaves: (LeaveRecord & { deleted_at?: string | null })[] = [
    {
      id: 'lv-hc-1',
      employeeId: empCore.id,
      type: 'annual_leave',
      startDate: '2026-11-18',
      endDate: '2026-11-18',
      amount: 1,
      reason: 'Việc riêng',
      createdAt: '2026-11-17',
      approvedBy: 'HR',
    },
    {
      id: 'lv-hc-late',
      employeeId: empFutureJoin.id,
      type: 'late_early',
      startDate: '2026-11-18',
      endDate: '2026-11-18',
      amount: 1,
      reason: 'Đi muộn 1h',
      createdAt: '2026-11-18',
      approvedBy: 'HR',
    },
    {
      id: 'lv-hc-deleted',
      employeeId: empFutureJoin.id,
      type: 'unpaid_leave',
      startDate: '2026-11-18',
      endDate: '2026-11-18',
      amount: 1,
      reason: 'Đơn đã hủy',
      createdAt: '2026-11-18',
      approvedBy: 'HR',
      deleted_at: '2026-11-18T10:00:00Z',
    },
  ];

  // Ngày 2026-11-18: empCore + empFutureJoin active (2 người); empResignedMidMonth đã nghỉ từ 16/11.
  // Chỉ trừ empCore (annual_leave), KHÔNG trừ đi muộn & đơn xóa mềm => presentCount = 1/2.
  const statsNov18 = getHeadcountStatsOnDate(staff, leaves, '2026-11-18');
  assert.equal(statsNov18.totalCount, 2);
  assert.equal(statsNov18.presentCount, 1);
  assert.deepEqual(
    statsNov18.absentEmployees.map((e) => e.id),
    [empCore.id]
  );

  // 3. Đối chiếu đồng bộ 100% giữa Dashboard KPI, Phân bổ nhóm và Lịch nghỉ
  const kpisNov18 = calculateDashboardKPIs(staff, leaves, '2026-11-18', 11, 2026);
  const distNov18 = calculateDepartmentDistribution(
    staff,
    [
      { id: 'g-pe', name: 'PE', code: 'PE', color: '#0D9488' },
      { id: 'g-st', name: 'ST', code: 'ST', color: '#0284C7' },
    ],
    '2026-11-18'
  );
  const calNov = buildLeaveCalendarGrid({
    year: 2026,
    month: 11,
    employees: staff,
    records: leaves,
    todayIso: '2026-11-18',
  });
  const calNov18 = calNov.find((c) => c.dateStr === '2026-11-18')!;
  const calNov15 = calNov.find((c) => c.dateStr === '2026-11-15')!;

  assert.equal(kpisNov18.totalEmployees, statsNov18.totalCount);
  assert.equal(kpisNov18.onLeaveToday, statsNov18.absentEmployees.length);
  assert.equal(
    distNov18.reduce((sum, d) => sum + d.count, 0),
    statsNov18.totalCount
  );
  assert.equal(calNov18.totalActive, statsNov18.totalCount);
  assert.equal(calNov18.presentCount, statsNov18.presentCount);
  // Ngày 15/11: empCore + empResignedMidMonth active (2 người); empFutureJoin chưa vào làm
  assert.equal(
    calNov15.totalActive,
    getActiveEmployeesOnDate(staff, '2026-11-15').length
  );

  // 4. KPI Bộ phận chỉ tính 8h hành chính cho ngày isEmployeeActiveOnDate === true
  // Tuần 2026-11-16 (T2) .. 2026-11-21 (T7):
  // - empCore: đủ 6 ngày = 48h
  // - empFutureJoin (join 2026-11-18): T4..T7 = 4 ngày = 32h
  // - empResignedMidMonth (resign 2026-11-16): 0 ngày => bị loại hoàn toàn khỏi tuần này
  const alloc = calculateWorkHoursAllocation({
    startDate: '2026-11-16',
    endDate: '2026-11-21',
    employees: staff,
    workShifts: [createDefaultAdminShift()],
    holidays: [],
    leaveRecords: [],
    overtimeForms: [],
    groupNames: ['PE', 'ST'],
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    referenceTodayIso: '2026-11-25',
  });
  assert.equal(alloc.overall.employeeCount, 2);
  assert.equal(alloc.overall.adminRawHours, 80); // 48h + 32h

  // 5. Báo cáo Giờ Tăng ca tháng 10/2026: loại bỏ empFutureJoin (vào làm T11) nếu không có OT T10
  const otOctReport = calculateMonthlyOvertimeReport({
    employees: staff,
    forms: [],
    year: 2026,
    month: 10,
  });
  assert.deepEqual(
    otOctReport.rows.map((r) => r.employeeId).sort(),
    [empCore.id, empResignedMidMonth.id].sort()
  );
});






