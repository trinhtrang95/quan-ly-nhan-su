import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnnualPriceAdjustmentMatrix,
  buildCatalogLookupIndex,
  buildProductVersionHistory,
  computePriceChangeRatePercent,
  computeStPriceAdjustmentKpis,
  computeSuggestedNextVersionAndOldPrice,
  deleteLocalStPriceAdjustment,
  DETAIL_VISIBLE_COLUMNS_STORAGE_KEY,
  EnrichedStPriceAdjustmentRecord,
  enrichAdjustmentsWithCatalog,
  extractUniqueAdjustmentCustomers,
  extractUniqueAdjustmentLines,
  filterAdjustmentsForDetailAndKpi,
  filterStPriceAdjustments,
  findCatalogProductMatch,
  formatAdjustmentMonthNumber,
  generatePreviewAdjustmentsFromCatalog,
  getDefaultDetailColumnVisibility,
  getWeekOfMonthFromIsoDate,
  loadSavedDetailColumnVisibility,
  normalizeAdjustmentVersion,
  normalizeProductCodeForLookup,
  normalizeStPriceAdjustmentRow,
  parseAdjustmentVersionNumber,
  readLocalStPriceAdjustments,
  roundUp2,
  sanitizeDetailColumnVisibility,
  saveDetailColumnVisibility,
  ST_PRICE_ADJUSTMENT_STANDARD_LINES,
  StPriceAdjustment,
  StPriceAdjustmentFilters,
  StPriceAdjustmentRecord,
  TOGGLEABLE_DETAIL_COLUMNS,
  upsertLocalStPriceAdjustment,
} from './stPriceAdjustmentsLogic';
import { StNewProductStatus, StProduct } from './stWorkLogic';

const SAMPLE_PRODUCTS: StProduct[] = [
  {
    id: 'prod-1',
    line_name: 'S',
    customer_short_name: 'VINFAST',
    product_name: 'Cuộn dây Stator VF8 Gen2',
    product_code: '1421190-A01',
    specification: 'Ø42 x 18.5mm · Cu 0.45mm',
    image_url: null,
    created_at: '2026-01-12T08:00:00.000Z',
    updated_at: '2026-01-12T08:00:00.000Z',
  },
  {
    id: 'prod-2',
    line_name: 'U1',
    customer_short_name: 'KOREA',
    product_name: 'Biến áp xung High-Freq U1',
    product_code: 'KR-8820-B02',
    specification: 'EE25 · 12V / 3.5A · F-Class',
    image_url: null,
    created_at: '2026-01-18T08:00:00.000Z',
    updated_at: '2026-01-18T08:00:00.000Z',
  },
  {
    id: 'prod-3',
    line_name: 'C1',
    customer_short_name: 'PANASONIC',
    product_name: 'Cuộn cảm lọc nguồn PFC-320',
    product_code: 'PN-320-X1',
    specification: 'Toroid Ø28 · 480µH · 10A',
    image_url: null,
    created_at: '2026-02-02T08:00:00.000Z',
    updated_at: '2026-02-02T08:00:00.000Z',
  },
  {
    id: 'prod-4',
    line_name: 'E',
    customer_short_name: 'DONGYANG',
    product_name: 'Module Rotor Quạt BLDC DY-48',
    product_code: 'DY-48-R01',
    specification: '48V · 12 Slot · Epoxy Vacuum',
    image_url: null,
    created_at: '2026-01-05T08:00:00.000Z',
    updated_at: '2026-01-05T08:00:00.000Z',
  },
  {
    id: 'prod-5',
    line_name: 'SQ',
    customer_short_name: 'LG ELECTRONICS',
    product_name: 'Cuộn van từ Inverter LG-SQ9',
    product_code: 'LG-SQ9-01',
    specification: '24VDC · 18W · IP67',
    image_url: null,
    created_at: '2025-11-20T08:00:00.000Z',
    updated_at: '2025-11-20T08:00:00.000Z',
  },
  {
    id: 'prod-6',
    line_name: 'ROTOR',
    customer_short_name: 'KOREA',
    product_name: 'Cụm Rotor Servo KR-750W',
    product_code: 'KR-750W-S1',
    specification: '750W · 3000RPM · G2.5',
    image_url: null,
    created_at: '2026-01-08T08:00:00.000Z',
    updated_at: '2026-01-08T08:00:00.000Z',
  },
];

