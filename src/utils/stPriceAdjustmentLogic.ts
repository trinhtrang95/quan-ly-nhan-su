import * as XLSX from 'xlsx';
import {
  buildCatalogLookupIndex,
  CatalogLookupIndex,
  computePriceChangeRatePercent,
  findCatalogProductMatch,
  getAdjustmentYearMonth,
  normalizeAdjustmentVersion,
  normalizeExactProductCode,
  normalizeProductCodeForLookup,
  normalizeStPriceAdjustmentCategory,
  roundAdjustmentPrice,
  roundAdjustmentRate,
  roundUp2,
  StPriceAdjustment,
} from './stPriceAdjustmentsLogic';

export { roundUp2 };
import {
  getLocalIsoDateToday,
  shiftIsoDateByDays,
  StNewProductStatus,
  StProduct,
  toIsoDateOnly,
} from './stWorkLogic';

export type PriceAdjustmentImportDedupeMode = 'per_version' | 'per_product';

export type PriceAdjustmentImportMode = 'file1_only' | 'file2_only' | 'both';

export interface File1VersionEntry {
  rowNumber: number;
  customerFromFile: string;
  productNameFromFile: string;
  productCode: string;
  specFromFile: string;
  version: string;
  versionNum: number;
  createdDate: string | null;
  appliedDate: string;
  registeredBy: string | null;
  confirmedDate: string | null;
  confirmedBy: string | null;
}

export interface File2DetailRow {
  rowNumber: number;
  customerFromFile: string;
  productNameFromFile: string;
  productCode: string;
  specFromFile: string;
  version: string;
  versionNum: number;
  appliedDate: string | null;
  stageKey: string;
  stageRaw: string;
  workingCondition: string;
  price: number;
  stAuto: string;
  stManual: string;
}

export interface ParsedFile1WorkbookResult {
  rows: File1VersionEntry[];
  totalDataRows: number;
  skippedA1Count: number;
  outOfRangeCount: number;
  invalidDateCount: number;
  dedupedRemovedCount: number;
  detectedColumns: string[];
  missingRequiredColumns: string[];
}

export interface ParsedFile2WorkbookResult {
  rows: File2DetailRow[];
  totalDataRows: number;
  headerRowIndex: number;
  hasAppliedDateColumn: boolean;
  detectedColumns: string[];
  missingRequiredColumns: string[];
}

export interface PriceAdjustmentPreviewItem {
  key: string; // `${product_code}::${version}`
  productCode: string;
  line: string;
  customer: string;
  productName: string;
  spec: string;
  version: string;
  versionNum: number;
  appliedDate: string;
  reportMonth: number;
  reportYear: number;
  oldPrice: number;
  newPrice: number;
  changeRate: number;
  changeCategory: string;
  changeContent: string;
  registeredBy: string | null;
  confirmedDate: string | null;
  confirmedBy: string | null;
  oldPriceSourceLabel: string;
  importAction: 'insert' | 'update' | 'skip_existing';
  importMode: PriceAdjustmentImportMode;
  defaultSelected: boolean;
  existsInDb: boolean;
  isBaselineA1: boolean;
  waitingForFile2: boolean;
  preservedExistingPrices: boolean;
  preservedExistingMetadata: boolean;
  missingOldPrice: boolean;
  notInCatalog: boolean;
  missingFile2Detail: boolean;
  stageGroupCount: number;
}

export interface PriceAdjustmentImportSummary {
  importMode: PriceAdjustmentImportMode;
  totalApplicableCount: number;
  insertCount: number;
  insertA1Count: number;
  insertA2PlusCount: number;
  skippedExistingCount: number;
  updateCount: number;
  waitingForFile2Count: number;
  smartMergedCount: number;
  missingOldPriceCount: number;
  notInCatalogCount: number;
  missingFile2DetailCount: number;
  skippedA1Count: number;
  outOfRangeCount: number;
  invalidDateCount: number;
  dedupedRemovedCount: number;
}

export interface PriceAdjustmentImportAnalysisResult {
  importMode: PriceAdjustmentImportMode;
  items: PriceAdjustmentPreviewItem[];
  summary: PriceAdjustmentImportSummary;
  file1Meta: ParsedFile1WorkbookResult | null;
  file2Meta: ParsedFile2WorkbookResult | null;
}

export interface SmartMergeUpsertInput {
  line: string;
  customer: string;
  product_name: string;
  product_code: string;
  spec: string;
  version: string;
  change_category: string;
  change_content: string;
  applied_date: string;
  old_price: number;
  new_price: number;
  registered_by?: string | null;
  confirmed_date?: string | null;
  confirmed_by?: string | null;
}

function stripVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function normalizeAdjustmentHeaderKey(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!s) return '';
  return stripVietnamese(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Chuẩn hóa ngày từ Excel: hỗ trợ chuỗi DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, Date object và Excel serial number.
 */
export function parseAdjustmentExcelDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw <= 0 || raw > 2958465) return null;
    const parsed = XLSX.SSF?.parse_date_code?.(raw);
    if (parsed && isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  if (/^\d{4,6}(\.\d+)?$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 10000 && serial < 2958465) {
      return parseAdjustmentExcelDate(serial);
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (with optional time suffix)
  const dmyMatch = trimmed.match(
    /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s.*)?$/
  );
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  // YYYY-MM-DD or YYYY/MM/DD (with optional ISO time)
  const ymdMatch = trimmed.match(
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/
  );
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  return null;
}

export function parseAdjustmentExcelNumber(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const s = String(raw).trim();
  if (!s) return 0;
  // Remove spaces and currency symbols; support comma thousands (e.g. 1,250.50)
  let cleaned = s.replace(/\s+/g, '').replace(/[^0-9,.-]/g, '');
  if (!cleaned) return 0;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // 1,234.56 -> remove comma
    if (cleaned.lastIndexOf('.') > cleaned.lastIndexOf(',')) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      // 1.234,56 -> Vietnamese decimal format
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    }
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 4) {
      cleaned = cleaned.replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function getCurrentLocalWeekRange(referenceDate: Date = new Date()): {
  fromDate: string;
  toDate: string;
} {
  const todayIso = getLocalIsoDateToday(referenceDate);
  const [y, m, d] = todayIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun, 1=Mon
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const fromDate = shiftIsoDateByDays(todayIso, offsetToMonday);
  const toDate = shiftIsoDateByDays(fromDate, 6);
  return { fromDate, toDate };
}

type File1ColKey =
  | 'customer'
  | 'productName'
  | 'productCode'
  | 'spec'
  | 'version'
  | 'createdDate'
  | 'appliedDate'
  | 'registeredBy'
  | 'confirmedDate'
  | 'confirmedBy';

const FILE1_HEADER_ALIASES: Record<string, File1ColKey> = {
  khachhang: 'customer',
  customer: 'customer',
  tenkhachhang: 'customer',

  tenhang: 'productName',
  tensanpham: 'productName',
  productname: 'productName',

  mahang: 'productCode',
  masanpham: 'productCode',
  masp: 'productCode',
  productcode: 'productCode',

  quycach: 'spec',
  spec: 'spec',
  specification: 'spec',

  phienban: 'version',
  version: 'version',
  ver: 'version',

  ngaylap: 'createdDate',
  ngaytao: 'createdDate',
  createddate: 'createdDate',

  ngaybatdauapdung: 'appliedDate',
  ngayapdung: 'appliedDate',
  applieddate: 'appliedDate',

  nguoidangky: 'registeredBy',
  nguoitao: 'registeredBy',
  registeredby: 'registeredBy',

  ngayxacnhan: 'confirmedDate',
  confirmeddate: 'confirmedDate',

  nguoixacnhan: 'confirmedBy',
  confirmedby: 'confirmedBy',
};

type File2ColKey =
  | 'customer'
  | 'productName'
  | 'productCode'
  | 'spec'
  | 'version'
  | 'appliedDate'
  | 'stageType'
  | 'stage'
  | 'workingCondition'
  | 'workerCount'
  | 'standardTime'
  | 'price'
  | 'stDetail'
  | 'stAuto'
  | 'stManual'
  | 'productQty';

const FILE2_HEADER_ALIASES: Record<string, File2ColKey> = {
  khachhang: 'customer',
  customer: 'customer',

  tenhang: 'productName',
  productname: 'productName',

  mahang: 'productCode',
  productcode: 'productCode',

  quycach: 'spec',
  spec: 'spec',

  phienban: 'version',
  version: 'version',

  ngaybatdauapdung: 'appliedDate',
  ngayapdung: 'appliedDate',
  applieddate: 'appliedDate',

  loaicongdoan: 'stageType',
  stagetype: 'stageType',

  congdoan: 'stage',
  stage: 'stage',
  processstage: 'stage',

  dieukienlamviec: 'workingCondition',
  workingcondition: 'workingCondition',

  songuoi: 'workerCount',
  workercount: 'workerCount',

  thoigiantc: 'standardTime',
  standardtime: 'standardTime',

  gia: 'price',
  dongia: 'price',
  price: 'price',

  stchitiet: 'stDetail',
  stdetail: 'stDetail',

  stauto: 'stAuto',
  auto: 'stAuto',

  stmanual: 'stManual',
  manual: 'stManual',

  sosanpham: 'productQty',
  productqty: 'productQty',
};

function readFirstWorksheetMatrix(arrayBuffer: ArrayBuffer): unknown[][] {
  const wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel không có sheet dữ liệu nào.');
  }
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    throw new Error('Không thể đọc nội dung sheet đầu tiên.');
  }
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });
}

