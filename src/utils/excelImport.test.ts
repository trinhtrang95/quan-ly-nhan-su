import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { Employee, LeaveRecord } from '../types/hr';
import {
  buildLeaveImportTemplateBuffer,
  buildLeaveRecordDedupKey,
  parseExcelDateToIso,
  parseLeaveExcelArrayBuffer,
  parseLeaveTypeLabel,
  partitionLeaveRecordsForUpsert,
} from './leaveExcelImport';
import {
  buildOvertimeImportTemplateBuffer,
  chunkArray,
  executeBatchWithRetry,
  isRetryableBatchError,
  OVERTIME_EXCEL_BATCH_SIZE,
  parseExcelTimeToHHMM,
  parseOvertimeExcelArrayBuffer,
} from './overtimeExcelImport';

const SAMPLE_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    employeeCode: 'NV001',
    fullName: 'Nguyễn Mạnh Chiến',
    dob: '1990-01-01',
    gender: 'Nam',
    cccd: '001090000001',
    phone: '0900000001',
    address: 'Hà Nội',
    department: 'Bảo trì',
    position: 'Kỹ thuật viên',
    joinDate: '2022-01-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
  },
  {
    id: 'emp-2',
    employeeCode: 'NV002',
    fullName: 'Trần Văn Nam',
    dob: '1992-05-12',
    gender: 'Nam',
    cccd: '001092000002',
    phone: '0900000002',
    address: 'Hà Nội',
    department: 'PE',
    position: 'Kỹ sư',
    joinDate: '2022-03-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
  },
  {
    id: 'emp-3',
    employeeCode: 'NV003',
    fullName: 'Lê Thị Hoa',
    dob: '1994-09-20',
    gender: 'Nữ',
    cccd: '001094000003',
    phone: '0900000003',
    address: 'Hà Nội',
    department: 'Văn Phòng',
    position: 'Nhân viên',
    joinDate: '2023-05-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
  },
];

function makeWorkbookBuffer(rows: unknown[][]): ArrayBuffer {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return out as ArrayBuffer;
}

test('parseExcelDateToIso handles DD/MM/YYYY, ISO, Date, Excel serial, and rejects invalid dates', () => {
  assert.equal(parseExcelDateToIso('15/09/2026'), '2026-09-15');
  assert.equal(parseExcelDateToIso('5/10/2026'), '2026-10-05');
  assert.equal(parseExcelDateToIso('2026-11-20'), '2026-11-20');
  assert.equal(parseExcelDateToIso(46296), '2026-10-01');
  assert.equal(parseExcelDateToIso('31/02/2026'), null);
  assert.equal(parseExcelDateToIso('not-a-date'), null);
});

test('parseLeaveTypeLabel maps all 4 leave/late categories accurately', () => {
  assert.equal(parseLeaveTypeLabel('Nghỉ phép năm')?.type, 'annual_leave');
  assert.equal(parseLeaveTypeLabel('Nghỉ không lương')?.type, 'unpaid_leave');
  assert.equal(parseLeaveTypeLabel('Nghỉ chế độ')?.type, 'regime_leave');
  assert.equal(parseLeaveTypeLabel('Đi muộn')?.type, 'late_early');
  assert.equal(parseLeaveTypeLabel('PN')?.type, 'annual_leave');
  assert.equal(parseLeaveTypeLabel('KL')?.type, 'unpaid_leave');
  assert.equal(parseLeaveTypeLabel('CĐ')?.type, 'regime_leave');
  assert.equal(parseLeaveTypeLabel('Loại sai'), null);
});

