import test from 'node:test';
import assert from 'node:assert/strict';
import {
  copyTextToClipboard,
  getCopyableProductCode,
} from './clipboardUtils';

test('getCopyableProductCode normalizes valid codes and rejects placeholders', () => {
  assert.equal(getCopyableProductCode('  XDM-002  '), 'XDM-002');
  assert.equal(getCopyableProductCode(''), '');
  assert.equal(getCopyableProductCode('   '), '');
  assert.equal(getCopyableProductCode(null), '');
  assert.equal(getCopyableProductCode(undefined), '');
  assert.equal(getCopyableProductCode('—'), '');
  assert.equal(getCopyableProductCode('-'), '');
});

test('copyTextToClipboard returns false for empty input without touching navigator', async () => {
  const result = await copyTextToClipboard('   ');
  assert.equal(result, false);
});

test('copyTextToClipboard uses navigator.clipboard.writeText when available', async () => {
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'navigator'
  );
  let captured = '';

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (value: string) => {
          captured = value;
        },
      },
    },
  });

  try {
    const ok = await copyTextToClipboard('  XDM-002  ');
    assert.equal(ok, true);
    assert.equal(captured, 'XDM-002');
  } finally {
    if (originalNavigatorDescriptor) {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});

test('copyTextToClipboard falls back to document.execCommand when writeText rejects', async () => {
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'navigator'
  );
  const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'document'
  );

  let appendedNode: Record<string, unknown> | null = null;
  let removedNode: Record<string, unknown> | null = null;
  let execCommandCalledWith = '';
  let selectedText = '';

  const fakeTextarea: Record<string, unknown> = {
    value: '',
    style: {} as Record<string, string>,
    parentNode: null as unknown,
    setAttribute: () => {},
    focus: () => {},
    select: () => {
      selectedText = String(fakeTextarea.value ?? '');
    },
    setSelectionRange: () => {},
  };

  const fakeBody = {
    appendChild: (node: Record<string, unknown>) => {
      appendedNode = node;
      node.parentNode = fakeBody;
    },
    removeChild: (node: Record<string, unknown>) => {
      removedNode = node;
      node.parentNode = null;
    },
  };

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => {
          throw new Error('Clipboard blocked inside iframe');
        },
      },
    },
  });

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      body: fakeBody,
      activeElement: null,
      createElement: () => fakeTextarea,
      execCommand: (cmd: string) => {
        execCommandCalledWith = cmd;
        return cmd === 'copy';
      },
    },
  });

  try {
    const ok = await copyTextToClipboard('AB-123');
    assert.equal(ok, true);
    assert.equal(execCommandCalledWith, 'copy');
    assert.equal(selectedText, 'AB-123');
    assert.equal(appendedNode, fakeTextarea);
    assert.equal(removedNode, fakeTextarea);
  } finally {
    if (originalNavigatorDescriptor) {
      Object.defineProperty(globalThis, 'navigator', originalNavigatorDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
    if (originalDocumentDescriptor) {
      Object.defineProperty(globalThis, 'document', originalDocumentDescriptor);
    } else {
      delete (globalThis as Record<string, unknown>).document;
    }
  }
});
