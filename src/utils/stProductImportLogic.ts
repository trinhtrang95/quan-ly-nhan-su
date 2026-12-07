import * as XLSX from 'xlsx';
import { StCustomer, StLine, StProduct } from './stWorkLogic';

export const ST_IMPORT_SAMPLE_HEADERS = [
  'Line',
  'Khách hàng',
  'Mã hàng',
  'Tên hàng',
  'Quy cách',
  'Ngày đăng ký',
  'Ngày tạo quy trình',
  'Đơn giá',
  'Ngày áp dụng',
] as const;

export const ST_IMPORT_SAMPLE_ROWS: readonly (readonly (string | number)[])[] = [
  [
    'S',
    'POWERNET',
    '1421190-A01',
    'L55S8_FVD_COIL',
    'EED1412V',
    '01/12/2026',
    '01/12/2026',
    12500,
    '05/12/2026',
  ],
  [
    'M',
    'DONGYANG',
    'DY-2045-B02',
    'DY24_CHOKE_220UH',
    'PQ2620',
    '',
    '03/12/2026',
    '',
    '',
  ],
];

export const ST_PRODUCT_IMPORT_BATCH_SIZE = 200;

export type StImportDuplicateMode = 'skip' | 'overwrite';

export type StImportRowStatus = 'valid' | 'duplicate' | 'error';

export interface RawImportedProductRow {
  rowNumber: number;
  line_name: string;
  customer_short_name: string;
  product_code: string;
  product_name: string;
  specification: string;
  registration_date: string | null;
  registration_date_invalid?: boolean;
  process_erp_date: string | null;
  process_erp_date_invalid?: boolean;
  unit_price: number | null;
  unit_price_invalid?: boolean;
  price_applied_at: string | null;
  price_applied_at_invalid?: boolean;
  notes: string;
}

export interface InFileDuplicateDeduplicationResult {
  rows: RawImportedProductRow[];
  totalReadRows: number;
  inFileDuplicateCount: number;
  inFileDuplicateCodes: string[];
}

export interface ParsedProductWorkbookResult {
  rows: RawImportedProductRow[];
  totalReadRows: number;
  inFileDuplicateCount: number;
  inFileDuplicateCodes: string[];
  detectedColumns: string[];
  missingRequiredColumns: string[];
}

export interface StProductImportPreviewRow extends RawImportedProductRow {
  effective_registration_date: string | null;
  hasProgressData: boolean;
  status: StImportRowStatus;
  errorReason: string | null;
  existingProduct: StProduct | null;
}

export interface StProductImportSummary {
  total: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  willInsertCount: number;
  willUpdateCount: number;
  actionableCount: number;
  progressSyncCount: number;
}

type CanonicalColumnKey =
  | 'line_name'
  | 'customer_short_name'
  | 'product_code'
  | 'product_name'
  | 'specification'
  | 'registration_date'
  | 'process_erp_date'
  | 'unit_price'
  | 'price_applied_at'
  | 'notes';

