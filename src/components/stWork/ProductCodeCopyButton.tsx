import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  copyTextToClipboard,
  getCopyableProductCode,
} from '../../utils/clipboardUtils';

export interface ProductCodeCopyButtonProps {
  code: string | null | undefined;
  onCopied?: (copiedCode: string) => void;
  className?: string;
  iconSizeClass?: string;
  dataTestId?: string;
  title?: string;
  showOnHover?: boolean;
}

export const ProductCodeCopyButton: React.FC<ProductCodeCopyButtonProps> = ({
  code,
  onCopied,
  className = '',
  iconSizeClass = 'w-3.5 h-3.5',
  dataTestId,
  title,
  showOnHover = true,
}) => {
  const cleanCode = getCopyableProductCode(code);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!cleanCode) {
    return null;
  }

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const ok = await copyTextToClipboard(cleanCode);
    if (!ok) {
      return;
    }

    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1600);

    onCopied?.(cleanCode);
  };

  const stateClasses = copied
    ? 'opacity-100 pointer-events-auto text-emerald-600 bg-emerald-50'
    : showOnHover
      ? 'opacity-0 pointer-events-none group-hover/code:opacity-100 group-hover/code:pointer-events-auto group-focus-within/code:opacity-100 group-focus-within/code:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto text-blue-600 hover:text-[#14539E] hover:bg-blue-50/90'
      : 'opacity-100 pointer-events-auto text-blue-600 hover:text-[#14539E] hover:bg-blue-50/90';

  return (
    <button
      type="button"
      data-testid={dataTestId ?? `st-copy-code-${cleanCode}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => void handleCopy(e)}
      title={
        copied
          ? `Đã sao chép: ${cleanCode}`
          : title || `Sao chép mã hàng ${cleanCode}`
      }
      aria-label={`Sao chép mã hàng ${cleanCode}`}
      className={`inline-flex items-center justify-center w-5 h-5 rounded transition-all duration-150 cursor-pointer shrink-0 ${stateClasses} ${className}`}
    >
      {copied ? (
        <Check className={iconSizeClass} aria-hidden="true" />
      ) : (
        <Copy className={iconSizeClass} aria-hidden="true" />
      )}
    </button>
  );
};
