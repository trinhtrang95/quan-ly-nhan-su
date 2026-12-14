import ExcelJS from 'exceljs';
import { Employee } from '../types/hr';
import {
  formatKpiNumberVN,
  getPeriodDateRange,
  KpiPeriodMode,
  WorkHoursAllocationResult,
  WorkHoursBreakdownRow,
  WorkHoursThresholds,
} from './departmentKpiLogic';
import { OvertimeFormWithItems } from './overtimeFormsService';
import {
  calculateDateRangeOvertimeReport,
  calculateMonthlyOvertimeReport,
  formatOvertimeHoursVN,
  OvertimeMonthlyReportResult,
  parseIsoDateParts,
} from './overtimeReportService';

export interface DepartmentKpiExportParams {
  periodMode: KpiPeriodMode;
  periodLabel: string;
  selectedYear?: number;
  selectedMonth?: number;
  selectedWeek?: number;
  departmentFilter: string;
  thresholds: WorkHoursThresholds;
  allocation: WorkHoursAllocationResult;
  employees?: Employee[];
  overtimeForms?: OvertimeFormWithItems[];
  overtimeReport?: OvertimeMonthlyReportResult;
  chartPngBase64?: string;
}

export interface ExcelChartBoxLayout {
  width: number;
  height: number;
  colTotalPx: number;
  rowTotalPx: number;
  marginPx: number;
  tlCol: number;
  tlRow: number;
}

const CHART_MARGIN_PX = 4;
const EMU_PER_PIXEL_AT_96_DPI = 9525;
const CHART_RETINA_SCALE = 2;
const CHART_COLOR_ADMIN = '#1D4ED8';
const CHART_COLOR_OT150 = '#F59E0B';
const CHART_COLOR_OT200 = '#E11D48';

const BRAND_NAVY_ARGB = 'FF004494';
const TOTAL_ROW_FILL_ARGB = 'FFE8EEF5';
const ALERT_RED_ARGB = 'FFDC2626';
const TEXT_DARK_ARGB = 'FF0F172A';
const TEXT_MUTED_ARGB = 'FF475569';
const ZEBRA_FILL_ARGB = 'FFF8FAFC';

const INT_NUM_FMT = '#,##0';
const HOURS_NUM_FMT = '#,##0.0';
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

