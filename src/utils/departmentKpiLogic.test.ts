import test from 'node:test';
import assert from 'node:assert/strict';
import type { Employee, LeaveRecord } from '../types/hr.ts';
import type { OvertimeFormWithItems } from './overtimeFormsService.ts';
import {
  autoBalanceGroupThresholds,
  buildKpiAnnualMatrix,
  buildKpiEvaluationRows,
  calculateWorkHoursAllocation,
  classifyEmployeeSubject,
  DEFAULT_DEPARTMENT_KPI_ITEMS,
  DEFAULT_WORK_HOURS_THRESHOLDS,
  evaluateGroupThresholdsBalance,
  evaluateKpiGrade,
  findWeekForIsoDate,
  getCompanyWeeksOfYear,
  getMonthDateRange,
  getPeriodDateRange,
  groupKpiCategories,
  resolveGroupThresholds,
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

test('calculateWorkHoursAllocation applies 6-day Mon-Sat workweek, deducts unpaid/regime leave only, offsets late_early with same-day OT, applies 1.0/1.5/2.0 multipliers, and ignores unlocked OT', () => {
  const shift = createDefaultAdminShift();
  const employees: Employee[] = [
    makeEmployee({ id: 'e1', employeeCode: 'NV01', fullName: 'Quản lý ST', department: 'ST', position: 'Trưởng nhóm' }),
    makeEmployee({ id: 'e2', employeeCode: 'NV02', fullName: 'Nhân viên PE', department: 'PE', position: 'Nhân viên' }),
  ];

  // Period: 2026-11-23 (Mon) .. 2026-11-29 (Sun) -> 6 Mon-Sat working days = 48h/emp
  // e1:
  // - 2026-11-24 (Tue): annual_leave 1.0 -> NOT deducted (still 8h!)
  // - 2026-11-25 (Wed): late_early 2h + locked OT 5h -> offset 2h => 8h admin + 3h OT150
  // - 2026-11-26 (Thu): late_early 2h + no OT -> 6h admin + 0h OT150
  // => e1 total: 46h adminRaw, 3h ot150Raw, 0h ot200Raw, 2h offset
  // e2:
  // - 2026-11-25 (Wed): unpaid_leave 1.0 -> 0h admin
  // - 2026-11-27 (Fri): regime_leave 0.5 -> 4h admin
  // - 2026-11-28 (Sat): normal 8h admin
  // - 2026-11-29 (Sun): locked OT 10h -> 10h ot200Raw
  // => e2 total: 36h adminRaw (48 - 8 - 4), 0h ot150Raw, 10h ot200Raw, 0h offset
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
    {
      id: 'lv-regime-half',
      employeeId: 'e2',
      type: 'regime_leave',
      startDate: '2026-11-27',
      endDate: '2026-11-27',
      amount: 0.5,
      reason: 'Khám thai',
      createdAt: '2026-11-26T00:00:00Z',
      approvedBy: 'Admin',
    },
    {
      id: 'lv-annual-ignored',
      employeeId: 'e1',
      type: 'annual_leave',
      startDate: '2026-11-24',
      endDate: '2026-11-24',
      amount: 1,
      reason: 'Phép năm',
      createdAt: '2026-11-23T00:00:00Z',
      approvedBy: 'Admin',
    },
    {
      id: 'lv-late-offset',
      employeeId: 'e1',
      type: 'late_early',
      startDate: '2026-11-25',
      endDate: '2026-11-25',
      amount: 2,
      reason: 'Đi muộn 2h',
      createdAt: '2026-11-25T00:00:00Z',
      approvedBy: 'Admin',
    },
    {
      id: 'lv-late-no-ot',
      employeeId: 'e1',
      type: 'late_early',
      startDate: '2026-11-26',
      endDate: '2026-11-26',
      amount: 2,
      reason: 'Về sớm 2h',
      createdAt: '2026-11-26T00:00:00Z',
      approvedBy: 'Admin',
    },
    // Soft-deleted record MUST be ignored
    {
      id: 'lv-deleted',
      employeeId: 'e2',
      type: 'unpaid_leave',
      startDate: '2026-11-28',
      endDate: '2026-11-28',
      amount: 1,
      reason: 'Deleted',
      createdAt: '2026-11-27T00:00:00Z',
      approvedBy: 'Admin',
      deleted_at: '2026-11-28T00:00:00Z',
    } as LeaveRecord,
  ];

  const overtimeForms: OvertimeFormWithItems[] = [
    // Locked weekday OT: 5h on 2026-11-25 for e1 (2h offsets late_early -> 3h remains as 150%)
    {
      id: 'ot-1',
      form_code: 'TC-20261125',
      department: 'ST',
      overtime_date: '2026-11-25',
      overtime_dates: ['2026-11-25'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 5,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-25T08:00:00Z',
      updated_at: '2026-11-25T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i1',
          form_id: 'ot-1',
          overtime_date: '2026-11-25',
          block_order: 0,
          item_order: 0,
          employee_id: 'e1',
          employee_code: 'NV01',
          employee_name: 'Quản lý ST',
          reason_vi: 'OT tuần',
          reason_kr: '',
          start_time: '17:00',
          end_time: '22:00',
          total_hours: 5,
          deleted_at: null,
        },
      ],
    },
    // Locked Sunday OT on 2026-11-29 -> 10h raw -> 20h converted (200%)
    {
      id: 'ot-2',
      form_code: 'TC-20261129',
      department: 'PE',
      overtime_date: '2026-11-29',
      overtime_dates: ['2026-11-29'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 10,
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
          end_time: '18:00',
          total_hours: 10,
          deleted_at: null,
        },
      ],
    },
    // UNLOCKED form MUST be ignored
    {
      id: 'ot-3',
      form_code: 'TC-20261126',
      department: 'ST',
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

  // Raw: admin = 46 + 36 = 82h, ot150 = 3h, ot200 = 10h, offset = 2h
  // Converted: admin = 82 * 1.0 = 82h, ot150 = 3 * 1.5 = 4.5h, ot200 = 10 * 2.0 = 20h -> total = 106.5h
  assert.equal(res.overall.adminRawHours, 82);
  assert.equal(res.overall.ot150RawHours, 3);
  assert.equal(res.overall.ot200RawHours, 10);
  assert.equal(res.overall.lateOtOffsetHours, 2);

  assert.equal(res.overall.adminHours, 82);
  assert.equal(res.overall.ot150Hours, 4.5);
  assert.equal(res.overall.ot200Hours, 20);
  assert.equal(res.overall.totalHours, 106.5);

  assert.equal(res.overall.adminPct, 77);    // 82 / 106.5 = 76.995 -> 77%
  assert.equal(res.overall.ot150Pct, 4.2);   // 4.5 / 106.5 = 4.2%
  assert.equal(res.overall.ot200Pct, 18.8);  // 20 / 106.5 = 18.8% (> 5% -> alert!)
  assert.equal(res.overall.adminAlert, false);
  assert.equal(res.overall.ot150Alert, false);
  assert.equal(res.overall.ot200Alert, true);

  // Breakdown checks (byDepartment + per-employee drill-down)
  const stDept = res.byDepartment.find((d) => d.key === 'ST')!;
  const peDept = res.byDepartment.find((d) => d.key === 'PE')!;
  assert.equal(stDept.employeeCount, 1);
  assert.equal(stDept.adminHours, 46);
  assert.equal(stDept.ot150RawHours, 3);
  assert.equal(stDept.ot150Hours, 4.5);
  assert.equal(stDept.lateOtOffsetHours, 2);
  assert.equal(stDept.unpaidRegimeDeductedHours, 0);
  assert.equal(stDept.employees.length, 1);
  assert.equal(stDept.employees[0].employeeCode, 'NV01');
  assert.equal(stDept.employees[0].lateOtOffsetHours, 2);
  assert.equal(stDept.employees[0].lateUncompensatedHours, 2);
  assert.ok(stDept.employees[0].detailSummary.includes('Bù muộn–OT: 2h'));
  assert.ok(stDept.employees[0].detailSummary.includes('Muộn trừ HC: 2h'));

  assert.equal(peDept.employeeCount, 1);
  assert.equal(peDept.adminHours, 36);
  assert.equal(peDept.unpaidRegimeDeductedHours, 12);
  assert.equal(peDept.ot200RawHours, 10);
  assert.equal(peDept.ot200Hours, 20);
  assert.equal(peDept.employees.length, 1);
  assert.equal(peDept.employees[0].unpaidDeductedHours, 8);
  assert.equal(peDept.employees[0].regimeDeductedHours, 4);
  assert.ok(peDept.employees[0].detailSummary.includes('Trừ KL: 8h'));
  assert.ok(peDept.employees[0].detailSummary.includes('Trừ CĐ: 4h'));

  // Configured groupNames appear even if no employees are assigned
  const withEmptyGroup = calculateWorkHoursAllocation({
    startDate: '2026-11-23',
    endDate: '2026-11-29',
    employees,
    holidays: [],
    leaveRecords: [],
    overtimeForms: [],
    groupNames: ['ST', 'PE', 'Văn Phòng'],
    referenceTodayIso: '2026-12-02',
  });
  assert.equal(withEmptyGroup.byDepartment.some((d) => d.key === 'Văn Phòng' && d.employeeCount === 0), true);

  // Holiday (non-makeup) -> 0h admin & OT -> 200%, while makeup_work -> 8h admin & OT -> 150%
  const holidayTest = calculateWorkHoursAllocation({
    startDate: '2026-11-28', // Saturday
    endDate: '2026-11-29',   // Sunday
    employees: [employees[0]],
    holidays: [
      {
        id: 'h1',
        year: 2026,
        holidayDate: '2026-11-28',
        name: 'Nghỉ lễ đặc biệt',
        holidayType: 'holiday',
        isManual: true,
      },
      {
        id: 'h2',
        year: 2026,
        holidayDate: '2026-11-29',
        name: 'Làm bù CN',
        holidayType: 'makeup_work',
        isManual: true,
      },
    ],
    leaveRecords: [],
    overtimeForms: [],
    referenceTodayIso: '2026-12-02',
  });
  // Sat is holiday (0h), Sun is makeup_work (8h) => 8h adminRaw
  assert.equal(holidayTest.overall.adminRawHours, 8);
  assert.equal(holidayTest.overall.adminHours, 8);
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
      adminRawHours: 70,
      ot150RawHours: 16.7,
      ot200RawHours: 2.5,
      lateOtOffsetHours: 0,
      unpaidRegimeDeductedHours: 0,
      fullPeriodStandardAdminHours: 70,
      ot150BudgetRawHours: 21.5,
      ot200BudgetRawHours: 2.7,
      ot150RemainingRawHours: 4.8,
      ot200RemainingRawHours: 0.2,
      ot150BudgetUsedPct: 77.7,
      ot200BudgetUsedPct: 92.6,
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
      adminRawHours: m <= 11 ? 70 : 0,
      ot150RawHours: m <= 11 ? 16.7 : 0,
      ot200RawHours: m <= 11 ? 2.5 : 0,
      lateOtOffsetHours: 0,
      unpaidRegimeDeductedHours: 0,
      fullPeriodStandardAdminHours: 70,
      ot150BudgetRawHours: 21.5,
      ot200BudgetRawHours: 2.7,
      ot150RemainingRawHours: 4.8,
      ot200RemainingRawHours: 0.2,
      ot150BudgetUsedPct: 77.7,
      ot200BudgetUsedPct: 92.6,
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

test('calculateWorkHoursAllocation enforces As-of Today inclusive cutoff for ongoing periods and calculates full-period OT allowance budgets accurately', () => {
  const employees: Employee[] = [
    makeEmployee({ id: 'e1', employeeCode: 'NV01', fullName: 'Nguyễn A', department: 'Bảo trì' }),
    makeEmployee({ id: 'e2', employeeCode: 'NV02', fullName: 'Trần B', department: 'ST' }),
  ];

  // Ongoing company week: Sat 2026-11-28 .. Fri 2026-12-04 (6 working days + 1 Sunday)
  // Full period standard admin hours per employee = 6 * 8h = 48h -> total = 96h
  // OT150 budget raw (30% / 65% / 1.5) = 96 * (30/65) / 1.5 = 29.5h (14.8h per emp)
  // OT200 budget raw (5% / 65% / 2.0)  = 96 * (5/65) / 2.0  = 3.7h  (1.8h per emp)
  // referenceTodayIso = 2026-12-02 (Wednesday) -> As-of Today cutoff = 2026-12-02 (Wednesday inclusive)
  // Elapsed working days: Sat 11-28 (8h), Sun 11-29 (0h), Mon 11-30 (8h), Tue 12-01 (8h), Wed 12-02 (8h) => 32h/emp = 64h total
  const overtimeForms: OvertimeFormWithItems[] = [
    // Sunday 2026-11-29 (before cutoff): 6h OT200 for e1 -> exceeds 3.7h total ceiling!
    {
      id: 'ot-sun',
      form_code: 'TC-20261129',
      department: 'Bảo trì',
      overtime_date: '2026-11-29',
      overtime_dates: ['2026-11-29'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 6,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-29T08:00:00Z',
      updated_at: '2026-11-29T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'isun',
          form_id: 'ot-sun',
          overtime_date: '2026-11-29',
          block_order: 0,
          item_order: 0,
          employee_id: 'e1',
          employee_code: 'NV01',
          employee_name: 'Nguyễn A',
          reason_vi: 'OT CN',
          reason_kr: '',
          start_time: '08:00',
          end_time: '14:00',
          total_hours: 6,
          deleted_at: null,
        },
      ],
    },
    // Monday 2026-11-30 (before cutoff): 4h OT150 for e2
    {
      id: 'ot-mon',
      form_code: 'TC-20261130',
      department: 'ST',
      overtime_date: '2026-11-30',
      overtime_dates: ['2026-11-30'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 4,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-30T08:00:00Z',
      updated_at: '2026-11-30T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'imon',
          form_id: 'ot-mon',
          overtime_date: '2026-11-30',
          block_order: 0,
          item_order: 0,
          employee_id: 'e2',
          employee_code: 'NV02',
          employee_name: 'Trần B',
          reason_vi: 'OT T2',
          reason_kr: '',
          start_time: '17:00',
          end_time: '21:00',
          total_hours: 4,
          deleted_at: null,
        },
      ],
    },
    // Today 2026-12-02 (ON todayIso): MUST be included under As-of Today inclusive!
    {
      id: 'ot-today',
      form_code: 'TC-20261202',
      department: 'ST',
      overtime_date: '2026-12-02',
      overtime_dates: ['2026-12-02'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 10,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-12-02T08:00:00Z',
      updated_at: '2026-12-02T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'itoday',
          form_id: 'ot-today',
          overtime_date: '2026-12-02',
          block_order: 0,
          item_order: 0,
          employee_id: 'e2',
          employee_code: 'NV02',
          employee_name: 'Trần B',
          reason_vi: 'OT hôm nay',
          reason_kr: '',
          start_time: '17:00',
          end_time: '23:00',
          total_hours: 10,
          deleted_at: null,
        },
      ],
    },
    // Future 2026-12-03 (> todayIso): MUST be excluded!
    {
      id: 'ot-tomorrow',
      form_code: 'TC-20261203',
      department: 'ST',
      overtime_date: '2026-12-03',
      overtime_dates: ['2026-12-03'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 8,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-12-03T08:00:00Z',
      updated_at: '2026-12-03T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'itomorrow',
          form_id: 'ot-tomorrow',
          overtime_date: '2026-12-03',
          block_order: 0,
          item_order: 0,
          employee_id: 'e2',
          employee_code: 'NV02',
          employee_name: 'Trần B',
          reason_vi: 'OT ngày mai',
          reason_kr: '',
          start_time: '17:00',
          end_time: '23:00',
          total_hours: 8,
          deleted_at: null,
        },
      ],
    },
  ];

  const ongoing = calculateWorkHoursAllocation({
    startDate: '2026-11-28',
    endDate: '2026-12-04',
    employees,
    holidays: [],
    leaveRecords: [],
    overtimeForms,
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    referenceTodayIso: '2026-12-02',
  });

  assert.equal(ongoing.isOngoingPeriod, true);
  assert.equal(ongoing.effectiveAdminEndDate, '2026-12-02');
  // 4 elapsed Mon-Sat days (11-28, 11-30, 12-01, 12-02) * 8h * 2 emp = 64h
  assert.equal(ongoing.overall.adminRawHours, 64);
  assert.equal(ongoing.overall.ot150RawHours, 14); // 4h (11-30) + 10h (12-02 today) = 14h; future 12-03 excluded!
  assert.equal(ongoing.overall.ot200RawHours, 6);
  // Full period standard admin = 6 working days * 8h * 2 emp = 96h
  assert.equal(ongoing.overall.fullPeriodStandardAdminHours, 96);
  assert.equal(ongoing.overall.ot150BudgetRawHours, 29.5);
  assert.equal(ongoing.overall.ot150RemainingRawHours, 15.5); // 29.5 - 14 = +15.5h remaining
  assert.equal(ongoing.overall.ot200BudgetRawHours, 3.7);
  assert.equal(ongoing.overall.ot200RemainingRawHours, -2.3); // 3.7 - 6 = -2.3h over ceiling

  // First day of ongoing period (startDate === todayIso): counts Day 1 inclusive
  const dayOne = calculateWorkHoursAllocation({
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    employees: [employees[0]],
    holidays: [],
    leaveRecords: [],
    overtimeForms: [],
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    referenceTodayIso: '2026-12-01',
  });
  assert.equal(dayOne.isOngoingPeriod, true);
  assert.equal(dayOne.effectiveAdminEndDate, '2026-12-01');
  assert.equal(dayOne.overall.adminRawHours, 8);
  assert.equal(dayOne.overall.totalHours, 8);
  // Dec 2026 has 27 Mon-Sat days * 8h = 216h standard admin
  assert.equal(dayOne.overall.fullPeriodStandardAdminHours, 216);
  assert.equal(dayOne.overall.ot150BudgetRawHours, 66.5);
  assert.equal(dayOne.overall.ot200BudgetRawHours, 8.3);

  // Future period (startDate > todayIso): 0 elapsed days, full-period budget still intact
  const futurePeriod = calculateWorkHoursAllocation({
    startDate: '2026-12-10',
    endDate: '2026-12-31',
    employees: [employees[0]],
    holidays: [],
    leaveRecords: [],
    overtimeForms: [],
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    referenceTodayIso: '2026-12-02',
  });
  assert.equal(futurePeriod.isOngoingPeriod, false);
  assert.equal(futurePeriod.effectiveAdminEndDate, '');
  assert.equal(futurePeriod.overall.totalHours, 0);
  assert.ok(futurePeriod.overall.fullPeriodStandardAdminHours > 0);
});

