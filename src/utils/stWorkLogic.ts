export type StWorkSubTab =
  | 'overview'
  | 'products_catalog'
  | 'new_products'
  | 'change_requests'
  | 'customer_quotes'
  | 'reports';

export type StSetupSubTab = 'lines' | 'customers';

export type StChangeRequestStatus =
  | 'Đang kiểm tra'
  | 'Đã thay đổi'
  | 'Không thay đổi';

export const ST_CHANGE_REQUEST_STATUSES: StChangeRequestStatus[] = [
  'Đang kiểm tra',
  'Đã thay đổi',
  'Không thay đổi',
];

export const ST_STATUS_BADGE_META: Record<
  StChangeRequestStatus,
  { bgClass: string; textClass: string; borderClass: string }
> = {
  'Đang kiểm tra': {
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-700',
    borderClass: 'border-amber-200',
  },
  'Đã thay đổi': {
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-700',
    borderClass: 'border-emerald-200',
  },
  'Không thay đổi': {
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-700',
    borderClass: 'border-sky-200',
  },
};

export const ST_CHANGE_REQUEST_PROCESS_STAGES: readonly string[] = [
  'WINDING',
  'CUTTING',
  'SOLDER',
  'ASSEMBLY',
  'IMPREGNATION',
  'SOLDER 2',
  'FINAL CHECK',
] as const;

export interface StLine {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  created_at: string;
}

export interface StCustomer {
  id: string;
  short_name: string;
  full_name: string;
  notes: string | null;
  created_at: string;
}

export interface StProduct {
  id: string;
  line_name: string;
  customer_short_name: string;
  product_name: string;
  product_code: string;
  specification: string;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export type StStageKey = 'win' | 'cut' | 'sol' | 'ass' | 'imp' | 'sol2' | 'fin';

export type StStageBoolField =
  | 'has_stage_win'
  | 'has_stage_cut'
  | 'has_stage_sol'
  | 'has_stage_ass'
  | 'has_stage_imp'
  | 'has_stage_sol2'
  | 'has_stage_fin';

export type StStageDateField =
  | 'stage_win_date'
  | 'stage_cut_date'
  | 'stage_sol_date'
  | 'stage_ass_date'
  | 'stage_imp_date'
  | 'stage_sol2_date'
  | 'stage_fin_date';

export interface StProductionStageMeta {
  key: StStageKey;
  order: number;
  code: string;
  name: string;
  fullLabel: string;
  boolField: StStageBoolField;
  dateField: StStageDateField;
}

export const ST_PRODUCTION_STAGES: readonly StProductionStageMeta[] = [
  {
    key: 'win',
    order: 1,
    code: 'WIN',
    name: 'WINDING',
    fullLabel: 'WIN - WINDING',
    boolField: 'has_stage_win',
    dateField: 'stage_win_date',
  },
  {
    key: 'cut',
    order: 2,
    code: 'CUT',
    name: 'CUTTING',
    fullLabel: 'CUT - CUTTING',
    boolField: 'has_stage_cut',
    dateField: 'stage_cut_date',
  },
  {
    key: 'sol',
    order: 3,
    code: 'SOL',
    name: 'SOLDER',
    fullLabel: 'SOL - SOLDER',
    boolField: 'has_stage_sol',
    dateField: 'stage_sol_date',
  },
  {
    key: 'ass',
    order: 4,
    code: 'ASS',
    name: 'ASSEMBLY',
    fullLabel: 'ASS - ASSEMBLY',
    boolField: 'has_stage_ass',
    dateField: 'stage_ass_date',
  },
  {
    key: 'imp',
    order: 5,
    code: 'IMP',
    name: 'IMPREGNATION',
    fullLabel: 'IMP - IMPREGNATION',
    boolField: 'has_stage_imp',
    dateField: 'stage_imp_date',
  },
  {
    key: 'sol2',
    order: 6,
    code: 'SOL2',
    name: 'SOLDER 2',
    fullLabel: 'SOL2 - SOLDER 2',
    boolField: 'has_stage_sol2',
    dateField: 'stage_sol2_date',
  },
  {
    key: 'fin',
    order: 7,
    code: 'FIN',
    name: 'FINAL CHECK',
    fullLabel: 'FIN - FINAL CHECK',
    boolField: 'has_stage_fin',
    dateField: 'stage_fin_date',
  },
] as const;

export type StWorkflowStepKey = 'process_erp' | 'stages' | 'signing' | 'st';

export type StWorkflowBoolField = 'has_process_erp' | 'has_signing' | 'has_st';

export type StWorkflowDateField = 'process_erp_date' | 'signing_date' | 'st_date';

export interface StWorkflowStepMeta {
  key: StWorkflowStepKey;
  order: number;
  label: string;
  waitingLabel: string;
  boolField?: StWorkflowBoolField;
  dateField?: StWorkflowDateField;
}

export const ST_WORKFLOW_STEPS: readonly StWorkflowStepMeta[] = [
  {
    key: 'process_erp',
    order: 1,
    label: 'Quy trình ERP',
    waitingLabel: 'Chưa tạo Quy trình ERP',
    boolField: 'has_process_erp',
    dateField: 'process_erp_date',
  },
  {
    key: 'stages',
    order: 2,
    label: '7 công đoạn (WIN–FIN)',
    waitingLabel: 'Đang thực hiện công đoạn (WIN–FIN)',
  },
  {
    key: 'signing',
    order: 3,
    label: 'Đang trình ký',
    waitingLabel: 'Đã xong 7 công đoạn – chờ trình ký',
    boolField: 'has_signing',
    dateField: 'signing_date',
  },
  {
    key: 'st',
    order: 4,
    label: 'ST',
    waitingLabel: 'Đang trình ký – chờ ST',
    boolField: 'has_st',
    dateField: 'st_date',
  },
] as const;

export interface StNewProductStatus {
  id: string;
  product_id: string;
  has_process_erp: boolean;
  process_erp_date: string | null;
  has_stage_win?: boolean;
  stage_win_date?: string | null;
  has_stage_cut?: boolean;
  stage_cut_date?: string | null;
  has_stage_sol?: boolean;
  stage_sol_date?: string | null;
  has_stage_ass?: boolean;
  stage_ass_date?: string | null;
  has_stage_imp?: boolean;
  stage_imp_date?: string | null;
  has_stage_sol2?: boolean;
  stage_sol2_date?: string | null;
  has_stage_fin?: boolean;
  stage_fin_date?: string | null;
  has_signing?: boolean;
  signing_date?: string | null;
  has_st: boolean;
  st_date: string | null;
  // Optional/legacy compatibility fields
  has_quote?: boolean;
  quote_date?: string | null;
  has_bom_erp?: boolean;
  bom_erp_date?: string | null;
  has_spec_erp?: boolean;
  spec_erp_date?: string | null;
  has_khsx?: boolean;
  khsx_date?: string | null;
  has_process?: boolean;
  process_created_at?: string | null;
  has_unit_price?: boolean;
  unit_price?: number | null;
  currency?: string;
  price_created_at?: string | null;
  price_applied_at?: string | null;
  notes: string | null;
  updated_at: string;
}

export interface StStagesProgress {
  completedCount: number;
  totalCount: 7;
  percentage: number;
  allCompleted: boolean;
  nextPendingStageKey: StStageKey | null;
}

export interface StProductWithStatus {
  product: StProduct;
  status: StNewProductStatus | null;
  stageProgress: StStagesProgress;
  isCompleted: boolean;
  currentWaitingStep: StWorkflowStepKey | null;
  waitingLabel: string;
  completionDays: number | null;
}

export interface StChangeRequest {
  id: string;
  request_code: string | null;
  department: string;
  assigned_group: string | null;
  process_stage: string | null;
  content: string;
  received_at: string;
  product_code: string;
  specification: string;
  status: StChangeRequestStatus;
  processed_at: string | null;
  applied_version: string | null;
  notes: string | null;
  attachment_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StCustomerQuote {
  id: string;
  quote_code: string | null;
  customer_short_name: string | null;
  status: string;
  quoted_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface StRealtimeChangeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRow: Record<string, unknown> | null;
  oldRow: Record<string, unknown> | null;
}

export type StOverviewPeriodMode = 'last_month' | 'this_month' | 'custom';
export type StReportPeriodMode = 'day' | 'month' | 'year';

export interface StResolvedPeriodRange {
  currentStart: string;
  currentEnd: string;
  prevStart: string;
  prevEnd: string;
  currentLabel: string;
  prevLabel: string;
}

export interface StPendingStepMetric {
  stepKey: StWorkflowStepKey;
  label: string;
  waitingLabel: string;
  count: number;
}

export interface StOverviewMetrics {
  completedInPeriodCount: number;
  completedInPrevPeriodCount: number;
  completedDelta: number;
  inProgressTotalCount: number;
  pendingStepCounts: StPendingStepMetric[];
  avgCompletionDaysInPeriod: number | null;
  avgCompletionDaysAllCompleted: number | null;
  requestsInPeriodCount: number;
  requestsInPrevPeriodCount: number;
  requestsUniqueInPeriodCount: number;
  requestsUniqueInPrevPeriodCount: number;
  requestsByDepartment: Array<{ department: string; count: number }>;
  requestsByStatus: Array<{ status: StChangeRequestStatus; count: number }>;
  quotesTotalCount: number;
  quotesQuotedCount: number;
  quotesRemainingCount: number;
}

export interface StReportComparisonRow {
  key: string;
  label: string;
  currentValue: number;
  previousValue: number;
  delta: number;
  unit: string;
  note: string;
}

const DEFAULT_TIMEZONE = 'Asia/Ho_Chi_Minh';

export function getLocalIsoDateToday(referenceDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DEFAULT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(referenceDate);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export function getLocalYearMonth(referenceDate: Date = new Date()): {
  year: number;
  month: number;
} {
  const iso = getLocalIsoDateToday(referenceDate);
  const [y, m] = iso.split('-').map(Number);
  return { year: y, month: m };
}

export function toIsoDateOnly(input?: string | null): string {
  if (!input) return '';
  const trimmed = String(input).trim();
  if (!trimmed) return '';
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    return trimmed;
  }
  const prefixMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ]/);
  if (trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return getLocalIsoDateToday(parsed);
    }
  }
  if (prefixMatch) {
    return `${prefixMatch[1]}-${prefixMatch[2]}-${prefixMatch[3]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  return getLocalIsoDateToday(parsed);
}

export function formatStDateVN(input?: string | null): string {
  const iso = toIsoDateOnly(input);
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatNumberVN(num: number): string {
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatUnitPrice(
  amount?: number | null,
  currency: string = 'VND'
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  const formatted = new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 4,
  }).format(amount);
  return `${formatted} ${currency || 'VND'}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function shiftIsoDateByDays(isoDate: string, deltaDays: number): string {
  const normalized = toIsoDateOnly(isoDate);
  if (!normalized) return '';
  const [y, m, d] = normalized.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(
    dt.getUTCDate()
  )}`;
}

export function calculateCompletionDays(
  registeredDate?: string | null,
  stDate?: string | null
): number | null {
  const startIso = toIsoDateOnly(registeredDate);
  const endIso = toIsoDateOnly(stDate);
  if (!startIso || !endIso) return null;

  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  const diffDays = Math.round((endMs - startMs) / 86400000);
  return diffDays >= 0 ? diffDays : 0;
}

export function hasEffectiveSigning(
  status?: Partial<StNewProductStatus> | null
): boolean {
  if (!status) return false;
  return Boolean(
    status.has_signing || (status.has_st && toIsoDateOnly(status.st_date))
  );
}

export function computeStagesProgress(
  status?: Partial<StNewProductStatus> | null
): StStagesProgress {
  let completedCount = 0;
  let nextPendingStageKey: StStageKey | null = null;
  for (const stage of ST_PRODUCTION_STAGES) {
    const done = Boolean(status?.[stage.boolField]);
    if (done) {
      completedCount += 1;
    } else if (!nextPendingStageKey) {
      nextPendingStageKey = stage.key;
    }
  }
  const hasProcessErpScore = status?.has_process_erp ? 10 : 0;
  const stagesScore = completedCount * 10;
  const hasStDone = Boolean(status?.has_st && toIsoDateOnly(status?.st_date));
  const hasSigningScore = status?.has_signing || hasStDone ? 10 : 0;
  const hasStScore = hasStDone ? 10 : 0;
  const percentage = Math.min(
    100,
    hasProcessErpScore + stagesScore + hasSigningScore + hasStScore
  );
  return {
    completedCount,
    totalCount: 7,
    percentage,
    allCompleted: completedCount === 7,
    nextPendingStageKey,
  };
}

export function isNewProductCompleted(
  status?: Partial<StNewProductStatus> | null
): boolean {
  if (!status) return false;
  const stageProgress = computeStagesProgress(status);
  return Boolean(
    status.has_process_erp &&
      stageProgress.allCompleted &&
      hasEffectiveSigning(status) &&
      status.has_st &&
      toIsoDateOnly(status.st_date)
  );
}

export function getPendingWorkflowStep(
  status?: Partial<StNewProductStatus> | null
): StWorkflowStepMeta | null {
  if (isNewProductCompleted(status)) return null;
  if (!status?.has_process_erp) {
    return ST_WORKFLOW_STEPS[0];
  }
  const stageProgress = computeStagesProgress(status);
  if (!stageProgress.allCompleted) {
    return ST_WORKFLOW_STEPS[1];
  }
  if (!hasEffectiveSigning(status)) {
    return ST_WORKFLOW_STEPS[2];
  }
  return ST_WORKFLOW_STEPS[3];
}

export function getNewProductWaitingLabel(
  status?: Partial<StNewProductStatus> | null
): string {
  const pending = getPendingWorkflowStep(status);
  return pending ? pending.waitingLabel : 'Hoàn thành';
}

export function mergeProductsWithStatus(
  products: StProduct[],
  statuses: StNewProductStatus[]
): StProductWithStatus[] {
  const statusByProductId = new Map<string, StNewProductStatus>();
  for (const st of statuses) {
    if (st.product_id) {
      statusByProductId.set(st.product_id, st);
    }
  }

  return products.map((product) => {
    const status = statusByProductId.get(product.id) || null;
    const stageProgress = computeStagesProgress(status);
    const isCompleted = isNewProductCompleted(status);
    const pendingStep = getPendingWorkflowStep(status);
    const completionDays = isCompleted
      ? calculateCompletionDays(product.created_at, status?.st_date)
      : null;

    return {
      product,
      status,
      stageProgress,
      isCompleted,
      currentWaitingStep: pendingStep ? pendingStep.key : null,
      waitingLabel: pendingStep ? pendingStep.waitingLabel : 'Hoàn thành',
      completionDays,
    };
  });
}

export function buildMonthRange(year: number, month: number): {
  start: string;
  end: string;
  label: string;
} {
  const lastDay = daysInMonth(year, month);
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(lastDay)}`,
    label: `Tháng ${pad2(month)}/${year}`,
  };
}