test('buildLeaveImportTemplateBuffer round-trips cleanly through parseLeaveExcelArrayBuffer', async () => {
  const templateBuffer = await buildLeaveImportTemplateBuffer(SAMPLE_EMPLOYEES);
  const parsed = parseLeaveExcelArrayBuffer(templateBuffer, SAMPLE_EMPLOYEES);

  assert.equal(parsed.headerError, undefined);
  assert.equal(parsed.validCount, 4);
  assert.equal(parsed.errorCount, 0);
  assert.equal(parsed.validRecords[0].employeeId, 'emp-1');
  assert.equal(parsed.validRecords[0].type, 'annual_leave');
  assert.equal(parsed.validRecords[0].startDate, '2026-09-15');
  assert.equal(parsed.validRecords[1].type, 'unpaid_leave');
  assert.equal(parsed.validRecords[1].amount, 0.5);
  assert.equal(parsed.validRecords[2].type, 'regime_leave');
  assert.equal(parsed.validRecords[2].amount, 3);
  assert.equal(parsed.validRecords[3].type, 'late_early');
  assert.equal(parsed.validRecords[3].amount, 1.5);
});

test('parseLeaveExcelArrayBuffer flags unknown employee codes and invalid dates with exact Excel row numbers', () => {
  const buf = makeWorkbookBuffer([
    ['Mã NV', 'Họ và tên', 'Loại đơn', 'Từ ngày', 'Đến ngày', 'Số lượng', 'Lý do'],
    ['NV001', 'Nguyễn Mạnh Chiến', 'Nghỉ phép năm', '12/09/2026', '12/09/2026', '1', 'Việc gia đình'],
    ['NV999', 'Người không tồn tại', 'Nghỉ không lương', '14/09/2026', '14/09/2026', '1', 'Sai mã'],
    ['NV002', 'Trần Văn Nam', 'Nghỉ chế độ', '20/10/2026', '18/10/2026', '2', 'Ngày ngược'],
    ['NV003', 'Lê Thị Hoa', 'Đi muộn', '05/11/2026', '05/11/2026', '0,5', 'Kẹt xe'],
  ]);

  const parsed = parseLeaveExcelArrayBuffer(buf, SAMPLE_EMPLOYEES);
  assert.equal(parsed.validCount, 2);
  assert.equal(parsed.errorCount, 2);

  // Row 3 (index 1) is NV999
  assert.equal(parsed.rows[1].rowNumber, 3);
  assert.ok(parsed.rows[1].errors.some((e) => e.includes('NV999')));

  // Row 4 (index 2) has endDate < startDate
  assert.equal(parsed.rows[2].rowNumber, 4);
  assert.ok(parsed.rows[2].errors.some((e) => e.includes('nhỏ hơn')));

  // Row 5 (index 3) parses comma decimal "0,5"
  assert.equal(parsed.rows[3].errors.length, 0);
  assert.equal(parsed.rows[3].amount, 0.5);
});

test('parseExcelTimeToHHMM handles HH:mm, fractional Excel time, and rejects invalid strings', () => {
  assert.equal(parseExcelTimeToHHMM('16:10'), '16:10');
  assert.equal(parseExcelTimeToHHMM('8:5'), '08:05');
  assert.equal(parseExcelTimeToHHMM('16h30'), '16:30');
  assert.equal(parseExcelTimeToHHMM(0.75), '18:00');
  assert.equal(parseExcelTimeToHHMM('25:99'), null);
});

test('buildOvertimeImportTemplateBuffer round-trips and groups rows by date into TC-YYYYMMDD forms', async () => {
  const templateBuffer = await buildOvertimeImportTemplateBuffer(SAMPLE_EMPLOYEES);
  const parsed = parseOvertimeExcelArrayBuffer(templateBuffer, SAMPLE_EMPLOYEES);

  assert.equal(parsed.headerError, undefined);
  assert.equal(parsed.validCount, 4);
  assert.equal(parsed.errorCount, 0);
  assert.equal(parsed.groupedForms.length, 3);

  assert.equal(parsed.groupedForms[0].formCode, 'TC-20260918');
  assert.equal(parsed.groupedForms[0].department, 'Bộ phận Kỹ thuật');
  assert.equal(parsed.groupedForms[0].totalParticipants, 2);
  assert.equal(parsed.groupedForms[0].totalHours, 7);

  assert.equal(parsed.groupedForms[1].formCode, 'TC-20260920');
  assert.equal(parsed.groupedForms[1].totalParticipants, 1);
  assert.equal(parsed.groupedForms[1].totalHours, 8);

  assert.equal(parsed.groupedForms[2].formCode, 'TC-20261015');
  assert.equal(parsed.groupedForms[2].totalHours, 2);
});