function isRowEmpty(row: unknown[]): boolean {
  return !row || row.every((cell) => String(cell ?? '').trim() === '');
}

/**
 * Đọc File 1 (Danh sách phiên bản & ngày áp dụng) — dòng tiêu đề ở Hàng 1.
 */
export function parseFile1VersionsMatrix(
  matrix: unknown[][],
  options: {
    fromDate?: string;
    toDate?: string;
    dedupeMode?: PriceAdjustmentImportDedupeMode;
  } = {}
): ParsedFile1WorkbookResult {
  const cleanFromDate = (options.fromDate ?? '').trim();
  const cleanToDate = (options.toDate ?? '').trim();
  const dedupeMode: PriceAdjustmentImportDedupeMode =
    options.dedupeMode ?? 'per_version';
  const headerRow = matrix[0] || [];
  const colIndexByKey = new Map<File1ColKey, number>();
  const detectedColumns: string[] = [];

  headerRow.forEach((rawHeader, idx) => {
    const label = String(rawHeader ?? '').trim();
    if (label) detectedColumns.push(label);
    const norm = normalizeAdjustmentHeaderKey(label);
    const mapped = FILE1_HEADER_ALIASES[norm];
    if (mapped && !colIndexByKey.has(mapped)) {
      colIndexByKey.set(mapped, idx);
    }
  });

  const required: Array<{ key: File1ColKey; label: string }> = [
    { key: 'productCode', label: 'Mã Hàng' },
    { key: 'version', label: 'Phiên bản' },
    { key: 'appliedDate', label: 'Ngày bắt đầu áp dụng' },
  ];
  const missingRequiredColumns = required
    .filter((r) => !colIndexByKey.has(r.key))
    .map((r) => r.label);

  if (missingRequiredColumns.length > 0) {
    return {
      rows: [],
      totalDataRows: Math.max(0, matrix.length - 1),
      skippedA1Count: 0,
      outOfRangeCount: 0,
      invalidDateCount: 0,
      dedupedRemovedCount: 0,
      detectedColumns,
      missingRequiredColumns,
    };
  }

  const getCell = (row: unknown[], key: File1ColKey): unknown => {
    const idx = colIndexByKey.get(key);
    return idx === undefined ? '' : row[idx];
  };

  let totalDataRows = 0;
  let skippedA1Count = 0;
  let outOfRangeCount = 0;
  let invalidDateCount = 0;
  const filtered: File1VersionEntry[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (isRowEmpty(row)) continue;

    const productCode = normalizeExactProductCode(getCell(row, 'productCode'));
    const rawVersion = getCell(row, 'version');
    const { version, versionNum } = normalizeAdjustmentVersion(rawVersion);
    if (!productCode && !version) continue;

    totalDataRows += 1;
    if (!productCode) continue;

    if (!version || versionNum < 2) {
      skippedA1Count += 1;
      continue;
    }

    const rawAppliedCell = getCell(row, 'appliedDate');
    const createdDate = parseAdjustmentExcelDate(getCell(row, 'createdDate'));
    const appliedDate =
      parseAdjustmentExcelDate(rawAppliedCell) ||
      (String(rawAppliedCell ?? '').trim() === '' ? createdDate : null);
    if (!appliedDate) {
      invalidDateCount += 1;
      continue;
    }

    if (
      (cleanFromDate && appliedDate < cleanFromDate) ||
      (cleanToDate && appliedDate > cleanToDate)
    ) {
      outOfRangeCount += 1;
      continue;
    }
    const confirmedDate = parseAdjustmentExcelDate(
      getCell(row, 'confirmedDate')
    );
    const registeredByRaw = String(getCell(row, 'registeredBy') ?? '').trim();
    const confirmedByRaw = String(getCell(row, 'confirmedBy') ?? '').trim();

    filtered.push({
      rowNumber: i + 1,
      customerFromFile: String(getCell(row, 'customer') ?? '').trim(),
      productNameFromFile: String(getCell(row, 'productName') ?? '').trim(),
      productCode,
      specFromFile: String(getCell(row, 'spec') ?? '').trim(),
      version,
      versionNum,
      createdDate,
      appliedDate,
      registeredBy: registeredByRaw || null,
      confirmedDate,
      confirmedBy: confirmedByRaw || null,
    });
  }

  // Khử trùng trong kỳ lọc
  const dedupMap = new Map<string, File1VersionEntry>();
  const shouldReplace = (
    currentBest: File1VersionEntry,
    candidate: File1VersionEntry
  ): boolean => {
    if (candidate.appliedDate !== currentBest.appliedDate) {
      return candidate.appliedDate > currentBest.appliedDate;
    }
    if (candidate.versionNum !== currentBest.versionNum) {
      return candidate.versionNum > currentBest.versionNum;
    }
    return candidate.rowNumber > currentBest.rowNumber;
  };

  for (const item of filtered) {
    const key =
      dedupeMode === 'per_product'
        ? item.productCode
        : `${item.productCode}::${item.version}`;
    const existing = dedupMap.get(key);
    if (!existing || shouldReplace(existing, item)) {
      dedupMap.set(key, item);
    }
  }

  const dedupedRows = Array.from(dedupMap.values());
  const dedupedRemovedCount = filtered.length - dedupedRows.length;

  return {
    rows: dedupedRows,
    totalDataRows,
    skippedA1Count,
    outOfRangeCount,
    invalidDateCount,
    dedupedRemovedCount,
    detectedColumns,
    missingRequiredColumns: [],
  };
}

export function parseFile1VersionsWorkbook(
  arrayBuffer: ArrayBuffer,
  options: {
    fromDate?: string;
    toDate?: string;
    dedupeMode?: PriceAdjustmentImportDedupeMode;
  } = {}
): ParsedFile1WorkbookResult {
  const matrix = readFirstWorksheetMatrix(arrayBuffer);
  return parseFile1VersionsMatrix(matrix, options);
}

/**
 * Tìm dòng header thực tế của File 2 (mặc định ở Hàng 2 do Hàng 1 là tiêu đề lớn "Trạng thái đơn giá tiêu chuẩn chi tiết").
 */
