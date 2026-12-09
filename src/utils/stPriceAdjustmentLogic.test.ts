import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  analyzePriceAdjustmentImportMatrices,
  analyzePriceAdjustmentImportWorkbooks,
  applySmartMergeToDbPayload,
  buildSmartMergedAdjustmentUpsertInputs,
  computeNewPriceFromFile2Group,
  extractDetailedImportErrorMessage,
  File2DetailRow,
  getCurrentLocalWeekRange,
  parseAdjustmentExcelDate,
  parseAdjustmentExcelNumber,
  parseFile1VersionsMatrix,
  parseFile2DetailsMatrix,
  sanitizePriceAdjustmentDbRow,
} from './stPriceAdjustmentLogic';
import { StPriceAdjustment } from './stPriceAdjustmentsLogic';
import { StNewProductStatus, StProduct } from './stWorkLogic';

const CATALOG_PRODUCTS: StProduct[] = [
  {
    id: 'cat-1',
    line_name: 'S',
    customer_short_name: 'VINFAST',
    product_name: 'Cuộn dây Stator VF8',
    product_code: '1421190-A01',
    specification: 'Ø42 x 18.5mm',
    image_url: null,
    created_at: '2026-01-05T08:00:00Z',
    updated_at: '2026-01-05T08:00:00Z',
  },
  {
    id: 'cat-2',
    line_name: 'U1',
    customer_short_name: 'SAMSUNG',
    product_name: 'Biến áp xung AA-0148',
    product_code: 'AA-0148',
    specification: 'EE25 · 12V',
    image_url: null,
    created_at: '2026-01-10T08:00:00Z',
    updated_at: '2026-01-10T08:00:00Z',
  },
  {
    id: 'cat-3',
    line_name: 'C1',
    customer_short_name: 'PANASONIC',
    product_name: 'Cuộn cảm lọc PFC',
    product_code: 'PN-320',
    specification: 'Toroid Ø28',
    image_url: null,
    created_at: '2026-02-01T08:00:00Z',
    updated_at: '2026-02-01T08:00:00Z',
  },
];

const CATALOG_STATUSES: StNewProductStatus[] = [
  {
    id: 'st-cat-1',
    product_id: 'cat-1',
    has_process_erp: true,
    process_erp_date: '2026-01-08',
    has_st: true,
    st_date: '2026-01-12',
    unit_price: 24.5,
    currency: 'VND',
    notes: null,
    updated_at: '2026-01-12T00:00:00Z',
  },
];

function buildXlsxArrayBuffer(rows: unknown[][], sheetName = 'Sheet1'): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayLike<number> | ArrayBuffer;
  const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw);
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);
  return out;
}

test('parseAdjustmentExcelDate handles DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, Date, and Excel serials', () => {
  assert.equal(parseAdjustmentExcelDate('24-08-2026'), '2026-08-24');
  assert.equal(parseAdjustmentExcelDate('24/08/2026'), '2026-08-24');
  assert.equal(parseAdjustmentExcelDate('2026-08-24'), '2026-08-24');
  assert.equal(parseAdjustmentExcelDate('24-08-2026 14:30:00'), '2026-08-24');
  assert.equal(parseAdjustmentExcelDate(new Date(2026, 7, 24)), '2026-08-24');
  // 46258 in Excel 1900 date system is 2026-08-24
  assert.equal(parseAdjustmentExcelDate(46258), '2026-08-24');
  assert.equal(parseAdjustmentExcelDate('46258'), '2026-08-24');
  assert.equal(parseAdjustmentExcelDate('31-02-2026'), null);
  assert.equal(parseAdjustmentExcelDate('invalid'), null);
  assert.equal(parseAdjustmentExcelDate(''), null);
});

test('parseAdjustmentExcelNumber handles numeric, comma thousands, and Vietnamese decimal formats', () => {
  assert.equal(parseAdjustmentExcelNumber(12.345), 12.345);
  assert.equal(parseAdjustmentExcelNumber('1,250.75'), 1250.75);
  assert.equal(parseAdjustmentExcelNumber('1.250,75'), 1250.75);
  assert.equal(parseAdjustmentExcelNumber('15,25'), 15.25);
  assert.equal(parseAdjustmentExcelNumber('  $ 42.5 '), 42.5);
  assert.equal(parseAdjustmentExcelNumber(''), 0);
});

test('getCurrentLocalWeekRange returns Monday through Sunday span (7 days)', () => {
  const { fromDate, toDate } = getCurrentLocalWeekRange(new Date(2026, 7, 26)); // Wed 2026-08-26
  assert.equal(fromDate, '2026-08-24');
  assert.equal(toDate, '2026-08-30');
});

test('parseFile1VersionsMatrix skips A1, filters date range, and supports per_version vs per_product dedupe', () => {
  const matrix: unknown[][] = [
    [
      'Khách hàng',
      'Tên hàng',
      'Mã Hàng',
      'Quy cách',
      'Phiên bản',
      'Ngày lập',
      'Ngày bắt đầu áp dụng',
      'Người đăng ký',
      'Ngày xác nhận',
      'Người xác nhận',
    ],
    ['VF', 'Sp1', '1421190-A01', 'Spec1', 'A1', '01-01-2026', '24-08-2026', 'u1', '', ''],
    ['SS', 'Sp2', 'AA-0148', 'Spec2', 'A12', '20-08-2026', '24-08-2026', 'u1', '25-08-2026', 'lead1'],
    ['SS', 'Sp2', 'AA-0148', 'Spec2', 'A13', '25-08-2026', '27-08-2026', 'u2', '28-08-2026', 'lead1'],
    ['PN', 'Sp3', 'PN-320', 'Spec3', 'A2', '01-08-2026', '15-08-2026', 'u1', '', ''], // out of range
  ];

  const perVersion = parseFile1VersionsMatrix(matrix, {
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    dedupeMode: 'per_version',
  });
  assert.equal(perVersion.missingRequiredColumns.length, 0);
  assert.equal(perVersion.skippedA1Count, 1);
  assert.equal(perVersion.outOfRangeCount, 1);
  assert.equal(perVersion.rows.length, 2);
  assert.deepEqual(
    perVersion.rows.map((r) => r.version),
    ['A12', 'A13']
  );

  const perProduct = parseFile1VersionsMatrix(matrix, {
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    dedupeMode: 'per_product',
  });
  assert.equal(perProduct.rows.length, 1);
  assert.equal(perProduct.rows[0].version, 'A13');
  assert.equal(perProduct.dedupedRemovedCount, 1);
});