function formatIsoToDDMM(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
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

function buildPeriodTitle(params: DepartmentKpiExportParams): string {
  const { periodMode, periodLabel, allocation } = params;
  const trimmed = periodLabel.trim();
  if (periodMode === 'week') {
    const { week } = resolvePeriodParts(params);
    if (trimmed.includes('(') && trimmed.includes(')')) {
      return trimmed.toUpperCase();
    }
    const startDDMM = formatIsoToDDMM(allocation.startDate);
    const endDDMM = formatIsoToDDMM(allocation.endDate);
    if (startDDMM && endDDMM) {
      return `TUẦN ${week} (${startDDMM} – ${endDDMM})`;
    }
  }
  return trimmed.toUpperCase();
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

function normalizeGroupKey(name?: string | null): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function mapDepartmentExportDisplayName(rawName: string): string {
  const key = normalizeGroupKey(rawName);
  if (key === 'bao tri') {
    return '유지보수Bảo trì (ME)';
  }
  if (key === 'van phong') {
    return '사무실 Văn phòng\n(IOT, 16949, ISO, QMS, U1, Motorfan, v.v.)';
  }
  if (key === 'quan ly chung') {
    return '종합 관리 quản lý chung';
  }
  return rawName;
}

export function mapDepartmentShortBilingualName(rawName: string): string {
  const key = normalizeGroupKey(rawName);
  if (key === 'bao tri') {
    return '유지보수 Bảo trì (ME)';
  }
  if (key === 'van phong') {
    return '사무실 Văn phòng';
  }
  if (key === 'quan ly chung') {
    return '종합 관리 Quản lý chung';
  }
  return rawName;
}

export function mapPositionExportDisplayName(rawPosition?: string | null): string {
  const clean = (rawPosition || '').trim();
  const key = normalizeGroupKey(clean);
  if (key === 'nhan vien') {
    return '사원 / Nhân viên';
  }
  if (key === 'pho nhom') {
    return '부조장 / Phó nhóm';
  }
  if (key === 'truong nhom') {
    return '조장 / Trưởng nhóm';
  }
  if (key === 'pho phong') {
    return '부팀장 / Phó phòng';
  }
  if (key === 'truong phong') {
    return '팀장 / Trưởng phòng';
  }
  return clean;
}

const EXPORT_GROUP_PRIORITY: Record<string, number> = {
  'bao tri': 0,
  'jig/auto 2': 1,
  pe: 2,
  'auto 1': 3,
  st: 4,
  'van phong': 5,
  'quan ly chung': 7,
};

export function sortDepartmentsForExport(
  byDepartment: WorkHoursBreakdownRow[]
): WorkHoursBreakdownRow[] {
  return byDepartment
    .map((dept, index) => ({
      dept,
      index,
      priority: EXPORT_GROUP_PRIORITY[normalizeGroupKey(dept.label)] ?? 6,
    }))
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
    .map((entry) => entry.dept);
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
  return `그룹 / Nhóm: ${groupText}  •  기간 / Kỳ: ${rangeText}  •  기준일 / Tính đến hết: ${cutoffText}  •  총 인원 / Tổng nhân sự: ${allocation.overall.employeeCount}`;
}

export function excelColWidthToPixels(charWidth?: number): number {
  const w = Number.isFinite(charWidth) && (charWidth ?? 0) > 0 ? (charWidth as number) : 8.43;
  return Math.floor(w * 7 + 5);
}

export function excelRowHeightToPixels(points?: number): number {
  const pt = Number.isFinite(points) && (points ?? 0) > 0 ? (points as number) : 15;
  return (pt * 96) / 72;
}

export function computeSummaryChartBox(
  worksheet: ExcelJS.Worksheet,
  marginPx = CHART_MARGIN_PX
): ExcelChartBoxLayout {
  let colTotalPx = 0;
  for (let c = 5; c <= 9; c += 1) {
    colTotalPx += excelColWidthToPixels(worksheet.getColumn(c).width);
  }

  let rowTotalPt = 0;
  for (let r = 4; r <= 10; r += 1) {
    const h = worksheet.getRow(r).height;
    rowTotalPt += Number.isFinite(h) && (h ?? 0) > 0 ? (h as number) : 15;
  }
  const rowTotalPx = Math.round(excelRowHeightToPixels(rowTotalPt));

  const width = Math.max(200, colTotalPx - marginPx * 2);
  const height = Math.max(120, rowTotalPx - marginPx * 2);

  // ExcelJS Anchor converts fractional col/row offsets using (width*10000) / (height*10000) EMU
  const colEWidth = worksheet.getColumn(5).width || 15;
  const row4Height = worksheet.getRow(4).height || 22;
  const marginEmu = marginPx * EMU_PER_PIXEL_AT_96_DPI;

  return {
    width,
    height,
    colTotalPx,
    rowTotalPx,
    marginPx,
    tlCol: 4 + (marginEmu + 0.5) / (colEWidth * 10000),
    tlRow: 3 + (marginEmu + 0.5) / (row4Height * 10000),
  };
}

export function resolveChartSegmentLabel(
  segWidthPx: number,
  pct: number,
  hours: number
): string | null {
  if (!Number.isFinite(pct) || pct <= 0 || segWidthPx < 32) {
    return null;
  }
  const pctStr = `${formatKpiNumberVN(pct, 1)}%`;
  if (segWidthPx >= 75) {
    return `${pctStr} (${formatKpiNumberVN(hours, 1)}h)`;
  }
  return pctStr;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}${ellipsis}`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}${ellipsis}`;
}

export function renderDepartmentKpiChartPngBase64(
  byDepartment: WorkHoursBreakdownRow[],
  box: Pick<ExcelChartBoxLayout, 'width' | 'height'>
): string | null {
  if (typeof document === 'undefined') return null;

  const { width, height } = box;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * CHART_RETINA_SCALE);
  canvas.height = Math.round(height * CHART_RETINA_SCALE);

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(CHART_RETINA_SCALE, CHART_RETINA_SCALE);

  const fontFamily = 'Arial, "Segoe UI", system-ui, -apple-system, sans-serif';

  // White card background with crisp subtle border
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, 0.5, 0.5, width - 1, height - 1, 6);
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  ctx.stroke();

  const padX = 12;
  const padTop = 8;
  const headerBottomY = padTop + 33;

  // Title (top line)
  ctx.font = `700 10px ${fontFamily}`;
  ctx.fillStyle = '#004494';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    '그룹별 근무시간 비율 분포 / PHÂN BỐ TỶ LỆ QUỸ GIỜ THEO NHÓM',
    padX,
    padTop + 8
  );

  // Legend (second header line so bilingual title & bilingual legend never collide)
  const legendItems = [
    { label: '행정 / Hành chính', color: CHART_COLOR_ADMIN },
    { label: '연장 150% / TC 150%', color: CHART_COLOR_OT150 },
    { label: '연장 200% / TC 200%', color: CHART_COLOR_OT200 },
  ];
  ctx.font = `600 9.5px ${fontFamily}`;
  const squareSize = 8;
  const squareLabelGap = 4;
  const itemGap = 14;

  const itemWidths = legendItems.map(
    (item) => squareSize + squareLabelGap + ctx.measureText(item.label).width
  );

  let legendX = padX;
  const legendCenterY = padTop + 23;

  legendItems.forEach((item, idx) => {
    ctx.fillStyle = item.color;
    drawRoundedRectPath(ctx, legendX, legendCenterY - squareSize / 2, squareSize, squareSize, 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.label, legendX + squareSize + squareLabelGap, legendCenterY);

    legendX += itemWidths[idx] + itemGap;
  });

  // Hairline divider under header
  ctx.beginPath();
  ctx.moveTo(padX, headerBottomY);
  ctx.lineTo(width - padX, headerBottomY);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  const rowsTop = headerBottomY + 5;
  const rowsBottom = height - 7;
  const availH = Math.max(40, rowsBottom - rowsTop);

  if (byDepartment.length === 0) {
    ctx.font = `400 11px ${fontFamily}`;
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Chưa có dữ liệu tỷ lệ theo nhóm', width / 2, rowsTop + availH / 2);
    return canvas.toDataURL('image/png');
  }

  const orderedDepartments = sortDepartmentsForExport(byDepartment);
  const chartLabels = orderedDepartments.map((dept) =>
    mapDepartmentShortBilingualName(dept.label)
  );

  const count = orderedDepartments.length;
  const rowPitch = Math.min(28, availH / count);
  const barH = Math.max(12, Math.min(20, Math.floor(rowPitch * 0.74)));
  const blockH = rowPitch * count;
  const startY = rowsTop + (availH - blockH) / 2;

  ctx.font = `700 10.5px ${fontFamily}`;
  const measuredMaxLabelW = chartLabels.reduce(
    (maxW, label) => Math.max(maxW, ctx.measureText(label).width),
    0
  );
  const labelColW = Math.min(185, Math.max(145, Math.ceil(measuredMaxLabelW) + 4));
  const labelBarGap = 10;
  const barX = padX + labelColW + labelBarGap;
  const barW = Math.max(120, width - padX - barX);

  orderedDepartments.forEach((dept, idx) => {
    const rowCenterY = startY + idx * rowPitch + rowPitch / 2;
    const barY = Math.round(rowCenterY - barH / 2);

    // Group label (right-aligned for clean axis alignment against bar)
    ctx.font = `700 10.5px ${fontFamily}`;
    ctx.fillStyle = '#1E293B';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const labelText = truncateCanvasText(ctx, chartLabels[idx], labelColW);
    ctx.fillText(labelText, padX + labelColW, rowCenterY);

    // Bar track
    ctx.save();
    drawRoundedRectPath(ctx, barX, barY, barW, barH, 4);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
    ctx.clip();

    if (dept.totalHours > 0) {
      const r100 = dept.adminHours > 0 ? dept.adminHours / dept.totalHours : 0;
      const r150 = dept.ot150Hours > 0 ? dept.ot150Hours / dept.totalHours : 0;
      const r200 = dept.ot200Hours > 0 ? dept.ot200Hours / dept.totalHours : 0;

      const w100 = r100 * barW;
      const w150 = r200 === 0 && r150 > 0 ? Math.max(0, barW - w100) : r150 * barW;
      const w200 = r200 > 0 ? Math.max(0, barW - w100 - w150) : 0;

      const segments = [
        {
          w: w100,
          color: CHART_COLOR_ADMIN,
          pct: dept.adminPct,
          hours: dept.adminHours,
        },
        {
          w: w150,
          color: CHART_COLOR_OT150,
          pct: dept.ot150Pct,
          hours: dept.ot150Hours,
        },
        {
          w: w200,
          color: CHART_COLOR_OT200,
          pct: dept.ot200Pct,
          hours: dept.ot200Hours,
        },
      ].filter((seg) => seg.w > 0.05);

      let cursorX = barX;
      segments.forEach((seg, segIdx) => {
        ctx.fillStyle = seg.color;
        ctx.fillRect(cursorX, barY, seg.w + 0.5, barH);

        if (segIdx > 0) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.fillRect(cursorX, barY, 1, barH);
        }

        const primaryLabel = resolveChartSegmentLabel(seg.w, seg.pct, seg.hours);
        if (primaryLabel) {
          const fontSize = barH <= 14 ? 8.5 : 9.5;
          ctx.font = `700 ${fontSize}px ${fontFamily}`;
          let textToDraw: string | null = primaryLabel;

          // If full "59,4% (384h)" is wider than narrow ~75px segment, safely fall back to short "59,4%"
          if (ctx.measureText(textToDraw).width > seg.w - 6) {
            const shortLabel = `${formatKpiNumberVN(seg.pct, 1)}%`;
            textToDraw =
              ctx.measureText(shortLabel).width <= seg.w - 4 ? shortLabel : null;
          }

          if (textToDraw) {
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(textToDraw, cursorX + seg.w / 2, rowCenterY + 0.5);
          }
        }

        cursorX += seg.w;
      });
    } else {
      ctx.font = `400 9.5px ${fontFamily}`;
      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Chưa phát sinh giờ', barX + barW / 2, rowCenterY);
    }

    ctx.restore();

    if (dept.totalHours <= 0) {
      drawRoundedRectPath(ctx, barX + 0.5, barY + 0.5, barW - 1, barH - 1, 4);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  });

  return canvas.toDataURL('image/png');
}