export function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function normalizeImportHeaderKey(raw: unknown): string {
  const str = String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!str) return '';
  return stripVietnameseAccents(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

const HEADER_ALIAS_MAP: Record<string, CanonicalColumnKey> = {
  line: 'line_name',
  linename: 'line_name',
  chuyen: 'line_name',
  linesanxuat: 'line_name',

  khachhang: 'customer_short_name',
  kh: 'customer_short_name',
  customer: 'customer_short_name',
  customershortname: 'customer_short_name',
  tenkhachhang: 'customer_short_name',

  mahang: 'product_code',
  masanpham: 'product_code',
  masp: 'product_code',
  productcode: 'product_code',
  code: 'product_code',

  tenhang: 'product_name',
  tensanpham: 'product_name',
  tensp: 'product_name',
  productname: 'product_name',
  name: 'product_name',

  quycach: 'specification',
  spec: 'specification',
  specification: 'specification',
  quycachsanpham: 'specification',

  ngaydangky: 'registration_date',
  ngaydk: 'registration_date',
  ngaydangkyddmmyyyy: 'registration_date',
  registrationdate: 'registration_date',
  createdat: 'registration_date',
  ngaytao: 'registration_date',

  ngaytaoquytrinh: 'process_erp_date',
  ngaytaoquytrinhddmmyyyy: 'process_erp_date',
  ngaytaoqt: 'process_erp_date',
  ngaytaoqtddmmyyyy: 'process_erp_date',
  ngayquytrinh: 'process_erp_date',
  quytrinherp: 'process_erp_date',
  ngayqterp: 'process_erp_date',
  processerpdate: 'process_erp_date',
  processdate: 'process_erp_date',

  dongia: 'unit_price',
  unitprice: 'unit_price',
  price: 'unit_price',
  gia: 'unit_price',
  giast: 'unit_price',
  stprice: 'unit_price',

  ngayapdung: 'price_applied_at',
  ngayapdungddmmyyyy: 'price_applied_at',
  ngayapdungst: 'price_applied_at',
  ngayst: 'price_applied_at',
  stdate: 'price_applied_at',
  priceappliedat: 'price_applied_at',
  applieddate: 'price_applied_at',

  ghichu: 'notes',
  note: 'notes',
  notes: 'notes',
};

export function mapHeaderToCanonicalColumn(
  rawHeader: unknown
): CanonicalColumnKey | null {
  const key = normalizeImportHeaderKey(rawHeader);
  if (!key) return null;
  return HEADER_ALIAS_MAP[key] || null;
}

export function normalizeCellText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

export function normalizeProductCode(raw: unknown): string {
  return normalizeCellText(raw).toUpperCase();
}

export function normalizeCatalogToken(
  raw: unknown,
  canonicalValues: readonly string[]
): string {
  const cleaned = normalizeCellText(raw);
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  const matched = canonicalValues.find(
    (item) => item.trim().toLowerCase() === lower
  );
  return matched ? matched.trim() : cleaned;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

function excelSerialToYmd(
  serial: number
): { y: number; m: number; d: number } | null {
  if (!Number.isFinite(serial) || serial <= 0 || serial >= 100000) return null;
  const wholeDays = Math.floor(serial);
  // Excel epoch 1899-12-30 (accounts for 1900 leap-year bug for serials > 59)
  const adjustedDays = wholeDays > 59 ? wholeDays - 25569 : wholeDays - 25568;
  const dt = new Date(adjustedDays * 86400000);
  if (Number.isNaN(dt.getTime())) return null;
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
  };
}

/**
 * Parses Excel serial number, dd/mm/yyyy, dd-mm-yyyy, or yyyy-mm-dd into YYYY-MM-DD.
 * Returns:
 *  - `{ iso: null, invalid: false }` when cell is empty/dash
 *  - `{ iso: 'YYYY-MM-DD', invalid: false }` when valid date
 *  - `{ iso: null, invalid: true }` when non-empty unparseable text
 */
export function parseSpreadsheetDateCell(raw: unknown): {
  iso: string | null;
  invalid: boolean;
} {
  if (raw === null || raw === undefined) {
    return { iso: null, invalid: false };
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (isValidCalendarDate(y, m, d)) {
      return { iso: `${y}-${pad2(m)}-${pad2(d)}`, invalid: false };
    }
    return { iso: null, invalid: true };
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 1000 && raw < 100000) {
      const parsed = excelSerialToYmd(raw);
      if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
        return {
          iso: `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`,
          invalid: false,
        };
      }
    }
    return { iso: null, invalid: true };
  }

  const text = normalizeCellText(raw);
  if (!text || text === '—' || text === '-') {
    return { iso: null, invalid: false };
  }

  // Numeric Excel serial passed as string (e.g. "46351")
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    const parsed = excelSerialToYmd(serial);
    if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
      return {
        iso: `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`,
        invalid: false,
      };
    }
  }

  // ISO yyyy-mm-dd or yyyy/mm/dd
  const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarDate(y, m, d)) {
      return { iso: `${y}-${pad2(m)}-${pad2(d)}`, invalid: false };
    }
    return { iso: null, invalid: true };
  }

  // Vietnamese dd/mm/yyyy or dd-mm-yyyy (also supports 2-digit year)
  const dmyMatch = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (isValidCalendarDate(y, m, d)) {
      return { iso: `${y}-${pad2(m)}-${pad2(d)}`, invalid: false };
    }
    return { iso: null, invalid: true };
  }

  return { iso: null, invalid: true };
}

