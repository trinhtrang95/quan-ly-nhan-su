export const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;

export interface PaginationMeta {
  totalItems: number;
  pageSize: number;
  totalPages: number;
  currentPage: number;
  startIndex: number;
  endIndex: number;
  fromItem: number;
  toItem: number;
  canPrev: boolean;
  canNext: boolean;
}

export function normalizePageSize(pageSize: number): number {
  if (!Number.isFinite(pageSize) || pageSize < 1) {
    return DEFAULT_PAGE_SIZE;
  }
  return Math.floor(pageSize);
}

export function computePagination(params: {
  totalItems: number;
  currentPage: number;
  pageSize: number;
}): PaginationMeta {
  const safeTotal = Math.max(0, Math.floor(params.totalItems || 0));
  const safeSize = normalizePageSize(params.pageSize);
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));

  const rawPage = Number.isFinite(params.currentPage)
    ? Math.floor(params.currentPage)
    : 1;
  const currentPage = Math.min(Math.max(1, rawPage), totalPages);

  if (safeTotal === 0) {
    return {
      totalItems: 0,
      pageSize: safeSize,
      totalPages: 1,
      currentPage: 1,
      startIndex: 0,
      endIndex: 0,
      fromItem: 0,
      toItem: 0,
      canPrev: false,
      canNext: false,
    };
  }

  const startIndex = (currentPage - 1) * safeSize;
  const endIndex = Math.min(safeTotal, startIndex + safeSize);

  return {
    totalItems: safeTotal,
    pageSize: safeSize,
    totalPages,
    currentPage,
    startIndex,
    endIndex,
    fromItem: startIndex + 1,
    toItem: endIndex,
    canPrev: currentPage > 1,
    canNext: currentPage < totalPages,
  };
}

export function paginateItems<T>(
  items: readonly T[],
  currentPage: number,
  pageSize: number
): { slice: T[]; meta: PaginationMeta } {
  const meta = computePagination({
    totalItems: items.length,
    currentPage,
    pageSize,
  });
  return {
    slice: items.slice(meta.startIndex, meta.endIndex),
    meta,
  };
}
