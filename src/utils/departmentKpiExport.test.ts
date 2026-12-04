import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  buildDepartmentKpiExportFileName,
  buildDepartmentKpiWorkbook,
} from './departmentKpiExport';
import {
  DEFAULT_WORK_HOURS_THRESHOLDS,
  WorkHoursAllocationResult,
} from './departmentKpiLogic';

function makeSampleAllocation(overrides?: Partial<WorkHoursAllocationResult>): WorkHoursAllocationResult {
  return {
    startDate: '2026-11-28',
    endDate: '2026-12-04',
    effectiveAdminEndDate: '2026-12-03',
    isOngoingPeriod: true,
    activeThresholds: { ...DEFAULT_WORK_HOURS_THRESHOLDS },
    bySubject: [],
    overall: {
      adminRawHours: 1304,
      adminHours: 1304,
      ot150RawHours: 235,
      ot150Hours: 352.5,
      ot200RawHours: 150,
      ot200Hours: 300,
      totalHours: 1956.5,
      adminPct: 66.6,
      ot150Pct: 18,
      ot200Pct: 15.3,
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
        adminRawHours: 984,
        adminHours: 984,
        ot150RawHours: 174.5,
        ot150Hours: 261.7,
        ot200RawHours: 90,
        ot200Hours: 180,
        totalHours: 1425.7,
        adminPct: 69,
        ot150Pct: 18.4,
        ot200Pct: 12.6,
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
            adminHours: 484,
            ot150RawHours: 74.5,
            ot150Hours: 111.7,
            ot200RawHours: 40,
            ot200Hours: 80,
            totalHours: 675.7,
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
            adminHours: 500,
            ot150RawHours: 100,
            ot150Hours: 150,
            ot200RawHours: 50,
            ot200Hours: 100,
            totalHours: 750,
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

test('buildDepartmentKpiWorkbook matches exact 9-column layout, Vietnamese formatting, sorting, freeze panes, and autofilter', async () => {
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

  assert.deepEqual(
    workbook.worksheets.map((ws) => ws.name),
    ['Tong_Hop_KPI', 'Chi_Tiet_Nhan_Su']
  );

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
  assert.equal(s1.getCell(1, 1).font?.color?.argb, 'FF0B4F9F');
  assert.equal(
    s1.getCell(2, 1).value,
    'Nhóm: Tất cả nhóm  •  Kỳ: 28/11/2026 → 04/12/2026  •  Tính đến hết: 03/12/2026  •  Tổng nhân sự: 4'
  );

  // Section A: strictly 4 columns (A..D) with specified widths
  assert.equal(s1.getColumn(1).width, 34);
  assert.equal(s1.getColumn(2).width, 14);
  assert.equal(s1.getColumn(3).width, 16);
  assert.equal(s1.getColumn(4).width, 15);

  assert.equal(s1.getCell(4, 1).value, 'A. TỔNG HỢP QUỸ GIỜ CÔNG TOÀN BỘ PHẬN');
  assert.deepEqual(
    [1, 2, 3, 4].map((c) => s1.getRow(5).getCell(c).value),
    ['항목\nHạng mục', '목표\nMục tiêu', '실제 (시간/h)\nThực tế (h)', '실제 (%)\nThực tế %']
  );
  assert.equal(s1.getRow(5).getCell(5).value, null);
  assert.equal((s1.getRow(5).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FF0B4F9F');

  // Row 6: Hành chính
  assert.equal(s1.getRow(6).getCell(1).value, '총 행정 근무 시간\nTổng số giờ làm việc Hành chính');
  assert.equal(s1.getRow(6).getCell(2).value, '>= 65%');
  assert.equal(s1.getRow(6).getCell(3).value, '1.304');
  assert.equal(s1.getRow(6).getCell(4).value, '66,6%');

  // Row 7: TC 150%
  assert.equal(s1.getRow(7).getCell(1).value, '연장근무 (특근)\nTăng ca 150%');
  assert.equal(s1.getRow(7).getCell(2).value, '<= 30%');
  assert.equal(s1.getRow(7).getCell(3).value, '352,5');
  assert.equal(s1.getRow(7).getCell(4).value, '18%');

  // Row 8: TC 200% (alert -> bold #DC2626)
  assert.equal(s1.getRow(8).getCell(1).value, '연장근무 (특근)\nTăng ca 200%');
  assert.equal(s1.getRow(8).getCell(2).value, '<= 5%');
  assert.equal(s1.getRow(8).getCell(3).value, '300');
  assert.equal(s1.getRow(8).getCell(4).value, '15,3%');
  assert.equal(s1.getRow(8).getCell(3).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(8).getCell(4).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(8).getCell(4).font?.bold, true);

  // Row 9: Tổng số giờ làm việc (light blue #E8F1FA, bold black text, no alert text)
  assert.equal(s1.getRow(9).getCell(1).value, '총 근무 시간\nTổng số giờ làm việc');
  assert.equal(s1.getRow(9).getCell(2).value, '100%');
  assert.equal(s1.getRow(9).getCell(3).value, '1.956,5');
  assert.equal(s1.getRow(9).getCell(4).value, '100%');
  assert.equal((s1.getRow(9).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFE8F1FA');
  assert.equal(s1.getRow(9).getCell(1).font?.color?.argb, 'FF0F172A');
  assert.equal(s1.getRow(9).getCell(1).font?.bold, true);

  // Section B: strictly 9 columns (A..I)
  assert.equal(s1.getCell(11, 1).value, 'B. CHI TIẾT QUỸ GIỜ THEO TỪNG NHÓM');
  const secBHeaders = Array.from({ length: 9 }, (_, idx) => s1.getRow(12).getCell(idx + 1).value);
  assert.deepEqual(secBHeaders, [
    'Nhóm',
    'Nhân sự',
    'Hành chính',
    'Tỷ lệ HC (%)',
    'TC 150% (h)',
    'Tỷ lệ 150% (%)',
    'TC 200% (h)',
    'Tỷ lệ 200% (%)',
    'Tổng quy đổi (h)',
  ]);
  assert.equal(s1.getRow(12).getCell(10).value, null);

  // Row 13: Bảo trì (HC < 65% & TC 200% > 5% -> red #DC2626; Tổng quy đổi -> #0B4F9F)
  assert.equal(s1.getRow(13).getCell(1).value, 'Bảo trì');
  assert.equal(s1.getRow(13).getCell(3).value, '320');
  assert.equal(s1.getRow(13).getCell(4).value, '60,3%');
  assert.equal(s1.getRow(13).getCell(3).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(4).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(7).value, '120');
  assert.equal(s1.getRow(13).getCell(8).value, '22,6%');
  assert.equal(s1.getRow(13).getCell(7).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(8).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(13).getCell(9).value, '530,8');
  assert.equal(s1.getRow(13).getCell(9).font?.color?.argb, 'FF0B4F9F');

  // Row 15: TOTAL row (#E8F1FA fill, #0B4F9F bold)
  assert.equal(s1.getRow(15).getCell(1).value, 'TOTAL');
  assert.equal(s1.getRow(15).getCell(2).value, '4');
  assert.equal(s1.getRow(15).getCell(3).value, '1.304');
  assert.equal(s1.getRow(15).getCell(4).value, '66,6%');
  assert.equal(s1.getRow(15).getCell(5).value, '352,5');
  assert.equal(s1.getRow(15).getCell(6).value, '18%');
  assert.equal(s1.getRow(15).getCell(7).value, '300');
  assert.equal(s1.getRow(15).getCell(8).value, '15,3%');
  assert.equal(s1.getRow(15).getCell(9).value, '1.956,5');
  assert.equal((s1.getRow(15).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFE8F1FA');
  assert.equal(s1.getRow(15).getCell(1).font?.color?.argb, 'FF0B4F9F');
  assert.equal(s1.getRow(15).getCell(1).font?.bold, true);

  // --- Sheet 2: Chi_Tiet_Nhan_Su ---
  const s2 = workbook.getWorksheet('Chi_Tiet_Nhan_Su')!;
  assert.equal(s2.pageSetup.orientation, 'landscape');
  assert.equal(s2.pageSetup.fitToPage, true);
  assert.equal(s2.pageSetup.fitToWidth, 1);
  assert.equal(s2.pageSetup.fitToHeight, 0);
  assert.equal(s2.views[0]?.state, 'frozen');
  assert.equal(s2.views[0]?.ySplit, 4);
  assert.ok(s2.autoFilter, 'AutoFilter must be enabled on Chi_Tiet_Nhan_Su');

  const empHeaders = Array.from({ length: 9 }, (_, idx) => s2.getRow(4).getCell(idx + 1).value);
  assert.deepEqual(empHeaders, [
    'Mã NV',
    'Họ tên',
    'Nhóm',
    'Chức vụ',
    'Hành chính',
    'TC 150% (h)',
    'TC 200% (h)',
    'Tổng quy đổi (h)',
    'Ghi chú',
  ]);

  // Sorted descending by Tổng quy đổi (h) within each group:
  // Bảo trì: NV002 (320,8) before NV001 (210)
  assert.equal(s2.getRow(5).getCell(1).value, 'NV002');
  assert.equal(s2.getRow(5).getCell(8).value, '320,8');
  assert.equal(s2.getRow(5).getCell(8).font?.color?.argb, 'FF0B4F9F');
  assert.equal(s2.getRow(5).getCell(9).value, 'Bù muộn–OT: 4h');
  assert.equal(s2.getRow(6).getCell(1).value, 'NV001');
  assert.equal(s2.getRow(6).getCell(9).value, 'Đủ công chuẩn');

  // AUTO 1: NV004 (750) before NV003 (675,7)
  assert.equal(s2.getRow(7).getCell(1).value, 'NV004');
  assert.equal(s2.getRow(7).getCell(8).value, '750');
  assert.equal(s2.getRow(8).getCell(1).value, 'NV003');
  assert.equal(s2.getRow(8).getCell(9).value, 'Trừ KL: 40h • Bù muộn–OT: 2h');

  // Bottom TOTAL row on Sheet 2 (row 9)
  assert.equal(s2.getRow(9).getCell(1).value, 'TOTAL');
  assert.equal(s2.getRow(9).getCell(2).value, '4 nhân sự');
  assert.equal(s2.getRow(9).getCell(5).value, '1.304');
  assert.equal(s2.getRow(9).getCell(6).value, '352,5');
  assert.equal(s2.getRow(9).getCell(7).value, '300');
  assert.equal(s2.getRow(9).getCell(8).value, '1.956,5');

  // Verify solid black 4-side borders on every cell of Part A (A5:D9) and Part B (A12:I15)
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
  assert.deepEqual(
    parsed.worksheets.map((ws) => ws.name),
    ['Tong_Hop_KPI', 'Chi_Tiet_Nhan_Su']
  );
});
