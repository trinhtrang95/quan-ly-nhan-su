import test from 'node:test';
import assert from 'node:assert/strict';
import { DepartmentGroup, Employee } from '../types/hr';
import {
  buildDepartmentCodeFromName,
  computeHeadcountStatus,
  isEmployeeNewHire,
  isEmployeeProbation,
  isPrimaryLeaderPosition,
  partitionOrgChartGroups,
  resolveGroupTargetHeadcount,
  sortGroupEmployeesForOrgChart,
} from './orgChartLogic';

function makeEmployee(overrides: Partial<Employee>): Employee {
  return {
    id: 'emp-1',
    employeeCode: 'NV001',
    fullName: 'Nguyễn Văn A',
    dob: '',
    gender: 'Nam',
    cccd: '',
    phone: '',
    address: '',
    department: 'Bảo trì',
    position: 'Nhân viên',
    joinDate: '2022-01-10',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
    ...overrides,
  };
}

test('isEmployeeProbation and isEmployeeNewHire evaluate contract status and 2-month/30-day windows accurately', () => {
  const ref = new Date(2026, 11, 1); // 2026-12-01

  // Explicitly marked "Đang thử việc" even if joined earlier
  const explicitProb = makeEmployee({
    status: 'Đang thử việc',
    joinDate: '2026-08-01',
  });
  assert.equal(isEmployeeProbation(explicitProb, ref), true);
  assert.equal(isEmployeeNewHire(explicitProb, ref), false);

  // Joined 2026-11-18 -> both < 2 months (probation) AND <= 30 days (new hire)
  const recentHire = makeEmployee({
    status: 'Đang làm việc',
    joinDate: '2026-11-18',
  });
  assert.equal(isEmployeeProbation(recentHire, ref), true);
  assert.equal(isEmployeeNewHire(recentHire, ref), true);

  // Joined 2026-10-15 -> < 2 months (probation), > 30 days (not "Mới")
  const midProbation = makeEmployee({
    status: 'Đang làm việc',
    joinDate: '2026-10-15',
  });
  assert.equal(isEmployeeProbation(midProbation, ref), true);
  assert.equal(isEmployeeNewHire(midProbation, ref), false);

  // Joined 2026-10-01 -> exactly 2 months completed on 2026-12-01 -> no longer probation
  const completedProbation = makeEmployee({
    status: 'Đang làm việc',
    joinDate: '2026-10-01',
  });
  assert.equal(isEmployeeProbation(completedProbation, ref), false);
  assert.equal(isEmployeeNewHire(completedProbation, ref), false);
});

test('sortGroupEmployeesForOrgChart places leaders first and filters out resigned staff', () => {
  const list: Employee[] = [
    makeEmployee({
      id: 'e1',
      fullName: 'Trần Nhân Viên',
      position: 'Nhân viên',
      joinDate: '2018-01-01',
    }),
    makeEmployee({
      id: 'e2',
      fullName: 'Phạm Đã Nghỉ',
      position: 'Trưởng nhóm',
      status: 'Đã nghỉ việc',
      joinDate: '2012-01-01',
    }),
    makeEmployee({
      id: 'e3',
      fullName: 'Lê Phó Nhóm',
      position: 'Phó nhóm',
      joinDate: '2019-03-22',
    }),
    makeEmployee({
      id: 'e4',
      fullName: 'Nguyễn Trưởng Nhóm',
      position: 'Trưởng nhóm',
      joinDate: '2013-09-18',
    }),
  ];

  const sorted = sortGroupEmployeesForOrgChart(list);
  assert.deepEqual(
    sorted.map((e) => e.id),
    ['e4', 'e3', 'e1']
  );
  assert.equal(isPrimaryLeaderPosition(sorted[0].position), true);
  assert.equal(isPrimaryLeaderPosition(sorted[2].position), false);
});

