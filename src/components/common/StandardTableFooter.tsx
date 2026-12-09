import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import { formatNumberVN } from '../../utils/errorAndSecurityService';
import {
  computePagination,
  PAGE_SIZE_OPTIONS,
} from '../../utils/paginationLogic';

export interface StandardTableFooterProps {
  summaryItems?: React.ReactNode;
  extraLeftControls?: React.ReactNode;
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  itemLabel?: string;
  dataTestId?: string;
}

export const StandardTableFooter: React.FC<StandardTableFooterProps> = ({
  summaryItems,
  extraLeftControls,
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel,
  dataTestId,
}) => {
  const meta = computePagination({ totalItems, currentPage, pageSize });

  return (
    <div data-testid={dataTestId} className="shrink-0 relative z-30">
      {summaryItems && (
        <div className="bg-slate-50/90 border-t border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 flex flex-wrap items-center justify-between gap-2">
          {summaryItems}
        </div>
      )}

      <div className="h-9 px-3 bg-white border-t border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600">
        {/* Left: Range + Page Size Selector + Optional Extra Controls */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono tabular-nums whitespace-nowrap">
            {meta.fromItem}–{meta.toItem} / Tổng:{' '}
            <strong className="text-slate-900">
              {formatNumberVN(meta.totalItems)}
            </strong>
            {itemLabel ? ` ${itemLabel}` : ''}
          </span>

          <select
            value={meta.pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Số dòng mỗi trang"
            className="h-7 px-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#14539E] cursor-pointer"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size} / trang
              </option>
            ))}
          </select>

          {extraLeftControls}
        </div>

        {/* Right: First / Prev / Page / Next / Last */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!meta.canPrev}
            onClick={() => onPageChange(1)}
            aria-label="Trang đầu"
            title="Trang đầu"
            className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronsLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!meta.canPrev}
            onClick={() => onPageChange(meta.currentPage - 1)}
            aria-label="Trang trước"
            title="Trang trước"
            className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <span className="inline-flex items-center gap-1 px-1.5 font-mono tabular-nums text-xs">
            <span
              data-testid="pagination-current-page"
              className="bg-[#14539E] text-white rounded-md px-2 py-0.5 font-bold leading-tight"
            >
              {meta.currentPage}
            </span>
            <span className="text-slate-400">/</span>
            <span className="font-semibold text-slate-700">
              {meta.totalPages}
            </span>
          </span>

          <button
            type="button"
            disabled={!meta.canNext}
            onClick={() => onPageChange(meta.currentPage + 1)}
            aria-label="Trang sau"
            title="Trang sau"
            className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!meta.canNext}
            onClick={() => onPageChange(meta.totalPages)}
            aria-label="Trang cuối"
            title="Trang cuối"
            className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronsRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