const SAMPLE_STATUSES: StNewProductStatus[] = [
  {
    id: 'st-1',
    product_id: 'prod-1',
    has_process_erp: true,
    process_erp_date: '2026-01-10',
    has_st: true,
    st_date: '2026-01-15',
    unit_price: 20.0,
    currency: 'VND',
    notes: null,
    updated_at: '2026-01-15T00:00:00.000Z',
  },
  {
    id: 'st-2',
    product_id: 'prod-2',
    has_process_erp: true,
    process_erp_date: '2026-01-19',
    has_st: true,
    st_date: '2026-01-22',
    unit_price: 15.5,
    currency: 'VND',
    notes: null,
    updated_at: '2026-01-22T00:00:00.000Z',
  },
];

const DEFAULT_FILTERS: StPriceAdjustmentFilters = {
  searchQuery: '',
  yearFilter: '2026',
  monthFilter: 'ALL',
  fromDate: '',
  toDate: '',
  lineFilter: 'ALL',
  customerFilter: 'ALL',
  categoryFilter: 'ALL',
  trendFilter: 'ALL',
};

test('computePriceChangeRatePercent matches ((new - old) / old) * 100 formula and roundUp2 rounds up at 2 decimals', () => {
  assert.equal(computePriceChangeRatePercent(12.5, 12.5), 0);
  assert.equal(
    Number(computePriceChangeRatePercent(12.5, 10.0).toFixed(2)),
    -20
  );
  assert.equal(
    Number(computePriceChangeRatePercent(9.8, 10.65).toFixed(2)),
    8.67
  );
  assert.equal(computePriceChangeRatePercent(10, 0), 0);
  assert.equal(computePriceChangeRatePercent(0, 10), 100);

  assert.equal(roundUp2(10.121), 10.13);
  assert.equal(roundUp2(1.005), 1.01);
  assert.equal(roundUp2(18.004), 18.01);
  assert.equal(roundUp2(12.5), 12.5);
  assert.equal(roundUp2(10.12), 10.12);
});

test('normalizeProductCodeForLookup handles whitespace, case, and all 19 stage suffixes', () => {
  const suffixes = [
    '-EPB',
    '-ASS',
    '-WIN',
    '-SOL',
    '-FIN',
    '-SOL 2',
    '-SOL2',
    '-CASS',
    '-CUT',
    '-CUTA',
    '-CUTB',
    '-BAS',
    '-WIN-A',
    '-WIN-B',
    '-CUT-B',
    '-WINA',
    '-WINB',
    '-SOL A',
    '-SOL B',
  ];
  for (const suffix of suffixes) {
    assert.equal(
      normalizeProductCodeForLookup(`  1421190-a01${suffix.toLowerCase()}  `),
      '1421190-A01',
      `Failed for suffix ${suffix}`
    );
  }
  assert.equal(normalizeProductCodeForLookup('  kr-8820  -sol   2 '), 'KR-8820');
});

test('catalog lookup syncs Line/Customer/Name/Spec even with stage suffix and flags unmatched codes', () => {
  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);

  const matchWithSuffix = findCatalogProductMatch(index, ' 1421190-a01-SOL 2 ');
  assert.ok(matchWithSuffix);
  assert.equal(matchWithSuffix.product.id, 'prod-1');
  assert.equal(matchWithSuffix.catalogUnitPrice, 20.0);

  const rawRows: StPriceAdjustmentRecord[] = [
    {
      id: 'rec-1',
      line: 'OLD_LINE',
      customer: 'OLD_CUST',
      productName: 'Old Name',
      productCode: '1421190-A01-WIN-A',
      spec: 'Old Spec',
      version: 'A2',
      category: 'Cải tiến ST',
      changeContent: 'Test sync',
      appliedDate: '2026-03-10',
      oldPrice: 20.0,
      newPrice: 18.0,
      changeRate: computePriceChangeRatePercent(20.0, 18.0),
    },
    {
      id: 'rec-2',
      line: 'X',
      customer: 'UNKNOWN',
      productName: 'Unregistered Item',
      productCode: 'NO-SUCH-999',
      spec: 'Spec X',
      version: 'A2',
      category: 'Khác',
      changeContent: 'Missing in catalog',
      appliedDate: '2026-04-10',
      oldPrice: 10.0,
      newPrice: 11.0,
      changeRate: computePriceChangeRatePercent(10.0, 11.0),
    },
  ];

  const enriched = enrichAdjustmentsWithCatalog(rawRows, index);
  assert.equal(enriched[0].catalogMatched, true);
  assert.equal(enriched[0].line, 'S');
  assert.equal(enriched[0].customer, 'VINFAST');
  assert.equal(enriched[0].productName, 'Cuộn dây Stator VF8 Gen2');
  assert.equal(enriched[0].spec, 'Ø42 x 18.5mm · Cu 0.45mm');
  assert.equal(enriched[0].previousVersionLabel, 'từ A1');

  assert.equal(enriched[1].catalogMatched, false);
  assert.equal(enriched[1].line, 'X');
});