test('parseFile2DetailsMatrix detects Row 2 headers and computeNewPriceFromFile2Group applies ST Auto YES > ST Manual YES', () => {
  const file2Matrix: unknown[][] = [
    ['Trạng thái đơn giá tiêu chuẩn chi tiết'],
    [
      'Khách hàng',
      'Tên hàng',
      'Mã Hàng',
      'Quy cách',
      'Phiên bản',
      'Ngày bắt đầu áp dụng',
      'Loại công đoạn',
      'Công đoạn',
      'Điều kiện làm việc',
      'Số người',
      'Thời gian TC',
      'Giá',
      'ST Chi tiết',
      'ST Auto',
      'ST Manual',
      'Số sản phẩm',
    ],
    // Stage 1: only 1 row -> take Giá directly (5.125)
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A12', '24-08-2026', 'Q', 'Quấn dây', 'Bình thường', 1, 10, 5.125, '', '', '', 1],
    // Stage 2: case-insensitive "Mài core" vs "Mài Core" with ST Auto YES -> sum ONLY ST Auto YES (4.205 + 0.67 = 4.875)
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A12', '24-08-2026', 'M', 'Mài core', 'Máy 1', 1, 8, 4.205, '', 'YES', 'NO', 1],
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A12', '24-08-2026', 'M', 'Mài Core', 'Máy 2', 1, 9, 0.67, '', 'YES', '', 1],
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A12', '24-08-2026', 'M', 'mài core', 'Thủ công', 1, 15, 99.99, '', 'NO', 'YES', 1],
    // Stage 3: multiple rows with NO ST Auto YES -> sum ONLY ST Manual YES (2.5)
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A12', '24-08-2026', 'K', 'Kiểm tra', 'Bàn 1', 1, 4, 2.5, '', 'NO', 'YES', 1],
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A12', '24-08-2026', 'K', 'kiểm tra', 'Bàn 2', 1, 4, 9.99, '', '', 'NO', 1],
  ];

  const parsed = parseFile2DetailsMatrix(file2Matrix);
  assert.equal(parsed.headerRowIndex, 1);
  assert.equal(parsed.missingRequiredColumns.length, 0);
  assert.equal(parsed.rows.length, 6);

  const calc = computeNewPriceFromFile2Group(parsed.rows);
  // 5.125 + (4.205 + 0.67) + 2.5 = 12.5
  assert.equal(calc.hasDetails, true);
  assert.equal(calc.stageGroupCount, 3);
  assert.equal(calc.newPrice, 12.5);

  const singleGroup: File2DetailRow[] = [
    {
      rowNumber: 3,
      customerFromFile: '',
      productNameFromFile: '',
      productCode: 'X',
      specFromFile: '',
      version: 'A2',
      versionNum: 2,
      appliedDate: null,
      stageKey: 'cắt',
      stageRaw: 'Cắt',
      workingCondition: '',
      price: 3.336,
      stAuto: 'NO',
      stManual: 'NO',
    },
  ];
  assert.equal(computeNewPriceFromFile2Group(singleGroup).newPrice, 3.34);
});

