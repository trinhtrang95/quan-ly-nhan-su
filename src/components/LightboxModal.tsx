import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface LightboxModalProps {
  imageUrl: string | null;
  title: string;
  subtitle?: string;
  onClose: () => void;
}

function sanitizeLightboxSrc(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

function inferImageExtension(url: string, mimeType?: string): string {
  if (mimeType) {
    if (mimeType.includes('webp')) return 'webp';
    if (mimeType.includes('png')) return 'png';
    if (mimeType.includes('svg')) return 'svg';
    if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  }
  const cleanPath = url.split('?')[0].split('#')[0].toLowerCase();
  if (cleanPath.endsWith('.webp')) return 'webp';
  if (cleanPath.endsWith('.png')) return 'png';
  if (cleanPath.endsWith('.svg') || url.startsWith('data:image/svg')) return 'svg';
  if (cleanPath.endsWith('.gif')) return 'gif';
  return 'jpg';
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  imageUrl,
  title,
  subtitle,
  onClose,
}) => {
  const [scale, setScale] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [imageError, setImageError] = useState<boolean>(false);

  const safeUrl = sanitizeLightboxSrc(imageUrl);

  useEffect(() => {
    setScale(1);
    setRotation(0);
    setImageError(false);
  }, [imageUrl]);

  useEffect(() => {
    if (!safeUrl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [safeUrl, onClose]);

  if (!safeUrl) return null;

  const safeBaseName =
    title
      .trim()
      .replace(/\s+/g, '_')
      .replace(/[^a-zA-Z0-9_\-\u00C0-\u1EF9]/g, '') || 'chung_tu';

  const handleDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      if (safeUrl.startsWith('http://') || safeUrl.startsWith('https://')) {
        const res = await fetch(safeUrl, { mode: 'cors' });
        if (res.ok) {
          const blob = await res.blob();
          const ext = inferImageExtension(safeUrl, blob.type);
          const blobUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = `${safeBaseName}.${ext}`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
          return;
        }
      }
    } catch {
      // Fallback to direct anchor download if cross-origin CORS prevents fetch
    } finally {
      setIsDownloading(false);
    }

    const ext = inferImageExtension(safeUrl);
    const a = document.createElement('a');
    a.href = safeUrl;
    a.download = `${safeBaseName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lightbox-title"
      data-testid="lightbox-modal"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex flex-col"
    >
      {/* Top Bar */}
      <div className="px-4 py-3 bg-[#0F232E] text-white flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
        <div className="min-w-0">
          <h3 id="lightbox-title" className="text-sm font-bold truncate">
            {title}
          </h3>
          <p className="text-[11px] text-slate-300 truncate">
            {subtitle ||
              'Chế độ kiểm tra chứng từ gốc · Có thể phóng to, xoay ảnh hoặc mở tab mới để đối chiếu'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="lightbox-zoom-out-btn"
            onClick={() =>
              setScale((s) => Math.max(0.5, Number((s - 0.25).toFixed(2))))
            }
            title="Thu nhỏ"
            aria-label="Thu nhỏ ảnh"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span
            data-testid="lightbox-zoom-label"
            className="text-xs font-mono tabular-nums px-1.5 min-w-[46px] text-center"
          >
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            data-testid="lightbox-zoom-in-btn"
            onClick={() =>
              setScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))))
            }
            title="Phóng to"
            aria-label="Phóng to ảnh"
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="lightbox-rotate-btn"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Xoay ảnh 90°"
            aria-label="Xoay ảnh 90 độ"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            {rotation > 0 && (
              <span className="font-mono text-[11px] tabular-nums">
                {rotation}°
              </span>
            )}
          </button>

          {(scale !== 1 || rotation !== 0) && (
            <button
              type="button"
              data-testid="lightbox-reset-btn"
              onClick={() => {
                setScale(1);
                setRotation(0);
              }}
              title="Khôi phục kích thước & góc xoay ban đầu"
              aria-label="Khôi phục góc nhìn ảnh"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            disabled={isDownloading}
            data-testid="lightbox-download-btn"
            onClick={() => void handleDownload()}
            aria-label="Tải ảnh về máy"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tải về</span>
          </button>

          {(safeUrl.startsWith('http://') || safeUrl.startsWith('https://')) && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="lightbox-open-tab-link"
              aria-label="Mở ảnh trong tab mới"
              title="Mở ảnh trong tab mới"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14539E] hover:bg-blue-600 text-white text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mở tab mới</span>
            </a>
          )}

          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={onClose}
            aria-label="Đóng phóng to ảnh"
            className="p-2 rounded-lg bg-slate-800 hover:bg-red-600 text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Image Canvas */}
      <div
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
        className="flex-1 overflow-auto flex items-center justify-center p-6"
      >
        {imageError ? (
          <div className="max-w-md w-full rounded-2xl bg-slate-900 border border-slate-700 p-6 text-center space-y-3 text-slate-200">
            <AlertCircle className="w-10 h-10 text-amber-400 mx-auto" />
            <div className="text-sm font-bold text-white">
              Không thể hiển thị trực tiếp ảnh từ đường dẫn R2
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Vui lòng kiểm tra kết nối mạng hoặc quyền truy cập công khai của bucket R2, hoặc mở trực tiếp trong tab mới.
            </p>
            {(safeUrl.startsWith('http://') || safeUrl.startsWith('https://')) && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14539E] hover:bg-blue-600 text-white text-xs font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Mở ảnh trong tab mới</span>
              </a>
            )}
          </div>
        ) : (
          <div
            data-testid="lightbox-image-transform"
            className="transition-transform duration-150 origin-center"
            style={{ transform: `scale(${scale}) rotate(${rotation}deg)` }}
          >
            <img
              src={safeUrl}
              alt={title}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="max-w-full max-h-[82vh] object-contain rounded-lg shadow-2xl border border-slate-700 bg-white"
            />
          </div>
        )}
      </div>
    </div>
  );
};
