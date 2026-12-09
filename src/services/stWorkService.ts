import { getOvertimeSupabaseClient, overtimeSupabase } from './supabaseClient';
import { sanitizePublicImageUrl } from './externalImageStorage';
import {
  dedupeCacheFetch,
  getCache,
  getCacheGeneration,
  invalidateCache,
  isCacheFresh,
  setCache,
  subscribeCache,
} from './appCache';
import {
  encodeQuoteMetaIntoNotes,
  encodeStepsIntoNotes,
  extractEncodedStepsFromNotes,
  extractQuoteMetaFromNotes,
  getLocalIsoDateToday,
  isNewProductCompleted,
  normalizeStChangeRequestRow,
  normalizeStCustomerQuoteRow,
  normalizeStCustomerQuoteStatus,
  normalizeStCustomerRow,
  normalizeStLineRow,
  normalizeStLotResult,
  normalizeStNewProductStatusRow,
  normalizeStProductRow,
  normalizeStVerificationRow,
  normalizeStVerificationStatus,
  StChangeRequest,
  StChangeRequestStatus,
  StCustomer,
  StCustomerQuote,
  StCustomerQuoteStatus,
  StLine,
  StLotResult,
  StNewProductStatus,
  StProduct,
  StRealtimeChangeEvent,
  StVerification,
  StVerificationStatus,
  toIsoDateOnly,
} from '../utils/stWorkLogic';
import {
  hasProgressFieldsInRow,
  normalizeProductCode,
  resolveImportedProductCreatedAt,
  resolveOverwriteProductFields,
  ST_PRODUCT_IMPORT_BATCH_SIZE,
  StImportDuplicateMode,
} from '../utils/stProductImportLogic';
import {
  computePriceChangeRatePercent,
  deleteLocalStPriceAdjustment,
  getAdjustmentYearMonth,
  getDefaultPriceAdjustmentCategories,
  normalizeAdjustmentVersion,
  normalizeExactProductCode,
  normalizeProductCodeForLookup,
  normalizeStPriceAdjustmentCategory,
  normalizeStPriceAdjustmentRow,
  readLocalPriceAdjustmentCategories,
  readLocalStPriceAdjustments,
  roundAdjustmentPrice,
  roundAdjustmentRate,
  sanitizePriceAdjustmentCategories,
  sortStPriceAdjustmentsDesc,
  StPriceAdjustment,
  upsertLocalStPriceAdjustment,
  writeLocalPriceAdjustmentCategories,
} from '../utils/stPriceAdjustmentsLogic';
import {
  applySmartMergeToDbPayload,
  PriceAdjustmentImportMode,
  SanitizedStPriceAdjustmentDbPayload,
  sanitizePriceAdjustmentDbRow,
} from '../utils/stPriceAdjustmentLogic';

export type { StPriceAdjustment };

export {
  getOvertimeSupabaseClient,
  getSupabaseClient,
  HR_IMAGES_BUCKET,
  overtimeSupabase,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from './supabaseClient';

export {
  compressImageClientSide,
  deleteImageFromHrBucket,
  uploadImageToHrBucket,
} from '../utils/supabaseService';

export interface StWorkSnapshot {
  lines: StLine[];
  customers: StCustomer[];
  products: StProduct[];
  newProductStatuses: StNewProductStatus[];
  changeRequests: StChangeRequest[];
  customerQuotes: StCustomerQuote[];
  stVerifications: StVerification[];
  priceAdjustments: StPriceAdjustment[];
  priceAdjustmentCategories: string[];
}

export const ST_WORK_TABLES = [
  'st_lines',
  'st_customers',
  'st_products',
  'st_new_product_status',
  'st_price_adjustments',
  'st_change_requests',
  'st_customer_quotes',
  'st_verification',
] as const;

export type StWorkTableName = (typeof ST_WORK_TABLES)[number];

export const ST_CACHE_KEYS = {
  PREFIX: 'st:',
  LINES: 'st:lines',
  CUSTOMERS: 'st:customers',
  PRODUCTS_PREFIX: 'st:products',
  PRODUCTS_SUMMARY: 'st:products:summary',
  PRODUCTS_FULL: 'st:products:full',
  STATUSES_PREFIX: 'st:statuses',
  STATUSES_PRICE_SUMMARY: 'st:statuses:price_summary',
  STATUSES_FULL: 'st:statuses:full',
  CHANGE_REQUESTS_PREFIX: 'st:change_requests:',
  CHANGE_REQUESTS_ALL: 'st:change_requests:ALL',
  CUSTOMER_QUOTES_PREFIX: 'st:customer_quotes:',
  CUSTOMER_QUOTES_ALL: 'st:customer_quotes:ALL',
  VERIFICATIONS: 'st:verifications',
  PRICE_ADJUSTMENTS_PREFIX: 'st:price_adjustments:',
  PRICE_ADJUSTMENTS_ALL: 'st:price_adjustments:ALL',
  PRICE_CATEGORIES: 'st:price_categories',
} as const;

export const ST_LINES_SELECT_COLUMNS =
  'id,name,description,sort_order,created_at';
export const ST_CUSTOMERS_SELECT_COLUMNS =
  'id,short_name,full_name,notes,created_at';
export const ST_CHANGE_REQUESTS_SELECT_COLUMNS =
  'id,request_code,department,assigned_group,process_stage,content,received_at,product_code,specification,status,processed_at,applied_version,notes,attachment_url,created_at,updated_at';
export const ST_CUSTOMER_QUOTES_RICH_COLUMNS =
  'id,quote_code,customer_short_name,source_department,assignee_name,attachment_url,product_query,spec_info,received_at,due_date,quoted_at,status,notes,created_at,updated_at';
export const ST_CUSTOMER_QUOTES_MID_COLUMNS =
  'id,quote_code,customer_short_name,product_query,spec_info,received_at,due_date,quoted_at,status,notes,created_at,updated_at';
export const ST_CUSTOMER_QUOTES_CODE_COLUMNS =
  'id,quote_code,customer_short_name,quoted_at,status,notes,created_at,updated_at';
export const ST_CUSTOMER_QUOTES_MINIMAL_COLUMNS =
  'id,customer_short_name,quoted_at,status,notes,created_at,updated_at';
export const ST_VERIFICATION_SELECT_COLUMNS =
  'id,product_id,st_status,lot1_result,lot2_result,lot3_result,lot1_note,lot2_note,lot3_note,standard_st,actual_st,standard_workers,actual_workers,conclusion,created_at,updated_at';
export const ST_VERIFICATION_PRODUCT_EMBED_COLUMNS =
  'st_products(id,line_name,customer_short_name,product_name,product_code,specification,created_at,updated_at)';

export async function fetchStLines(): Promise<StLine[]> {
  return dedupeCacheFetch(ST_CACHE_KEYS.LINES, async () => {
    const startGen = getCacheGeneration(ST_CACHE_KEYS.LINES);
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_lines?select=${ST_LINES_SELECT_COLUMNS}&order=sort_order.asc,created_at.asc`
    );
    const normalized = Array.isArray(rows) ? rows.map(normalizeStLineRow) : [];
    if (getCacheGeneration(ST_CACHE_KEYS.LINES) === startGen) {
      setCache(ST_CACHE_KEYS.LINES, normalized, true);
    }
    return normalized;
  });
}

export async function fetchStCustomers(): Promise<StCustomer[]> {
  return dedupeCacheFetch(ST_CACHE_KEYS.CUSTOMERS, async () => {
    const startGen = getCacheGeneration(ST_CACHE_KEYS.CUSTOMERS);
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_customers?select=${ST_CUSTOMERS_SELECT_COLUMNS}&order=short_name.asc,created_at.desc`
    );
    const normalized = Array.isArray(rows)
      ? rows.map(normalizeStCustomerRow)
      : [];
    if (getCacheGeneration(ST_CACHE_KEYS.CUSTOMERS) === startGen) {
      setCache(ST_CACHE_KEYS.CUSTOMERS, normalized, true);
    }
    return normalized;
  });
}

async function fetchAllPaginatedRows(
  tableQueryWithoutRange: string,
  pageSize: number = 1000
): Promise<Record<string, unknown>[]> {
  const allRows: Record<string, unknown>[] = [];
  let offset = 0;

  while (true) {
    const sep = tableQueryWithoutRange.includes('?') ? '&' : '?';
    const batch = await overtimeSupabase.request<Record<string, unknown>[]>(
      `${tableQueryWithoutRange}${sep}limit=${pageSize}&offset=${offset}`
    );
    if (!Array.isArray(batch) || batch.length === 0) {
      break;
    }
    allRows.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return allRows;
}

export const ST_PRODUCTS_SUMMARY_COLUMNS =
  'id,line_name,customer_short_name,product_name,product_code,specification,created_at,updated_at';
export const ST_PRODUCTS_FULL_COLUMNS =
  'id,line_name,customer_short_name,product_name,product_code,specification,image_url,created_at,updated_at';

export const ST_NEW_PRODUCT_STATUS_PRICE_SUMMARY_COLUMNS =
  'id,product_id,unit_price,price_applied_at,price_created_at,updated_at';
export const ST_NEW_PRODUCT_STATUS_PRICE_SUMMARY_WITH_ST_DATE_COLUMNS =
  'id,product_id,unit_price,price_applied_at,price_created_at,st_date,updated_at';
export const ST_NEW_PRODUCT_STATUS_BASE_COLUMNS =
  'id,product_id,has_process,process_created_at,has_unit_price,unit_price,currency,price_created_at,price_applied_at,notes,updated_at';
export const ST_NEW_PRODUCT_STATUS_SIGNING_COLUMNS =
  'id,product_id,has_process,process_created_at,has_unit_price,unit_price,currency,price_created_at,price_applied_at,has_signing,signing_date,notes,updated_at';
export const ST_NEW_PRODUCT_STATUS_FULL_COLUMNS =
  'id,product_id,has_process,process_created_at,has_unit_price,unit_price,currency,price_created_at,price_applied_at,has_signing,signing_date,has_process_erp,process_erp_date,has_st,st_date,has_stage_win,stage_win_date,has_stage_cut,stage_cut_date,has_stage_sol,stage_sol_date,has_stage_ass,stage_ass_date,has_stage_imp,stage_imp_date,has_stage_sol2,stage_sol2_date,has_stage_fin,stage_fin_date,notes,updated_at';

export const ST_PRICE_ADJUSTMENTS_SELECT_COLUMNS =
  'id,report_month,report_year,line,customer,product_name,product_code,spec,version,version_num,change_category,change_content,applied_date,old_price,new_price,change_rate,registered_by,confirmed_date,confirmed_by,created_at,updated_at';

export type StProductsSelectMode = 'full' | 'summary';
export type StNewProductStatusesSelectMode = 'full' | 'price_summary';

function stripProductImagesForCache(
  products: ReadonlyArray<StProduct>
): StProduct[] {
  return products.map((p) =>
    p.image_url === null ? p : { ...p, image_url: null }
  );
}

function normalizeOptionalYear(year?: number | null): number | null {
  if (typeof year !== 'number' || !Number.isFinite(year)) return null;
  const truncated = Math.trunc(year);
  return truncated >= 2000 && truncated <= 2100 ? truncated : null;
}

export function getCachedStLines(): StLine[] | null {
  return getCache<StLine[]>(ST_CACHE_KEYS.LINES);
}

export function getCachedStCustomers(): StCustomer[] | null {
  return getCache<StCustomer[]>(ST_CACHE_KEYS.CUSTOMERS);
}

export function getCachedStProducts(
  selectMode: StProductsSelectMode = 'summary'
): StProduct[] | null {
  const exactKey =
    selectMode === 'full'
      ? ST_CACHE_KEYS.PRODUCTS_FULL
      : ST_CACHE_KEYS.PRODUCTS_SUMMARY;
  const exact = getCache<StProduct[]>(exactKey);
  if (exact !== null) return exact;
  if (selectMode === 'summary') {
    const full = getCache<StProduct[]>(ST_CACHE_KEYS.PRODUCTS_FULL);
    if (full !== null) return full;
  }
  return null;
}

export function getCachedStNewProductStatuses(
  selectMode: StNewProductStatusesSelectMode = 'price_summary'
): StNewProductStatus[] | null {
  const exactKey =
    selectMode === 'full'
      ? ST_CACHE_KEYS.STATUSES_FULL
      : ST_CACHE_KEYS.STATUSES_PRICE_SUMMARY;
  const exact = getCache<StNewProductStatus[]>(exactKey);
  if (exact !== null) return exact;
  if (selectMode === 'price_summary') {
    const full = getCache<StNewProductStatus[]>(ST_CACHE_KEYS.STATUSES_FULL);
    if (full !== null) return full;
  }
  return null;
}

export const getCachedStNewProducts = getCachedStNewProductStatuses;

export function getCachedStChangeRequests(
  year?: number | null
): StChangeRequest[] | null {
  const yearNum = normalizeOptionalYear(year);
  const key =
    yearNum !== null
      ? `${ST_CACHE_KEYS.CHANGE_REQUESTS_PREFIX}${yearNum}`
      : ST_CACHE_KEYS.CHANGE_REQUESTS_ALL;
  const exact = getCache<StChangeRequest[]>(key);
  if (exact !== null) return exact;

  if (yearNum !== null) {
    const all = getCache<StChangeRequest[]>(ST_CACHE_KEYS.CHANGE_REQUESTS_ALL);
    if (all !== null) {
      const prefix = `${yearNum}-`;
      return all.filter((r) => (r.received_at || '').startsWith(prefix));
    }
  }
  return null;
}

export function getCachedStCustomerQuotes(
  year?: number | null
): StCustomerQuote[] | null {
  const yearNum = normalizeOptionalYear(year);
  const key =
    yearNum !== null
      ? `${ST_CACHE_KEYS.CUSTOMER_QUOTES_PREFIX}${yearNum}`
      : ST_CACHE_KEYS.CUSTOMER_QUOTES_ALL;
  const exact = getCache<StCustomerQuote[]>(key);
  if (exact !== null) return exact;

  if (yearNum !== null) {
    const all = getCache<StCustomerQuote[]>(ST_CACHE_KEYS.CUSTOMER_QUOTES_ALL);
    if (all !== null) {
      const prefix = `${yearNum}-`;
      return all.filter((q) => {
        const refDate = toIsoDateOnly(q.received_at) || toIsoDateOnly(q.created_at);
        return refDate.startsWith(prefix);
      });
    }
  }
  return null;
}

export const getCachedStCustomerQuotations = getCachedStCustomerQuotes;

export function getCachedStVerifications(): StVerification[] | null {
  return getCache<StVerification[]>(ST_CACHE_KEYS.VERIFICATIONS);
}

export function getCachedStPriceAdjustments(
  year?: number | null
): StPriceAdjustment[] | null {
  const yearNum = normalizeOptionalYear(year);
  const cacheKeySuffix = yearNum !== null ? String(yearNum) : 'ALL';
  const exactKey = `${ST_CACHE_KEYS.PRICE_ADJUSTMENTS_PREFIX}${cacheKeySuffix}`;

  const exactMem = getCache<StPriceAdjustment[]>(exactKey);
  if (exactMem !== null) {
    return sortStPriceAdjustmentsDesc(exactMem);
  }

  if (yearNum !== null) {
    const allRows = getCache<StPriceAdjustment[]>(
      ST_CACHE_KEYS.PRICE_ADJUSTMENTS_ALL
    );
    if (allRows !== null) {
      return sortStPriceAdjustmentsDesc(
        allRows.filter((r) => r.report_year === yearNum)
      );
    }
  }

  return null;
}

export function getCachedStPriceAdjustmentCategories(): string[] {
  const cached = getCache<string[]>(ST_CACHE_KEYS.PRICE_CATEGORIES);
  if (cached && cached.length > 0) {
    return cached;
  }
  const local = readLocalPriceAdjustmentCategories();
  return local.length > 0 ? local : getDefaultPriceAdjustmentCategories();
}

export function subscribeStWorkCache<T = unknown>(
  key: string,
  callback: (data: T | null) => void
): () => void {
  return subscribeCache<T>(key, callback);
}

export function isStWorkCacheFresh(
  key: string,
  ttlMs?: number
): boolean {
  return isCacheFresh(key, ttlMs);
}

export type StWorkCacheScope =
  | 'all'
  | 'lines'
  | 'customers'
  | 'products'
  | 'statuses'
  | 'change_requests'
  | 'customer_quotes'
  | 'verifications'
  | 'adjustments'
  | 'categories';

export function invalidateStWorkCache(scope: StWorkCacheScope = 'all'): void {
  if (scope === 'all') {
    invalidateCache(ST_CACHE_KEYS.PREFIX);
    return;
  }
  if (scope === 'lines') {
    invalidateCache(ST_CACHE_KEYS.LINES);
    return;
  }
  if (scope === 'customers') {
    invalidateCache(ST_CACHE_KEYS.CUSTOMERS);
    return;
  }
  if (scope === 'products') {
    invalidateCache(ST_CACHE_KEYS.PRODUCTS_PREFIX);
    return;
  }
  if (scope === 'statuses') {
    invalidateCache(ST_CACHE_KEYS.STATUSES_PREFIX);
    return;
  }
  if (scope === 'change_requests') {
    invalidateCache(ST_CACHE_KEYS.CHANGE_REQUESTS_PREFIX);
    return;
  }
  if (scope === 'customer_quotes') {
    invalidateCache(ST_CACHE_KEYS.CUSTOMER_QUOTES_PREFIX);
    return;
  }
  if (scope === 'verifications') {
    invalidateCache(ST_CACHE_KEYS.VERIFICATIONS);
    return;
  }
  if (scope === 'adjustments') {
    invalidateCache(ST_CACHE_KEYS.PRICE_ADJUSTMENTS_PREFIX);
    return;
  }
  if (scope === 'categories') {
    invalidateCache(ST_CACHE_KEYS.PRICE_CATEGORIES);
  }
}

export async function fetchStProducts(options?: {
  selectMode?: StProductsSelectMode;
}): Promise<StProduct[]> {
  const selectMode: StProductsSelectMode = options?.selectMode ?? 'full';
  const selectColumns =
    selectMode === 'summary'
      ? ST_PRODUCTS_SUMMARY_COLUMNS
      : ST_PRODUCTS_FULL_COLUMNS;
  const cacheKey =
    selectMode === 'full'
      ? ST_CACHE_KEYS.PRODUCTS_FULL
      : ST_CACHE_KEYS.PRODUCTS_SUMMARY;

  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    const rows = await fetchAllPaginatedRows(
      `st_products?select=${selectColumns}&order=created_at.desc,product_code.asc`
    );
    const normalized = rows.map(normalizeStProductRow);
    if (getCacheGeneration(cacheKey) === startGen) {
      if (selectMode === 'full') {
        setCache(ST_CACHE_KEYS.PRODUCTS_FULL, normalized, false);
        setCache(
          ST_CACHE_KEYS.PRODUCTS_SUMMARY,
          stripProductImagesForCache(normalized),
          true
        );
      } else {
        setCache(
          ST_CACHE_KEYS.PRODUCTS_SUMMARY,
          stripProductImagesForCache(normalized),
          true
        );
      }
    }
    return normalized;
  });
}

