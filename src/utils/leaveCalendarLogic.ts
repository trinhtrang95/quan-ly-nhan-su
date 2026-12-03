import { Employee, LeaveRecord, LeaveRecordType, UserAccount } from '../types/hr';
import {
  isEmployeeActiveOnDate,
  LEAVE_TYPE_META,
  parseComparableDate,
} from './hrCalculations';

export const LEAVE_CALENDAR_WEEKDAYS = [
  { key: 'mon', label: 'T2', isSunday: false },
  { key: 'tue', label: 'T3', isSunday: false },
  { key: 'wed', label: 'T4', isSunday: false },
  { key: 'thu', label: 'T5', isSunday: false },
  { key: 'fri', label: 'T6', isSunday: false },
  { key: 'sat', label: 'T7', isSunday: false },
  { key: 'sun', label: 'CN', isSunday: true },
] as const;

export interface LeaveCalendarEntry {
  record: LeaveRecord;
  employee: Employee;
  shortName: string;
  typeLabel: string;
  checkInTime?: string;
}

export interface LeaveCalendarCell {
  dateStr: string; // YYYY-MM-DD
  day: number;
  month: number;
  year: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  isSunday: boolean;
  totalActive: number;
  presentCount: number;
  leaveEntries: LeaveCalendarEntry[];
  lateEntries: LeaveCalendarEntry[];
  showSummary: boolean;
  hasSearchMatch: boolean;
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function shiftCalendarMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

/**
 * Extracts only the Vietnamese given name (last word) from fullName.
 * Example: "Nguyễn Thị Mai" -> "Mai", "Đinh Nguyên Thép" -> "Thép".
 */
export function extractVietnameseFirstName(fullName: string): string {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return 'NV';
  const parts = trimmed.split(/\s+/);
  return parts[parts.length - 1] || trimmed;
}

function normalizeLookupName(raw?: string | null): string {
  return (raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Matches the currently logged-in `UserAccount` against `employees` using
 * `employeeCode`, `username`, or normalized `fullName` to retrieve their DOB.
 */
export function resolveCurrentUserEmployee(
  currentUser?: Pick<UserAccount, 'username' | 'fullName' | 'employeeCode'> | null,
  employees: ReadonlyArray<Employee> = []
): Employee | null {
  if (!currentUser || employees.length === 0) return null;

  const userEmpCode = (currentUser.employeeCode || '').trim().toUpperCase();
  const userNameCode = (currentUser.username || '').trim().toUpperCase();
  const userFullName = normalizeLookupName(currentUser.fullName);

  if (userEmpCode) {
    const byEmpCode = employees.find(
      (e) => (e.employeeCode || '').trim().toUpperCase() === userEmpCode
    );
    if (byEmpCode) return byEmpCode;
  }

  if (userNameCode) {
    const byUsernameCode = employees.find(
      (e) => (e.employeeCode || '').trim().toUpperCase() === userNameCode
    );
    if (byUsernameCode) return byUsernameCode;
  }

  if (userFullName) {
    const byExactName = employees.find(
      (e) => normalizeLookupName(e.fullName) === userFullName
    );
    if (byExactName) return byExactName;

    const userAsciiName = stripVietnameseAccents(userFullName);
    const byAsciiName = employees.find(
      (e) => stripVietnameseAccents(normalizeLookupName(e.fullName)) === userAsciiName
    );
    if (byAsciiName) return byAsciiName;
  }

  return null;
}

/**
 * Formats an employee's display name for the Leave Calendar & Attendance Copy Report:
 * 1. Base name = `targetEmp.shortName` (if non-empty after trim) else last word of `fullName`.
 * 2. Compares `dob` with `currentUserEmp` via `parseComparableDate`:
 *    - If both have valid DOBs, `targetEmp.id !== currentUserEmp.id`, and `targetEmp` is older
 *      (`targetDobTs < currentDobTs`): prefixes `C ` when `gender === 'Nữ'`, else `A `.
 *    - Otherwise returns `baseName` without prefix.
 */
export function formatReportPersonName(
  targetEmp: Pick<Employee, 'id' | 'fullName' | 'shortName' | 'dob' | 'gender'>,
  currentUserEmp?: Pick<Employee, 'id' | 'dob'> | null
): string {
  const trimmedShort = (targetEmp.shortName || '').trim();
  const baseName = trimmedShort || extractVietnameseFirstName(targetEmp.fullName);

  if (!currentUserEmp || targetEmp.id === currentUserEmp.id) {
    return baseName;
  }

  const targetDobTs = parseComparableDate(targetEmp.dob);
  const currentDobTs = parseComparableDate(currentUserEmp.dob);

  if (targetDobTs !== null && currentDobTs !== null && targetDobTs < currentDobTs) {
    return targetEmp.gender === 'Nữ' ? `C ${baseName}` : `A ${baseName}`;
  }

  return baseName;
}

/**
 * Formats YYYY-MM-DD into DD/MM/YYYY.
 */
export function formatIsoToVnDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const DEFAULT_SHIFT_START_TIME = '07:30';

/**
 * Parses a shift start time string ("HH:mm", "HH:mm:ss", or "HHhMM") into minutes from midnight.
 * Falls back to 07:30 (450 minutes) when empty or invalid.
 */
export function parseShiftStartToMinutes(startTime?: string | null): number {
  if (startTime) {
    const trimmed = startTime.trim();
    const match = trimmed.match(/^(\d{1,2})\s*[:hH]\s*(\d{2})(?::\d{2})?$/);
    if (match) {
      const hh = Number(match[1]);
      const mm = Number(match[2]);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        return hh * 60 + mm;
      }
    }
  }
  return 7 * 60 + 30; // 07:30 fallback
}

/**
 * Resolves the default shift start time ("HH:mm") from workShifts (`isDefault === true`).
 * Falls back to "07:30" when no shifts are configured or the start time is invalid.
 */
export function resolveDefaultShiftStartTime(
  workShifts?: ReadonlyArray<{ isDefault?: boolean; startTime?: string | null }> | null
): string {
  if (!workShifts || workShifts.length === 0) {
    return DEFAULT_SHIFT_START_TIME;
  }
  const defaultShift =
    workShifts.find((s) => s.isDefault) || workShifts[0];
  const raw = defaultShift?.startTime?.trim();
  if (!raw) return DEFAULT_SHIFT_START_TIME;
  const match = raw.match(/^(\d{1,2})\s*[:hH]\s*(\d{2})(?::\d{2})?$/);
  if (!match) return DEFAULT_SHIFT_START_TIME;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return DEFAULT_SHIFT_START_TIME;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Resolves check-in time string ("HHhMM") for a late_early record.
 * Priority:
 * 1. Explicit `checkInTime` field on record (if present and valid HH:mm / HHhMM)
 * 2. Explicit time pattern found inside `reason` (e.g. "08:30", "8h30", "09h00", "8:15")
 * 3. Calculated from `defaultShiftStartTime` (default "07:30") + `amount` hours
 *    (e.g. 07:30 + 1h -> "08h30", 07:30 + 1.5h -> "09h00", 07:30 + 2h -> "09h30")
 */
export function resolveLateCheckInTime(
  record: Pick<LeaveRecord, 'amount' | 'reason'> & { checkInTime?: string },
  defaultShiftStartTime: string = DEFAULT_SHIFT_START_TIME
): string {
  const explicit = parseTimeStringToHHhMM(record.checkInTime);
  if (explicit) return explicit;

  const fromReason = extractTimeFromReason(record.reason);
  if (fromReason) return fromReason;

  const baseMinutes = parseShiftStartToMinutes(defaultShiftStartTime);
  const addedMinutes =
    Number.isFinite(record.amount) && record.amount > 0
      ? Math.round(record.amount * 60)
      : 0;
  const totalMinutes = Math.min(23 * 60 + 59, baseMinutes + addedMinutes);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}h${String(mm).padStart(2, '0')}`;
}

function parseTimeStringToHHhMM(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2})\s*[:hH]\s*(\d{2})$/);
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}h${String(mm).padStart(2, '0')}`;
}

function extractTimeFromReason(reason?: string): string | null {
  if (!reason) return null;
  // Matches patterns like 08:30, 8:30, 8h30, 09h15
  const colonOrH = reason.match(/\b([01]?\d|2[0-3])\s*[:hH]\s*([0-5]\d)\b/);
  if (colonOrH) {
    const hh = Number(colonOrH[1]);
    const mm = Number(colonOrH[2]);
    if (hh >= 6 && hh <= 22) {
      return `${String(hh).padStart(2, '0')}h${String(mm).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Builds 1-click clipboard attendance report text for a calendar day cell:
 * - Always emits:
 *   Phòng kỹ thuật: {presentCount}/{totalActive}
 *   Xưởng 1 :
 *   Xưởng 2 :
 * - Appends Nghỉ: ... only if leaveEntries.length > 0
 * - Appends Đi muộn: ... (HHhMM) only if lateEntries.length > 0
 */
export function buildCalendarDayCopyText(
  cell: Pick<
    LeaveCalendarCell,
    'dateStr' | 'presentCount' | 'totalActive' | 'leaveEntries' | 'lateEntries'
  >,
  unitLabel = 'Phòng kỹ thuật',
  defaultShiftStartTime: string = DEFAULT_SHIFT_START_TIME
): string {
  const lines: string[] = [
    `${unitLabel}: ${cell.presentCount}/${cell.totalActive}`,
    'Xưởng 1 :',
    'Xưởng 2 :',
  ];

  if (cell.leaveEntries.length > 0) {
    const leaveNames = cell.leaveEntries.map((e) => e.shortName).join(', ');
    lines.push(`Nghỉ: ${leaveNames}`);
  }

  if (cell.lateEntries.length > 0) {
    const lateParts = cell.lateEntries.map((e) => {
      const timeStr =
        e.checkInTime ||
        resolveLateCheckInTime(e.record, defaultShiftStartTime);
      return `${e.shortName} (${timeStr})`;
    });
    lines.push(`Đi muộn: ${lateParts.join(', ')}`);
  }

  return lines.join('\n');
}

export function isActiveEmployeeForAttendance(
  emp: Employee,
  targetIsoDate?: string
): boolean {
  return isEmployeeActiveOnDate(emp, targetIsoDate);
}

export function isRecordCoveringDate(record: LeaveRecord, dateStr: string): boolean {
  const start = record.startDate || '';
  const end = record.endDate || start;
  if (!start) return false;
  return dateStr >= start && dateStr <= end;
}

function stripVietnameseAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function matchesEmployeeSearch(emp: Employee, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const fullNameLower = (emp.fullName || '').toLowerCase();
  const codeLower = (emp.employeeCode || '').toLowerCase();
  if (fullNameLower.includes(q) || codeLower.includes(q)) return true;
  // Also allow accent-insensitive lookup when user types ASCII characters
  if (q === stripVietnameseAccents(q)) {
    return stripVietnameseAccents(emp.fullName || '').includes(q);
  }
  return false;
}

export function buildLeaveCalendarGrid(params: {
  year: number;
  month: number;
  employees: Employee[];
  records: LeaveRecord[];
  todayIso: string;
  departmentFilter?: string;
  searchQuery?: string;
  defaultShiftStartTime?: string;
  currentUser?: Pick<UserAccount, 'username' | 'fullName' | 'employeeCode'> | null;
  currentUserEmp?: Employee | null;
}): LeaveCalendarCell[] {
  const {
    year,
    month,
    employees,
    records,
    todayIso,
    departmentFilter = 'ALL',
    searchQuery = '',
    defaultShiftStartTime = DEFAULT_SHIFT_START_TIME,
    currentUser = null,
    currentUserEmp,
  } = params;
  const trimmedSearch = searchQuery.trim();
  const effectiveCurrentUserEmp =
    currentUserEmp !== undefined
      ? currentUserEmp
      : resolveCurrentUserEmployee(currentUser, employees);

  const empMap = new Map<string, Employee>(employees.map((e) => [e.id, e]));

  const scopedEligibleEmployees = employees.filter((emp) => {
    if (emp.status === 'Đã nghỉ việc' && !emp.resignDate) return false;
    if (
      emp.status !== 'Đã nghỉ việc' &&
      emp.status !== 'Đang làm việc' &&
      emp.status !== 'Đang thử việc'
    ) {
      return false;
    }
    if (departmentFilter !== 'ALL' && emp.department !== departmentFilter) {
      return false;
    }
    return true;
  });

  // Determine Monday-based leading offset for the 1st of month
  const firstDay = new Date(year, month - 1, 1);
  const firstDow = firstDay.getDay(); // 0=Sun, 1=Mon...6=Sat
  const leadingEmptyDays = firstDow === 0 ? 6 : firstDow - 1;
  const daysInMonth = new Date(year, month, 0).getDate();

  const totalSlotsNeeded = leadingEmptyDays + daysInMonth;
  const totalCells = Math.ceil(totalSlotsNeeded / 7) * 7; // 28, 35, or 42

  const gridStartDate = new Date(year, month - 1, 1 - leadingEmptyDays);

  // Pre-filter records that intersect the grid date window for O(N) fast lookup
  const gridStartIso = formatIsoDate(
    gridStartDate.getFullYear(),
    gridStartDate.getMonth() + 1,
    gridStartDate.getDate()
  );
  const gridEndDate = new Date(
    gridStartDate.getFullYear(),
    gridStartDate.getMonth(),
    gridStartDate.getDate() + totalCells - 1
  );
  const gridEndIso = formatIsoDate(
    gridEndDate.getFullYear(),
    gridEndDate.getMonth() + 1,
    gridEndDate.getDate()
  );

  const relevantRecords = records.filter((rec) => {
    const emp = empMap.get(rec.employeeId);
    if (!emp) return false;
    const start = rec.startDate || '';
    const end = rec.endDate || start;
    if (!start) return false;
    return end >= gridStartIso && start <= gridEndIso;
  });

  const cells: LeaveCalendarCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const d = new Date(
      gridStartDate.getFullYear(),
      gridStartDate.getMonth(),
      gridStartDate.getDate() + i
    );
    const cellYear = d.getFullYear();
    const cellMonth = d.getMonth() + 1;
    const cellDay = d.getDate();
    const dateStr = formatIsoDate(cellYear, cellMonth, cellDay);
    const inCurrentMonth = cellYear === year && cellMonth === month;
    const isToday = dateStr === todayIso;
    const isFuture = dateStr > todayIso;
    const isSunday = d.getDay() === 0;

    const totalActive = scopedEligibleEmployees.filter((emp) =>
      isActiveEmployeeForAttendance(emp, dateStr)
    ).length;

    const leaveEntries: LeaveCalendarEntry[] = [];
    const lateEntries: LeaveCalendarEntry[] = [];
    const onLeaveEmpIds = new Set<string>();
    const seenLeaveRecordEmpIds = new Set<string>();

    for (const rec of relevantRecords) {
      if (!isRecordCoveringDate(rec, dateStr)) continue;
      const emp = empMap.get(rec.employeeId);
      if (!emp) continue;

      const meta = LEAVE_TYPE_META[rec.type as LeaveRecordType];
      const shortName = formatReportPersonName(emp, effectiveCurrentUserEmp);
      const matchesSearch = matchesEmployeeSearch(emp, trimmedSearch);

      if (rec.type === 'late_early') {
        if (matchesSearch) {
          lateEntries.push({
            record: rec,
            employee: emp,
            shortName,
            typeLabel: meta?.label || 'Đi muộn',
            checkInTime: resolveLateCheckInTime(
              rec as LeaveRecord & { checkInTime?: string },
              defaultShiftStartTime
            ),
          });
        }
      } else {
        // Always track all active leaves for full department headcount (Phòng kỹ thuật : X/34)
        if (isActiveEmployeeForAttendance(emp, dateStr)) {
          onLeaveEmpIds.add(emp.id);
        }
        // Only add to displayed list if matching searchQuery (avoiding duplicate employee names per day)
        if (matchesSearch && !seenLeaveRecordEmpIds.has(emp.id)) {
          seenLeaveRecordEmpIds.add(emp.id);
          leaveEntries.push({
            record: rec,
            employee: emp,
            shortName,
            typeLabel: meta?.label || 'Nghỉ phép',
          });
        }
      }
    }

    const presentCount = Math.max(0, totalActive - onLeaveEmpIds.size);
    const hasEvents = leaveEntries.length > 0 || lateEntries.length > 0;
    const hasSearchMatch = Boolean(trimmedSearch) && hasEvents;
    const showSummary =
      inCurrentMonth && (isFuture ? hasEvents : !isSunday || hasEvents);

    cells.push({
      dateStr,
      day: cellDay,
      month: cellMonth,
      year: cellYear,
      inCurrentMonth,
      isToday,
      isFuture,
      isSunday,
      totalActive,
      presentCount,
      leaveEntries,
      lateEntries,
      showSummary,
      hasSearchMatch,
    });
  }

  return cells;
}
