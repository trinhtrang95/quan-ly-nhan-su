import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Employee } from '../types/hr';
import {
  chunkArray,
  DEFAULT_OVERTIME_DEPARTMENT,
  executeBatchWithRetry,
  isRetryableBatchError,
  OVERTIME_EXCEL_BATCH_MAX_RETRIES,
  OVERTIME_EXCEL_BATCH_SIZE,
  OvertimeBlockInput,
  OvertimeExcelBatchProgress,
  OvertimeParticipantInput,
  sortOvertimeBlocksByStandardOrder,
} from './overtimeFormsService';
export {
  chunkArray,
  executeBatchWithRetry,
  isRetryableBatchError,
  OVERTIME_EXCEL_BATCH_MAX_RETRIES,
  OVERTIME_EXCEL_BATCH_SIZE,
};
export type { OvertimeExcelBatchProgress };
import {
  calculateActualOvertimeHours,
  CompanyHoliday,
  DEFAULT_OVERTIME_SETTINGS,
  evaluateOvertimeDaySchedule,
  getWeekdayKeyFromIsoDate,
  OvertimeSettings,
  WorkShift,
} from './workScheduleLogic';
import {
  formatIsoToDDMMYYYY,
  parseExcelDateToIso,
  triggerBrowserFileDownload,
} from './leaveExcelImport';

export const OVERTIME_EXCEL_HEADERS = [
  'Ngày tăng ca',
  'Mã NV',
  'Họ và tên',
  'Giờ bắt đầu',
  'Giờ kết thúc',
  'Số giờ tăng ca',
  'Lý do tăng ca',
] as const;

export interface ParsedOvertimeExcelRow {
  rowNumber: number; // 1-indexed Excel row number
  rawDate: string;
  overtimeDateIso?: string;
  employeeCode: string;
  excelFullName: string;
  matchedEmployee?: Employee;
  startTime?: string;
  endTime?: string;
  rawStartTime: string;
  rawEndTime: string;
  totalHours?: number;
  rawTotalHours: string;
  reasonVi: string;
  errors: string[];
  isDuplicate?: boolean;
  duplicateOfRow?: number;
}

export interface GroupedOvertimeImportForm {
  overtimeDate: string; // YYYY-MM-DD
  formCode: string; // TC-YYYYMMDD
  department: string; // Bộ phận Kỹ thuật
  rows: ParsedOvertimeExcelRow[];
  blocks: OvertimeBlockInput[];
  totalParticipants: number;
  totalHours: number;
}

