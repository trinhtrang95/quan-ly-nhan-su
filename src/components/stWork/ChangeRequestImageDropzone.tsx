import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { isValidPublicImageUrl } from '../../services/externalImageStorage';

export interface ChangeRequestImageDropzoneProps {
  pendingFile: File | null;
  existingUrl: string | null;
  disabled?: boolean;
  isActive?: boolean;
  compact?: boolean;
  dataTestIdPrefix?: string;
  onFileSelect: (file: File | null) => void;
  onClearExisting?: () => void;
  onError?: (message: string) => void;
}

function extractImageFileFromTransfer(
  dataTransfer: DataTransfer | null | undefined
): File | null {
  if (!dataTransfer) return null;
  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) return f;
      }
    }
  }
  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const f = dataTransfer.files[i];
      if (
        f.type.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || '')
      ) {
        return f;
      }
    }
  }
  return null;
}

export const ChangeRequestImageDropzone: React.FC<
  ChangeRequestImageDropzoneProps
> = ({
  pendingFile,
  existingUrl,
  disabled = false,
  isActive = true,
  compact = false,
  dataTestIdPrefix = 'st-cr-image',
  onFileSelect,
  onClearExisting,
  onError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingFile) {
      setPreviewObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPreviewObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pendingFile]);

  const validateAndAcceptFile = (file: File | null) => {
    if (!file || disabled) return;
    const isImage =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(file.name || '');
    if (!isImage) {
      onError?.('Vui lòng chỉ chọn hoặc dán tệp hình ảnh (PNG, JPG, WebP...).');
      return;
    }
    onError?.('');
    onFileSelect(file);
  };

  useEffect(() => {
    if (!isActive || disabled) return;
    const handlePaste = (e: ClipboardEvent) => {
      const imageFile = extractImageFileFromTransfer(e.clipboardData);
      if (!imageFile) return;
      e.preventDefault();
      const namedFile =
        imageFile.name && imageFile.name !== 'image.png'
          ? imageFile
          : new File([imageFile], `phieu_yeu_cau_${Date.now()}.png`, {
              type: imageFile.type || 'image/png',
            });
      validateAndAcceptFile(namedFile);
    };
    document.addEventListener('paste', handlePaste);
    return () => {
      document.removeEventListener('paste', handlePaste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, disabled]);

  const safeExistingUrl = isValidPublicImageUrl(existingUrl)
    ? existingUrl.trim()
    : null;
  const activePreviewUrl = previewObjectUrl || safeExistingUrl;

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled) return;
    const file = extractImageFileFromTransfer(e.dataTransfer);
    if (file) {
      validateAndAcceptFile(file);
    } else if (e.dataTransfer.files?.length > 0) {
      onError?.('Vui lòng kéo thả tệp hình ảnh hợp lệ (PNG, JPG, WebP...).');
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
          <ImagePlus className="w-3.5 h-3.5 text-[#14539E]" />
          <span>Đính kèm ảnh phiếu yêu cầu</span>
        </label>
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Hỗ trợ <kbd className="px-1 py-0.5 rounded bg-slate-200/80 font-mono text-[10px] text-slate-700">Ctrl + V</kbd> dán trực tiếp từ Zalo
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        disabled={disabled}
        data-testid={`${dataTestIdPrefix}-file-input`}
        onChange={(e) => {
          const picked = e.target.files?.[0] || null;
          e.target.value = '';
          if (picked) validateAndAcceptFile(picked);
        }}
        className="hidden"
      />

      {activePreviewUrl ? (
        <div
          data-testid={`${dataTestIdPrefix}-preview-box`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-colors bg-white ${
            isDragging
              ? 'border-[#14539E] bg-blue-50/50'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-14 h-14 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src={activePreviewUrl}
                alt="Xem trước ảnh phiếu yêu cầu"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-slate-800 truncate">
                {pendingFile ? pendingFile.name : 'Ảnh phiếu yêu cầu đã lưu'}
              </div>
              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                {pendingFile ? (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-[#14539E] border border-blue-200 font-medium">
                    Sẽ nén &amp; lưu R2 khi bấm Lưu ({Math.max(1, Math.round(pendingFile.size / 1024))} KB gốc)
                  </span>
                ) : (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                    Đã lưu Cloudflare R2
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={disabled}
              data-testid={`${dataTestIdPrefix}-change-btn`}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:border-[#14539E] hover:text-[#14539E] text-slate-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Đổi ảnh</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              data-testid={`${dataTestIdPrefix}-remove-btn`}
              onClick={() => {
                if (pendingFile) {
                  onFileSelect(null);
                } else {
                  onClearExisting?.();
                }
              }}
              title="Xóa ảnh đính kèm"
              aria-label="Xóa ảnh đính kèm"
              className="h-8 px-2.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-600 text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          data-testid={`${dataTestIdPrefix}-dropzone`}
          onClick={() => {
            if (!disabled) fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed transition-all flex flex-col sm:flex-row items-center justify-between gap-2.5 cursor-pointer select-none ${
            compact ? 'px-3 py-2.5' : 'px-4 py-3'
          } ${
            isDragging
              ? 'border-[#14539E] bg-blue-50/70'
              : 'border-slate-300 bg-white hover:border-[#14539E]/70 hover:bg-slate-50/80'
          } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-[#14539E]/10 text-[#14539E] flex items-center justify-center shrink-0">
              <ClipboardPaste className="w-4 h-4" />
            </span>
            <div className="min-w-0 text-left">
              <div className="text-xs font-semibold text-slate-800">
                Dán ảnh (<span className="text-[#14539E]">Ctrl + V</span>), kéo thả hoặc chọn file ảnh phiếu
              </div>
              <div className="text-[11px] text-slate-500">
                Tự động nén &amp; resize tối đa 1600px (~150–250KB) trước khi lưu Cloudflare R2
              </div>
            </div>
          </div>

          <span className="h-8 px-3 rounded-lg border border-[#14539E]/30 bg-blue-50/60 text-[#14539E] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
            <Upload className="w-3.5 h-3.5" />
            <span>Chọn ảnh</span>
          </span>
        </div>
      )}
    </div>
  );
};
