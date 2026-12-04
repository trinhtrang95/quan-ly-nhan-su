import ExcelJS from 'exceljs';
import {
  formatKpiNumberVN,
  KpiPeriodMode,
  WorkHoursAllocationResult,
  WorkHoursThresholds,
} from './departmentKpiLogic';

export interface DepartmentKpiExportParams {
  periodMode: KpiPeriodMode;
  periodLabel: string;
  selectedYear?: number;
  selectedMonth?: number;
  selectedWeek?: number;
  departmentFilter: string;
  thresholds: WorkHoursThresholds;
  allocation: WorkHoursAllocationResult;
}

const BRAND_NAVY_ARGB = 'FF0B4F9F';
const TOTAL_ROW_FILL_ARGB = 'FFE8F1FA';
const ALERT_RED_ARGB = 'FFDC2626';
const OK_GREEN_ARGB = 'FF047857';
const TEXT_DARK_ARGB = 'FF0F172A';
const TEXT_MUTED_ARGB = 'FF475569';
const ZEBRA_FILL_ARGB = 'FFF8FAFC';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: BRAND_NAVY_ARGB } },
  left: { style: 'thin', color: { argb: 'FFBFDBFE' } },
  bottom: { style: 'medium', color: { argb: BRAND_NAVY_ARGB } },
  right: { style: 'thin', color: { argb: 'FFBFDBFE' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: BRAND_NAVY_ARGB },
};

const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: TOTAL_ROW_FILL_ARGB },
};

const ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: ZEBRA_FILL_ARGB },
};

const HOURS_NUM_FMT = '#,##0.0';
const INT_NUM_FMT = '#,##0';
const PCT_NUM_FMT = '0.0%';
const REMAINING_HOURS_NUM_FMT = '+#,##0.0"h";"Vượt +"#,##0.0"h";"+0.0h"';

