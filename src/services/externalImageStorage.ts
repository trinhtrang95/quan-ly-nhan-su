import { overtimeSupabase } from '../utils/overtimeFormsService';

export const R2_STORAGE_CONFIG_STORAGE_KEY = 'hr_pro_r2_storage_config_v1';
export const R2_STORAGE_CONFIG_UPDATED_EVENT = 'hr-r2-storage-config-updated';
const R2_SETTINGS_SUPABASE_ID = 'r2_storage';

export interface R2StorageConfig {
  workerUrl: string;
  uploadToken: string;
  updatedAt?: string;
}

export interface EffectiveR2StorageConfig extends R2StorageConfig {
  source: 'admin' | 'env' | 'unconfigured';
  isConfigured: boolean;
}

export interface CompressedR2ImageResult {
  file: File;
  sizeKB: number;
  originalSizeKB: number;
  width: number;
  height: number;
  mimeType: string;
}

export interface R2CompressionOptions {
  maxWidth?: number;
  quality?: number;
  targetMaxBytes?: number;
  preferredMimeType?: 'image/webp' | 'image/jpeg';
}

export interface R2UploadOptions {
  folder?: string;
  compression?: R2CompressionOptions;
  configOverride?: Partial<R2StorageConfig>;
  fetchFn?: typeof fetch;
  compressFn?: (
    file: File,
    options?: R2CompressionOptions
  ) => Promise<CompressedR2ImageResult>;
}

export interface R2UploadResult {
  url: string;
  compressedSizeKB: number;
  originalSizeKB: number;
  width: number;
  height: number;
}

function readEnvVar(key: string): string {
  if (typeof process !== 'undefined' && process.env && process.env[key]) {
    return String(process.env[key]).trim();
  }
  if (
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    (import.meta.env as Record<string, string | undefined>)[key]
  ) {
    return String(
      (import.meta.env as Record<string, string | undefined>)[key] || ''
    ).trim();
  }
  return '';
}

export function getEnvR2StorageConfig(): R2StorageConfig {
  return {
    workerUrl: readEnvVar('VITE_R2_UPLOAD_WORKER_URL'),
    uploadToken: readEnvVar('VITE_R2_UPLOAD_TOKEN'),
  };
}

export function isValidHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidPublicImageUrl(raw: unknown): raw is string {
  if (!isValidHttpUrl(raw)) return false;
  const lower = raw.trim().toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('javascript:')) {
    return false;
  }
  return true;
}

export function sanitizePublicImageUrl(raw: unknown): string | null {
  if (!isValidPublicImageUrl(raw)) return null;
  return raw.trim();
}

export function computeResizeDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number = 1600
): { width: number; height: number } {
  const safeMax = Math.max(1, Math.round(maxWidth));
  const w = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : safeMax;
  const h = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : safeMax;
  if (w <= safeMax) {
    return {
      width: Math.max(1, Math.round(w)),
      height: Math.max(1, Math.round(h)),
    };
  }
  return {
    width: safeMax,
    height: Math.max(1, Math.round((h * safeMax) / w)),
  };
}

export function resolveEffectiveR2Config(
  adminConfig?: Partial<R2StorageConfig> | null,
  envConfig: R2StorageConfig = getEnvR2StorageConfig()
): EffectiveR2StorageConfig {
  const adminUrl = (adminConfig?.workerUrl || '').trim();
  const adminToken = (adminConfig?.uploadToken || '').trim();
  const envUrl = (envConfig.workerUrl || '').trim();
  const envToken = (envConfig.uploadToken || '').trim();

  const workerUrl = adminUrl || envUrl;
  const uploadToken = adminToken || envToken;
  const source: EffectiveR2StorageConfig['source'] =
    adminUrl || adminToken
      ? 'admin'
      : envUrl || envToken
      ? 'env'
      : 'unconfigured';

  return {
    workerUrl,
    uploadToken,
    updatedAt: adminConfig?.updatedAt,
    source,
    isConfigured: isValidHttpUrl(workerUrl) && Boolean(uploadToken),
  };
}

export function readLocalR2StorageConfig(): R2StorageConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { workerUrl: '', uploadToken: '' };
  }
  try {
    const raw = window.localStorage.getItem(R2_STORAGE_CONFIG_STORAGE_KEY);
    if (!raw) return { workerUrl: '', uploadToken: '' };
    const parsed = JSON.parse(raw) as Partial<R2StorageConfig>;
    return {
      workerUrl: typeof parsed?.workerUrl === 'string' ? parsed.workerUrl.trim() : '',
      uploadToken:
        typeof parsed?.uploadToken === 'string' ? parsed.uploadToken.trim() : '',
      updatedAt:
        typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return { workerUrl: '', uploadToken: '' };
  }
}

