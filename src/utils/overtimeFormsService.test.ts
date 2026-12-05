import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeOvertimeFormGroupStatus,
  applyEditedStandardGroupToBlocks,
  buildMergedEmployeesForExport,
  buildOnLeaveEmployeeMapForDate,
  buildOvertimeFormItemsFromBlocks,
  buildPrevDayMultiGroupPayload,
  buildPrevDaySplitPayloads,
  buildPrintableDateGroupsFromBlocks,
  buildPrintableDateGroupsFromItems,
  buildUpdatedOvertimeForm,
  calculateHoursBetween,
  computeConsecutiveReasonRuns,
  computeOvertimeA4Density,
  DEFAULT_OVERTIME_DEPARTMENT,
  evaluateOvertimeDateConflict,
  extractStandardGroupEditSeed,
  filterEmployeesByQuery,
  filterOvertimeForms,
  formatOvertimeDepartmentHeaderLabel,
  formatOvertimeFormCodeDisplay,
  generateOvertimeFormCode,
  getLeaveTypeShortLabel,
  groupSelectedEmployeesByDepartment,
  insertSelectedEmployeeIdByReferenceOrder,
  isLeaveRecordCoveringDate,
  isOvertimeFormLocked,
  isOvertimeTimeBold,
  isSelectionMatchingReferenceOrder,
  moveSelectedEmployeeId,
  orderEmployeesForModalDisplay,
  OVERTIME_STANDARD_GROUPS,
  reconstructBlocksFromItems,
  reorderOvertimeBlocks,
  formatOvertimeGroupCompactLabel,
  resolveDefaultPrimaryOvertimeDate,
  resolveDepartmentLabel,
  resolveOvertimeMainDepartment,
  resolveRepresentativeOvertimeDate,
  resolveValidPrevDayDate,
  shiftIsoDateDays,
  buildPerPersonPayloadSummary,
  hydratePerPersonStateFromEditSeed,
  shouldOpenPerPersonModeFromEditSeed,
  sortOvertimeBlocksByStandardOrder,
  sortParticipantsByReasonScope,
  type OvertimeBlockInput,
  type OvertimeFormWithItems,
  type OvertimeLeaveCheckEntry,
} from './overtimeFormsService';
import {
  computeExcelBlockRowHeight,
  computeExcelDensityConfig,
  OVERTIME_EXCEL_COLUMN_WIDTHS,
  overtimeExportService,
} from './overtimeExportService';
import { buildOvertimeTvPsgc2022RenderModel } from './overtimeImageExportService';
import type { Employee } from '../types/hr';

const sampleEmployees: Employee[] = [
  {
    id: 'emp-1',
    employeeCode: 'NV001',
    fullName: 'Nguyễn Văn A',
    dob: '1992-01-01',
    gender: 'Nam',
    cccd: '012345678901',
    phone: '0901234567',
    address: 'Hà Nội',
    department: 'Kỹ Thuật',
    position: 'Nhân viên',
    joinDate: '2022-01-01',
    avatarUrl: '',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    companyId: 'c1',
  },
  {
    id: 'emp-2',
    employeeCode: 'NV002',
    fullName: 'Trần Thị B',
    dob: '1994-05-10',
    gender: 'Nữ',
    cccd: '012345678902',
    phone: '0901234568',
    address: 'Hà Nội',
    department: 'Kỹ Thuật',
    position: 'Nhân viên',
    joinDate: '2022-01-01',
    avatarUrl: '',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    companyId: 'c1',
  },
];