test('parseOvertimeExcelArrayBuffer catches bad employee codes and auto-calculates or synthesizes hours cleanly', () => {
  const buf = makeWorkbookBuffer([
    ['Ngày tăng ca', 'Mã NV', 'Họ và tên', 'Giờ bắt đầu', 'Giờ kết thúc', 'Số giờ tăng ca', 'Lý do tăng ca'],
    ['25/09/2026', 'NV001', 'Nguyễn Mạnh Chiến', '16:10', '18:10', '', 'Sửa máy Line 2'],
    ['25/09/2026', 'NV888', 'Sai mã', '16:10', '18:10', '2', 'Test lỗi'],
    ['25/09/2026', 'NV002', 'Trần Văn Nam', '', '', '2,5', 'Kiểm tra thiết bị'],
  ]);

  const parsed = parseOvertimeExcelArrayBuffer(buf, SAMPLE_EMPLOYEES);
  assert.equal(parsed.validCount, 2);
  assert.equal(parsed.errorCount, 1);
  assert.equal(parsed.rows[1].rowNumber, 3);
  assert.ok(parsed.rows[1].errors.some((e) => e.includes('NV888')));

  assert.equal(parsed.groupedForms.length, 1);
  assert.equal(parsed.groupedForms[0].formCode, 'TC-20260925');
  assert.equal(parsed.groupedForms[0].totalParticipants, 2);
  // 2h (16:10-18:10) + 2.5h = 4.5h
  assert.equal(parsed.groupedForms[0].totalHours, 4.5);
  assert.ok(parsed.rows[2].startTime && parsed.rows[2].endTime);
});

test('parseOvertimeExcelArrayBuffer filters intra-file duplicate rows (same date + employee + time range) and reports duplicateCount', () => {
  const buf = makeWorkbookBuffer([
    ['Ngày tăng ca', 'Mã NV', 'Họ và tên', 'Giờ bắt đầu', 'Giờ kết thúc', 'Số giờ tăng ca', 'Lý do tăng ca'],
    ['15/09/2026', 'NV001', 'Nguyễn Mạnh Chiến', '16:10', '20:10', '3.5', 'Bảo trì Line 1'],
    ['15/09/2026', 'NV001', 'Nguyễn Mạnh Chiến', '16:10', '20:10', '3.5', 'Bảo trì Line 1 (bản sao)'],
    ['15/09/2026', 'NV002', 'Trần Văn Nam', '16:10', '18:10', '2', 'Hỗ trợ PE'],
    ['15/09/2026', 'NV002', 'Trần Văn Nam', '16:10', '18:10', '2', 'Trùng lần 2'],
    ['15/09/2026', 'NV001', 'Nguyễn Mạnh Chiến', '07:30', '11:30', '4', 'Khung giờ khác vẫn hợp lệ'],
  ]);

  const parsed = parseOvertimeExcelArrayBuffer(buf, SAMPLE_EMPLOYEES);
  assert.equal(parsed.validCount, 3);
  assert.equal(parsed.duplicateCount, 2);
  assert.equal(parsed.errorCount, 0);

  // Row 3 duplicates Row 2; Row 5 duplicates Row 4
  assert.equal(parsed.rows[1].isDuplicate, true);
  assert.equal(parsed.rows[1].duplicateOfRow, 2);
  assert.equal(parsed.rows[3].isDuplicate, true);
  assert.equal(parsed.rows[3].duplicateOfRow, 4);

  // Grouped form should contain only the 3 unique rows (3.5 + 2 + 4 = 9.5h), NOT doubled
  assert.equal(parsed.groupedForms.length, 1);
  assert.equal(parsed.groupedForms[0].formCode, 'TC-20260915');
  assert.equal(parsed.groupedForms[0].totalParticipants, 3);
  assert.equal(parsed.groupedForms[0].totalHours, 9.5);
});

