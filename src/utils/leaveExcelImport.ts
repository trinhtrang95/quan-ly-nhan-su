import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Employee, LeaveRecord, LeaveRecordType } from '../types/hr';

export const LEAVE_EXCEL_HEADERS = [
  'Mã NV',
  'Họ và tên',
  'Loại đơn',
  'Từ ngày',
  'Đến ngày',
  'Số lượng',
  'Lý do',
] as const;

export const VALID_LEAVE_TYPE_LABELS = [
  'Nghỉ phép năm',
  'Nghỉ không lương',
  'Nghỉ chế độ',
  'Đi muộn',
] as const;

export interface ParsedLeaveExcelRow {
  rowNumber: number; // 1-indexed Excel row number
  employeeCode: string;
  excelFullName: string;
  matchedEmployee?: Employee;
  leaveTypeLabel: string;
  leaveType?: LeaveRecordType;
  symbolCode?: string;
  startDateIso?: string;
  endDateIso?: string;
  rawStartDate: string;
  rawEndDate: string;
  amount?: number;
  rawAmount: string;
  reason: string;
  errors: string[];
  isDuplicate?: boolean;
  duplicateOfRow?: number;
  record?: Omit<LeaveRecord, 'id'>;
}

export interface LeaveExcelParseResult {
  rows: ParsedLeaveExcelRow[];
  validRecords: Omit<LeaveRecord, 'id'>[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  headerError?: string;
}

/**
 * Canonical deduplication key for `leave_logs`:
 * matches `(employee_id, type, start_date, end_date)`.
 */
export function buildLeaveRecordDedupKey(rec: {
  employeeId: string;
  type: LeaveRecordType;
  startDate: string;
  endDate?: string;
}): string {
  const empId = (rec.employeeId || '').trim();
  const type = (rec.type || '').trim();
  const start = (rec.startDate || '').trim();
  const end = (rec.endDate || rec.startDate || '').trim();
  return `${empId}|${type}|${start}|${end}`;
}

export interface LeaveUpsertPartitionResult {
  toInsert: Omit<LeaveRecord, 'id'>[];
  toUpdate: {
    existingId: string;
    existingRecord: LeaveRecord;
    record: Omit<LeaveRecord, 'id'>;
  }[];
  dedupedInputCount: number;
}

/**
 * Pure helper: deduplicates incoming leave records by `(employeeId, type, startDate, endDate)`
 * and partitions them against existing records into `toUpdate` (overwrite existing row)
 * vs `toInsert` (brand-new row). Preserves existing proof attachments / paperStatus when
 * the incoming Excel row has no attachment.
 */
export function partitionLeaveRecordsForUpsert(
  incomingRecords: Omit<LeaveRecord, 'id'>[],
  existingRecords: LeaveRecord[]
): LeaveUpsertPartitionResult {
  const existingByKey = new Map<string, LeaveRecord>();
  for (const ex of existingRecords) {
    const key = buildLeaveRecordDedupKey(ex);
    if (!existingByKey.has(key)) {
      existingByKey.set(key, ex);
    }
  }

  // Collapse duplicate keys inside the incoming batch itself (last entry wins)
  const uniqueIncomingMap = new Map<string, Omit<LeaveRecord, 'id'>>();
  for (const rec of incomingRecords) {
    const key = buildLeaveRecordDedupKey(rec);
    uniqueIncomingMap.set(key, rec);
  }

  const toInsert: Omit<LeaveRecord, 'id'>[] = [];
  const toUpdate: {
    existingId: string;
    existingRecord: LeaveRecord;
    record: Omit<LeaveRecord, 'id'>;
  }[] = [];

  for (const [key, rec] of uniqueIncomingMap.entries()) {
    const existing = existingByKey.get(key);
    if (existing && existing.id && !existing.id.startsWith('rec-')) {
      const mergedRecord: Omit<LeaveRecord, 'id'> = {
        ...rec,
        regimeSubtype: rec.regimeSubtype ?? existing.regimeSubtype,
        attachmentUrl: rec.attachmentUrl || existing.attachmentUrl,
        attachmentTitle: rec.attachmentTitle || existing.attachmentTitle,
        paperStatus:
          existing.paperStatus === 'Đã có' || existing.attachmentUrl
            ? 'Đã có'
            : rec.paperStatus || 'Chưa có',
      };
      toUpdate.push({
        existingId: existing.id,
        existingRecord: existing,
        record: mergedRecord,
      });
    } else {
      toInsert.push(rec);
    }
  }

  return {
    toInsert,
    toUpdate,
    dedupedInputCount: uniqueIncomingMap.size,
  };
}

function normalizeHeaderKey(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Parses Excel dates in DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, JS Date, or Excel serial number format.
 */
export function parseExcelDateToIso(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    // Use local components if near midnight, or UTC if exact UTC midnight from XLSX
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 80000) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  const text = String(raw).trim();
  if (!text) return null;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const dmy = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    return isValidCalendarDate(year, month, day)
      ? `${year}-${pad2(month)}-${pad2(day)}`
      : null;
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymd = text.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    return isValidCalendarDate(year, month, day)
      ? `${year}-${pad2(month)}-${pad2(day)}`
      : null;
  }

