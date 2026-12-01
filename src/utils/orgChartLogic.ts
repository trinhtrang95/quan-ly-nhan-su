import { DepartmentGroup, Employee } from '../types/hr';
import { getDepartmentPriorityRank, getPositionPriorityRank } from './hrCalculations';

export interface HeadcountStatusResult {
  actual: number;
  target: number;
  fillPercent: number;
  shortage: number;
  excess: number;
  status: 'shortage' | 'excess' | 'matched';
}

export interface OrgChartPartitionResult {
  topGroup: DepartmentGroup | null;
  tier2Groups: DepartmentGroup[];
  employeesByGroupId: Record<string, Employee[]>;
  unassignedEmployees: Employee[];
}

function normalizeKey(value?: string | null): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ');
}

export function parseOrgDateParts(
  raw?: string | null
): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return null;

  const iso = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  return null;
}

export function parseOrgDateToUtcMs(raw?: string | null): number | null {
  const parts = parseOrgDateParts(raw);
  if (!parts) return null;
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

/**
 * Xác định nhân sự có đang trong thời gian thử việc hay không:
 * - Trạng thái hợp đồng/làm việc là "Đang thử việc"
 * - Hoặc ngày vào làm < 2 tháng tính tới thời điểm hiện tại (refDate)
 */
export function isEmployeeProbation(
  emp: Pick<Employee, 'status' | 'joinDate' | 'join_date'>,
  refDate: Date = new Date()
): boolean {
  const statusNorm = normalizeKey(emp.status);
  if (statusNorm === 'đang thử việc' || statusNorm === 'thử việc') {
    return true;
  }

  const parts = parseOrgDateParts(emp.joinDate || emp.join_date);
  if (!parts) return false;

  const joinUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
  const refUtc = Date.UTC(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  );

  if (refUtc < joinUtc) return false;

  // Mốc tròn 2 tháng kể từ ngày vào làm
  const twoMonthsTarget = new Date(
    Date.UTC(parts.year, parts.month - 1 + 2, parts.day)
  );
  return refUtc < twoMonthsTarget.getTime();
}

/**
 * Xác định nhân sự mới vào làm trong vòng 30 ngày gần đây (tính tới refDate)
 */
export function isEmployeeNewHire(
  emp: Pick<Employee, 'joinDate' | 'join_date'>,
  refDate: Date = new Date()
): boolean {
  const joinUtc = parseOrgDateToUtcMs(emp.joinDate || emp.join_date);
  if (joinUtc === null) return false;

  const refUtc = Date.UTC(
    refDate.getFullYear(),
    refDate.getMonth(),
    refDate.getDate()
  );
  const diffDays = (refUtc - joinUtc) / (24 * 60 * 60 * 1000);
  return diffDays >= 0 && diffDays <= 30;
}

export function isPrimaryLeaderPosition(position?: string | null): boolean {
  const pos = normalizeKey(position);
  if (!pos) return false;
  return (
    pos.includes('giám đốc') ||
    pos.includes('giam doc') ||
    pos.includes('trưởng bộ phận') ||
    pos.includes('truong bo phan') ||
    pos.includes('trưởng nhóm') ||
    pos.includes('truong nhom') ||
    pos.includes('trưởng phòng') ||
    pos.includes('truong phong') ||
    pos.includes('phụ trách') ||
    pos.includes('phu trach') ||
    pos === 'leader' ||
    pos === 'manager' ||
    pos === 'tbp'
  );
}

export function isAnyLeadershipPosition(position?: string | null): boolean {
  const pos = normalizeKey(position);
  if (!pos) return false;
  return (
    isPrimaryLeaderPosition(pos) ||
    pos.includes('phó nhóm') ||
    pos.includes('pho nhom') ||
    pos.includes('phó phòng') ||
    pos.includes('pho phong') ||
    pos.includes('quản lý') ||
    pos.includes('quan ly')
  );
}

export function sortGroupEmployeesForOrgChart(employees: Employee[]): Employee[] {
  return employees
    .filter((emp) => normalizeKey(emp.status) !== 'đã nghỉ việc')
    .slice()
    .sort((a, b) => {
      const aLeaderScore = isPrimaryLeaderPosition(a.position)
        ? 0
        : isAnyLeadershipPosition(a.position)
          ? 1
          : 2;
      const bLeaderScore = isPrimaryLeaderPosition(b.position)
        ? 0
        : isAnyLeadershipPosition(b.position)
          ? 1
          : 2;
      if (aLeaderScore !== bLeaderScore) {
        return aLeaderScore - bLeaderScore;
      }

      const posDiff =
        getPositionPriorityRank(a.position) - getPositionPriorityRank(b.position);
      if (posDiff !== 0) return posDiff;

      const aJoin = parseOrgDateToUtcMs(a.joinDate || a.join_date) ?? Number.MAX_SAFE_INTEGER;
      const bJoin = parseOrgDateToUtcMs(b.joinDate || b.join_date) ?? Number.MAX_SAFE_INTEGER;
      if (aJoin !== bJoin) return aJoin - bJoin;

      return (a.fullName || '').localeCompare(b.fullName || '', 'vi', {
        sensitivity: 'base',
      });
    });
}

export function resolveGroupTargetHeadcount(
  group: Pick<DepartmentGroup, 'headcount'>,
  actualCount: number
): number {
  if (
    typeof group.headcount === 'number' &&
    Number.isFinite(group.headcount) &&
    group.headcount >= 0
  ) {
    return Math.round(group.headcount);
  }
  return Math.max(1, actualCount);
}

export function computeHeadcountStatus(
  actual: number,
  target: number
): HeadcountStatusResult {
  const safeActual = Math.max(0, Math.round(actual));
  const safeTarget = Math.max(0, Math.round(target));
  const fillPercent =
    safeTarget > 0
      ? Math.min(100, Math.round((safeActual / safeTarget) * 100))
      : safeActual > 0
        ? 100
        : 0;
  const shortage = Math.max(0, safeTarget - safeActual);
  const excess = Math.max(0, safeActual - safeTarget);

  return {
    actual: safeActual,
    target: safeTarget,
    fillPercent,
    shortage,
    excess,
    status: shortage > 0 ? 'shortage' : excess > 0 ? 'excess' : 'matched',
  };
}

function isTopExecutiveGroup(
  group: DepartmentGroup,
  groupEmployees: Employee[]
): boolean {
  const nameKey = normalizeKey(group.name);
  const codeKey = normalizeKey(group.code);
  if (
    nameKey.includes('ban giám đốc') ||
    nameKey.includes('ban giam doc') ||
    nameKey.includes('quản lý chung') ||
    nameKey.includes('quan ly chung') ||
    codeKey === 'tbp' ||
    codeKey === 'bgd' ||
    codeKey === 'bgđ'
  ) {
    return true;
  }

  return groupEmployees.some((e) => {
    const pos = normalizeKey(e.position);
    return (
      pos.includes('giám đốc') ||
      pos.includes('giam doc') ||
      pos.includes('trưởng bộ phận') ||
      pos.includes('truong bo phan')
    );
  });
}

export function sortOrgChartGroups(groups: DepartmentGroup[]): DepartmentGroup[] {
  return [...groups].sort((a, b) => {
    if (
      a.sortOrder !== undefined &&
      b.sortOrder !== undefined &&
      a.sortOrder !== b.sortOrder
    ) {
      return a.sortOrder - b.sortOrder;
    }
    const rA = getDepartmentPriorityRank(a.name);
    const rB = getDepartmentPriorityRank(b.name);
    if (rA !== rB) return rA - rB;
    return (a.name || '').localeCompare(b.name || '', 'vi', {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

export function partitionOrgChartGroups(
  groups: DepartmentGroup[],
  employees: Employee[]
): OrgChartPartitionResult {
  const sortedGroups = sortOrgChartGroups(groups);
  const activeEmployees = employees.filter(
    (emp) => normalizeKey(emp.status) !== 'đã nghỉ việc'
  );

  const employeesByGroupId: Record<string, Employee[]> = {};
  const groupNameLookup = new Map<string, DepartmentGroup>();

  for (const grp of sortedGroups) {
    employeesByGroupId[grp.id] = [];
    const key = normalizeKey(grp.name);
    if (key) {
      groupNameLookup.set(key, grp);
    }
  }

  const unassignedEmployees: Employee[] = [];
  for (const emp of activeEmployees) {
    const deptKey = normalizeKey(emp.department);
    const matchedGroup = deptKey ? groupNameLookup.get(deptKey) : undefined;
    if (matchedGroup) {
      employeesByGroupId[matchedGroup.id].push(emp);
    } else {
      unassignedEmployees.push(emp);
    }
  }

  for (const grp of sortedGroups) {
    employeesByGroupId[grp.id] = sortGroupEmployeesForOrgChart(
      employeesByGroupId[grp.id]
    );
  }

  if (sortedGroups.length === 0) {
    return {
      topGroup: null,
      tier2Groups: [],
      employeesByGroupId,
      unassignedEmployees: sortGroupEmployeesForOrgChart(unassignedEmployees),
    };
  }

  const explicitTop = sortedGroups.find((grp) =>
    isTopExecutiveGroup(grp, employeesByGroupId[grp.id] || [])
  );
  const topGroup = explicitTop || sortedGroups[0];
  const tier2Groups = sortedGroups.filter((grp) => grp.id !== topGroup.id);

  return {
    topGroup,
    tier2Groups,
    employeesByGroupId,
    unassignedEmployees: sortGroupEmployeesForOrgChart(unassignedEmployees),
  };
}

export function buildDepartmentCodeFromName(name: string): string {
  const clean = name.trim();
  if (!clean) return 'GRP';
  const words = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) {
    return words[0].toUpperCase().slice(0, 5);
  }
  return words
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 6);
}

function isIotGroup(group: Pick<DepartmentGroup, 'name' | 'code'>): boolean {
  const nameKey = normalizeKey(group.name);
  const codeKey = normalizeKey(group.code);
  return nameKey === 'iot' || codeKey === 'iot';
}

function isOfficeGroup(group: Pick<DepartmentGroup, 'name' | 'code'>): boolean {
  const nameKey = normalizeKey(group.name);
  const codeKey = normalizeKey(group.code);
  return (
    nameKey === 'văn phòng' ||
    nameKey === 'van phong' ||
    codeKey === 'vp' ||
    codeKey === 'office'
  );
}

/**
 * Sắp xếp các nhóm cấp 2 thành danh sách cột hiển thị 1 hàng ngang:
 * - Các nhóm độc lập (VD: JIG/AUTO 2, AUTO 1, Bảo trì, PE, ST) mỗi nhóm 1 cột riêng.
 * - Gộp 2 nhóm Văn Phòng (trên) và IOT (dưới) thành 1 cột đôi ngoài cùng bên phải.
 */
export function buildTier2OrgChartColumns(
  tier2Groups: DepartmentGroup[]
): DepartmentGroup[][] {
  if (!tier2Groups || tier2Groups.length === 0) return [];

  const iotGroups = tier2Groups.filter((g) => isIotGroup(g));
  const officeGroups = tier2Groups.filter((g) => !isIotGroup(g) && isOfficeGroup(g));
  const stackedRightGroups = [...officeGroups, ...iotGroups];
  const independentGroups = tier2Groups.filter(
    (g) => !isIotGroup(g) && !isOfficeGroup(g)
  );

  const columns: DepartmentGroup[][] = independentGroups.map((g) => [g]);
  if (stackedRightGroups.length > 0) {
    columns.push(stackedRightGroups);
  }
  return columns;
}