function findFile2HeaderRowIndex(matrix: unknown[][]): number {
  const candidateOrder = [1, 0, 2, 3, 4];
  let bestIdx = 1;
  let bestScore = -1;

  for (const idx of candidateOrder) {
    const row = matrix[idx];
    if (!row || row.length === 0) continue;
    let matches = 0;
    const matchedKeys = new Set<File2ColKey>();
    for (const cell of row) {
      const norm = normalizeAdjustmentHeaderKey(cell);
      const mapped = FILE2_HEADER_ALIASES[norm];
      if (mapped && !matchedKeys.has(mapped)) {
        matchedKeys.add(mapped);
        matches += 1;
      }
    }
    if (
      matchedKeys.has('productCode') &&
      matchedKeys.has('version') &&
      matchedKeys.has('price') &&
      matches > bestScore
    ) {
      bestScore = matches;
      bestIdx = idx;
      if (idx === 1 && matches >= 6) {
        return 1;
      }
    }
  }
  return bestIdx;
}

/**
 * Đọc File 2 ("Trạng thái đơn giá tiêu chuẩn chi tiết") — dòng tên cột thực tế nằm ở Hàng 2.
 */
export function parseFile2DetailsMatrix(
  matrix: unknown[][]
): ParsedFile2WorkbookResult {
  const headerRowIndex = findFile2HeaderRowIndex(matrix);
  const headerRow = matrix[headerRowIndex] || [];
  const colIndexByKey = new Map<File2ColKey, number>();
  const detectedColumns: string[] = [];

  headerRow.forEach((rawHeader, idx) => {
    const label = String(rawHeader ?? '').trim();
    if (label) detectedColumns.push(label);
    const norm = normalizeAdjustmentHeaderKey(label);
    const mapped = FILE2_HEADER_ALIASES[norm];
    if (mapped && !colIndexByKey.has(mapped)) {
      colIndexByKey.set(mapped, idx);
    }
  });

  const required: Array<{ key: File2ColKey; label: string }> = [
    { key: 'productCode', label: 'Mã Hàng' },
    { key: 'version', label: 'Phiên bản' },
    { key: 'stage', label: 'Công đoạn' },
    { key: 'price', label: 'Giá' },
  ];
  const missingRequiredColumns = required
    .filter((r) => !colIndexByKey.has(r.key))
    .map((r) => r.label);

  if (missingRequiredColumns.length > 0) {
    return {
      rows: [],
      totalDataRows: Math.max(0, matrix.length - headerRowIndex - 1),
      headerRowIndex,
      hasAppliedDateColumn: colIndexByKey.has('appliedDate'),
      detectedColumns,
      missingRequiredColumns,
    };
  }

  const getCell = (row: unknown[], key: File2ColKey): unknown => {
    const idx = colIndexByKey.get(key);
    return idx === undefined ? '' : row[idx];
  };

  const rows: File2DetailRow[] = [];
  let totalDataRows = 0;

  for (let i = headerRowIndex + 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (isRowEmpty(row)) continue;

    const productCode = normalizeExactProductCode(getCell(row, 'productCode'));
    const { version, versionNum } = normalizeAdjustmentVersion(
      getCell(row, 'version')
    );
    if (!productCode || !version) continue;

    totalDataRows += 1;
    const customerFromFile = String(getCell(row, 'customer') ?? '').trim();
    const productNameFromFile = String(getCell(row, 'productName') ?? '').trim();
    const specFromFile = String(getCell(row, 'spec') ?? '').trim();
    const appliedDate = parseAdjustmentExcelDate(getCell(row, 'appliedDate'));
    const stageRaw = String(getCell(row, 'stage') ?? '').trim();
    const stageKey = stageRaw.trim().toLowerCase();
    const workingCondition = String(
      getCell(row, 'workingCondition') ?? ''
    ).trim();
    const price = parseAdjustmentExcelNumber(getCell(row, 'price'));
    const stAuto = String(getCell(row, 'stAuto') ?? '').trim();
    const stManual = String(getCell(row, 'stManual') ?? '').trim();

    rows.push({
      rowNumber: i + 1,
      customerFromFile,
      productNameFromFile,
      productCode,
      specFromFile,
      version,
      versionNum,
      appliedDate,
      stageKey,
      stageRaw,
      workingCondition,
      price,
      stAuto,
      stManual,
    });
  }

  return {
    rows,
    totalDataRows,
    headerRowIndex,
    hasAppliedDateColumn: colIndexByKey.has('appliedDate'),
    detectedColumns,
    missingRequiredColumns: [],
  };
}

export function parseFile2DetailsWorkbook(
  arrayBuffer: ArrayBuffer
): ParsedFile2WorkbookResult {
  const matrix = readFirstWorksheetMatrix(arrayBuffer);
  return parseFile2DetailsMatrix(matrix);
}

function containsYesFlag(value: string): boolean {
  return value.trim().toUpperCase().includes('YES');
}

/**
 * Tính `new_price` cho một cặp (Mã Hàng + Phiên bản) từ các dòng chi tiết File 2:
 * - Gom nhóm theo `Mã Hàng + Phiên bản + Công đoạn` (`trim().toLowerCase()`, không phân biệt Điều kiện làm việc).
 * - Nhóm có 1 dòng -> cộng trực tiếp cột `Giá`.
 * - Nhóm có >= 2 dòng -> nếu có ít nhất 1 dòng `ST Auto` chứa "YES" thì chỉ cộng các dòng `ST Auto` chứa "YES"; ngược lại chỉ cộng các dòng `ST Manual` chứa "YES".
 * - Cộng số thực rồi làm tròn `new_price` về 2 chữ số thập phân.
 */
export function computeNewPriceFromFile2Group(
  detailRows: ReadonlyArray<File2DetailRow>
): { newPrice: number; stageGroupCount: number; hasDetails: boolean } {
  if (detailRows.length === 0) {
    return { newPrice: 0, stageGroupCount: 0, hasDetails: false };
  }

  const byStage = new Map<string, File2DetailRow[]>();
  for (const row of detailRows) {
    const stageKey = row.stageKey;
    const list = byStage.get(stageKey);
    if (list) {
      list.push(row);
    } else {
      byStage.set(stageKey, [row]);
    }
  }

  let total = 0;
  for (const stageRows of byStage.values()) {
    if (stageRows.length === 1) {
      total += stageRows[0].price;
      continue;
    }

    const hasAutoYes = stageRows.some((r) => containsYesFlag(r.stAuto));
    if (hasAutoYes) {
      for (const r of stageRows) {
        if (containsYesFlag(r.stAuto)) {
          total += r.price;
        }
      }
    } else {
      for (const r of stageRows) {
        if (containsYesFlag(r.stManual)) {
          total += r.price;
        }
      }
    }
  }

  return {
    newPrice: roundAdjustmentPrice(total),
    stageGroupCount: byStage.size,
    hasDetails: true,
  };
}

/**
 * Trích xuất danh sách (Mã Hàng + Phiên bản + Ngày bắt đầu áp dụng) trực tiếp từ File 2:
 * - Bao gồm TẤT CẢ phiên bản hợp lệ (A1, A2, A3, A4...; version_num >= 1).
 */