test('generatePreviewAdjustmentsFromCatalog builds real-code A2..A5 previews using catalog A1 unit_price and handles empty catalog', () => {
  const emptyIndex = buildCatalogLookupIndex([], []);
  assert.deepEqual(generatePreviewAdjustmentsFromCatalog(emptyIndex, 2026), []);

  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);
  const previewRaw = generatePreviewAdjustmentsFromCatalog(index, 2026);
  assert.ok(previewRaw.length >= 8);
  assert.equal(
    previewRaw.some((r) => r.productCode.startsWith('MH-')),
    false
  );
  assert.ok(
    previewRaw.every((r) => parseAdjustmentVersionNumber(r.version) >= 2)
  );

  // First product (prod-1, unit_price = 20.0) should start A2 from oldPrice = 20.0 and have A2..A5
  const prod1Revs = previewRaw.filter((r) => r.productCode === '1421190-A01');
  assert.deepEqual(
    prod1Revs.map((r) => r.version),
    ['A2', 'A3', 'A4', 'A5']
  );
  assert.equal(prod1Revs[0].oldPrice, 20.0);

  const enriched = enrichAdjustmentsWithCatalog(previewRaw, index);
  const lines = extractUniqueAdjustmentLines(enriched);
  const customers = extractUniqueAdjustmentCustomers(enriched);
  assert.ok(lines.includes('S'));
  assert.ok(customers.includes('VINFAST'));
});

