import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import {
  formatKpiNumberVN,
  KpiAnnualRow,
  KpiEvaluationRow,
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
  categoryName: string;
  periodMode: KpiPeriodMode;
  periodLabel: string;
  departmentFilter: string;
  subjectLabel: string;
  thresholds: WorkHoursThresholds;
  allocation: WorkHoursAllocationResult;
  evaluationRows: KpiEvaluationRow[];
  annualRows: KpiAnnualRow[];
  year: number;
}): Promise<void> {
  const {
    categoryName,
    periodMode,
    periodLabel,
    departmentFilter,
    subjectLabel,
    thresholds,
    allocation,
    evaluationRows,
    annualRows,
    year,
  } = params;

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

  const colCount = periodMode === 'year' ? 17 : 8;
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = `BÁO CÁO KPI BỘ PHẬN — ${categoryName.toUpperCase()} (${periodLabel})`;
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
  subCell.value = `Nhóm: ${
    departmentFilter === 'ALL' ? 'Tất cả nhóm' : departmentFilter
  }  •  Đối tượng: ${subjectLabel}  •  Phạm vi: ${allocation.startDate} → ${allocation.endDate}`;
  subCell.font = {
    name: 'Arial',
    size: 10,
    italic: true,
    color: { argb: 'FF475569' },
  };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  let rowIdx = 4;

  // Block A: Work Hours Allocation (Salary-converted 1.0 / 1.5 / 2.0)
  sheet.mergeCells(rowIdx, 1, rowIdx, 4);
  const blockATitle = sheet.getCell(rowIdx, 1);
  blockATitle.value = 'A. PHÂN BỔ QUỸ GIỜ QUY ĐỔI (100% ×1.0 / 150% ×1.5 / 200% ×2.0)';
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
  const workRows = [
    {
      name: `Giờ Hành chính 100% (T2–T7 • Trừ KL/CĐ, bù ${formatKpiNumberVN(overall.lateOtOffsetHours, 1)}h muộn–OT)`,
      target: `>= ${thresholds.adminMinPct}%`,
      hours: formatKpiNumberVN(overall.adminHours, 1),
      pct: `${formatKpiNumberVN(overall.adminPct, 1)}%`,
      alert: overall.adminAlert,
    },
    {
      name: `Tăng ca 150% (Gốc: ${formatKpiNumberVN(overall.ot150RawHours, 1)}h × 1.5)`,
      target: `<= ${thresholds.ot150MaxPct}%`,
      hours: formatKpiNumberVN(overall.ot150Hours, 1),
      pct: `${formatKpiNumberVN(overall.ot150Pct, 1)}%`,
      alert: overall.ot150Alert,
    },
    {
      name: `Tăng ca 200% (Gốc: ${formatKpiNumberVN(overall.ot200RawHours, 1)}h × 2.0)`,
      target: `<= ${thresholds.ot200MaxPct}%`,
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

  // Block B: Evaluation or 12-Month Matrix
  sheet.mergeCells(rowIdx, 1, rowIdx, colCount);
  const blockBTitle = sheet.getCell(rowIdx, 1);
  blockBTitle.value =
    periodMode === 'year'
      ? `B. THEO DÕI KPI CẢ NĂM ${year} (T1 → T12)`
      : `B. BẢNG ĐÁNH GIÁ CHỈ TIÊU KPI — ${periodLabel.toUpperCase()}`;
  blockBTitle.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF14539E' } };
  rowIdx += 1;

  if (periodMode === 'year') {
    const headers = [
      'Nhóm KPI',
      'Hạng mục chỉ tiêu',
      ...Array.from({ length: 12 }, (_, idx) => `T${idx + 1}`),
      'TB/Lũy kế năm',
      'Mục tiêu năm',
      'Đánh giá',
    ];
    const hRow = sheet.getRow(rowIdx);
    hRow.height = 24;
    headers.forEach((h, i) => {
      const c = hRow.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = HEADER_FILL;
      c.alignment = { horizontal: i <= 1 ? 'left' : 'center', vertical: 'middle' };
      c.border = THIN_BORDER;
    });
    rowIdx += 1;

    annualRows.forEach((ar) => {
      const r = sheet.getRow(rowIdx);
      r.height = 24;
      const vals: (string | number)[] = [
        ar.item.category_name,
        `${ar.item.title_vi}${ar.item.title_kr ? `\n${ar.item.title_kr}` : ''}`,
      ];
      for (let m = 1; m <= 12; m += 1) {
        const cellVal = ar.months[m]?.actualValue;
        vals.push(
          cellVal !== null && cellVal !== undefined
            ? `${formatKpiNumberVN(cellVal, 1)}${ar.item.unit}`
            : '—'
        );
      }
      vals.push(
        ar.annualActual !== null
          ? `${formatKpiNumberVN(ar.annualActual, 1)}${ar.item.unit}`
          : '—'
      );
      vals.push(`${ar.item.operator} ${formatKpiNumberVN(ar.item.target_value, 1)}${ar.item.unit}`);
      vals.push(ar.annualGrade || '—');

      vals.forEach((v, i) => {
        const c = r.getCell(i + 1);
        c.value = v;
        c.border = THIN_BORDER;
        c.alignment = {
          horizontal: i === 1 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: true,
        };
        c.font = { name: 'Arial', size: 9, bold: i === vals.length - 1 };
      });
      rowIdx += 1;
    });

    sheet.getColumn(1).width = 18;
    sheet.getColumn(2).width = 36;
    for (let i = 3; i <= 14; i += 1) sheet.getColumn(i).width = 8;
    sheet.getColumn(15).width = 14;
    sheet.getColumn(16).width = 13;
    sheet.getColumn(17).width = 10;
  } else {
    const headers = [
      'Nhóm KPI',
      'Hạng mục chỉ tiêu',
      'Kế hoạch thực hiện',
      'Đơn vị',
      'Trọng số',
      'Mục tiêu chung',
      'Thực tế',
      'Đánh giá',
    ];
    const hRow = sheet.getRow(rowIdx);
    hRow.height = 24;
    headers.forEach((h, i) => {
      const c = hRow.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = HEADER_FILL;
      c.alignment = {
        horizontal: i === 1 || i === 2 ? 'left' : 'center',
        vertical: 'middle',
      };
      c.border = THIN_BORDER;
    });
    rowIdx += 1;

    let totalWeight = 0;
    evaluationRows.forEach((er) => {
      totalWeight += er.item.weight;
      const r = sheet.getRow(rowIdx);
      r.height = 28;
      const vals = [
        er.item.category_name,
        `${er.item.title_vi}${er.item.title_kr ? `\n${er.item.title_kr}` : ''}`,
        `${er.item.plan_vi}${er.item.plan_kr ? `\n${er.item.plan_kr}` : ''}`,
        er.item.unit,
        er.item.weight,
        `${er.item.operator} ${formatKpiNumberVN(er.item.target_value, 1)}${er.item.unit}`,
        er.actualValue !== null
          ? `${formatKpiNumberVN(er.actualValue, 1)}${er.item.unit}`
          : '—',
        er.grade || '—',
      ];
      vals.forEach((v, i) => {
        const c = r.getCell(i + 1);
        c.value = v;
        c.border = THIN_BORDER;
        c.alignment = {
          horizontal: i === 1 || i === 2 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: true,
        };
        c.font = {
          name: 'Arial',
          size: 9.5,
          bold: i === 0 || i === 7,
        };
        if (i === 0) {
          c.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFEF9C3' },
          };
        }
      });
      rowIdx += 1;
    });

    const totalRow = sheet.getRow(rowIdx);
    totalRow.height = 22;
    totalRow.getCell(1).value = 'Tổng cộng';
    totalRow.getCell(5).value = totalWeight;
    for (let i = 1; i <= 8; i += 1) {
      const c = totalRow.getCell(i);
      c.border = THIN_BORDER;
      c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF14539E' } };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEFF6FF' },
      };
      c.alignment = { horizontal: i === 5 ? 'center' : 'left', vertical: 'middle' };
    }

    sheet.getColumn(1).width = 18;
    sheet.getColumn(2).width = 38;
    sheet.getColumn(3).width = 38;
    sheet.getColumn(4).width = 10;
    sheet.getColumn(5).width = 11;
    sheet.getColumn(6).width = 15;
    sheet.getColumn(7).width = 13;
    sheet.getColumn(8).width = 11;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safePeriod = periodLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  saveAs(blob, `KPI_Bo_Phan_${safePeriod}.xlsx`);
}
