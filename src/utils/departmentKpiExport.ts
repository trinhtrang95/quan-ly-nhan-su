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
const TEXT_DARK_ARGB = 'FF0F172A';
const TEXT_MUTED_ARGB = 'FF475569';
const ZEBRA_FILL_ARGB = 'FFF8FAFC';

const INT_NUM_FMT = '#,##0';
const HOURS_NUM_FMT = '#,##0.##';
const PCT_NUM_FMT = '0.0%';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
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
  const rangeText = `${formatIsoToDDMMYYYY(allocation.startDate)} → ${formatIsoToDDMMYYYY(
    allocation.endDate
  )}`;
  const cutoffText = allocation.effectiveAdminEndDate
    ? formatIsoToDDMMYYYY(allocation.effectiveAdminEndDate)
    : 'Chưa có ngày hoàn tất';
  return `Nhóm: ${groupText}  •  Kỳ: ${rangeText}  •  Tính đến hết: ${cutoffText}  •  Tổng nhân sự: ${allocation.overall.employeeCount}`;
}

export async function buildDepartmentKpiWorkbook(
  params: DepartmentKpiExportParams
): Promise<ExcelJS.Workbook> {
  const { periodLabel, thresholds, allocation } = params;
  const { overall, byDepartment } = allocation;
  const activeThresholds = allocation.activeThresholds || thresholds;
  const periodTitle = periodLabel.trim().toUpperCase();
  const subtitleText = buildSubtitleText(params);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro';
  workbook.created = new Date();

  const landscapeA4PageSetup: Partial<ExcelJS.PageSetup> = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };

  // =========================================================================
  // SHEET 1: Tong_Hop_KPI (Bố cục chuẩn 9 cột A..I)
  // =========================================================================
  const summarySheet = workbook.addWorksheet('Tong_Hop_KPI', {
    views: [{ showGridLines: true }],
    pageSetup: landscapeA4PageSetup,
  });

  const summaryColCount = 9;
  summarySheet.mergeCells(1, 1, 1, summaryColCount);
  const s1Title = summarySheet.getCell(1, 1);
  s1Title.value = `BÁO CÁO GIỜ CÔNG PHÒNG KỸ THUẬT (${periodTitle})`;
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

  // --- Phần A: A. TỔNG HỢP QUỸ GIỜ CÔNG TOÀN BỘ PHẬN (4 cột A..D) ---
  let rowIdx = 4;
  summarySheet.mergeCells(rowIdx, 1, rowIdx, 4);
  const secATitle = summarySheet.getCell(rowIdx, 1);
  secATitle.value = 'A. TỔNG HỢP QUỸ GIỜ CÔNG TOÀN BỘ PHẬN';
  secATitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  secATitle.alignment = { horizontal: 'left', vertical: 'middle' };
  summarySheet.getRow(rowIdx).height = 22;
  rowIdx += 1;

  const secAHeaders = [
    '항목\nHạng mục',
    '목표\nMục tiêu',
    '실제 (시간/h)\nThực tế (h)',
    '실제 (%)\nThực tế %',
  ];
  const secAHeaderRow = summarySheet.getRow(rowIdx);
  secAHeaderRow.height = 34;
  secAHeaders.forEach((header, idx) => {
    const cell = secAHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: idx === 0 ? 'left' : 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
  rowIdx += 1; // rowIdx = 6

  const hasOverallHours = overall.totalHours > 0;
  const adminHoursNum = roundTo(overall.adminHours, 1);
  const ot150HoursNum = roundTo(overall.ot150Hours, 1);
  const ot200HoursNum = roundTo(overall.ot200Hours, 1);
  const totalHoursNum = roundTo(adminHoursNum + ot150HoursNum + ot200HoursNum, 1);

  const sectionARows: Array<{
    label: string;
    target: string;
    hoursValue: ExcelJS.CellValue;
    pctValue: ExcelJS.CellValue;
    isAlert: boolean;
    isTotal: boolean;
  }> = [
    {
      label: '총 행정 근무 시간\nTổng số giờ làm việc Hành chính',
      target: `>= ${formatKpiNumberVN(activeThresholds.adminMinPct, 1)}%`,
      hoursValue: adminHoursNum,
      pctValue: { formula: 'IF($C$9>0,C6/$C$9,0)', result: toExcelPct(overall.adminPct) },
      isAlert: hasOverallHours && overall.adminAlert,
      isTotal: false,
    },
    {
      label: '연장근무 (특근)\nTăng ca 150%',
      target: `<= ${formatKpiNumberVN(activeThresholds.ot150MaxPct, 1)}%`,
      hoursValue: ot150HoursNum,
      pctValue: { formula: 'IF($C$9>0,C7/$C$9,0)', result: toExcelPct(overall.ot150Pct) },
      isAlert: hasOverallHours && overall.ot150Alert,
      isTotal: false,
    },
    {
      label: '연장근무 (특근)\nTăng ca 200%',
      target: `<= ${formatKpiNumberVN(activeThresholds.ot200MaxPct, 1)}%`,
      hoursValue: ot200HoursNum,
      pctValue: { formula: 'IF($C$9>0,C8/$C$9,0)', result: toExcelPct(overall.ot200Pct) },
      isAlert: hasOverallHours && overall.ot200Alert,
      isTotal: false,
    },
    {
      label: '총 근무 시간\nTổng số giờ làm việc',
      target: '100%',
      hoursValue: { formula: 'SUM(C6:C8)', result: totalHoursNum },
      pctValue: { formula: 'IF(C9>0,SUM(D6:D8),0)', result: totalHoursNum > 0 ? 1 : 0 },
      isAlert: false,
      isTotal: true,
    },
  ];

  sectionARows.forEach((item) => {
    const row = summarySheet.getRow(rowIdx);
    row.height = 32;

    const c1 = row.getCell(1);
    c1.value = item.label;

    const c2 = row.getCell(2);
    c2.value = item.target;

    const c3 = row.getCell(3);
    c3.value = item.hoursValue;
    c3.numFmt = HOURS_NUM_FMT;

    const c4 = row.getCell(4);
    c4.value = item.pctValue;
    c4.numFmt = PCT_NUM_FMT;

    for (let col = 1; col <= 4; col += 1) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      if (item.isTotal) {
        cell.fill = TOTAL_FILL;
      }
      cell.alignment = {
        horizontal: col === 1 ? 'left' : col === 2 ? 'center' : 'right',
        vertical: 'middle',
        wrapText: col === 1,
      };
      const highlightRed = item.isAlert && col >= 2;
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: Boolean(item.isTotal || highlightRed),
        color: { argb: highlightRed ? ALERT_RED_ARGB : TEXT_DARK_ARGB },
      };
    }

    rowIdx += 1;
  });

  summarySheet.getRow(rowIdx).height = 10;
  rowIdx += 1;

  // --- Phần B: B. CHI TIẾT QUỸ GIỜ THEO TỪNG NHÓM (9 cột A..I) ---
  summarySheet.mergeCells(rowIdx, 1, rowIdx, summaryColCount);
  const secBTitle = summarySheet.getCell(rowIdx, 1);
  secBTitle.value = 'B. CHI TIẾT QUỸ GIỜ THEO TỪNG NHÓM';
  secBTitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  secBTitle.alignment = { horizontal: 'left', vertical: 'middle' };
  summarySheet.getRow(rowIdx).height = 22;
  rowIdx += 1;

  const deptHeaders = [
    'Nhóm',
    'Nhân sự',
    'Hành chính',
    'Tỷ lệ HC (%)',
    'TC 150% (h)',
    'Tỷ lệ 150% (%)',
    'TC 200% (h)',
    'Tỷ lệ 200% (%)',
    'Tổng quy đổi (h)',
  ];
  const deptHeaderRow = summarySheet.getRow(rowIdx);
  deptHeaderRow.height = 26;
  deptHeaders.forEach((header, idx) => {
    const cell = deptHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: idx === 0 ? 'left' : 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
  rowIdx += 1;

  const deptStartRow = rowIdx;
  let deptCountSum = 0;
  let deptAdminSum = 0;
  let deptOt150Sum = 0;
  let deptOt200Sum = 0;
  let deptTotalSum = 0;

  byDepartment.forEach((dept, dIdx) => {
    const r = rowIdx;
    const row = summarySheet.getRow(r);
    row.height = 22;
    const isZebra = dIdx % 2 === 1;
    const deptHasHours = dept.totalHours > 0;
    const adminLow = deptHasHours && dept.adminAlert;
    const ot150High = deptHasHours && dept.ot150Alert;
    const ot200High = deptHasHours && dept.ot200Alert;

    const adminVal = roundTo(dept.adminHours, 1);
    const ot150Val = roundTo(dept.ot150Hours, 1);
    const ot200Val = roundTo(dept.ot200Hours, 1);
    const rowTotalVal = roundTo(adminVal + ot150Val + ot200Val, 1);

    deptCountSum += dept.employeeCount;
    deptAdminSum += adminVal;
    deptOt150Sum += ot150Val;
    deptOt200Sum += ot200Val;
    deptTotalSum += rowTotalVal;

    row.getCell(1).value = dept.label;
    row.getCell(2).value = dept.employeeCount;
    row.getCell(3).value = adminVal;
    row.getCell(4).value = {
      formula: `IF(I${r}>0,C${r}/I${r},0)`,
      result: toExcelPct(dept.adminPct),
    };
    row.getCell(5).value = ot150Val;
    row.getCell(6).value = {
      formula: `IF(I${r}>0,E${r}/I${r},0)`,
      result: toExcelPct(dept.ot150Pct),
    };
    row.getCell(7).value = ot200Val;
    row.getCell(8).value = {
      formula: `IF(I${r}>0,G${r}/I${r},0)`,
      result: toExcelPct(dept.ot200Pct),
    };
    row.getCell(9).value = {
      formula: `C${r}+E${r}+G${r}`,
      result: rowTotalVal,
    };

    row.getCell(2).numFmt = INT_NUM_FMT;
    [3, 5, 7, 9].forEach((c) => {
      row.getCell(c).numFmt = HOURS_NUM_FMT;
    });
    [4, 6, 8].forEach((c) => {
      row.getCell(c).numFmt = PCT_NUM_FMT;
    });

    for (let col = 1; col <= summaryColCount; col += 1) {
      const cell = row.getCell(col);
      cell.border = THIN_BORDER;
      if (isZebra) {
        cell.fill = ZEBRA_FILL;
      }
      cell.alignment = {
        horizontal: col === 1 ? 'left' : col === 2 ? 'center' : 'right',
        vertical: 'middle',
      };

      const isCellRed =
        (adminLow && (col === 3 || col === 4)) ||
        (ot150High && (col === 5 || col === 6)) ||
        (ot200High && (col === 7 || col === 8));

      cell.font = {
        name: 'Arial',
        size: 10,
        bold: col === 1 || col === 9 || isCellRed,
        color: {
          argb: isCellRed
            ? ALERT_RED_ARGB
            : col === 9
              ? BRAND_NAVY_ARGB
              : TEXT_DARK_ARGB,
        },
      };
    }

    rowIdx += 1;
  });

  const deptEndRow = rowIdx - 1;
  const totalRowIdx = rowIdx;
  const totalRow = summarySheet.getRow(totalRowIdx);
  totalRow.height = 24;

  totalRow.getCell(1).value = 'TOTAL';
  if (byDepartment.length > 0) {
    totalRow.getCell(2).value = {
      formula: `SUM(B${deptStartRow}:B${deptEndRow})`,
      result: deptCountSum,
    };
    totalRow.getCell(3).value = {
      formula: `SUM(C${deptStartRow}:C${deptEndRow})`,
      result: roundTo(deptAdminSum, 1),
    };
    totalRow.getCell(4).value = {
      formula: `IF(I${totalRowIdx}>0,C${totalRowIdx}/I${totalRowIdx},0)`,
      result: toExcelPct(overall.adminPct),
    };
    totalRow.getCell(5).value = {
      formula: `SUM(E${deptStartRow}:E${deptEndRow})`,
      result: roundTo(deptOt150Sum, 1),
    };
    totalRow.getCell(6).value = {
      formula: `IF(I${totalRowIdx}>0,E${totalRowIdx}/I${totalRowIdx},0)`,
      result: toExcelPct(overall.ot150Pct),
    };
    totalRow.getCell(7).value = {
      formula: `SUM(G${deptStartRow}:G${deptEndRow})`,
      result: roundTo(deptOt200Sum, 1),
    };
    totalRow.getCell(8).value = {
      formula: `IF(I${totalRowIdx}>0,G${totalRowIdx}/I${totalRowIdx},0)`,
      result: toExcelPct(overall.ot200Pct),
    };
    totalRow.getCell(9).value = {
      formula: `SUM(I${deptStartRow}:I${deptEndRow})`,
      result: roundTo(deptTotalSum, 1),
    };
  } else {
    totalRow.getCell(2).value = 0;
    totalRow.getCell(3).value = 0;
    totalRow.getCell(4).value = 0;
    totalRow.getCell(5).value = 0;
    totalRow.getCell(6).value = 0;
    totalRow.getCell(7).value = 0;
    totalRow.getCell(8).value = 0;
    totalRow.getCell(9).value = 0;
  }

  totalRow.getCell(2).numFmt = INT_NUM_FMT;
  [3, 5, 7, 9].forEach((c) => {
    totalRow.getCell(c).numFmt = HOURS_NUM_FMT;
  });
  [4, 6, 8].forEach((c) => {
    totalRow.getCell(c).numFmt = PCT_NUM_FMT;
  });

  for (let col = 1; col <= summaryColCount; col += 1) {
    const cell = totalRow.getCell(col);
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: col === 1 ? 'left' : col === 2 ? 'center' : 'right',
      vertical: 'middle',
    };
    cell.font = {
      name: 'Arial',
      size: 10,
      bold: true,
      color: { argb: BRAND_NAVY_ARGB },
    };
  }

  const summaryColWidths = [34, 14, 16, 15, 15, 14, 15, 14, 18];
  summaryColWidths.forEach((w, idx) => {
    summarySheet.getColumn(idx + 1).width = w;
  });

  // =========================================================================
  // SHEET 2: Chi_Tiet_Nhan_Su (Bố cục chuẩn 9 cột chi tiết từng nhân sự)
  // =========================================================================
  const empColCount = 9;
  const empHeaderRowNumber = 4;
  const empSheet = workbook.addWorksheet('Chi_Tiet_Nhan_Su', {
    views: [{ state: 'frozen', ySplit: empHeaderRowNumber, showGridLines: true }],
    pageSetup: landscapeA4PageSetup,
  });

  empSheet.mergeCells(1, 1, 1, empColCount);
  const empTitle = empSheet.getCell(1, 1);
  empTitle.value = `CHI TIẾT GIỜ CÔNG TỪNG NHÂN SỰ (${periodTitle})`;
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
    'Hành chính',
    'TC 150% (h)',
    'TC 200% (h)',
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
      horizontal: idx === 0 ? 'center' : idx <= 3 || idx === 8 ? 'left' : 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  const empStartRow = empHeaderRowNumber + 1;
  let empRowIdx = empStartRow;
  let empCount = 0;
  let empAdminSum = 0;
  let empOt150Sum = 0;
  let empOt200Sum = 0;
  let empTotalSum = 0;

  byDepartment.forEach((dept) => {
    const sortedEmployees = [...dept.employees].sort(
      (a, b) => b.totalHours - a.totalHours || a.employeeCode.localeCompare(b.employeeCode)
    );

    sortedEmployees.forEach((emp) => {
      const r = empRowIdx;
      const row = empSheet.getRow(r);
      row.height = 21;
      const isZebra = empCount % 2 === 1;
      empCount += 1;

      const adminVal = roundTo(emp.adminHours, 1);
      const ot150Val = roundTo(emp.ot150Hours, 1);
      const ot200Val = roundTo(emp.ot200Hours, 1);
      const totalVal = roundTo(adminVal + ot150Val + ot200Val, 1);

      empAdminSum += adminVal;
      empOt150Sum += ot150Val;
      empOt200Sum += ot200Val;
      empTotalSum += totalVal;

      const noteText = emp.detailSummary ? emp.detailSummary : 'Đủ công chuẩn';

      row.getCell(1).value = emp.employeeCode;
      row.getCell(2).value = emp.fullName;
      row.getCell(3).value = emp.department || dept.label;
      row.getCell(4).value = emp.position;
      row.getCell(5).value = adminVal;
      row.getCell(6).value = ot150Val;
      row.getCell(7).value = ot200Val;
      row.getCell(8).value = {
        formula: `E${r}+F${r}+G${r}`,
        result: totalVal,
      };
      row.getCell(9).value = noteText;

      [5, 6, 7, 8].forEach((c) => {
        row.getCell(c).numFmt = HOURS_NUM_FMT;
      });

      for (let col = 1; col <= empColCount; col += 1) {
        const cell = row.getCell(col);
        cell.border = THIN_BORDER;
        if (isZebra) {
          cell.fill = ZEBRA_FILL;
        }
        cell.alignment = {
          horizontal: col === 1 ? 'center' : col <= 4 || col === 9 ? 'left' : 'right',
          vertical: 'middle',
        };
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: col === 8,
          color: {
            argb:
              col === 8
                ? BRAND_NAVY_ARGB
                : col === 9 && !emp.detailSummary
                  ? TEXT_MUTED_ARGB
                  : TEXT_DARK_ARGB,
          },
        };
      }

      empRowIdx += 1;
    });
  });

  const empEndRow = empRowIdx - 1;
  const lastDataRow = Math.max(empHeaderRowNumber, empEndRow);
  empSheet.autoFilter = {
    from: { row: empHeaderRowNumber, column: 1 },
    to: { row: lastDataRow, column: empColCount },
  };

  // Dòng TOTAL cuối Sheet 2
  const empTotalRow = empSheet.getRow(empRowIdx);
  empTotalRow.height = 24;

  empTotalRow.getCell(1).value = 'TOTAL';
  empTotalRow.getCell(2).value = `${empCount} nhân sự`;
  empTotalRow.getCell(3).value = '';
  empTotalRow.getCell(4).value = '';
  if (empCount > 0) {
    empTotalRow.getCell(5).value = {
      formula: `SUM(E${empStartRow}:E${empEndRow})`,
      result: roundTo(empAdminSum, 1),
    };
    empTotalRow.getCell(6).value = {
      formula: `SUM(F${empStartRow}:F${empEndRow})`,
      result: roundTo(empOt150Sum, 1),
    };
    empTotalRow.getCell(7).value = {
      formula: `SUM(G${empStartRow}:G${empEndRow})`,
      result: roundTo(empOt200Sum, 1),
    };
    empTotalRow.getCell(8).value = {
      formula: `SUM(H${empStartRow}:H${empEndRow})`,
      result: roundTo(empTotalSum, 1),
    };
  } else {
    empTotalRow.getCell(5).value = 0;
    empTotalRow.getCell(6).value = 0;
    empTotalRow.getCell(7).value = 0;
    empTotalRow.getCell(8).value = 0;
  }
  empTotalRow.getCell(9).value = '';

  [5, 6, 7, 8].forEach((c) => {
    empTotalRow.getCell(c).numFmt = HOURS_NUM_FMT;
  });

  for (let col = 1; col <= empColCount; col += 1) {
    const cell = empTotalRow.getCell(col);
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: col === 1 ? 'center' : col <= 4 || col === 9 ? 'left' : 'right',
      vertical: 'middle',
    };
    cell.font = {
      name: 'Arial',
      size: 10,
      bold: true,
      color: { argb: BRAND_NAVY_ARGB },
    };
  }

  [12, 24, 16, 20, 15, 15, 15, 18, 34].forEach((w, idx) => {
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