test('detail/KPI exclude A1 completely while Matrix pulls A1 baseline from catalog and counts only A2+', () => {
  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);
  const previewRaw = generatePreviewAdjustmentsFromCatalog(index, 2026);
  // Inject a stray A1 record to verify separation guard
  const withStrayA1: StPriceAdjustmentRecord[] = [
    {
      id: 'stray-a1',
      line: 'S',
      customer: 'VINFAST',
      productName: 'Cuộn dây Stator VF8 Gen2',
      productCode: '1421190-A01',
      spec: 'Ø42 x 18.5mm · Cu 0.45mm',
      version: 'A1',
      category: 'Thay đổi định kỳ',
      changeContent: 'Mốc gốc A1',
      appliedDate: '2026-01-15',
      oldPrice: 20.0,
      newPrice: 20.0,
      changeRate: 0,
    },
    ...previewRaw,
  ];

  const enriched = enrichAdjustmentsWithCatalog(withStrayA1, index);
  const detailOnly = filterAdjustmentsForDetailAndKpi(enriched);
  assert.equal(detailOnly.some((r) => r.version === 'A1'), false);
  assert.equal(detailOnly.length, previewRaw.length);

  const filtered2026 = filterStPriceAdjustments(detailOnly, DEFAULT_FILTERS);
  const kpi = computeStPriceAdjustmentKpis(filtered2026);
  assert.equal(kpi.totalChangedItems, previewRaw.length);
  assert.equal(kpi.uniqueProductCount, 6);
  assert.equal(
    Number(kpi.totalChangeRatePercent.toFixed(2)),
    Number(
      (
        ((kpi.totalNewPrice - kpi.totalOldPrice) / kpi.totalOldPrice) *
        100
      ).toFixed(2)
    )
  );

  // Injecting a pending File-1-only row (newPrice: 0) must not skew aggregate price sums or % rate
  const pendingRow: EnrichedStPriceAdjustmentRecord = {
    ...filtered2026[0],
    id: 'pending-f1-only',
    productCode: 'PENDING-01',
    normalizedLookupCode: 'PENDING-01',
    version: 'A2',
    versionNumber: 2,
    oldPrice: 100,
    newPrice: 0,
    changeRate: 0,
  };
  const kpiWithPending = computeStPriceAdjustmentKpis([
    ...filtered2026,
    pendingRow,
  ]);
  assert.equal(kpiWithPending.totalChangedItems, kpi.totalChangedItems + 1);
  assert.equal(kpiWithPending.uniqueProductCount, kpi.uniqueProductCount + 1);
  assert.equal(kpiWithPending.totalOldPrice, kpi.totalOldPrice);
  assert.equal(kpiWithPending.totalNewPrice, kpi.totalNewPrice);
  assert.equal(
    kpiWithPending.totalChangeRatePercent,
    kpi.totalChangeRatePercent
  );
  assert.equal(kpiWithPending.decreaseCount, kpi.decreaseCount);
  assert.equal(kpiWithPending.increaseCount, kpi.increaseCount);

  const matrix = buildAnnualPriceAdjustmentMatrix(detailOnly, 2026, index);
  const row1 = matrix.find((r) => r.productCode === '1421190-A01');
  assert.ok(row1);
  // st_date for prod-1 is 2026-01-15 -> Month 1 has A1 pulled from catalog!
  assert.deepEqual(
    row1.months[1].map((r) => r.version),
    ['A1']
  );
  assert.equal(row1.months[1][0].newPrice, 20.0);
  assert.deepEqual(
    row1.months[2].map((r) => r.version),
    ['A2']
  );
  assert.deepEqual(
    row1.months[3].map((r) => r.version),
    ['A3']
  );
  assert.deepEqual(
    row1.months[5].map((r) => r.version),
    ['A4', 'A5']
  );
  assert.equal(row1.totalAdjustments, 4);

  // prod-5 created in 2025-11-20 -> A1 anchors at Month 1 of 2026 matrix
  const row5 = matrix.find((r) => r.productCode === 'LG-SQ9-01');
  assert.ok(row5);
  assert.deepEqual(
    row5.months[1].map((r) => r.version),
    ['A1']
  );
});

test('formatAdjustmentMonthNumber returns plain month numbers without prefix or year', () => {
  assert.equal(formatAdjustmentMonthNumber('2026-02-14'), '2');
  assert.equal(formatAdjustmentMonthNumber('2026-03-18'), '3');
  assert.equal(formatAdjustmentMonthNumber('2026-10-10'), '10');
  assert.equal(formatAdjustmentMonthNumber('2026-11-12'), '11');
  assert.equal(formatAdjustmentMonthNumber(''), '—');
});

test('detail column visibility persists cleanly in storage and places appliedDate right before category', () => {
  const keys = TOGGLEABLE_DETAIL_COLUMNS.map((c) => c.key);
  assert.deepEqual(keys, [
    'month',
    'line',
    'customer',
    'productName',
    'spec',
    'appliedDate',
    'category',
    'changeContent',
    'oldPrice',
    'newPrice',
    'changeRate',
  ]);

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const defaults = loadSavedDetailColumnVisibility(mockStorage);
  assert.deepEqual(defaults, getDefaultDetailColumnVisibility());
  assert.equal(defaults.productName, false);
  assert.equal(defaults.appliedDate, true);

  const customized = {
    ...defaults,
    spec: false,
    productName: true,
  };
  saveDetailColumnVisibility(customized, mockStorage);
  assert.ok(store.has(DETAIL_VISIBLE_COLUMNS_STORAGE_KEY));

  const reloaded = loadSavedDetailColumnVisibility(mockStorage);
  assert.equal(reloaded.spec, false);
  assert.equal(reloaded.productName, true);
  assert.equal(reloaded.month, true);

  // Corrupt storage values should fall back safely to boolean defaults
  const sanitized = sanitizeDetailColumnVisibility({
    spec: false,
    month: 'invalid',
  });
  assert.equal(sanitized.spec, false);
  assert.equal(sanitized.month, true);
});

