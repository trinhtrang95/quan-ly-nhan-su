import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  buildDepartmentKpiExportFileName,
  buildDepartmentKpiWorkbook,
  computeSummaryChartBox,
  resolveChartSegmentLabel,
} from './departmentKpiExport';
import {
  DEFAULT_WORK_HOURS_THRESHOLDS,
  WorkHoursAllocationResult,
} from './departmentKpiLogic';

function makeSampleAllocation(overrides?: Partial<WorkHoursAllocationResult>): WorkHoursAllocationResult {
  return {
    startDate: '2026-11-28',
    endDate: '2026-12-04',
    effectiveAdminEndDate: '2026-12-04',
    isOngoingPeriod: true,
    activeThresholds: { ...DEFAULT_WORK_HOURS_THRESHOLDS },
    bySubject: [],
    overall: {
      adminRawHours: 1564.5,
      adminHours: 1564.5,
      ot150RawHours: 235,
      ot150Hours: 352.5,
      ot200RawHours: 150,
      ot200Hours: 300,
      totalHours: 2217,
      adminPct: 70.6,
      ot150Pct: 15.9,
      ot200Pct: 13.5,
      compliancePct: 50,
      adminAlert: false,
      ot150Alert: false,
      ot200Alert: true,
      employeeCount: 4,
      fullPeriodStandardAdminHours: 1616,
      ot150BudgetRawHours: 497.2,
      ot200BudgetRawHours: 62.2,
      ot150RemainingRawHours: 262.2,
      ot200RemainingRawHours: -87.8,
      ot150BudgetUsedPct: 47.3,
      ot200BudgetUsedPct: 241.2,
      lateOtOffsetHours: 6,
      unpaidRegimeDeductedHours: 40,
    },
    byDepartment: [
      {
        key: 'bao tri',
        label: 'Bảo trì',
        thresholds: { ...DEFAULT_WORK_HOURS_THRESHOLDS },
        adminRawHours: 320,
        adminHours: 320,
        ot150RawHours: 60.5,
        ot150Hours: 90.8,
        ot200RawHours: 60,
        ot200Hours: 120,
        totalHours: 530.8,
        adminPct: 60.3,
        ot150Pct: 17.1,
        ot200Pct: 22.6,
        compliancePct: 0,
        adminAlert: true,
        ot150Alert: false,
        ot200Alert: true,
        employeeCount: 2,
        fullPeriodStandardAdminHours: 384,
        ot150BudgetRawHours: 118.2,
        ot200BudgetRawHours: 29.5,
        ot150RemainingRawHours: 57.7,
        ot200RemainingRawHours: -30.5,
        ot150BudgetUsedPct: 51.2,
        ot200BudgetUsedPct: 203.4,
        lateOtOffsetHours: 4,
        unpaidRegimeDeductedHours: 0,
        employees: [
          {
            employeeId: 'e1',
            employeeCode: 'NV001',
            fullName: 'Nguyễn Văn A',
            department: 'Bảo trì',
            position: 'Nhân viên',
            adminHours: 160,
            ot150RawHours: 20,
            ot150Hours: 30,
            ot200RawHours: 10,
            ot200Hours: 20,
            totalHours: 210,
            unpaidDeductedHours: 0,
            regimeDeductedHours: 0,
            unpaidRegimeDeductedHours: 0,
            lateRawHours: 0,
            lateOtOffsetHours: 0,
            lateUncompensatedHours: 0,
            detailSummary: '',
          },
          {
            employeeId: 'e2',
            employeeCode: 'NV002',
            fullName: 'Trần Văn B',
            department: 'Bảo trì',
            position: 'Trưởng nhóm',
            adminHours: 160,
            ot150RawHours: 40.5,
            ot150Hours: 60.8,
            ot200RawHours: 50,
            ot200Hours: 100,
            totalHours: 320.8,
            unpaidDeductedHours: 0,
            regimeDeductedHours: 0,
            unpaidRegimeDeductedHours: 0,
            lateRawHours: 4,
            lateOtOffsetHours: 4,
            lateUncompensatedHours: 0,
            detailSummary: 'Bù muộn–OT: 4h',
          },
        ],
      },
      {
        key: 'auto 1',
        label: 'AUTO 1',
        thresholds: { ...DEFAULT_WORK_HOURS_THRESHOLDS },
        adminRawHours: 1244.5,
        adminHours: 1244.5,
        ot150RawHours: 174.5,
        ot150Hours: 261.7,
        ot200RawHours: 90,
        ot200Hours: 180,
        totalHours: 1686.2,
        adminPct: 73.8,
        ot150Pct: 15.5,
        ot200Pct: 10.7,
        compliancePct: 50,
        adminAlert: false,
        ot150Alert: false,
        ot200Alert: true,
        employeeCount: 2,
        fullPeriodStandardAdminHours: 1232,
        ot150BudgetRawHours: 379,
        ot200BudgetRawHours: 32.7,
        ot150RemainingRawHours: 204.5,
        ot200RemainingRawHours: -57.3,
        ot150BudgetUsedPct: 46,
        ot200BudgetUsedPct: 275.2,
        lateOtOffsetHours: 2,
        unpaidRegimeDeductedHours: 40,
        employees: [
          {
            employeeId: 'e3',
            employeeCode: 'NV003',
            fullName: 'Lê Thị C',
            department: 'AUTO 1',
            position: 'Kỹ thuật viên',
            adminHours: 544.5,
            ot150RawHours: 74.5,
            ot150Hours: 111.7,
            ot200RawHours: 40,
            ot200Hours: 80,
            totalHours: 736.2,
            unpaidDeductedHours: 40,
            regimeDeductedHours: 0,
            unpaidRegimeDeductedHours: 40,
            lateRawHours: 2,
            lateOtOffsetHours: 2,
            lateUncompensatedHours: 0,
            detailSummary: 'Trừ KL: 40h • Bù muộn–OT: 2h',
          },
          {
            employeeId: 'e4',
            employeeCode: 'NV004',
            fullName: 'Phạm Văn D',
            department: 'AUTO 1',
            position: 'Kỹ thuật viên',
            adminHours: 700,
            ot150RawHours: 100,
            ot150Hours: 150,
            ot200RawHours: 50,
            ot200Hours: 100,
            totalHours: 950,
            unpaidDeductedHours: 0,
            regimeDeductedHours: 0,
            unpaidRegimeDeductedHours: 0,
            lateRawHours: 0,
            lateOtOffsetHours: 0,
            lateUncompensatedHours: 0,
            detailSummary: '',
          },
        ],
      },
    ],
    ...overrides,
  };
}

