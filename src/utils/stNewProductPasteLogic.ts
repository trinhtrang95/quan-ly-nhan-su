import {
  StNewProductStatus,
  StProduct,
  StProductWithStatus,
} from './stWorkLogic';

export type PasteDateTargetField = 'process_erp_date' | 'price_applied_at';

export type ParsedPasteRowStatus = 'valid_a1' | 'skipped_version' | 'invalid';

export interface ParsedNewProductPasteRow {
  rowNumber: number;
  rawLine: string;
  productCode: string;
  rawDescription: string;
  versionRaw: string;
  dateRaw: string;
  isoDate: string | null;
  status: ParsedPasteRowStatus;
  skipOrErrorReason: string | null;
  existsInCatalog: boolean;
  existingProduct: StProduct | null;
  existingStatus: StNewProductStatus | null;
  lineName: string;
  customerShortName: string;
  productName: string;
  specification: string;
}

export interface PasteParseSummary {
  totalRows: number;
  validA1Count: number;
  skippedVersionCount: number;
  invalidCount: number;
  newCatalogCount: number;
  existingCatalogCount: number;
}

export interface ParsePastedNewProductsResult {
  rows: ParsedNewProductPasteRow[];
  summary: PasteParseSummary;
}

export interface ParsePastedNewProductsOptions {
  existingItems: StProductWithStatus[];
  defaultLineName: string;
  defaultCustomerShortName: string;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/**
 * Chuyển chuỗi ngày từ Excel/ERP (`DD-MM-YYYY`, `DD/MM/YYYY`, hoặc `YYYY-MM-DD`)
 * sang chuẩn ISO `YYYY-MM-DD`. Trả về `null` nếu không hợp lệ.
 */
export function parsePasteDateToIso(raw: string): string | null {
  const s = (raw || '').trim();
  if (!s) return null;

  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const ymdMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  return null;
}

export function isVersionA1(versionRaw: string): boolean {
  return (versionRaw || '').trim().toUpperCase() === 'A1';
}

function looksLikeHeaderRow(cols: string[]): boolean {
  const c0 = (cols[0] || '').trim().toLowerCase();
  const c2 = (cols[2] || '').trim().toLowerCase();
  const c3 = (cols[3] || '').trim().toLowerCase();
  const codeHeader =
    c0 === 'mã hàng' ||
    c0 === 'ma hang' ||
    c0 === 'product_code' ||
    c0 === 'code' ||
    c0 === 'mã sp';
  const versionHeader =
    c2 === 'phiên bản' ||
    c2 === 'phien ban' ||
    c2 === 'version' ||
    c2 === 'ver' ||
    c2 === 'rev';
  const dateHeader = c3 === 'ngày' || c3 === 'ngay' || c3 === 'date';
  return (codeHeader && versionHeader) || (versionHeader && dateHeader);
}

/**
 * Phân tích văn bản dán từ Excel/ERP theo định dạng 4 cột cách nhau bằng Tab (\t):
 * [Mã hàng] \t [Tên hàng / Quy cách] \t [Phiên bản (A1, A2...)] \t [Ngày (DD-MM-YYYY)]
 */
export function parsePastedNewProductLines(
  text: string,
  options: ParsePastedNewProductsOptions
): ParsePastedNewProductsResult {
  const existingByCode = new Map<string, StProductWithStatus>();
  for (const item of options.existingItems || []) {
    const key = item.product.product_code.trim().toLowerCase();
    if (key && !existingByCode.has(key)) {
      existingByCode.set(key, item);
    }
  }

  const cleanDefaultLine = (options.defaultLineName || '').trim();
  const cleanDefaultCustomer = (options.defaultCustomerShortName || '').trim();

  const rawLines = (text || '').split(/\r?\n/);
  const nonEmptyLines = rawLines.filter((line) => line.trim().length > 0);

  const rows: ParsedNewProductPasteRow[] = [];
  const seenValidA1Codes = new Set<string>();

  let rowCounter = 0;
  for (let i = 0; i < nonEmptyLines.length; i += 1) {
    const rawLine = nonEmptyLines[i];
    const cols = rawLine.split('\t').map((c) => c.trim());

    if (i === 0 && looksLikeHeaderRow(cols)) {
      continue;
    }

    rowCounter += 1;
    const productCode = cols[0] || '';
    const rawDescription = cols[1] || '';
    const versionRaw = cols[2] || '';
    const dateRaw = cols[3] || '';
    const isoDate = parsePasteDateToIso(dateRaw);

    const matched = productCode
      ? existingByCode.get(productCode.toLowerCase()) || null
      : null;

    const existsInCatalog = Boolean(matched);
    const lineName = matched ? matched.product.line_name : cleanDefaultLine;
    const customerShortName = matched
      ? matched.product.customer_short_name
      : cleanDefaultCustomer;
    const productName = matched
      ? matched.product.product_name
      : rawDescription || productCode;
    const specification = matched
      ? matched.product.specification
      : rawDescription;

    let status: ParsedPasteRowStatus = 'valid_a1';
    let skipOrErrorReason: string | null = null;

    if (!versionRaw) {
      status = 'invalid';
      skipOrErrorReason = 'Thiếu cột Phiên bản (Cột 3)';
    } else if (!isVersionA1(versionRaw)) {
      status = 'skipped_version';
      skipOrErrorReason = 'Bỏ qua (Phiên bản A2+ - Điều chỉnh ST)';
    } else if (!productCode) {
      status = 'invalid';
      skipOrErrorReason = 'Thiếu Mã hàng (Cột 1)';
    } else if (seenValidA1Codes.has(productCode.toLowerCase())) {
      status = 'invalid';
      skipOrErrorReason = 'Trùng Mã hàng A1 trong đoạn dán';
    } else if (!isoDate) {
      status = 'invalid';
      skipOrErrorReason = dateRaw
        ? `Ngày không hợp lệ "${dateRaw}" (cần DD-MM-YYYY)`
        : 'Thiếu cột Ngày (Cột 4 - DD-MM-YYYY)';
    } else if (!existsInCatalog && !rawDescription) {
      status = 'invalid';
      skipOrErrorReason = 'Mã mới thiếu Tên hàng / Quy cách (Cột 2)';
    } else if (!existsInCatalog && (!lineName || !customerShortName)) {
      status = 'invalid';
      skipOrErrorReason = 'Vui lòng chọn Line và Khách hàng mặc định cho mã mới';
    }

    if (status === 'valid_a1') {
      seenValidA1Codes.add(productCode.toLowerCase());
    }

    rows.push({
      rowNumber: rowCounter,
      rawLine,
      productCode,
      rawDescription,
      versionRaw,
      dateRaw,
      isoDate,
      status,
      skipOrErrorReason,
      existsInCatalog,
      existingProduct: matched ? matched.product : null,
      existingStatus: matched ? matched.status : null,
      lineName,
      customerShortName,
      productName,
      specification,
    });
  }

  let validA1Count = 0;
  let skippedVersionCount = 0;
  let invalidCount = 0;
  let newCatalogCount = 0;
  let existingCatalogCount = 0;

  for (const row of rows) {
    if (row.status === 'valid_a1') {
      validA1Count += 1;
      if (row.existsInCatalog) existingCatalogCount += 1;
      else newCatalogCount += 1;
    } else if (row.status === 'skipped_version') {
      skippedVersionCount += 1;
    } else {
      invalidCount += 1;
    }
  }

  return {
    rows,
    summary: {
      totalRows: rows.length,
      validA1Count,
      skippedVersionCount,
      invalidCount,
      newCatalogCount,
      existingCatalogCount,
    },
  };
}
