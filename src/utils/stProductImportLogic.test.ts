import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildSampleProductsExcelArrayBuffer,
  chunkImportBatches,
  deduplicateImportedProductRows,
  normalizeProductCode,
  parseProductsSpreadsheetBuffer,
  parseSpreadsheetPriceCell,
  resolveImportedProductCreatedAt,
  resolveOverwriteProductFields,
  ST_IMPORT_SAMPLE_HEADERS,
  ST_IMPORT_SAMPLE_ROWS,
  ST_PRODUCT_IMPORT_BATCH_SIZE,
  summarizeImportPreview,
  validateImportedProductRows,
} from './stProductImportLogic';
import { StCustomer, StLine, StProduct } from './stWorkLogic';

const mockLines: StLine[] = [
  { id: 'l1', name: 'S', description: null, sort_order: 1, created_at: '' },
  { id: 'l2', name: 'M', description: null, sort_order: 2, created_at: '' },
];

const mockCustomers: StCustomer[] = [
  { id: 'c1', short_name: 'POWERNET', full_name: 'Powernet', notes: null, created_at: '' },
  { id: 'c2', short_name: 'DONGYANG', full_name: 'Dongyang', notes: null, created_at: '' },
];

const mockExistingProducts: StProduct[] = [
  {
    id: 'p1',
    line_name: 'S',
    customer_short_name: 'POWERNET',
    product_name: 'L55S7_FVD_LED',
    product_code: '1421189-a70',
    specification: 'EED1412V',
    image_url: null,
    created_at: '2026-11-20T00:00:00.000Z',
    updated_at: '2026-11-20T00:00:00.000Z',
  },
];

test('normalizeProductCode trims and uppercases product codes consistently', () => {
  assert.equal(normalizeProductCode('  ab-123  '), 'AB-123');
  assert.equal(normalizeProductCode('  sp   01-x  '), 'SP 01-X');
  assert.equal(normalizeProductCode(null), '');
  assert.equal(normalizeProductCode(undefined), '');
});

test('parseSpreadsheetPriceCell parses integers, decimals, and formatted currency strings cleanly', () => {
  assert.deepEqual(parseSpreadsheetPriceCell(''), { value: null, invalid: false });
  assert.deepEqual(parseSpreadsheetPriceCell(12500.75), { value: 12500.75, invalid: false });
  assert.deepEqual(parseSpreadsheetPriceCell('15,400.5'), { value: 15400.5, invalid: false });
  assert.deepEqual(parseSpreadsheetPriceCell('1.250.000'), { value: 1250000, invalid: false });
  assert.deepEqual(parseSpreadsheetPriceCell('12,5'), { value: 12.5, invalid: false });
  assert.deepEqual(parseSpreadsheetPriceCell('15000 VNĐ'), { value: 15000, invalid: false });
  assert.deepEqual(parseSpreadsheetPriceCell(-10), { value: null, invalid: true });
  assert.deepEqual(parseSpreadsheetPriceCell('khong-hop-le'), { value: null, invalid: true });
});

test('buildSampleProductsExcelArrayBuffer generates 9 standard columns and 2 sample rows', () => {
  assert.equal(ST_IMPORT_SAMPLE_HEADERS.length, 9);
  assert.deepEqual([...ST_IMPORT_SAMPLE_HEADERS], [
    'Line',
    'Khách hàng',
    'Mã hàng',
    'Tên hàng',
    'Quy cách',
    'Ngày đăng ký',
    'Ngày tạo quy trình',
    'Đơn giá',
    'Ngày áp dụng',
  ]);
  const buf = buildSampleProductsExcelArrayBuffer();
  const parsed = parseProductsSpreadsheetBuffer(buf, 'mau_danh_muc_san_pham.xlsx');
  assert.deepEqual(parsed.missingRequiredColumns, []);
  assert.equal(parsed.detectedColumns.length, 9);
  assert.equal(parsed.rows.length, ST_IMPORT_SAMPLE_ROWS.length);
  assert.equal(parsed.totalReadRows, 2);
  assert.equal(parsed.inFileDuplicateCount, 0);
  assert.equal(parsed.rows[0].line_name, 'S');
  assert.equal(parsed.rows[0].customer_short_name, 'POWERNET');
  assert.equal(parsed.rows[0].product_code, '1421190-A01');
  assert.equal(parsed.rows[0].registration_date, '2026-12-01');
  assert.equal(parsed.rows[0].process_erp_date, '2026-12-01');
  assert.equal(parsed.rows[0].unit_price, 12500);
  assert.equal(parsed.rows[0].price_applied_at, '2026-12-05');
  assert.equal(parsed.rows[1].product_code, 'DY-2045-B02');
  assert.equal(parsed.rows[1].registration_date, null);
  assert.equal(parsed.rows[1].process_erp_date, '2026-12-03');
  assert.equal(parsed.rows[1].unit_price, null);
  assert.equal(parsed.rows[1].price_applied_at, null);
});

