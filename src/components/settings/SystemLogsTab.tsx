import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { UserAccount } from '../../types/hr';
import {
  clearSystemLogs,
  fetchSystemLogs,
  SYSTEM_LOGS_UPDATED_EVENT,
  SystemLogActionCategory,
  SystemLogEntry,
} from '../../services/systemLogsService';
import {
  DataTableCardShell,
  ICON_ACTION_BTN_CLASS,
} from '../common/DataTableCardShell';
import { useConfiguredPageSize } from '../../hooks/useConfiguredPageSize';
import { paginateItems } from '../../utils/paginationLogic';
import {
  loadSavedThemeConfig,
  THEME_CONFIG_CHANGE_EVENT,
} from '../../utils/themeManager';

export interface SystemLogsTabProps {
  accounts?: UserAccount[];
  onShowToast?: (message: string) => void;
}

const ACTION_CATEGORIES: ReadonlyArray<SystemLogActionCategory> = [
  'Đăng nhập',
  'Nhân sự',
  'Đơn nghỉ',
  'Tăng ca',
  'Công việc ST',
  'Cài đặt',
  'Sao lưu & Hệ thống',
];

function formatLogTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const cfg = loadSavedThemeConfig();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const datePart =
    cfg.dateFormat === 'YYYY-MM-DD' ? `${y}-${m}-${d}` : `${d}/${m}/${y}`;

  const rawHours = dt.getHours();
  const min = String(dt.getMinutes()).padStart(2, '0');
  const sec = String(dt.getSeconds()).padStart(2, '0');
  if (cfg.timeFormat === '12h') {
    const suffix = rawHours >= 12 ? 'PM' : 'AM';
    const h12 = String(rawHours % 12 || 12).padStart(2, '0');
    return `${datePart} ${h12}:${min}:${sec} ${suffix}`;
  }
  const h24 = String(rawHours).padStart(2, '0');
  return `${datePart} ${h24}:${min}:${sec}`;
}