/**
 * Parses a spreadsheet unit price cell (integer or decimal, supporting Vietnamese & US separators).
 */
export function parseSpreadsheetPriceCell(raw: unknown): {
  value: number | null;
  invalid: boolean;
} {
  if (raw === null || raw === undefined) {
    return { value: null, invalid: false };
  }

  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw >= 0) {
      return { value: raw, invalid: false };
    }
    return { value: null, invalid: true };
  }

  const text = normalizeCellText(raw);
  if (!text || text === '—' || text === '-') {
    return { value: null, invalid: false };
  }

  const cleaned = text
    .replace(/(vnđ|vnd|usd|đ|\$|₫)/gi, '')
    .replace(/\s+/g, '');

  if (!cleaned) {
    return { value: null, invalid: false };
  }

  let parsedNum: number | null = null;
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    parsedNum = Number(cleaned);
  } else if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)) {
    parsedNum = Number(cleaned.replace(/\./g, '').replace(',', '.'));
  } else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned)) {
    parsedNum = Number(cleaned.replace(/,/g, ''));
  } else if (/^\d+,\d+$/.test(cleaned)) {
    parsedNum = Number(cleaned.replace(',', '.'));
  }

  if (parsedNum !== null && Number.isFinite(parsedNum) && parsedNum >= 0) {
    return { value: parsedNum, invalid: false };
  }

  return { value: null, invalid: true };
}

export function toUtcMiddayIsoTimestamp(isoDate: string): string {
  return `${isoDate}T12:00:00.000Z`;
}

export function resolveImportedProductRegistrationDateIso(input: {
  registration_date?: string | null;
  process_erp_date?: string | null;
}): string | null {
  return input.registration_date || input.process_erp_date || null;
}

export function resolveImportedProductCreatedAt(input: {
  registration_date?: string | null;
  process_erp_date?: string | null;
  existing_created_at?: string | null;
  nowIso: string;
}): string {
  const effectiveIso = resolveImportedProductRegistrationDateIso(input);
  if (effectiveIso) {
    return toUtcMiddayIsoTimestamp(effectiveIso);
  }
  return input.existing_created_at?.trim() || input.nowIso;
}

export function resolveOverwriteProductFields(
  incoming: {
    line_name?: string | null;
    customer_short_name?: string | null;
    product_name: string;
    product_code: string;
    specification?: string | null;
  },
  existing?: Partial<
    Pick<StProduct, 'line_name' | 'customer_short_name' | 'specification'>
  > | null
): {
  line_name: string;
  customer_short_name: string;
  product_name: string;
  product_code: string;
  specification: string;
} {
  const cleanLine = normalizeCellText(incoming.line_name);
  const cleanCustomer = normalizeCellText(incoming.customer_short_name);
  const cleanSpec = normalizeCellText(incoming.specification);

  return {
    line_name: cleanLine || normalizeCellText(existing?.line_name),
    customer_short_name:
      cleanCustomer || normalizeCellText(existing?.customer_short_name),
    product_name: normalizeCellText(incoming.product_name),
    product_code: normalizeProductCode(incoming.product_code),
    specification: cleanSpec || normalizeCellText(existing?.specification),
  };
}

export function hasProgressFieldsInRow(input: {
  process_erp_date?: string | null;
  unit_price?: number | null;
  price_applied_at?: string | null;
}): boolean {
  return Boolean(
    input.process_erp_date ||
      (input.unit_price !== null &&
        input.unit_price !== undefined &&
        Number.isFinite(input.unit_price)) ||
      input.price_applied_at
  );
}

