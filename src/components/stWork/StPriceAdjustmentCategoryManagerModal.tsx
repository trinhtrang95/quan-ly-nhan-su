import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Pencil,
  Plus,
  Settings,
  Trash2,
  X,
  Loader2,
} from 'lucide-react';
import { getFriendlyErrorMessage } from '../../utils/errorAndSecurityService';

export interface StPriceAdjustmentCategoryManagerModalProps {
  isOpen: boolean;
  categories: ReadonlyArray<string>;
  onSaveCategories: (nextCategories: string[]) => Promise<void>;
  onClose: () => void;
}

export const StPriceAdjustmentCategoryManagerModal: React.FC<
  StPriceAdjustmentCategoryManagerModalProps
> = ({ isOpen, categories, onSaveCategories, onClose }) => {
  const [newCategoryName, setNewCategoryName] = useState<string>('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [confirmDeleteIdx, setConfirmDeleteIdx] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNewCategoryName('');
    setEditingIdx(null);
    setEditValue('');
    setConfirmDeleteIdx(null);
    setIsSaving(false);
    setErrorText(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleAdd = async () => {
    const clean = newCategoryName.trim();
    setErrorText(null);
    if (!clean) {
      setErrorText('Vui lòng nhập tên hạng mục mới.');
      return;
    }
    if (categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setErrorText(`Hạng mục "${clean}" đã tồn tại.`);
      return;
    }
    setIsSaving(true);
    try {
      await onSaveCategories([...categories, clean]);
      setNewCategoryName('');
    } catch (err) {
      setErrorText(getFriendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveEdit = async (idx: number) => {
    const clean = editValue.trim();
    setErrorText(null);
    if (!clean) {
      setErrorText('Tên hạng mục không được để trống.');
      return;
    }
    if (
      categories.some(
        (c, i) => i !== idx && c.toLowerCase() === clean.toLowerCase()
      )
    ) {
      setErrorText(`Hạng mục "${clean}" đã tồn tại.`);
      return;
    }
    setIsSaving(true);
    try {
      const next = categories.map((c, i) => (i === idx ? clean : c));
      await onSaveCategories(next);
      setEditingIdx(null);
      setEditValue('');
    } catch (err) {
      setErrorText(getFriendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (idx: number) => {
    setErrorText(null);
    if (categories.length <= 1) {
      setErrorText('Cần giữ lại ít nhất 1 hạng mục thay đổi.');
      setConfirmDeleteIdx(null);
      return;
    }
    setIsSaving(true);
    try {
      const next = categories.filter((_, i) => i !== idx);
      await onSaveCategories(next);
      setConfirmDeleteIdx(null);
      if (editingIdx === idx) {
        setEditingIdx(null);
        setEditValue('');
      }
    } catch (err) {
      setErrorText(getFriendlyErrorMessage(err));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="st-pa-cat-manager-title"
      data-testid="st-pa-category-manager-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) {
          onClose();
        }
      }}
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-[#14539E] flex items-center justify-center shrink-0">
              <Settings className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="st-pa-cat-manager-title"
                className="text-sm font-bold text-slate-900 truncate"
              >
                Quản lý Hạng mục thay đổi
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                Thêm mới, chỉnh sửa hoặc xóa danh sách hạng mục áp dụng trên toàn bảng
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Đóng quản lý hạng mục"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error banner */}
        {errorText && (
          <div
            role="alert"
            data-testid="st-pa-cat-manager-error"
            className="mx-5 mt-3 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2 shrink-0"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorText}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {/* Add new category */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="st-pa-cat-manager-new-input"
              value={newCategoryName}
              disabled={isSaving}
              onChange={(e) => {
                setNewCategoryName(e.target.value);
                if (errorText) setErrorText(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAdd();
                }
              }}
              placeholder="Nhập tên hạng mục mới (VD: Điều chỉnh khách hàng)..."
              aria-label="Tên hạng mục mới"
              className="flex-1 h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] disabled:opacity-60"
            />
            <button
              type="button"
              data-testid="st-pa-cat-manager-add-btn"
              disabled={isSaving || !newCategoryName.trim()}
              onClick={() => void handleAdd()}
              className="h-9 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>Thêm</span>
            </button>
          </div>

          {/* Categories list */}
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
            {categories.map((cat, idx) => {
              const isEditing = editingIdx === idx;
              const isConfirmDelete = confirmDeleteIdx === idx;
              const cannotDelete = categories.length <= 1;

              return (
                <div
                  key={`${cat}-${idx}`}
                  data-testid={`st-pa-cat-manager-row-${idx}`}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <span className="w-5 text-center font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      {idx + 1}
                    </span>

                    {isEditing ? (
                      <input
                        type="text"
                        autoFocus
                        data-testid={`st-pa-cat-manager-edit-input-${idx}`}
                        value={editValue}
                        disabled={isSaving}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveEdit(idx);
                          } else if (e.key === 'Escape') {
                            setEditingIdx(null);
                            setEditValue('');
                          }
                        }}
                        className="flex-1 h-8 px-2.5 text-xs font-medium bg-white border border-[#14539E] rounded-md focus:outline-none"
                      />
                    ) : (
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {cat}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          data-testid={`st-pa-cat-manager-save-edit-${idx}`}
                          disabled={isSaving}
                          onClick={() => void handleSaveEdit(idx)}
                          title="Lưu tên hạng mục"
                          className="h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3 h-3" />
                          <span>Lưu</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            setEditingIdx(null);
                            setEditValue('');
                          }}
                          title="Hủy sửa"
                          className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : isConfirmDelete ? (
                      <>
                        <button
                          type="button"
                          data-testid={`st-pa-cat-manager-confirm-del-${idx}`}
                          disabled={isSaving}
                          onClick={() => void handleDelete(idx)}
                          className="h-7 px-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Xóa
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => setConfirmDeleteIdx(null)}
                          className="h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[11px] font-medium cursor-pointer"
                        >
                          Hủy
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid={`st-pa-cat-manager-edit-btn-${idx}`}
                          disabled={isSaving}
                          onClick={() => {
                            setConfirmDeleteIdx(null);
                            setEditingIdx(idx);
                            setEditValue(cat);
                            setErrorText(null);
                          }}
                          aria-label={`Sửa hạng mục ${cat}`}
                          title="Sửa tên hạng mục"
                          className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-blue-50 text-slate-600 hover:text-[#14539E] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          data-testid={`st-pa-cat-manager-del-btn-${idx}`}
                          disabled={isSaving || cannotDelete}
                          onClick={() => {
                            setEditingIdx(null);
                            setConfirmDeleteIdx(idx);
                            setErrorText(null);
                          }}
                          aria-label={`Xóa hạng mục ${cat}`}
                          title={
                            cannotDelete
                              ? 'Phải giữ lại ít nhất 1 hạng mục'
                              : 'Xóa hạng mục'
                          }
                          className="w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            Tổng: {categories.length} hạng mục
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="h-8 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