test('parseProductsSpreadsheetBuffer parses 9 columns, Excel serial dates, validates bad dates/prices, and deduplicates in-file keeping last row', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    [
      '  line  ',
      ' KHÁCH HÀNG ',
      '  ma   hang * ',
      'tên   hàng *',
      'QUY CACH',
      'Ngày đăng ký',
      'Ngày tạo quy trình',
      'Đơn giá',
      'Ngày áp dụng',
    ],
    // Row 2: will be discarded in favor of row 7
    [' s ', ' powernet ', '  new-001  ', '  Sản phẩm 1 bản cũ  ', '  SPEC-OLD ', '', '', '', ''],
    // Row 3: existing DB code with blank optional fields + Excel serial 46351 (2026-11-25) & decimal price
    ['', '', ' 1421189-a70 ', '  Cập nhật tên ', '', '', 46351, '18,250.5', '30/11/2026'],
    // Row 4: missing product_code
    [' M ', ' DONGYANG ', '', ' Thiếu mã 1 ', ' SPEC-3 ', '', '', '', ''],
    // Row 5: missing product_name
    [' M ', ' DONGYANG ', ' no-name-1 ', '', ' SPEC-4 ', '', '', '', ''],
    // Row 6: invalid date & price
    [' M ', ' DONGYANG ', ' bad-date-1 ', 'Tên hợp lệ', 'SPEC-5', '31/02/2026', '', 'abc', ''],
    // Row 7: LAST occurrence of NEW-001 (with registration_date + progress dates)
    [' S ', ' POWERNET ', 'NEW-001', ' Sản phẩm 1 bản mới nhất ', ' SPEC-NEW ', '01/12/2026', '02/12/2026', 25000, '05/12/2026'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseProductsSpreadsheetBuffer(out, 'test.xlsx');
  assert.deepEqual(parsed.missingRequiredColumns, []);
  assert.equal(parsed.totalReadRows, 6);
  assert.equal(parsed.inFileDuplicateCount, 1);
  assert.deepEqual(parsed.inFileDuplicateCodes, ['NEW-001']);
  assert.equal(parsed.rows.length, 5);

  const preview = validateImportedProductRows(parsed.rows, {
    existingProducts: mockExistingProducts,
    lines: mockLines,
    customers: mockCustomers,
  });

  // Row 0: duplicate against existing product, process_erp_date syncs into effective_registration_date
  assert.equal(preview[0].status, 'duplicate');
  assert.equal(preview[0].product_code, '1421189-A70');
  assert.equal(preview[0].line_name, '');
  assert.equal(preview[0].registration_date, null);
  assert.equal(preview[0].process_erp_date, '2026-11-25');
  assert.equal(preview[0].effective_registration_date, '2026-11-25');
  assert.equal(preview[0].unit_price, 18250.5);
  assert.equal(preview[0].price_applied_at, '2026-11-30');
  assert.equal(preview[0].hasProgressData, true);
  assert.equal(preview[0].existingProduct?.id, 'p1');

  // Row 1 & 2: missing code / missing name
  assert.equal(preview[1].status, 'error');
  assert.ok(preview[1].errorReason?.includes('Mã hàng'));
  assert.equal(preview[2].status, 'error');
  assert.equal(preview[2].product_code, 'NO-NAME-1');
  assert.ok(preview[2].errorReason?.includes('Tên hàng'));

  // Row 3: invalid date & invalid unit_price
  assert.equal(preview[3].status, 'error');
  assert.ok(preview[3].errorReason?.includes('Ngày đăng ký'));
  assert.ok(preview[3].errorReason?.includes('Đơn giá'));

  // Row 4: LAST occurrence of NEW-001 retained as 'valid'
  assert.equal(preview[4].status, 'valid');
  assert.equal(preview[4].product_code, 'NEW-001');
  assert.equal(preview[4].product_name, 'Sản phẩm 1 bản mới nhất');
  assert.equal(preview[4].effective_registration_date, '2026-12-01');
  assert.equal(preview[4].process_erp_date, '2026-12-02');
  assert.equal(preview[4].unit_price, 25000);
  assert.equal(preview[4].price_applied_at, '2026-12-05');
  assert.equal(preview[4].hasProgressData, true);

  const skipSummary = summarizeImportPreview(preview, 'skip');
  assert.deepEqual(skipSummary, {
    total: 5,
    validCount: 1,
    duplicateCount: 1,
    errorCount: 3,
    willInsertCount: 1,
    willUpdateCount: 0,
    actionableCount: 1,
    progressSyncCount: 1,
  });

  const overwriteSummary = summarizeImportPreview(preview, 'overwrite');
  assert.deepEqual(overwriteSummary, {
    total: 5,
    validCount: 1,
    duplicateCount: 1,
    errorCount: 3,
    willInsertCount: 1,
    willUpdateCount: 1,
    actionableCount: 2,
    progressSyncCount: 2,
  });
});