test('analyzePriceAdjustmentImportWorkbooks chains consecutive A12->A13 prices, syncs catalog with suffixes, and flags missing old_price / notInCatalog', () => {
  const file1Rows: unknown[][] = [
    [
      'Khách hàng',
      'Tên hàng',
      'Mã Hàng',
      'Quy cách',
      'Phiên bản',
      'Ngày lập',
      'Ngày bắt đầu áp dụng',
      'Người đăng ký',
      'Ngày xác nhận',
      'Người xác nhận',
    ],
    // Same-batch consecutive versions A12 -> A13 for AA-0148 (existing A11 has new_price = 14.0)
    // Put A13 row BEFORE A12 row to prove ascending version_num sorting still chains A12 -> A13!
    ['WRONG CUST', 'Wrong Name', 'AA-0148', 'Wrong Spec', 'A13', '26-08-2026', '27-08-2026', 'lan', '28-08-2026', 'minh'],
    ['WRONG CUST', 'Wrong Name', 'AA-0148', 'Wrong Spec', 'A12', '23-08-2026', '24-08-2026', 'lan', '24-08-2026', 'minh'],
    // Catalog match via stage suffix -SOL and A2 -> gets A1 baseline unit_price (24.5)
    ['VF OLD', 'VF OLD NAME', '1421190-A01-SOL', 'OLD SPEC', 'A2', '24-08-2026', '25-08-2026', 'hoa', '', ''],
    // Catalog match PN-320 A3 with NO A2/A1 baseline -> missingOldPrice = true
    ['PN', 'PFC', 'PN-320', 'Toroid', 'A3', '24-08-2026', '26-08-2026', 'nam', '', ''],
    // Not in catalog -> notInCatalog = true, takes File 1 metadata
    ['CUSTOM CO', 'Sản phẩm ngoài DM', 'NEW-EXT-99', 'Spec Ext', 'A2', '25-08-2026', '28-08-2026', 'anh', '', ''],
  ];

  const file2Rows: unknown[][] = [
    ['Trạng thái đơn giá tiêu chuẩn chi tiết'],
    [
      'Khách hàng',
      'Tên hàng',
      'Mã Hàng',
      'Quy cách',
      'Phiên bản',
      'Ngày bắt đầu áp dụng',
      'Loại công đoạn',
      'Công đoạn',
      'Điều kiện làm việc',
      'Số người',
      'Thời gian TC',
      'Giá',
      'ST Chi tiết',
      'ST Auto',
      'ST Manual',
      'Số sản phẩm',
    ],
    ['SS', 'Biến áp', 'AA-0148', 'EE25', 'A12', '24-08-2026', 'Q', 'Quấn dây', 'BT', 1, 10, 12.5, '', 'YES', '', 1],
    ['SS', 'Biến áp', 'AA-0148', 'EE25', 'A13', '27-08-2026', 'Q', 'Quấn dây', 'BT', 1, 9, 10.0, '', 'YES', '', 1],
    ['VF', 'Stator', '1421190-A01-SOL', 'S', 'A2', '25-08-2026', 'S', 'Hàn', 'BT', 1, 12, 20.0, '', '', '', 1],
    ['PN', 'PFC', 'PN-320', 'T', 'A3', '26-08-2026', 'K', 'Kiểm tra', 'BT', 1, 6, 8.0, '', '', '', 1],
    ['CUSTOM', 'Ext', 'NEW-EXT-99', 'Spec Ext', 'A2', '28-08-2026', 'C', 'Cắt', 'BT', 1, 5, 15.0, '', '', '', 1],
  ];

  const existingAdjustments: StPriceAdjustment[] = [
    {
      id: 'db-a11',
      report_month: 7,
      report_year: 2026,
      line: 'U1',
      customer: 'SAMSUNG',
      product_name: 'Biến áp xung AA-0148',
      product_code: 'AA-0148',
      spec: 'EE25 · 12V',
      version: 'A11',
      version_num: 11,
      change_category: 'Thay đổi định kỳ',
      change_content: 'Prev',
      applied_date: '2026-07-10',
      old_price: 15.0,
      new_price: 14.0,
      change_rate: -7.1,
      registered_by: 'minh',
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-07-10T00:00:00Z',
      updated_at: '2026-07-10T00:00:00Z',
    },
    // Existing A3 for PN-320 -> triggers 'update' action
    {
      id: 'db-pn-a3',
      report_month: 8,
      report_year: 2026,
      line: 'C1',
      customer: 'PANASONIC',
      product_name: 'Cuộn cảm lọc PFC',
      product_code: 'PN-320',
      spec: 'Toroid Ø28',
      version: 'A3',
      version_num: 3,
      change_category: 'Cải tiến ST',
      change_content: 'Existing content',
      applied_date: '2026-08-20',
      old_price: 9.0,
      new_price: 8.5,
      change_rate: -5.9,
      registered_by: 'nam',
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-08-20T00:00:00Z',
      updated_at: '2026-08-20T00:00:00Z',
    },
  ];

  const file1Buffer = buildXlsxArrayBuffer(file1Rows);
  const file2Buffer = buildXlsxArrayBuffer(file2Rows);

  const result = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer,
    file2Buffer,
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    dedupeMode: 'per_version',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments,
    defaultCategory: 'Thay đổi định kỳ',
  });

  assert.equal(result.summary.totalApplicableCount, 5);
  assert.equal(result.summary.insertCount, 4);
  assert.equal(result.summary.insertA1Count, 0);
  assert.equal(result.summary.insertA2PlusCount, 4);
  assert.equal(result.summary.skippedExistingCount, 1);
  assert.equal(result.summary.updateCount, 0);
  assert.equal(result.summary.missingOldPriceCount, 1); // NEW-EXT-99 A2 only (PN-320 A3 skipped, keeps DB 9.0)
  assert.equal(result.summary.notInCatalogCount, 1); // NEW-EXT-99

  const a12 = result.items.find((i) => i.key === 'AA-0148::A12');
  const a13 = result.items.find((i) => i.key === 'AA-0148::A13');
  assert.ok(a12 && a13);
  // Catalog synced values win over File 1
  assert.equal(a12.line, 'U1');
  assert.equal(a12.customer, 'SAMSUNG');
  assert.equal(a12.productName, 'Biến áp xung AA-0148');
  assert.equal(a12.oldPrice, 14.0);
  assert.equal(a12.newPrice, 12.5);
  assert.equal(a12.changeRate, -10.7);
  // A13 chains directly from A12 in the same batch!
  assert.equal(a13.oldPrice, 12.5);
  assert.equal(a13.newPrice, 10.0);
  assert.equal(a13.changeRate, -20);
  assert.ok(a13.oldPriceSourceLabel.includes('A12'));

  const vf = result.items.find((i) => i.key === '1421190-A01-SOL::A2');
  assert.ok(vf);
  assert.equal(vf.notInCatalog, false);
  assert.equal(vf.line, 'S');
  assert.equal(vf.customer, 'VINFAST');
  assert.equal(vf.oldPrice, 24.5); // Catalog A1 unit_price
  assert.equal(vf.newPrice, 20.0);
  assert.equal(vf.changeRate, -18.4);

  const pn = result.items.find((i) => i.key === 'PN-320::A3');
  assert.ok(pn);
  assert.equal(pn.importAction, 'skip_existing');
  assert.equal(pn.defaultSelected, false);
  assert.equal(pn.existsInDb, true);
  assert.equal(pn.changeCategory, 'Cải tiến ST');
  assert.equal(pn.changeContent, 'Existing content');
  assert.equal(pn.missingOldPrice, false);
  assert.equal(pn.oldPrice, 9.0);
  assert.equal(pn.newPrice, 8.5);

  const ext = result.items.find((i) => i.key === 'NEW-EXT-99::A2');
  assert.ok(ext);
  assert.equal(ext.notInCatalog, true);
  assert.equal(ext.customer, 'CUSTOM CO');
  assert.equal(ext.productName, 'Sản phẩm ngoài DM');
  assert.equal(ext.missingOldPrice, true);
});

test('analyzePriceAdjustmentImportMatrices handles missingFile2Detail gracefully', () => {
  const result = analyzePriceAdjustmentImportMatrices({
    file1Matrix: [
      ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng'],
      ['AA-0148', 'A2', '25-08-2026'],
    ],
    file2Matrix: [
      ['Title'],
      ['Mã Hàng', 'Phiên bản', 'Công đoạn', 'Giá'],
    ],
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    products: CATALOG_PRODUCTS,
    existingAdjustments: [],
  });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].missingFile2Detail, true);
  assert.equal(result.items[0].newPrice, 0);
  assert.equal(result.summary.missingFile2DetailCount, 1);
});

