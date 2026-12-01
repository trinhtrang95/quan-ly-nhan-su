import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarDayCopyText,
  buildLeaveCalendarGrid,
  extractVietnameseFirstName,
  resolveLateCheckInTime,
  shiftCalendarMonth,
} from './leaveCalendarLogic';
import { Employee, LeaveRecord } from '../types/hr';

function makeEmployee(
  id: string,
  fullName: string,
  status: Employee['status'] = 'Đang làm việc',
  department = 'AUTO 1'
): Employee {
  return {
    id,
    employeeCode: `NV${id}`,
    fullName,
    dob: '1995-01-01',
    gender: 'Nam',
    cccd: '012345678901',
    phone: '0900000000',
    address: 'Hà Nội',
    department,
    joinDate: '2022-01-01',
    standardAnnualLeave: 12,
    status,
    avatarUrl: '',
  };
}

function makeRecord(overrides: Partial<LeaveRecord>): LeaveRecord {
  return {
    id: overrides.id || 'rec-1',
    employeeId: overrides.employeeId || '1',
    type: overrides.type || 'annual_leave',
    startDate: overrides.startDate || '2026-12-01',
    endDate: overrides.endDate || overrides.startDate || '2026-12-01',
    amount: overrides.amount ?? 1,
    reason: overrides.reason || 'Việc gia đình',
    createdAt: '2026-12-01T00:00:00Z',
    approvedBy: 'Admin',
    ...overrides,
  };
}

test('extractVietnameseFirstName returns only the final given name word', () => {
  assert.equal(extractVietnameseFirstName('Nguyễn Thị Mai'), 'Mai');
  assert.equal(extractVietnameseFirstName('Đinh Nguyên Thép'), 'Thép');
  assert.equal(extractVietnameseFirstName('  Lê   Mạnh   Chiến  '), 'Chiến');
  assert.equal(extractVietnameseFirstName('An'), 'An');
});

test('resolveLateCheckInTime formats as HHhMM from explicit checkInTime/reason or 08:00 + amount', () => {
  assert.equal(
    resolveLateCheckInTime({ amount: 0.5, reason: 'Tắc đường' }),
    '08h30'
  );
  assert.equal(
    resolveLateCheckInTime({ amount: 1, reason: 'Hỏng xe' }),
    '09h00'
  );
  assert.equal(
    resolveLateCheckInTime({ amount: 1.5, reason: 'Đưa con đi học' }),
    '09h30'
  );
  assert.equal(
    resolveLateCheckInTime({ amount: 1, reason: 'Đi muộn', checkInTime: '8:45' }),
    '08h45'
  );
  assert.equal(
    resolveLateCheckInTime({ amount: 1, reason: 'Tắc đường vào lúc 08:25' }),
    '08h25'
  );
  assert.equal(
    resolveLateCheckInTime({ amount: 1, reason: 'Đến lúc 09h15' }),
    '09h15'
  );
});

test('shiftCalendarMonth rolls over year boundaries cleanly', () => {
  assert.deepEqual(shiftCalendarMonth(2026, 1, -1), { year: 2025, month: 12 });
  assert.deepEqual(shiftCalendarMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftCalendarMonth(2026, 6, -2), { year: 2026, month: 4 });
});

