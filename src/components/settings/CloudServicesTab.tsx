import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  HelpCircle,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  checkSupabaseConnection,
  CloudServicesConfigState,
  computeStorageQuotaMetrics,
  createDefaultCloudServicesConfig,
  CustomCloudServiceItem,
  CustomCloudServiceStatus,
  CustomCloudServiceType,
  DEFAULT_R2_QUOTA_MB,
  DEFAULT_SUPABASE_QUOTA_MB,
  fetchCloudServicesConfig,
  fetchR2BucketStats,
  fetchSupabaseStorageStats,
  getStorageProgressWidthClass,
  maskSupabaseProjectUrl,
  R2StorageStatsResult,
  readLocalCloudServicesConfig,
  sanitizePublicImageUrl,
  saveCloudServicesConfig,
  SUPABASE_STORAGE_STATS_RPC_SQL,
  SupabaseConnectionCheckResult,
  SupabaseStorageStatsResult,
} from '../../services/cloudServicesService';
import {
  EffectiveR2StorageConfig,
  fetchR2StorageConfig,
  getEffectiveR2ConfigSync,
  getEnvR2StorageConfig,
  isValidHttpUrl,
  saveR2StorageConfig,
} from '../../services/externalImageStorage';
import { formatNumberVN } from '../../utils/errorAndSecurityService';
import { SUPABASE_URL } from '../../utils/supabaseService';

export interface CloudServicesTabProps {
  onShowToast?: (message: string) => void;
}

const SERVICE_TYPE_OPTIONS: CustomCloudServiceType[] = [
  'Lưu trữ File',
  'Database',
  'Hosting',
  'API',
];

