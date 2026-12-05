import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THEME_CONFIG,
  normalizeThemeConfig,
} from './themeManager.ts';

test('normalizeThemeConfig returns full defaults when empty', () => {
  assert.deepEqual(normalizeThemeConfig(), DEFAULT_THEME_CONFIG);
  assert.deepEqual(normalizeThemeConfig(null), DEFAULT_THEME_CONFIG);
});

test('normalizeThemeConfig accepts valid density, date/time, font, number, and table values', () => {
  const normalized = normalizeThemeConfig({
    preset: 'olive',
    autoDark: true,
    density: 'small',
    dateFormat: 'YYYY-MM-DD',
    timeFormat: '12h',
    showWeekdayOnTopBar: false,
    fontFamily: 'roboto',
    headingWeight: 'medium',
    numberLocale: 'en-US',
    decimalPlaces: 1,
    currency: 'USD',
    defaultPageSize: 50,
    tableBorderStyle: 'full',
    stickyTableHeader: false,
  });

  assert.equal(normalized.preset, 'olive');
  assert.equal(normalized.themeMode, 'system');
  assert.equal(normalized.autoDark, true);
  assert.equal(normalized.density, 'small');
  assert.equal(normalized.dateFormat, 'YYYY-MM-DD');
  assert.equal(normalized.timeFormat, '12h');
  assert.equal(normalized.showWeekdayOnTopBar, false);
  assert.equal(normalized.fontFamily, 'roboto');
  assert.equal(normalized.headingWeight, 'medium');
  assert.equal(normalized.numberLocale, 'en-US');
  assert.equal(normalized.decimalPlaces, 1);
  assert.equal(normalized.currency, 'USD');
  assert.equal(normalized.defaultPageSize, 50);
  assert.equal(normalized.tableBorderStyle, 'full');
  assert.equal(normalized.stickyTableHeader, false);
});

test('normalizeThemeConfig accepts be_vietnam_pro and explicit themeMode', () => {
  const normalized = normalizeThemeConfig({
    themeMode: 'dark',
    fontFamily: 'be_vietnam_pro',
  });
  assert.equal(normalized.themeMode, 'dark');
  assert.equal(normalized.autoDark, false);
  assert.equal(normalized.fontFamily, 'be_vietnam_pro');
});

test('normalizeThemeConfig falls back safely on invalid values', () => {
  const normalized = normalizeThemeConfig({
    preset: 'unknown' as never,
    themeMode: 'invalid' as never,
    dateFormat: 'MM/DD/YYYY' as never,
    decimalPlaces: 9 as never,
    defaultPageSize: 999 as never,
  });
  assert.equal(normalized.preset, 'blue');
  assert.equal(normalized.themeMode, 'light');
  assert.equal(normalized.dateFormat, 'DD/MM/YYYY');
  assert.equal(normalized.decimalPlaces, 2);
  assert.equal(normalized.defaultPageSize, 20);
});
