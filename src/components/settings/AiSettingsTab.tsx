import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Database,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Maximize2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import {
  AI_PROVIDERS_META,
  AiProviderConfig,
  AiProviderId,
  AiSettingsState,
  createDefaultAiSettings,
  fetchAiSettings,
  fetchServerAiStatus,
  getProviderQuotaStatus,
  parseMultiLineApiKeys,
  resetProviderUsageCounters,
  resolveClientViteGeminiKey,
  saveAiSettings,
  SUPABASE_AI_SETTINGS_SQL,
} from '../../services/aiSettingsService';
import { subscribeToSyncDomain } from '../../hooks/useGlobalRealtimeSync';
import { formatNumberVN } from '../../utils/errorAndSecurityService';

interface AiSettingsTabProps {
  onShowToast?: (message: string) => void;
}

const PROVIDER_DISPLAY_ORDER: AiProviderId[] = [
  'gemini',
  'groq',
  'mistral',
  'openrouter',
  'deepl',
];

const PROGRESS_WIDTH_CLASSES = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-[50%]',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-[75%]',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

const UI_MODEL_OPTIONS: Record<
  Exclude<AiProviderId, 'deepl'>,
  { vision: string[]; text: string[] }
> = {
  gemini: {
    vision: [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.5-flash-lite',
    ],
    text: [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.5-pro',
    ],
  },
  groq: {
    vision: [
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'meta-llama/llama-4-maverick-17b-128e-instruct',
    ],
    text: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  },
  mistral: {
    vision: ['pixtral-12b-2409', 'pixtral-large-latest'],
    text: ['mistral-small-latest', 'open-mistral-nemo'],
  },
  openrouter: {
    vision: [
      'openrouter/free',
      'google/gemma-3-27b-it:free',
      'meta-llama/llama-3.2-11b-vision-instruct:free',
    ],
    text: ['openrouter/free', 'google/gemma-3-27b-it:free'],
  },
};

const CUSTOM_OPTION_VALUE = '__custom__';

interface ModelSelectorProps {
  id: string;
  ariaLabel: string;
  testId: string;
  value: string;
  options: string[];
  placeholder: string;
  disabled?: boolean;
  onChange: (nextVal: string) => void;
}

const ModelSelectorCell: React.FC<ModelSelectorProps> = ({
  id,
  ariaLabel,
  testId,
  value,
  options,
  placeholder,
  disabled = false,
  onChange,
}) => {
  const isKnownPreset = !value || options.includes(value);
  const [manualCustomMode, setManualCustomMode] = useState<boolean>(!isKnownPreset);

  useEffect(() => {
    if (value && !options.includes(value)) {
      setManualCustomMode(true);
    }
  }, [value, options]);

  if (manualCustomMode) {
    return (
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          data-testid={testId}
          aria-label={ariaLabel}
          className="w-full h-9 pl-2.5 pr-7 text-xs font-mono rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#14539E] disabled:bg-slate-50 disabled:text-slate-400"
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setManualCustomMode(false);
            if (!options.includes(value) && options[0]) {
              onChange(options[0]);
            }
          }}
          title="Chọn từ danh sách gợi ý"
          aria-label={`Chọn ${ariaLabel} từ danh sách`}
          className="absolute right-1.5 p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-40"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <select
      id={id}
      value={value || options[0] || ''}
      disabled={disabled}
      onChange={(e) => {
        if (e.target.value === CUSTOM_OPTION_VALUE) {
          setManualCustomMode(true);
        } else {
          onChange(e.target.value);
        }
      }}
      data-testid={testId}
      aria-label={ariaLabel}
      title={value}
      className="w-full h-9 px-2.5 text-xs font-mono rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-[#14539E] cursor-pointer disabled:bg-slate-50 disabled:text-slate-400 truncate"
    >
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
      <option value={CUSTOM_OPTION_VALUE}>Tùy chỉnh tên model...</option>
    </select>
  );
};

