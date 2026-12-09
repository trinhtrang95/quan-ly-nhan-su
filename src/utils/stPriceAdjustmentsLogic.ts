import {
  getLocalIsoDateToday,
  StNewProductStatus,
  StProduct,
  toIsoDateOnly,
} from './stWorkLogic';
import { loadSavedThemeConfig } from './themeManager';

export const ST_PRICE_ADJUSTMENT_CATEGORIES = [
  'Thay đổi định kỳ',
  'Cải tiến ST',
  'Phiếu yêu cầu',
  'Điều chỉnh NVL/Quy trình',
  'Khác',
] as const;

export type StPriceAdjustmentCategory = string;

export const ST_PRICE_ADJUSTMENT_CATEGORIES_STORAGE_KEY =
  'st_price_adjustment_categories_v1';

export function getDefaultPriceAdjustmentCategories(): string[] {
  return [...ST_PRICE_ADJUSTMENT_CATEGORIES];
}

export function sanitizePriceAdjustmentCategories(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return getDefaultPriceAdjustmentCategories();
  }
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of raw) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(clean);
  }
  return list.length > 0 ? list : getDefaultPriceAdjustmentCategories();
}

export function readLocalPriceAdjustmentCategories(
  storage?: Pick<Storage, 'getItem'> | null
): string[] {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!targetStorage) return getDefaultPriceAdjustmentCategories();
  try {
    const raw = targetStorage.getItem(
      ST_PRICE_ADJUSTMENT_CATEGORIES_STORAGE_KEY
    );
    if (!raw) return getDefaultPriceAdjustmentCategories();
    return sanitizePriceAdjustmentCategories(JSON.parse(raw));
  } catch {
    return getDefaultPriceAdjustmentCategories();
  }
}