test('analyzePriceAdjustmentImportMatrices throws when neither File 1 nor File 2 is provided', () => {
  assert.throws(
    () =>
      analyzePriceAdjustmentImportMatrices({
        file1Matrix: null,
        file2Matrix: [],
        fromDate: '2026-08-24',
        toDate: '2026-08-30',
        products: CATALOG_PRODUCTS,
        existingAdjustments: [],
      }),
    /Vui lòng tải lên ít nhất 1 file Excel/
  );
});

test('Scenario A (file1_only) marks Chờ File 2 with newPrice=0, changeRate=0, and ignores pending DB rows during old_price chaining', () => {
  const existingAdjustments: StPriceAdjustment[] = [
    {
      id: 'db-a12',
      report_month: 7,
      report_year: 2026,
      line: 'U1',
      customer: 'SAMSUNG',
      product_name: 'Biến áp xung AA-0148',
      product_code: 'AA-0148',
      spec: 'EE25 · 12V',
      version: 'A12',
      version_num: 12,
      change_category: 'Thay đổi định kỳ',
      change_content: 'Done A12',
      applied_date: '2026-07-10',
      old_price: 15.0,
      new_price: 14.0,
      change_rate: -7.1,
      registered_by: 'minh',
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-07-10T00:00:00Z',
      updated_at: '2026-07-10T00:00:00Z',
    },
    {
      // Pending File-1-only A13 (new_price === 0) must be skipped when chaining A14!
      id: 'db-a13-pending',
      report_month: 8,
      report_year: 2026,
      line: 'U1',
      customer: 'SAMSUNG',
      product_name: 'Biến áp xung AA-0148',
      product_code: 'AA-0148',
      spec: 'EE25 · 12V',
      version: 'A13',
      version_num: 13,
      change_category: 'Cải tiến ST',
      change_content: 'Chờ File 2',
      applied_date: '2026-08-15',
      old_price: 14.0,
      new_price: 0,
      change_rate: 0,
      registered_by: 'lan',
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-08-15T00:00:00Z',
      updated_at: '2026-08-15T00:00:00Z',
    },
  ];

  const file1Rows: unknown[][] = [
    [
      'Khách hàng',
      'Tên hàng',
      'Mã Hàng',
      'Quy cách',
      'Phiên bản',
      'Ngày lập',
      'Ngày bắt đầu áp dụng',
      'Người đăng ký',
      'Ngày xác nhận',
      'Người xác nhận',
    ],
    ['SS', 'Sp', 'AA-0148', 'Spec', 'A14', '24-08-2026', '26-08-2026', 'linh', '27-08-2026', 'hung'],
    ['VF', 'Sp1', '1421190-A01', 'Spec1', 'A2', '24-08-2026', '25-08-2026', 'hoa', '', ''],
  ];

  const result = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: buildXlsxArrayBuffer(file1Rows),
    file2Buffer: null,
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments,
  });

  assert.equal(result.importMode, 'file1_only');
  assert.equal(result.summary.importMode, 'file1_only');
  assert.equal(result.summary.waitingForFile2Count, 2);
  assert.equal(result.items.length, 2);

  const a14 = result.items.find((i) => i.key === 'AA-0148::A14');
  assert.ok(a14);
  assert.equal(a14.waitingForFile2, true);
  assert.equal(a14.missingFile2Detail, true);
  assert.equal(a14.newPrice, 0);
  assert.equal(a14.changeRate, 0);
  // Skipped A13 (new_price=0) and chained from A12 (14.0)
  assert.equal(a14.oldPrice, 14.0);
  assert.ok(a14.oldPriceSourceLabel.includes('A12'));
  assert.equal(a14.registeredBy, 'linh');
  assert.equal(a14.confirmedDate, '2026-08-27');
  assert.equal(a14.confirmedBy, 'hung');

  const a2 = result.items.find((i) => i.key === '1421190-A01::A2');
  assert.ok(a2);
  assert.equal(a2.oldPrice, 24.5);
  assert.equal(a2.newPrice, 0);
  assert.equal(a2.changeRate, 0);
  assert.equal(a2.waitingForFile2, true);
});

test('Scenario B (file2_only) includes A1 + A2+, filters out-of-range, computes prices & chains A1 -> A2 -> A3', () => {
  const file2Rows: unknown[][] = [
    ['Trạng thái đơn giá tiêu chuẩn chi tiết'],
    [
      'Khách hàng',
      'Tên hàng',
      'Mã Hàng',
      'Quy cách',
      'Phiên bản',
      'Ngày bắt đầu áp dụng',
      'Loại công đoạn',
      'Công đoạn',
      'Điều kiện làm việc',
      'Số người',
      'Thời gian TC',
      'Giá',
      'ST Chi tiết',
      'ST Auto',
      'ST Manual',
      'Số sản phẩm',
    ],
    // A1 is now included as baseline (old_price = 0, new_price = 24.5, change_rate = 0)
    ['VF', 'VF8', '1421190-A01', 'Spec', 'A1', '25-08-2026', 'Q', 'Quấn', 'BT', 1, 10, 24.5, '', '', '', 1],
    // Out of date range -> skipped
    ['PN', 'PFC', 'PN-320', 'Spec', 'A2', '10-08-2026', 'K', 'Kiểm tra', 'BT', 1, 5, 9.0, '', '', '', 1],
    // Valid A2 for 1421190-A01 (chains from A1 = 24.5) with ST Auto YES > ST Manual YES
    ['VF', 'VF8', '1421190-A01', 'Spec', 'A2', '25-08-2026', 'Q', 'Quấn dây', 'Máy', 1, 8, 12.0, '', 'YES', '', 1],
    ['VF', 'VF8', '1421190-A01', 'Spec', 'A2', '25-08-2026', 'Q', 'Quấn dây', 'Tay', 1, 12, 99.0, '', 'NO', 'YES', 1],
    ['VF', 'VF8', '1421190-A01', 'Spec', 'A2', '25-08-2026', 'H', 'Hàn', 'BT', 1, 5, 8.0, '', '', '', 1],
    // Valid A3 chaining from A2 (20.0) in the same File 2
    ['VF', 'VF8', '1421190-A01', 'Spec', 'A3', '27-08-2026', 'Q', 'Quấn dây', 'Máy', 1, 7, 18.0, '', '', '', 1],
  ];

  const result = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: null,
    file2Buffer: buildXlsxArrayBuffer(file2Rows),
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    dedupeMode: 'per_version',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments: [],
  });

  assert.equal(result.importMode, 'file2_only');
  assert.equal(result.summary.skippedA1Count, 0);
  assert.equal(result.summary.outOfRangeCount, 1);
  assert.equal(result.summary.insertCount, 3);
  assert.equal(result.summary.insertA1Count, 1);
  assert.equal(result.summary.insertA2PlusCount, 2);
  assert.equal(result.summary.skippedExistingCount, 0);
  assert.equal(result.items.length, 3);

  const a1 = result.items.find((i) => i.key === '1421190-A01::A1');
  const a2 = result.items.find((i) => i.key === '1421190-A01::A2');
  const a3 = result.items.find((i) => i.key === '1421190-A01::A3');
  assert.ok(a1 && a2 && a3);
  assert.equal(a1.isBaselineA1, true);
  assert.equal(a1.oldPrice, 0);
  assert.equal(a1.newPrice, 24.5);
  assert.equal(a1.changeRate, 0);
  assert.equal(a1.missingOldPrice, false);
  assert.equal(a1.defaultSelected, true);

  assert.equal(a2.appliedDate, '2026-08-25');
  assert.equal(a2.oldPrice, 24.5);
  assert.equal(a2.newPrice, 20.0);
  assert.equal(a2.changeRate, -18.4);
  assert.equal(a2.waitingForFile2, false);

  assert.equal(a3.oldPrice, 20.0);
  assert.equal(a3.newPrice, 18.0);
  assert.equal(a3.changeRate, -10);
});