const SERVICE_STATUS_META: Record<
  CustomCloudServiceStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  active: {
    label: 'Đang hoạt động',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  maintenance: {
    label: 'Đang bảo trì',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  inactive: {
    label: 'Ngưng kết nối',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const QUICK_SERVICE_PRESETS: ReadonlyArray<{
  name: string;
  serviceType: CustomCloudServiceType;
  totalMb: number;
  endpointUrl: string;
}> = [
  {
    name: 'Google Drive',
    serviceType: 'Lưu trữ File',
    totalMb: 15360,
    endpointUrl: 'https://drive.google.com',
  },
  {
    name: 'CloudFly VPS / PostgreSQL',
    serviceType: 'Database',
    totalMb: 20480,
    endpointUrl: 'https://my.cloudfly.vn',
  },
  {
    name: 'Vercel Hosting',
    serviceType: 'Hosting',
    totalMb: 1024,
    endpointUrl: 'https://vercel.com/dashboard',
  },
];

function getProgressBarColorClass(
  severity: 'ok' | 'warning' | 'critical'
): string {
  if (severity === 'critical') return 'bg-rose-500';
  if (severity === 'warning') return 'bg-amber-500';
  return 'bg-emerald-500';
}

function getSeverityTextClass(
  severity: 'ok' | 'warning' | 'critical'
): string {
  if (severity === 'critical') return 'text-rose-600';
  if (severity === 'warning') return 'text-amber-700';
  return 'text-emerald-700';
}

function formatMbValue(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return '0.00';
  return mb.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatGbValue(mb: number): string {
  const gb = Math.max(0, mb) / 1024;
  return gb.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatTableSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(2)} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${formatNumberVN(kb)} KB`;
}

function ServiceTypeIcon({ type }: { type: CustomCloudServiceType }) {
  if (type === 'Database') return <Database className="w-4 h-4" />;
  if (type === 'Hosting') return <Server className="w-4 h-4" />;
  if (type === 'API') return <Globe className="w-4 h-4" />;
  return <HardDrive className="w-4 h-4" />;
}

export const CloudServicesTab: React.FC<CloudServicesTabProps> = ({
  onShowToast,
}) => {
  // Cloud services config (Supabase quota, R2 quota, custom services)
  const [servicesConfig, setServicesConfig] =
    useState<CloudServicesConfigState>(() => readLocalCloudServicesConfig());
  const [configSource, setConfigSource] = useState<'supabase' | 'local'>(
    'local'
  );

  // Supabase card state
  const [connCheck, setConnCheck] =
    useState<SupabaseConnectionCheckResult | null>(null);
  const [isCheckingConn, setIsCheckingConn] = useState<boolean>(false);
  const [supaStats, setSupaStats] =
    useState<SupabaseStorageStatsResult | null>(null);
  const [isLoadingSupaStats, setIsLoadingSupaStats] = useState<boolean>(false);
  const [showTableDetails, setShowTableDetails] = useState<boolean>(false);
  const [isEditingSupaQuota, setIsEditingSupaQuota] = useState<boolean>(false);
  const [supaQuotaDraft, setSupaQuotaDraft] = useState<string>(
    String(DEFAULT_SUPABASE_QUOTA_MB)
  );
  const [isSavingSupaQuota, setIsSavingSupaQuota] = useState<boolean>(false);
  const [showRpcSqlModal, setShowRpcSqlModal] = useState<boolean>(false);
  const [copiedRpcSql, setCopiedRpcSql] = useState<boolean>(false);

  // R2 card state (preserving 100% of existing R2 config behavior)
  const [workerUrl, setWorkerUrl] = useState<string>('');
  const [uploadToken, setUploadToken] = useState<string>('');
  const [showToken, setShowToken] = useState<boolean>(false);
  const [isLoadingR2Config, setIsLoadingR2Config] = useState<boolean>(true);
  const [isSavingR2, setIsSavingR2] = useState<boolean>(false);
  const [r2StorageSource, setR2StorageSource] = useState<'supabase' | 'local'>(
    'local'
  );
  const [effectiveR2Config, setEffectiveR2Config] =
    useState<EffectiveR2StorageConfig>(() => getEffectiveR2ConfigSync());
  const [r2ConfigError, setR2ConfigError] = useState<string>('');
  const [showEndpointHelp, setShowEndpointHelp] = useState<boolean>(false);

  const [r2Stats, setR2Stats] = useState<R2StorageStatsResult | null>(null);
  const [isLoadingR2Stats, setIsLoadingR2Stats] = useState<boolean>(false);
  const [r2StatsError, setR2StatsError] = useState<string>('');

  // Global refresh spinner
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false);

  // Custom Service Add/Edit Modal state
  const [isServiceModalOpen, setIsServiceModalOpen] = useState<boolean>(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [svcName, setSvcName] = useState<string>('');
  const [svcType, setSvcType] =
    useState<CustomCloudServiceType>('Lưu trữ File');
  const [svcEndpoint, setSvcEndpoint] = useState<string>('');
  const [svcNoteOrKey, setSvcNoteOrKey] = useState<string>('');
  const [svcUsedMb, setSvcUsedMb] = useState<string>('0');
  const [svcTotalMb, setSvcTotalMb] = useState<string>('10240');
  const [svcStatus, setSvcStatus] =
    useState<CustomCloudServiceStatus>('active');
  const [svcModalError, setSvcModalError] = useState<string>('');
  const [isSavingCustomSvc, setIsSavingCustomSvc] = useState<boolean>(false);
  const [revealedServiceKeys, setRevealedServiceKeys] = useState<
    Record<string, boolean>
  >({});
  const [deleteConfirmService, setDeleteConfirmService] =
    useState<CustomCloudServiceItem | null>(null);

  const envConfig = getEnvR2StorageConfig();
  const hasEnvDefaults = Boolean(envConfig.workerUrl && envConfig.uploadToken);

  const runConnectionCheck = useCallback(async () => {
    setIsCheckingConn(true);
    try {
      const res = await checkSupabaseConnection();
      setConnCheck(res);
      return res;
    } finally {
      setIsCheckingConn(false);
    }
  }, []);

  const refreshSupabaseStats = useCallback(async () => {
    setIsLoadingSupaStats(true);
    try {
      const res = await fetchSupabaseStorageStats();
      setSupaStats(res);
      return res;
    } finally {
      setIsLoadingSupaStats(false);
    }
  }, []);

  const refreshR2Stats = useCallback(
    async (override?: EffectiveR2StorageConfig) => {
      const target = override ?? effectiveR2Config;
      if (!target.isConfigured) {
        setR2Stats(null);
        setR2StatsError('');
        return null;
      }
      setIsLoadingR2Stats(true);
      setR2StatsError('');
      try {
        const res = await fetchR2BucketStats({
          configOverride: {
            workerUrl: target.workerUrl,
            uploadToken: target.uploadToken,
          },
        });
        setR2Stats(res);
        return res;
      } catch (err) {
        setR2Stats(null);
        setR2StatsError(
          err instanceof Error
            ? err.message
            : 'Không thể lấy thống kê dung lượng bucket R2.'
        );
        return null;
      } finally {
        setIsLoadingR2Stats(false);
      }
    },
    [effectiveR2Config]
  );

  const loadInitialAll = useCallback(async () => {
    setIsLoadingR2Config(true);
    try {
      const [cloudCfgRes, r2CfgRes] = await Promise.all([
        fetchCloudServicesConfig(),
        fetchR2StorageConfig(),
      ]);
      setServicesConfig(cloudCfgRes.config);
      setConfigSource(cloudCfgRes.source);
      setSupaQuotaDraft(String(cloudCfgRes.config.supabaseQuotaMb));

      setWorkerUrl(r2CfgRes.adminConfig.workerUrl);
      setUploadToken(r2CfgRes.adminConfig.uploadToken);
      setEffectiveR2Config(r2CfgRes.effective);
      setR2StorageSource(r2CfgRes.source);
      setR2ConfigError('');

      await Promise.all([
        runConnectionCheck(),
        refreshSupabaseStats(),
        r2CfgRes.effective.isConfigured
          ? refreshR2Stats(r2CfgRes.effective)
          : Promise.resolve(null),
      ]);
    } finally {
      setIsLoadingR2Config(false);
    }
  }, [refreshR2Stats, refreshSupabaseStats, runConnectionCheck]);

  useEffect(() => {
    void loadInitialAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefreshAllStorage = async () => {
    setIsRefreshingAll(true);
    try {
      await Promise.all([
        runConnectionCheck(),
        refreshSupabaseStats(),
        refreshR2Stats(),
      ]);
      onShowToast?.('Đã làm mới dung lượng và trạng thái kết nối Cloud.');
    } finally {
      setIsRefreshingAll(false);
    }
  };

  const handleManualConnectionTest = async () => {
    const res = await runConnectionCheck();
    if (res.connected) {
      onShowToast?.(`Kết nối Supabase thành công (${res.latencyMs} ms).`);
    } else {
      onShowToast?.(res.errorMessage || 'Kiểm tra kết nối Supabase thất bại.');
    }
  };

  const handleSaveSupabaseQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(supaQuotaDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onShowToast?.('Vui lòng nhập hạn mức gói Supabase hợp lệ (> 0 MB).');
      return;
    }
    setIsSavingSupaQuota(true);
    try {
      const next: CloudServicesConfigState = {
        ...servicesConfig,
        supabaseQuotaMb: Math.round(parsed),
      };
      const saved = await saveCloudServicesConfig(next);
      setServicesConfig(saved.config);
      setConfigSource(saved.source);
      setIsEditingSupaQuota(false);
      onShowToast?.(
        `Đã cập nhật hạn mức Supabase thành ${formatNumberVN(
          saved.config.supabaseQuotaMb
        )} MB.`
      );
    } finally {
      setIsSavingSupaQuota(false);
    }
  };

  const handleSaveR2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingR2(true);
    setR2ConfigError('');
    try {
      const res = await saveR2StorageConfig({
        workerUrl,
        uploadToken,
      });
      setWorkerUrl(res.adminConfig.workerUrl);
      setUploadToken(res.adminConfig.uploadToken);
      setEffectiveR2Config(res.effective);
      setR2StorageSource(res.source);
      onShowToast?.(
        res.source === 'supabase'
          ? 'Đã lưu cấu hình Cloudflare R2 lên Supabase & trình duyệt.'
          : 'Đã lưu cấu hình Cloudflare R2 vào trình duyệt.'
      );
      if (res.effective.isConfigured) {
        void refreshR2Stats(res.effective);
      } else {
        setR2Stats(null);
        setR2StatsError('');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể lưu cấu hình Cloudflare R2.';
      setR2ConfigError(msg);
      onShowToast?.(msg);
    } finally {
      setIsSavingR2(false);
    }
  };

  const handleResetR2ToEnv = async () => {
    setIsSavingR2(true);
    setR2ConfigError('');
    try {
      const res = await saveR2StorageConfig({
        workerUrl: '',
        uploadToken: '',
      });
      setWorkerUrl('');
      setUploadToken('');
      setEffectiveR2Config(res.effective);
      setR2StorageSource(res.source);
      onShowToast?.(
        'Đã xóa cấu hình ghi đè — hệ thống dùng lại biến môi trường (.env).'
      );
      if (res.effective.isConfigured) {
        void refreshR2Stats(res.effective);
      } else {
        setR2Stats(null);
        setR2StatsError('');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đặt lại cấu hình R2.';
      setR2ConfigError(msg);
    } finally {
      setIsSavingR2(false);
    }
  };

  // Custom service modal helpers
  const openAddServiceModal = () => {
    setEditingServiceId(null);
    setSvcName('');
    setSvcType('Lưu trữ File');
    setSvcEndpoint('');
    setSvcNoteOrKey('');
    setSvcUsedMb('0');
    setSvcTotalMb('10240');
    setSvcStatus('active');
    setSvcModalError('');
    setIsServiceModalOpen(true);
  };

  const openEditServiceModal = (item: CustomCloudServiceItem) => {
    setEditingServiceId(item.id);
    setSvcName(item.name);
    setSvcType(item.serviceType);
    setSvcEndpoint(item.endpointUrl);
    setSvcNoteOrKey(item.noteOrKey);
    setSvcUsedMb(String(item.usedMb));
    setSvcTotalMb(String(item.totalMb));
    setSvcStatus(item.status);
    setSvcModalError('');
    setIsServiceModalOpen(true);
  };

  const handleSaveCustomService = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = svcName.trim();
    if (!cleanName) {
      setSvcModalError('Vui lòng nhập Tên dịch vụ kết nối.');
      return;
    }
    const cleanEndpoint = svcEndpoint.trim();
    if (cleanEndpoint && !isValidHttpUrl(cleanEndpoint)) {
      setSvcModalError(
        'Endpoint / Link quản trị không hợp lệ (cần bắt đầu bằng https:// hoặc http://).'
      );
      return;
    }
    const usedNum = Number(svcUsedMb);
    const totalNum = Number(svcTotalMb);
    if (!Number.isFinite(usedNum) || usedNum < 0) {
      setSvcModalError('Dung lượng đã dùng (MB) phải là số >= 0.');
      return;
    }
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      setSvcModalError('Tổng dung lượng gói (MB) phải lớn hơn 0.');
      return;
    }

    setIsSavingCustomSvc(true);
    setSvcModalError('');
    try {
      const nowIso = new Date().toISOString();
      const nextItem: CustomCloudServiceItem = {
        id:
          editingServiceId ||
          `svc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        serviceType: svcType,
        endpointUrl: cleanEndpoint,
        noteOrKey: svcNoteOrKey.trim(),
        usedMb: Number(usedNum.toFixed(2)),
        totalMb: Number(totalNum.toFixed(2)),
        status: svcStatus,
        updatedAt: nowIso,
      };

      const nextList = editingServiceId
        ? servicesConfig.customServices.map((s) =>
            s.id === editingServiceId ? nextItem : s
          )
        : [...servicesConfig.customServices, nextItem];

      const saved = await saveCloudServicesConfig({
        ...servicesConfig,
        customServices: nextList,
      });
      setServicesConfig(saved.config);
      setConfigSource(saved.source);
      setIsServiceModalOpen(false);
      onShowToast?.(
        editingServiceId
          ? `Đã cập nhật dịch vụ "${nextItem.name}".`
          : `Đã thêm dịch vụ kết nối "${nextItem.name}".`
      );
    } finally {
      setIsSavingCustomSvc(false);
    }
  };

  const handleConfirmDeleteCustomService = async () => {
    if (!deleteConfirmService) return;
    setIsSavingCustomSvc(true);
    try {
      const nextList = servicesConfig.customServices.filter(
        (s) => s.id !== deleteConfirmService.id
      );
      const saved = await saveCloudServicesConfig({
        ...servicesConfig,
        customServices: nextList,
      });
      setServicesConfig(saved.config);
      setConfigSource(saved.source);
      onShowToast?.(`Đã xóa dịch vụ "${deleteConfirmService.name}".`);
      setDeleteConfirmService(null);
    } finally {
      setIsSavingCustomSvc(false);
    }
  };

  const handleCopyRpcSql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_STORAGE_STATS_RPC_SQL);
      setCopiedRpcSql(true);
      onShowToast?.('Đã sao chép mã SQL RPC get_db_storage_stats.');
      window.setTimeout(() => setCopiedRpcSql(false), 2000);
    } catch {
      onShowToast?.('Không thể sao chép tự động — vui lòng chọn thủ công.');
    }
  };

  const supabaseQuotaMb =
    servicesConfig.supabaseQuotaMb ||
    createDefaultCloudServicesConfig().supabaseQuotaMb;
  const supaMetrics = computeStorageQuotaMetrics(
    supaStats?.totalMb ?? 0,
    supabaseQuotaMb
  );

  const r2QuotaMb = servicesConfig.r2QuotaMb || DEFAULT_R2_QUOTA_MB;
  const r2Metrics = computeStorageQuotaMetrics(
    r2Stats?.totalMb ?? 0,
    r2QuotaMb
  );

  return (
    <section
      aria-label="Kết nối Dịch vụ và Giám sát Dung lượng Cloud"
      data-testid="cloud-services-tab"
      className="flex flex-col gap-4 pb-4"
    >
      {/* =====================================================================
          TOP HEADER BAR
      ===================================================================== */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Kết nối Dịch vụ &amp; Giám sát Dung lượng Cloud
            </h2>
            <p className="text-xs text-slate-500">
              Theo dõi dung lượng thực tế Supabase, Cloudflare R2 và cấu hình mở rộng các dịch vụ lưu trữ / hạ tầng khác.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isRefreshingAll || isLoadingSupaStats || isLoadingR2Stats}
            onClick={() => void handleRefreshAllStorage()}
            data-testid="cloud-refresh-storage-btn"
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#14539E] ${
                isRefreshingAll || isLoadingSupaStats || isLoadingR2Stats
                  ? 'animate-spin'
                  : ''
              }`}
            />
            <span>Làm mới dung lượng</span>
          </button>

          <button
            type="button"
            onClick={openAddServiceModal}
            data-testid="cloud-add-service-btn"
            className="h-9 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Thêm dịch vụ kết nối</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          2 CORE SERVICE CARDS: SUPABASE CLOUD & CLOUDFLARE R2 STORAGE
      ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {/* -------------------------------------------------------------------
            THẺ 1: SUPABASE CLOUD (CƠ SỞ DỮ LIỆU & REALTIME)
        ------------------------------------------------------------------- */}
        <div
          data-testid="cloud-card-supabase"
          className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          {/* Card Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Supabase Cloud
                  </h3>
                  {connCheck === null || isCheckingConn ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Đang kiểm tra...</span>
                    </span>
                  ) : connCheck.connected ? (
                    <span
                      data-testid="supabase-connection-status"
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                    >
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>Đang kết nối</span>
                      <span className="font-mono text-[10px] text-emerald-600">
                        ({connCheck.latencyMs}ms)
                      </span>
                    </span>
                  ) : (
                    <span
                      data-testid="supabase-connection-status"
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200"
                    >
                      <span className="w-2 h-2 rounded-full bg-rose-500" />
                      <span>Mất kết nối</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cơ sở dữ liệu PostgreSQL &amp; Realtime Sync
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isCheckingConn}
              onClick={() => void handleManualConnectionTest()}
              data-testid="supabase-check-conn-btn"
              className="h-8 px-3 rounded-lg border border-[#14539E]/30 bg-blue-50/70 hover:bg-blue-100 text-[#14539E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isCheckingConn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              <span>Kiểm tra kết nối</span>
            </button>
          </div>

          {/* Masked Project URL */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs">
            <span className="font-semibold text-slate-600">Project URL:</span>
            <code
              data-testid="supabase-masked-url"
              className="font-mono text-[11px] text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200"
            >
              {maskSupabaseProjectUrl(SUPABASE_URL)}
            </code>
          </div>

          {connCheck && !connCheck.connected && connCheck.errorMessage && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{connCheck.errorMessage}</span>
            </div>
          )}

          {/* Storage Usage Meter */}
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Dung lượng lưu trữ Database
              </span>

              {isEditingSupaQuota ? (
                <form
                  onSubmit={(e) => void handleSaveSupabaseQuota(e)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={supaQuotaDraft}
                    onChange={(e) => setSupaQuotaDraft(e.target.value)}
                    aria-label="Hạn mức gói Supabase (MB)"
                    data-testid="supabase-quota-input"
                    className="w-24 h-7 px-2 text-xs font-mono bg-white border border-[#14539E] rounded-md focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-500 font-semibold">
                    MB
                  </span>
                  <button
                    type="submit"
                    disabled={isSavingSupaQuota}
                    className="h-7 px-2 rounded-md bg-[#14539E] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingSupaQuota(false);
                      setSupaQuotaDraft(String(supabaseQuotaMb));
                    }}
                    className="h-7 px-2 rounded-md border border-slate-300 bg-white text-slate-600 text-[11px] cursor-pointer"
                  >
                    Hủy
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Hạn mức gói:{' '}
                    <strong className="font-mono text-slate-900">
                      {formatNumberVN(supabaseQuotaMb)} MB
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSupaQuotaDraft(String(supabaseQuotaMb));
                      setIsEditingSupaQuota(true);
                    }}
                    title="Chỉnh hạn mức gói Supabase (khi nâng gói)"
                    aria-label="Chỉnh hạn mức gói Supabase"
                    data-testid="supabase-edit-quota-btn"
                    className="p-1 rounded text-slate-400 hover:text-[#14539E] hover:bg-blue-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {isLoadingSupaStats && !supaStats ? (
              <div className="py-2 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
                <span>Đang đo dung lượng Database...</span>
              </div>
            ) : (
              <>
                <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    data-testid="supabase-storage-progress-bar"
                    className={`h-full rounded-full transition-all duration-300 ${getProgressBarColorClass(
                      supaMetrics.severity
                    )} ${getStorageProgressWidthClass(supaMetrics.percent)}`}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span
                    data-testid="supabase-storage-summary"
                    className={`font-semibold ${getSeverityTextClass(
                      supaMetrics.severity
                    )}`}
                  >
                    Đã dùng: {formatMbValue(supaMetrics.usedMb)} MB /{' '}
                    {formatNumberVN(supaMetrics.totalMb)} MB (
                    {supaMetrics.percent}%) — Còn lại:{' '}
                    {formatMbValue(supaMetrics.remainingMb)} MB
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500">
                  <span data-testid="supabase-storage-caption">
                    {supaStats?.source === 'rpc'
                      ? 'Dung lượng dữ liệu PostgreSQL thực tế (chưa bao gồm ~14 MB log & hệ thống nền của Supabase)'
                      : 'Ước tính từ số bản ghi thực tế (chưa bao gồm ~14 MB log & hệ thống nền của Supabase)'}
                  </span>
                  {supaStats?.rpcMissing && (
                    <button
                      type="button"
                      onClick={() => setShowRpcSqlModal(true)}
                      data-testid="supabase-view-rpc-sql-btn"
                      className="inline-flex items-center gap-1 text-[#14539E] hover:underline font-semibold cursor-pointer"
                    >
                      <Terminal className="w-3 h-3" />
                      <span>Cài SQL RPC đo chính xác</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Collapsible Table Breakdown */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTableDetails((prev) => !prev)}
              data-testid="supabase-table-details-toggle"
              className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/80 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <span>
                Chi tiết dung lượng từng bảng (
                {formatNumberVN(supaStats?.tables.length ?? 0)} bảng)
              </span>
              {showTableDetails ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showTableDetails && (
              <div
                data-testid="supabase-table-details-list"
                className="max-h-64 overflow-y-auto divide-y divide-slate-100 bg-white text-xs"
              >
                {!supaStats || supaStats.tables.length === 0 ? (
                  <div className="p-3 text-slate-400 text-center">
                    Chưa có thống kê từng bảng.
                  </div>
                ) : (
                  supaStats.tables.map((tbl) => {
                    const sharePct =
                      supaStats.totalBytes > 0
                        ? Math.min(
                            100,
                            (tbl.sizeBytes / supaStats.totalBytes) * 100
                          )
                        : 0;
                    return (
                      <div
                        key={tbl.tableName}
                        className="px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <code className="font-mono text-[11px] font-semibold text-slate-800 truncate">
                            {tbl.tableName}
                          </code>
                          {typeof tbl.rowCount === 'number' && (
                            <span className="text-[11px] text-slate-400 font-mono shrink-0">
                              ({formatNumberVN(tbl.rowCount)} dòng)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px] tabular-nums">
                          <span className="text-slate-400">
                            {sharePct.toFixed(1)}%
                          </span>
                          <span className="font-bold text-[#14539E] min-w-[68px] text-right">
                            {formatTableSizeLabel(tbl.sizeBytes)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        {/* -------------------------------------------------------------------
            THẺ 2: CLOUDFLARE R2 STORAGE (LƯU TRỮ ẢNH PHIẾU & FILE PDF)
        ------------------------------------------------------------------- */}
        <div
          data-testid="r2-storage-settings-tab"
          className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          {/* Card Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  Cloudflare R2 Storage
                </h3>
                <p className="text-xs text-slate-500">
                  Lưu trữ Ảnh phiếu &amp; File PDF (bucket{' '}
                  <code className="font-mono text-[11px] text-slate-700">
                    {r2Stats?.bucketName || 'st-attachments'}
                  </code>
                  )
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {effectiveR2Config.isConfigured ? (
                <span
                  data-testid="r2-config-status-badge"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {effectiveR2Config.source === 'admin'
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
                <span>
                  {r2StorageSource === 'supabase' ? 'Supabase' : 'Cục bộ'}
                </span>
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
                      <strong>Tải tệp:</strong> Gửi{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-slate-800">
                        POST
                      </code>{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-slate-800">
                        FormData (file, folder)
                      </code>{' '}
                      kèm header{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-[#14539E]">
                        X-Upload-Token
                      </code>
                      , trả về{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-emerald-700">
                        {'{ "url": "https://..." }'}
                      </code>
                      .
                    </p>
                    <p className="leading-relaxed">
                      <strong>Đo dung lượng:</strong> Gửi{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-slate-800">
                        GET ?action=stats
                      </code>{' '}
                      kèm header{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-[#14539E]">
                        X-Upload-Token
                      </code>
                      , trả về{' '}
                      <code className="font-mono text-[11px] bg-slate-50 px-1 py-0.5 rounded border border-slate-200 text-emerald-700">
                        {'{ "totalBytes": 12345, "objectCount": 12 }'}
                      </code>
                      .
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* R2 Storage Usage Meter */}
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Dung lượng Bucket R2
              </span>
              <span className="text-[11px] font-semibold text-slate-600">
                Hạn mức Free:{' '}
                <strong className="font-mono text-slate-900">
                  10 GB ({formatNumberVN(r2QuotaMb)} MB)
                </strong>
              </span>
            </div>

            {!effectiveR2Config.isConfigured ? (
              <div className="text-xs text-slate-500">
                Nhập Worker URL và Upload Token bên dưới để kết nối và đo dung lượng thực tế trong bucket R2.
              </div>
            ) : isLoadingR2Stats && !r2Stats ? (
              <div className="py-1.5 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14539E]" />
                <span>Đang lấy thống kê bucket R2...</span>
              </div>
            ) : r2Stats ? (
              <>
                <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                  <div
                    data-testid="r2-storage-progress-bar"
                    className={`h-full rounded-full transition-all duration-300 ${getProgressBarColorClass(
                      r2Metrics.severity
                    )} ${getStorageProgressWidthClass(r2Metrics.percent)}`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span
                    data-testid="r2-storage-summary"
                    className={`font-semibold ${getSeverityTextClass(
                      r2Metrics.severity
                    )}`}
                  >
                    Đã dùng: {formatMbValue(r2Metrics.usedMb)} MB / 10 GB — Còn lại:{' '}
                    {formatGbValue(r2Metrics.remainingMb)} GB (
                    {formatNumberVN(r2Stats.objectCount)} tệp tin)
                  </span>
                </div>
              </>
            ) : (
              <div className="text-xs text-amber-700 bg-amber-50/80 border border-amber-200 rounded-lg p-2.5 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {r2StatsError ||
                    'Chưa lấy được số liệu dung lượng từ Worker (?action=stats).'}
                </span>
              </div>
            )}
          </div>

          {/* R2 Configuration Form (100% preserved logic) */}
          <form onSubmit={(e) => void handleSaveR2(e)} className="space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="r2-worker-url-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Cloudflare R2 Worker URL
                </label>
                <input
                  id="r2-worker-url-input"
                  type="url"
                  disabled={isLoadingR2Config || isSavingR2}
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
                  Upload Token — Header{' '}
                  <code className="font-mono text-[#14539E]">
                    X-Upload-Token
                  </code>
                </label>
                <div className="relative flex items-center">
                  <input
                    id="r2-upload-token-input"
                    type={showToken ? 'text' : 'password'}
                    disabled={isLoadingR2Config || isSavingR2}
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
                    aria-label={
                      showToken ? 'Ẩn Upload Token' : 'Hiện Upload Token'
                    }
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

            {r2ConfigError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{r2ConfigError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-slate-500">
                {hasEnvDefaults
                  ? 'Biến môi trường (.env) đang được thiết lập. Nhập ô trên để ghi đè trực tiếp.'
                  : 'Ảnh phiếu được nén tối đa 1600px, PDF ≤ 15MB tải thẳng lên R2.'}
              </div>

              <div className="flex items-center gap-2">
                {(workerUrl.trim() || uploadToken.trim()) && (
                  <button
                    type="button"
                    disabled={isLoadingR2Config || isSavingR2}
                    data-testid="r2-reset-env-btn"
                    onClick={() => void handleResetR2ToEnv()}
                    className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Xóa ghi đè</span>
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isLoadingR2Config || isSavingR2}
                  data-testid="r2-save-config-btn"
                  className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSavingR2 ? (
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
      </div>

      {/* =====================================================================
          SECTION 3: EXTENDED / CUSTOM CLOUD SERVICES
      ===================================================================== */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-[#14539E]">
              Dịch vụ kết nối mở rộng (
              {formatNumberVN(servicesConfig.customServices.length)})
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-slate-100 text-slate-600">
              <Database className="w-3 h-3" />
              <span>{configSource === 'supabase' ? 'Supabase' : 'Cục bộ'}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={openAddServiceModal}
            data-testid="cloud-add-service-secondary-btn"
            className="h-8 px-3 rounded-lg border border-[#14539E]/30 bg-blue-50/70 hover:bg-blue-100/80 text-[#14539E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm dịch vụ</span>
          </button>
        </div>

        {servicesConfig.customServices.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Chưa có dịch vụ mở rộng nào được khai báo.
            </p>
            <p className="text-[11px] text-slate-500 max-w-xl mx-auto">
              Admin có thể thêm thẻ quản lý cho <strong>Google Drive</strong>,{' '}
              <strong>CloudFly VPS / PostgreSQL</strong>,{' '}
              <strong>Vercel Hosting</strong> hoặc các API lưu trữ khác để theo dõi dung lượng và đường dẫn quản trị tập trung tại đây.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {servicesConfig.customServices.map((svc) => {
              const metrics = computeStorageQuotaMetrics(
                svc.usedMb,
                svc.totalMb
              );
              const statusMeta = SERVICE_STATUS_META[svc.status];
              const safeLink = sanitizePublicImageUrl(svc.endpointUrl);
              const isKeyVisible = Boolean(revealedServiceKeys[svc.id]);

              return (
                <div
                  key={svc.id}
                  data-testid={`custom-cloud-card-${svc.id}`}
                  className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
                          <ServiceTypeIcon type={svc.serviceType} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-slate-900 truncate">
                            {svc.name}
                          </h4>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                              {svc.serviceType}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${statusMeta.badgeClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`}
                              />
                              <span>{statusMeta.label}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditServiceModal(svc)}
                          title="Chỉnh sửa dịch vụ"
                          aria-label={`Sửa dịch vụ ${svc.name}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#14539E] hover:bg-blue-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmService(svc)}
                          title="Xóa dịch vụ"
                          aria-label={`Xóa dịch vụ ${svc.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Endpoint & Key / Note */}
                    {(svc.endpointUrl || svc.noteOrKey) && (
                      <div className="space-y-1.5 text-[11px] bg-slate-50/80 border border-slate-200/80 rounded-lg p-2.5">
                        {svc.endpointUrl && (
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-slate-500 shrink-0">
                              Quản trị:
                            </span>
                            {safeLink ? (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[#14539E] hover:underline truncate"
                                title={safeLink}
                              >
                                <span className="truncate">{safeLink}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="font-mono text-slate-700 truncate">
                                {svc.endpointUrl}
                              </span>
                            )}
                          </div>
                        )}
                        {svc.noteOrKey && (
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-slate-500 shrink-0">
                              Ghi chú / Key:
                            </span>
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="font-mono text-slate-700 truncate">
                                {isKeyVisible
                                  ? svc.noteOrKey
                                  : svc.noteOrKey.length > 10
                                    ? `${svc.noteOrKey.slice(0, 4)}••••••${svc.noteOrKey.slice(-3)}`
                                    : svc.noteOrKey}
                              </span>
                              {svc.noteOrKey.length > 10 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedServiceKeys((prev) => ({
                                      ...prev,
                                      [svc.id]: !prev[svc.id],
                                    }))
                                  }
                                  aria-label="Hiện hoặc ẩn ghi chú/key"
                                  className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                                >
                                  {isKeyVisible ? (
                                    <EyeOff className="w-3 h-3" />
                                  ) : (
                                    <Eye className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Storage Progress */}
                  <div className="space-y-1.5 pt-1">
                    <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${getProgressBarColorClass(
                          metrics.severity
                        )} ${getStorageProgressWidthClass(metrics.percent)}`}
                      />
                    </div>
                    <div
                      className={`text-[11px] font-semibold tabular-nums ${getSeverityTextClass(
                        metrics.severity
                      )}`}
                    >
                      Đã dùng: {formatMbValue(metrics.usedMb)} MB /{' '}
                      {formatNumberVN(metrics.totalMb)} MB ({metrics.percent}%)
                      {' — '}Còn lại: {formatMbValue(metrics.remainingMb)} MB
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =====================================================================
          MODAL 1: THÊM / SỬA DỊCH VỤ KẾT NỐI MỞ RỘNG
      ===================================================================== */}
      {isServiceModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            editingServiceId ? 'Cập nhật dịch vụ Cloud' : 'Thêm dịch vụ kết nối'
          }
          data-testid="cloud-custom-service-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSavingCustomSvc) {
              setIsServiceModalOpen(false);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => void handleSaveCustomService(e)}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#14539E]" />
                <h3 className="text-sm font-bold text-slate-900">
                  {editingServiceId
                    ? 'Cập nhật dịch vụ kết nối'
                    : 'Thêm dịch vụ kết nối mới'}
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingCustomSvc}
                onClick={() => setIsServiceModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              {!editingServiceId && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Gợi ý nhanh:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SERVICE_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setSvcName(preset.name);
                          setSvcType(preset.serviceType);
                          setSvcTotalMb(String(preset.totalMb));
                          setSvcEndpoint(preset.endpointUrl);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#14539E]/40 hover:bg-blue-50 text-[11px] font-semibold text-slate-700 hover:text-[#14539E] cursor-pointer"
                      >
                        + {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {svcModalError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{svcModalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tên dịch vụ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={svcName}
                    onChange={(e) => setSvcName(e.target.value)}
                    placeholder="VD: Google Drive, CloudFly VPS / PostgreSQL..."
                    data-testid="cloud-custom-name-input"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Loại dịch vụ
                  </label>
                  <select
                    value={svcType}
                    onChange={(e) =>
                      setSvcType(e.target.value as CustomCloudServiceType)
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-900 focus:outline-none focus:border-[#14539E]"
                  >
                    {SERVICE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Trạng thái hoạt động
                  </label>
                  <select
                    value={svcStatus}
                    onChange={(e) =>
                      setSvcStatus(e.target.value as CustomCloudServiceStatus)
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-900 focus:outline-none focus:border-[#14539E]"
                  >
                    <option value="active">Đang hoạt động</option>
                    <option value="maintenance">Đang bảo trì</option>
                    <option value="inactive">Ngưng kết nối</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Endpoint / Link quản trị
                  </label>
                  <input
                    type="url"
                    value={svcEndpoint}
                    onChange={(e) => setSvcEndpoint(e.target.value)}
                    placeholder="https://..."
                    data-testid="cloud-custom-endpoint-input"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-800 focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Ghi chú / Key
                  </label>
                  <input
                    type="text"
                    value={svcNoteOrKey}
                    onChange={(e) => setSvcNoteOrKey(e.target.value)}
                    placeholder="Tài khoản quản trị, ghi chú gói cước hoặc API Key..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Dung lượng đã dùng (MB)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={svcUsedMb}
                    onChange={(e) => setSvcUsedMb(e.target.value)}
                    data-testid="cloud-custom-used-input"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Tổng dung lượng gói (MB) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    required
                    value={svcTotalMb}
                    onChange={(e) => setSvcTotalMb(e.target.value)}
                    data-testid="cloud-custom-total-input"
                    className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 focus:outline-none focus:border-[#14539E]"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingCustomSvc}
                onClick={() => setIsServiceModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSavingCustomSvc}
                data-testid="cloud-custom-save-btn"
                className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingCustomSvc && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {editingServiceId ? 'Lưu cập nhật' : 'Thêm dịch vụ'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: XÁC NHẬN XÓA DỊCH VỤ MỞ RỘNG
      ===================================================================== */}
      {deleteConfirmService && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa dịch vụ kết nối"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isSavingCustomSvc) {
              setDeleteConfirmService(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-rose-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Xác nhận xóa dịch vụ
                </h3>
              </div>
              <button
                type="button"
                disabled={isSavingCustomSvc}
                onClick={() => setDeleteConfirmService(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-700 space-y-2">
              <p>
                Bạn có chắc chắn muốn xóa thẻ dịch vụ{' '}
                <strong className="text-slate-900">
                  {deleteConfirmService.name}
                </strong>{' '}
                khỏi danh sách giám sát Cloud không?
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingCustomSvc}
                onClick={() => setDeleteConfirmService(null)}
                className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isSavingCustomSvc}
                onClick={() => void handleConfirmDeleteCustomService()}
                className="h-8 px-4 rounded-lg bg-[#EF4444] hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingCustomSvc && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Xóa dịch vụ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: MÃ SQL RPC get_db_storage_stats CHO SUPABASE
      ===================================================================== */}
      {showRpcSqlModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mã SQL hàm get_db_storage_stats trên Supabase"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setShowRpcSqlModal(false);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#14539E]" />
                <h3 className="text-sm font-bold text-slate-900">
                  SQL cài đặt RPC <code className="font-mono">get_db_storage_stats()</code>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRpcSqlModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Dán đoạn SQL bên dưới vào <strong>Supabase SQL Editor → Run</strong> để hệ thống đọc chính xác 100% dung lượng Database và từng bảng qua{' '}
                <code className="font-mono text-[#14539E]">
                  supabase.rpc('get_db_storage_stats')
                </code>
                .
              </p>
              <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                {SUPABASE_STORAGE_STATS_RPC_SQL}
              </pre>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyRpcSql()}
                className="h-8 px-3.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedRpcSql ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedRpcSql ? 'Đã sao chép' : 'Sao chép SQL'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRpcSqlModal(false)}
                className="h-8 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
