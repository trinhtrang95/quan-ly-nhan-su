import React, { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  formatKanbanColumn4Summary,
  formatNumberVN,
  formatShortDayMonthVN,
  formatStDateVN,
  groupNewProductsByKanbanColumn,
  StNewProductKanbanCardEntry,
  StNewProductKanbanColumnKey,
  StProductWithStatus,
  StVerification,
} from '../../utils/stWorkLogic';

export interface StNewProductsKanbanBoardProps {
  items: StProductWithStatus[];
  verifications: StVerification[];
  savingProductId: string | null;
  onOpenDetailModal: (item: StProductWithStatus) => void;
  onOpenVerificationModal: (item: StProductWithStatus) => void;
  onMoveToColumn: (
    item: StProductWithStatus,
    targetColumn: StNewProductKanbanColumnKey
  ) => Promise<void> | void;
}

interface KanbanColumnConfig {
  key: StNewProductKanbanColumnKey;
  title: string;
  topBorderClass: string;
  badgeClass: string;
}

const KANBAN_COLUMNS: readonly KanbanColumnConfig[] = [
  {
    key: 'new_product',
    title: 'Mã hàng mới',
    topBorderClass: 'border-t-slate-400',
    badgeClass: 'bg-slate-200/80 text-slate-700',
  },
  {
    key: 'process_created',
    title: 'Đã tạo quy trình',
    topBorderClass: 'border-t-[#14539E]',
    badgeClass: 'bg-blue-100 text-[#14539E]',
  },
  {
    key: 'st_completed',
    title: 'Đã có ST',
    topBorderClass: 'border-t-amber-500',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  {
    key: 'st_verifying',
    title: 'ST kiểm chứng',
    topBorderClass: 'border-t-emerald-600',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
] as const;

function formatTopMetaLineCustomer(
  lineName?: string | null,
  customerShortName?: string | null
): string {
  const line = (lineName || '').trim();
  const cust = (customerShortName || '').trim();
  if (line && cust) return `Line ${line} · ${cust}`;
  if (line) return `Line ${line}`;
  if (cust) return cust;
  return 'Chưa gán Line / KH';
}

const DEFAULT_KANBAN_COLUMN_LIMIT = 40;

export const StNewProductsKanbanBoard: React.FC<StNewProductsKanbanBoardProps> = ({
  items,
  verifications,
  savingProductId,
  onOpenDetailModal,
  onOpenVerificationModal,
  onMoveToColumn,
}) => {
  const [draggedState, setDraggedState] = useState<{
    productId: string;
    sourceColumn: StNewProductKanbanColumnKey;
  } | null>(null);
  const [dragOverColumn, setDragOverColumn] =
    useState<StNewProductKanbanColumnKey | null>(null);
  const [columnLimits, setColumnLimits] = useState<
    Record<StNewProductKanbanColumnKey, number>
  >({
    new_product: DEFAULT_KANBAN_COLUMN_LIMIT,
    process_created: DEFAULT_KANBAN_COLUMN_LIMIT,
    st_completed: DEFAULT_KANBAN_COLUMN_LIMIT,
    st_verifying: DEFAULT_KANBAN_COLUMN_LIMIT,
  });

  const grouped = useMemo(
    () => groupNewProductsByKanbanColumn(items, verifications),
    [items, verifications]
  );

  const itemByProductId = useMemo(() => {
    const map = new Map<string, StProductWithStatus>();
    for (const item of items) {
      map.set(item.product.id, item);
    }
    return map;
  }, [items]);

  const handleDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    entry: StNewProductKanbanCardEntry,
    sourceColumn: StNewProductKanbanColumnKey
  ) => {
    const pid = entry.item.product.id;
    if (savingProductId === pid) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', pid);
    setDraggedState({ productId: pid, sourceColumn });
  };

  const handleDragEnd = () => {
    setDraggedState(null);
    setDragOverColumn(null);
  };

  const handleColumnDragOver = (
    e: React.DragEvent<HTMLElement>,
    colKey: StNewProductKanbanColumnKey
  ) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColumn !== colKey) {
      setDragOverColumn(colKey);
    }
  };

  const handleColumnDragLeave = (
    e: React.DragEvent<HTMLElement>,
    colKey: StNewProductKanbanColumnKey
  ) => {
    const related = e.relatedTarget as Node | null;
    if (related && e.currentTarget.contains(related)) return;
    if (dragOverColumn === colKey) {
      setDragOverColumn(null);
    }
  };

  const handleColumnDrop = (
    e: React.DragEvent<HTMLElement>,
    targetColumn: StNewProductKanbanColumnKey
  ) => {
    e.preventDefault();
    const droppedId =
      e.dataTransfer.getData('text/plain') || draggedState?.productId || '';
    const sourceCol = draggedState?.sourceColumn;
    setDraggedState(null);
    setDragOverColumn(null);

    if (!droppedId || sourceCol === targetColumn) return;
    const item = itemByProductId.get(droppedId);
    if (!item || savingProductId === item.product.id) return;
    void onMoveToColumn(item, targetColumn);
  };

  return (
    <div
      data-testid="st-new-products-kanban-board"
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 h-full items-start xl:items-stretch"
    >
      {KANBAN_COLUMNS.map((col) => {
        const cards = grouped[col.key];
        const isDropTarget =
          dragOverColumn === col.key &&
          draggedState !== null &&
          draggedState.sourceColumn !== col.key;

        return (
          <section
            key={col.key}
            data-testid={`st-kanban-col-${col.key}`}
            aria-label={col.title}
            onDragOver={(e) => handleColumnDragOver(e, col.key)}
            onDragLeave={(e) => handleColumnDragLeave(e, col.key)}
            onDrop={(e) => handleColumnDrop(e, col.key)}
            className={`bg-slate-50/90 border border-slate-200/80 rounded-xl flex flex-col xl:h-full max-h-[calc(100vh-230px)] border-t-4 transition-all ${
              col.topBorderClass
            } ${
              isDropTarget ? 'ring-2 ring-[#14539E]/40 bg-blue-50/40' : ''
            }`}
          >
            {/* Column Header */}
            <header className="px-3 py-2.5 border-b border-slate-200/80 bg-white/90 rounded-t-lg flex items-center justify-between gap-2 shrink-0">
              <h3 className="text-xs font-bold text-slate-800 tracking-tight truncate">
                {col.title}
              </h3>
              <span
                data-testid={`st-kanban-col-count-${col.key}`}
                className={`inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-bold font-mono tabular-nums ${col.badgeClass}`}
              >
                {formatNumberVN(cards.length)}
              </span>
            </header>

            {/* Cards List */}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 p-2.5">
              {cards.length === 0 ? (
                <div className="py-8 px-3 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg bg-white/40">
                  Chưa có mã hàng
                </div>
              ) : (
                cards
                  .slice(0, columnLimits[col.key] ?? DEFAULT_KANBAN_COLUMN_LIMIT)
                  .map((entry) => {
                  const { item, verification, verificationStatus } = entry;
                  const p = item.product;
                  const st = item.status;
                  const isBusy = savingProductId === p.id;
                  const isDragging = draggedState?.productId === p.id;

                  const lineCustomerText = formatTopMetaLineCustomer(
                    p.line_name,
                    p.customer_short_name
                  );
                  const subtitle = p.specification
                    ? `${p.product_name} · ${p.specification}`
                    : p.product_name;

                  const rightBadgeClass =
                    col.key === 'st_verifying'
                      ? verificationStatus === 'Đã kiểm tra'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200';

                  const leftDateOrConclusion =
                    col.key === 'new_product'
                      ? `ĐK: ${formatShortDayMonthVN(p.created_at)}`
                      : col.key === 'process_created'
                      ? `QT: ${formatStDateVN(st?.process_erp_date)}`
                      : col.key === 'st_completed'
                      ? `ST: ${formatStDateVN(st?.st_date)}`
                      : formatKanbanColumn4Summary(verification);

                  return (
                    <div
                      key={p.id}
                      data-testid={`st-kanban-card-${p.product_code}`}
                      draggable={!isBusy}
                      onDragStart={(e) => handleDragStart(e, entry, col.key)}
                      onDragEnd={handleDragEnd}
                      className={`bg-white rounded-lg border border-slate-200 p-3 shadow-2xs hover:shadow-sm hover:border-[#14539E]/40 transition-all select-none ${
                        isBusy
                          ? 'opacity-60 cursor-wait'
                          : 'cursor-grab active:cursor-grabbing'
                      } ${isDragging ? 'opacity-45 ring-2 ring-[#14539E]/30' : ''}`}
                    >
                      {/* Tầng 1: Top Meta */}
                      <div className="flex items-center justify-between gap-1.5 mb-1.5">
                        <span
                          title={lineCustomerText}
                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10.5px] font-medium truncate max-w-[65%]"
                        >
                          {lineCustomerText}
                        </span>

                        {(col.key === 'st_completed' ||
                          col.key === 'st_verifying') && (
                          <span
                            data-testid={`st-kanban-card-status-${p.product_code}`}
                            className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap shrink-0 ${rightBadgeClass}`}
                          >
                            {col.key === 'st_completed'
                              ? 'Chưa kiểm tra'
                              : verificationStatus}
                          </span>
                        )}
                      </div>

                      {/* Tầng 2: Thông tin chính */}
                      <div className="min-w-0">
                        <button
                          type="button"
                          data-testid={`st-kanban-code-btn-${p.product_code}`}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => onOpenDetailModal(item)}
                          title="Bấm để xem chi tiết thông tin mã hàng"
                          className="font-mono font-bold text-sm text-[#14539E] hover:underline cursor-pointer text-left truncate block max-w-full"
                        >
                          {p.product_code}
                        </button>
                        <p
                          title={subtitle}
                          className="text-xs text-slate-600 truncate mt-0.5"
                        >
                          {subtitle || '—'}
                        </p>
                      </div>

                      {/* Tầng 3: Chân thẻ */}
                      <div className="border-t border-slate-100 pt-2 mt-2 flex items-center justify-between gap-1.5">
                        <span
                          title={leftDateOrConclusion}
                          className={`${
                            col.key === 'st_verifying'
                              ? 'text-[11px] font-medium text-slate-600 truncate'
                              : 'text-[10.5px] font-mono text-slate-500 tabular-nums whitespace-nowrap shrink-0'
                          }`}
                        >
                          {leftDateOrConclusion}
                        </span>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onMouseDown={(e) => e.stopPropagation()}
                        >
                          {isBusy ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#14539E] font-medium px-1.5 py-0.5">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Đang lưu</span>
                            </span>
                          ) : (
                            <>
                              {col.key === 'new_product' && (
                                <button
                                  type="button"
                                  data-testid={`st-kanban-advance-${p.product_code}`}
                                  onClick={() =>
                                    void onMoveToColumn(item, 'process_created')
                                  }
                                  className="h-6 px-2 rounded-md border border-[#14539E]/30 bg-blue-50/70 hover:bg-[#14539E] text-[#14539E] hover:text-white text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Đã tạo QT →
                                </button>
                              )}

                              {col.key === 'process_created' && (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`st-kanban-back-${p.product_code}`}
                                    title="Hoàn tác về Mã hàng mới"
                                    aria-label={`Hoàn tác ${p.product_code} về Mã hàng mới`}
                                    onClick={() =>
                                      void onMoveToColumn(item, 'new_product')
                                    }
                                    className="h-6 w-5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[10.5px] font-bold inline-flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    ←
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`st-kanban-advance-${p.product_code}`}
                                    onClick={() =>
                                      void onMoveToColumn(item, 'st_completed')
                                    }
                                    className="h-6 px-1.5 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    Đã có ST →
                                  </button>
                                </>
                              )}

                              {col.key === 'st_completed' && (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`st-kanban-back-${p.product_code}`}
                                    title="Hoàn tác về Đã tạo quy trình"
                                    aria-label={`Hoàn tác ${p.product_code} về Đã tạo quy trình`}
                                    onClick={() =>
                                      void onMoveToColumn(
                                        item,
                                        'process_created'
                                      )
                                    }
                                    className="h-6 w-5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[10.5px] font-bold inline-flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    ←
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`st-kanban-verify-${p.product_code}`}
                                    onClick={() =>
                                      void onMoveToColumn(item, 'st_verifying')
                                    }
                                    className="h-6 px-1.5 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    Kiểm chứng →
                                  </button>
                                </>
                              )}

                              {col.key === 'st_verifying' && (
                                <button
                                  type="button"
                                  data-testid={`st-kanban-verify-${p.product_code}`}
                                  onClick={() => onOpenVerificationModal(item)}
                                  className="h-6 px-2 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  Xem / Cập nhật LOT
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              {cards.length >
                (columnLimits[col.key] ?? DEFAULT_KANBAN_COLUMN_LIMIT) && (
                <button
                  type="button"
                  data-testid={`st-kanban-load-more-${col.key}`}
                  onClick={() =>
                    setColumnLimits((prev) => ({
                      ...prev,
                      [col.key]:
                        (prev[col.key] ?? DEFAULT_KANBAN_COLUMN_LIMIT) +
                        DEFAULT_KANBAN_COLUMN_LIMIT,
                    }))
                  }
                  className="w-full py-2 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-[#14539E] transition-colors cursor-pointer"
                >
                  Xem thêm{' '}
                  {formatNumberVN(
                    Math.min(
                      DEFAULT_KANBAN_COLUMN_LIMIT,
                      cards.length -
                        (columnLimits[col.key] ?? DEFAULT_KANBAN_COLUMN_LIMIT)
                    )
                  )}{' '}
                  mã hàng (còn{' '}
                  {formatNumberVN(
                    cards.length -
                      (columnLimits[col.key] ?? DEFAULT_KANBAN_COLUMN_LIMIT)
                  )}
                  )
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
