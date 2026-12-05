import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isVersionA1,
  parsePasteDateToIso,
  parsePastedNewProductLines,
} from './stNewProductPasteLogic';
import { StProductWithStatus } from './stWorkLogic';

function makeExistingItem(
  id: string,
  code: string,
  name: string,
  spec: string,
  line: string,
  customer: string
): StProductWithStatus {
  return {
    product: {
      id,
      line_name: line,
      customer_short_name: customer,
      product_code: code,
      product_name: name,
      specification: spec,
      image_url: null,
      created_at: '2026-01-10T00:00:00.000Z',
      updated_at: '2026-01-10T00:00:00.000Z',
    },
    status: {
      id: `st-${id}`,
      product_id: id,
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
      notes: 'Old note',
      updated_at: '2026-01-10T00:00:00.000Z',
    },
    isCompleted: false,
    currentWaitingStep: 'process_erp',
    waitingLabel: 'Chờ Quy trình ERP',
    completionDays: null,
  };
}

test('parsePasteDateToIso converts DD-MM-YYYY, DD/MM/YYYY, and YYYY-MM-DD accurately and rejects invalid dates', () => {
  assert.equal(parsePasteDateToIso('04-12-2026'), '2026-12-04');
  assert.equal(parsePasteDateToIso('4/1/2026'), '2026-01-04');
  assert.equal(parsePasteDateToIso('2026-12-04'), '2026-12-04');
  assert.equal(parsePasteDateToIso('30-02-2026'), null);
  assert.equal(parsePasteDateToIso('31-13-2026'), null);
  assert.equal(parsePasteDateToIso(''), null);
});

test('isVersionA1 matches A1 case-insensitively and rejects A2+', () => {
  assert.equal(isVersionA1('A1'), true);
  assert.equal(isVersionA1(' a1 '), true);
  assert.equal(isVersionA1('A2'), false);
  assert.equal(isVersionA1('A3'), false);
  assert.equal(isVersionA1('A10'), false);
});

test('parsePastedNewProductLines filters A1 vs A2+, matches existing catalog products, and validates duplicates', () => {
  const existingItems = [
    makeExistingItem(
      'prod-1',
      '1421190-A01',
      'L55S8_COIL_CATALOG',
      'EED1412V_SPEC',
      'S',
      'POWERNET'
    ),
  ];

  const text = [
    'Mã hàng\tTên hàng\tPhiên bản\tNgày',
    '1421190-A01\tIgnored Col 2\ta1\t04-12-2026',
    'NEW-CODE-02\tDY24 CHOKE 220UH\tA1\t03-12-2026',
    'ADJ-CODE-03\tAdjusted ST item\tA2\t02-12-2026',
    'ADJ-CODE-04\tAdjusted ST item 3\tA3\t01-12-2026',
    'NEW-CODE-02\tDuplicate A1 row\tA1\t04-12-2026',
    'BAD-DATE-05\tSome Item\tA1\t31-02-2026',
  ].join('\n');

  const result = parsePastedNewProductLines(text, {
    existingItems,
    defaultLineName: 'M',
    defaultCustomerShortName: 'DONGYANG',
  });

  assert.equal(result.summary.totalRows, 6);
  assert.equal(result.summary.validA1Count, 2);
  assert.equal(result.summary.skippedVersionCount, 2);
  assert.equal(result.summary.invalidCount, 2);
  assert.equal(result.summary.existingCatalogCount, 1);
  assert.equal(result.summary.newCatalogCount, 1);

  const row1 = result.rows[0];
  assert.equal(row1.status, 'valid_a1');
  assert.equal(row1.existsInCatalog, true);
  assert.equal(row1.lineName, 'S');
  assert.equal(row1.customerShortName, 'POWERNET');
  assert.equal(row1.productName, 'L55S8_COIL_CATALOG');
  assert.equal(row1.specification, 'EED1412V_SPEC');
  assert.equal(row1.isoDate, '2026-12-04');

  const row2 = result.rows[1];
  assert.equal(row2.status, 'valid_a1');
  assert.equal(row2.existsInCatalog, false);
  assert.equal(row2.lineName, 'M');
  assert.equal(row2.customerShortName, 'DONGYANG');
  assert.equal(row2.productName, 'DY24 CHOKE 220UH');
  assert.equal(row2.specification, 'DY24 CHOKE 220UH');
  assert.equal(row2.isoDate, '2026-12-03');

  const row3 = result.rows[2];
  assert.equal(row3.status, 'skipped_version');
  assert.match(row3.skipOrErrorReason || '', /A2\+/);

  const row5 = result.rows[4];
  assert.equal(row5.status, 'invalid');
  assert.match(row5.skipOrErrorReason || '', /Trùng Mã hàng/);

  const row6 = result.rows[5];
  assert.equal(row6.status, 'invalid');
  assert.match(row6.skipOrErrorReason || '', /Ngày không hợp lệ/);
});

test('parsePastedNewProductLines allows blank default Line and Customer for new A1 catalog rows', () => {
  const result = parsePastedNewProductLines('BLANK-01\tChoke Blank\tA1\t05-12-2026', {
    existingItems: [],
    defaultLineName: '',
    defaultCustomerShortName: '',
  });

  assert.equal(result.summary.validA1Count, 1);
  assert.equal(result.summary.invalidCount, 0);
  assert.equal(result.summary.newCatalogCount, 1);
  assert.equal(result.rows[0].status, 'valid_a1');
  assert.equal(result.rows[0].lineName, '');
  assert.equal(result.rows[0].customerShortName, '');
  assert.equal(result.rows[0].isoDate, '2026-12-05');
});