function buildVersionEntriesFromFile2Rows(params: {
  rows: ReadonlyArray<File2DetailRow>;
  fromDate?: string;
  toDate?: string;
  dedupeMode: PriceAdjustmentImportDedupeMode;
  existingByKey: Map<string, StPriceAdjustment>;
  catalogIndex?: CatalogLookupIndex;
  onlyA1?: boolean;
}): {
  entries: File1VersionEntry[];
  skippedA1Count: number;
  outOfRangeCount: number;
  invalidDateCount: number;
  dedupedRemovedCount: number;
} {
  const { rows, dedupeMode, existingByKey, catalogIndex, onlyA1 } = params;
  const cleanFromDate = (params.fromDate ?? '').trim();
  const cleanToDate = (params.toDate ?? '').trim();

  const groupedByCodeVersion = new Map<string, File2DetailRow[]>();

  for (const row of rows) {
    if (!row.version || row.versionNum < 1) continue;
    if (onlyA1 && row.versionNum !== 1) continue;
    const key = `${row.productCode}::${row.version}`;
    const bucket = groupedByCodeVersion.get(key);
    if (bucket) bucket.push(row);
    else groupedByCodeVersion.set(key, [row]);
  }

  let outOfRangeCount = 0;
  let invalidDateCount = 0;
  const candidates: File1VersionEntry[] = [];

  for (const [key, groupRows] of groupedByCodeVersion.entries()) {
    const first = groupRows[0];
    const existing = existingByKey.get(key);
    const appliedFromRows =
      groupRows.find((r) => Boolean(r.appliedDate))?.appliedDate || null;
    const catalogMatch =
      !appliedFromRows && !existing?.applied_date && catalogIndex
        ? findCatalogProductMatch(catalogIndex, first.productCode)
        : null;
    const resolvedAppliedDate =
      appliedFromRows ||
      existing?.applied_date ||
      (first.versionNum === 1
        ? catalogMatch?.baselineDate || getLocalIsoDateToday()
        : null);

    if (!resolvedAppliedDate) {
      invalidDateCount += 1;
      continue;
    }

    if (
      (cleanFromDate && resolvedAppliedDate < cleanFromDate) ||
      (cleanToDate && resolvedAppliedDate > cleanToDate)
    ) {
      outOfRangeCount += 1;
      continue;
    }

    const customerFromFile =
      groupRows.find((r) => Boolean(r.customerFromFile))?.customerFromFile || '';
    const productNameFromFile =
      groupRows.find((r) => Boolean(r.productNameFromFile))
        ?.productNameFromFile || '';
    const specFromFile =
      groupRows.find((r) => Boolean(r.specFromFile))?.specFromFile || '';

    candidates.push({
      rowNumber: first.rowNumber,
      customerFromFile,
      productNameFromFile,
      productCode: first.productCode,
      specFromFile,
      version: first.version,
      versionNum: first.versionNum,
      createdDate: null,
      appliedDate: resolvedAppliedDate,
      registeredBy: null,
      confirmedDate: null,
      confirmedBy: null,
    });
  }

  const dedupMap = new Map<string, File1VersionEntry>();
  const shouldReplace = (
    currentBest: File1VersionEntry,
    candidate: File1VersionEntry
  ): boolean => {
    if (candidate.appliedDate !== currentBest.appliedDate) {
      return candidate.appliedDate > currentBest.appliedDate;
    }
    if (candidate.versionNum !== currentBest.versionNum) {
      return candidate.versionNum > currentBest.versionNum;
    }
    return candidate.rowNumber > currentBest.rowNumber;
  };

  for (const item of candidates) {
    const key =
      dedupeMode === 'per_product'
        ? item.productCode
        : `${item.productCode}::${item.version}`;
    const existing = dedupMap.get(key);
    if (!existing || shouldReplace(existing, item)) {
      dedupMap.set(key, item);
    }
  }

  const entries = Array.from(dedupMap.values());
  return {
    entries,
    skippedA1Count: 0,
    outOfRangeCount,
    invalidDateCount,
    dedupedRemovedCount: candidates.length - entries.length,
  };
}

/**
 * Tổng hợp & đối chiếu dữ liệu từ 1 hoặc 2 file Excel (File 1, File 2, hoặc cả 2), Danh mục sản phẩm (`st_products`) và lịch sử `st_price_adjustments`:
 * - Kịch bản A (chỉ File 1): tạo Preview với new_price = 0, trạng thái Chờ File 2 (hoặc giữ nguyên giá File 2 nếu đã tồn tại trong DB).
 * - Kịch bản B (chỉ File 2): tự trích xuất (Mã Hàng + Phiên bản + Ngày bắt đầu áp dụng) từ File 2, tính new_price, giữ thông tin File 1 sẵn có nếu trùng key.
 * - Kịch bản C (cả 2 file): hợp nhất File 1 + File 2 theo (Mã Hàng + Phiên bản).
 */