test('buildProductVersionHistory includes A1 baseline from catalog and sorts descending (newest first, A1 at bottom)', () => {
  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);
  const previewRaw = generatePreviewAdjustmentsFromCatalog(index, 2026);
  const enriched = filterAdjustmentsForDetailAndKpi(
    enrichAdjustmentsWithCatalog(previewRaw, index)
  );

  const history = buildProductVersionHistory('1421190-A01', enriched, index);
  assert.deepEqual(
    history.map((h) => h.version),
    ['A5', 'A4', 'A3', 'A2', 'A1']
  );
  assert.equal(history[4].newPrice, 20.0);
});

test('normalizeAdjustmentVersion and computeSuggestedNextVersionAndOldPrice handle A1 baseline and consecutive A2+ versions', () => {
  assert.deepEqual(normalizeAdjustmentVersion(' a2 '), {
    version: 'A2',
    versionNum: 2,
  });
  assert.deepEqual(normalizeAdjustmentVersion('10'), {
    version: 'A10',
    versionNum: 10,
  });
  assert.deepEqual(normalizeAdjustmentVersion('a03'), {
    version: 'A3',
    versionNum: 3,
  });

  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);

  // No adjustments yet -> suggests A2 and oldPrice from Catalog A1 unit_price (20.0)
  const firstSuggestion = computeSuggestedNextVersionAndOldPrice(
    '1421190-A01',
    [],
    index
  );
  assert.equal(firstSuggestion.suggestedVersion, 'A2');
  assert.equal(firstSuggestion.suggestedVersionNum, 2);
  assert.equal(firstSuggestion.suggestedOldPrice, 20.0);
  assert.equal(firstSuggestion.previousVersionLabel, 'A1');

  // Existing A2 with newPrice 18.25 -> suggests A3 and oldPrice 18.25
  const nextSuggestion = computeSuggestedNextVersionAndOldPrice(
    '1421190-A01',
    [
      {
        productCode: '1421190-A01',
        version: 'A2',
        appliedDate: '2026-03-01',
        newPrice: 18.25,
      },
    ],
    index
  );
  assert.equal(nextSuggestion.suggestedVersion, 'A3');
  assert.equal(nextSuggestion.suggestedVersionNum, 3);
  assert.equal(nextSuggestion.suggestedOldPrice, 18.25);
  assert.equal(nextSuggestion.previousVersionLabel, 'A2');

  // Product with 0 adjustments still shows A1 baseline in buildProductVersionHistory
  const a1OnlyHistory = buildProductVersionHistory('1421190-A01', [], index);
  assert.equal(a1OnlyHistory.length, 1);
  assert.equal(a1OnlyHistory[0].version, 'A1');
  assert.equal(a1OnlyHistory[0].newPrice, 20.0);
});

test('localStorage fallback CRUD supports upsert, duplicate (product_code, version) protection on edit, and delete', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const baseRow: StPriceAdjustment = {
    id: '',
    report_month: 4,
    report_year: 2026,
    line: 'S',
    customer: 'VINFAST',
    product_name: 'Cuộn dây Stator VF8 Gen2',
    product_code: '1421190-A01',
    spec: 'Ø42 x 18.5mm',
    version: 'A2',
    version_num: 2,
    change_category: 'Cải tiến ST',
    change_content: 'Tối ưu quấn dây',
    applied_date: '2026-04-12',
    old_price: 20,
    new_price: 18,
    change_rate: -11.1,
    registered_by: 'admin',
    confirmed_date: null,
    confirmed_by: null,
    created_at: '2026-04-12T00:00:00Z',
    updated_at: '2026-04-12T00:00:00Z',
  };

  const savedA2 = upsertLocalStPriceAdjustment(baseRow, undefined, mockStorage);
  assert.ok(savedA2.id.startsWith('local-pa-'));

  const savedA3 = upsertLocalStPriceAdjustment(
    {
      ...baseRow,
      id: '',
      version: 'A3',
      version_num: 3,
      applied_date: '2026-05-01',
      old_price: 18,
      new_price: 16.5,
      change_rate: -9.1,
    },
    undefined,
    mockStorage
  );

  // Conflict when editing A3 to duplicate A2 on same product_code
  assert.throws(
    () =>
      upsertLocalStPriceAdjustment(
        {
          ...savedA3,
          version: 'A2',
          version_num: 2,
        },
        { matchById: true },
        mockStorage
      ),
    /đã tồn tại phiên bản A2/
  );

  deleteLocalStPriceAdjustment(savedA2.id, mockStorage);
  const remaining = readLocalStPriceAdjustments(mockStorage);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].version, 'A3');
});

