import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  HelpCircle,
  Loader2,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import {
  EffectiveR2StorageConfig,
  fetchR2StorageConfig,
  getEffectiveR2ConfigSync,
  getEnvR2StorageConfig,
  saveR2StorageConfig,
} from '../../services/externalImageStorage';

export interface R2StorageSettingsTabProps {
  onShowToast?: (message: string) => void;
}

export const R2StorageSettingsTab: React.FC<R2StorageSettingsTabProps> = ({
  onShowToast,
}) => {
  const [workerUrl, setWorkerUrl] = useState<string>('');
  const [uploadToken, setUploadToken] = useState<string>('');
  const [showToken, setShowToken] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [storageSource, setStorageSource] = useState<'supabase' | 'local'>(
    'local'
  );
  const [effectiveConfig, setEffectiveConfig] =
    useState<EffectiveR2StorageConfig>(() => getEffectiveR2ConfigSync());
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [showEndpointHelp, setShowEndpointHelp] = useState<boolean>(false);

  const envConfig = getEnvR2StorageConfig();
  const hasEnvDefaults = Boolean(envConfig.workerUrl && envConfig.uploadToken);

  const loadConfig = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchR2StorageConfig();
      setWorkerUrl(res.adminConfig.workerUrl);
      setUploadToken(res.adminConfig.uploadToken);
      setEffectiveConfig(res.effective);
      setStorageSource(res.source);
      setErrorMsg('');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setErrorMsg('');
    try {
      const res = await saveR2StorageConfig({
        workerUrl,
        uploadToken,
      });
      setWorkerUrl(res.adminConfig.workerUrl);
      setUploadToken(res.adminConfig.uploadToken);
      setEffectiveConfig(res.effective);
      setStorageSource(res.source);
      onShowToast?.(
        res.source === 'supabase'
          ? 'Đã lưu cấu hình Cloudflare R2 lên Supabase & trình duyệt.'
          : 'Đã lưu cấu hình Cloudflare R2 vào trình duyệt.'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể lưu cấu hình Cloudflare R2.';
      setErrorMsg(msg);
      onShowToast?.(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToEnv = async () => {
    setIsSaving(true);
    setErrorMsg('');
    try {
      const res = await saveR2StorageConfig({
        workerUrl: '',
        uploadToken: '',
      });
      setWorkerUrl('');
      setUploadToken('');
      setEffectiveConfig(res.effective);
      setStorageSource(res.source);
      onShowToast?.('Đã xóa cấu hình ghi đè — hệ thống dùng lại biến môi trường (.env).');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đặt lại cấu hình R2.';
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label="Cấu hình lưu trữ ảnh Cloudflare R2"
      data-testid="r2-storage-settings-tab"
      className="flex flex-col gap-3"
    >
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                Lưu trữ ảnh phiếu yêu cầu (Cloudflare R2)
              </h2>
              <p className="text-xs text-slate-500">
                Ảnh phiếu yêu cầu được nén tối đa 1600px (~150–250KB) rồi tải lên R2, chỉ lưu URL công khai trên Supabase.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {effectiveConfig.isConfigured ? (
              <span
                data-testid="r2-config-status-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {effectiveConfig.source === 'admin'
                    ? 'Đang dùng cấu hình Admin'
                    : 'Đang dùng biến môi trường (.env)'}
                </span>
              </span>
            ) : (
              <span
                data-testid="r2-config-status-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Chưa cấu hình Endpoint / Token</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
              <Database className="w-3 h-3" />
              <span>{storageSource === 'supabase' ? 'Supabase' : 'Cục bộ'}</span>
            </span>

            <div className="relative">
              <button
                type="button"
                data-testid="r2-endpoint-help-btn"
                aria-label="Hướng dẫn chuẩn giao tiếp Cloudflare R2 Worker Endpoint"
                aria-expanded={showEndpointHelp}
                onClick={() => setShowEndpointHelp((prev) => !prev)}
                className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                  showEndpointHelp
                    ? 'bg-[#14539E] text-white border-[#14539E]'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-[#14539E] hover:border-blue-200 hover:bg-blue-50'
                }`}
                title="Chuẩn giao tiếp Cloudflare R2 Worker Endpoint"
              >
                <HelpCircle className="w-4 h-4" />
              </button>

              {showEndpointHelp && (
                <div
                  role="dialog"
                  aria-label="Chuẩn giao tiếp Cloudflare R2 Worker Endpoint"
                  className="absolute right-0 mt-2 w-80 sm:w-96 z-30 p-3.5 rounded-xl bg-white border border-slate-200 shadow-xl text-xs text-slate-600 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                    <span className="font-bold text-slate-800">
                      Chuẩn giao tiếp Cloudflare R2 Worker Endpoint
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowEndpointHelp(false)}
                      aria-label="Đóng hướng dẫn"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="leading-relaxed">
                    Hệ thống gửi yêu cầu{' '}
                    <code className="font-mono text-[11px] bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 text-slate-800">
                      POST
                    </code>{' '}
                    dạng{' '}
                    <code className="font-mono text-[11px] bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 text-slate-800">
                      FormData (file, folder)
                    </code>{' '}
                    kèm header{' '}
                    <code className="font-mono text-[11px] bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 text-[#14539E]">
                      X-Upload-Token
                    </code>
                    . Worker lưu object vào bucket R2 và trả về JSON{' '}
                    <code className="font-mono text-[11px] bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200 text-emerald-700">
                      {'{ "url": "https://...r2.dev/..." }'}
                    </code>
                    .
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="r2-worker-url-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Cloudflare R2 Worker URL (VITE_R2_UPLOAD_WORKER_URL)
              </label>
              <input
                id="r2-worker-url-input"
                type="url"
                disabled={isLoading || isSaving}
                data-testid="r2-worker-url-input"
                value={workerUrl}
                onChange={(e) => setWorkerUrl(e.target.value)}
                placeholder={
                  envConfig.workerUrl
                    ? `Mặc định .env: ${envConfig.workerUrl}`
                    : 'https://your-r2-upload-worker.workers.dev/upload'
                }
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="r2-upload-token-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Upload Token — Header <code className="font-mono text-[#14539E]">X-Upload-Token</code>
              </label>
              <div className="relative flex items-center">
                <input
                  id="r2-upload-token-input"
                  type={showToken ? 'text' : 'password'}
                  disabled={isLoading || isSaving}
                  data-testid="r2-upload-token-input"
                  value={uploadToken}
                  onChange={(e) => setUploadToken(e.target.value)}
                  placeholder={
                    envConfig.uploadToken
                      ? 'Đang dùng token từ biến môi trường (.env)'
                      : 'Nhập X-Upload-Token bảo mật của Worker...'
                  }
                  className="w-full h-9 pl-3 pr-9 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#14539E] disabled:bg-slate-50"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((prev) => !prev)}
                  aria-label={showToken ? 'Ẩn Upload Token' : 'Hiện Upload Token'}
                  className="absolute right-2 p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showToken ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] text-slate-500">
              {hasEnvDefaults
                ? 'Biến môi trường (.env) đang được thiết lập. Nhập ô trên để ghi đè đổi bucket trực tiếp không cần sửa code.'
                : 'Để trống nếu dùng biến môi trường VITE_R2_UPLOAD_WORKER_URL & VITE_R2_UPLOAD_TOKEN.'}
            </div>

            <div className="flex items-center gap-2">
              {(workerUrl.trim() || uploadToken.trim()) && (
                <button
                  type="button"
                  disabled={isLoading || isSaving}
                  data-testid="r2-reset-env-btn"
                  onClick={() => void handleResetToEnv()}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Xóa ghi đè</span>
                </button>
              )}
              <button
                type="submit"
                disabled={isLoading || isSaving}
                data-testid="r2-save-config-btn"
                className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Lưu cấu hình R2</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
};
