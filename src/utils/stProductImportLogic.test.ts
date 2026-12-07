import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildSampleProductsExcelArrayBuffer,
  chunkImportBatches,
  deduplicateImportedProductRows,
  normalizeProductCode,
  parseProductsSpreadsheetBuffer,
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

test('buildSampleProductsExcelArrayBuffer generates 6 standard columns and 2 sample rows', () => {
  const buf = buildSampleProductsExcelArrayBuffer();
  const parsed = parseProductsSpreadsheetBuffer(buf, 'mau_danh_muc_san_pham.xlsx');
  assert.deepEqual(parsed.missingRequiredColumns, []);
  assert.equal(parsed.detectedColumns.length, ST_IMPORT_SAMPLE_HEADERS.length);
  assert.equal(parsed.rows.length, ST_IMPORT_SAMPLE_ROWS.length);
  assert.equal(parsed.totalReadRows, 2);
  assert.equal(parsed.inFileDuplicateCount, 0);
  assert.equal(parsed.rows[0].line_name, 'S');
  assert.equal(parsed.rows[0].customer_short_name, 'POWERNET');
  assert.equal(parsed.rows[0].product_code, '1421190-A01');
  assert.equal(parsed.rows[1].product_code, 'DY-2045-B02');
});

test('parseProductsSpreadsheetBuffer normalizes product_code to uppercase and keeps last row on in-file duplicates', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['  line  ', ' KHÁCH HÀNG ', '  ma   hang * ', 'tên   hàng', 'QUY CACH', ' ghi chu '],
    [' s ', ' powernet ', '  new-001  ', '  Sản phẩm 1 bản cũ  ', '  SPEC-OLD ', '  Cũ '],
    [' U2 ', ' SAMSUNG ', ' 1421189-a70 ', '  Cập nhật tên ', '  NEW-SPEC ', ''],
    [' M ', ' DONGYANG ', '', ' Thiếu mã 1 ', ' SPEC-3 ', ''],
    [' M ', ' DONGYANG ', '', ' Thiếu mã 2 ', ' SPEC-3B ', ''],
    [' M ', ' DONGYANG ', ' no-name-1 ', '', ' SPEC-4 ', ''],
    [' S ', ' POWERNET ', 'NEW-001', ' Sản phẩm 1 bản mới nhất ', ' SPEC-NEW ', ' Mới '],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = parseProductsSpreadsheetBuffer(out, 'test.xlsx');
  assert.deepEqual(parsed.missingRequiredColumns, []);
  // 6 raw non-empty rows -> 1 in-file duplicate (NEW-001) removed, retaining last row
  assert.equal(parsed.totalReadRows, 6);
  assert.equal(parsed.inFileDuplicateCount, 1);
  assert.deepEqual(parsed.inFileDuplicateCodes, ['NEW-001']);
  assert.equal(parsed.rows.length, 5);

  const preview = validateImportedProductRows(parsed.rows, {
    existingProducts: mockExistingProducts,
    lines: mockLines,
    customers: mockCustomers,
  });

  // Row 0: duplicate against existing product (matched via trim().toUpperCase())
  assert.equal(preview[0].status, 'duplicate');
  assert.equal(preview[0].product_code, '1421189-A70');
  assert.equal(preview[0].line_name, 'U2');
  assert.equal(preview[0].customer_short_name, 'SAMSUNG');
  assert.equal(preview[0].existingProduct?.id, 'p1');

  // Row 1 & 2: both missing product_code rows preserved separately as errors
  assert.equal(preview[1].status, 'error');
  assert.ok(preview[1].errorReason?.includes('Mã hàng'));
  assert.equal(preview[2].status, 'error');
  assert.ok(preview[2].errorReason?.includes('Mã hàng'));

  // Row 3: error (missing product_name) + product_code normalized to uppercase
  assert.equal(preview[3].status, 'error');
  assert.equal(preview[3].product_code, 'NO-NAME-1');
  assert.ok(preview[3].errorReason?.includes('Tên hàng'));

  // Row 4: the LAST occurrence of NEW-001 was retained cleanly as 'valid'
  assert.equal(preview[4].status, 'valid');
  assert.equal(preview[4].product_code, 'NEW-001');
  assert.equal(preview[4].product_name, 'Sản phẩm 1 bản mới nhất');
  assert.equal(preview[4].specification, 'SPEC-NEW');
  assert.equal(preview[4].notes, 'Mới');

  const skipSummary = summarizeImportPreview(preview, 'skip');
  assert.deepEqual(skipSummary, {
    total: 5,
    validCount: 1,
    duplicateCount: 1,
    errorCount: 3,
    willInsertCount: 1,
    willUpdateCount: 0,
    actionableCount: 1,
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
  });
});

test('deduplicateImportedProductRows handles multiple duplicates across multiple codes keeping last row of each', () => {
  const res = deduplicateImportedProductRows([
    { rowNumber: 2, line_name: 'S', customer_short_name: 'A', product_code: ' sp-01 ', product_name: 'First', specification: '', notes: '' },
    { rowNumber: 3, line_name: 'S', customer_short_name: 'A', product_code: 'SP-01', product_name: 'Middle', specification: '', notes: '' },
    { rowNumber: 4, line_name: 'M', customer_short_name: 'B', product_code: 'sp-02', product_name: 'Two-1', specification: '', notes: '' },
    { rowNumber: 5, line_name: 'S', customer_short_name: 'A', product_code: 'sp-01', product_name: 'Last', specification: 'SPEC-LAST', notes: '' },
    { rowNumber: 6, line_name: 'M', customer_short_name: 'B', product_code: '  SP-02 ', product_name: 'Two-Last', specification: '', notes: '' },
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

test('parseProductsSpreadsheetBuffer parses UTF-8 CSV with BOM and normalizes product_code to uppercase', () => {
  const csv =
    '\uFEFFLine,Khách hàng,Mã hàng,Tên hàng,Quy cách,Ghi chú\n' +
    'U1,SOLUM, csv-900 ,Cuộn dây thử nghiệm,PQ3220,Nhập từ CSV\n';
  const buf = new TextEncoder().encode(csv).buffer;
  const parsed = parseProductsSpreadsheetBuffer(buf, 'import.csv');
  assert.deepEqual(parsed.missingRequiredColumns, []);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].line_name, 'U1');
  assert.equal(parsed.rows[0].product_code, 'CSV-900');
  assert.equal(parsed.rows[0].product_name, 'Cuộn dây thử nghiệm');
  assert.equal(parsed.rows[0].notes, 'Nhập từ CSV');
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
