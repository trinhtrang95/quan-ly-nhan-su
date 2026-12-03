import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOvertimeImageFilename,
  buildOvertimeTvPsgc2022RenderModel,
  computeOvertimePngLayoutPlan,
  wrapCanvasTextLines,
} from './overtimeImageExportService';
import { OvertimeFormItemRecord } from './overtimeFormsService';
import { overtimeExportService } from './overtimeExportService';
import { Employee } from '../types/hr';

test('buildOvertimeImageFilename formats canonical TC-YYYYMMDD filename cleanly', () => {
  assert.equal(
    buildOvertimeImageFilename('TC-20261128', '2026-11-28'),
    'Phieu_Tang_Ca_TC-20261128.png'
  );
  assert.equal(
    buildOvertimeImageFilename('TC-20261128-DEL-1763600000000', '2026-11-28'),
    'Phieu_Tang_Ca_TC-20261128.png'
  );
  assert.equal(
    buildOvertimeImageFilename('', '2026-12-03'),
    'Phieu_Tang_Ca_TC-20261203.png'
  );
});

test('wrapCanvasTextLines wraps multi-line Vietnamese & Korean text cleanly without exceeding maxWidth', () => {
  const monoMeasure = (txt: string) => txt.length * 6;
  const wrapped = wrapCanvasTextLines(
    monoMeasure,
    'Xử lý các hạng mục sự cố trên Line\n라인 설비 이상 발생 항목 조치',
    90
  );

  assert.equal(wrapped.length >= 4, true);
  for (const line of wrapped) {
    assert.equal(monoMeasure(line) <= 90, true);
  }
});

test('Preview/Print, Canvas PNG, and Excel share 100% identical department, 9-group order, rowSpan, and 20:10 bolding', async () => {
  const employees: Employee[] = [
    {
      id: 'emp-st',
      employeeCode: 'TS01',
      fullName: 'Nguyễn Văn A',
      dob: '',
      gender: 'Nam',
      cccd: '',
      phone: '',
      address: '',
      department: 'ST',
      position: 'Nhân viên',
      joinDate: '',
      avatarUrl: '',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      companyId: '',
    },
    {
      id: 'emp-bt-1',
      employeeCode: 'TS02',
      fullName: 'Trần Văn B',
      dob: '',
      gender: 'Nam',
      cccd: '',
      phone: '',
      address: '',
      department: 'Bảo trì',
      position: 'Nhân viên',
      joinDate: '',
      avatarUrl: '',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      companyId: '',
    },
    {
      id: 'emp-bt-2',
      employeeCode: 'TS03',
      fullName: 'Lê Văn C',
      dob: '',
      gender: 'Nam',
      cccd: '',
      phone: '',
      address: '',
      department: 'Bảo trì',
      position: 'Nhân viên',
      joinDate: '',
      avatarUrl: '',
      standardAnnualLeave: 12,
      status: 'Đang làm việc',
      companyId: '',
    },
  ];

  const items: OvertimeFormItemRecord[] = [
    {
      id: 'i1',
      form_id: 'f1',
      block_order: 0,
      item_order: 0,
      overtime_date: '2026-12-01',
      employee_id: 'emp-st',
      employee_code: 'TS01',
      employee_name: 'Nguyễn Văn A',
      reason_vi: 'Hỗ trợ ST',
      reason_kr: 'ST 지원',
      start_time: '16:10',
      end_time: '18:10',
      total_hours: 2,
      deleted_at: null,
    },
    {
      id: 'i2',
      form_id: 'f1',
      block_order: 1,
      item_order: 0,
      overtime_date: '2026-12-01',
      employee_id: 'emp-bt-1',
      employee_code: 'TS02',
      employee_name: 'Trần Văn B',
      reason_vi: 'Sửa máy',
      reason_kr: '설비 수리',
      start_time: '16:10',
      end_time: '20:10',
      total_hours: 3.5,
      deleted_at: null,
    },
    {
      id: 'i3',
      form_id: 'f1',
      block_order: 1,
      item_order: 1,
      overtime_date: '2026-12-01',
      employee_id: 'emp-bt-2',
      employee_code: 'TS03',
      employee_name: 'Lê Văn C',
      reason_vi: 'Sửa máy',
      reason_kr: '설비 수리',
      start_time: '16:10',
      end_time: '20:10',
      total_hours: 3.5,
      deleted_at: null,
    },
  ];

  const renderModel = buildOvertimeTvPsgc2022RenderModel({
    form: {
      id: 'f1',
      form_code: 'TC-20261201',
      overtime_date: '2026-12-01',
      overtime_dates: ['2026-12-01'],
      department: 'Bộ phận Kỹ thuật',
      total_blocks: 2,
      total_participants: 3,
      total_hours: 9,
      status: 'Đã lưu',
      created_at: '',
      deleted_at: null,
      items,
    },
    employees,
    knownSubGroups: ['ST', 'Bảo trì'],
    preserveBlockOrder: false,
  });

  assert.equal(renderModel.departmentHeaderLabel, 'Bộ phận 부서: Kỹ Thuật 기술');

  const pngRows = renderModel.dateGroups[0].blocks.flatMap((b) => b.rows);
  assert.deepEqual(
    pngRows.map((r) => [
      r.no,
      r.fullName,
      r.isFirstInBlock,
      r.rowSpan,
      r.startTimeFormatted,
      r.endTimeFormatted,
    ]),
    [
      [1, 'Trần Văn B', true, 2, '16h10', '20h10'],
      [2, 'Lê Văn C', false, 2, '16h10', '20h10'],
      [3, 'Nguyễn Văn A', true, 1, '16h10', '18h10'],
    ]
  );

  const { workbook } = await overtimeExportService.buildWorkbook({
    department: 'Bộ phận Kỹ thuật',
    overtimeDate: '2026-12-01',
    blocks: renderModel.blocks,
    employees: renderModel.mergedEmployees,
    knownSubGroups: ['ST', 'Bảo trì'],
    preserveBlockOrder: false,
  });

  const ws = workbook.getWorksheet('TV-PSGC2022')!;
  assert.equal(ws.getCell('A7').value, 'Bộ phận 부서: Kỹ Thuật 기술');
  assert.equal(ws.getCell('B10').value, 'Trần Văn B');
  assert.equal(ws.getCell('B11').value, 'Lê Văn C');
  assert.equal(ws.getCell('B12').value, 'Nguyễn Văn A');
  assert.equal(ws.getCell('G10').value, '20h10');
  assert.equal(ws.getCell('G10').font?.bold, true);
  assert.equal(ws.getCell('G12').value, '18h10');
  assert.equal(ws.getCell('G12').font?.bold, false);
});

