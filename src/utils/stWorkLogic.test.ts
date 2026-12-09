import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRealtimeStRow,
  buildQuoteAssigneeOptions,
  buildQuoteSourceDepartmentOptions,
  calculateCompletionDays,
  classifyNewProductKanbanColumn,
  computeAutoVerificationConclusion,
  computeAutoVerificationStatus,
  computeChangeRequestStatusCounts,
  computeCustomerQuoteStatusBadge,
  computeNewProductStatusCounts,
  computeQuoteWaitDays,
  computeStOverviewMetrics,
  computeStReportComparison,
  computeVerificationStatusCounts,
  countUniqueChangeRequestSheets,
  encodeQuoteMetaIntoNotes,
  encodeStepsIntoNotes,
  extractAvailableYearsFromChangeRequests,
  extractAvailableYearsFromCustomerQuotes,
  extractAvailableYearsFromNewProducts,
  filterChangeRequestsList,
  filterCompletedVerificationsForExport,
  filterCustomerQuotesBase,
  filterNewProductsList,
  filterVerificationsList,
  formatChangeRequestProcessedDateVN,
  formatCompactQuoteStatusLabel,
  formatKanbanColumn4Summary,
  formatShortAssigneeName,
  formatShortDayMonthVN,
  formatStDateVN,
  generateNextQuoteCode,
  generateNextRequestCode,
  getNewProductWaitingLabel,
  getPendingWorkflowStep,
  getQuotesInBatch,
  getStNewProductWeekOptions,
  groupNewProductsByKanbanColumn,
  isNewProductCompleted,
  isQuoteCompleted,
  isStGroupMember,
  mergeProductsWithStatus,
  mergeVerificationsWithProducts,
  normalizeChangeRequestProcessStage,
  normalizeStChangeRequestRow,
  normalizeStChangeRequestStatus,
  normalizeStCustomerQuoteRow,
  normalizeStCustomerQuoteStatus,
  normalizeStLotResult,
  normalizeStNewProductStatusRow,
  normalizeStProductRow,
  normalizeStVerificationRow,
  normalizeStVerificationStatus,
  resolveDefaultStQuoteAssignee,
  resolveOverviewPeriodRange,
  resolveReportPeriodRange,
  sanitizeSequentialLotValues,
  sortChangeRequestsList,
  sortNewProductsList,
  ST_NEW_PRODUCT_SORT_OPTIONS,
  ST_WORKFLOW_STEPS,
  toIsoDateOnly,
  type StChangeRequest,
  type StCustomerQuote,
  type StNewProductStatus,
  type StProduct,
  type StProductWithStatus,
  type StVerification,
} from './stWorkLogic';
import {
  buildCustomerQuotesWorkbook,
  buildStReportWorkbook,
} from './stWorkExportService';
import {
  buildStVerificationWorkbook,
  mapLotResultToBilingual,
  mapVerificationConclusionToBilingual,
  mapVerificationStatusToBilingual,
} from './stVerificationExportService';

function buildFullCompletedStatus(
  overrides: Partial<StNewProductStatus> = {}
): StNewProductStatus {
  return {
    id: 'st-default',
    product_id: 'p-default',
    has_process_erp: true,
    process_erp_date: '2026-10-10',
    has_st: true,
    st_date: '2026-10-11',
    notes: null,
    updated_at: '2026-10-11T02:00:00.000Z',
    ...overrides,
  };
}

