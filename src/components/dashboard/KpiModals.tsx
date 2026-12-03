import React, { useEffect, useState } from 'react';
import { Plus, SlidersHorizontal, Users, X } from 'lucide-react';
import {
  DepartmentKpiItem,
  formatKpiNumberVN,
  KpiAutoSource,
  KpiCategoryTab,
  KpiOperator,
  WorkHoursBreakdownRow,
  WorkHoursThresholds,
} from '../../utils/departmentKpiLogic';
import { CreateDepartmentKpiItemInput } from '../../utils/departmentKpiSupabase';

interface KpiThresholdSettingsModalProps {
  isOpen: boolean;
  thresholds: WorkHoursThresholds;
  items: DepartmentKpiItem[];
  onClose: () => void;
  onSave: (params: {
    thresholds: WorkHoursThresholds;
    updatedTargets: Record<string, number>;
  }) => Promise<void> | void;
}

export const KpiThresholdSettingsModal: React.FC<KpiThresholdSettingsModalProps> = ({
  isOpen,
  thresholds,
  items,
  onClose,
  onSave,
}) => {
  const [adminMinPct, setAdminMinPct] = useState<string>(String(thresholds.adminMinPct));
  const [ot150MaxPct, setOt150MaxPct] = useState<string>(String(thresholds.ot150MaxPct));
  const [ot200MaxPct, setOt200MaxPct] = useState<string>(String(thresholds.ot200MaxPct));
  const [itemTargets, setItemTargets] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAdminMinPct(String(thresholds.adminMinPct));
    setOt150MaxPct(String(thresholds.ot150MaxPct));
    setOt200MaxPct(String(thresholds.ot200MaxPct));
    const map: Record<string, string> = {};
    for (const item of items) {
      map[item.id] = String(item.target_value);
    }
    setItemTargets(map);
  }, [isOpen, thresholds, items]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const nextThresholds: WorkHoursThresholds = {
        adminMinPct: Math.max(0, Math.min(100, Number(adminMinPct) || 0)),
        ot150MaxPct: Math.max(0, Math.min(100, Number(ot150MaxPct) || 0)),
        ot200MaxPct: Math.max(0, Math.min(100, Number(ot200MaxPct) || 0)),
      };
      const updatedTargets: Record<string, number> = {};
      for (const item of items) {
        if (item.auto_source === 'WORK_HOURS_100_PCT') {
          updatedTargets[item.id] = nextThresholds.adminMinPct;
        } else {
          const parsed = Number(itemTargets[item.id]);
          updatedTargets[item.id] = Number.isFinite(parsed)
            ? parsed
            : item.target_value;
        }
      }
      await onSave({ thresholds: nextThresholds, updatedTargets });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kpi-threshold-modal-title"
      data-testid="kpi-threshold-modal"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-blue-200" />
            <h3 id="kpi-threshold-modal-title" className="text-sm font-bold">
              Cài đặt ngưỡng mục tiêu KPI (Tuần – Tháng – Năm)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt ngưỡng mục tiêu"
            className="p-1 rounded-lg hover:bg-white/15 text-blue-100 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 space-y-3">
            <div className="text-xs font-bold text-[#14539E]">
              Ngưỡng phân bổ giờ làm việc (100% / 150% / 200%)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Hành chính 100% (&gt;= %)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={adminMinPct}
                  onChange={(e) => setAdminMinPct(e.target.value)}
                  data-testid="threshold-input-admin"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tăng ca 150% (&lt;= %)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={ot150MaxPct}
                  onChange={(e) => setOt150MaxPct(e.target.value)}
                  data-testid="threshold-input-150"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tăng ca 200% (&lt;= %)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={ot200MaxPct}
                  onChange={(e) => setOt200MaxPct(e.target.value)}
                  data-testid="threshold-input-200"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:outline-none focus:border-[#14539E]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-800">
              Mục tiêu chung từng hạng mục KPI (dùng chung cho Tuần, Tháng, Năm)
            </div>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {items.map((item) => {
                const isLinked100 = item.auto_source === 'WORK_HOURS_100_PCT';
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-white flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.title_vi}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.category_name} • Trọng số {item.weight}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-mono font-semibold text-slate-500">
                        {item.operator}
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        disabled={isLinked100}
                        value={isLinked100 ? adminMinPct : itemTargets[item.id] ?? ''}
                        onChange={(e) =>
                          setItemTargets((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        title={
                          isLinked100
                            ? 'Đồng bộ tự động theo ngưỡng Hành chính 100% ở trên'
                            : 'Mục tiêu chung'
                        }
                        className="w-20 h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono font-bold text-right text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-[#14539E]"
                      />
                      <span className="text-xs text-slate-500 w-6">{item.unit}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="kpi-threshold-save-btn"
              className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSaving ? 'Đang lưu...' : 'Lưu ngưỡng mục tiêu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AddKpiItemModalProps {
  isOpen: boolean;
  categories: KpiCategoryTab[];
  activeCategoryCode: string;
  existingItemsCount: number;
  onClose: () => void;
  onSubmit: (input: CreateDepartmentKpiItemInput) => Promise<void>;
}

function slugifyCategoryCode(name: string): string {
  return (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase() || 'CUSTOM_KPI';
}

export const AddKpiItemModal: React.FC<AddKpiItemModalProps> = ({
  isOpen,
  categories,
  activeCategoryCode,
  existingItemsCount,
  onClose,
  onSubmit,
}) => {
  const [groupMode, setGroupMode] = useState<'existing' | 'new'>('existing');
  const [selectedCatCode, setSelectedCatCode] = useState<string>(activeCategoryCode);
  const [newCatName, setNewCatName] = useState<string>('');
  const [titleVi, setTitleVi] = useState<string>('');
  const [titleKr, setTitleKr] = useState<string>('');
  const [planVi, setPlanVi] = useState<string>('');
  const [planKr, setPlanKr] = useState<string>('');
  const [unit, setUnit] = useState<string>('%');
  const [weight, setWeight] = useState<string>('10');
  const [operator, setOperator] = useState<KpiOperator>('>=');
  const [targetValue, setTargetValue] = useState<string>('90');
  const [autoSource, setAutoSource] = useState<KpiAutoSource>('MANUAL');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setGroupMode('existing');
    setSelectedCatCode(activeCategoryCode || categories[0]?.code || 'DEPT_COST');
    setNewCatName('');
    setTitleVi('');
    setTitleKr('');
    setPlanVi('');
    setPlanKr('');
    setUnit('%');
    setWeight('10');
    setOperator('>=');
    setTargetValue('90');
    setAutoSource('MANUAL');
    setErrorMsg('');
  }, [isOpen, activeCategoryCode, categories]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = titleVi.trim();
    if (!cleanTitle) {
      setErrorMsg('Vui lòng nhập Tên chỉ tiêu (Tiếng Việt).');
      return;
    }

    let categoryCode = selectedCatCode;
    let categoryName =
      categories.find((c) => c.code === selectedCatCode)?.name || 'Chi phí bộ phận';

    if (groupMode === 'new') {
      const cleanNewName = newCatName.trim();
      if (!cleanNewName) {
        setErrorMsg('Vui lòng nhập Tên nhóm KPI mới.');
        return;
      }
      categoryName = cleanNewName;
      categoryCode = slugifyCategoryCode(cleanNewName);
    }

    setErrorMsg('');
    setIsSaving(true);
    try {
      await onSubmit({
        category_code: categoryCode,
        category_name: categoryName,
        item_order: existingItemsCount + 1,
        title_vi: cleanTitle,
        title_kr: titleKr.trim(),
        plan_vi: planVi.trim() || 'Theo dõi và đánh giá định kỳ theo mục tiêu đề ra',
        plan_kr: planKr.trim(),
        unit: unit.trim() || '%',
        weight: Math.max(0, Number(weight) || 0),
        operator,
        auto_source: autoSource,
        target_value: Number(targetValue) || 0,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-kpi-modal-title"
      data-testid="add-kpi-item-modal"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-blue-200" />
            <h3 id="add-kpi-modal-title" className="text-sm font-bold">
              Thêm hạng mục KPI mới
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại thêm hạng mục KPI"
            className="p-1 rounded-lg hover:bg-white/15 text-blue-100 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Group Selection */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="kpiGroupMode"
                  checked={groupMode === 'existing'}
                  onChange={() => setGroupMode('existing')}
                />
                <span>Chọn nhóm KPI hiện có</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="kpiGroupMode"
                  checked={groupMode === 'new'}
                  onChange={() => setGroupMode('new')}
                  data-testid="kpi-group-mode-new"
                />
                <span>Tạo nhóm KPI mới</span>
              </label>
            </div>

            {groupMode === 'existing' ? (
              <select
                value={selectedCatCode}
                onChange={(e) => setSelectedCatCode(e.target.value)}
                aria-label="Chọn nhóm KPI"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#14539E]"
              >
                {categories.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="VD: Tiến độ ST, Phiếu yêu cầu, Chuyên cần..."
                data-testid="new-kpi-category-name"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Hạng mục chỉ tiêu (Tiếng Việt) *
              </label>
              <input
                type="text"
                value={titleVi}
                onChange={(e) => setTitleVi(e.target.value)}
                placeholder="VD: 1) Tỷ lệ hoàn thành mẫu đúng hạn"
                data-testid="add-kpi-title-vi"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tên tiếng Hàn (tùy chọn)
              </label>
              <input
                type="text"
                value={titleKr}
                onChange={(e) => setTitleKr(e.target.value)}
                placeholder="VD: 샘플 납기 준수율"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Kế hoạch thực hiện (Tiếng Việt)
              </label>
              <input
                type="text"
                value={planVi}
                onChange={(e) => setPlanVi(e.target.value)}
                placeholder="VD: Kiểm soát tiến độ xử lý theo tuần/tháng"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Kế hoạch tiếng Hàn (tùy chọn)
              </label>
              <input
                type="text"
                value={planKr}
                onChange={(e) => setPlanKr(e.target.value)}
                placeholder="VD: 주간/월간 일정 관리"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-1">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Đơn vị
              </label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-slate-300 text-xs text-center font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Trọng số
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                data-testid="add-kpi-weight"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs text-center font-semibold text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Điều kiện
              </label>
              <select
                value={operator}
                onChange={(e) => setOperator(e.target.value as KpiOperator)}
                aria-label="Điều kiện đánh giá"
                className="w-full h-9 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#14539E]"
              >
                <option value=">=">&gt;= (Tối thiểu)</option>
                <option value="<=">&lt;= (Tối đa)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Mục tiêu chung
              </label>
              <input
                type="number"
                step="0.5"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
                data-testid="add-kpi-target"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs text-right font-mono font-bold text-slate-900 focus:outline-none focus:border-[#14539E]"
              />
            </div>
            <div className="col-span-2 sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Nguồn dữ liệu
              </label>
              <select
                value={autoSource}
                onChange={(e) => setAutoSource(e.target.value as KpiAutoSource)}
                aria-label="Nguồn dữ liệu KPI"
                className="w-full h-9 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#14539E]"
              >
                <option value="MANUAL">Nhập tay định kỳ</option>
                <option value="WORK_HOURS_100_PCT">Tự động: Hành chính 100%</option>
                <option value="WORK_HOURS_150_PCT">Tự động: Tăng ca 150%</option>
                <option value="WORK_HOURS_200_PCT">Tự động: Tăng ca 200%</option>
                <option value="WORK_HOURS_COMPLIANCE">Tự động: Tuân thủ 65/30/5</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              data-testid="add-kpi-submit-btn"
              className="h-9 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSaving ? 'Đang lưu...' : 'Thêm hạng mục KPI'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface WorkHoursBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  periodLabel: string;
  startDate: string;
  endDate: string;
  thresholds: WorkHoursThresholds;
  bySubject: WorkHoursBreakdownRow[];
  byDepartment: WorkHoursBreakdownRow[];
}

export const WorkHoursBreakdownModal: React.FC<WorkHoursBreakdownModalProps> = ({
  isOpen,
  onClose,
  periodLabel,
  startDate,
  endDate,
  thresholds,
  bySubject,
  byDepartment,
}) => {
  const [activeTab, setActiveTab] = useState<'subject' | 'department'>('subject');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const rows = activeTab === 'subject' ? bySubject : byDepartment;
  const formattedRange = `${startDate.split('-').reverse().join('/')} – ${endDate
    .split('-')
    .reverse()
    .join('/')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="work-hours-breakdown-modal-title"
      data-testid="work-hours-breakdown-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 bg-[#14539E] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-4 h-4 text-blue-200 shrink-0" />
            <div className="min-w-0">
              <h3
                id="work-hours-breakdown-modal-title"
                className="text-sm font-bold truncate"
              >
                Chi tiết quỹ giờ quy đổi (Hệ số 1.0 / 1.5 / 2.0)
              </h3>
              <p className="text-[11px] text-blue-100/90 truncate">
                {periodLabel} ({formattedRange})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết giờ làm việc"
            data-testid="work-hours-breakdown-close"
            className="p-1 rounded-lg hover:bg-white/15 text-blue-100 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                data-testid="breakdown-tab-subject"
                onClick={() => setActiveTab('subject')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'subject'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Quản lý vs Công nhân
              </button>
              <button
                type="button"
                data-testid="breakdown-tab-department"
                onClick={() => setActiveTab('department')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'department'
                    ? 'bg-[#14539E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Theo từng Nhóm ({byDepartment.length})
              </button>
            </div>

            <div className="text-[11px] text-slate-500">
              Ngưỡng: <span className="font-semibold text-slate-700">100% ≥ {formatKpiNumberVN(thresholds.adminMinPct, 1)}%</span>
              {' • '}
              <span className="font-semibold text-slate-700">150% ≤ {formatKpiNumberVN(thresholds.ot150MaxPct, 1)}%</span>
              {' • '}
              <span className="font-semibold text-slate-700">200% ≤ {formatKpiNumberVN(thresholds.ot200MaxPct, 1)}%</span>
            </div>
          </div>

          <div
            data-testid="kpi-breakdown-subtable"
            className="overflow-x-auto rounded-xl border border-slate-200 bg-white"
          >
            <table className="w-full min-w-[580px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/90 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="py-2.5 px-3.5">
                    {activeTab === 'subject' ? 'Đối tượng' : 'Nhóm'}
                  </th>
                  <th className="py-2.5 px-3 text-center">Nhân sự</th>
                  <th className="py-2.5 px-3 text-right">Hành chính (×1.0)</th>
                  <th className="py-2.5 px-3 text-right">Tăng ca 150% (×1.5)</th>
                  <th className="py-2.5 px-3 text-right">Tăng ca 200% (×2.0)</th>
                  <th className="py-2.5 px-3.5 text-right">Tổng quy đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center font-sans text-xs text-slate-400"
                    >
                      Chưa có dữ liệu phân bổ giờ làm việc trong kỳ đã chọn.
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3.5 font-sans font-semibold text-slate-800">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-600">
                        {row.employeeCount}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right ${
                          row.adminAlert
                            ? 'text-rose-600 font-bold'
                            : 'text-slate-700'
                        }`}
                      >
                        <div>
                          {formatKpiNumberVN(row.adminHours, 1)}h (
                          {formatKpiNumberVN(row.adminPct, 1)}%)
                        </div>
                        {row.lateOtOffsetHours > 0 && (
                          <div className="text-[10px] font-sans text-slate-400">
                            Bù muộn–OT: {formatKpiNumberVN(row.lateOtOffsetHours, 1)}h
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right ${
                          row.ot150Alert
                            ? 'text-rose-600 font-bold'
                            : 'text-slate-700'
                        }`}
                      >
                        <div>
                          {formatKpiNumberVN(row.ot150Hours, 1)}h (
                          {formatKpiNumberVN(row.ot150Pct, 1)}%)
                        </div>
                        {row.ot150RawHours > 0 && (
                          <div className="text-[10px] text-slate-400">
                            {formatKpiNumberVN(row.ot150RawHours, 1)}h × 1.5
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right ${
                          row.ot200Alert
                            ? 'text-rose-600 font-bold'
                            : 'text-slate-700'
                        }`}
                      >
                        <div>
                          {formatKpiNumberVN(row.ot200Hours, 1)}h (
                          {formatKpiNumberVN(row.ot200Pct, 1)}%)
                        </div>
                        {row.ot200RawHours > 0 && (
                          <div className="text-[10px] text-slate-400">
                            {formatKpiNumberVN(row.ot200RawHours, 1)}h × 2.0
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-bold text-[#14539E]">
                        {formatKpiNumberVN(row.totalHours, 1)}h
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