test('computeOvertimePngLayoutPlan dynamically expands canvas height for 45 employees including Quản lý chung & unassigned rows without clipping', () => {
  const depts = ['Bảo trì', 'JIG/AUTO 2', 'ST', 'Quản lý chung', 'TBP'];
  const employees: Employee[] = Array.from({ length: 44 }, (_, i) => ({
    id: `emp-${i + 1}`,
    employeeCode: `TS${String(i + 1).padStart(2, '0')}`,
    fullName: `Nhân Sự ${i + 1}`,
    dob: '',
    gender: 'Nam',
    cccd: '',
    phone: '',
    address: '',
    department: depts[i % depts.length],
    position: 'Nhân viên',
    joinDate: '',
    avatarUrl: '',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    companyId: '',
  }));

  const items: OvertimeFormItemRecord[] = [
    ...employees.map((emp, idx) => ({
      id: `item-${idx + 1}`,
      form_id: 'f-45',
      overtime_date: '2026-12-03',
      block_order: idx % depts.length,
      item_order: idx,
      employee_id: emp.id,
      employee_code: emp.employeeCode,
      employee_name: emp.fullName,
      reason_vi: `Công việc nhóm ${emp.department} với mô tả chi tiết cho line sản xuất`,
      reason_kr: `생산 라인 세부 작업 (${emp.department})`,
      start_time: '16:10',
      end_time: '20:10',
      total_hours: 3.5,
      deleted_at: null,
    })),
    {
      id: 'item-45',
      form_id: 'f-45',
      overtime_date: '2026-12-03',
      block_order: 99,
      item_order: 0,
      employee_id: 'legacy-emp-45',
      employee_code: 'OLD45',
      employee_name: 'Nhân Sự Ngoài Danh Sách',
      reason_vi: 'Hỗ trợ đặc biệt',
      reason_kr: '특별 지원',
      start_time: '16:10',
      end_time: '18:10',
      total_hours: 2,
      deleted_at: null,
    },
  ];

  const renderModel = buildOvertimeTvPsgc2022RenderModel({
    form: {
      id: 'f-45',
      form_code: 'TC-20261203',
      overtime_date: '2026-12-03',
      overtime_dates: ['2026-12-03'],
      department: 'Bộ phận Kỹ thuật',
      total_blocks: 6,
      total_participants: 45,
      total_hours: 156,
      status: 'Đã lưu',
      created_at: '',
      deleted_at: null,
      items,
    },
    employees,
    knownSubGroups: depts,
  });

  const plan = computeOvertimePngLayoutPlan(
    renderModel,
    (txt) => txt.length * 6
  );

  assert.equal(plan.totalRowCount, 45);
  assert.equal(plan.measuredSections.length, 1);
  assert.equal(plan.measuredSections[0].rows.length, 45);
  assert.equal(
    plan.measuredSections[0].rows[44].fullName,
    'Nhân Sự Ngoài Danh Sách'
  );
  // Canvas expands well beyond single A4 portrait height (1123px) so all 45 rows + footer fit cleanly
  assert.equal(plan.logicalHeight > 1250, true);
  assert.equal(plan.canvasWidth, 794 * 2);
  assert.equal(plan.canvasHeight, plan.logicalHeight * 2);
});