test('computeHeadcountStatus computes shortage, excess, and matched states properly', () => {
  const shortage = computeHeadcountStatus(2, 5);
  assert.equal(shortage.status, 'shortage');
  assert.equal(shortage.shortage, 3);
  assert.equal(shortage.excess, 0);
  assert.equal(shortage.fillPercent, 40);

  const excess = computeHeadcountStatus(8, 5);
  assert.equal(excess.status, 'excess');
  assert.equal(excess.shortage, 0);
  assert.equal(excess.excess, 3);
  assert.equal(excess.fillPercent, 100);

  const matched = computeHeadcountStatus(3, 3);
  assert.equal(matched.status, 'matched');
  assert.equal(matched.shortage, 0);
  assert.equal(matched.excess, 0);
  assert.equal(matched.fillPercent, 100);

  assert.equal(resolveGroupTargetHeadcount({ headcount: 4 }, 2), 4);
  assert.equal(resolveGroupTargetHeadcount({ headcount: null }, 2), 2);
});

test('partitionOrgChartGroups promotes Quản lý chung / TBP to topGroup and places remaining groups in tier2Groups', () => {
  const groups: DepartmentGroup[] = [
    { id: 'g2', name: 'Bảo trì', code: 'ME', color: '#7C3AED', sortOrder: 3, headcount: 8 },
    { id: 'g1', name: 'Quản lý chung', code: 'TBP', color: '#0D9488', sortOrder: 0, headcount: 1 },
    { id: 'g3', name: 'ST', code: 'ST', color: '#E11D48', sortOrder: 5, headcount: 4 },
  ];

  const employees: Employee[] = [
    makeEmployee({ id: 'u1', fullName: 'Nguyễn Viết Trường', department: 'Quản lý chung', position: 'Trưởng bộ phận' }),
    makeEmployee({ id: 'u2', fullName: 'Nguyễn Đức Hướng', department: 'Bảo trì', position: 'Trưởng nhóm' }),
    makeEmployee({ id: 'u3', fullName: 'Trịnh Văn Tráng', department: 'ST', position: 'Nhân viên' }),
    makeEmployee({ id: 'u4', fullName: 'Chưa Xếp Nhóm', department: '', position: 'Nhân viên' }),
  ];

  const partitioned = partitionOrgChartGroups(groups, employees);
  assert.equal(partitioned.topGroup?.id, 'g1');
  assert.deepEqual(
    partitioned.tier2Groups.map((g) => g.id),
    ['g2', 'g3']
  );
  assert.equal(partitioned.employeesByGroupId['g1'].length, 1);
  assert.equal(partitioned.employeesByGroupId['g2'].length, 1);
  assert.equal(partitioned.employeesByGroupId['g3'].length, 1);
  assert.equal(partitioned.unassignedEmployees.length, 1);
});

test('buildDepartmentCodeFromName generates concise uppercase department codes', () => {
  assert.equal(buildDepartmentCodeFromName('Bảo trì thiết bị'), 'BTTB');
  assert.equal(buildDepartmentCodeFromName('Quản lý chất lượng'), 'QLCL');
  assert.equal(buildDepartmentCodeFromName('Logistics'), 'LOGIS');
});

test('buildTier2OrgChartColumns separates Văn Phòng (top) and IOT (bottom) into the 6th stacked column', async () => {
  const { buildTier2OrgChartColumns } = await import('./orgChartLogic');
  const groups: DepartmentGroup[] = [
    { id: '1', name: 'JIG/AUTO 2', code: 'JIG2', color: '#0D9488', sortOrder: 1, headcount: 8 },
    { id: '2', name: 'AUTO 1', code: 'AUTO1', color: '#0284C7', sortOrder: 2, headcount: 5 },
    { id: '3', name: 'Bảo trì', code: 'ME', color: '#7C3AED', sortOrder: 3, headcount: 8 },
    { id: '4', name: 'PE', code: 'PE', color: '#D97706', sortOrder: 4, headcount: 5 },
    { id: '5', name: 'ST', code: 'ST', color: '#E11D48', sortOrder: 5, headcount: 3 },
    { id: '6', name: 'IOT', code: 'IOT', color: '#16A34A', sortOrder: 6, headcount: 1 },
    { id: '7', name: 'Văn Phòng', code: 'VP', color: '#64748B', sortOrder: 7, headcount: 2 },
  ];

  const cols = buildTier2OrgChartColumns(groups);
  assert.equal(cols.length, 6);
  assert.deepEqual(
    cols.slice(0, 5).map((col) => col.map((g) => g.name)),
    [['JIG/AUTO 2'], ['AUTO 1'], ['Bảo trì'], ['PE'], ['ST']]
  );
  assert.deepEqual(
    cols[5].map((g) => g.name),
    ['Văn Phòng', 'IOT']
  );
});