test('File 2 Insert-Only skips existing DB (product_code, version) completely without overwriting, while inserting & chaining new versions', () => {
  const existingDbRow: StPriceAdjustment = {
    id: 'db-existing-a2',
    report_month: 8,
    report_year: 2026,
    line: 'S',
    customer: 'VINFAST',
    product_name: 'Cuộn dây Stator VF8',
    product_code: '1421190-A01',
    spec: 'Ø42 x 18.5mm',
    version: 'A2',
    version_num: 2,
    change_category: 'Cải tiến ST',
    change_content: 'Nội dung gốc đã lưu trên Supabase',
    applied_date: '2026-08-25',
    old_price: 24.5,
    new_price: 21.0,
    change_rate: -14.3,
    registered_by: null,
    confirmed_date: '2026-08-26',
    confirmed_by: 'Trưởng nhóm A',
    created_at: '2026-08-25T00:00:00Z',
    updated_at: '2026-08-25T00:00:00Z',
  };

  // File 2 contains existing A2 (must be skipped, preserving 21.0 & metadata) + new A1 & new A3
  const file2Rows: unknown[][] = [
    ['Trạng thái đơn giá tiêu chuẩn chi tiết'],
    ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng', 'Công đoạn', 'Giá'],
    ['1421190-A01', 'A1', '20-08-2026', 'Quấn dây', 24.5],
    ['1421190-A01', 'A2', '25-08-2026', 'Quấn dây', 99.0],
    ['1421190-A01', 'A3', '29-08-2026', 'Quấn dây', 18.9],
  ];

  const analysis = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: null,
    file2Buffer: buildXlsxArrayBuffer(file2Rows),
    fromDate: '',
    toDate: '',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments: [existingDbRow],
  });

  assert.equal(analysis.importMode, 'file2_only');
  assert.equal(analysis.summary.skippedExistingCount, 1);
  assert.equal(analysis.summary.insertCount, 2);
  assert.equal(analysis.summary.insertA1Count, 1);
  assert.equal(analysis.summary.insertA2PlusCount, 1);
  assert.equal(analysis.items.length, 3);

  const skippedA2 = analysis.items.find((i) => i.version === 'A2');
  const newA1 = analysis.items.find((i) => i.version === 'A1');
  const newA3 = analysis.items.find((i) => i.version === 'A3');
  assert.ok(skippedA2 && newA1 && newA3);

  assert.equal(skippedA2.importAction, 'skip_existing');
  assert.equal(skippedA2.defaultSelected, false);
  assert.equal(skippedA2.existsInDb, true);
  assert.equal(skippedA2.newPrice, 21.0); // Preserved DB price, NOT File 2's 99.0
  assert.equal(skippedA2.changeCategory, 'Cải tiến ST');
  assert.equal(skippedA2.changeContent, 'Nội dung gốc đã lưu trên Supabase');

  assert.equal(newA1.importAction, 'insert');
  assert.equal(newA1.oldPrice, 0);
  assert.equal(newA1.newPrice, 24.5);
  assert.equal(newA1.changeRate, 0);

  // A3 chains from existing DB A2 (21.0)
  assert.equal(newA3.importAction, 'insert');
  assert.equal(newA3.oldPrice, 21.0);
  assert.equal(newA3.newPrice, 18.9);

  const payloads = buildSmartMergedAdjustmentUpsertInputs({
    previewItems: analysis.items,
    existingAdjustments: [existingDbRow],
    importMode: 'file2_only',
    currentUserName: 'Uploader User',
  });

  // Only new A1 and new A3 are returned; skipped A2 is excluded completely
  assert.equal(payloads.length, 2);
  assert.deepEqual(
    payloads.map((p) => p.version),
    ['A1', 'A3']
  );
  assert.equal(payloads[0].old_price, 0);
  assert.equal(payloads[0].new_price, 24.5);
  assert.equal(payloads[1].old_price, 21.0);
  assert.equal(payloads[1].new_price, 18.9);
});