import {
  computeStPriceAdjustmentPeriodAnalytics,
  getDefaultPriceAdjustmentCategories,
  mergePriceAdjustmentCategoryOptions,
  readLocalPriceAdjustmentCategories,
  sanitizePriceAdjustmentCategories,
  writeLocalPriceAdjustmentCategories,
} from './stPriceAdjustmentsLogic';
import {
  buildPriceAdjustmentsDetailWorkbook,
  buildPriceAdjustmentsMatrixWorkbook,
} from './stWorkExportService';

test('customizable price adjustment categories sanitize, persist, and merge historical values cleanly', () => {
  const sanitized = sanitizePriceAdjustmentCategories([
    '  Cải tiến ST ',
    'cải tiến st',
    '',
    'Đổi nguyên vật liệu',
  ]);
  assert.deepEqual(sanitized, ['Cải tiến ST', 'Đổi nguyên vật liệu']);

  assert.deepEqual(
    sanitizePriceAdjustmentCategories([]),
    getDefaultPriceAdjustmentCategories()
  );

  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  writeLocalPriceAdjustmentCategories(['Hạng mục A', 'Hạng mục B'], mockStorage);
  assert.deepEqual(readLocalPriceAdjustmentCategories(mockStorage), [
    'Hạng mục A',
    'Hạng mục B',
  ]);

  const merged = mergePriceAdjustmentCategoryOptions(
    ['Hạng mục A', 'Hạng mục B'],
    [{ change_category: 'Hạng mục cũ' }, { change_category: 'hạng mục a' }]
  );
  assert.deepEqual(merged, ['Hạng mục A', 'Hạng mục B', 'Hạng mục cũ', 'Khác']);
});

test('computeStPriceAdjustmentPeriodAnalytics aggregates counts, sums, previous delta, and category breakdown', () => {
  const sample: StPriceAdjustment[] = [
    {
      id: 'p1',
      report_month: 8,
      report_year: 2026,
      line: 'S',
      customer: 'VINFAST',
      product_name: 'SP1',
      product_code: 'SP-01',
      spec: '',
      version: 'A2',
      version_num: 2,
      change_category: 'Cải tiến ST',
      change_content: 'Giảm công đoạn',
      applied_date: '2026-08-25',
      old_price: 20,
      new_price: 16,
      change_rate: -25,
      registered_by: null,
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-08-25T00:00:00Z',
      updated_at: '2026-08-25T00:00:00Z',
    },
    {
      id: 'p2',
      report_month: 8,
      report_year: 2026,
      line: 'U1',
      customer: 'SAMSUNG',
      product_name: 'SP2',
      product_code: 'SP-02',
      spec: '',
      version: 'A3',
      version_num: 3,
      change_category: 'Phiếu yêu cầu',
      change_content: 'Tăng kiểm tra',
      applied_date: '2026-08-28',
      old_price: 10,
      new_price: 12,
      change_rate: 16.7,
      registered_by: null,
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-08-28T00:00:00Z',
      updated_at: '2026-08-28T00:00:00Z',
    },
    {
      id: 'prev1',
      report_month: 8,
      report_year: 2026,
      line: 'S',
      customer: 'VINFAST',
      product_name: 'SP1',
      product_code: 'SP-01',
      spec: '',
      version: 'A2',
      version_num: 2,
      change_category: 'Thay đổi định kỳ',
      change_content: 'Prev week',
      applied_date: '2026-08-19',
      old_price: 20,
      new_price: 19,
      change_rate: -5.3,
      registered_by: null,
      confirmed_date: null,
      confirmed_by: null,
      created_at: '2026-08-19T00:00:00Z',
      updated_at: '2026-08-19T00:00:00Z',
    },
  ];

  const analytics = computeStPriceAdjustmentPeriodAnalytics({
    adjustments: sample,
    currentStart: '2026-08-24',
    currentEnd: '2026-08-30',
    prevStart: '2026-08-17',
    prevEnd: '2026-08-23',
    configuredCategories: ['Cải tiến ST', 'Phiếu yêu cầu', 'Thay đổi định kỳ'],
  });

  assert.equal(analytics.totalCount, 2);
  assert.equal(analytics.uniqueProductCount, 2);
  assert.equal(analytics.decreaseCount, 1);
  assert.equal(analytics.increaseCount, 1);
  assert.equal(analytics.totalOldPrice, 30);
  assert.equal(analytics.totalNewPrice, 28);
  assert.equal(analytics.totalChangeRatePercent, -6.7);
  assert.equal(analytics.prevTotalCount, 1);
  assert.equal(analytics.countDelta, 1);
  assert.equal(analytics.categoryBreakdown.length, 3);
  const stImprove = analytics.categoryBreakdown.find(
    (b) => b.category === 'Cải tiến ST'
  );
  assert.ok(stImprove);
  assert.equal(stImprove.count, 1);
  assert.equal(stImprove.sharePercent, 50);
});

