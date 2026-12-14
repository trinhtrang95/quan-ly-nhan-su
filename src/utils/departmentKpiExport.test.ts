import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  buildDepartmentKpiExportFileName,
  buildDepartmentKpiWorkbook,
  computeSummaryChartBox,
  mapDepartmentExportDisplayName,
  mapDepartmentShortBilingualName,
  mapPositionExportDisplayName,
  resolveChartSegmentLabel,
  sortDepartmentsForExport,
} from './departmentKpiExport';
import {
  DEFAULT_WORK_HOURS_THRESHOLDS,
  WorkHoursAllocationResult,
} from './departmentKpiLogic';
import { Employee } from '../types/hr';
import { OvertimeFormWithItems } from './overtimeFormsService';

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

test('buildDepartmentKpiWorkbook stores bilingual Korean-Vietnamese layout, genuine numbers, Excel formulas, numFmt codes, solid black borders, and colors', async () => {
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

  // Exactly 3 worksheets including Sheet 3 '연장근무 시간 상세 내역'
  assert.deepEqual(
    workbook.worksheets.map((ws) => ws.name),
    ['KPI 종합', '인원별 상세 내역', '연장근무 시간 상세 내역']
  );

  // --- Sheet 1: KPI 종합 ---
  const s1 = workbook.getWorksheet('KPI 종합')!;
  assert.equal(s1.pageSetup.orientation, 'landscape');
  assert.equal(s1.pageSetup.fitToPage, true);
  assert.equal(s1.pageSetup.fitToWidth, 1);
  assert.equal(s1.pageSetup.fitToHeight, 0);

  assert.equal(
    s1.getCell(1, 1).value,
    '기술부서 근무시간 보고서 / BÁO CÁO GIỜ CÔNG PHÒNG KỸ THUẬT (TUẦN 48 (28/11 – 04/12))'
  );
  assert.equal(s1.getCell(1, 1).font?.color?.argb, 'FF004494');
  assert.equal(s1.getCell(1, 1).font?.size, 14);
  assert.equal(
    s1.getCell(2, 1).value,
    '그룹 / Nhóm: Tất cả nhóm  •  기간 / Kỳ: 28/11/2026 → 04/12/2026  •  기준일 / Tính đến hết: 04/12/2026  •  총 인원 / Tổng nhân sự: 4'
  );
  assert.equal(s1.getCell(2, 1).font?.color?.argb, 'FF475569');

  // Section A bilingual title & headers
  assert.equal(
    s1.getCell(4, 1).value,
    'A. 전 부서 총 근무시간 집계 / Tổng hợp quỹ giờ công toàn bộ phận'
  );
  assert.equal(s1.getCell(4, 1).font?.color?.argb, 'FF004494');
  assert.deepEqual(
    [1, 2, 3, 4].map((c) => s1.getRow(5).getCell(c).value),
    [
      '항목\nHạng mục',
      '목표\nMục tiêu',
      '실제 (시간/h)\nThực tế (h)',
      '실제 (%)\nThực tế %',
    ]
  );
  for (let c = 1; c <= 4; c += 1) {
    const cell = s1.getRow(5).getCell(c);
    assert.equal((cell.fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FF004494');
    assert.equal(cell.alignment?.horizontal, 'center');
    assert.equal(cell.alignment?.vertical, 'middle');
    assert.equal(cell.alignment?.wrapText, true);
  }

  // Section A numeric values, formulas, and numFmt
  assert.equal(typeof s1.getRow(6).getCell(3).value, 'number');
  assert.equal(s1.getRow(6).getCell(3).value, 1564.5);
  assert.equal(s1.getRow(6).getCell(3).numFmt, '#,##0.0');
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
  assert.equal(s1.getRow(8).getCell(2).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(8).getCell(3).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(8).getCell(4).font?.color?.argb, 'FFDC2626');

  assert.equal(s1.getRow(9).getCell(3).formula, 'SUM(C6:C8)');
  assert.equal(s1.getRow(9).getCell(3).result, 2217);
  assert.equal(s1.getRow(9).getCell(3).numFmt, '#,##0.0');
  assert.equal(s1.getRow(9).getCell(4).formula, 'SUM(D6:D8)');
  assert.equal(s1.getRow(9).getCell(4).result, 1);
  assert.equal(s1.getRow(9).getCell(4).numFmt, '0.0%');
  assert.equal((s1.getRow(9).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFE8EEF5');

  // Section B bilingual title & headers
  assert.equal(
    s1.getCell(11, 1).value,
    'B. 그룹별 근무시간 상세 내역 / Chi tiết quỹ giờ theo từng nhóm'
  );
  assert.equal(s1.getCell(11, 1).font?.color?.argb, 'FF004494');
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => s1.getRow(12).getCell(c).value),
    [
      '그룹\nNhóm',
      '인원\nNhân sự',
      '행정\nHành chính',
      '행정 비율(%)\nTỷ lệ HC (%)',
      'TC 150% (h)',
      'Tỷ lệ 150% (%)',
      'TC 200% (h)',
      'Tỷ lệ 200% (%)',
      '환산 총 시간(h)\nTổng quy đổi (h)',
    ]
  );
  for (let c = 1; c <= 9; c += 1) {
    const cell = s1.getRow(12).getCell(c);
    assert.equal((cell.fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FF004494');
    assert.equal(cell.alignment?.horizontal, 'center');
    assert.equal(cell.alignment?.vertical, 'middle');
    assert.equal(cell.alignment?.wrapText, true);
  }

  // Section B row 13 (Bảo trì -> 유지보수Bảo trì (ME))
  assert.equal(s1.getRow(13).getCell(1).value, '유지보수Bảo trì (ME)');
  assert.equal(typeof s1.getRow(13).getCell(2).value, 'number');
  assert.equal(s1.getRow(13).getCell(2).value, 2);
  assert.equal(s1.getRow(13).getCell(2).numFmt, '#,##0');
  assert.equal(typeof s1.getRow(13).getCell(3).value, 'number');
  assert.equal(s1.getRow(13).getCell(3).value, 320);
  assert.equal(s1.getRow(13).getCell(3).numFmt, '#,##0.0');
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
  assert.equal(s1.getRow(13).getCell(9).numFmt, '#,##0.0');
  assert.equal(s1.getRow(13).getCell(9).font?.color?.argb, 'FF004494');
  assert.equal(s1.getRow(13).getCell(3).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(4).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(7).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(8).font?.color?.argb, 'FFDC2626');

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
  assert.equal((s1.getRow(15).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFE8EEF5');
  assert.equal(s1.getRow(15).getCell(1).font?.color?.argb, 'FF004494');

  // --- Sheet 2: 인원별 상세 내역 ---
  const s2 = workbook.getWorksheet('인원별 상세 내역')!;
  assert.equal(s2.views[0]?.state, 'frozen');
  assert.equal(s2.views[0]?.ySplit, 4);
  assert.ok(s2.autoFilter, 'AutoFilter must be enabled on 인원별 상세 내역');
  assert.equal(
    s2.getCell(1, 1).value,
    '인원별 근무시간 상세 내역 / CHI TIẾT GIỜ CÔNG TỪNG NHÂN SỰ (TUẦN 48 (28/11 – 04/12))'
  );
  assert.equal(s2.getCell(1, 1).font?.color?.argb, 'FF004494');
  assert.equal(
    s2.getCell(2, 1).value,
    '그룹 / Nhóm: Tất cả nhóm  •  기간 / Kỳ: 28/11/2026 → 04/12/2026  •  기준일 / Tính đến hết: 04/12/2026  •  총 인원 / Tổng nhân sự: 4'
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 8].map((c) => s2.getRow(4).getCell(c).value),
    [
      '사원번호\nMã NV',
      '성명\nHọ tên',
      '그룹 / Nhóm',
      '행정\nHành chính',
      'TC 150% (h)',
      'TC 200% (h)',
      '환산 총 시간(h)\nTổng quy đổi (h)',
      '비고\nGhi chú',
    ]
  );

  // Sorted descending by Tổng quy đổi (h) within each group (no Chức vụ column)
  assert.equal(s2.getRow(5).getCell(1).value, 'NV002');
  assert.equal(s2.getRow(5).getCell(3).value, '유지보수 Bảo trì (ME)');
  assert.equal(s2.getRow(6).getCell(8).value, 'Đủ công chuẩn');
  assert.equal(typeof s2.getRow(5).getCell(4).value, 'number');
  assert.equal(s2.getRow(5).getCell(4).value, 160);
  assert.equal(s2.getRow(5).getCell(4).numFmt, '#,##0.0');
  assert.equal(typeof s2.getRow(5).getCell(5).value, 'number');
  assert.equal(s2.getRow(5).getCell(5).value, 60.8);
  assert.equal(typeof s2.getRow(5).getCell(6).value, 'number');
  assert.equal(s2.getRow(5).getCell(6).value, 100);
  assert.equal(s2.getRow(5).getCell(7).formula, 'D5+E5+F5');
  assert.equal(s2.getRow(5).getCell(7).result, 320.8);
  assert.equal(s2.getRow(5).getCell(7).numFmt, '#,##0.0');
  assert.equal(s2.getRow(5).getCell(7).font?.color?.argb, 'FF004494');
  assert.equal(s2.getRow(5).getCell(8).value, 'Bù muộn–OT: 4h');

  // Sheet 2 TOTAL row (row 9) uses =SUM(...) formulas & cached numeric results
  assert.equal(s2.getRow(9).getCell(1).value, 'TOTAL');
  assert.equal(s2.getRow(9).getCell(2).value, '4 nhân sự');
  assert.equal(s2.getRow(9).getCell(4).formula, 'SUM(D5:D8)');
  assert.equal(s2.getRow(9).getCell(4).result, 1564.5);
  assert.equal(s2.getRow(9).getCell(5).formula, 'SUM(E5:E8)');
  assert.equal(s2.getRow(9).getCell(5).result, 352.5);
  assert.equal(s2.getRow(9).getCell(6).formula, 'SUM(F5:F8)');
  assert.equal(s2.getRow(9).getCell(6).result, 300);
  assert.equal(s2.getRow(9).getCell(7).formula, 'SUM(G5:G8)');
  assert.equal(s2.getRow(9).getCell(7).result, 2217);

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
  assertSolidBlackBorders(s2, 4, 9, 8);

  // Round-trip XLSX buffer
  const buffer = await workbook.xlsx.writeBuffer();
  const parsed = new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer);
  const ps1 = parsed.getWorksheet('KPI 종합')!;
  assert.equal(typeof ps1.getRow(6).getCell(3).value, 'number');
  assert.equal(ps1.getRow(9).getCell(3).formula, 'SUM(C6:C8)');
  assert.equal(ps1.getRow(15).getCell(9).numFmt, '#,##0.0');
});

test('resolveChartSegmentLabel applies >=75px full text, 32-74px pct-only, and <32px/0% hidden rules', () => {
  assert.equal(resolveChartSegmentLabel(75, 59.4, 384), '59,4% (384h)');
  assert.equal(resolveChartSegmentLabel(140, 70.6, 1564.5), '70,6% (1.564,5h)');
  assert.equal(resolveChartSegmentLabel(74.9, 22.3, 120), '22,3%');
  assert.equal(resolveChartSegmentLabel(32, 22.3, 120), '22,3%');
  assert.equal(resolveChartSegmentLabel(31.9, 22.3, 120), null);
  assert.equal(resolveChartSegmentLabel(120, 0, 0), null);
});

test('buildDepartmentKpiWorkbook embeds chart PNG inside E4:I10 with 4px margin and preserves round-trip', async () => {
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

  const s1 = workbook.getWorksheet('KPI 종합')!;
  const box = computeSummaryChartBox(s1);
  // Columns E..I widths [15, 15, 15, 15, 20] => 110+110+110+110+145 = 585px; minus 8px = 577px
  assert.equal(box.colTotalPx, 585);
  assert.equal(box.width, 577);
  // Rows 4..10 heights [22, 36, 32, 32, 32, 32, 12] = 198pt => 264px; minus 8px = 256px
  assert.equal(box.rowTotalPx, 264);
  assert.equal(box.height, 256);

  const images = s1.getImages();
  assert.equal(images.length, 1);
  const img = images[0];
  assert.equal(img.range.tl.nativeCol, 4); // Column E (0-based)
  assert.equal(img.range.tl.nativeRow, 3); // Row 4 (0-based)
  assert.equal(img.range.tl.nativeColOff, 4 * 9525);
  assert.equal(img.range.tl.nativeRowOff, 4 * 9525);
  assert.equal((img.range as unknown as { ext: { width: number; height: number } }).ext.width, 577);
  assert.equal((img.range as unknown as { ext: { width: number; height: number } }).ext.height, 256);

  const buffer = await workbook.xlsx.writeBuffer();
  const parsed = new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer);
  const ps1 = parsed.getWorksheet('KPI 종합')!;
  assert.equal(ps1.getImages().length, 1);
  assert.equal(ps1.getRow(6).getCell(3).value, 1564.5);
});

test('mapDepartmentExportDisplayName and sortDepartmentsForExport map bilingual names and order groups cleanly', async () => {
  assert.equal(mapDepartmentExportDisplayName('Bảo trì'), '유지보수Bảo trì (ME)');
  assert.equal(mapDepartmentExportDisplayName('  bảo  TRÌ '), '유지보수Bảo trì (ME)');
  assert.equal(
    mapDepartmentExportDisplayName('Văn Phòng'),
    '사무실 Văn phòng\n(IOT, 16949, ISO, QMS, U1, Motorfan, v.v.)'
  );
  assert.equal(
    mapDepartmentExportDisplayName('văn phòng'),
    '사무실 Văn phòng\n(IOT, 16949, ISO, QMS, U1, Motorfan, v.v.)'
  );
  assert.equal(mapDepartmentExportDisplayName('Quản lý chung'), '종합 관리 quản lý chung');
  assert.equal(mapDepartmentExportDisplayName('JIG/AUTO 2'), 'JIG/AUTO 2');
  assert.equal(mapDepartmentExportDisplayName('PE'), 'PE');
  assert.equal(mapDepartmentExportDisplayName('AUTO 1'), 'AUTO 1');
  assert.equal(mapDepartmentExportDisplayName('ST'), 'ST');
  assert.equal(mapDepartmentExportDisplayName('Nhóm Mới'), 'Nhóm Mới');

  const baseAlloc = makeSampleAllocation();
  const templateRow = baseAlloc.byDepartment[0];
  const makeGroup = (label: string, total = 100) => ({
    ...templateRow,
    key: label.toLowerCase(),
    label,
    adminHours: total,
    ot150Hours: 0,
    ot200Hours: 0,
    totalHours: total,
    adminPct: 100,
    ot150Pct: 0,
    ot200Pct: 0,
    adminAlert: false,
    ot150Alert: false,
    ot200Alert: false,
    employees: [
      {
        ...templateRow.employees[0],
        department: label,
        employeeCode: `CODE-${label}`,
      },
    ],
  });

  // Intentionally scrambled order including Văn Phòng before ST and a custom group
  const scrambled = [
    makeGroup('Quản lý chung'),
    makeGroup('Văn Phòng'),
    makeGroup('AUTO 1'),
    makeGroup('Nhóm Mới'),
    makeGroup('ST'),
    makeGroup('PE'),
    makeGroup('JIG/AUTO 2'),
    makeGroup('Bảo trì'),
  ];

  const sorted = sortDepartmentsForExport(scrambled);
  assert.deepEqual(
    sorted.map((d) => d.label),
    [
      'Bảo trì',
      'JIG/AUTO 2',
      'PE',
      'AUTO 1',
      'ST',
      'Văn Phòng',
      'Nhóm Mới',
      'Quản lý chung',
    ]
  );

  // Ensure original input array was not mutated
  assert.equal(scrambled[0].label, 'Quản lý chung');

  const workbook = await buildDepartmentKpiWorkbook({
    periodMode: 'week',
    periodLabel: 'Tuần 49 (05/12 – 11/12)',
    selectedYear: 2026,
    selectedWeek: 49,
    departmentFilter: 'ALL',
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    allocation: {
      ...baseAlloc,
      byDepartment: scrambled,
    },
  });

  const s1 = workbook.getWorksheet('KPI 종합')!;
  assert.deepEqual(
    [13, 14, 15, 16, 17, 18, 19, 20].map((r) => s1.getRow(r).getCell(1).value),
    [
      '유지보수Bảo trì (ME)',
      'JIG/AUTO 2',
      'PE',
      'AUTO 1',
      'ST',
      '사무실 Văn phòng\n(IOT, 16949, ISO, QMS, U1, Motorfan, v.v.)',
      'Nhóm Mới',
      '종합 관리 quản lý chung',
    ]
  );

  // Văn Phòng multiline row height & wrapText
  assert.equal(s1.getRow(18).height, 38);
  assert.equal(s1.getRow(18).getCell(1).alignment?.wrapText, true);
  assert.equal(s1.getRow(13).height, 22);
  assert.equal(s1.getColumn(1).width, 48);

  // Sheet 2 maps short bilingual group names & standard positions while keeping Vietnamese Ghi chú
  const s2 = workbook.getWorksheet('인원별 상세 내역')!;
  const s2Groups = [5, 6, 7, 8, 9, 10, 11, 12].map((r) => s2.getRow(r).getCell(3).value);
  assert.deepEqual(s2Groups, [
    '유지보수 Bảo trì (ME)',
    'JIG/AUTO 2',
    'PE',
    'AUTO 1',
    'ST',
    '사무실 Văn phòng',
    'Nhóm Mới',
    '종합 관리 Quản lý chung',
  ]);
  assert.equal(s2.getColumn(3).width, 26);
  assert.equal(s2.getColumn(8).width, 36);
});

test('mapDepartmentShortBilingualName and mapPositionExportDisplayName map all standard labels cleanly', () => {
  assert.equal(mapDepartmentShortBilingualName('Bảo trì'), '유지보수 Bảo trì (ME)');
  assert.equal(mapDepartmentShortBilingualName('Văn Phòng'), '사무실 Văn phòng');
  assert.equal(mapDepartmentShortBilingualName('văn phòng'), '사무실 Văn phòng');
  assert.equal(mapDepartmentShortBilingualName('Quản lý chung'), '종합 관리 Quản lý chung');
  assert.equal(mapDepartmentShortBilingualName('JIG/AUTO 2'), 'JIG/AUTO 2');
  assert.equal(mapDepartmentShortBilingualName('PE'), 'PE');
  assert.equal(mapDepartmentShortBilingualName('AUTO 1'), 'AUTO 1');
  assert.equal(mapDepartmentShortBilingualName('ST'), 'ST');
  assert.equal(mapDepartmentShortBilingualName('Nhóm Mới'), 'Nhóm Mới');

  assert.equal(mapPositionExportDisplayName('Nhân viên'), '사원 / Nhân viên');
  assert.equal(mapPositionExportDisplayName('  nhân  viên '), '사원 / Nhân viên');
  assert.equal(mapPositionExportDisplayName('Phó nhóm'), '부조장 / Phó nhóm');
  assert.equal(mapPositionExportDisplayName('Trưởng nhóm'), '조장 / Trưởng nhóm');
  assert.equal(mapPositionExportDisplayName('Phó phòng'), '부팀장 / Phó phòng');
  assert.equal(mapPositionExportDisplayName('Trưởng phòng'), '팀장 / Trưởng phòng');
  assert.equal(mapPositionExportDisplayName('Kỹ thuật viên'), 'Kỹ thuật viên');
});

test('Sheet 3 (연장근무 시간 상세 내역) syncs accurately with week (including cross-month), month, and year KPI periods', async () => {
  const allocation = makeSampleAllocation();
  const sampleEmployees: Employee[] = [
    {
      id: 'emp-1',
      employeeCode: '13091801',
      fullName: 'Nguyễn Đức Hướng',
      dob: '1990-01-01',
      gender: 'Nam',
      cccd: '001',
      phone: '0900000001',
      address: 'HN',
      department: 'Bảo trì',
      position: 'Trưởng nhóm',
      joinDate: '2020-01-01',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      avatarUrl: '',
    },
    {
      id: 'emp-2',
      employeeCode: '16053001',
      fullName: 'Nguyễn Quốc Cường',
      dob: '1992-01-01',
      gender: 'Nam',
      cccd: '002',
      phone: '0900000002',
      address: 'HN',
      department: 'JIG/AUTO 2',
      position: 'Trưởng nhóm',
      joinDate: '2020-01-01',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      avatarUrl: '',
    },
    {
      id: 'emp-3',
      employeeCode: '15051101',
      fullName: 'Nguyễn Viết Trường',
      dob: '1988-01-01',
      gender: 'Nam',
      cccd: '003',
      phone: '0900000003',
      address: 'HN',
      department: 'Quản lý chung',
      position: 'Trưởng phòng',
      joinDate: '2020-01-01',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      avatarUrl: '',
    },
  ];

  const sampleForms: OvertimeFormWithItems[] = [
    {
      id: 'f-nov-30',
      form_code: 'TC-20261130',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-11-30',
      overtime_dates: ['2026-11-30'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 2,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-11-30T10:00:00Z',
      updated_at: '2026-11-30T11:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i-nov-1',
          form_id: 'f-nov-30',
          overtime_date: '2026-11-30',
          block_order: 1,
          item_order: 1,
          employee_id: 'emp-1',
          employee_code: '13091801',
          employee_name: 'Nguyễn Đức Hướng',
          reason_vi: 'Bảo trì cuối tháng',
          reason_kr: '설비 유지보수',
          start_time: '17:00',
          end_time: '19:00',
          total_hours: 2,
          deleted_at: null,
        },
      ],
    },
    {
      id: 'f-dec-01',
      form_code: 'TC-20261201',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-12-01',
      overtime_dates: ['2026-12-01'],
      total_blocks: 1,
      total_participants: 2,
      total_hours: 6,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-01T11:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i-1',
          form_id: 'f-dec-01',
          overtime_date: '2026-12-01',
          block_order: 1,
          item_order: 1,
          employee_id: 'emp-1',
          employee_code: '13091801',
          employee_name: 'Nguyễn Đức Hướng',
          reason_vi: 'Bảo trì máy',
          reason_kr: '설비 유지보수',
          start_time: '17:00',
          end_time: '19:30',
          total_hours: 2.5,
          deleted_at: null,
        },
        {
          id: 'i-2',
          form_id: 'f-dec-01',
          overtime_date: '2026-12-01',
          block_order: 1,
          item_order: 2,
          employee_id: 'emp-2',
          employee_code: '16053001',
          employee_name: 'Nguyễn Quốc Cường',
          reason_vi: 'Hỗ trợ JIG',
          reason_kr: 'JIG 지원',
          start_time: '17:00',
          end_time: '20:30',
          total_hours: 3.5,
          deleted_at: null,
        },
      ],
    },
    {
      // Outside Week 48 (28/11 - 04/12), inside Month 12/2026
      id: 'f-dec-06',
      form_code: 'TC-20261206',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-12-06',
      overtime_dates: ['2026-12-06'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 10,
      status: 'Đã chốt',
      is_locked: true,
      created_at: '2026-12-06T08:00:00Z',
      updated_at: '2026-12-06T09:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i-3',
          form_id: 'f-dec-06',
          overtime_date: '2026-12-06',
          block_order: 1,
          item_order: 1,
          employee_id: 'emp-1',
          employee_code: '13091801',
          employee_name: 'Nguyễn Đức Hướng',
          reason_vi: 'Chủ nhật',
          reason_kr: '특근',
          start_time: '08:00',
          end_time: '18:00',
          total_hours: 10,
          deleted_at: null,
        },
      ],
    },
    // Unlocked form must be excluded just like Báo cáo giờ tăng ca
    {
      id: 'f-unlocked',
      form_code: 'TC-20261203',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-12-03',
      overtime_dates: ['2026-12-03'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 4,
      status: 'Đã lưu',
      is_locked: false,
      created_at: '2026-12-03T08:00:00Z',
      updated_at: '2026-12-03T08:00:00Z',
      deleted_at: null,
      items: [
        {
          id: 'i-4',
          form_id: 'f-unlocked',
          overtime_date: '2026-12-03',
          block_order: 1,
          item_order: 1,
          employee_id: 'emp-3',
          employee_code: '15051101',
          employee_name: 'Nguyễn Viết Trường',
          reason_vi: 'Chưa chốt',
          reason_kr: '',
          start_time: '17:00',
          end_time: '21:00',
          total_hours: 4,
          deleted_at: null,
        },
      ],
    },
  ];

  // 1) Week 48 (28/11 – 04/12): spans Nov & Dec, must show exact 7 day columns & exclude Dec 06
  const wbWeek = await buildDepartmentKpiWorkbook({
    periodMode: 'week',
    periodLabel: 'Tuần 48 (28/11 – 04/12)',
    selectedYear: 2026,
    selectedWeek: 48,
    departmentFilter: 'ALL',
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    allocation: {
      ...allocation,
      startDate: '2026-11-28',
      endDate: '2026-12-04',
      effectiveAdminEndDate: '2026-12-04',
    },
    employees: sampleEmployees,
    overtimeForms: sampleForms,
  });

  const s3Week = wbWeek.getWorksheet('연장근무 시간 상세 내역')!;
  assert.ok(s3Week, 'Sheet 3 연장근무 시간 상세 내역 must exist');
  assert.equal(s3Week.views[0]?.state, 'frozen');
  assert.equal((s3Week.views[0] as ExcelJS.WorksheetViewFrozen).xSplit, 5);
  assert.equal((s3Week.views[0] as ExcelJS.WorksheetViewFrozen).ySplit, 4);
  assert.ok(s3Week.autoFilter, 'AutoFilter must be enabled on 연장근무 시간 상세 내역');
  assert.equal(s3Week.getColumn(4).width, 26);
  assert.equal(s3Week.getColumn(6).width, 9.5);

  assert.equal(
    s3Week.getCell(1, 1).value,
    '연장근무 시간 상세 내역 / CHI TIẾT GIỜ TĂNG CA (TUẦN 48 (28/11 – 04/12))'
  );
  assert.match(
    String(s3Week.getCell(2, 1).value),
    /기간 \/ Kỳ: 28\/11\/2026 → 04\/12\/2026/
  );
  assert.deepEqual(
    [6, 7, 8, 9, 10, 11, 12].map((c) => s3Week.getRow(4).getCell(c).value),
    ['T7\n28/11', 'CN\n29/11', 'T2\n30/11', 'T3\n01/12', 'T4\n02/12', 'T5\n03/12', 'T6\n04/12']
  );
  assert.equal(s3Week.getRow(4).getCell(13).value, null);
  assert.equal(
    (s3Week.getRow(4).getCell(7).fill as ExcelJS.FillPattern)?.fgColor?.argb,
    'FF1D63B8'
  );

  // Employee order follows compareEmployeesByDefaultPriority and sums only F..L
  assert.equal(s3Week.getRow(5).getCell(2).value, '15051101');
  assert.equal(s3Week.getRow(5).getCell(4).value, '종합 관리 Quản lý chung');
  assert.equal(s3Week.getRow(5).getCell(5).formula, 'SUM(F5:L5)');
  assert.equal(s3Week.getRow(5).getCell(5).result, 0); // Unlocked form excluded
  assert.equal(s3Week.getRow(5).getCell(5).numFmt, '[=0]"—";General');

  assert.equal(s3Week.getRow(6).getCell(2).value, '16053001');
  assert.equal(s3Week.getRow(6).getCell(4).value, 'JIG/AUTO 2');
  assert.equal(s3Week.getRow(6).getCell(5).formula, 'SUM(F6:L6)');
  assert.equal(s3Week.getRow(6).getCell(5).result, 3.5);
  assert.equal(s3Week.getRow(6).getCell(9).value, 3.5); // Tue 01/12
  assert.equal(s3Week.getRow(6).getCell(9).numFmt, 'General');

  assert.equal(s3Week.getRow(7).getCell(2).value, '13091801');
  assert.equal(s3Week.getRow(7).getCell(4).value, '유지보수 Bảo trì (ME)');
  assert.equal(s3Week.getRow(7).getCell(5).formula, 'SUM(F7:L7)');
  assert.equal(s3Week.getRow(7).getCell(5).result, 4.5); // 2h (30/11) + 2.5h (01/12); 10h on 06/12 excluded
  assert.equal(s3Week.getRow(7).getCell(8).value, 2); // Mon 30/11
  assert.equal(s3Week.getRow(7).getCell(9).value, 2.5); // Tue 01/12

  // Footer TỔNG CỘNG (GIỜ) at row 8
  assert.equal(s3Week.getRow(8).getCell(1).value, '합계 (시간) / TỔNG CỘNG (GIỜ)');
  assert.equal(s3Week.getRow(8).getCell(5).formula, 'SUM(E5:E7)');
  assert.equal(s3Week.getRow(8).getCell(5).result, 8);
  assert.equal(s3Week.getRow(8).getCell(8).formula, 'SUM(H5:H7)');
  assert.equal(s3Week.getRow(8).getCell(8).result, 2); // 30/11 total
  assert.equal(s3Week.getRow(8).getCell(9).formula, 'SUM(I5:I7)');
  assert.equal(s3Week.getRow(8).getCell(9).result, 6); // 01/12 total = 2.5 + 3.5

  // 2) Month mode (Tháng 12/2026) with department filter -> 31 day columns 1..31, excludes Nov 30, includes Dec 06
  const wbMonth = await buildDepartmentKpiWorkbook({
    periodMode: 'month',
    periodLabel: 'Tháng 12/2026',
    selectedYear: 2026,
    selectedMonth: 12,
    departmentFilter: 'Bảo trì',
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    allocation: {
      ...allocation,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      effectiveAdminEndDate: '2026-12-31',
    },
    employees: sampleEmployees,
    overtimeForms: sampleForms,
  });
  const s3Month = wbMonth.getWorksheet('연장근무 시간 상세 내역')!;
  assert.equal(
    s3Month.getCell(1, 1).value,
    '연장근무 시간 상세 내역 / CHI TIẾT GIỜ TĂNG CA (THÁNG 12/2026)'
  );
  assert.equal(s3Month.getRow(4).getCell(6).value, 1);
  assert.equal(s3Month.getRow(4).getCell(36).value, 31);
  assert.equal(s3Month.getColumn(6).width, 6.2);
  assert.equal(s3Month.getRow(5).getCell(2).value, '13091801');
  assert.equal(s3Month.getRow(5).getCell(4).value, '유지보수 Bảo trì (ME)');
  assert.equal(s3Month.getRow(5).getCell(5).formula, 'SUM(F5:AJ5)');
  assert.equal(s3Month.getRow(5).getCell(5).result, 12.5); // 2.5h (Dec 1) + 10h (Dec 6)
  assert.equal(s3Month.getRow(6).getCell(1).value, '합계 (시간) / TỔNG CỘNG (GIỜ)');
  assert.equal(s3Month.getRow(6).getCell(5).result, 12.5);

  // 3) Year mode renders 12 monthly columns T1..T12 aggregating both Nov 30 and Dec 01/06
  const wbYear = await buildDepartmentKpiWorkbook({
    periodMode: 'year',
    periodLabel: 'Năm 2026',
    selectedYear: 2026,
    departmentFilter: 'ALL',
    thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
    allocation,
    employees: sampleEmployees,
    overtimeForms: sampleForms,
  });
  const s3Year = wbYear.getWorksheet('연장근무 시간 상세 내역')!;
  assert.equal(
    s3Year.getCell(1, 1).value,
    '연장근무 시간 상세 내역 / CHI TIẾT GIỜ TĂNG CA (NĂM 2026)'
  );
  assert.equal(s3Year.getRow(4).getCell(6).value, 'T1');
  assert.equal(s3Year.getRow(4).getCell(17).value, 'T12');
  assert.equal(s3Year.getRow(8).getCell(5).formula, 'SUM(E5:E7)');
  assert.equal(s3Year.getRow(8).getCell(5).result, 18); // 2 (Nov 30) + 6 (Dec 1) + 10 (Dec 6)
  assert.equal(s3Year.getRow(8).getCell(16).formula, 'SUM(P5:P7)');
  assert.equal(s3Year.getRow(8).getCell(16).result, 2); // T11
  assert.equal(s3Year.getRow(8).getCell(17).formula, 'SUM(Q5:Q7)');
  assert.equal(s3Year.getRow(8).getCell(17).result, 16); // T12
});
