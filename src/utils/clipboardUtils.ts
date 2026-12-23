export function getCopyableProductCode(
  rawCode: string | null | undefined
): string {
  const trimmed = (rawCode ?? '').trim();
  if (!trimmed || trimmed === '—' || trimmed === '-') {
    return '';
  }
  return trimmed;
}

export async function copyTextToClipboard(rawText: string): Promise<boolean> {
  const text = (rawText ?? '').trim();
  if (!text) {
    return false;
  }

  const nav =
    typeof globalThis !== 'undefined'
      ? (globalThis as { navigator?: Navigator }).navigator
      : undefined;

  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback for restricted iframe/headless contexts
    }
  }

  const doc =
    typeof globalThis !== 'undefined'
      ? (globalThis as { document?: Document }).document
      : undefined;

  if (!doc || !doc.body || typeof doc.createElement !== 'function') {
    return false;
  }

  const textarea = doc.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';

  const activeElement = doc.activeElement as HTMLElement | null | undefined;
  doc.body.appendChild(textarea);

  try {
    if (typeof textarea.focus === 'function') {
      textarea.focus();
    }
    if (typeof textarea.select === 'function') {
      textarea.select();
    }
    if (typeof textarea.setSelectionRange === 'function') {
      textarea.setSelectionRange(0, text.length);
    }
    if (typeof doc.execCommand === 'function') {
      return Boolean(doc.execCommand('copy'));
    }
    return false;
  } catch {
    return false;
  } finally {
    if (textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
    if (activeElement && typeof activeElement.focus === 'function') {
      try {
        activeElement.focus();
      } catch {
        // Ignore focus restoration errors
      }
    }
  }
}