export async function fetchStNewProductStatuses(options?: {
  selectMode?: StNewProductStatusesSelectMode;
  year?: number | null;
}): Promise<StNewProductStatus[]> {
  const selectMode: StNewProductStatusesSelectMode =
    options?.selectMode ?? 'full';
  const yearNum = normalizeOptionalYear(options?.year);
  const baseCacheKey =
    selectMode === 'full'
      ? ST_CACHE_KEYS.STATUSES_FULL
      : ST_CACHE_KEYS.STATUSES_PRICE_SUMMARY;
  const cacheKey =
    yearNum !== null ? `${baseCacheKey}:${yearNum}` : baseCacheKey;

  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    let rows: Record<string, unknown>[] = [];

    const yearFilterParam =
      yearNum !== null
        ? `&or=(updated_at.gte.${yearNum}-01-01T00:00:00Z,price_applied_at.gte.${yearNum}-01-01,updated_at.is.null)`
        : '';

    if (selectMode === 'price_summary') {
      const summaryColumns =
        supportsNativeTwoStepColumns === true
          ? ST_NEW_PRODUCT_STATUS_PRICE_SUMMARY_WITH_ST_DATE_COLUMNS
          : ST_NEW_PRODUCT_STATUS_PRICE_SUMMARY_COLUMNS;
      try {
        rows = await fetchAllPaginatedRows(
          `st_new_product_status?select=${summaryColumns}${yearFilterParam}&order=updated_at.desc`
        );
      } catch (err) {
        if (
          supportsNativeTwoStepColumns === true &&
          isMissingWorkflowColumnError(err)
        ) {
          supportsNativeTwoStepColumns = false;
          rows = await fetchAllPaginatedRows(
            `st_new_product_status?select=${ST_NEW_PRODUCT_STATUS_PRICE_SUMMARY_COLUMNS}${yearFilterParam}&order=updated_at.desc`
          );
        } else {
          throw err;
        }
      }

      const normalized = rows.map(normalizeStNewProductStatusRow);
      if (getCacheGeneration(cacheKey) === startGen) {
        setCache(cacheKey, normalized, yearNum === null);
      }
      return normalized;
    }

    const fetchWithCols = (cols: string) =>
      fetchAllPaginatedRows(
        `st_new_product_status?select=${cols}${yearFilterParam}&order=updated_at.desc`
      );

    if (
      supportsNativeTwoStepColumns !== false &&
      supportsNativeStageColumns !== false
    ) {
      try {
        rows = await fetchWithCols(ST_NEW_PRODUCT_STATUS_FULL_COLUMNS);
        supportsNativeTwoStepColumns = true;
        supportsNativeStageColumns = true;
        supportsNativeSigningColumns = true;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeTwoStepColumns = false;
          supportsNativeStageColumns = false;
        } else {
          throw err;
        }
      }
    }

    if (
      rows.length === 0 &&
      (supportsNativeTwoStepColumns === false ||
        supportsNativeStageColumns === false)
    ) {
      if (supportsNativeSigningColumns !== false) {
        try {
          rows = await fetchWithCols(ST_NEW_PRODUCT_STATUS_SIGNING_COLUMNS);
          supportsNativeSigningColumns = true;
        } catch (err) {
          if (isMissingWorkflowColumnError(err)) {
            supportsNativeSigningColumns = false;
            rows = await fetchWithCols(ST_NEW_PRODUCT_STATUS_BASE_COLUMNS);
          } else {
            throw err;
          }
        }
      } else {
        rows = await fetchWithCols(ST_NEW_PRODUCT_STATUS_BASE_COLUMNS);
      }
    }

    if (rows.length > 0 && 'has_process_erp' in rows[0]) {
      supportsNativeTwoStepColumns =
        'has_process_erp' in rows[0] && 'has_st' in rows[0];
      supportsNativeStageColumns =
        'has_stage_win' in rows[0] && 'has_stage_fin' in rows[0];
      supportsNativeSigningColumns =
        'has_signing' in rows[0] && 'signing_date' in rows[0];
    }

    const normalized = rows.map(normalizeStNewProductStatusRow);
    if (getCacheGeneration(cacheKey) === startGen) {
      if (yearNum === null) {
        setCache(ST_CACHE_KEYS.STATUSES_FULL, normalized, true);
        setCache(ST_CACHE_KEYS.STATUSES_PRICE_SUMMARY, normalized, false);
      } else {
        setCache(cacheKey, normalized, false);
      }
    }
    return normalized;
  });
}

export const fetchStNewProducts = fetchStNewProductStatuses;

export async function fetchStChangeRequests(
  year?: number | null
): Promise<StChangeRequest[]> {
  const yearNum = normalizeOptionalYear(year);
  const cacheKey =
    yearNum !== null
      ? `${ST_CACHE_KEYS.CHANGE_REQUESTS_PREFIX}${yearNum}`
      : ST_CACHE_KEYS.CHANGE_REQUESTS_ALL;

  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    const yearFilter =
      yearNum !== null
        ? `&received_at=gte.${yearNum}-01-01&received_at=lte.${yearNum}-12-31`
        : '';
    const rows = await fetchAllPaginatedRows(
      `st_change_requests?select=${ST_CHANGE_REQUESTS_SELECT_COLUMNS}${yearFilter}&order=received_at.desc,created_at.desc`
    );
    const normalized = rows.map(normalizeStChangeRequestRow);
    if (getCacheGeneration(cacheKey) === startGen) {
      setCache(cacheKey, normalized, yearNum === null);
    }
    return normalized;
  });
}

export async function fetchStCustomerQuotes(
  year?: number | null
): Promise<StCustomerQuote[]> {
  const yearNum = normalizeOptionalYear(year);
  const cacheKey =
    yearNum !== null
      ? `${ST_CACHE_KEYS.CUSTOMER_QUOTES_PREFIX}${yearNum}`
      : ST_CACHE_KEYS.CUSTOMER_QUOTES_ALL;

  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);

    const requestWithCols = async (
      cols: string,
      includeReceivedAtFilter: boolean
    ): Promise<Record<string, unknown>[]> => {
      const yearExpr =
        yearNum !== null
          ? includeReceivedAtFilter
            ? `&or=(and(received_at.gte.${yearNum}-01-01,received_at.lte.${yearNum}-12-31),and(received_at.is.null,created_at.gte.${yearNum}-01-01T00:00:00Z,created_at.lte.${yearNum}-12-31T23:59:59Z))`
            : `&created_at=gte.${yearNum}-01-01T00:00:00Z&created_at=lte.${yearNum}-12-31T23:59:59Z`
          : '';
      return fetchAllPaginatedRows(
        `st_customer_quotes?select=${cols}${yearExpr}&order=created_at.desc`
      );
    };

    let rows: Record<string, unknown>[] = [];
    let resolved = false;

    if (supportsQuoteRichColumns !== false) {
      try {
        rows = await requestWithCols(ST_CUSTOMER_QUOTES_RICH_COLUMNS, true);
        supportsQuoteRichColumns = true;
        supportsQuoteExtendedColumns = true;
        supportsQuoteCodeColumn = true;
        resolved = true;
      } catch (err) {
        if (!isMissingWorkflowColumnError(err)) throw err;
        supportsQuoteRichColumns = false;
      }
    }

    if (!resolved && supportsQuoteExtendedColumns !== false) {
      try {
        rows = await requestWithCols(ST_CUSTOMER_QUOTES_MID_COLUMNS, true);
        supportsQuoteExtendedColumns = true;
        supportsQuoteCodeColumn = true;
        resolved = true;
      } catch (err) {
        if (!isMissingWorkflowColumnError(err)) throw err;
        supportsQuoteExtendedColumns = false;
      }
    }

    if (!resolved && supportsQuoteCodeColumn !== false) {
      try {
        rows = await requestWithCols(ST_CUSTOMER_QUOTES_CODE_COLUMNS, false);
        supportsQuoteCodeColumn = true;
        resolved = true;
      } catch (err) {
        if (!isMissingWorkflowColumnError(err)) throw err;
        supportsQuoteCodeColumn = false;
      }
    }

    if (!resolved) {
      rows = await requestWithCols(ST_CUSTOMER_QUOTES_MINIMAL_COLUMNS, false);
    }

    const normalized = Array.isArray(rows)
      ? rows.map(normalizeStCustomerQuoteRow)
      : [];
    if (getCacheGeneration(cacheKey) === startGen) {
      setCache(cacheKey, normalized, yearNum === null);
    }
    return normalized;
  });
}

export const fetchStCustomerQuotations = fetchStCustomerQuotes;

export async function fetchStVerifications(): Promise<StVerification[]> {
  return dedupeCacheFetch(ST_CACHE_KEYS.VERIFICATIONS, async () => {
    const startGen = getCacheGeneration(ST_CACHE_KEYS.VERIFICATIONS);
    let rows: Record<string, unknown>[];
    try {
      rows = await fetchAllPaginatedRows(
        `st_verification?select=${ST_VERIFICATION_SELECT_COLUMNS},${ST_VERIFICATION_PRODUCT_EMBED_COLUMNS}&order=created_at.desc`
      );
    } catch {
      rows = await fetchAllPaginatedRows(
        `st_verification?select=${ST_VERIFICATION_SELECT_COLUMNS}&order=created_at.desc`
      );
    }
    const normalized = rows.map(normalizeStVerificationRow);
    if (getCacheGeneration(ST_CACHE_KEYS.VERIFICATIONS) === startGen) {
      setCache(ST_CACHE_KEYS.VERIFICATIONS, normalized, true);
    }
    return normalized;
  });
}

export async function fetchAllStWorkData(): Promise<StWorkSnapshot> {
  const [
    lines,
    customers,
    products,
    newProductStatuses,
    changeRequests,
    customerQuotes,
    stVerifications,
    priceAdjustments,
    priceAdjustmentCategories,
  ] = await Promise.all([
    fetchStLines(),
    fetchStCustomers(),
    fetchStProducts({ selectMode: 'full' }),
    fetchStNewProductStatuses({ selectMode: 'full' }),
    fetchStChangeRequests(),
    fetchStCustomerQuotes(),
    fetchStVerifications(),
    fetchStPriceAdjustments().catch(() => readLocalStPriceAdjustments()),
    fetchStPriceAdjustmentCategories().catch(() =>
      readLocalPriceAdjustmentCategories()
    ),
  ]);

  let syncedStatuses = newProductStatuses;
  try {
    const missingCreated = await ensureMissingStNewProductStatuses(
      products,
      newProductStatuses
    );
    if (missingCreated.length > 0) {
      syncedStatuses = [...missingCreated, ...newProductStatuses];
      setCache(ST_CACHE_KEYS.STATUSES_FULL, syncedStatuses, true);
      setCache(ST_CACHE_KEYS.STATUSES_PRICE_SUMMARY, syncedStatuses, false);
    }
  } catch {
    // Non-fatal: UI still renders every st_products row via mergeProductsWithStatus
  }

  return {
    lines,
    customers,
    products,
    newProductStatuses: syncedStatuses,
    changeRequests,
    customerQuotes,
    stVerifications,
    priceAdjustments,
    priceAdjustmentCategories,
  };
}

// ==========================================
// 1. ST LINES CRUD (`st_lines`)
// ==========================================

export async function createStLine(input: {
  name: string;
  description?: string | null;
  sort_order?: number;
}): Promise<StLine> {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Vui lòng nhập tên Line.');
  }
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    'st_lines?select=*',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        name: cleanName,
        description: input.description?.trim() || null,
        sort_order: typeof input.sort_order === 'number' ? input.sort_order : 0,
      }),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không thể tạo Line mới trên Supabase.');
  }
  invalidateStWorkCache('lines');
  return normalizeStLineRow(rows[0]);
}

export async function updateStLine(
  id: string,
  input: {
    name: string;
    description?: string | null;
    sort_order?: number;
  }
): Promise<StLine> {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Tên Line không được để trống.');
  }
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_lines?id=eq.${encodeURIComponent(id)}&select=*`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        name: cleanName,
        description: input.description?.trim() || null,
        ...(typeof input.sort_order === 'number'
          ? { sort_order: input.sort_order }
          : {}),
      }),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không tìm thấy Line cần cập nhật.');
  }
  invalidateStWorkCache('lines');
  return normalizeStLineRow(rows[0]);
}

export async function deleteStLine(id: string): Promise<void> {
  await overtimeSupabase.request<void>(
    `st_lines?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  invalidateStWorkCache('lines');
}

// ==========================================
// 2. ST CUSTOMERS CRUD (`st_customers`)
// ==========================================

export async function createStCustomer(input: {
  short_name: string;
  full_name: string;
  notes?: string | null;
}): Promise<StCustomer> {
  const cleanShort = input.short_name.trim();
  const cleanFull = input.full_name.trim();
  if (!cleanShort) {
    throw new Error('Vui lòng nhập Tên viết tắt của khách hàng.');
  }
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    'st_customers?select=*',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        short_name: cleanShort,
        full_name: cleanFull || cleanShort,
        notes: input.notes?.trim() || null,
      }),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không thể tạo Khách hàng mới trên Supabase.');
  }
  invalidateStWorkCache('customers');
  return normalizeStCustomerRow(rows[0]);
}

export async function updateStCustomer(
  id: string,
  input: {
    short_name: string;
    full_name: string;
    notes?: string | null;
  }
): Promise<StCustomer> {
  const cleanShort = input.short_name.trim();
  const cleanFull = input.full_name.trim();
  if (!cleanShort) {
    throw new Error('Tên viết tắt khách hàng không được để trống.');
  }
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_customers?id=eq.${encodeURIComponent(id)}&select=*`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        short_name: cleanShort,
        full_name: cleanFull || cleanShort,
        notes: input.notes?.trim() || null,
      }),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không tìm thấy Khách hàng cần cập nhật.');
  }
  invalidateStWorkCache('customers');
  return normalizeStCustomerRow(rows[0]);
}

export async function deleteStCustomer(id: string): Promise<void> {
  await overtimeSupabase.request<void>(
    `st_customers?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  invalidateStWorkCache('customers');
}