export interface OvertimeExcelParseResult {
  rows: ParsedOvertimeExcelRow[];
  groupedForms: GroupedOvertimeImportForm[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  headerError?: string;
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

function minutesToHHMM(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/**
 * Parses Excel time values: "16:10", "8:00", "16h30", JS Date, or Excel fractional day (0..1).
 */
export function parseExcelTimeToHHMM(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${pad2(raw.getHours())}:${pad2(raw.getMinutes())}`;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const frac = raw >= 1 ? raw % 1 : raw;
    if (frac >= 0 && frac < 1) {
      const totalMinutes = Math.round(frac * 24 * 60);
      return minutesToHHMM(totalMinutes);
    }
    return null;
  }

  const text = String(raw).trim();
  if (!text) return null;

  const match = text.match(/^(\d{1,2})\s*[:hH.]\s*(\d{1,2})(?::\d{1,2})?$/);
  if (!match) return null;

  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return `${pad2(h)}:${pad2(m)}`;
}

function parseNumericHours(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  const cleaned = String(raw)
    .trim()
    .replace(/\s*(giờ|gio|h)\s*$/i, '')
    .replace(/,/g, '.');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Synthesizes a valid HH:mm start/end time range when Excel supplies only `Số giờ tăng ca`
 * so `calculateActualOvertimeHours` recovers the exact net hours after reloading from Supabase.
 */
export function synthesizeOvertimeRangeFromHours(
  isoDate: string,
  targetHours: number,
  isWeekendOrHoliday: boolean,
  overtimeSettings: OvertimeSettings = DEFAULT_OVERTIME_SETTINGS
): { startTime: string; endTime: string } {
  const safeHours = Math.max(0.5, Math.min(16, Math.round(targetHours * 100) / 100));
  const startMinutes = isWeekendOrHoliday ? 7 * 60 + 30 : 16 * 60 + 10; // 07:30 or 16:10
  const startTime = minutesToHHMM(startMinutes);

  // Search for endMinutes whose netHours matches safeHours (accounting for meal breaks)
  const rawMinutes = Math.round(safeHours * 60);
  const candidates = [rawMinutes, rawMinutes + 30, rawMinutes + 40, rawMinutes + 60, rawMinutes + 90];
  for (const delta of candidates) {
    const endTime = minutesToHHMM(startMinutes + delta);
    const computed = calculateActualOvertimeHours(
      isoDate,
      startTime,
      endTime,
      isWeekendOrHoliday,
      overtimeSettings
    ).netHours;
    if (Math.abs(computed - safeHours) <= 0.05) {
      return { startTime, endTime };
    }
  }

  return {
    startTime,
    endTime: minutesToHHMM(startMinutes + rawMinutes),
  };
}

function isRowBlank(cells: unknown[]): boolean {
  return cells.every((c) => String(c ?? '').trim() === '');
}

/**
 * Parses an uploaded Overtime Excel (.xlsx/.xls) ArrayBuffer, validates every row
 * against `employees`, and groups valid rows by `Ngày tăng ca` into `TC-YYYYMMDD` forms.
 */
export function parseOvertimeExcelArrayBuffer(
  buffer: ArrayBuffer,
  employees: Employee[],
  options?: {
    holidays?: CompanyHoliday[];
    workShifts?: WorkShift[];
    overtimeSettings?: OvertimeSettings;
  }
): OvertimeExcelParseResult {
  const holidays = options?.holidays ?? [];
  const workShifts = options?.workShifts ?? [];
  const overtimeSettings = options?.overtimeSettings ?? DEFAULT_OVERTIME_SETTINGS;

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  } catch {
    return {
      rows: [],
      groupedForms: [],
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
      groupedForms: [],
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
      groupedForms: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      headerError: 'Tệp Excel đang trống, chưa có dữ liệu.',
    };
  }

  let headerRowIdx = -1;
  let colMap = {
    overtimeDate: -1,
    employeeCode: -1,
    fullName: -1,
    startTime: -1,
    endTime: -1,
    totalHours: -1,
    reason: -1,
  };

  for (let r = 0; r < Math.min(matrix.length, 6); r += 1) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    const candidate = {
      overtimeDate: -1,
      employeeCode: -1,
      fullName: -1,
      startTime: -1,
      endTime: -1,
      totalHours: -1,
      reason: -1,
    };

    row.forEach((cell, idx) => {
      const k = normalizeHeaderKey(cell);
      if (!k) return;
      if (k === 'ngay tang ca' || k === 'ngay' || k === 'overtime date') {
        candidate.overtimeDate = idx;
      } else if (k === 'ma nv' || k === 'ma nhan vien' || k === 'manv' || k === 'employee code') {
        candidate.employeeCode = idx;
      } else if (k === 'ho va ten' || k === 'ho ten' || k === 'ten nhan vien') {
        candidate.fullName = idx;
      } else if (k === 'gio bat dau' || k === 'bat dau' || k === 'start time') {
        candidate.startTime = idx;
      } else if (k === 'gio ket thuc' || k === 'ket thuc' || k === 'end time') {
        candidate.endTime = idx;
      } else if (k === 'so gio tang ca' || k === 'so gio' || k === 'tong gio') {
        candidate.totalHours = idx;
      } else if (k === 'ly do tang ca' || k === 'ly do' || k === 'noi dung') {
        candidate.reason = idx;
      }
    });

    if (candidate.overtimeDate >= 0 && candidate.employeeCode >= 0) {
      headerRowIdx = r;
      colMap = candidate;
      break;
    }
  }

  if (headerRowIdx < 0) {
    return {
      rows: [],
      groupedForms: [],
      validCount: 0,
      errorCount: 0,
      duplicateCount: 0,
      headerError:
        'Không tìm thấy dòng tiêu đề chuẩn (cần có ít nhất các cột: Ngày tăng ca, Mã NV). Vui lòng tải và dùng File Excel mẫu.',
    };
  }

  const empByCode = new Map<string, Employee>();
  const employeeMap = new Map<string, Employee>();
  for (const emp of employees) {
    employeeMap.set(emp.id, emp);
    const code = (emp.employeeCode || '').trim().toUpperCase();
    if (code) empByCode.set(code, emp);
  }

  const parsedRows: ParsedOvertimeExcelRow[] = [];
  const validRows: ParsedOvertimeExcelRow[] = [];
  const seenRowByKey = new Map<string, number>();
  let duplicateCount = 0;
  let errorCount = 0;

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const row = Array.isArray(matrix[r]) ? matrix[r] : [];
    if (isRowBlank(row)) continue;

    const excelRowNumber = r + 1;
    const rawDateCell = row[colMap.overtimeDate];
    const rawCode = String(row[colMap.employeeCode] ?? '').trim();
    const rawName =
      colMap.fullName >= 0 ? String(row[colMap.fullName] ?? '').trim() : '';
    const rawStartCell = colMap.startTime >= 0 ? row[colMap.startTime] : '';
    const rawEndCell = colMap.endTime >= 0 ? row[colMap.endTime] : '';
    const rawHoursCell = colMap.totalHours >= 0 ? row[colMap.totalHours] : '';
    const rawReason =
      colMap.reason >= 0 ? String(row[colMap.reason] ?? '').trim() : '';

    const errors: string[] = [];

    // 1. Date
    const overtimeDateIso = parseExcelDateToIso(rawDateCell);
    if (!overtimeDateIso) {
      errors.push('Ngày tăng ca không đúng định dạng DD/MM/YYYY');
    }

    // 2. Employee code
    let matchedEmployee: Employee | undefined;
    if (!rawCode) {
      errors.push('Thiếu Mã NV');
    } else {
      matchedEmployee = empByCode.get(rawCode.toUpperCase());
      if (!matchedEmployee) {
        errors.push(`Sai Mã NV "${rawCode}" (không có trong danh sách nhân sự)`);
      }
    }

    // Determine weekend/holiday for accurate net hours computation
    let isWeekendOrHoliday = false;
    if (overtimeDateIso) {
      const empDept = (matchedEmployee?.department || '').trim();
      const evalRes = evaluateOvertimeDaySchedule({
        isoDate: overtimeDateIso,
        holidays,
        shifts: workShifts,
        departmentName: empDept || 'ALL',
        employeeDepartments: empDept ? [empDept] : [],
      });
      isWeekendOrHoliday =
        evalRes.dayKind === 'weekly_off' ||
        evalRes.dayKind === 'holiday' ||
        evalRes.dayKind === 'compensatory_off' ||
        getWeekdayKeyFromIsoDate(overtimeDateIso) === 'sun';
    }

    // 3. Time range and hours
    const hasStartRaw = String(rawStartCell ?? '').trim() !== '';
    const hasEndRaw = String(rawEndCell ?? '').trim() !== '';
    let startTime = parseExcelTimeToHHMM(rawStartCell);
    let endTime = parseExcelTimeToHHMM(rawEndCell);
    let totalHours = parseNumericHours(rawHoursCell);

    if (hasStartRaw && !startTime) {
      errors.push('Giờ bắt đầu không đúng định dạng HH:mm');
    }
    if (hasEndRaw && !endTime) {
      errors.push('Giờ kết thúc không đúng định dạng HH:mm');
    }

    if (startTime && endTime) {
      if (startTime === endTime) {
        errors.push('Giờ bắt đầu và Giờ kết thúc không được trùng nhau');
      } else if (totalHours === null && overtimeDateIso) {
        totalHours = calculateActualOvertimeHours(
          overtimeDateIso,
          startTime,
          endTime,
          isWeekendOrHoliday,
          overtimeSettings
        ).netHours;
      }
    } else if (!hasStartRaw && !hasEndRaw && totalHours !== null && totalHours > 0 && overtimeDateIso) {
      const synth = synthesizeOvertimeRangeFromHours(
        overtimeDateIso,
        totalHours,
        isWeekendOrHoliday,
        overtimeSettings
      );
      startTime = synth.startTime;
      endTime = synth.endTime;
    } else if (!startTime || !endTime) {
      errors.push('Cần nhập Giờ bắt đầu & Giờ kết thúc (HH:mm) hoặc Số giờ tăng ca');
    }

    if (totalHours === null || totalHours <= 0) {
      errors.push('Số giờ tăng ca phải lớn hơn 0');
    } else {
      totalHours = Math.round(totalHours * 100) / 100;
    }

    // 4. Intra-file deduplication: same Ngày tăng ca + Mã NV + Khung giờ
    let isDuplicate = false;
    let duplicateOfRow: number | undefined;
    if (
      errors.length === 0 &&
      overtimeDateIso &&
      matchedEmployee &&
      startTime &&
      endTime
    ) {
      const dedupKey = `${overtimeDateIso}|${matchedEmployee.id}|${startTime}|${endTime}`;
      const firstRowNum = seenRowByKey.get(dedupKey);
      if (firstRowNum !== undefined) {
        isDuplicate = true;
        duplicateOfRow = firstRowNum;
        duplicateCount += 1;
      } else {
        seenRowByKey.set(dedupKey, excelRowNumber);
      }
    } else if (errors.length > 0) {
      errorCount += 1;
    }

    const parsedRow: ParsedOvertimeExcelRow = {
      rowNumber: excelRowNumber,
      rawDate: overtimeDateIso
        ? formatIsoToDDMMYYYY(overtimeDateIso)
        : String(rawDateCell ?? ''),
      overtimeDateIso: overtimeDateIso ?? undefined,
      employeeCode: rawCode,
      excelFullName: rawName,
      matchedEmployee,
      startTime: startTime ?? undefined,
      endTime: endTime ?? undefined,
      rawStartTime: startTime || String(rawStartCell ?? ''),
      rawEndTime: endTime || String(rawEndCell ?? ''),
      totalHours: totalHours ?? undefined,
      rawTotalHours: String(rawHoursCell ?? '').trim(),
      reasonVi: rawReason || 'Tăng ca hỗ trợ sản xuất',
      errors,
      isDuplicate: isDuplicate || undefined,
      duplicateOfRow,
    };

    parsedRows.push(parsedRow);
    if (errors.length === 0 && !isDuplicate) {
      validRows.push(parsedRow);
    }
  }

  // Group valid rows by overtimeDate (YYYY-MM-DD) -> TC-YYYYMMDD
  const rowsByDate = new Map<string, ParsedOvertimeExcelRow[]>();
  for (const vr of validRows) {
    const dt = vr.overtimeDateIso!;
    const list = rowsByDate.get(dt) ?? [];
    list.push(vr);
    rowsByDate.set(dt, list);
  }

  const groupedForms: GroupedOvertimeImportForm[] = Array.from(rowsByDate.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([isoDate, dateRows]) => {
      const compactDate = isoDate.replace(/-/g, '');
      const formCode = `TC-${compactDate}`;

      // Group rows within the date into blocks by (department + startTime + endTime + reasonVi)
      const blockBuckets = new Map<
        string,
        {
          startTime: string;
          endTime: string;
          reasonVi: string;
          participants: OvertimeParticipantInput[];
          seenEmpKeys: Set<string>;
        }
      >();

      for (const r of dateRows) {
        const emp = r.matchedEmployee!;
        const deptKey = (emp.department || '').trim().toLowerCase();
        const st = r.startTime || '16:10';
        const et = r.endTime || '18:10';
        const reason = r.reasonVi.trim();
        const bucketKey = `${deptKey}|${st}|${et}|${reason.toLowerCase()}`;

        let bucket = blockBuckets.get(bucketKey);
        if (!bucket) {
          bucket = {
            startTime: st,
            endTime: et,
            reasonVi: reason,
            participants: [],
            seenEmpKeys: new Set<string>(),
          };
          blockBuckets.set(bucketKey, bucket);
        }

        const empTimeKey = `${emp.id}|${st}|${et}`;
        if (!bucket.seenEmpKeys.has(empTimeKey)) {
          bucket.seenEmpKeys.add(empTimeKey);
          bucket.participants.push({
            employeeId: emp.id,
            startTime: st,
            endTime: et,
            totalHours: r.totalHours ?? 0,
          });
        }
      }

      const rawBlocks: OvertimeBlockInput[] = Array.from(blockBuckets.values()).map(
        (b, idx) => ({
          id: `ot-excel-${compactDate}-${idx + 1}`,
          overtimeDate: isoDate,
          reasonVi: b.reasonVi,
          reasonKr: '',
          startTime: b.startTime,
          endTime: b.endTime,
          selectedEmployeeIds: b.participants.map((p) => p.employeeId),
          participants: b.participants,
        })
      );

      const sortedBlocks = sortOvertimeBlocksByStandardOrder(
        rawBlocks,
        isoDate,
        employeeMap
      );

      const totalHours = Number(
        dateRows.reduce((sum, r) => sum + (r.totalHours ?? 0), 0).toFixed(2)
      );

      return {
        overtimeDate: isoDate,
        formCode,
        department: DEFAULT_OVERTIME_DEPARTMENT,
        rows: dateRows,
        blocks: sortedBlocks,
        totalParticipants: dateRows.length,
        totalHours,
      };
    });

  return {
    rows: parsedRows,
    groupedForms,
    validCount: validRows.length,
    errorCount,
    duplicateCount,
  };
}

/**
 * Generates a styled .xlsx sample template for Overtime bulk import.
 */
export async function buildOvertimeImportTemplateBuffer(
  employees: Employee[] = []
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Nhat_Ky_Tang_Ca', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  OVERTIME_EXCEL_HEADERS.forEach((header, idx) => {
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
  const emp1 = activeEmps[0] || { employeeCode: 'NV001', fullName: 'Nguyễn Văn A' };
  const emp2 = activeEmps[1] || emp1;
  const emp3 = activeEmps[2] || emp1;

  const sampleRows = [
    ['18/09/2026', emp1.employeeCode, emp1.fullName, '16:10', '20:10', 3.5, 'Bảo trì dây chuyền Line 1'],
    ['18/09/2026', emp2.employeeCode, emp2.fullName, '16:10', '20:10', 3.5, 'Bảo trì dây chuyền Line 1'],
    ['20/09/2026', emp3.employeeCode, emp3.fullName, '07:30', '16:10', 8, 'Trực sản xuất Chủ nhật'],
    ['15/10/2026', emp1.employeeCode, emp1.fullName, '16:10', '18:10', 2, 'Hỗ trợ cài đặt máy mới'],
  ];

  sampleRows.forEach((vals, rIdx) => {
    const row = sheet.getRow(rIdx + 2);
    row.height = 20;
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        horizontal: cIdx === 2 || cIdx === 6 ? 'left' : 'center',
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

  const widths = [16, 14, 26, 14, 14, 16, 36];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  const guide = workbook.addWorksheet('Huong_Dan');
  guide.getColumn(1).width = 24;
  guide.getColumn(2).width = 76;
  const guideRows = [
    ['HƯỚNG DẪN NHẬP NHẬT KÝ PHIẾU TĂNG CA TỪ EXCEL', ''],
    ['Ngày tăng ca', 'Định dạng DD/MM/YYYY (VD: 18/09/2026). Hệ thống tự gom các dòng cùng ngày thành 1 phiếu TC-YYYYMMDD.'],
    ['Mã NV', 'Bắt buộc nhập đúng Mã NV đang có trong Danh sách nhân sự.'],
    ['Họ và tên', 'Cột tham khảo để dễ kiểm tra; hệ thống đối chiếu chính xác theo Mã NV.'],
    ['Giờ bắt đầu / Kết thúc', 'Định dạng 24h HH:mm (VD: 16:10, 20:10).'],
    ['Số giờ tăng ca', 'Có thể nhập trực tiếp (VD: 2, 3.5, 8) hoặc để trống để hệ thống tự tính theo khung giờ.'],
    ['Lý do tăng ca', 'Nội dung công việc tăng ca. Toàn bộ phiếu nhập từ Excel sẽ tự động Chốt (Đã chốt) để tính ngay vào KPI Bộ phận.'],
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

export async function downloadOvertimeImportTemplate(
  employees: Employee[] = []
): Promise<void> {
  const buffer = await buildOvertimeImportTemplateBuffer(employees);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBrowserFileDownload(blob, 'Mau_Nhap_Phieu_Tang_Ca.xlsx');
}
