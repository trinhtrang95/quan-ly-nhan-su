import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_R2_ATTACHMENT_BYTES,
  computeResizeDimensions,
  extractR2UrlFromResponse,
  isValidHttpUrl,
  isValidPublicImageUrl,
  resolveEffectiveR2Config,
  sanitizePublicImageUrl,
  uploadAttachmentToCloudflareR2,
  uploadImageToCloudflareR2,
} from './externalImageStorage';

describe('externalImageStorage pure helpers', () => {
  it('computes resize dimensions keeping aspect ratio within 1600px max width', () => {
    assert.deepEqual(computeResizeDimensions(3200, 2400, 1600), {
      width: 1600,
      height: 1200,
    });
    assert.deepEqual(computeResizeDimensions(1200, 900, 1600), {
      width: 1200,
      height: 900,
    });
    assert.deepEqual(computeResizeDimensions(4000, 1000, 1600), {
      width: 1600,
      height: 400,
    });
  });

  it('validates public HTTP(S) image URLs and blocks data/javascript schemes', () => {
    assert.equal(
      isValidPublicImageUrl('https://pub-123.r2.dev/st-change-requests/slip.jpg'),
      true
    );
    assert.equal(isValidHttpUrl('https://upload.example.com/r2'), true);
    assert.equal(isValidPublicImageUrl('data:image/jpeg;base64,/9j/4AAQ'), false);
    assert.equal(isValidPublicImageUrl('javascript:alert(1)'), false);
    assert.equal(isValidPublicImageUrl(''), false);
    assert.equal(
      sanitizePublicImageUrl('  https://cdn.example.com/a.webp  '),
      'https://cdn.example.com/a.webp'
    );
    assert.equal(sanitizePublicImageUrl('data:image/png;base64,AAA'), null);
  });

  it('extracts public URL from JSON or plain text worker responses', () => {
    assert.equal(
      extractR2UrlFromResponse(
        JSON.stringify({ url: 'https://pub-abc.r2.dev/phieu-01.jpg' })
      ),
      'https://pub-abc.r2.dev/phieu-01.jpg'
    );
    assert.equal(
      extractR2UrlFromResponse(
        JSON.stringify({ data: { publicUrl: 'https://img.company.vn/r2/123.webp' } })
      ),
      'https://img.company.vn/r2/123.webp'
    );
    assert.equal(
      extractR2UrlFromResponse('https://pub-abc.r2.dev/direct.jpg'),
      'https://pub-abc.r2.dev/direct.jpg'
    );
    assert.throws(() =>
      extractR2UrlFromResponse(JSON.stringify({ url: 'data:image/jpeg;base64,ABC' }))
    );
    assert.throws(() => extractR2UrlFromResponse(''));
  });

  it('resolves Admin config overrides over environment variables cleanly', () => {
    const fromEnv = resolveEffectiveR2Config(
      { workerUrl: '', uploadToken: '' },
      { workerUrl: 'https://env-worker.workers.dev', uploadToken: 'env-tok' }
    );
    assert.equal(fromEnv.source, 'env');
    assert.equal(fromEnv.isConfigured, true);
    assert.equal(fromEnv.workerUrl, 'https://env-worker.workers.dev');

    const fromAdmin = resolveEffectiveR2Config(
      { workerUrl: 'https://admin-worker.workers.dev', uploadToken: 'admin-tok' },
      { workerUrl: 'https://env-worker.workers.dev', uploadToken: 'env-tok' }
    );
    assert.equal(fromAdmin.source, 'admin');
    assert.equal(fromAdmin.workerUrl, 'https://admin-worker.workers.dev');
    assert.equal(fromAdmin.uploadToken, 'admin-tok');

    const unconfigured = resolveEffectiveR2Config(
      { workerUrl: '', uploadToken: '' },
      { workerUrl: '', uploadToken: '' }
    );
    assert.equal(unconfigured.source, 'unconfigured');
    assert.equal(unconfigured.isConfigured, false);
  });

  it('uploads compressed file via POST FormData with X-Upload-Token header', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({ url: 'https://pub-test.r2.dev/st/phieu_01.jpg' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const dummyInput = new File([new Uint8Array([1, 2, 3])], 'slip.png', {
      type: 'image/png',
    });
    const dummyCompressed = new File([new Uint8Array([4, 5])], 'slip.jpg', {
      type: 'image/jpeg',
    });

    const result = await uploadImageToCloudflareR2(dummyInput, {
      folder: 'st-change-requests',
      configOverride: {
        workerUrl: 'https://r2-worker.example.com/upload',
        uploadToken: 'test-upload-token',
      },
      fetchFn: fakeFetch,
      compressFn: async () => ({
        file: dummyCompressed,
        sizeKB: 180,
        originalSizeKB: 2400,
        width: 1600,
        height: 1200,
        mimeType: 'image/jpeg',
      }),
    });

    assert.equal(capturedUrl, 'https://r2-worker.example.com/upload');
    assert.equal(capturedInit?.method, 'POST');
    assert.equal(
      (capturedInit?.headers as Record<string, string>)['X-Upload-Token'],
      'test-upload-token'
    );
    assert.ok(capturedInit?.body instanceof FormData);
    assert.equal(result.url, 'https://pub-test.r2.dev/st/phieu_01.jpg');
    assert.equal(result.compressedSizeKB, 180);
  });

  it('uploads PDF attachments <= 15MB directly via POST FormData and rejects oversized or unsupported files', async () => {
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({ url: 'https://pub-test.r2.dev/st-customer-quotes/quote.pdf' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const validPdf = new File([new Uint8Array([37, 80, 68, 70])], 'quote.pdf', {
      type: 'application/pdf',
    });

    const pdfResult = await uploadAttachmentToCloudflareR2(validPdf, {
      folder: 'st-customer-quotes',
      configOverride: {
        workerUrl: 'https://r2-worker.example.com/upload',
        uploadToken: 'pdf-tok',
      },
      fetchFn: fakeFetch,
    });

    assert.equal(capturedUrl, 'https://r2-worker.example.com/upload');
    assert.equal(capturedInit?.method, 'POST');
    assert.equal(
      (capturedInit?.headers as Record<string, string>)['X-Upload-Token'],
      'pdf-tok'
    );
    assert.ok(capturedInit?.body instanceof FormData);
    assert.equal(
      pdfResult.url,
      'https://pub-test.r2.dev/st-customer-quotes/quote.pdf'
    );
    assert.equal(pdfResult.isPdf, true);

    const oversizedPdf = new File(
      [new Uint8Array(MAX_R2_ATTACHMENT_BYTES + 1)],
      'too-big.pdf',
      { type: 'application/pdf' }
    );
    await assert.rejects(
      () =>
        uploadAttachmentToCloudflareR2(oversizedPdf, {
          folder: 'st-customer-quotes',
          configOverride: {
            workerUrl: 'https://r2-worker.example.com/upload',
            uploadToken: 'pdf-tok',
          },
          fetchFn: fakeFetch,
        }),
      /15MB/
    );

    const badExtFile = new File([new Uint8Array([1, 2])], 'malware.exe', {
      type: 'application/octet-stream',
    });
    await assert.rejects(
      () =>
        uploadAttachmentToCloudflareR2(badExtFile, {
          folder: 'st-customer-quotes',
          configOverride: {
            workerUrl: 'https://r2-worker.example.com/upload',
            uploadToken: 'pdf-tok',
          },
          fetchFn: fakeFetch,
        }),
      /PDF|ảnh/i
    );
  });
});