test('buildPriceAdjustmentsDetailWorkbook and buildPriceAdjustmentsMatrixWorkbook produce exact columns and totals', () => {
  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);
  const previewRaw = generatePreviewAdjustmentsFromCatalog(index, 2026);
  const enriched = filterAdjustmentsForDetailAndKpi(
    enrichAdjustmentsWithCatalog(previewRaw, index)
  );
  const kpis = computeStPriceAdjustmentKpis(enriched);

  const detailWb = buildPriceAdjustmentsDetailWorkbook(enriched, kpis, '2026');
  const detailSheet = detailWb.getWorksheet('Điều chỉnh đơn giá');
  assert.ok(detailSheet);
  const detailHeaders = (detailSheet.getRow(3).values as unknown[]).slice(1);
  assert.deepEqual(detailHeaders, [
    'STT',
    'Tháng',
    'Line',
    'Khách hàng',
    'Tên hàng',
    'Mã hàng',
    'Quy cách',
    'Phiên bản',
    'Hạng mục thay đổi',
    'Nội dung thay đổi',
    'Ngày áp dụng',
    'Đơn giá cũ',
    'Đơn giá mới',
    'Tỷ lệ % thay đổi',
  ]);

  const matrixRows = buildAnnualPriceAdjustmentMatrix(enriched, 2026, index);
  const matrixWb = buildPriceAdjustmentsMatrixWorkbook(matrixRows, 2026);
  const matrixSheet = matrixWb.getWorksheet('Ma trận 2026');
  assert.ok(matrixSheet);
  const matrixHeaders = (matrixSheet.getRow(3).values as unknown[]).slice(1);
  assert.equal(matrixHeaders.length, 19);
  assert.equal(matrixHeaders[0], 'STT');
  assert.equal(matrixHeaders[6], 'Tháng 01');
  assert.equal(matrixHeaders[17], 'Tháng 12');
  assert.equal(matrixHeaders[18], 'Tổng lần sửa');
});