export const AiSettingsTab: React.FC<AiSettingsTabProps> = ({ onShowToast }) => {
  const [settings, setSettings] = useState<AiSettingsState>(() =>
    createDefaultAiSettings()
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isResetting, setIsResetting] = useState<AiProviderId | 'all' | null>(
    null
  );
  const [storageSource, setStorageSource] = useState<'supabase' | 'local'>(
    'local'
  );
  const [schemaNeedsMigration, setSchemaNeedsMigration] =
    useState<boolean>(false);
  const [hasServerGeminiKey, setHasServerGeminiKey] = useState<boolean>(false);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [isGeminiFocused, setIsGeminiFocused] = useState<boolean>(false);
  const geminiTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState<boolean>(false);
  const [isGeminiKeysModalOpen, setIsGeminiKeysModalOpen] =
    useState<boolean>(false);
  const [editingLimitProvider, setEditingLimitProvider] =
    useState<AiProviderId | null>(null);
  const [sqlCopied, setSqlCopied] = useState<boolean>(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const hasUnsavedChangesRef = useRef<boolean>(false);
  hasUnsavedChangesRef.current = hasUnsavedChanges;

  const clientViteKeyPresent = useMemo(
    () => Boolean(resolveClientViteGeminiKey()),
    []
  );

  const loadSettings = useCallback(async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
    }
    try {
      const [fetched, serverStatus] = await Promise.all([
        fetchAiSettings(),
        fetchServerAiStatus(true),
      ]);
      if (silent && hasUnsavedChangesRef.current) {
        return;
      }
      setSettings(fetched.settings);
      setStorageSource(fetched.source);
      setSchemaNeedsMigration(fetched.schemaNeedsMigration);
      setHasServerGeminiKey(serverStatus);
      if (!silent) {
        setHasUnsavedChanges(false);
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadSettings(false);
    return subscribeToSyncDomain('ai_settings', () => {
      if (hasUnsavedChangesRef.current) return;
      void loadSettings(true);
    });
  }, [loadSettings]);

  const updateProviderField = <K extends keyof AiProviderConfig>(
    providerId: AiProviderId,
    field: K,
    value: AiProviderConfig[K]
  ) => {
    setSettings((prev) => ({
      ...prev,
      providers: {
        ...prev.providers,
        [providerId]: {
          ...prev.providers[providerId],
          [field]: value,
        },
      },
    }));
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const result = await saveAiSettings(settings);
      setSettings(result.settings);
      setStorageSource(result.source);
      setSchemaNeedsMigration(result.schemaNeedsMigration);
      setHasUnsavedChanges(false);
      onShowToast?.(
        result.source === 'supabase'
          ? 'Đã lưu cấu hình AI & hạn mức lên Supabase.'
          : 'Đã lưu cấu hình AI vào máy cục bộ.'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể lưu cấu hình AI.';
      onShowToast?.(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetQuota = async (providerId?: AiProviderId) => {
    setIsResetting(providerId || 'all');
    try {
      const updated = await resetProviderUsageCounters(providerId);
      setSettings(updated);
      setHasUnsavedChanges(false);
      onShowToast?.(
        providerId
          ? `Đã đặt lại bộ đếm ${AI_PROVIDERS_META[providerId].shortName}.`
          : 'Đã đặt lại bộ đếm hạn mức cho tất cả nhà cung cấp.'
      );
    } finally {
      setIsResetting(null);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_AI_SETTINGS_SQL);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = SUPABASE_AI_SETTINGS_SQL;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2500);
    }
  };

  const quotaByProvider = useMemo(() => {
    const map = {} as Record<
      AiProviderId,
      ReturnType<typeof getProviderQuotaStatus>
    >;
    for (const pid of PROVIDER_DISPLAY_ORDER) {
      map[pid] = getProviderQuotaStatus(pid, settings, { hasServerGeminiKey });
    }
    return map;
  }, [settings, hasServerGeminiKey]);

  const isSupabaseSynced =
    storageSource === 'supabase' && !schemaNeedsMigration;

  return (
    <section
      aria-label="Cài đặt AI"
      data-testid="ai-settings-tab"
      className="flex flex-col gap-3"
    >
      {/* Compact Single-Row Top Bar */}
      <header className="bg-white rounded-xl border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Cài đặt AI
          </h2>
          {isSupabaseSynced ? (
            <span
              data-testid="ai-sync-badge"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap shrink-0"
            >
              <Database className="w-3 h-3 shrink-0" />
              <span>Đã đồng bộ Supabase</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setIsSqlModalOpen(true)}
              data-testid="ai-sync-badge"
              title="Nhấn để xem mã SQL đồng bộ Supabase"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>
                {schemaNeedsMigration
                  ? 'Lưu cục bộ · Tạo bảng SQL'
                  : 'Lưu cục bộ'}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsHelpModalOpen(true)}
            data-testid="ai-help-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>HDSD</span>
          </button>

          <button
            type="button"
            disabled={isResetting !== null || isLoading}
            onClick={() => handleResetQuota()}
            data-testid="ai-reset-all-quota-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 text-slate-500 shrink-0 ${
                isResetting === 'all' ? 'animate-spin' : ''
              }`}
            />
            <span>Đặt lại bộ đếm</span>
          </button>

          <button
            type="button"
            disabled={isSaving || isLoading}
            onClick={handleSave}
            data-testid="ai-save-settings-btn"
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#14539E] hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Save className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isSaving
                ? 'Đang lưu...'
                : hasUnsavedChanges
                  ? 'Lưu cấu hình *'
                  : 'Lưu cấu hình'}
            </span>
          </button>
        </div>
      </header>

      {/* Unified 5-Row Configuration Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table
            data-testid="ai-providers-table"
            className="w-full border-collapse text-left min-w-[960px]"
          >
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 pl-4 pr-3 w-[195px]">
                  Trạng thái
                </th>
                <th className="py-2.5 px-3 min-w-[240px]">
                  API Key
                </th>
                <th className="py-2.5 px-3 w-[235px]">
                  Model Đọc ảnh (OCR)
                </th>
                <th className="py-2.5 px-3 w-[225px]">
                  Model Dịch (VI → KO)
                </th>
                <th className="py-2.5 pl-3 pr-4 w-[215px]">
                  Dung lượng hôm nay / tháng
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PROVIDER_DISPLAY_ORDER.map((pid) => {
                const meta = AI_PROVIDERS_META[pid];
                const cfg = settings.providers[pid];
                const usage = settings.usage[pid];
                const status = quotaByProvider[pid];
                const isKeyRevealed = Boolean(revealedKeys[pid]);
                const geminiKeys =
                  pid === 'gemini' ? parseMultiLineApiKeys(cfg.apiKey) : [];

                const fillWidthPercent = Math.max(
                  0,
                  Math.min(100, status.percentRemaining)
                );
                const fillWidthClass =
                  PROGRESS_WIDTH_CLASSES[
                    Math.max(0, Math.min(20, Math.round(fillWidthPercent / 5)))
                  ];

                const barColor =
                  !cfg.enabled || !status.isConfigured
                    ? 'bg-slate-300'
                    : status.level === 'exhausted'
                      ? 'bg-red-500'
                      : status.level === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';

                const quotaTextColor =
                  !cfg.enabled || !status.isConfigured
                    ? 'text-slate-500'
                    : status.level === 'exhausted'
                      ? 'text-red-600'
                      : status.level === 'warning'
                        ? 'text-amber-700'
                        : 'text-emerald-700';

                const quotaDisplayText =
                  pid === 'deepl'
                    ? status.used > 0
                      ? `${formatNumberVN(status.remaining)} / ${formatNumberVN(status.limit)} ký tự`
                      : `${formatNumberVN(status.limit)} ký tự`
                    : `${formatNumberVN(status.remaining)} / ${formatNumberVN(status.limit)} lượt`;

                const statusStateLabel = !cfg.enabled
                  ? 'Đang tắt'
                  : !status.isConfigured
                    ? 'Chưa có Key'
                    : status.level === 'exhausted'
                      ? usage.rateLimited
                        ? 'Lỗi 429'
                        : 'Hết lượt'
                      : status.level === 'warning'
                        ? 'Sắp hết'
                        : pid === 'deepl'
                          ? 'Tháng này'
                          : 'Hôm nay';

                return (
                  <tr
                    key={pid}
                    data-testid={`ai-provider-row-${pid}`}
                    className={`transition-colors hover:bg-slate-50/70 ${
                      !cfg.enabled ? 'opacity-65' : ''
                    }`}
                  >
                    {/* Col 1: Toggle Switch + Provider Name + Capability Tag */}
                    <td className="py-3 pl-4 pr-3 align-middle">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={cfg.enabled}
                          aria-label={`Bật hoặc tắt ${meta.name}`}
                          data-testid={`ai-toggle-${pid}`}
                          onClick={() =>
                            updateProviderField(pid, 'enabled', !cfg.enabled)
                          }
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14539E] focus-visible:ring-offset-1 ${
                            cfg.enabled ? 'bg-[#14539E]' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                              cfg.enabled ? 'translate-x-4.5' : 'translate-x-1'
                            }`}
                          />
                        </button>

                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-slate-900 leading-tight whitespace-nowrap">
                            {meta.name}
                          </div>
                          <div
                            className={`text-[11px] font-medium leading-tight mt-0.5 whitespace-nowrap ${
                              meta.supportsVision
                                ? 'text-slate-500'
                                : 'text-[#0F766E]'
                            }`}
                          >
                            {meta.supportsVision ? 'OCR + Dịch' : 'Chỉ dịch VI→KO'}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Col 2: API Key */}
                    <td className="py-3 px-3 align-middle">
                      {pid === 'gemini' ? (
                        (() => {
                          const hasGeminiText = Boolean(cfg.apiKey.trim());
                          const showGeminiMasked =
                            hasGeminiText && !isKeyRevealed && !isGeminiFocused;
                          const estimatedLines = Math.min(
                            3,
                            Math.max(
                              cfg.apiKey.length > 34 || cfg.apiKey.includes('\n') ? 2 : 1,
                              cfg.apiKey ? cfg.apiKey.split(/\r?\n/).length : 1
                            )
                          );

                          return (
                            <div className="relative flex items-center">
                              {showGeminiMasked ? (
                                <button
                                  type="button"
                                  data-testid="ai-key-input-gemini"
                                  aria-label="API Key Google Gemini (nhấn để chỉnh sửa)"
                                  onClick={() => {
                                    setIsGeminiFocused(true);
                                    requestAnimationFrame(() => {
                                      geminiTextareaRef.current?.focus();
                                    });
                                  }}
                                  className="w-full h-9 pl-2.5 pr-24 text-left text-xs font-mono rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300 text-slate-600 flex items-center gap-2 cursor-text truncate"
                                >
                                  <span className="tracking-widest text-slate-500">
                                    ••••••••••••
                                  </span>
                                  <span className="text-[11px] font-sans text-slate-500 tabular-nums">
                                    ({geminiKeys.length || 1} Key)
                                  </span>
                                </button>
                              ) : (
                                <textarea
                                  ref={geminiTextareaRef}
                                  id="ai-key-gemini"
                                  rows={estimatedLines}
                                  value={cfg.apiKey}
                                  onFocus={() => setIsGeminiFocused(true)}
                                  onBlur={() => setIsGeminiFocused(false)}
                                  onChange={(e) =>
                                    updateProviderField(
                                      'gemini',
                                      'apiKey',
                                      e.target.value
                                    )
                                  }
                                  data-testid="ai-key-input-gemini"
                                  aria-label="API Key Google Gemini (nhiều dòng để xoay vòng)"
                                  placeholder="Dán 1 hoặc nhiều Key (mỗi dòng 1 Key)..."
                                  className="w-full min-h-[36px] max-h-[76px] pl-2.5 pr-24 py-1.5 text-xs font-mono leading-[1.35] rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E] resize-none overflow-y-auto"
                                />
                              )}

                              <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                                {(hasServerGeminiKey || clientViteKeyPresent) && (
                                  <span
                                    title={
                                      hasServerGeminiKey
                                        ? 'Đã có GEMINI_API_KEY từ môi trường'
                                        : 'Đã có VITE_GEMINI_API_KEY từ môi trường'
                                    }
                                    className="px-1.5 py-0.5 mr-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700 leading-none select-none"
                                  >
                                    Env
                                  </span>
                                )}
                                {hasGeminiText && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeys((prev) => ({
                                        ...prev,
                                        gemini: !prev.gemini,
                                      }))
                                    }
                                    aria-label={
                                      isKeyRevealed
                                        ? 'Ẩn API Key Gemini'
                                        : 'Hiện API Key Gemini'
                                    }
                                    className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                                  >
                                    {isKeyRevealed ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setIsGeminiKeysModalOpen(true)}
                                  title={
                                    geminiKeys.length > 0
                                      ? `Mở rộng danh sách (${geminiKeys.length} Key)`
                                      : 'Mở rộng ô nhập nhiều Key Gemini'
                                  }
                                  aria-label="Mở rộng danh sách API Key Gemini"
                                  className="p-1 rounded text-slate-400 hover:text-[#14539E] hover:bg-slate-100 cursor-pointer"
                                >
                                  <Maximize2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })()
                      ) : (
                        <div className="relative flex items-center">
                          <input
                            id={`ai-key-${pid}`}
                            type={isKeyRevealed ? 'text' : 'password'}
                            value={cfg.apiKey}
                            onChange={(e) =>
                              updateProviderField(pid, 'apiKey', e.target.value)
                            }
                            data-testid={`ai-key-input-${pid}`}
                            aria-label={`API Key ${meta.name}`}
                            placeholder={
                              pid === 'deepl'
                                ? 'Nhập DeepL Auth Key (:fx)...'
                                : `Nhập API Key ${meta.shortName}...`
                            }
                            className="w-full h-9 pl-2.5 pr-8 text-xs font-mono rounded-lg border border-slate-200 bg-slate-50/60 focus:bg-white focus:outline-none focus:border-[#14539E]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedKeys((prev) => ({
                                ...prev,
                                [pid]: !prev[pid],
                              }))
                            }
                            aria-label={
                              isKeyRevealed
                                ? `Ẩn API Key ${meta.shortName}`
                                : `Hiện API Key ${meta.shortName}`
                            }
                            className="absolute right-1.5 p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            {isKeyRevealed ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Col 3: Model Đọc ảnh (OCR) */}
                    <td className="py-3 px-3 align-middle">
                      {meta.supportsVision && pid !== 'deepl' ? (
                        <ModelSelectorCell
                          id={`ai-vision-model-${pid}`}
                          ariaLabel={`Model đọc ảnh ${meta.shortName}`}
                          testId={`ai-vision-model-${pid}`}
                          value={cfg.visionModel || meta.defaultVisionModel || ''}
                          options={UI_MODEL_OPTIONS[pid].vision}
                          placeholder={meta.defaultVisionModel || ''}
                          disabled={!cfg.enabled}
                          onChange={(val) =>
                            updateProviderField(pid, 'visionModel', val)
                          }
                        />
                      ) : (
                        <span
                          aria-label="Không hỗ trợ đọc ảnh"
                          className="text-xs text-slate-400 pl-2 select-none"
                        >
                          —
                        </span>
                      )}
                    </td>

                    {/* Col 4: Model Dịch (VI → KO) */}
                    <td className="py-3 px-3 align-middle">
                      {pid === 'deepl' ? (
                        <div className="h-9 px-2.5 rounded-lg border border-slate-200/80 bg-slate-50 text-xs font-mono text-slate-600 flex items-center whitespace-nowrap">
                          DeepL Free (VI → KO)
                        </div>
                      ) : (
                        <ModelSelectorCell
                          id={`ai-text-model-${pid}`}
                          ariaLabel={`Model dịch thuật ${meta.shortName}`}
                          testId={`ai-text-model-${pid}`}
                          value={cfg.textModel || meta.defaultTextModel}
                          options={UI_MODEL_OPTIONS[pid].text}
                          placeholder={meta.defaultTextModel}
                          disabled={!cfg.enabled}
                          onChange={(val) =>
                            updateProviderField(pid, 'textModel', val)
                          }
                        />
                      )}
                    </td>

                    {/* Col 5: Dung lượng hôm nay / tháng */}
                    <td
                      data-testid={`ai-quota-cell-${pid}`}
                      className="py-3 pl-3 pr-4 align-middle"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${quotaTextColor}`}
                          >
                            {quotaDisplayText}
                          </span>
                          <span
                            className={`text-[10px] font-semibold whitespace-nowrap ${quotaTextColor}`}
                          >
                            {statusStateLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            {fillWidthPercent > 0 && (
                              <div
                                className={`h-full rounded-full transition-all duration-200 ${barColor} ${fillWidthClass}`}
                              />
                            )}
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditingLimitProvider(pid)}
                              title={`Chỉnh hạn mức ${meta.shortName}`}
                              aria-label={`Chỉnh hạn mức ${meta.shortName}`}
                              className="p-1 rounded text-slate-400 hover:text-[#14539E] hover:bg-slate-100 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={isResetting !== null}
                              onClick={() => handleResetQuota(pid)}
                              title={`Đặt lại bộ đếm ${meta.shortName}`}
                              aria-label={`Đặt lại bộ đếm ${meta.shortName}`}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                            >
                              <RotateCcw
                                className={`w-3 h-3 ${
                                  isResetting === pid ? 'animate-spin' : ''
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* =====================================================================
          MODAL: MỞ RỘNG DANH SÁCH API KEY GEMINI
      ===================================================================== */}
      {isGeminiKeysModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Danh sách API Key Google Gemini"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setIsGeminiKeysModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                Danh sách API Key Google Gemini (Xoay vòng)
              </h3>
              <button
                type="button"
                aria-label="Đóng danh sách API Key Gemini"
                onClick={() => setIsGeminiKeysModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5">
              <textarea
                rows={6}
                value={settings.providers.gemini.apiKey}
                onChange={(e) =>
                  updateProviderField('gemini', 'apiKey', e.target.value)
                }
                placeholder={'AIzaSy... (Key 1)\nAIzaSy... (Key 2)\nAIzaSy... (Key 3)'}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:border-[#14539E]"
              />
              <div className="text-xs text-slate-500 flex items-center justify-between">
                <span>
                  Đang có{' '}
                  <strong className="text-slate-800 tabular-nums">
                    {parseMultiLineApiKeys(settings.providers.gemini.apiKey).length}
                  </strong>{' '}
                  Key hợp lệ (mỗi dòng 1 Key).
                </span>
                {(hasServerGeminiKey || clientViteKeyPresent) && (
                  <span className="text-emerald-700 font-semibold">
                    + Key môi trường (Env)
                  </span>
                )}
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsGeminiKeysModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#14539E] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Xong
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: CHỈNH HẠN MỨC NHÀ CUNG CẤP
      ===================================================================== */}
      {editingLimitProvider && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chỉnh hạn mức ${AI_PROVIDERS_META[editingLimitProvider].name}`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setEditingLimitProvider(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Hạn mức — {AI_PROVIDERS_META[editingLimitProvider].name}
              </h3>
              <button
                type="button"
                aria-label="Đóng chỉnh hạn mức"
                onClick={() => setEditingLimitProvider(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2">
              <label
                htmlFor="ai-limit-modal-input"
                className="block text-xs font-semibold text-slate-700"
              >
                {editingLimitProvider === 'deepl'
                  ? 'Hạn mức ký tự / tháng'
                  : editingLimitProvider === 'gemini'
                    ? 'Hạn mức lượt / ngày / mỗi Key'
                    : 'Hạn mức lượt / ngày'}
              </label>
              <input
                id="ai-limit-modal-input"
                type="number"
                min={1}
                value={
                  editingLimitProvider === 'deepl'
                    ? settings.providers.deepl.monthlyCharLimit || 500000
                    : settings.providers[editingLimitProvider].dailyLimit ||
                      AI_PROVIDERS_META[editingLimitProvider].defaultDailyLimit ||
                      100
                }
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 1);
                  if (editingLimitProvider === 'deepl') {
                    updateProviderField('deepl', 'monthlyCharLimit', val);
                  } else {
                    updateProviderField(editingLimitProvider, 'dailyLimit', val);
                  }
                }}
                className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-lg border border-slate-200 focus:outline-none focus:border-[#14539E]"
              />
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setEditingLimitProvider(null)}
                className="px-4 py-1.5 rounded-lg bg-[#14539E] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SQL MODAL FOR public.ai_settings
      ===================================================================== */}
      {isSqlModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mã SQL tạo bảng ai_settings trên Supabase"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setIsSqlModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Terminal className="w-5 h-5 text-[#14539E] shrink-0" />
                <h3 className="text-sm font-bold text-slate-800 truncate">
                  Mã SQL tạo bảng Cấu hình AI (public.ai_settings)
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng cửa sổ SQL"
                onClick={() => setIsSqlModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 min-h-0">
              <pre className="p-4 rounded-xl bg-slate-900 text-teal-300 font-mono text-xs overflow-x-auto leading-relaxed select-all border border-slate-800">
                <code>{SUPABASE_AI_SETTINGS_SQL}</code>
              </pre>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer"
              >
                {sqlCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Đã sao chép!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao chép mã SQL</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setIsSqlModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          HDSD MODAL (HƯỚNG DẪN SỬ DỤNG CÀI ĐẶT AI)
      ===================================================================== */}
      {isHelpModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hướng dẫn sử dụng Cài đặt AI"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setIsHelpModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <HelpCircle className="w-5 h-5 text-[#14539E] shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Hướng dẫn sử dụng — Cài đặt AI &amp; Xoay vòng Key
                </h3>
              </div>
              <button
                type="button"
                aria-label="Đóng hướng dẫn sử dụng"
                onClick={() => setIsHelpModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3.5 flex-1 min-h-0 text-xs text-slate-700 leading-relaxed">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="font-bold text-slate-900">
                  1. Nhập API Key &amp; Xoay vòng đa Key
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-600">
                  <li>
                    <strong>Google Gemini:</strong> Dán nhiều Key trên nhiều dòng để hệ thống tự động xoay vòng và chuyển Key dự phòng khi gặp lỗi 429/503.
                  </li>
                  <li>
                    <strong>DeepL API Free:</strong> Chuyên dịch Việt → Hàn (500.000 ký tự/tháng, Auth Key kết thúc bằng <code className="font-mono">:fx</code>).
                  </li>
                  <li>
                    <strong>Groq / Mistral / OpenRouter:</strong> Dùng đọc ảnh OCR dự phòng và dịch thuật tự động.
                  </li>
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <div className="font-bold text-slate-900">
                  2. Thứ tự ưu tiên tự động
                </div>
                <p className="text-slate-600">
                  <strong>Quét ảnh Zalo (OCR):</strong> Gemini → Mistral → OpenRouter → Groq (bỏ qua DeepL).
                </p>
                <p className="text-slate-600">
                  <strong>Dịch Việt → Hàn:</strong> Từ điển nội bộ → DeepL Free → Groq → Gemini → Mistral → OpenRouter.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3">
                <span className="text-slate-600">
                  Đồng bộ cấu hình AI lên Supabase qua bảng <code className="font-mono font-semibold">public.ai_settings</code>.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsHelpModalOpen(false);
                    setIsSqlModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[#14539E] text-xs font-semibold shrink-0 cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Xem mã SQL</span>
                </button>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsHelpModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-[#14539E] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
