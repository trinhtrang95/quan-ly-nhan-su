import { getCompanyWeeksOfYear } from './departmentKpiLogic';
import { addDaysToIsoDate } from './workScheduleLogic';
import { loadSavedThemeConfig } from './themeManager';

export type StWorkSubTab =
  | 'overview'
  | 'products_catalog'
  | 'new_products'
  | 'price_adjustments'
  | 'change_requests'
  | 'customer_quotes'
  | 'reports';

export type StSetupSubTab = 'lines' | 'customers' | 'change_categories';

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

export type StWorkflowStepKey = 'process_erp' | 'st';

export type StWorkflowBoolField = 'has_process_erp' | 'has_st';

export type StWorkflowDateField = 'process_erp_date' | 'st_date';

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
    key: 'st',
    order: 2,
    label: 'ST',
    waitingLabel: 'Đã có Quy trình ERP – đang chờ ST',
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
  has_kanban_verifying?: boolean;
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

export interface StProductWithStatus {
  product: StProduct;
  status: StNewProductStatus | null;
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

export type StCustomerQuoteStatus = 'Chờ báo giá' | 'Đã báo giá';

export const ST_CUSTOMER_QUOTE_STATUSES: readonly StCustomerQuoteStatus[] = [
  'Chờ báo giá',
  'Đã báo giá',
] as const;

export const ST_CUSTOMER_QUOTE_STATUS_META: Record<
  StCustomerQuoteStatus,
  { bgClass: string; textClass: string; borderClass: string }
> = {
  'Chờ báo giá': {
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-700',
    borderClass: 'border-amber-200',
  },
  'Đã báo giá': {
    bgClass: 'bg-blue-50',
    textClass: 'text-[#14539E]',
    borderClass: 'border-blue-200',
  },
};

export interface StCustomerQuote {
  id: string;
  quote_code: string | null;
  customer_short_name: string | null;
  source_department?: string | null;
  assignee_name?: string | null;
  attachment_url?: string | null;
  product_query?: string | null;
  spec_info?: string | null;
  received_at?: string | null;
  due_date?: string | null;
  status: StCustomerQuoteStatus | (string & {});
  quoted_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_QUOTE_SOURCE_DEPARTMENTS: readonly string[] = [
  'Ban Giám Đốc / Sếp trực tiếp',
  'Kinh doanh',
] as const;

export function buildQuoteSourceDepartmentOptions(
  companyDepartmentNames: ReadonlyArray<string>,
  existingQuotes: ReadonlyArray<Pick<StCustomerQuote, 'source_department'>>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const push = (raw: string | null | undefined) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };
  DEFAULT_QUOTE_SOURCE_DEPARTMENTS.forEach(push);
  companyDepartmentNames.forEach(push);
  existingQuotes.forEach((q) => push(q.source_department));
  return result;
}

export interface QuoteAssigneeCandidate {
  id?: string;
  fullName: string;
  employeeCode?: string;
  department?: string;
  group?: string;
  status?: string;
}

export interface QuoteAssigneeOption {
  value: string;
  label: string;
  group: 'st_group' | 'current_user';
}

export function isStGroupMember(raw: string | null | undefined): boolean {
  const s = (raw || '').trim();
  if (!s) return false;
  const normalized = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
  return normalized === 'st' || /\bst\b/.test(normalized);
}

export function isEmployeeInStGroup(emp: {
  department?: string | null;
  group?: string | null;
}): boolean {
  return isStGroupMember(emp.department) || isStGroupMember(emp.group);
}

export function isTechnicalOrStDepartment(dept: string | null | undefined): boolean {
  return isStGroupMember(dept);
}

export function resolveDefaultStQuoteAssignee(
  employees: ReadonlyArray<QuoteAssigneeCandidate>,
  currentUser?: {
    fullName?: string | null;
    employeeCode?: string | null;
    department?: string | null;
    group?: string | null;
  } | null
): string {
  const currentFullName = (currentUser?.fullName || '').trim();
  const currentCode = (currentUser?.employeeCode || '').trim().toLowerCase();
  if (!currentFullName) return '';

  const activeEmployees = employees.filter(
    (e) => (e.status || '') !== 'Đã nghỉ việc' && Boolean(e.fullName?.trim())
  );

  const matchedEmp = activeEmployees.find(
    (e) =>
      e.fullName.trim().toLowerCase() === currentFullName.toLowerCase() ||
      (Boolean(currentCode) &&
        (e.employeeCode || '').trim().toLowerCase() === currentCode)
  );

  if (matchedEmp) {
    return isEmployeeInStGroup(matchedEmp) ? matchedEmp.fullName.trim() : '';
  }

  return isEmployeeInStGroup({
    department: currentUser?.department,
    group: currentUser?.group,
  })
    ? currentFullName
    : '';
}

export function buildQuoteAssigneeOptions(
  employees: ReadonlyArray<QuoteAssigneeCandidate>,
  currentUser?: {
    fullName?: string | null;
    employeeCode?: string | null;
    department?: string | null;
    group?: string | null;
  } | null
): QuoteAssigneeOption[] {
  const seen = new Set<string>();
  const stList: QuoteAssigneeOption[] = [];

  const addUnique = (
    name: string | null | undefined,
    label: string,
    group: QuoteAssigneeOption['group']
  ) => {
    const clean = (name || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    stList.push({ value: clean, label, group });
  };

  const activeStEmployees = employees.filter(
    (e) =>
      (e.status || '') !== 'Đã nghỉ việc' &&
      Boolean(e.fullName?.trim()) &&
      isEmployeeInStGroup(e)
  );

  for (const emp of activeStEmployees) {
    const groupOrDept = (emp.group || emp.department || '').trim();
    const code = (emp.employeeCode || '').trim();
    const suffix = [code, groupOrDept].filter(Boolean).join(' · ');
    const label = suffix ? `${emp.fullName.trim()} (${suffix})` : emp.fullName.trim();
    addUnique(emp.fullName, label, 'st_group');
  }

  const cleanCurrentUser = (currentUser?.fullName || '').trim();
  if (
    cleanCurrentUser &&
    !seen.has(cleanCurrentUser.toLowerCase()) &&
    isEmployeeInStGroup({
      department: currentUser?.department,
      group: currentUser?.group,
    })
  ) {
    const deptLabel = (currentUser?.group || currentUser?.department || 'ST').trim();
    addUnique(
      cleanCurrentUser,
      `${cleanCurrentUser} (${deptLabel} · Đang đăng nhập)`,
      'current_user'
    );
  }

  stList.sort((a, b) => a.value.localeCompare(b.value, 'vi'));
  return stList;
}

export function getQuotesInBatch(
  quotes: ReadonlyArray<StCustomerQuote>,
  targetQuote: StCustomerQuote
): StCustomerQuote[] {
  const code = (targetQuote.quote_code || '').trim().toLowerCase();
  if (!code) return [targetQuote];
  const matched = quotes.filter(
    (q) => (q.quote_code || '').trim().toLowerCase() === code
  );
  return matched.length > 0 ? matched : [targetQuote];
}

export interface StRealtimeChangeEvent {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  newRow: Record<string, unknown> | null;
  oldRow: Record<string, unknown> | null;
}

export type StVerificationStatus =
  | 'Chưa kiểm tra'
  | 'Đang kiểm tra'
  | 'Đã kiểm tra';

export type StLotResult = 'Đạt' | 'Chưa đạt';

export const ST_VERIFICATION_STATUSES: readonly StVerificationStatus[] = [
  'Chưa kiểm tra',
  'Đang kiểm tra',
  'Đã kiểm tra',
] as const;

export interface StVerification {
  id: string;
  product_id: string;
  st_status: StVerificationStatus;
  lot1_result: StLotResult | null;
  lot2_result: StLotResult | null;
  lot3_result: StLotResult | null;
  lot1_note: string | null;
  lot2_note: string | null;
  lot3_note: string | null;
  standard_st: number | null;
  actual_st: number | null;
  standard_workers: number | null;
  actual_workers: number | null;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  product?: Partial<StProduct> | null;
}

export interface StVerificationWithProduct {
  verification: StVerification;
  product: StProduct | null;
  modelName: string;
  productCode: string;
  customerShortName: string;
}

export type StOverviewPeriodMode = 'last_month' | 'this_month' | 'custom';
export type StReportPeriodMode = 'day' | 'week' | 'month' | 'year';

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
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '';
    }
    return trimmed;
  }
  const vnDateMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (vnDateMatch) {
    const day = Number(vnDateMatch[1]);
    const month = Number(vnDateMatch[2]);
    const year = Number(vnDateMatch[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '';
    }
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }
  const prefixMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T ]/);
  if (trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      if (parsed.getFullYear() < 1900) return '';
      return getLocalIsoDateToday(parsed);
    }
  }
  if (prefixMatch) {
    const year = Number(prefixMatch[1]);
    const month = Number(prefixMatch[2]);
    const day = Number(prefixMatch[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
      return '';
    }
    return `${prefixMatch[1]}-${prefixMatch[2]}-${prefixMatch[3]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  if (parsed.getFullYear() < 1900) return '';
  return getLocalIsoDateToday(parsed);
}

export function formatStDateVN(input?: string | null): string {
  const iso = toIsoDateOnly(input);
  if (!iso) return '—';
  const { dateFormat } = loadSavedThemeConfig();
  if (dateFormat === 'YYYY-MM-DD') {
    return iso;
  }
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatChangeRequestProcessedDateVN(
  status: StChangeRequestStatus,
  processedAt?: string | null
): string {
  if (status === 'Đang kiểm tra') return '—';
  return formatStDateVN(processedAt);
}

export function formatNumberVN(num: number): string {
  if (!Number.isFinite(num)) return '0';
  const { numberLocale, decimalPlaces } = loadSavedThemeConfig();
  return new Intl.NumberFormat(numberLocale, {
    maximumFractionDigits: decimalPlaces,
  }).format(num);
}

export function formatUnitPrice(
  amount?: number | null,
  currency?: string
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  const { numberLocale, decimalPlaces, currency: defaultCurrency } =
    loadSavedThemeConfig();
  const formatted = new Intl.NumberFormat(numberLocale, {
    maximumFractionDigits: Math.max(decimalPlaces, 4),
  }).format(amount);
  return `${formatted} ${currency || defaultCurrency || 'VND'}`;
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

export function isNewProductCompleted(
  status?: Partial<StNewProductStatus> | null
): boolean {
  if (!status) return false;
  return Boolean(
    status.has_process_erp && status.has_st && toIsoDateOnly(status.st_date)
  );
}

export function getPendingWorkflowStep(
  status?: Partial<StNewProductStatus> | null
): StWorkflowStepMeta | null {
  if (isNewProductCompleted(status)) return null;
  if (!status?.has_process_erp) {
    return ST_WORKFLOW_STEPS[0];
  }
  return ST_WORKFLOW_STEPS[1];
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
    const isCompleted = isNewProductCompleted(status);
    const pendingStep = getPendingWorkflowStep(status);
    const completionDays = isCompleted
      ? calculateCompletionDays(product.created_at, status?.st_date)
      : null;

    return {
      product,
      status,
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

  if (mode === 'week') {
    const anchorIso =
      toIsoDateOnly(params.singleDay) ||
      toIsoDateOnly(params.rangeStart) ||
      getLocalIsoDateToday(referenceDate);
    const [ay, am, ad] = anchorIso.split('-').map(Number);
    const anchorDate = new Date(Date.UTC(ay, am - 1, ad));
    const dayOfWeek = anchorDate.getUTCDay(); // 0 = Sun, 1 = Mon ...
    const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const currentStart = shiftIsoDateByDays(anchorIso, offsetToMonday);
    const currentEnd = shiftIsoDateByDays(currentStart, 6);
    const prevStart = shiftIsoDateByDays(currentStart, -7);
    const prevEnd = shiftIsoDateByDays(currentStart, -1);

    return {
      currentStart,
      currentEnd,
      prevStart,
      prevEnd,
      currentLabel: `Tuần (${formatStDateVN(currentStart)} – ${formatStDateVN(
        currentEnd
      )})`,
      prevLabel: `Tuần trước (${formatStDateVN(prevStart)} – ${formatStDateVN(
        prevEnd
      )})`,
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

export function normalizeStCustomerQuoteStatus(
  raw: unknown,
  quotedAt?: string | null
): StCustomerQuoteStatus {
  const st = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (
    st === 'đã báo giá' ||
    st === 'da bao gia' ||
    st === 'quoted' ||
    st === 'completed' ||
    st === 'hoàn thành' ||
    st === 'hoan thanh' ||
    st === 'hoàn tất' ||
    st === 'hoan tat' ||
    st === 'khách chốt đơn' ||
    st === 'khach chot don' ||
    st === 'chốt đơn' ||
    st === 'chot don' ||
    st === 'won'
  ) {
    return 'Đã báo giá';
  }
  if (quotedAt && toIsoDateOnly(quotedAt)) {
    return 'Đã báo giá';
  }
  return 'Chờ báo giá';
}

export function isQuoteCompleted(quote: StCustomerQuote): boolean {
  const normalized = normalizeStCustomerQuoteStatus(quote.status, quote.quoted_at);
  if (normalized === 'Đã báo giá') {
    return true;
  }
  return Boolean(quote.quoted_at && toIsoDateOnly(quote.quoted_at));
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
      note: 'Hoàn thành Quy trình ERP + ST (theo Ngày áp dụng)',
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
  kv?: boolean;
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
    has_kanban_verifying?: boolean;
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
    ...(typeof status.has_kanban_verifying === 'boolean'
      ? { kv: status.has_kanban_verifying }
      : {}),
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
  const hasLegacyUnitPriceApplied = Boolean(row.has_unit_price && legacyAppliedDate);
  const has_st = hasNativeWorkflowColumns
    ? Boolean(row.has_st)
    : encodedSteps
    ? Boolean(encodedSteps.hst) || hasLegacyUnitPriceApplied
    : Boolean((has_process_erp || row.has_unit_price) && legacyAppliedDate);
  const st_date = hasNativeWorkflowColumns
    ? normDate(row.st_date)
    : encodedSteps
    ? normDate(encodedSteps.std) ||
      (encodedSteps.hst || hasLegacyUnitPriceApplied ? legacyAppliedDate : null)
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
    ...(typeof encodedSteps?.kv === 'boolean'
      ? { has_kanban_verifying: encodedSteps.kv }
      : {}),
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
  const status = normalizeStChangeRequestStatus(row.status);
  const rawProcessedAt =
    typeof row.processed_at === 'string' ? row.processed_at : null;
  const processedAt =
    status === 'Đang kiểm tra'
      ? null
      : toIsoDateOnly(rawProcessedAt) || null;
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
    status,
    processed_at: processedAt,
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

interface StEncodedQuoteMetaPayload {
  qc?: string | null;
  sd?: string | null;
  an?: string | null;
  au?: string | null;
  pq?: string | null;
  sp?: string | null;
  ra?: string | null;
  dd?: string | null;
}

const QUOTE_META_REGEX = /\[ST_QUOTE_META:(\{[\s\S]*?\})\]/;

export function extractQuoteMetaFromNotes(rawNotes: string | null | undefined): {
  cleanNotes: string | null;
  meta: StEncodedQuoteMetaPayload | null;
} {
  if (!rawNotes || typeof rawNotes !== 'string') {
    return { cleanNotes: null, meta: null };
  }
  const match = rawNotes.match(QUOTE_META_REGEX);
  if (!match) {
    const trimmed = rawNotes.trim();
    return { cleanNotes: trimmed || null, meta: null };
  }
  const cleanText = rawNotes.replace(QUOTE_META_REGEX, '').trim();
  try {
    const parsed = JSON.parse(match[1]) as StEncodedQuoteMetaPayload;
    return {
      cleanNotes: cleanText || null,
      meta: parsed && typeof parsed === 'object' ? parsed : null,
    };
  } catch {
    return { cleanNotes: cleanText || null, meta: null };
  }
}

export function encodeQuoteMetaIntoNotes(
  userNotes: string | null | undefined,
  meta: {
    quote_code?: string | null;
    source_department?: string | null;
    assignee_name?: string | null;
    attachment_url?: string | null;
    product_query?: string | null;
    spec_info?: string | null;
    received_at?: string | null;
    due_date?: string | null;
  }
): string | null {
  const clean = (userNotes || '').replace(QUOTE_META_REGEX, '').trim();
  const safeAttachment = normalizePublicAttachmentUrl(meta.attachment_url);
  const payload: StEncodedQuoteMetaPayload = {
    ...(meta.quote_code?.trim() ? { qc: meta.quote_code.trim() } : {}),
    ...(meta.source_department?.trim() ? { sd: meta.source_department.trim() } : {}),
    ...(meta.assignee_name?.trim() ? { an: meta.assignee_name.trim() } : {}),
    ...(safeAttachment ? { au: safeAttachment } : {}),
    ...(meta.product_query?.trim() ? { pq: meta.product_query.trim() } : {}),
    ...(meta.spec_info?.trim() ? { sp: meta.spec_info.trim() } : {}),
    ...(meta.received_at?.trim() ? { ra: meta.received_at.trim() } : {}),
    ...(meta.due_date?.trim() ? { dd: meta.due_date.trim() } : {}),
  };
  if (Object.keys(payload).length === 0) {
    return clean || null;
  }
  const marker = `[ST_QUOTE_META:${JSON.stringify(payload)}]`;
  return clean ? `${clean}\n${marker}` : marker;
}

export function generateNextQuoteCode(
  existingQuotes: ReadonlyArray<StCustomerQuote>,
  receivedIsoDate: string = getLocalIsoDateToday()
): string {
  const iso = toIsoDateOnly(receivedIsoDate) || getLocalIsoDateToday();
  const compactDate = iso.replace(/-/g, '');
  const prefix = `BG-${compactDate}-`;
  let maxSeq = 0;
  for (const q of existingQuotes) {
    const code = (q.quote_code || '').trim().toUpperCase();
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

export function getCustomerQuoteReceivedDateIso(
  quote: Pick<StCustomerQuote, 'received_at' | 'created_at'>
): string {
  return (
    toIsoDateOnly(quote.received_at) ||
    toIsoDateOnly(quote.created_at) ||
    ''
  );
}

export function extractAvailableYearsFromCustomerQuotes(
  quotes: ReadonlyArray<Pick<StCustomerQuote, 'received_at' | 'created_at'>>,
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
  for (const q of quotes) {
    const iso = getCustomerQuoteReceivedDateIso(q);
    if (iso && iso.length >= 4) {
      const y = Number(iso.slice(0, 4));
      if (Number.isInteger(y) && y >= 2000 && y <= 2100) {
        yearSet.add(y);
      }
    }
  }
  return Array.from(yearSet).sort((a, b) => b - a);
}

export interface StCustomerQuoteBaseFilters {
  searchQuery?: string;
  yearFilter?: number | string;
  monthFilter?: number | string;
  weekRange?: { startDate: string; endDate: string } | null;
  customerFilter?: string;
  sourceDeptFilter?: string;
}

export function filterCustomerQuotesBase(
  quotes: ReadonlyArray<StCustomerQuote>,
  filters: StCustomerQuoteBaseFilters
): StCustomerQuote[] {
  const query = (filters.searchQuery || '').trim().toLowerCase();
  const customerFilter = filters.customerFilter || 'ALL';
  const sourceDeptFilter = filters.sourceDeptFilter || 'ALL';
  const rawYear = filters.yearFilter;
  const rawMonth = filters.monthFilter;
  const targetYear =
    rawYear !== undefined && rawYear !== null && rawYear !== 'ALL' && Number(rawYear) > 0
      ? Number(rawYear)
      : null;
  const targetMonth =
    rawMonth !== undefined && rawMonth !== null && rawMonth !== 'ALL' && Number(rawMonth) > 0
      ? Number(rawMonth)
      : null;
  const weekRange = filters.weekRange || null;

  return quotes.filter((q) => {
    if (
      customerFilter !== 'ALL' &&
      (q.customer_short_name || '').trim() !== customerFilter
    ) {
      return false;
    }
    if (
      sourceDeptFilter !== 'ALL' &&
      (q.source_department || '').trim().toLowerCase() !==
        sourceDeptFilter.trim().toLowerCase()
    ) {
      return false;
    }

    if (weekRange && weekRange.startDate && weekRange.endDate) {
      const receivedIso = getCustomerQuoteReceivedDateIso(q);
      if (
        !receivedIso ||
        receivedIso < weekRange.startDate ||
        receivedIso > weekRange.endDate
      ) {
        return false;
      }
    } else if (targetYear !== null || targetMonth !== null) {
      const receivedIso = getCustomerQuoteReceivedDateIso(q);
      if (!receivedIso) return false;
      const [yStr, mStr] = receivedIso.split('-');
      if (targetYear !== null && Number(yStr) !== targetYear) return false;
      if (targetMonth !== null && Number(mStr) !== targetMonth) return false;
    }

    if (query) {
      const hit =
        (q.quote_code || '').toLowerCase().includes(query) ||
        (q.source_department || '').toLowerCase().includes(query) ||
        (q.customer_short_name || '').toLowerCase().includes(query) ||
        (q.assignee_name || '').toLowerCase().includes(query) ||
        (q.product_query || '').toLowerCase().includes(query) ||
        (q.spec_info || '').toLowerCase().includes(query) ||
        (q.notes || '').toLowerCase().includes(query) ||
        normalizeStCustomerQuoteStatus(q.status, q.quoted_at)
          .toLowerCase()
          .includes(query);
      if (!hit) return false;
    }

    return true;
  });
}


export function computeQuoteWaitDays(
  quote: Pick<StCustomerQuote, 'received_at' | 'created_at' | 'quoted_at' | 'status'>,
  todayIso: string = getLocalIsoDateToday()
): {
  days: number | null;
  isQuoted: boolean;
  isOverdueWarning: boolean;
} {
  const startIso =
    toIsoDateOnly(quote.received_at) || toIsoDateOnly(quote.created_at);
  const quotedIso = toIsoDateOnly(quote.quoted_at);
  const normalizedStatus = normalizeStCustomerQuoteStatus(
    quote.status,
    quotedIso
  );
  if (!startIso) {
    return {
      days: null,
      isQuoted: Boolean(quotedIso),
      isOverdueWarning: false,
    };
  }
  const endIso = quotedIso || todayIso;
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return {
      days: null,
      isQuoted: Boolean(quotedIso),
      isOverdueWarning: false,
    };
  }
  const days = Math.max(0, Math.round((endMs - startMs) / 86400000));
  const isOverdueWarning =
    !quotedIso && normalizedStatus === 'Chờ báo giá' && days >= 3;
  return {
    days,
    isQuoted: Boolean(quotedIso),
    isOverdueWarning,
  };
}

export interface StCustomerQuoteBadgeInfo {
  status: StCustomerQuoteStatus;
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86400000);
}

export function computeCustomerQuoteStatusBadge(
  quote: Pick<StCustomerQuote, 'status' | 'due_date' | 'quoted_at'>,
  todayIso: string = getLocalIsoDateToday()
): StCustomerQuoteBadgeInfo {
  const status = normalizeStCustomerQuoteStatus(quote.status, quote.quoted_at);
  const dueIso = toIsoDateOnly(quote.due_date);
  const quotedIso = toIsoDateOnly(quote.quoted_at);

  if (status === 'Chờ báo giá') {
    if (!dueIso) {
      return {
        status,
        label: 'Chờ báo giá',
        bgClass: 'bg-amber-50',
        textClass: 'text-amber-700',
        borderClass: 'border-amber-200',
      };
    }
    if (todayIso < dueIso) {
      const remaining = Math.max(1, diffIsoDays(todayIso, dueIso));
      return {
        status,
        label: `Chờ báo giá • Còn ${formatNumberVN(remaining)} ngày`,
        bgClass: 'bg-amber-50',
        textClass: 'text-amber-700',
        borderClass: 'border-amber-200',
      };
    }
    if (todayIso === dueIso) {
      return {
        status,
        label: 'Chờ báo giá • Hôm nay',
        bgClass: 'bg-orange-100',
        textClass: 'text-orange-800',
        borderClass: 'border-orange-300',
      };
    }
    const overdue = Math.max(1, diffIsoDays(dueIso, todayIso));
    return {
      status,
      label: `Chờ báo giá • Quá hạn ${formatNumberVN(overdue)} ngày`,
      bgClass: 'bg-rose-50',
      textClass: 'text-rose-700',
      borderClass: 'border-rose-300',
    };
  }

  // status === 'Đã báo giá'
  if (!dueIso || !quotedIso) {
    return {
      status,
      label: 'Đã báo giá',
      bgClass: 'bg-blue-50',
      textClass: 'text-[#14539E]',
      borderClass: 'border-blue-200',
    };
  }
  if (quotedIso <= dueIso) {
    return {
      status,
      label: 'Đã báo giá • Đúng hạn',
      bgClass: 'bg-emerald-50',
      textClass: 'text-emerald-700',
      borderClass: 'border-emerald-200',
    };
  }
  return {
    status,
    label: 'Đã báo giá • Quá hạn',
    bgClass: 'bg-blue-50',
    textClass: 'text-[#14539E]',
    borderClass: 'border-amber-400 border-[1.5px]',
  };
}

/**
 * Extracts only the given name (last whitespace-delimited token) for compact table display.
 * Example: "Trịnh Văn Tráng" -> "Tráng", "Nguyễn Thị Lan" -> "Lan".
 */
export function formatShortAssigneeName(
  fullName: string | null | undefined
): string {
  const trimmed = (fullName || '').trim();
  if (!trimmed) return '';
  const tokens = trimmed.split(/\s+/);
  return tokens[tokens.length - 1] || '';
}

/**
 * Shortens quote status badge labels for single-line compact table cells
 * (e.g., "Chờ báo giá • Hôm nay" -> "Chờ BG · Hôm nay").
 */
export function formatCompactQuoteStatusLabel(label: string): string {
  return label
    .replace(/^Chờ báo giá(?=\s|$)/, 'Chờ BG')
    .replace(/^Đã báo giá(?=\s|$)/, 'Đã BG')
    .replace(/\s*•\s*/g, ' · ');
}

export function normalizeStCustomerQuoteRow(
  row: Record<string, unknown>
): StCustomerQuote {
  const nowIso = new Date().toISOString();
  const { cleanNotes, meta } = extractQuoteMetaFromNotes(
    typeof row.notes === 'string' ? row.notes : null
  );
  const quotedAt =
    toIsoDateOnly(typeof row.quoted_at === 'string' ? row.quoted_at : null) ||
    null;
  const createdAt =
    typeof row.created_at === 'string' && row.created_at ? row.created_at : nowIso;
  const rawProductQuery =
    typeof row.product_query === 'string' && row.product_query.trim()
      ? row.product_query.trim()
      : typeof row.product_name === 'string' && row.product_name.trim()
        ? row.product_name.trim()
        : typeof row.item_name === 'string' && row.item_name.trim()
          ? row.item_name.trim()
          : meta?.pq?.trim() || null;
  const rawSpecInfo =
    typeof row.spec_info === 'string' && row.spec_info.trim()
      ? row.spec_info.trim()
      : typeof row.specification === 'string' && row.specification.trim()
        ? row.specification.trim()
        : meta?.sp?.trim() || null;
  const rawReceivedAt =
    toIsoDateOnly(
      typeof row.received_at === 'string' ? row.received_at : meta?.ra || null
    ) ||
    toIsoDateOnly(createdAt) ||
    null;
  const rawDueDate =
    toIsoDateOnly(
      typeof row.due_date === 'string' ? row.due_date : meta?.dd || null
    ) || null;
  const rawQuoteCode =
    typeof row.quote_code === 'string' && row.quote_code.trim()
      ? row.quote_code.trim()
      : meta?.qc?.trim() || null;
  const rawSourceDepartment =
    typeof row.source_department === 'string' && row.source_department.trim()
      ? row.source_department.trim()
      : meta?.sd?.trim() || null;
  const rawAssigneeName =
    typeof row.assignee_name === 'string' && row.assignee_name.trim()
      ? row.assignee_name.trim()
      : meta?.an?.trim() || null;
  const rawAttachmentUrl =
    normalizePublicAttachmentUrl(row.attachment_url) ||
    normalizePublicAttachmentUrl(meta?.au) ||
    null;

  return {
    id: String(row.id || ''),
    quote_code: rawQuoteCode,
    customer_short_name:
      typeof row.customer_short_name === 'string' &&
      row.customer_short_name.trim()
        ? row.customer_short_name.trim()
        : null,
    source_department: rawSourceDepartment,
    assignee_name: rawAssigneeName,
    attachment_url: rawAttachmentUrl,
    product_query: rawProductQuery,
    spec_info: rawSpecInfo,
    received_at: rawReceivedAt,
    due_date: rawDueDate,
    status: normalizeStCustomerQuoteStatus(row.status, quotedAt),
    quoted_at: quotedAt,
    notes: cleanNotes,
    created_at: createdAt,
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
  | 'code_asc';

export const ST_NEW_PRODUCT_SORT_OPTIONS: ReadonlyArray<{
  value: StNewProductSortMode;
  label: string;
}> = [
  { value: 'process_erp_desc', label: 'Ngày tạo QT (Mới nhất trước)' },
  { value: 'process_erp_asc', label: 'Ngày tạo QT (Cũ nhất trước)' },
  { value: 'st_date_desc', label: 'Ngày áp dụng ST (Mới nhất trước)' },
  { value: 'code_asc', label: 'Mã hàng (A → Z)' },
] as const;

export function getStNewProductFilterDate(item: StProductWithStatus): string {
  return (
    toIsoDateOnly(item.status?.process_erp_date) ||
    toIsoDateOnly(item.status?.st_date) ||
    toIsoDateOnly(item.product?.created_at) ||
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

export interface StCompanyWeekOption {
  key: string;
  weekIndex: number;
  companyWeekNumber: number;
  startDate: string;
  endDate: string;
  label: string;
}

export function getStNewProductWeekOptions(
  yearFilter: string,
  monthFilter: string
): StCompanyWeekOption[] {
  if (!yearFilter || yearFilter === 'ALL') return [];
  const year = Number(yearFilter);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return [];

  if (!monthFilter || monthFilter === 'ALL') {
    return getCompanyWeeksOfYear(year).map((w, idx) => ({
      key: `${w.startDate}_${w.endDate}`,
      weekIndex: idx + 1,
      companyWeekNumber: w.weekNumber,
      startDate: w.startDate,
      endDate: w.endDate,
      label: w.label,
    }));
  }

  const month = Number(monthFilter);
  if (!Number.isInteger(month) || month < 1 || month > 12) return [];

  const deduped = new Map<
    string,
    { weekNumber: number; startDate: string; endDate: string; shortRange: string }
  >();
  for (const y of [year - 1, year, year + 1]) {
    for (const w of getCompanyWeeksOfYear(y)) {
      if (!deduped.has(w.startDate)) {
        deduped.set(w.startDate, w);
      }
    }
  }

  const monthMatched = Array.from(deduped.values())
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .filter((w) => {
      // Thuộc tháng theo ngày đa số (Thứ 3 = startDate + 3 ngày) trong chu kỳ Thứ 7 -> Thứ 6
      const tuesdayIso = addDaysToIsoDate(w.startDate, 3);
      const [ty, tm] = tuesdayIso.split('-').map(Number);
      return ty === year && tm === month;
    });

  return monthMatched.map((w, idx) => ({
    key: `${w.startDate}_${w.endDate}`,
    weekIndex: idx + 1,
    companyWeekNumber: w.weekNumber,
    startDate: w.startDate,
    endDate: w.endDate,
    label: `Tuần ${idx + 1} (${w.shortRange})`,
  }));
}

export interface StNewProductListFilters {
  searchQuery?: string;
  lineFilter?: string;
  customerFilter?: string;
  statusFilter?: 'all' | 'completed' | 'in_progress';
  yearFilter?: string;
  monthFilter?: string;
  weekRange?: { startDate: string; endDate: string } | null;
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
  const weekRange = filters.weekRange || null;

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

    if (weekRange && weekRange.startDate && weekRange.endDate) {
      const effectiveDate = getStNewProductFilterDate(item);
      if (
        !effectiveDate ||
        effectiveDate < weekRange.startDate ||
        effectiveDate > weekRange.endDate
      ) {
        return false;
      }
    } else if (targetYear !== null || targetMonth !== null) {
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

// ==========================================
// ST Verification (`st_verification`) Logic
// ==========================================

function stripVietnameseTonesForMatch(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

export function normalizeStVerificationStatus(
  raw: unknown
): StVerificationStatus {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return 'Chưa kiểm tra';
  if (ST_VERIFICATION_STATUSES.includes(s as StVerificationStatus)) {
    return s as StVerificationStatus;
  }
  const lower = stripVietnameseTonesForMatch(s);
  if (
    lower === 'da kiem tra' ||
    lower === 'checked' ||
    lower === 'completed' ||
    s === '점검 완료'
  ) {
    return 'Đã kiểm tra';
  }
  if (
    lower === 'dang kiem tra' ||
    lower === 'checking' ||
    lower === 'in_progress' ||
    s === '점검 중'
  ) {
    return 'Đang kiểm tra';
  }
  return 'Chưa kiểm tra';
}

export function normalizeStLotResult(raw: unknown): StLotResult | null {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || s === '—' || s === '-') return null;
  if (s === 'Đạt' || s === 'Chưa đạt') return s;
  const lower = stripVietnameseTonesForMatch(s);
  if (
    lower === 'dat' ||
    lower === 'ok' ||
    lower === 'pass' ||
    lower === 'passed' ||
    s === '합격'
  ) {
    return 'Đạt';
  }
  if (
    lower === 'chua dat' ||
    lower === 'khong dat' ||
    lower === 'ng' ||
    lower === 'fail' ||
    lower === 'failed' ||
    s === '불합격'
  ) {
    return 'Chưa đạt';
  }
  return null;
}

function parseNullableNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function parseNullableText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

export function normalizeStVerificationRow(
  row: Record<string, unknown>
): StVerification {
  const nowIso = new Date().toISOString();
  const rawProd =
    row.st_products && typeof row.st_products === 'object'
      ? (row.st_products as Record<string, unknown>)
      : null;

  return {
    id: String(row.id || ''),
    product_id: String(row.product_id || ''),
    st_status: normalizeStVerificationStatus(row.st_status),
    lot1_result: normalizeStLotResult(row.lot1_result),
    lot2_result: normalizeStLotResult(row.lot2_result),
    lot3_result: normalizeStLotResult(row.lot3_result),
    lot1_note: parseNullableText(row.lot1_note),
    lot2_note: parseNullableText(row.lot2_note),
    lot3_note: parseNullableText(row.lot3_note),
    standard_st: parseNullableNumber(row.standard_st),
    actual_st: parseNullableNumber(row.actual_st),
    standard_workers: parseNullableNumber(row.standard_workers),
    actual_workers: parseNullableNumber(row.actual_workers),
    conclusion: parseNullableText(row.conclusion),
    created_at:
      typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : nowIso,
    updated_at:
      typeof row.updated_at === 'string' && row.updated_at
        ? row.updated_at
        : nowIso,
    product: rawProd
      ? {
          id: typeof rawProd.id === 'string' ? rawProd.id : undefined,
          line_name:
            typeof rawProd.line_name === 'string'
              ? rawProd.line_name.trim()
              : undefined,
          customer_short_name:
            typeof rawProd.customer_short_name === 'string'
              ? rawProd.customer_short_name.trim()
              : undefined,
          product_name:
            typeof rawProd.product_name === 'string'
              ? rawProd.product_name.trim()
              : typeof rawProd.name === 'string'
              ? rawProd.name.trim()
              : undefined,
          product_code:
            typeof rawProd.product_code === 'string'
              ? rawProd.product_code.trim()
              : typeof rawProd.code === 'string'
              ? rawProd.code.trim()
              : undefined,
          specification:
            typeof rawProd.specification === 'string'
              ? rawProd.specification.trim()
              : undefined,
        }
      : null,
  };
}

/**
 * Quy tắc tự động cập nhật `Trạng thái kiểm tra` (`st_status`) dựa theo kết quả 3 LOT:
 * - Chọn `Chưa đạt` ở bất kỳ LOT nào mà chưa có LOT nào sau đó chọn `Đạt` -> `Đang kiểm tra`
 * - Chọn `Đạt` ở bất kỳ LOT nào (và không có LOT sau đó `Chưa đạt`) -> `Đã kiểm tra`
 * - Cả 3 LOT đều trống -> `Chưa kiểm tra`
 */
export function computeAutoVerificationStatus(
  lot1Result: StLotResult | null,
  lot2Result: StLotResult | null,
  lot3Result: StLotResult | null
): StVerificationStatus {
  const lots = [lot1Result, lot2Result, lot3Result];
  for (let i = lots.length - 1; i >= 0; i -= 1) {
    if (lots[i] === 'Đạt') return 'Đã kiểm tra';
    if (lots[i] === 'Chưa đạt') return 'Đang kiểm tra';
  }
  return 'Chưa kiểm tra';
}

export interface SequentialLotValues {
  lot1Result: StLotResult | null;
  lot2Result: StLotResult | null;
  lot3Result: StLotResult | null;
  lot1Note: string;
  lot2Note: string;
  lot3Note: string;
}

/**
 * Đảm bảo quy tắc mở tuần tự LOT 1 -> LOT 2 -> LOT 3:
 * - Chỉ giữ dữ liệu LOT 2 khi LOT 1 là `Chưa đạt`
 * - Chỉ giữ dữ liệu LOT 3 khi LOT 1 và LOT 2 đều là `Chưa đạt`
 * Khi đổi trạng thái LOT trước từ `Chưa đạt` sang `Đạt` hoặc trống, tự động xóa dữ liệu LOT sau.
 */
export function sanitizeSequentialLotValues(
  values: SequentialLotValues
): SequentialLotValues {
  if (values.lot1Result !== 'Chưa đạt') {
    return {
      ...values,
      lot2Result: null,
      lot2Note: '',
      lot3Result: null,
      lot3Note: '',
    };
  }
  if (values.lot2Result !== 'Chưa đạt') {
    return {
      ...values,
      lot3Result: null,
      lot3Note: '',
    };
  }
  return values;
}

/**
 * Công thức tự động sinh chuỗi Kết luận theo kết quả 3 LOT:
 * - LOT 1 === 'Đạt' -> 'Cố định ST ở LOT 1'
 * - LOT 2 === 'Đạt' -> 'Cố định ST ở LOT 2'
 * - LOT 3 === 'Đạt' -> 'Cố định ST ở LOT 3'
 * - Không có LOT nào Đạt, nhưng có ít nhất 1 LOT 'Chưa đạt' -> 'Chưa đạt — Tiếp tục đo và điều chỉnh ST'
 * - Tất cả trống -> ''
 */
export function computeAutoVerificationConclusion(
  lot1Result: StLotResult | null,
  lot2Result: StLotResult | null,
  lot3Result: StLotResult | null
): string {
  if (lot1Result === 'Đạt') return 'Cố định ST ở LOT 1';
  if (lot2Result === 'Đạt') return 'Cố định ST ở LOT 2';
  if (lot3Result === 'Đạt') return 'Cố định ST ở LOT 3';
  if (
    lot1Result === 'Chưa đạt' ||
    lot2Result === 'Chưa đạt' ||
    lot3Result === 'Chưa đạt'
  ) {
    return 'Chưa đạt — Tiếp tục đo và điều chỉnh ST';
  }
  return '';
}

export function mergeVerificationsWithProducts(
  verifications: StVerification[],
  products: StProduct[]
): StVerificationWithProduct[] {
  const productMap = new Map<string, StProduct>();
  for (const prod of products) {
    if (prod.id) {
      productMap.set(prod.id, prod);
    }
  }

  return verifications.map((verification) => {
    const product = productMap.get(verification.product_id) || null;
    const embedded = verification.product || null;
    return {
      verification,
      product,
      modelName: product?.product_name || embedded?.product_name || '',
      productCode: product?.product_code || embedded?.product_code || '',
      customerShortName:
        product?.customer_short_name || embedded?.customer_short_name || '',
    };
  });
}

export function computeVerificationStatusCounts(
  items: StVerificationWithProduct[]
): {
  total: number;
  notChecked: number;
  checking: number;
  checked: number;
} {
  let notChecked = 0;
  let checking = 0;
  let checked = 0;
  for (const item of items) {
    const st = item.verification.st_status;
    if (st === 'Đã kiểm tra') checked += 1;
    else if (st === 'Đang kiểm tra') checking += 1;
    else notChecked += 1;
  }
  return {
    total: items.length,
    notChecked,
    checking,
    checked,
  };
}

export type StVerificationStatusFilter = 'ALL' | StVerificationStatus;

export function filterVerificationsList(
  items: StVerificationWithProduct[],
  filters: {
    searchQuery?: string;
    statusFilter?: StVerificationStatusFilter;
  }
): StVerificationWithProduct[] {
  const q = (filters.searchQuery || '').trim().toLowerCase();
  const statusFilter = filters.statusFilter || 'ALL';

  return items.filter((item) => {
    if (
      statusFilter !== 'ALL' &&
      item.verification.st_status !== statusFilter
    ) {
      return false;
    }
    if (q) {
      const v = item.verification;
      const hit =
        item.modelName.toLowerCase().includes(q) ||
        item.productCode.toLowerCase().includes(q) ||
        item.customerShortName.toLowerCase().includes(q) ||
        (v.conclusion || '').toLowerCase().includes(q) ||
        (v.lot1_note || '').toLowerCase().includes(q) ||
        (v.lot2_note || '').toLowerCase().includes(q) ||
        (v.lot3_note || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });
}

/**
 * Chỉ giữ lại các bản ghi `st_verification` thuộc về mã hàng đã đạt
 * `HIỆN TRẠNG === 'Hoàn thành'` (`item.isCompleted === true`) khi xuất Excel.
 */
export function filterCompletedVerificationsForExport(
  verifications: StVerification[],
  productsWithStatus: StProductWithStatus[]
): StVerification[] {
  const completedProductIds = new Set<string>();
  for (const item of productsWithStatus) {
    if (item.isCompleted && item.product.id) {
      completedProductIds.add(item.product.id);
    }
  }
  return verifications.filter((v) => completedProductIds.has(v.product_id));
}

// ==========================================
// Kanban View (`Đơn giá mới`) Logic
// ==========================================

export type StNewProductKanbanColumnKey =
  | 'new_product'
  | 'process_created'
  | 'st_completed'
  | 'st_verifying';

export interface StNewProductKanbanCardEntry {
  item: StProductWithStatus;
  verification: StVerification | null;
  verificationStatus: StVerificationStatus;
}

export function resolveEffectiveVerificationStatus(
  verification: StVerification | null | undefined
): StVerificationStatus {
  if (!verification) return 'Chưa kiểm tra';
  const sanitized = sanitizeSequentialLotValues({
    lot1Result: verification.lot1_result,
    lot2Result: verification.lot2_result,
    lot3Result: verification.lot3_result,
    lot1Note: verification.lot1_note || '',
    lot2Note: verification.lot2_note || '',
    lot3Note: verification.lot3_note || '',
  });
  return computeAutoVerificationStatus(
    sanitized.lot1Result,
    sanitized.lot2Result,
    sanitized.lot3Result
  );
}

/**
 * Phân loại mã hàng vào đúng 1 trong 4 cột Kanban (hoặc `null` để ẩn nếu đã kiểm chứng xong):
 * 1) `new_product` (Mã hàng mới): chưa có Quy trình ERP (!has_process) và chưa có ST (!has_unit_price)
 * 2) `process_created` (Đã tạo quy trình): đã có Quy trình ERP nhưng chưa hoàn thành ST
 * 3) `st_completed` (Đã có ST): HIỆN TRẠNG === 'Hoàn thành', chưa kích hoạt kiểm chứng
 * 4) `st_verifying` (ST kiểm chứng): đã đưa sang kiểm chứng với st_status là 'Chưa kiểm tra' hoặc 'Đang kiểm tra';
 *    nếu st_status === 'Đã kiểm tra' thì trả về `null` (tự động ẩn khỏi Kanban).
 */
export function classifyNewProductKanbanColumn(
  item: StProductWithStatus,
  verification?: StVerification | null
): StNewProductKanbanColumnKey | null {
  if (item.isCompleted) {
    const verStatus = resolveEffectiveVerificationStatus(verification);
    if (verStatus === 'Đã kiểm tra') {
      return null;
    }
    const kv = item.status?.has_kanban_verifying;
    if (kv === true) return 'st_verifying';
    if (kv === false) return 'st_completed';
    if (verStatus === 'Đang kiểm tra') {
      return 'st_verifying';
    }
    return 'st_completed';
  }
  const hasProcessErp = Boolean(item.status?.has_process_erp);
  if (hasProcessErp) {
    return 'process_created';
  }
  return 'new_product';
}

export function groupNewProductsByKanbanColumn(
  items: StProductWithStatus[],
  verifications: StVerification[]
): Record<StNewProductKanbanColumnKey, StNewProductKanbanCardEntry[]> {
  const verMap = new Map<string, StVerification>();
  for (const v of verifications) {
    if (v.product_id && !verMap.has(v.product_id)) {
      verMap.set(v.product_id, v);
    }
  }

  const grouped: Record<
    StNewProductKanbanColumnKey,
    StNewProductKanbanCardEntry[]
  > = {
    new_product: [],
    process_created: [],
    st_completed: [],
    st_verifying: [],
  };

  for (const item of items) {
    const verification = verMap.get(item.product.id) || null;
    const verificationStatus = resolveEffectiveVerificationStatus(verification);
    const col = classifyNewProductKanbanColumn(item, verification);
    if (!col) continue;
    grouped[col].push({
      item,
      verification,
      verificationStatus,
    });
  }

  const getEntryActivityTimestamp = (
    entry: StNewProductKanbanCardEntry
  ): string => {
    const candidates = [
      entry.verification?.updated_at || '',
      entry.item.status?.updated_at || '',
      entry.item.product.updated_at || '',
      entry.item.product.created_at || '',
    ];
    let latest = '';
    for (const c of candidates) {
      if (c && c > latest) latest = c;
    }
    return latest;
  };

  for (const key of Object.keys(grouped) as StNewProductKanbanColumnKey[]) {
    grouped[key].sort((a, b) => {
      const ta = getEntryActivityTimestamp(a);
      const tb = getEntryActivityTimestamp(b);
      if (ta !== tb) return tb.localeCompare(ta);
      return 0;
    });
  }

  return grouped;
}

export function formatShortDayMonthVN(dateStr?: string | null): string {
  const iso = toIsoDateOnly(dateStr);
  if (!iso) return '—';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function formatKanbanColumn4Summary(
  verification: StVerification | null | undefined
): string {
  if (!verification) return 'Đang kiểm chứng';
  const sanitized = sanitizeSequentialLotValues({
    lot1Result: verification.lot1_result,
    lot2Result: verification.lot2_result,
    lot3Result: verification.lot3_result,
    lot1Note: verification.lot1_note || '',
    lot2Note: verification.lot2_note || '',
    lot3Note: verification.lot3_note || '',
  });
  if (sanitized.lot1Result === 'Đạt') return 'Cố định ST ở LOT 1';
  if (sanitized.lot2Result === 'Đạt') return 'Cố định ST ở LOT 2';
  if (sanitized.lot3Result === 'Đạt') return 'Cố định ST ở LOT 3';
  if (sanitized.lot3Result === 'Chưa đạt') return 'LOT 3: Chưa đạt';
  if (sanitized.lot2Result === 'Chưa đạt') return 'LOT 2: Chưa đạt';
  if (sanitized.lot1Result === 'Chưa đạt') return 'LOT 1: Chưa đạt';
  return verification.conclusion || 'Đang kiểm chứng';
}
