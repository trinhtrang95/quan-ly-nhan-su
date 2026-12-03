import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { Employee } from '../types/hr';
import {
  buildLeaveImportTemplateBuffer,
  parseExcelDateToIso,
  parseLeaveExcelArrayBuffer,
  parseLeaveTypeLabel,
} from './leaveExcelImport';
import {
  buildOvertimeImportTemplateBuffer,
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