export function analyzePriceAdjustmentImportMatrices(params: {
  file1Matrix?: unknown[][] | null;
  file2Matrix?: unknown[][] | null;
  fromDate?: string;
  toDate?: string;
  dedupeMode?: PriceAdjustmentImportDedupeMode;
  products: ReadonlyArray<StProduct>;
  newProductStatuses?: ReadonlyArray<StNewProductStatus>;
  existingAdjustments: ReadonlyArray<StPriceAdjustment>;
  defaultCategory?: string;
}): PriceAdjustmentImportAnalysisResult {
  const hasFile1 = Boolean(params.file1Matrix && params.file1Matrix.length > 0);
  const hasFile2 = Boolean(params.file2Matrix && params.file2Matrix.length > 0);

  if (!hasFile1 && !hasFile2) {
    throw new Error('Vui lòng tải lên ít nhất 1 file Excel (File 1 hoặc File 2).');
  }

  const cleanFromDate = (params.fromDate ?? '').trim();
  const cleanToDate = (params.toDate ?? '').trim();
  const importMode: PriceAdjustmentImportMode =
    hasFile1 && hasFile2 ? 'both' : hasFile1 ? 'file1_only' : 'file2_only';
  const dedupeMode: PriceAdjustmentImportDedupeMode =
    params.dedupeMode ?? 'per_version';

  const file1Meta = hasFile1
    ? parseFile1VersionsMatrix(params.file1Matrix!, {
        fromDate: cleanFromDate,
        toDate: cleanToDate,
        dedupeMode,
      })
    : null;

  const file2Meta = hasFile2
    ? parseFile2DetailsMatrix(params.file2Matrix!)
    : null;

  const emptySummary: PriceAdjustmentImportSummary = {
    importMode,
    totalApplicableCount: 0,
    insertCount: 0,
    insertA1Count: 0,
    insertA2PlusCount: 0,
    skippedExistingCount: 0,
    updateCount: 0,
    waitingForFile2Count: 0,
    smartMergedCount: 0,
    missingOldPriceCount: 0,
    notInCatalogCount: 0,
    missingFile2DetailCount: 0,
    skippedA1Count: file1Meta?.skippedA1Count ?? 0,
    outOfRangeCount: file1Meta?.outOfRangeCount ?? 0,
    invalidDateCount: file1Meta?.invalidDateCount ?? 0,
    dedupedRemovedCount: file1Meta?.dedupedRemovedCount ?? 0,
  };

  if (
    (file1Meta && file1Meta.missingRequiredColumns.length > 0) ||
    (file2Meta && file2Meta.missingRequiredColumns.length > 0)
  ) {
    return {
      importMode,
      items: [],
      summary: emptySummary,
      file1Meta,
      file2Meta,
    };
  }

  const catalogIndex: CatalogLookupIndex = buildCatalogLookupIndex(
    params.products,
    params.newProductStatuses ?? []
  );

  // Gom nhóm các dòng File 2 theo `${productCode}::${version}`
  const file2ByCodeVersion = new Map<string, File2DetailRow[]>();
  if (file2Meta) {
    for (const row of file2Meta.rows) {
      const key = `${row.productCode}::${row.version}`;
      const bucket = file2ByCodeVersion.get(key);
      if (bucket) bucket.push(row);
      else file2ByCodeVersion.set(key, [row]);
    }
  }

  // Index dữ liệu đã lưu trên Supabase / localStorage để check Insert vs Update, Smart Merge và tìm old_price
  const existingByKey = new Map<string, StPriceAdjustment>();
  const existingByExactCode = new Map<string, StPriceAdjustment[]>();
  const existingByLookupCode = new Map<string, StPriceAdjustment[]>();

  for (const adj of params.existingAdjustments) {
    const exactCode = normalizeExactProductCode(adj.product_code);
    const { version } = normalizeAdjustmentVersion(adj.version);
    const key = `${exactCode}::${version}`;
    existingByKey.set(key, adj);

    const exactArr = existingByExactCode.get(exactCode);
    if (exactArr) exactArr.push(adj);
    else existingByExactCode.set(exactCode, [adj]);

    const lookupCode = normalizeProductCodeForLookup(exactCode);
    if (lookupCode) {
      const lookupArr = existingByLookupCode.get(lookupCode);
      if (lookupArr) lookupArr.push(adj);
      else existingByLookupCode.set(lookupCode, [adj]);
    }
  }

  let versionEntries: File1VersionEntry[] = [];
  let skippedA1Count = 0;
  let outOfRangeCount = 0;
  let invalidDateCount = 0;
  let dedupedRemovedCount = 0;

  if (file1Meta && file2Meta) {
    versionEntries = file1Meta.rows.slice();
    skippedA1Count = file1Meta.skippedA1Count;
    outOfRangeCount = file1Meta.outOfRangeCount;
    invalidDateCount = file1Meta.invalidDateCount;
    dedupedRemovedCount = file1Meta.dedupedRemovedCount;

    // Khi có cả File 1 + File 2: trích xuất thêm các mốc gốc A1 có trong File 2 (nếu File 1 chưa có)
    if (dedupeMode !== 'per_product') {
      const existingFile1Keys = new Set(
        versionEntries.map((r) => `${r.productCode}::${r.version}`)
      );
      const a1FromFile2 = buildVersionEntriesFromFile2Rows({
        rows: file2Meta.rows,
        fromDate: cleanFromDate,
        toDate: cleanToDate,
        dedupeMode: 'per_version',
        existingByKey,
        catalogIndex,
        onlyA1: true,
      });
      for (const a1Entry of a1FromFile2.entries) {
        const a1Key = `${a1Entry.productCode}::${a1Entry.version}`;
        if (!existingFile1Keys.has(a1Key)) {
          versionEntries.push(a1Entry);
          existingFile1Keys.add(a1Key);
        }
      }
    }
  } else if (file1Meta) {
    versionEntries = file1Meta.rows;
    skippedA1Count = file1Meta.skippedA1Count;
    outOfRangeCount = file1Meta.outOfRangeCount;
    invalidDateCount = file1Meta.invalidDateCount;
    dedupedRemovedCount = file1Meta.dedupedRemovedCount;
  } else if (file2Meta) {
    const derived = buildVersionEntriesFromFile2Rows({
      rows: file2Meta.rows,
      fromDate: cleanFromDate,
      toDate: cleanToDate,
      dedupeMode,
      existingByKey,
      catalogIndex,
    });
    versionEntries = derived.entries;
    skippedA1Count = derived.skippedA1Count;
    outOfRangeCount = derived.outOfRangeCount;
    invalidDateCount = derived.invalidDateCount;
    dedupedRemovedCount = derived.dedupedRemovedCount;
  }

  // Sắp xếp tăng dần theo version_num (rồi theo applied_date tăng dần) trước khi tra cứu old_price
  const sortedForLookup = versionEntries.slice().sort((a, b) => {
    if (a.versionNum !== b.versionNum) return a.versionNum - b.versionNum;
    const dateCmp = a.appliedDate.localeCompare(b.appliedDate);
    if (dateCmp !== 0) return dateCmp;
    return a.productCode.localeCompare(b.productCode, 'vi');
  });

  // Lưu tạm kết quả mới tính trong cùng đợt upload để nối chuỗi A12 -> A13 (hỗ trợ cả mã gốc & hậu tố)
  const batchComputedByExactCode = new Map<
    string,
    Array<{ version: string; versionNum: number; newPrice: number }>
  >();
  const batchComputedByLookupCode = new Map<
    string,
    Array<{ version: string; versionNum: number; newPrice: number }>
  >();

  const previewItems: PriceAdjustmentPreviewItem[] = [];
  const defaultCat = normalizeStPriceAdjustmentCategory(
    params.defaultCategory || 'Thay đổi định kỳ'
  );

  for (const entry of sortedForLookup) {
    const key = `${entry.productCode}::${entry.version}`;
    const existingSameKey = existingByKey.get(key);
    const isBaselineA1 = entry.versionNum === 1;
    const isInsertOnlyMode =
      importMode === 'file2_only' || importMode === 'both';

    // Liên kết trực tiếp Danh mục sản phẩm (st_products)
    const catalogMatch = findCatalogProductMatch(
      catalogIndex,
      entry.productCode
    );
    const notInCatalog = !catalogMatch;

    const line =
      catalogMatch?.product.line_name?.trim() ||
      existingSameKey?.line?.trim() ||
      '';
    const customer =
      catalogMatch?.product.customer_short_name?.trim() ||
      entry.customerFromFile ||
      existingSameKey?.customer?.trim() ||
      '';
    const productName =
      catalogMatch?.product.product_name?.trim() ||
      entry.productNameFromFile ||
      existingSameKey?.product_name?.trim() ||
      '';
    const spec =
      catalogMatch?.product.specification?.trim() ||
      entry.specFromFile ||
      existingSameKey?.spec?.trim() ||
      '';

    // Chế độ Insert-Only khi đọc File 2 (file2_only hoặc both):
    // Nếu cặp (product_code, version) đã tồn tại trong DB từ trước -> Bỏ qua hoàn toàn, không ghi đè.
    if (isInsertOnlyMode && existingSameKey) {
      const keptOld = isBaselineA1
        ? 0
        : roundAdjustmentPrice(coerceFiniteNumber(existingSameKey.old_price, 0));
      const keptNew = roundAdjustmentPrice(
        coerceFiniteNumber(existingSameKey.new_price, 0)
      );
      const keptRate = isBaselineA1
        ? 0
        : keptNew <= 0
        ? 0
        : roundAdjustmentRate(computePriceChangeRatePercent(keptOld, keptNew));
      const keptDate =
        toIsoDateOnly(existingSameKey.applied_date) || entry.appliedDate;
      const [yStr, mStr] = keptDate.split('-');
      const reportYear = Number(yStr) || new Date().getFullYear();
      const reportMonth = Number(mStr) || 1;

      previewItems.push({
        key,
        productCode: entry.productCode,
        line,
        customer,
        productName,
        spec,
        version: entry.version,
        versionNum: entry.versionNum,
        appliedDate: keptDate,
        reportMonth,
        reportYear,
        oldPrice: keptOld,
        newPrice: keptNew,
        changeRate: keptRate,
        changeCategory: normalizeStPriceAdjustmentCategory(
          existingSameKey.change_category
        ),
        changeContent: existingSameKey.change_content || '',
        registeredBy: existingSameKey.registered_by,
        confirmedDate: toIsoDateOnly(existingSameKey.confirmed_date) || null,
        confirmedBy: existingSameKey.confirmed_by,
        oldPriceSourceLabel: 'Đã lưu trên hệ thống',
        importAction: 'skip_existing',
        importMode,
        defaultSelected: false,
        existsInDb: true,
        isBaselineA1,
        waitingForFile2: false,
        preservedExistingPrices: true,
        preservedExistingMetadata: true,
        missingOldPrice: false,
        notInCatalog,
        missingFile2Detail: false,
        stageGroupCount: 0,
      });
      continue;
    }

    const importAction: 'insert' | 'update' = existingSameKey
      ? 'update'
      : 'insert';

    const detailRows = hasFile2 ? file2ByCodeVersion.get(key) ?? [] : [];
    const computedF2 = hasFile2
      ? computeNewPriceFromFile2Group(detailRows)
      : { newPrice: 0, stageGroupCount: 0, hasDetails: false };

    let newPrice = computedF2.newPrice;
    const stageGroupCount = computedF2.stageGroupCount;
    let waitingForFile2 = false;
    let preservedExistingPrices = false;
    let preservedExistingMetadata = false;
    let missingFile2Detail = false;

    let oldPrice = 0;
    let missingOldPrice = false;
    let oldPriceSourceLabel = 'Chưa có đơn giá cũ';

    if (
      importMode === 'file1_only' &&
      existingSameKey &&
      existingSameKey.new_price > 0
    ) {
      // Kịch bản Smart Merge: Đã nhập File 2 trước, nay nhập bổ sung File 1 -> Giữ nguyên giá đã tính từ File 2
      preservedExistingPrices = true;
      oldPrice = roundAdjustmentPrice(existingSameKey.old_price);
      newPrice = roundAdjustmentPrice(existingSameKey.new_price);
      missingOldPrice = oldPrice <= 0;
      oldPriceSourceLabel =
        oldPrice > 0 ? 'Giữ giá File 2 sẵn có' : 'Chưa có đơn giá cũ';
    } else if (isBaselineA1) {
      // Mốc gốc A1 từ File 2: old_price = 0, new_price = giá tính từ File 2, change_rate = 0
      oldPrice = 0;
      missingOldPrice = false;
      oldPriceSourceLabel = 'Mốc giá gốc A1';
      missingFile2Detail = !computedF2.hasDetails;
    } else {
      // 1. Tìm phiên bản điều chỉnh liền kề trước đó (version_num nhỏ hơn gần nhất, đã có new_price > 0)
      // Ưu tiên tuyệt đối các bản ghi khớp chính xác product_code; chỉ fallback sang lookupCode (cắt hậu tố công đoạn) khi chưa có bản ghi khớp chính xác.
      const lookupCode = normalizeProductCodeForLookup(entry.productCode);
      const hasDistinctLookup = Boolean(lookupCode && lookupCode !== entry.productCode);

      const exactPriorMap = new Map<
        number,
        { version: string; versionNum: number; newPrice: number; source: string }
      >();
      for (const r of existingByExactCode.get(entry.productCode) ?? []) {
        if (r.version_num < entry.versionNum && r.new_price > 0) {
          exactPriorMap.set(r.version_num, {
            version: r.version,
            versionNum: r.version_num,
            newPrice: roundAdjustmentPrice(r.new_price),
            source: 'hệ thống',
          });
        }
      }
      for (const c of batchComputedByExactCode.get(entry.productCode) ?? []) {
        if (c.versionNum < entry.versionNum && c.newPrice > 0) {
          exactPriorMap.set(c.versionNum, {
            version: c.version,
            versionNum: c.versionNum,
            newPrice: roundAdjustmentPrice(c.newPrice),
            source: 'cùng kỳ import',
          });
        }
      }

      const fallbackPriorMap = new Map<
        number,
        { version: string; versionNum: number; newPrice: number; source: string }
      >();
      if (exactPriorMap.size === 0 && hasDistinctLookup) {
        for (const r of existingByLookupCode.get(lookupCode) ?? []) {
          if (r.version_num < entry.versionNum && r.new_price > 0) {
            fallbackPriorMap.set(r.version_num, {
              version: r.version,
              versionNum: r.version_num,
              newPrice: roundAdjustmentPrice(r.new_price),
              source: 'hệ thống',
            });
          }
        }
        for (const c of batchComputedByLookupCode.get(lookupCode) ?? []) {
          if (c.versionNum < entry.versionNum && c.newPrice > 0) {
            fallbackPriorMap.set(c.versionNum, {
              version: c.version,
              versionNum: c.versionNum,
              newPrice: roundAdjustmentPrice(c.newPrice),
              source: 'cùng kỳ import',
            });
          }
        }
      }

      const activePriorMap =
        exactPriorMap.size > 0 ? exactPriorMap : fallbackPriorMap;
      const sortedPriors = Array.from(activePriorMap.values()).sort(
        (a, b) => b.versionNum - a.versionNum
      );

      // 2. Nếu chưa có bản ghi trước đó, tra cứu giá gốc A1 từ Đơn giá mới / Danh mục sản phẩm hoặc dòng A1 trong File 2
      const file2A1Rows = hasFile2
        ? file2ByCodeVersion.get(`${entry.productCode}::A1`) ??
          (hasDistinctLookup
            ? file2ByCodeVersion.get(`${lookupCode}::A1`) ?? []
            : [])
        : [];
      const computedFile2A1 =
        file2A1Rows.length > 0
          ? computeNewPriceFromFile2Group(file2A1Rows).newPrice
          : 0;

      if (sortedPriors.length > 0) {
        const prior = sortedPriors[0];
        oldPrice = roundAdjustmentPrice(prior.newPrice);
        oldPriceSourceLabel = `${prior.version} (${prior.source})`;
      } else if (
        catalogMatch?.catalogUnitPrice !== null &&
        catalogMatch?.catalogUnitPrice !== undefined &&
        catalogMatch.catalogUnitPrice > 0
      ) {
        oldPrice = roundAdjustmentPrice(catalogMatch.catalogUnitPrice);
        oldPriceSourceLabel = 'A1 (Đơn giá mới)';
        missingOldPrice = false;
      } else if (computedFile2A1 > 0) {
        oldPrice = roundAdjustmentPrice(computedFile2A1);
        oldPriceSourceLabel = 'A1 (File 2)';
        missingOldPrice = false;
      } else {
        oldPrice = 0;
        missingOldPrice = true;
      }

      if (importMode === 'file1_only') {
        newPrice = 0;
        waitingForFile2 = true;
        missingFile2Detail = true;
      } else {
        missingFile2Detail = !computedF2.hasDetails;
      }
    }

    const changeRate =
      isBaselineA1 || newPrice === 0
        ? 0
        : roundAdjustmentRate(computePriceChangeRatePercent(oldPrice, newPrice));

    const effectiveAppliedDate = entry.appliedDate;

    const [yStr, mStr] = effectiveAppliedDate.split('-');
    const reportYear = Number(yStr) || new Date().getFullYear();
    const reportMonth = Number(mStr) || 1;

    const changeCategory = existingSameKey
      ? normalizeStPriceAdjustmentCategory(existingSameKey.change_category)
      : defaultCat;
    const changeContent = existingSameKey?.change_content || '';
    const registeredBy =
      entry.registeredBy ?? existingSameKey?.registered_by ?? null;
    const confirmedDate =
      entry.confirmedDate ?? existingSameKey?.confirmed_date ?? null;
    const confirmedBy =
      entry.confirmedBy ?? existingSameKey?.confirmed_by ?? null;

    previewItems.push({
      key,
      productCode: entry.productCode,
      line,
      customer,
      productName,
      spec,
      version: entry.version,
      versionNum: entry.versionNum,
      appliedDate: effectiveAppliedDate,
      reportMonth,
      reportYear,
      oldPrice,
      newPrice,
      changeRate,
      changeCategory,
      changeContent,
      registeredBy,
      confirmedDate,
      confirmedBy,
      oldPriceSourceLabel,
      importAction,
      importMode,
      defaultSelected: true,
      existsInDb: Boolean(existingSameKey),
      isBaselineA1,
      waitingForFile2,
      preservedExistingPrices,
      preservedExistingMetadata,
      missingOldPrice,
      notInCatalog,
      missingFile2Detail,
      stageGroupCount,
    });

    // Chỉ lưu vào bộ nhớ nối chuỗi trong kỳ khi có newPrice > 0
    if (newPrice > 0) {
      const computedRecord = {
        version: entry.version,
        versionNum: entry.versionNum,
        newPrice,
      };
      const existingBatchArr = batchComputedByExactCode.get(entry.productCode);
      if (existingBatchArr) {
        existingBatchArr.push(computedRecord);
      } else {
        batchComputedByExactCode.set(entry.productCode, [computedRecord]);
      }
      const entryLookupCode = normalizeProductCodeForLookup(entry.productCode);
      if (entryLookupCode) {
        const existingLookupArr = batchComputedByLookupCode.get(entryLookupCode);
        if (existingLookupArr) {
          existingLookupArr.push(computedRecord);
        } else {
          batchComputedByLookupCode.set(entryLookupCode, [computedRecord]);
        }
      }
    }
  }

  // Sắp xếp bảng Preview theo Ngày bắt đầu áp dụng tăng dần -> Mã Hàng tăng dần -> Phiên bản tăng dần
  previewItems.sort((a, b) => {
    const dateCmp = a.appliedDate.localeCompare(b.appliedDate);
    if (dateCmp !== 0) return dateCmp;
    const codeCmp = a.productCode.localeCompare(b.productCode, 'vi');
    if (codeCmp !== 0) return codeCmp;
    return a.versionNum - b.versionNum;
  });

  const insertItems = previewItems.filter((i) => i.importAction === 'insert');
  const summary: PriceAdjustmentImportSummary = {
    importMode,
    totalApplicableCount: previewItems.length,
    insertCount: insertItems.length,
    insertA1Count: insertItems.filter((i) => i.versionNum === 1).length,
    insertA2PlusCount: insertItems.filter((i) => i.versionNum >= 2).length,
    skippedExistingCount: previewItems.filter(
      (i) => i.importAction === 'skip_existing'
    ).length,
    updateCount: previewItems.filter((i) => i.importAction === 'update').length,
    waitingForFile2Count: previewItems.filter((i) => i.waitingForFile2).length,
    smartMergedCount: previewItems.filter(
      (i) =>
        i.importAction !== 'skip_existing' &&
        (i.preservedExistingMetadata || i.preservedExistingPrices)
    ).length,
    missingOldPriceCount: previewItems.filter(
      (i) => i.importAction !== 'skip_existing' && i.missingOldPrice
    ).length,
    notInCatalogCount: previewItems.filter((i) => i.notInCatalog).length,
    missingFile2DetailCount: previewItems.filter(
      (i) => i.importAction !== 'skip_existing' && i.missingFile2Detail
    ).length,
    skippedA1Count,
    outOfRangeCount,
    invalidDateCount,
    dedupedRemovedCount,
  };

  return {
    importMode,
    items: previewItems,
    summary,
    file1Meta,
    file2Meta,
  };
}

