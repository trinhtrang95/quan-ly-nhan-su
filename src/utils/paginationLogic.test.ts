import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePagination,
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  paginateItems,
} from './paginationLogic';

test('PAGE_SIZE_OPTIONS matches [20, 50, 100] with default 20', () => {
  assert.deepEqual([...PAGE_SIZE_OPTIONS], [20, 50, 100]);
  assert.equal(DEFAULT_PAGE_SIZE, 20);
});

test('computePagination handles empty list cleanly', () => {
  const meta = computePagination({ totalItems: 0, currentPage: 3, pageSize: 20 });
  assert.deepEqual(meta, {
    totalItems: 0,
    pageSize: 20,
    totalPages: 1,
    currentPage: 1,
    startIndex: 0,
    endIndex: 0,
    fromItem: 0,
    toItem: 0,
    canPrev: false,
    canNext: false,
  });
});

test('computePagination clamps out-of-range page and calculates slice indices', () => {
  const meta = computePagination({ totalItems: 45, currentPage: 99, pageSize: 20 });
  assert.equal(meta.totalPages, 3);
  assert.equal(meta.currentPage, 3);
  assert.equal(meta.fromItem, 41);
  assert.equal(meta.toItem, 45);
  assert.equal(meta.startIndex, 40);
  assert.equal(meta.endIndex, 45);
  assert.equal(meta.canPrev, true);
  assert.equal(meta.canNext, false);
});

test('paginateItems slices items accurately across pages', () => {
  const items = Array.from({ length: 53 }, (_, i) => i + 1);
  const page1 = paginateItems(items, 1, 20);
  assert.equal(page1.slice.length, 20);
  assert.equal(page1.slice[0], 1);
  assert.equal(page1.slice[19], 20);
  assert.equal(page1.meta.canPrev, false);
  assert.equal(page1.meta.canNext, true);

  const page2 = paginateItems(items, 2, 50);
  assert.deepEqual(page2.slice, [51, 52, 53]);
  assert.equal(page2.meta.fromItem, 51);
  assert.equal(page2.meta.toItem, 53);
  assert.equal(page2.meta.totalPages, 2);
});