function getLocalYmd(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SystemLogsTab: React.FC<SystemLogsTabProps> = ({
  accounts = [],
  onShowToast,
}) => {
  const [logs, setLogs] = useState<SystemLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [userFilter, setUserFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const [, setThemeTick] = useState<number>(0);

  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useConfiguredPageSize();

  const loadLogs = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const items = await fetchSystemLogs();
      setLogs(items);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
    const handleLogsUpdated = () => {
      void loadLogs(true);
    };
    const handleThemeChange = () => {
      setThemeTick((t) => t + 1);
    };
    window.addEventListener(SYSTEM_LOGS_UPDATED_EVENT, handleLogsUpdated);
    window.addEventListener(THEME_CONFIG_CHANGE_EVENT, handleThemeChange);
    return () => {
      window.removeEventListener(SYSTEM_LOGS_UPDATED_EVENT, handleLogsUpdated);
      window.removeEventListener(THEME_CONFIG_CHANGE_EVENT, handleThemeChange);
    };
  }, [loadLogs]);

  const userOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      if (acc.username) {
        map.set(acc.username, acc.fullName || acc.username);
      }
    }
    for (const item of logs) {
      if (item.actorUsername && !map.has(item.actorUsername)) {
        map.set(item.actorUsername, item.actorFullName || item.actorUsername);
      }
    }
    return Array.from(map.entries()).map(([username, fullName]) => ({
      username,
      label: fullName !== username ? `${fullName} (${username})` : username,
    }));
  }, [accounts, logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (userFilter !== 'ALL' && entry.actorUsername !== userFilter) {
        return false;
      }
      if (categoryFilter !== 'ALL' && entry.actionCategory !== categoryFilter) {
        return false;
      }
      if (fromDate || toDate) {
        const ymd = getLocalYmd(entry.createdAt);
        if (fromDate && (!ymd || ymd < fromDate)) return false;
        if (toDate && (!ymd || ymd > toDate)) return false;
      }
      if (!q) return true;
      return (
        entry.actorUsername.toLowerCase().includes(q) ||
        entry.actorFullName.toLowerCase().includes(q) ||
        entry.actionCategory.toLowerCase().includes(q) ||
        entry.actionTitle.toLowerCase().includes(q) ||
        entry.detail.toLowerCase().includes(q)
      );
    });
  }, [logs, searchQuery, userFilter, categoryFilter, fromDate, toDate]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, userFilter, categoryFilter, fromDate, toDate, pageSize]);

  const paginatedLogs = useMemo(
    () => paginateItems(filteredLogs, page, pageSize),
    [filteredLogs, page, pageSize]
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      userFilter !== 'ALL' ||
      categoryFilter !== 'ALL' ||
      fromDate ||
      toDate
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setUserFilter('ALL');
    setCategoryFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const handleClearLogs = async () => {
    setIsClearing(true);
    try {
      await clearSystemLogs();
      setLogs([]);
      setConfirmClear(false);
      onShowToast?.('Đã xóa toàn bộ nhật ký hoạt động trên hệ thống.');
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <section
      aria-label="Nhật ký hoạt động hệ thống"
      data-testid="system-logs-tab"
      className="flex flex-col flex-1 min-h-[480px]"
    >
      <DataTableCardShell
        dataTestId="system-logs-table-shell"
        toolbarTestId="system-logs-toolbar"
        leftControls={
          <>
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="system-logs-search-input"
                placeholder="Tìm người dùng, thao tác, chi tiết..."
                className="w-full h-8 pl-8 pr-7 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#14539E]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              aria-label="Lọc theo người dùng"
              data-testid="system-logs-user-filter"
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
            >
              <option value="ALL">Tất cả người dùng</option>
              {userOptions.map((u) => (
                <option key={u.username} value={u.username}>
                  {u.label}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Lọc theo hành động"
              data-testid="system-logs-category-filter"
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E] cursor-pointer"
            >
              <option value="ALL">Tất cả hành động</option>
              {ACTION_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Từ ngày"
                data-testid="system-logs-from-date"
                className="h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
              <span className="text-xs text-slate-400">—</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Đến ngày"
                data-testid="system-logs-to-date"
                className="h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#14539E]"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Xóa lọc
              </button>
            )}
          </>
        }
        rightActions={
          <>
            <button
              type="button"
              onClick={() => void loadLogs()}
              disabled={isLoading}
              title="Làm mới nhật ký"
              aria-label="Làm mới nhật ký"
              data-testid="system-logs-refresh-btn"
              className={ICON_ACTION_BTN_CLASS}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>

            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => void handleClearLogs()}
                  className="h-8 px-2.5 rounded-lg bg-[#EF4444] hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isClearing ? 'Đang xóa...' : 'Xác nhận xóa'}
                </button>
                <button
                  type="button"
                  disabled={isClearing}
                  onClick={() => setConfirmClear(false)}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={logs.length === 0}
                onClick={() => setConfirmClear(true)}
                data-testid="system-logs-clear-btn"
                title="Xóa nhật ký"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa nhật ký</span>
              </button>
            )}
          </>
        }
        footerProps={{
          totalItems: filteredLogs.length,
          currentPage: paginatedLogs.meta.currentPage,
          pageSize,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
          itemLabel: 'nhật ký',
          dataTestId: 'system-logs-footer',
        }}
      >
        {isLoading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
            <span>Đang tải nhật ký hệ thống...</span>
          </div>
        ) : paginatedLogs.slice.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-2">
            <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Activity className="w-5 h-5" />
            </div>
            <div className="text-xs font-semibold text-slate-700">
              {hasActiveFilters
                ? 'Không tìm thấy bản ghi nhật ký phù hợp với bộ lọc'
                : 'Chưa có nhật ký hoạt động nào được ghi nhận'}
            </div>
            <p className="text-xs text-slate-500">
              Hệ thống tự động ghi lại các thao tác đăng nhập, cập nhật nhân sự, đơn nghỉ, cấu hình và sao lưu dữ liệu.
            </p>
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">Thời gian</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Người thực hiện</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Vai trò</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Phân hệ</th>
                <th className="py-2.5 px-3">Hành động &amp; Chi tiết</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">
                  Trạng thái
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {paginatedLogs.slice.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                    {formatLogTimestamp(entry.createdAt)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">
                      {entry.actorFullName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      @{entry.actorUsername}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        entry.actorRole === 'admin'
                          ? 'bg-blue-50 text-[#14539E] border border-blue-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {entry.actorRole === 'admin' ? 'Admin' : 'User'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]">
                      {entry.actionCategory}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 min-w-[240px]">
                    <div className="font-semibold text-slate-900">
                      {entry.actionTitle}
                    </div>
                    {entry.detail && (
                      <div className="text-slate-600 mt-0.5">{entry.detail}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        entry.status === 'Lỗi'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : entry.status === 'Cảnh báo'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{entry.status}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataTableCardShell>
    </section>
  );
};
