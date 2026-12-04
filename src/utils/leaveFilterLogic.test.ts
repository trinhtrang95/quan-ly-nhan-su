import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeaveYearOptions,
  deriveYearMonthFromDateRange,
  doesLeaveRecordMatchDateRange,
  doesLeaveRecordMatchTimeFilters,
  doesLeaveRecordMatchYearMonth,
  getDefaultLeavePeriod,
} from './leaveFilterLogic';

test('getDefaultLeavePeriod dynamically extracts real-time Year and 1-based Month', () => {
  assert.deepEqual(getDefaultLeavePeriod(new Date(2026, 11, 3, 10, 0, 0)), {
    year: 2026,
    month: 12,
  });
  assert.deepEqual(getDefaultLeavePeriod(new Date(2027, 0, 15, 8, 30, 0)), {
    year: 2027,
    month: 1,
  });
});

test('buildLeaveYearOptions aggregates record years with currentYear ± 1 sorted descending', () => {
  const records = [
    { startDate: '2024-05-10', endDate: '2024-05-12' },
    { startDate: '2025-12-30', endDate: '2026-01-02' },
    { startDate: '2026-09-14', endDate: '2026-09-14' },
  ];

  const years = buildLeaveYearOptions(records, 2026);
  assert.deepEqual(years, [2027, 2026, 2025, 2024]);

  // Empty records still provide [currentYear + 1, currentYear, currentYear - 1]
  assert.deepEqual(buildLeaveYearOptions([], 2026), [2027, 2026, 2025]);
});

test('doesLeaveRecordMatchYearMonth handles single-day, cross-month, cross-year, and All-Year/All-Month modes', () => {
  const singleDec = { startDate: '2026-12-03', endDate: '2026-12-03' };
  const crossMonth = { startDate: '2026-11-30', endDate: '2026-12-02' };
  const crossYear = { startDate: '2025-12-30', endDate: '2026-01-02' };

  // Specific year & month
  assert.equal(doesLeaveRecordMatchYearMonth(singleDec, 2026, 12), true);
  assert.equal(doesLeaveRecordMatchYearMonth(singleDec, 2026, 11), false);
  assert.equal(doesLeaveRecordMatchYearMonth(singleDec, 2025, 12), false);

  // Multi-day cross-month overlap appears in BOTH Nov and Dec 2026
  assert.equal(doesLeaveRecordMatchYearMonth(crossMonth, 2026, 11), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossMonth, 2026, 12), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossMonth, 2026, 10), false);

  // Multi-day cross-year overlap appears in Dec 2025 AND Jan 2026
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 2025, 12), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 2026, 1), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 2026, 12), false);

  // All months in a specific year (selectedMonth === 0)
  assert.equal(doesLeaveRecordMatchYearMonth(crossMonth, 2026, 0), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 2025, 0), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 2026, 0), true);
  assert.equal(doesLeaveRecordMatchYearMonth(singleDec, 2025, 0), false);

  // Specific month across All years (selectedYear === 0)
  assert.equal(doesLeaveRecordMatchYearMonth(singleDec, 0, 12), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 0, 12), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 0, 1), true);
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 0, 6), false);

  // Both 0 => match all
  assert.equal(doesLeaveRecordMatchYearMonth(crossYear, 0, 0), true);
});

test('doesLeaveRecordMatchDateRange & doesLeaveRecordMatchTimeFilters prioritize explicit date range over selected Year/Month', () => {
  const octRec = { startDate: '2026-10-15', endDate: '2026-10-16' };
  const crossNovDec = { startDate: '2026-11-30', endDate: '2026-12-02' };

  // When default selectedYear=2026, selectedMonth=12, entering October range still matches octRec!
  assert.equal(
    doesLeaveRecordMatchTimeFilters(octRec, 2026, 12, '2026-10-01', '2026-10-31'),
    true
  );
  assert.equal(
    doesLeaveRecordMatchTimeFilters(octRec, 2026, 12, '', ''),
    false
  );

  // Date range overlap supports multi-day leave spanning across filter boundaries
  assert.equal(
    doesLeaveRecordMatchDateRange(crossNovDec, '2026-12-01', '2026-12-31'),
    true
  );
  assert.equal(
    doesLeaveRecordMatchDateRange(crossNovDec, '2026-11-01', '2026-11-30'),
    true
  );
  assert.equal(
    doesLeaveRecordMatchDateRange(crossNovDec, '2026-12-03', '2026-12-10'),
    false
  );
});

test('deriveYearMonthFromDateRange syncs Year/Month cleanly for single-month, cross-month, and cross-year date ranges', () => {
  assert.equal(deriveYearMonthFromDateRange('', ''), null);
  assert.deepEqual(deriveYearMonthFromDateRange('2026-10-01', ''), {
    year: 2026,
    month: 10,
  });
  assert.deepEqual(deriveYearMonthFromDateRange('', '2026-09-30'), {
    year: 2026,
    month: 9,
  });
  assert.deepEqual(deriveYearMonthFromDateRange('2026-10-05', '2026-10-20'), {
    year: 2026,
    month: 10,
  });
  assert.deepEqual(deriveYearMonthFromDateRange('2026-09-15', '2026-11-20'), {
    year: 2026,
    month: 0,
  });
  assert.deepEqual(deriveYearMonthFromDateRange('2025-12-20', '2026-01-05'), {
    year: 0,
    month: 0,
  });
});