test('Smart Merge Direction 2 (File 2 saved first, then file1_only) preserves File 2 prices while updating File 1 metadata', () => {
  const existingFile2Row: StPriceAdjustment = {
    id: 'db-file2-first',
    report_month: 8,
    report_year: 2026,
    line: 'S',
    customer: 'VINFAST',
    product_name: 'Cuộn dây Stator VF8',
    product_code: '1421190-A01',
    spec: 'Ø42 x 18.5mm',
    version: 'A2',
    version_num: 2,
    change_category: 'Thay đổi định kỳ',
    change_content: '',
    applied_date: '2026-08-24',
    old_price: 24.5,
    new_price: 19.6,
    change_rate: -20.0,
    registered_by: null,
    confirmed_date: null,
    confirmed_by: null,
    created_at: '2026-08-24T00:00:00Z',
    updated_at: '2026-08-24T00:00:00Z',
  };

  const file1Rows: unknown[][] = [
    ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng', 'Người đăng ký', 'Ngày xác nhận', 'Người xác nhận'],
    ['1421190-A01', 'A2', '26-08-2026', 'lan', '28-08-2026', 'minh'],
  ];

  const analysis = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: buildXlsxArrayBuffer(file1Rows),
    file2Buffer: null,
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments: [existingFile2Row],
  });

  assert.equal(analysis.importMode, 'file1_only');
  assert.equal(analysis.summary.smartMergedCount, 1);
  assert.equal(analysis.items.length, 1);

  const item = analysis.items[0];
  assert.equal(item.preservedExistingPrices, true);
  assert.equal(item.waitingForFile2, false);
  assert.equal(item.oldPrice, 24.5);
  assert.equal(item.newPrice, 19.6);
  assert.equal(item.changeRate, -20.0);
  assert.equal(item.appliedDate, '2026-08-26');

  const payloads = buildSmartMergedAdjustmentUpsertInputs({
    previewItems: analysis.items,
    existingAdjustments: [existingFile2Row],
    importMode: 'file1_only',
    currentUserName: 'Uploader User',
  });

  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].old_price, 24.5);
  assert.equal(payloads[0].new_price, 19.6);
  assert.equal(payloads[0].applied_date, '2026-08-26');
  assert.equal(payloads[0].registered_by, 'lan');
  assert.equal(payloads[0].confirmed_date, '2026-08-28');
  assert.equal(payloads[0].confirmed_by, 'minh');
});

test('sanitizePriceAdjustmentDbRow whitelists valid 19 DB columns, converts empty confirmed_date to null, and prevents NaN', () => {
  const dirtyInput = {
    id: 'ui-temp-id',
    line: ' S ',
    customer: ' VINFAST ',
    product_name: ' Stator ',
    product_code: '  1421190-a01 ',
    spec: ' Ø42 ',
    version: 'a2',
    version_num: Number.NaN,
    report_month: Number.NaN,
    report_year: Number.NaN,
    change_category: 'Cải tiến ST',
    change_content: ' Tối ưu ',
    applied_date: '25/08/2026',
    old_price: '24.5' as unknown as number,
    new_price: 20,
    change_rate: Number.NaN,
    registered_by: '  ',
    confirmed_date: '',
    confirmed_by: '   ',
    // Extra UI-only flags that must NOT be sent to Supabase:
    missingOldPrice: true,
    notInCatalog: false,
    isUpdate: true,
    waitingFile2: true,
    selected: true,
    oldPriceSourceLabel: 'A1',
  };

  const clean = sanitizePriceAdjustmentDbRow(
    dirtyInput,
    '2026-08-25T10:00:00.000Z'
  );

  assert.deepEqual(Object.keys(clean).sort(), [
    'applied_date',
    'change_category',
    'change_content',
    'change_rate',
    'confirmed_by',
    'confirmed_date',
    'customer',
    'line',
    'new_price',
    'old_price',
    'product_code',
    'product_name',
    'registered_by',
    'report_month',
    'report_year',
    'spec',
    'updated_at',
    'version',
    'version_num',
  ]);
  assert.equal(clean.product_code, '1421190-A01');
  assert.equal(clean.version, 'A2');
  assert.equal(clean.version_num, 2);
  assert.equal(clean.report_month, 8);
  assert.equal(clean.report_year, 2026);
  assert.equal(clean.applied_date, '2026-08-25');
  assert.equal(clean.confirmed_date, null);
  assert.equal(clean.registered_by, null);
  assert.equal(clean.confirmed_by, null);
  assert.equal(clean.old_price, 24.5);
  assert.equal(clean.new_price, 20);
  assert.equal(clean.change_rate, -18.4);
  assert.equal('missingOldPrice' in clean, false);
  assert.equal('selected' in clean, false);
});

test('applySmartMergeToDbPayload merges 1-file uploads safely against existing DB rows', () => {
  const existingFromFile2: StPriceAdjustment = {
    id: 'db-1',
    report_month: 8,
    report_year: 2026,
    line: 'S',
    customer: 'VINFAST',
    product_name: 'Stator',
    product_code: '1421190-A01',
    spec: 'Ø42',
    version: 'A2',
    version_num: 2,
    change_category: 'Thay đổi định kỳ',
    change_content: '',
    applied_date: '2026-08-24',
    old_price: 24.5,
    new_price: 19.6,
    change_rate: -20,
    registered_by: null,
    confirmed_date: null,
    confirmed_by: null,
    created_at: '2026-08-24T00:00:00Z',
    updated_at: '2026-08-24T00:00:00Z',
  };

  const incomingFile1Only = sanitizePriceAdjustmentDbRow(
    {
      product_code: '1421190-A01',
      version: 'A2',
      applied_date: '2026-08-25',
      old_price: 24.5,
      new_price: 0,
      registered_by: 'lan',
      confirmed_date: '2026-08-26',
      confirmed_by: 'minh',
    },
    '2026-08-25T00:00:00Z'
  );

  const mergedF1OntoF2 = applySmartMergeToDbPayload(
    incomingFile1Only,
    existingFromFile2,
    'file1_only'
  );
  assert.equal(mergedF1OntoF2.old_price, 24.5);
  assert.equal(mergedF1OntoF2.new_price, 19.6);
  assert.equal(mergedF1OntoF2.change_rate, -20);
  assert.equal(mergedF1OntoF2.registered_by, 'lan');
  assert.equal(mergedF1OntoF2.confirmed_date, '2026-08-26');

  const existingFromFile1: StPriceAdjustment = {
    ...existingFromFile2,
    new_price: 0,
    change_rate: 0,
    change_category: 'Cải tiến ST',
    change_content: 'Giữ nội dung File 1',
    registered_by: 'hoa',
    confirmed_date: '2026-08-25',
    confirmed_by: 'sep',
  };
  const incomingFile2Only = sanitizePriceAdjustmentDbRow(
    {
      product_code: '1421190-A01',
      version: 'A2',
      applied_date: '2026-08-28',
      old_price: 24.5,
      new_price: 20,
      change_category: 'Khác',
      change_content: 'Sẽ bị bỏ qua',
    },
    '2026-08-28T00:00:00Z'
  );
  const mergedF2OntoF1 = applySmartMergeToDbPayload(
    incomingFile2Only,
    existingFromFile1,
    'file2_only'
  );
  assert.equal(mergedF2OntoF1.new_price, 20);
  assert.equal(mergedF2OntoF1.change_rate, -18.4);
  assert.equal(mergedF2OntoF1.change_category, 'Cải tiến ST');
  assert.equal(mergedF2OntoF1.change_content, 'Giữ nội dung File 1');
  assert.equal(mergedF2OntoF1.registered_by, 'hoa');
  assert.equal(mergedF2OntoF1.confirmed_date, '2026-08-25');
  assert.equal(mergedF2OntoF1.confirmed_by, 'sep');
});