// ==========================================
// 3. ST PRODUCTS CRUD (`st_products`) + AUTO INIT `st_new_product_status`
// ==========================================

export interface CatalogLineCustomerSource {
  line_name?: string | null;
  customer_short_name?: string | null;
}

export function extractUniqueLineAndCustomerNames(
  items: ReadonlyArray<CatalogLineCustomerSource>
): { lineNames: string[]; customerShortNames: string[] } {
  const lineMap = new Map<string, string>();
  const customerMap = new Map<string, string>();

  for (const item of items) {
    const cleanLine = (item.line_name || '').trim();
    if (cleanLine) {
      const key = cleanLine.toLowerCase();
      if (!lineMap.has(key)) {
        lineMap.set(key, cleanLine);
      }
    }

    const cleanCustomer = (item.customer_short_name || '').trim();
    if (cleanCustomer) {
      const key = cleanCustomer.toLowerCase();
      if (!customerMap.has(key)) {
        customerMap.set(key, cleanCustomer);
      }
    }
  }

  return {
    lineNames: Array.from(lineMap.values()),
    customerShortNames: Array.from(customerMap.values()),
  };
}

export async function syncLinesAndCustomersFromProducts(
  items: ReadonlyArray<CatalogLineCustomerSource>
): Promise<{ syncedLines: StLine[]; syncedCustomers: StCustomer[] }> {
  const { lineNames, customerShortNames } =
    extractUniqueLineAndCustomerNames(items);

  const syncedLines: StLine[] = [];
  const syncedCustomers: StCustomer[] = [];

  for (const chunk of chunkArray(lineNames, 50)) {
    if (chunk.length === 0) continue;
    const payload = chunk.map((name) => ({ name, sort_order: 0 }));
    try {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_lines?on_conflict=name&select=*',
        {
          method: 'POST',
          headers: {
            Prefer: 'resolution=ignore-duplicates,return=representation',
          },
          body: JSON.stringify(payload),
        }
      );
      if (Array.isArray(rows)) {
        syncedLines.push(...rows.map(normalizeStLineRow));
      }
    } catch (err) {
      if (isOnConflictConstraintError(err)) {
        const existing = await fetchStLines().catch(() => [] as StLine[]);
        const existingSet = new Set(
          existing.map((l) => l.name.trim().toLowerCase())
        );
        const missing = chunk.filter(
          (name) => !existingSet.has(name.toLowerCase())
        );
        if (missing.length > 0) {
          const rows = await overtimeSupabase.request<
            Record<string, unknown>[]
          >('st_lines?select=*', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(
              missing.map((name) => ({ name, sort_order: 0 }))
            ),
          });
          if (Array.isArray(rows)) {
            syncedLines.push(...rows.map(normalizeStLineRow));
          }
        }
      } else {
        throw err;
      }
    }
  }

  for (const chunk of chunkArray(customerShortNames, 50)) {
    if (chunk.length === 0) continue;
    const payload = chunk.map((short_name) => ({
      short_name,
      full_name: short_name,
    }));
    try {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_customers?on_conflict=short_name&select=*',
        {
          method: 'POST',
          headers: {
            Prefer: 'resolution=ignore-duplicates,return=representation',
          },
          body: JSON.stringify(payload),
        }
      );
      if (Array.isArray(rows)) {
        syncedCustomers.push(...rows.map(normalizeStCustomerRow));
      }
    } catch (err) {
      if (isOnConflictConstraintError(err)) {
        const existing = await fetchStCustomers().catch(
          () => [] as StCustomer[]
        );
        const existingSet = new Set(
          existing.map((c) => c.short_name.trim().toLowerCase())
        );
        const missing = chunk.filter(
          (short_name) => !existingSet.has(short_name.toLowerCase())
        );
        if (missing.length > 0) {
          const rows = await overtimeSupabase.request<
            Record<string, unknown>[]
          >('st_customers?select=*', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(
              missing.map((short_name) => ({
                short_name,
                full_name: short_name,
              }))
            ),
          });
          if (Array.isArray(rows)) {
            syncedCustomers.push(...rows.map(normalizeStCustomerRow));
          }
        }
      } else {
        throw err;
      }
    }
  }

  if (syncedLines.length > 0) {
    invalidateStWorkCache('lines');
  }
  if (syncedCustomers.length > 0) {
    invalidateStWorkCache('customers');
  }
  return { syncedLines, syncedCustomers };
}

export async function createStProduct(input: {
  line_name?: string | null;
  customer_short_name?: string | null;
  product_name: string;
  product_code: string;
  specification?: string;
  image_url?: string | null;
}): Promise<{
  product: StProduct;
  status: StNewProductStatus;
  syncedLines: StLine[];
  syncedCustomers: StCustomer[];
}> {
  const cleanLine = (input.line_name || '').trim();
  const cleanCustomer = (input.customer_short_name || '').trim();
  const cleanName = input.product_name.trim();
  const cleanCode = input.product_code.trim();
  const cleanSpec = (input.specification || '').trim();

  if (!cleanName || !cleanCode) {
    throw new Error('Vui lòng nhập đầy đủ Mã hàng và Tên hàng.');
  }

  // Tự động đồng bộ Line và Khách hàng mới sang 2 bảng danh mục gốc trước khi lưu sản phẩm
  const { syncedLines, syncedCustomers } =
    await syncLinesAndCustomersFromProducts([
      { line_name: cleanLine, customer_short_name: cleanCustomer },
    ]);

  const nowIso = new Date().toISOString();
  const productRows = await overtimeSupabase.request<Record<string, unknown>[]>(
    'st_products?select=*',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        line_name: cleanLine,
        customer_short_name: cleanCustomer,
        product_name: cleanName,
        product_code: cleanCode,
        specification: cleanSpec,
        image_url: input.image_url?.trim() || null,
        updated_at: nowIso,
      }),
    }
  );

  if (!Array.isArray(productRows) || !productRows[0]) {
    throw new Error('Không thể tạo sản phẩm mới trên Supabase.');
  }

  const createdProduct = normalizeStProductRow(productRows[0]);

  // Tự động khởi tạo bản ghi tương ứng bên bảng st_new_product_status
  let createdStatus: StNewProductStatus | null = null;
  const existingStatusRows = await overtimeSupabase.request<
    Record<string, unknown>[]
  >(
    `st_new_product_status?product_id=eq.${encodeURIComponent(
      createdProduct.id
    )}&select=*&limit=1`
  );

  if (Array.isArray(existingStatusRows) && existingStatusRows[0]) {
    supportsNativeTwoStepColumns =
      'has_process_erp' in existingStatusRows[0] &&
      'has_st' in existingStatusRows[0];
    supportsNativeStageColumns =
      'has_stage_win' in existingStatusRows[0] &&
      'has_stage_fin' in existingStatusRows[0];
    supportsNativeSigningColumns =
      'has_signing' in existingStatusRows[0] &&
      'signing_date' in existingStatusRows[0];
    createdStatus = normalizeStNewProductStatusRow(existingStatusRows[0]);
  } else {
    const baseLegacyPayload = {
      product_id: createdProduct.id,
      has_process: false,
      process_created_at: null,
      has_unit_price: false,
      unit_price: null,
      currency: 'VND',
      price_created_at: null,
      price_applied_at: null,
      notes: null,
      updated_at: nowIso,
    };

    let statusRows: Record<string, unknown>[] = [];
    if (supportsNativeTwoStepColumns === true) {
      try {
        statusRows = await overtimeSupabase.request<Record<string, unknown>[]>(
          'st_new_product_status?select=*',
          {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              ...baseLegacyPayload,
              ...(supportsNativeSigningColumns !== false
                ? { has_signing: false, signing_date: null }
                : {}),
              has_process_erp: false,
              process_erp_date: null,
              has_st: false,
              st_date: null,
            }),
          }
        );
        supportsNativeTwoStepColumns = true;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeTwoStepColumns = false;
        } else {
          throw err;
        }
      }
    }

    if (supportsNativeTwoStepColumns !== true) {
      try {
        statusRows = await overtimeSupabase.request<Record<string, unknown>[]>(
          'st_new_product_status?select=*',
          {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              ...baseLegacyPayload,
              ...(supportsNativeSigningColumns !== false
                ? { has_signing: false, signing_date: null }
                : {}),
            }),
          }
        );
      } catch (err) {
        if (isMissingWorkflowColumnError(err) && supportsNativeSigningColumns !== false) {
          supportsNativeSigningColumns = false;
          statusRows = await overtimeSupabase.request<Record<string, unknown>[]>(
            'st_new_product_status?select=*',
            {
              method: 'POST',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify(baseLegacyPayload),
            }
          );
        } else {
          throw err;
        }
      }
    }

    if (Array.isArray(statusRows) && statusRows[0]) {
      createdStatus = normalizeStNewProductStatusRow(statusRows[0]);
    }
  }

  invalidateStWorkCache('products');
  invalidateStWorkCache('statuses');

  return {
    product: createdProduct,
    syncedLines,
    syncedCustomers,
    status:
      createdStatus || {
        id: '',
        product_id: createdProduct.id,
        has_process_erp: false,
        process_erp_date: null,
        has_stage_win: false,
        stage_win_date: null,
        has_stage_cut: false,
        stage_cut_date: null,
        has_stage_sol: false,
        stage_sol_date: null,
        has_stage_ass: false,
        stage_ass_date: null,
        has_stage_imp: false,
        stage_imp_date: null,
        has_stage_sol2: false,
        stage_sol2_date: null,
        has_stage_fin: false,
        stage_fin_date: null,
        has_signing: false,
        signing_date: null,
        has_st: false,
        st_date: null,
        has_process: false,
        process_created_at: null,
        has_unit_price: false,
        unit_price: null,
        currency: 'VND',
        price_created_at: null,
        price_applied_at: null,
        notes: null,
        updated_at: nowIso,
      },
  };
}

export async function createStProductWithInitialStatus(input: {
  line_name?: string | null;
  customer_short_name?: string | null;
  product_name: string;
  product_code: string;
  specification?: string;
  image_url?: string | null;
  has_process_erp: boolean;
  process_erp_date?: string | null;
  has_st?: boolean;
  st_date?: string | null;
  has_kanban_verifying?: boolean;
  notes?: string | null;
}): Promise<{
  product: StProduct;
  status: StNewProductStatus;
  syncedLines: StLine[];
  syncedCustomers: StCustomer[];
}> {
  const {
    product,
    status: initialStatus,
    syncedLines,
    syncedCustomers,
  } = await createStProduct({
    line_name: input.line_name,
    customer_short_name: input.customer_short_name,
    product_name: input.product_name,
    product_code: input.product_code,
    specification: input.specification,
    image_url: input.image_url,
  });

  const cleanDate = input.has_process_erp
    ? input.process_erp_date?.trim() || getLocalIsoDateToday()
    : input.process_erp_date?.trim() || null;
  const cleanStDate = input.has_st
    ? input.st_date?.trim() || getLocalIsoDateToday()
    : input.st_date?.trim() || null;
  const cleanNotes = input.notes?.trim() || null;

  if (
    !input.has_process_erp &&
    !cleanDate &&
    !input.has_st &&
    !cleanStDate &&
    !cleanNotes &&
    typeof input.has_kanban_verifying !== 'boolean'
  ) {
    return { product, status: initialStatus, syncedLines, syncedCustomers };
  }

  const updatedStatus = await upsertStNewProductStatus({
    id: initialStatus.id || null,
    product_id: product.id,
    has_process_erp: Boolean(input.has_process_erp || input.has_st),
    process_erp_date:
      cleanDate || (input.has_st ? getLocalIsoDateToday() : null),
    has_st: Boolean(input.has_st),
    st_date: cleanStDate,
    ...(typeof input.has_kanban_verifying === 'boolean'
      ? { has_kanban_verifying: input.has_kanban_verifying }
      : {}),
    notes: cleanNotes,
  });

  return { product, status: updatedStatus, syncedLines, syncedCustomers };
}

