import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';
import {
  formatNumberVN,
  StCustomer,
  StLine,
  StSetupSubTab,
} from '../../utils/stWorkLogic';
import {
  createStCustomer,
  createStLine,
  deleteStCustomer,
  deleteStLine,
  fetchStCustomers,
  fetchStLines,
  fetchStPriceAdjustmentCategories,
  saveStPriceAdjustmentCategories,
  updateStCustomer,
  updateStLine,
} from '../../services/stWorkService';
import {
  emitSyncDomain,
  subscribeToSyncDomain,
} from '../../hooks/useGlobalRealtimeSync';
import {
  DataTableCardShell,
  PRIMARY_ADD_BTN_CLASS,
} from '../common/DataTableCardShell';
import { ViewModeSwitcherBar } from '../common/ViewModeSwitcherBar';

export interface StGeneralSetupTabProps {
  forcedMode?: StSetupSubTab;
  lines?: StLine[];
  customers?: StCustomer[];
  priceAdjustmentCategories?: string[];
  isLoading?: boolean;
  onRefresh?: () => Promise<void>;
  onCategoriesChanged?: (nextCategories: string[]) => void;
  onShowToast?: (message: string) => void;
}

export const StGeneralSetupTab: React.FC<StGeneralSetupTabProps> = ({
  forcedMode,
  lines: externalLines,
  customers: externalCustomers,
  priceAdjustmentCategories: externalCategories,
  isLoading: externalLoading,
  onRefresh: externalRefresh,
  onCategoriesChanged,
  onShowToast,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<StSetupSubTab>(
    forcedMode || 'lines'
  );
  const setupSubTab = forcedMode || internalSubTab;

  const isControlled =
    externalLines !== undefined && externalCustomers !== undefined;

  const [internalLines, setInternalLines] = useState<StLine[]>([]);
  const [internalCustomers, setInternalCustomers] = useState<StCustomer[]>([]);
  const [internalCategories, setInternalCategories] = useState<string[]>([]);
  const [internalLoading, setInternalLoading] = useState<boolean>(!isControlled);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const lines = isControlled ? externalLines! : internalLines;
  const customers = isControlled ? externalCustomers! : internalCustomers;
  const categories =
    externalCategories !== undefined ? externalCategories : internalCategories;
  const isLoading = isControlled ? Boolean(externalLoading) : internalLoading;

  const notify = useCallback(
    (message: string, type: 'success' | 'error' = 'success') => {
      if (onShowToast) {
        onShowToast(message);
      } else {
        setFeedback({ type, message });
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const loadCategoriesOnly = useCallback(async () => {
    if (externalCategories !== undefined) return;
    try {
      const list = await fetchStPriceAdjustmentCategories();
      setInternalCategories(list);
    } catch {
      // ignore fallback errors
    }
  }, [externalCategories]);

  const loadStandaloneData = useCallback(async () => {
    if (isControlled) {
      await loadCategoriesOnly();
      return;
    }
    try {
      const [fetchedLines, fetchedCustomers, fetchedCategories] =
        await Promise.all([
          fetchStLines(),
          fetchStCustomers(),
          fetchStPriceAdjustmentCategories(),
        ]);
      setInternalLines(fetchedLines);
      setInternalCustomers(fetchedCustomers);
      setInternalCategories(fetchedCategories);
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setInternalLoading(false);
    }
  }, [isControlled, loadCategoriesOnly, notify]);

  useEffect(() => {
    void loadStandaloneData();
    if (isControlled) return;

    return subscribeToSyncDomain('st_work', (event) => {
      if (event.source === 'manual') return;
      void loadStandaloneData();
    });
  }, [isControlled, loadStandaloneData]);

  const refreshData = async (
    changedTable?: 'st_lines' | 'st_customers' | 'app_settings'
  ) => {
    if (externalRefresh) {
      await externalRefresh();
    } else {
      await loadStandaloneData();
      if (changedTable) {
        const now = Date.now();
        emitSyncDomain({
          domain: 'st_work',
          source: 'manual',
          events: [
            {
              table: changedTable,
              eventType: '*',
              newRow: null,
              oldRow: null,
              receivedAt: now,
            },
          ],
          flushedAt: now,
        });
      }
    }
  };

  // ==========================================
  // Line state (`st_lines`)
  // ==========================================
  const [newLineName, setNewLineName] = useState<string>('');
  const [newLineDesc, setNewLineDesc] = useState<string>('');
  const [isAddingLine, setIsAddingLine] = useState<boolean>(false);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editLineName, setEditLineName] = useState<string>('');
  const [editLineDesc, setEditLineDesc] = useState<string>('');
  const [savingLineId, setSavingLineId] = useState<string | null>(null);
  const [confirmDeleteLineId, setConfirmDeleteLineId] = useState<string | null>(
    null
  );

  // ==========================================
  // Khách hàng state (`st_customers`)
  // ==========================================
  const [newCustShort, setNewCustShort] = useState<string>('');
  const [newCustFull, setNewCustFull] = useState<string>('');
  const [newCustNotes, setNewCustNotes] = useState<string>('');
  const [isAddingCust, setIsAddingCust] = useState<boolean>(false);
  const [editingCustId, setEditingCustId] = useState<string | null>(null);
  const [editCustShort, setEditCustShort] = useState<string>('');
  const [editCustFull, setEditCustFull] = useState<string>('');
  const [editCustNotes, setEditCustNotes] = useState<string>('');
  const [savingCustId, setSavingCustId] = useState<string | null>(null);
  const [confirmDeleteCustId, setConfirmDeleteCustId] = useState<string | null>(
    null
  );

  // ==========================================
  // Hạng mục điều chỉnh đơn giá (`app_settings: st_price_adjustment_categories`)
  // ==========================================
  const [newCategoryName, setNewCategoryName] = useState<string>('');
  const [isAddingCategory, setIsAddingCategory] = useState<boolean>(false);
  const [editingCategoryIdx, setEditingCategoryIdx] = useState<number | null>(
    null
  );
  const [editCategoryName, setEditCategoryName] = useState<string>('');
  const [savingCategoryIdx, setSavingCategoryIdx] = useState<number | null>(
    null
  );
  const [confirmDeleteCategoryIdx, setConfirmDeleteCategoryIdx] = useState<
    number | null
  >(null);

  // Line handlers
  const handleAddLine = async () => {
    if (!newLineName.trim()) {
      notify('Vui lòng nhập tên Line.', 'error');
      return;
    }
    setIsAddingLine(true);
    try {
      const nextSort =
        lines.reduce((max, l) => Math.max(max, l.sort_order || 0), 0) + 1;
      await createStLine({
        name: newLineName.trim(),
        description: newLineDesc.trim() || null,
        sort_order: nextSort,
      });
      await refreshData('st_lines');
      setNewLineName('');
      setNewLineDesc('');
      notify('Đã thêm Line sản xuất mới.');
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setIsAddingLine(false);
    }
  };

  const handleSaveLine = async (id: string) => {
    setSavingLineId(id);
    try {
      await updateStLine(id, {
        name: editLineName,
        description: editLineDesc || null,
      });
      await refreshData('st_lines');
      setEditingLineId(null);
      notify('Đã cập nhật thông tin Line.');
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingLineId(null);
    }
  };

  const handleDeleteLine = async (id: string) => {
    setSavingLineId(id);
    try {
      await deleteStLine(id);
      await refreshData('st_lines');
      setConfirmDeleteLineId(null);
      notify('Đã xóa Line.');
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingLineId(null);
    }
  };

  // Customer handlers
  const handleAddCustomer = async () => {
    if (!newCustShort.trim()) {
      notify('Vui lòng nhập Tên viết tắt của khách hàng.', 'error');
      return;
    }
    setIsAddingCust(true);
    try {
      await createStCustomer({
        short_name: newCustShort.trim(),
        full_name: newCustFull.trim() || newCustShort.trim(),
        notes: newCustNotes.trim() || null,
      });
      await refreshData('st_customers');
      setNewCustShort('');
      setNewCustFull('');
      setNewCustNotes('');
      notify('Đã thêm khách hàng mới.');
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setIsAddingCust(false);
    }
  };

  const handleSaveCustomer = async (id: string) => {
    setSavingCustId(id);
    try {
      await updateStCustomer(id, {
        short_name: editCustShort,
        full_name: editCustFull,
        notes: editCustNotes || null,
      });
      await refreshData('st_customers');
      setEditingCustId(null);
      notify('Đã cập nhật thông tin khách hàng.');
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingCustId(null);
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    setSavingCustId(id);
    try {
      await deleteStCustomer(id);
      await refreshData('st_customers');
      setConfirmDeleteCustId(null);
      notify('Đã xóa khách hàng.');
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingCustId(null);
    }
  };

  // Category handlers
  const persistCategoryList = async (nextList: string[]) => {
    const saved = await saveStPriceAdjustmentCategories(nextList);
    setInternalCategories(saved);
    onCategoriesChanged?.(saved);
    const now = Date.now();
    emitSyncDomain({
      domain: 'st_work',
      source: 'manual',
      events: [
        {
          table: 'app_settings',
          eventType: '*',
          newRow: null,
          oldRow: null,
          receivedAt: now,
        },
      ],
      flushedAt: now,
    });
    return saved;
  };

  const handleAddCategory = async () => {
    const clean = newCategoryName.trim();
    if (!clean) {
      notify('Vui lòng nhập tên Hạng mục thay đổi đơn giá.', 'error');
      return;
    }
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      notify(`Hạng mục "${clean}" đã tồn tại.`, 'error');
      return;
    }
    setIsAddingCategory(true);
    try {
      await persistCategoryList([...categories, clean]);
      setNewCategoryName('');
      notify(`Đã thêm hạng mục "${clean}".`);
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setIsAddingCategory(false);
    }
  };

  const handleSaveCategory = async (idx: number) => {
    const clean = editCategoryName.trim();
    if (!clean) {
      notify('Tên hạng mục không được để trống.', 'error');
      return;
    }
    if (
      categories.some(
        (c, i) => i !== idx && c.toLowerCase() === clean.toLowerCase()
      )
    ) {
      notify(`Hạng mục "${clean}" đã tồn tại.`, 'error');
      return;
    }
    setSavingCategoryIdx(idx);
    try {
      const next = categories.map((c, i) => (i === idx ? clean : c));
      await persistCategoryList(next);
      setEditingCategoryIdx(null);
      notify(`Đã cập nhật hạng mục "${clean}".`);
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingCategoryIdx(null);
    }
  };

  const handleDeleteCategory = async (idx: number) => {
    if (categories.length <= 1) {
      notify('Phải giữ lại ít nhất 1 hạng mục thay đổi đơn giá.', 'error');
      setConfirmDeleteCategoryIdx(null);
      return;
    }
    const targetName = categories[idx];
    setSavingCategoryIdx(idx);
    try {
      const next = categories.filter((_, i) => i !== idx);
      await persistCategoryList(next);
      setConfirmDeleteCategoryIdx(null);
      notify(`Đã xóa hạng mục "${targetName}".`);
    } catch (err) {
      notify(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingCategoryIdx(null);
    }
  };

  const activeCount =
    setupSubTab === 'lines'
      ? lines.length
      : setupSubTab === 'customers'
      ? customers.length
      : categories.length;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {!forcedMode && (
        <ViewModeSwitcherBar
          items={[
            {
              id: 'lines',
              label: 'Line sản xuất',
              icon: <Layers className="w-3.5 h-3.5" />,
              count: lines.length,
            },
            {
              id: 'customers',
              label: 'Khách hàng',
              icon: <Building2 className="w-3.5 h-3.5" />,
              count: customers.length,
            },
            {
              id: 'change_categories',
              label: 'Hạng mục ĐC đơn giá',
              icon: <Tags className="w-3.5 h-3.5" />,
              count: categories.length,
            },
          ]}
          activeId={setupSubTab}
          onChange={setInternalSubTab}
          ariaLabel="Thiết lập danh mục ST"
        />
      )}

      <DataTableCardShell
        dataTestId={`st-setup-card-${setupSubTab}`}
        leftControls={
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 text-[#14539E] flex items-center justify-center shrink-0">
              {setupSubTab === 'lines' ? (
                <Layers className="w-3.5 h-3.5" />
              ) : setupSubTab === 'customers' ? (
                <Building2 className="w-3.5 h-3.5" />
              ) : (
                <Tags className="w-3.5 h-3.5" />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900 truncate">
                {setupSubTab === 'lines'
                  ? `Quản lý Line sản xuất ST (${formatNumberVN(lines.length)})`
                  : setupSubTab === 'customers'
                  ? `Quản lý Khách hàng ST (${formatNumberVN(customers.length)})`
                  : `Hạng mục thay đổi đơn giá ST (${formatNumberVN(
                      categories.length
                    )})`}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {setupSubTab === 'lines'
                  ? 'Đồng bộ trực tiếp với bảng st_lines và dropdown chọn Line tại Danh mục Mã hàng'
                  : setupSubTab === 'customers'
                  ? 'Đồng bộ trực tiếp với bảng st_customers và dropdown chọn Khách hàng tại Danh mục Mã hàng'
                  : 'Đồng bộ trực tiếp với bộ lọc, nhập Excel, thêm/sửa và Báo cáo Điều chỉnh đơn giá (A2+)'}
              </p>
            </div>
          </div>
        }
        rightActions={
          feedback ? (
            <div
              className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                feedback.type === 'error'
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {feedback.message}
            </div>
          ) : undefined
        }
        subHeader={
          setupSubTab === 'lines' ? (
            <div className="px-3 py-2 bg-white">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  type="text"
                  value={newLineName}
                  onChange={(e) => setNewLineName(e.target.value)}
                  placeholder="Tên Line mới (VD: S Line, U1 Line)..."
                  aria-label="Tên Line mới"
                  className="flex-1 min-w-[180px] h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
                <input
                  type="text"
                  value={newLineDesc}
                  onChange={(e) => setNewLineDesc(e.target.value)}
                  placeholder="Mô tả / Ghi chú (nếu có)..."
                  aria-label="Mô tả Line mới"
                  className="flex-1 min-w-[180px] h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
                <button
                  type="button"
                  disabled={isAddingLine}
                  onClick={() => void handleAddLine()}
                  title="Thêm Line mới"
                  className={PRIMARY_ADD_BTN_CLASS}
                >
                  {isAddingLine ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Thêm</span>
                </button>
              </div>
            </div>
          ) : setupSubTab === 'customers' ? (
            <div className="px-3 py-2 bg-white">
              <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  type="text"
                  value={newCustShort}
                  onChange={(e) => setNewCustShort(e.target.value)}
                  placeholder="Tên viết tắt * (VD: SAMSUNG, LG)"
                  aria-label="Tên viết tắt khách hàng"
                  className="w-full lg:w-52 h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
                <input
                  type="text"
                  value={newCustFull}
                  onChange={(e) => setNewCustFull(e.target.value)}
                  placeholder="Tên chi tiết đầy đủ..."
                  aria-label="Tên chi tiết khách hàng"
                  className="flex-1 min-w-[200px] h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
                <input
                  type="text"
                  value={newCustNotes}
                  onChange={(e) => setNewCustNotes(e.target.value)}
                  placeholder="Ghi chú..."
                  aria-label="Ghi chú khách hàng"
                  className="flex-1 min-w-[160px] h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
                <button
                  type="button"
                  disabled={isAddingCust}
                  onClick={() => void handleAddCustomer()}
                  title="Thêm khách hàng mới"
                  className={PRIMARY_ADD_BTN_CLASS}
                >
                  {isAddingCust ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Thêm</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="px-3 py-2 bg-white">
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  type="text"
                  data-testid="st-setup-new-category-input"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddCategory();
                    }
                  }}
                  placeholder="Tên hạng mục thay đổi mới (VD: Thay đổi Jig/Khuôn, Tối ưu thao tác)..."
                  aria-label="Tên hạng mục thay đổi đơn giá mới"
                  className="flex-1 min-w-[240px] h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E]"
                />
                <button
                  type="button"
                  data-testid="st-setup-add-category-btn"
                  disabled={isAddingCategory}
                  onClick={() => void handleAddCategory()}
                  title="Thêm hạng mục thay đổi mới"
                  className={PRIMARY_ADD_BTN_CLASS}
                >
                  {isAddingCategory ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Thêm hạng mục</span>
                </button>
              </div>
            </div>
          )
        }
        footer={
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 text-[11px] font-mono text-slate-600">
            Tổng{' '}
            {setupSubTab === 'lines'
              ? 'Line sản xuất'
              : setupSubTab === 'customers'
              ? 'Khách hàng'
              : 'Hạng mục thay đổi đơn giá'}
            :{' '}
            <strong className="text-[#14539E]">
              {formatNumberVN(activeCount)}
            </strong>
          </div>
        }
      >
        {/* SECTION 1: LINE SẢN XUẤT (`st_lines`) */}
        {setupSubTab === 'lines' && (
          <>
            {isLoading && lines.length === 0 ? (
              <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
                <span>Đang tải danh sách Line...</span>
              </div>
            ) : lines.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Chưa có Line sản xuất nào. Hãy thêm Line mới ở thanh phía trên.
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                  <tr>
                    <th className="px-2 py-2 w-12 text-center border-r border-slate-200/70">
                      STT
                    </th>
                    <th className="px-3 py-2 w-56 border-r border-slate-200/70">
                      Tên Line
                    </th>
                    <th className="px-3 py-2 border-r border-slate-200/70">
                      Mô tả
                    </th>
                    <th className="px-3 py-2 w-28 text-center">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {lines.map((line, idx) => {
                    const isEditing = editingLineId === line.id;
                    const isBusy = savingLineId === line.id;
                    return (
                      <tr key={line.id} className="hover:bg-blue-50/30">
                        <td className="px-2 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                          {formatNumberVN(idx + 1)}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-semibold text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editLineName}
                              onChange={(e) => setEditLineName(e.target.value)}
                              aria-label="Sửa tên Line"
                              className="w-full h-7 px-2 text-xs border border-[#14539E] rounded bg-white"
                            />
                          ) : (
                            line.name
                          )}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-slate-600">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editLineDesc}
                              onChange={(e) => setEditLineDesc(e.target.value)}
                              aria-label="Sửa mô tả Line"
                              className="w-full h-7 px-2 text-xs border border-[#14539E] rounded bg-white"
                            />
                          ) : (
                            line.description || '—'
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveLine(line.id)}
                                  aria-label={`Lưu Line ${line.name}`}
                                  className="w-7 h-7 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingLineId(null)}
                                  aria-label="Hủy sửa Line"
                                  className="w-7 h-7 rounded-md border border-slate-300 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : confirmDeleteLineId === line.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteLine(line.id)}
                                  className="h-7 px-2 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLineId(null)}
                                  className="h-7 px-2 rounded-md border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLineId(line.id);
                                    setEditLineName(line.name);
                                    setEditLineDesc(line.description || '');
                                    setConfirmDeleteLineId(null);
                                  }}
                                  aria-label={`Sửa Line ${line.name}`}
                                  className="w-7 h-7 rounded-md border border-slate-200 text-slate-600 hover:border-[#14539E] hover:text-[#14539E] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLineId(line.id)}
                                  aria-label={`Xóa Line ${line.name}`}
                                  className="w-7 h-7 rounded-md border border-red-200 text-red-500 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}

        {/* SECTION 2: KHÁCH HÀNG (`st_customers`) */}
        {setupSubTab === 'customers' && (
          <>
            {isLoading && customers.length === 0 ? (
              <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
                <span>Đang tải danh sách khách hàng...</span>
              </div>
            ) : customers.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Chưa có khách hàng nào. Hãy thêm khách hàng mới (VD: SAMSUNG, LG) ở thanh phía trên.
              </div>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                  <tr>
                    <th className="px-2 py-2 w-12 text-center border-r border-slate-200/70">
                      STT
                    </th>
                    <th className="px-3 py-2 w-44 border-r border-slate-200/70">
                      Tên viết tắt
                    </th>
                    <th className="px-3 py-2 w-[38%] border-r border-slate-200/70">
                      Tên chi tiết đầy đủ
                    </th>
                    <th className="px-3 py-2 border-r border-slate-200/70">
                      Ghi chú
                    </th>
                    <th className="px-3 py-2 w-28 text-center">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {customers.map((cust, idx) => {
                    const isEditing = editingCustId === cust.id;
                    const isBusy = savingCustId === cust.id;
                    return (
                      <tr key={cust.id} className="hover:bg-blue-50/30">
                        <td className="px-2 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                          {formatNumberVN(idx + 1)}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-bold text-[#14539E]">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editCustShort}
                              onChange={(e) => setEditCustShort(e.target.value)}
                              aria-label="Sửa tên viết tắt khách hàng"
                              className="w-full h-7 px-2 text-xs border border-[#14539E] rounded bg-white"
                            />
                          ) : (
                            cust.short_name
                          )}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editCustFull}
                              onChange={(e) => setEditCustFull(e.target.value)}
                              aria-label="Sửa tên đầy đủ khách hàng"
                              className="w-full h-7 px-2 text-xs border border-[#14539E] rounded bg-white"
                            />
                          ) : (
                            cust.full_name || '—'
                          )}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 text-slate-600">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editCustNotes}
                              onChange={(e) => setEditCustNotes(e.target.value)}
                              aria-label="Sửa ghi chú khách hàng"
                              className="w-full h-7 px-2 text-xs border border-[#14539E] rounded bg-white"
                            />
                          ) : (
                            cust.notes || '—'
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveCustomer(cust.id)}
                                  aria-label={`Lưu khách hàng ${cust.short_name}`}
                                  className="w-7 h-7 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCustId(null)}
                                  aria-label="Hủy sửa khách hàng"
                                  className="w-7 h-7 rounded-md border border-slate-300 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : confirmDeleteCustId === cust.id ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleDeleteCustomer(cust.id)
                                  }
                                  className="h-7 px-2 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCustId(null)}
                                  className="h-7 px-2 rounded-md border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCustId(cust.id);
                                    setEditCustShort(cust.short_name);
                                    setEditCustFull(cust.full_name);
                                    setEditCustNotes(cust.notes || '');
                                    setConfirmDeleteCustId(null);
                                  }}
                                  aria-label={`Sửa khách hàng ${cust.short_name}`}
                                  className="w-7 h-7 rounded-md border border-slate-200 text-slate-600 hover:border-[#14539E] hover:text-[#14539E] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCustId(cust.id)}
                                  aria-label={`Xóa khách hàng ${cust.short_name}`}
                                  className="w-7 h-7 rounded-md border border-red-200 text-red-500 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}

        {/* SECTION 3: HẠNG MỤC THAY ĐỔI ĐƠN GIÁ */}
        {setupSubTab === 'change_categories' && (
          <>
            {categories.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Chưa có hạng mục nào. Hãy thêm hạng mục mới ở thanh phía trên.
              </div>
            ) : (
              <table
                data-testid="st-setup-categories-table"
                className="w-full border-collapse text-left"
              >
                <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                  <tr>
                    <th className="px-2 py-2 w-12 text-center border-r border-slate-200/70">
                      STT
                    </th>
                    <th className="px-3 py-2 border-r border-slate-200/70">
                      Tên hạng mục thay đổi đơn giá
                    </th>
                    <th className="px-3 py-2 w-28 text-center">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {categories.map((cat, idx) => {
                    const isEditing = editingCategoryIdx === idx;
                    const isBusy = savingCategoryIdx === idx;
                    return (
                      <tr
                        key={`${idx}-${cat}`}
                        data-testid={`st-setup-category-row-${idx}`}
                        className="hover:bg-blue-50/30"
                      >
                        <td className="px-2 py-2 text-center font-mono text-[11px] text-slate-500 tabular-nums border-r border-slate-100">
                          {formatNumberVN(idx + 1)}
                        </td>
                        <td className="px-3 py-1.5 border-r border-slate-100 font-semibold text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              data-testid="st-setup-edit-category-input"
                              value={editCategoryName}
                              onChange={(e) =>
                                setEditCategoryName(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveCategory(idx);
                                }
                              }}
                              aria-label="Sửa tên hạng mục"
                              className="w-full h-7 px-2 text-xs border border-[#14539E] rounded bg-white"
                            />
                          ) : (
                            cat
                          )}
                        </td>
                        <td className="px-3 py-1.5 text-center">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  data-testid="st-setup-save-category-btn"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveCategory(idx)}
                                  aria-label={`Lưu hạng mục ${cat}`}
                                  className="w-7 h-7 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCategoryIdx(null)}
                                  aria-label="Hủy sửa hạng mục"
                                  className="w-7 h-7 rounded-md border border-slate-300 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : confirmDeleteCategoryIdx === idx ? (
                              <>
                                <button
                                  type="button"
                                  data-testid="st-setup-confirm-delete-category-btn"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteCategory(idx)}
                                  className="h-7 px-2 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteCategoryIdx(null)
                                  }
                                  className="h-7 px-2 rounded-md border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  data-testid={`st-setup-edit-category-btn-${idx}`}
                                  onClick={() => {
                                    setEditingCategoryIdx(idx);
                                    setEditCategoryName(cat);
                                    setConfirmDeleteCategoryIdx(null);
                                  }}
                                  aria-label={`Sửa hạng mục ${cat}`}
                                  className="w-7 h-7 rounded-md border border-slate-200 text-slate-600 hover:border-[#14539E] hover:text-[#14539E] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`st-setup-delete-category-btn-${idx}`}
                                  onClick={() =>
                                    setConfirmDeleteCategoryIdx(idx)
                                  }
                                  aria-label={`Xóa hạng mục ${cat}`}
                                  className="w-7 h-7 rounded-md border border-red-200 text-red-500 hover:bg-red-50 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        )}
      </DataTableCardShell>
    </div>
  );
};

