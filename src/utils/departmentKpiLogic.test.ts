import test from 'node:test';
import assert from 'node:assert/strict';
import type { Employee, LeaveRecord } from '../types/hr.ts';
import type { OvertimeFormWithItems } from './overtimeFormsService.ts';
import {
  buildKpiAnnualMatrix,
  buildKpiEvaluationRows,
  calculateWorkHoursAllocation,
  classifyEmployeeSubject,
  DEFAULT_DEPARTMENT_KPI_ITEMS,
  DEFAULT_WORK_HOURS_THRESHOLDS,
  evaluateKpiGrade,
  findWeekForIsoDate,
  getCompanyWeeksOfYear,
  getMonthDateRange,
  getPeriodDateRange,
  groupKpiCategories,
} from './departmentKpiLogic.ts';
import { createDefaultAdminShift } from './workScheduleLogic.ts';

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'emp-1',
    employeeCode: 'NV001',
    fullName: 'Nguyễn Văn A',
    dob: '1990-01-01',
    gender: 'Nam',
    cccd: '001090000001',
    phone: '0900000001',
    address: 'Hà Nội',
    department: 'ST',
    position: 'Nhân viên',
    joinDate: '2024-01-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
    ...overrides,
  };
}

test('classifyEmployeeSubject classifies Vietnamese manager vs worker positions accurately', () => {
  assert.equal(classifyEmployeeSubject('Trưởng bộ phận'), 'MANAGER');
  assert.equal(classifyEmployeeSubject('Trưởng nhóm'), 'MANAGER');
  assert.equal(classifyEmployeeSubject('Phó nhóm'), 'MANAGER');
  assert.equal(classifyEmployeeSubject('Quản lý sản xuất'), 'MANAGER');
  assert.equal(classifyEmployeeSubject('Leader'), 'MANAGER');

  assert.equal(classifyEmployeeSubject('Nhân viên'), 'WORKER');
  assert.equal(classifyEmployeeSubject('Công nhân kỹ thuật'), 'WORKER');
  assert.equal(classifyEmployeeSubject(''), 'WORKER');
});

test('getCompanyWeeksOfYear generates Saturday-Friday weeks and maps 2026-12-02 to 28/11 – 04/12', () => {
  const weeks = getCompanyWeeksOfYear(2026);
  assert.ok(weeks.length >= 52 && weeks.length <= 53);
  assert.equal(weeks[0].weekNumber, 1);
  assert.equal(weeks[0].label.startsWith('Tuần 1 ('), true);

  // Every week starts on Saturday (6) and ends on Friday (5)
  for (const w of weeks) {
    assert.equal(new Date(`${w.startDate}T00:00:00Z`).getUTCDay(), 6);
    assert.equal(new Date(`${w.endDate}T00:00:00Z`).getUTCDay(), 5);
  }

  const wDec = findWeekForIsoDate('2026-12-02', 2026);
  assert.equal(wDec.year, 2026);
  const matched = weeks.find((w) => w.weekNumber === wDec.weekNumber)!;
  assert.equal(matched.startDate, '2026-11-28');
  assert.equal(matched.endDate, '2026-12-04');
  assert.equal(matched.shortRange, '28/11 – 04/12');
  assert.deepEqual(getPeriodDateRange('week', 2026, wDec.weekNumber), {
    startDate: '2026-11-28',
    endDate: '2026-12-04',
  });
});

test('evaluateKpiGrade applies >= and <= formulas and A/B/C boundaries', () => {
  // >= condition
  assert.deepEqual(evaluateKpiGrade(65, 65, '>='), { ratio: 100, grade: 'A' });
  assert.deepEqual(evaluateKpiGrade(70, 65, '>='), { ratio: 107.7, grade: 'A' });
  assert.deepEqual(evaluateKpiGrade(85, 90, '>='), { ratio: 94.4, grade: 'B' });
  assert.deepEqual(evaluateKpiGrade(80, 90, '>='), { ratio: 88.9, grade: 'C' });

  // <= condition (e.g. OT cap <= 30%)
  assert.deepEqual(evaluateKpiGrade(20, 30, '<='), { ratio: 100, grade: 'A' });
  assert.deepEqual(evaluateKpiGrade(30, 30, '<='), { ratio: 100, grade: 'A' });
  assert.deepEqual(evaluateKpiGrade(32, 30, '<='), { ratio: 93.8, grade: 'B' });
  assert.deepEqual(evaluateKpiGrade(40, 30, '<='), { ratio: 75, grade: 'C' });

  // null actual -> null grade
  assert.deepEqual(evaluateKpiGrade(null, 90, '>='), { ratio: null, grade: null });
});