export async function updateStProduct(
  id: string,
  input: {
    line_name?: string | null;
    customer_short_name?: string | null;
    product_name: string;
    product_code: string;
    specification?: string;
    image_url?: string | null;
  }
): Promise<StProduct> {
  const cleanLine = (input.line_name || '').trim();
  const cleanCustomer = (input.customer_short_name || '').trim();
  const cleanName = input.product_name.trim();
  const cleanCode = input.product_code.trim();
  const cleanSpec = (input.specification || '').trim();

  if (!cleanName || !cleanCode) {
    throw new Error('Mã hàng và Tên hàng không được để trống.');
  }

  await syncLinesAndCustomersFromProducts([
    { line_name: cleanLine, customer_short_name: cleanCustomer },
  ]);

  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_products?id=eq.${encodeURIComponent(id)}&select=*`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        line_name: cleanLine,
        customer_short_name: cleanCustomer,
        product_name: cleanName,
        product_code: cleanCode,
        specification: cleanSpec,
        image_url: input.image_url?.trim() || null,
        updated_at: new Date().toISOString(),
      }),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không tìm thấy sản phẩm cần cập nhật.');
  }
  invalidateStWorkCache('products');
  invalidateStWorkCache('verifications');
  return normalizeStProductRow(rows[0]);
}

export async function deleteStProduct(id: string): Promise<void> {
  await overtimeSupabase.request<void>(
    `st_new_product_status?product_id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  ).catch(() => undefined);

  await overtimeSupabase.request<void>(
    `st_products?id=eq.${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  invalidateStWorkCache('products');
  invalidateStWorkCache('statuses');
  invalidateStWorkCache('verifications');
}

export interface StProductBatchImportItem {
  line_name: string;
  customer_short_name: string;
  product_code: string;
  product_name: string;
  specification: string;
  registration_date?: string | null;
  process_erp_date?: string | null;
  unit_price?: number | null;
  price_applied_at?: string | null;
  notes: string;
}

export interface StProductBatchUpdateItem extends StProductBatchImportItem {
  existing_id: string;
  existing_product_code?: string;
  existing_line_name?: string;
  existing_customer_short_name?: string;
  existing_specification?: string;
  existing_image_url: string | null;
  existing_created_at: string;
}

export interface BatchImportStProductsResult {
  insertedCount: number;
  updatedCount: number;
  syncedStatusCount: number;
  createdVerificationCount: number;
  insertedProducts: StProduct[];
  updatedProducts: StProduct[];
  savedStatuses: StNewProductStatus[];
  createdVerifications: StVerification[];
  syncedLines: StLine[];
  syncedCustomers: StCustomer[];
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

async function syncStNewProductStatusForImportedProducts(
  products: StProduct[],
  metaByCode: Map<string, StProductBatchImportItem>,
  nowIso: string,
  options: { onlyUpdateNotesForExisting: boolean }
): Promise<{
  savedStatuses: StNewProductStatus[];
  createdVerifications: StVerification[];
}> {
  if (products.length === 0) {
    return { savedStatuses: [], createdVerifications: [] };
  }

  const productIds = products.map((p) => p.id).filter(Boolean);
  const existingStatusByProductId = new Map<string, Record<string, unknown>>();

  for (const idChunk of chunkArray(productIds, 50)) {
    if (idChunk.length === 0) continue;
    const inFilter = idChunk.map((id) => encodeURIComponent(id)).join(',');
    const existingRows = await overtimeSupabase
      .request<Record<string, unknown>[]>(
        `st_new_product_status?product_id=in.(${inFilter})&select=*`
      )
      .catch(() => []);
    if (Array.isArray(existingRows)) {
      existingRows.forEach((r) => {
        if (r.product_id) {
          existingStatusByProductId.set(String(r.product_id), r);
        }
      });
    }
  }

  const progressUpsertInputs: UpsertStNewProductStatusInput[] = [];
  const missingStatusPayloads: Record<string, unknown>[] = [];

  for (const prod of products) {
    const codeKey = normalizeProductCode(prod.product_code);
    const meta = metaByCode.get(codeKey);
    const noteText = meta?.notes?.trim() || null;
    const existingRow = existingStatusByProductId.get(prod.id);
    const hasProgress = Boolean(meta && hasProgressFieldsInRow(meta));

    if (hasProgress && meta) {
      const parsedExisting = existingRow
        ? normalizeStNewProductStatusRow(existingRow)
        : null;
      const nextProcessDate =
        meta.process_erp_date || parsedExisting?.process_erp_date || null;
      const nextStDate =
        meta.price_applied_at || parsedExisting?.st_date || null;
      const nextHasSt = Boolean(
        meta.price_applied_at || parsedExisting?.has_st
      );
      const nextHasProcessErp = Boolean(
        meta.process_erp_date || parsedExisting?.has_process_erp || nextHasSt
      );
      const nextUnitPrice =
        meta.unit_price !== null &&
        meta.unit_price !== undefined &&
        Number.isFinite(meta.unit_price)
          ? meta.unit_price
          : parsedExisting?.unit_price ?? null;

      progressUpsertInputs.push({
        id: parsedExisting?.id || null,
        product_id: prod.id,
        has_process_erp: nextHasProcessErp,
        process_erp_date: nextProcessDate,
        has_stage_win: Boolean(parsedExisting?.has_stage_win),
        stage_win_date: parsedExisting?.stage_win_date || null,
        has_stage_cut: Boolean(parsedExisting?.has_stage_cut),
        stage_cut_date: parsedExisting?.stage_cut_date || null,
        has_stage_sol: Boolean(parsedExisting?.has_stage_sol),
        stage_sol_date: parsedExisting?.stage_sol_date || null,
        has_stage_ass: Boolean(parsedExisting?.has_stage_ass),
        stage_ass_date: parsedExisting?.stage_ass_date || null,
        has_stage_imp: Boolean(parsedExisting?.has_stage_imp),
        stage_imp_date: parsedExisting?.stage_imp_date || null,
        has_stage_sol2: Boolean(parsedExisting?.has_stage_sol2),
        stage_sol2_date: parsedExisting?.stage_sol2_date || null,
        has_stage_fin: Boolean(parsedExisting?.has_stage_fin),
        stage_fin_date: parsedExisting?.stage_fin_date || null,
        has_signing: Boolean(parsedExisting?.has_signing),
        signing_date: parsedExisting?.signing_date || null,
        has_st: nextHasSt,
        st_date: nextStDate,
        has_kanban_verifying: parsedExisting?.has_kanban_verifying,
        has_bom_erp: parsedExisting?.has_bom_erp,
        bom_erp_date: parsedExisting?.bom_erp_date || null,
        has_spec_erp: parsedExisting?.has_spec_erp,
        spec_erp_date: parsedExisting?.spec_erp_date || null,
        has_khsx: parsedExisting?.has_khsx,
        khsx_date: parsedExisting?.khsx_date || null,
        has_quote: Boolean(parsedExisting?.has_quote || nextHasSt),
        quote_date: parsedExisting?.quote_date || null,
        unit_price: nextUnitPrice,
        currency: parsedExisting?.currency || 'VND',
        notes: noteText || parsedExisting?.notes || null,
      });
      continue;
    }

    if (!existingRow) {
      missingStatusPayloads.push({
        product_id: prod.id,
        has_process: false,
        process_created_at: null,
        has_unit_price: false,
        unit_price: null,
        currency: 'VND',
        price_created_at: null,
        price_applied_at: null,
        notes: noteText,
        updated_at: nowIso,
        ...(supportsNativeSigningColumns !== false
          ? { has_signing: false, signing_date: null }
          : {}),
        ...(supportsNativeTwoStepColumns === true
          ? {
              has_process_erp: false,
              process_erp_date: null,
              has_st: false,
              st_date: null,
            }
          : {}),
      });
    } else if (noteText && options.onlyUpdateNotesForExisting) {
      const parsedExisting = normalizeStNewProductStatusRow(existingRow);
      const { steps } = extractEncodedStepsFromNotes(
        typeof existingRow.notes === 'string' ? existingRow.notes : null
      );
      const finalNotes =
        supportsNativeStageColumns === false ||
        supportsNativeSigningColumns === false ||
        steps
          ? encodeStepsIntoNotes(noteText, parsedExisting)
          : noteText;
      await overtimeSupabase.request<void>(
        `st_new_product_status?id=eq.${encodeURIComponent(parsedExisting.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ notes: finalNotes, updated_at: nowIso }),
        }
      );
    }
  }

  let savedStatuses: StNewProductStatus[] = [];
  if (progressUpsertInputs.length > 0) {
    savedStatuses = await batchUpsertStNewProductStatuses(progressUpsertInputs);
  }

  for (const payloadChunk of chunkArray(missingStatusPayloads, 50)) {
    if (payloadChunk.length === 0) continue;
    try {
      await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_new_product_status',
        {
          method: 'POST',
          body: JSON.stringify(payloadChunk),
        }
      );
    } catch (err) {
      if (isMissingWorkflowColumnError(err)) {
        supportsNativeTwoStepColumns = false;
        supportsNativeSigningColumns = false;
        const legacyPayloads = payloadChunk.map((p) => ({
          product_id: p.product_id,
          has_process: false,
          process_created_at: null,
          has_unit_price: false,
          unit_price: null,
          currency: 'VND',
          price_created_at: null,
          price_applied_at: null,
          notes: p.notes ?? null,
          updated_at: nowIso,
        }));
        await overtimeSupabase.request<Record<string, unknown>[]>(
          'st_new_product_status',
          {
            method: 'POST',
            body: JSON.stringify(legacyPayloads),
          }
        );
      } else {
        throw err;
      }
    }
  }

  const completedProductIds = savedStatuses
    .filter((s) => isNewProductCompleted(s))
    .map((s) => s.product_id);
  const createdVerifications =
    completedProductIds.length > 0
      ? await ensureStVerificationForProducts(completedProductIds).catch(
          () => [] as StVerification[]
        )
      : [];

  return { savedStatuses, createdVerifications };
}

export async function batchImportStProducts(input: {
  rowsToInsert: StProductBatchImportItem[];
  rowsToUpdate: StProductBatchUpdateItem[];
  duplicateMode?: StImportDuplicateMode;
}): Promise<BatchImportStProductsResult> {
  const nowIso = new Date().toISOString();
  const insertedProducts: StProduct[] = [];
  const updatedProducts: StProduct[] = [];
  const savedStatusesAll: StNewProductStatus[] = [];
  const createdVerificationsAll: StVerification[] = [];
  const mode: StImportDuplicateMode =
    input.duplicateMode || (input.rowsToUpdate.length > 0 ? 'overwrite' : 'skip');

  const resolvedUpdateItems: StProductBatchUpdateItem[] = input.rowsToUpdate.map(
    (item) => {
      const mergedFields = resolveOverwriteProductFields(item, {
        line_name: item.existing_line_name,
        customer_short_name: item.existing_customer_short_name,
        specification: item.existing_specification,
      });
      return {
        ...item,
        line_name: mergedFields.line_name,
        customer_short_name: mergedFields.customer_short_name,
        product_name: mergedFields.product_name,
        product_code: mergedFields.product_code,
        specification: mergedFields.specification,
      };
    }
  );

  // 0. Tự động đồng bộ các giá trị Line & Khách hàng duy nhất trước khi lưu st_products
  const { syncedLines, syncedCustomers } =
    await syncLinesAndCustomersFromProducts([
      ...input.rowsToInsert,
      ...resolvedUpdateItems,
    ]);

  const metaByCode = new Map<string, StProductBatchImportItem>();
  [...input.rowsToInsert, ...resolvedUpdateItems].forEach((item) => {
    const codeKey = normalizeProductCode(item.product_code);
    if (codeKey) {
      metaByCode.set(codeKey, item);
    }
  });

  if (mode === 'skip' || resolvedUpdateItems.length === 0) {
    // 1. Chế độ lọc bỏ mã trùng -> Chỉ batch insert mã mới (200 dòng/lần)
    for (const chunk of chunkArray(
      input.rowsToInsert,
      ST_PRODUCT_IMPORT_BATCH_SIZE
    )) {
      if (chunk.length === 0) continue;
      const payload = chunk.map((item) => ({
        line_name: item.line_name.trim(),
        customer_short_name: item.customer_short_name.trim(),
        product_name: item.product_name.trim(),
        product_code: normalizeProductCode(item.product_code),
        specification: item.specification.trim(),
        image_url: null,
        created_at: resolveImportedProductCreatedAt({
          registration_date: item.registration_date,
          process_erp_date: item.process_erp_date,
          nowIso,
        }),
        updated_at: nowIso,
      }));

      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_products?select=*',
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(payload),
        }
      );

      const createdChunk = Array.isArray(rows)
        ? rows.map(normalizeStProductRow)
        : [];
      insertedProducts.push(...createdChunk);

      const syncRes = await syncStNewProductStatusForImportedProducts(
        createdChunk,
        metaByCode,
        nowIso,
        { onlyUpdateNotesForExisting: true }
      );
      savedStatusesAll.push(...syncRes.savedStatuses);
      createdVerificationsAll.push(...syncRes.createdVerifications);
    }
  } else {
    // 2. Chế độ ghi đè cập nhật -> Batch Upsert (200 dòng/lần, onConflict: 'product_code')
    // Không gửi `id`, `image_url` để giữ nguyên UUID `id` gốc và mọi liên kết bảng tiến độ.
    // Chỉ cập nhật `created_at` khi có Ngày đăng ký hoặc Ngày tạo quy trình; nếu cả 2 trống giữ nguyên `existing_created_at`.
    const existingIdsSet = new Set(
      resolvedUpdateItems.map((u) => u.existing_id).filter(Boolean)
    );

    // Tách riêng các bản ghi DB cũ có product_code chưa viết hoa để cập nhật trực tiếp theo `id`
    const caseMismatchUpdates: StProductBatchUpdateItem[] = [];
    const exactMatchUpdates: StProductBatchUpdateItem[] = [];
    for (const u of resolvedUpdateItems) {
      const targetUpperCode = normalizeProductCode(u.product_code);
      const rawExistingCode = (u.existing_product_code || '').trim();
      if (rawExistingCode && rawExistingCode !== targetUpperCode) {
        caseMismatchUpdates.push(u);
      } else {
        exactMatchUpdates.push(u);
      }
    }

    for (const item of caseMismatchUpdates) {
      const targetUpperCode = normalizeProductCode(item.product_code);
      const resolvedCreatedAt = resolveImportedProductCreatedAt({
        registration_date: item.registration_date,
        process_erp_date: item.process_erp_date,
        existing_created_at: item.existing_created_at,
        nowIso,
      });
      const patchedRows = await overtimeSupabase.request<
        Record<string, unknown>[]
      >(`st_products?id=eq.${encodeURIComponent(item.existing_id)}&select=*`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          line_name: item.line_name.trim(),
          customer_short_name: item.customer_short_name.trim(),
          product_name: item.product_name.trim(),
          product_code: targetUpperCode,
          specification: item.specification.trim(),
          created_at: resolvedCreatedAt,
          updated_at: nowIso,
        }),
      });
      const updated = Array.isArray(patchedRows)
        ? patchedRows.map(normalizeStProductRow)
        : [];
      updatedProducts.push(...updated);
      const syncRes = await syncStNewProductStatusForImportedProducts(
        updated,
        metaByCode,
        nowIso,
        { onlyUpdateNotesForExisting: true }
      );
      savedStatusesAll.push(...syncRes.savedStatuses);
      createdVerificationsAll.push(...syncRes.createdVerifications);
    }

    const upsertItems: Array<
      | { kind: 'insert'; item: StProductBatchImportItem }
      | { kind: 'update'; item: StProductBatchUpdateItem }
    > = [
      ...input.rowsToInsert.map((item) => ({ kind: 'insert' as const, item })),
      ...exactMatchUpdates.map((item) => ({ kind: 'update' as const, item })),
    ];

    for (const chunk of chunkArray(upsertItems, ST_PRODUCT_IMPORT_BATCH_SIZE)) {
      if (chunk.length === 0) continue;
      const upsertPayload = chunk.map((entry) => {
        const item = entry.item;
        const resolvedCreatedAt = resolveImportedProductCreatedAt({
          registration_date: item.registration_date,
          process_erp_date: item.process_erp_date,
          existing_created_at:
            entry.kind === 'update' ? entry.item.existing_created_at : null,
          nowIso,
        });
        return {
          line_name: item.line_name.trim(),
          customer_short_name: item.customer_short_name.trim(),
          product_name: item.product_name.trim(),
          product_code: normalizeProductCode(item.product_code),
          specification: item.specification.trim(),
          created_at: resolvedCreatedAt,
          updated_at: nowIso,
        };
      });

      let savedChunk: StProduct[] = [];
      try {
        const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
          'st_products?on_conflict=product_code&select=*',
          {
            method: 'POST',
            headers: {
              Prefer: 'resolution=merge-duplicates,return=representation',
            },
            body: JSON.stringify(upsertPayload),
          }
        );
        savedChunk = Array.isArray(rows)
          ? rows.map(normalizeStProductRow)
          : [];
      } catch (err) {
        if (!isOnConflictConstraintError(err)) {
          throw err;
        }
        // Fallback nếu bảng st_products chưa khai báo UNIQUE(product_code):
        // insert các mã mới và upsert theo PK id cho các mã trùng
        const chunkInserts = chunk
          .filter(
            (entry): entry is { kind: 'insert'; item: StProductBatchImportItem } =>
              entry.kind === 'insert'
          )
          .map((entry) => entry.item);
        const chunkUpdates = chunk
          .filter(
            (entry): entry is { kind: 'update'; item: StProductBatchUpdateItem } =>
              entry.kind === 'update'
          )
          .map((entry) => entry.item);

        if (chunkInserts.length > 0) {
          const insRows = await overtimeSupabase.request<
            Record<string, unknown>[]
          >('st_products?select=*', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(
              chunkInserts.map((item) => ({
                line_name: item.line_name.trim(),
                customer_short_name: item.customer_short_name.trim(),
                product_name: item.product_name.trim(),
                product_code: normalizeProductCode(item.product_code),
                specification: item.specification.trim(),
                image_url: null,
                created_at: resolveImportedProductCreatedAt({
                  registration_date: item.registration_date,
                  process_erp_date: item.process_erp_date,
                  nowIso,
                }),
                updated_at: nowIso,
              }))
            ),
          });
          if (Array.isArray(insRows)) {
            savedChunk.push(...insRows.map(normalizeStProductRow));
          }
        }

        if (chunkUpdates.length > 0) {
          const updRows = await overtimeSupabase.request<
            Record<string, unknown>[]
          >('st_products?on_conflict=id&select=*', {
            method: 'POST',
            headers: {
              Prefer: 'resolution=merge-duplicates,return=representation',
            },
            body: JSON.stringify(
              chunkUpdates.map((item) => ({
                id: item.existing_id,
                line_name: item.line_name.trim(),
                customer_short_name: item.customer_short_name.trim(),
                product_name: item.product_name.trim(),
                product_code: normalizeProductCode(item.product_code),
                specification: item.specification.trim(),
                image_url: item.existing_image_url,
                created_at: resolveImportedProductCreatedAt({
                  registration_date: item.registration_date,
                  process_erp_date: item.process_erp_date,
                  existing_created_at: item.existing_created_at,
                  nowIso,
                }),
                updated_at: nowIso,
              }))
            ),
          });
          if (Array.isArray(updRows)) {
            savedChunk.push(...updRows.map(normalizeStProductRow));
          }
        }
      }

      for (const prod of savedChunk) {
        if (existingIdsSet.has(prod.id)) {
          updatedProducts.push(prod);
        } else {
          insertedProducts.push(prod);
        }
      }

      const syncRes = await syncStNewProductStatusForImportedProducts(
        savedChunk,
        metaByCode,
        nowIso,
        { onlyUpdateNotesForExisting: true }
      );
      savedStatusesAll.push(...syncRes.savedStatuses);
      createdVerificationsAll.push(...syncRes.createdVerifications);
    }
  }

  invalidateStWorkCache('products');
  invalidateStWorkCache('statuses');
  if (createdVerificationsAll.length > 0) {
    invalidateStWorkCache('verifications');
  }

  return {
    insertedCount: insertedProducts.length,
    updatedCount: updatedProducts.length,
    syncedStatusCount: savedStatusesAll.length,
    createdVerificationCount: createdVerificationsAll.length,
    insertedProducts,
    updatedProducts,
    savedStatuses: savedStatusesAll,
    createdVerifications: createdVerificationsAll,
    syncedLines,
    syncedCustomers,
  };
}

// ==========================================
// 4. ST NEW PRODUCT STATUS (`st_new_product_status`)
// ==========================================

export const SUPABASE_ST_NEW_PRODUCT_STATUS_SQL = `-- 1. Đảm bảo bảng st_new_product_status có đầy đủ cột Trình ký (has_signing, signing_date)
ALTER TABLE public.st_new_product_status
  ADD COLUMN IF NOT EXISTS has_signing BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS signing_date TEXT DEFAULT NULL;

-- 2. Đồng bộ trạng thái Trình ký cho các mã hàng đã hoàn thành ST trước đây (nếu chưa có)
UPDATE public.st_new_product_status
SET
  has_signing = TRUE,
  signing_date = COALESCE(signing_date, price_applied_at)
WHERE price_applied_at IS NOT NULL
  AND COALESCE(has_signing, FALSE) = FALSE;

-- 3. Chuẩn hóa RLS & Realtime cho bảng st_new_product_status
ALTER TABLE public.st_new_product_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public full access on st_new_product_status" ON public.st_new_product_status;
CREATE POLICY "Allow public full access on st_new_product_status"
  ON public.st_new_product_status
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.st_new_product_status REPLICA IDENTITY FULL;`;