test('extractDetailedImportErrorMessage parses Supabase PostgREST JSON and raw error messages clearly', () => {
  const pgErr = new Error(
    'Supabase REST (400): {"code":"22007","message":"invalid input syntax for type date: \\"\\"","details":null,"hint":null}'
  );
  const formatted = extractDetailedImportErrorMessage(pgErr);
  assert.ok(formatted.includes('HTTP 400'));
  assert.ok(formatted.includes('22007'));
  assert.ok(formatted.includes('invalid input syntax for type date'));
  assert.equal(
    extractDetailedImportErrorMessage(new Error('Kết nối bị gián đoạn')),
    'Kết nối bị gián đoạn'
  );
});

test('A1 baseline unit_price auto-populates oldPrice with missingOldPrice=false across suffixed & A3+ fallback when no prior st_price_adjustments exist', () => {
  const productsWithSuffixDuplicate: StProduct[] = [
    ...CATALOG_PRODUCTS,
    {
      id: 'cat-1-sol',
      line_name: 'S',
      customer_short_name: 'VINFAST',
      product_name: 'Cuộn dây Stator VF8 - SOL',
      product_code: '1421190-A01-SOL',
      specification: 'Ø42',
      image_url: null,
      created_at: '2026-01-06T08:00:00Z',
      updated_at: '2026-01-06T08:00:00Z',
    },
  ];
  // Notice cat-1-sol itself has no status row, while base cat-1 has unit_price: 24.5!
  const result = analyzePriceAdjustmentImportMatrices({
    file2Matrix: [
      ['Title'],
      ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng', 'Công đoạn', 'Giá'],
      ['1421190-a01-SOL', 'A3', '25-08-2026', 'Hàn', 20.0],
    ],
    fromDate: '2026-08-24',
    toDate: '2026-08-30',
    products: productsWithSuffixDuplicate,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments: [],
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].oldPrice, 24.5);
  assert.equal(result.items[0].missingOldPrice, false);
  assert.equal(result.items[0].newPrice, 20.0);
  assert.equal(result.items[0].changeRate, -18.4);
});

test('Blank fromDate and toDate reads 100% of A2+ rows across any dates, and single-bound dates filter accurately', () => {
  const file1Rows: unknown[][] = [
    ['Khách hàng', 'Tên hàng', 'Mã Hàng', 'Quy cách', 'Phiên bản', 'Ngày lập', 'Ngày bắt đầu áp dụng'],
    ['VF', 'Sp1', '1421190-A01', 'S', 'A1', '01-01-2025', '01-01-2025'],
    ['VF', 'Sp1', '1421190-A01', 'S', 'A2', '10-01-2025', '15-01-2025'],
    ['SS', 'Sp2', 'AA-0148', 'S', 'A3', '10-05-2026', '20-05-2026'],
    ['PN', 'Sp3', 'PN-320', 'S', 'A4', '01-12-2027', '05-12-2027'],
  ];
  const file2Rows: unknown[][] = [
    ['Title'],
    ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng', 'Công đoạn', 'Giá'],
    ['1421190-A01', 'A2', '15-01-2025', 'Quấn', 22.0],
    ['AA-0148', 'A3', '20-05-2026', 'Quấn', 15.0],
    ['PN-320', 'A4', '05-12-2027', 'Quấn', 9.0],
  ];

  // Blank dates -> 100% of A2+ rows across 2025, 2026, 2027
  const allRows = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: buildXlsxArrayBuffer(file1Rows),
    file2Buffer: buildXlsxArrayBuffer(file2Rows),
    fromDate: '',
    toDate: '',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments: [],
  });
  assert.equal(allRows.summary.skippedA1Count, 1);
  assert.equal(allRows.summary.outOfRangeCount, 0);
  assert.equal(allRows.items.length, 3);
  assert.deepEqual(
    allRows.items.map((i) => `${i.productCode}::${i.version}`),
    ['1421190-A01::A2', 'AA-0148::A3', 'PN-320::A4']
  );

  // Only fromDate provided -> filters >= fromDate
  const fromOnly = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: buildXlsxArrayBuffer(file1Rows),
    file2Buffer: buildXlsxArrayBuffer(file2Rows),
    fromDate: '2026-01-01',
    toDate: '',
    products: CATALOG_PRODUCTS,
    newProductStatuses: CATALOG_STATUSES,
    existingAdjustments: [],
  });
  assert.equal(fromOnly.items.length, 2);
  assert.equal(fromOnly.summary.outOfRangeCount, 1);
});