export async function buildDepartmentKpiWorkbook(
  params: DepartmentKpiExportParams
): Promise<ExcelJS.Workbook> {
  const { thresholds, allocation } = params;
  const { overall, byDepartment } = allocation;
  const activeThresholds = allocation.activeThresholds || thresholds;
  const periodTitle = buildPeriodTitle(params);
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
  // SHEET 1: KPI 종합 (Bố cục chuẩn 9 cột A..I, song ngữ Hàn – Việt)
  // =========================================================================
  const summarySheet = workbook.addWorksheet('KPI 종합', {
    views: [{ showGridLines: true }],
    pageSetup: landscapeA4PageSetup,
  });

  const summaryColCount = 9;
  summarySheet.mergeCells(1, 1, 1, summaryColCount);
  const s1Title = summarySheet.getCell(1, 1);
  s1Title.value = `기술부서 근무시간 보고서 / BÁO CÁO GIỜ CÔNG PHÒNG KỸ THUẬT (${periodTitle})`;
  s1Title.font = { name: 'Arial', size: 14, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  s1Title.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(1).height = 30;

  summarySheet.mergeCells(2, 1, 2, summaryColCount);
  const s1Subtitle = summarySheet.getCell(2, 1);
  s1Subtitle.value = subtitleText;
  s1Subtitle.font = { name: 'Arial', size: 10, italic: true, color: { argb: TEXT_MUTED_ARGB } };
  s1Subtitle.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(2).height = 22;

  summarySheet.getRow(3).height = 8;

  // --- Bảng A: Tổng hợp quỹ giờ công toàn bộ phận (Vùng A4:D9) ---
  let rowIdx = 4;
  summarySheet.mergeCells(rowIdx, 1, rowIdx, 4);
  const secATitle = summarySheet.getCell(rowIdx, 1);
  secATitle.value = 'A. 전 부서 총 근무시간 집계 / Tổng hợp quỹ giờ công toàn bộ phận';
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
  secAHeaderRow.height = 36;
  secAHeaders.forEach((header, idx) => {
    const cell = secAHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: 'center',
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
      pctValue: { formula: 'SUM(D6:D8)', result: totalHoursNum > 0 ? 1 : 0 },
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

  summarySheet.getRow(rowIdx).height = 12;
  rowIdx += 1; // rowIdx = 11

  // --- Bảng B: Chi tiết quỹ giờ theo từng nhóm (9 cột A..I) ---
  summarySheet.mergeCells(rowIdx, 1, rowIdx, summaryColCount);
  const secBTitle = summarySheet.getCell(rowIdx, 1);
  secBTitle.value = 'B. 그룹별 근무시간 상세 내역 / Chi tiết quỹ giờ theo từng nhóm';
  secBTitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  secBTitle.alignment = { horizontal: 'left', vertical: 'middle' };
  summarySheet.getRow(rowIdx).height = 22;
  rowIdx += 1;

  const deptHeaders = [
    '그룹\nNhóm',
    '인원\nNhân sự',
    '행정\nHành chính',
    '행정 비율(%)\nTỷ lệ HC (%)',
    'TC 150% (h)',
    'Tỷ lệ 150% (%)',
    'TC 200% (h)',
    'Tỷ lệ 200% (%)',
    '환산 총 시간(h)\nTổng quy đổi (h)',
  ];
  const deptHeaderRow = summarySheet.getRow(rowIdx);
  deptHeaderRow.height = 36;
  deptHeaders.forEach((header, idx) => {
    const cell = deptHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });
  rowIdx += 1;

  const sortedDepartments = sortDepartmentsForExport(byDepartment);
  const deptStartRow = rowIdx;
  let deptCountSum = 0;
  let deptAdminSum = 0;
  let deptOt150Sum = 0;
  let deptOt200Sum = 0;
  let deptTotalSum = 0;

  sortedDepartments.forEach((dept, dIdx) => {
    const r = rowIdx;
    const row = summarySheet.getRow(r);
    const displayLabel = mapDepartmentExportDisplayName(dept.label);
    const hasMultilineLabel = displayLabel.includes('\n');
    row.height = hasMultilineLabel ? 38 : 22;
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

    row.getCell(1).value = displayLabel;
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
        wrapText: col === 1,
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
  if (sortedDepartments.length > 0) {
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

  const summaryColWidths = [48, 15, 17, 17, 15, 15, 15, 15, 20];
  summaryColWidths.forEach((w, idx) => {
    summarySheet.getColumn(idx + 1).width = w;
  });

  // Nhúng biểu đồ thanh chồng ngang 100% (2x Retina) vào vùng E4:I10 bên phải Bảng A
  const chartBox = computeSummaryChartBox(summarySheet);
  const chartBase64 =
    params.chartPngBase64 ?? renderDepartmentKpiChartPngBase64(sortedDepartments, chartBox);
  if (chartBase64) {
    const cleanBase64 = chartBase64.includes(',')
      ? chartBase64.slice(chartBase64.indexOf(',') + 1)
      : chartBase64;
    const imageId = workbook.addImage({
      base64: cleanBase64,
      extension: 'png',
    });
    summarySheet.addImage(imageId, {
      tl: { col: chartBox.tlCol, row: chartBox.tlRow },
      ext: { width: chartBox.width, height: chartBox.height },
      editAs: 'oneCell',
    });
  }

  // =========================================================================
  // SHEET 2: 인원별 상세 내역 (Bố cục chuẩn 8 cột chi tiết từng nhân sự)
  // =========================================================================
  const empColCount = 8;
  const empHeaderRowNumber = 4;
  const empSheet = workbook.addWorksheet('인원별 상세 내역', {
    views: [{ state: 'frozen', ySplit: empHeaderRowNumber, showGridLines: true }],
    pageSetup: landscapeA4PageSetup,
  });

  empSheet.mergeCells(1, 1, 1, empColCount);
  const empTitle = empSheet.getCell(1, 1);
  empTitle.value = `인원별 근무시간 상세 내역 / CHI TIẾT GIỜ CÔNG TỪNG NHÂN SỰ (${periodTitle})`;
  empTitle.font = { name: 'Arial', size: 14, bold: true, color: { argb: BRAND_NAVY_ARGB } };
  empTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  empSheet.getRow(1).height = 30;

  empSheet.mergeCells(2, 1, 2, empColCount);
  const empSub = empSheet.getCell(2, 1);
  empSub.value = subtitleText;
  empSub.font = { name: 'Arial', size: 10, italic: true, color: { argb: TEXT_MUTED_ARGB } };
  empSub.alignment = { horizontal: 'center', vertical: 'middle' };
  empSheet.getRow(2).height = 22;

  empSheet.getRow(3).height = 8;

  const empHeaders = [
    '사원번호\nMã NV',
    '성명\nHọ tên',
    '그룹 / Nhóm',
    '행정\nHành chính',
    'TC 150% (h)',
    'TC 200% (h)',
    '환산 총 시간(h)\nTổng quy đổi (h)',
    '비고\nGhi chú',
  ];
  const empHeaderRow = empSheet.getRow(empHeaderRowNumber);
  empHeaderRow.height = 36;
  empHeaders.forEach((header, idx) => {
    const cell = empHeaderRow.getCell(idx + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = {
      horizontal: 'center',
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

  sortedDepartments.forEach((dept) => {
    const sortedEmployees = [...dept.employees].sort(
      (a, b) => b.totalHours - a.totalHours || a.employeeCode.localeCompare(b.employeeCode)
    );

    sortedEmployees.forEach((emp) => {
      const r = empRowIdx;
      const row = empSheet.getRow(r);
      row.height = 22;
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
      row.getCell(3).value = mapDepartmentShortBilingualName(emp.department || dept.label);
      row.getCell(4).value = adminVal;
      row.getCell(5).value = ot150Val;
      row.getCell(6).value = ot200Val;
      row.getCell(7).value = {
        formula: `D${r}+E${r}+F${r}`,
        result: totalVal,
      };
      row.getCell(8).value = noteText;

      [4, 5, 6, 7].forEach((c) => {
        row.getCell(c).numFmt = HOURS_NUM_FMT;
      });

      for (let col = 1; col <= empColCount; col += 1) {
        const cell = row.getCell(col);
        cell.border = THIN_BORDER;
        if (isZebra) {
          cell.fill = ZEBRA_FILL;
        }
        cell.alignment = {
          horizontal: col === 1 ? 'center' : col <= 3 || col === 8 ? 'left' : 'right',
          vertical: 'middle',
        };
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: col === 7,
          color: {
            argb:
              col === 7
                ? BRAND_NAVY_ARGB
                : col === 8 && !emp.detailSummary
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
  if (empCount > 0) {
    empTotalRow.getCell(4).value = {
      formula: `SUM(D${empStartRow}:D${empEndRow})`,
      result: roundTo(empAdminSum, 1),
    };
    empTotalRow.getCell(5).value = {
      formula: `SUM(E${empStartRow}:E${empEndRow})`,
      result: roundTo(empOt150Sum, 1),
    };
    empTotalRow.getCell(6).value = {
      formula: `SUM(F${empStartRow}:F${empEndRow})`,
      result: roundTo(empOt200Sum, 1),
    };
    empTotalRow.getCell(7).value = {
      formula: `SUM(G${empStartRow}:G${empEndRow})`,
      result: roundTo(empTotalSum, 1),
    };
  } else {
    empTotalRow.getCell(4).value = 0;
    empTotalRow.getCell(5).value = 0;
    empTotalRow.getCell(6).value = 0;
    empTotalRow.getCell(7).value = 0;
  }
  empTotalRow.getCell(8).value = '';

  [4, 5, 6, 7].forEach((c) => {
    empTotalRow.getCell(c).numFmt = HOURS_NUM_FMT;
  });

  for (let col = 1; col <= empColCount; col += 1) {
    const cell = empTotalRow.getCell(col);
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = {
      horizontal: col === 1 ? 'center' : col <= 3 || col === 8 ? 'left' : 'right',
      vertical: 'middle',
    };
    cell.font = {
      name: 'Arial',
      size: 10,
      bold: true,
      color: { argb: BRAND_NAVY_ARGB },
    };
  }

  [14, 26, 26, 16, 15, 15, 20, 36].forEach((w, idx) => {
    empSheet.getColumn(idx + 1).width = w;
  });

  // =========================================================================
  // SHEET 3: 연장근무 시간 상세 내역 (Đồng bộ theo đúng kỳ báo cáo đang chọn)
  // =========================================================================
  appendOvertimeDetailSheet(workbook, params, landscapeA4PageSetup, periodTitle);

  return workbook;
}

function colNumberToExcelLetter(colNumber: number): string {
  let n = colNumber;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

function resolveOvertimeSheetTargetMonth(params: DepartmentKpiExportParams): {
  year: number;
  month: number;
} {
  if (params.overtimeReport) {
    return {
      year: params.overtimeReport.year,
      month: params.overtimeReport.month,
    };
  }
  if (params.periodMode === 'month') {
    const { year, month } = resolvePeriodParts(params);
    return { year, month };
  }
  if (params.periodMode === 'week') {
    const candidateIso =
      params.allocation.effectiveAdminEndDate ||
      params.allocation.endDate ||
      params.allocation.startDate;
    const parsed = parseIsoDateParts(candidateIso);
    if (parsed) {
      return { year: parsed.year, month: parsed.month };
    }
  }
  const { year, month } = resolvePeriodParts(params);
  return { year, month };
}

function buildFallbackEmployeesFromAllocation(
  allocation: WorkHoursAllocationResult
): Employee[] {
  const seen = new Set<string>();
  const out: Employee[] = [];
  for (const dept of allocation.byDepartment || []) {
    for (const emp of dept.employees || []) {
      const key = emp.employeeId || emp.employeeCode;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: emp.employeeId || key,
        employeeCode: emp.employeeCode || '',
        fullName: emp.fullName || '',
        dob: '',
        gender: 'Nam',
        cccd: '',
        phone: '',
        address: '',
        department: emp.department || dept.label,
        position: emp.position || 'Nhân viên',
        joinDate: '2020-01-01',
        standardAnnualLeave: 12,
        status: 'Đang làm việc',
        avatarUrl: '',
      });
    }
  }
  return out;
}

function isWeekendDayInMonth(year: number, month: number, day: number): boolean {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 || dow === 6;
}

function isWeekendIsoDate(isoDate: string): boolean {
  const parsed = parseIsoDateParts(isoDate);
  if (!parsed) return false;
  const dow = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
  return dow === 0 || dow === 6;
}

const WEEKDAY_VN_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

function formatWeeklyColumnHeader(isoDate: string): string {
  const parsed = parseIsoDateParts(isoDate);
  if (!parsed) return isoDate;
  const dow = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
  const weekday = WEEKDAY_VN_LABELS[dow] ?? '';
  return `${weekday}\n${formatIsoToDDMM(isoDate)}`;
}

function appendOvertimeDetailSheet(
  workbook: ExcelJS.Workbook,
  params: DepartmentKpiExportParams,
  landscapeA4PageSetup: Partial<ExcelJS.PageSetup>,
  periodTitle?: string
): void {
  const { periodMode, departmentFilter, allocation } = params;
  const resolvedEmployees =
    params.employees && params.employees.length > 0
      ? params.employees
      : buildFallbackEmployeesFromAllocation(allocation);
  const forms = params.overtimeForms ?? [];

  const isAnnualSummary = periodMode === 'year' && !params.overtimeReport;
  const isWeeklyPeriod = periodMode === 'week' && !params.overtimeReport;
  const { year: targetYear, month: targetMonth } =
    resolveOvertimeSheetTargetMonth(params);

  interface OvertimeMatrixColumn {
    header: string | number;
    key: string | number;
    isWeekend: boolean;
  }

  interface OvertimeMatrixRow {
    stt: number;
    employeeCode: string;
    fullName: string;
    department: string;
    totalHours: number;
    values: Record<string | number, number>;
  }

  let columns: OvertimeMatrixColumn[] = [];
  let matrixRows: OvertimeMatrixRow[] = [];
  let colTotals: Record<string | number, number> = {};
  let grandTotalHours = 0;
  let activeMemberCount = 0;
  let periodBadgeText = '';
  let titleSuffix = '';

  if (isAnnualSummary) {
    const year = resolvePeriodParts(params).year;
    titleSuffix = periodTitle || `NĂM ${year}`;
    periodBadgeText = `Năm ${year}`;
    columns = Array.from({ length: 12 }, (_, idx) => ({
      header: `T${idx + 1}`,
      key: idx + 1,
      isWeekend: false,
    }));

    const memberMap = new Map<string, OvertimeMatrixRow>();
    const memberOrder: string[] = [];

    for (let m = 1; m <= 12; m += 1) {
      const monthly = calculateMonthlyOvertimeReport({
        employees: resolvedEmployees,
        forms,
        year,
        month: m,
        departmentFilter,
      });
      colTotals[m] = roundTo(monthly.grandTotalHours, 2);
      grandTotalHours = roundTo(grandTotalHours + monthly.grandTotalHours, 2);

      for (const r of monthly.rows) {
        const key = r.employeeId || r.employeeCode || r.fullName;
        let bucket = memberMap.get(key);
        if (!bucket) {
          bucket = {
            stt: memberOrder.length + 1,
            employeeCode: r.employeeCode,
            fullName: r.fullName,
            department: r.department,
            totalHours: 0,
            values: {},
          };
          memberMap.set(key, bucket);
          memberOrder.push(key);
        }
        if (r.totalHours > 0) {
          bucket.values[m] = roundTo(r.totalHours, 2);
          bucket.totalHours = roundTo(bucket.totalHours + r.totalHours, 2);
        }
      }
    }

    matrixRows = memberOrder.map((k, idx) => {
      const row = memberMap.get(k)!;
      if (row.totalHours > 0) activeMemberCount += 1;
      return { ...row, stt: idx + 1 };
    });
  } else if (isWeeklyPeriod) {
    const { year, week } = resolvePeriodParts(params);
    const fallbackRange = getPeriodDateRange('week', year, week);
    const startDate = allocation.startDate || fallbackRange.startDate;
    const endDate = allocation.endDate || fallbackRange.endDate;

    const rangeReport = calculateDateRangeOvertimeReport({
      employees: resolvedEmployees,
      forms,
      startDate,
      endDate,
      departmentFilter,
    });

    titleSuffix = periodTitle || buildPeriodTitle(params);
    periodBadgeText = `${formatIsoToDDMMYYYY(rangeReport.startDate)} → ${formatIsoToDDMMYYYY(
      rangeReport.endDate
    )}`;
    columns = rangeReport.dates.map((isoDate) => ({
      header: formatWeeklyColumnHeader(isoDate),
      key: isoDate,
      isWeekend: isWeekendIsoDate(isoDate),
    }));
    matrixRows = rangeReport.rows.map((r) => ({
      stt: r.stt,
      employeeCode: r.employeeCode,
      fullName: r.fullName,
      department: r.department,
      totalHours: roundTo(r.totalHours, 2),
      values: r.dailyHours,
    }));
    colTotals = rangeReport.dailyTotals;
    grandTotalHours = roundTo(rangeReport.grandTotalHours, 2);
    activeMemberCount = rangeReport.activeMemberCount;
  } else {
    const report: OvertimeMonthlyReportResult =
      params.overtimeReport ??
      calculateMonthlyOvertimeReport({
        employees: resolvedEmployees,
        forms,
        year: targetYear,
        month: targetMonth,
        departmentFilter,
      });

    const monthStr = String(report.month).padStart(2, '0');
    titleSuffix =
      !params.overtimeReport && periodMode === 'month' && periodTitle
        ? periodTitle
        : `THÁNG ${monthStr}/${report.year}`;
    periodBadgeText = `Tháng ${monthStr}/${report.year}`;
    columns = Array.from({ length: report.daysInMonth }, (_, idx) => {
      const day = idx + 1;
      return {
        header: day,
        key: day,
        isWeekend: isWeekendDayInMonth(report.year, report.month, day),
      };
    });
    matrixRows = report.rows.map((r) => ({
      stt: r.stt,
      employeeCode: r.employeeCode,
      fullName: r.fullName,
      department: r.department,
      totalHours: roundTo(r.totalHours, 2),
      values: r.dailyHours,
    }));
    colTotals = report.dailyTotals;
    grandTotalHours = roundTo(report.grandTotalHours, 2);
    activeMemberCount = report.activeMemberCount;
  }

  const totalCols = 5 + columns.length;
  const lastColLetter = colNumberToExcelLetter(totalCols);
  const otHeaderRowNumber = 4;

  const otSheet = workbook.addWorksheet('연장근무 시간 상세 내역', {
    views: [
      {
        state: 'frozen',
        xSplit: 5,
        ySplit: otHeaderRowNumber,
        showGridLines: true,
      },
    ],
    pageSetup: landscapeA4PageSetup,
  });

  // Row 1: Title
  otSheet.mergeCells(1, 1, 1, totalCols);
  const otTitle = otSheet.getCell(1, 1);
  otTitle.value = `연장근무 시간 상세 내역 / CHI TIẾT GIỜ TĂNG CA (${titleSuffix})`;
  otTitle.font = {
    name: 'Arial',
    size: 14,
    bold: true,
    color: { argb: BRAND_NAVY_ARGB },
  };
  otTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  otSheet.getRow(1).height = 30;

  // Row 2: Subtitle
  const groupText =
    departmentFilter === 'ALL' ? 'Tất cả nhóm' : departmentFilter;
  otSheet.mergeCells(2, 1, 2, totalCols);
  const otSub = otSheet.getCell(2, 1);
  otSub.value = `그룹 / Nhóm: ${groupText}  •  기간 / Kỳ: ${periodBadgeText}  •  잔업 인원 / Có tăng ca: ${activeMemberCount}/${matrixRows.length} người  •  총 잔업 시간 / Tổng giờ tăng ca: ${formatOvertimeHoursVN(grandTotalHours, true)} giờ`;
  otSub.font = {
    name: 'Arial',
    size: 10,
    italic: true,
    color: { argb: TEXT_MUTED_ARGB },
  };
  otSub.alignment = { horizontal: 'center', vertical: 'middle' };
  otSheet.getRow(2).height = 22;

  otSheet.getRow(3).height = 8;

  // Row 4: Header
  const baseHeaders = [
    'STT',
    '사원번호\nMã NV',
    '성명\nHọ tên',
    '그룹 / Nhóm',
    '합계\nTổng',
  ];
  const otHeaderRow = otSheet.getRow(otHeaderRowNumber);
  otHeaderRow.height = 34;

  baseHeaders.forEach((headerText, idx) => {
    const cell = otHeaderRow.getCell(idx + 1);
    cell.value = headerText;
    cell.font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: idx === 4 ? 'FF0F3D75' : BRAND_NAVY_ARGB },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  columns.forEach((colDef, idx) => {
    const cell = otHeaderRow.getCell(6 + idx);
    cell.value = colDef.header;
    cell.font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: colDef.isWeekend ? 'FF1D63B8' : BRAND_NAVY_ARGB },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  // Data rows
  const otStartRow = otHeaderRowNumber + 1;
  const firstPeriodColLetter = colNumberToExcelLetter(6);

  matrixRows.forEach((row, idx) => {
    const r = otStartRow + idx;
    const excelRow = otSheet.getRow(r);
    excelRow.height = 20;
    const isZebra = idx % 2 === 1;
    const hasOtTotal = row.totalHours > 0;

    excelRow.getCell(1).value = row.stt;
    excelRow.getCell(2).value = row.employeeCode || '—';
    excelRow.getCell(3).value = row.fullName;
    excelRow.getCell(4).value = row.department
      ? mapDepartmentShortBilingualName(row.department)
      : '—';
    excelRow.getCell(5).value =
      columns.length > 0
        ? {
            formula: `SUM(${firstPeriodColLetter}${r}:${lastColLetter}${r})`,
            result: roundTo(row.totalHours, 2),
          }
        : roundTo(row.totalHours, 2);

    excelRow.getCell(1).numFmt = INT_NUM_FMT;
    excelRow.getCell(5).numFmt = '[=0]"—";General';

    for (let c = 1; c <= 5; c += 1) {
      const cell = excelRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.alignment = {
        horizontal: c === 3 || c === 4 ? 'left' : 'center',
        vertical: 'middle',
      };
      if (c === 5) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: {
            argb: hasOtTotal
              ? 'FFEFF6FF'
              : isZebra
                ? ZEBRA_FILL_ARGB
                : 'FFFFFFFF',
          },
        };
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: hasOtTotal,
          color: { argb: hasOtTotal ? BRAND_NAVY_ARGB : 'FF94A3B8' },
        };
      } else {
        if (isZebra) {
          cell.fill = ZEBRA_FILL;
        }
        cell.font = {
          name: 'Arial',
          size: 9.5,
          bold: false,
          color: { argb: c === 1 || c === 2 ? TEXT_MUTED_ARGB : TEXT_DARK_ARGB },
        };
      }
    }

    columns.forEach((colDef, cIdx) => {
      const val = roundTo(row.values[colDef.key] || 0, 2);
      const cell = excelRow.getCell(6 + cIdx);
      cell.value = val > 0 ? val : '';
      if (val > 0) {
        cell.numFmt = 'General';
      }
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.font = {
        name: 'Arial',
        size: 9.5,
        bold: val > 0,
        color: { argb: val > 0 ? BRAND_NAVY_ARGB : 'FF94A3B8' },
      };
      if (val > 0) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF0F7FF' },
        };
      } else if (colDef.isWeekend || isZebra) {
        cell.fill = ZEBRA_FILL;
      }
    });
  });

  const otEndRow = otStartRow + matrixRows.length - 1;
  const otLastDataRow = Math.max(otHeaderRowNumber, otEndRow);
  otSheet.autoFilter = {
    from: { row: otHeaderRowNumber, column: 1 },
    to: { row: otLastDataRow, column: totalCols },
  };

  // Footer Summary Row
  const footerRowIdx = otStartRow + matrixRows.length;
  const footerRow = otSheet.getRow(footerRowIdx);
  footerRow.height = 24;
  otSheet.mergeCells(footerRowIdx, 1, footerRowIdx, 4);

  const totalLabelCell = footerRow.getCell(1);
  totalLabelCell.value = '합계 (시간) / TỔNG CỘNG (GIỜ)';
  totalLabelCell.alignment = { horizontal: 'right', vertical: 'middle' };

  for (let c = 1; c <= 4; c += 1) {
    const cell = footerRow.getCell(c);
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    cell.font = {
      name: 'Arial',
      size: 10,
      bold: true,
      color: { argb: BRAND_NAVY_ARGB },
    };
  }

  const grandCell = footerRow.getCell(5);
  grandCell.value =
    matrixRows.length > 0
      ? {
          formula: `SUM(E${otStartRow}:E${otEndRow})`,
          result: grandTotalHours,
        }
      : 0;
  grandCell.numFmt = 'General';
  grandCell.fill = HEADER_FILL;
  grandCell.border = THIN_BORDER;
  grandCell.alignment = { horizontal: 'center', vertical: 'middle' };
  grandCell.font = {
    name: 'Arial',
    size: 10,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };

  columns.forEach((colDef, idx) => {
    const colNum = 6 + idx;
    const colLetter = colNumberToExcelLetter(colNum);
    const colSum = roundTo(colTotals[colDef.key] || 0, 2);
    const cell = footerRow.getCell(colNum);
    cell.value =
      matrixRows.length > 0
        ? {
            formula: `SUM(${colLetter}${otStartRow}:${colLetter}${otEndRow})`,
            result: colSum,
          }
        : 0;
    cell.numFmt = 'General';
    cell.fill = TOTAL_FILL;
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = {
      name: 'Arial',
      size: 9.5,
      bold: true,
      color: { argb: colSum > 0 ? BRAND_NAVY_ARGB : 'FF64748B' },
    };
  });

  // Column widths
  otSheet.getColumn(1).width = 6;
  otSheet.getColumn(2).width = 13;
  otSheet.getColumn(3).width = 25;
  otSheet.getColumn(4).width = 26;
  otSheet.getColumn(5).width = 10;
  const periodColWidth = isAnnualSummary ? 7.5 : isWeeklyPeriod ? 9.5 : 6.2;
  for (let i = 0; i < columns.length; i += 1) {
    otSheet.getColumn(6 + i).width = periodColWidth;
  }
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