test('buildLeaveCalendarGrid computes Monday-first grid, active headcount, multi-day leave ranges, and hides quiet Sundays', () => {
  const employees: Employee[] = [
    makeEmployee('1', 'Nguyễn Thị Mai', 'Đang làm việc'),
    makeEmployee('2', 'Đinh Nguyên Thép', 'Đang thử việc'),
    makeEmployee('3', 'Lê Mạnh Chiến', 'Đang làm việc'),
    makeEmployee('4', 'Trần Đã Nghỉ', 'Đã nghỉ việc'),
  ];

  const records: LeaveRecord[] = [
    makeRecord({
      id: 'r1',
      employeeId: '1',
      type: 'annual_leave',
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      amount: 2,
      reason: 'Về quê',
    }),
    makeRecord({
      id: 'r2',
      employeeId: '2',
      type: 'regime_leave',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 1,
      reason: 'Khám bệnh',
    }),
    makeRecord({
      id: 'r3',
      employeeId: '3',
      type: 'late_early',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 0.5,
      reason: 'Tắc đường',
    }),
  ];

  const cells = buildLeaveCalendarGrid({
    year: 2026,
    month: 12,
    employees,
    records,
    todayIso: '2026-12-01',
  });

  assert.equal(cells.length, 35);
  assert.equal(cells[0].dateStr, '2026-11-30');
  assert.equal(cells[0].inCurrentMonth, false);

  const dec1 = cells.find((c) => c.dateStr === '2026-12-01')!;
  assert.equal(dec1.isToday, true);
  assert.equal(dec1.totalActive, 3);
  assert.equal(dec1.presentCount, 1);
  assert.deepEqual(
    dec1.leaveEntries.map((e) => e.shortName),
    ['Mai', 'Thép']
  );
  assert.deepEqual(
    dec1.lateEntries.map((e) => `${e.shortName} (${e.checkInTime})`),
    ['Chiến (08h30)']
  );
  assert.equal(dec1.showSummary, true);

  const dec2 = cells.find((c) => c.dateStr === '2026-12-02')!;
  assert.equal(dec2.isFuture, true);
  assert.equal(dec2.presentCount, 2);
  assert.deepEqual(
    dec2.leaveEntries.map((e) => e.shortName),
    ['Mai']
  );
  // Dec 2 is future, but has a pre-entered leave record -> summary stays visible
  assert.equal(dec2.showSummary, true);

  // Dec 3 is future with NO leave/late records -> completely blank (showSummary = false)
  const dec3 = cells.find((c) => c.dateStr === '2026-12-03')!;
  assert.equal(dec3.isFuture, true);
  assert.equal(dec3.leaveEntries.length, 0);
  assert.equal(dec3.lateEntries.length, 0);
  assert.equal(dec3.showSummary, false);

  const dec6 = cells.find((c) => c.dateStr === '2026-12-06')!;
  assert.equal(dec6.isSunday, true);
  assert.equal(dec6.showSummary, false);
});

test('buildLeaveCalendarGrid shows past and today non-Sunday dates even when full attendance', () => {
  const employees: Employee[] = [
    makeEmployee('1', 'Nguyễn Thị Mai', 'Đang làm việc'),
    makeEmployee('2', 'Đinh Nguyên Thép', 'Đang làm việc'),
  ];

  const cells = buildLeaveCalendarGrid({
    year: 2026,
    month: 12,
    employees,
    records: [],
    todayIso: '2026-12-03',
  });

  // Past weekday with 0 leaves (2026-12-01) -> showSummary true
  const dec1 = cells.find((c) => c.dateStr === '2026-12-01')!;
  assert.equal(dec1.isFuture, false);
  assert.equal(dec1.showSummary, true);
  assert.equal(dec1.presentCount, 2);

  // Today weekday with 0 leaves (2026-12-03) -> showSummary true
  const dec3 = cells.find((c) => c.dateStr === '2026-12-03')!;
  assert.equal(dec3.isToday, true);
  assert.equal(dec3.isFuture, false);
  assert.equal(dec3.showSummary, true);

  // Future weekday with 0 leaves (2026-12-04) -> showSummary false
  const dec4 = cells.find((c) => c.dateStr === '2026-12-04')!;
  assert.equal(dec4.isFuture, true);
  assert.equal(dec4.showSummary, false);
});