test('Preserves workshop/region suffixes (-HCM, -HN, -HQ) as distinct codes and prioritizes exact catalog/prior match', () => {
  const productsWithHcm: StProduct[] = [
    ...CATALOG_PRODUCTS,
    {
      id: 'cat-mrbam-base',
      line_name: 'L1',
      customer_short_name: 'KYOCERA',
      product_name: 'Cuộn Base',
      product_code: 'MRBAM029480',
      specification: 'Spec Base',
      image_url: null,
      created_at: '2026-01-05T08:00:00Z',
      updated_at: '2026-01-05T08:00:00Z',
    },
    {
      id: 'cat-mrbam-hcm',
      line_name: 'L2-HCM',
      customer_short_name: 'KYOCERA HCM',
      product_name: 'Cuộn HCM',
      product_code: 'MRBAM029480-HCM',
      specification: 'Spec HCM',
      image_url: null,
      created_at: '2026-01-06T08:00:00Z',
      updated_at: '2026-01-06T08:00:00Z',
    },
  ];
  const statusesWithHcm: StNewProductStatus[] = [
    ...CATALOG_STATUSES,
    {
      id: 'st-mrbam-base',
      product_id: 'cat-mrbam-base',
      has_process_erp: true,
      process_erp_date: '2026-01-08',
      has_st: true,
      st_date: '2026-01-12',
      unit_price: 30.0,
      currency: 'VND',
      notes: null,
      updated_at: '2026-01-12T00:00:00Z',
    },
    {
      id: 'st-mrbam-hcm',
      product_id: 'cat-mrbam-hcm',
      has_process_erp: true,
      process_erp_date: '2026-01-08',
      has_st: true,
      st_date: '2026-01-12',
      unit_price: 36.0,
      currency: 'VND',
      notes: null,
      updated_at: '2026-01-12T00:00:00Z',
    },
  ];

  const file2Rows: unknown[][] = [
    ['Title'],
    ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng', 'Công đoạn', 'Giá'],
    ['MRBAM029480', 'A2', '10-08-2026', 'Quấn', 28.0],
    ['MRBAM029480-HCM', 'A2', '10-08-2026', 'Quấn', 33.0],
    ['MRBAM029480-HN', 'A2', '10-08-2026', 'Quấn', 31.0],
  ];

  const result = analyzePriceAdjustmentImportWorkbooks({
    file1Buffer: null,
    file2Buffer: buildXlsxArrayBuffer(file2Rows),
    fromDate: '',
    toDate: '',
    dedupeMode: 'per_product',
    products: productsWithHcm,
    newProductStatuses: statusesWithHcm,
    existingAdjustments: [],
  });

  // All 3 codes remain strictly separate even under per_product mode!
  assert.equal(result.items.length, 3);
  const base = result.items.find((i) => i.productCode === 'MRBAM029480');
  const hcm = result.items.find((i) => i.productCode === 'MRBAM029480-HCM');
  const hn = result.items.find((i) => i.productCode === 'MRBAM029480-HN');
  assert.ok(base && hcm && hn);

  assert.equal(base.line, 'L1');
  assert.equal(base.oldPrice, 30.0);
  assert.equal(hcm.line, 'L2-HCM');
  assert.equal(hcm.customer, 'KYOCERA HCM');
  assert.equal(hcm.oldPrice, 36.0);
  // HN is not in catalog (and -HN is not stripped to MRBAM029480), so it remains flagged notInCatalog
  assert.equal(hn.notInCatalog, true);
  assert.equal(hn.oldPrice, 0);
});

test('Auto-populates File 2 A1 baseline + chains A1 -> A2 and sanitizes hyphenated DD-MM-YYYY and allowA1', () => {
  const result = analyzePriceAdjustmentImportMatrices({
    file2Matrix: [
      ['Title'],
      ['Mã Hàng', 'Phiên bản', 'Ngày bắt đầu áp dụng', 'Công đoạn', 'Giá'],
      ['NEW-NO-STATUS', 'A1', '01-08-2026', 'Quấn', 50.0],
      ['NEW-NO-STATUS', 'A2', '15-08-2026', 'Quấn', 45.0],
    ],
    fromDate: '',
    toDate: '',
    products: CATALOG_PRODUCTS,
    newProductStatuses: [],
    existingAdjustments: [],
  });

  assert.equal(result.summary.skippedA1Count, 0);
  assert.equal(result.summary.insertA1Count, 1);
  assert.equal(result.summary.insertA2PlusCount, 1);
  assert.equal(result.items.length, 2);

  const a1 = result.items.find((i) => i.version === 'A1');
  const a2 = result.items.find((i) => i.version === 'A2');
  assert.ok(a1 && a2);
  assert.equal(a1.oldPrice, 0);
  assert.equal(a1.newPrice, 50.0);
  assert.equal(a1.changeRate, 0);
  assert.equal(a1.isBaselineA1, true);
  assert.equal(a1.missingOldPrice, false);

  assert.equal(a2.oldPrice, 50.0);
  assert.equal(a2.newPrice, 45.0);
  assert.equal(a2.changeRate, -10);
  assert.equal(a2.missingOldPrice, false);
  assert.equal(a2.oldPriceSourceLabel, 'A1 (cùng kỳ import)');

  const cleanA1 = sanitizePriceAdjustmentDbRow(
    {
      product_code: 'NEW-NO-STATUS',
      version: 'A1',
      applied_date: '01-08-2026',
      old_price: 99,
      new_price: 50.0,
    },
    '2026-08-25T00:00:00.000Z',
    { allowA1: true }
  );
  assert.equal(cleanA1.version, 'A1');
  assert.equal(cleanA1.version_num, 1);
  assert.equal(cleanA1.old_price, 0);
  assert.equal(cleanA1.new_price, 50.0);
  assert.equal(cleanA1.change_rate, 0);

  const clean = sanitizePriceAdjustmentDbRow(
    {
      product_code: 'MRBAM029480-HCM',
      version: 'A2',
      applied_date: '25-08-2026',
      confirmed_date: '',
      old_price: 0.01,
      new_price: 200000,
    },
    '2026-08-25T00:00:00.000Z'
  );
  assert.equal(clean.applied_date, '2026-08-25');
  assert.equal(clean.confirmed_date, null);
  assert.equal(clean.product_code, 'MRBAM029480-HCM');
  assert.ok(clean.change_rate <= 999999.9);
});