test('week-of-month helper, weekFilter, missing_old_price filter, and avgChangeRatePercent KPI work accurately', () => {
  assert.deepEqual(
    [...ST_PRICE_ADJUSTMENT_STANDARD_LINES],
    ['S', 'U1', 'C1', 'E', 'SQ', 'M', 'ROTOR']
  );

  assert.equal(getWeekOfMonthFromIsoDate('2026-12-01'), 1);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-07'), 1);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-08'), 2);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-14'), 2);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-15'), 3);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-21'), 3);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-22'), 4);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-28'), 4);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-29'), 5);
  assert.equal(getWeekOfMonthFromIsoDate('2026-12-31'), 5);
  assert.equal(getWeekOfMonthFromIsoDate(''), null);

  const index = buildCatalogLookupIndex(SAMPLE_PRODUCTS, SAMPLE_STATUSES);
  const rawRecords: StPriceAdjustmentRecord[] = [
    {
      id: 'w1',
      line: 'S',
      customer: 'VINFAST',
      productName: 'SP1',
      productCode: '1421190-A01',
      spec: '',
      version: 'A2',
      category: 'Cải tiến ST',
      changeContent: 'Tuần 1 giảm',
      appliedDate: '2026-12-03',
      oldPrice: 20,
      newPrice: 16, // changeRate = (16 - 20)/20 * 100 = -20%
      changeRate: -20,
    },
    {
      id: 'w2',
      line: 'U1',
      customer: 'KOREA',
      productName: 'SP2',
      productCode: 'KR-8820-B02',
      spec: '',
      version: 'A2',
      category: 'Phiếu yêu cầu',
      changeContent: 'Tuần 3 tăng',
      appliedDate: '2026-12-18',
      oldPrice: 10,
      newPrice: 12.5, // changeRate = (12.5 - 10)/10 * 100 = +25%
      changeRate: 25,
    },
    {
      id: 'w3',
      line: 'E',
      customer: 'OTHER',
      productName: 'SP3',
      productCode: 'NO-OLD-01',
      spec: '',
      version: 'A2',
      category: 'Khác',
      changeContent: 'Chưa có giá cũ',
      appliedDate: '2026-12-30',
      oldPrice: 0,
      newPrice: 15, // excluded from avgChangeRatePercent because oldPrice === 0
      changeRate: 0,
    },
  ];
  const enriched = filterAdjustmentsForDetailAndKpi(
    enrichAdjustmentsWithCatalog(rawRecords, index)
  );

  const baseFilter: StPriceAdjustmentFilters = {
    searchQuery: '',
    yearFilter: '2026',
    monthFilter: '12',
    weekFilter: 'ALL',
    fromDate: '',
    toDate: '',
    lineFilter: 'ALL',
    customerFilter: 'ALL',
    categoryFilter: 'ALL',
    trendFilter: 'ALL',
  };

  assert.deepEqual(
    filterStPriceAdjustments(enriched, { ...baseFilter, weekFilter: '1' }).map(
      (r) => r.id
    ),
    ['w1']
  );
  assert.deepEqual(
    filterStPriceAdjustments(enriched, { ...baseFilter, weekFilter: '3' }).map(
      (r) => r.id
    ),
    ['w2']
  );
  assert.deepEqual(
    filterStPriceAdjustments(enriched, { ...baseFilter, weekFilter: '5' }).map(
      (r) => r.id
    ),
    ['w3']
  );
  assert.deepEqual(
    filterStPriceAdjustments(enriched, {
      ...baseFilter,
      trendFilter: 'missing_old_price',
    }).map((r) => r.id),
    ['w3']
  );

  const kpis = computeStPriceAdjustmentKpis(enriched);
  assert.equal(kpis.totalChangedItems, 3);
  assert.equal(kpis.decreaseCount, 1);
  assert.equal(kpis.increaseCount, 1);
  // (-20 + 25) / 2 = +2.5
  assert.ok(Math.abs(kpis.avgChangeRatePercent - 2.5) < 0.01);
});

test('normalizeStPriceAdjustmentRow preserves A1 baseline (version_num=1) while detail filter keeps only A2+', () => {
  const normalizedA1 = normalizeStPriceAdjustmentRow({
    id: 'row-a1',
    product_code: 'NO-CAT-01',
    version: 'A1',
    version_num: 1,
    applied_date: '2026-08-01',
    old_price: 0,
    new_price: 42.5,
    change_rate: 99,
  });
  assert.equal(normalizedA1.version, 'A1');
  assert.equal(normalizedA1.version_num, 1);
  assert.equal(normalizedA1.change_rate, 0);

  const emptyIndex = buildCatalogLookupIndex([], []);
  const suggestion = computeSuggestedNextVersionAndOldPrice(
    'NO-CAT-01',
    [
      {
        productCode: 'NO-CAT-01',
        version: 'A1',
        appliedDate: '2026-08-01',
        newPrice: 42.5,
      },
    ],
    emptyIndex
  );
  assert.equal(suggestion.suggestedVersion, 'A2');
  assert.equal(suggestion.suggestedOldPrice, 42.5);
  assert.equal(suggestion.previousVersionLabel, 'A1');
});