test('resolveImportedProductCreatedAt and resolveOverwriteProductFields enforce sync and non-empty preservation rules', () => {
  const nowIso = '2026-12-06T10:00:00.000Z';

  // 1. Both registration_date & process_erp_date -> registration_date wins
  assert.equal(
    resolveImportedProductCreatedAt({
      registration_date: '2026-11-01',
      process_erp_date: '2026-11-05',
      existing_created_at: '2026-10-01T00:00:00.000Z',
      nowIso,
    }),
    '2026-11-01T12:00:00.000Z'
  );

  // 2. Empty registration_date + process_erp_date present -> process_erp_date synced to created_at
  assert.equal(
    resolveImportedProductCreatedAt({
      registration_date: null,
      process_erp_date: '2026-11-05',
      existing_created_at: '2026-10-01T00:00:00.000Z',
      nowIso,
    }),
    '2026-11-05T12:00:00.000Z'
  );

  // 3. Both empty -> preserve existing_created_at for overwrite, or fallback to nowIso for new row
  assert.equal(
    resolveImportedProductCreatedAt({
      registration_date: null,
      process_erp_date: null,
      existing_created_at: '2026-10-01T00:00:00.000Z',
      nowIso,
    }),
    '2026-10-01T00:00:00.000Z'
  );
  assert.equal(
    resolveImportedProductCreatedAt({
      registration_date: null,
      process_erp_date: null,
      existing_created_at: null,
      nowIso,
    }),
    nowIso
  );

  // 4. Empty optional fields (Line, Customer, Spec) must NOT overwrite existing non-empty DB values
  assert.deepEqual(
    resolveOverwriteProductFields(
      {
        line_name: '',
        customer_short_name: '',
        product_name: 'Tên mới',
        product_code: '  abc-01 ',
        specification: '',
      },
      {
        line_name: 'S',
        customer_short_name: 'ARTRON',
        specification: 'EED1412V',
      }
    ),
    {
      line_name: 'S',
      customer_short_name: 'ARTRON',
      product_name: 'Tên mới',
      product_code: 'ABC-01',
      specification: 'EED1412V',
    }
  );
});

test('deduplicateImportedProductRows handles multiple duplicates across multiple codes keeping last row of each', () => {
  const base = {
    specification: '',
    registration_date: null,
    process_erp_date: null,
    unit_price: null,
    price_applied_at: null,
    notes: '',
  };
  const res = deduplicateImportedProductRows([
    { ...base, rowNumber: 2, line_name: 'S', customer_short_name: 'A', product_code: ' sp-01 ', product_name: 'First' },
    { ...base, rowNumber: 3, line_name: 'S', customer_short_name: 'A', product_code: 'SP-01', product_name: 'Middle' },
    { ...base, rowNumber: 4, line_name: 'M', customer_short_name: 'B', product_code: 'sp-02', product_name: 'Two-1' },
    { ...base, rowNumber: 5, line_name: 'S', customer_short_name: 'A', product_code: 'sp-01', product_name: 'Last', specification: 'SPEC-LAST' },
    { ...base, rowNumber: 6, line_name: 'M', customer_short_name: 'B', product_code: '  SP-02 ', product_name: 'Two-Last' },
  ]);

  assert.equal(res.totalReadRows, 5);
  assert.equal(res.inFileDuplicateCount, 3);
  assert.deepEqual(res.inFileDuplicateCodes, ['SP-01', 'SP-02']);
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[0].product_code, 'SP-01');
  assert.equal(res.rows[0].product_name, 'Last');
  assert.equal(res.rows[1].product_code, 'SP-02');
  assert.equal(res.rows[1].product_name, 'Two-Last');
});

test('parseProductsSpreadsheetBuffer parses UTF-8 CSV with BOM and optional progress columns', () => {
  const csv =
    '\uFEFFLine,Khách hàng,Mã hàng,Tên hàng,Quy cách,Ngày đăng ký,Ngày tạo quy trình,Đơn giá,Ngày áp dụng\n' +
    'U1,SOLUM, csv-900 ,Cuộn dây thử nghiệm,PQ3220,01/12/2026,02/12/2026,15500.25,06/12/2026\n';
  const buf = new TextEncoder().encode(csv).buffer;
  const parsed = parseProductsSpreadsheetBuffer(buf, 'import.csv');
  assert.deepEqual(parsed.missingRequiredColumns, []);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].line_name, 'U1');
  assert.equal(parsed.rows[0].product_code, 'CSV-900');
  assert.equal(parsed.rows[0].product_name, 'Cuộn dây thử nghiệm');
  assert.equal(parsed.rows[0].registration_date, '2026-12-01');
  assert.equal(parsed.rows[0].process_erp_date, '2026-12-02');
  assert.equal(parsed.rows[0].unit_price, 15500.25);
  assert.equal(parsed.rows[0].price_applied_at, '2026-12-06');
});

test('chunkImportBatches splits large imports into batches of 200 rows', () => {
  assert.equal(ST_PRODUCT_IMPORT_BATCH_SIZE, 200);
  const items = Array.from({ length: 450 }, (_, idx) => idx + 1);
  const batches = chunkImportBatches(items);
  assert.equal(batches.length, 3);
  assert.equal(batches[0].length, 200);
  assert.equal(batches[1].length, 200);
  assert.equal(batches[2].length, 50);
});
