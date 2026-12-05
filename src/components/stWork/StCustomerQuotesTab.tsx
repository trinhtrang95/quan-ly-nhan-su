import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, RefreshCw, Search, X } from 'lucide-react';
import {
  formatNumberVN,
  formatStDateVN,
  StCustomer,
  StCustomerQuote,
  StProduct,
} from '../../utils/stWorkLogic';
import { paginateItems } from '../../utils/paginationLogic';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
} from '../common/DataTableCardShell';

export interface StCustomerQuotesTabProps {
  customerQuotes?: StCustomerQuote[];
  customers?: StCustomer[];
  products?: StProduct[];
  isLoading?: boolean;
  onRefresh?: () => Promise<void> | void;
}

export const StCustomerQuotesTab: React.FC<StCustomerQuotesTabProps> = ({
  customerQuotes = [],
  customers = [],
  products = [],
  isLoading = false,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'quoted' | 'pending'>(
    'ALL'
  );
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();

  const customerNames = useMemo(() => {
    const set = new Set<string>(customers.map((c) => c.short_name).filter(Boolean));
    customerQuotes.forEach((q) => {
      if (q.customer_short_name) set.add(q.customer_short_name);
    });
    return Array.from(set);
  }, [customers, customerQuotes]);

  const filteredQuotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return customerQuotes.filter((q) => {
      const isQuoted =
        Boolean(q.quoted_at) || q.status === 'Đã báo giá';
      if (statusFilter === 'quoted' && !isQuoted) return false;
      if (statusFilter === 'pending' && isQuoted) return false;
      if (
        customerFilter !== 'ALL' &&
        (q.customer_short_name || '') !== customerFilter
      ) {
        return false;
      }
      if (query) {
        const hit =
          (q.quote_code || '').toLowerCase().includes(query) ||
          (q.customer_short_name || '').toLowerCase().includes(query) ||
          (q.status || '').toLowerCase().includes(query) ||
          (q.notes || '').toLowerCase().includes(query);
        if (!hit) return false;
      }
      return true;
    });
  }, [customerQuotes, statusFilter, customerFilter, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, customerFilter, statusFilter]);

  const { slice: paginatedQuotes, meta: paginationMeta } = useMemo(
    () => paginateItems(filteredQuotes, page, pageSize),
    [filteredQuotes, page, pageSize]
  );

  const quotedCount = useMemo(
    () =>
      filteredQuotes.filter(
        (q) => Boolean(q.quoted_at) || q.status === 'Đã báo giá'
      ).length,
    [filteredQuotes]
  );
  const pendingCount = Math.max(0, filteredQuotes.length - quotedCount);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden font-sans">
      <DataTableCardShell
        dataTestId="st-customer-quotes-card"
        toolbarTestId="st-customer-quotes-toolbar"
        leftControls={
          <>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã hàng, tên hàng, khách hàng..."
                aria-label="Tìm kiếm báo giá khách hàng"
                className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              aria-label="Lọc báo giá theo Khách hàng"
              className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer shrink-0"
            >
              <option value="ALL">Tất cả Khách hàng</option>
              {customerNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <div className="h-8 inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'ALL'
                    ? 'bg-[#14539E] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả ({formatNumberVN(customerQuotes.length)})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('quoted')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'quoted'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đã báo giá
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('pending')}
                className={`h-full px-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'pending'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chờ báo giá
              </button>
            </div>
          </>
        }
        rightActions={
          onRefresh ? (
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void onRefresh()}
              title="Làm mới dữ liệu báo giá khách hàng (Supabase)"
              aria-label="Làm mới dữ liệu báo giá khách hàng"
              className={ICON_ACTION_BTN_CLASS}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>
          ) : undefined
        }
        footerProps={{
          dataTestId: 'st-customer-quotes-footer',
          totalItems: filteredQuotes.length,
          currentPage: paginationMeta.currentPage,
          pageSize,
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
          itemLabel: 'hồ sơ',
          summaryItems: (
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="font-mono text-slate-700">
                Tổng hồ sơ: <strong>{formatNumberVN(filteredQuotes.length)}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-emerald-700">
                Đã báo giá: <strong>{formatNumberVN(quotedCount)}</strong>
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-mono text-amber-700">
                Còn lại: <strong>{formatNumberVN(pendingCount)}</strong>
              </span>
            </div>
          ),
        }}
      >
          {isLoading && customerQuotes.length === 0 ? (
            <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
              <span>Đang tải dữ liệu báo giá khách hàng...</span>
            </div>
          ) : paginatedQuotes.length === 0 ? (
            <div className="h-full min-h-[260px] flex items-center justify-center p-8">
              <div className="max-w-md text-center space-y-2.5">
                <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-[#14539E] flex items-center justify-center mx-auto">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-bold text-slate-900">
                  Báo giá khách hàng
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {customerQuotes.length === 0
                    ? 'Chưa có hồ sơ báo giá khách hàng trên bảng st_customer_quotes. Dữ liệu sẽ tự động hiển thị tại đây khi được phát hành.'
                    : 'Không có hồ sơ báo giá nào khớp với bộ lọc hiện tại.'}
                </p>
              </div>
            </div>
          ) : (
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-slate-100 text-[10.5px] font-bold text-slate-600 uppercase tracking-tight shadow-[0_1px_0_0_rgba(203,213,225,1)]">
                <tr>
                  <th className="px-2 py-2.5 w-12 text-center border-r border-b border-slate-200 whitespace-nowrap">
                    STT
                  </th>
                  <th className="px-2.5 py-2.5 w-36 border-r border-b border-slate-200 whitespace-nowrap">
                    MÃ BÁO GIÁ
                  </th>
                  <th className="px-2.5 py-2.5 w-36 border-r border-b border-slate-200 whitespace-nowrap">
                    KHÁCH HÀNG
                  </th>
                  <th className="px-2.5 py-2.5 w-32 text-center border-r border-b border-slate-200 whitespace-nowrap">
                    NGÀY BÁO GIÁ
                  </th>
                  <th className="px-2.5 py-2.5 w-32 text-center border-r border-b border-slate-200 whitespace-nowrap">
                    TRẠNG THÁI
                  </th>
                  <th className="px-2.5 py-2.5 min-w-[200px] border-r border-b border-slate-200 whitespace-nowrap">
                    GHI CHÚ
                  </th>
                  <th className="px-2.5 py-2.5 w-32 text-center border-b border-slate-200 whitespace-nowrap">
                    CẬP NHẬT
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {paginatedQuotes.map((q, idx) => {
                  const isQuoted =
                    Boolean(q.quoted_at) || q.status === 'Đã báo giá';
                  return (
                    <tr
                      key={q.id}
                      className="hover:bg-[#F3F8FF] transition-colors"
                    >
                      <td className="px-2 py-2.5 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                        {formatNumberVN(paginationMeta.startIndex + idx + 1)}
                      </td>
                      <td className="px-2.5 py-2.5 font-mono font-bold text-[#14539E] border-r border-slate-100 whitespace-nowrap">
                        {q.quote_code || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-700 font-medium border-r border-slate-100 whitespace-nowrap">
                        {q.customer_short_name || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-700 tabular-nums border-r border-slate-100 whitespace-nowrap">
                        {formatStDateVN(q.quoted_at)}
                      </td>
                      <td className="px-2.5 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            isQuoted
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}
                        >
                          {q.status || (isQuoted ? 'Đã báo giá' : 'Chờ báo giá')}
                        </span>
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-600 border-r border-slate-100">
                        {q.notes || '—'}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        {formatStDateVN(q.updated_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </DataTableCardShell>
    </div>
  );
};
