export {
  getOvertimeSupabaseClient,
  getSupabaseClient,
  HR_IMAGES_BUCKET,
  overtimeSupabase,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
} from './supabaseClient';

// ==========================================
// CA LÀM VIỆC, LỊCH NGHỈ LỄ & QUY ĐỊNH TĂNG CA
// ==========================================
export {
  addManualCompanyHoliday,
  applyRealtimeHolidayPayload,
  applyRealtimeWorkShiftPayload,
  COMPANY_HOLIDAYS_SELECT_COLUMNS,
  deleteCompanyHoliday,
  deleteWorkShift,
  fetchAllCompanyHolidays,
  fetchCompanyHolidays,
  fetchOvertimeSettings,
  fetchWorkShifts,
  getCachedAllCompanyHolidays,
  getCachedCompanyHolidays,
  getCachedOvertimeSettings,
  getCachedWorkShifts,
  getCompanyHolidaysCacheKey,
  loadHolidayPlanForYear,
  mapSupabaseRowToCompanyHoliday,
  mapSupabaseRowToOvertimeSettings,
  mapSupabaseRowToWorkShift,
  OVERTIME_SETTINGS_SELECT_COLUMNS,
  replaceGeneratedCompanyHolidays,
  saveHolidayPlanForYear,
  saveOvertimeSettings,
  saveWorkShift,
  setDefaultWorkShift,
  subscribeToCompanyHolidaysRealtime,
  subscribeToOvertimeSettingsRealtime,
  subscribeToWorkShiftsRealtime,
  SUPABASE_GENERAL_SETTINGS_SQL,
  WORK_SCHEDULE_CACHE_KEYS,
  WORK_SHIFTS_SELECT_COLUMNS,
} from '../utils/workScheduleSupabase';
export type {
  CompanyHolidaysRealtimeEvent,
  OvertimeSettingsRealtimeEvent,
  SupabaseCompanyHolidayRow,
  SupabaseOvertimeSettingsRow,
  SupabaseWorkShiftRow,
  WorkShiftsRealtimeEvent,
} from '../utils/workScheduleSupabase';

// ==========================================
// KÝ HIỆU CHẤM CÔNG (ATTENDANCE SYMBOLS)
// ==========================================
export {
  applyRealtimeAttendanceSymbolPayload,
  ATTENDANCE_SYMBOLS_CACHE_KEY,
  ATTENDANCE_SYMBOLS_SELECT_COLUMNS,
  deleteAttendanceSymbol,
  fetchAttendanceSymbols,
  getCachedAttendanceSymbols,
  mapSupabaseRowToAttendanceSymbol,
  readLocalAttendanceSymbols,
  subscribeToAttendanceSymbolsRealtime,
  upsertAttendanceSymbol,
  writeLocalAttendanceSymbols,
} from '../utils/attendanceSymbolsService';
export type {
  AttendanceSymbolsRealtimeEvent,
  AttendanceSymbolUpsertInput,
  SupabaseAttendanceSymbolRow,
} from '../utils/attendanceSymbolsService';

// ==========================================
// CẤU HÌNH HỆ THỐNG (ĐƠN VỊ, PHÒNG BAN, CHỨC VỤ, TÀI KHOẢN, SAO LƯU)
// ==========================================
export {
  authenticateAppUserInSupabase,
  clearAllDataInSupabase,
  compressImageClientSide,
  createAppUserInSupabase,
  createCompanyInSupabase,
  createDepartmentInSupabase,
  createPositionInSupabase,
  deleteAppUserFromSupabase,
  deleteCompanyFromSupabase,
  deleteDepartmentFromSupabase,
  deleteImageFromHrBucket,
  deletePositionFromSupabase,
  getAppUserMetaFallback,
  reorderDepartmentsInSupabase,
  resetAppUserPasswordInSupabase,
  restoreFromBackupInSupabase,
  SUPABASE_LEAVE_LOGS_SQL,
  updateAppUserRoleInSupabase,
  updateAppUserStatusInSupabase,
  updateCompanyInSupabase,
  updateDepartmentInSupabase,
  updatePositionInSupabase,
  uploadImageToHrBucket,
} from '../utils/supabaseService';

// ==========================================
// BỘ PHẬN CẤP CÔNG TY (COMPANY DEPARTMENTS)
// ==========================================
export {
  COMPANY_DEPARTMENTS_CACHE_KEY,
  COMPANY_DEPARTMENTS_EVENT,
  COMPANY_DEPARTMENTS_SELECT_COLUMNS,
  COMPANY_DEPARTMENTS_STORAGE_KEY,
  createCompanyDepartment,
  DEFAULT_COMPANY_DEPARTMENTS,
  deleteCompanyDepartment,
  fetchCompanyDepartments,
  generateCompanyDepartmentCode,
  getCachedCompanyDepartments,
  mergeCompanyDepartmentOptions,
  normalizeCompanyDepartmentRow,
  readLocalCompanyDepartments,
  sortCompanyDepartments,
  subscribeCompanyDepartmentsCache,
  subscribeToCompanyDepartmentsRealtime,
  updateCompanyDepartment,
  writeLocalCompanyDepartments,
} from '../utils/companyDepartmentsService';

