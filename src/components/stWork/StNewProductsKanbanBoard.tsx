import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ClipboardCheck,
  Loader2,
  Plus,
} from 'lucide-react';
import {
  formatNumberVN,
  formatStDateVN,
  groupNewProductsByKanbanColumn,
  StNewProductKanbanCardEntry,
  StNewProductKanbanColumnKey,
  StProductWithStatus,
  StVerification,
} from '../../utils/stWorkLogic';
import { ProductCodeCopyButton } from './ProductCodeCopyButton';

export interface StNewProductsKanbanBoardProps {
  items: StProductWithStatus[];
  verifications: StVerification[];
  savingProductId: string | null;
  onOpenDetailModal: (item: StProductWithStatus) => void;
  onOpenVerificationModal: (item: StProductWithStatus) => void;
  onQuickAddForColumn: (column: StNewProductKanbanColumnKey) => void;
  onMoveToColumn: (
    item: StProductWithStatus,
    targetColumn: StNewProductKanbanColumnKey
  ) => Promise<void> | void;
  onShowToast?: (message: string) => void;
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

function formatKanbanLineCustomer(
  lineName?: string | null,
  customerShortName?: string | null
): string {
  const rawLine = (lineName || '').trim();
  const lineText = rawLine
    ? /\bline\b/i.test(rawLine)
      ? rawLine
      : `Line ${rawLine}`
    : '';
  const cust = (customerShortName || '').trim();
  if (lineText && cust) return `${lineText} · ${cust}`;
  if (lineText) return lineText;
  if (cust) return cust;
  return '—';
}

const DEFAULT_KANBAN_COLUMN_LIMIT = 40;

const COMPACT_ACTION_BTN_CLASS =
  'w-6 h-6 rounded border border-slate-200 bg-white hover:bg-slate-50 hover:border-[#14539E]/40 hover:text-[#14539E] text-slate-600 flex items-center justify-center transition-colors cursor-pointer';

export const StNewProductsKanbanBoard: React.FC<StNewProductsKanbanBoardProps> = ({
  items,
  verifications,
  savingProductId,
  onOpenDetailModal,
  onOpenVerificationModal,
  onQuickAddForColumn,
  onMoveToColumn,
  onShowToast,
}) => {
  const [draggedState, setDraggedState] = useState<{
    productId: string;
    sourceColumn: StNewProductKanbanColumnKey;
  } | null>(null);
  const draggedRef = useRef<{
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
    const nextDrag = { productId: pid, sourceColumn };
    draggedRef.current = nextDrag;
    setDraggedState(nextDrag);
  };

  const handleDragEnd = () => {
    draggedRef.current = null;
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
    const activeDrag = draggedRef.current || draggedState;
    const droppedId =
      e.dataTransfer.getData('text/plain') || activeDrag?.productId || '';
    const sourceCol = activeDrag?.sourceColumn;
    draggedRef.current = null;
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
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start"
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
            className={`bg-slate-50/90 border border-slate-200/80 rounded-xl flex flex-col border-t-4 transition-all ${
              col.topBorderClass
            } ${
              isDropTarget ? 'ring-2 ring-[#14539E]/40 bg-blue-50/40' : ''
            }`}
          >
            {/* Column Header */}
            <header className="px-3 py-2.5 border-b border-slate-200/80 bg-white/90 rounded-t-lg flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="text-xs font-bold text-slate-800 tracking-tight truncate">
                  {col.title}
                </h3>
                <span
                  data-testid={`st-kanban-col-count-${col.key}`}
                  className={`inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-bold font-mono tabular-nums shrink-0 ${col.badgeClass}`}
                >
                  {formatNumberVN(cards.length)}
                </span>
              </div>

              <button
                type="button"
                data-testid={`st-kanban-add-${col.key}`}
                onClick={() => onQuickAddForColumn(col.key)}
                title="Thêm nhanh mã hàng vào khối này"
                aria-label={`Thêm nhanh mã hàng vào ${col.title}`}
                className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:border-[#14539E] hover:text-[#14539E] text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </header>

            {/* Cards List (max-h-[545px] fits 5 complete 3-line cards cleanly, scrolls smoothly from card #6) */}
            <div className="p-2.5">
              <div
                data-testid={`st-kanban-col-list-${col.key}`}
                className="max-h-[545px] overflow-y-auto pr-1 space-y-2"
              >
                {cards.length === 0 ? (
                  <div className="py-8 px-3 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg bg-white/40">
                    Chưa có mã hàng
                  </div>
                ) : (
                  cards
                    .slice(
                      0,
                      columnLimits[col.key] ?? DEFAULT_KANBAN_COLUMN_LIMIT
                    )
                    .map((entry) => {
                      const { item, verificationStatus } = entry;
                      const p = item.product;
                      const st = item.status;
                      const isBusy = savingProductId === p.id;
                      const isDragging = draggedState?.productId === p.id;

                      const line1Right =
                        (p.specification || '').trim() ||
                        (p.product_name || '').trim() ||
                        '—';
                      const line2Text = formatKanbanLineCustomer(
                        p.line_name,
                        p.customer_short_name
                      );
                      const blockDateText =
                        col.key === 'new_product'
                          ? formatStDateVN(p.created_at)
                          : col.key === 'process_created'
                          ? formatStDateVN(st?.process_erp_date)
                          : formatStDateVN(st?.st_date);

                      return (
                        <div
                          key={p.id}
                          data-testid={`st-kanban-card-${p.product_code}`}
                          draggable={!isBusy}
                          onDragStart={(e) => handleDragStart(e, entry, col.key)}
                          onDragEnd={handleDragEnd}
                          onClick={
                            col.key === 'st_verifying' && !isBusy
                              ? () => onOpenVerificationModal(item)
                              : undefined
                          }
                          className={`bg-white rounded-lg border border-slate-200 px-3 py-2.5 shadow-2xs hover:border-[#14539E]/50 transition-all select-none ${
                            isBusy
                              ? 'opacity-60 cursor-wait'
                              : col.key === 'st_verifying'
                              ? 'cursor-pointer'
                              : 'cursor-grab active:cursor-grabbing'
                          } ${
                            isDragging
                              ? 'opacity-45 ring-2 ring-[#14539E]/30'
                              : ''
                          }`}
                        >
                          {/* Dòng 1: Mã hàng (clickable mở chi tiết) + Quy cách / Tên hàng */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1 min-w-0 shrink-0 group/code">
                              <button
                                type="button"
                                data-testid={`st-kanban-code-btn-${p.product_code}`}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenDetailModal(item);
                                }}
                                title="Bấm để xem chi tiết thông tin mã hàng"
                                className="font-mono font-bold text-xs text-[#14539E] shrink-0 hover:underline cursor-pointer text-left"
                              >
                                {p.product_code}
                              </button>
                              <ProductCodeCopyButton
                                code={p.product_code}
                                iconSizeClass="w-3 h-3"
                                dataTestId={`st-kanban-copy-code-${p.product_code}`}
                                onCopied={(code) =>
                                  onShowToast?.(`Đã sao chép mã hàng: ${code}`)
                                }
                              />
                            </div>
                            <span
                              title={line1Right}
                              className="text-xs text-slate-600 truncate text-right"
                            >
                              {line1Right}
                            </span>
                          </div>

                          {/* Dòng 2: Line · Khách hàng */}
                          <div
                            title={line2Text}
                            className="mt-1 text-[11px] text-slate-500 truncate"
                          >
                            {line2Text}
                          </div>

                          {/* Dòng 3: Ngày của khối (trái) + Nút icon vuông gọn (phải) */}
                          <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                            <span
                              data-testid={`st-kanban-card-date-${p.product_code}`}
                              className="text-[11px] font-mono text-slate-500 tabular-nums whitespace-nowrap"
                            >
                              {blockDateText}
                            </span>

                            <div
                              className="flex items-center gap-1 shrink-0"
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isBusy ? (
                                <span className="w-6 h-6 inline-flex items-center justify-center text-[#14539E]">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                </span>
                              ) : (
                                <>
                                  {col.key === 'new_product' && (
                                    <button
                                      type="button"
                                      data-testid={`st-kanban-advance-${p.product_code}`}
                                      title="Chuyển sang Đã tạo quy trình"
                                      aria-label={`Chuyển ${p.product_code} sang Đã tạo quy trình`}
                                      onClick={() =>
                                        void onMoveToColumn(
                                          item,
                                          'process_created'
                                        )
                                      }
                                      className={COMPACT_ACTION_BTN_CLASS}
                                    >
                                      <ArrowRight className="w-3.5 h-3.5" />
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
                                          void onMoveToColumn(
                                            item,
                                            'new_product'
                                          )
                                        }
                                        className={COMPACT_ACTION_BTN_CLASS}
                                      >
                                        <ArrowLeft className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        data-testid={`st-kanban-advance-${p.product_code}`}
                                        title="Chuyển sang Đã có ST"
                                        aria-label={`Chuyển ${p.product_code} sang Đã có ST`}
                                        onClick={() =>
                                          void onMoveToColumn(
                                            item,
                                            'st_completed'
                                          )
                                        }
                                        className={COMPACT_ACTION_BTN_CLASS}
                                      >
                                        <ArrowRight className="w-3.5 h-3.5" />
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
                                        className={COMPACT_ACTION_BTN_CLASS}
                                      >
                                        <ArrowLeft className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        data-testid={`st-kanban-verify-${p.product_code}`}
                                        title="Chuyển sang ST kiểm chứng"
                                        aria-label={`Chuyển ${p.product_code} sang ST kiểm chứng`}
                                        onClick={() =>
                                          void onMoveToColumn(
                                            item,
                                            'st_verifying'
                                          )
                                        }
                                        className={COMPACT_ACTION_BTN_CLASS}
                                      >
                                        <ArrowRight className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}

                                  {col.key === 'st_verifying' && (
                                    <>
                                      <button
                                        type="button"
                                        data-testid={`st-kanban-back-${p.product_code}`}
                                        title="Hoàn tác về Đã có ST"
                                        aria-label={`Hoàn tác ${p.product_code} về Đã có ST`}
                                        onClick={() =>
                                          void onMoveToColumn(
                                            item,
                                            'st_completed'
                                          )
                                        }
                                        className={COMPACT_ACTION_BTN_CLASS}
                                      >
                                        <ArrowLeft className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        data-testid={`st-kanban-verify-${p.product_code}`}
                                        title={`Kiểm chứng ST (${verificationStatus})`}
                                        aria-label={`Kiểm chứng ST ${p.product_code} (${verificationStatus})`}
                                        onClick={() =>
                                          onOpenVerificationModal(item)
                                        }
                                        className={`w-6 h-6 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                                          verificationStatus === 'Đang kiểm tra'
                                            ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-[#14539E]/40 hover:text-[#14539E]'
                                        }`}
                                      >
                                        <ClipboardCheck className="w-3.5 h-3.5" />
                                      </button>
                                    </>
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
                          (columnLimits[col.key] ??
                            DEFAULT_KANBAN_COLUMN_LIMIT)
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
            </div>
          </section>
        );
      })}
    </div>
  );
};