export function analyzePriceAdjustmentImportWorkbooks(params: {
  file1Buffer?: ArrayBuffer | null;
  file2Buffer?: ArrayBuffer | null;
  fromDate?: string;
  toDate?: string;
  dedupeMode?: PriceAdjustmentImportDedupeMode;
  products: ReadonlyArray<StProduct>;
  newProductStatuses?: ReadonlyArray<StNewProductStatus>;
  existingAdjustments: ReadonlyArray<StPriceAdjustment>;
  defaultCategory?: string;
}): PriceAdjustmentImportAnalysisResult {
  const file1Matrix = params.file1Buffer
    ? readFirstWorksheetMatrix(params.file1Buffer)
    : null;
  const file2Matrix = params.file2Buffer
    ? readFirstWorksheetMatrix(params.file2Buffer)
    : null;

  return analyzePriceAdjustmentImportMatrices({
    file1Matrix,
    file2Matrix,
    fromDate: params.fromDate ?? '',
    toDate: params.toDate ?? '',
    dedupeMode: params.dedupeMode,
    products: params.products,
    newProductStatuses: params.newProductStatuses,
    existingAdjustments: params.existingAdjustments,
    defaultCategory: params.defaultCategory,
  });
}

/**
 * Tạo payload lưu lên Supabase kèm cơ chế Khớp nối thông minh (Smart Merge):
 * - Nếu đã nhập File 1 trước, nay nhập bổ sung File 2 (`file2_only` + bản ghi sẵn có):
 *   cập nhật `new_price`, `old_price`, `change_rate` (và `applied_date` nếu chưa có),
 *   đồng thời GIỮ NGUYÊN `change_category`, `change_content`, `registered_by`, `confirmed_date`, `confirmed_by`.
 * - Nếu đã nhập File 2 trước, nay nhập bổ sung File 1 (`file1_only` + bản ghi sẵn có có `new_price > 0`):
 *   GIỮ NGUYÊN `new_price`, `old_price`, `change_rate` từ File 2,
 *   chỉ cập nhật bổ sung `registered_by`, `confirmed_date`, `confirmed_by` và `applied_date` từ File 1.
 */
