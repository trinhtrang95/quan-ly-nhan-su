import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Database,
  Download,
  FileJson,
  HardDrive,
  Info,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UsersRound,
} from 'lucide-react';
import { CompanyOrgStructureTab } from './settings/CompanyOrgStructureTab';
import { AiSettingsTab } from './settings/AiSettingsTab';
import { R2StorageSettingsTab } from './settings/R2StorageSettingsTab';
import { SystemLogsTab } from './settings/SystemLogsTab';
import { AppearanceSettingsTab } from './settings/AppearanceSettingsTab';
import {
  ViewModeSwitcherBar,
  ViewModeSwitcherItem,
} from './common/ViewModeSwitcherBar';
import {
  CompanyUnit,
  DepartmentGroup,
  Employee,
  HRBackupPayload,
  PositionItem,
  UserAccount,
  UserRole,
} from '../types/hr';
import { uploadImageToHrBucket } from '../services/settingsService';
import {
  composeAddressFromParts,
  fetchCommunesForProvince,
  parseAddressIntoParts,
  VN_28_PROVINCES,
  VN_6_CENTRAL_CITIES,
} from '../utils/vnAddressData';
import { SettingsSubTabId } from '../utils/routeManager';

export type CompanySectionId = 'units' | 'departments' | 'groups' | 'positions';
export type SecurityConfigViewId =
  | 'accounts'
  | 'ai_settings'
  | 'r2_storage'
  | 'system_logs'
  | 'backup';

interface SystemSettingsViewProps {
  activeTab?: SettingsSubTabId;

  companyUnits: CompanyUnit[];
  activeCompanyId: string;
  onSelectActiveCompany: (id: string) => void;
  onAddCompanyUnit: (unit: Omit<CompanyUnit, 'id'>) => void;
  onUpdateCompanyUnit: (id: string, unit: Omit<CompanyUnit, 'id'>) => void;
  onDeleteCompanyUnit: (id: string) => void;

  groups: DepartmentGroup[];
  positions: PositionItem[];
  employees: Employee[];
  allEmployees: Employee[];
  defaultAnnualLeaveQuota: number;
  onChangeDefaultAnnualLeaveQuota: (quota: number) => void;
  onAddGroup: (grp: Omit<DepartmentGroup, 'id'>) => void;
  onUpdateGroup: (id: string, grp: Omit<DepartmentGroup, 'id'>) => void;
  onDeleteGroup: (id: string) => void;
  onReorderGroups?: (reorderedGroups: DepartmentGroup[]) => void;
  onAddPosition: (pos: Omit<PositionItem, 'id'>) => void;
  onUpdatePosition: (id: string, name: string) => void;
  onDeletePosition: (id: string) => void;
  onReorderPositions?: (reorderedPositions: PositionItem[]) => void;

  accounts: UserAccount[];
  currentAccountId: string;
  onAddAccount: (acc: Omit<UserAccount, 'id' | 'createdAt'>) => void;
  onUpdateAccountRole: (id: string, role: UserRole) => void;
  onDeleteAccount: (id: string) => void;

  recordCount?: number;
  isProcessingData?: boolean;
  onDownloadBackup: () => void;
  onClearAllData: (autoBackupFirst: boolean) => Promise<void> | void;
  onRestoreFromBackupFile: (backup: HRBackupPayload) => Promise<void> | void;
  onShowToast?: (message: string) => void;
}

const SECURITY_CONFIG_VIEWS: ViewModeSwitcherItem<SecurityConfigViewId>[] = [
  {
    id: 'accounts',
    label: 'Tài khoản / Phân quyền',
    icon: <UsersRound className="w-3.5 h-3.5" />,
    testId: 'settings-security-view-accounts',
  },
  {
    id: 'ai_settings',
    label: 'Cài đặt AI',
    icon: <Sparkles className="w-3.5 h-3.5" />,
    testId: 'settings-security-view-ai',
  },
  {
    id: 'r2_storage',
    label: 'Lưu trữ ảnh R2',
    icon: <HardDrive className="w-3.5 h-3.5" />,
    testId: 'settings-security-view-r2',
  },
  {
    id: 'system_logs',
    label: 'Nhật ký hệ thống',
    icon: <Activity className="w-3.5 h-3.5" />,
    testId: 'settings-security-view-logs',
  },
  {
    id: 'backup',
    label: 'Quản trị và sao lưu',
    icon: <Database className="w-3.5 h-3.5" />,
    testId: 'settings-security-view-backup',
  },
];