export function getPreviousYearMonth(
  year: number,
  month: number
): { year: number; month: number } {
  if (month <= 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

export function resolveOverviewPeriodRange(
  mode: StOverviewPeriodMode,
  customYear: number,
  customMonth: number,
  referenceDate: Date = new Date()
): StResolvedPeriodRange {
  const nowYM = getLocalYearMonth(referenceDate);
  let targetYM = nowYM;
  if (mode === 'last_month') {
    targetYM = getPreviousYearMonth(nowYM.year, nowYM.month);
  } else if (mode === 'custom') {
    targetYM = { year: customYear, month: customMonth };
  }

  const prevYM = getPreviousYearMonth(targetYM.year, targetYM.month);
  const current = buildMonthRange(targetYM.year, targetYM.month);
  const prev = buildMonthRange(prevYM.year, prevYM.month);

  return {
    currentStart: current.start,
    currentEnd: current.end,
    prevStart: prev.start,
    prevEnd: prev.end,
    currentLabel: current.label,
    prevLabel: prev.label,
  };
}

export function resolveReportPeriodRange(
  mode: StReportPeriodMode,
  params: {
    dayMode?: 'single' | 'range';
    singleDay?: string;
    rangeStart?: string;
    rangeEnd?: string;
    year: number;
    month: number;
  },
  referenceDate: Date = new Date()
): StResolvedPeriodRange {
  if (mode === 'day') {
    const todayIso = getLocalIsoDateToday(referenceDate);
    const isRange = params.dayMode === 'range';
    const rawStart = toIsoDateOnly(
      isRange ? params.rangeStart : params.singleDay
    ) || todayIso;
    const rawEnd = toIsoDateOnly(
      isRange ? params.rangeEnd : params.singleDay
    ) || rawStart;

    const currentStart = rawStart <= rawEnd ? rawStart : rawEnd;
    const currentEnd = rawStart <= rawEnd ? rawEnd : rawStart;

    const [sy, sm, sd] = currentStart.split('-').map(Number);
    const [ey, em, ed] = currentEnd.split('-').map(Number);
    const spanDays =
      Math.max(
        1,
        Math.round(
          (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000
        ) + 1
      );

    const prevEnd = shiftIsoDateByDays(currentStart, -1);
    const prevStart = shiftIsoDateByDays(prevEnd, -(spanDays - 1));

    return {
      currentStart,
      currentEnd,
      prevStart,
      prevEnd,
      currentLabel:
        currentStart === currentEnd
          ? `Ngày ${formatStDateVN(currentStart)}`
          : `${formatStDateVN(currentStart)} – ${formatStDateVN(currentEnd)}`,
      prevLabel:
        prevStart === prevEnd
          ? `Ngày ${formatStDateVN(prevStart)}`
          : `${formatStDateVN(prevStart)} – ${formatStDateVN(prevEnd)}`,
    };
  }

  if (mode === 'year') {
    const y = params.year;
    const py = y - 1;
    return {
      currentStart: `${y}-01-01`,
      currentEnd: `${y}-12-31`,
      prevStart: `${py}-01-01`,
      prevEnd: `${py}-12-31`,
      currentLabel: `Năm ${y}`,
      prevLabel: `Năm ${py}`,
    };
  }

  const cur = buildMonthRange(params.year, params.month);
  const prevYM = getPreviousYearMonth(params.year, params.month);
  const prev = buildMonthRange(prevYM.year, prevYM.month);
  return {
    currentStart: cur.start,
    currentEnd: cur.end,
    prevStart: prev.start,
    prevEnd: prev.end,
    currentLabel: cur.label,
    prevLabel: prev.label,
  };
}

export function isDateInRange(
  dateInput: string | null | undefined,
  startIso: string,
  endIso: string
): boolean {
  const iso = toIsoDateOnly(dateInput);
  if (!iso) return false;
  return iso >= startIso && iso <= endIso;
}

export function isQuoteCompleted(quote: StCustomerQuote): boolean {
  if (quote.quoted_at && toIsoDateOnly(quote.quoted_at)) return true;
  const st = (quote.status || '').trim().toLowerCase();
  return (
    st === 'đã báo giá' ||
    st === 'da bao gia' ||
    st === 'quoted' ||
    st === 'completed' ||
    st === 'hoàn thành'
  );
}

export function computeStOverviewMetrics(params: {
  productsWithStatus: StProductWithStatus[];
  changeRequests: StChangeRequest[];
  quotes: StCustomerQuote[];
  departments: string[];
  currentStart: string;
  currentEnd: string;
  prevStart: string;
  prevEnd: string;
}): StOverviewMetrics {
  const {
    productsWithStatus,
    changeRequests,
    quotes,
    departments,
    currentStart,
    currentEnd,
    prevStart,
    prevEnd,
  } = params;

  const completedInPeriod = productsWithStatus.filter(
    (item) =>
      item.isCompleted &&
      isDateInRange(item.status?.st_date, currentStart, currentEnd)
  );
  const completedInPrevPeriod = productsWithStatus.filter(
    (item) =>
      item.isCompleted &&
      isDateInRange(item.status?.st_date, prevStart, prevEnd)
  );

  const inProgressItems = productsWithStatus.filter((item) => !item.isCompleted);
  const pendingStepMap = new Map<StWorkflowStepKey, number>();
  for (const step of ST_WORKFLOW_STEPS) {
    pendingStepMap.set(step.key, 0);
  }
  for (const item of inProgressItems) {
    const stepKey = item.currentWaitingStep || 'process_erp';
    pendingStepMap.set(stepKey, (pendingStepMap.get(stepKey) || 0) + 1);
  }
  const pendingStepCounts: StPendingStepMetric[] = ST_WORKFLOW_STEPS.map(
    (step) => ({
      stepKey: step.key,
      label: step.label,
      waitingLabel: step.waitingLabel,
      count: pendingStepMap.get(step.key) || 0,
    })
  );

  const periodDays = completedInPeriod
    .map((item) => item.completionDays)
    .filter((d): d is number => d !== null);
  const avgCompletionDaysInPeriod =
    periodDays.length > 0
      ? Number(
          (
            periodDays.reduce((sum, val) => sum + val, 0) / periodDays.length
          ).toFixed(1)
        )
      : null;

  const allCompletedDays = productsWithStatus
    .filter((item) => item.isCompleted)
    .map((item) => item.completionDays)
    .filter((d): d is number => d !== null);
  const avgCompletionDaysAllCompleted =
    allCompletedDays.length > 0
      ? Number(
          (
            allCompletedDays.reduce((sum, val) => sum + val, 0) /
            allCompletedDays.length
          ).toFixed(1)
        )
      : null;

  const requestsInPeriod = changeRequests.filter((req) =>
    isDateInRange(req.received_at, currentStart, currentEnd)
  );
  const requestsInPrevPeriod = changeRequests.filter((req) =>
    isDateInRange(req.received_at, prevStart, prevEnd)
  );

  const deptCountMap = new Map<string, number>();
  for (const dept of departments) {
    const clean = dept.trim();
    if (clean && !deptCountMap.has(clean)) {
      deptCountMap.set(clean, 0);
    }
  }
  for (const req of requestsInPeriod) {
    const cleanDept = (req.department || 'Khác').trim() || 'Khác';
    deptCountMap.set(cleanDept, (deptCountMap.get(cleanDept) || 0) + 1);
  }
  const requestsByDepartment = Array.from(deptCountMap.entries())
    .map(([department, count]) => ({ department, count }))
    .sort((a, b) => b.count - a.count || a.department.localeCompare(b.department));

  const statusCountMap = new Map<StChangeRequestStatus, number>();
  for (const s of ST_CHANGE_REQUEST_STATUSES) {
    statusCountMap.set(s, 0);
  }
  for (const req of requestsInPeriod) {
    const st = ST_CHANGE_REQUEST_STATUSES.includes(req.status)
      ? req.status
      : 'Đang kiểm tra';
    statusCountMap.set(st, (statusCountMap.get(st) || 0) + 1);
  }
  const requestsByStatus = ST_CHANGE_REQUEST_STATUSES.map((status) => ({
    status,
    count: statusCountMap.get(status) || 0,
  }));

  const quotesTotalCount = quotes.length;
  const quotesQuotedCount = quotes.filter(isQuoteCompleted).length;
  const quotesRemainingCount = Math.max(0, quotesTotalCount - quotesQuotedCount);

  return {
    completedInPeriodCount: completedInPeriod.length,
    completedInPrevPeriodCount: completedInPrevPeriod.length,
    completedDelta: completedInPeriod.length - completedInPrevPeriod.length,
    inProgressTotalCount: inProgressItems.length,
    pendingStepCounts,
    avgCompletionDaysInPeriod,
    avgCompletionDaysAllCompleted,
    requestsInPeriodCount: requestsInPeriod.length,
    requestsInPrevPeriodCount: requestsInPrevPeriod.length,
    requestsUniqueInPeriodCount: countUniqueChangeRequestSheets(requestsInPeriod),
    requestsUniqueInPrevPeriodCount:
      countUniqueChangeRequestSheets(requestsInPrevPeriod),
    requestsByDepartment,
    requestsByStatus,
    quotesTotalCount,
    quotesQuotedCount,
    quotesRemainingCount,
  };
}

export function computeStReportComparison(params: {
  productsWithStatus: StProductWithStatus[];
  changeRequests: StChangeRequest[];
  quotes: StCustomerQuote[];
  currentStart: string;
  currentEnd: string;
  prevStart: string;
  prevEnd: string;
}): StReportComparisonRow[] {
  const {
    productsWithStatus,
    changeRequests,
    quotes,
    currentStart,
    currentEnd,
    prevStart,
    prevEnd,
  } = params;

  const regCur = productsWithStatus.filter((p) =>
    isDateInRange(p.product.created_at, currentStart, currentEnd)
  ).length;
  const regPrev = productsWithStatus.filter((p) =>
    isDateInRange(p.product.created_at, prevStart, prevEnd)
  ).length;

  const procCur = productsWithStatus.filter(
    (p) =>
      p.status?.has_process_erp &&
      isDateInRange(p.status.process_erp_date, currentStart, currentEnd)
  ).length;
  const procPrev = productsWithStatus.filter(
    (p) =>
      p.status?.has_process_erp &&
      isDateInRange(p.status.process_erp_date, prevStart, prevEnd)
  ).length;

  const doneCurList = productsWithStatus.filter(
    (p) =>
      p.isCompleted &&
      isDateInRange(p.status?.st_date, currentStart, currentEnd)
  );
  const donePrevList = productsWithStatus.filter(
    (p) =>
      p.isCompleted &&
      isDateInRange(p.status?.st_date, prevStart, prevEnd)
  );

  const avgDaysCur = (() => {
    const days = doneCurList
      .map((i) => i.completionDays)
      .filter((d): d is number => d !== null);
    return days.length > 0
      ? Number((days.reduce((a, b) => a + b, 0) / days.length).toFixed(1))
      : 0;
  })();
  const avgDaysPrev = (() => {
    const days = donePrevList
      .map((i) => i.completionDays)
      .filter((d): d is number => d !== null);
    return days.length > 0
      ? Number((days.reduce((a, b) => a + b, 0) / days.length).toFixed(1))
      : 0;
  })();

  const reqRecCurList = changeRequests.filter((r) =>
    isDateInRange(r.received_at, currentStart, currentEnd)
  );
  const reqRecPrevList = changeRequests.filter((r) =>
    isDateInRange(r.received_at, prevStart, prevEnd)
  );
  const reqRecCur = reqRecCurList.length;
  const reqRecPrev = reqRecPrevList.length;
  const reqUniqueCur = countUniqueChangeRequestSheets(reqRecCurList);
  const reqUniquePrev = countUniqueChangeRequestSheets(reqRecPrevList);

  const isDoneRequestStatus = (st: StChangeRequestStatus) =>
    st === 'Đã thay đổi';
  const reqDoneCur = changeRequests.filter(
    (r) =>
      isDoneRequestStatus(r.status) &&
      isDateInRange(r.processed_at, currentStart, currentEnd)
  ).length;
  const reqDonePrev = changeRequests.filter(
    (r) =>
      isDoneRequestStatus(r.status) &&
      isDateInRange(r.processed_at, prevStart, prevEnd)
  ).length;

  const quoteCur = quotes.filter(
    (q) =>
      isQuoteCompleted(q) &&
      isDateInRange(q.quoted_at || q.created_at, currentStart, currentEnd)
  ).length;
  const quotePrev = quotes.filter(
    (q) =>
      isQuoteCompleted(q) &&
      isDateInRange(q.quoted_at || q.created_at, prevStart, prevEnd)
  ).length;

  return [
    {
      key: 'new_products_registered',
      label: 'Mã hàng mới đăng ký',
      currentValue: regCur,
      previousValue: regPrev,
      delta: regCur - regPrev,
      unit: 'mã',
      note: 'Số mã sản phẩm được đăng ký mới trong kỳ',
    },
    {
      key: 'process_created',
      label: 'Mã hàng đã tạo Quy trình ERP',
      currentValue: procCur,
      previousValue: procPrev,
      delta: procCur - procPrev,
      unit: 'mã',
      note: 'Tính theo Ngày tạo QT (Quy trình ERP)',
    },
    {
      key: 'mass_production_completed',
      label: 'Mã hàng hoàn thành (Đơn giá mới)',
      currentValue: doneCurList.length,
      previousValue: donePrevList.length,
      delta: doneCurList.length - donePrevList.length,
      unit: 'mã',
      note: 'Hoàn thành Quy trình ERP + 7 công đoạn (100%) + ST (theo Ngày áp dụng)',
    },
    {
      key: 'avg_completion_days',
      label: 'Thời gian hoàn thành trung bình',
      currentValue: avgDaysCur,
      previousValue: avgDaysPrev,
      delta: Number((avgDaysCur - avgDaysPrev).toFixed(1)),
      unit: 'ngày',
      note: 'Trung bình từ ngày đăng ký đến Ngày áp dụng ST',
    },
    {
      key: 'change_requests_received',
      label: 'Phiếu yêu cầu tiếp nhận (hạng mục)',
      currentValue: reqRecCur,
      previousValue: reqRecPrev,
      delta: reqRecCur - reqRecPrev,
      unit: 'hạng mục',
      note: `Tính theo ngày nhận YC · Tương ứng ${reqUniqueCur} tờ phiếu (kỳ trước: ${reqUniquePrev} tờ)`,
    },
    {
      key: 'change_requests_processed',
      label: 'Phiếu yêu cầu đã thay đổi / áp dụng',
      currentValue: reqDoneCur,
      previousValue: reqDonePrev,
      delta: reqDoneCur - reqDonePrev,
      unit: 'hạng mục',
      note: 'Trạng thái Đã thay đổi theo Ngày áp dụng đơn giá thay đổi',
    },
    {
      key: 'customer_quotes_done',
      label: 'Báo giá khách hàng hoàn tất',
      currentValue: quoteCur,
      previousValue: quotePrev,
      delta: quoteCur - quotePrev,
      unit: 'báo giá',
      note: 'Đọc từ dữ liệu bảng st_customer_quotes',
    },
  ];
}

// ==========================================
// Row Normalizers & Realtime Pure Reducers
// ==========================================

export function normalizeStLineRow(row: Record<string, unknown>): StLine {
  return {
    id: String(row.id || ''),
    name: typeof row.name === 'string' ? row.name.trim() : '',
    description: typeof row.description === 'string' ? row.description : null,
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : Number(row.sort_order || 0),
    created_at:
      typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : new Date().toISOString(),
  };
}

export function normalizeStCustomerRow(row: Record<string, unknown>): StCustomer {
  return {
    id: String(row.id || ''),
    short_name: typeof row.short_name === 'string' ? row.short_name.trim() : '',
    full_name: typeof row.full_name === 'string' ? row.full_name.trim() : '',
    notes: typeof row.notes === 'string' ? row.notes : null,
    created_at:
      typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : new Date().toISOString(),
  };
}

export function normalizeStProductRow(row: Record<string, unknown>): StProduct {
  const nowIso = new Date().toISOString();
  return {
    id: String(row.id || ''),
    line_name: typeof row.line_name === 'string' ? row.line_name.trim() : '',
    customer_short_name:
      typeof row.customer_short_name === 'string'
        ? row.customer_short_name.trim()
        : '',
    product_name:
      typeof row.product_name === 'string' ? row.product_name.trim() : '',
    product_code:
      typeof row.product_code === 'string' ? row.product_code.trim() : '',
    specification:
      typeof row.specification === 'string' ? row.specification.trim() : '',
    image_url: typeof row.image_url === 'string' && row.image_url.trim() ? row.image_url.trim() : null,
    created_at:
      typeof row.created_at === 'string' && row.created_at ? row.created_at : nowIso,
    updated_at:
      typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : nowIso,
  };
}

const ST_STEPS_MARKER_REGEX = /\n?\[ST_STEPS_JSON:(\{[\s\S]*?\})\]\s*$/;

export interface StEncodedStepsPayload {
  hq?: boolean;
  qd?: string | null;
  hb?: boolean;
  bd?: string | null;
  hs?: boolean;
  sd?: string | null;
  hk?: boolean;
  kd?: string | null;
  hp?: boolean;
  pd?: string | null;
  // 7 production stages (WIN -> FIN)
  sw?: boolean;
  swd?: string | null;
  sc?: boolean;
  scd?: string | null;
  ss?: boolean;
  ssd?: string | null;
  sa?: boolean;
  sad?: string | null;
  si?: boolean;
  sid?: string | null;
  s2?: boolean;
  s2d?: string | null;
  sf?: boolean;
  sfd?: string | null;
  hsg?: boolean;
  sgd?: string | null;
  hst?: boolean;
  std?: string | null;
}

export function extractEncodedStepsFromNotes(rawNotes: string | null | undefined): {
  cleanNotes: string | null;
  steps: StEncodedStepsPayload | null;
} {
  if (typeof rawNotes !== 'string') {
    return { cleanNotes: null, steps: null };
  }
  const match = rawNotes.match(ST_STEPS_MARKER_REGEX);
  if (!match) {
    const trimmed = rawNotes.trim();
    return { cleanNotes: trimmed || null, steps: null };
  }
  const cleanText = rawNotes.slice(0, match.index).trim();
  try {
    const parsed = JSON.parse(match[1]) as StEncodedStepsPayload;
    return {
      cleanNotes: cleanText || null,
      steps: parsed && typeof parsed === 'object' ? parsed : null,
    };
  } catch {
    return { cleanNotes: cleanText || null, steps: null };
  }
}

export function encodeStepsIntoNotes(
  userNotes: string | null | undefined,
  status: {
    has_quote?: boolean;
    quote_date?: string | null;
    has_bom_erp?: boolean;
    bom_erp_date?: string | null;
    has_spec_erp?: boolean;
    spec_erp_date?: string | null;
    has_khsx?: boolean;
    khsx_date?: string | null;
    has_process_erp: boolean;
    process_erp_date: string | null;
    has_stage_win?: boolean;
    stage_win_date?: string | null;
    has_stage_cut?: boolean;
    stage_cut_date?: string | null;
    has_stage_sol?: boolean;
    stage_sol_date?: string | null;
    has_stage_ass?: boolean;
    stage_ass_date?: string | null;
    has_stage_imp?: boolean;
    stage_imp_date?: string | null;
    has_stage_sol2?: boolean;
    stage_sol2_date?: string | null;
    has_stage_fin?: boolean;
    stage_fin_date?: string | null;
    has_signing?: boolean;
    signing_date?: string | null;
    has_st: boolean;
    st_date: string | null;
  }
): string {
  const clean = (userNotes || '').trim();
  const payload: StEncodedStepsPayload = {
    ...(status.has_quote ? { hq: true, qd: status.quote_date || null } : {}),
    ...(status.has_bom_erp ? { hb: true, bd: status.bom_erp_date || null } : {}),
    ...(status.has_spec_erp ? { hs: true, sd: status.spec_erp_date || null } : {}),
    ...(status.has_khsx ? { hk: true, kd: status.khsx_date || null } : {}),
    hp: Boolean(status.has_process_erp),
    pd: status.process_erp_date || null,
    ...(status.has_stage_win
      ? { sw: true, swd: status.stage_win_date || null }
      : {}),
    ...(status.has_stage_cut
      ? { sc: true, scd: status.stage_cut_date || null }
      : {}),
    ...(status.has_stage_sol
      ? { ss: true, ssd: status.stage_sol_date || null }
      : {}),
    ...(status.has_stage_ass
      ? { sa: true, sad: status.stage_ass_date || null }
      : {}),
    ...(status.has_stage_imp
      ? { si: true, sid: status.stage_imp_date || null }
      : {}),
    ...(status.has_stage_sol2
      ? { s2: true, s2d: status.stage_sol2_date || null }
      : {}),
    ...(status.has_stage_fin
      ? { sf: true, sfd: status.stage_fin_date || null }
      : {}),
    ...(status.has_signing
      ? { hsg: true, sgd: status.signing_date || null }
      : {}),
    hst: Boolean(status.has_st),
    std: status.st_date || null,
  };
  const marker = `[ST_STEPS_JSON:${JSON.stringify(payload)}]`;
  return clean ? `${clean}\n${marker}` : marker;
}

export function normalizeStNewProductStatusRow(
  row: Record<string, unknown>
): StNewProductStatus {
  const rawPrice = row.unit_price;
  const parsedPrice =
    rawPrice === null || rawPrice === undefined || rawPrice === ''
      ? null
      : Number(rawPrice);

  const { cleanNotes, steps: encodedSteps } = extractEncodedStepsFromNotes(
    typeof row.notes === 'string' ? row.notes : null
  );

  const hasNativeWorkflowColumns =
    'has_process_erp' in row ||
    'has_st' in row ||
    'process_erp_date' in row ||
    'st_date' in row;

  const hasNativeStageColumns =
    'has_stage_win' in row ||
    'has_stage_cut' in row ||
    'has_stage_fin' in row;

  const hasNativeSigningColumns =
    'has_signing' in row || 'signing_date' in row;

  const normDate = (val: unknown): string | null =>
    toIsoDateOnly(typeof val === 'string' ? val : null) || null;

  const has_process_erp = hasNativeWorkflowColumns
    ? Boolean(row.has_process_erp)
    : encodedSteps
    ? Boolean(encodedSteps.hp)
    : Boolean(row.has_process);
  const process_erp_date = hasNativeWorkflowColumns
    ? normDate(row.process_erp_date)
    : encodedSteps
    ? normDate(encodedSteps.pd)
    : normDate(row.process_created_at);

  const has_signing = hasNativeSigningColumns
    ? Boolean(row.has_signing)
    : Boolean(encodedSteps?.hsg);
  const signing_date = hasNativeSigningColumns
    ? normDate(row.signing_date)
    : normDate(encodedSteps?.sgd);

  const legacyAppliedDate = normDate(row.price_applied_at);
  const has_st = hasNativeWorkflowColumns
    ? Boolean(row.has_st)
    : encodedSteps
    ? Boolean(encodedSteps.hst)
    : Boolean((has_process_erp || row.has_unit_price) && legacyAppliedDate);
  const st_date = hasNativeWorkflowColumns
    ? normDate(row.st_date)
    : encodedSteps
    ? normDate(encodedSteps.std) ||
      (encodedSteps.hst ? legacyAppliedDate : null)
    : legacyAppliedDate;

  const readStageBool = (
    nativeKey: StStageBoolField,
    encodedKey: keyof StEncodedStepsPayload
  ): boolean =>
    hasNativeStageColumns
      ? Boolean(row[nativeKey])
      : Boolean(encodedSteps?.[encodedKey]);

  const readStageDate = (
    nativeKey: StStageDateField,
    encodedKey: keyof StEncodedStepsPayload
  ): string | null =>
    hasNativeStageColumns
      ? normDate(row[nativeKey])
      : normDate(encodedSteps?.[encodedKey]);

  return {
    id: String(row.id || ''),
    product_id: String(row.product_id || ''),
    has_process_erp,
    process_erp_date,
    has_stage_win: readStageBool('has_stage_win', 'sw'),
    stage_win_date: readStageDate('stage_win_date', 'swd'),
    has_stage_cut: readStageBool('has_stage_cut', 'sc'),
    stage_cut_date: readStageDate('stage_cut_date', 'scd'),
    has_stage_sol: readStageBool('has_stage_sol', 'ss'),
    stage_sol_date: readStageDate('stage_sol_date', 'ssd'),
    has_stage_ass: readStageBool('has_stage_ass', 'sa'),
    stage_ass_date: readStageDate('stage_ass_date', 'sad'),
    has_stage_imp: readStageBool('has_stage_imp', 'si'),
    stage_imp_date: readStageDate('stage_imp_date', 'sid'),
    has_stage_sol2: readStageBool('has_stage_sol2', 's2'),
    stage_sol2_date: readStageDate('stage_sol2_date', 's2d'),
    has_stage_fin: readStageBool('has_stage_fin', 'sf'),
    stage_fin_date: readStageDate('stage_fin_date', 'sfd'),
    has_signing,
    signing_date,
    has_st,
    st_date,
    has_quote: Boolean(row.has_quote ?? encodedSteps?.hq ?? row.has_unit_price),
    quote_date:
      normDate(row.quote_date) ||
      normDate(encodedSteps?.qd) ||
      normDate(row.price_created_at),
    has_bom_erp: Boolean(row.has_bom_erp ?? encodedSteps?.hb),
    bom_erp_date: normDate(row.bom_erp_date) || normDate(encodedSteps?.bd),
    has_spec_erp: Boolean(row.has_spec_erp ?? encodedSteps?.hs),
    spec_erp_date: normDate(row.spec_erp_date) || normDate(encodedSteps?.sd),
    has_khsx: Boolean(row.has_khsx ?? encodedSteps?.hk),
    khsx_date: normDate(row.khsx_date) || normDate(encodedSteps?.kd),
    has_process: Boolean(row.has_process ?? has_process_erp),
    process_created_at: normDate(row.process_created_at) || process_erp_date,
    has_unit_price: Boolean(row.has_unit_price ?? row.has_quote),
    unit_price:
      parsedPrice !== null && !Number.isNaN(parsedPrice) ? parsedPrice : null,
    currency:
      typeof row.currency === 'string' && row.currency.trim()
        ? row.currency.trim()
        : 'VND',
    price_created_at: normDate(row.price_created_at),
    price_applied_at: legacyAppliedDate || st_date,
    notes: cleanNotes,
    updated_at:
      typeof row.updated_at === 'string' && row.updated_at
        ? row.updated_at
        : new Date().toISOString(),
  };
}

export function normalizeStChangeRequestStatus(
  raw: unknown
): StChangeRequestStatus {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return 'Đang kiểm tra';
  if (ST_CHANGE_REQUEST_STATUSES.includes(s as StChangeRequestStatus)) {
    return s as StChangeRequestStatus;
  }
  const lower = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
  if (
    lower === 'da thay doi' ||
    lower === 'da xu ly' ||
    lower === 'da ap dung' ||
    lower === 'completed' ||
    lower === 'done'
  ) {
    return 'Đã thay đổi';
  }
  if (
    lower === 'khong thay doi' ||
    lower === 'tu choi' ||
    lower === 'unchanged' ||
    lower === 'no change'
  ) {
    return 'Không thay đổi';
  }
  return 'Đang kiểm tra';
}

export function normalizeChangeRequestProcessStage(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || s === '—' || s === '-') return null;
  const upper = s.toUpperCase().replace(/\s+/g, ' ');
  const stageMap: Record<string, string> = {
    WIN: 'WINDING',
    WINDING: 'WINDING',
    CUT: 'CUTTING',
    CUTTING: 'CUTTING',
    SOL: 'SOLDER',
    SOLDER: 'SOLDER',
    ASS: 'ASSEMBLY',
    ASSEMBLY: 'ASSEMBLY',
    IMP: 'IMPREGNATION',
    IMPREGNATION: 'IMPREGNATION',
    SOL2: 'SOLDER 2',
    'SOLDER 2': 'SOLDER 2',
    SOLDER2: 'SOLDER 2',
    FIN: 'FINAL CHECK',
    'FINAL CHECK': 'FINAL CHECK',
    FINAL: 'FINAL CHECK',
  };
  return stageMap[upper] || upper;
}

function normalizePublicAttachmentUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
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

export function normalizeStChangeRequestRow(
  row: Record<string, unknown>
): StChangeRequest {
  const nowIso = new Date().toISOString();
  return {
    id: String(row.id || ''),
    request_code:
      typeof row.request_code === 'string' && row.request_code.trim()
        ? row.request_code.trim()
        : null,
    department: typeof row.department === 'string' ? row.department.trim() : '',
    assigned_group:
      typeof row.assigned_group === 'string' && row.assigned_group.trim()
        ? row.assigned_group.trim()
        : 'ST',
    process_stage: normalizeChangeRequestProcessStage(row.process_stage),
    content: typeof row.content === 'string' ? row.content.trim() : '',
    received_at:
      toIsoDateOnly(typeof row.received_at === 'string' ? row.received_at : null) ||
      getLocalIsoDateToday(),
    product_code:
      typeof row.product_code === 'string' ? row.product_code.trim() : '',
    specification:
      typeof row.specification === 'string' ? row.specification.trim() : '',
    status: normalizeStChangeRequestStatus(row.status),
    processed_at:
      toIsoDateOnly(typeof row.processed_at === 'string' ? row.processed_at : null) ||
      null,
    applied_version:
      typeof row.applied_version === 'string' && row.applied_version.trim()
        ? row.applied_version.trim()
        : null,
    notes: typeof row.notes === 'string' && row.notes.trim() ? row.notes.trim() : null,
    attachment_url: normalizePublicAttachmentUrl(row.attachment_url),
    created_at:
      typeof row.created_at === 'string' && row.created_at ? row.created_at : nowIso,
    updated_at:
      typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : nowIso,
  };
}

export function normalizeStCustomerQuoteRow(
  row: Record<string, unknown>
): StCustomerQuote {
  const nowIso = new Date().toISOString();
  return {
    id: String(row.id || ''),
    quote_code:
      typeof row.quote_code === 'string' && row.quote_code.trim()
        ? row.quote_code.trim()
        : null,
    customer_short_name:
      typeof row.customer_short_name === 'string' &&
      row.customer_short_name.trim()
        ? row.customer_short_name.trim()
        : null,
    status: typeof row.status === 'string' ? row.status.trim() : 'Chờ báo giá',
    quoted_at:
      toIsoDateOnly(typeof row.quoted_at === 'string' ? row.quoted_at : null) ||
      null,
    notes: typeof row.notes === 'string' ? row.notes : null,
    created_at:
      typeof row.created_at === 'string' && row.created_at ? row.created_at : nowIso,
    updated_at:
      typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : nowIso,
  };
}

export function applyRealtimeStRow<T extends { id: string }>(
  list: T[],
  event: StRealtimeChangeEvent,
  normalizer: (row: Record<string, unknown>) => T,
  sortFn?: (a: T, b: T) => number
): T[] {
  if (event.eventType === 'DELETE') {
    const oldId =
      event.oldRow && typeof event.oldRow.id === 'string' ? event.oldRow.id : '';
    if (!oldId) return list;
    return list.filter((item) => item.id !== oldId);
  }

  if (!event.newRow) return list;
  const normalized = normalizer(event.newRow);
  if (!normalized.id) return list;

  const exists = list.some((item) => item.id === normalized.id);
  const next = exists
    ? list.map((item) => (item.id === normalized.id ? normalized : item))
    : [normalized, ...list];

  return sortFn ? [...next].sort(sortFn) : next;
}

export type StNewProductSortMode =
  | 'process_erp_desc'
  | 'process_erp_asc'
  | 'st_date_desc'
  | 'progress_desc'
  | 'progress_asc'
  | 'code_asc';

export const ST_NEW_PRODUCT_SORT_OPTIONS: ReadonlyArray<{
  value: StNewProductSortMode;
  label: string;
}> = [
  { value: 'process_erp_desc', label: 'Ngày tạo QT (Mới nhất trước)' },
  { value: 'process_erp_asc', label: 'Ngày tạo QT (Cũ nhất trước)' },
  { value: 'st_date_desc', label: 'Ngày áp dụng ST (Mới nhất trước)' },
  { value: 'progress_desc', label: 'Tỷ lệ % hoàn thành (Cao → Thấp)' },
  { value: 'progress_asc', label: 'Tỷ lệ % hoàn thành (Thấp → Cao)' },
  { value: 'code_asc', label: 'Mã hàng (A → Z)' },
] as const;

export function getStNewProductFilterDate(item: StProductWithStatus): string {
  return (
    toIsoDateOnly(item.status?.process_erp_date) ||
    toIsoDateOnly(item.status?.st_date) ||
    ''
  );
}

export function extractAvailableYearsFromNewProducts(
  items: StProductWithStatus[],
  includeYear?: number
): number[] {
  const yearSet = new Set<number>();
  if (
    typeof includeYear === 'number' &&
    Number.isInteger(includeYear) &&
    includeYear >= 2000 &&
    includeYear <= 2100
  ) {
    yearSet.add(includeYear);
  }
  for (const item of items) {
    const iso = getStNewProductFilterDate(item);
    if (iso && iso.length >= 4) {
      const y = Number(iso.slice(0, 4));
      if (Number.isInteger(y) && y >= 2000 && y <= 2100) {
        yearSet.add(y);
      }
    }
  }
  return Array.from(yearSet).sort((a, b) => b - a);
}

export function computeNewProductStatusCounts(
  items: StProductWithStatus[]
): { total: number; completed: number; inProgress: number } {
  const total = items.length;
  const completed = items.filter((item) => item.isCompleted).length;
  return {
    total,
    completed,
    inProgress: total - completed,
  };
}

export interface StNewProductListFilters {
  searchQuery?: string;
  lineFilter?: string;
  customerFilter?: string;
  statusFilter?: 'all' | 'completed' | 'in_progress';
  yearFilter?: string;
  monthFilter?: string;
}

export function filterNewProductsList(
  items: StProductWithStatus[],
  filters: StNewProductListFilters
): StProductWithStatus[] {
  const q = (filters.searchQuery || '').trim().toLowerCase();
  const lineFilter = filters.lineFilter || 'ALL';
  const customerFilter = filters.customerFilter || 'ALL';
  const statusFilter = filters.statusFilter || 'all';
  const yearFilter = filters.yearFilter || 'ALL';
  const monthFilter = filters.monthFilter || 'ALL';

  const targetYear = yearFilter !== 'ALL' ? Number(yearFilter) : null;
  const targetMonth = monthFilter !== 'ALL' ? Number(monthFilter) : null;

  return items.filter((item) => {
    if (lineFilter !== 'ALL' && item.product.line_name !== lineFilter) {
      return false;
    }
    if (
      customerFilter !== 'ALL' &&
      item.product.customer_short_name !== customerFilter
    ) {
      return false;
    }
    if (statusFilter === 'completed' && !item.isCompleted) return false;
    if (statusFilter === 'in_progress' && item.isCompleted) return false;

    if (targetYear !== null || targetMonth !== null) {
      const effectiveDate = getStNewProductFilterDate(item);
      if (!effectiveDate) return false;
      const [yStr, mStr] = effectiveDate.split('-');
      if (targetYear !== null && Number(yStr) !== targetYear) return false;
      if (targetMonth !== null && Number(mStr) !== targetMonth) return false;
    }

    if (q) {
      const hit =
        item.product.product_code.toLowerCase().includes(q) ||
        item.product.product_name.toLowerCase().includes(q) ||
        item.product.specification.toLowerCase().includes(q) ||
        item.product.customer_short_name.toLowerCase().includes(q) ||
        item.product.line_name.toLowerCase().includes(q);
      if (!hit) return false;
    }

    return true;
  });
}

function compareCreatedAtDesc(a: StProductWithStatus, b: StProductWithStatus): number {
  const ca = a.product.created_at || '';
  const cb = b.product.created_at || '';
  if (ca !== cb) return cb.localeCompare(ca);
  return a.product.product_code.localeCompare(b.product.product_code, 'vi', {
    numeric: true,
    sensitivity: 'base',
  });
}

export function sortNewProductsList(
  items: StProductWithStatus[],
  sortMode: StNewProductSortMode
): StProductWithStatus[] {
  const copy = [...items];
  copy.sort((a, b) => {
    switch (sortMode) {
      case 'process_erp_desc': {
        const da = toIsoDateOnly(a.status?.process_erp_date);
        const db = toIsoDateOnly(b.status?.process_erp_date);
        if (da && !db) return -1;
        if (!da && db) return 1;
        if (da !== db) return db.localeCompare(da);
        return compareCreatedAtDesc(a, b);
      }
      case 'process_erp_asc': {
        const da = toIsoDateOnly(a.status?.process_erp_date);
        const db = toIsoDateOnly(b.status?.process_erp_date);
        if (da && !db) return -1;
        if (!da && db) return 1;
        if (da !== db) return da.localeCompare(db);
        return (a.product.created_at || '').localeCompare(
          b.product.created_at || ''
        ) || a.product.product_code.localeCompare(b.product.product_code, 'vi', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      case 'st_date_desc': {
        const da = toIsoDateOnly(a.status?.st_date);
        const db = toIsoDateOnly(b.status?.st_date);
        if (da && !db) return -1;
        if (!da && db) return 1;
        if (da !== db) return db.localeCompare(da);
        return compareCreatedAtDesc(a, b);
      }
      case 'progress_desc': {
        const diff = b.stageProgress.percentage - a.stageProgress.percentage;
        if (diff !== 0) return diff;
        const compDiff = (b.isCompleted ? 1 : 0) - (a.isCompleted ? 1 : 0);
        if (compDiff !== 0) return compDiff;
        return compareCreatedAtDesc(a, b);
      }
      case 'progress_asc': {
        const diff = a.stageProgress.percentage - b.stageProgress.percentage;
        if (diff !== 0) return diff;
        const compDiff = (a.isCompleted ? 1 : 0) - (b.isCompleted ? 1 : 0);
        if (compDiff !== 0) return compDiff;
        return a.product.product_code.localeCompare(
          b.product.product_code,
          'vi',
          { numeric: true, sensitivity: 'base' }
        );
      }
      case 'code_asc': {
        return a.product.product_code.localeCompare(
          b.product.product_code,
          'vi',
          { numeric: true, sensitivity: 'base' }
        );
      }
    }
  });
  return copy;
}

export function formatStageBadgeTooltip(
  stage: StProductionStageMeta,
  done: boolean,
  doneDate: string | null | undefined,
  isCurrentNext: boolean
): string {
  if (done) {
    return `${stage.name} (${stage.code}) - Hoàn thành${
      doneDate ? `: ${formatStDateVN(doneDate)}` : ''
    }`;
  }
  return `${stage.name} (${stage.code}) - ${
    isCurrentNext ? 'Đang chờ' : 'Chưa thực hiện'
  }`;
}

export function buildSingleStageInitialState(
  status: StNewProductStatus | null | undefined,
  stage: StProductionStageMeta,
  todayIso: string = getLocalIsoDateToday()
): { done: boolean; date: string } {
  const existingDone = Boolean(status?.[stage.boolField]);
  const existingDate = toIsoDateOnly(status?.[stage.dateField]);
  if (existingDone) {
    return {
      done: true,
      date: existingDate || todayIso,
    };
  }
  return {
    done: true,
    date: todayIso,
  };
}

export function buildSingleStageStatusPayload(
  item: StProductWithStatus,
  stage: StProductionStageMeta,
  done: boolean,
  dateIso: string,
  fallbackTodayIso: string = getLocalIsoDateToday()
) {
  const st = item.status;
  const cleanDate = done
    ? toIsoDateOnly(dateIso) || fallbackTodayIso
    : null;

  const base = {
    id: st?.id || null,
    product_id: item.product.id,
    has_process_erp: Boolean(st?.has_process_erp),
    process_erp_date: st?.process_erp_date || null,
    has_stage_win: Boolean(st?.has_stage_win),
    stage_win_date: st?.stage_win_date || null,
    has_stage_cut: Boolean(st?.has_stage_cut),
    stage_cut_date: st?.stage_cut_date || null,
    has_stage_sol: Boolean(st?.has_stage_sol),
    stage_sol_date: st?.stage_sol_date || null,
    has_stage_ass: Boolean(st?.has_stage_ass),
    stage_ass_date: st?.stage_ass_date || null,
    has_stage_imp: Boolean(st?.has_stage_imp),
    stage_imp_date: st?.stage_imp_date || null,
    has_stage_sol2: Boolean(st?.has_stage_sol2),
    stage_sol2_date: st?.stage_sol2_date || null,
    has_stage_fin: Boolean(st?.has_stage_fin),
    stage_fin_date: st?.stage_fin_date || null,
    has_signing: Boolean(st?.has_signing),
    signing_date: st?.signing_date || null,
    has_st: Boolean(st?.has_st),
    st_date: st?.st_date || null,
    unit_price: st?.unit_price ?? null,
    currency: st?.currency || 'VND',
    notes: st?.notes || null,
  };

  return {
    ...base,
    [stage.boolField]: done,
    [stage.dateField]: cleanDate,
  };
}

export type StSigningDisplayState = 'done' | 'waiting' | 'pending';

export function getSigningDisplayState(
  status: StNewProductStatus | null | undefined,
  allStagesCompleted: boolean
): { state: StSigningDisplayState; tooltip: string } {
  const isDone = Boolean(status?.has_signing || status?.has_st);
  if (isDone) {
    const dt = toIsoDateOnly(status?.signing_date);
    return {
      state: 'done',
      tooltip: dt
        ? `Đã trình ký: ${formatStDateVN(dt)}`
        : status?.has_signing
        ? 'Đã hoàn thành bước trình ký'
        : 'Đã áp dụng ST (hoàn thành trình ký)',
    };
  }
  if (allStagesCompleted) {
    return {
      state: 'waiting',
      tooltip: 'Chờ tạo file & trình ký',
    };
  }
  return {
    state: 'pending',
    tooltip: 'Chưa tới bước trình ký (Bấm để cập nhật nhanh)',
  };
}

export function buildSigningInitialState(
  status: StNewProductStatus | null | undefined,
  todayIso: string = getLocalIsoDateToday()
): { done: boolean; date: string } {
  const existingDone = Boolean(status?.has_signing);
  const existingDate = toIsoDateOnly(status?.signing_date);
  if (existingDone) {
    return {
      done: true,
      date: existingDate || todayIso,
    };
  }
  return {
    done: true,
    date: todayIso,
  };
}

export function buildSigningStatusPayload(
  item: StProductWithStatus,
  done: boolean,
  dateIso: string,
  fallbackTodayIso: string = getLocalIsoDateToday()
) {
  const st = item.status;
  const cleanDate = done
    ? toIsoDateOnly(dateIso) || fallbackTodayIso
    : null;

  return {
    id: st?.id || null,
    product_id: item.product.id,
    has_process_erp: Boolean(st?.has_process_erp),
    process_erp_date: st?.process_erp_date || null,
    has_stage_win: Boolean(st?.has_stage_win),
    stage_win_date: st?.stage_win_date || null,
    has_stage_cut: Boolean(st?.has_stage_cut),
    stage_cut_date: st?.stage_cut_date || null,
    has_stage_sol: Boolean(st?.has_stage_sol),
    stage_sol_date: st?.stage_sol_date || null,
    has_stage_ass: Boolean(st?.has_stage_ass),
    stage_ass_date: st?.stage_ass_date || null,
    has_stage_imp: Boolean(st?.has_stage_imp),
    stage_imp_date: st?.stage_imp_date || null,
    has_stage_sol2: Boolean(st?.has_stage_sol2),
    stage_sol2_date: st?.stage_sol2_date || null,
    has_stage_fin: Boolean(st?.has_stage_fin),
    stage_fin_date: st?.stage_fin_date || null,
    has_signing: done,
    signing_date: cleanDate,
    has_st: Boolean(st?.has_st),
    st_date: st?.st_date || null,
    unit_price: st?.unit_price ?? null,
    currency: st?.currency || 'VND',
    notes: st?.notes || null,
  };
}

// ==========================================
// Change Requests Filtering, Sorting & Request Code Helpers
// ==========================================

export function countUniqueChangeRequestSheets(
  requests: StChangeRequest[]
): number {
  const keys = new Set<string>();
  for (const req of requests) {
    const code = (req.request_code || '').trim();
    if (code) {
      keys.add(`CODE:${code.toUpperCase()}`);
    } else if (req.id) {
      keys.add(`ID:${req.id}`);
    } else {
      keys.add(`ROW:${req.received_at}|${req.department}|${req.content}`);
    }
  }
  return keys.size;
}

export function generateNextRequestCode(
  existingRequests: StChangeRequest[],
  receivedIsoDate: string = getLocalIsoDateToday()
): string {
  const iso = toIsoDateOnly(receivedIsoDate) || getLocalIsoDateToday();
  const compactDate = iso.replace(/-/g, '');
  const prefix = `YC-${compactDate}-`;
  let maxSeq = 0;
  for (const req of existingRequests) {
    const code = (req.request_code || '').trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const suffix = code.slice(prefix.length);
      const parsed = Number(suffix);
      if (Number.isInteger(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(2, '0')}`;
}

export function extractAvailableYearsFromChangeRequests(
  requests: StChangeRequest[],
  includeYear?: number
): number[] {
  const yearSet = new Set<number>();
  if (
    typeof includeYear === 'number' &&
    Number.isInteger(includeYear) &&
    includeYear >= 2000 &&
    includeYear <= 2100
  ) {
    yearSet.add(includeYear);
  }
  for (const req of requests) {
    const iso = toIsoDateOnly(req.received_at);
    if (iso && iso.length >= 4) {
      const y = Number(iso.slice(0, 4));
      if (Number.isInteger(y) && y >= 2000 && y <= 2100) {
        yearSet.add(y);
      }
    }
  }
  return Array.from(yearSet).sort((a, b) => b - a);
}

export interface StChangeRequestListFilters {
  searchQuery?: string;
  yearFilter?: string;
  monthFilter?: string;
  deptFilter?: string;
  stageFilter?: string;
  statusFilter?: 'ALL' | StChangeRequestStatus;
}

export function computeChangeRequestStatusCounts(
  requests: StChangeRequest[]
): {
  total: number;
  checking: number;
  changed: number;
  unchanged: number;
  uniqueSheets: number;
} {
  let checking = 0;
  let changed = 0;
  let unchanged = 0;
  for (const req of requests) {
    if (req.status === 'Đã thay đổi') changed += 1;
    else if (req.status === 'Không thay đổi') unchanged += 1;
    else checking += 1;
  }
  return {
    total: requests.length,
    checking,
    changed,
    unchanged,
    uniqueSheets: countUniqueChangeRequestSheets(requests),
  };
}

export function filterChangeRequestsList(
  requests: StChangeRequest[],
  filters: StChangeRequestListFilters
): StChangeRequest[] {
  const q = (filters.searchQuery || '').trim().toLowerCase();
  const yearFilter = filters.yearFilter || 'ALL';
  const monthFilter = filters.monthFilter || 'ALL';
  const deptFilter = filters.deptFilter || 'ALL';
  const stageFilter = filters.stageFilter || 'ALL';
  const statusFilter = filters.statusFilter || 'ALL';

  const targetYear = yearFilter !== 'ALL' ? Number(yearFilter) : null;
  const targetMonth = monthFilter !== 'ALL' ? Number(monthFilter) : null;

  return requests.filter((req) => {
    if (deptFilter !== 'ALL' && req.department !== deptFilter) {
      return false;
    }
    if (stageFilter !== 'ALL') {
      if ((req.process_stage || '') !== stageFilter) return false;
    }
    if (statusFilter !== 'ALL' && req.status !== statusFilter) {
      return false;
    }
    if (targetYear !== null || targetMonth !== null) {
      const iso = toIsoDateOnly(req.received_at);
      if (!iso) return false;
      const [yStr, mStr] = iso.split('-');
      if (targetYear !== null && Number(yStr) !== targetYear) return false;
      if (targetMonth !== null && Number(mStr) !== targetMonth) return false;
    }
    if (q) {
      const hit =
        (req.request_code || '').toLowerCase().includes(q) ||
        req.product_code.toLowerCase().includes(q) ||
        req.specification.toLowerCase().includes(q) ||
        req.content.toLowerCase().includes(q) ||
        req.department.toLowerCase().includes(q) ||
        (req.process_stage || '').toLowerCase().includes(q) ||
        (req.assigned_group || '').toLowerCase().includes(q) ||
        (req.applied_version || '').toLowerCase().includes(q) ||
        (req.notes || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

export type StChangeRequestSortMode =
  | 'received_desc'
  | 'received_asc'
  | 'processed_desc'
  | 'status_asc'
  | 'product_code_asc';

export const ST_CHANGE_REQUEST_SORT_OPTIONS: ReadonlyArray<{
  value: StChangeRequestSortMode;
  label: string;
}> = [
  { value: 'received_desc', label: 'Ngày nhận YC (Mới nhất trước)' },
  { value: 'received_asc', label: 'Ngày nhận YC (Cũ nhất trước)' },
  { value: 'processed_desc', label: 'Ngày áp dụng đơn giá (Mới nhất trước)' },
  { value: 'status_asc', label: 'Tình trạng (Đang kiểm tra → Hoàn tất)' },
  { value: 'product_code_asc', label: 'Mã hàng (A → Z)' },
] as const;

const CHANGE_REQUEST_STATUS_ORDER: Record<StChangeRequestStatus, number> = {
  'Đang kiểm tra': 0,
  'Đã thay đổi': 1,
  'Không thay đổi': 2,
};

export function sortChangeRequestsList(
  requests: StChangeRequest[],
  sortMode: StChangeRequestSortMode
): StChangeRequest[] {
  const copy = [...requests];
  copy.sort((a, b) => {
    const compareCreatedDesc = () =>
      (b.created_at || '').localeCompare(a.created_at || '') ||
      (b.request_code || '').localeCompare(a.request_code || '', 'vi', {
        numeric: true,
      });

    switch (sortMode) {
      case 'received_desc': {
        const da = toIsoDateOnly(a.received_at);
        const db = toIsoDateOnly(b.received_at);
        if (da !== db) return db.localeCompare(da);
        return compareCreatedDesc();
      }
      case 'received_asc': {
        const da = toIsoDateOnly(a.received_at);
        const db = toIsoDateOnly(b.received_at);
        if (da !== db) return da.localeCompare(db);
        return (a.created_at || '').localeCompare(b.created_at || '');
      }
      case 'processed_desc': {
        const da = toIsoDateOnly(a.processed_at);
        const db = toIsoDateOnly(b.processed_at);
        if (da && !db) return -1;
        if (!da && db) return 1;
        if (da !== db) return db.localeCompare(da);
        return compareCreatedDesc();
      }
      case 'status_asc': {
        const diff =
          CHANGE_REQUEST_STATUS_ORDER[a.status] -
          CHANGE_REQUEST_STATUS_ORDER[b.status];
        if (diff !== 0) return diff;
        const da = toIsoDateOnly(a.received_at);
        const db = toIsoDateOnly(b.received_at);
        if (da !== db) return db.localeCompare(da);
        return compareCreatedDesc();
      }
      case 'product_code_asc': {
        return (
          (a.product_code || 'ZZZ').localeCompare(
            b.product_code || 'ZZZ',
            'vi',
            { numeric: true, sensitivity: 'base' }
          ) || compareCreatedDesc()
        );
      }
    }
  });
  return copy;
}