test('calculateWorkHoursAllocation computes 100% admin, 150% weekday OT, 200% Sunday/holiday OT, subtracts unpaid leave, ignores unlocked OT, and triggers alerts', () => {
  // Default shift Mon-Fri 08:00-17:00 (8h/day), Sat-Sun off
  const shift = createDefaultAdminShift();
  const employees: Employee[] = [
    makeEmployee({ id: 'e1', employeeCode: 'NV01', fullName: 'Quản lý ST', department: 'ST', position: 'Trưởng nhóm' }),
    makeEmployee({ id: 'e2', employeeCode: 'NV02', fullName: 'Nhân viên PE', department: 'PE', position: 'Nhân viên' }),
  ];

  // Week 2026-11-23 (Mon) .. 2026-11-29 (Sun): 5 weekdays = 40h/emp -> 80h raw
  // Give e2 1 day unpaid leave on 2026-11-25 -> -8h => 72h admin (100%)
  const leaveRecords: LeaveRecord[] = [
    {
      id: 'lv-1',
      employeeId: 'e2',
      type: 'unpaid_leave',
      startDate: '2026-11-25',
      endDate: '2026-11-25',
      amount: 1,
      reason: 'Việc riêng',
      createdAt: '2026-11-24T00:00:00Z',
      approvedBy: 'Admin',
    },
    // Annual leave does NOT subtract admin hours per paid leave semantics
    {
      id: 'lv-2',
      employeeId: 'e1',
      type: 'annual_leave',
      startDate: '2026-11-24',
      endDate: '2026-11-24',
      amount: 1,
      reason: 'Phép năm',
      createdAt: '2026-11-23T00:00:00Z',
      approvedBy: 'Admin',
    },
  ];

  const overtimeForms: OvertimeFormWithItems[] = [
    // Locked weekday OT: 20h total on 2026-11-23 (Mon) -> 150%
    {
      id: 'ot-1',
      form_code: 'TC-20261123',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-11-23',
      overtime_dates: ['2026-11-23'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 30,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-23T08:00:00Z',
      updated_at: '2026-11-23T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i1',
          form_id: 'ot-1',
          overtime_date: '2026-11-23',
          block_order: 0,
          item_order: 0,
          employee_id: 'e1',
          employee_code: 'NV01',
          employee_name: 'Quản lý ST',
          reason_vi: 'OT tuần',
          reason_kr: '',
          start_time: '17:00',
          end_time: '20:00',
          total_hours: 30,
          deleted_at: null,
        },
      ],
    },
    // Locked Sunday OT on 2026-11-29 -> 200%
    {
      id: 'ot-2',
      form_code: 'TC-20261129',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-11-29',
      overtime_dates: ['2026-11-29'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 18,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-29T08:00:00Z',
      updated_at: '2026-11-29T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i2',
          form_id: 'ot-2',
          overtime_date: '2026-11-29',
          block_order: 0,
          item_order: 0,
          employee_id: 'e2',
          employee_code: 'NV02',
          employee_name: 'Nhân viên PE',
          reason_vi: 'OT CN',
          reason_kr: '',
          start_time: '08:00',
          end_time: '17:00',
          total_hours: 18,
          deleted_at: null,
        },
      ],
    },
    // UNLOCKED form MUST be ignored
    {
      id: 'ot-3',
      form_code: 'TC-20261126',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-11-26',
      overtime_dates: ['2026-11-26'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 99,
      status: 'Đã lưu',
      is_locked: false,
      created_at: '2026-11-26T08:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i3',
          form_id: 'ot-3',
          overtime_date: '2026-11-26',
          block_order: 0,
          item_order: 0,
          employee_id: 'e1',
          employee_code: 'NV01',
          employee_name: 'Quản lý ST',
          reason_vi: 'Draft',
          reason_kr: '',
          start_time: '17:00',
          end_time: '21:00',
          total_hours: 99,
          deleted_at: null,
        },
      ],
    },
  ];

  const res = calculateWorkHoursAllocation({
    startDate: '2026-11-23',
    endDate: '2026-11-29',
    employees,
    workShifts: [shift],
    holidays: [],
    leaveRecords,
    overtimeForms,
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    referenceTodayIso: '2026-12-02',
  });

  // Total: 72h admin + 30h ot150 + 18h ot200 = 120h
  assert.equal(res.overall.adminHours, 72);
  assert.equal(res.overall.ot150Hours, 30);
  assert.equal(res.overall.ot200Hours, 18);
  assert.equal(res.overall.totalHours, 120);
  assert.equal(res.overall.adminPct, 60);   // < 65% => alert!
  assert.equal(res.overall.ot150Pct, 25);   // <= 30% => ok
  assert.equal(res.overall.ot200Pct, 15);   // > 5% => alert!
  assert.equal(res.overall.adminAlert, true);
  assert.equal(res.overall.ot150Alert, false);
  assert.equal(res.overall.ot200Alert, true);

  // Breakdown checks
  assert.equal(res.bySubject.length, 2);
  const managerRow = res.bySubject.find((r) => r.key === 'MANAGER')!;
  const workerRow = res.bySubject.find((r) => r.key === 'WORKER')!;
  assert.equal(managerRow.adminHours, 40);
  assert.equal(managerRow.ot150Hours, 30);
  assert.equal(workerRow.adminHours, 32);
  assert.equal(workerRow.ot200Hours, 18);

  // Department filter check
  const stOnly = calculateWorkHoursAllocation({
    startDate: '2026-11-23',
    endDate: '2026-11-29',
    employees,
    workShifts: [shift],
    holidays: [],
    leaveRecords,
    overtimeForms,
    departmentFilter: 'ST',
    referenceTodayIso: '2026-12-02',
  });
  assert.equal(stOnly.overall.adminHours, 40);
  assert.equal(stOnly.overall.ot150Hours, 30);
  assert.equal(stOnly.overall.ot200Hours, 0);
});