export function writeLocalR2StorageConfig(config: R2StorageConfig): R2StorageConfig {
  const clean: R2StorageConfig = {
    workerUrl: config.workerUrl.trim(),
    uploadToken: config.uploadToken.trim(),
    updatedAt: config.updatedAt || new Date().toISOString(),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(
        R2_STORAGE_CONFIG_STORAGE_KEY,
        JSON.stringify(clean)
      );
      window.dispatchEvent(
        new CustomEvent(R2_STORAGE_CONFIG_UPDATED_EVENT, { detail: clean })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function getEffectiveR2ConfigSync(): EffectiveR2StorageConfig {
  return resolveEffectiveR2Config(readLocalR2StorageConfig(), getEnvR2StorageConfig());
}

export async function fetchR2StorageConfig(): Promise<{
  adminConfig: R2StorageConfig;
  effective: EffectiveR2StorageConfig;
  source: 'supabase' | 'local';
}> {
  const local = readLocalR2StorageConfig();
  try {
    const rows = await overtimeSupabase.request<
      Array<{ id: string; providers?: unknown; updated_at?: string | null }>
    >(`ai_settings?id=eq.${R2_SETTINGS_SUPABASE_ID}&select=*&limit=1`);
    if (Array.isArray(rows) && rows.length > 0) {
      const providers =
        rows[0]?.providers && typeof rows[0].providers === 'object'
          ? (rows[0].providers as Record<string, unknown>)
          : {};
      const remote: R2StorageConfig = {
        workerUrl:
          typeof providers.workerUrl === 'string'
            ? providers.workerUrl.trim()
            : '',
        uploadToken:
          typeof providers.uploadToken === 'string'
            ? providers.uploadToken.trim()
            : '',
        updatedAt:
          typeof rows[0]?.updated_at === 'string'
            ? rows[0].updated_at
            : undefined,
      };
      writeLocalR2StorageConfig(remote);
      return {
        adminConfig: remote,
        effective: resolveEffectiveR2Config(remote, getEnvR2StorageConfig()),
        source: 'supabase',
      };
    }
  } catch {
    // fallback gracefully to local + env
  }
  return {
    adminConfig: local,
    effective: resolveEffectiveR2Config(local, getEnvR2StorageConfig()),
    source: 'local',
  };
}

export async function saveR2StorageConfig(
  input: R2StorageConfig
): Promise<{
  adminConfig: R2StorageConfig;
  effective: EffectiveR2StorageConfig;
  source: 'supabase' | 'local';
}> {
  const workerUrl = input.workerUrl.trim();
  const uploadToken = input.uploadToken.trim();
  if (workerUrl && !isValidHttpUrl(workerUrl)) {
    throw new Error(
      'Worker URL không hợp lệ. Vui lòng nhập URL bắt đầu bằng https:// hoặc http://'
    );
  }
  const nowIso = new Date().toISOString();
  const savedLocal = writeLocalR2StorageConfig({
    workerUrl,
    uploadToken,
    updatedAt: nowIso,
  });

  try {
    const providersPayload = {
      workerUrl: savedLocal.workerUrl,
      uploadToken: savedLocal.uploadToken,
    };
    await overtimeSupabase.request('ai_settings?on_conflict=id&select=*', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify({
        id: R2_SETTINGS_SUPABASE_ID,
        providers: providersPayload,
        usage_stats: {},
        updated_at: nowIso,
      }),
    });
    return {
      adminConfig: savedLocal,
      effective: resolveEffectiveR2Config(savedLocal, getEnvR2StorageConfig()),
      source: 'supabase',
    };
  } catch {
    return {
      adminConfig: savedLocal,
      effective: resolveEffectiveR2Config(savedLocal, getEnvR2StorageConfig()),
      source: 'local',
    };
  }
}

export function extractR2UrlFromResponse(rawBody: string): string {
  const trimmed = (rawBody || '').trim();
  if (!trimmed) {
    throw new Error('Cloudflare R2 Worker không trả về đường dẫn ảnh.');
  }
  if (isValidPublicImageUrl(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const nestedData =
      parsed.data && typeof parsed.data === 'object'
        ? (parsed.data as Record<string, unknown>)
        : null;
    const nestedResult =
      parsed.result && typeof parsed.result === 'object'
        ? (parsed.result as Record<string, unknown>)
        : null;
    const candidates = [
      parsed.url,
      parsed.publicUrl,
      parsed.imageUrl,
      parsed.fileUrl,
      nestedData?.url,
      nestedData?.publicUrl,
      nestedResult?.url,
      nestedResult?.publicUrl,
    ];
    for (const candidate of candidates) {
      if (isValidPublicImageUrl(candidate)) {
        return candidate.trim();
      }
    }
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      throw new Error(parsed.error.trim());
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('JSON')) {
      throw err;
    }
  }
  throw new Error(
    'Phản hồi từ Cloudflare R2 Worker không chứa đường dẫn ảnh công khai hợp lệ (https://...).'
  );
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function loadHtmlImageFromObjectUrl(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Không thể đọc dữ liệu ảnh. Vui lòng chọn ảnh khác.'));
    img.src = objectUrl;
  });
}

export async function compressImageForR2(
  file: File,
  options: R2CompressionOptions = {}
): Promise<CompressedR2ImageResult> {
  if (!file) {
    throw new Error('Chưa chọn tệp ảnh để tải lên.');
  }
  const hasImageType = file.type.startsWith('image/');
  const hasImageExt = /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(
    file.name || ''
  );
  if (!hasImageType && !hasImageExt) {
    throw new Error('Chỉ hỗ trợ định dạng tệp ảnh (PNG, JPG, WebP...).');
  }

  const maxWidth = options.maxWidth ?? 1600;
  const initialQuality = options.quality ?? 0.8;
  const targetMaxBytes = options.targetMaxBytes ?? 250 * 1024;
  const preferredMime = options.preferredMimeType ?? 'image/jpeg';
  const originalSizeKB = Math.max(1, Math.round(file.size / 1024));

  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ nén ảnh trực tiếp.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImageFromObjectUrl(objectUrl);
    const { width, height } = computeResizeDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxWidth
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Không thể khởi tạo Canvas để nén ảnh.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let chosenMime: 'image/webp' | 'image/jpeg' = preferredMime;
    let blob = await canvasToBlob(canvas, chosenMime, initialQuality);

    if (!blob || (chosenMime === 'image/webp' && blob.type !== 'image/webp')) {
      chosenMime = 'image/jpeg';
      blob = await canvasToBlob(canvas, chosenMime, initialQuality);
    }

    if (blob && blob.size > targetMaxBytes) {
      for (const q of [0.72, 0.64, 0.56]) {
        const nextBlob = await canvasToBlob(canvas, chosenMime, q);
        if (nextBlob && nextBlob.size < blob.size) {
          blob = nextBlob;
        }
        if (blob && blob.size <= targetMaxBytes) break;
      }
    }

    if (!blob) {
      throw new Error('Không thể nén ảnh trên trình duyệt.');
    }

    const ext = chosenMime === 'image/webp' ? 'webp' : 'jpg';
    const rawBase = (file.name || 'phieu_yeu_cau')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 48);
    const safeName = `${rawBase || 'phieu_yeu_cau'}.${ext}`;

    const compressedFile = new File([blob], safeName, {
      type: chosenMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      sizeKB: Math.max(1, Math.round(compressedFile.size / 1024)),
      originalSizeKB,
      width,
      height,
      mimeType: chosenMime,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadImageToCloudflareR2(
  file: File,
  options: R2UploadOptions = {}
): Promise<R2UploadResult> {
  const effective = options.configOverride
    ? resolveEffectiveR2Config(options.configOverride, getEnvR2StorageConfig())
    : (await fetchR2StorageConfig()).effective;

  if (!effective.workerUrl || !isValidHttpUrl(effective.workerUrl)) {
    throw new Error(
      'Chưa cấu hình Cloudflare R2 Worker URL. Vui lòng vào Hệ thống / Cài đặt → Lưu trữ ảnh R2 để thiết lập.'
    );
  }
  if (!effective.uploadToken) {
    throw new Error(
      'Chưa cấu hình Upload Token (X-Upload-Token) cho Cloudflare R2. Vui lòng vào Hệ thống / Cài đặt → Lưu trữ ảnh R2 để thiết lập.'
    );
  }

  const compressFn = options.compressFn || compressImageForR2;
  const compressed = await compressFn(file, options.compression);

  const formData = new FormData();
  formData.append('file', compressed.file, compressed.file.name);
  formData.append('folder', options.folder || 'st-change-requests');

  const fetchImpl = options.fetchFn || fetch;
  const response = await fetchImpl(effective.workerUrl, {
    method: 'POST',
    headers: {
      'X-Upload-Token': effective.uploadToken,
    },
    body: formData,
  });

  const responseText = await response.text();
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'Xác thực Upload Token Cloudflare R2 thất bại (401/403). Vui lòng kiểm tra lại X-Upload-Token trong Cài đặt.'
      );
    }
    throw new Error(
      `Tải ảnh lên Cloudflare R2 thất bại (HTTP ${response.status}): ${
        responseText.slice(0, 140) || response.statusText
      }`
    );
  }

  const publicUrl = extractR2UrlFromResponse(responseText);
  return {
    url: publicUrl,
    compressedSizeKB: compressed.sizeKB,
    originalSizeKB: compressed.originalSizeKB,
    width: compressed.width,
    height: compressed.height,
  };
}