export function writeLocalPriceAdjustmentCategories(
  categories: ReadonlyArray<string>,
  storage?: Pick<Storage, 'setItem'> | null
): string[] {
  const sanitized = sanitizePriceAdjustmentCategories(categories);
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (targetStorage) {
    try {
      targetStorage.setItem(
        ST_PRICE_ADJUSTMENT_CATEGORIES_STORAGE_KEY,
        JSON.stringify(sanitized)
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return sanitized;
}

export function mergePriceAdjustmentCategoryOptions(
  configuredCategories: ReadonlyArray<string>,
  records: ReadonlyArray<{ change_category?: string | null; category?: string | null }> = []
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const push = (val: string | null | undefined) => {
    const clean = (val || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };
  for (const c of configuredCategories) push(c);
  for (const r of records) {
    push(r.change_category);
    push(r.category);
  }
  if (!seen.has('khác')) {
    result.push('Khác');
  }
  return result;
}

export type StPriceAdjustmentTrendFilter =
  | 'ALL'
  | 'decrease'
  | 'increase'
  | 'missing_old_price';

export type StPriceAdjustmentWeekFilter = 'ALL' | '1' | '2' | '3' | '4' | '5';

export const ST_PRICE_ADJUSTMENT_STANDARD_LINES = [
  'S',
  'U1',
  'C1',
  'E',
  'SQ',
  'M',
  'ROTOR',
] as const;

export type StPriceAdjustmentViewMode = 'detail' | 'matrix';

/**
 * Danh sách hậu tố công đoạn có thể gắn sau mã hàng điều chỉnh.
 * Sắp xếp ưu tiên chuỗi dài trước để tránh cắt nhầm tiền tố ngắn (VD: -WIN-A trước -WIN, -SOL 2 trước -SOL, -CASS trước -ASS).
 */
export const ST_ADJUSTMENT_STAGE_SUFFIXES = [
  '-WIN-A',
  '-WIN-B',
  '-CUT-B',
  '-SOL 2',
  '-SOL A',
  '-SOL B',
  '-SOL2',
  '-CASS',
  '-CUTA',
  '-CUTB',
  '-WINA',
  '-WINB',
  '-EPB',
  '-ASS',
  '-WIN',
  '-SOL',
  '-FIN',
  '-CUT',
  '-BAS',
] as const;

const STAGE_SUFFIX_REGEX =
  /\s*-(?:WIN-A|WIN-B|CUT-B|SOL\s+2|SOL\s+A|SOL\s+B|SOL2|CASS|CUTA|CUTB|WINA|WINB|EPB|ASS|WIN|SOL|FIN|CUT|BAS)$/;

/**
 * Chuẩn hóa mã hàng cơ bản (bỏ khoảng trắng thừa, viết hoa).
 */
export function normalizeExactProductCode(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/**
 * Chuẩn hóa mã hàng để đối chiếu với Danh mục sản phẩm (`st_products`):
 * - Loại bỏ khoảng trắng thừa & chuẩn hóa chữ hoa.
 * - Hỗ trợ khớp cả mã gốc khi mã điều chỉnh có gắn hậu tố công đoạn.
 */
export function normalizeProductCodeForLookup(raw: unknown): string {
  const cleaned = normalizeExactProductCode(raw);
  if (!cleaned) return '';
  return cleaned.replace(STAGE_SUFFIX_REGEX, '').trim();
}

export function parseAdjustmentVersionNumber(version: unknown): number {
  const s = String(version ?? '')
    .trim()
    .toUpperCase();
  const match = s.match(/(\d+)$/);
  if (!match) return 0;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : 0;
}

export function getPreviousAdjustmentVersionLabel(
  version: string,
  explicitPreviousVersion?: string | null
): string {
  const cleanExplicit = (explicitPreviousVersion || '').trim().toUpperCase();
  if (cleanExplicit) {
    return `từ ${cleanExplicit}`;
  }
  const num = parseAdjustmentVersionNumber(version);
  if (num >= 2) {
    return `từ A${num - 1}`;
  }
  return 'mốc gốc';
}

export interface StPriceAdjustmentRecord {
  id: string;
  line: string;
  customer: string;
  productName: string;
  productCode: string;
  spec: string;
  version: string; // VD: 'A1', 'A2', 'A3', 'A4', 'A5'
  previousVersion?: string | null; // VD: 'A1', 'A2'
  category: StPriceAdjustmentCategory;
  changeContent: string;
  appliedDate: string; // YYYY-MM-DD
  oldPrice: number;
  newPrice: number;
  changeRate: number; // % biến động: ((newPrice - oldPrice) / newPrice) * 100
}

export interface CatalogProductMasterEntry {
  product: StProduct;
  status: StNewProductStatus | null;
  exactCodeKey: string;
  baseCodeKey: string;
  /** Đơn giá gốc A1 lấy từ trường unit_price hiện có trong st_new_product_status (nếu có) */
  catalogUnitPrice: number | null;
  /** Ngày áp dụng/ngày tạo mốc gốc A1 */
  baselineDate: string;
}

export interface EnrichedStPriceAdjustmentRecord
  extends StPriceAdjustmentRecord {
  catalogMatched: boolean;
  matchedCatalogProductId: string | null;
  matchedCatalogProductCode: string | null;
  normalizedLookupCode: string;
  versionNumber: number;
  previousVersionLabel: string;
  catalogBaselinePrice: number | null;
  catalogBaselineDate: string | null;
}

export interface CatalogLookupIndex {
  entries: CatalogProductMasterEntry[];
  byExactCode: Map<string, CatalogProductMasterEntry>;
  byBaseCode: Map<string, CatalogProductMasterEntry>;
}

export interface StPriceAdjustmentFilters {
  searchQuery: string;
  yearFilter: string; // 'ALL' | '2026' ...
  monthFilter: string; // 'ALL' | '1'..'12'
  weekFilter?: StPriceAdjustmentWeekFilter; // 'ALL' | '1'..'5'
  fromDate: string; // '' | 'YYYY-MM-DD'
  toDate: string; // '' | 'YYYY-MM-DD'
  lineFilter: string; // 'ALL' | line
  customerFilter: string; // 'ALL' | customer
  categoryFilter: string; // 'ALL' | category
  trendFilter: StPriceAdjustmentTrendFilter;
}

export interface StPriceAdjustmentKpis {
  totalChangedItems: number;
  uniqueProductCount: number;
  decreaseCount: number;
  increaseCount: number;
  totalOldPrice: number;
  totalNewPrice: number;
  totalChangeRatePercent: number;
  avgChangeRatePercent: number;
}

export interface StPriceAdjustmentMatrixRow {
  productCode: string;
  line: string;
  customer: string;
  productName: string;
  spec: string;
  catalogMatched: boolean;
  months: Record<number, EnrichedStPriceAdjustmentRecord[]>; // 1..12
  totalAdjustments: number;
}

/**
 * Công thức chuẩn: old_price > 0 ? ((new_price - old_price) / old_price) * 100 : (new_price > 0 ? 100 : 0)
 */
export function computePriceChangeRatePercent(
  oldPrice: number,
  newPrice: number
): number {
  const safeOld = Number(oldPrice) || 0;
  const safeNew = Number(newPrice) || 0;
  if (safeNew <= 0) return 0;
  if (safeOld <= 0) return 100;
  return ((safeNew - safeOld) / safeOld) * 100;
}

export function formatAdjustmentDecimalVN(value: number): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0,00';
  const cfg = loadSavedThemeConfig();
  return new Intl.NumberFormat(cfg.numberLocale || 'vi-VN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatAdjustmentPercentVN(
  rate: number,
  options?: { signed?: boolean }
): string {
  const num = Number(rate ?? 0);
  if (!Number.isFinite(num)) return '0,0%';
  const cfg = loadSavedThemeConfig();
  const absFormatted = new Intl.NumberFormat(cfg.numberLocale || 'vi-VN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(num));
  if (Math.abs(num) < 0.05) {
    return `${absFormatted}%`;
  }
  if (num < 0) {
    return `-${absFormatted}%`;
  }
  return options?.signed ? `+${absFormatted}%` : `${absFormatted}%`;
}

export function formatAdjustmentMonthYear(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) return '—';
  const [y, m] = isoDate.split('-');
  if (!y || !m) return '—';
  return `T${m.padStart(2, '0')}/${y}`;
}

/**
 * Rút gọn cột Tháng cho bảng chi tiết: chỉ hiển thị số tháng gọn gàng (2, 3, 10, 11...).
 */
export function formatAdjustmentMonthNumber(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) return '—';
  const [, m] = isoDate.split('-');
  const num = Number(m);
  if (!Number.isFinite(num) || num < 1 || num > 12) return '—';
  return String(num);
}

export function formatAdjustmentDateVN(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  const cfg = loadSavedThemeConfig();
  if (cfg.dateFormat === 'YYYY-MM-DD') {
    return `${y}-${m}-${d}`;
  }
  return `${d}/${m}/${y}`;
}

export function getAdjustmentYearMonth(isoDate: string): {
  year: number;
  month: number;
} | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  return { year, month };
}

/**
 * Xác định tuần trong tháng theo ngày của Ngày áp dụng:
 * Tuần 1 (1–7), Tuần 2 (8–14), Tuần 3 (15–21), Tuần 4 (22–28), Tuần 5 (29–31).
 */
export function getWeekOfMonthFromIsoDate(isoDate: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const day = Number(isoDate.slice(8, 10));
  if (!Number.isFinite(day) || day < 1 || day > 31) return null;
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  if (day <= 28) return 4;
  return 5;
}

/**
 * Làm tròn lên 2 chữ số thập phân (ROUNDUP), tránh sai số dấu phẩy động JS.
 */
export function roundUp2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0;
  return Math.ceil(Number((num * 100).toFixed(4))) / 100;
}

function roundTwoDecimals(value: number): number {
  return roundUp2(value);
}

/**
 * Xây dựng bảng tra cứu Master Data từ `st_products` & `st_new_product_status`.
 */
export function buildCatalogLookupIndex(
  products: ReadonlyArray<StProduct>,
  statuses: ReadonlyArray<StNewProductStatus> = []
): CatalogLookupIndex {
  const statusByProductId = new Map<string, StNewProductStatus>();
  for (const st of statuses) {
    if (!st.product_id) continue;
    const prev = statusByProductId.get(st.product_id);
    const nextPrice =
      st.unit_price !== null && st.unit_price !== undefined
        ? Number(st.unit_price)
        : null;
    const prevPrice =
      prev?.unit_price !== null && prev?.unit_price !== undefined
        ? Number(prev.unit_price)
        : null;
    const nextHasPrice =
      nextPrice !== null && Number.isFinite(nextPrice) && nextPrice > 0;
    const prevHasPrice =
      prevPrice !== null && Number.isFinite(prevPrice) && prevPrice > 0;
    if (!prev || (!prevHasPrice && nextHasPrice)) {
      statusByProductId.set(st.product_id, st);
    }
  }

  const entries: CatalogProductMasterEntry[] = [];
  const byExactCode = new Map<string, CatalogProductMasterEntry>();
  const byBaseCode = new Map<string, CatalogProductMasterEntry>();

  for (const product of products) {
    const exactCodeKey = normalizeExactProductCode(product.product_code);
    const baseCodeKey = normalizeProductCodeForLookup(product.product_code);
    const status = statusByProductId.get(product.id) || null;
    const rawStatusPrice =
      status?.unit_price !== null && status?.unit_price !== undefined
        ? Number(status.unit_price)
        : null;
    const rawProductUnitPrice = (product as { unit_price?: unknown }).unit_price;
    const parsedProductPrice =
      rawProductUnitPrice !== null && rawProductUnitPrice !== undefined
        ? Number(rawProductUnitPrice)
        : null;
    const rawUnitPrice =
      rawStatusPrice !== null &&
      Number.isFinite(rawStatusPrice) &&
      rawStatusPrice > 0
        ? rawStatusPrice
        : parsedProductPrice;
    const catalogUnitPrice =
      rawUnitPrice !== null && Number.isFinite(rawUnitPrice) && rawUnitPrice > 0
        ? rawUnitPrice
        : null;
    const baselineDate =
      toIsoDateOnly(status?.st_date) ||
      toIsoDateOnly(status?.price_applied_at) ||
      toIsoDateOnly(status?.price_created_at) ||
      toIsoDateOnly(product.created_at) ||
      '2026-01-12';

    const entry: CatalogProductMasterEntry = {
      product,
      status,
      exactCodeKey,
      baseCodeKey,
      catalogUnitPrice,
      baselineDate,
    };
    entries.push(entry);

    if (exactCodeKey) {
      const existingExact = byExactCode.get(exactCodeKey);
      if (
        !existingExact ||
        (existingExact.catalogUnitPrice === null && catalogUnitPrice !== null)
      ) {
        byExactCode.set(exactCodeKey, entry);
      }
    }
    if (baseCodeKey) {
      const existingBase = byBaseCode.get(baseCodeKey);
      const isExactBase = exactCodeKey === baseCodeKey;
      const existingIsExactBase =
        existingBase?.exactCodeKey === existingBase?.baseCodeKey;
      const shouldReplaceBase =
        !existingBase ||
        (existingBase.catalogUnitPrice === null && catalogUnitPrice !== null) ||
        (!existingIsExactBase &&
          isExactBase &&
          (catalogUnitPrice !== null || existingBase.catalogUnitPrice === null));
      if (shouldReplaceBase) {
        byBaseCode.set(baseCodeKey, entry);
      }
    }
  }

  return { entries, byExactCode, byBaseCode };
}

export function findCatalogProductMatch(
  index: CatalogLookupIndex,
  rawProductCode: string
): CatalogProductMasterEntry | null {
  const exactKey = normalizeExactProductCode(rawProductCode);
  if (!exactKey) return null;

  const exactHit = index.byExactCode.get(exactKey) || null;
  const baseKey = normalizeProductCodeForLookup(exactKey);
  const baseHit = baseKey
    ? index.byExactCode.get(baseKey) || index.byBaseCode.get(baseKey) || null
    : null;

  if (exactHit) {
    if (
      (exactHit.catalogUnitPrice === null || exactHit.catalogUnitPrice <= 0) &&
      baseHit &&
      baseHit.catalogUnitPrice !== null &&
      baseHit.catalogUnitPrice > 0
    ) {
      return {
        ...exactHit,
        catalogUnitPrice: baseHit.catalogUnitPrice,
        baselineDate: exactHit.baselineDate || baseHit.baselineDate,
      };
    }
    return exactHit;
  }

  return baseHit;
}

/**
 * Sinh dữ liệu xem thử (Preview Mock) từ chính các mã hàng thật trong Danh mục sản phẩm.
 * - Không sử dụng mã giả (MH-001...).
 * - Chỉ sinh các phiên bản điều chỉnh từ A2 trở lên (A2, A3, A4, A5) trong năm targetYear (mặc định 2026).
 * - Giá gốc A1 lấy từ trường unit_price hiện có của sản phẩm trong Danh mục (fallback mặc định nếu SP chưa có đơn giá).
 * - Nếu Danh mục sản phẩm trống, trả về [] để UI hiển thị thông báo hướng dẫn thêm sản phẩm.
 */
export function generatePreviewAdjustmentsFromCatalog(
  index: CatalogLookupIndex,
  targetYear: number = 2026
): StPriceAdjustmentRecord[] {
  if (index.entries.length === 0) {
    return [];
  }

  // Ưu tiên chọn các sản phẩm đã có đơn giá ST thực tế trong Danh mục trước, giữ nguyên thứ tự gốc
  const prioritized = [...index.entries]
    .sort((a, b) => {
      const aHasPrice = a.catalogUnitPrice !== null ? 1 : 0;
      const bHasPrice = b.catalogUnitPrice !== null ? 1 : 0;
      return bHasPrice - aHasPrice;
    })
    .slice(0, 6);

  const fallbackBasePrices = [12.5, 18.4, 9.8, 24.6, 14.2, 31.0];
  const generated: StPriceAdjustmentRecord[] = [];
  const y = String(targetYear);

  const createRec = (
    idSuffix: string,
    entry: CatalogProductMasterEntry,
    opts: {
      version: string;
      previousVersion: string;
      category: StPriceAdjustmentCategory;
      changeContent: string;
      appliedDate: string;
      oldPrice: number;
      newPrice: number;
    }
  ): StPriceAdjustmentRecord => ({
    id: `preview-${entry.product.id}-${idSuffix}`,
    line: entry.product.line_name || '—',
    customer: entry.product.customer_short_name || '—',
    productName: entry.product.product_name,
    productCode: entry.product.product_code,
    spec: entry.product.specification || '—',
    version: opts.version,
    previousVersion: opts.previousVersion,
    category: opts.category,
    changeContent: opts.changeContent,
    appliedDate: opts.appliedDate,
    oldPrice: roundTwoDecimals(opts.oldPrice),
    newPrice: roundTwoDecimals(opts.newPrice),
    changeRate: computePriceChangeRatePercent(
      roundTwoDecimals(opts.oldPrice),
      roundTwoDecimals(opts.newPrice)
    ),
  });

  // Mã hàng #1: nhiều phiên bản trong năm (A2, A3, A4, A5) để minh họa đầy đủ Ma trận 12 tháng
  const primary = prioritized[0];
  if (primary) {
    const a1Price = primary.catalogUnitPrice ?? fallbackBasePrices[0];
    const a2Price = roundTwoDecimals(a1Price * 0.9);
    const a3Price = roundTwoDecimals(a2Price * 0.91);
    const a4Price = roundTwoDecimals(a3Price * 1.07);
    const a5Price = roundTwoDecimals(a4Price * 0.92);

    generated.push(
      createRec('a2', primary, {
        version: 'A2',
        previousVersion: 'A1',
        category: 'Cải tiến ST',
        changeContent:
          'Tối ưu thao tác quấn dây tự động và rút ngắn thời gian chuyển công đoạn.',
        appliedDate: `${y}-02-14`,
        oldPrice: a1Price,
        newPrice: a2Price,
      }),
      createRec('a3', primary, {
        version: 'A3',
        previousVersion: 'A2',
        category: 'Cải tiến ST',
        changeContent:
          'Gộp công đoạn hàn chì đôi sang máy hàn tự động 2 đầu, giảm 1 nhân công đứng chuyền.',
        appliedDate: `${y}-03-18`,
        oldPrice: a2Price,
        newPrice: a3Price,
      }),
      createRec('a4', primary, {
        version: 'A4',
        previousVersion: 'A3',
        category: 'Phiếu yêu cầu',
        changeContent:
          'Thêm bước kiểm tra phóng điện cao áp Hipot 100% sản phẩm theo phiếu yêu cầu kỹ thuật.',
        appliedDate: `${y}-05-08`,
        oldPrice: a3Price,
        newPrice: a4Price,
      }),
      createRec('a5', primary, {
        version: 'A5',
        previousVersion: 'A4',
        category: 'Cải tiến ST',
        changeContent:
          'Lắp đặt bộ gá cấp phôi nhanh tại bàn kiểm tra giúp rút ngắn thời gian thao tác.',
        appliedDate: `${y}-05-24`,
        oldPrice: a4Price,
        newPrice: a5Price,
      })
    );
  }

  // Các mã hàng #2..#6: mỗi mã có đợt điều chỉnh tăng/giảm phân bổ theo từng tháng trong năm
  const templates: Array<{
    version: string;
    previousVersion: string;
    category: StPriceAdjustmentCategory;
    changeContent: string;
    monthDay: string;
    factor: number;
  }> = [
    {
      version: 'A2',
      previousVersion: 'A1',
      category: 'Điều chỉnh NVL/Quy trình',
      changeContent:
        'Bổ sung bước bọc băng cách điện chịu nhiệt theo yêu cầu kỹ thuật mới từ khách hàng.',
      monthDay: '04-06',
      factor: 1.08,
    },
    {
      version: 'A2',
      previousVersion: 'A1',
      category: 'Thay đổi định kỳ',
      changeContent:
        'Rà soát lại định mức ST quý II sau khi ổn định tỷ lệ NG công đoạn tẩm sấy.',
      monthDay: '06-15',
      factor: 0.89,
    },
    {
      version: 'A2',
      previousVersion: 'A1',
      category: 'Điều chỉnh NVL/Quy trình',
      changeContent:
        'Chuyển sang dây đồng tráng men Class H và điều chỉnh thời gian dưỡng keo 2 lớp.',
      monthDay: '08-19',
      factor: 1.065,
    },
    {
      version: 'A2',
      previousVersion: 'A1',
      category: 'Phiếu yêu cầu',
      changeContent:
        'Cải tiến đồ gá cân bằng động 2 mặt phẳng đồng thời, cắt giảm thời gian gá đặt.',
      monthDay: '10-10',
      factor: 0.915,
    },
    {
      version: 'A2',
      previousVersion: 'A1',
      category: 'Cải tiến ST',
      changeContent:
        'Chuẩn hóa thao tác đóng gói và kiểm tra cuối chuyền theo tiêu chuẩn ST mới.',
      monthDay: '11-12',
      factor: 0.93,
    },
  ];

  prioritized.slice(1).forEach((entry, idx) => {
    const tpl = templates[idx % templates.length];
    const basePrice =
      entry.catalogUnitPrice ?? fallbackBasePrices[(idx + 1) % fallbackBasePrices.length];
    const nextPrice = roundTwoDecimals(basePrice * tpl.factor);

    generated.push(
      createRec(`p-${idx + 2}`, entry, {
        version: tpl.version,
        previousVersion: tpl.previousVersion,
        category: tpl.category,
        changeContent: tpl.changeContent,
        appliedDate: `${y}-${tpl.monthDay}`,
        oldPrice: basePrice,
        newPrice: nextPrice,
      })
    );
  });

  return generated.sort((a, b) => a.appliedDate.localeCompare(b.appliedDate));
}

/**
 * Ánh xạ trực tiếp thông tin Line, Khách hàng, Tên hàng, Quy cách từ Danh mục sản phẩm theo Mã hàng.
 */
export function enrichAdjustmentsWithCatalog(
  records: ReadonlyArray<StPriceAdjustmentRecord>,
  catalogIndex: CatalogLookupIndex
): EnrichedStPriceAdjustmentRecord[] {
  return records.map((rec) => {
    const matched = findCatalogProductMatch(catalogIndex, rec.productCode);
    const versionNumber = parseAdjustmentVersionNumber(rec.version);

    const roundedOld = roundUp2(rec.oldPrice);
    const roundedNew = roundUp2(rec.newPrice);

    return {
      ...rec,
      line: matched?.product.line_name?.trim() || rec.line?.trim() || '—',
      customer:
        matched?.product.customer_short_name?.trim() ||
        rec.customer?.trim() ||
        '—',
      productName:
        matched?.product.product_name?.trim() ||
        rec.productName?.trim() ||
        '—',
      spec: matched?.product.specification?.trim() || rec.spec?.trim() || '—',
      oldPrice: roundedOld,
      newPrice: roundedNew,
      changeRate: roundAdjustmentRate(
        computePriceChangeRatePercent(roundedOld, roundedNew)
      ),
      catalogMatched: Boolean(matched),
      matchedCatalogProductId: matched?.product.id ?? null,
      matchedCatalogProductCode: matched?.product.product_code ?? null,
      normalizedLookupCode: normalizeProductCodeForLookup(rec.productCode),
      versionNumber,
      previousVersionLabel: getPreviousAdjustmentVersionLabel(
        rec.version,
        rec.previousVersion
      ),
      catalogBaselinePrice: matched?.catalogUnitPrice ?? null,
      catalogBaselineDate: matched?.baselineDate ?? null,
    };
  });
}

/**
 * Tách bạch phiên bản gốc A1 khỏi Bảng chi tiết & KPI tổng hợp:
 * chỉ giữ lại các phiên bản từ A2 trở lên (versionNumber >= 2).
 */
export function filterAdjustmentsForDetailAndKpi<
  T extends Pick<EnrichedStPriceAdjustmentRecord, 'version' | 'versionNumber'>
>(records: ReadonlyArray<T>): T[] {
  return records.filter((r) => {
    const num =
      typeof r.versionNumber === 'number' && r.versionNumber > 0
        ? r.versionNumber
        : parseAdjustmentVersionNumber(r.version);
    return num >= 2;
  });
}

export function extractUniqueAdjustmentLines(
  records: ReadonlyArray<Pick<StPriceAdjustmentRecord, 'line'>>
): string[] {
  const set = new Set<string>();
  for (const r of records) {
    const ln = (r.line || '').trim();
    if (ln && ln !== '—') set.add(ln);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
}

export function extractUniqueAdjustmentCustomers(
  records: ReadonlyArray<Pick<StPriceAdjustmentRecord, 'customer'>>
): string[] {
  const set = new Set<string>();
  for (const r of records) {
    const c = (r.customer || '').trim();
    if (c && c !== '—') set.add(c);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
}

export function extractUniqueAdjustmentYears(
  records: ReadonlyArray<Pick<StPriceAdjustmentRecord, 'appliedDate'>>
): number[] {
  const set = new Set<number>([2026, new Date().getFullYear()]);
  for (const r of records) {
    const ym = getAdjustmentYearMonth(r.appliedDate);
    if (ym) set.add(ym.year);
  }
  return Array.from(set).sort((a, b) => b - a);
}

export function filterStPriceAdjustments<T extends StPriceAdjustmentRecord>(
  records: ReadonlyArray<T>,
  filters: StPriceAdjustmentFilters
): T[] {
  const query = filters.searchQuery.trim().toLowerCase();
  const yearNum =
    filters.yearFilter && filters.yearFilter !== 'ALL'
      ? Number(filters.yearFilter)
      : null;
  const monthNum =
    filters.monthFilter && filters.monthFilter !== 'ALL'
      ? Number(filters.monthFilter)
      : null;
  const weekNum =
    filters.weekFilter && filters.weekFilter !== 'ALL'
      ? Number(filters.weekFilter)
      : null;

  return records.filter((item) => {
    const ym = getAdjustmentYearMonth(item.appliedDate);
    if (yearNum !== null && (!ym || ym.year !== yearNum)) return false;
    if (monthNum !== null && (!ym || ym.month !== monthNum)) return false;
    if (weekNum !== null) {
      const itemWeek = getWeekOfMonthFromIsoDate(item.appliedDate);
      if (itemWeek !== weekNum) return false;
    }

    if (filters.fromDate && item.appliedDate < filters.fromDate) return false;
    if (filters.toDate && item.appliedDate > filters.toDate) return false;

    if (filters.lineFilter !== 'ALL' && item.line !== filters.lineFilter) {
      return false;
    }
    if (
      filters.customerFilter !== 'ALL' &&
      item.customer !== filters.customerFilter
    ) {
      return false;
    }
    if (
      filters.categoryFilter !== 'ALL' &&
      item.category !== filters.categoryFilter
    ) {
      return false;
    }

    const hasBothPrices =
      Number(item.oldPrice) > 0 && Number(item.newPrice) > 0;
    if (
      filters.trendFilter === 'decrease' &&
      !(hasBothPrices && item.changeRate < 0)
    ) {
      return false;
    }
    if (
      filters.trendFilter === 'increase' &&
      !(hasBothPrices && item.changeRate > 0)
    ) {
      return false;
    }
    if (
      filters.trendFilter === 'missing_old_price' &&
      Number(item.oldPrice) > 0
    ) {
      return false;
    }

    if (query) {
      const hay =
        `${item.productCode} ${item.productName} ${item.spec} ${item.changeContent} ${item.line} ${item.customer}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });
}

export function computeStPriceAdjustmentKpis(
  records: ReadonlyArray<EnrichedStPriceAdjustmentRecord>
): StPriceAdjustmentKpis {
  const revisionRecords = filterAdjustmentsForDetailAndKpi(records);

  let decreaseCount = 0;
  let increaseCount = 0;
  let totalOldPrice = 0;
  let totalNewPrice = 0;
  let rateSum = 0;
  let rateCount = 0;
  const uniqueCodes = new Set<string>();

  for (const r of revisionRecords) {
    const codeKey =
      r.normalizedLookupCode || normalizeProductCodeForLookup(r.productCode);
    if (codeKey) uniqueCodes.add(codeKey);
    const oldP = Number(r.oldPrice) || 0;
    const newP = Number(r.newPrice) || 0;
    if (newP > 0) {
      totalOldPrice += oldP;
      totalNewPrice += newP;
      if (oldP > 0) {
        if (r.changeRate < 0) decreaseCount += 1;
        else if (r.changeRate > 0) increaseCount += 1;
        if (Number.isFinite(r.changeRate)) {
          rateSum += r.changeRate;
          rateCount += 1;
        }
      }
    }
  }

  const roundedTotalOld = roundUp2(totalOldPrice);
  const roundedTotalNew = roundUp2(totalNewPrice);

  const totalChangeRatePercent =
    roundedTotalOld > 0
      ? ((roundedTotalNew - roundedTotalOld) / roundedTotalOld) * 100
      : roundedTotalNew > 0
      ? 100
      : 0;
  const avgChangeRatePercent = rateCount > 0 ? rateSum / rateCount : 0;

  return {
    totalChangedItems: revisionRecords.length,
    uniqueProductCount: uniqueCodes.size,
    decreaseCount,
    increaseCount,
    totalOldPrice: roundedTotalOld,
    totalNewPrice: roundedTotalNew,
    totalChangeRatePercent,
    avgChangeRatePercent,
  };
}

/**
 * Xây dựng Ma trận tổng quan năm (12 tháng):
 * - Tự động kéo mốc gốc A1 (ngày áp dụng/ngày tạo & đơn giá gốc) từ Danh mục sản phẩm sang làm mốc khởi đầu.
 * - Nối tiếp với các phiên bản điều chỉnh A2, A3, A4, A5... theo đúng tháng trong năm.
 * - Tổng lần sửa chỉ đếm các phiên bản từ A2 trở lên.
 */
export function buildAnnualPriceAdjustmentMatrix(
  records: ReadonlyArray<EnrichedStPriceAdjustmentRecord>,
  year: number,
  catalogIndex?: CatalogLookupIndex
): StPriceAdjustmentMatrixRow[] {
  const byCode = new Map<string, StPriceAdjustmentMatrixRow>();

  const revisionRecords = filterAdjustmentsForDetailAndKpi(records)
    .filter((r) => {
      const ym = getAdjustmentYearMonth(r.appliedDate);
      return ym && ym.year === year;
    })
    .slice()
    .sort((a, b) => a.appliedDate.localeCompare(b.appliedDate));

  for (const rec of revisionRecords) {
    const ym = getAdjustmentYearMonth(rec.appliedDate);
    if (!ym) continue;

    const groupKey =
      rec.matchedCatalogProductCode
        ? normalizeExactProductCode(rec.matchedCatalogProductCode)
        : normalizeProductCodeForLookup(rec.productCode) ||
          normalizeExactProductCode(rec.productCode);

    let row = byCode.get(groupKey);
    if (!row) {
      const months: Record<number, EnrichedStPriceAdjustmentRecord[]> = {};
      for (let m = 1; m <= 12; m++) months[m] = [];
      row = {
        productCode: rec.matchedCatalogProductCode || rec.productCode,
        line: rec.line,
        customer: rec.customer,
        productName: rec.productName,
        spec: rec.spec,
        catalogMatched: rec.catalogMatched,
        months,
        totalAdjustments: 0,
      };
      byCode.set(groupKey, row);

      // Kéo mốc gốc A1 từ Danh mục sản phẩm nếu mã hàng có trong Danh mục
      const catalogEntry = catalogIndex
        ? findCatalogProductMatch(catalogIndex, rec.productCode)
        : null;

      const earliestAdjustmentOldPrice = rec.oldPrice;
      const a1Date =
        catalogEntry?.baselineDate || rec.catalogBaselineDate || `${year}-01-12`;
      const a1Price =
        catalogEntry?.catalogUnitPrice ??
        rec.catalogBaselinePrice ??
        earliestAdjustmentOldPrice;

      if (catalogEntry || rec.catalogMatched) {
        const a1Ym = getAdjustmentYearMonth(a1Date);
        const earliestMonth = ym.month;
        // Nếu A1 tạo trong năm đang xem và không muộn hơn lần điều chỉnh đầu -> đặt đúng tháng của A1;
        // nếu tạo từ năm trước hoặc sau ngày preview đầu -> đặt làm mốc khởi đầu ở Tháng 01.
        const targetA1Month =
          a1Ym && a1Ym.year === year && a1Ym.month <= earliestMonth
            ? a1Ym.month
            : a1Ym && (a1Ym.year < year || a1Ym.year === year)
            ? 1
            : null;

        if (targetA1Month !== null) {
          const a1Record: EnrichedStPriceAdjustmentRecord = {
            id: `a1-catalog-${catalogEntry?.product.id || groupKey}`,
            line: row.line,
            customer: row.customer,
            productName: row.productName,
            productCode: row.productCode,
            spec: row.spec,
            version: 'A1',
            previousVersion: null,
            category: 'Thay đổi định kỳ',
            changeContent:
              catalogEntry?.catalogUnitPrice !== null
                ? 'Mốc đơn giá ST gốc (A1) đồng bộ từ Danh mục sản phẩm.'
                : 'Mốc khởi đầu (A1) đồng bộ theo ngày đăng ký trong Danh mục sản phẩm.',
            appliedDate: a1Date,
            oldPrice: a1Price,
            newPrice: a1Price,
            changeRate: 0,
            catalogMatched: true,
            matchedCatalogProductId:
              catalogEntry?.product.id ?? rec.matchedCatalogProductId,
            matchedCatalogProductCode: row.productCode,
            normalizedLookupCode: groupKey,
            versionNumber: 1,
            previousVersionLabel: 'mốc gốc',
            catalogBaselinePrice: a1Price,
            catalogBaselineDate: a1Date,
          };
          row.months[targetA1Month].push(a1Record);
        }
      }
    }

    row.months[ym.month].push(rec);
    row.totalAdjustments += 1;
  }

  // Sắp xếp các badge trong cùng 1 tháng: A1 trước, rồi theo ngày/phiên bản tăng dần
  for (const row of byCode.values()) {
    for (let m = 1; m <= 12; m++) {
      row.months[m].sort((a, b) => {
        if (a.versionNumber !== b.versionNumber) {
          return a.versionNumber - b.versionNumber;
        }
        return a.appliedDate.localeCompare(b.appliedDate);
      });
    }
  }

  return Array.from(byCode.values()).sort((a, b) =>
    a.productCode.localeCompare(b.productCode, 'vi')
  );
}

export type DetailColumnKey =
  | 'stt'
  | 'month'
  | 'line'
  | 'customer'
  | 'productName'
  | 'productCode'
  | 'spec'
  | 'version'
  | 'category'
  | 'changeContent'
  | 'appliedDate'
  | 'oldPrice'
  | 'newPrice'
  | 'changeRate'
  | 'actions';

export type ToggleableDetailColumnKey = Exclude<
  DetailColumnKey,
  'stt' | 'productCode' | 'version' | 'actions'
>;

export interface DetailColumnVisibilityItem {
  key: ToggleableDetailColumnKey;
  label: string;
}

export const DETAIL_VISIBLE_COLUMNS_STORAGE_KEY =
  'st_price_adjustments_visible_columns_v2';

export const TOGGLEABLE_DETAIL_COLUMNS: ReadonlyArray<DetailColumnVisibilityItem> =
  [
    { key: 'month', label: 'Tháng' },
    { key: 'line', label: 'Line' },
    { key: 'customer', label: 'Khách hàng' },
    { key: 'productName', label: 'Tên hàng' },
    { key: 'spec', label: 'Quy cách' },
    { key: 'appliedDate', label: 'Ngày áp dụng' },
    { key: 'category', label: 'Hạng mục' },
    { key: 'changeContent', label: 'Nội dung thay đổi' },
    { key: 'oldPrice', label: 'Đơn giá cũ' },
    { key: 'newPrice', label: 'Đơn giá mới' },
    { key: 'changeRate', label: 'Tỷ lệ %' },
  ];

export function getDefaultDetailColumnVisibility(): Record<
  ToggleableDetailColumnKey,
  boolean
> {
  return {
    month: true,
    line: true,
    customer: true,
    productName: false,
    spec: true,
    appliedDate: true,
    category: true,
    changeContent: true,
    oldPrice: true,
    newPrice: true,
    changeRate: true,
  };
}

export function sanitizeDetailColumnVisibility(
  raw: unknown
): Record<ToggleableDetailColumnKey, boolean> {
  const defaults = getDefaultDetailColumnVisibility();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  for (const col of TOGGLEABLE_DETAIL_COLUMNS) {
    if (typeof obj[col.key] === 'boolean') {
      defaults[col.key] = obj[col.key] as boolean;
    }
  }
  return defaults;
}

export function loadSavedDetailColumnVisibility(
  storage?: Pick<Storage, 'getItem'> | null
): Record<ToggleableDetailColumnKey, boolean> {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!targetStorage) return getDefaultDetailColumnVisibility();

  try {
    const raw = targetStorage.getItem(DETAIL_VISIBLE_COLUMNS_STORAGE_KEY);
    if (!raw) return getDefaultDetailColumnVisibility();
    return sanitizeDetailColumnVisibility(JSON.parse(raw));
  } catch {
    return getDefaultDetailColumnVisibility();
  }
}

export function saveDetailColumnVisibility(
  visibility: Record<ToggleableDetailColumnKey, boolean>,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!targetStorage) return;

  try {
    targetStorage.setItem(
      DETAIL_VISIBLE_COLUMNS_STORAGE_KEY,
      JSON.stringify(visibility)
    );
  } catch {
    // Bỏ qua lỗi quota/privacy mode khi lưu localStorage
  }
}

/**
 * Lấy danh sách lịch sử các phiên bản (bao gồm mốc gốc A1 từ Danh mục nếu khớp) cho một mã hàng.
 * Sắp xếp giảm dần theo `versionNumber` và `appliedDate` để phiên bản mới nhất nằm trên cùng, mốc gốc A1 nằm dưới cùng.
 */
export function buildProductVersionHistory(
  productCode: string,
  allRevisions: ReadonlyArray<EnrichedStPriceAdjustmentRecord>,
  catalogIndex?: CatalogLookupIndex
): EnrichedStPriceAdjustmentRecord[] {
  const targetLookup = normalizeProductCodeForLookup(productCode);
  const targetExact = normalizeExactProductCode(productCode);

  const sortHistoryDesc = (
    list: ReadonlyArray<EnrichedStPriceAdjustmentRecord>
  ): EnrichedStPriceAdjustmentRecord[] =>
    list.slice().sort((a, b) => {
      if (b.versionNumber !== a.versionNumber) {
        return b.versionNumber - a.versionNumber;
      }
      return b.appliedDate.localeCompare(a.appliedDate);
    });

  const matchingRevisions = allRevisions.filter((rec) => {
    const recLookup = normalizeProductCodeForLookup(rec.productCode);
    const recExact = normalizeExactProductCode(rec.productCode);
    return (
      (targetLookup && recLookup === targetLookup) ||
      (targetExact && recExact === targetExact)
    );
  });

  const ascendingForBaseline = matchingRevisions.slice().sort((a, b) => {
    if (a.versionNumber !== b.versionNumber) {
      return a.versionNumber - b.versionNumber;
    }
    return a.appliedDate.localeCompare(b.appliedDate);
  });

  const catalogEntry = catalogIndex
    ? findCatalogProductMatch(catalogIndex, productCode)
    : null;

  const firstRev = ascendingForBaseline[0];
  if (catalogEntry || firstRev?.catalogMatched) {
    const a1Price = roundUp2(
      catalogEntry?.catalogUnitPrice ??
        firstRev?.catalogBaselinePrice ??
        firstRev?.oldPrice ??
        0
    );
    const a1Date =
      catalogEntry?.baselineDate ||
      firstRev?.catalogBaselineDate ||
      '2026-01-12';
    const hasA1Already = matchingRevisions.some((r) => r.versionNumber === 1);
    if (!hasA1Already) {
      const a1Record: EnrichedStPriceAdjustmentRecord = {
        id: `history-a1-${catalogEntry?.product.id || targetExact}`,
        line: catalogEntry?.product.line_name || firstRev?.line || '—',
        customer:
          catalogEntry?.product.customer_short_name ||
          firstRev?.customer ||
          '—',
        productName:
          catalogEntry?.product.product_name || firstRev?.productName || '—',
        productCode:
          catalogEntry?.product.product_code ||
          firstRev?.productCode ||
          productCode,
        spec: catalogEntry?.product.specification || firstRev?.spec || '—',
        version: 'A1',
        previousVersion: null,
        category: 'Thay đổi định kỳ',
        changeContent:
          catalogEntry?.catalogUnitPrice !== null
            ? 'Mốc đơn giá ST gốc (A1) đồng bộ từ Danh mục sản phẩm.'
            : 'Mốc khởi đầu (A1) đồng bộ theo ngày đăng ký trong Danh mục sản phẩm.',
        appliedDate: a1Date,
        oldPrice: a1Price,
        newPrice: a1Price,
        changeRate: 0,
        catalogMatched: true,
        matchedCatalogProductId:
          catalogEntry?.product.id ?? firstRev?.matchedCatalogProductId ?? null,
        matchedCatalogProductCode:
          catalogEntry?.product.product_code ??
          firstRev?.matchedCatalogProductCode ??
          null,
        normalizedLookupCode: targetLookup,
        versionNumber: 1,
        previousVersionLabel: 'mốc gốc',
        catalogBaselinePrice: a1Price,
        catalogBaselineDate: a1Date,
      };
      return sortHistoryDesc([...matchingRevisions, a1Record]);
    }
  }

  return sortHistoryDesc(matchingRevisions);
}

/**
 * Interface khớp 100% với các cột của bảng `st_price_adjustments` trên Supabase.
 */
export interface StPriceAdjustment {
  id: string;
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
  created_at: string;
  updated_at: string;
}

export function roundAdjustmentPrice(value: number): number {
  return roundUp2(value);
}

export function roundAdjustmentRate(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 10) / 10;
}

export function normalizeStPriceAdjustmentCategory(
  raw: unknown
): StPriceAdjustmentCategory {
  const clean = String(raw ?? '').trim();
  if (!clean) return 'Khác';
  const hit = ST_PRICE_ADJUSTMENT_CATEGORIES.find(
    (cat) => cat.toLowerCase() === clean.toLowerCase()
  );
  return hit ?? clean;
}

/**
 * Chuẩn hóa chuỗi phiên bản ('a2' -> { version: 'A2', versionNum: 2 }, '10' -> { version: 'A10', versionNum: 10 }).
 */
export function normalizeAdjustmentVersion(raw: unknown): {
  version: string;
  versionNum: number;
} {
  const compact = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!compact) {
    return { version: '', versionNum: 0 };
  }
  const canonicalMatch = compact.match(/^A?0*(\d+)$/);
  if (canonicalMatch) {
    const num = Number(canonicalMatch[1]);
    if (Number.isFinite(num) && num >= 1) {
      return {
        version: `A${num}`,
        versionNum: num,
      };
    }
  }
  const trailingNum = parseAdjustmentVersionNumber(compact);
  return {
    version: compact,
    versionNum: trailingNum,
  };
}

export function normalizeStPriceAdjustmentRow(
  raw: Record<string, unknown>
): StPriceAdjustment {
  const appliedDate =
    toIsoDateOnly(
      typeof raw.applied_date === 'string' ? raw.applied_date : null
    ) || getLocalIsoDateToday();
  const ym = getAdjustmentYearMonth(appliedDate);
  const reportYear =
    Number.isFinite(Number(raw.report_year)) && Number(raw.report_year) >= 2000
      ? Math.trunc(Number(raw.report_year))
      : ym?.year ?? new Date().getFullYear();
  const reportMonth =
    Number.isFinite(Number(raw.report_month)) &&
    Number(raw.report_month) >= 1 &&
    Number(raw.report_month) <= 12
      ? Math.trunc(Number(raw.report_month))
      : ym?.month ?? 1;

  const { version, versionNum } = normalizeAdjustmentVersion(raw.version);
  const parsedVerNum =
    Number.isFinite(Number(raw.version_num)) && Number(raw.version_num) >= 1
      ? Math.trunc(Number(raw.version_num))
      : versionNum;

  const oldPrice = roundAdjustmentPrice(Number(raw.old_price ?? 0));
  const newPrice = roundAdjustmentPrice(Number(raw.new_price ?? 0));
  const rawRate =
    parsedVerNum <= 1
      ? 0
      : raw.change_rate !== null &&
        raw.change_rate !== undefined &&
        Number.isFinite(Number(raw.change_rate))
      ? roundAdjustmentRate(Number(raw.change_rate))
      : roundAdjustmentRate(computePriceChangeRatePercent(oldPrice, newPrice));

  const nowIso = new Date().toISOString();

  return {
    id: String(raw.id ?? ''),
    report_month: reportMonth,
    report_year: reportYear,
    line: String(raw.line ?? '').trim(),
    customer: String(raw.customer ?? '').trim(),
    product_name: String(raw.product_name ?? '').trim(),
    product_code: normalizeExactProductCode(raw.product_code),
    spec: String(raw.spec ?? '').trim(),
    version: version || 'A2',
    version_num: parsedVerNum >= 1 ? parsedVerNum : 2,
    change_category: normalizeStPriceAdjustmentCategory(raw.change_category),
    change_content: String(raw.change_content ?? '').trim(),
    applied_date: appliedDate,
    old_price: oldPrice,
    new_price: newPrice,
    change_rate: rawRate,
    registered_by:
      typeof raw.registered_by === 'string' && raw.registered_by.trim()
        ? raw.registered_by.trim()
        : null,
    confirmed_date: toIsoDateOnly(
      typeof raw.confirmed_date === 'string' ? raw.confirmed_date : null
    ),
    confirmed_by:
      typeof raw.confirmed_by === 'string' && raw.confirmed_by.trim()
        ? raw.confirmed_by.trim()
        : null,
    created_at:
      typeof raw.created_at === 'string' && raw.created_at.trim()
        ? raw.created_at
        : nowIso,
    updated_at:
      typeof raw.updated_at === 'string' && raw.updated_at.trim()
        ? raw.updated_at
        : nowIso,
  };
}

export function mapStPriceAdjustmentToRecord(
  row: StPriceAdjustment
): StPriceAdjustmentRecord {
  const oldPrice = roundUp2(row.old_price);
  const newPrice = roundUp2(row.new_price);
  return {
    id: row.id,
    line: row.line || '—',
    customer: row.customer || '—',
    productName: row.product_name || '—',
    productCode: row.product_code,
    spec: row.spec || '—',
    version: row.version,
    previousVersion:
      row.version_num > 2
        ? `A${row.version_num - 1}`
        : row.version_num === 2
        ? 'A1'
        : null,
    category: normalizeStPriceAdjustmentCategory(row.change_category),
    changeContent: row.change_content || '—',
    appliedDate: row.applied_date,
    oldPrice,
    newPrice,
    changeRate:
      row.version_num <= 1 || newPrice <= 0
        ? 0
        : roundAdjustmentRate(computePriceChangeRatePercent(oldPrice, newPrice)),
  };
}

export interface SuggestedAdjustmentDefaults {
  suggestedVersion: string;
  suggestedVersionNum: number;
  suggestedOldPrice: number;
  previousVersionLabel: string;
  hasCatalogBaselinePrice: boolean;
}

/**
 * Tự động gợi ý phiên bản tiếp theo (A2, A3...) và Đơn giá cũ liền kề khi chọn Mã hàng ở chế độ Thêm thủ công:
 * - Nếu đã có A2+: gợi ý version tiếp theo = max(version_num) + 1, Đơn giá cũ = new_price của phiên bản cao nhất đó.
 * - Nếu chưa có lần điều chỉnh nào: gợi ý A2, Đơn giá cũ = đơn giá gốc A1 trong Danh mục sản phẩm (nếu có).
 */
export function computeSuggestedNextVersionAndOldPrice(
  productCode: string,
  existingRevisions: ReadonlyArray<
    Pick<
      StPriceAdjustmentRecord,
      'productCode' | 'version' | 'appliedDate' | 'newPrice'
    >
  >,
  catalogIndex?: CatalogLookupIndex
): SuggestedAdjustmentDefaults {
  const targetExact = normalizeExactProductCode(productCode);
  const targetLookup = normalizeProductCodeForLookup(productCode);

  const matching = existingRevisions
    .map((r) => ({
      ...r,
      vNum: parseAdjustmentVersionNumber(r.version),
    }))
    .filter((r) => {
      if (r.vNum < 2) return false;
      const rExact = normalizeExactProductCode(r.productCode);
      const rLookup = normalizeProductCodeForLookup(r.productCode);
      return (
        (targetExact && rExact === targetExact) ||
        (targetLookup && rLookup === targetLookup)
      );
    })
    .sort((a, b) => {
      if (a.vNum !== b.vNum) return a.vNum - b.vNum;
      return a.appliedDate.localeCompare(b.appliedDate);
    });

  if (matching.length > 0) {
    const latest = matching[matching.length - 1];
    const nextNum = Math.max(2, latest.vNum + 1);
    return {
      suggestedVersion: `A${nextNum}`,
      suggestedVersionNum: nextNum,
      suggestedOldPrice: roundAdjustmentPrice(latest.newPrice),
      previousVersionLabel: normalizeAdjustmentVersion(latest.version).version || `A${latest.vNum}`,
      hasCatalogBaselinePrice: true,
    };
  }

  const catalogEntry = catalogIndex
    ? findCatalogProductMatch(catalogIndex, productCode)
    : null;
  const baseline = catalogEntry?.catalogUnitPrice;
  const existingA1 = existingRevisions.find((r) => {
    const vNum = parseAdjustmentVersionNumber(r.version);
    if (vNum !== 1 || !(r.newPrice > 0)) return false;
    const rExact = normalizeExactProductCode(r.productCode);
    const rLookup = normalizeProductCodeForLookup(r.productCode);
    return (
      (targetExact && rExact === targetExact) ||
      (targetLookup && rLookup === targetLookup)
    );
  });
  const hasBaseline =
    (baseline !== null && baseline !== undefined && baseline > 0) ||
    Boolean(existingA1);

  return {
    suggestedVersion: 'A2',
    suggestedVersionNum: 2,
    suggestedOldPrice:
      baseline !== null && baseline !== undefined && Number.isFinite(baseline) && baseline > 0
        ? roundAdjustmentPrice(baseline)
        : existingA1
        ? roundAdjustmentPrice(existingA1.newPrice)
        : 0,
    previousVersionLabel: 'A1',
    hasCatalogBaselinePrice: hasBaseline,
  };
}

export const ST_PRICE_ADJUSTMENTS_LOCAL_STORAGE_KEY =
  'st_price_adjustments_records_v1';

export function sortStPriceAdjustmentsDesc(
  rows: ReadonlyArray<StPriceAdjustment>
): StPriceAdjustment[] {
  return rows.slice().sort((a, b) => {
    const dateCmp = b.applied_date.localeCompare(a.applied_date);
    if (dateCmp !== 0) return dateCmp;
    if (b.version_num !== a.version_num) return b.version_num - a.version_num;
    return b.updated_at.localeCompare(a.updated_at);
  });
}

export function readLocalStPriceAdjustments(
  storage?: Pick<Storage, 'getItem'> | null
): StPriceAdjustment[] {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!targetStorage) return [];

  try {
    const raw = targetStorage.getItem(ST_PRICE_ADJUSTMENTS_LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortStPriceAdjustmentsDesc(
      parsed
        .filter((item) => item && typeof item === 'object')
        .map((item) =>
          normalizeStPriceAdjustmentRow(item as Record<string, unknown>)
        )
    );
  } catch {
    return [];
  }
}

export function writeLocalStPriceAdjustments(
  rows: ReadonlyArray<StPriceAdjustment>,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.localStorage
      : null;
  if (!targetStorage) return;

  try {
    targetStorage.setItem(
      ST_PRICE_ADJUSTMENTS_LOCAL_STORAGE_KEY,
      JSON.stringify(sortStPriceAdjustmentsDesc(rows))
    );
  } catch {
    // Bỏ qua lỗi quota/privacy mode
  }
}

export function upsertLocalStPriceAdjustment(
  candidate: StPriceAdjustment,
  options?: { matchById?: boolean },
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): StPriceAdjustment {
  const existing = readLocalStPriceAdjustments(storage);
  const nowIso = new Date().toISOString();
  const normalized = normalizeStPriceAdjustmentRow({
    ...candidate,
    updated_at: nowIso,
  });

  if (options?.matchById && normalized.id) {
    const conflict = existing.find(
      (r) =>
        r.id !== normalized.id &&
        r.product_code === normalized.product_code &&
        r.version === normalized.version
    );
    if (conflict) {
      throw new Error(
        `Mã hàng ${normalized.product_code} đã tồn tại phiên bản ${normalized.version}.`
      );
    }
    const idx = existing.findIndex((r) => r.id === normalized.id);
    const updatedRow: StPriceAdjustment =
      idx >= 0
        ? {
            ...normalized,
            created_at: existing[idx].created_at,
            updated_at: nowIso,
          }
        : {
            ...normalized,
            created_at: normalized.created_at || nowIso,
            updated_at: nowIso,
          };
    const nextList =
      idx >= 0
        ? existing.map((r, i) => (i === idx ? updatedRow : r))
        : [updatedRow, ...existing];
    writeLocalStPriceAdjustments(nextList, storage);
    return updatedRow;
  }

  const dupIdx = existing.findIndex(
    (r) =>
      r.product_code === normalized.product_code &&
      r.version === normalized.version
  );
  const savedId =
    dupIdx >= 0
      ? existing[dupIdx].id
      : normalized.id ||
        `local-pa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const savedRow: StPriceAdjustment = {
    ...normalized,
    id: savedId,
    created_at: dupIdx >= 0 ? existing[dupIdx].created_at : nowIso,
    updated_at: nowIso,
  };
  const nextList =
    dupIdx >= 0
      ? existing.map((r, i) => (i === dupIdx ? savedRow : r))
      : [savedRow, ...existing];
  writeLocalStPriceAdjustments(nextList, storage);
  return savedRow;
}

export function deleteLocalStPriceAdjustment(
  id: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): void {
  const cleanId = (id || '').trim();
  if (!cleanId) return;
  const existing = readLocalStPriceAdjustments(storage);
  const next = existing.filter((r) => r.id !== cleanId);
  if (next.length !== existing.length) {
    writeLocalStPriceAdjustments(next, storage);
  }
}

export interface StPriceAdjustmentPeriodAnalytics {
  totalCount: number;
  uniqueProductCount: number;
  decreaseCount: number;
  increaseCount: number;
  unchangedCount: number;
  totalOldPrice: number;
  totalNewPrice: number;
  totalChangeRatePercent: number;
  prevTotalCount: number;
  countDelta: number;
  categoryBreakdown: Array<{
    category: string;
    count: number;
    sharePercent: number;
    decreaseCount: number;
    increaseCount: number;
    totalOldPrice: number;
    totalNewPrice: number;
    changeRatePercent: number;
  }>;
}

export function computeStPriceAdjustmentPeriodAnalytics(params: {
  adjustments: ReadonlyArray<StPriceAdjustment>;
  currentStart: string;
  currentEnd: string;
  prevStart: string;
  prevEnd: string;
  configuredCategories?: ReadonlyArray<string>;
}): StPriceAdjustmentPeriodAnalytics {
  const {
    adjustments,
    currentStart,
    currentEnd,
    prevStart,
    prevEnd,
    configuredCategories = ST_PRICE_ADJUSTMENT_CATEGORIES,
  } = params;

  const validRevisions = adjustments.filter((a) => a.version_num >= 2);
  const inRange = (iso: string, start: string, end: string) =>
    Boolean(iso) && iso >= start && iso <= end;

  const curList = validRevisions.filter((a) =>
    inRange(a.applied_date, currentStart, currentEnd)
  );
  const prevList = validRevisions.filter((a) =>
    inRange(a.applied_date, prevStart, prevEnd)
  );

  let decreaseCount = 0;
  let increaseCount = 0;
  let unchangedCount = 0;
  let totalOldPrice = 0;
  let totalNewPrice = 0;
  const uniqueCodes = new Set<string>();

  const catBuckets = new Map<
    string,
    {
      category: string;
      count: number;
      decreaseCount: number;
      increaseCount: number;
      totalOldPrice: number;
      totalNewPrice: number;
    }
  >();

  for (const cat of configuredCategories) {
    const clean = (cat || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!catBuckets.has(key)) {
      catBuckets.set(key, {
        category: clean,
        count: 0,
        decreaseCount: 0,
        increaseCount: 0,
        totalOldPrice: 0,
        totalNewPrice: 0,
      });
    }
  }

  for (const row of curList) {
    const codeKey =
      normalizeProductCodeForLookup(row.product_code) ||
      normalizeExactProductCode(row.product_code);
    if (codeKey) uniqueCodes.add(codeKey);

    const oldP = Number(row.old_price) || 0;
    const newP = Number(row.new_price) || 0;
    const rate = newP > 0 ? computePriceChangeRatePercent(oldP, newP) : 0;
    if (newP > 0) {
      if (rate < -0.001) decreaseCount += 1;
      else if (rate > 0.001) increaseCount += 1;
      else unchangedCount += 1;
      totalOldPrice += oldP;
      totalNewPrice += newP;
    } else {
      unchangedCount += 1;
    }

    const catLabel = normalizeStPriceAdjustmentCategory(row.change_category);
    const catKey = catLabel.toLowerCase();
    let bucket = catBuckets.get(catKey);
    if (!bucket) {
      bucket = {
        category: catLabel,
        count: 0,
        decreaseCount: 0,
        increaseCount: 0,
        totalOldPrice: 0,
        totalNewPrice: 0,
      };
      catBuckets.set(catKey, bucket);
    }
    bucket.count += 1;
    if (newP > 0) {
      if (rate < -0.001) bucket.decreaseCount += 1;
      else if (rate > 0.001) bucket.increaseCount += 1;
      bucket.totalOldPrice += oldP;
      bucket.totalNewPrice += newP;
    }
  }

  const roundedTotalOld = roundUp2(totalOldPrice);
  const roundedTotalNew = roundUp2(totalNewPrice);

  const totalChangeRatePercent =
    roundedTotalNew > 0
      ? roundAdjustmentRate(
          computePriceChangeRatePercent(roundedTotalOld, roundedTotalNew)
        )
      : 0;

  const categoryBreakdown = Array.from(catBuckets.values())
    .map((b) => {
      const catOld = roundUp2(b.totalOldPrice);
      const catNew = roundUp2(b.totalNewPrice);
      return {
        category: b.category,
        count: b.count,
        sharePercent:
          curList.length > 0
            ? Number(((b.count / curList.length) * 100).toFixed(1))
            : 0,
        decreaseCount: b.decreaseCount,
        increaseCount: b.increaseCount,
        totalOldPrice: catOld,
        totalNewPrice: catNew,
        changeRatePercent:
          catNew > 0
            ? roundAdjustmentRate(computePriceChangeRatePercent(catOld, catNew))
            : 0,
      };
    })
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, 'vi'));

  return {
    totalCount: curList.length,
    uniqueProductCount: uniqueCodes.size,
    decreaseCount,
    increaseCount,
    unchangedCount,
    totalOldPrice: roundAdjustmentPrice(totalOldPrice),
    totalNewPrice: roundAdjustmentPrice(totalNewPrice),
    totalChangeRatePercent,
    prevTotalCount: prevList.length,
    countDelta: curList.length - prevList.length,
    categoryBreakdown,
  };
}