let supportsNativeTwoStepColumns: boolean | null = null;
let supportsNativeStageColumns: boolean | null = null;
let supportsNativeSigningColumns: boolean | null = null;

function isMissingWorkflowColumnError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('42703') ||
    msg.includes('PGRST204') ||
    msg.includes('does not exist') ||
    msg.includes('Could not find the')
  );
}

function isOnConflictConstraintError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('42P10') ||
    msg.includes('no unique or exclusion constraint matching the ON CONFLICT')
  );
}

function isUniqueViolationError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return msg.includes('23505') || msg.includes('duplicate key value');
}

export interface UpsertStNewProductStatusInput {
  id?: string | null;
  product_id: string;
  has_process_erp: boolean;
  process_erp_date: string | null;
  has_stage_win?: boolean;
  stage_win_date?: string | null;
  has_stage_cut?: boolean;
  stage_cut_date?: string | null;
  has_stage_sol?: boolean;
  stage_sol_date?: string | null;
  has_stage_ass?: boolean;
  stage_ass_date?: string | null;
  has_stage_imp?: boolean;
  stage_imp_date?: string | null;
  has_stage_sol2?: boolean;
  stage_sol2_date?: string | null;
  has_stage_fin?: boolean;
  stage_fin_date?: string | null;
  has_signing?: boolean;
  signing_date?: string | null;
  has_st: boolean;
  st_date: string | null;
  has_kanban_verifying?: boolean;
  has_bom_erp?: boolean;
  bom_erp_date?: string | null;
  has_spec_erp?: boolean;
  spec_erp_date?: string | null;
  has_khsx?: boolean;
  khsx_date?: string | null;
  has_quote?: boolean;
  quote_date?: string | null;
  unit_price?: number | null;
  currency?: string;
  notes: string | null;
}

export async function upsertStNewProductStatus(
  input: UpsertStNewProductStatusInput
): Promise<StNewProductStatus> {
  if (!input.product_id) {
    throw new Error('Thiếu mã định danh sản phẩm (product_id) để lưu tiến độ.');
  }

  const nowIso = new Date().toISOString();
  const {
    nativeFullPayload,
    actualSchemaPayload,
    legacyWithoutSigningPayload,
  } = buildStatusPayloads(input, nowIso);

  const findExistingStatusId = async (): Promise<string> => {
    const existing = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_new_product_status?product_id=eq.${encodeURIComponent(
        input.product_id
      )}&select=id&limit=1`
    );
    return Array.isArray(existing) && existing[0]?.id
      ? String(existing[0].id)
      : '';
  };

  let targetId = input.id || (await findExistingStatusId());

  const sendSave = async (bodyPayload: Record<string, unknown>) => {
    if (targetId) {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        `st_new_product_status?id=eq.${encodeURIComponent(targetId)}&select=*`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(bodyPayload),
        }
      );
      if (Array.isArray(rows) && rows[0]) {
        return normalizeStNewProductStatusRow(rows[0]);
      }
      // Fallback if targetId was stale: re-check by product_id
      const refreshedId = await findExistingStatusId();
      if (refreshedId && refreshedId !== targetId) {
        targetId = refreshedId;
        const retryRows = await overtimeSupabase.request<
          Record<string, unknown>[]
        >(
          `st_new_product_status?id=eq.${encodeURIComponent(
            targetId
          )}&select=*`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(bodyPayload),
          }
        );
        if (Array.isArray(retryRows) && retryRows[0]) {
          return normalizeStNewProductStatusRow(retryRows[0]);
        }
      }
    }

    // No existing record found -> upsert by product_id (or insert + fallback PATCH on duplicate)
    try {
      const upserted = await overtimeSupabase.request<
        Record<string, unknown>[]
      >('st_new_product_status?on_conflict=product_id&select=*', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify(bodyPayload),
      });
      if (Array.isArray(upserted) && upserted[0]) {
        return normalizeStNewProductStatusRow(upserted[0]);
      }
    } catch (err) {
      if (!isOnConflictConstraintError(err)) {
        throw err;
      }
    }

    try {
      const inserted = await overtimeSupabase.request<
        Record<string, unknown>[]
      >('st_new_product_status?select=*', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(bodyPayload),
      });
      if (Array.isArray(inserted) && inserted[0]) {
        return normalizeStNewProductStatusRow(inserted[0]);
      }
    } catch (err) {
      if (isUniqueViolationError(err)) {
        const existingId = await findExistingStatusId();
        if (existingId) {
          targetId = existingId;
          const patched = await overtimeSupabase.request<
            Record<string, unknown>[]
          >(
            `st_new_product_status?id=eq.${encodeURIComponent(
              existingId
            )}&select=*`,
            {
              method: 'PATCH',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify(bodyPayload),
            }
          );
          if (Array.isArray(patched) && patched[0]) {
            return normalizeStNewProductStatusRow(patched[0]);
          }
        }
      }
      throw err;
    }

    throw new Error('Supabase không trả về bản ghi sau khi lưu tiến độ.');
  };

  if (
    supportsNativeTwoStepColumns === true &&
    supportsNativeStageColumns === true &&
    supportsNativeSigningColumns !== false
  ) {
    try {
      const saved = await sendSave(nativeFullPayload);
      invalidateStWorkCache('statuses');
      return saved;
    } catch (err) {
      if (isMissingWorkflowColumnError(err)) {
        supportsNativeTwoStepColumns = false;
        supportsNativeStageColumns = false;
      } else {
        throw err;
      }
    }
  }

  if (supportsNativeSigningColumns !== false) {
    try {
      const saved = await sendSave(actualSchemaPayload);
      supportsNativeSigningColumns = true;
      invalidateStWorkCache('statuses');
      return saved;
    } catch (err) {
      if (isMissingWorkflowColumnError(err)) {
        supportsNativeSigningColumns = false;
      } else {
        throw err;
      }
    }
  }

  const saved = await sendSave(legacyWithoutSigningPayload);
  invalidateStWorkCache('statuses');
  return saved;
}

function buildStatusPayloads(
  input: UpsertStNewProductStatusInput,
  nowIso: string
): {
  nativeFullPayload: Record<string, unknown>;
  actualSchemaPayload: Record<string, unknown>;
  legacyWithoutSigningPayload: Record<string, unknown>;
} {
  const stageFields = {
    has_stage_win: Boolean(input.has_stage_win),
    stage_win_date: input.stage_win_date || null,
    has_stage_cut: Boolean(input.has_stage_cut),
    stage_cut_date: input.stage_cut_date || null,
    has_stage_sol: Boolean(input.has_stage_sol),
    stage_sol_date: input.stage_sol_date || null,
    has_stage_ass: Boolean(input.has_stage_ass),
    stage_ass_date: input.stage_ass_date || null,
    has_stage_imp: Boolean(input.has_stage_imp),
    stage_imp_date: input.stage_imp_date || null,
    has_stage_sol2: Boolean(input.has_stage_sol2),
    stage_sol2_date: input.stage_sol2_date || null,
    has_stage_fin: Boolean(input.has_stage_fin),
    stage_fin_date: input.stage_fin_date || null,
  };
  const signingFields = {
    has_signing: Boolean(input.has_signing),
    signing_date: input.signing_date || null,
  };
  const twoStepValues = {
    has_process_erp: Boolean(input.has_process_erp),
    process_erp_date: input.process_erp_date || null,
    has_st: Boolean(input.has_st),
    st_date: input.st_date || null,
  };
  const cleanUserNotes = input.notes?.trim() || null;

  const actualBaseWithoutSigning = {
    product_id: input.product_id,
    has_process: Boolean(twoStepValues.has_process_erp),
    process_created_at: twoStepValues.process_erp_date || null,
    has_unit_price: Boolean(twoStepValues.has_st || input.has_quote),
    unit_price:
      input.unit_price !== null &&
      input.unit_price !== undefined &&
      !Number.isNaN(Number(input.unit_price))
        ? Number(input.unit_price)
        : null,
    currency: (input.currency || 'VND').trim() || 'VND',
    price_created_at: input.quote_date || null,
    price_applied_at: twoStepValues.st_date || null,
    updated_at: nowIso,
  };

  const encodedNotes = encodeStepsIntoNotes(cleanUserNotes, {
    ...twoStepValues,
    ...stageFields,
    ...signingFields,
    ...(typeof input.has_bom_erp === 'boolean'
      ? { has_bom_erp: input.has_bom_erp, bom_erp_date: input.bom_erp_date || null }
      : {}),
    ...(typeof input.has_spec_erp === 'boolean'
      ? { has_spec_erp: input.has_spec_erp, spec_erp_date: input.spec_erp_date || null }
      : {}),
    ...(typeof input.has_khsx === 'boolean'
      ? { has_khsx: input.has_khsx, khsx_date: input.khsx_date || null }
      : {}),
    ...(typeof input.has_quote === 'boolean'
      ? { has_quote: input.has_quote, quote_date: input.quote_date || null }
      : {}),
    ...(typeof input.has_kanban_verifying === 'boolean'
      ? { has_kanban_verifying: input.has_kanban_verifying }
      : {}),
  });

  const actualSchemaPayload = {
    ...actualBaseWithoutSigning,
    ...signingFields,
    notes: encodedNotes,
  };

  const nativeFullPayload = {
    ...actualBaseWithoutSigning,
    ...twoStepValues,
    ...stageFields,
    ...signingFields,
    notes: encodedNotes,
  };

  const legacyWithoutSigningPayload = {
    ...actualBaseWithoutSigning,
    notes: encodedNotes,
  };

  return {
    nativeFullPayload,
    actualSchemaPayload,
    legacyWithoutSigningPayload,
  };
}

export async function ensureMissingStNewProductStatuses(
  products: StProduct[],
  statuses: StNewProductStatus[]
): Promise<StNewProductStatus[]> {
  if (products.length === 0) return [];
  const existingProductIds = new Set(
    statuses.map((s) => s.product_id).filter(Boolean)
  );
  const missingProducts = products.filter(
    (p) => p.id && !existingProductIds.has(p.id)
  );
  if (missingProducts.length === 0) return [];

  const nowIso = new Date().toISOString();
  const created: StNewProductStatus[] = [];

  for (const chunk of chunkArray(missingProducts, 50)) {
    const legacyPayloads = chunk.map((p) => ({
      product_id: p.id,
      has_process: false,
      process_created_at: null,
      has_unit_price: false,
      unit_price: null,
      currency: 'VND',
      price_created_at: null,
      price_applied_at: null,
      notes: null,
      updated_at: nowIso,
    }));

    const tryPost = async (mode: 'two_step' | 'with_signing' | 'legacy') => {
      const body =
        mode === 'two_step'
          ? legacyPayloads.map((p) => ({
              ...p,
              ...(supportsNativeSigningColumns !== false
                ? { has_signing: false, signing_date: null }
                : {}),
              has_process_erp: false,
              process_erp_date: null,
              has_st: false,
              st_date: null,
            }))
          : mode === 'with_signing'
          ? legacyPayloads.map((p) => ({
              ...p,
              has_signing: false,
              signing_date: null,
            }))
          : legacyPayloads;
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_new_product_status?select=*',
        {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(body),
        }
      );
      return Array.isArray(rows) ? rows.map(normalizeStNewProductStatusRow) : [];
    };

    if (supportsNativeTwoStepColumns === true) {
      try {
        const res = await tryPost('two_step');
        created.push(...res);
        continue;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeTwoStepColumns = false;
        } else {
          throw err;
        }
      }
    }

    if (supportsNativeSigningColumns !== false) {
      try {
        const res = await tryPost('with_signing');
        supportsNativeSigningColumns = true;
        created.push(...res);
        continue;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeSigningColumns = false;
        } else {
          throw err;
        }
      }
    }

    const res = await tryPost('legacy');
    created.push(...res);
  }

  if (created.length > 0) {
    invalidateStWorkCache('statuses');
  }
  return created;
}

export async function batchUpsertStNewProductStatuses(
  inputs: UpsertStNewProductStatusInput[]
): Promise<StNewProductStatus[]> {
  if (inputs.length === 0) return [];
  const nowIso = new Date().toISOString();

  // Resolve existing st_new_product_status ids for any items missing input.id
  const idByProductId = new Map<string, string>();
  const unresolvedProductIds: string[] = [];
  for (const item of inputs) {
    if (item.id) {
      idByProductId.set(item.product_id, item.id);
    } else if (item.product_id) {
      unresolvedProductIds.push(item.product_id);
    }
  }

  for (const idChunk of chunkArray(unresolvedProductIds, 50)) {
    const inFilter = idChunk.map((pid) => encodeURIComponent(pid)).join(',');
    const existingRows = await overtimeSupabase
      .request<Record<string, unknown>[]>(
        `st_new_product_status?product_id=in.(${inFilter})&select=id,product_id`
      )
      .catch(() => []);
    if (Array.isArray(existingRows)) {
      existingRows.forEach((r) => {
        if (r.product_id && r.id) {
          idByProductId.set(String(r.product_id), String(r.id));
        }
      });
    }
  }

  const toUpdate: UpsertStNewProductStatusInput[] = [];
  const toInsert: UpsertStNewProductStatusInput[] = [];

  for (const item of inputs) {
    const resolvedId = item.id || idByProductId.get(item.product_id) || '';
    if (resolvedId) {
      toUpdate.push({ ...item, id: resolvedId });
    } else {
      toInsert.push(item);
    }
  }

  const savedAll: StNewProductStatus[] = [];

  const pickPayload = (
    item: UpsertStNewProductStatusInput,
    mode: 'native_full' | 'actual_schema' | 'legacy_no_signing'
  ): Record<string, unknown> => {
    const {
      nativeFullPayload,
      actualSchemaPayload,
      legacyWithoutSigningPayload,
    } = buildStatusPayloads(item, nowIso);
    return mode === 'native_full'
      ? nativeFullPayload
      : mode === 'actual_schema'
      ? actualSchemaPayload
      : legacyWithoutSigningPayload;
  };

  const sendBatchUpdate = async (
    chunk: UpsertStNewProductStatusInput[],
    mode: 'native_full' | 'actual_schema' | 'legacy_no_signing'
  ): Promise<StNewProductStatus[]> => {
    const payload = chunk.map((item) => ({
      id: item.id,
      ...pickPayload(item, mode),
    }));
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      'st_new_product_status?on_conflict=id&select=*',
      {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(payload),
      }
    );
    return Array.isArray(rows) ? rows.map(normalizeStNewProductStatusRow) : [];
  };

  const sendBatchInsert = async (
    chunk: UpsertStNewProductStatusInput[],
    mode: 'native_full' | 'actual_schema' | 'legacy_no_signing'
  ): Promise<StNewProductStatus[]> => {
    const payload = chunk.map((item) => pickPayload(item, mode));
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      'st_new_product_status?select=*',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload),
      }
    );
    return Array.isArray(rows) ? rows.map(normalizeStNewProductStatusRow) : [];
  };

  for (const chunk of chunkArray(toUpdate, 50)) {
    if (
      supportsNativeTwoStepColumns === true &&
      supportsNativeStageColumns === true &&
      supportsNativeSigningColumns !== false
    ) {
      try {
        const res = await sendBatchUpdate(chunk, 'native_full');
        savedAll.push(...res);
        continue;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeTwoStepColumns = false;
          supportsNativeStageColumns = false;
        } else {
          throw err;
        }
      }
    }

    if (supportsNativeSigningColumns !== false) {
      try {
        const res = await sendBatchUpdate(chunk, 'actual_schema');
        supportsNativeSigningColumns = true;
        savedAll.push(...res);
        continue;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeSigningColumns = false;
        } else {
          throw err;
        }
      }
    }

    const res = await sendBatchUpdate(chunk, 'legacy_no_signing');
    savedAll.push(...res);
  }

  for (const chunk of chunkArray(toInsert, 50)) {
    if (
      supportsNativeTwoStepColumns === true &&
      supportsNativeStageColumns === true &&
      supportsNativeSigningColumns !== false
    ) {
      try {
        const res = await sendBatchInsert(chunk, 'native_full');
        savedAll.push(...res);
        continue;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeTwoStepColumns = false;
          supportsNativeStageColumns = false;
        } else {
          throw err;
        }
      }
    }

    if (supportsNativeSigningColumns !== false) {
      try {
        const res = await sendBatchInsert(chunk, 'actual_schema');
        supportsNativeSigningColumns = true;
        savedAll.push(...res);
        continue;
      } catch (err) {
        if (isMissingWorkflowColumnError(err)) {
          supportsNativeSigningColumns = false;
        } else {
          throw err;
        }
      }
    }

    const res = await sendBatchInsert(chunk, 'legacy_no_signing');
    savedAll.push(...res);
  }

  if (savedAll.length > 0) {
    invalidateStWorkCache('statuses');
  }
  return savedAll;
}

export interface PasteNewProductBatchRow {
  productCode: string;
  productName: string;
  specification: string;
  lineName: string;
  customerShortName: string;
  existingProductId: string | null;
  existingStatus: StNewProductStatus | null;
  isoDate: string;
}

export interface BatchPasteNewProductsResult {
  createdProductsCount: number;
  updatedStatusesCount: number;
  insertedProducts: StProduct[];
  savedStatuses: StNewProductStatus[];
  syncedLines: StLine[];
  syncedCustomers: StCustomer[];
}

export async function batchCreateAndUpsertFromPaste(input: {
  rows: PasteNewProductBatchRow[];
  dateTargetField: 'process_erp_date' | 'price_applied_at';
}): Promise<BatchPasteNewProductsResult> {
  if (!input.rows || input.rows.length === 0) {
    return {
      createdProductsCount: 0,
      updatedStatusesCount: 0,
      insertedProducts: [],
      savedStatuses: [],
      syncedLines: [],
      syncedCustomers: [],
    };
  }

  const nowIso = new Date().toISOString();
  const newProductRows = input.rows.filter((r) => !r.existingProductId);

  // 1. Tự động đồng bộ Line & Khách hàng cho các mã mới trước khi insert st_products
  const { syncedLines, syncedCustomers } =
    newProductRows.length > 0
      ? await syncLinesAndCustomersFromProducts(
          newProductRows.map((r) => ({
            line_name: r.lineName,
            customer_short_name: r.customerShortName,
          }))
        )
      : { syncedLines: [] as StLine[], syncedCustomers: [] as StCustomer[] };

  // 2. Insert các mã chưa có trong st_products
  const insertedProducts: StProduct[] = [];
  const createdIdByCode = new Map<string, string>();

  for (const chunk of chunkArray(newProductRows, 50)) {
    const payload = chunk.map((r) => ({
      line_name: r.lineName.trim(),
      customer_short_name: r.customerShortName.trim(),
      product_code: r.productCode.trim(),
      product_name: r.productName.trim(),
      specification: r.specification.trim(),
      image_url: null,
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      'st_products?select=*',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload),
      }
    );

    const createdChunk = Array.isArray(rows)
      ? rows.map(normalizeStProductRow)
      : [];
    insertedProducts.push(...createdChunk);
    createdChunk.forEach((prod) => {
      if (prod.id && prod.product_code) {
        createdIdByCode.set(prod.product_code.trim().toLowerCase(), prod.id);
      }
    });
  }

  // 3. Batch upsert toàn bộ Y mã A1 vào st_new_product_status
  const statusInputs: UpsertStNewProductStatusInput[] = [];
  for (const row of input.rows) {
    const productId =
      row.existingProductId ||
      createdIdByCode.get(row.productCode.trim().toLowerCase()) ||
      '';
    if (!productId) continue;

    const ex = row.existingStatus;
    const isStTarget = input.dateTargetField === 'price_applied_at';

    statusInputs.push({
      id: ex?.id || null,
      product_id: productId,
      has_process_erp: true,
      process_erp_date: isStTarget
        ? ex?.process_erp_date || null
        : row.isoDate,
      has_stage_win: Boolean(ex?.has_stage_win),
      stage_win_date: ex?.stage_win_date || null,
      has_stage_cut: Boolean(ex?.has_stage_cut),
      stage_cut_date: ex?.stage_cut_date || null,
      has_stage_sol: Boolean(ex?.has_stage_sol),
      stage_sol_date: ex?.stage_sol_date || null,
      has_stage_ass: Boolean(ex?.has_stage_ass),
      stage_ass_date: ex?.stage_ass_date || null,
      has_stage_imp: Boolean(ex?.has_stage_imp),
      stage_imp_date: ex?.stage_imp_date || null,
      has_stage_sol2: Boolean(ex?.has_stage_sol2),
      stage_sol2_date: ex?.stage_sol2_date || null,
      has_stage_fin: Boolean(ex?.has_stage_fin),
      stage_fin_date: ex?.stage_fin_date || null,
      has_signing: Boolean(ex?.has_signing),
      signing_date: ex?.signing_date || null,
      has_st: isStTarget ? true : Boolean(ex?.has_st),
      st_date: isStTarget ? row.isoDate : ex?.st_date || null,
      unit_price: ex?.unit_price ?? null,
      currency: ex?.currency || 'VND',
      quote_date: ex?.quote_date || null,
      notes: ex?.notes || null,
    });
  }

  const savedStatuses = await batchUpsertStNewProductStatuses(statusInputs);

  invalidateStWorkCache('products');
  invalidateStWorkCache('statuses');
  invalidateStWorkCache('verifications');

  return {
    createdProductsCount: insertedProducts.length,
    updatedStatusesCount: savedStatuses.length,
    insertedProducts,
    savedStatuses,
    syncedLines,
    syncedCustomers,
  };
}

// ==========================================
// 5. ST CHANGE REQUESTS (`st_change_requests`)
// ==========================================

export interface StChangeRequestWriteInput {
  request_code?: string | null;
  department: string;
  assigned_group?: string | null;
  process_stage?: string | null;
  content: string;
  received_at: string;
  product_code: string;
  specification: string;
  status: StChangeRequestStatus;
  processed_at?: string | null;
  applied_version?: string | null;
  notes?: string | null;
  attachment_url?: string | null;
}

function buildChangeRequestPayload(
  input: StChangeRequestWriteInput,
  nowIso: string
): Record<string, unknown> {
  const cleanDept = input.department.trim();
  const cleanContent = input.content.trim();
  if (!cleanDept || !cleanContent) {
    throw new Error('Vui lòng chọn Bộ phận YC và nhập Nội dung yêu cầu thay đổi.');
  }
  const sanitizedProcessedAt =
    input.status === 'Đang kiểm tra'
      ? null
      : toIsoDateOnly(input.processed_at) || null;
  const payload: Record<string, unknown> = {
    request_code: input.request_code?.trim() || null,
    department: cleanDept,
    assigned_group: input.assigned_group?.trim() || 'ST',
    process_stage: input.process_stage?.trim() || null,
    content: cleanContent,
    received_at: input.received_at,
    product_code: input.product_code.trim(),
    specification: input.specification.trim(),
    status: input.status,
    processed_at: sanitizedProcessedAt,
    applied_version: input.applied_version?.trim() || null,
    notes: input.notes?.trim() || null,
    updated_at: nowIso,
  };
  if (input.attachment_url !== undefined) {
    payload.attachment_url = input.attachment_url
      ? sanitizePublicImageUrl(input.attachment_url)
      : null;
  }
  return payload;
}

export async function createStChangeRequest(
  input: StChangeRequestWriteInput
): Promise<StChangeRequest> {
  const nowIso = new Date().toISOString();
  const payload = buildChangeRequestPayload(input, nowIso);
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    'st_change_requests?select=*',
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không thể tạo Phiếu yêu cầu trên Supabase.');
  }
  invalidateStWorkCache('change_requests');
  return normalizeStChangeRequestRow(rows[0]);
}

export async function batchCreateStChangeRequests(
  inputs: StChangeRequestWriteInput[]
): Promise<StChangeRequest[]> {
  if (inputs.length === 0) return [];
  const nowIso = new Date().toISOString();
  const payloads = inputs.map((item) => buildChangeRequestPayload(item, nowIso));
  const createdAll: StChangeRequest[] = [];

  for (const chunk of chunkArray(payloads, 50)) {
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      'st_change_requests?select=*',
      {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(chunk),
      }
    );
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('Supabase không trả về dữ liệu sau khi lưu danh sách phiếu yêu cầu.');
    }
    createdAll.push(...rows.map(normalizeStChangeRequestRow));
  }

  invalidateStWorkCache('change_requests');
  return createdAll;
}

export async function updateStChangeRequest(
  id: string,
  input: StChangeRequestWriteInput
): Promise<StChangeRequest> {
  if (!id) {
    throw new Error('Thiếu mã bản ghi (id) để cập nhật phiếu yêu cầu.');
  }
  const nowIso = new Date().toISOString();
  const payload = buildChangeRequestPayload(input, nowIso);
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_change_requests?id=eq.${encodeURIComponent(id)}&select=*`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không tìm thấy Phiếu yêu cầu cần cập nhật.');
  }
  invalidateStWorkCache('change_requests');
  return normalizeStChangeRequestRow(rows[0]);
}