  return null;
}

export function formatIsoToDDMMYYYY(isoDate?: string | null): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function parseLeaveTypeLabel(raw: unknown): {
  type: LeaveRecordType;
  symbolCode?: string;
  displayLabel: string;
} | null {
  const key = normalizeHeaderKey(raw);
  if (!key) return null;

  if (
    key === 'nghi phep nam' ||
    key === 'phep nam' ||
    key === 'pn' ||
    key === 'annual leave' ||
    key === 'annual_leave'
  ) {
    return {
      type: 'annual_leave',
      symbolCode: 'PN',
      displayLabel: 'Nghỉ phép năm',
    };
  }

  if (
    key === 'nghi khong luong' ||
    key === 'khong luong' ||
    key === 'kl' ||
    key === 'unpaid leave' ||
    key === 'unpaid_leave'
  ) {
    return {
      type: 'unpaid_leave',
      symbolCode: 'KL',
      displayLabel: 'Nghỉ không lương',
    };
  }

  if (
    key === 'nghi che do' ||
    key === 'nghi che do bhxh' ||
    key === 'che do' ||
    key === 'bhxh' ||
    key === 'cd' ||
    key === 'regime leave' ||
    key === 'regime_leave'
  ) {
    return {
      type: 'regime_leave',
      symbolCode: 'CĐ',
      displayLabel: 'Nghỉ chế độ',
    };
  }

  if (
    key === 'di muon' ||
    key === 've som' ||
    key === 'di muon ve som' ||
    key === 'dm' ||
    key === 'late early' ||
    key === 'late_early'
  ) {
    return {
      type: 'late_early',
      displayLabel: 'Đi muộn',
    };
  }

  return null;
}