test('buildKpiEvaluationRows, buildKpiAnnualMatrix, and groupKpiCategories handle auto + manual + custom groups', () => {
  const customItem = {
    ...DEFAULT_DEPARTMENT_KPI_ITEMS[2],
    id: 'custom-st-1',
    category_code: 'ST_PROGRESS',
    category_name: 'Tiến độ ST',
    item_order: 1,
    title_vi: 'Tỷ lệ đúng hạn mẫu',
    auto_source: 'MANUAL' as const,
    target_value: 95,
    weight: 50,
  };

  const cats = groupKpiCategories([...DEFAULT_DEPARTMENT_KPI_ITEMS, customItem]);
  assert.equal(cats.length, 2);
  assert.equal(cats[0].code, 'DEPT_COST');
  assert.equal(cats[1].code, 'ST_PROGRESS');

  const evalRows = buildKpiEvaluationRows({
    items: DEFAULT_DEPARTMENT_KPI_ITEMS,
    records: [
      {
        id: 'rec-1',
        kpi_item_id: DEFAULT_DEPARTMENT_KPI_ITEMS[2].id,
        period_type: 'month',
        year: 2026,
        period_value: 11,
        actual_value: 92,
      },
    ],
    periodType: 'month',
    year: 2026,
    periodValue: 11,
    workHoursMetrics: {
      adminHours: 70,
      ot150Hours: 25,
      ot200Hours: 5,
      totalHours: 100,
      adminPct: 70,
      ot150Pct: 25,
      ot200Pct: 5,
      compliancePct: 100,
      adminAlert: false,
      ot150Alert: false,
      ot200Alert: false,
      employeeCount: 10,
    },
  });

  assert.equal(evalRows.length, 3);
  assert.equal(evalRows[0].actualValue, 70);
  assert.equal(evalRows[0].grade, 'A');
  assert.equal(evalRows[1].actualValue, 100);
  assert.equal(evalRows[1].grade, 'A');
  assert.equal(evalRows[2].actualValue, 92);
  assert.equal(evalRows[2].grade, 'A');

  const monthlyWorkMetrics: Record<number, typeof evalRows[0]['item'] extends never ? never : any> = {};
  for (let m = 1; m <= 12; m += 1) {
    monthlyWorkMetrics[m] = {
      adminHours: m <= 11 ? 70 : 0,
      ot150Hours: m <= 11 ? 25 : 0,
      ot200Hours: m <= 11 ? 5 : 0,
      totalHours: m <= 11 ? 100 : 0,
      adminPct: m <= 11 ? 70 : 0,
      ot150Pct: m <= 11 ? 25 : 0,
      ot200Pct: m <= 11 ? 5 : 0,
      compliancePct: m <= 11 ? 100 : 0,
      adminAlert: false,
      ot150Alert: false,
      ot200Alert: false,
      employeeCount: 10,
    };
  }
  const annual = buildKpiAnnualMatrix({
    items: DEFAULT_DEPARTMENT_KPI_ITEMS,
    records: [
      {
        id: 'rec-m10',
        kpi_item_id: DEFAULT_DEPARTMENT_KPI_ITEMS[2].id,
        period_type: 'month',
        year: 2026,
        period_value: 10,
        actual_value: 80,
      },
      {
        id: 'rec-m11',
        kpi_item_id: DEFAULT_DEPARTMENT_KPI_ITEMS[2].id,
        period_type: 'month',
        year: 2026,
        period_value: 11,
        actual_value: 90,
      },
    ],
    year: 2026,
    monthlyWorkMetrics,
  });

  assert.equal(annual[0].annualActual, 70);
  assert.equal(annual[0].annualGrade, 'A');
  assert.equal(annual[2].annualActual, 85); // avg(80, 90)
  assert.equal(annual[2].annualGrade, 'B'); // 85/90 = 94.4% -> B

  assert.deepEqual(getMonthDateRange(2026, 2), {
    startDate: '2026-02-01',
    endDate: '2026-02-28',
  });
});