describe('overtimeFormsService pure logic', () => {
  it('bolds times at or after 20:10 (1210 minutes)', () => {
    assert.equal(isOvertimeTimeBold('20:10'), true);
    assert.equal(isOvertimeTimeBold('20h10'), true);
    assert.equal(isOvertimeTimeBold('21:30'), true);
    assert.equal(isOvertimeTimeBold('20:09'), false);
    assert.equal(isOvertimeTimeBold('16h10'), false);
    assert.equal(isOvertimeTimeBold(''), false);
  });

  it('calculates overtime duration in decimal hours accurately', () => {
    assert.equal(calculateHoursBetween('16:10', '20:10'), 4);
    assert.equal(calculateHoursBetween('16:10', '21:40'), 5.5);
    assert.equal(calculateHoursBetween('20:10', '16:10'), 0);
    assert.equal(calculateHoursBetween('', '20:10'), 0);
  });

  it('generates canonical TC-YYYYMMDD form codes and preserves them on display while stripping soft-delete suffixes', () => {
    const code1 = generateOvertimeFormCode('2026-11-16', []);
    assert.equal(code1, 'TC-20261116');

    const code2 = generateOvertimeFormCode('2026-11-21', [code1]);
    assert.equal(code2, 'TC-20261121');

    assert.equal(formatOvertimeFormCodeDisplay('TC-20261116'), 'TC-20261116');
    assert.equal(
      formatOvertimeFormCodeDisplay('TC-20261116-DEL-1763600000000'),
      'TC-20261116'
    );
  });

  it('builds form items and reconstructs multi-date blocks with custom times intact', () => {
    const blocks: OvertimeBlockInput[] = [
      {
        id: 'b1',
        overtimeDate: '2026-11-16',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-1', 'emp-2'],
        participants: [
          { employeeId: 'emp-1', startTime: '16:10', endTime: '20:10' },
          { employeeId: 'emp-2', startTime: '16:10', endTime: '21:10' },
        ],
      },
      {
        id: 'b2',
        overtimeDate: '2026-11-17',
        reasonVi: 'Sửa máy',
        reasonKr: '설비 수리',
        startTime: '17:00',
        endTime: '20:30',
        selectedEmployeeIds: ['emp-1'],
        participants: [
          { employeeId: 'emp-1', startTime: '17:00', endTime: '20:30' },
        ],
      },
    ];

    const items = buildOvertimeFormItemsFromBlocks(
      'form-1',
      blocks,
      sampleEmployees,
      '2026-11-16'
    );

    assert.equal(items.length, 3);
    assert.equal(items[0].block_order, 0);
    assert.equal(items[0].item_order, 0);
    assert.equal(items[0].employee_name, 'Nguyễn Văn A');
    assert.equal(items[1].end_time, '21:10');
    assert.equal(items[1].total_hours, 5);
    assert.equal(items[2].overtime_date, '2026-11-17');

    const reconstructed = reconstructBlocksFromItems(items);
    assert.equal(reconstructed.length, 2);
    assert.equal(reconstructed[0].participants.length, 2);
    assert.equal(reconstructed[0].participants[1].endTime, '21:10');
    assert.equal(reconstructed[1].overtimeDate, '2026-11-17');

    const printable = buildPrintableDateGroupsFromItems(items);
    assert.equal(printable.length, 2);
    assert.equal(printable[0].formattedDate, '16/11/2026');
    assert.equal(printable[0].blocks[0].rows[0].no, 1);
    assert.equal(printable[0].blocks[0].rows[0].rowSpan, 2);
    assert.equal(printable[0].blocks[0].rows[1].isFirstInBlock, false);
    assert.equal(printable[0].blocks[0].rows[1].endTimeFormatted, '21h10');
    assert.equal(printable[1].formattedDate, '17/11/2026');
    assert.equal(printable[1].blocks[0].rows[0].no, 1);
  });

  it('filters forms by search query, overtime date, and excludes soft-deleted forms', () => {
    const forms: OvertimeFormWithItems[] = [
      {
        id: 'f1',
        form_code: 'TC-20261116-001',
        department: 'Kỹ Thuật',
        overtime_date: '2026-11-16',
        overtime_dates: ['2026-11-16', '2026-11-17'],
        total_blocks: 2,
        total_participants: 4,
        total_hours: 16,
        status: 'Đã lưu',
        created_at: '2026-11-16T08:00:00.000Z',
        deleted_at: null,
        items: [],
      },
      {
        id: 'f2',
        form_code: 'TC-20261115-001',
        department: 'Sản Xuất',
        overtime_date: '2026-11-15',
        overtime_dates: ['2026-11-15'],
        total_blocks: 1,
        total_participants: 2,
        total_hours: 8,
        status: 'Đã lưu',
        created_at: '2026-11-15T08:00:00.000Z',
        deleted_at: null,
        items: [],
      },
      {
        id: 'f3',
        form_code: 'TC-20261116-002',
        department: 'Kỹ Thuật',
        overtime_date: '2026-11-16',
        overtime_dates: ['2026-11-16'],
        total_blocks: 1,
        total_participants: 1,
        total_hours: 4,
        status: 'Đã lưu',
        created_at: '2026-11-16T09:00:00.000Z',
        deleted_at: '2026-11-16T10:00:00.000Z',
        items: [],
      },
    ];

    assert.equal(filterOvertimeForms(forms, '', '').length, 2);
    assert.equal(filterOvertimeForms(forms, 'ky thuat', '').length, 1);
    assert.equal(filterOvertimeForms(forms, 'TC-20261115', '')[0].id, 'f2');
    assert.equal(filterOvertimeForms(forms, '', '2026-11-17')[0].id, 'f1');
    assert.equal(filterOvertimeForms(forms, 'san xuat', '2026-11-16').length, 0);
    assert.equal(filterOvertimeForms(forms, '', '2026-11').length, 2);
    assert.equal(filterOvertimeForms(forms, '', '2026-10').length, 0);

    // isOvertimeFormLocked checks both is_locked boolean and 'Đã chốt' status
    assert.equal(isOvertimeFormLocked(null), false);
    assert.equal(isOvertimeFormLocked({ is_locked: false, status: 'Mới tạo' }), false);
    assert.equal(isOvertimeFormLocked({ is_locked: false, status: 'Đã lưu' }), false);
    assert.equal(isOvertimeFormLocked({ is_locked: true, status: 'Đã lưu' }), true);
    assert.equal(isOvertimeFormLocked({ is_locked: false, status: 'Đã chốt' }), true);
  });

  it('builds an updated overtime form preserving id, form_code, and created_at while recalculating totals', () => {
    const existing: OvertimeFormWithItems = {
      id: 'form-edit-1',
      form_code: 'TC-20261116-005',
      department: 'Kỹ Thuật',
      overtime_date: '2026-11-16',
      overtime_dates: ['2026-11-16'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 4,
      status: 'Đã lưu',
      created_at: '2026-11-16T08:00:00.000Z',
      deleted_at: null,
      items: [],
    };

    const updated = buildUpdatedOvertimeForm(existing, {
      department: 'Sản Xuất',
      overtimeDate: '2026-11-16',
      employees: sampleEmployees,
      blocks: [
        {
          id: 'b-edit-1',
          overtimeDate: '2026-11-16',
          reasonVi: 'Bảo dưỡng máy',
          reasonKr: '정기 보수',
          startTime: '16:10',
          endTime: '20:40',
          selectedEmployeeIds: ['emp-1', 'emp-2'],
          participants: [
            { employeeId: 'emp-1', startTime: '16:10', endTime: '20:40' },
            { employeeId: 'emp-2', startTime: '16:10', endTime: '21:10' },
          ],
        },
      ],
    });

    assert.equal(updated.id, 'form-edit-1');
    assert.equal(updated.form_code, 'TC-20261116-005');
    assert.equal(updated.created_at, '2026-11-16T08:00:00.000Z');
    assert.equal(updated.department, 'Sản Xuất');
    assert.equal(updated.total_participants, 2);
    assert.equal(updated.total_hours, 9.5);
    assert.equal(updated.items.length, 2);
    assert.equal(updated.items[0].reason_vi, 'Bảo dưỡng máy');
    assert.equal(updated.items[1].end_time, '21:10');
    assert.ok(updated.updated_at);
  });

  it('resolves representative overtime_date: exact date for 1-day form, today for >= 2-day form while preserving item dates', () => {
    const singleDayBlocks: OvertimeBlockInput[] = [
      {
        id: 'b-single',
        overtimeDate: '2026-11-19',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-1'],
        participants: [
          { employeeId: 'emp-1', startTime: '16:10', endTime: '20:10' },
        ],
      },
    ];
    assert.equal(
      resolveRepresentativeOvertimeDate(singleDayBlocks, '2026-11-19', '2026-11-20'),
      '2026-11-19'
    );

    const multiDayBlocks: OvertimeBlockInput[] = [
      ...singleDayBlocks,
      {
        id: 'b-day2',
        overtimeDate: '2026-11-20',
        reasonVi: 'Hỗ trợ sản xuất gấp',
        reasonKr: '긴급 생산 지원',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-2'],
        participants: [
          { employeeId: 'emp-2', startTime: '16:10', endTime: '20:10' },
        ],
      },
    ];
    assert.equal(
      resolveRepresentativeOvertimeDate(multiDayBlocks, '2026-11-19', '2026-11-20'),
      '2026-11-20'
    );

    const existing: OvertimeFormWithItems = {
      id: 'form-multi-edit',
      form_code: 'TC-20261120',
      department: 'Kỹ Thuật',
      overtime_date: '2026-11-20',
      overtime_dates: ['2026-11-20'],
      total_blocks: 0,
      total_participants: 0,
      total_hours: 0,
      status: 'Mới tạo',
      created_at: '2026-11-20T08:00:00.000Z',
      deleted_at: null,
      items: [],
    };
    const updatedMulti = buildUpdatedOvertimeForm(
      existing,
      {
        department: 'Kỹ Thuật',
        overtimeDate: '2026-11-19',
        blocks: multiDayBlocks,
        employees: sampleEmployees,
      },
      '2026-11-20'
    );
    assert.equal(updatedMulti.overtime_date, '2026-11-20');
    assert.equal(updatedMulti.status, 'Đã lưu');
    assert.deepEqual(updatedMulti.overtime_dates, ['2026-11-19', '2026-11-20']);
    assert.equal(updatedMulti.items[0].overtime_date, '2026-11-19');
    assert.equal(updatedMulti.items[1].overtime_date, '2026-11-20');

    const emptiedShell = buildUpdatedOvertimeForm(updatedMulti, {
      department: 'Kỹ Thuật',
      overtimeDate: '2026-11-20',
      blocks: [],
      employees: sampleEmployees,
    });
    assert.equal(emptiedShell.overtime_date, '2026-11-20');
    assert.equal(emptiedShell.status, 'Mới tạo');
    assert.equal(emptiedShell.total_participants, 0);
    assert.equal(emptiedShell.total_hours, 0);

    // resolveDefaultPrimaryOvertimeDate picks today if present in block dates, else latest block date
    assert.equal(
      resolveDefaultPrimaryOvertimeDate(['2026-11-19', '2026-11-20'], '2026-11-20'),
      '2026-11-20'
    );
    assert.equal(
      resolveDefaultPrimaryOvertimeDate(['2026-11-18', '2026-11-19'], '2026-11-21'),
      '2026-11-19'
    );
  });

  it('blocks immediately when primaryOvertimeDate already has an active form, ignores soft-deleted/self, and allows earlier-day adjustment blocks when primary date is free', () => {
    const existingForms: OvertimeFormWithItems[] = [
      {
        id: 'existing-active',
        form_code: 'TC-20261119-AB12',
        department: 'ST',
        overtime_date: '2026-11-19',
        overtime_dates: ['2026-11-19'],
        total_blocks: 1,
        total_participants: 1,
        total_hours: 4,
        status: 'Đã lưu',
        created_at: '2026-11-19T08:00:00.000Z',
        deleted_at: null,
        items: [
          {
            id: 'i1',
            form_id: 'existing-active',
            overtime_date: '2026-11-19',
            block_order: 0,
            item_order: 0,
            employee_id: 'emp-1',
            employee_code: 'NV001',
            employee_name: 'Nguyễn Văn A',
            reason_vi: 'Trực sản xuất',
            reason_kr: '생산 당직',
            start_time: '16:10',
            end_time: '20:10',
            total_hours: 4,
            deleted_at: null,
          },
        ],
      },
      {
        id: 'existing-deleted',
        form_code: 'TC-20261118-CD34',
        department: 'Kỹ Thuật',
        overtime_date: '2026-11-18',
        overtime_dates: ['2026-11-18'],
        total_blocks: 1,
        total_participants: 1,
        total_hours: 4,
        status: 'Đã lưu',
        created_at: '2026-11-18T08:00:00.000Z',
        deleted_at: '2026-11-18T12:00:00.000Z',
        items: [],
      },
    ];

    const singleDayConflictBlock: OvertimeBlockInput[] = [
      {
        id: 'b1',
        overtimeDate: '2026-11-19',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-1'],
        participants: [
          { employeeId: 'emp-1', startTime: '16:10', endTime: '20:10' },
        ],
      },
    ];

    // Immediate primaryOvertimeDate conflict check even before blocks are added
    const immediatePrimaryBlocked = evaluateOvertimeDateConflict({
      blocks: [],
      selectedDepartment: 'Bảo trì',
      employees: sampleEmployees,
      existingForms,
      primaryOvertimeDate: '2026-11-19',
      todayIso: '2026-11-20',
    });
    assert.equal(immediatePrimaryBlocked.mode, 'representative_date_blocked');
    assert.equal(immediatePrimaryBlocked.isBlocked, true);
    assert.equal(immediatePrimaryBlocked.conflictingForms[0].id, 'existing-active');

    // Editing the same form excludes itself -> allowed
    const selfEdit = evaluateOvertimeDateConflict({
      blocks: singleDayConflictBlock,
      selectedDepartment: 'ST',
      employees: sampleEmployees,
      existingForms,
      editingFormId: 'existing-active',
      primaryOvertimeDate: '2026-11-19',
      todayIso: '2026-11-20',
    });
    assert.equal(selfEdit.mode, 'none');
    assert.equal(selfEdit.isBlocked, false);

    // Soft-deleted date -> allowed
    const softDeletedDateEval = evaluateOvertimeDateConflict({
      blocks: [{ ...singleDayConflictBlock[0], overtimeDate: '2026-11-18' }],
      selectedDepartment: 'Kỹ Thuật',
      employees: sampleEmployees,
      existingForms,
      primaryOvertimeDate: '2026-11-18',
      todayIso: '2026-11-20',
    });
    assert.equal(softDeletedDateEval.mode, 'none');
    assert.equal(softDeletedDateEval.isBlocked, false);

    // Recording an earlier date (2026-11-19) while primaryOvertimeDate is free (2026-11-20) -> ALLOWED with reminder
    const adjustmentAllowed = evaluateOvertimeDateConflict({
      blocks: singleDayConflictBlock,
      selectedDepartment: 'Kỹ Thuật',
      employees: sampleEmployees,
      existingForms,
      primaryOvertimeDate: '2026-11-20',
      todayIso: '2026-11-20',
    });
    assert.equal(adjustmentAllowed.mode, 'multi_day_reminder');
    assert.equal(adjustmentAllowed.isBlocked, false);
    assert.equal(adjustmentAllowed.representativeDate, '2026-11-20');
    assert.equal(adjustmentAllowed.conflicts[0].date, '2026-11-19');

    // Multi-day blocks when primaryOvertimeDate (2026-11-20) ALREADY has an active form -> BLOCKED
    const multiDayAdjustment: OvertimeBlockInput[] = [
      ...singleDayConflictBlock,
      {
        id: 'b2',
        overtimeDate: '2026-11-20',
        reasonVi: 'Phát sinh giờ',
        reasonKr: '추가 잔업',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-1'],
        participants: [
          { employeeId: 'emp-1', startTime: '16:10', endTime: '20:10' },
        ],
      },
    ];
    const formsWithToday: OvertimeFormWithItems[] = [
      ...existingForms,
      {
        id: 'existing-today',
        form_code: 'TC-20261120-XY99',
        department: 'Kỹ Thuật',
        overtime_date: '2026-11-20',
        overtime_dates: ['2026-11-20'],
        total_blocks: 1,
        total_participants: 1,
        total_hours: 4,
        status: 'Đã lưu',
        created_at: '2026-11-20T08:00:00.000Z',
        deleted_at: null,
        items: [],
      },
    ];
    const caseBBlocked = evaluateOvertimeDateConflict({
      blocks: multiDayAdjustment,
      selectedDepartment: 'Bảo trì',
      employees: sampleEmployees,
      existingForms: formsWithToday,
      primaryOvertimeDate: '2026-11-20',
      todayIso: '2026-11-20',
    });
    assert.equal(caseBBlocked.mode, 'representative_date_blocked');
    assert.equal(caseBBlocked.isBlocked, true);
    assert.equal(caseBBlocked.conflictingForms[0].form_code, 'TC-20261120-XY99');
  });

  it('fixes main department to "Bộ phận Kỹ thuật" even when selecting sub-groups (IOT/ST/Bảo trì), while preserving explicitly configured other departments', () => {
    const knownSubGroups = ['IOT', 'ST', 'Bảo trì', 'PE', 'AUTO 1', 'JIG/AUTO 2'];

    // Default / aliases / sub-groups -> always "Bộ phận Kỹ thuật"
    assert.equal(
      resolveOvertimeMainDepartment('', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );
    assert.equal(
      resolveOvertimeMainDepartment('ALL', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );
    assert.equal(
      resolveOvertimeMainDepartment('Kỹ Thuật', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );
    assert.equal(
      resolveOvertimeMainDepartment('Toàn bộ bộ phận', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );
    assert.equal(
      resolveOvertimeMainDepartment('IOT', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );
    assert.equal(
      resolveOvertimeMainDepartment('Bảo trì', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );
    assert.equal(
      resolveOvertimeMainDepartment('ST', knownSubGroups),
      DEFAULT_OVERTIME_DEPARTMENT
    );

    // Explicitly configured separate department -> preserved
    assert.equal(
      resolveOvertimeMainDepartment('Sản Xuất', knownSubGroups),
      'Sản Xuất'
    );
    assert.equal(
      resolveOvertimeMainDepartment('Bộ phận Nhân sự', knownSubGroups),
      'Bộ phận Nhân sự'
    );

    // resolveDepartmentLabel never overwrites main department with employee sub-groups
    const iotEmployees: Employee[] = [
      { ...sampleEmployees[0], department: 'IOT' },
      { ...sampleEmployees[1], department: 'ST' },
    ];
    const blocks: OvertimeBlockInput[] = [
      {
        id: 'b-iot',
        overtimeDate: '2026-11-21',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-1'],
        participants: [
          { employeeId: 'emp-1', startTime: '16:10', endTime: '20:10' },
        ],
      },
    ];
    assert.equal(
      resolveDepartmentLabel('IOT', blocks, iotEmployees, knownSubGroups),
      'Bộ phận Kỹ thuật'
    );
    assert.equal(
      resolveDepartmentLabel('ALL', blocks, iotEmployees, knownSubGroups),
      'Bộ phận Kỹ thuật'
    );
    assert.equal(
      resolveDepartmentLabel('Sản Xuất', blocks, iotEmployees, knownSubGroups),
      'Sản Xuất'
    );

    // TV-PSGC2022 header label & Excel header formatting
    assert.equal(
      formatOvertimeDepartmentHeaderLabel('Bộ phận Kỹ thuật', knownSubGroups),
      'Bộ phận 부서: Kỹ Thuật 기술'
    );
    assert.equal(
      formatOvertimeDepartmentHeaderLabel('IOT', knownSubGroups),
      'Bộ phận 부서: Kỹ Thuật 기술'
    );
    assert.equal(
      formatOvertimeDepartmentHeaderLabel('ALL', knownSubGroups),
      'Bộ phận 부서: Kỹ Thuật 기술'
    );
    assert.equal(
      formatOvertimeDepartmentHeaderLabel('Sản Xuất', knownSubGroups),
      'Bộ phận / 부서: Sản Xuất'
    );
    assert.equal(
      formatOvertimeDepartmentHeaderLabel('Bộ phận Sản xuất', knownSubGroups),
      'Bộ phận Sản xuất / 부서'
    );
  });

  it('filters active leave records by date range, excludes late_early and soft-deleted rows, and matches by employee_id or employee_code', () => {
    const leaveEntries: OvertimeLeaveCheckEntry[] = [
      {
        id: 'lv-1',
        employeeId: 'emp-1',
        type: 'annual_leave',
        startDate: '2026-11-20',
        endDate: '2026-11-22',
        amount: 3,
        reason: 'Nghỉ phép gia đình',
        createdAt: '2026-11-19',
        approvedBy: 'Admin',
        deletedAt: null,
        isDeleted: false,
      },
      {
        id: 'lv-2',
        employeeId: 'legacy-uuid-not-matching',
        employeeCode: 'nv002',
        type: 'regime_leave',
        regimeSubtype: 'Ốm đau / Viện phí',
        startDate: '2026-11-21',
        endDate: '',
        amount: 1,
        reason: 'Khám bệnh',
        createdAt: '2026-11-20',
        approvedBy: 'Admin',
        deletedAt: null,
      },
      {
        id: 'lv-late',
        employeeId: 'emp-2',
        type: 'late_early',
        startDate: '2026-11-20',
        endDate: '2026-11-20',
        amount: 1,
        reason: 'Đi muộn 1h',
        createdAt: '2026-11-20',
        approvedBy: 'Admin',
        deletedAt: null,
      },
      {
        id: 'lv-deleted',
        employeeId: 'emp-2',
        type: 'unpaid_leave',
        startDate: '2026-11-20',
        endDate: '2026-11-20',
        amount: 1,
        reason: 'Đã hủy đơn',
        createdAt: '2026-11-19',
        approvedBy: 'Admin',
        deletedAt: '2026-11-19T10:00:00.000Z',
      },
    ];

    assert.equal(isLeaveRecordCoveringDate(leaveEntries[0], '2026-11-19'), false);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[0], '2026-11-20'), true);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[0], '2026-11-21'), true);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[0], '2026-11-22'), true);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[0], '2026-11-23'), false);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[1], '2026-11-21'), true);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[2], '2026-11-20'), false);
    assert.equal(isLeaveRecordCoveringDate(leaveEntries[3], '2026-11-20'), false);

    // On 2026-11-20: emp-1 is on annual_leave; emp-2 only has late_early and soft-deleted unpaid_leave -> NOT blocked
    const mapNov20 = buildOnLeaveEmployeeMapForDate(
      '2026-11-20',
      leaveEntries,
      sampleEmployees
    );
    assert.equal(mapNov20.has('emp-1'), true);
    assert.equal(mapNov20.has('emp-2'), false);

    // On 2026-11-21: emp-1 is on annual_leave (middle of range); emp-2 is matched via employeeCode 'nv002' -> BOTH blocked
    const mapNov21 = buildOnLeaveEmployeeMapForDate(
      '2026-11-21',
      leaveEntries,
      sampleEmployees
    );
    assert.equal(mapNov21.has('emp-1'), true);
    assert.equal(mapNov21.has('emp-2'), true);
    assert.equal(
      getLeaveTypeShortLabel(mapNov21.get('emp-2')!),
      'Nghỉ Chế độ (Ốm đau / Viện phí)'
    );
  });

  it('reorders overtime blocks cleanly and preserves custom participant totalHours across round-trips', () => {
    const blocks: OvertimeBlockInput[] = [
      {
        id: 'b1',
        overtimeDate: '2026-11-28',
        reasonVi: 'Nhóm 1',
        reasonKr: '그룹 1',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['emp-1'],
        participants: [
          { employeeId: 'emp-1', startTime: '16:10', endTime: '19:10', totalHours: 2.5 },
        ],
      },
      {
        id: 'b2',
        overtimeDate: '2026-11-28',
        reasonVi: 'Nhóm 2',
        reasonKr: '그룹 2',
        startTime: '16:10',
        endTime: '20:10',
        selectedEmployeeIds: ['emp-2'],
        participants: [
          { employeeId: 'emp-2', startTime: '16:10', endTime: '20:10', totalHours: 3.5 },
        ],
      },
    ];

    const movedDown = reorderOvertimeBlocks(blocks, 0, 'down');
    assert.deepEqual(movedDown.map((b) => b.id), ['b2', 'b1']);
    const movedUp = reorderOvertimeBlocks(movedDown, 1, 'up');
    assert.deepEqual(movedUp.map((b) => b.id), ['b1', 'b2']);
    // Out-of-bounds swaps are no-ops
    assert.deepEqual(reorderOvertimeBlocks(blocks, 0, 'up').map((b) => b.id), ['b1', 'b2']);
    assert.deepEqual(reorderOvertimeBlocks(blocks, 1, 'down').map((b) => b.id), ['b1', 'b2']);

    const items = buildOvertimeFormItemsFromBlocks('f-roundtrip', movedDown, sampleEmployees, '2026-11-28');
    assert.equal(items[0].block_order, 0);
    assert.equal(items[0].employee_id, 'emp-2');
    assert.equal(items[0].total_hours, 3.5);
    assert.equal(items[1].block_order, 1);
    assert.equal(items[1].employee_id, 'emp-1');
    assert.equal(items[1].total_hours, 2.5);

    const reconstructed = reconstructBlocksFromItems(items);
    assert.deepEqual(reconstructed.map((b) => b.id), ['b2', 'b1']);
    assert.equal(reconstructed[0].participants[0].totalHours, 3.5);
    assert.equal(reconstructed[1].participants[0].totalHours, 2.5);
  });

  it('formats compact 1-line group labels for normal, special (Trực sản xuất, Văn phòng, Phát sinh), and duplicate groups', () => {
    const empMap = new Map<string, Employee>([
      [
        'e1',
        {
          id: 'e1',
          employeeCode: 'NV01',
          fullName: 'Nguyễn Hoàng Long',
          dob: '',
          gender: 'Nam',
          cccd: '',
          phone: '',
          address: '',
          department: 'Bảo trì',
          position: 'NV',
          joinDate: '',
          status: 'Đang làm việc',
          standardAnnualLeave: 12,
          avatarUrl: '',
        },
      ],
      [
        'e2',
        {
          id: 'e2',
          employeeCode: 'NV02',
          fullName: 'Nguyễn Thành Công',
          dob: '',
          gender: 'Nam',
          cccd: '',
          phone: '',
          address: '',
          department: 'PE',
          position: 'NV',
          joinDate: '',
          status: 'Đang làm việc',
          standardAnnualLeave: 12,
          avatarUrl: '',
        },
      ],
      [
        'e3',
        {
          id: 'e3',
          employeeCode: 'NV03',
          fullName: 'Trần Văn Nam',
          dob: '',
          gender: 'Nam',
          cccd: '',
          phone: '',
          address: '',
          department: 'AUTO 1',
          position: 'NV',
          joinDate: '',
          status: 'Đang làm việc',
          standardAnnualLeave: 12,
          avatarUrl: '',
        },
      ],
      [
        'e4',
        {
          id: 'e4',
          employeeCode: 'NV04',
          fullName: 'Kiều Thị Minh Lý',
          dob: '',
          gender: 'Nữ',
          cccd: '',
          phone: '',
          address: '',
          department: 'Văn Phòng',
          position: 'NV',
          joinDate: '',
          status: 'Đang làm việc',
          standardAnnualLeave: 12,
          avatarUrl: '',
        },
      ],
      [
        'e5',
        {
          id: 'e5',
          employeeCode: 'NV05',
          fullName: 'Lê Văn A',
          dob: '',
          gender: 'Nam',
          cccd: '',
          phone: '',
          address: '',
          department: 'ST',
          position: 'NV',
          joinDate: '',
          status: 'Đang làm việc',
          standardAnnualLeave: 12,
          avatarUrl: '',
        },
      ],
    ]);

    const blocks: OvertimeBlockInput[] = [
      {
        id: 'g1',
        overtimeDate: '2026-11-28',
        reasonVi: 'Trực sản xuất',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e1', 'e2'],
        participants: [
          { employeeId: 'e1', startTime: '16:10', endTime: '18:10' },
          { employeeId: 'e2', startTime: '16:10', endTime: '18:10' },
        ],
      },
      {
        id: 'g2',
        overtimeDate: '2026-11-28',
        reasonVi: 'Lắp ráp máy',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e3'],
        participants: [{ employeeId: 'e3', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'g3',
        overtimeDate: '2026-11-28',
        reasonVi: 'Hiệu chuẩn',
        reasonKr: '',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['e4'],
        participants: [{ employeeId: 'e4', startTime: '16:10', endTime: '19:10' }],
      },
      {
        id: 'g4',
        overtimeDate: '2026-11-27',
        reasonVi: 'Kiểm tra đơn hàng',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e5'],
        participants: [{ employeeId: 'e5', startTime: '16:10', endTime: '18:10' }],
      },
    ];

    assert.equal(
      formatOvertimeGroupCompactLabel({
        block: blocks[0],
        index: 0,
        formOvertimeDate: '2026-11-28',
        allBlocks: blocks,
        employeeMap: empMap,
      }),
      '#1 Trực sản xuất - Nguyễn Hoàng Long, Nguyễn Thành Công'
    );

    assert.equal(
      formatOvertimeGroupCompactLabel({
        block: blocks[1],
        index: 1,
        formOvertimeDate: '2026-11-28',
        allBlocks: blocks,
        employeeMap: empMap,
      }),
      '#2 AUTO 1'
    );

    assert.equal(
      formatOvertimeGroupCompactLabel({
        block: blocks[2],
        index: 2,
        formOvertimeDate: '2026-11-28',
        allBlocks: blocks,
        employeeMap: empMap,
      }),
      '#3 Văn Phòng - Kiều Thị Minh Lý'
    );

    assert.equal(
      formatOvertimeGroupCompactLabel({
        block: blocks[3],
        index: 3,
        formOvertimeDate: '2026-11-28',
        allBlocks: blocks,
        employeeMap: empMap,
      }),
      '#4 Phát sinh (27/11) - Lê Văn A'
    );
  });

  it('computes 3-tier A4 vertical density classes cleanly without changing horizontal layout', () => {
    const small = computeOvertimeA4Density(8);
    assert.equal(small.tier, 'spacious');
    assert.equal(small.cellPaddingClass, 'py-2');
    assert.match(small.tableTextClass, /11\.5px/);
    assert.equal(small.signatureRowHeightClass, 'h-16');

    const medium = computeOvertimeA4Density(18);
    assert.equal(medium.tier, 'compact');
    assert.equal(medium.cellPaddingClass, 'py-1');
    assert.match(medium.tableTextClass, /10\.5px/);
    assert.equal(medium.signatureRowHeightClass, 'h-13');

    const dense = computeOvertimeA4Density(25);
    assert.equal(dense.tier, 'dense');
    assert.equal(dense.cellPaddingClass, 'py-\[2px\]');
    assert.match(dense.tableTextClass, /9\.5px/);
    assert.equal(dense.signatureRowHeightClass, 'h-11');
    assert.equal(dense.dateGroupMarginClass, 'mb-2');
  });

  it('builds Excel workbook with synchronized 7-column widths, wrapped reason heights, and A4 portrait pageSetup', async () => {
    const manyEmployees: Employee[] = Array.from({ length: 24 }, (_, idx) => ({
      ...sampleEmployees[0],
      id: `emp-${idx + 1}`,
      employeeCode: `NV${String(idx + 1).padStart(3, '0')}`,
      fullName: idx === 0 ? 'Nguyễn Hoàng Quang Huy' : `Nhân sự ${idx + 1}`,
    }));

    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-11-28',
      employees: manyEmployees,
      preserveBlockOrder: true,
      blocks: [
        {
          id: 'blk-1',
          overtimeDate: '2026-11-28',
          reasonVi: 'Xử lý sự cố trên line lắp ráp tự động rất dài để kiểm tra tự động xuống dòng\nThay bánh xe máy uốn chân pin S line',
          reasonKr: '라인 설비 이상 발생 항목 조치\n핀 벤딩기 휠 교체',
          startTime: '16:10',
          endTime: '20:10',
          selectedEmployeeIds: manyEmployees.slice(0, 2).map((e) => e.id),
        },
        {
          id: 'blk-2',
          overtimeDate: '2026-11-28',
          reasonVi: 'Trực sản xuất',
          reasonKr: '생산 당직',
          startTime: '16:10',
          endTime: '18:10',
          selectedEmployeeIds: manyEmployees.slice(2).map((e) => e.id),
        },
      ],
    });

    const sheet = workbook.getWorksheet('TV-PSGC2022');
    assert.ok(sheet);
    assert.equal(sheet.getColumn(1).width, OVERTIME_EXCEL_COLUMN_WIDTHS.no);
    assert.equal(sheet.getColumn(2).width, OVERTIME_EXCEL_COLUMN_WIDTHS.employeeName);
    const reasonCombinedWidth =
      (sheet.getColumn(3).width || 0) +
      (sheet.getColumn(4).width || 0) +
      (sheet.getColumn(5).width || 0);
    assert.equal(reasonCombinedWidth, 42);
    assert.equal(sheet.getColumn(6).width, 11);
    assert.equal(sheet.getColumn(7).width, 11);
    assert.equal(sheet.getColumn(8).width, 14);
    assert.equal(sheet.getColumn(9).width, 10);

    assert.equal(sheet.pageSetup.paperSize, 9);
    assert.equal(sheet.pageSetup.orientation, 'portrait');
    assert.equal(sheet.pageSetup.fitToPage, true);
    assert.equal(sheet.pageSetup.fitToWidth, 1);
    assert.equal(sheet.pageSetup.fitToHeight, 1);
    assert.equal(sheet.pageSetup.margins?.left, 0.35);
    assert.equal(sheet.pageSetup.margins?.right, 0.35);

    // Row 10 is first data row: reason wraps across multiple lines -> taller than dense base 17
    const firstDataRow = sheet.getRow(10);
    assert.equal(firstDataRow.getCell('B').value, 'Nguyễn Hoàng Quang Huy');
    assert.equal(firstDataRow.getCell('C').alignment?.wrapText, true);
    assert.ok((firstDataRow.height || 0) > computeExcelDensityConfig(24).baseRowHeight);

    // Row 12 is second block with 22 rows and short 2-line reason -> uses dense baseRowHeight 17
    const denseRow = sheet.getRow(12);
    assert.equal(denseRow.height, 17);

    // Over 35 rows sets fitToHeight = 0 for clean multi-page pagination
    assert.equal(computeExcelDensityConfig(36).fitToHeight, 0);
    assert.ok(
      computeExcelBlockRowHeight('Dòng 1\nDòng 2\nDòng 3\nDòng 4', 1, 10) >= 60
    );
  });

  it('analyzes fixed 9-item overtime group status with distinct prior dates, production duty, and normalized dept names', () => {
    assert.equal(OVERTIME_STANDARD_GROUPS.length, 9);
    assert.equal(shiftIsoDateDays('2026-11-30', -1), '2026-11-29');
    assert.equal(shiftIsoDateDays('2026-11-30', -2), '2026-11-28');

    const deptEmployees: Employee[] = [
      { ...sampleEmployees[0], id: 'e-bt', employeeCode: 'NV101', fullName: 'NV Bảo trì', department: 'Bảo trì' },
      { ...sampleEmployees[0], id: 'e-vp', employeeCode: 'NV102', fullName: 'NV Văn phòng', department: 'Văn Phòng' },
      { ...sampleEmployees[0], id: 'e-pe', employeeCode: 'NV103', fullName: 'NV PE', department: 'PE' },
      { ...sampleEmployees[0], id: 'e-truc', employeeCode: 'NV104', fullName: 'NV Trực', department: 'AUTO 1' },
    ];
    const empMap = new Map(deptEmployees.map((e) => [e.id, e]));

    const blocks: OvertimeBlockInput[] = [
      {
        id: 'b-d2',
        overtimeDate: '2026-11-28',
        reasonVi: 'Phát sinh xử lý line',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-pe'],
        participants: [{ employeeId: 'e-pe', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'b-d1',
        overtimeDate: '2026-11-29',
        reasonVi: 'Phát sinh hôm qua',
        reasonKr: '',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['e-pe'],
        participants: [{ employeeId: 'e-pe', startTime: '16:10', endTime: '19:10' }],
      },
      {
        id: 'b-prod',
        overtimeDate: '2026-11-30',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-truc'],
        participants: [{ employeeId: 'e-truc', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'b-vp',
        overtimeDate: '2026-11-30',
        reasonVi: 'Kiểm kê cuối tháng',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-vp'],
        participants: [{ employeeId: 'e-vp', startTime: '16:10', endTime: '18:10' }],
      },
    ];

    const status = analyzeOvertimeFormGroupStatus(blocks, '2026-11-30', empMap);
    assert.equal(status.prev_day.isRegistered, true);
    assert.equal(status.prev_day.count, 2);
    assert.equal(status.prev_day.badgeText, '2 ngày');

    assert.equal(status.production_duty.isRegistered, true);
    assert.equal(status.production_duty.count, 1);
    assert.equal(status.production_duty.badgeText, '1 người');

    // Normalized 'Văn Phòng' -> matches #9 'Văn phòng'
    assert.equal(status.van_phong.isRegistered, true);
    assert.equal(status.van_phong.count, 1);
    assert.equal(status.van_phong.badgeText, '1 người');

    // PE only worked on prior days -> current-day PE group stays unregistered
    assert.equal(status.pe.isRegistered, false);
    assert.equal(status.bao_tri.isRegistered, false);
  });

  it('auto-sorts overtime blocks according to standard 1 -> 9 priority with D-2 before D-1', () => {
    const deptEmployees: Employee[] = [
      { ...sampleEmployees[0], id: 'e-bt', employeeCode: 'NV101', fullName: 'NV Bảo trì', department: 'Bảo trì' },
      { ...sampleEmployees[0], id: 'e-vp', employeeCode: 'NV102', fullName: 'NV Văn phòng', department: 'Văn Phòng' },
      { ...sampleEmployees[0], id: 'e-pe', employeeCode: 'NV103', fullName: 'NV PE', department: 'PE' },
      { ...sampleEmployees[0], id: 'e-truc', employeeCode: 'NV104', fullName: 'NV Trực', department: 'AUTO 1' },
    ];
    const empMap = new Map(deptEmployees.map((e) => [e.id, e]));

    const unsorted: OvertimeBlockInput[] = [
      {
        id: 'vp',
        overtimeDate: '2026-11-30',
        reasonVi: 'Hỗ trợ văn phòng',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-vp'],
        participants: [{ employeeId: 'e-vp', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'd1',
        overtimeDate: '2026-11-29',
        reasonVi: 'Phát sinh D-1',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-pe'],
        participants: [{ employeeId: 'e-pe', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'bt',
        overtimeDate: '2026-11-30',
        reasonVi: 'Bảo dưỡng máy',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-bt'],
        participants: [{ employeeId: 'e-bt', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'prod',
        overtimeDate: '2026-11-30',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-truc'],
        participants: [{ employeeId: 'e-truc', startTime: '16:10', endTime: '18:10' }],
      },
      {
        id: 'd2',
        overtimeDate: '2026-11-28',
        reasonVi: 'Phát sinh D-2',
        reasonKr: '',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-pe'],
        participants: [{ employeeId: 'e-pe', startTime: '16:10', endTime: '18:10' }],
      },
    ];

    const sorted = sortOvertimeBlocksByStandardOrder(unsorted, '2026-11-30', empMap);
    assert.deepEqual(
      sorted.map((b) => b.id),
      ['d2', 'd1', 'prod', 'bt', 'vp']
    );
  });

  it('preserves participant order when row #1 has a custom reason and merges consecutive runs (#2-#3) in preview and Excel', async () => {
    const threeEmps: Employee[] = [
      { ...sampleEmployees[0], id: 'emp-a', employeeCode: 'NV001', fullName: 'Kiều Thị Minh Lý' },
      { ...sampleEmployees[0], id: 'emp-b', employeeCode: 'NV002', fullName: 'Trần Thị B' },
      { ...sampleEmployees[0], id: 'emp-c', employeeCode: 'NV003', fullName: 'Lê Văn C' },
    ];

    // emp-a (#1) has a custom reason while emp-b (#2) and emp-c (#3) share the block reason
    const rawParticipants = [
      {
        employeeId: 'emp-a',
        startTime: '16:10',
        endTime: '20:10',
        reasonVi: 'Sửa jig riêng cho line 2',
        reasonKr: '라인 2 전용 지그 수리',
      },
      { employeeId: 'emp-b', startTime: '16:10', endTime: '18:10' },
      { employeeId: 'emp-c', startTime: '16:10', endTime: '18:10' },
    ];

    const sortedParticipants = sortParticipantsByReasonScope(
      rawParticipants,
      'Trực sản xuất',
      '생산 당직'
    );
    assert.deepEqual(
      sortedParticipants.map((p) => p.employeeId),
      ['emp-a', 'emp-b', 'emp-c']
    );

    const block: OvertimeBlockInput = {
      id: 'blk-mixed',
      overtimeDate: '2026-11-30',
      reasonVi: 'Trực sản xuất',
      reasonKr: '생산 당직',
      startTime: '16:10',
      endTime: '18:10',
      selectedEmployeeIds: sortedParticipants.map((p) => p.employeeId),
      participants: sortedParticipants,
    };

    const items = buildOvertimeFormItemsFromBlocks(
      'form-1',
      [block],
      threeEmps,
      '2026-11-30'
    );
    assert.equal(items.length, 3);
    assert.equal(items[0].employee_name, 'Kiều Thị Minh Lý');
    assert.equal(items[0].reason_vi, 'Sửa jig riêng cho line 2');
    assert.equal(items[1].employee_name, 'Trần Thị B');
    assert.equal(items[1].reason_vi, 'Trực sản xuất');
    assert.equal(items[2].employee_name, 'Lê Văn C');
    assert.equal(items[2].reason_vi, 'Trực sản xuất');

    const reconstructed = reconstructBlocksFromItems(items);
    assert.equal(reconstructed.length, 1);
    assert.equal(reconstructed[0].reasonVi, 'Trực sản xuất');
    assert.equal(reconstructed[0].reasonKr, '생산 당직');
    assert.deepEqual(reconstructed[0].selectedEmployeeIds, ['emp-a', 'emp-b', 'emp-c']);
    assert.equal(reconstructed[0].participants[0].reasonVi, 'Sửa jig riêng cho line 2');
    assert.equal(reconstructed[0].participants[1].reasonVi, undefined);

    const printable = buildPrintableDateGroupsFromItems(items, {
      employees: threeEmps,
      shellOvertimeDate: '2026-11-30',
    });
    assert.equal(printable.length, 1);
    const rows = printable[0].blocks[0].rows;
    assert.equal(rows.length, 3);
    // Row 0 (Kiều Thị Minh Lý) stays first with unmerged rowSpan = 1
    assert.equal(rows[0].fullName, 'Kiều Thị Minh Lý');
    assert.equal(rows[0].isFirstInBlock, true);
    assert.equal(rows[0].rowSpan, 1);
    assert.match(rows[0].combinedReason, /Sửa jig riêng cho line 2/);
    // Rows 1-2 share identical consecutive reason -> merged rowSpan = 2
    assert.equal(rows[1].fullName, 'Trần Thị B');
    assert.equal(rows[1].isFirstInBlock, true);
    assert.equal(rows[1].rowSpan, 2);
    assert.equal(rows[2].fullName, 'Lê Văn C');
    assert.equal(rows[2].isFirstInBlock, false);
    assert.equal(rows[2].rowSpan, 2);

    // Verify Excel workbook keeps Kiều Thị Minh Lý on row 10 (C10:E10) and merges C11:E12
    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-11-30',
      employees: threeEmps,
      blocks: [block],
    });
    const sheet = workbook.getWorksheet('TV-PSGC2022');
    assert.ok(sheet);
    assert.equal(sheet.getRow(10).getCell('B').value, 'Kiều Thị Minh Lý');
    assert.equal(sheet.getRow(11).getCell('B').value, 'Trần Thị B');
    assert.equal(sheet.getRow(12).getCell('B').value, 'Lê Văn C');
    assert.equal(
      sheet.getRow(10).getCell('C').value,
      'Sửa jig riêng cho line 2\n라인 2 전용 지그 수리'
    );
    assert.equal(sheet.getRow(11).getCell('C').value, 'Trực sản xuất\n생산 당직');
    assert.equal(sheet.getRow(12).getCell('C').master, sheet.getRow(11).getCell('C'));
    assert.notEqual(sheet.getRow(10).getCell('C').master, sheet.getRow(11).getCell('C'));
  });

  it('does not merge non-adjacent rows with matching reasons when a different reason sits between them', async () => {
    const threeEmps: Employee[] = [
      { ...sampleEmployees[0], id: 'emp-a', employeeCode: 'NV001', fullName: 'Nguyễn Văn A' },
      { ...sampleEmployees[0], id: 'emp-b', employeeCode: 'NV002', fullName: 'Trần Thị B' },
      { ...sampleEmployees[0], id: 'emp-c', employeeCode: 'NV003', fullName: 'Lê Văn C' },
    ];

    const block: OvertimeBlockInput = {
      id: 'blk-sandwich',
      overtimeDate: '2026-11-30',
      reasonVi: 'Kiểm tra máy',
      reasonKr: '설비 점검',
      startTime: '16:10',
      endTime: '18:10',
      selectedEmployeeIds: ['emp-a', 'emp-b', 'emp-c'],
      participants: [
        { employeeId: 'emp-a', startTime: '16:10', endTime: '18:10' },
        {
          employeeId: 'emp-b',
          startTime: '16:10',
          endTime: '19:10',
          reasonVi: 'Họp kỹ thuật',
          reasonKr: '기술 회의',
        },
        { employeeId: 'emp-c', startTime: '16:10', endTime: '18:10' },
      ],
    };

    const items = buildOvertimeFormItemsFromBlocks(
      'form-sandwich',
      [block],
      threeEmps,
      '2026-11-30'
    );
    const printable = buildPrintableDateGroupsFromItems(items, {
      employees: threeEmps,
      shellOvertimeDate: '2026-11-30',
    });
    const rows = printable[0].blocks[0].rows;
    assert.deepEqual(
      rows.map((r) => ({ isFirst: r.isFirstInBlock, span: r.rowSpan })),
      [
        { isFirst: true, span: 1 },
        { isFirst: true, span: 1 },
        { isFirst: true, span: 1 },
      ]
    );

    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-11-30',
      employees: threeEmps,
      blocks: [block],
    });
    const sheet = workbook.getWorksheet('TV-PSGC2022');
    assert.ok(sheet);
    assert.notEqual(sheet.getRow(12).getCell('C').master, sheet.getRow(10).getCell('C'));
    assert.equal(sheet.getRow(10).getCell('C').value, 'Kiểm tra máy\n설비 점검');
    assert.equal(sheet.getRow(11).getCell('C').value, 'Họp kỹ thuật\n기술 회의');
    assert.equal(sheet.getRow(12).getCell('C').value, 'Kiểm tra máy\n설비 점검');
  });

  it('merges adjacent custom-reason rows when both Vietnamese and Korean reasons match, and supports modal up/down reordering helpers', () => {
    const { runs, rowMeta } = computeConsecutiveReasonRuns(
      [
        { vi: 'Lý do A', kr: '이유 A' },
        { vi: 'Lý do A', kr: '이유 A' },
        { vi: 'Lý do A', kr: '이유 B' },
      ],
      (item) => ({ reasonVi: item.vi, reasonKr: item.kr })
    );
    assert.equal(runs.length, 2);
    assert.equal(rowMeta[0].isFirstInRun, true);
    assert.equal(rowMeta[0].rowSpan, 2);
    assert.equal(rowMeta[1].isFirstInRun, false);
    assert.equal(rowMeta[2].isFirstInRun, true);
    assert.equal(rowMeta[2].rowSpan, 1);

    const refIds = ['e1', 'e2', 'e3', 'e4'];
    let selected = insertSelectedEmployeeIdByReferenceOrder([], 'e3', refIds, false);
    selected = insertSelectedEmployeeIdByReferenceOrder(selected, 'e1', refIds, false);
    assert.deepEqual(selected, ['e1', 'e3']);
    assert.equal(isSelectionMatchingReferenceOrder(selected, refIds), true);

    const movedDown = moveSelectedEmployeeId(selected, 'e1', 'down');
    assert.deepEqual(movedDown, ['e3', 'e1']);
    assert.equal(isSelectionMatchingReferenceOrder(movedDown, refIds), false);

    const movedUp = moveSelectedEmployeeId(movedDown, 'e1', 'up');
    assert.deepEqual(movedUp, ['e1', 'e3']);

    const refObjs = refIds.map((id) => ({ id }));
    assert.deepEqual(
      orderEmployeesForModalDisplay(refObjs, ['e3', 'e1']).map((e) => e.id),
      ['e3', 'e2', 'e1', 'e4']
    );
  });

  it('filters employees by accented/unaccented Vietnamese name or employeeCode without mutating list', () => {
    const list = [
      { id: '1', fullName: 'Nguyễn Đức Hưởng', employeeCode: '13091801' },
      { id: '2', fullName: 'Đoàn Văn Chiến', employeeCode: '13010601' },
      { id: '3', fullName: 'Nguyễn Mạnh Đạt', employeeCode: '24010002' },
    ];

    assert.equal(filterEmployeesByQuery(list, '').length, 3);
    assert.deepEqual(
      filterEmployeesByQuery(list, 'duc huong').map((e) => e.id),
      ['1']
    );
    assert.deepEqual(
      filterEmployeesByQuery(list, 'ĐỨC HƯỞNG').map((e) => e.id),
      ['1']
    );
    assert.deepEqual(
      filterEmployeesByQuery(list, 'doan').map((e) => e.id),
      ['2']
    );
    assert.deepEqual(
      filterEmployeesByQuery(list, '2401').map((e) => e.id),
      ['3']
    );
    assert.deepEqual(filterEmployeesByQuery(list, 'khongton'), []);
  });

  it('extracts standard group edit seed preserving shared/custom times & reasons and overwrites the block without duplication', () => {
    const emps: Employee[] = [
      { ...sampleEmployees[0], id: 'e-truc-1', employeeCode: 'NV01', fullName: 'Trực Một', department: 'AUTO 1' },
      { ...sampleEmployees[0], id: 'e-truc-2', employeeCode: 'NV02', fullName: 'Trực Hai', department: 'PE' },
      { ...sampleEmployees[0], id: 'e-bt-1', employeeCode: 'NV03', fullName: 'Bảo Trì Một', department: 'Bảo trì' },
      { ...sampleEmployees[0], id: 'e-bt-2', employeeCode: 'NV04', fullName: 'Bảo Trì Hai', department: 'Bảo trì' },
    ];
    const empMap = new Map(emps.map((e) => [e.id, e]));

    const blocks: OvertimeBlockInput[] = [
      {
        id: 'blk-prod',
        overtimeDate: '2026-11-30',
        reasonVi: 'Trực sản xuất',
        reasonKr: '생산 당직',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-truc-1', 'e-truc-2'],
        participants: [
          { employeeId: 'e-truc-1', startTime: '16:10', endTime: '18:10' },
          {
            employeeId: 'e-truc-2',
            startTime: '16:10',
            endTime: '20:10',
            reasonVi: 'Trực sản xuất & hỗ trợ đổi model',
            reasonKr: '생산 당직 및 모델 변경 지원',
          },
        ],
      },
      {
        id: 'blk-bt',
        overtimeDate: '2026-11-30',
        reasonVi: 'Bảo dưỡng máy CNC',
        reasonKr: 'CNC 설비 보수',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['e-bt-1'],
        participants: [
          { employeeId: 'e-bt-1', startTime: '16:10', endTime: '19:10' },
        ],
      },
    ];

    const prodDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'production_duty')!;
    const iotDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'iot')!;
    const btDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'bao_tri')!;

    // Unregistered group returns null
    assert.equal(
      extractStandardGroupEditSeed({
        blocks,
        groupDef: iotDef,
        shellOvertimeDate: '2026-11-30',
        employeeMap: empMap,
      }),
      null
    );

    // Production duty seed extracts shared + custom times & reasons accurately
    const prodSeed = extractStandardGroupEditSeed({
      blocks,
      groupDef: prodDef,
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });
    assert.ok(prodSeed);
    assert.deepEqual(prodSeed.editingBlockIndices, [0]);
    assert.equal(prodSeed.startTime, '16:10');
    assert.equal(prodSeed.endTime, '18:10');
    assert.equal(prodSeed.reasonVi, 'Trực sản xuất');
    assert.equal(prodSeed.reasonKr, '생산 당직');
    assert.deepEqual(prodSeed.selectedEmployeeIds, ['e-truc-1', 'e-truc-2']);
    assert.deepEqual(prodSeed.customTimes, {
      'e-truc-2': { startTime: '16:10', endTime: '20:10' },
    });
    assert.deepEqual(prodSeed.customReasons, {
      'e-truc-2': {
        reasonVi: 'Trực sản xuất & hỗ trợ đổi model',
        reasonKr: '생산 당직 및 모델 변경 지원',
      },
    });

    // Editing Bảo trì: add e-bt-2 and change endTime to 20:40 -> overwrites blk-bt in place (no duplicate block)
    const btSeed = extractStandardGroupEditSeed({
      blocks,
      groupDef: btDef,
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });
    assert.ok(btSeed);
    assert.deepEqual(btSeed.editingBlockIndices, [1]);

    const updatedBlocks = applyEditedStandardGroupToBlocks({
      existingBlocks: blocks,
      editingBlockIndices: btSeed.editingBlockIndices,
      groupDef: btDef,
      editedPayload: {
        overtimeDate: '2026-11-30',
        startTime: '16:10',
        endTime: '20:40',
        reasonVi: 'Bảo dưỡng máy CNC & kiểm tra khí nén',
        reasonKr: 'CNC 설비 보수 및 공압 점검',
        selectedEmployeeIds: ['e-bt-1', 'e-bt-2'],
        customTimes: {},
        customReasons: {},
      },
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });

    assert.equal(updatedBlocks.length, 2);
    assert.equal(updatedBlocks[0].id, 'blk-prod');
    assert.equal(updatedBlocks[1].id, 'blk-bt');
    assert.equal(updatedBlocks[1].endTime, '20:40');
    assert.deepEqual(updatedBlocks[1].selectedEmployeeIds, ['e-bt-1', 'e-bt-2']);

    const nextStatus = analyzeOvertimeFormGroupStatus(
      updatedBlocks,
      '2026-11-30',
      empMap
    );
    assert.equal(nextStatus.bao_tri.count, 2);
    assert.equal(nextStatus.bao_tri.badgeText, '2 người');
  });

  it('reconstructs canonical employeeIds from employee_code/fullName fallback when DB row lost UUID employee_id', () => {
    const customEmps: Employee[] = [
      { ...sampleEmployees[0], id: 'local-emp-a', employeeCode: '24010011', fullName: 'Phạm Văn An', department: 'Bảo trì' },
      { ...sampleEmployees[0], id: 'local-emp-b', employeeCode: '24010012', fullName: 'Trần Thị Bình', department: 'ST' },
    ];
    const reconstructed = reconstructBlocksFromItems(
      [
        {
          id: 'supabase-row-uuid-1',
          form_id: 'form-1',
          overtime_date: '2026-11-30',
          block_order: 0,
          item_order: 0,
          employee_id: 'supabase-row-uuid-1',
          employee_code: '24010011',
          employee_name: 'Phạm Văn An',
          reason_vi: 'Bảo dưỡng máy',
          reason_kr: '설비 보수',
          start_time: '16:10',
          end_time: '19:10',
          total_hours: 3,
          deleted_at: null,
        },
        {
          id: 'supabase-row-uuid-2',
          form_id: 'form-1',
          overtime_date: '2026-11-30',
          block_order: 1,
          item_order: 0,
          employee_id: 'supabase-row-uuid-2',
          employee_code: '',
          employee_name: 'Trần Thị Bình',
          reason_vi: 'Kiểm tra ST',
          reason_kr: 'ST 점검',
          start_time: '16:10',
          end_time: '18:10',
          total_hours: 2,
          deleted_at: null,
        },
      ],
      customEmps
    );
    assert.equal(reconstructed.length, 2);
    assert.deepEqual(reconstructed[0].selectedEmployeeIds, ['local-emp-a']);
    assert.equal(reconstructed[0].participants[0].employeeId, 'local-emp-a');
    assert.deepEqual(reconstructed[1].selectedEmployeeIds, ['local-emp-b']);
    assert.equal(reconstructed[1].participants[0].employeeId, 'local-emp-b');
  });

  it('clears a group block to "Không tăng ca" when saving 0 employees in Edit Mode, preserving residual/other blocks or resetting shell to Mới tạo', () => {
    const emps: Employee[] = [
      { ...sampleEmployees[0], id: 'e-bt-1', employeeCode: 'NV01', fullName: 'Bảo Trì 1', department: 'Bảo trì' },
      { ...sampleEmployees[0], id: 'e-st-1', employeeCode: 'NV02', fullName: 'ST 1', department: 'ST' },
      { ...sampleEmployees[0], id: 'e-pe-1', employeeCode: 'NV03', fullName: 'PE 1', department: 'PE' },
    ];
    const empMap = new Map(emps.map((e) => [e.id, e]));
    const btDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'bao_tri')!;
    const stDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'st')!;

    // Case 1: Form has Bảo trì + ST; clearing Bảo trì keeps ST intact and clears Bảo trì check
    const twoGroupBlocks: OvertimeBlockInput[] = [
      {
        id: 'blk-bt',
        overtimeDate: '2026-11-30',
        reasonVi: 'Bảo dưỡng máy',
        reasonKr: '설비 보수',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['e-bt-1'],
        participants: [{ employeeId: 'e-bt-1', startTime: '16:10', endTime: '19:10' }],
      },
      {
        id: 'blk-st',
        overtimeDate: '2026-11-30',
        reasonVi: 'Kiểm tra ST',
        reasonKr: 'ST 점검',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-st-1'],
        participants: [{ employeeId: 'e-st-1', startTime: '16:10', endTime: '18:10' }],
      },
    ];

    const afterClearBt = applyEditedStandardGroupToBlocks({
      existingBlocks: twoGroupBlocks,
      editingBlockIndices: [0],
      groupDef: btDef,
      editedPayload: {
        overtimeDate: '2026-11-30',
        startTime: '16:10',
        endTime: '19:10',
        reasonVi: '',
        reasonKr: '',
        selectedEmployeeIds: [],
        customTimes: {},
        customReasons: {},
      },
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });
    assert.equal(afterClearBt.length, 1);
    assert.equal(afterClearBt[0].id, 'blk-st');

    const statusAfterClearBt = analyzeOvertimeFormGroupStatus(
      afterClearBt,
      '2026-11-30',
      empMap
    );
    assert.equal(statusAfterClearBt.bao_tri.isRegistered, false);
    assert.equal(statusAfterClearBt.bao_tri.count, 0);
    assert.equal(statusAfterClearBt.st.isRegistered, true);
    assert.equal(statusAfterClearBt.st.count, 1);

    // Case 2: Mixed block containing Bảo trì + PE; clearing Bảo trì preserves PE residual participant
    const mixedBlocks: OvertimeBlockInput[] = [
      {
        id: 'blk-mixed',
        overtimeDate: '2026-11-30',
        reasonVi: 'Hỗ trợ line',
        reasonKr: '라인 지원',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-bt-1', 'e-pe-1'],
        participants: [
          { employeeId: 'e-bt-1', startTime: '16:10', endTime: '18:10' },
          { employeeId: 'e-pe-1', startTime: '16:10', endTime: '18:10' },
        ],
      },
    ];
    const afterClearMixedBt = applyEditedStandardGroupToBlocks({
      existingBlocks: mixedBlocks,
      editingBlockIndices: [0],
      groupDef: btDef,
      editedPayload: {
        overtimeDate: '2026-11-30',
        startTime: '16:10',
        endTime: '18:10',
        reasonVi: '',
        reasonKr: '',
        selectedEmployeeIds: [],
        customTimes: {},
        customReasons: {},
      },
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });
    assert.equal(afterClearMixedBt.length, 1);
    assert.deepEqual(afterClearMixedBt[0].selectedEmployeeIds, ['e-pe-1']);

    // Case 3: Clearing the last remaining group on the form keeps empty shell (0 participants, Mới tạo)
    const emptyBlocks = applyEditedStandardGroupToBlocks({
      existingBlocks: afterClearBt,
      editingBlockIndices: [0],
      groupDef: stDef,
      editedPayload: {
        overtimeDate: '2026-11-30',
        startTime: '16:10',
        endTime: '18:10',
        reasonVi: '',
        reasonKr: '',
        selectedEmployeeIds: [],
        customTimes: {},
        customReasons: {},
      },
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });
    assert.deepEqual(emptyBlocks, []);

    const shellForm: OvertimeFormWithItems = {
      id: 'form-shell-reset',
      form_code: 'TC-20261130',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-11-30',
      overtime_dates: ['2026-11-30'],
      total_blocks: 1,
      total_participants: 1,
      total_hours: 2,
      status: 'Đã lưu',
      created_at: '2026-11-30T08:00:00.000Z',
      deleted_at: null,
      items: [],
    };
    const resetForm = buildUpdatedOvertimeForm(shellForm, {
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-11-30',
      blocks: emptyBlocks,
      employees: emps,
    });
    assert.equal(resetForm.status, 'Mới tạo');
    assert.equal(resetForm.total_blocks, 0);
    assert.equal(resetForm.total_participants, 0);
    assert.equal(resetForm.total_hours, 0);
    assert.equal(resetForm.items.length, 0);
  });

  it('switches prev_day edit seeds accurately between D-1 and D-2 without mixing dates or custom overrides', () => {
    const emps: Employee[] = [
      { ...sampleEmployees[0], id: 'e-1', employeeCode: 'NV01', fullName: 'NV Một', department: 'ST' },
      { ...sampleEmployees[0], id: 'e-2', employeeCode: 'NV02', fullName: 'NV Hai', department: 'PE' },
    ];
    const empMap = new Map(emps.map((e) => [e.id, e]));
    const prevDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'prev_day')!;

    const blocks: OvertimeBlockInput[] = [
      {
        id: 'blk-d2',
        overtimeDate: '2026-11-28',
        reasonVi: 'Phát sinh hôm kia',
        reasonKr: '그저께 추가 잔업',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['e-2'],
        participants: [
          { employeeId: 'e-2', startTime: '16:10', endTime: '20:10' },
        ],
      },
      {
        id: 'blk-d1',
        overtimeDate: '2026-11-29',
        reasonVi: 'Phát sinh hôm qua',
        reasonKr: '어제 추가 잔업',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['e-1'],
        participants: [
          { employeeId: 'e-1', startTime: '16:10', endTime: '18:10' },
        ],
      },
    ];

    const seedD1 = extractStandardGroupEditSeed({
      blocks,
      groupDef: prevDef,
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
      preferredPriorDate: '2026-11-29',
    });
    assert.ok(seedD1);
    assert.equal(seedD1.overtimeDate, '2026-11-29');
    assert.deepEqual(seedD1.editingBlockIndices, [1]);
    assert.deepEqual(seedD1.selectedEmployeeIds, ['e-1']);
    assert.equal(seedD1.reasonVi, 'Phát sinh hôm qua');

    const seedD2 = extractStandardGroupEditSeed({
      blocks,
      groupDef: prevDef,
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
      preferredPriorDate: '2026-11-28',
    });
    assert.ok(seedD2);
    assert.equal(seedD2.overtimeDate, '2026-11-28');
    assert.deepEqual(seedD2.editingBlockIndices, [0]);
    assert.deepEqual(seedD2.selectedEmployeeIds, ['e-2']);
    assert.equal(seedD2.reasonVi, 'Phát sinh hôm kia');
    assert.equal(seedD2.startTime, '16:10');
    assert.equal(seedD2.endTime, '20:10');
  });

  it('supports multiple department groups on the same prev_day with distinct times/reasons, edit-seed hydration, and TV-PSGC2022 A4/PNG/Excel rowSpan sync', async () => {
    const jigEmps: Employee[] = Array.from({ length: 6 }, (_, i) => ({
      ...sampleEmployees[0],
      id: `jig-${i + 1}`,
      employeeCode: `JIG0${i + 1}`,
      fullName: `Nhân sự JIG ${i + 1}`,
      department: 'JIG/AUTO 2',
    }));
    const btEmps: Employee[] = Array.from({ length: 2 }, (_, i) => ({
      ...sampleEmployees[0],
      id: `bt-${i + 1}`,
      employeeCode: `BT0${i + 1}`,
      fullName: `Nhân sự Bảo trì ${i + 1}`,
      department: 'Bảo trì',
    }));
    const allEmps = [...jigEmps, ...btEmps];
    const empMap = new Map(allEmps.map((e) => [e.id, e]));

    // Intentionally interleaved selection order to verify automatic grouping by department
    const interleavedIds = [
      'jig-1',
      'bt-1',
      'jig-2',
      'jig-3',
      'bt-2',
      'jig-4',
      'jig-5',
      'jig-6',
    ];

    const buckets = groupSelectedEmployeesByDepartment(interleavedIds, empMap);
    assert.equal(buckets.length, 2);
    assert.equal(buckets[0].department, 'JIG/AUTO 2');
    assert.equal(buckets[0].employeeIds.length, 6);
    assert.equal(buckets[1].department, 'Bảo trì');
    assert.equal(buckets[1].employeeIds.length, 2);

    // Missing reason validation catches missing group when shared reason is empty
    const missingCheck = buildPrevDayMultiGroupPayload({
      overtimeDate: '2026-11-29',
      selectedEmployeeIds: interleavedIds,
      employeeMap: empMap,
      sharedStartTime: '16:10',
      sharedEndTime: '18:10',
      sharedReasonVi: '',
      sharedReasonKr: '',
      groupConfigs: {
        [buckets[0].groupKey]: {
          groupKey: buckets[0].groupKey,
          department: 'JIG/AUTO 2',
          startTime: '16:10',
          endTime: '20:10',
          reasonVi: 'Gia công đồ gá model mới',
          reasonKr: '신규 모델 지그 가공',
        },
      },
      customTimes: {},
      customReasons: {},
    });
    assert.deepEqual(missingCheck.missingReasonGroupLabels, ['Bảo trì']);

    // Complete per-group configuration for JIG/AUTO 2 (6) and Bảo trì (2)
    const built = buildPrevDayMultiGroupPayload({
      overtimeDate: '2026-11-29',
      selectedEmployeeIds: interleavedIds,
      employeeMap: empMap,
      sharedStartTime: '16:10',
      sharedEndTime: '18:10',
      sharedReasonVi: '',
      sharedReasonKr: '',
      groupConfigs: {
        [buckets[0].groupKey]: {
          groupKey: buckets[0].groupKey,
          department: 'JIG/AUTO 2',
          startTime: '16:10',
          endTime: '20:10',
          reasonVi: 'Gia công đồ gá model mới',
          reasonKr: '신규 모델 지그 가공',
        },
        [buckets[1].groupKey]: {
          groupKey: buckets[1].groupKey,
          department: 'Bảo trì',
          startTime: '16:10',
          endTime: '19:10',
          reasonVi: 'Sửa chữa máy nén khí',
          reasonKr: '공기 압축기 수리',
        },
      },
      customTimes: {},
      customReasons: {},
    });

    assert.deepEqual(built.missingReasonGroupKeys, []);
    assert.deepEqual(built.payload.selectedEmployeeIds, [
      'jig-1',
      'jig-2',
      'jig-3',
      'jig-4',
      'jig-5',
      'jig-6',
      'bt-1',
      'bt-2',
    ]);
    assert.equal(built.payload.startTime, '16:10');
    assert.equal(built.payload.endTime, '20:10');
    assert.equal(built.payload.reasonVi, 'Gia công đồ gá model mới');

    const prevDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'prev_day')!;
    const savedBlocks = applyEditedStandardGroupToBlocks({
      existingBlocks: [],
      editingBlockIndices: [],
      groupDef: prevDef,
      editedPayload: built.payload,
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
    });
    assert.equal(savedBlocks.length, 1);

    // Reopening in Edit Mode automatically hydrates per-group tabs without spurious individual overrides
    const hydratedSeed = extractStandardGroupEditSeed({
      blocks: savedBlocks,
      groupDef: prevDef,
      shellOvertimeDate: '2026-11-30',
      employeeMap: empMap,
      preferredPriorDate: '2026-11-29',
    });
    assert.ok(hydratedSeed);
    assert.equal(hydratedSeed.hasDistinctGroupConfigs, true);
    assert.ok(hydratedSeed.groupConfigs);
    assert.equal(
      hydratedSeed.groupConfigs[buckets[0].groupKey].reasonVi,
      'Gia công đồ gá model mới'
    );
    assert.equal(hydratedSeed.groupConfigs[buckets[0].groupKey].endTime, '20:10');
    assert.equal(
      hydratedSeed.groupConfigs[buckets[1].groupKey].reasonVi,
      'Sửa chữa máy nén khí'
    );
    assert.equal(hydratedSeed.groupConfigs[buckets[1].groupKey].endTime, '19:10');
    assert.deepEqual(hydratedSeed.customTimes, {});
    assert.deepEqual(hydratedSeed.customReasons, {});

    // Preview A4 & Zalo PNG model merges 6 JIG/AUTO 2 rows + 2 Bảo trì rows separately
    const items = buildOvertimeFormItemsFromBlocks(
      'form-prev-multi',
      savedBlocks,
      allEmps,
      '2026-11-30'
    );
    const printable = buildPrintableDateGroupsFromItems(items, {
      employees: allEmps,
      shellOvertimeDate: '2026-11-30',
      autoSortStandardOrder: true,
    });
    assert.equal(printable.length, 1);
    const rows = printable[0].blocks[0].rows;
    assert.equal(rows.length, 8);
    assert.equal(rows[0].isFirstInBlock, true);
    assert.equal(rows[0].rowSpan, 6);
    assert.match(rows[0].combinedReason, /Gia công đồ gá model mới/);
    assert.equal(rows[5].isFirstInBlock, false);
    assert.equal(rows[6].isFirstInBlock, true);
    assert.equal(rows[6].rowSpan, 2);
    assert.match(rows[6].combinedReason, /Sửa chữa máy nén khí/);
    assert.equal(rows[7].isFirstInBlock, false);

    // Excel export merges C10:E15 (6 rows) and C16:E17 (2 rows) with distinct reasons
    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-11-30',
      employees: allEmps,
      blocks: savedBlocks,
    });
    const sheet = workbook.getWorksheet('TV-PSGC2022');
    assert.ok(sheet);
    assert.equal(
      sheet.getRow(10).getCell('C').value,
      'Gia công đồ gá model mới\n신규 모델 지그 가공'
    );
    assert.equal(sheet.getRow(15).getCell('C').master, sheet.getRow(10).getCell('C'));
    assert.notEqual(sheet.getRow(16).getCell('C').master, sheet.getRow(10).getCell('C'));
    assert.equal(
      sheet.getRow(16).getCell('C').value,
      'Sửa chữa máy nén khí\n공기 압축기 수리'
    );
    assert.equal(sheet.getRow(17).getCell('C').master, sheet.getRow(16).getCell('C'));
  });

  it('never drops Quản lý chung, TBP, or unassigned employees and guarantees 100% 1-to-1 row parity (29 employees) across Web Preview, PNG Model, and Excel Export', async () => {
    const mkEmp = (
      id: string,
      code: string,
      name: string,
      department: string
    ): Employee => ({
      ...sampleEmployees[0],
      id,
      employeeCode: code,
      fullName: name,
      department,
    });

    const prevEmps = [
      mkEmp('p-1', 'NV01', 'Phát Sinh 1', 'ST'),
      mkEmp('p-2', 'NV02', 'Phát Sinh 2', 'JIG/AUTO 2'),
    ];
    const prodEmps = [
      mkEmp('ts-1', 'NV03', 'Trực SX 1', 'AUTO 1'),
      mkEmp('ts-2', 'NV04', 'Trực SX 2', 'AUTO 1'),
      mkEmp('ts-3', 'NV05', 'Trực SX 3', 'PE'),
    ];
    const btEmps = Array.from({ length: 4 }, (_, i) =>
      mkEmp(`bt-${i + 1}`, `BT0${i + 1}`, `Bảo Trì ${i + 1}`, 'Bảo trì')
    );
    const jigEmps = Array.from({ length: 6 }, (_, i) =>
      mkEmp(`jig-${i + 1}`, `JIG0${i + 1}`, `JIG AUTO2 ${i + 1}`, 'JIG/AUTO 2')
    );
    const stEmps = Array.from({ length: 5 }, (_, i) =>
      mkEmp(`st-${i + 1}`, `ST0${i + 1}`, `Nhân Sự ST ${i + 1}`, 'ST')
    );
    const vpEmps = Array.from({ length: 2 }, (_, i) =>
      mkEmp(`vp-${i + 1}`, `VP0${i + 1}`, `Văn Phòng ${i + 1}`, 'Văn phòng')
    );
    const qlcEmps = Array.from({ length: 4 }, (_, i) =>
      mkEmp(`qlc-${i + 1}`, `QL0${i + 1}`, `Quản Lý Chung ${i + 1}`, 'Quản lý chung')
    );
    const tbpEmps = Array.from({ length: 2 }, (_, i) =>
      mkEmp(`tbp-${i + 1}`, `TBP0${i + 1}`, `Trưởng Bộ Phận ${i + 1}`, 'TBP')
    );

    // Note: 28 employees in live `employees` list + 1 historical unassigned employee only in `items` = 29 total!
    const allLiveEmployees: Employee[] = [
      ...prevEmps,
      ...prodEmps,
      ...btEmps,
      ...jigEmps,
      ...stEmps,
      ...vpEmps,
      ...qlcEmps,
      ...tbpEmps,
    ];

    // Intentionally scramble block_order so non-standard groups (`Quản lý chung`, `TBP`, unassigned)
    // appear first/middle in DB items before sorting to tiers 1..9 -> 99.
    const rawItems: OvertimeFormWithItems['items'] = [
      // block_order 0: Quản lý chung (4 people) — includes one row whose employee_id lost UUID
      ...qlcEmps.map((e, idx) => ({
        id: `item-qlc-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 0,
        item_order: idx,
        block_id: 'blk-qlc',
        employee_id: idx === 0 ? `item-qlc-${idx}` : e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Kiểm tra tổng thể nhà xưởng',
        reason_kr: '공장 전체 점검',
        start_time: '16:10',
        end_time: '19:10',
        total_hours: 3,
        deleted_at: null,
      })),
      // block_order 1: ST (5 people)
      ...stEmps.map((e, idx) => ({
        id: `item-st-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 1,
        item_order: idx,
        block_id: 'blk-st',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Lắp ráp cụm ST',
        reason_kr: 'ST 모듈 조립',
        start_time: '16:10',
        end_time: '20:10',
        total_hours: 3.5,
        deleted_at: null,
      })),
      // block_order 2: Unassigned historical employee (1 person, not in live `employees`)
      {
        id: 'item-unassigned-0',
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 2,
        item_order: 0,
        block_id: 'blk-unassigned',
        employee_id: 'legacy-unassigned-1',
        employee_code: 'OLD99',
        employee_name: 'Nhân Sự Chưa Gán Nhóm',
        reason_vi: 'Hỗ trợ kiểm kê kho',
        reason_kr: '재고 실사 지원',
        start_time: '16:10',
        end_time: '18:10',
        total_hours: 2,
        deleted_at: null,
      },
      // block_order 3: Bảo trì (4 people)
      ...btEmps.map((e, idx) => ({
        id: `item-bt-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 3,
        item_order: idx,
        block_id: 'blk-bt',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Bảo dưỡng dây chuyền',
        reason_kr: '라인 설비 보전',
        start_time: '16:10',
        end_time: '20:10',
        total_hours: 3.5,
        deleted_at: null,
      })),
      // block_order 4: TBP (2 people)
      ...tbpEmps.map((e, idx) => ({
        id: `item-tbp-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 4,
        item_order: idx,
        block_id: 'blk-tbp',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Họp giao ban sản xuất',
        reason_kr: '생산 회의',
        start_time: '16:10',
        end_time: '18:10',
        total_hours: 2,
        deleted_at: null,
      })),
      // block_order 5: Trực sản xuất (3 people)
      ...prodEmps.map((e, idx) => ({
        id: `item-ts-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 5,
        item_order: idx,
        block_id: 'blk-ts',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Trực sản xuất',
        reason_kr: '생산 당직',
        start_time: '16:10',
        end_time: '20:10',
        total_hours: 3.5,
        deleted_at: null,
      })),
      // block_order 6: Văn phòng (2 people)
      ...vpEmps.map((e, idx) => ({
        id: `item-vp-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 6,
        item_order: idx,
        block_id: 'blk-vp',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Tổng hợp báo cáo ngày',
        reason_kr: '일일 보고서 정리',
        start_time: '16:10',
        end_time: '18:10',
        total_hours: 2,
        deleted_at: null,
      })),
      // block_order 7: JIG/AUTO 2 (6 people)
      ...jigEmps.map((e, idx) => ({
        id: `item-jig-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-03',
        block_order: 7,
        item_order: idx,
        block_id: 'blk-jig',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Gia công đồ gá mới',
        reason_kr: '신규 지그 가공',
        start_time: '16:10',
        end_time: '20:10',
        total_hours: 3.5,
        deleted_at: null,
      })),
      // block_order 8: Phát sinh hôm trước (2 people, D-1)
      ...prevEmps.map((e, idx) => ({
        id: `item-prev-${idx}`,
        form_id: 'form-29',
        overtime_date: '2026-12-02',
        block_order: 8,
        item_order: idx,
        block_id: 'blk-prev',
        employee_id: e.id,
        employee_code: e.employeeCode,
        employee_name: e.fullName,
        reason_vi: 'Phát sinh xử lý line hôm qua',
        reason_kr: '어제 라인 긴급 대응',
        start_time: '16:10',
        end_time: '18:10',
        total_hours: 2,
        deleted_at: null,
      })),
    ];

    assert.equal(rawItems.length, 29);

    const form29: OvertimeFormWithItems = {
      id: 'form-29',
      form_code: 'TC-20261203',
      department: 'Bộ phận Kỹ thuật',
      overtime_date: '2026-12-03',
      overtime_dates: ['2026-12-02', '2026-12-03'],
      total_blocks: 9,
      total_participants: 29,
      total_hours: 93.5,
      status: 'Đã lưu',
      created_at: '2026-12-03T08:00:00.000Z',
      deleted_at: null,
      items: rawItems,
    };

    // 1. reconstructBlocksFromItems + Web Preview pipeline
    const reconstructedBlocks = reconstructBlocksFromItems(rawItems, allLiveEmployees);
    const mergedEmployees = buildMergedEmployeesForExport(
      rawItems,
      allLiveEmployees,
      'Bộ phận Kỹ thuật'
    );
    const webPreviewGroups = buildPrintableDateGroupsFromItems(rawItems, {
      employees: mergedEmployees,
      shellOvertimeDate: '2026-12-03',
      autoSortStandardOrder: true,
    });
    const directBlockPreviewGroups = buildPrintableDateGroupsFromBlocks(
      reconstructedBlocks,
      {
        employees: mergedEmployees,
        shellOvertimeDate: '2026-12-03',
        autoSortStandardOrder: true,
      }
    );

    // 2. PNG Render Model
    const pngModel = buildOvertimeTvPsgc2022RenderModel({
      form: form29,
      employees: allLiveEmployees,
      knownSubGroups: ['Bảo trì', 'JIG/AUTO 2', 'AUTO 1', 'PE', 'ST', 'Văn phòng'],
      preserveBlockOrder: false,
    });

    // 3. Excel Export Workbook
    const { workbook, sortedDates } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-12-03',
      blocks: reconstructedBlocks,
      employees: mergedEmployees,
      knownSubGroups: ['Bảo trì', 'JIG/AUTO 2', 'AUTO 1', 'PE', 'ST', 'Văn phòng'],
      preserveBlockOrder: false,
    });

    const flattenRows = (groups: ReturnType<typeof buildPrintableDateGroupsFromItems>) =>
      groups.flatMap((dg) =>
        dg.blocks.flatMap((b) =>
          b.rows.map((r) => ({
            date: dg.formattedDate,
            no: r.no,
            fullName: r.fullName,
            isFirstInBlock: r.isFirstInBlock,
            rowSpan: r.rowSpan,
            combinedReason: r.combinedReason,
            startTime: r.startTimeFormatted,
            endTime: r.endTimeFormatted,
          }))
        )
      );

    const webRows = flattenRows(webPreviewGroups);
    const blockPreviewRows = flattenRows(directBlockPreviewGroups);
    const pngRows = flattenRows(pngModel.dateGroups);

    assert.equal(webRows.length, 29);
    assert.deepEqual(webRows, blockPreviewRows);
    assert.deepEqual(webRows, pngRows);
    assert.deepEqual(sortedDates, ['2026-12-02', '2026-12-03']);

    // Verify Excel contains the exact same 29 rows in identical order
    const ws = workbook.getWorksheet('TV-PSGC2022')!;
    const excelNames: string[] = [];
    ws.eachRow((row) => {
      const noVal = row.getCell('A').value;
      if (typeof noVal === 'number') {
        excelNames.push(String(row.getCell('B').value || ''));
      }
    });

    assert.equal(excelNames.length, 29);
    assert.deepEqual(
      excelNames,
      webRows.map((r) => r.fullName)
    );

    // Verify ordering: Phát sinh hôm trước (D-1) -> Trực sản xuất -> Bảo trì -> JIG/AUTO 2 -> ST -> Văn phòng
    // -> remaining groups (`Quản lý chung`, `Nhân Sự Chưa Gán Nhóm`, `TBP`) at the tail!
    assert.deepEqual(excelNames.slice(0, 2), ['Phát Sinh 1', 'Phát Sinh 2']);
    assert.deepEqual(excelNames.slice(2, 5), ['Trực SX 1', 'Trực SX 2', 'Trực SX 3']);
    assert.deepEqual(excelNames.slice(5, 9), ['Bảo Trì 1', 'Bảo Trì 2', 'Bảo Trì 3', 'Bảo Trì 4']);
    assert.deepEqual(
      excelNames.slice(22, 29),
      [
        'Quản Lý Chung 1',
        'Quản Lý Chung 2',
        'Quản Lý Chung 3',
        'Quản Lý Chung 4',
        'Nhân Sự Chưa Gán Nhóm',
        'Trưởng Bộ Phận 1',
        'Trưởng Bộ Phận 2',
      ]
    );
  });

  it('splits >= 2 prev_day groups with distinct configs into independent OvertimeTaskBlocks via buildPrevDaySplitPayloads and supports Edit Mode round-trip', async () => {
    const jigEmps: Employee[] = Array.from({ length: 3 }, (_, i) => ({
      ...sampleEmployees[0],
      id: `split-jig-${i + 1}`,
      employeeCode: `J0${i + 1}`,
      fullName: `Kỹ Thuật JIG ${i + 1}`,
      department: 'JIG/AUTO 2',
    }));
    const btEmps: Employee[] = Array.from({ length: 2 }, (_, i) => ({
      ...sampleEmployees[0],
      id: `split-bt-${i + 1}`,
      employeeCode: `B0${i + 1}`,
      fullName: `Kỹ Thuật Bảo trì ${i + 1}`,
      department: 'Bảo trì',
    }));
    const allEmps = [...jigEmps, ...btEmps];
    const empMap = new Map(allEmps.map((e) => [e.id, e]));
    const interleavedIds = [
      'split-jig-1',
      'split-bt-1',
      'split-jig-2',
      'split-bt-2',
      'split-jig-3',
    ];

    const jigKey = 'jig/auto 2';
    const btKey = 'bao tri';

    // 1. When all selected groups share the exact same "Áp dụng chung" config (no explicit groupConfigs),
    // buildPrevDaySplitPayloads keeps 1 unified payload (`isSplitByGroup: false`).
    const unifiedRes = buildPrevDaySplitPayloads({
      overtimeDate: '2026-12-02',
      selectedEmployeeIds: interleavedIds,
      employeeMap: empMap,
      sharedStartTime: '16:10',
      sharedEndTime: '18:10',
      sharedReasonVi: 'Hỗ trợ kiểm tra line chung',
      sharedReasonKr: '라인 공동 점검 지원',
      groupConfigs: {},
      customTimes: {},
      customReasons: {},
    });
    assert.equal(unifiedRes.isSplitByGroup, false);
    assert.equal(unifiedRes.payloads.length, 1);
    assert.deepEqual(unifiedRes.missingReasonGroupKeys, []);

    // 2. When groups have explicit groupConfigs with distinct hours & reasons,
    // buildPrevDaySplitPayloads splits into 2 independent payloads sharing the same overtimeDate.
    const splitRes = buildPrevDaySplitPayloads({
      overtimeDate: '2026-12-02',
      selectedEmployeeIds: interleavedIds,
      employeeMap: empMap,
      sharedStartTime: '16:10',
      sharedEndTime: '18:10',
      sharedReasonVi: '',
      sharedReasonKr: '',
      groupConfigs: {
        [jigKey]: {
          groupKey: jigKey,
          department: 'JIG/AUTO 2',
          startTime: '16:10',
          endTime: '20:10',
          reasonVi: 'Gia công đồ gá JIG',
          reasonKr: '지그 가공',
        },
        [btKey]: {
          groupKey: btKey,
          department: 'Bảo trì',
          startTime: '17:10',
          endTime: '21:10',
          reasonVi: 'Bảo dưỡng máy nén khí',
          reasonKr: '공기 압축기 보전',
        },
      },
      customTimes: {},
      customReasons: {},
    });

    assert.equal(splitRes.isSplitByGroup, true);
    assert.deepEqual(splitRes.missingReasonGroupKeys, []);
    assert.equal(splitRes.payloads.length, 2);
    assert.equal(splitRes.payloads[0].overtimeDate, '2026-12-02');
    assert.equal(splitRes.payloads[0].reasonVi, 'Gia công đồ gá JIG');
    assert.equal(splitRes.payloads[0].endTime, '20:10');
    assert.deepEqual(splitRes.payloads[0].selectedEmployeeIds, [
      'split-jig-1',
      'split-jig-2',
      'split-jig-3',
    ]);
    assert.equal(splitRes.payloads[1].overtimeDate, '2026-12-02');
    assert.equal(splitRes.payloads[1].reasonVi, 'Bảo dưỡng máy nén khí');
    assert.equal(splitRes.payloads[1].startTime, '17:10');
    assert.equal(splitRes.payloads[1].endTime, '21:10');
    assert.deepEqual(splitRes.payloads[1].selectedEmployeeIds, [
      'split-bt-1',
      'split-bt-2',
    ]);

    // 3. applyEditedStandardGroupToBlocks with `editedPayloads` emits 2 independent blocks
    // and replaces existing editingBlockIndices cleanly without duplicates.
    const prevDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'prev_day')!;
    const savedBlocks = applyEditedStandardGroupToBlocks({
      existingBlocks: [],
      editingBlockIndices: [],
      groupDef: prevDef,
      editedPayload: splitRes.payloads[0],
      editedPayloads: splitRes.payloads,
      shellOvertimeDate: '2026-12-03',
      employeeMap: empMap,
    });
    assert.equal(savedBlocks.length, 2);
    assert.equal(savedBlocks[0].overtimeDate, '2026-12-02');
    assert.equal(savedBlocks[1].overtimeDate, '2026-12-02');

    // 4. Re-opening Edit Mode hydrates both split blocks back into per-group tabs cleanly
    const seed = extractStandardGroupEditSeed({
      blocks: savedBlocks,
      groupDef: prevDef,
      shellOvertimeDate: '2026-12-03',
      employeeMap: empMap,
      preferredPriorDate: '2026-12-02',
    });
    assert.ok(seed);
    assert.equal(seed.editingBlockIndices.length, 2);
    assert.equal(seed.hasDistinctGroupConfigs, true);
    assert.ok(seed.groupConfigs?.[jigKey]);
    assert.ok(seed.groupConfigs?.[btKey]);
    assert.equal(seed.groupConfigs?.[jigKey]?.reasonVi, 'Gia công đồ gá JIG');
    assert.equal(seed.groupConfigs?.[btKey]?.reasonVi, 'Bảo dưỡng máy nén khí');

    // Editing both blocks with updated payloads replaces them 1-for-1 without duplicating blocks
    const updatedBlocks = applyEditedStandardGroupToBlocks({
      existingBlocks: savedBlocks,
      editingBlockIndices: seed.editingBlockIndices,
      groupDef: prevDef,
      editedPayload: splitRes.payloads[0],
      editedPayloads: [
        { ...splitRes.payloads[0], endTime: '20:40' },
        { ...splitRes.payloads[1], reasonVi: 'Thay dầu máy nén khí' },
      ],
      shellOvertimeDate: '2026-12-03',
      employeeMap: empMap,
    });
    assert.equal(updatedBlocks.length, 2);

    // 5. TV-PSGC2022 printable groups & Excel export keep clean separate merged reason cells
    const printable = buildPrintableDateGroupsFromBlocks(updatedBlocks, {
      employees: allEmps,
      shellOvertimeDate: '2026-12-03',
      autoSortStandardOrder: true,
    });
    assert.equal(printable.length, 1);
    const rows = printable[0].blocks[0].rows;
    assert.equal(rows.length, 5);
    assert.equal(rows[0].isFirstInBlock, true);
    assert.equal(rows[0].rowSpan, 3);
    assert.match(rows[0].combinedReason, /Gia công đồ gá JIG/);
    assert.equal(rows[3].isFirstInBlock, true);
    assert.equal(rows[3].rowSpan, 2);
    assert.match(rows[3].combinedReason, /Thay dầu máy nén khí/);

    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-12-03',
      employees: allEmps,
      blocks: updatedBlocks,
    });
    const sheet = workbook.getWorksheet('TV-PSGC2022')!;
    assert.equal(
      sheet.getRow(10).getCell('C').value,
      'Gia công đồ gá JIG\n지그 가공'
    );
    assert.equal(sheet.getRow(12).getCell('C').master, sheet.getRow(10).getCell('C'));
    assert.equal(
      sheet.getRow(13).getCell('C').value,
      'Thay dầu máy nén khí\n공기 압축기 보전'
    );
    assert.equal(sheet.getRow(14).getCell('C').master, sheet.getRow(13).getCell('C'));
  });
});

describe('Inline Per-Person Mode (4 distinct, 2-2 pairs, 1 exception, reorder & Excel merge)', () => {
  const makeEmp = (id: string, code: string, name: string, dept = 'JIG/AUTO 2'): Employee => ({
    ...sampleEmployees[0],
    id,
    employeeCode: code,
    fullName: name,
    department: dept,
  });

  const e1 = makeEmp('p1', 'NV101', 'Lê Văn Một');
  const e2 = makeEmp('p2', 'NV102', 'Trần Thị Hai');
  const e3 = makeEmp('p3', 'NV103', 'Phạm Văn Ba');
  const e4 = makeEmp('p4', 'NV104', 'Hoàng Thị Bốn');
  const emps = [e1, e2, e3, e4];
  const empMap = new Map(emps.map((e) => [e.id, e]));

  it('builds minimal diff payload while preserving order and detecting missing reasons', () => {
    const emptyRes = buildPerPersonPayloadSummary({
      selectedEmployeeIds: ['p1', 'p2'],
      customTimes: {
        p1: { startTime: '16:10', endTime: '18:10' },
        p2: { startTime: '16:10', endTime: '18:10' },
      },
      customReasons: {
        p1: { reasonVi: 'Lắp máy', reasonKr: '기계 조립' },
        p2: { reasonVi: '', reasonKr: '' },
      },
      defaultStartTime: '16:10',
      defaultEndTime: '18:10',
    });
    assert.deepEqual(emptyRes.missingReasonEmployeeIds, ['p2']);

    // 2-2 pairs: first pair wins tie-break as block default; second pair captured in customReasons
    const pairSummary = buildPerPersonPayloadSummary({
      selectedEmployeeIds: ['p1', 'p2', 'p3', 'p4'],
      customTimes: {
        p1: { startTime: '16:10', endTime: '18:10' },
        p2: { startTime: '16:10', endTime: '18:10' },
        p3: { startTime: '16:10', endTime: '20:40' },
        p4: { startTime: '16:10', endTime: '20:40' },
      },
      customReasons: {
        p1: { reasonVi: 'Lắp đồ gá A', reasonKr: '지그 A 조립' },
        p2: { reasonVi: 'Lắp đồ gá A', reasonKr: '지그 A 조립' },
        p3: { reasonVi: 'Kiểm tra PLC', reasonKr: 'PLC 점검' },
        p4: { reasonVi: 'Kiểm tra PLC', reasonKr: 'PLC 점검' },
      },
      defaultStartTime: '16:10',
      defaultEndTime: '18:10',
    });
    assert.deepEqual(pairSummary.missingReasonEmployeeIds, []);
    assert.equal(pairSummary.startTime, '16:10');
    assert.equal(pairSummary.endTime, '18:10');
    assert.equal(pairSummary.reasonVi, 'Lắp đồ gá A');
    assert.equal(pairSummary.reasonKr, '지그 A 조립');
    assert.equal(pairSummary.customTimes['p1'], undefined);
    assert.equal(pairSummary.customTimes['p2'], undefined);
    assert.deepEqual(pairSummary.customTimes['p3'], { startTime: '16:10', endTime: '20:40' });
    assert.deepEqual(pairSummary.customTimes['p4'], { startTime: '16:10', endTime: '20:40' });
    assert.equal(pairSummary.customReasons['p1'], undefined);
    assert.deepEqual(pairSummary.customReasons['p3'], {
      reasonVi: 'Kiểm tra PLC',
      reasonKr: 'PLC 점검',
    });
  });

  it('keeps 4 distinct reasons unmerged (rowSpan=1 each) and exports 4 separate Excel reason cells', async () => {
    const summary = buildPerPersonPayloadSummary({
      selectedEmployeeIds: ['p1', 'p2', 'p3', 'p4'],
      customTimes: {
        p1: { startTime: '16:10', endTime: '18:10' },
        p2: { startTime: '16:10', endTime: '19:10' },
        p3: { startTime: '16:10', endTime: '20:10' },
        p4: { startTime: '17:00', endTime: '20:40' },
      },
      customReasons: {
        p1: { reasonVi: 'Gia công trục 1', reasonKr: '축1 가공' },
        p2: { reasonVi: 'Hàn khung máy', reasonKr: '프레임 용접' },
        p3: { reasonVi: 'Đấu tủ điện', reasonKr: '전장 배선' },
        p4: { reasonVi: 'Test chạy thử', reasonKr: '시운전 테스트' },
      },
      defaultStartTime: '16:10',
      defaultEndTime: '18:10',
    });

    const block: OvertimeBlockInput = {
      id: 'blk-4-distinct',
      overtimeDate: '2026-12-03',
      startTime: summary.startTime,
      endTime: summary.endTime,
      reasonVi: summary.reasonVi,
      reasonKr: summary.reasonKr,
      selectedEmployeeIds: ['p1', 'p2', 'p3', 'p4'],
      participants: emps.map((emp) => ({
        employeeId: emp.id,
        startTime: summary.customTimes[emp.id]?.startTime || summary.startTime,
        endTime: summary.customTimes[emp.id]?.endTime || summary.endTime,
        ...(summary.customReasons[emp.id]
          ? {
              reasonVi: summary.customReasons[emp.id].reasonVi,
              reasonKr: summary.customReasons[emp.id].reasonKr,
            }
          : {}),
      })),
    };

    const printable = buildPrintableDateGroupsFromBlocks([block], {
      employees: emps,
      shellOvertimeDate: '2026-12-03',
    });
    const rows = printable[0].blocks[0].rows;
    assert.deepEqual(
      rows.map((r) => r.rowSpan),
      [1, 1, 1, 1]
    );
    assert.deepEqual(
      rows.map((r) => r.isFirstInBlock),
      [true, true, true, true]
    );
    assert.deepEqual(
      rows.map((r) => r.fullName),
      ['Lê Văn Một', 'Trần Thị Hai', 'Phạm Văn Ba', 'Hoàng Thị Bốn']
    );

    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-12-03',
      employees: emps,
      blocks: [block],
    });
    const sheet = workbook.getWorksheet('TV-PSGC2022')!;
    assert.equal(sheet.getRow(10).getCell('C').value, 'Gia công trục 1\n축1 가공');
    assert.equal(sheet.getRow(11).getCell('C').value, 'Hàn khung máy\n프레임 용접');
    assert.equal(sheet.getRow(12).getCell('C').value, 'Đấu tủ điện\n전장 배선');
    assert.equal(sheet.getRow(13).getCell('C').value, 'Test chạy thử\n시운전 테스트');
    // Distinct C cells must NOT be merged together
    assert.equal(sheet.getRow(11).getCell('C').master, sheet.getRow(11).getCell('C'));
  });

  it('merges 2-2 pairs cleanly with rowSpan=2 on A4 preview and C:E Excel merges', async () => {
    const summary = buildPerPersonPayloadSummary({
      selectedEmployeeIds: ['p1', 'p2', 'p3', 'p4'],
      customTimes: {
        p1: { startTime: '16:10', endTime: '18:10' },
        p2: { startTime: '16:10', endTime: '18:10' },
        p3: { startTime: '16:10', endTime: '20:40' },
        p4: { startTime: '16:10', endTime: '20:40' },
      },
      customReasons: {
        p1: { reasonVi: 'Lắp đồ gá A', reasonKr: '지그 A 조립' },
        p2: { reasonVi: 'Lắp đồ gá A', reasonKr: '지그 A 조립' },
        p3: { reasonVi: 'Kiểm tra PLC', reasonKr: 'PLC 점검' },
        p4: { reasonVi: 'Kiểm tra PLC', reasonKr: 'PLC 점검' },
      },
      defaultStartTime: '16:10',
      defaultEndTime: '18:10',
    });

    const block: OvertimeBlockInput = {
      id: 'blk-2-2',
      overtimeDate: '2026-12-03',
      startTime: summary.startTime,
      endTime: summary.endTime,
      reasonVi: summary.reasonVi,
      reasonKr: summary.reasonKr,
      selectedEmployeeIds: ['p1', 'p2', 'p3', 'p4'],
      participants: emps.map((emp) => ({
        employeeId: emp.id,
        startTime: summary.customTimes[emp.id]?.startTime || summary.startTime,
        endTime: summary.customTimes[emp.id]?.endTime || summary.endTime,
        ...(summary.customReasons[emp.id]
          ? {
              reasonVi: summary.customReasons[emp.id].reasonVi,
              reasonKr: summary.customReasons[emp.id].reasonKr,
            }
          : {}),
      })),
    };

    const printable = buildPrintableDateGroupsFromBlocks([block], {
      employees: emps,
      shellOvertimeDate: '2026-12-03',
    });
    const rows = printable[0].blocks[0].rows;
    assert.deepEqual(
      rows.map((r) => [r.isFirstInBlock, r.rowSpan]),
      [
        [true, 2],
        [false, 2],
        [true, 2],
        [false, 2],
      ]
    );

    const { workbook } = await overtimeExportService.buildWorkbook({
      department: 'Bộ phận Kỹ thuật',
      overtimeDate: '2026-12-03',
      employees: emps,
      blocks: [block],
    });
    const sheet = workbook.getWorksheet('TV-PSGC2022')!;
    assert.equal(sheet.getRow(10).getCell('C').value, 'Lắp đồ gá A\n지그 A 조립');
    assert.equal(sheet.getRow(11).getCell('C').master, sheet.getRow(10).getCell('C'));
    assert.equal(sheet.getRow(12).getCell('C').value, 'Kiểm tra PLC\nPLC 점검');
    assert.equal(sheet.getRow(13).getCell('C').master, sheet.getRow(12).getCell('C'));
  });

  it('preserves participant order when 1 exception sits in the middle [A, B, A, A] and merges on reorder [A, A, B, C]', () => {
    // 1 exception at index 1: [A, B, A, A] -> B stays at index 1, trailing A+A merge to rowSpan 2
    const blockMiddleException: OvertimeBlockInput = {
      id: 'blk-mid-exception',
      overtimeDate: '2026-12-03',
      startTime: '16:10',
      endTime: '18:10',
      reasonVi: 'Lắp máy',
      reasonKr: '기계 조립',
      selectedEmployeeIds: ['p1', 'p2', 'p3', 'p4'],
      participants: [
        { employeeId: 'p1', startTime: '16:10', endTime: '18:10' },
        {
          employeeId: 'p2',
          startTime: '16:10',
          endTime: '20:40',
          reasonVi: 'Hiệu chuẩn sensor',
          reasonKr: '센서 교정',
        },
        { employeeId: 'p3', startTime: '16:10', endTime: '18:10' },
        { employeeId: 'p4', startTime: '16:10', endTime: '18:10' },
      ],
    };

    const printable = buildPrintableDateGroupsFromBlocks([blockMiddleException], {
      employees: emps,
      shellOvertimeDate: '2026-12-03',
    });
    const rows = printable[0].blocks[0].rows;
    assert.deepEqual(
      rows.map((r) => r.fullName),
      ['Lê Văn Một', 'Trần Thị Hai', 'Phạm Văn Ba', 'Hoàng Thị Bốn']
    );
    assert.deepEqual(
      rows.map((r) => [r.isFirstInBlock, r.rowSpan]),
      [
        [true, 1],
        [true, 1],
        [true, 2],
        [false, 2],
      ]
    );

    // Roundtrip through DB items -> reconstructBlocksFromItems -> extractStandardGroupEditSeed
    const items = buildOvertimeFormItemsFromBlocks(
      'form-1',
      [blockMiddleException],
      emps,
      '2026-12-03'
    );
    const reconstructed = reconstructBlocksFromItems(items, emps);
    const jigDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'jig_auto_2')!;
    const seed = extractStandardGroupEditSeed({
      blocks: reconstructed,
      groupDef: jigDef,
      shellOvertimeDate: '2026-12-03',
      employeeMap: empMap,
    });
    assert.ok(seed);
    assert.equal(shouldOpenPerPersonModeFromEditSeed(seed), true);
    assert.deepEqual(seed.selectedEmployeeIds, ['p1', 'p2', 'p3', 'p4']);

    // Hydrate per-person state: base-reason participants (p1, p3, p4) MUST NOT be blank
    const hydrated = hydratePerPersonStateFromEditSeed(seed, empMap);
    assert.equal(hydrated.customReasons['p1'].reasonVi, 'Lắp máy');
    assert.equal(hydrated.customReasons['p2'].reasonVi, 'Hiệu chuẩn sensor');
    assert.equal(hydrated.customTimes['p2'].endTime, '20:40');
    assert.equal(hydrated.customReasons['p3'].reasonVi, 'Lắp máy');
    assert.equal(hydrated.customReasons['p4'].reasonVi, 'Lắp máy');

    // Reordering [p1(A), p2(B), p3(A), p4(C)] -> move p3 up to index 1 => [p1(A), p3(A), p2(B), p4(C)]
    const reorderedIds = moveSelectedEmployeeId(['p1', 'p2', 'p3', 'p4'], 'p3', 'up');
    assert.deepEqual(reorderedIds, ['p1', 'p3', 'p2', 'p4']);
    const reorderedRows = computeConsecutiveReasonRuns(
      [
        { reasonVi: 'A', reasonKr: 'KR-A' },
        { reasonVi: 'A', reasonKr: 'KR-A' },
        { reasonVi: 'B', reasonKr: 'KR-B' },
        { reasonVi: 'C', reasonKr: 'KR-C' },
      ],
      (item) => item
    );
    assert.deepEqual(reorderedRows.rowMeta, [
      { isFirstInRun: true, rowSpan: 2, reasonVi: 'A', reasonKr: 'KR-A' },
      { isFirstInRun: false, rowSpan: 2, reasonVi: 'A', reasonKr: 'KR-A' },
      { isFirstInRun: true, rowSpan: 1, reasonVi: 'B', reasonKr: 'KR-B' },
      { isFirstInRun: true, rowSpan: 1, reasonVi: 'C', reasonKr: 'KR-C' },
    ]);
  });

  it('resolveValidPrevDayDate allows any valid date strictly before shellOvertimeDate and clamps invalid or >= shell dates to D-1', () => {
    const shell = '2026-12-05';
    assert.equal(resolveValidPrevDayDate('2026-12-04', shell), '2026-12-04');
    assert.equal(resolveValidPrevDayDate('2026-12-03', shell), '2026-12-03');
    assert.equal(resolveValidPrevDayDate('2026-11-28', shell), '2026-11-28');
    // Same day or future relative to shell date clamps back to D-1
    assert.equal(resolveValidPrevDayDate('2026-12-05', shell), '2026-12-04');
    assert.equal(resolveValidPrevDayDate('2026-12-06', shell), '2026-12-04');
    // Invalid calendar dates or malformed strings clamp back to D-1
    assert.equal(resolveValidPrevDayDate('2026-02-30', shell), '2026-12-04');
    assert.equal(resolveValidPrevDayDate('', shell), '2026-12-04');
  });

  it('extractStandardGroupEditSeed switches cleanly to arbitrary older prev_day dates (e.g. D-5)', () => {
    const shellDate = '2026-12-05';
    const d5 = '2026-11-30';
    const d1 = '2026-12-04';
    const blocks: OvertimeBlockInput[] = [
      {
        id: 'b-d5',
        overtimeDate: d5,
        reasonVi: 'Sửa máy gấp D-5',
        reasonKr: 'D-5 설비 긴급 수리',
        startTime: '16:10',
        endTime: '19:10',
        selectedEmployeeIds: ['emp-1'],
        participants: [{ employeeId: 'emp-1', startTime: '16:10', endTime: '19:10' }],
      },
      {
        id: 'b-d1',
        overtimeDate: d1,
        reasonVi: 'Hỗ trợ sản xuất D-1',
        reasonKr: 'D-1 생산 지원',
        startTime: '16:10',
        endTime: '18:10',
        selectedEmployeeIds: ['emp-2'],
        participants: [{ employeeId: 'emp-2', startTime: '16:10', endTime: '18:10' }],
      },
    ];
    const prevDayDef = OVERTIME_STANDARD_GROUPS.find((g) => g.id === 'prev_day')!;
    const seedDefault = extractStandardGroupEditSeed({
      blocks,
      groupDef: prevDayDef,
      shellOvertimeDate: shellDate,
      employeeMap: new Map(sampleEmployees.map((e) => [e.id, e])),
    });
    assert.equal(seedDefault?.overtimeDate, d1);
    assert.deepEqual(seedDefault?.selectedEmployeeIds, ['emp-2']);

    const seedD5 = extractStandardGroupEditSeed({
      blocks,
      groupDef: prevDayDef,
      shellOvertimeDate: shellDate,
      employeeMap: new Map(sampleEmployees.map((e) => [e.id, e])),
      preferredPriorDate: d5,
    });
    assert.equal(seedD5?.overtimeDate, d5);
    assert.deepEqual(seedD5?.selectedEmployeeIds, ['emp-1']);
    assert.equal(seedD5?.reasonVi, 'Sửa máy gấp D-5');
    assert.equal(seedD5?.endTime, '19:10');
  });
});