function parseNumericCell(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const cleaned = String(raw)
    .trim()
    .replace(/\s*(ngày|ngay|giờ|gio|h|d)\s*$/i, '')
    .replace(/,/g, '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function countInclusiveCalendarDays(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00Z`).getTime();
  const e = new Date(`${endIso}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 1;
  return Math.round((e - s) / 86400000) + 1;
}

function isRowBlank(cells: unknown[]): boolean {
  return cells.every((c) => String(c ?? '').trim() === '');
}

/**
 * Parses an uploaded Excel (.xlsx/.xls) ArrayBuffer of Leave / Late records
 * and validates every row against the active `employees` directory.
 */
export function parseLeaveExcelArrayBuffer(
  buffer: ArrayBuffer,
  employees: Employee[]
): LeaveExcelParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  } catch {
    return {
      rows: [],
      validRecords: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      headerError:
        'Không thể đọc tệp Excel. Vui lòng kiểm tra đúng định dạng .xlsx hoặc .xls.',
    };
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      rows: [],
      validRecords: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      headerError: 'Tệp Excel không có trang tính (sheet) nào.',
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  });

  if (matrix.length === 0) {
    return {
      rows: [],
      validRecords: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      headerError: 'Tệp Excel đang trống, chưa có dữ liệu.',
    };
  }

  // Locate header row within first 6 rows
  let headerRowIdx = -1;
  let colMap = {
    employeeCode: -1,
    fullName: -1,
    leaveType: -1,
    startDate: -1,
    endDate: -1,
    amount: -1,
    reason: -1,
  };

  for (let r = 0; r < Math.min(matrix.length, 6); r += 1) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const candidate = {
      employeeCode: -1,
      fullName: -1,
      leaveType: -1,
      startDate: -1,
      endDate: -1,
      amount: -1,
      reason: -1,
    };

    row.forEach((cell, idx) => {
      const k = normalizeHeaderKey(cell);
      if (!k) return;
      if (k === 'ma nv' || k === 'ma nhan vien' || k === 'manv' || k === 'employee code') {
        candidate.employeeCode = idx;
      } else if (k === 'ho va ten' || k === 'ho ten' || k === 'ten nhan vien') {
        candidate.fullName = idx;
      } else if (k === 'loai don' || k === 'loai nghi' || k === 'loai hinh') {
        candidate.leaveType = idx;
      } else if (k === 'tu ngay' || k === 'ngay bat dau' || k === 'ngay nghi') {
        candidate.startDate = idx;
      } else if (k === 'den ngay' || k === 'ngay ket thuc') {
        candidate.endDate = idx;
      } else if (k === 'so luong' || k === 'so ngay' || k === 'thoi luong') {
        candidate.amount = idx;
      } else if (k === 'ly do' || k === 'ghi chu') {
        candidate.reason = idx;
      }
    });

    if (
      candidate.employeeCode >= 0 &&
      candidate.leaveType >= 0 &&
      candidate.startDate >= 0
    ) {
      headerRowIdx = r;
      colMap = candidate;
      break;
    }
  }

  if (headerRowIdx < 0) {
    return {
      rows: [],
      validRecords: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      headerError:
        'Không tìm thấy dòng tiêu đề chuẩn (cần có ít nhất các cột: Mã NV, Loại đơn, Từ ngày). Vui lòng tải và dùng File Excel mẫu.',
    };
  }

  const empByCode = new Map<string, Employee>();
  for (const emp of employees) {
    const code = (emp.employeeCode || '').trim().toUpperCase();
    if (code) empByCode.set(code, emp);
  }

  const parsedRows: ParsedLeaveExcelRow[] = [];
  const validRecords: Omit<LeaveRecord, 'id'>[] = [];
  const seenRowByKey = new Map<string, number>();
  let duplicateCount = 0;
  let errorCount = 0;

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    if (isRowBlank(row)) continue;

    const excelRowNumber = r + 1;
    const rawCode = String(row[colMap.employeeCode] ?? '').trim();
    const rawName =
      colMap.fullName >= 0 ? String(row[colMap.fullName] ?? '').trim() : '';
    const rawType = String(row[colMap.leaveType] ?? '').trim();
    const rawStartCell = row[colMap.startDate];
    const rawEndCell = colMap.endDate >= 0 ? row[colMap.endDate] : '';
    const rawAmountCell = colMap.amount >= 0 ? row[colMap.amount] : '';
    const rawReason =
      colMap.reason >= 0 ? String(row[colMap.reason] ?? '').trim() : '';

    const errors: string[] = [];

    // 1. Validate employeeCode
    let matchedEmployee: Employee | undefined;
    if (!rawCode) {
      errors.push('Thiếu Mã NV');
    } else {
      matchedEmployee = empByCode.get(rawCode.toUpperCase());
      if (!matchedEmployee) {
        errors.push(`Sai Mã NV "${rawCode}" (không có trong danh sách nhân sự)`);
      }
    }

    // 2. Validate leave type
    const parsedType = parseLeaveTypeLabel(rawType);
    if (!parsedType) {
      errors.push(
        rawType
          ? `Loại đơn "${rawType}" không hợp lệ (chỉ nhận: Nghỉ phép năm, Nghỉ không lương, Nghỉ chế độ, Đi muộn)`
          : 'Thiếu Loại đơn'
      );
    }

    // 3. Validate dates
    const startIso = parseExcelDateToIso(rawStartCell);
    if (!startIso) {
      errors.push('Từ ngày không đúng định dạng DD/MM/YYYY');
    }

    const endCellStr = String(rawEndCell ?? '').trim();
    let endIso: string | null = null;
    if (!endCellStr && startIso) {
      endIso = startIso;
    } else {
      endIso = parseExcelDateToIso(rawEndCell);
      if (!endIso) {
        errors.push('Đến ngày không đúng định dạng DD/MM/YYYY');
      }
    }

    if (startIso && endIso && endIso < startIso) {
      errors.push('Đến ngày không được nhỏ hơn Từ ngày');
    }

    // 4. Validate amount
    let amountNum = parseNumericCell(rawAmountCell);
    if (amountNum === null) {
      if (parsedType?.type === 'late_early') {
        errors.push('Thiếu Số lượng (số giờ đi muộn)');
      } else if (startIso && endIso) {
        amountNum = countInclusiveCalendarDays(startIso, endIso);
      } else {
        errors.push('Thiếu Số lượng');
      }
    } else if (amountNum <= 0) {
      errors.push('Số lượng phải lớn hơn 0');
    } else {
      amountNum = Math.round(amountNum * 100) / 100;
    }

    let record: Omit<LeaveRecord, 'id'> | undefined;
    let isDuplicate = false;
    let duplicateOfRow: number | undefined;

    if (
      errors.length === 0 &&
      matchedEmployee &&
      parsedType &&
      startIso &&
      endIso &&
      amountNum !== null
    ) {
      const builtRecord: Omit<LeaveRecord, 'id'> = {
        employeeId: matchedEmployee.id,
        type: parsedType.type,
        symbolCode: parsedType.symbolCode,
        startDate: startIso,
        endDate: endIso,
        amount: amountNum,
        reason: rawReason,
        paperStatus: 'Chưa có',
        approvalStatus: 'Đã duyệt',
        createdAt: new Date().toISOString(),
        approvedBy: 'Nhập từ Excel',
      };
      const dedupKey = buildLeaveRecordDedupKey(builtRecord);
      const firstRowNum = seenRowByKey.get(dedupKey);
      if (firstRowNum !== undefined) {
        isDuplicate = true;
        duplicateOfRow = firstRowNum;
        duplicateCount += 1;
      } else {
        seenRowByKey.set(dedupKey, excelRowNumber);
        record = builtRecord;
        validRecords.push(builtRecord);
      }
    } else if (errors.length > 0) {
      errorCount += 1;
    }

    parsedRows.push({
      rowNumber: excelRowNumber,
      employeeCode: rawCode,
      excelFullName: rawName,
      matchedEmployee,
      leaveTypeLabel: parsedType?.displayLabel || rawType,
      leaveType: parsedType?.type,
      symbolCode: parsedType?.symbolCode,
      startDateIso: startIso ?? undefined,
      endDateIso: endIso ?? undefined,
      rawStartDate: startIso ? formatIsoToDDMMYYYY(startIso) : String(rawStartCell ?? ''),
      rawEndDate: endIso ? formatIsoToDDMMYYYY(endIso) : String(rawEndCell ?? ''),
      amount: amountNum ?? undefined,
      rawAmount: String(rawAmountCell ?? '').trim(),
      reason: rawReason,
      errors,
      isDuplicate: isDuplicate || undefined,
      duplicateOfRow,
      record,
    });
  }

  return {
    rows: parsedRows,
    validRecords,
    validCount: validRecords.length,
    errorCount,
    duplicateCount,
  };
}

/**
 * Generates a styled .xlsx sample template for Leave / Late bulk import.
 */
export async function buildLeaveImportTemplateBuffer(
  employees: Employee[] = []
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Don_Nghi_Di_Muon', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  LEAVE_EXCEL_HEADERS.forEach((header, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF14539E' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const activeEmps = employees.filter(
    (e) => String(e.status || '').toLowerCase() !== 'resigned' && e.employeeCode
  );
  const sampleEmp1 = activeEmps[0] || { employeeCode: 'NV001', fullName: 'Nguyễn Văn A' };
  const sampleEmp2 = activeEmps[1] || sampleEmp1;
  const sampleEmp3 = activeEmps[2] || sampleEmp1;

  const sampleRows = [
    [sampleEmp1.employeeCode, sampleEmp1.fullName, 'Nghỉ phép năm', '15/09/2026', '15/09/2026', 1, 'Giải quyết việc gia đình'],
    [sampleEmp2.employeeCode, sampleEmp2.fullName, 'Nghỉ không lương', '22/09/2026', '22/09/2026', 0.5, 'Nghỉ buổi chiều việc riêng'],
    [sampleEmp3.employeeCode, sampleEmp3.fullName, 'Nghỉ chế độ', '10/10/2026', '12/10/2026', 3, 'Nghỉ ốm có giấy BHXH'],
    [sampleEmp1.employeeCode, sampleEmp1.fullName, 'Đi muộn', '05/11/2026', '05/11/2026', 1.5, 'Đi muộn do kẹt xe'],
  ];

  sampleRows.forEach((vals, rIdx) => {
    const row = sheet.getRow(rIdx + 2);
    row.height = 20;
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        horizontal: cIdx === 1 || cIdx === 6 ? 'left' : 'center',
        vertical: 'middle',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Add Excel dropdown validation for Loại đơn column (rows 2..500)
  for (let r = 2; r <= 500; r += 1) {
    sheet.getCell(`C${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Nghỉ phép năm,Nghỉ không lương,Nghỉ chế độ,Đi muộn"'],
    };
  }

  const widths = [14, 26, 20, 15, 15, 12, 34];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  // Instruction sheet
  const guide = workbook.addWorksheet('Huong_Dan');
  guide.getColumn(1).width = 24;
  guide.getColumn(2).width = 72;
  const guideRows = [
    ['HƯỚNG DẪN NHẬP ĐƠN NGHỈ / ĐI MUỘN TỪ EXCEL', ''],
    ['Mã NV', 'Bắt buộc nhập đúng Mã NV đang có trong Danh sách nhân sự.'],
    ['Họ và tên', 'Cột tham khảo để dễ kiểm tra; hệ thống đối chiếu chính xác theo Mã NV.'],
    ['Loại đơn', 'Chọn 1 trong 4 giá trị: Nghỉ phép năm | Nghỉ không lương | Nghỉ chế độ | Đi muộn.'],
    ['Từ ngày / Đến ngày', 'Định dạng DD/MM/YYYY (VD: 15/09/2026). Nếu nghỉ 1 ngày thì Đến ngày giống Từ ngày.'],
    ['Số lượng', 'Nhập số ngày (VD: 0.5, 1, 2) đối với đơn nghỉ; hoặc số giờ (VD: 1, 1.5, 2) đối với Đi muộn.'],
    ['Lý do', 'Ghi chú lý do nghỉ / đi muộn (không bắt buộc).'],
  ];
  guideRows.forEach((gr, i) => {
    const row = guide.getRow(i + 1);
    row.getCell(1).value = gr[0];
    row.getCell(2).value = gr[1];
    row.getCell(1).font = {
      name: 'Arial',
      size: i === 0 ? 12 : 10,
      bold: true,
      color: { argb: i === 0 ? 'FF14539E' : 'FF0F172A' },
    };
    row.getCell(2).font = { name: 'Arial', size: 10, color: { argb: 'FF334155' } };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return buffer as ArrayBuffer;
}

export function triggerBrowserFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadLeaveImportTemplate(
  employees: Employee[] = []
): Promise<void> {
  const buffer = await buildLeaveImportTemplateBuffer(employees);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBrowserFileDownload(blob, 'Mau_Nhap_Don_Nghi_Di_Muon.xlsx');
}
