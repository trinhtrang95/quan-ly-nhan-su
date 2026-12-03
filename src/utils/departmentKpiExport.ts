import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import {
  formatKpiNumberVN,
  KpiPeriodMode,
  WorkHoursAllocationResult,
  WorkHoursThresholds,
} from './departmentKpiLogic';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF14539E' },
};

export async function exportDepartmentKpiToExcel(params: {
  periodMode: KpiPeriodMode;
  periodLabel: string;
  departmentFilter: string;
  thresholds: WorkHoursThresholds;
  allocation: WorkHoursAllocationResult;
}): Promise<void> {
  const { periodLabel, departmentFilter, thresholds, allocation } = params;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'HR Pro';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('KPI_Bo_Phan', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const colCount = 15;
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = `BÁO CÁO QUỸ GIỜ QUY ĐỔI & ĐỊNH MỨC TĂNG CA (${periodLabel.toUpperCase()})`;
  titleCell.font = {
    name: 'Arial',
    size: 13,
    bold: true,
    color: { argb: 'FF14539E' },
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(2, 1, 2, colCount);
  const subCell = sheet.getCell(2, 1);
  const cutoffNote = allocation.effectiveAdminEndDate
    ? `Tính đến hết: ${allocation.effectiveAdminEndDate.split('-').reverse().join('/')}`
    : 'Chưa có ngày hoàn tất';
  subCell.value = `Nhóm: ${
    departmentFilter === 'ALL' ? 'Tất cả nhóm' : departmentFilter
  }  •  Kỳ: ${allocation.startDate.split('-').reverse().join('/')} → ${allocation.endDate
    .split('-')
    .reverse()
    .join('/')}  •  ${cutoffNote}  •  Tổng nhân sự: ${allocation.overall.employeeCount}`;
  subCell.font = {
    name: 'Arial',
    size: 10,
    italic: true,
    color: { argb: 'FF475569' },
  };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  let rowIdx = 4;

  // Block A: 4 Summary KPI metrics
  sheet.mergeCells(rowIdx, 1, rowIdx, 4);
  const blockATitle = sheet.getCell(rowIdx, 1);
  blockATitle.value = 'A. TỔNG HỢP QUỸ GIỜ QUY ĐỔI BỘ PHẬN (HỆ SỐ 1.0 / 1.5 / 2.0)';
  blockATitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF14539E' } };
  rowIdx += 1;

  const blockAHeaders = ['Loại hình làm việc', 'Mục tiêu', 'Giờ quy đổi (h)', 'Tỷ lệ (%)'];
  const headerARow = sheet.getRow(rowIdx);
  headerARow.height = 22;
  blockAHeaders.forEach((h, i) => {
    const c = headerARow.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = HEADER_FILL;
    c.alignment = { horizontal: i === 0 ? 'left' : 'center', vertical: 'middle' };
    c.border = THIN_BORDER;
  });
  rowIdx += 1;

  const { overall } = allocation;
  const summaryThresholds = allocation.activeThresholds || thresholds;
  const workRows = [
    {
      name: `Giờ Hành chính 100% (T2–T7 • Trừ KL/CĐ ${formatKpiNumberVN(
        overall.unpaidRegimeDeductedHours,
        1
      )}h, bù ${formatKpiNumberVN(overall.lateOtOffsetHours, 1)}h muộn–OT)`,
      target: `>= ${summaryThresholds.adminMinPct}%`,
      hours: formatKpiNumberVN(overall.adminHours, 1),
      pct: `${formatKpiNumberVN(overall.adminPct, 1)}%`,
      alert: overall.adminAlert,
    },
    {
      name: `Tăng ca 150% (Gốc: ${formatKpiNumberVN(overall.ot150RawHours, 1)}h × 1.5)`,
      target: `<= ${summaryThresholds.ot150MaxPct}%`,
      hours: formatKpiNumberVN(overall.ot150Hours, 1),
      pct: `${formatKpiNumberVN(overall.ot150Pct, 1)}%`,
      alert: overall.ot150Alert,
    },
    {
      name: `Tăng ca 200% (Gốc: ${formatKpiNumberVN(overall.ot200RawHours, 1)}h × 2.0)`,
      target: `<= ${summaryThresholds.ot200MaxPct}%`,
      hours: formatKpiNumberVN(overall.ot200Hours, 1),
      pct: `${formatKpiNumberVN(overall.ot200Pct, 1)}%`,
      alert: overall.ot200Alert,
    },
    {
      name: 'Tổng quỹ giờ quy đổi (Hệ số 1.0 / 1.5 / 2.0)',
      target: '100%',
      hours: formatKpiNumberVN(overall.totalHours, 1),
      pct: '100%',
      alert: false,
      isTotal: true,
    },
  ];

  workRows.forEach((wr) => {
    const r = sheet.getRow(rowIdx);
    r.height = 20;
    const vals = [wr.name, wr.target, wr.hours, wr.pct];
    vals.forEach((v, i) => {
      const c = r.getCell(i + 1);
      c.value = v;
      c.border = THIN_BORDER;
      c.alignment = { horizontal: i === 0 ? 'left' : 'center', vertical: 'middle' };
      c.font = {
        name: 'Arial',
        size: 10,
        bold: Boolean(wr.isTotal || (wr.alert && i >= 1)),
        color: { argb: wr.alert && i >= 1 ? 'FFDC2626' : 'FF0F172A' },
      };
      if (wr.isTotal) {
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFEFF6FF' },
        };
      }
    });
    rowIdx += 1;
  });

  rowIdx += 1;

  // Block B: Main 8-group breakdown table
  sheet.mergeCells(rowIdx, 1, rowIdx, colCount);
  const blockBTitle = sheet.getCell(rowIdx, 1);
  blockBTitle.value = `B. CHI TIẾT QUỸ GIỜ QUY ĐỔI THEO TỪNG NHÓM — ${periodLabel.toUpperCase()}`;
  blockBTitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF14539E' } };
  rowIdx += 1;

  const deptHeaders = [
    'Nhóm',
    'Nhân sự',
    'Hành chính (×1.0)',
    'Tỷ lệ HC (%)',
    'Trừ KL/CĐ (h)',
    'Bù muộn–OT (h)',
    'TC 150% gốc (h)',
    'TC 150% quy đổi (h)',
    'Tỷ lệ 150% (%)',
    'TC 200% gốc (h)',
    'TC 200% quy đổi (h)',
    'Tỷ lệ 200% (%)',
    'Tổng quy đổi (h)',
    'Hạn mức OT 150% còn lại (h)',
    'Hạn mức OT 200% còn lại (h)',
  ];
  const deptHeaderRow = sheet.getRow(rowIdx);
  deptHeaderRow.height = 26;
  deptHeaders.forEach((h, i) => {
    const c = deptHeaderRow.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = HEADER_FILL;
    c.alignment = { horizontal: i === 0 ? 'left' : 'center', vertical: 'middle', wrapText: true };
    c.border = THIN_BORDER;
  });
  rowIdx += 1;

  allocation.byDepartment.forEach((dept) => {
    const r = sheet.getRow(rowIdx);
    r.height = 22;
    const vals = [
      dept.label,
      dept.employeeCount,
      dept.adminHours,
      `${formatKpiNumberVN(dept.adminPct, 1)}%`,
      dept.unpaidRegimeDeductedHours,
      dept.lateOtOffsetHours,
      dept.ot150RawHours,
      dept.ot150Hours,
      `${formatKpiNumberVN(dept.ot150Pct, 1)}%`,
      dept.ot200RawHours,
      dept.ot200Hours,
      `${formatKpiNumberVN(dept.ot200Pct, 1)}%`,
      dept.totalHours,
      dept.ot150RemainingRawHours,
      dept.ot200RemainingRawHours,
    ];
    vals.forEach((v, i) => {
      const c = r.getCell(i + 1);
      c.value = v;
      c.border = THIN_BORDER;
      c.alignment = { horizontal: i === 0 ? 'left' : 'center', vertical: 'middle' };
      const isAlertCol =
        (i === 2 || i === 3) && dept.adminAlert
          ? true
          : (i === 7 || i === 8) && dept.ot150Alert
            ? true
            : (i === 10 || i === 11) && dept.ot200Alert
              ? true
              : (i === 13 && dept.ot150RemainingRawHours < 0) ||
                (i === 14 && dept.ot200RemainingRawHours < 0);
      c.font = {
        name: 'Arial',
        size: 9.5,
        bold: i === 0 || i === 12 || isAlertCol,
        color: {
          argb: isAlertCol ? 'FFDC2626' : i === 12 ? 'FF14539E' : 'FF0F172A',
        },
      };
    });
    rowIdx += 1;
  });

  // Overall total row
  const totalDeptRow = sheet.getRow(rowIdx);
  totalDeptRow.height = 24;
  const totalVals = [
    'TỔNG CỘNG BỘ PHẬN',
    overall.employeeCount,
    overall.adminHours,
    `${formatKpiNumberVN(overall.adminPct, 1)}%`,
    overall.unpaidRegimeDeductedHours,
    overall.lateOtOffsetHours,
    overall.ot150RawHours,
    overall.ot150Hours,
    `${formatKpiNumberVN(overall.ot150Pct, 1)}%`,
    overall.ot200RawHours,
    overall.ot200Hours,
    `${formatKpiNumberVN(overall.ot200Pct, 1)}%`,
    overall.totalHours,
    overall.ot150RemainingRawHours,
    overall.ot200RemainingRawHours,
  ];
  totalVals.forEach((v, i) => {
    const c = totalDeptRow.getCell(i + 1);
    c.value = v;
    c.border = THIN_BORDER;
    c.alignment = { horizontal: i === 0 ? 'left' : 'center', vertical: 'middle' };
    c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF14539E' } };
    c.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEFF6FF' },
    };
  });

  const colWidths = [20, 10, 15, 13, 13, 13, 14, 16, 13, 14, 16, 13, 16, 18, 18];
  colWidths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  // Sheet 2: Employee-level breakdown
  const empSheet = workbook.addWorksheet('Chi_Tiet_Nhan_Su', {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  empSheet.mergeCells(1, 1, 1, 11);
  const empTitle = empSheet.getCell(1, 1);
  empTitle.value = `CHI TIẾT QUỸ GIỜ TỪNG NHÂN SỰ — ${periodLabel.toUpperCase()}`;
  empTitle.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF14539E' } };
  empTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  empSheet.getRow(1).height = 24;

  const empHeaders = [
    'Nhóm',
    'Mã NV',
    'Họ tên',
    'Chức vụ',
    'Hành chính (h)',
    'TC 150% gốc (h)',
    'TC 150% quy đổi (h)',
    'TC 200% gốc (h)',
    'TC 200% quy đổi (h)',
    'Tổng quy đổi (h)',
    'Chi tiết nghỉ / bù giờ',
  ];
  const empHRow = empSheet.getRow(3);
  empHRow.height = 24;
  empHeaders.forEach((h, i) => {
    const c = empHRow.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = HEADER_FILL;
    c.alignment = {
      horizontal: i <= 3 || i === 10 ? 'left' : 'center',
      vertical: 'middle',
    };
    c.border = THIN_BORDER;
  });

  let empRowIdx = 4;
  allocation.byDepartment.forEach((dept) => {
    dept.employees.forEach((emp) => {
      const r = empSheet.getRow(empRowIdx);
      r.height = 20;
      const vals = [
        dept.label,
        emp.employeeCode,
        emp.fullName,
        emp.position,
        emp.adminHours,
        emp.ot150RawHours,
        emp.ot150Hours,
        emp.ot200RawHours,
        emp.ot200Hours,
        emp.totalHours,
        emp.detailSummary || 'Đủ công chuẩn',
      ];
      vals.forEach((v, i) => {
        const c = r.getCell(i + 1);
        c.value = v;
        c.border = THIN_BORDER;
        c.alignment = {
          horizontal: i <= 3 || i === 10 ? 'left' : 'center',
          vertical: 'middle',
        };
        c.font = {
          name: 'Arial',
          size: 9.5,
          bold: i === 9,
          color: { argb: i === 9 ? 'FF14539E' : 'FF0F172A' },
        };
      });
      empRowIdx += 1;
    });
  });

  [16, 11, 24, 20, 14, 14, 16, 14, 16, 15, 32].forEach((w, idx) => {
    empSheet.getColumn(idx + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safePeriod = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  saveAs(blob, `KPI_Bo_Phan_${safePeriod}.xlsx`);
}