test('parseLeaveExcelArrayBuffer filters intra-file duplicates and partitionLeaveRecordsForUpsert updates existing records instead of inserting duplicates', () => {
  const buf = makeWorkbookBuffer([
    ['Mã NV', 'Họ và tên', 'Loại đơn', 'Từ ngày', 'Đến ngày', 'Số lượng', 'Lý do'],
    ['NV001', 'Nguyễn Mạnh Chiến', 'Nghỉ phép năm', '15/09/2026', '16/09/2026', '2', 'Việc gia đình (cập nhật)'],
    ['NV001', 'Nguyễn Mạnh Chiến', 'Nghỉ phép năm', '15/09/2026', '16/09/2026', '2', 'Bản sao trùng lặp'],
    ['NV002', 'Trần Văn Nam', 'Đi muộn', '18/09/2026', '18/09/2026', '1.5', 'Tắc đường'],
  ]);

  const parsed = parseLeaveExcelArrayBuffer(buf, SAMPLE_EMPLOYEES);
  assert.equal(parsed.validCount, 2);
  assert.equal(parsed.duplicateCount, 1);
  assert.equal(parsed.errorCount, 0);
  assert.equal(parsed.rows[1].isDuplicate, true);
  assert.equal(parsed.rows[1].duplicateOfRow, 2);

  const existingRecords: LeaveRecord[] = [
    {
      id: 'uuid-leave-001',
      employeeId: 'emp-1',
      type: 'annual_leave',
      symbolCode: 'PN',
      startDate: '2026-09-15',
      endDate: '2026-09-16',
      amount: 1.5,
      reason: 'Lý do cũ',
      attachmentUrl: 'https://example.com/proof.jpg',
      attachmentTitle: 'Don_phep.jpg',
      paperStatus: 'Đã có',
      approvalStatus: 'Đã duyệt',
      createdAt: '2026-09-14T00:00:00.000Z',
      approvedBy: 'Admin',
    },
  ];

  assert.equal(
    buildLeaveRecordDedupKey(parsed.validRecords[0]),
    buildLeaveRecordDedupKey(existingRecords[0])
  );

  const partition = partitionLeaveRecordsForUpsert(
    parsed.validRecords,
    existingRecords
  );
  assert.equal(partition.toUpdate.length, 1);
  assert.equal(partition.toInsert.length, 1);

  // Matched existing row should be updated in-place and preserve existing attachment & paperStatus
  assert.equal(partition.toUpdate[0].existingId, 'uuid-leave-001');
  assert.equal(partition.toUpdate[0].record.amount, 2);
  assert.equal(partition.toUpdate[0].record.reason, 'Việc gia đình (cập nhật)');
  assert.equal(
    partition.toUpdate[0].record.attachmentUrl,
    'https://example.com/proof.jpg'
  );
  assert.equal(partition.toUpdate[0].record.paperStatus, 'Đã có');

  // Unmatched row should be inserted
  assert.equal(partition.toInsert[0].employeeId, 'emp-2');
  assert.equal(partition.toInsert[0].type, 'late_early');
});