test('buildCalendarDayCopyText emits 3 base lines (Phòng kỹ thuật, Xưởng 1, Xưởng 2) and conditional Nghỉ / Đi muộn lines', () => {
  const empMai = makeEmployee('1', 'Nguyễn Thị Mai');
  const empThep = makeEmployee('2', 'Đinh Nguyên Thép');
  const empChien = makeEmployee('3', 'Lê Mạnh Chiến');
  const empBang = makeEmployee('4', 'Nguyễn Văn Bằng');

  // Case 1: Full attendance -> strictly 3 lines
  const fullDayText = buildCalendarDayCopyText({
    dateStr: '2026-12-03',
    presentCount: 34,
    totalActive: 34,
    leaveEntries: [],
    lateEntries: [],
  });
  assert.equal(
    fullDayText,
    'Phòng kỹ thuật: 34/34\nXưởng 1 :\nXưởng 2 :'
  );

  // Case 2a: Both leave and late -> 5 lines with HHhMM
  const bothText = buildCalendarDayCopyText({
    dateStr: '2026-12-01',
    presentCount: 31,
    totalActive: 34,
    leaveEntries: [
      {
        record: makeRecord({ id: 'l1', employeeId: '1' }),
        employee: empMai,
        shortName: 'Mai',
        typeLabel: 'Phép năm',
      },
      {
        record: makeRecord({ id: 'l2', employeeId: '3' }),
        employee: empChien,
        shortName: 'Chiến',
        typeLabel: 'Chế độ',
      },
      {
        record: makeRecord({ id: 'l3', employeeId: '4' }),
        employee: empBang,
        shortName: 'Bằng',
        typeLabel: 'Phép năm',
      },
    ],
    lateEntries: [
      {
        record: makeRecord({ id: 'm1', employeeId: '2', type: 'late_early', amount: 2 }),
        employee: empThep,
        shortName: 'Thép',
        typeLabel: 'Đi muộn',
        checkInTime: '10h00',
      },
    ],
  });
  assert.equal(
    bothText,
    'Phòng kỹ thuật: 31/34\nXưởng 1 :\nXưởng 2 :\nNghỉ: Mai, Chiến, Bằng\nĐi muộn: Thép (10h00)'
  );

  // Case 2b: Only late entries -> omit Nghỉ line
  const lateOnlyText = buildCalendarDayCopyText({
    dateStr: '2026-12-04',
    presentCount: 34,
    totalActive: 34,
    leaveEntries: [],
    lateEntries: [
      {
        record: makeRecord({ id: 'm1', employeeId: '3', type: 'late_early', amount: 0.5 }),
        employee: empChien,
        shortName: 'Chiến',
        typeLabel: 'Đi muộn',
        checkInTime: '08h30',
      },
    ],
  });
  assert.equal(
    lateOnlyText,
    'Phòng kỹ thuật: 34/34\nXưởng 1 :\nXưởng 2 :\nĐi muộn: Chiến (08h30)'
  );

  // Case 2c: Only leave entries -> omit Đi muộn line
  const leaveOnlyText = buildCalendarDayCopyText({
    dateStr: '2026-12-05',
    presentCount: 33,
    totalActive: 34,
    leaveEntries: [
      {
        record: makeRecord({ id: 'l1', employeeId: '1' }),
        employee: empMai,
        shortName: 'Mai',
        typeLabel: 'Phép năm',
      },
    ],
    lateEntries: [],
  });
  assert.equal(
    leaveOnlyText,
    'Phòng kỹ thuật: 33/34\nXưởng 1 :\nXưởng 2 :\nNghỉ: Mai'
  );
});

test('buildLeaveCalendarGrid filters displayed entries by searchQuery while preserving full room headcount', () => {
  const employees: Employee[] = [
    makeEmployee('1', 'Nguyễn Thị Mai', 'Đang làm việc'),
    makeEmployee('2', 'Đinh Nguyên Thép', 'Đang làm việc'),
    makeEmployee('3', 'Lê Mạnh Chiến', 'Đang làm việc'),
  ];

  const records: LeaveRecord[] = [
    makeRecord({
      id: 'r1',
      employeeId: '1',
      type: 'annual_leave',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 1,
    }),
    makeRecord({
      id: 'r2',
      employeeId: '2',
      type: 'annual_leave',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 1,
    }),
    makeRecord({
      id: 'r3',
      employeeId: '3',
      type: 'late_early',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      amount: 0.5,
    }),
  ];

  const cellsMai = buildLeaveCalendarGrid({
    year: 2026,
    month: 12,
    employees,
    records,
    todayIso: '2026-12-01',
    searchQuery: 'Mai',
  });

  const dec1 = cellsMai.find((c) => c.dateStr === '2026-12-01')!;
  const dec2 = cellsMai.find((c) => c.dateStr === '2026-12-02')!;
  // Full headcount stays 1/3 (Mai + Thép both on leave), even though only Mai matches search!
  assert.equal(dec1.presentCount, 1);
  assert.equal(dec1.totalActive, 3);
  assert.deepEqual(
    dec1.leaveEntries.map((e) => e.shortName),
    ['Mai']
  );
  assert.equal(dec1.lateEntries.length, 0);
  assert.equal(dec1.hasSearchMatch, true);
  assert.equal(dec2.hasSearchMatch, false);

  // Accent-insensitive search for "chien" matches late entry Chiến
  const cellsChien = buildLeaveCalendarGrid({
    year: 2026,
    month: 12,
    employees,
    records,
    todayIso: '2026-12-01',
    searchQuery: 'chien',
  });
  const dec1Chien = cellsChien.find((c) => c.dateStr === '2026-12-01')!;
  assert.equal(dec1Chien.presentCount, 1);
  assert.equal(dec1Chien.leaveEntries.length, 0);
  assert.deepEqual(
    dec1Chien.lateEntries.map((e) => e.shortName),
    ['Chiến']
  );
  assert.equal(dec1Chien.hasSearchMatch, true);
});