test('buildDepartmentKpiExportFileName formats week, month, and year filenames accurately', () => {
  const allocation = makeSampleAllocation();

  assert.equal(
    buildDepartmentKpiExportFileName({
      periodMode: 'week',
      periodLabel: 'Tuần 48 (28/11 – 04/12)',
      selectedYear: 2026,
      selectedWeek: 48,
      departmentFilter: 'ALL',
      thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
      allocation,
    }),
    'Bao_Cao_KPI_Bo_Phan_Tuan_48_2026.xlsx'
  );

  assert.equal(
    buildDepartmentKpiExportFileName({
      periodMode: 'month',
      periodLabel: 'Tháng 11/2026',
      selectedYear: 2026,
      selectedMonth: 11,
      departmentFilter: 'ALL',
      thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
      allocation,
    }),
    'Bao_Cao_KPI_Bo_Phan_Thang_11_2026.xlsx'
  );

  assert.equal(
    buildDepartmentKpiExportFileName({
      periodMode: 'year',
      periodLabel: 'Năm 2026',
      selectedYear: 2026,
      departmentFilter: 'ALL',
      thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
      allocation,
    }),
    'Bao_Cao_KPI_Bo_Phan_Nam_2026.xlsx'
  );
});

test('buildDepartmentKpiWorkbook stores genuine numbers, Excel formulas, numFmt codes, solid black borders, and 9-column layout', async () => {
  const allocation = makeSampleAllocation();
  const workbook = await buildDepartmentKpiWorkbook({
    periodMode: 'week',
    periodLabel: 'Tuần 48 (28/11 – 04/12)',
    selectedYear: 2026,
    selectedWeek: 48,
    departmentFilter: 'ALL',
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    allocation,
  });

  // --- Sheet 1: Tong_Hop_KPI ---
  const s1 = workbook.getWorksheet('Tong_Hop_KPI')!;
  assert.equal(s1.pageSetup.orientation, 'landscape');
  assert.equal(s1.pageSetup.fitToPage, true);
  assert.equal(s1.pageSetup.fitToWidth, 1);
  assert.equal(s1.pageSetup.fitToHeight, 0);

  assert.equal(
    s1.getCell(1, 1).value,
    'BÁO CÁO GIỜ CÔNG PHÒNG KỸ THUẬT (TUẦN 48 (28/11 – 04/12))'
  );
  assert.equal(
    s1.getCell(2, 1).value,
    'Nhóm: Tất cả nhóm  •  Kỳ: 28/11/2026 → 04/12/2026  •  Tính đến hết: 04/12/2026  •  Tổng nhân sự: 4'
  );

  // Section A numeric values, formulas, and numFmt
  assert.equal(typeof s1.getRow(6).getCell(3).value, 'number');
  assert.equal(s1.getRow(6).getCell(3).value, 1564.5);
  assert.equal(s1.getRow(6).getCell(3).numFmt, '#,##0.##');
  assert.equal(s1.getRow(6).getCell(4).formula, 'IF($C$9>0,C6/$C$9,0)');
  assert.equal(s1.getRow(6).getCell(4).result, 0.706);
  assert.equal(s1.getRow(6).getCell(4).numFmt, '0.0%');

  assert.equal(typeof s1.getRow(7).getCell(3).value, 'number');
  assert.equal(s1.getRow(7).getCell(3).value, 352.5);
  assert.equal(s1.getRow(7).getCell(4).formula, 'IF($C$9>0,C7/$C$9,0)');
  assert.equal(s1.getRow(7).getCell(4).result, 0.159);
  assert.equal(s1.getRow(7).getCell(4).numFmt, '0.0%');

  assert.equal(typeof s1.getRow(8).getCell(3).value, 'number');
  assert.equal(s1.getRow(8).getCell(3).value, 300);
  assert.equal(s1.getRow(8).getCell(4).formula, 'IF($C$9>0,C8/$C$9,0)');
  assert.equal(s1.getRow(8).getCell(4).result, 0.135);
  assert.equal(s1.getRow(8).getCell(3).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(8).getCell(4).font?.color?.argb, 'FFDC2626');

  assert.equal(s1.getRow(9).getCell(3).formula, 'SUM(C6:C8)');
  assert.equal(s1.getRow(9).getCell(3).result, 2217);
  assert.equal(s1.getRow(9).getCell(3).numFmt, '#,##0.##');
  assert.equal(s1.getRow(9).getCell(4).formula, 'IF(C9>0,SUM(D6:D8),0)');
  assert.equal(s1.getRow(9).getCell(4).result, 1);
  assert.equal(s1.getRow(9).getCell(4).numFmt, '0.0%');

  // Section B row 13 (Bảo trì)
  assert.equal(typeof s1.getRow(13).getCell(2).value, 'number');
  assert.equal(s1.getRow(13).getCell(2).value, 2);
  assert.equal(s1.getRow(13).getCell(2).numFmt, '#,##0');
  assert.equal(typeof s1.getRow(13).getCell(3).value, 'number');
  assert.equal(s1.getRow(13).getCell(3).value, 320);
  assert.equal(s1.getRow(13).getCell(3).numFmt, '#,##0.##');
  assert.equal(s1.getRow(13).getCell(4).formula, 'IF(I13>0,C13/I13,0)');
  assert.equal(s1.getRow(13).getCell(4).result, 0.603);
  assert.equal(s1.getRow(13).getCell(4).numFmt, '0.0%');
  assert.equal(typeof s1.getRow(13).getCell(5).value, 'number');
  assert.equal(s1.getRow(13).getCell(5).value, 90.8);
  assert.equal(s1.getRow(13).getCell(6).formula, 'IF(I13>0,E13/I13,0)');
  assert.equal(s1.getRow(13).getCell(6).result, 0.171);
  assert.equal(typeof s1.getRow(13).getCell(7).value, 'number');
  assert.equal(s1.getRow(13).getCell(7).value, 120);
  assert.equal(s1.getRow(13).getCell(8).formula, 'IF(I13>0,G13/I13,0)');
  assert.equal(s1.getRow(13).getCell(8).result, 0.226);
  assert.equal(s1.getRow(13).getCell(9).formula, 'C13+E13+G13');
  assert.equal(s1.getRow(13).getCell(9).result, 530.8);
  assert.equal(s1.getRow(13).getCell(9).numFmt, '#,##0.##');
  assert.equal(s1.getRow(13).getCell(3).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(7).font?.color?.argb, 'FFDC2626');

  // Section B Row 15 (TOTAL)
  assert.equal(s1.getRow(15).getCell(1).value, 'TOTAL');
  assert.equal(s1.getRow(15).getCell(2).formula, 'SUM(B13:B14)');
  assert.equal(s1.getRow(15).getCell(2).result, 4);
  assert.equal(s1.getRow(15).getCell(2).numFmt, '#,##0');
  assert.equal(s1.getRow(15).getCell(3).formula, 'SUM(C13:C14)');
  assert.equal(s1.getRow(15).getCell(3).result, 1564.5);
  assert.equal(s1.getRow(15).getCell(4).formula, 'IF(I15>0,C15/I15,0)');
  assert.equal(s1.getRow(15).getCell(4).result, 0.706);
  assert.equal(s1.getRow(15).getCell(5).formula, 'SUM(E13:E14)');
  assert.equal(s1.getRow(15).getCell(5).result, 352.5);
  assert.equal(s1.getRow(15).getCell(6).formula, 'IF(I15>0,E15/I15,0)');
  assert.equal(s1.getRow(15).getCell(6).result, 0.159);
  assert.equal(s1.getRow(15).getCell(7).formula, 'SUM(G13:G14)');
  assert.equal(s1.getRow(15).getCell(7).result, 300);
  assert.equal(s1.getRow(15).getCell(8).formula, 'IF(I15>0,G15/I15,0)');
  assert.equal(s1.getRow(15).getCell(8).result, 0.135);
  assert.equal(s1.getRow(15).getCell(9).formula, 'SUM(I13:I14)');
  assert.equal(s1.getRow(15).getCell(9).result, 2217);
  assert.equal((s1.getRow(15).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFE8F1FA');
  assert.equal(s1.getRow(15).getCell(1).font?.color?.argb, 'FF0B4F9F');

  // --- Sheet 2: Chi_Tiet_Nhan_Su ---
  const s2 = workbook.getWorksheet('Chi_Tiet_Nhan_Su')!;
  assert.equal(s2.views[0]?.state, 'frozen');
  assert.equal(s2.views[0]?.ySplit, 4);
  assert.ok(s2.autoFilter, 'AutoFilter must be enabled on Chi_Tiet_Nhan_Su');

  // Sorted descending by Tổng quy đổi (h) within each group
  assert.equal(s2.getRow(5).getCell(1).value, 'NV002');
  assert.equal(typeof s2.getRow(5).getCell(5).value, 'number');
  assert.equal(s2.getRow(5).getCell(5).value, 160);
  assert.equal(s2.getRow(5).getCell(5).numFmt, '#,##0.##');
  assert.equal(typeof s2.getRow(5).getCell(6).value, 'number');
  assert.equal(s2.getRow(5).getCell(6).value, 60.8);
  assert.equal(typeof s2.getRow(5).getCell(7).value, 'number');
  assert.equal(s2.getRow(5).getCell(7).value, 100);
  assert.equal(s2.getRow(5).getCell(8).formula, 'E5+F5+G5');
  assert.equal(s2.getRow(5).getCell(8).result, 320.8);
  assert.equal(s2.getRow(5).getCell(8).numFmt, '#,##0.##');
  assert.equal(s2.getRow(5).getCell(9).value, 'Bù muộn–OT: 4h');

  // Sheet 2 TOTAL row (row 9) uses =SUM(...) formulas & cached numeric results
  assert.equal(s2.getRow(9).getCell(1).value, 'TOTAL');
  assert.equal(s2.getRow(9).getCell(2).value, '4 nhân sự');
  assert.equal(s2.getRow(9).getCell(5).formula, 'SUM(E5:E8)');
  assert.equal(s2.getRow(9).getCell(5).result, 1564.5);
  assert.equal(s2.getRow(9).getCell(6).formula, 'SUM(F5:F8)');
  assert.equal(s2.getRow(9).getCell(6).result, 352.5);
  assert.equal(s2.getRow(9).getCell(7).formula, 'SUM(G5:G8)');
  assert.equal(s2.getRow(9).getCell(7).result, 300);
  assert.equal(s2.getRow(9).getCell(8).formula, 'SUM(H5:H8)');
  assert.equal(s2.getRow(9).getCell(8).result, 2217);

  // Verify solid black 4-side borders on every cell of Part A, Part B, and Sheet 2
  const assertSolidBlackBorders = (
    ws: ExcelJS.Worksheet,
    startRow: number,
    endRow: number,
    endCol: number
  ) => {
    for (let r = startRow; r <= endRow; r += 1) {
      for (let c = 1; c <= endCol; c += 1) {
        const border = ws.getRow(r).getCell(c).border;
        assert.equal(border?.top?.style, 'thin', `Row ${r} Col ${c} top style`);
        assert.equal(border?.top?.color?.argb, 'FF000000', `Row ${r} Col ${c} top color`);
        assert.equal(border?.bottom?.style, 'thin', `Row ${r} Col ${c} bottom style`);
        assert.equal(border?.bottom?.color?.argb, 'FF000000', `Row ${r} Col ${c} bottom color`);
        assert.equal(border?.left?.style, 'thin', `Row ${r} Col ${c} left style`);
        assert.equal(border?.left?.color?.argb, 'FF000000', `Row ${r} Col ${c} left color`);
        assert.equal(border?.right?.style, 'thin', `Row ${r} Col ${c} right style`);
        assert.equal(border?.right?.color?.argb, 'FF000000', `Row ${r} Col ${c} right color`);
      }
    }
  };
  assertSolidBlackBorders(s1, 5, 9, 4);
  assertSolidBlackBorders(s1, 12, 15, 9);
  assertSolidBlackBorders(s2, 4, 9, 9);

  // Round-trip XLSX buffer
  const buffer = await workbook.xlsx.writeBuffer();
  const parsed = new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer);
  const ps1 = parsed.getWorksheet('Tong_Hop_KPI')!;
  assert.equal(typeof ps1.getRow(6).getCell(3).value, 'number');
  assert.equal(ps1.getRow(9).getCell(3).formula, 'SUM(C6:C8)');
  assert.equal(ps1.getRow(15).getCell(9).numFmt, '#,##0.##');
});

test('resolveChartSegmentLabel applies >=75px full text, 32-74px pct-only, and <32px/0% hidden rules', () => {
  assert.equal(resolveChartSegmentLabel(75, 59.2, 384), '59,2% (384h)');
  assert.equal(resolveChartSegmentLabel(140, 70.6, 1564.5), '70,6% (1.564,5h)');
  assert.equal(resolveChartSegmentLabel(74.9, 22.3, 120), '22,3%');
  assert.equal(resolveChartSegmentLabel(32, 22.3, 120), '22,3%');
  assert.equal(resolveChartSegmentLabel(31.9, 22.3, 120), null);
  assert.equal(resolveChartSegmentLabel(120, 0, 0), null);
});

test('buildDepartmentKpiWorkbook embeds chart PNG inside E4:I9 with 4px margin and preserves round-trip', async () => {
  const allocation = makeSampleAllocation();
  const sample1x1PngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  const workbook = await buildDepartmentKpiWorkbook({
    periodMode: 'week',
    periodLabel: 'Tuần 48 (28/11 – 04/12)',
    selectedYear: 2026,
    selectedWeek: 48,
    departmentFilter: 'ALL',
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    allocation,
    chartPngBase64: sample1x1PngBase64,
  });

  const s1 = workbook.getWorksheet('Tong_Hop_KPI')!;
  const box = computeSummaryChartBox(s1);
  // Columns E..I widths [15, 14, 15, 14, 18] => 110+103+110+103+131 = 557px; minus 8px = 549px
  assert.equal(box.colTotalPx, 557);
  assert.equal(box.width, 549);
  // Rows 4..9 heights [22, 34, 32, 32, 32, 32] = 184pt => 245px; minus 8px = 237px
  assert.equal(box.rowTotalPx, 245);
  assert.equal(box.height, 237);

  const images = s1.getImages();
  assert.equal(images.length, 1);
  const img = images[0];
  assert.equal(img.range.tl.nativeCol, 4); // Column E (0-based)
  assert.equal(img.range.tl.nativeRow, 3); // Row 4 (0-based)
  assert.equal(img.range.tl.nativeColOff, 4 * 9525);
  assert.equal(img.range.tl.nativeRowOff, 4 * 9525);
  assert.equal((img.range as unknown as { ext: { width: number; height: number } }).ext.width, 549);
  assert.equal((img.range as unknown as { ext: { width: number; height: number } }).ext.height, 237);

  const buffer = await workbook.xlsx.writeBuffer();
  const parsed = new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer);
  const ps1 = parsed.getWorksheet('Tong_Hop_KPI')!;
  assert.equal(ps1.getImages().length, 1);
  assert.equal(ps1.getRow(6).getCell(3).value, 1564.5);
});