test('parseOvertimeExcelArrayBuffer handles large files (>850 rows / 36 dates) with intra-file dedup and 5-form batch chunking', () => {
  // Generate 25 synthetic active employees
  const largeEmployees: Employee[] = Array.from({ length: 25 }, (_, i) => ({
    ...SAMPLE_EMPLOYEES[i % SAMPLE_EMPLOYEES.length],
    id: `large-emp-${i + 1}`,
    employeeCode: `NV${String(i + 1).padStart(3, '0')}`,
    fullName: `Nhân viên ${i + 1}`,
  }));

  const rows: unknown[][] = [
    ['Ngày tăng ca', 'Mã NV', 'Họ và tên', 'Giờ bắt đầu', 'Giờ kết thúc', 'Số giờ tăng ca', 'Lý do tăng ca'],
  ];

  // 36 distinct dates × 24 employees = 864 unique rows
  const startUtc = Date.UTC(2026, 8, 1); // 01/09/2026
  for (let d = 0; d < 36; d += 1) {
    const dt = new Date(startUtc + d * 86_400_000);
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = dt.getUTCFullYear();
    const dateStr = `${dd}/${mm}/${yyyy}`;

    for (let e = 0; e < 24; e += 1) {
      const emp = largeEmployees[e];
      rows.push([dateStr, emp.employeeCode, emp.fullName, '16:10', '18:10', '2', `Hỗ trợ sản xuất ngày ${d + 1}`]);
    }
  }

  // Inject 40 intentional exact duplicates across dates (total 904 data rows)
  for (let dup = 0; dup < 40; dup += 1) {
    const dt = new Date(startUtc + (dup % 36) * 86_400_000);
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = dt.getUTCFullYear();
    const emp = largeEmployees[dup % 24];
    rows.push([`${dd}/${mm}/${yyyy}`, emp.employeeCode, emp.fullName, '16:10', '18:10', '2', 'Bản sao trùng']);
  }

  const buf = makeWorkbookBuffer(rows);
  const parsed = parseOvertimeExcelArrayBuffer(buf, largeEmployees);

  assert.equal(parsed.headerError, undefined);
  assert.equal(parsed.rows.length, 904);
  assert.equal(parsed.validCount, 864);
  assert.equal(parsed.duplicateCount, 40);
  assert.equal(parsed.errorCount, 0);
  assert.equal(parsed.groupedForms.length, 36);

  // Every grouped form has exactly 24 unique participants and 48h (no double counting)
  for (const gf of parsed.groupedForms) {
    assert.equal(gf.totalParticipants, 24);
    assert.equal(gf.totalHours, 48);
  }

  // Chunk into batches of max 5 forms/batch -> 8 batches (7 × 5 + 1 × 1)
  assert.equal(OVERTIME_EXCEL_BATCH_SIZE, 5);
  const batches = chunkArray(parsed.groupedForms, OVERTIME_EXCEL_BATCH_SIZE);
  assert.equal(batches.length, 8);
  assert.deepEqual(
    batches.map((b) => b.length),
    [5, 5, 5, 5, 5, 5, 5, 1]
  );
});

test('isRetryableBatchError and executeBatchWithRetry retry transient errors up to 2x and abort immediately on RLS errors', async () => {
  assert.equal(isRetryableBatchError(new Error('Failed to fetch')), true);
  assert.equal(isRetryableBatchError(new Error('Gateway timeout 504')), true);
  assert.equal(isRetryableBatchError({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isRetryableBatchError({ isRlsError: true, message: 'RLS blocked' }), false);
  assert.equal(isRetryableBatchError({ code: 'FORM_LOCKED', message: 'Locked' }), false);

  // Case 1: Succeeds on attempt 3 after 2 transient errors
  let attempts = 0;
  const retryLog: Array<[number, number]> = [];
  const value = await executeBatchWithRetry(
    async () => {
      attempts += 1;
      if (attempts <= 2) {
        throw new Error('NetworkError: connection reset');
      }
      return 'ok-after-2-retries';
    },
    {
      maxRetries: 2,
      baseDelayMs: 1,
      onRetry: (retryAttempt, maxRetries) => {
        retryLog.push([retryAttempt, maxRetries]);
      },
    }
  );
  assert.equal(value, 'ok-after-2-retries');
  assert.equal(attempts, 3);
  assert.deepEqual(retryLog, [
    [1, 2],
    [2, 2],
  ]);

  // Case 2: Exhausts retries after 3 total attempts (initial + 2 retries)
  let failAttempts = 0;
  await assert.rejects(
    () =>
      executeBatchWithRetry(
        async () => {
          failAttempts += 1;
          throw new Error('Temporary 503');
        },
        { maxRetries: 2, baseDelayMs: 1 }
      ),
    /Temporary 503/
  );
  assert.equal(failAttempts, 3);

  // Case 3: Deterministic RLS error does NOT retry
  let rlsAttempts = 0;
  await assert.rejects(
    () =>
      executeBatchWithRetry(
        async () => {
          rlsAttempts += 1;
          throw Object.assign(new Error('new row violates row-level security policy'), {
            code: '42501',
            isRlsError: true,
          });
        },
        { maxRetries: 2, baseDelayMs: 1 }
      ),
    /row-level security/
  );
  assert.equal(rlsAttempts, 1);
});