test('evaluateGroupThresholdsBalance, autoBalanceGroupThresholds, and per-group calculateWorkHoursAllocation enforce group targets and department balance', () => {
  const deptTarget = { adminMinPct: 65, ot150MaxPct: 30, ot200MaxPct: 5 };
  const baseEntries = [
    { groupName: 'Bảo trì', headcount: 8, thresholds: { adminMinPct: 55, ot150MaxPct: 35, ot200MaxPct: 10 } },
    { groupName: 'JIG/AUTO 2', headcount: 8, thresholds: { ...deptTarget } },
    { groupName: 'PE', headcount: 5, thresholds: { ...deptTarget } },
    { groupName: 'AUTO 1', headcount: 5, thresholds: { ...deptTarget } },
    { groupName: 'Văn Phòng', headcount: 4, thresholds: { ...deptTarget } },
    { groupName: 'ST', headcount: 3, thresholds: { ...deptTarget } },
    { groupName: 'IOT', headcount: 0, thresholds: { ...deptTarget } },
    { groupName: 'Quản lý chung', headcount: 1, thresholds: { ...deptTarget } },
  ];

  // Imbalanced when Bảo trì gets higher OT without offsetting low-OT groups
  const before = evaluateGroupThresholdsBalance(deptTarget, baseEntries);
  assert.equal(before.totalHeadcount, 34);
  assert.equal(before.isBalanced, false);
  assert.equal(before.adminOk, false);
  assert.equal(before.ot150Ok, false);
  assert.equal(before.ot200Ok, false);
  assert.ok(before.adminDeficitPct > 0);
  assert.ok(before.ot150ExcessPct > 0);
  assert.ok(before.ot200ExcessPct > 0);

  // Auto-balance offsets via low-OT groups (Văn Phòng, ST, Quản lý chung) while keeping Bảo trì intact
  const balancedMap = autoBalanceGroupThresholds(deptTarget, baseEntries);
  assert.deepEqual(balancedMap['Bảo trì'], { adminMinPct: 55, ot150MaxPct: 35, ot200MaxPct: 10 });
  assert.ok(balancedMap['Văn Phòng'].ot150MaxPct < 30);
  assert.equal(balancedMap['Văn Phòng'].ot200MaxPct, 0);
  assert.ok(balancedMap['Văn Phòng'].adminMinPct > 65);
  assert.ok(balancedMap['ST'].adminMinPct > 65);

  const afterEntries = baseEntries.map((e) => ({
    ...e,
    thresholds: balancedMap[e.groupName],
  }));
  const after = evaluateGroupThresholdsBalance(deptTarget, afterEntries);
  assert.equal(after.isBalanced, true);
  assert.ok(after.weightedAdminMinPct >= deptTarget.adminMinPct);
  assert.ok(after.weightedOt150MaxPct <= deptTarget.ot150MaxPct);
  assert.ok(after.weightedOt200MaxPct <= deptTarget.ot200MaxPct);

  // Per-group evaluation inside calculateWorkHoursAllocation
  const employees: Employee[] = [
    makeEmployee({ id: 'e-bt', employeeCode: 'BT01', fullName: 'NV Bảo trì', department: 'Bảo trì' }),
    makeEmployee({ id: 'e-st', employeeCode: 'ST01', fullName: 'NV ST', department: 'ST' }),
  ];
  // 2026-11-23 (Mon) .. 2026-11-29 (Sun): 48h admin each
  // Both work 10h OT150 -> 15h converted -> 15 / 63 = 23.8% OT150, 76.2% HC
  const otForms: OvertimeFormWithItems[] = [
    {
      id: 'ot-grp',
      form_code: 'TC-GRP',
      department: 'Kỹ thuật',
      overtime_date: '2026-11-25',
      overtime_dates: ['2026-11-25'],
      total_blocks: 1,
      total_participants: 2,
      total_hours: 20,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-25T08:00:00Z',
      updated_at: '2026-11-25T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i-bt',
          form_id: 'ot-grp',
          overtime_date: '2026-11-25',
          block_order: 0,
          item_order: 0,
          employee_id: 'e-bt',
          employee_code: 'BT01',
          employee_name: 'NV Bảo trì',
          reason_vi: 'OT',
          reason_kr: '',
          start_time: '17:00',
          end_time: '21:00',
          total_hours: 10,
          deleted_at: null,
        },
        {
          id: 'i-st',
          form_id: 'ot-grp',
          overtime_date: '2026-11-25',
          block_order: 0,
          item_order: 1,
          employee_id: 'e-st',
          employee_code: 'ST01',
          employee_name: 'NV ST',
          reason_vi: 'OT',
          reason_kr: '',
          start_time: '17:00',
          end_time: '21:00',
          total_hours: 10,
          deleted_at: null,
        },
      ],
    },
  ];

  const customGroupThresholds = {
    'Bảo trì': { adminMinPct: 55, ot150MaxPct: 35, ot200MaxPct: 10 },
    ST: { adminMinPct: 80, ot150MaxPct: 15, ot200MaxPct: 5 },
  };

  assert.deepEqual(
    resolveGroupThresholds('bảo trì', customGroupThresholds, deptTarget),
    customGroupThresholds['Bảo trì']
  );

  const allRes = calculateWorkHoursAllocation({
    startDate: '2026-11-23',
    endDate: '2026-11-29',
    employees,
    holidays: [],
    leaveRecords: [],
    overtimeForms: otForms,
    thresholds: deptTarget,
    groupThresholds: customGroupThresholds,
    referenceTodayIso: '2026-12-02',
  });

  // Overall uses deptTarget (65/30/5) -> 76.2% HC / 23.8% OT150 -> OK
  assert.deepEqual(allRes.activeThresholds, deptTarget);
  assert.equal(allRes.overall.ot150Alert, false);

  const btRow = allRes.byDepartment.find((d) => d.key === 'Bảo trì')!;
  const stRow = allRes.byDepartment.find((d) => d.key === 'ST')!;
  assert.deepEqual(btRow.thresholds, customGroupThresholds['Bảo trì']);
  assert.equal(btRow.ot150Alert, false); // 23.8% <= 35%
  assert.equal(btRow.adminAlert, false); // 76.2% >= 55%

  assert.deepEqual(stRow.thresholds, customGroupThresholds['ST']);
  assert.equal(stRow.ot150Alert, true); // 23.8% > 15%
  assert.equal(stRow.adminAlert, true); // 76.2% < 80%

  // Filtering to ST switches activeThresholds & overall alerts to ST's own target
  const stFiltered = calculateWorkHoursAllocation({
    startDate: '2026-11-23',
    endDate: '2026-11-29',
    employees,
    holidays: [],
    leaveRecords: [],
    overtimeForms: otForms,
    departmentFilter: 'ST',
    thresholds: deptTarget,
    groupThresholds: customGroupThresholds,
    referenceTodayIso: '2026-12-02',
  });
  assert.deepEqual(stFiltered.activeThresholds, customGroupThresholds['ST']);
  assert.equal(stFiltered.overall.ot150Alert, true);
  assert.equal(stFiltered.overall.adminAlert, true);
});