export const SystemSettingsView: React.FC<SystemSettingsViewProps> = ({
  activeTab = 'company_info',
  companyUnits,
  activeCompanyId,
  onSelectActiveCompany,
  onAddCompanyUnit,
  onUpdateCompanyUnit,
  onDeleteCompanyUnit,
  groups,
  positions,
  employees,
  allEmployees,
  defaultAnnualLeaveQuota,
  onChangeDefaultAnnualLeaveQuota,
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onReorderGroups,
  onAddPosition,
  onUpdatePosition,
  onDeletePosition,
  onReorderPositions,
  accounts,
  currentAccountId,
  onAddAccount,
  onUpdateAccountRole,
  onDeleteAccount,
  recordCount = 0,
  isProcessingData = false,
  onDownloadBackup,
  onClearAllData,
  onRestoreFromBackupFile,
  onShowToast,
}) => {
  const [activeCompanySection, setActiveCompanySection] =
    useState<CompanySectionId>('units');
  const [companyDeptCount, setCompanyDeptCount] = useState<number>(0);
  const [securityConfigView, setSecurityConfigView] =
    useState<SecurityConfigViewId>('accounts');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticCompanyScrollRef = useRef(false);
  const companyScrollTimerRef = useRef<number | null>(null);

  const companyNavItems: ReadonlyArray<{
    id: CompanySectionId;
    label: string;
    count: number;
    anchorId: string;
  }> = [
    {
      id: 'units',
      label: 'Đơn vị / Chi nhánh',
      count: companyUnits.length,
      anchorId: 'company-section-units',
    },
    {
      id: 'departments',
      label: 'Bộ phận',
      count: companyDeptCount,
      anchorId: 'company-section-departments',
    },
    {
      id: 'groups',
      label: 'Nhóm & Quỹ phép',
      count: groups.length,
      anchorId: 'company-section-groups',
    },
    {
      id: 'positions',
      label: 'Chức danh / Vị trí',
      count: positions.length,
      anchorId: 'company-section-positions',
    },
  ];

  const handleScrollToCompanySection = (sectionId: CompanySectionId) => {
    setActiveCompanySection(sectionId);
    const targetInfo = companyNavItems.find((item) => item.id === sectionId);
    if (!targetInfo) return;
    const el = document.getElementById(targetInfo.anchorId);
    if (!el) return;

    isProgrammaticCompanyScrollRef.current = true;
    if (companyScrollTimerRef.current !== null) {
      window.clearTimeout(companyScrollTimerRef.current);
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    companyScrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticCompanyScrollRef.current = false;
    }, 450);
  };

  useEffect(() => {
    if (activeTab !== 'company_info') return;
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    const anchorIds: ReadonlyArray<{ id: CompanySectionId; anchorId: string }> = [
      { id: 'units', anchorId: 'company-section-units' },
      { id: 'departments', anchorId: 'company-section-departments' },
      { id: 'groups', anchorId: 'company-section-groups' },
      { id: 'positions', anchorId: 'company-section-positions' },
    ];

    const handleScroll = () => {
      if (isProgrammaticCompanyScrollRef.current) return;
      const anchorTop = scrollEl.getBoundingClientRect().top + 36;
      let current: CompanySectionId = 'units';
      for (const item of anchorIds) {
        const el = document.getElementById(item.anchorId);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= anchorTop) {
          current = item.id;
        }
      }
      setActiveCompanySection(current);
    };

    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener('scroll', handleScroll);
      if (companyScrollTimerRef.current !== null) {
        window.clearTimeout(companyScrollTimerRef.current);
      }
    };
  }, [activeTab]);

  // =========================================================================
  // VIEW 1 STATE: COMPANY UNITS (Ảnh Logo, Tên Đơn vị, Địa chỉ, Số điện thoại)
  // =========================================================================
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [compName, setCompName] = useState('');
  const [compLogoUrl, setCompLogoUrl] = useState('');
  const [compProvince, setCompProvince] = useState('');
  const [compCommune, setCompCommune] = useState('');
  const [compAddress, setCompAddress] = useState('');
  const [compCommuneSuggestions, setCompCommuneSuggestions] = useState<string[]>(
    []
  );
  const [compPhone, setCompPhone] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  // Inline table editing for Company Unit
  const [inlineCompId, setInlineCompId] = useState<string | null>(null);
  const [inlineCompName, setInlineCompName] = useState('');
  const [inlineCompLogoUrl, setInlineCompLogoUrl] = useState('');
  const [inlineCompProvince, setInlineCompProvince] = useState('');
  const [inlineCompCommune, setInlineCompCommune] = useState('');
  const [inlineCompAddress, setInlineCompAddress] = useState('');
  const [inlineCompPhone, setInlineCompPhone] = useState('');
  const [isUploadingInlineLogo, setIsUploadingInlineLogo] = useState(false);

  useEffect(() => {
    if (!compProvince) {
      setCompCommuneSuggestions([]);
      return;
    }
    let active = true;
    fetchCommunesForProvince(compProvince).then((list) => {
      if (active) setCompCommuneSuggestions(list);
    });
    return () => {
      active = false;
    };
  }, [compProvince]);

  // =========================================================================
  // ACCOUNTS STATE (Bound to existing Employees)
  // =========================================================================
  const unassignedEmployees = allEmployees.filter(
    (emp) =>
      !accounts.some(
        (acc) => acc.username.toLowerCase() === emp.employeeCode.toLowerCase()
      )
  );

  const [selectedEmpIdForAcc, setSelectedEmpIdForAcc] = useState<string>('');
  const [accPassword, setAccPassword] = useState('123');
  const [accRole, setAccRole] = useState<UserRole>('user');

  useEffect(() => {
    if (unassignedEmployees.length > 0) {
      const stillValid = unassignedEmployees.some(
        (e) => e.id === selectedEmpIdForAcc
      );
      if (!stillValid) {
        setSelectedEmpIdForAcc(unassignedEmployees[0].id);
      }
    } else {
      setSelectedEmpIdForAcc('');
    }
  }, [unassignedEmployees, selectedEmpIdForAcc]);

  const selectedEmployeeForAccount = unassignedEmployees.find(
    (e) => e.id === selectedEmpIdForAcc
  );

  // =========================================================================
  // BACKUP, CLEAR ALL (WITH AUTO-BACKUP), RESTORE FROM .JSON
  // =========================================================================
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [autoBackupBeforeClear, setAutoBackupBeforeClear] = useState(true);
  const [backupErrorMsg, setBackupErrorMsg] = useState('');
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  // =========================================================================
  // HANDLERS FOR COMPANY UNITS
  // =========================================================================
  const handleLogoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isInline = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isInline) {
      setIsUploadingInlineLogo(true);
    } else {
      setIsUploadingLogo(true);
    }
    try {
      const uploadedUrl = await uploadImageToHrBucket(file, 'logos');
      if (isInline) {
        setInlineCompLogoUrl(uploadedUrl);
      } else {
        setCompLogoUrl(uploadedUrl);
      }
    } finally {
      if (isInline) {
        setIsUploadingInlineLogo(false);
      } else {
        setIsUploadingLogo(false);
      }
      e.target.value = '';
    }
  };

  const handleAddOrUpdateCompanySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = compName.trim();
    if (!cleanName) return;

    const fullCompanyAddress = composeAddressFromParts(
      compAddress,
      compCommune,
      compProvince
    );

    const unitPayload: Omit<CompanyUnit, 'id'> = {
      name: cleanName,
      code: `UNIT-${Date.now().toString().slice(-4)}`,
      shortName: 'TS',
      logoUrl: compLogoUrl || undefined,
      address: fullCompanyAddress,
      phone: compPhone.trim(),
    };

    if (editingCompId) {
      onUpdateCompanyUnit(editingCompId, unitPayload);
      setEditingCompId(null);
    } else {
      onAddCompanyUnit(unitPayload);
    }

    setCompName('');
    setCompLogoUrl('');
    setCompProvince('');
    setCompCommune('');
    setCompAddress('');
    setCompPhone('');
  };

  const startInlineEditCompany = (unit: CompanyUnit) => {
    const parsedAddr = parseAddressIntoParts(unit.address);
    setInlineCompId(unit.id);
    setInlineCompName(unit.name);
    setInlineCompLogoUrl(unit.logoUrl || '');
    setInlineCompProvince(parsedAddr.province);
    setInlineCompCommune(parsedAddr.commune);
    setInlineCompAddress(
      parsedAddr.province ? parsedAddr.detail : unit.address || ''
    );
    setInlineCompPhone(unit.phone || '');
  };

  const saveInlineEditCompany = (unit: CompanyUnit) => {
    const cleanName = inlineCompName.trim();
    if (!cleanName) return;
    const composedInlineAddress = composeAddressFromParts(
      inlineCompAddress,
      inlineCompCommune,
      inlineCompProvince
    );
    onUpdateCompanyUnit(unit.id, {
      name: cleanName,
      code: unit.code || 'UNIT',
      shortName: 'TS',
      logoUrl: inlineCompLogoUrl || undefined,
      address: composedInlineAddress,
      phone: inlineCompPhone.trim(),
      defaultLeaveQuota: unit.defaultLeaveQuota,
      isInitialized: unit.isInitialized,
    });
    setInlineCompId(null);
  };

  // =========================================================================
  // HANDLERS FOR USER ACCOUNTS
  // =========================================================================
  const handleCreateAccountSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployeeForAccount || !accPassword.trim()) return;

    onAddAccount({
      username: selectedEmployeeForAccount.employeeCode,
      fullName: selectedEmployeeForAccount.fullName,
      password: accPassword.trim(),
      role: accRole,
      employeeCode: selectedEmployeeForAccount.employeeCode,
      department: selectedEmployeeForAccount.department,
    });

    setAccPassword('123');
    setAccRole('user');
  };

  // =========================================================================
  // HANDLERS FOR BACKUP .JSON FILE UPLOAD
  // =========================================================================
  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setBackupErrorMsg('');
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as HRBackupPayload;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        (!Array.isArray(parsed.employees) && !Array.isArray(parsed.companies))
      ) {
        setBackupErrorMsg(
          'File Backup (.json) không đúng định dạng của Hệ thống Quản lý Nhân sự & Chấm công.'
        );
        return;
      }
      await onRestoreFromBackupFile(parsed);
    } catch {
      setBackupErrorMsg(
        'Không thể đọc file Backup (.json). Vui lòng kiểm tra lại định dạng file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      data-testid={`settings-tab-${activeTab}`}
      className="p-3 flex flex-col w-full h-full flex-1 min-h-0 overflow-hidden bg-slate-50"
    >
      {/* Top ViewModeSwitcherBar for Tab 2 (Bảo mật và cấu hình) */}
      {activeTab === 'security_config' && (
        <ViewModeSwitcherBar
          items={SECURITY_CONFIG_VIEWS}
          activeId={securityConfigView}
          onChange={setSecurityConfigView}
          ariaLabel="Các mục bảo mật và cấu hình"
          dataTestId="settings-security-config-switcher"
        />
      )}

      {/* Scrollable Content */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto space-y-3 flex flex-col"
      >
        {/* ===================================================================
            TAB 1: THÔNG TIN CÔNG TY (BỐ CỤC 2 CỘT CHUẨN SAAS)
        =================================================================== */}
        {activeTab === 'company_info' && (
          <div
            data-testid="company-info-two-col"
            className="flex flex-col lg:flex-row gap-5 items-start pb-4"
          >
            {/* Cột trái: Menu điều hướng phụ cố định */}
            <aside
              aria-label="Điều hướng mục Thông tin công ty"
              className="w-full lg:w-64 shrink-0 bg-white rounded-2xl border border-slate-200 p-3 shadow-2xs lg:sticky lg:top-3"
            >
              <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-2.5">
                <div className="text-xs font-bold text-[#14539E]">
                  Thông tin công ty
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Đơn vị, bộ phận, nhóm &amp; chức danh
                </div>
              </div>

              <nav
                aria-label="Mục cấu hình thông tin công ty"
                className="border-l-2 border-slate-200 ml-4 pl-2 space-y-1 mt-2"
              >
                {companyNavItems.map((item) => {
                  const isActive = activeCompanySection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`company-nav-${item.id}`}
                      onClick={() => handleScrollToCompanySection(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 text-xs rounded-lg transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50/80 text-[#14539E] font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums shrink-0 ${
                          isActive ? 'text-[#14539E]' : 'text-slate-400'
                        }`}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            {/* Cột phải: 4 thẻ cấu hình xếp dọc */}
            <div className="flex-1 min-w-0 w-full space-y-5">
              {/* Thẻ 1: ĐƠN VỊ / CHI NHÁNH CÔNG TY */}
              <section
                id="company-section-units"
                aria-label="Quản lý Đơn vị và Chi nhánh công ty"
                data-testid="company-units-section"
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs scroll-mt-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#14539E]">
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>ĐƠN VỊ / CHI NHÁNH CÔNG TY ({companyUnits.length})</span>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                    Đồng bộ Sidebar &amp; Tiêu đề
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-2.5">
                  Tải ảnh Logo và cập nhật thông tin Đơn vị để đồng bộ lên Sidebar và Top Banner Header.
                </p>

                <form
                  onSubmit={handleAddOrUpdateCompanySubmit}
                  className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-4"
                >
              <div className="text-xs font-bold text-slate-800">
                Thêm Đơn vị / Chi nhánh Công ty mới
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                <div className="md:col-span-4 flex items-center gap-3.5">
                  {compLogoUrl ? (
                    <img
                      src={compLogoUrl}
                      alt="Logo đơn vị"
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-xl object-cover border-2 border-[#14539E] bg-white shrink-0 shadow-xs"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-[#0F232E] border-2 border-slate-300 flex items-center justify-center text-blue-300 font-extrabold text-sm shrink-0">
                      LOGO
                    </div>
                  )}
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700">
                      Ảnh Logo Đơn vị
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition-colors">
                        {isUploadingLogo ? (
                          <Loader2 className="w-3.5 h-3.5 text-[#14539E] animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-[#14539E]" />
                        )}
                        <span>
                          {isUploadingLogo ? 'Đang tải...' : 'Chọn ảnh Logo'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingLogo}
                          onChange={(e) => handleLogoFileChange(e, false)}
                          className="hidden"
                        />
                      </label>
                      {compLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setCompLogoUrl('')}
                          className="text-[11px] text-red-500 hover:underline cursor-pointer"
                        >
                          Xóa ảnh
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-5">
                  <label
                    htmlFor="comp-name-input"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Tên Đơn vị / Chi nhánh <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="comp-name-input"
                    type="text"
                    required
                    value={compName}
                    onChange={(e) => setCompName(e.target.value)}
                    placeholder="VD: Công ty TNHH TransOn Việt Nam"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div className="md:col-span-3">
                  <label
                    htmlFor="comp-phone-input"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Số điện thoại
                  </label>
                  <input
                    id="comp-phone-input"
                    type="text"
                    value={compPhone}
                    onChange={(e) => setCompPhone(e.target.value)}
                    placeholder="VD: 024 3800 0000"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div className="md:col-span-3">
                  <label
                    htmlFor="comp-addr-province"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Tỉnh / Thành phố (34 Tỉnh/TP)
                  </label>
                  <select
                    id="comp-addr-province"
                    value={compProvince}
                    onChange={(e) => setCompProvince(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  >
                    <option value="">-- Chọn Tỉnh / Thành phố (34) --</option>
                    <optgroup label="6 Thành phố trực thuộc Trung ương">
                      {VN_6_CENTRAL_CITIES.map((city) => (
                        <option key={city} value={city}>
                          {city}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="28 Tỉnh">
                      {VN_28_PROVINCES.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label
                    htmlFor="comp-addr-commune"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Xã / Phường / Đặc khu
                  </label>
                  <input
                    id="comp-addr-commune"
                    type="text"
                    list="comp-commune-datalist"
                    value={compCommune}
                    onChange={(e) => setCompCommune(e.target.value)}
                    placeholder={
                      compProvince
                        ? `Chọn/nhập Xã, Phường (${compProvince})...`
                        : 'Chọn hoặc nhập Xã/Phường...'
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                  <datalist id="comp-commune-datalist">
                    {compCommuneSuggestions.map((comm) => (
                      <option key={comm} value={comm} />
                    ))}
                  </datalist>
                </div>

                <div className="md:col-span-3">
                  <label
                    htmlFor="comp-address-input"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Địa chỉ trụ sở / Chi nhánh chi tiết
                  </label>
                  <input
                    id="comp-address-input"
                    type="text"
                    value={compAddress}
                    onChange={(e) => setCompAddress(e.target.value)}
                    placeholder="Số nhà, Đường, KCN, Tòa nhà..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div className="md:col-span-3 flex items-end pt-4 md:pt-5">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm đơn vị</span>
                  </button>
                </div>
              </div>
            </form>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-semibold tracking-wider">
                    <th className="py-2.5 px-3 w-20">Ảnh Logo</th>
                    <th className="py-2.5 px-3">Tên Đơn vị / Chi nhánh</th>
                    <th className="py-2.5 px-3">Địa chỉ</th>
                    <th className="py-2.5 px-3">Số điện thoại</th>
                    <th className="py-2.5 px-3 text-center">Trạng thái chọn</th>
                    <th className="py-2.5 px-3 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {companyUnits.map((unit) => {
                    const isActive = unit.id === activeCompanyId;
                    const isInlineEditing = inlineCompId === unit.id;

                    return (
                      <tr
                        key={unit.id}
                        className={
                          isActive ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }
                      >
                        <td className="py-2.5 px-3">
                          {isInlineEditing ? (
                            <div className="flex items-center gap-2">
                              {inlineCompLogoUrl ? (
                                <img
                                  src={inlineCompLogoUrl}
                                  alt={unit.name}
                                  referrerPolicy="no-referrer"
                                  className="w-10 h-10 rounded-lg object-cover border border-[#14539E] bg-white shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-[#0F232E] flex items-center justify-center text-blue-300 font-bold text-[10px] shrink-0">
                                  TS
                                </div>
                              )}
                              <label className="px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-50 text-[10px] font-semibold text-slate-700 cursor-pointer">
                                {isUploadingInlineLogo ? '...' : 'Đổi ảnh'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={isUploadingInlineLogo}
                                  onChange={(e) => handleLogoFileChange(e, true)}
                                  className="hidden"
                                />
                              </label>
                            </div>
                          ) : unit.logoUrl ? (
                            <img
                              src={unit.logoUrl}
                              alt={unit.name}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shadow-2xs"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-[#0F232E] flex items-center justify-center text-blue-300 font-extrabold text-xs">
                              TS
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {isInlineEditing ? (
                            <input
                              type="text"
                              value={inlineCompName}
                              onChange={(e) => setInlineCompName(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs rounded border border-[#14539E] bg-white"
                            />
                          ) : (
                            unit.name
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-slate-600">
                          {isInlineEditing ? (
                            <div className="flex flex-col sm:flex-row gap-1.5">
                              <select
                                aria-label="Chọn Tỉnh/Thành phố cho đơn vị"
                                value={inlineCompProvince}
                                onChange={(e) =>
                                  setInlineCompProvince(e.target.value)
                                }
                                className="px-2 py-1.5 text-xs rounded border border-[#14539E] bg-white shrink-0"
                              >
                                <option value="">-- Tỉnh/TP (34) --</option>
                                <optgroup label="6 Thành phố trực thuộc Trung ương">
                                  {VN_6_CENTRAL_CITIES.map((city) => (
                                    <option key={city} value={city}>
                                      {city}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="28 Tỉnh">
                                  {VN_28_PROVINCES.map((prov) => (
                                    <option key={prov} value={prov}>
                                      {prov}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                              <input
                                type="text"
                                value={inlineCompCommune}
                                onChange={(e) =>
                                  setInlineCompCommune(e.target.value)
                                }
                                placeholder="Xã / Phường..."
                                className="w-32 px-2 py-1.5 text-xs rounded border border-[#14539E] bg-white"
                              />
                              <input
                                type="text"
                                value={inlineCompAddress}
                                onChange={(e) =>
                                  setInlineCompAddress(e.target.value)
                                }
                                placeholder="Địa chỉ chi tiết..."
                                className="flex-1 min-w-[140px] px-2.5 py-1.5 text-xs rounded border border-[#14539E] bg-white"
                              />
                            </div>
                          ) : (
                            unit.address || '—'
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {isInlineEditing ? (
                            <input
                              type="text"
                              value={inlineCompPhone}
                              onChange={(e) => setInlineCompPhone(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-[#14539E] bg-white"
                            />
                          ) : (
                            unit.phone || '—'
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-center">
                          {isActive ? (
                            <span className="font-bold text-[#14539E]">
                              Đang làm việc
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectActiveCompany(unit.id)}
                              className="text-slate-600 hover:text-[#14539E] underline cursor-pointer font-medium"
                            >
                              Chuyển sang ĐV này
                            </button>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {isInlineEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => saveInlineEditCompany(unit)}
                                className="px-2.5 py-1 rounded bg-[#14539E] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineCompId(null)}
                                className="px-2 py-1 rounded border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startInlineEditCompany(unit)}
                                aria-label={`Sửa đơn vị ${unit.name}`}
                                className="p-1.5 rounded-md text-slate-600 hover:text-[#14539E] hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={companyUnits.length <= 1}
                                onClick={() => onDeleteCompanyUnit(unit.id)}
                                aria-label={`Xóa đơn vị ${unit.name}`}
                                className={`p-1.5 rounded-md ${
                                  companyUnits.length <= 1
                                    ? 'text-slate-300 cursor-not-allowed'
                                    : 'text-[#EF4444] hover:bg-[#FEF2F2] cursor-pointer'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
              </section>

              {/* Thẻ 2 (Bộ phận), Thẻ 3 (Nhóm & Quỹ phép), Thẻ 4 (Chức danh / Vị trí) */}
              <CompanyOrgStructureTab
                sectionMode="all"
                groups={groups}
                positions={positions}
                employees={employees}
                defaultAnnualLeaveQuota={defaultAnnualLeaveQuota}
                onChangeDefaultAnnualLeaveQuota={onChangeDefaultAnnualLeaveQuota}
                onAddGroup={onAddGroup}
                onUpdateGroup={onUpdateGroup}
                onDeleteGroup={onDeleteGroup}
                onReorderGroups={onReorderGroups}
                onAddPosition={onAddPosition}
                onUpdatePosition={onUpdatePosition}
                onDeletePosition={onDeletePosition}
                onReorderPositions={onReorderPositions}
                onCompanyDepartmentsCountChange={setCompanyDeptCount}
                onShowToast={onShowToast}
              />
            </div>
          </div>
        )}

        {/* ===================================================================
            TAB 2: BẢO MẬT VÀ CẤU HÌNH
        =================================================================== */}
        {activeTab === 'security_config' && securityConfigView === 'accounts' && (
          <section
            aria-label="Quản lý Tài khoản đăng nhập"
            className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5"
          >
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-[#14539E]">
                <UsersRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Quản lý Tài khoản Đăng nhập &amp; Phân quyền ({accounts.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Chọn trực tiếp nhân sự từ danh sách hiện có để cấp tài khoản theo Mã Nhân Viên và phân quyền Admin / User
                </p>
              </div>
            </div>

            {unassignedEmployees.length === 0 ? (
              <div
                data-testid="no-unassigned-employees-notice"
                className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200/90 flex items-center gap-3 text-xs text-amber-900"
              >
                <Info className="w-5 h-5 text-amber-600 shrink-0" />
                <span className="font-semibold">
                  Vui lòng thêm hồ sơ nhân viên trong mục Quản lý Nhân sự trước khi cấp tài khoản đăng nhập.
                </span>
              </div>
            ) : (
              <form
                onSubmit={handleCreateAccountSubmit}
                className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-4">
                  <label
                    htmlFor="acc-emp-select"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Chọn Nhân sự (Mã NV làm Tên đăng nhập) *
                  </label>
                  <select
                    id="acc-emp-select"
                    value={selectedEmpIdForAcc}
                    onChange={(e) => setSelectedEmpIdForAcc(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  >
                    {unassignedEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeCode} — {emp.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="acc-fullname-readonly"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Họ và tên nhân viên (Tự động)
                  </label>
                  <input
                    id="acc-fullname-readonly"
                    type="text"
                    readOnly
                    value={selectedEmployeeForAccount?.fullName || ''}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-100 text-slate-700 cursor-not-allowed"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="acc-password-input"
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    Mật khẩu *
                  </label>
                  <input
                    id="acc-password-input"
                    type="text"
                    required
                    value={accPassword}
                    onChange={(e) => setAccPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                  />
                </div>

                <div className="sm:col-span-3 flex items-center gap-2">
                  <div className="flex-1">
                    <label
                      htmlFor="acc-role-select"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Vai trò
                    </label>
                    <select
                      id="acc-role-select"
                      value={accRole}
                      onChange={(e) => setAccRole(e.target.value as UserRole)}
                      className="w-full px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#14539E]"
                    >
                      <option value="user">User (Nhân viên)</option>
                      <option value="admin">Admin (Quản trị)</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    className="mt-5 inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Cấp TK</span>
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-semibold tracking-wider">
                    <th className="py-2.5 px-3">Tên đăng nhập (Mã NV)</th>
                    <th className="py-2.5 px-3">Họ và tên</th>
                    <th className="py-2.5 px-3">Mật khẩu</th>
                    <th className="py-2.5 px-3">Nhóm</th>
                    <th className="py-2.5 px-3">Vai trò hiện tại</th>
                    <th className="py-2.5 px-3 text-center">Đổi vai trò / Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {accounts.map((acc) => {
                    const isSelf = acc.id === currentAccountId;
                    const isRootAdmin = acc.username.toLowerCase() === 'admin';
                    return (
                      <tr key={acc.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#14539E]">
                          {acc.username}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {acc.fullName}
                          {isSelf && (
                            <span className="ml-1.5 text-[11px] font-normal text-[#14539E]">
                              (Đang đăng nhập)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {acc.password}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {acc.department || 'Toàn hệ thống'}
                        </td>
                        <td className="py-2.5 px-3">
                          {acc.role === 'admin' ? (
                            <span className="inline-flex items-center gap-1 font-bold text-[#14539E]">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              QUẢN TRỊ VIÊN (Admin)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-sky-700">
                              <UserCheck className="w-3.5 h-3.5" />
                              NHÂN VIÊN (User)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isRootAdmin && isSelf}
                              onClick={() =>
                                onUpdateAccountRole(
                                  acc.id,
                                  acc.role === 'admin' ? 'user' : 'admin'
                                )
                              }
                              className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              Đổi sang {acc.role === 'admin' ? 'User' : 'Admin'}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || isRootAdmin}
                              onClick={() => onDeleteAccount(acc.id)}
                              aria-label={`Xóa tài khoản ${acc.username}`}
                              className={`p-1.5 rounded-md ${
                                isSelf || isRootAdmin
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-[#EF4444] hover:bg-[#FEF2F2] cursor-pointer'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'security_config' &&
          securityConfigView === 'ai_settings' && (
            <AiSettingsTab onShowToast={onShowToast} />
          )}

        {activeTab === 'security_config' &&
          securityConfigView === 'r2_storage' && (
            <R2StorageSettingsTab onShowToast={onShowToast} />
          )}

        {activeTab === 'security_config' &&
          securityConfigView === 'system_logs' && (
            <SystemLogsTab accounts={accounts} onShowToast={onShowToast} />
          )}

        {activeTab === 'security_config' && securityConfigView === 'backup' && (
          <section
            aria-label="Quản trị và Sao lưu dữ liệu"
            className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-5"
          >
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-[#14539E]">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Quản trị Dữ liệu, Sao lưu (Backup) &amp; Khôi phục Hệ thống
                </h3>
                <p className="text-xs text-slate-500">
                  Hiện có{' '}
                  <strong className="font-mono text-slate-800">
                    {allEmployees.length}
                  </strong>{' '}
                  nhân sự và{' '}
                  <strong className="font-mono text-slate-800">
                    {recordCount}
                  </strong>{' '}
                  bản ghi nghỉ phép/đi muộn trên hệ thống.
                </p>
              </div>
            </div>

            {backupErrorMsg && (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-red-200 text-xs font-semibold text-[#EF4444]">
                {backupErrorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* 1. Sao lưu dữ liệu hiện tại (.json) */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-900">
                    <Download className="w-4 h-4 text-[#14539E]" />
                    <span>1. Sao lưu dữ liệu hiện tại</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Xuất toàn bộ dữ liệu hiện có (Đơn vị, Bộ phận &amp; Nhóm, Danh sách nhân sự, Lịch sử nghỉ phép/đi muộn, Tài khoản) thành file{' '}
                    <code className="font-mono text-[11px] bg-white px-1 py-0.5 rounded border border-slate-200">
                      HR_Backup_YYYY-MM-DD.json
                    </code>{' '}
                    lưu về thư mục máy tính/điện thoại.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isProcessingData}
                  data-testid="download-backup-json-btn"
                  onClick={onDownloadBackup}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Tải file Sao lưu (Backup .json)</span>
                </button>
              </div>

              {/* 2. Khôi phục dữ liệu từ File Backup (.json) */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-900">
                    <FileJson className="w-4 h-4 text-sky-600" />
                    <span>2. Khôi phục từ file Backup (.json)</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Chọn file{' '}
                    <code className="font-mono text-[11px] bg-white px-1 py-0.5 rounded border border-slate-200">
                      .json
                    </code>{' '}
                    đã sao lưu trong thư mục máy tính hoặc điện thoại để nạp và đồng bộ toàn bộ dữ liệu trở lại hệ thống và đám mây Supabase.
                  </p>
                </div>
                <div>
                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleBackupFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isProcessingData}
                    data-testid="restore-backup-json-btn"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isProcessingData ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#14539E]" />
                    ) : (
                      <Upload className="w-4 h-4 shrink-0 text-sky-600" />
                    )}
                    <span>
                      {isProcessingData
                        ? 'Đang nạp dữ liệu...'
                        : 'Khôi phục dữ liệu từ file Backup (.json)'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 3. Xóa trắng toàn bộ dữ liệu & Làm mới hệ thống */}
              <div className="p-4 rounded-xl border border-red-200 bg-[#FEF2F2]/60 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-red-900">
                    <Trash2 className="w-4 h-4 text-[#EF4444]" />
                    <span>3. Xóa trắng &amp; Làm mới hệ thống</span>
                  </div>
                  <p className="text-xs text-red-800/90 leading-relaxed">
                    Xóa sạch danh sách nhân sự và lịch sử nghỉ phép trên cả máy và Supabase về 0 bản ghi (có tùy chọn tự động tải file Backup dữ liệu cũ về máy trước khi xóa).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isProcessingData}
                  data-testid="clear-all-data-btn"
                  onClick={() => setConfirmClearOpen(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-300 bg-[#FEF2F2] hover:bg-red-100 text-[#EF4444] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Xóa trắng dữ liệu &amp; Làm mới hệ thống</span>
                </button>
              </div>
            </div>

            {confirmClearOpen && (
              <div className="p-4 rounded-xl bg-[#FEF2F2] border border-red-200 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
                  <div className="text-xs text-red-900 space-y-1">
                    <div className="font-bold text-sm">
                      Xác nhận xóa trắng toàn bộ dữ liệu nhân sự và lịch sử nghỉ phép?
                    </div>
                    <p className="text-red-700">
                      Sau khi xác nhận, toàn bộ danh sách nhân sự và lịch sử nghỉ phép trên cả máy tính và Supabase sẽ về 0 bản ghi.
                    </p>
                  </div>
                </div>

                <div className="pl-7">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoBackupBeforeClear}
                      onChange={(e) => setAutoBackupBeforeClear(e.target.checked)}
                      data-testid="auto-backup-before-clear-checkbox"
                      className="w-4 h-4 accent-[#14539E] rounded cursor-pointer"
                    />
                    <span className="text-xs font-bold text-slate-800">
                      Tự động tải file Backup dữ liệu cũ về máy trước khi xóa trắng
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isProcessingData}
                    onClick={() => setConfirmClearOpen(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    disabled={isProcessingData}
                    data-testid="confirm-clear-all-data-btn"
                    onClick={async () => {
                      await onClearAllData(autoBackupBeforeClear);
                      setConfirmClearOpen(false);
                    }}
                    className="px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {isProcessingData
                      ? 'Đang xử lý...'
                      : 'Xác nhận Xóa trắng & Làm mới'}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ===================================================================
            TAB 3: GIAO DIỆN & HIỂN THỊ
        =================================================================== */}
        {activeTab === 'appearance' && (
          <AppearanceSettingsTab onShowToast={onShowToast} />
        )}
      </div>
    </div>
  );
};
