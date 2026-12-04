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
      adminRawHours: 320,
      adminHours: 320,
      ot150RawHours: 140,
      ot150Hours: 210,
      ot200RawHours: 30,
      ot200Hours: 60,
      totalHours: 590,
      adminPct: 54.2,
      ot150Pct: 35.6,
      ot200Pct: 10.2,
      compliancePct: 50,
      adminAlert: true,
      ot150Alert: true,
      ot200Alert: true,
      employeeCount: 4,
      fullPeriodStandardAdminHours: 360,
      ot150BudgetRawHours: 108,
      ot200BudgetRawHours: 18,
      ot150RemainingRawHours: -32,
      ot200RemainingRawHours: -12,
      ot150BudgetUsedPct: 129.6,
      ot200BudgetUsedPct: 166.7,
      lateOtOffsetHours: 2,
      unpaidRegimeDeductedHours: 8,
    },
    byDepartment: [
      {
        key: 'bao tri',
        label: 'Bảo trì',
        thresholds: { ...DEFAULT_WORK_HOURS_THRESHOLDS },
        adminRawHours: 160,
        adminHours: 160,
        ot150RawHours: 20,
        ot150Hours: 30,
        ot200RawHours: 0,
        ot200Hours: 0,
        totalHours: 190,
        adminPct: 84.2,
        ot150Pct: 15.8,
        ot200Pct: 0,
        compliancePct: 100,
        adminAlert: false,
        ot150Alert: false,
        ot200Alert: false,
        employeeCount: 2,
        fullPeriodStandardAdminHours: 180,
        ot150BudgetRawHours: 54,
        ot200BudgetRawHours: 9,
        ot150RemainingRawHours: 34,
        ot200RemainingRawHours: 9,
        ot150BudgetUsedPct: 37,
        ot200BudgetUsedPct: 0,
        lateOtOffsetHours: 0,
        unpaidRegimeDeductedHours: 0,
        employees: [
          {
            employeeId: 'e1',
            employeeCode: 'NV001',
            fullName: 'Nguyễn Văn A',
            department: 'Bảo trì',
            position: 'Nhân viên',
            adminHours: 80,
            ot150RawHours: 10,
            ot150Hours: 15,
            ot200RawHours: 0,
            ot200Hours: 0,
            totalHours: 95,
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
            adminHours: 80,
            ot150RawHours: 10,
            ot150Hours: 15,
            ot200RawHours: 0,
            ot200Hours: 0,
            totalHours: 95,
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
      {
        key: 'jig/auto 2',
        label: 'JIG/AUTO 2',
        thresholds: { ...DEFAULT_WORK_HOURS_THRESHOLDS },
        adminRawHours: 160,
        adminHours: 160,
        ot150RawHours: 120,
        ot150Hours: 180,
        ot200RawHours: 30,
        ot200Hours: 60,
        totalHours: 400,
        adminPct: 40,
        ot150Pct: 45,
        ot200Pct: 15,
        compliancePct: 0,
        adminAlert: true,
        ot150Alert: true,
        ot200Alert: true,
        employeeCount: 2,
        fullPeriodStandardAdminHours: 180,
        ot150BudgetRawHours: 54,
        ot200BudgetRawHours: 9,
        ot150RemainingRawHours: -66,
        ot200RemainingRawHours: -21,
        ot150BudgetUsedPct: 222.2,
        ot200BudgetUsedPct: 333.3,
        lateOtOffsetHours: 2,
        unpaidRegimeDeductedHours: 8,
        employees: [
          {
            employeeId: 'e3',
            employeeCode: 'NV003',
            fullName: 'Lê Thị C',
            department: 'JIG/AUTO 2',
            position: 'Kỹ thuật viên',
            adminHours: 72,
            ot150RawHours: 60,
            ot150Hours: 90,
            ot200RawHours: 15,
            ot200Hours: 30,
            totalHours: 192,
            unpaidDeductedHours: 8,
            regimeDeductedHours: 0,
            unpaidRegimeDeductedHours: 8,
            lateRawHours: 2,
            lateOtOffsetHours: 2,
            lateUncompensatedHours: 0,
            detailSummary: 'Trừ KL: 8h • Bù muộn–OT: 2h',
          },
          {
            employeeId: 'e4',
            employeeCode: 'NV004',
            fullName: 'Phạm Văn D',
            department: 'JIG/AUTO 2',
            position: 'Kỹ thuật viên',
            adminHours: 88,
            ot150RawHours: 60,
            ot150Hours: 90,
            ot200RawHours: 15,
            ot200Hours: 30,
            totalHours: 208,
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

  // Fallback without explicit selectedYear/selectedMonth/selectedWeek
  assert.equal(
    buildDepartmentKpiExportFileName({
      periodMode: 'week',
      periodLabel: 'Tuần 5 (31/01 – 06/02)',
      departmentFilter: 'ALL',
      thresholds: DEFAULT_WORK_HOURS_THRESHOLDS,
      allocation,
    }),
    'Bao_Cao_KPI_Bo_Phan_Tuan_05_2026.xlsx'
  );
});

test('buildDepartmentKpiWorkbook creates Tong_Hop_KPI and Chi_Tiet_Nhan_Su with exact layout, alerts, freeze panes and autofilter', async () => {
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
  assert.equal(
    s1.getCell(1, 1).value,
    'BÁO CÁO GIỜ CÔNG & KPI BỘ PHẬN KỸ THUẬT (Tuần 48/2026)'
  );
  const subtitle = String(s1.getCell(2, 1).value);
  assert.match(subtitle, /Tất cả nhóm/);
  assert.match(subtitle, /28\/11\/2026 – 04\/12\/2026/);
  assert.match(subtitle, /03\/12\/2026/);
  assert.match(subtitle, /Tổng nhân sự: 4/);

  // Section A headers (row 5)
  const secAHeaders = [1, 2, 3, 4, 5, 6].map((c) => s1.getRow(5).getCell(c).value);
  assert.deepEqual(secAHeaders, [
    'Hạng mục (Việt – Hàn)',
    'Mục tiêu',
    'Thực tế (h)',
    'Tỷ lệ thực tế (%)',
    'Hạn mức OT còn lại',
    'Trạng thái',
  ]);
  assert.equal((s1.getRow(5).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FF0B4F9F');

  // Section A 4 rows (rows 6..9)
  assert.match(String(s1.getRow(6).getCell(1).value), /Giờ Hành chính \(100%\)/);
  assert.equal(s1.getRow(6).getCell(3).value, 320);
  assert.equal(s1.getRow(6).getCell(6).value, 'Chưa đạt');
  assert.equal(s1.getRow(6).getCell(6).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(6).getCell(6).font?.bold, true);

  assert.match(String(s1.getRow(7).getCell(1).value), /Tăng ca 150%/);
  assert.equal(s1.getRow(7).getCell(3).value, 210);
  assert.equal(s1.getRow(7).getCell(5).value, -32);
  assert.equal(s1.getRow(7).getCell(6).value, 'Vượt ngưỡng');
  assert.equal(s1.getRow(7).getCell(6).font?.color?.argb, 'FFDC2626');

  assert.match(String(s1.getRow(8).getCell(1).value), /Tăng ca 200%/);
  assert.equal(s1.getRow(8).getCell(3).value, 60);
  assert.equal(s1.getRow(8).getCell(5).value, -12);
  assert.equal(s1.getRow(8).getCell(6).value, 'Vượt ngưỡng');

  assert.match(String(s1.getRow(9).getCell(1).value), /Tổng quỹ giờ quy đổi \(100%\)/);
  assert.equal(s1.getRow(9).getCell(3).value, 590);
  assert.equal(s1.getRow(9).getCell(4).value, 1);

  // Section B headers (row 12)
  const secBHeaders = Array.from({ length: 14 }, (_, idx) =>
    s1.getRow(12).getCell(idx + 1).value
  );
  assert.deepEqual(secBHeaders, [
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
  ]);

  // Row 13: Bảo trì (Đạt)
  assert.equal(s1.getRow(13).getCell(1).value, 'Bảo trì');
  assert.equal(s1.getRow(13).getCell(2).value, 2);
  assert.equal(s1.getRow(13).getCell(11).value, 190);
  assert.equal(s1.getRow(13).getCell(12).value, 34);
  assert.equal(s1.getRow(13).getCell(14).value, 'Đạt');

  // Row 14: JIG/AUTO 2 (Vượt ngưỡng)
  assert.equal(s1.getRow(14).getCell(1).value, 'JIG/AUTO 2');
  assert.equal(s1.getRow(14).getCell(11).value, 400);
  assert.equal(s1.getRow(14).getCell(12).value, -66);
  assert.equal(s1.getRow(14).getCell(12).font?.color?.argb, 'FFDC2626');
  assert.equal(s1.getRow(14).getCell(14).value, 'Vượt ngưỡng');
  assert.equal(s1.getRow(14).getCell(14).font?.color?.argb, 'FFDC2626');

  // Row 15: TỔNG CỘNG BỘ PHẬN
  assert.equal(s1.getRow(15).getCell(1).value, 'TỔNG CỘNG BỘ PHẬN');
  assert.equal(s1.getRow(15).getCell(2).value, 4);
  assert.equal(s1.getRow(15).getCell(11).value, 590);
  assert.equal((s1.getRow(15).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFE8F1FA');
  assert.equal(s1.getRow(15).getCell(1).font?.bold, true);

  // --- Sheet 2: Chi_Tiet_Nhan_Su ---
  const s2 = workbook.getWorksheet('Chi_Tiet_Nhan_Su')!;
  assert.equal(s2.views[0]?.state, 'frozen');
  assert.equal(s2.views[0]?.ySplit, 4);
  assert.ok(s2.autoFilter, 'AutoFilter must be enabled on Chi_Tiet_Nhan_Su');

  const empHeaders = Array.from({ length: 11 }, (_, idx) =>
    s2.getRow(4).getCell(idx + 1).value
  );
  assert.deepEqual(empHeaders, [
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
  ]);
  assert.equal((s2.getRow(4).getCell(1).fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FF0B4F9F');
  assert.equal(s2.getRow(4).getCell(1).font?.color?.argb, 'FFFFFFFF');

  assert.equal(s2.getRow(5).getCell(1).value, 'NV001');
  assert.equal(s2.getRow(5).getCell(11).value, 'Đủ công chuẩn');
  assert.equal(s2.getRow(7).getCell(1).value, 'NV003');
  assert.equal(s2.getRow(7).getCell(11).value, 'Trừ KL: 8h • Bù muộn–OT: 2h');

  // Total row on Sheet 2 (row 9)
  assert.equal(s2.getRow(9).getCell(1).value, 'TỔNG CỘNG');
  assert.equal(s2.getRow(9).getCell(2).value, '4 nhân sự');
  assert.equal(s2.getRow(9).getCell(5).value, 320);
  assert.equal(s2.getRow(9).getCell(6).value, 140);
  assert.equal(s2.getRow(9).getCell(7).value, 210);
  assert.equal(s2.getRow(9).getCell(8).value, 30);
  assert.equal(s2.getRow(9).getCell(9).value, 60);
  assert.equal(s2.getRow(9).getCell(10).value, 590);

  // Round-trip serialize/deserialize XLSX buffer
  const buffer = await workbook.xlsx.writeBuffer();
  const parsed = new ExcelJS.Workbook();
  await parsed.xlsx.load(buffer);
  assert.deepEqual(
    parsed.worksheets.map((ws) => ws.name),
    ['Tong_Hop_KPI', 'Chi_Tiet_Nhan_Su']
  );
});