export async function updateStChangeRequestAttachment(
  id: string,
  attachmentUrl: string | null
): Promise<StChangeRequest> {
  if (!id) {
    throw new Error('Thiếu mã bản ghi (id) để cập nhật ảnh phiếu yêu cầu.');
  }
  const cleanUrl = attachmentUrl ? sanitizePublicImageUrl(attachmentUrl) : null;
  if (attachmentUrl && !cleanUrl) {
    throw new Error('Đường dẫn ảnh phiếu yêu cầu không hợp lệ.');
  }
  const nowIso = new Date().toISOString();
  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_change_requests?id=eq.${encodeURIComponent(id)}&select=*`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        attachment_url: cleanUrl,
        updated_at: nowIso,
      }),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không tìm thấy Phiếu yêu cầu cần gán ảnh.');
  }
  invalidateStWorkCache('change_requests');
  return normalizeStChangeRequestRow(rows[0]);
}

export async function deleteStChangeRequest(id: string): Promise<void> {
  await overtimeSupabase.request<void>(
    `st_change_requests?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  invalidateStWorkCache('change_requests');
}

// ==========================================
// 5B. ST CUSTOMER QUOTES (`st_customer_quotes`)
// Hoàn toàn tách biệt với `st_products`
// ==========================================

let supportsQuoteRichColumns: boolean | null = null;
let supportsQuoteExtendedColumns: boolean | null = null;
let supportsQuoteCodeColumn: boolean | null = null;

export interface StCustomerQuoteWriteInput {
  quote_code?: string | null;
  customer_short_name?: string | null;
  source_department?: string | null;
  assignee_name?: string | null;
  attachment_url?: string | null;
  product_query: string;
  spec_info?: string | null;
  received_at: string;
  due_date?: string | null;
  quoted_at?: string | null;
  status: StCustomerQuoteStatus;
  notes?: string | null;
}

function isCustomerNotNullConstraintError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('customer_short_name') &&
    (msg.includes('null value in column') ||
      msg.includes('not-null constraint') ||
      msg.includes('23502'))
  );
}

function withEmptyCustomerFallback(
  payload: Record<string, unknown>
): Record<string, unknown> {
  return {
    ...payload,
    customer_short_name:
      typeof payload.customer_short_name === 'string'
        ? payload.customer_short_name
        : '',
  };
}

function buildQuotePayloads(
  input: StCustomerQuoteWriteInput,
  nowIso: string
): {
  richPayload: Record<string, unknown>;
  midExtendedPayload: Record<string, unknown>;
  compatWithCodePayload: Record<string, unknown>;
  minimalCompatPayload: Record<string, unknown>;
} {
  const cleanCustomer = input.customer_short_name?.trim() || null;
  const cleanProductQuery = input.product_query.trim();
  if (!cleanProductQuery) {
    throw new Error('Vui lòng nhập Mã hàng / Tên hàng khách hỏi.');
  }
  const rawAttachment = input.attachment_url?.trim() || '';
  const cleanAttachmentUrl = rawAttachment
    ? sanitizePublicImageUrl(rawAttachment)
    : null;
  if (rawAttachment && !cleanAttachmentUrl) {
    throw new Error(
      'Đường dẫn File thông số / Bản vẽ không hợp lệ (chỉ hỗ trợ liên kết https:// hoặc http://).'
    );
  }

  const cleanQuoteCode = input.quote_code?.trim() || null;
  const cleanSourceDept = input.source_department?.trim() || null;
  const cleanAssignee = input.assignee_name?.trim() || null;
  const cleanSpec = input.spec_info?.trim() || null;
  const cleanReceivedAt = input.received_at?.trim() || getLocalIsoDateToday();
  const cleanDueDate = input.due_date?.trim() || null;
  const rawQuotedAt =
    toIsoDateOnly(input.quoted_at) || input.quoted_at?.trim() || null;
  const cleanStatus = normalizeStCustomerQuoteStatus(
    input.status,
    rawQuotedAt
  );
  const cleanQuotedAt =
    cleanStatus === 'Chờ báo giá'
      ? null
      : rawQuotedAt || getLocalIsoDateToday();
  const cleanNotes = extractQuoteMetaFromNotes(input.notes).cleanNotes;

  const richPayload: Record<string, unknown> = {
    quote_code: cleanQuoteCode,
    customer_short_name: cleanCustomer,
    source_department: cleanSourceDept,
    assignee_name: cleanAssignee,
    attachment_url: cleanAttachmentUrl,
    product_query: cleanProductQuery,
    spec_info: cleanSpec,
    received_at: cleanReceivedAt,
    due_date: cleanDueDate,
    quoted_at: cleanQuotedAt,
    status: cleanStatus,
    notes: cleanNotes,
    updated_at: nowIso,
  };

  const midEncodedNotes = encodeQuoteMetaIntoNotes(cleanNotes, {
    source_department: cleanSourceDept,
    assignee_name: cleanAssignee,
    attachment_url: cleanAttachmentUrl,
  });

  const midExtendedPayload: Record<string, unknown> = {
    quote_code: cleanQuoteCode,
    customer_short_name: cleanCustomer,
    product_query: cleanProductQuery,
    spec_info: cleanSpec,
    received_at: cleanReceivedAt,
    due_date: cleanDueDate,
    quoted_at: cleanQuotedAt,
    status: cleanStatus,
    notes: midEncodedNotes,
    updated_at: nowIso,
  };

  const fullEncodedNotes = encodeQuoteMetaIntoNotes(cleanNotes, {
    quote_code: cleanQuoteCode,
    source_department: cleanSourceDept,
    assignee_name: cleanAssignee,
    attachment_url: cleanAttachmentUrl,
    product_query: cleanProductQuery,
    spec_info: cleanSpec,
    received_at: cleanReceivedAt,
    due_date: cleanDueDate,
  });

  const compatWithCodePayload: Record<string, unknown> = {
    quote_code: cleanQuoteCode,
    customer_short_name: cleanCustomer,
    quoted_at: cleanQuotedAt,
    status: cleanStatus,
    notes: fullEncodedNotes,
    updated_at: nowIso,
  };

  const minimalCompatPayload: Record<string, unknown> = {
    customer_short_name: cleanCustomer,
    quoted_at: cleanQuotedAt,
    status: cleanStatus,
    notes: fullEncodedNotes,
    updated_at: nowIso,
  };

  return {
    richPayload,
    midExtendedPayload,
    compatWithCodePayload,
    minimalCompatPayload,
  };
}

export async function batchCreateStCustomerQuotes(
  inputs: StCustomerQuoteWriteInput[]
): Promise<StCustomerQuote[]> {
  if (inputs.length === 0) return [];
  const nowIso = new Date().toISOString();
  const built = inputs.map((item) => buildQuotePayloads(item, nowIso));

  const postBatch = async (
    payloads: Record<string, unknown>[]
  ): Promise<StCustomerQuote[]> => {
    const postChunks = async (
      items: Record<string, unknown>[]
    ): Promise<StCustomerQuote[]> => {
      const createdAll: StCustomerQuote[] = [];
      for (const chunk of chunkArray(items, 50)) {
        const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
          'st_customer_quotes?select=*',
          {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(chunk),
          }
        );
        if (!Array.isArray(rows) || rows.length === 0) {
          throw new Error(
            'Supabase không trả về dữ liệu sau khi lưu Báo giá khách hàng.'
          );
        }
        createdAll.push(...rows.map(normalizeStCustomerQuoteRow));
      }
      return createdAll;
    };

    try {
      return await postChunks(payloads);
    } catch (err) {
      if (isCustomerNotNullConstraintError(err)) {
        return postChunks(payloads.map(withEmptyCustomerFallback));
      }
      throw err;
    }
  };

  if (supportsQuoteRichColumns !== false) {
    try {
      const created = await postBatch(built.map((b) => b.richPayload));
      supportsQuoteRichColumns = true;
      supportsQuoteExtendedColumns = true;
      supportsQuoteCodeColumn = true;
      invalidateStWorkCache('customer_quotes');
      return created;
    } catch (err) {
      if (!isMissingWorkflowColumnError(err)) throw err;
      supportsQuoteRichColumns = false;
    }
  }

  if (supportsQuoteExtendedColumns !== false) {
    try {
      const created = await postBatch(built.map((b) => b.midExtendedPayload));
      supportsQuoteExtendedColumns = true;
      supportsQuoteCodeColumn = true;
      invalidateStWorkCache('customer_quotes');
      return created;
    } catch (err) {
      if (!isMissingWorkflowColumnError(err)) throw err;
      supportsQuoteExtendedColumns = false;
    }
  }

  if (supportsQuoteCodeColumn !== false) {
    try {
      const created = await postBatch(built.map((b) => b.compatWithCodePayload));
      supportsQuoteCodeColumn = true;
      invalidateStWorkCache('customer_quotes');
      return created;
    } catch (err) {
      if (!isMissingWorkflowColumnError(err)) throw err;
      supportsQuoteCodeColumn = false;
    }
  }

  const created = await postBatch(built.map((b) => b.minimalCompatPayload));
  invalidateStWorkCache('customer_quotes');
  return created;
}

