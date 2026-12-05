import { getSupabaseClient } from './supabaseClient';

export type SystemLogActionCategory =
  | 'Đăng nhập'
  | 'Nhân sự'
  | 'Đơn nghỉ'
  | 'Tăng ca'
  | 'Công việc ST'
  | 'Cài đặt'
  | 'Sao lưu & Hệ thống';

export type SystemLogStatus = 'Thành công' | 'Cảnh báo' | 'Lỗi';

export interface SystemLogEntry {
  id: string;
  createdAt: string;
  actorUsername: string;
  actorFullName: string;
  actorRole: string;
  actionCategory: SystemLogActionCategory;
  actionTitle: string;
  detail: string;
  status: SystemLogStatus;
}

export interface RecordSystemLogInput {
  actorUsername?: string;
  actorFullName?: string;
  actorRole?: string;
  actionCategory: SystemLogActionCategory;
  actionTitle: string;
  detail: string;
  status?: SystemLogStatus;
}

export const SYSTEM_LOGS_STORAGE_KEY = 'hr_pro_system_logs_v1';
export const SYSTEM_LOGS_UPDATED_EVENT = 'hr-system-logs-updated';
const MAX_LOCAL_LOGS = 500;

let supabaseLogsTableUnavailable = false;

function generateLogId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function loadLocalSystemLogs(): SystemLogEntry[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SYSTEM_LOGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item): item is SystemLogEntry =>
              Boolean(item && typeof item === 'object' && item.id && item.createdAt)
          );
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function saveLocalSystemLogs(logs: SystemLogEntry[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        SYSTEM_LOGS_STORAGE_KEY,
        JSON.stringify(logs.slice(0, MAX_LOCAL_LOGS))
      );
    }
  } catch {
    // Ignore storage write errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYSTEM_LOGS_UPDATED_EVENT));
  }
}

function normalizeSupabaseLogRow(row: Record<string, unknown>): SystemLogEntry {
  return {
    id: String(row.id || generateLogId()),
    createdAt:
      typeof row.created_at === 'string' && row.created_at
        ? row.created_at
        : new Date().toISOString(),
    actorUsername:
      typeof row.actor_username === 'string' ? row.actor_username : 'system',
    actorFullName:
      typeof row.actor_full_name === 'string' ? row.actor_full_name : 'Hệ thống',
    actorRole: typeof row.actor_role === 'string' ? row.actor_role : 'user',
    actionCategory:
      (typeof row.action_category === 'string'
        ? (row.action_category as SystemLogActionCategory)
        : 'Cài đặt'),
    actionTitle:
      typeof row.action_title === 'string' ? row.action_title : 'Thao tác hệ thống',
    detail: typeof row.detail === 'string' ? row.detail : '',
    status:
      row.status === 'Cảnh báo' || row.status === 'Lỗi' ? row.status : 'Thành công',
  };
}

export function recordSystemLog(input: RecordSystemLogInput): SystemLogEntry {
  const entry: SystemLogEntry = {
    id: generateLogId(),
    createdAt: new Date().toISOString(),
    actorUsername: (input.actorUsername || 'admin').trim() || 'admin',
    actorFullName: (input.actorFullName || 'Quản trị viên').trim() || 'Quản trị viên',
    actorRole: (input.actorRole || 'user').trim() || 'user',
    actionCategory: input.actionCategory,
    actionTitle: input.actionTitle.trim(),
    detail: input.detail.trim(),
    status: input.status || 'Thành công',
  };

  const current = loadLocalSystemLogs();
  saveLocalSystemLogs([entry, ...current]);

  if (!supabaseLogsTableUnavailable) {
    try {
      const client = getSupabaseClient();
      if (client) {
        void client
          .from('system_logs')
          .insert({
            id: entry.id,
            created_at: entry.createdAt,
            actor_username: entry.actorUsername,
            actor_full_name: entry.actorFullName,
            actor_role: entry.actorRole,
            action_category: entry.actionCategory,
            action_title: entry.actionTitle,
            detail: entry.detail,
            status: entry.status,
          })
          .then(({ error }) => {
            if (
              error &&
              (error.code === '42P01' ||
                error.code === 'PGRST205' ||
                error.message?.includes('does not exist'))
            ) {
              supabaseLogsTableUnavailable = true;
            }
          });
      }
    } catch {
      // Ignore optional remote log failure
    }
  }

  return entry;
}

export async function fetchSystemLogs(): Promise<SystemLogEntry[]> {
  const localLogs = loadLocalSystemLogs();

  if (supabaseLogsTableUnavailable) {
    return localLogs;
  }

  try {
    const client = getSupabaseClient();
    if (!client) return localLogs;

    const { data, error } = await client
      .from('system_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      if (
        error.code === '42P01' ||
        error.code === 'PGRST205' ||
        error.message?.includes('does not exist')
      ) {
        supabaseLogsTableUnavailable = true;
      }
      return localLogs;
    }

    const remoteLogs = (data || []).map((row) =>
      normalizeSupabaseLogRow(row as Record<string, unknown>)
    );

    const byId = new Map<string, SystemLogEntry>();
    for (const item of [...remoteLogs, ...localLogs]) {
      if (!byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }
    return Array.from(byId.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  } catch {
    return localLogs;
  }
}

export async function clearSystemLogs(): Promise<void> {
  saveLocalSystemLogs([]);
  if (supabaseLogsTableUnavailable) return;

  try {
    const client = getSupabaseClient();
    if (!client) return;
    await client.from('system_logs').delete().neq('id', '');
  } catch {
    // Ignore optional remote cleanup failure
  }
}