function roundTo(value: number, decimals = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function toExcelPct(pctValue: number): number {
  return roundTo(roundTo(pctValue, 1) / 100, 3);
}

function formatIsoToDDMMYYYY(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function resolvePeriodParts(params: DepartmentKpiExportParams): {
  year: number;
  month: number;
  week: number;
} {
  const { periodLabel, selectedYear, selectedMonth, selectedWeek, allocation } = params;

  const yearFromStart = Number(allocation.startDate?.slice(0, 4));
  const yearMatch = periodLabel.match(/(20\d{2}|19\d{2})/);
  const year =
    Number.isFinite(selectedYear) && (selectedYear ?? 0) > 1900
      ? (selectedYear as number)
      : yearMatch
        ? Number(yearMatch[1])
        : Number.isFinite(yearFromStart) && yearFromStart > 1900
          ? yearFromStart
          : new Date().getFullYear();

  const monthFromStart = Number(allocation.startDate?.slice(5, 7));
  const monthMatch = periodLabel.match(/Tháng\s*(\d{1,2})/i);
  const month =
    Number.isFinite(selectedMonth) && (selectedMonth ?? 0) >= 1 && (selectedMonth ?? 0) <= 12
      ? (selectedMonth as number)
      : monthMatch
        ? Number(monthMatch[1])
        : Number.isFinite(monthFromStart) && monthFromStart >= 1 && monthFromStart <= 12
          ? monthFromStart
          : 1;

  const weekMatch = periodLabel.match(/Tuần\s*(\d{1,2})/i);
  const week =
    Number.isFinite(selectedWeek) && (selectedWeek ?? 0) >= 1
      ? (selectedWeek as number)
      : weekMatch
        ? Number(weekMatch[1])
        : 1;

  return { year, month, week };
}

export function formatDepartmentKpiPeriodHeading(params: DepartmentKpiExportParams): string {
  const { periodMode } = params;
  const { year, month, week } = resolvePeriodParts(params);

  if (periodMode === 'week') {
    return `Tuần ${String(week).padStart(2, '0')}/${year}`;
  }
  if (periodMode === 'month') {
    return `Tháng ${String(month).padStart(2, '0')}/${year}`;
  }
  return `Năm ${year}`;
}

export function buildDepartmentKpiExportFileName(params: DepartmentKpiExportParams): string {
  const { periodMode } = params;
  const { year, month, week } = resolvePeriodParts(params);

  if (periodMode === 'week') {
    return `Bao_Cao_KPI_Bo_Phan_Tuan_${String(week).padStart(2, '0')}_${year}.xlsx`;
  }
  if (periodMode === 'month') {
    return `Bao_Cao_KPI_Bo_Phan_Thang_${String(month).padStart(2, '0')}_${year}.xlsx`;
  }
  return `Bao_Cao_KPI_Bo_Phan_Nam_${year}.xlsx`;
}

function buildSubtitleText(params: DepartmentKpiExportParams): string {
  const { departmentFilter, allocation } = params;
  const groupText = departmentFilter === 'ALL' ? 'Tất cả nhóm' : departmentFilter;
  const rangeText = `${formatIsoToDDMMYYYY(allocation.startDate)} – ${formatIsoToDDMMYYYY(
    allocation.endDate
  )}`;
  const cutoffText = allocation.effectiveAdminEndDate
    ? formatIsoToDDMMYYYY(allocation.effectiveAdminEndDate)
    : 'Chưa có ngày hoàn tất';
  return `Nhóm lọc: ${groupText}  •  Khoảng ngày: ${rangeText}  •  Tính đến hết ngày: ${cutoffText}  •  Tổng nhân sự: ${allocation.overall.employeeCount}`;
}

export async function buildDepartmentKpiWorkbook(
  params: DepartmentKpiExportParams
): Promise<ExcelJS.Workbook> {
  const { thresholds, allocation } = params;
  const { overall, byDepartment } = allocation;
  const activeThresholds = allocation.activeThresholds || thresholds;
  const periodHeading = formatDepartmentKpiPeriodHeading(params);
  const subtitleText = buildSubtitleText(params);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro';
  workbook.created = new Date();

  // =========================================================================
  // SHEET 1: Tong_Hop_KPI (Tổng hợp Toàn bộ phận & Chi tiết theo Nhóm)
  // =========================================================================
  const summarySheet = workbook.addWorksheet('Tong_Hop_KPI', {
    views: [{ showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  const summaryColCount = 14;
  summarySheet.mergeCells(1, 1, 1, summaryColCount);
  const s1Title = summarySheet.getCell(1, 1);
  s1Title.value = `BÁO CÁO GIỜ CÔNG & KPI BỘ PHẬN KỸ THUẬT (${periodHeading})`;
  s1Title.font = { name: 'Arial', size: 14, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  s1Title.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(1).height = 28;

  summarySheet.mergeCells(2, 1, 2, summaryColCount);
  const s1Subtitle = summarySheet.getCell(2, 1);
  s1Subtitle.value = subtitleText;
  s1Subtitle.font = { name: 'Arial', size: 10, italic: true, color: { argb: TEXT_MUTED_ARGB } };
  s1Subtitle.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(2).height = 20;

  summarySheet.getRow(3).height = 8;

  // --- Phần A: Tổng hợp Quỹ giờ công toàn bộ phận ---
  let rowIdx = 4;
  summarySheet.mergeCells(rowIdx, 1, rowIdx, 6);
  const secATitle = summarySheet.getCell(rowIdx, 1);
  secATitle.value = 'PHẦN A — TỔNG HỢP QUỸ GIỜ CÔNG TOÀN BỘ PHẬN';
  secATitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  secATitle.alignment = { horizontal: 'left', vertical: 'middle' };
  summarySheet.getRow(rowIdx).height = 22;
  rowIdx += 1;

  const secAHeaders = [
    'Hạng mục (Việt – Hàn)',
    'Mục tiêu',
    'Thực tế (h)',
    'Tỷ lệ thực tế (%)',
    'Hạn mức OT còn lại',
    'Trạng thái',
  ];
  const secAHeaderRow = summarySheet.getRow(rowIdx);
  secAHeaderRow.height = 24;
  secAHeaders.forEach((header, idx) => {
    const cell = secAHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { horizontal: idx === 0 ? 'left' : 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });
  rowIdx += 1;

  const hasOverallHours = overall.totalHours > 0;
  const hasOverallBudget = overall.fullPeriodStandardAdminHours > 0;
  const ot150OverBudget = overall.ot150RemainingRawHours < 0;
  const ot200OverBudget = overall.ot200RemainingRawHours < 0;
  const ot150RowViolation = overall.ot150Alert || ot150OverBudget;
  const ot200RowViolation = overall.ot200Alert || ot200OverBudget;
  const overallViolation = overall.adminAlert || ot150RowViolation || ot200RowViolation;

  interface SectionARow {
    label: string;
    target: string;
    actualHours: number;
    actualPctRatio: number;
    remainingHours: number | null;
    status: string;
    isAlert: boolean;
    isTotal?: boolean;
  }

  const sectionARows: SectionARow[] = [
    {
      label: 'Giờ Hành chính (100%) / 정상근무 (100%)',
      target: `>= ${formatKpiNumberVN(activeThresholds.adminMinPct, 1)}%`,
      actualHours: roundTo(overall.adminHours, 1),
      actualPctRatio: toExcelPct(overall.adminPct),
      remainingHours: null,
      status: !hasOverallHours ? '—' : overall.adminAlert ? 'Chưa đạt' : 'Đạt',
      isAlert: hasOverallHours && overall.adminAlert,
    },
    {
      label: 'Tăng ca 150% (Ngày thường) / 평일 잔업 (150%)',
      target: `<= ${formatKpiNumberVN(activeThresholds.ot150MaxPct, 1)}%`,
      actualHours: roundTo(overall.ot150Hours, 1),
      actualPctRatio: toExcelPct(overall.ot150Pct),
      remainingHours: hasOverallBudget ? roundTo(overall.ot150RemainingRawHours, 1) : null,
      status: !hasOverallHours ? '—' : ot150RowViolation ? 'Vượt ngưỡng' : 'Đạt',
      isAlert: hasOverallHours && ot150RowViolation,
    },
    {
      label: 'Tăng ca 200% (CN/Lễ) / 휴일 특근 (200%)',
      target: `<= ${formatKpiNumberVN(activeThresholds.ot200MaxPct, 1)}%`,
      actualHours: roundTo(overall.ot200Hours, 1),
      actualPctRatio: toExcelPct(overall.ot200Pct),
      remainingHours: hasOverallBudget ? roundTo(overall.ot200RemainingRawHours, 1) : null,
      status: !hasOverallHours ? '—' : ot200RowViolation ? 'Vượt ngưỡng' : 'Đạt',
      isAlert: hasOverallHours && ot200RowViolation,
    },
    {
      label: 'Tổng quỹ giờ quy đổi (100%) / 총 환산 시간 (100%)',
      target: '100%',
      actualHours: roundTo(overall.totalHours, 1),
      actualPctRatio: hasOverallHours ? 1 : 0,
      remainingHours: null,
      status: !hasOverallHours ? '—' : overallViolation ? 'Vượt ngưỡng' : 'Đạt',
      isAlert: hasOverallHours && overallViolation,
      isTotal: true,
    },
  ];

  sectionARows.forEach((item) => {
    const row = summarySheet.getRow(rowIdx);
    row.height = 22;

    const c1 = row.getCell(1);
    c1.value = item.label;
    c1.alignment = { horizontal: 'left', vertical: 'middle' };

    const c2 = row.getCell(2);
    c2.value = item.target;
    c2.alignment = { horizontal: 'center', vertical: 'middle' };

    const c3 = row.getCell(3);
    c3.value = item.actualHours;
    c3.numFmt = HOURS_NUM_FMT;
    c3.alignment = { horizontal: 'right', vertical: 'middle' };

    const c4 = row.getCell(4);
    c4.value = item.actualPctRatio;
    c4.numFmt = PCT_NUM_FMT;
    c4.alignment = { horizontal: 'right', vertical: 'middle' };

    const c5 = row.getCell(5);
    if (item.remainingHours !== null) {
      c5.value = item.remainingHours;
      c5.numFmt = REMAINING_HOURS_NUM_FMT;
      c5.alignment = { horizontal: 'right', vertical: 'middle' };
    } else {
      c5.value = '—';
      c5.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    const c6 = row.getCell(6);
    c6.value = item.status;
    c6.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let col = 1; col <= 6; col += 1) {
      const cell = row.getCell(col);
      cell.border = item.isTotal ? TOTAL_BORDER : THIN_BORDER;
      if (item.isTotal) {
        cell.fill = TOTAL_FILL;
      }

      let colorArgb = item.isTotal ? BRAND_NAVY_ARGB : TEXT_DARK_ARGB;
      let isBold = Boolean(item.isTotal);

      if (item.isAlert) {
        if (!item.isTotal || col === 6) {
          colorArgb = ALERT_RED_ARGB;
          isBold = true;
        }
      } else if (col === 6 && item.status === 'Đạt') {
        colorArgb = OK_GREEN_ARGB;
        isBold = true;
      }

      cell.font = {
        name: 'Arial',
        size: 10,
        bold: isBold,
        color: { argb: colorArgb },
      };
    }

    rowIdx += 1;
  });

  rowIdx += 1;

  // --- Phần B: Chi tiết theo từng Nhóm ---
  summarySheet.mergeCells(rowIdx, 1, rowIdx, summaryColCount);
  const secBTitle = summarySheet.getCell(rowIdx, 1);
  secBTitle.value = `PHẦN B — CHI TIẾT THEO TỪNG NHÓM (${periodHeading})`;
  secBTitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  secBTitle.alignment = { horizontal: 'left', vertical: 'middle' };
  summarySheet.getRow(rowIdx).height = 22;
  rowIdx += 1;

  const deptHeaders = [
    'Nhóm',
    'Nhân sự',
    'Hành chính (×1.0)',
    'Tỷ lệ HC (%)',
    'Tăng ca 150% quy đổi (h)',
    'Giờ gốc 150% (h)',
    'Tỷ lệ 150% (%)',
    'Tăng ca 200% quy đổi (h)',
    'Giờ gốc 200% (h)',
    'Tỷ lệ 200% (%)',
    'Tổng quy đổi (h)',
    'Hạn mức OT 150% còn lại',
    'Hạn mức OT 200% còn lại',
    'Trạng thái',
  ];
  const deptHeaderRow = summarySheet.getRow(rowIdx);
  deptHeaderRow.height = 28;
  deptHeaders.forEach((header, idx) => {
    const cell = deptHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: idx === 0 ? 'left' : 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
  rowIdx += 1;

  byDepartment.forEach((dept, dIdx) => {
    const row = summarySheet.getRow(rowIdx);
    row.height = 21;
    const isZebra = dIdx % 2 === 1;
    const deptHasHours = dept.totalHours > 0;
    const deptHasBudget = dept.fullPeriodStandardAdminHours > 0;
    const rem150Over = deptHasBudget && dept.ot150RemainingRawHours < 0;
    const rem200Over = deptHasBudget && dept.ot200RemainingRawHours < 0;
    const deptViolation =
      dept.adminAlert || dept.ot150Alert || dept.ot200Alert || rem150Over || rem200Over;
    const deptStatus = !deptHasHours ? '—' : deptViolation ? 'Vượt ngưỡng' : 'Đạt';

    row.getCell(1).value = dept.label;
    row.getCell(2).value = dept.employeeCount;
    row.getCell(3).value = roundTo(dept.adminHours, 1);
    row.getCell(4).value = toExcelPct(dept.adminPct);
    row.getCell(5).value = roundTo(dept.ot150Hours, 1);
    row.getCell(6).value = roundTo(dept.ot150RawHours, 1);
    row.getCell(7).value = toExcelPct(dept.ot150Pct);
    row.getCell(8).value = roundTo(dept.ot200Hours, 1);
    row.getCell(9).value = roundTo(dept.ot200RawHours, 1);
    row.getCell(10).value = toExcelPct(dept.ot200Pct);
    row.getCell(11).value = roundTo(dept.totalHours, 1);

    if (deptHasBudget) {
      row.getCell(12).value = roundTo(dept.ot150RemainingRawHours, 1);
      row.getCell(12).numFmt = REMAINING_HOURS_NUM_FMT;
      row.getCell(13).value = roundTo(dept.ot200RemainingRawHours, 1);
      row.getCell(13).numFmt = REMAINING_HOURS_NUM_FMT;
    } else {
      row.getCell(12).value = '—';
      row.getCell(13).value = '—';
    }
    row.getCell(14).value = deptStatus;

    row.getCell(2).numFmt = INT_NUM_FMT;
    [3, 5, 6, 8, 9, 11].forEach((c) => {
      row.getCell(c).numFmt = HOURS_NUM_FMT;
    });
    [4, 7, 10].forEach((c) => {
      row.getCell(c).numFmt = PCT_NUM_FMT;
    });

    for (let col = 1; col <= summaryColCount; col += 1) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      if (isZebra) {
        cell.fill = ZEBRA_FILL;
      }

      if (col === 1) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else if (col === 2 || col === 14 || (!deptHasBudget && (col === 12 || col === 13))) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }

      const isCellAlert =
        (dept.adminAlert && (col === 3 || col === 4)) ||
        (dept.ot150Alert && (col === 5 || col === 6 || col === 7)) ||
        (dept.ot200Alert && (col === 8 || col === 9 || col === 10)) ||
        (rem150Over && col === 12) ||
        (rem200Over && col === 13) ||
        (deptHasHours && deptViolation && col === 14);

      let colorArgb = col === 11 ? BRAND_NAVY_ARGB : TEXT_DARK_ARGB;
      let isBold = col === 1 || col === 11;

      if (isCellAlert) {
        colorArgb = ALERT_RED_ARGB;
        isBold = true;
      } else if (col === 14 && deptStatus === 'Đạt') {
        colorArgb = OK_GREEN_ARGB;
        isBold = true;
      } else if ((col === 12 || col === 13) && deptHasBudget) {
        colorArgb = OK_GREEN_ARGB;
        isBold = true;
      }

      cell.font = {
        name: 'Arial',
        size: 9.5,
        bold: isBold,
        color: { argb: colorArgb },
      };
    }

    rowIdx += 1;
  });

  // Dòng TỔNG CỘNG BỘ PHẬN
  const totalRow = summarySheet.getRow(rowIdx);
  totalRow.height = 24;
  const overallStatusText = !hasOverallHours ? '—' : overallViolation ? 'Vượt ngưỡng' : 'Đạt';

  totalRow.getCell(1).value = 'TỔNG CỘNG BỘ PHẬN';
  totalRow.getCell(2).value = overall.employeeCount;
  totalRow.getCell(3).value = roundTo(overall.adminHours, 1);
  totalRow.getCell(4).value = toExcelPct(overall.adminPct);
  totalRow.getCell(5).value = roundTo(overall.ot150Hours, 1);
  totalRow.getCell(6).value = roundTo(overall.ot150RawHours, 1);
  totalRow.getCell(7).value = toExcelPct(overall.ot150Pct);
  totalRow.getCell(8).value = roundTo(overall.ot200Hours, 1);
  totalRow.getCell(9).value = roundTo(overall.ot200RawHours, 1);
  totalRow.getCell(10).value = toExcelPct(overall.ot200Pct);
  totalRow.getCell(11).value = roundTo(overall.totalHours, 1);

  if (hasOverallBudget) {
    totalRow.getCell(12).value = roundTo(overall.ot150RemainingRawHours, 1);
    totalRow.getCell(12).numFmt = REMAINING_HOURS_NUM_FMT;
    totalRow.getCell(13).value = roundTo(overall.ot200RemainingRawHours, 1);
    totalRow.getCell(13).numFmt = REMAINING_HOURS_NUM_FMT;
  } else {
    totalRow.getCell(12).value = '—';
    totalRow.getCell(13).value = '—';
  }
  totalRow.getCell(14).value = overallStatusText;

  totalRow.getCell(2).numFmt = INT_NUM_FMT;
  [3, 5, 6, 8, 9, 11].forEach((c) => {
    totalRow.getCell(c).numFmt = HOURS_NUM_FMT;
  });
  [4, 7, 10].forEach((c) => {
    totalRow.getCell(c).numFmt = PCT_NUM_FMT;
  });

  for (let col = 1; col <= summaryColCount; col += 1) {
    const cell = totalRow.getCell(col);
    cell.fill = TOTAL_FILL;
    cell.border = TOTAL_BORDER;
    if (col === 1) {
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
    } else if (col === 2 || col === 14 || (!hasOverallBudget && (col === 12 || col === 13))) {
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    } else {
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }

    const isTotalCellAlert =
      (overall.adminAlert && (col === 3 || col === 4)) ||
      (overall.ot150Alert && (col === 5 || col === 6 || col === 7)) ||
      (overall.ot200Alert && (col === 8 || col === 9 || col === 10)) ||
      (hasOverallBudget && ot150OverBudget && col === 12) ||
      (hasOverallBudget && ot200OverBudget && col === 13) ||
      (hasOverallHours && overallViolation && col === 14);

    let colorArgb = BRAND_NAVY_ARGB;
    if (isTotalCellAlert) {
      colorArgb = ALERT_RED_ARGB;
    } else if (col === 14 && overallStatusText === 'Đạt') {
      colorArgb = OK_GREEN_ARGB;
    }

    cell.font = {
      name: 'Arial',
      size: 10,
      bold: true,
      color: { argb: colorArgb },
    };
  }

  const summaryColWidths = [24, 11, 17, 13, 18, 15, 13, 18, 15, 13, 16, 20, 20, 15];
  summaryColWidths.forEach((w, idx) => {
    summarySheet.getColumn(idx + 1).width = w;
  });

  // =========================================================================
  // SHEET 2: Chi_Tiet_Nhan_Su (Danh sách chi tiết từng nhân sự trong kỳ)
  // =========================================================================
  const empColCount = 11;
  const empHeaderRowNumber = 4;
  const empSheet = workbook.addWorksheet('Chi_Tiet_Nhan_Su', {
    views: [{ state: 'frozen', ySplit: empHeaderRowNumber, showGridLines: true }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    },
  });

  empSheet.mergeCells(1, 1, 1, empColCount);
  const empTitle = empSheet.getCell(1, 1);
  empTitle.value = `CHI TIẾT GIỜ CÔNG NHÂN SỰ (${periodHeading})`;
  empTitle.font = { name: 'Arial', size: 14, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  empTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  empSheet.getRow(1).height = 26;

  empSheet.mergeCells(2, 1, 2, empColCount);
  const empSub = empSheet.getCell(2, 1);
  empSub.value = subtitleText;
  empSub.font = { name: 'Arial', size: 10, italic: true, color: { argb: TEXT_MUTED_ARGB } };
  empSub.alignment = { horizontal: 'center', vertical: 'middle' };
  empSheet.getRow(2).height = 20;

  empSheet.getRow(3).height = 8;

  const empHeaders = [
    'Mã NV',
    'Họ tên',
    'Nhóm',
    'Chức vụ',
    'Hành chính (h)',
    'TC 150% gốc (h)',
    'TC 150% quy đổi (h)',
    'TC 200% gốc (h)',
    'TC 200% quy đổi (h)',
    'Tổng quy đổi (h)',
    'Ghi chú',
  ];
  const empHeaderRow = empSheet.getRow(empHeaderRowNumber);
  empHeaderRow.height = 26;
  empHeaders.forEach((header, idx) => {
    const cell = empHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: idx <= 3 || idx === 10 ? 'left' : 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  let empRowIdx = empHeaderRowNumber + 1;
  let empCount = 0;

  byDepartment.forEach((dept) => {
    dept.employees.forEach((emp) => {
      const row = empSheet.getRow(empRowIdx);
      row.height = 20;
      const isZebra = empCount % 2 === 1;
      empCount += 1;

      const adminH = roundTo(emp.adminHours, 1);
      const ot150RawH = roundTo(emp.ot150RawHours, 1);
      const ot150H = roundTo(emp.ot150Hours, 1);
      const ot200RawH = roundTo(emp.ot200RawHours, 1);
      const ot200H = roundTo(emp.ot200Hours, 1);
      const totalH = roundTo(emp.totalHours, 1);

      const noteText = emp.detailSummary ? emp.detailSummary : 'Đủ công chuẩn';

      row.getCell(1).value = emp.employeeCode;
      row.getCell(2).value = emp.fullName;
      row.getCell(3).value = emp.department || dept.label;
      row.getCell(4).value = emp.position;
      row.getCell(5).value = adminH;
      row.getCell(6).value = ot150RawH;
      row.getCell(7).value = ot150H;
      row.getCell(8).value = ot200RawH;
      row.getCell(9).value = ot200H;
      row.getCell(10).value = totalH;
      row.getCell(11).value = noteText;

      [5, 6, 7, 8, 9, 10].forEach((c) => {
        row.getCell(c).numFmt = HOURS_NUM_FMT;
      });

      for (let col = 1; col <= empColCount; col += 1) {
        const cell = row.getCell(col);
        cell.border = THIN_BORDER;
        if (isZebra) {
          cell.fill = ZEBRA_FILL;
        }
        cell.alignment = {
          horizontal: col === 1 ? 'center' : col <= 4 || col === 11 ? 'left' : 'right',
          vertical: 'middle',
        };
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: col === 10,
          color: {
            argb:
              col === 10
                ? BRAND_NAVY_ARGB
                : col === 11 && !emp.detailSummary
                  ? TEXT_MUTED_ARGB
                  : TEXT_DARK_ARGB,
          },
        };
      }

      empRowIdx += 1;
    });
  });

  // Bật AutoFilter trên dòng tiêu đề nhân sự (bao phủ tiêu đề + toàn bộ dữ liệu)
  const lastFilterRow = Math.max(empHeaderRowNumber, empRowIdx - 1);
  empSheet.autoFilter = {
    from: { row: empHeaderRowNumber, column: 1 },
    to: { row: lastFilterRow, column: empColCount },
  };

  // Dòng tổng cuối bảng nhân sự (dùng số tổng authoritatively khớp Sheet 1 & UI)
  const empTotalRow = empSheet.getRow(empRowIdx);
  empTotalRow.height = 24;
  empTotalRow.getCell(1).value = 'TỔNG CỘNG';
  empTotalRow.getCell(2).value = `${empCount} nhân sự`;
  empTotalRow.getCell(3).value = '';
  empTotalRow.getCell(4).value = '';
  empTotalRow.getCell(5).value = roundTo(overall.adminHours, 1);
  empTotalRow.getCell(6).value = roundTo(overall.ot150RawHours, 1);
  empTotalRow.getCell(7).value = roundTo(overall.ot150Hours, 1);
  empTotalRow.getCell(8).value = roundTo(overall.ot200RawHours, 1);
  empTotalRow.getCell(9).value = roundTo(overall.ot200Hours, 1);
  empTotalRow.getCell(10).value = roundTo(overall.totalHours, 1);
  empTotalRow.getCell(11).value = '';

  [5, 6, 7, 8, 9, 10].forEach((c) => {
    empTotalRow.getCell(c).numFmt = HOURS_NUM_FMT;
  });

  for (let col = 1; col <= empColCount; col += 1) {
    const cell = empTotalRow.getCell(col);
    cell.fill = TOTAL_FILL;
    cell.border = TOTAL_BORDER;
    cell.alignment = {
      horizontal: col === 1 ? 'center' : col <= 4 || col === 11 ? 'left' : 'right',
      vertical: 'middle',
    };
    cell.font = {
      name: 'Arial',
      size: 10,
      bold: true,
      color: { argb: BRAND_NAVY_ARGB },
    };
  }

  [12, 24, 16, 20, 15, 15, 17, 15, 17, 16, 36].forEach((w, idx) => {
    empSheet.getColumn(idx + 1).width = w;
  });

  return workbook;
}

export async function exportDepartmentKpiToExcel(
  params: DepartmentKpiExportParams
): Promise<string> {
  const workbook = await buildDepartmentKpiWorkbook(params);
  const fileName = buildDepartmentKpiExportFileName(params);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const fileSaverMod = (await import('file-saver')) as unknown as {
    saveAs?: (data: Blob | string, filename?: string) => void;
    default?: ((data: Blob | string, filename?: string) => void) & {
      saveAs?: (data: Blob | string, filename?: string) => void;
    };
  };
  const saveFn =
    fileSaverMod.saveAs || fileSaverMod.default?.saveAs || fileSaverMod.default;
  if (typeof saveFn === 'function') {
    saveFn(blob, fileName);
  } else if (typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }
  return fileName;
}