export async function createStCustomerQuote(
  input: StCustomerQuoteWriteInput
): Promise<StCustomerQuote> {
  const created = await batchCreateStCustomerQuotes([input]);
  if (!created[0]) {
    throw new Error('Không thể tạo Báo giá khách hàng trên Supabase.');
  }
  return created[0];
}

export async function updateStCustomerQuote(
  id: string,
  input: StCustomerQuoteWriteInput
): Promise<StCustomerQuote> {
  if (!id) {
    throw new Error('Thiếu mã bản ghi (id) để cập nhật Báo giá khách hàng.');
  }
  const nowIso = new Date().toISOString();
  const {
    richPayload,
    midExtendedPayload,
    compatWithCodePayload,
    minimalCompatPayload,
  } = buildQuotePayloads(input, nowIso);

  const patchRow = async (
    payload: Record<string, unknown>
  ): Promise<StCustomerQuote> => {
    const sendPatch = async (
      bodyPayload: Record<string, unknown>
    ): Promise<StCustomerQuote> => {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        `st_customer_quotes?id=eq.${encodeURIComponent(id)}&select=*`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(bodyPayload),
        }
      );
      if (!Array.isArray(rows) || !rows[0]) {
        throw new Error('Không tìm thấy hồ sơ Báo giá khách hàng cần cập nhật.');
      }
      return normalizeStCustomerQuoteRow(rows[0]);
    };

    try {
      return await sendPatch(payload);
    } catch (err) {
      if (isCustomerNotNullConstraintError(err)) {
        return sendPatch(withEmptyCustomerFallback(payload));
      }
      throw err;
    }
  };

  if (supportsQuoteRichColumns !== false) {
    try {
      const updated = await patchRow(richPayload);
      supportsQuoteRichColumns = true;
      supportsQuoteExtendedColumns = true;
      supportsQuoteCodeColumn = true;
      invalidateStWorkCache('customer_quotes');
      return updated;
    } catch (err) {
      if (!isMissingWorkflowColumnError(err)) throw err;
      supportsQuoteRichColumns = false;
    }
  }

  if (supportsQuoteExtendedColumns !== false) {
    try {
      const updated = await patchRow(midExtendedPayload);
      supportsQuoteExtendedColumns = true;
      supportsQuoteCodeColumn = true;
      invalidateStWorkCache('customer_quotes');
      return updated;
    } catch (err) {
      if (!isMissingWorkflowColumnError(err)) throw err;
      supportsQuoteExtendedColumns = false;
    }
  }

  if (supportsQuoteCodeColumn !== false) {
    try {
      const updated = await patchRow(compatWithCodePayload);
      supportsQuoteCodeColumn = true;
      invalidateStWorkCache('customer_quotes');
      return updated;
    } catch (err) {
      if (!isMissingWorkflowColumnError(err)) throw err;
      supportsQuoteCodeColumn = false;
    }
  }

  const updated = await patchRow(minimalCompatPayload);
  invalidateStWorkCache('customer_quotes');
  return updated;
}

export async function saveStCustomerQuoteBatch(params: {
  updates: Array<{ id: string; input: StCustomerQuoteWriteInput }>;
  creates: StCustomerQuoteWriteInput[];
}): Promise<{
  updated: StCustomerQuote[];
  created: StCustomerQuote[];
}> {
  const updated: StCustomerQuote[] = [];
  for (const item of params.updates) {
    const saved = await updateStCustomerQuote(item.id, item.input);
    updated.push(saved);
  }
  const created =
    params.creates.length > 0
      ? await batchCreateStCustomerQuotes(params.creates)
      : [];
  invalidateStWorkCache('customer_quotes');
  return { updated, created };
}

export async function deleteStCustomerQuote(id: string): Promise<void> {
  await overtimeSupabase.request<void>(
    `st_customer_quotes?id=eq.${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    }
  );
  invalidateStWorkCache('customer_quotes');
}

export async function deleteStCustomerQuotes(
  ids: ReadonlyArray<string>
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(ids.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return;
  if (uniqueIds.length === 1) {
    await deleteStCustomerQuote(uniqueIds[0]);
    return;
  }
  const inFilter = uniqueIds.map((id) => encodeURIComponent(id)).join(',');
  await overtimeSupabase.request<void>(
    `st_customer_quotes?id=in.(${inFilter})`,
    {
      method: 'DELETE',
    }
  );
  invalidateStWorkCache('customer_quotes');
}

// ==========================================
// 6. ST VERIFICATION (`st_verification`)
// ==========================================

const ST_VERIFICATION_SELECT_WITH_PRODUCT =
  'select=*,st_products(id,line_name,customer_short_name,product_name,product_code,specification,image_url,created_at,updated_at)';

function buildInitialStVerificationPayload(
  productId: string,
  nowIso: string
): Record<string, unknown> {
  return {
    product_id: productId,
    st_status: 'Chưa kiểm tra',
    lot1_result: null,
    lot2_result: null,
    lot3_result: null,
    lot1_note: null,
    lot2_note: null,
    lot3_note: null,
    standard_st: null,
    actual_st: null,
    standard_workers: null,
    actual_workers: null,
    conclusion: null,
    updated_at: nowIso,
  };
}

/**
 * Tự động tạo bản ghi kiểm chứng ST trong bảng `st_verification` khi mã hàng
 * ở View 1 (`ST mới`) hoàn thành ST. Nếu `product_id` đã tồn tại trong
 * `st_verification`, tuyệt đối không ghi đè.
 */
export async function ensureStVerificationForProducts(
  productIds: ReadonlyArray<string>
): Promise<StVerification[]> {
  const uniqueIds = Array.from(
    new Set(productIds.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return [];

  const existingIds = new Set<string>();
  for (const idChunk of chunkArray(uniqueIds, 50)) {
    const inFilter = idChunk.map((pid) => encodeURIComponent(pid)).join(',');
    const existingRows = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_verification?product_id=in.(${inFilter})&select=product_id`
    );
    if (Array.isArray(existingRows)) {
      for (const row of existingRows) {
        if (row.product_id) {
          existingIds.add(String(row.product_id));
        }
      }
    }
  }

  const missingIds = uniqueIds.filter((pid) => !existingIds.has(pid));
  if (missingIds.length === 0) return [];

  const nowIso = new Date().toISOString();
  const created: StVerification[] = [];

  for (const chunk of chunkArray(missingIds, 50)) {
    const payloads = chunk.map((pid) =>
      buildInitialStVerificationPayload(pid, nowIso)
    );
    try {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        `st_verification?on_conflict=product_id&${ST_VERIFICATION_SELECT_WITH_PRODUCT}`,
        {
          method: 'POST',
          headers: {
            Prefer: 'resolution=ignore-duplicates,return=representation',
          },
          body: JSON.stringify(payloads),
        }
      );
      if (Array.isArray(rows)) {
        created.push(...rows.map(normalizeStVerificationRow));
      }
    } catch (err) {
      if (isOnConflictConstraintError(err)) {
        try {
          const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
            `st_verification?${ST_VERIFICATION_SELECT_WITH_PRODUCT}`,
            {
              method: 'POST',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify(payloads),
            }
          );
          if (Array.isArray(rows)) {
            created.push(...rows.map(normalizeStVerificationRow));
          }
        } catch (insertErr) {
          if (!isUniqueViolationError(insertErr)) {
            throw insertErr;
          }
        }
      } else if (!isUniqueViolationError(err)) {
        throw err;
      }
    }
  }

  if (created.length > 0) {
    invalidateStWorkCache('verifications');
  }
  return created;
}

export async function ensureStVerificationForProduct(
  productId: string
): Promise<StVerification | null> {
  const created = await ensureStVerificationForProducts([productId]);
  return created[0] || null;
}

export interface UpdateStVerificationInput {
  st_status: StVerificationStatus;
  lot1_result: StLotResult | null;
  lot2_result: StLotResult | null;
  lot3_result: StLotResult | null;
  lot1_note: string | null;
  lot2_note: string | null;
  lot3_note: string | null;
  standard_st: number | null;
  actual_st: number | null;
  standard_workers: number | null;
  actual_workers: number | null;
  conclusion: string | null;
}

function toNullableFiniteNumber(val: number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export async function updateStVerification(
  id: string,
  input: UpdateStVerificationInput
): Promise<StVerification> {
  if (!id) {
    throw new Error('Thiếu mã bản ghi (id) để cập nhật kiểm chứng ST.');
  }

  const nowIso = new Date().toISOString();
  const payload = {
    st_status: normalizeStVerificationStatus(input.st_status),
    lot1_result: normalizeStLotResult(input.lot1_result),
    lot2_result: normalizeStLotResult(input.lot2_result),
    lot3_result: normalizeStLotResult(input.lot3_result),
    lot1_note: input.lot1_note?.trim() || null,
    lot2_note: input.lot2_note?.trim() || null,
    lot3_note: input.lot3_note?.trim() || null,
    standard_st: toNullableFiniteNumber(input.standard_st),
    actual_st: toNullableFiniteNumber(input.actual_st),
    standard_workers: toNullableFiniteNumber(input.standard_workers),
    actual_workers: toNullableFiniteNumber(input.actual_workers),
    conclusion: input.conclusion?.trim() || null,
    updated_at: nowIso,
  };

  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_verification?id=eq.${encodeURIComponent(id)}&${ST_VERIFICATION_SELECT_WITH_PRODUCT}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Không tìm thấy bản ghi kiểm chứng ST cần cập nhật.');
  }
  invalidateStWorkCache('verifications');
  return normalizeStVerificationRow(rows[0]);
}

export async function saveStVerificationForProduct(
  target: { id?: string | null; product_id: string },
  input: UpdateStVerificationInput
): Promise<StVerification> {
  if (target.id) {
    return updateStVerification(target.id, input);
  }
  const pid = (target.product_id || '').trim();
  if (!pid) {
    throw new Error('Thiếu mã sản phẩm (product_id) để lưu kiểm chứng ST.');
  }

  const existingRows = await overtimeSupabase
    .request<Record<string, unknown>[]>(
      `st_verification?product_id=eq.${encodeURIComponent(pid)}&select=id&limit=1`
    )
    .catch(() => []);
  const existingId =
    Array.isArray(existingRows) && existingRows[0]?.id
      ? String(existingRows[0].id)
      : '';
  if (existingId) {
    return updateStVerification(existingId, input);
  }

  const nowIso = new Date().toISOString();
  const payload = {
    product_id: pid,
    st_status: normalizeStVerificationStatus(input.st_status),
    lot1_result: normalizeStLotResult(input.lot1_result),
    lot2_result: normalizeStLotResult(input.lot2_result),
    lot3_result: normalizeStLotResult(input.lot3_result),
    lot1_note: input.lot1_note?.trim() || null,
    lot2_note: input.lot2_note?.trim() || null,
    lot3_note: input.lot3_note?.trim() || null,
    standard_st: toNullableFiniteNumber(input.standard_st),
    actual_st: toNullableFiniteNumber(input.actual_st),
    standard_workers: toNullableFiniteNumber(input.standard_workers),
    actual_workers: toNullableFiniteNumber(input.actual_workers),
    conclusion: input.conclusion?.trim() || null,
    updated_at: nowIso,
  };

  try {
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_verification?on_conflict=product_id&${ST_VERIFICATION_SELECT_WITH_PRODUCT}`,
      {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify(payload),
      }
    );
    if (Array.isArray(rows) && rows[0]) {
      invalidateStWorkCache('verifications');
      return normalizeStVerificationRow(rows[0]);
    }
  } catch (err) {
    if (!isOnConflictConstraintError(err)) {
      if (isUniqueViolationError(err)) {
        const retryRows = await overtimeSupabase.request<
          Record<string, unknown>[]
        >(
          `st_verification?product_id=eq.${encodeURIComponent(pid)}&select=id&limit=1`
        );
        if (Array.isArray(retryRows) && retryRows[0]?.id) {
          return updateStVerification(String(retryRows[0].id), input);
        }
      }
      throw err;
    }
  }

  const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
    `st_verification?${ST_VERIFICATION_SELECT_WITH_PRODUCT}`,
    {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    }
  );
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error('Supabase không trả về bản ghi kiểm chứng ST sau khi lưu.');
  }
  invalidateStWorkCache('verifications');
  return normalizeStVerificationRow(rows[0]);
}

// ==========================================
// 6B. ST PRICE ADJUSTMENTS (`st_price_adjustments`)
// ==========================================

export const SUPABASE_ST_PRICE_ADJUSTMENTS_SQL = `CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.st_price_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_month int NOT NULL CHECK (report_month BETWEEN 1 AND 12),
  report_year int NOT NULL CHECK (report_year >= 2000),
  line text DEFAULT '',
  customer text DEFAULT '',
  product_name text DEFAULT '',
  product_code text NOT NULL,
  spec text DEFAULT '',
  version text NOT NULL,
  version_num int NOT NULL CHECK (version_num >= 1),
  change_category text DEFAULT 'Khác',
  change_content text DEFAULT '',
  applied_date date NOT NULL,
  old_price numeric(18, 4) NOT NULL DEFAULT 0,
  new_price numeric(18, 4) NOT NULL DEFAULT 0,
  change_rate numeric(10, 4) NOT NULL DEFAULT 0,
  registered_by text DEFAULT NULL,
  confirmed_date date DEFAULT NULL,
  confirmed_by text DEFAULT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_st_price_adj_code_version
  ON public.st_price_adjustments (product_code, version);

CREATE INDEX IF NOT EXISTS idx_st_price_adj_year_month
  ON public.st_price_adjustments (report_year, report_month);

CREATE INDEX IF NOT EXISTS idx_st_price_adj_code_ver_num
  ON public.st_price_adjustments (product_code, version_num DESC, applied_date DESC);

ALTER TABLE public.st_price_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public full access on st_price_adjustments"
  ON public.st_price_adjustments;

CREATE POLICY "Allow public full access on st_price_adjustments"
  ON public.st_price_adjustments
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.st_price_adjustments REPLICA IDENTITY FULL;`;

function isPriceAdjustmentsFallbackError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  return (
    msg.includes('PGRST205') ||
    msg.includes('42P01') ||
    msg.includes('Supabase REST (404)') ||
    lower.includes('could not find the table') ||
    (lower.includes('relation') && lower.includes('does not exist')) ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('aborterror') ||
    lower.includes('not configured')
  );
}

export interface UpsertStPriceAdjustmentInput {
  id?: string | null;
  line?: string | null;
  customer?: string | null;
  product_name?: string | null;
  product_code: string;
  spec?: string | null;
  version: string;
  change_category?: string | null;
  change_content?: string | null;
  applied_date: string;
  old_price: number;
  new_price: number;
  registered_by?: string | null;
  confirmed_date?: string | null;
  confirmed_by?: string | null;
}

export async function fetchStPriceAdjustments(
  year?: number
): Promise<StPriceAdjustment[]> {
  const yearNum = normalizeOptionalYear(year);
  const cacheKeySuffix = yearNum !== null ? String(yearNum) : 'ALL';
  const cacheKey = `${ST_CACHE_KEYS.PRICE_ADJUSTMENTS_PREFIX}${cacheKeySuffix}`;

  return dedupeCacheFetch(cacheKey, async () => {
    const startGen = getCacheGeneration(cacheKey);
    try {
      const query =
        yearNum !== null
          ? `st_price_adjustments?select=${ST_PRICE_ADJUSTMENTS_SELECT_COLUMNS}&report_year=eq.${yearNum}&order=applied_date.desc,version_num.desc`
          : `st_price_adjustments?select=${ST_PRICE_ADJUSTMENTS_SELECT_COLUMNS}&order=applied_date.desc,version_num.desc`;
      const rows = await fetchAllPaginatedRows(query);
      const normalized = sortStPriceAdjustmentsDesc(
        rows.map(normalizeStPriceAdjustmentRow)
      );
      if (getCacheGeneration(cacheKey) === startGen) {
        setCache(cacheKey, normalized, true);
      }
      return normalized;
    } catch (err) {
      if (isPriceAdjustmentsFallbackError(err)) {
        const localRows = readLocalStPriceAdjustments();
        const filtered =
          yearNum !== null
            ? localRows.filter((r) => r.report_year === yearNum)
            : localRows;
        if (getCacheGeneration(cacheKey) === startGen) {
          setCache(cacheKey, filtered, false);
        }
        return filtered;
      }
      throw err;
    }
  });
}

export async function fetchPriceHistoryByProductCode(
  productCode: string
): Promise<StPriceAdjustment[]> {
  const cleanExact = normalizeExactProductCode(productCode);
  const cleanBase = normalizeProductCodeForLookup(productCode);
  if (!cleanExact && !cleanBase) return [];

  const matchesProduct = (row: StPriceAdjustment): boolean => {
    const rowExact = normalizeExactProductCode(row.product_code);
    const rowBase = normalizeProductCodeForLookup(row.product_code);
    return (
      (Boolean(cleanExact) && rowExact === cleanExact) ||
      (Boolean(cleanBase) && rowBase === cleanBase)
    );
  };

  const sortAsc = (list: StPriceAdjustment[]): StPriceAdjustment[] =>
    list.slice().sort((a, b) => {
      if (a.version_num !== b.version_num) {
        return a.version_num - b.version_num;
      }
      return a.applied_date.localeCompare(b.applied_date);
    });

  try {
    const filterExpr =
      cleanBase && cleanBase !== cleanExact
        ? `or=(product_code.eq.${encodeURIComponent(
            cleanExact
          )},product_code.ilike.${encodeURIComponent(`${cleanBase}%`)})`
        : `product_code=eq.${encodeURIComponent(cleanExact)}`;
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_price_adjustments?select=${ST_PRICE_ADJUSTMENTS_SELECT_COLUMNS}&${filterExpr}&order=version_num.asc,applied_date.asc`
    );
    const normalized = Array.isArray(rows)
      ? rows.map(normalizeStPriceAdjustmentRow).filter(matchesProduct)
      : [];
    return sortAsc(normalized);
  } catch (err) {
    if (isPriceAdjustmentsFallbackError(err)) {
      return sortAsc(readLocalStPriceAdjustments().filter(matchesProduct));
    }
    throw err;
  }
}

