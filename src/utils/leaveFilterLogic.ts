import { LeaveRecord } from '../types/hr';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseIsoDateParts(
  isoDate?: string | null
): { year: number; month: number; day: number } | null {
  const trimmed = (isoDate || '').trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return { year, month, day };
}

export function getDaysInCalendarMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function normalizeLeaveDateBounds(
  rec: Pick<LeaveRecord, 'startDate' | 'endDate'>
): { start: string; end: string } | null {
  const start = (rec.startDate || '').trim();
  if (!parseIsoDateParts(start)) return null;
  const rawEnd = (rec.endDate || '').trim();
  const end = parseIsoDateParts(rawEnd) && rawEnd >= start ? rawEnd : start;
  return { start, end };
}

/**
 * Aggregates all years found in leave records together with [currentYear + 1, currentYear, currentYear - 1]
 * (and optional selectedYear if > 0), sorted descending.
 */
export function buildLeaveYearOptions(
  records: Pick<LeaveRecord, 'startDate' | 'endDate'>[],
  currentYear: number,
  selectedYear = 0
): number[] {
  const years = new Set<number>([
    currentYear + 1,
    currentYear,
    currentYear - 1,
  ]);

  if (selectedYear > 0 && Number.isInteger(selectedYear)) {
    years.add(selectedYear);
  }

  for (const rec of records) {
    const startParts = parseIsoDateParts(rec.startDate);
    if (startParts) years.add(startParts.year);
    const endParts = parseIsoDateParts(rec.endDate);
    if (endParts) years.add(endParts.year);
  }

  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Checks whether a leave record overlaps the selected Year / Month filter.
 * - selectedYear === 0 means All Years.
 * - selectedMonth === 0 means All Months.
 * - Multi-day records (e.g. 2026-11-30 to 2026-12-02) match every overlapping month/year.
 */
export function doesLeaveRecordMatchYearMonth(
  rec: Pick<LeaveRecord, 'startDate' | 'endDate'>,
  selectedYear: number,
  selectedMonth: number
): boolean {
  if (selectedYear === 0 && selectedMonth === 0) {
    return true;
  }

  const bounds = normalizeLeaveDateBounds(rec);
  if (!bounds) return false;

  if (selectedYear > 0 && selectedMonth > 0) {
    const periodStart = `${selectedYear}-${pad2(selectedMonth)}-01`;
    const periodEnd = `${selectedYear}-${pad2(selectedMonth)}-${pad2(
      getDaysInCalendarMonth(selectedYear, selectedMonth)
    )}`;
    return bounds.start <= periodEnd && bounds.end >= periodStart;
  }

  if (selectedYear > 0 && selectedMonth === 0) {
    const periodStart = `${selectedYear}-01-01`;
    const periodEnd = `${selectedYear}-12-31`;
    return bounds.start <= periodEnd && bounds.end >= periodStart;
  }

  // selectedYear === 0 && selectedMonth > 0 (specific month across any year)
  const startParts = parseIsoDateParts(bounds.start);
  const endParts = parseIsoDateParts(bounds.end);
  if (!startParts || !endParts) return false;

  for (let y = startParts.year; y <= endParts.year; y += 1) {
    const periodStart = `${y}-${pad2(selectedMonth)}-01`;
    const periodEnd = `${y}-${pad2(selectedMonth)}-${pad2(
      getDaysInCalendarMonth(y, selectedMonth)
    )}`;
    if (bounds.start <= periodEnd && bounds.end >= periodStart) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a leave record overlaps an explicit [startDateFilter, endDateFilter] range.
 */
export function doesLeaveRecordMatchDateRange(
  rec: Pick<LeaveRecord, 'startDate' | 'endDate'>,
  startDateFilter: string,
  endDateFilter: string
): boolean {
  const bounds = normalizeLeaveDateBounds(rec);
  if (!bounds) return false;

  const startF = startDateFilter.trim();
  const endF = endDateFilter.trim();

  if (startF && bounds.end < startF) return false;
  if (endF && bounds.start > endF) return false;
  return true;
}

/**
 * Unified time filter: if the user explicitly specified a date range (startDateFilter or endDateFilter),
 * the date range takes priority so cross-month or out-of-month ranges never get masked by selectedMonth/selectedYear.
 * Otherwise, filters by selectedYear & selectedMonth.
 */
export function doesLeaveRecordMatchTimeFilters(
  rec: Pick<LeaveRecord, 'startDate' | 'endDate'>,
  selectedYear: number,
  selectedMonth: number,
  startDateFilter: string,
  endDateFilter: string
): boolean {
  if (startDateFilter.trim() || endDateFilter.trim()) {
    return doesLeaveRecordMatchDateRange(rec, startDateFilter, endDateFilter);
  }
  return doesLeaveRecordMatchYearMonth(rec, selectedYear, selectedMonth);
}

/**
 * Derives synced Year/Month dropdown values when the user enters startDateFilter / endDateFilter.
 * Returns null if both date inputs are empty.
 */
export function deriveYearMonthFromDateRange(
  startDateFilter: string,
  endDateFilter: string
): { year: number; month: number } | null {
  const startParts = parseIsoDateParts(startDateFilter);
  const endParts = parseIsoDateParts(endDateFilter);

  if (!startParts && !endParts) return null;
  if (startParts && !endParts) {
    return { year: startParts.year, month: startParts.month };
  }
  if (!startParts && endParts) {
    return { year: endParts.year, month: endParts.month };
  }
  if (startParts && endParts) {
    if (startParts.year === endParts.year && startParts.month === endParts.month) {
      return { year: startParts.year, month: startParts.month };
    }
    if (startParts.year === endParts.year) {
      return { year: startParts.year, month: 0 };
    }
    return { year: 0, month: 0 };
  }
  return null;
}

export function getDefaultLeavePeriod(now: Date = new Date()): {
  year: number;
  month: number;
} {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
  };
}