export function chunkImportBatches<T>(
  items: ReadonlyArray<T>,
  batchSize: number = ST_PRODUCT_IMPORT_BATCH_SIZE
): T[][] {
  const size = Math.max(1, Math.floor(batchSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Chuẩn hóa `product_code` bằng `trim().toUpperCase()` cho mọi dòng
 * và lọc trùng nội bộ ngay khi đọc file (giữ lại dòng cuối cùng cho mỗi mã trùng).
 * Các dòng thiếu `product_code` được giữ nguyên để báo lỗi thiếu dữ liệu.
 */
export function deduplicateImportedProductRows(
  rawRows: ReadonlyArray<RawImportedProductRow>
): InFileDuplicateDeduplicationResult {
  const normalizedRows = rawRows.map((row) => ({
    ...row,
    product_code: normalizeProductCode(row.product_code),
  }));

  const lastIndexByCode = new Map<string, number>();
  normalizedRows.forEach((row, idx) => {
    if (row.product_code) {
      lastIndexByCode.set(row.product_code, idx);
    }
  });

  const dedupedRows: RawImportedProductRow[] = [];
  const duplicateCodeSet = new Set<string>();
  const duplicateCodes: string[] = [];

  normalizedRows.forEach((row, idx) => {
    if (!row.product_code) {
      dedupedRows.push(row);
      return;
    }
    const lastIdx = lastIndexByCode.get(row.product_code);
    if (lastIdx === idx) {
      dedupedRows.push(row);
    } else if (!duplicateCodeSet.has(row.product_code)) {
      duplicateCodeSet.add(row.product_code);
      duplicateCodes.push(row.product_code);
    }
  });

  return {
    rows: dedupedRows,
    totalReadRows: normalizedRows.length,
    inFileDuplicateCount: normalizedRows.length - dedupedRows.length,
    inFileDuplicateCodes: duplicateCodes,
  };
}

export function buildSampleProductsExcelArrayBuffer(): ArrayBuffer {
  const sheetData: (string | number)[][] = [
    [...ST_IMPORT_SAMPLE_HEADERS],
    ...ST_IMPORT_SAMPLE_ROWS.map((r) => [...r]),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
  worksheet['!cols'] = [
    { wch: 10 },
    { wch: 16 },
    { wch: 20 },
    { wch: 26 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 },
    { wch: 14 },
    { wch: 16 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'DanhMucSanPham');
  const out = XLSX.write(workbook, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer | Uint8Array;
  const view = out instanceof Uint8Array ? out : new Uint8Array(out);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  return copy.buffer;
}

function findHeaderRowIndex(matrix: unknown[][]): {
  headerRowIndex: number;
  columnMap: Partial<Record<CanonicalColumnKey, number>>;
  detectedColumns: string[];
} {
  let bestIdx = 0;
  let bestScore = -1;
  let bestMap: Partial<Record<CanonicalColumnKey, number>> = {};
  let bestDetected: string[] = [];

  const scanLimit = Math.min(matrix.length, 6);
  for (let i = 0; i < scanLimit; i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const currentMap: Partial<Record<CanonicalColumnKey, number>> = {};
    const detected: string[] = [];
    let score = 0;

    row.forEach((cell, colIdx) => {
      const canonical = mapHeaderToCanonicalColumn(cell);
      if (canonical && currentMap[canonical] === undefined) {
        currentMap[canonical] = colIdx;
        detected.push(normalizeCellText(cell));
        score +=
          canonical === 'product_code' || canonical === 'product_name' ? 3 : 1;
      }
    });

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
      bestMap = currentMap;
      bestDetected = detected;
    }
  }

  return {
    headerRowIndex: bestIdx,
    columnMap: bestMap,
    detectedColumns: bestDetected,
  };
}

export function parseProductsSpreadsheetBuffer(
  buffer: ArrayBuffer,
  fileName: string = ''
): ParsedProductWorkbookResult {
  const lowerName = fileName.trim().toLowerCase();
  let workbook: XLSX.WorkBook;

  if (lowerName.endsWith('.csv')) {
    const decoder = new TextDecoder('utf-8');
    const csvText = decoder.decode(new Uint8Array(buffer)).replace(/^\uFEFF/, '');
    workbook = XLSX.read(csvText, { type: 'string', raw: true });
  } else {
    workbook = XLSX.read(buffer, { type: 'array', codepage: 65001, raw: true });
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      rows: [],
      totalReadRows: 0,
      inFileDuplicateCount: 0,
      inFileDuplicateCodes: [],
      detectedColumns: [],
      missingRequiredColumns: ['Mã hàng', 'Tên hàng'],
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: true,
  });

  if (!Array.isArray(matrix) || matrix.length === 0) {
    return {
      rows: [],
      totalReadRows: 0,
      inFileDuplicateCount: 0,
      inFileDuplicateCodes: [],
      detectedColumns: [],
      missingRequiredColumns: ['Mã hàng', 'Tên hàng'],
    };
  }

  const { headerRowIndex, columnMap, detectedColumns } =
    findHeaderRowIndex(matrix);

  const missingRequiredColumns: string[] = [];
  if (columnMap.product_code === undefined) {
    missingRequiredColumns.push('Mã hàng');
  }
  if (columnMap.product_name === undefined) {
    missingRequiredColumns.push('Tên hàng');
  }

  const readRaw = (row: unknown[], key: CanonicalColumnKey): unknown => {
    const colIdx = columnMap[key];
    if (colIdx === undefined) return '';
    return row[colIdx];
  };

  const readCell = (row: unknown[], key: CanonicalColumnKey): string =>
    normalizeCellText(readRaw(row, key));

  const rawRows: RawImportedProductRow[] = [];
  for (let r = headerRowIndex + 1; r < matrix.length; r++) {
    const rowArr = Array.isArray(matrix[r]) ? matrix[r] : [];
    const line_name = readCell(rowArr, 'line_name');
    const customer_short_name = readCell(rowArr, 'customer_short_name');
    const product_code = normalizeProductCode(readCell(rowArr, 'product_code'));
    const product_name = readCell(rowArr, 'product_name');
    const specification = readCell(rowArr, 'specification');
    const regRaw = readRaw(rowArr, 'registration_date');
    const erpRaw = readRaw(rowArr, 'process_erp_date');
    const priceRaw = readRaw(rowArr, 'unit_price');
    const appliedRaw = readRaw(rowArr, 'price_applied_at');
    const notes = readCell(rowArr, 'notes');

    const hasAnyValue = Boolean(
      line_name ||
        customer_short_name ||
        product_code ||
        product_name ||
        specification ||
        normalizeCellText(regRaw) ||
        normalizeCellText(erpRaw) ||
        normalizeCellText(priceRaw) ||
        normalizeCellText(appliedRaw) ||
        notes
    );
    if (!hasAnyValue) continue;

    const parsedReg = parseSpreadsheetDateCell(regRaw);
    const parsedErp = parseSpreadsheetDateCell(erpRaw);
    const parsedPrice = parseSpreadsheetPriceCell(priceRaw);
    const parsedApplied = parseSpreadsheetDateCell(appliedRaw);

    rawRows.push({
      rowNumber: r + 1,
      line_name,
      customer_short_name,
      product_code,
      product_name,
      specification,
      registration_date: parsedReg.iso,
      registration_date_invalid: parsedReg.invalid,
      process_erp_date: parsedErp.iso,
      process_erp_date_invalid: parsedErp.invalid,
      unit_price: parsedPrice.value,
      unit_price_invalid: parsedPrice.invalid,
      price_applied_at: parsedApplied.iso,
      price_applied_at_invalid: parsedApplied.invalid,
      notes,
    });
  }

  const deduped = deduplicateImportedProductRows(rawRows);

  return {
    rows: deduped.rows,
    totalReadRows: deduped.totalReadRows,
    inFileDuplicateCount: deduped.inFileDuplicateCount,
    inFileDuplicateCodes: deduped.inFileDuplicateCodes,
    detectedColumns,
    missingRequiredColumns,
  };
}

export function validateImportedProductRows(
  rawRows: RawImportedProductRow[],
  context: {
    existingProducts: StProduct[];
    lines: StLine[];
    customers: StCustomer[];
  }
): StProductImportPreviewRow[] {
  const canonicalLines = context.lines.map((l) => l.name);
  const canonicalCustomers = context.customers.map((c) => c.short_name);

  const existingByCode = new Map<string, StProduct>();
  for (const p of context.existingProducts) {
    const codeKey = normalizeProductCode(p.product_code);
    if (codeKey && !existingByCode.has(codeKey)) {
      existingByCode.set(codeKey, p);
    }
  }

  return rawRows.map((row) => {
    const line_name = normalizeCatalogToken(row.line_name, canonicalLines);
    const customer_short_name = normalizeCatalogToken(
      row.customer_short_name,
      canonicalCustomers
    );
    const product_code = normalizeProductCode(row.product_code);
    const product_name = normalizeCellText(row.product_name);
    const specification = normalizeCellText(row.specification);
    const notes = normalizeCellText(row.notes);
    const effective_registration_date = resolveImportedProductRegistrationDateIso({
      registration_date: row.registration_date,
      process_erp_date: row.process_erp_date,
    });
    const hasProgressData = hasProgressFieldsInRow({
      process_erp_date: row.process_erp_date,
      unit_price: row.unit_price,
      price_applied_at: row.price_applied_at,
    });

    const validationErrors: string[] = [];
    if (!product_code && !product_name) {
      validationErrors.push('Thiếu Mã hàng và Tên hàng');
    } else if (!product_code) {
      validationErrors.push('Thiếu Mã hàng');
    } else if (!product_name) {
      validationErrors.push('Thiếu Tên hàng');
    }

    if (row.registration_date_invalid) {
      validationErrors.push('Ngày đăng ký không đúng định dạng dd/mm/yyyy');
    }
    if (row.process_erp_date_invalid) {
      validationErrors.push('Ngày tạo quy trình không đúng định dạng dd/mm/yyyy');
    }
    if (row.unit_price_invalid) {
      validationErrors.push('Đơn giá không hợp lệ');
    }
    if (row.price_applied_at_invalid) {
      validationErrors.push('Ngày áp dụng không đúng định dạng dd/mm/yyyy');
    }

    if (validationErrors.length > 0) {
      return {
        ...row,
        line_name,
        customer_short_name,
        product_code,
        product_name,
        specification,
        notes,
        effective_registration_date,
        hasProgressData,
        status: 'error',
        errorReason: validationErrors.join('; '),
        existingProduct: null,
      };
    }

    const existing = existingByCode.get(product_code) || null;
    if (existing) {
      return {
        ...row,
        line_name,
        customer_short_name,
        product_code,
        product_name,
        specification,
        notes,
        effective_registration_date,
        hasProgressData,
        status: 'duplicate',
        errorReason: `Mã hàng "${existing.product_code}" đã tồn tại`,
        existingProduct: existing,
      };
    }

    return {
      ...row,
      line_name,
      customer_short_name,
      product_code,
      product_name,
      specification,
      notes,
      effective_registration_date,
      hasProgressData,
      status: 'valid',
      errorReason: null,
      existingProduct: null,
    };
  });
}

export function summarizeImportPreview(
  rows: StProductImportPreviewRow[],
  duplicateMode: StImportDuplicateMode
): StProductImportSummary {
  let validCount = 0;
  let duplicateCount = 0;
  let errorCount = 0;
  let progressSyncCount = 0;

  for (const r of rows) {
    if (r.status === 'valid') {
      validCount += 1;
      if (r.hasProgressData) progressSyncCount += 1;
    } else if (r.status === 'duplicate') {
      duplicateCount += 1;
      if (duplicateMode === 'overwrite' && r.hasProgressData) {
        progressSyncCount += 1;
      }
    } else {
      errorCount += 1;
    }
  }

  const willInsertCount = validCount;
  const willUpdateCount = duplicateMode === 'overwrite' ? duplicateCount : 0;

  return {
    total: rows.length,
    validCount,
    duplicateCount,
    errorCount,
    willInsertCount,
    willUpdateCount,
    actionableCount: willInsertCount + willUpdateCount,
    progressSyncCount,
  };
}