export const MAX_R2_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15MB

export function isPdfAttachmentFile(file: Pick<File, 'name' | 'type'>): boolean {
  return (
    file.type === 'application/pdf' || /\.pdf$/i.test((file.name || '').trim())
  );
}

export function isImageAttachmentFile(file: Pick<File, 'name' | 'type'>): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp)$/i.test((file.name || '').trim())
  );
}

export async function uploadAttachmentToCloudflareR2(
  file: File,
  options: R2UploadOptions = {}
): Promise<R2UploadResult & { isPdf: boolean }> {
  if (!file) {
    throw new Error('Chưa chọn tệp PDF hoặc ảnh để tải lên.');
  }

  const isPdf = isPdfAttachmentFile(file);
  const isImage = isImageAttachmentFile(file);
  if (!isPdf && !isImage) {
    throw new Error('Chỉ hỗ trợ định dạng tệp PDF (.pdf) hoặc Ảnh (.png, .jpg, .webp).');
  }

  if (file.size > MAX_R2_ATTACHMENT_BYTES) {
    throw new Error(
      'Dung lượng tệp vượt quá giới hạn 15MB. Vui lòng chọn tệp nhẹ hơn.'
    );
  }

  if (isImage) {
    const imgRes = await uploadImageToCloudflareR2(file, {
      ...options,
      folder: options.folder || 'st-customer-quotes',
    });
    return { ...imgRes, isPdf: false };
  }

  const effective = options.configOverride
    ? resolveEffectiveR2Config(options.configOverride, getEnvR2StorageConfig())
    : (await fetchR2StorageConfig()).effective;

  if (!effective.workerUrl || !isValidHttpUrl(effective.workerUrl)) {
    throw new Error(
      'Chưa cấu hình Cloudflare R2 Worker URL. Vui lòng vào Hệ thống / Cài đặt → Lưu trữ ảnh R2 để thiết lập.'
    );
  }
  if (!effective.uploadToken) {
    throw new Error(
      'Chưa cấu hình Upload Token (X-Upload-Token) cho Cloudflare R2. Vui lòng vào Hệ thống / Cài đặt → Lưu trữ ảnh R2 để thiết lập.'
    );
  }

  const originalSizeKB = Math.max(1, Math.round(file.size / 1024));
  const formData = new FormData();
  formData.append('file', file, file.name);
  formData.append('folder', options.folder || 'st-customer-quotes');

  const fetchImpl = options.fetchFn || fetch;
  const response = await fetchImpl(effective.workerUrl, {
    method: 'POST',
    headers: {
      'X-Upload-Token': effective.uploadToken,
    },
    body: formData,
  });

  const responseText = await response.text();
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'Xác thực Upload Token Cloudflare R2 thất bại (401/403). Vui lòng kiểm tra lại X-Upload-Token trong Cài đặt.'
      );
    }
    throw new Error(
      `Tải tệp PDF lên Cloudflare R2 thất bại (HTTP ${response.status}): ${
        responseText.slice(0, 140) || response.statusText
      }`
    );
  }

  const publicUrl = extractR2UrlFromResponse(responseText);
  return {
    url: publicUrl,
    compressedSizeKB: originalSizeKB,
    originalSizeKB,
    width: 0,
    height: 0,
    isPdf: true,
  };
}