describe('stWorkLogic 2-milestone workflow calculations (Quy trình ERP -> ST)', () => {
  it('enforces completion rule strictly: Quy trình ERP + ST with st_date', () => {
    assert.equal(isNewProductCompleted(null), false);

    // Missing Quy trình ERP even if ST + st_date are checked
    assert.equal(
      isNewProductCompleted(
        buildFullCompletedStatus({
          has_process_erp: false,
          process_erp_date: null,
        })
      ),
      false
    );

    // Missing ST or st_date
    assert.equal(
      isNewProductCompleted(
        buildFullCompletedStatus({ has_st: false, st_date: null })
      ),
      false
    );
    assert.equal(
      isNewProductCompleted(
        buildFullCompletedStatus({ has_st: true, st_date: null })
      ),
      false
    );

    // Both Quy trình ERP and ST with Ngày áp dụng -> Hoàn thành
    assert.equal(isNewProductCompleted(buildFullCompletedStatus()), true);
  });

  it('identifies the exact 2 waiting steps across process_erp and st', () => {
    assert.equal(ST_WORKFLOW_STEPS.length, 2);
    assert.equal(getPendingWorkflowStep(null)?.key, 'process_erp');
    assert.equal(getNewProductWaitingLabel(null), 'Chưa tạo Quy trình ERP');

    const step1Pending = buildFullCompletedStatus({
      has_process_erp: false,
      process_erp_date: null,
      has_st: false,
      st_date: null,
    });
    assert.equal(getPendingWorkflowStep(step1Pending)?.key, 'process_erp');
    assert.equal(
      getNewProductWaitingLabel(step1Pending),
      'Chưa tạo Quy trình ERP'
    );

    const step2Pending = buildFullCompletedStatus({
      has_process_erp: true,
      process_erp_date: '2026-10-10',
      has_st: false,
      st_date: null,
    });
    assert.equal(getPendingWorkflowStep(step2Pending)?.key, 'st');
    assert.equal(
      getNewProductWaitingLabel(step2Pending),
      'Đã có Quy trình ERP – đang chờ ST'
    );

    const step2WithoutStDate = buildFullCompletedStatus({
      has_process_erp: true,
      process_erp_date: '2026-10-10',
      has_st: true,
      st_date: null,
    });
    assert.equal(getPendingWorkflowStep(step2WithoutStDate)?.key, 'st');
    assert.equal(
      getNewProductWaitingLabel(step2WithoutStDate),
      'Đã có Quy trình ERP – đang chờ ST'
    );

    const done = buildFullCompletedStatus();
    assert.equal(getPendingWorkflowStep(done), null);
    assert.equal(getNewProductWaitingLabel(done), 'Hoàn thành');
  });

  it('calculates completion days accurately between registration date and st_date', () => {
    assert.equal(
      calculateCompletionDays('2026-10-01T08:30:00.000Z', '2026-10-11'),
      10
    );
    assert.equal(calculateCompletionDays('2026-10-10', '2026-10-10'), 0);
    assert.equal(calculateCompletionDays('2026-10-15', '2026-10-10'), 0);
    assert.equal(calculateCompletionDays('2026-10-01', null), null);
  });

  it('resolves overview periods for last_month, this_month, and custom month/year', () => {
    const ref = new Date('2026-11-25T10:00:00+07:00');
    const lastMonth = resolveOverviewPeriodRange('last_month', 2026, 11, ref);
    assert.equal(lastMonth.currentStart, '2026-10-01');
    assert.equal(lastMonth.currentEnd, '2026-10-31');
    assert.equal(lastMonth.prevStart, '2026-09-01');
    assert.equal(lastMonth.prevEnd, '2026-09-30');
    assert.equal(lastMonth.currentLabel, 'Tháng 10/2026');

    const thisMonth = resolveOverviewPeriodRange('this_month', 2026, 11, ref);
    assert.equal(thisMonth.currentStart, '2026-11-01');
    assert.equal(thisMonth.currentEnd, '2026-11-30');
    assert.equal(thisMonth.prevStart, '2026-10-01');
    assert.equal(thisMonth.prevEnd, '2026-10-31');

    const janCustom = resolveOverviewPeriodRange('custom', 2026, 1, ref);
    assert.equal(janCustom.currentStart, '2026-01-01');
    assert.equal(janCustom.currentEnd, '2026-01-31');
    assert.equal(janCustom.prevStart, '2025-12-01');
    assert.equal(janCustom.prevEnd, '2025-12-31');
  });

  it('resolves report periods for single day, day range, month, and year', () => {
    const daySingle = resolveReportPeriodRange('day', {
      dayMode: 'single',
      singleDay: '2026-10-15',
      year: 2026,
      month: 10,
    });
    assert.equal(daySingle.currentStart, '2026-10-15');
    assert.equal(daySingle.currentEnd, '2026-10-15');
    assert.equal(daySingle.prevStart, '2026-10-14');
    assert.equal(daySingle.prevEnd, '2026-10-14');

    const dayRange = resolveReportPeriodRange('day', {
      dayMode: 'range',
      rangeStart: '2026-10-10',
      rangeEnd: '2026-10-12',
      year: 2026,
      month: 10,
    });
    assert.equal(dayRange.currentStart, '2026-10-10');
    assert.equal(dayRange.currentEnd, '2026-10-12');
    assert.equal(dayRange.prevStart, '2026-10-07');
    assert.equal(dayRange.prevEnd, '2026-10-09');

    const yearMode = resolveReportPeriodRange('year', {
      year: 2026,
      month: 10,
    });
    assert.equal(yearMode.currentStart, '2026-01-01');
    assert.equal(yearMode.currentEnd, '2026-12-31');
    assert.equal(yearMode.prevStart, '2025-01-01');
    assert.equal(yearMode.prevEnd, '2025-12-31');
  });

  it('computes overview KPIs with 2-bucket pending counts, comparison rows, and Excel Sheet 1/Sheet 2 structure', () => {
    const products: StProduct[] = [
      {
        id: 'p1',
        line_name: 'S Line',
        customer_short_name: 'SAMSUNG',
        product_name: 'Module A',
        product_code: 'ST-001',
        specification: '10x20mm',
        image_url: null,
        created_at: '2026-10-01T02:00:00.000Z',
        updated_at: '2026-10-11T02:00:00.000Z',
      },
      {
        id: 'p2',
        line_name: 'M Line',
        customer_short_name: 'LG',
        product_name: 'Module B',
        product_code: 'ST-002',
        specification: '15x30mm',
        image_url: null,
        created_at: '2026-10-05T02:00:00.000Z',
        updated_at: '2026-10-25T02:00:00.000Z',
      },
      {
        id: 'p3',
        line_name: 'C1 Line',
        customer_short_name: 'SAMSUNG',
        product_name: 'Module C',
        product_code: 'ST-003',
        specification: '20x40mm',
        image_url: null,
        created_at: '2026-10-10T02:00:00.000Z',
        updated_at: '2026-10-12T02:00:00.000Z',
      },
      {
        id: 'p4',
        line_name: 'E Line',
        customer_short_name: 'LG',
        product_name: 'Module D',
        product_code: 'ST-004',
        specification: '5x10mm',
        image_url: null,
        created_at: '2026-09-01T02:00:00.000Z',
        updated_at: '2026-09-15T02:00:00.000Z',
      },
      {
        id: 'p5',
        line_name: 'S Line',
        customer_short_name: 'LG',
        product_name: 'Module E',
        product_code: 'ST-005',
        specification: '8x12mm',
        image_url: null,
        created_at: '2026-10-18T02:00:00.000Z',
        updated_at: '2026-10-18T02:00:00.000Z',
      },
    ];

    const statuses: StNewProductStatus[] = [
      buildFullCompletedStatus({
        id: 's1',
        product_id: 'p1',
        process_erp_date: '2026-10-05',
        st_date: '2026-10-11',
      }),
      buildFullCompletedStatus({
        id: 's2',
        product_id: 'p2',
        process_erp_date: '2026-10-08',
        st_date: '2026-10-25',
      }),
      buildFullCompletedStatus({
        id: 's3',
        product_id: 'p3',
        has_process_erp: true,
        process_erp_date: '2026-10-12',
        has_st: false,
        st_date: null,
        notes: 'Chờ ST tính định mức',
      }),
      buildFullCompletedStatus({
        id: 's4',
        product_id: 'p4',
        process_erp_date: '2026-09-10',
        st_date: '2026-09-15',
      }),
      buildFullCompletedStatus({
        id: 's5',
        product_id: 'p5',
        has_process_erp: false,
        process_erp_date: null,
        has_st: false,
        st_date: null,
      }),
    ];

    const productsWithStatus = mergeProductsWithStatus(products, statuses);
    assert.equal(productsWithStatus[0].isCompleted, true);
    assert.equal(productsWithStatus[0].completionDays, 10);
    assert.equal(productsWithStatus[1].completionDays, 20);
    assert.equal(productsWithStatus[2].currentWaitingStep, 'st');
    assert.equal(
      productsWithStatus[2].waitingLabel,
      'Đã có Quy trình ERP – đang chờ ST'
    );
    assert.equal(productsWithStatus[4].currentWaitingStep, 'process_erp');
    assert.equal(
      productsWithStatus[4].waitingLabel,
      'Chưa tạo Quy trình ERP'
    );

    const requests: StChangeRequest[] = [
      {
        id: 'r1',
        request_code: 'YC-20261012-01',
        department: 'Sản xuất',
        assigned_group: 'ST',
        process_stage: 'WINDING',
        content: 'Đổi kích thước lỗ',
        received_at: '2026-10-12',
        product_code: 'ST-001',
        specification: '10x20mm',
        status: 'Đã thay đổi',
        processed_at: '2026-10-14',
        applied_version: 'A22',
        notes: null,
        created_at: '2026-10-12T03:00:00.000Z',
        updated_at: '2026-10-14T03:00:00.000Z',
      },
      {
        id: 'r2',
        request_code: 'YC-20261012-01',
        department: 'Sản xuất',
        assigned_group: 'ST',
        process_stage: 'SOLDER',
        content: 'Cập nhật cảm biến',
        received_at: '2026-10-18',
        product_code: 'ST-002',
        specification: '15x30mm',
        status: 'Đang kiểm tra',
        processed_at: null,
        applied_version: null,
        notes: null,
        created_at: '2026-10-18T03:00:00.000Z',
        updated_at: '2026-10-18T03:00:00.000Z',
      },
    ];

    const quotes: StCustomerQuote[] = [];
    const metrics = computeStOverviewMetrics({
      productsWithStatus,
      changeRequests: requests,
      quotes,
      departments: ['PE', 'IOT', 'ST'],
      currentStart: '2026-10-01',
      currentEnd: '2026-10-31',
      prevStart: '2026-09-01',
      prevEnd: '2026-09-30',
    });

    assert.equal(metrics.completedInPeriodCount, 2);
    assert.equal(metrics.completedInPrevPeriodCount, 1);
    assert.equal(metrics.completedDelta, 1);
    assert.equal(metrics.inProgressTotalCount, 2);
    assert.equal(metrics.pendingStepCounts.length, 2);

    const stepCountByKey = new Map(
      metrics.pendingStepCounts.map((s) => [s.stepKey, s])
    );
    assert.equal(stepCountByKey.get('process_erp')?.count, 1);
    assert.equal(stepCountByKey.get('st')?.count, 1);

    assert.equal(metrics.avgCompletionDaysInPeriod, 15);
    assert.equal(metrics.requestsInPeriodCount, 2);

    const comparison = computeStReportComparison({
      productsWithStatus,
      changeRequests: requests,
      quotes,
      currentStart: '2026-10-01',
      currentEnd: '2026-10-31',
      prevStart: '2026-09-01',
      prevEnd: '2026-09-30',
    });
    const completedRow = comparison.find(
      (r) => r.key === 'mass_production_completed'
    );
    assert.ok(completedRow);
    assert.equal(completedRow.currentValue, 2);
    assert.equal(completedRow.previousValue, 1);
    assert.equal(completedRow.delta, 1);

    const periodRange = resolveOverviewPeriodRange('custom', 2026, 10);
    const workbook = buildStReportWorkbook({
      periodRange,
      comparisonRows: comparison,
      productsWithStatus,
      changeRequests: requests,
      customerQuotes: quotes,
    });
    assert.deepEqual(
      workbook.worksheets.map((ws) => ws.name),
      ['Tổng hợp', 'Đơn giá mới', 'Phiếu yêu cầu', 'Báo giá khách hàng']
    );

    const summarySheet = workbook.getWorksheet('Tổng hợp');
    assert.ok(summarySheet);
    const summaryTextValues: string[] = [];
    summarySheet.eachRow((r) => {
      r.eachCell((c) => {
        if (typeof c.value === 'string') summaryTextValues.push(c.value);
      });
    });
    assert.ok(summaryTextValues.includes('Hoàn thành'));
    assert.ok(summaryTextValues.includes('Chưa tạo Quy trình ERP'));
    assert.ok(summaryTextValues.includes('Đã có Quy trình ERP – đang chờ ST'));
    assert.equal(
      summaryTextValues.includes('Đang thực hiện công đoạn (WIN–FIN)'),
      false
    );
    assert.equal(
      summaryTextValues.includes('Đã xong 7 công đoạn – chờ trình ký'),
      false
    );

    const productSheet = workbook.getWorksheet('Đơn giá mới');
    assert.ok(productSheet);
    assert.equal(productSheet.columnCount, 15);
    const headers = productSheet.getRow(3).values as unknown[];
    assert.equal(headers[8], 'Quy trình ERP');
    assert.equal(headers[9], 'Ngày tạo QT');
    assert.equal(headers[10], 'ST');
    assert.equal(headers[11], 'Ngày áp dụng');
    assert.equal(headers[12], 'Hiện trạng');
    assert.equal(headers[13], 'Phân loại tiến độ');
    assert.equal(headers[14], 'Số ngày hoàn thành');
    assert.equal(headers[15], 'Ghi chú');

    const crSheet = workbook.getWorksheet('Phiếu yêu cầu');
    assert.ok(crSheet);
    assert.equal(crSheet.columnCount, 13);
    const crHeaders = crSheet.getRow(3).values as unknown[];
    assert.equal(crHeaders[2], 'Mã phiếu');
    assert.equal(crHeaders[3], 'Ngày nhận YC');
    assert.equal(crHeaders[4], 'Bộ phận YC');
    assert.equal(crHeaders[5], 'Nhóm xử lý');
    assert.equal(crHeaders[8], 'Công đoạn');
    assert.equal(crHeaders[10], 'Tình trạng');
    assert.equal(crHeaders[11], 'Ngày áp dụng đơn giá thay đổi');
    assert.equal(crHeaders[12], 'Phiên bản áp dụng');
  });

  it('normalizes native, legacy has_process/has_unit_price, and [ST_STEPS_JSON] fallback cleanly', () => {
    const encodedNotes = encodeStepsIntoNotes('Đang chờ ST', {
      has_process_erp: true,
      process_erp_date: '2026-11-21',
      has_st: false,
      st_date: null,
    });
    const normalized = normalizeStNewProductStatusRow({
      id: 'st-fallback',
      product_id: 'prod-2',
      has_process: true,
      process_created_at: '2026-11-21',
      notes: encodedNotes,
      updated_at: '2026-11-24T02:00:00Z',
    });
    assert.equal(normalized.has_process_erp, true);
    assert.equal(normalized.process_erp_date, '2026-11-21');
    assert.equal(normalized.has_st, false);
    assert.equal(normalized.notes, 'Đang chờ ST');
    assert.equal(getPendingWorkflowStep(normalized)?.key, 'st');

    // Legacy row with has_process + has_unit_price + price_applied_at
    const legacyCompleted = normalizeStNewProductStatusRow({
      id: 'st-legacy-done',
      product_id: 'prod-3',
      has_process: true,
      process_created_at: '2026-11-20',
      has_unit_price: true,
      price_applied_at: '2026-11-25',
      notes: 'Đã áp dụng sản xuất',
    });
    assert.equal(legacyCompleted.has_process_erp, true);
    assert.equal(legacyCompleted.process_erp_date, '2026-11-20');
    assert.equal(legacyCompleted.has_st, true);
    assert.equal(legacyCompleted.st_date, '2026-11-25');
    assert.equal(isNewProductCompleted(legacyCompleted), true);
  });

  it('normalizes Supabase rows and applies Realtime INSERT/UPDATE/DELETE cleanly', () => {
    let products: StProduct[] = [];
    products = applyRealtimeStRow(
      products,
      {
        eventType: 'INSERT',
        newRow: {
          id: 'prod-1',
          line_name: 'S Line',
          customer_short_name: 'SAMSUNG',
          product_name: 'Bracket A',
          product_code: 'BRK-01',
          specification: 'SUS304 1.2T',
          image_url: null,
          created_at: '2026-11-25T01:00:00Z',
          updated_at: '2026-11-25T01:00:00Z',
        },
        oldRow: null,
      },
      normalizeStProductRow
    );
    assert.equal(products.length, 1);
    assert.equal(products[0].product_code, 'BRK-01');

    let statuses: StNewProductStatus[] = [];
    statuses = applyRealtimeStRow(
      statuses,
      {
        eventType: 'UPDATE',
        newRow: {
          id: 'st-1',
          product_id: 'prod-1',
          has_process: true,
          process_created_at: '2026-11-24',
          notes: encodeStepsIntoNotes('Done', {
            has_process_erp: true,
            process_erp_date: '2026-11-24',
            has_st: true,
            st_date: '2026-11-25',
          }),
          updated_at: '2026-11-25T02:00:00Z',
        },
        oldRow: null,
      },
      normalizeStNewProductStatusRow
    );
    assert.equal(statuses[0].st_date, '2026-11-25');
    assert.equal(isNewProductCompleted(statuses[0]), true);

    let reqs: StChangeRequest[] = [];
    reqs = applyRealtimeStRow(
      reqs,
      {
        eventType: 'INSERT',
        newRow: {
          id: 'cr-1',
          request_code: 'YC-20261125-01',
          department: 'Sản xuất',
          assigned_group: 'ST',
          process_stage: 'WIN',
          content: 'Sửa bản vẽ',
          received_at: '2026-11-25',
          product_code: 'BRK-01',
          specification: 'SUS304 1.2T',
          status: 'Chờ duyệt',
        },
        oldRow: null,
      },
      normalizeStChangeRequestRow
    );
    assert.equal(reqs[0].status, 'Đang kiểm tra');
    assert.equal(reqs[0].process_stage, 'WINDING');
    assert.equal(reqs[0].request_code, 'YC-20261125-01');
    assert.equal(reqs[0].assigned_group, 'ST');

    reqs = applyRealtimeStRow(
      reqs,
      { eventType: 'DELETE', newRow: null, oldRow: { id: 'cr-1' } },
      normalizeStChangeRequestRow
    );
    assert.equal(reqs.length, 0);
  });

  it('filters by Year/Month using process_erp_date with st_date fallback and sorts across the 4 modes', () => {
    assert.deepEqual(
      ST_NEW_PRODUCT_SORT_OPTIONS.map((o) => o.value),
      ['process_erp_desc', 'process_erp_asc', 'st_date_desc', 'code_asc']
    );

    const products: StProduct[] = [
      {
        id: 'pa',
        line_name: 'S Line',
        customer_short_name: 'LG',
        product_name: 'SP A',
        product_code: 'CODE-B',
        specification: 'S1',
        image_url: null,
        created_at: '2026-10-01T00:00:00Z',
        updated_at: '2026-10-01T00:00:00Z',
      },
      {
        id: 'pb',
        line_name: 'M Line',
        customer_short_name: 'SAMSUNG',
        product_name: 'SP B',
        product_code: 'CODE-A',
        specification: 'S2',
        image_url: null,
        created_at: '2026-11-20T00:00:00Z',
        updated_at: '2026-11-20T00:00:00Z',
      },
      {
        id: 'pc',
        line_name: 'E Line',
        customer_short_name: 'LG',
        product_name: 'SP C',
        product_code: 'CODE-C',
        specification: 'S3',
        image_url: null,
        created_at: '2025-12-01T00:00:00Z',
        updated_at: '2025-12-01T00:00:00Z',
      },
    ];

    const statuses: StNewProductStatus[] = [
      // pa: no process_erp_date, fallback to st_date 2026-08-15
      buildFullCompletedStatus({
        id: 'sa',
        product_id: 'pa',
        has_process_erp: false,
        process_erp_date: null,
        st_date: '2026-08-15',
      }),
      // pb: process_erp_date 2026-11-20, no st_date
      buildFullCompletedStatus({
        id: 'sb',
        product_id: 'pb',
        has_process_erp: true,
        process_erp_date: '2026-11-20',
        has_st: false,
        st_date: null,
      }),
      // pc: process_erp_date 2025-12-10, st_date 2026-01-05 (Completed)
      buildFullCompletedStatus({
        id: 'sc',
        product_id: 'pc',
        has_process_erp: true,
        process_erp_date: '2025-12-10',
        has_st: true,
        st_date: '2026-01-05',
      }),
    ];

    const merged = mergeProductsWithStatus(products, statuses);

    assert.deepEqual(extractAvailableYearsFromNewProducts(merged), [2026, 2025]);
    assert.deepEqual(extractAvailableYearsFromNewProducts(merged, 2027), [
      2027,
      2026,
      2025,
    ]);

    const preStatus2026 = filterNewProductsList(merged, {
      yearFilter: '2026',
      monthFilter: 'ALL',
    });
    assert.deepEqual(computeNewProductStatusCounts(preStatus2026), {
      total: 2,
      completed: 0,
      inProgress: 2,
    });

    assert.deepEqual(
      filterNewProductsList(merged, { yearFilter: '2026', monthFilter: '8' }).map(
        (x) => x.product.product_code
      ),
      ['CODE-B']
    );
    assert.deepEqual(
      filterNewProductsList(merged, { yearFilter: '2025', monthFilter: 'ALL' }).map(
        (x) => x.product.product_code
      ),
      ['CODE-C']
    );

    assert.deepEqual(
      sortNewProductsList(merged, 'process_erp_desc').map(
        (x) => x.product.product_code
      ),
      ['CODE-A', 'CODE-C', 'CODE-B']
    );
    assert.deepEqual(
      sortNewProductsList(merged, 'process_erp_asc').map(
        (x) => x.product.product_code
      ),
      ['CODE-C', 'CODE-A', 'CODE-B']
    );
    assert.deepEqual(
      sortNewProductsList(merged, 'st_date_desc').map(
        (x) => x.product.product_code
      ),
      ['CODE-B', 'CODE-C', 'CODE-A']
    );
    assert.deepEqual(
      sortNewProductsList(merged, 'code_asc').map(
        (x) => x.product.product_code
      ),
      ['CODE-A', 'CODE-B', 'CODE-C']
    );
  });

  it('computes Saturday-Friday week options and filters by weekRange accurately across month boundaries', () => {
    assert.deepEqual(getStNewProductWeekOptions('ALL', '12'), []);
    const all2026 = getStNewProductWeekOptions('2026', 'ALL');
    assert.ok(all2026.length >= 52);
    assert.equal(all2026[0].startDate, '2026-01-03');
    assert.equal(all2026[0].endDate, '2026-01-09');

    const decWeeks = getStNewProductWeekOptions('2026', '12');
    assert.equal(decWeeks.length, 5);
    assert.equal(decWeeks[0].label, 'Tuần 1 (28/11 – 04/12)');
    assert.equal(decWeeks[0].startDate, '2026-11-28');
    assert.equal(decWeeks[0].endDate, '2026-12-04');
    assert.equal(decWeeks[1].label, 'Tuần 2 (05/12 – 11/12)');
    assert.equal(decWeeks[4].label, 'Tuần 5 (26/12 – 01/01)');
    assert.equal(decWeeks[4].endDate, '2027-01-01');

    const products: StProduct[] = [
      {
        id: 'pw1',
        line_name: '',
        customer_short_name: '',
        product_name: 'SP W1 Sat',
        product_code: 'W1-SAT',
        specification: '',
        image_url: null,
        created_at: '2026-11-28T01:00:00Z',
        updated_at: '2026-11-28T01:00:00Z',
      },
      {
        id: 'pw2',
        line_name: 'S',
        customer_short_name: 'LG',
        product_name: 'SP W2',
        product_code: 'W2-MON',
        specification: 'Spec',
        image_url: null,
        created_at: '2026-12-07T01:00:00Z',
        updated_at: '2026-12-07T01:00:00Z',
      },
    ];
    const statuses: StNewProductStatus[] = [
      buildFullCompletedStatus({
        id: 'sw1',
        product_id: 'pw1',
        has_process_erp: true,
        process_erp_date: '2026-11-28',
        has_st: false,
        st_date: null,
      }),
      buildFullCompletedStatus({
        id: 'sw2',
        product_id: 'pw2',
        has_process_erp: true,
        process_erp_date: '2026-12-07',
        has_st: true,
        st_date: '2026-12-08',
      }),
    ];
    const merged = mergeProductsWithStatus(products, statuses);

    const week1Filtered = filterNewProductsList(merged, {
      yearFilter: '2026',
      monthFilter: '12',
      weekRange: { startDate: decWeeks[0].startDate, endDate: decWeeks[0].endDate },
    });
    assert.deepEqual(
      week1Filtered.map((x) => x.product.product_code),
      ['W1-SAT']
    );

    const week2Filtered = filterNewProductsList(merged, {
      yearFilter: '2026',
      monthFilter: '12',
      weekRange: { startDate: decWeeks[1].startDate, endDate: decWeeks[1].endDate },
    });
    assert.deepEqual(
      week2Filtered.map((x) => x.product.product_code),
      ['W2-MON']
    );
  });

  it('normalizes change request stages/statuses, generates request codes, counts sheets, filters and sorts cleanly', () => {
    assert.equal(normalizeStChangeRequestStatus('Đã áp dụng'), 'Đã thay đổi');
    assert.equal(normalizeStChangeRequestStatus('Đã thay đổi'), 'Đã thay đổi');
    assert.equal(normalizeStChangeRequestStatus('Từ chối'), 'Không thay đổi');
    assert.equal(normalizeStChangeRequestStatus('Không thay đổi'), 'Không thay đổi');
    assert.equal(normalizeStChangeRequestStatus('Đang xử lý'), 'Đang kiểm tra');
    assert.equal(normalizeStChangeRequestStatus(null), 'Đang kiểm tra');

    assert.equal(normalizeChangeRequestProcessStage('win'), 'WINDING');
    assert.equal(normalizeChangeRequestProcessStage('sol2'), 'SOLDER 2');
    assert.equal(normalizeChangeRequestProcessStage('FINAL'), 'FINAL CHECK');
    assert.equal(normalizeChangeRequestProcessStage('—'), null);

    const reqList: StChangeRequest[] = [
      {
        id: 'cr-1',
        request_code: 'YC-20261127-01',
        department: 'Sản xuất',
        assigned_group: 'ST',
        process_stage: 'WINDING',
        content: 'Cập nhật thời gian quấn dây',
        received_at: '2026-11-27',
        product_code: 'ALL MODEL',
        specification: 'Rotor line',
        status: 'Đang kiểm tra',
        processed_at: null,
        applied_version: null,
        notes: null,
        created_at: '2026-11-27T01:00:00Z',
        updated_at: '2026-11-27T01:00:00Z',
      },
      {
        id: 'cr-2',
        request_code: 'YC-20261127-01',
        department: 'Sản xuất',
        assigned_group: 'ST',
        process_stage: 'SOLDER',
        content: 'Điều chỉnh thao tác hàn',
        received_at: '2026-11-27',
        product_code: '49013-029',
        specification: 'EE4716',
        status: 'Đã thay đổi',
        processed_at: '2026-11-28',
        applied_version: 'A22',
        notes: 'Đã cập nhật ERP',
        created_at: '2026-11-27T01:05:00Z',
        updated_at: '2026-11-28T01:00:00Z',
      },
      {
        id: 'cr-3',
        request_code: 'YC-20251205-02',
        department: 'QC',
        assigned_group: 'PE',
        process_stage: 'FINAL CHECK',
        content: 'Kiểm tra ngoại quan',
        received_at: '2025-12-05',
        product_code: '49010-001',
        specification: 'SPEC-X',
        status: 'Không thay đổi',
        processed_at: null,
        applied_version: null,
        notes: 'Giữ nguyên ST cũ',
        created_at: '2025-12-05T01:00:00Z',
        updated_at: '2025-12-05T01:00:00Z',
      },
    ];

    assert.equal(countUniqueChangeRequestSheets(reqList), 2);
    assert.equal(
      generateNextRequestCode(reqList, '2026-11-27'),
      'YC-20261127-02'
    );
    assert.equal(
      generateNextRequestCode(reqList, '2026-11-28'),
      'YC-20261128-01'
    );
    assert.deepEqual(
      extractAvailableYearsFromChangeRequests(reqList, 2026),
      [2026, 2025]
    );
    assert.deepEqual(computeChangeRequestStatusCounts(reqList), {
      total: 3,
      checking: 1,
      changed: 1,
      unchanged: 1,
      uniqueSheets: 2,
    });

    assert.deepEqual(
      filterChangeRequestsList(reqList, {
        yearFilter: '2026',
        monthFilter: '11',
        deptFilter: 'Sản xuất',
        stageFilter: 'SOLDER',
      }).map((r) => r.id),
      ['cr-2']
    );

    assert.deepEqual(
      filterChangeRequestsList(reqList, {
        searchQuery: 'all model',
      }).map((r) => r.id),
      ['cr-1']
    );

    assert.deepEqual(
      sortChangeRequestsList(reqList, 'received_asc').map((r) => r.id),
      ['cr-3', 'cr-1', 'cr-2']
    );
    assert.deepEqual(
      sortChangeRequestsList(reqList, 'status_asc').map((r) => r.id),
      ['cr-1', 'cr-2', 'cr-3']
    );
    assert.deepEqual(
      sortChangeRequestsList(reqList, 'product_code_asc').map((r) => r.id),
      ['cr-3', 'cr-2', 'cr-1']
    );
  });

  it('normalizes st_verification rows, computes auto status from 3 LOTs, counts, and filters accurately', () => {
    assert.equal(normalizeStVerificationStatus(null), 'Chưa kiểm tra');
    assert.equal(normalizeStVerificationStatus('미점검'), 'Chưa kiểm tra');
    assert.equal(normalizeStVerificationStatus('점검 중'), 'Đang kiểm tra');
    assert.equal(normalizeStVerificationStatus('점검 완료'), 'Đã kiểm tra');

    assert.equal(normalizeStLotResult('Đạt'), 'Đạt');
    assert.equal(normalizeStLotResult('합격'), 'Đạt');
    assert.equal(normalizeStLotResult('Chưa đạt'), 'Chưa đạt');
    assert.equal(normalizeStLotResult('불합격'), 'Chưa đạt');
    assert.equal(normalizeStLotResult('—'), null);

    // Auto status rules across 3 LOTs
    assert.equal(computeAutoVerificationStatus(null, null, null), 'Chưa kiểm tra');
    assert.equal(computeAutoVerificationStatus('Chưa đạt', null, null), 'Đang kiểm tra');
    assert.equal(computeAutoVerificationStatus(null, 'Chưa đạt', null), 'Đang kiểm tra');
    assert.equal(computeAutoVerificationStatus('Chưa đạt', 'Chưa đạt', null), 'Đang kiểm tra');
    assert.equal(computeAutoVerificationStatus('Đạt', null, null), 'Đã kiểm tra');
    assert.equal(computeAutoVerificationStatus('Chưa đạt', 'Đạt', null), 'Đã kiểm tra');
    assert.equal(computeAutoVerificationStatus('Chưa đạt', 'Chưa đạt', 'Đạt'), 'Đã kiểm tra');
    assert.equal(computeAutoVerificationStatus('Đạt', 'Chưa đạt', null), 'Đang kiểm tra');

    // Sequential LOT cleanup rules
    assert.deepEqual(
      sanitizeSequentialLotValues({
        lot1Result: 'Đạt',
        lot2Result: 'Chưa đạt',
        lot3Result: 'Đạt',
        lot1Note: 'Ghi chú LOT 1',
        lot2Note: 'Ghi chú LOT 2',
        lot3Note: 'Ghi chú LOT 3',
      }),
      {
        lot1Result: 'Đạt',
        lot2Result: null,
        lot3Result: null,
        lot1Note: 'Ghi chú LOT 1',
        lot2Note: '',
        lot3Note: '',
      }
    );
    assert.deepEqual(
      sanitizeSequentialLotValues({
        lot1Result: null,
        lot2Result: 'Đạt',
        lot3Result: 'Chưa đạt',
        lot1Note: 'Giữ ghi chú 1',
        lot2Note: 'Sẽ xóa 2',
        lot3Note: 'Sẽ xóa 3',
      }),
      {
        lot1Result: null,
        lot2Result: null,
        lot3Result: null,
        lot1Note: 'Giữ ghi chú 1',
        lot2Note: '',
        lot3Note: '',
      }
    );
    assert.deepEqual(
      sanitizeSequentialLotValues({
        lot1Result: 'Chưa đạt',
        lot2Result: 'Đạt',
        lot3Result: 'Chưa đạt',
        lot1Note: 'LOT 1 fail',
        lot2Note: 'LOT 2 pass',
        lot3Note: 'LOT 3 stale',
      }),
      {
        lot1Result: 'Chưa đạt',
        lot2Result: 'Đạt',
        lot3Result: null,
        lot1Note: 'LOT 1 fail',
        lot2Note: 'LOT 2 pass',
        lot3Note: '',
      }
    );
    assert.deepEqual(
      sanitizeSequentialLotValues({
        lot1Result: 'Chưa đạt',
        lot2Result: 'Chưa đạt',
        lot3Result: 'Đạt',
        lot1Note: 'LOT 1 fail',
        lot2Note: 'LOT 2 fail',
        lot3Note: 'LOT 3 pass',
      }),
      {
        lot1Result: 'Chưa đạt',
        lot2Result: 'Chưa đạt',
        lot3Result: 'Đạt',
        lot1Note: 'LOT 1 fail',
        lot2Note: 'LOT 2 fail',
        lot3Note: 'LOT 3 pass',
      }
    );

    // Auto conclusion formula across all 5 cases
    assert.equal(computeAutoVerificationConclusion(null, null, null), '');
    assert.equal(
      computeAutoVerificationConclusion('Đạt', null, null),
      'Cố định ST ở LOT 1'
    );
    assert.equal(
      computeAutoVerificationConclusion('Chưa đạt', 'Đạt', null),
      'Cố định ST ở LOT 2'
    );
    assert.equal(
      computeAutoVerificationConclusion('Chưa đạt', 'Chưa đạt', 'Đạt'),
      'Cố định ST ở LOT 3'
    );
    assert.equal(
      computeAutoVerificationConclusion('Chưa đạt', null, null),
      'Chưa đạt — Tiếp tục đo và điều chỉnh ST'
    );
    assert.equal(
      computeAutoVerificationConclusion('Chưa đạt', 'Chưa đạt', null),
      'Chưa đạt — Tiếp tục đo và điều chỉnh ST'
    );
    assert.equal(
      computeAutoVerificationConclusion('Chưa đạt', 'Chưa đạt', 'Chưa đạt'),
      'Chưa đạt — Tiếp tục đo và điều chỉnh ST'
    );

    const normalized = normalizeStVerificationRow({
      id: 'ver-1',
      product_id: 'prod-1',
      st_status: 'Đang kiểm tra',
      lot1_result: 'Chưa đạt',
      lot2_result: null,
      lot3_result: '',
      lot1_note: '  Thiếu người công đoạn hàn  ',
      lot2_note: ' ',
      standard_st: '45.5',
      actual_st: 51,
      standard_workers: 4,
      actual_workers: 5,
      conclusion: 'Theo dõi tiếp LOT 2',
      st_products: {
        id: 'prod-1',
        name: 'Motor Coil X',
        code: 'MC-100',
        customer_short_name: 'SAMSUNG',
      },
    });
    assert.equal(normalized.st_status, 'Đang kiểm tra');
    assert.equal(normalized.lot1_result, 'Chưa đạt');
    assert.equal(normalized.lot2_result, null);
    assert.equal(normalized.lot1_note, 'Thiếu người công đoạn hàn');
    assert.equal(normalized.lot2_note, null);
    assert.equal(normalized.standard_st, 45.5);
    assert.equal(normalized.actual_workers, 5);
    assert.equal(normalized.product?.product_name, 'Motor Coil X');
    assert.equal(normalized.product?.product_code, 'MC-100');

    const products: StProduct[] = [
      {
        id: 'prod-1',
        line_name: 'S Line',
        customer_short_name: 'SAMSUNG',
        product_name: 'Motor Coil X',
        product_code: 'MC-100',
        specification: 'Spec X',
        image_url: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      {
        id: 'prod-2',
        line_name: 'M Line',
        customer_short_name: 'LG',
        product_name: 'Sensor Y',
        product_code: 'SN-200',
        specification: 'Spec Y',
        image_url: null,
        created_at: '2026-12-02T00:00:00Z',
        updated_at: '2026-12-02T00:00:00Z',
      },
    ];
    const verifications: StVerification[] = [
      normalized,
      normalizeStVerificationRow({
        id: 'ver-2',
        product_id: 'prod-2',
        st_status: 'Đã kiểm tra',
        lot1_result: 'Đạt',
        standard_st: 30,
        actual_st: 29,
        standard_workers: 3,
        actual_workers: 3,
        conclusion: 'Cố định ST ở LOT 1',
      }),
      normalizeStVerificationRow({
        id: 'ver-3',
        product_id: 'prod-3',
        st_status: 'Chưa kiểm tra',
        st_products: {
          product_name: 'Relay Z',
          product_code: 'RL-300',
          customer_short_name: 'CANON',
        },
      }),
    ];

    const merged = mergeVerificationsWithProducts(verifications, products);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].modelName, 'Motor Coil X');
    assert.equal(merged[1].productCode, 'SN-200');
    assert.equal(merged[2].customerShortName, 'CANON');

    assert.deepEqual(computeVerificationStatusCounts(merged), {
      total: 3,
      notChecked: 1,
      checking: 1,
      checked: 1,
    });

    assert.deepEqual(
      filterVerificationsList(merged, { searchQuery: 'lg' }).map(
        (x) => x.productCode
      ),
      ['SN-200']
    );
    assert.deepEqual(
      filterVerificationsList(merged, { statusFilter: 'Đã kiểm tra' }).map(
        (x) => x.productCode
      ),
      ['SN-200']
    );

    const exportScope = filterCompletedVerificationsForExport(verifications, [
      {
        product: products[0],
        status: buildFullCompletedStatus({
          id: 'st-p1',
          product_id: 'prod-1',
          has_st: false,
          st_date: null,
        }),
        isCompleted: false,
        currentWaitingStep: 'st',
        waitingLabel: 'Chờ ST',
        completionDays: null,
      },
      {
        product: products[1],
        status: buildFullCompletedStatus({
          id: 'st-p2',
          product_id: 'prod-2',
        }),
        isCompleted: true,
        currentWaitingStep: null,
        waitingLabel: 'Hoàn thành',
        completionDays: 5,
      },
    ]);
    assert.deepEqual(
      exportScope.map((v) => v.product_id),
      ['prod-2']
    );
  });

  it('builds bilingual Korean-Vietnamese ST verification Excel workbook with 2 sheets and required headers', () => {
    assert.equal(
      mapVerificationStatusToBilingual('Đã kiểm tra'),
      'Đã kiểm tra / 점검 완료'
    );
    assert.equal(
      mapVerificationStatusToBilingual('Đang kiểm tra'),
      'Đang kiểm tra / 점검 중'
    );
    assert.equal(
      mapVerificationStatusToBilingual('Chưa kiểm tra'),
      'Chưa kiểm tra / 미점검'
    );
    assert.equal(mapLotResultToBilingual('Đạt'), 'Đạt / 합격');
    assert.equal(mapLotResultToBilingual('Chưa đạt'), 'Chưa đạt / 불합격');
    assert.equal(mapLotResultToBilingual(null), '');
    assert.equal(
      mapVerificationConclusionToBilingual({
        lot1_result: 'Đạt',
        lot2_result: null,
        lot3_result: null,
        conclusion: null,
      }),
      'Cố định ST ở LOT 1 / LOT 1에서 ST를 확정함'
    );
    assert.equal(
      mapVerificationConclusionToBilingual({
        lot1_result: 'Chưa đạt',
        lot2_result: 'Đạt',
        lot3_result: null,
        conclusion: null,
      }),
      'Cố định ST ở LOT 2 / LOT 2에서 ST를 확정함'
    );
    assert.equal(
      mapVerificationConclusionToBilingual({
        lot1_result: 'Chưa đạt',
        lot2_result: 'Chưa đạt',
        lot3_result: 'Đạt',
        conclusion: null,
      }),
      'Cố định ST ở LOT 3 / LOT 3에서 ST를 확정함'
    );
    assert.equal(
      mapVerificationConclusionToBilingual({
        lot1_result: 'Chưa đạt',
        lot2_result: null,
        lot3_result: null,
        conclusion: null,
      }),
      'Chưa đạt — Tiếp tục đo và điều chỉnh ST / 미달 — 계속 측정 및 조정'
    );
    assert.equal(
      mapVerificationConclusionToBilingual({
        lot1_result: null,
        lot2_result: null,
        lot3_result: null,
        conclusion: null,
      }),
      ''
    );

    const items = mergeVerificationsWithProducts(
      [
        normalizeStVerificationRow({
          id: 'ver-exp-1',
          product_id: 'p-exp-1',
          st_status: 'Đã kiểm tra',
          lot1_result: 'Chưa đạt',
          lot2_result: 'Đạt',
          lot3_result: null,
          lot1_note: 'Cải tiến đồ gá kẹp',
          lot2_note: 'Ổn định thao tác',
          lot3_note: null,
          standard_st: 45,
          actual_st: 43.5,
          standard_workers: 4,
          actual_workers: 4,
          conclusion: 'Cố định ST ở LOT 2',
        }),
      ],
      [
        {
          id: 'p-exp-1',
          line_name: 'S Line',
          customer_short_name: 'POWERNET',
          product_name: 'Transformer A',
          product_code: 'TR-901',
          specification: 'EE25',
          image_url: null,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ]
    );

    const wb = buildStVerificationWorkbook(items);
    assert.deepEqual(
      wb.worksheets.map((ws) => ws.name),
      ['ST 검증현황', 'Hướng dẫn sử dụng']
    );

    const s1 = wb.getWorksheet('ST 검증현황');
    assert.ok(s1);
    assert.equal(
      s1.getCell(1, 1).value,
      'ST 검증현황 / HIỆN TRẠNG KIỂM CHỨNG ST SẢN PHẨM SẢN XUẤT LẦN ĐẦU'
    );
    assert.equal(s1.getCell(2, 1).value, 'No.');
    assert.equal(s1.getCell(2, 5).value, 'ST Status');
    assert.equal(
      s1.getCell(2, 6).value,
      'Kết quả kiểm chứng sau 3 LOT / 3 LOT 검증 결과'
    );
    assert.equal(
      s1.getCell(2, 9).value,
      'Nội dung thay đổi / điều chỉnh / 변경 및 조정 내용'
    );
    assert.equal(s1.getCell(2, 12).value, 'ST tiêu chuẩn / 표준 ST (sec)');
    assert.equal(s1.getCell(2, 13).value, 'ST thực tế / 실제 ST (sec)');
    assert.equal(s1.getCell(2, 14).value, 'Số người ST / 기준 인원');
    assert.equal(s1.getCell(2, 15).value, 'Số người thực tế / 실제 인원');
    assert.equal(s1.getCell(2, 16).value, 'Kết luận / 결론');
    assert.equal(s1.getCell(3, 6).value, 'LOT 1');
    assert.equal(s1.getCell(3, 11).value, 'LOT 3');

    // Data row 4 bilingual values
    assert.equal(s1.getCell(4, 1).value, 1);
    assert.equal(s1.getCell(4, 2).value, 'Transformer A');
    assert.equal(s1.getCell(4, 3).value, 'TR-901');
    assert.equal(s1.getCell(4, 4).value, 'POWERNET');
    assert.equal(s1.getCell(4, 5).value, 'Đã kiểm tra / 점검 완료');
    assert.equal(s1.getCell(4, 6).value, 'Chưa đạt / 불합격');
    assert.equal(s1.getCell(4, 7).value, 'Đạt / 합격');
    assert.equal(s1.getCell(4, 8).value, '');
    assert.equal(s1.getCell(4, 9).value, 'Cải tiến đồ gá kẹp');
    assert.equal(s1.getCell(4, 12).value, 45);
    assert.equal(s1.getCell(4, 13).value, 43.5);
    assert.equal(
      s1.getCell(4, 16).value,
      'Cố định ST ở LOT 2 / LOT 2에서 ST를 확정함'
    );

    const s2 = wb.getWorksheet('Hướng dẫn sử dụng');
    assert.ok(s2);
    assert.equal(
      s2.getCell(1, 1).value,
      'HƯỚNG DẪN SỬ DỤNG BÁO CÁO KIỂM TRA ST / ST 점검 보고서 작성 안내'
    );
    const guideTopics = [
      s2.getCell(3, 1).value,
      s2.getCell(4, 1).value,
      s2.getCell(5, 1).value,
      s2.getCell(6, 1).value,
      s2.getCell(7, 1).value,
      s2.getCell(8, 1).value,
    ];
    assert.deepEqual(guideTopics, [
      'ST Status',
      'LOT 1',
      'LOT 2',
      'LOT 3',
      'Nội dung thay đổi / 변경 내용',
      'Kết luận / 결론',
    ]);
  });

  it('classifies items into the 4 Kanban columns and formats dates and LOT summaries accurately', () => {
    const makeProduct = (id: string, code: string): StProduct => ({
      id,
      line_name: 'S',
      customer_short_name: 'ARTRON',
      product_name: `Model ${code}`,
      product_code: code,
      specification: 'EED1312',
      image_url: null,
      created_at: '2026-12-03T08:00:00Z',
      updated_at: '2026-12-03T08:00:00Z',
    });

    const itemCol1: StProductWithStatus = {
      product: makeProduct('k1', 'K-001'),
      status: buildFullCompletedStatus({
        id: 'st-k1',
        product_id: 'k1',
        has_process_erp: false,
        process_erp_date: null,
        has_st: false,
        st_date: null,
      }),
      isCompleted: false,
      currentWaitingStep: 'process_erp',
      waitingLabel: 'Chờ QT ERP',
      completionDays: null,
    };

    const itemCol2: StProductWithStatus = {
      product: makeProduct('k2', 'K-002'),
      status: buildFullCompletedStatus({
        id: 'st-k2',
        product_id: 'k2',
        has_process_erp: true,
        process_erp_date: '2026-12-04',
        has_st: false,
        st_date: null,
      }),
      isCompleted: false,
      currentWaitingStep: 'st',
      waitingLabel: 'Chờ ST',
      completionDays: null,
    };

    const itemCol3: StProductWithStatus = {
      product: makeProduct('k3', 'K-003'),
      status: buildFullCompletedStatus({
        id: 'st-k3',
        product_id: 'k3',
        has_process_erp: true,
        process_erp_date: '2026-12-04',
        has_st: true,
        st_date: '2026-12-05',
      }),
      isCompleted: true,
      currentWaitingStep: null,
      waitingLabel: 'Hoàn thành',
      completionDays: 2,
    };

    const itemCol4: StProductWithStatus = {
      product: makeProduct('k4', 'K-004'),
      status: buildFullCompletedStatus({
        id: 'st-k4',
        product_id: 'k4',
        has_process_erp: true,
        process_erp_date: '2026-12-04',
        has_st: true,
        st_date: '2026-12-05',
      }),
      isCompleted: true,
      currentWaitingStep: null,
      waitingLabel: 'Hoàn thành',
      completionDays: 2,
    };

    const itemDoneVerified: StProductWithStatus = {
      product: makeProduct('k5', 'K-005'),
      status: buildFullCompletedStatus({
        id: 'st-k5',
        product_id: 'k5',
        has_process_erp: true,
        process_erp_date: '2026-12-04',
        has_st: true,
        st_date: '2026-12-05',
        has_kanban_verifying: true,
      }),
      isCompleted: true,
      currentWaitingStep: null,
      waitingLabel: 'Hoàn thành',
      completionDays: 2,
    };

    const verifications: StVerification[] = [
      // Even if k2 has a stale verification row, !isCompleted stays in Column 2
      normalizeStVerificationRow({
        id: 'v-k2',
        product_id: 'k2',
        st_status: 'Đã kiểm tra',
        lot1_result: 'Đạt',
      }),
      normalizeStVerificationRow({
        id: 'v-k3',
        product_id: 'k3',
        st_status: 'Chưa kiểm tra',
        lot1_result: null,
      }),
      normalizeStVerificationRow({
        id: 'v-k4',
        product_id: 'k4',
        st_status: 'Đang kiểm tra',
        lot1_result: 'Chưa đạt',
        lot2_result: null,
      }),
      normalizeStVerificationRow({
        id: 'v-k5',
        product_id: 'k5',
        st_status: 'Đã kiểm tra',
        lot1_result: 'Chưa đạt',
        lot2_result: 'Đạt',
      }),
    ];

    assert.equal(classifyNewProductKanbanColumn(itemCol1, null), 'new_product');
    assert.equal(
      classifyNewProductKanbanColumn(itemCol2, verifications[0]),
      'process_created'
    );
    assert.equal(
      classifyNewProductKanbanColumn(itemCol3, verifications[1]),
      'st_completed'
    );
    assert.equal(
      classifyNewProductKanbanColumn(itemCol4, verifications[2]),
      'st_verifying'
    );
    // Đã kiểm tra is automatically hidden from Kanban (returns null)
    assert.equal(
      classifyNewProductKanbanColumn(itemDoneVerified, verifications[3]),
      null
    );
    // Explicit kv=true puts Chưa kiểm tra into st_verifying; kv=false returns to st_completed
    assert.equal(
      classifyNewProductKanbanColumn(
        {
          ...itemCol3,
          status: { ...itemCol3.status!, has_kanban_verifying: true },
        },
        verifications[1]
      ),
      'st_verifying'
    );
    assert.equal(
      classifyNewProductKanbanColumn(
        {
          ...itemCol4,
          status: { ...itemCol4.status!, has_kanban_verifying: false },
        },
        verifications[2]
      ),
      'st_completed'
    );

    const grouped = groupNewProductsByKanbanColumn(
      [itemCol1, itemCol2, itemCol3, itemCol4, itemDoneVerified],
      verifications
    );
    assert.deepEqual(
      grouped.new_product.map((c) => c.item.product.product_code),
      ['K-001']
    );
    assert.deepEqual(
      grouped.process_created.map((c) => c.item.product.product_code),
      ['K-002']
    );
    assert.deepEqual(
      grouped.st_completed.map((c) => c.item.product.product_code),
      ['K-003']
    );
    assert.deepEqual(
      grouped.st_verifying.map((c) => c.item.product.product_code),
      ['K-004']
    );

    assert.equal(formatShortDayMonthVN('2026-12-03T08:00:00Z'), '03/12');
    assert.equal(formatShortDayMonthVN(null), '—');
    assert.equal(
      formatKanbanColumn4Summary(verifications[3]),
      'Cố định ST ở LOT 2'
    );
    assert.equal(
      formatKanbanColumn4Summary(verifications[2]),
      'LOT 1: Chưa đạt'
    );

    // Column 1 (Mã hàng mới) without process_erp_date/st_date uses created_at so it remains visible under Year/Month filter
    const decFiltered = filterNewProductsList(
      [itemCol1, itemCol2, itemCol3, itemCol4],
      { yearFilter: '2026', monthFilter: '12' }
    );
    assert.deepEqual(
      decFiltered.map((x) => x.product.product_code),
      ['K-001', 'K-002', 'K-003', 'K-004']
    );
  });

  it('handles customer quote statuses, [ST_QUOTE_META] fallback, quote_code sequence, wait days, batch grouping, options, and 14-column Excel export cleanly', () => {
    // 1. Status normalization & completion helper
    assert.equal(normalizeStCustomerQuoteStatus(null), 'Chờ báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Đang chờ'), 'Chờ báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Đã báo giá'), 'Đã báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Hoàn tất'), 'Đã báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Chốt đơn'), 'Đã báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Khách chốt đơn'), 'Đã báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Hủy'), 'Chờ báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Từ chối / Hủy'), 'Chờ báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Từ chối / Hủy', '2026-12-05'), 'Đã báo giá');
    assert.equal(normalizeStCustomerQuoteStatus('Chờ báo giá', '2026-12-05'), 'Đã báo giá');

    // 2. [ST_QUOTE_META] encoding & row normalization (both fallback and native precedence + unsafe URL blocking)
    const encoded = encodeQuoteMetaIntoNotes('Khách cần gấp trong tuần', {
      quote_code: 'BG-0512-01',
      source_department: 'Kinh doanh',
      assignee_name: 'Nguyễn Văn ST',
      attachment_url: 'https://pub-test.r2.dev/st-customer-quotes/coil-drawing.pdf',
      product_query: 'Motor Coil 48V (mẫu mới)',
      spec_info: 'Dây đồng 0.4mm, lõi ferrite EE25',
      received_at: '2026-12-01',
      due_date: '2026-12-04',
    });
    assert.ok(encoded && encoded.includes('[ST_QUOTE_META:'));

    const fallbackRow = normalizeStCustomerQuoteRow({
      id: 'q-fb-1',
      customer_short_name: 'SAMSUNG',
      status: 'Chờ báo giá',
      quoted_at: null,
      notes: encoded,
      created_at: '2026-12-01T03:00:00Z',
    });
    assert.equal(fallbackRow.quote_code, 'BG-0512-01');
    assert.equal(fallbackRow.source_department, 'Kinh doanh');
    assert.equal(fallbackRow.assignee_name, 'Nguyễn Văn ST');
    assert.equal(
      fallbackRow.attachment_url,
      'https://pub-test.r2.dev/st-customer-quotes/coil-drawing.pdf'
    );
    assert.equal(fallbackRow.product_query, 'Motor Coil 48V (mẫu mới)');
    assert.equal(fallbackRow.spec_info, 'Dây đồng 0.4mm, lõi ferrite EE25');
    assert.equal(fallbackRow.received_at, '2026-12-01');
    assert.equal(fallbackRow.due_date, '2026-12-04');
    assert.equal(fallbackRow.notes, 'Khách cần gấp trong tuần');
    assert.equal(isQuoteCompleted(fallbackRow), false);

    // Unsafe javascript: / data: attachment URLs must be stripped to null
    const unsafeEncoded = encodeQuoteMetaIntoNotes('Note', {
      quote_code: 'BG-0512-99',
      attachment_url: 'javascript:alert(1)',
    });
    const unsafeRow = normalizeStCustomerQuoteRow({
      id: 'q-unsafe',
      attachment_url: 'data:text/html,<script>alert(1)</script>',
      notes: unsafeEncoded,
    });
    assert.equal(unsafeRow.attachment_url, null);

    const nativeRow = normalizeStCustomerQuoteRow({
      id: 'q-nat-1',
      quote_code: 'BG-0512-02',
      source_department: 'Ban Giám Đốc / Sếp trực tiếp',
      assignee_name: 'Trần Thị Kỹ Thuật',
      attachment_url: 'https://drive.google.com/file/d/abc123/view',
      customer_short_name: 'LG',
      product_query: 'Sensor Housing V2',
      spec_info: 'ABS chống cháy',
      received_at: '2026-12-02',
      due_date: '2026-12-05',
      status: 'Khách chốt đơn',
      quoted_at: '2026-12-04',
      notes: encoded, // Native columns must take precedence over meta
      created_at: '2026-12-02T03:00:00Z',
    });
    assert.equal(nativeRow.quote_code, 'BG-0512-02');
    assert.equal(nativeRow.source_department, 'Ban Giám Đốc / Sếp trực tiếp');
    assert.equal(nativeRow.assignee_name, 'Trần Thị Kỹ Thuật');
    assert.equal(
      nativeRow.attachment_url,
      'https://drive.google.com/file/d/abc123/view'
    );
    assert.equal(nativeRow.product_query, 'Sensor Housing V2');
    assert.equal(nativeRow.spec_info, 'ABS chống cháy');
    assert.equal(nativeRow.received_at, '2026-12-02');
    assert.equal(nativeRow.due_date, '2026-12-05');
    assert.equal(nativeRow.status, 'Đã báo giá');
    assert.equal(isQuoteCompleted(nativeRow), true);

    // 3. Source department & assignee options + batch grouping
    const deptOptions = buildQuoteSourceDepartmentOptions(
      ['Phát triển', 'Kinh doanh', 'Sản xuất'],
      [fallbackRow, nativeRow]
    );
    assert.equal(deptOptions[0], 'Ban Giám Đốc / Sếp trực tiếp');
    assert.ok(deptOptions.includes('Kinh doanh'));
    assert.ok(deptOptions.includes('Phát triển'));
    assert.ok(deptOptions.includes('Sản xuất'));
    assert.equal(
      deptOptions.filter((d) => d.toLowerCase() === 'kinh doanh').length,
      1
    );

    assert.equal(isStGroupMember('ST'), true);
    assert.equal(isStGroupMember('st'), true);
    assert.equal(isStGroupMember('Nhóm ST'), true);
    assert.equal(isStGroupMember('Kỹ thuật ST'), true);
    assert.equal(isStGroupMember('Kinh doanh'), false);
    assert.equal(isStGroupMember('JIG/AUTO 2'), false);
    assert.equal(isStGroupMember('Testing'), false);

    const mockEmployees = [
      {
        id: 'e1',
        fullName: 'Lê Văn A',
        employeeCode: 'NV01',
        department: 'Kinh doanh',
        status: 'Đang làm việc',
      },
      {
        id: 'e2',
        fullName: 'Phạm Văn ST',
        employeeCode: 'NV02',
        department: 'Kỹ thuật ST',
        status: 'Đang làm việc',
      },
      {
        id: 'e4',
        fullName: 'Trần Thị Nhóm ST',
        employeeCode: 'NV04',
        department: 'Kỹ thuật',
        group: 'st',
        status: 'Đang làm việc',
      },
      {
        id: 'e5',
        fullName: 'Hoàng JIG Auto',
        employeeCode: 'NV05',
        department: 'JIG/AUTO',
        status: 'Đang làm việc',
      },
      {
        id: 'e3',
        fullName: 'Cựu Nhân Viên ST',
        employeeCode: 'NV03',
        department: 'ST',
        status: 'Đã nghỉ việc',
      },
    ];

    const assigneeOptionsNonStUser = buildQuoteAssigneeOptions(mockEmployees, {
      fullName: 'Quản trị Viên',
      department: 'Ban Giám Đốc',
    });
    assert.deepEqual(
      assigneeOptionsNonStUser.map((o) => o.value),
      ['Phạm Văn ST', 'Trần Thị Nhóm ST']
    );
    assert.equal(
      resolveDefaultStQuoteAssignee(mockEmployees, {
        fullName: 'Quản trị Viên',
        department: 'Ban Giám Đốc',
      }),
      ''
    );
    assert.equal(
      resolveDefaultStQuoteAssignee(mockEmployees, {
        fullName: 'Phạm Văn ST',
        employeeCode: 'NV02',
        department: 'Kỹ thuật ST',
      }),
      'Phạm Văn ST'
    );
    assert.equal(
      resolveDefaultStQuoteAssignee(mockEmployees, {
        fullName: 'Nguyễn ST Mới',
        department: 'ST',
      }),
      'Nguyễn ST Mới'
    );
    const assigneeOptionsWithStUser = buildQuoteAssigneeOptions(mockEmployees, {
      fullName: 'Nguyễn ST Mới',
      department: 'ST',
    });
    assert.ok(
      assigneeOptionsWithStUser.some((o) => o.value === 'Nguyễn ST Mới')
    );

    const secondInBatch = {
      ...fallbackRow,
      id: 'q-fb-2',
      product_query: 'Motor Coil 24V',
    };
    const batchItems = getQuotesInBatch(
      [fallbackRow, nativeRow, secondInBatch],
      fallbackRow
    );
    assert.deepEqual(
      batchItems.map((b) => b.id),
      ['q-fb-1', 'q-fb-2']
    );
    assert.deepEqual(
      getQuotesInBatch([fallbackRow, nativeRow], {
        ...fallbackRow,
        quote_code: null,
      }).map((b) => b.id),
      ['q-fb-1']
    );

    // 4. Quote code generator BG-YYYYMMDD-XX
    const ymdQuote1: StCustomerQuote = {
      ...fallbackRow,
      id: 'q-ymd-1',
      quote_code: 'BG-20261205-01',
    };
    const ymdQuote2: StCustomerQuote = {
      ...nativeRow,
      id: 'q-ymd-2',
      quote_code: 'BG-20261205-02',
    };
    assert.equal(
      generateNextQuoteCode([fallbackRow, nativeRow], '2026-12-05'),
      'BG-20261205-01'
    );
    assert.equal(
      generateNextQuoteCode([ymdQuote1, ymdQuote2], '2026-12-05'),
      'BG-20261205-03'
    );
    assert.equal(
      generateNextQuoteCode([ymdQuote1, ymdQuote2], '2026-12-06'),
      'BG-20261206-01'
    );

    // 5. Wait days calculation & >=3 days overdue warning
    const overdueWait = computeQuoteWaitDays(fallbackRow, '2026-12-04');
    assert.deepEqual(overdueWait, {
      days: 3,
      isQuoted: false,
      isOverdueWarning: true,
    });
    const okWait = computeQuoteWaitDays(fallbackRow, '2026-12-03');
    assert.deepEqual(okWait, {
      days: 2,
      isQuoted: false,
      isOverdueWarning: false,
    });
    const quotedWait = computeQuoteWaitDays(nativeRow, '2026-12-10');
    assert.deepEqual(quotedWait, {
      days: 2,
      isQuoted: true,
      isOverdueWarning: false,
    });

    // 6. Excel export workbook (14 columns) for Báo giá khách hàng
    const wb = buildCustomerQuotesWorkbook([fallbackRow, nativeRow], 'Dữ liệu kiểm thử');
    assert.deepEqual(
      wb.worksheets.map((ws) => ws.name),
      ['Báo giá khách hàng']
    );
    const sheet = wb.getWorksheet('Báo giá khách hàng');
    assert.ok(sheet);
    assert.equal(sheet.columnCount, 14);
    const headers = sheet.getRow(3).values as unknown[];
    assert.equal(headers[1], 'STT');
    assert.equal(headers[2], 'Mã đợt / Email');
    assert.equal(headers[3], 'Nguồn / Bộ phận');
    assert.equal(headers[4], 'Khách hàng');
    assert.equal(headers[5], 'Mã hàng / Tên hàng khách hỏi');
    assert.equal(headers[6], 'Quy cách / Thông tin tạm');
    assert.equal(headers[7], 'Người phụ trách');
    assert.equal(headers[8], 'Ngày nhận');
    assert.equal(headers[9], 'Hạn báo giá');
    assert.equal(headers[10], 'Ngày gửi báo giá');
    assert.equal(headers[11], 'Số ngày chờ');
    assert.equal(headers[12], 'Trạng thái');
    assert.equal(headers[13], 'Tài liệu / PDF');
    assert.equal(headers[14], 'Ghi chú');

    assert.equal(sheet.getCell(4, 2).value, 'BG-0512-01');
    assert.equal(sheet.getCell(4, 3).value, 'Kinh doanh');
    assert.equal(sheet.getCell(4, 4).value, 'SAMSUNG');
    assert.equal(sheet.getCell(4, 5).value, 'Motor Coil 48V (mẫu mới)');
    assert.equal(sheet.getCell(4, 7).value, 'Nguyễn Văn ST');
    assert.equal(sheet.getCell(4, 12).value, 'Chờ báo giá');
    assert.equal(
      sheet.getCell(4, 13).value,
      'https://pub-test.r2.dev/st-customer-quotes/coil-drawing.pdf'
    );
    assert.equal(sheet.getCell(5, 2).value, 'BG-0512-02');
    assert.equal(sheet.getCell(5, 3).value, 'Ban Giám Đốc / Sếp trực tiếp');
    assert.equal(sheet.getCell(5, 7).value, 'Trần Thị Kỹ Thuật');
    assert.equal(sheet.getCell(5, 11).value, '2 ngày');
    assert.equal(sheet.getCell(5, 12).value, 'Đã báo giá');
    assert.equal(sheet.getCell(6, 5).value, 'Đã báo giá: 1 | Chờ báo giá: 1');
  });

  it('extracts available years and filters customer quotes by Year, Month, and Sat-Fri Week on received_at', () => {
    const qNov2025: StCustomerQuote = {
      id: 'q-2025-11',
      quote_code: 'BG-1511-01',
      customer_short_name: 'SAMSUNG',
      source_department: 'Kinh doanh',
      product_query: 'Coil 2025',
      received_at: '2025-11-15',
      status: 'Đã báo giá',
      quoted_at: '2025-11-17',
      notes: null,
      created_at: '2025-11-15T00:00:00Z',
      updated_at: '2025-11-17T00:00:00Z',
    };
    const qDecWk1Boundary: StCustomerQuote = {
      id: 'q-2026-11-29',
      quote_code: 'BG-2911-01',
      customer_short_name: 'LG',
      source_department: 'Kinh doanh',
      product_query: 'Coil Boundary',
      received_at: '2026-11-29', // Sat 28/11 -> Fri 04/12 (Tuần 1 tháng 12/2026)
      status: 'Chờ báo giá',
      quoted_at: null,
      notes: null,
      created_at: '2026-11-29T00:00:00Z',
      updated_at: '2026-11-29T00:00:00Z',
    };
    const qDecWk2: StCustomerQuote = {
      id: 'q-2026-12-06',
      quote_code: 'BG-0612-01',
      customer_short_name: 'CANON',
      source_department: 'Ban Giám Đốc / Sếp trực tiếp',
      product_query: 'Coil Dec Wk2',
      received_at: '2026-12-06', // Sat 05/12 -> Fri 11/12 (Tuần 2 tháng 12/2026)
      status: 'Đã báo giá',
      quoted_at: '2026-12-07',
      notes: null,
      created_at: '2026-12-06T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    };

    const allQuotes = [qNov2025, qDecWk1Boundary, qDecWk2];
    const years = extractAvailableYearsFromCustomerQuotes(allQuotes, 2026);
    assert.deepEqual(years, [2026, 2025]);

    // All years & all months (0, 0)
    assert.equal(
      filterCustomerQuotesBase(allQuotes, { yearFilter: 0, monthFilter: 0 }).length,
      3
    );

    // Filter by year=2026, month=12 (all weeks)
    assert.deepEqual(
      filterCustomerQuotesBase(allQuotes, { yearFilter: 2026, monthFilter: 12 }).map(
        (q) => q.id
      ),
      ['q-2026-12-06']
    );

    // Filter by Sat-Fri week options of Dec 2026
    const decWeeks = getStNewProductWeekOptions('2026', '12');
    assert.ok(decWeeks.length >= 4);
    const wk1 = decWeeks[0]; // 28/11 -> 04/12
    const wk2 = decWeeks[1]; // 05/12 -> 11/12
    assert.deepEqual(
      filterCustomerQuotesBase(allQuotes, {
        yearFilter: 2026,
        monthFilter: 12,
        weekRange: { startDate: wk1.startDate, endDate: wk1.endDate },
      }).map((q) => q.id),
      ['q-2026-11-29']
    );
    assert.deepEqual(
      filterCustomerQuotesBase(allQuotes, {
        yearFilter: 2026,
        monthFilter: 12,
        weekRange: { startDate: wk2.startDate, endDate: wk2.endDate },
      }).map((q) => q.id),
      ['q-2026-12-06']
    );
  });

  it('computes combined TRẠNG THÁI + DEADLINE badge accurately across all 7 deadline states', () => {
    const today = '2026-12-05';

    // 1. Chờ báo giá - không có deadline
    const pendingNoDue = computeCustomerQuoteStatusBadge(
      { status: 'Chờ báo giá', due_date: null, quoted_at: null },
      today
    );
    assert.equal(pendingNoDue.label, 'Chờ báo giá');
    assert.equal(pendingNoDue.bgClass, 'bg-amber-50');

    // 2. Chờ báo giá - còn hạn (Hôm nay < due_date)
    const pendingRemaining = computeCustomerQuoteStatusBadge(
      { status: 'Chờ báo giá', due_date: '2026-12-08', quoted_at: null },
      today
    );
    assert.equal(pendingRemaining.label, 'Chờ báo giá • Còn 3 ngày');
    assert.equal(pendingRemaining.bgClass, 'bg-amber-50');

    // 3. Chờ báo giá - tới hạn hôm nay (Hôm nay === due_date)
    const pendingToday = computeCustomerQuoteStatusBadge(
      { status: 'Chờ báo giá', due_date: '2026-12-05', quoted_at: null },
      today
    );
    assert.equal(pendingToday.label, 'Chờ báo giá • Hôm nay');
    assert.equal(pendingToday.bgClass, 'bg-orange-100');
    assert.equal(pendingToday.textClass, 'text-orange-800');

    // 4. Chờ báo giá - quá hạn (Hôm nay > due_date)
    const pendingOverdue = computeCustomerQuoteStatusBadge(
      { status: 'Chờ báo giá', due_date: '2026-12-03', quoted_at: null },
      today
    );
    assert.equal(pendingOverdue.label, 'Chờ báo giá • Quá hạn 2 ngày');
    assert.equal(pendingOverdue.bgClass, 'bg-rose-50');
    assert.equal(pendingOverdue.textClass, 'text-rose-700');

    // 5. Đã báo giá - không có deadline
    const quotedNoDue = computeCustomerQuoteStatusBadge(
      { status: 'Đã báo giá', due_date: null, quoted_at: '2026-12-05' },
      today
    );
    assert.equal(quotedNoDue.label, 'Đã báo giá');
    assert.equal(quotedNoDue.bgClass, 'bg-blue-50');
    assert.equal(quotedNoDue.textClass, 'text-[#14539E]');

    // 6. Đã báo giá - đúng hạn (quoted_at <= due_date)
    const quotedOnTime = computeCustomerQuoteStatusBadge(
      { status: 'Đã báo giá', due_date: '2026-12-05', quoted_at: '2026-12-05' },
      today
    );
    assert.equal(quotedOnTime.label, 'Đã báo giá • Đúng hạn');
    assert.equal(quotedOnTime.bgClass, 'bg-emerald-50');
    assert.equal(quotedOnTime.textClass, 'text-emerald-700');

    // 7. Đã báo giá - quá hạn (quoted_at > due_date)
    const quotedLate = computeCustomerQuoteStatusBadge(
      { status: 'Khách chốt đơn', due_date: '2026-12-04', quoted_at: '2026-12-05' },
      today
    );
    assert.equal(quotedLate.label, 'Đã báo giá • Quá hạn');
    assert.equal(quotedLate.bgClass, 'bg-blue-50');
    assert.ok(quotedLate.borderClass.includes('border-amber-400'));
  });

  it('sanitizes garbage pre-1900 dates and enforces processed_at display rules for change requests', () => {
    assert.equal(toIsoDateOnly('0001-01-01'), '');
    assert.equal(toIsoDateOnly('01/01/0001'), '');
    assert.equal(toIsoDateOnly('0001-01-01T00:00:00Z'), '');
    assert.equal(toIsoDateOnly('2026-12-05'), '2026-12-05');
    assert.equal(toIsoDateOnly('05/12/2026'), '2026-12-05');

    assert.equal(formatStDateVN('0001-01-01'), '—');
    assert.equal(formatStDateVN('01/01/0001'), '—');

    // Status 'Đang kiểm tra' must always render '—' even if processed_at has a date
    assert.equal(
      formatChangeRequestProcessedDateVN('Đang kiểm tra', '2026-12-05'),
      '—'
    );
    assert.equal(
      formatChangeRequestProcessedDateVN('Đã thay đổi', '0001-01-01'),
      '—'
    );
    assert.equal(
      formatChangeRequestProcessedDateVN('Đã thay đổi', '2026-12-05'),
      '05/12/2026'
    );
    assert.equal(
      formatChangeRequestProcessedDateVN('Không thay đổi', '2026-12-04'),
      '04/12/2026'
    );

    const checkingWithStaleDate = normalizeStChangeRequestRow({
      id: 'cr-stale-1',
      department: 'Sản xuất',
      content: 'Kiểm tra ST',
      received_at: '2026-12-05',
      status: 'Đang kiểm tra',
      processed_at: '2026-12-05',
    });
    assert.equal(checkingWithStaleDate.processed_at, null);

    const changedWithGarbageDate = normalizeStChangeRequestRow({
      id: 'cr-garbage-1',
      department: 'Sản xuất',
      content: 'Cập nhật ST',
      received_at: '2026-12-05',
      status: 'Đã thay đổi',
      processed_at: '0001-01-01',
    });
    assert.equal(changedWithGarbageDate.processed_at, null);
  });

  it('extracts given name via formatShortAssigneeName and compacts quote status badge labels', () => {
    assert.equal(formatShortAssigneeName('Trịnh Văn Tráng'), 'Tráng');
    assert.equal(formatShortAssigneeName('Nguyễn Thị Lan'), 'Lan');
    assert.equal(formatShortAssigneeName('  Trần   An  '), 'An');
    assert.equal(formatShortAssigneeName('Minh'), 'Minh');
    assert.equal(formatShortAssigneeName('   '), '');
    assert.equal(formatShortAssigneeName(null), '');
    assert.equal(formatShortAssigneeName(undefined), '');

    assert.equal(formatCompactQuoteStatusLabel('Chờ báo giá'), 'Chờ BG');
    assert.equal(
      formatCompactQuoteStatusLabel('Chờ báo giá • Hôm nay'),
      'Chờ BG · Hôm nay'
    );
    assert.equal(
      formatCompactQuoteStatusLabel('Chờ báo giá • Còn 3 ngày'),
      'Chờ BG · Còn 3 ngày'
    );
    assert.equal(
      formatCompactQuoteStatusLabel('Chờ báo giá • Quá hạn 2 ngày'),
      'Chờ BG · Quá hạn 2 ngày'
    );
    assert.equal(formatCompactQuoteStatusLabel('Đã báo giá'), 'Đã BG');
    assert.equal(
      formatCompactQuoteStatusLabel('Đã báo giá • Đúng hạn'),
      'Đã BG · Đúng hạn'
    );
    assert.equal(
      formatCompactQuoteStatusLabel('Đã báo giá • Quá hạn'),
      'Đã BG · Quá hạn'
    );
  });

  it('resolves weekly ST report period range (Mon-Sun) and includes 5th Điều chỉnh đơn giá sheet when provided', () => {
    const weekRange = resolveReportPeriodRange('week', {
      singleDay: '2026-08-26',
      year: 2026,
      month: 8,
    });
    assert.equal(weekRange.currentStart, '2026-08-24');
    assert.equal(weekRange.currentEnd, '2026-08-30');
    assert.equal(weekRange.prevStart, '2026-08-17');
    assert.equal(weekRange.prevEnd, '2026-08-23');
    assert.ok(weekRange.currentLabel.includes('24/08/2026'));

    const wbWithAdj = buildStReportWorkbook({
      periodRange: weekRange,
      comparisonRows: [],
      productsWithStatus: [],
      changeRequests: [],
      customerQuotes: [],
      priceAdjustments: [
        {
          id: 'adj-w1',
          report_month: 8,
          report_year: 2026,
          line: 'S',
          customer: 'VINFAST',
          product_name: 'Stator',
          product_code: '1421190-A01',
          spec: 'Spec',
          version: 'A2',
          version_num: 2,
          change_category: 'Cải tiến ST',
          change_content: 'Tối ưu quấn',
          applied_date: '2026-08-25',
          old_price: 20,
          new_price: 18,
          change_rate: -11.1,
          registered_by: null,
          confirmed_date: null,
          confirmed_by: null,
          created_at: '2026-08-25T00:00:00Z',
          updated_at: '2026-08-25T00:00:00Z',
        },
      ],
      adjustmentCategories: ['Cải tiến ST', 'Thay đổi định kỳ'],
    });

    assert.deepEqual(
      wbWithAdj.worksheets.map((ws) => ws.name),
      [
        'Tổng hợp',
        'Đơn giá mới',
        'Phiếu yêu cầu',
        'Báo giá khách hàng',
        'Điều chỉnh đơn giá',
      ]
    );
    const adjSheet = wbWithAdj.getWorksheet('Điều chỉnh đơn giá');
    assert.ok(adjSheet);
    assert.equal(adjSheet.columnCount, 14);
    assert.equal(adjSheet.getRow(4).getCell(6).value, '1421190-A01');
  });
});