export function buildSmartMergedAdjustmentUpsertInputs(params: {
  previewItems: ReadonlyArray<PriceAdjustmentPreviewItem>;
  existingAdjustments: ReadonlyArray<StPriceAdjustment>;
  importMode: PriceAdjustmentImportMode;
  currentUserName?: string | null;
}): SmartMergeUpsertInput[] {
  const existingByKey = new Map<string, StPriceAdjustment>();
  for (const adj of params.existingAdjustments) {
    const exactCode = normalizeExactProductCode(adj.product_code);
    const { version } = normalizeAdjustmentVersion(adj.version);
    if (exactCode && version) {
      existingByKey.set(`${exactCode}::${version}`, adj);
    }
  }

  return params.previewItems
    .filter((item) => item.importAction !== 'skip_existing')
    .map((item) => {
      const existing = existingByKey.get(item.key);
      const isBaselineA1 = item.versionNum === 1;

      if (
        params.importMode === 'file1_only' &&
        existing &&
        existing.new_price > 0
      ) {
        return {
          line: item.line || existing.line || '',
          customer: item.customer || existing.customer || '',
          product_name: item.productName || existing.product_name || '',
          product_code: item.productCode,
          spec: item.spec || existing.spec || '',
          version: item.version,
          change_category:
            item.changeCategory ||
            normalizeStPriceAdjustmentCategory(existing.change_category),
          change_content:
            item.changeContent.trim() || existing.change_content || '',
          applied_date: item.appliedDate || existing.applied_date,
          old_price: roundAdjustmentPrice(existing.old_price),
          new_price: roundAdjustmentPrice(existing.new_price),
          registered_by:
            item.registeredBy ??
            existing.registered_by ??
            params.currentUserName ??
            null,
          confirmed_date: item.confirmedDate ?? existing.confirmed_date,
          confirmed_by: item.confirmedBy ?? existing.confirmed_by,
        };
      }

      return {
        line: item.line,
        customer: item.customer,
        product_name: item.productName,
        product_code: item.productCode,
        spec: item.spec,
        version: item.version,
        change_category: item.changeCategory,
        change_content: item.changeContent.trim(),
        applied_date: item.appliedDate,
        old_price: isBaselineA1 ? 0 : roundAdjustmentPrice(item.oldPrice),
        new_price: roundAdjustmentPrice(item.newPrice),
        registered_by:
          item.registeredBy ??
          (params.importMode === 'file2_only'
            ? null
            : params.currentUserName || null),
        confirmed_date: item.confirmedDate || null,
        confirmed_by: item.confirmedBy || null,
      };
    });
}

export interface SanitizedStPriceAdjustmentDbPayload {
  report_month: number;
  report_year: number;
  line: string;
  customer: string;
  product_name: string;
  product_code: string;
  spec: string;
  version: string;
  version_num: number;
  change_category: string;
  change_content: string;
  applied_date: string;
  old_price: number;
  new_price: number;
  change_rate: number;
  registered_by: string | null;
  confirmed_date: string | null;
  confirmed_by: string | null;
  updated_at: string;
}

function coerceFiniteNumber(raw: unknown, fallback: number = 0): number {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : fallback;
  }
  const direct = Number(raw);
  if (Number.isFinite(direct)) return direct;
  const trimmed = String(raw).trim();
  if (!trimmed) return fallback;
  const parsed = parseAdjustmentExcelNumber(trimmed);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeDbDateString(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const viaExcel = parseAdjustmentExcelDate(raw);
  if (viaExcel) return viaExcel;
  if (typeof raw === 'string') {
    const iso = toIsoDateOnly(raw);
    return iso || null;
  }
  return null;
}

/**
 * Làm sạch (whitelist) đúng 19 cột hợp lệ của bảng `st_price_adjustments` trên Supabase,
 * loại bỏ hoàn toàn các thuộc tính trạng thái UI tạm thời và chuẩn hóa kiểu số / ngày.
 */