export async function upsertStPriceAdjustment(
  payload: UpsertStPriceAdjustmentInput,
  options?: { allowPendingPrice?: boolean; skipLocalFallback?: boolean }
): Promise<StPriceAdjustment> {
  const rawOld = Number(payload.old_price ?? 0);
  const rawNew = Number(payload.new_price ?? 0);
  if (!Number.isFinite(rawOld) || rawOld < 0) {
    throw new Error('Đơn giá cũ phải là số hợp lệ (>= 0).');
  }
  if (
    !Number.isFinite(rawNew) ||
    (options?.allowPendingPrice ? rawNew < 0 : rawNew <= 0)
  ) {
    throw new Error('Đơn giá mới phải là số lớn hơn 0.');
  }

  const nowIso = new Date().toISOString();
  const dbPayload: SanitizedStPriceAdjustmentDbPayload =
    sanitizePriceAdjustmentDbRow(
      payload as unknown as Record<string, unknown> & UpsertStPriceAdjustmentInput,
      nowIso
    );
  const productCode = dbPayload.product_code;
  const version = dbPayload.version;

  const targetId = (payload.id || '').trim();
  const buildLocalCandidate = (): StPriceAdjustment => ({
    id: targetId,
    ...dbPayload,
    created_at: nowIso,
  });

  if (targetId && targetId.startsWith('local-') && !options?.skipLocalFallback) {
    const savedLocal = upsertLocalStPriceAdjustment(buildLocalCandidate(), {
      matchById: true,
    });
    invalidateStWorkCache('adjustments');
    return savedLocal;
  }

  try {
    if (targetId) {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        `st_price_adjustments?id=eq.${encodeURIComponent(targetId)}&select=*`,
        {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(dbPayload),
        }
      );
      if (Array.isArray(rows) && rows[0]) {
        invalidateStWorkCache('adjustments');
        return normalizeStPriceAdjustmentRow(rows[0]);
      }
      throw new Error('Không tìm thấy bản ghi điều chỉnh đơn giá cần cập nhật.');
    }

    try {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_price_adjustments?on_conflict=product_code,version&select=*',
        {
          method: 'POST',
          headers: {
            Prefer: 'resolution=merge-duplicates,return=representation',
          },
          body: JSON.stringify(dbPayload),
        }
      );
      if (Array.isArray(rows) && rows[0]) {
        invalidateStWorkCache('adjustments');
        return normalizeStPriceAdjustmentRow(rows[0]);
      }
    } catch (upsertErr) {
      if (!isOnConflictConstraintError(upsertErr)) {
        throw upsertErr;
      }

      // Fallback nếu UNIQUE index chưa bật trên bảng
      const existingRows = await overtimeSupabase.request<
        Record<string, unknown>[]
      >(
        `st_price_adjustments?product_code=eq.${encodeURIComponent(
          productCode
        )}&version=eq.${encodeURIComponent(version)}&select=id&limit=1`
      );
      const existingId =
        Array.isArray(existingRows) && existingRows[0]?.id
          ? String(existingRows[0].id)
          : '';
      if (existingId) {
        const patched = await overtimeSupabase.request<
          Record<string, unknown>[]
        >(
          `st_price_adjustments?id=eq.${encodeURIComponent(existingId)}&select=*`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(dbPayload),
          }
        );
        if (Array.isArray(patched) && patched[0]) {
          invalidateStWorkCache('adjustments');
          return normalizeStPriceAdjustmentRow(patched[0]);
        }
      } else {
        const inserted = await overtimeSupabase.request<
          Record<string, unknown>[]
        >('st_price_adjustments?select=*', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(dbPayload),
        });
        if (Array.isArray(inserted) && inserted[0]) {
          invalidateStWorkCache('adjustments');
          return normalizeStPriceAdjustmentRow(inserted[0]);
        }
      }
    }

    throw new Error(
      'Supabase không trả về bản ghi điều chỉnh đơn giá sau khi lưu.'
    );
  } catch (err) {
    if (isUniqueViolationError(err)) {
      throw new Error(
        `Mã hàng ${productCode} đã tồn tại phiên bản ${version}. Vui lòng chọn mã phiên bản khác.`
      );
    }
    if (!options?.skipLocalFallback && isPriceAdjustmentsFallbackError(err)) {
      const savedLocal = upsertLocalStPriceAdjustment(buildLocalCandidate(), {
        matchById: Boolean(targetId),
      });
      invalidateStWorkCache('adjustments');
      return savedLocal;
    }
    throw err;
  }
}

export async function deleteStPriceAdjustment(id: string): Promise<void> {
  const cleanId = (id || '').trim();
  if (!cleanId) {
    throw new Error('Thiếu mã bản ghi (id) để xóa điều chỉnh đơn giá.');
  }

  deleteLocalStPriceAdjustment(cleanId);
  if (cleanId.startsWith('local-')) {
    invalidateStWorkCache('adjustments');
    return;
  }

  try {
    await overtimeSupabase.request<void>(
      `st_price_adjustments?id=eq.${encodeURIComponent(cleanId)}`,
      {
        method: 'DELETE',
      }
    );
    invalidateStWorkCache('adjustments');
  } catch (err) {
    if (isPriceAdjustmentsFallbackError(err)) {
      invalidateStWorkCache('adjustments');
      return;
    }
    throw err;
  }
}

async function fetchExistingPriceAdjustmentsByCodes(
  productCodes: ReadonlyArray<string>
): Promise<Map<string, StPriceAdjustment>> {
  const byKey = new Map<string, StPriceAdjustment>();
  const uniqueCodes = Array.from(new Set(productCodes.filter(Boolean)));
  if (uniqueCodes.length === 0) return byKey;

  for (const codeChunk of chunkArray(uniqueCodes, 30)) {
    const inList = codeChunk
      .map((c) => `"${c.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
      .join(',');
    const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
      `st_price_adjustments?product_code=in.(${encodeURIComponent(
        inList
      )})&select=${ST_PRICE_ADJUSTMENTS_SELECT_COLUMNS}`
    );
    if (Array.isArray(rows)) {
      for (const raw of rows) {
        const norm = normalizeStPriceAdjustmentRow(raw);
        byKey.set(`${norm.product_code}::${norm.version}`, norm);
      }
    }
  }
  return byKey;
}

export async function batchUpsertStPriceAdjustments(
  items: ReadonlyArray<UpsertStPriceAdjustmentInput>,
  options?: { importMode?: PriceAdjustmentImportMode }
): Promise<StPriceAdjustment[]> {
  if (items.length === 0) return [];

  const nowIso = new Date().toISOString();
  const dedupedByKey = new Map<string, SanitizedStPriceAdjustmentDbPayload>();
  const importMode = options?.importMode;
  const isInsertOnlyFromFile2 =
    importMode === 'file2_only' || importMode === 'both';

  for (const item of items) {
    const built = sanitizePriceAdjustmentDbRow(
      item as unknown as Record<string, unknown> & UpsertStPriceAdjustmentInput,
      nowIso,
      { allowA1: true }
    );
    dedupedByKey.set(`${built.product_code}::${built.version}`, built);
  }

  let payloads = Array.from(dedupedByKey.values());
  const needsLookup =
    isInsertOnlyFromFile2 ||
    importMode === 'file1_only' ||
    payloads.some((p) => p.new_price <= 0);

  if (needsLookup) {
    const existingByKey = await fetchExistingPriceAdjustmentsByCodes(
      payloads.map((p) => p.product_code)
    );
    if (isInsertOnlyFromFile2) {
      // Chỉ thêm mới (Insert-Only): loại bỏ hoàn toàn các cặp (product_code, version) đã có sẵn trên hệ thống
      payloads = payloads.filter(
        (p) => !existingByKey.has(`${p.product_code}::${p.version}`)
      );
    } else {
      payloads = payloads.map((p) =>
        applySmartMergeToDbPayload(
          p,
          existingByKey.get(`${p.product_code}::${p.version}`),
          importMode
        )
      );
    }
  }

  if (payloads.length === 0) {
    return [];
  }

  const savedAll: StPriceAdjustment[] = [];
  const preferHeader = isInsertOnlyFromFile2
    ? 'resolution=ignore-duplicates,return=representation'
    : 'resolution=merge-duplicates,return=representation';

  for (const chunk of chunkArray(payloads, 35)) {
    try {
      const rows = await overtimeSupabase.request<Record<string, unknown>[]>(
        'st_price_adjustments?on_conflict=product_code,version&select=*',
        {
          method: 'POST',
          headers: {
            Prefer: preferHeader,
          },
          body: JSON.stringify(chunk),
        }
      );
      if (Array.isArray(rows)) {
        savedAll.push(...rows.map(normalizeStPriceAdjustmentRow));
      }
    } catch (chunkErr) {
      if (!isOnConflictConstraintError(chunkErr)) {
        throw chunkErr;
      }
      if (isInsertOnlyFromFile2) {
        const existingChunkMap = await fetchExistingPriceAdjustmentsByCodes(
          chunk.map((c) => c.product_code)
        );
        const freshRows = chunk.filter(
          (c) => !existingChunkMap.has(`${c.product_code}::${c.version}`)
        );
        if (freshRows.length > 0) {
          const inserted = await overtimeSupabase.request<
            Record<string, unknown>[]
          >('st_price_adjustments?select=*', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(freshRows),
          });
          if (Array.isArray(inserted)) {
            savedAll.push(...inserted.map(normalizeStPriceAdjustmentRow));
          }
        }
      } else {
        for (const row of chunk) {
          const singleSaved = await upsertStPriceAdjustment(row, {
            allowPendingPrice: true,
            skipLocalFallback: true,
          });
          savedAll.push(singleSaved);
        }
      }
    }
  }

  invalidateStWorkCache('adjustments');
  return sortStPriceAdjustmentsDesc(savedAll);
}

export const upsertStPriceAdjustments = batchUpsertStPriceAdjustments;

const ST_PRICE_ADJUSTMENT_CATEGORIES_SETTING_KEY =
  'st_price_adjustment_categories';

export async function fetchStPriceAdjustmentCategories(): Promise<string[]> {
  return dedupeCacheFetch(ST_CACHE_KEYS.PRICE_CATEGORIES, async () => {
    const startGen = getCacheGeneration(ST_CACHE_KEYS.PRICE_CATEGORIES);
    try {
      const rows = await overtimeSupabase.request<
        Array<{ setting_value?: unknown }>
      >(
        `app_settings?setting_key=eq.${encodeURIComponent(
          ST_PRICE_ADJUSTMENT_CATEGORIES_SETTING_KEY
        )}&select=setting_value&limit=1`
      );
      if (Array.isArray(rows) && rows[0]?.setting_value !== undefined) {
        const val = rows[0].setting_value;
        const parsed =
          typeof val === 'string'
            ? JSON.parse(val)
            : Array.isArray(val)
            ? val
            : (val as Record<string, unknown>)?.categories ?? val;
        const list = sanitizePriceAdjustmentCategories(parsed);
        writeLocalPriceAdjustmentCategories(list);
        if (
          getCacheGeneration(ST_CACHE_KEYS.PRICE_CATEGORIES) === startGen
        ) {
          setCache(ST_CACHE_KEYS.PRICE_CATEGORIES, list, true);
        }
        return list;
      }
    } catch {
      // Fallback cleanly to localStorage / default categories
    }
    const local = readLocalPriceAdjustmentCategories();
    const resolved =
      local.length > 0 ? local : getDefaultPriceAdjustmentCategories();
    if (getCacheGeneration(ST_CACHE_KEYS.PRICE_CATEGORIES) === startGen) {
      setCache(ST_CACHE_KEYS.PRICE_CATEGORIES, resolved, false);
    }
    return resolved;
  });
}

export async function saveStPriceAdjustmentCategories(
  categories: ReadonlyArray<string>
): Promise<string[]> {
  const sanitized = writeLocalPriceAdjustmentCategories(categories);
  setCache(ST_CACHE_KEYS.PRICE_CATEGORIES, sanitized, true);
  try {
    await overtimeSupabase.request<unknown>(
      'app_settings?on_conflict=setting_key',
      {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          setting_key: ST_PRICE_ADJUSTMENT_CATEGORIES_SETTING_KEY,
          setting_value: sanitized,
          updated_at: new Date().toISOString(),
        }),
      }
    );
  } catch {
    // Non-fatal: localStorage already updated for current browser session
  }
  return sanitized;
}

// ==========================================
// 7. REALTIME SUBSCRIPTION ACROSS ALL TABLES
// ==========================================

export function subscribeToStWorkRealtime(
  onTableEvent: (table: StWorkTableName, event: StRealtimeChangeEvent) => void,
  onStatusChange?: (status: string) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const client = getOvertimeSupabaseClient();
  const channelName = `st-work-realtime-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  let channel = client.channel(channelName);
  for (const table of ST_WORK_TABLES) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => {
        const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
        onTableEvent(table, {
          eventType,
          newRow: (payload.new as Record<string, unknown>) || null,
          oldRow: (payload.old as Record<string, unknown>) || null,
        });
      }
    );
  }

  channel.subscribe((status) => {
    onStatusChange?.(status);
  });

  return () => {
    void client.removeChannel(channel);
  };
}

export {
  DEFAULT_COMPANY_DEPARTMENTS,
  fetchCompanyDepartments,
  mergeCompanyDepartmentOptions,
  readLocalCompanyDepartments,
  subscribeToCompanyDepartmentsRealtime,
} from '../utils/companyDepartmentsService';

export function mergeGroupOptions(
  groups: ReadonlyArray<{ name: string }>,
  existingRequests: ReadonlyArray<{ assigned_group?: string | null }>
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  const add = (raw: string | null | undefined) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };
  add('ST');
  for (const g of groups) add(g.name);
  for (const r of existingRequests) add(r.assigned_group);
  return ordered;
}


