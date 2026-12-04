import test from 'node:test';
import assert from 'node:assert/strict';
import { Employee } from '../types/hr';
import { parseOvertimeScheduleImage } from './overtimeImageService';

const MOCK_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    employeeCode: 'TS001',
    fullName: 'Nguyễn Văn An',
    dob: '1995-01-01',
    gender: 'Nam',
    cccd: '001095000001',
    phone: '0901000001',
    address: 'Hà Nội',
    department: 'AUTO 1',
    position: 'Kỹ thuật viên',
    joinDate: '2022-01-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
  },
  {
    id: 'emp-2',
    employeeCode: 'TS002',
    fullName: 'Nguyễn Bảo Nghi',
    dob: '1996-05-05',
    gender: 'Nữ',
    cccd: '001096000002',
    phone: '0901000002',
    address: 'Hà Nội',
    department: 'PE',
    position: 'Nhân viên',
    joinDate: '2022-02-01',
    standardAnnualLeave: 12,
    status: 'Đang làm việc',
    avatarUrl: '',
  },
];

test('parseOvertimeScheduleImage throws clear error when no vision provider key is configured and never calls /api/ai/vision-parse', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calledUrls.push(url);
    if (url.includes('/rest/v1/ai_settings')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected network call: ${url}`);
  }) as typeof fetch;

  const prevViteKey = process.env.VITE_GEMINI_API_KEY;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.VITE_GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    await assert.rejects(
      () =>
        parseOvertimeScheduleImage({
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/png',
          employees: MOCK_EMPLOYEES,
          defaultDate: '2026-11-28',
        }),
      /Chưa có nhà cung cấp AI đọc ảnh nào khả dụng/
    );
    assert.equal(
      calledUrls.some((u) => u.includes('/api/ai/vision-parse')),
      false
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevViteKey !== undefined) process.env.VITE_GEMINI_API_KEY = prevViteKey;
    if (prevGeminiKey !== undefined) process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

test('parseOvertimeScheduleImage calls Google Gemini Vision REST directly with inlineData and responseMimeType json without /api/ai/vision-parse', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  let capturedBody: {
    contents?: Array<{
      parts?: Array<{
        inlineData?: { mimeType?: string; data?: string };
        text?: string;
      }>;
    }>;
    generationConfig?: { responseMimeType?: string };
  } = {};

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calledUrls.push(url);

    if (url.includes('/rest/v1/ai_settings')) {
      if ((init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'default',
              providers: {
                gemini: {
                  enabled: true,
                  apiKey: 'AIzaDirectKey1',
                  visionModel: 'gemini-2.5-flash',
                },
              },
              usage_stats: {},
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (
      url ===
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIzaDirectKey1'
    ) {
      capturedBody = JSON.parse(String(init?.body || '{}')) as typeof capturedBody;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      overtimeDate: '2026-12-03',
                      startTime: '16:10',
                      endTime: '18:10',
                      reasonVi: '- Kiểm tra line 1\n- Vệ sinh máy',
                      reasonKr: '- 1라인 점검\n- 설비 청소',
                      employees: [
                        {
                          employeeId: 'emp-1',
                          fullName: 'Nguyễn Văn An',
                          startTime: '16:10',
                          endTime: '18:10',
                          note: 'Tăng ca',
                        },
                        {
                          employeeId: 'emp-2',
                          fullName: 'Nguyễn Bảo Nghi',
                          startTime: '16:10',
                          endTime: '18:10',
                          note: '',
                        },
                        {
                          fullName: 'Trần Văn Nghỉ',
                          note: 'Nghỉ PN',
                        },
                        {
                          fullName: 'Lê Thị Full',
                          note: 'Full Time',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const result = await parseOvertimeScheduleImage({
      imageBase64: 'data:image/png;base64,ZmFrZQ==',
      mimeType: 'image/png',
      employees: MOCK_EMPLOYEES,
      defaultDate: '2026-12-03',
    });

    assert.equal(
      calledUrls.some((u) => u.includes('/api/ai/vision-parse')),
      false
    );
    assert.equal(
      calledUrls.some((u) => u.includes('/api/overtime/parse-schedule-image')),
      false
    );
    assert.ok(
      calledUrls.includes(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=AIzaDirectKey1'
      )
    );
    assert.equal(
      capturedBody.generationConfig?.responseMimeType,
      'application/json'
    );
    assert.deepEqual(capturedBody.contents?.[0]?.parts?.[0]?.inlineData, {
      mimeType: 'image/png',
      data: 'ZmFrZQ==',
    });

    assert.equal(result.providerUsed, 'gemini');
    assert.equal(result.modelUsed, 'Gemini (gemini-2.5-flash)');
    assert.equal(result.blocks.length, 1);
    assert.equal(result.blocks[0].overtimeDate, '2026-12-03');
    assert.equal(result.blocks[0].reasonVi, '- Kiểm tra line 1\n- Vệ sinh máy');
    assert.deepEqual(
      result.blocks[0].matchedParticipants.map((p) => p.rawName),
      ['Nguyễn Văn An', 'Nguyễn Bảo Nghi']
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('parseOvertimeScheduleImage uses VITE_GEMINI_API_KEY and rotates Gemini keys on 429/503 before falling back to Mistral', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  const prevViteKey = process.env.VITE_GEMINI_API_KEY;
  process.env.VITE_GEMINI_API_KEY = 'AIzaViteFallbackKey';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calledUrls.push(url);

    if (url.includes('/rest/v1/ai_settings')) {
      if ((init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'default',
              providers: {
                gemini: {
                  enabled: true,
                  apiKey: 'AIzaKey1',
                  visionModel: 'gemini-2.5-flash',
                },
                mistral: {
                  enabled: true,
                  apiKey: 'mis-test-key',
                },
              },
              usage_stats: {},
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('key=AIzaKey1')) {
      return new Response(
        JSON.stringify({ error: { message: 'Resource exhausted' } }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('key=AIzaViteFallbackKey')) {
      return new Response(
        JSON.stringify({ error: { message: 'Service unavailable' } }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url === 'https://api.mistral.ai/v1/chat/completions') {
      return new Response(
        JSON.stringify({
          model: 'pixtral-12b-2409',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  blocks: [
                    {
                      overtimeDate: '2026-11-28',
                      reasonVi: 'Kiểm tra hàng gấp',
                      reasonKr: '긴급 제품 검사',
                      startTime: '16:10',
                      endTime: '18:10',
                      matchedParticipants: [
                        {
                          employeeId: 'emp-1',
                          rawName: 'Nguyễn Văn An',
                          startTime: '16:10',
                          endTime: '18:10',
                        },
                      ],
                      unmatchedNames: [],
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const result = await parseOvertimeScheduleImage({
      imageBase64: 'ZmFrZQ==',
      mimeType: 'image/png',
      employees: MOCK_EMPLOYEES,
      defaultDate: '2026-11-28',
    });

    assert.equal(
      calledUrls.some((u) => u.includes('/api/ai/vision-parse')),
      false
    );
    assert.ok(calledUrls.some((u) => u.includes('key=AIzaKey1')));
    assert.ok(calledUrls.some((u) => u.includes('key=AIzaViteFallbackKey')));
    assert.ok(calledUrls.includes('https://api.mistral.ai/v1/chat/completions'));
    assert.equal(result.providerUsed, 'mistral');
    assert.equal(result.modelUsed, 'Mistral (pixtral-12b-2409)');
    assert.equal(result.blocks.length, 1);
    assert.equal(result.blocks[0].reasonVi, 'Kiểm tra hàng gấp');
  } finally {
    globalThis.fetch = originalFetch;
    if (prevViteKey !== undefined) {
      process.env.VITE_GEMINI_API_KEY = prevViteKey;
    } else {
      delete process.env.VITE_GEMINI_API_KEY;
    }
  }
});

test('parseOvertimeScheduleImage rotates from failing Gemini key 1 to working Gemini key 2 directly in browser', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calledUrls.push(url);

    if (url.includes('/rest/v1/ai_settings')) {
      if ((init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'default',
              providers: {
                gemini: {
                  enabled: true,
                  apiKey: 'AIzaFirstKey\nAIzaSecondKey',
                  visionModel: 'gemini-2.5-flash',
                },
              },
              usage_stats: {},
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('key=AIzaFirstKey')) {
      return new Response(JSON.stringify({ error: { message: 'Quota 429' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('key=AIzaSecondKey')) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      blocks: [
                        {
                          overtimeDate: '2026-12-03',
                          reasonVi: 'Sửa jig line 2',
                          reasonKr: '2라인 지그 수리',
                          startTime: '16:10',
                          endTime: '20:10',
                          matchedParticipants: [
                            {
                              employeeId: 'emp-1',
                              rawName: 'Nguyễn Văn An',
                              startTime: '16:10',
                              endTime: '20:10',
                            },
                          ],
                          unmatchedNames: [],
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const result = await parseOvertimeScheduleImage({
      imageBase64: 'ZmFrZQ==',
      mimeType: 'image/png',
      employees: MOCK_EMPLOYEES,
      defaultDate: '2026-12-03',
    });

    assert.equal(
      calledUrls.some((u) => u.includes('/api/ai/vision-parse')),
      false
    );
    assert.equal(result.providerUsed, 'gemini');
    assert.equal(result.blocks[0].reasonVi, 'Sửa jig line 2');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('parseOvertimeScheduleImage reports direct Gemini API error cleanly without referencing /api/ai/vision-parse', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/rest/v1/ai_settings')) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      return new Response(
        JSON.stringify({ error: { message: 'API key not valid' } }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        parseOvertimeScheduleImage({
          imageBase64: 'ZmFrZQ==',
          mimeType: 'image/png',
          employees: MOCK_EMPLOYEES,
          defaultDate: '2026-11-28',
          apiKeyOverride: 'AIzaTestOnlyGeminiKey',
        }),
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        assert.match(msg, /Không thể phân tích ảnh qua Gemini \(403\)/);
        assert.equal(msg.includes('/api/ai/vision-parse'), false);
        return true;
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('translateLinesWithAiRouting falls back to Groq browser CORS when /api/ai/translate returns 404', async () => {
  const { translateLinesWithAiRouting } = await import('./aiSettingsService');
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/rest/v1/ai_settings')) {
      if ((init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'default',
              providers: {
                groq: { enabled: true, apiKey: 'gsk_test_key' },
              },
              usage_stats: {},
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('/api/ai/translate')) {
      return new Response('Not Found', { status: 404 });
    }

    if (url === 'https://api.groq.com/openai/v1/chat/completions') {
      return new Response(
        JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          choices: [
            {
              message: {
                content: JSON.stringify({ translations: ['설비 점검'] }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  }) as typeof fetch;

  try {
    const res = await translateLinesWithAiRouting(['Kiểm tra thiết bị']);
    assert.ok(res);
    assert.equal(res.providerUsed, 'groq');
    assert.deepEqual(res.translations, ['설비 점검']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