export function sanitizePriceAdjustmentDbRow(
  raw: Record<string, unknown> & {
    product_code: string;
    version: string;
    applied_date: string;
  },
  nowIso: string = new Date().toISOString(),
  options?: { allowA1?: boolean }
): SanitizedStPriceAdjustmentDbPayload {
  const productCode = normalizeExactProductCode(raw.product_code);
  if (!productCode) {
    throw new Error('Thiếu Mã hàng trong dữ liệu điều chỉnh đơn giá.');
  }

  const minVersionNum = options?.allowA1 ? 1 : 2;
  const { version, versionNum } = normalizeAdjustmentVersion(raw.version);
  if (!version || !Number.isFinite(versionNum) || versionNum < minVersionNum) {
    throw new Error(
      options?.allowA1
        ? `Phiên bản không hợp lệ cho mã ${productCode} (yêu cầu từ A1 trở lên).`
        : `Phiên bản không hợp lệ cho mã ${productCode} (yêu cầu từ A2 trở lên).`
    );
  }

  const appliedDate = normalizeDbDateString(raw.applied_date);
  if (!appliedDate) {
    throw new Error(
      `Ngày áp dụng không hợp lệ cho mã ${productCode} (${version}).`
    );
  }

  const ym = getAdjustmentYearMonth(appliedDate);
  if (!ym || !Number.isFinite(ym.month) || !Number.isFinite(ym.year)) {
    throw new Error(`Ngày áp dụng không hợp lệ cho mã ${productCode}.`);
  }

  const reportMonthRaw = Math.trunc(coerceFiniteNumber(raw.report_month, ym.month));
  const reportMonth =
    reportMonthRaw >= 1 && reportMonthRaw <= 12 ? reportMonthRaw : ym.month;
  const reportYearRaw = Math.trunc(coerceFiniteNumber(raw.report_year, ym.year));
  const reportYear = reportYearRaw >= 2000 ? reportYearRaw : ym.year;

  const isBaselineA1 = Math.trunc(versionNum) === 1;
  const rawOld = coerceFiniteNumber(raw.old_price, 0);
  const rawNew = coerceFiniteNumber(raw.new_price, 0);
  const oldPrice = isBaselineA1
    ? 0
    : roundAdjustmentPrice(rawOld >= 0 ? rawOld : 0);
  const newPrice = roundAdjustmentPrice(rawNew >= 0 ? rawNew : 0);

  const computedRate =
    isBaselineA1 || newPrice <= 0
      ? 0
      : roundAdjustmentRate(computePriceChangeRatePercent(oldPrice, newPrice));
  const clampedRate = Number.isFinite(computedRate)
    ? Math.max(-999999.9, Math.min(999999.9, computedRate))
    : 0;
  const changeRate = clampedRate;

  const confirmedDate = normalizeDbDateString(raw.confirmed_date);
  const registeredBy =
    typeof raw.registered_by === 'string' && raw.registered_by.trim()
      ? raw.registered_by.trim()
      : null;
  const confirmedBy =
    typeof raw.confirmed_by === 'string' && raw.confirmed_by.trim()
      ? raw.confirmed_by.trim()
      : null;

  return {
    report_month: Number(reportMonth),
    report_year: Number(reportYear),
    line: String(raw.line ?? '').trim(),
    customer: String(raw.customer ?? '').trim(),
    product_name: String(raw.product_name ?? '').trim(),
    product_code: productCode,
    spec: String(raw.spec ?? '').trim(),
    version,
    version_num: Math.trunc(versionNum),
    change_category: normalizeStPriceAdjustmentCategory(raw.change_category),
    change_content: String(raw.change_content ?? '').trim(),
    applied_date: appliedDate,
    old_price: Number(oldPrice),
    new_price: Number(newPrice),
    change_rate: Number(changeRate),
    registered_by: registeredBy,
    confirmed_date: confirmedDate,
    confirmed_by: confirmedBy,
    updated_at: nowIso,
  };
}

/**
 * Khớp nối thông minh ở tầng lưu DB cho bản ghi đã sanitize:
 * - Nếu đợt này chỉ có File 1 (hoặc `new_price === 0`) và DB đã có `new_price > 0`:
 *   giữ nguyên `old_price`, `new_price`, `change_rate` đang có trong DB.
 * - Nếu đợt này chỉ có File 2 và DB đã có bản ghi từ File 1:
 *   giữ nguyên `change_category`, `change_content`, `registered_by`, `confirmed_date`, `confirmed_by` (và `applied_date` sẵn có).
 */
export function applySmartMergeToDbPayload(
  built: SanitizedStPriceAdjustmentDbPayload,
  existing: StPriceAdjustment | undefined | null,
  importMode?: PriceAdjustmentImportMode
): SanitizedStPriceAdjustmentDbPayload {
  if (!existing) return built;

  if (
    importMode !== 'file2_only' &&
    built.new_price <= 0 &&
    Number(existing.new_price) > 0
  ) {
    const keptOld = roundAdjustmentPrice(
      coerceFiniteNumber(existing.old_price, 0)
    );
    const keptNew = roundAdjustmentPrice(
      coerceFiniteNumber(existing.new_price, 0)
    );
    const keptRate = roundAdjustmentRate(
      computePriceChangeRatePercent(keptOld, keptNew)
    );
    const clampedRate = Number.isFinite(keptRate)
      ? Math.max(-999999.9, Math.min(999999.9, keptRate))
      : 0;
    return {
      ...built,
      old_price: keptOld,
      new_price: keptNew,
      change_rate: clampedRate,
    };
  }

  if (importMode === 'file2_only') {
    const existingApplied = toIsoDateOnly(existing.applied_date) || '';
    const effectiveAppliedDate = existingApplied || built.applied_date;
    const ym = getAdjustmentYearMonth(effectiveAppliedDate);
    return {
      ...built,
      line: built.line || existing.line || '',
      customer: built.customer || existing.customer || '',
      product_name: built.product_name || existing.product_name || '',
      spec: built.spec || existing.spec || '',
      applied_date: effectiveAppliedDate,
      report_month: ym?.month ?? built.report_month,
      report_year: ym?.year ?? built.report_year,
      change_category: normalizeStPriceAdjustmentCategory(
        existing.change_category
      ),
      change_content: (existing.change_content || '').trim(),
      registered_by: existing.registered_by?.trim() || null,
      confirmed_date: toIsoDateOnly(existing.confirmed_date) || null,
      confirmed_by: existing.confirmed_by?.trim() || null,
    };
  }

  return built;
}

/**
 * Trích xuất thông báo lỗi chi tiết thực tế (bao gồm JSON lỗi trả về từ Supabase PostgREST) để hiển thị rõ khi sự cố xảy ra.
 */
export function extractDetailedImportErrorMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null && !(err instanceof Error)) {
    const obj = err as {
      code?: unknown;
      message?: unknown;
      details?: unknown;
      hint?: unknown;
    };
    const msg = typeof obj.message === 'string' ? obj.message.trim() : '';
    const code = typeof obj.code === 'string' ? obj.code.trim() : '';
    const details = typeof obj.details === 'string' ? obj.details.trim() : '';
    const hint = typeof obj.hint === 'string' ? obj.hint.trim() : '';
    if (msg || code || details) {
      const parts = [
        code ? `[${code}]` : null,
        msg || null,
        details ? `Chi tiết: ${details}` : null,
        hint ? `Gợi ý: ${hint}` : null,
      ].filter(Boolean);
      return `Lỗi lưu Supabase: ${parts.join(' — ')}`;
    }
  }

  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message: unknown }).message)
      : String(err ?? '');

  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Không thể thực hiện thao tác. Vui lòng kiểm tra lại dữ liệu hoặc kết nối Supabase.';
  }

  const restMatch = trimmed.match(/^Supabase REST \((\d+)\):\s*(.+)$/s);
  if (restMatch) {
    const status = restMatch[1];
    const bodyText = restMatch[2].trim();
    try {
      const parsed = JSON.parse(bodyText) as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };
      const isVersionCheckErr =
        parsed.code === '23514' &&
        (parsed.message || '').includes('st_price_adjustments_version_num_check');
      const parts = [
        parsed.code ? `[${parsed.code}]` : null,
        parsed.message || bodyText,
        parsed.details ? `Chi tiết: ${parsed.details}` : null,
        isVersionCheckErr
          ? 'Gợi ý: Bảng st_price_adjustments đang giới hạn version_num >= 2. Hãy chạy lệnh SQL cập nhật CHECK (version_num >= 1) trong supabase_st_price_adjustments.sql để lưu phiên bản gốc A1.'
          : parsed.hint
          ? `Gợi ý: ${parsed.hint}`
          : null,
      ].filter(Boolean);
      return `Lỗi lưu Supabase (HTTP ${status}): ${parts.join(' — ')}`;
    } catch {
      return `Lỗi lưu Supabase (HTTP ${status}): ${bodyText}`;
    }
  }

  return trimmed;
}
