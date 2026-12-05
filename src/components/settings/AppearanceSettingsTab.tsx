import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarClock,
  Check,
  DollarSign,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Table2,
  Type,
} from 'lucide-react';
import {
  applyThemeToDocument,
  CurrencyUnitMode,
  DateFormatMode,
  DecimalPlacesMode,
  DEFAULT_THEME_CONFIG,
  DisplayDensityMode,
  FontFamilyMode,
  HeadingWeightMode,
  loadSavedThemeConfig,
  NumberLocaleMode,
  saveThemeConfig,
  TableBorderStyleMode,
  TablePageSizeMode,
  THEME_PRESETS,
  ThemeAppearanceMode,
  ThemeConfig,
  ThemePresetId,
  TimeFormatMode,
} from '../../utils/themeManager';

export interface AppearanceSettingsTabProps {
  onShowToast?: (message: string) => void;
}

type AppearanceSectionId =
  | 'theme_density'
  | 'typography'
  | 'datetime'
  | 'numbers'
  | 'tables';

const NAV_SECTIONS: ReadonlyArray<{
  id: AppearanceSectionId;
  label: string;
}> = [
  { id: 'theme_density', label: 'Giao diện & Mật độ' },
  { id: 'typography', label: 'Chữ' },
  { id: 'datetime', label: 'Ngày giờ' },
  { id: 'numbers', label: 'Số & tiền tệ' },
  { id: 'tables', label: 'Danh sách & bảng' },
];

const THEME_MODE_OPTIONS: ReadonlyArray<{
  id: ThemeAppearanceMode;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'system', label: 'Hệ thống', icon: Monitor },
  { id: 'light', label: 'Sáng', icon: Sun },
  { id: 'dark', label: 'Tối', icon: Moon },
];

const DENSITY_OPTIONS: ReadonlyArray<{
  id: DisplayDensityMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'large', label: 'Rộng rãi (14px)', subtitle: 'Thoáng mắt, dễ đọc' },
  {
    id: 'standard',
    label: 'Tiêu chuẩn (12px)',
    subtitle: 'Cân đối mặc định',
  },
  {
    id: 'small',
    label: 'Thu gọn (10px)',
    subtitle: 'Hiển thị tối đa dữ liệu',
  },
];

const FONT_FAMILY_OPTIONS: ReadonlyArray<{
  id: FontFamilyMode;
  label: string;
  subtitle: string;
}> = [
  { id: 'inter', label: 'Inter', subtitle: 'Mặc định, sắc nét' },
  {
    id: 'be_vietnam_pro',
    label: 'Be Vietnam Pro',
    subtitle: 'Tối ưu dấu tiếng Việt',
  },
  { id: 'roboto', label: 'Roboto', subtitle: 'Trung tính, quen thuộc' },
  {
    id: 'system',
    label: 'Hệ thống mặc định',
    subtitle: 'Theo trình duyệt & máy',
  },
];

const HEADING_WEIGHT_OPTIONS: ReadonlyArray<{
  id: HeadingWeightMode;
  label: string;
}> = [
  { id: 'medium', label: 'Trung bình' },
  { id: 'semibold', label: 'Đậm vừa' },
  { id: 'bold', label: 'Đậm' },
];

const DATE_FORMAT_OPTIONS: ReadonlyArray<{
  id: DateFormatMode;
  label: string;
  subtitle: string;
}> = [
  {
    id: 'DD/MM/YYYY',
    label: 'DD/MM/YYYY',
    subtitle: 'Kiểu Việt Nam — VD: 05/12/2026',
  },
  {
    id: 'YYYY-MM-DD',
    label: 'YYYY-MM-DD',
    subtitle: 'Chuẩn quốc tế — VD: 2026-12-05',
  },
];

const TIME_FORMAT_OPTIONS: ReadonlyArray<{
  id: TimeFormatMode;
  label: string;
  example: string;
}> = [
  { id: '24h', label: '24 giờ', example: '15:58' },
  { id: '12h', label: '12 giờ', example: '03:58 CH' },
];

const NUMBER_LOCALE_OPTIONS: ReadonlyArray<{
  id: NumberLocaleMode;
  label: string;
  subtitle: string;
}> = [
  {
    id: 'vi-VN',
    label: '1.000,00',
    subtitle: 'Kiểu Việt Nam — dấu chấm nghìn, phẩy thập phân',
  },
  {
    id: 'en-US',
    label: '1,000.00',
    subtitle: 'Kiểu Quốc tế',
  },
];

const DECIMAL_OPTIONS: ReadonlyArray<DecimalPlacesMode> = [0, 1, 2];

const CURRENCY_OPTIONS: ReadonlyArray<{
  id: CurrencyUnitMode;
  label: string;
}> = [
  { id: 'VND', label: 'VND (₫)' },
  { id: 'USD', label: 'USD ($)' },
];

const PAGE_SIZE_OPTIONS: ReadonlyArray<TablePageSizeMode> = [20, 50, 100];

const TABLE_BORDER_OPTIONS: ReadonlyArray<{
  id: TableBorderStyleMode;
  label: string;
}> = [
  { id: 'horizontal', label: 'Kẻ ngang mảnh' },
  { id: 'full', label: 'Kẻ ô đầy đủ' },
];

export const AppearanceSettingsTab: React.FC<AppearanceSettingsTabProps> = ({
  onShowToast,
}) => {
  const [config, setConfig] = useState<ThemeConfig>(() => loadSavedThemeConfig());
  const [activeSection, setActiveSection] =
    useState<AppearanceSectionId>('theme_density');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<
    Record<AppearanceSectionId, HTMLElement | null>
  >({
    theme_density: null,
    typography: null,
    datetime: null,
    numbers: null,
    tables: null,
  });
  const isProgrammaticScrollRef = useRef(false);
  const scrollResetTimerRef = useRef<number | null>(null);

  const updateConfig = (patch: Partial<ThemeConfig>, toastMsg?: string) => {
    const next: ThemeConfig = {
      ...config,
      ...patch,
    };
    setConfig(next);
    saveThemeConfig(next);
    applyThemeToDocument(next);
    if (toastMsg) {
      onShowToast?.(toastMsg);
    }
  };

  const handleSelectPreset = (presetId: ThemePresetId) => {
    if (presetId === 'dark') {
      updateConfig({ preset: 'dark', themeMode: 'dark', autoDark: false });
      return;
    }
    updateConfig({
      preset: presetId,
      ...(config.preset === 'dark' ? { themeMode: 'light', autoDark: false } : {}),
    });
  };

  const handleSelectThemeMode = (mode: ThemeAppearanceMode) => {
    if (mode === 'system') {
      updateConfig({
        themeMode: 'system',
        autoDark: true,
        ...(config.preset === 'dark' ? { preset: 'blue' } : {}),
      });
      return;
    }
    if (mode === 'light') {
      updateConfig({
        themeMode: 'light',
        autoDark: false,
        ...(config.preset === 'dark' ? { preset: 'blue' } : {}),
      });
      return;
    }
    updateConfig({
      themeMode: 'dark',
      autoDark: false,
    });
  };

  const handleResetDefaults = () => {
    setConfig(DEFAULT_THEME_CONFIG);
    saveThemeConfig(DEFAULT_THEME_CONFIG);
    applyThemeToDocument(DEFAULT_THEME_CONFIG);
    onShowToast?.('Đã khôi phục cấu hình Giao diện & Hiển thị mặc định.');
  };

  const handleScrollToSection = (sectionId: AppearanceSectionId) => {
    setActiveSection(sectionId);
    const target = sectionRefs.current[sectionId];
    if (!target) return;

    isProgrammaticScrollRef.current = true;
    if (scrollResetTimerRef.current !== null) {
      window.clearTimeout(scrollResetTimerRef.current);
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    scrollResetTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
    }, 450);
  };

  useEffect(() => {
    const rootEl = containerRef.current;
    if (!rootEl) return;

    const scrollParent =
      (rootEl.closest('.overflow-y-auto') as HTMLElement | null) || null;

    const handleScroll = () => {
      if (isProgrammaticScrollRef.current) return;
      const anchorTop = scrollParent
        ? scrollParent.getBoundingClientRect().top + 36
        : 120;

      let current: AppearanceSectionId = 'theme_density';
      for (const item of NAV_SECTIONS) {
        const el = sectionRefs.current[item.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorTop) {
          current = item.id;
        }
      }
      setActiveSection(current);
    };

    const scrollTarget: HTMLElement | Window = scrollParent || window;
    scrollTarget.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollTarget.removeEventListener('scroll', handleScroll);
      if (scrollResetTimerRef.current !== null) {
        window.clearTimeout(scrollResetTimerRef.current);
      }
    };
  }, []);

  const selectedPresetMeta =
    THEME_PRESETS.find((p) => p.id === config.preset) || THEME_PRESETS[0];

  const choiceCardClass = (active: boolean) =>
    `rounded-xl border p-3 text-left transition-all cursor-pointer flex items-start justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14539E]/40 ${
      active
        ? 'border-[#14539E] bg-blue-50/30'
        : 'border-slate-200 bg-white hover:border-slate-300'
    }`;

  return (
    <div
      ref={containerRef}
      data-testid="appearance-settings-tab"
      className="flex flex-col lg:flex-row gap-5 items-start pb-4"
    >
      {/* Cột trái: Menu điều hướng phụ + nút Khôi phục mặc định */}
      <aside
        aria-label="Điều hướng mục Giao diện và Hiển thị"
        className="w-full lg:w-64 shrink-0 bg-white rounded-2xl border border-slate-200 p-3 shadow-2xs lg:sticky lg:top-3"
      >
        <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-2.5">
          <div className="text-xs font-bold text-[#14539E]">
            Giao diện &amp; Hiển thị
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Màu sắc, chữ, ngày giờ, số, bảng
          </div>
        </div>

        <nav
          aria-label="Mục cấu hình giao diện"
          className="border-l-2 border-slate-200 ml-4 pl-2 space-y-1 mt-2"
        >
          {NAV_SECTIONS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`appearance-nav-${item.id}`}
                onClick={() => handleScrollToSection(item.id)}
                className={`w-full text-left px-2.5 py-2 text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50/80 text-[#14539E] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="w-full mt-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={handleResetDefaults}
            data-testid="appearance-reset-btn"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Khôi phục mặc định</span>
          </button>
        </div>
      </aside>

      {/* Cột phải: 5 thẻ cấu hình xếp dọc */}
      <div className="flex-1 min-w-0 w-full space-y-5">
        {/* Thẻ 1: GIAO DIỆN & MẬT ĐỘ */}
        <section
          ref={(el) => {
            sectionRefs.current.theme_density = el;
          }}
          id="appearance-section-theme-density"
          aria-label="Giao diện và Mật độ"
          data-testid="appearance-card-density-color"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs scroll-mt-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#14539E] pb-3 border-b border-slate-100">
            <Palette className="w-4 h-4 shrink-0" />
            <span>GIAO DIỆN &amp; MẬT ĐỘ</span>
          </div>

          {/* Hàng 1: Màu */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-4 border-b border-slate-100">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">Màu</div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Màu nhấn cho nút, liên kết, biểu đồ và tiêu đề mục.
              </p>
            </div>
            <div className="md:col-span-8 space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {THEME_PRESETS.map((preset) => {
                  const isSelected = config.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.label}
                      aria-label={preset.label}
                      aria-pressed={isSelected}
                      data-testid={`theme-preset-${preset.id}`}
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14539E]/40 ${
                        isSelected
                          ? 'border-2 border-[#14539E] bg-blue-50/40 shadow-2xs'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center border border-black/10"
                        style={{ backgroundColor: preset.swatchColor }}
                      >
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-slate-500">
                Đang chọn:{' '}
                <span className="font-semibold text-slate-700">
                  {selectedPresetMeta.label}
                </span>
              </div>
            </div>
          </div>

          {/* Hàng 2: Chế độ nền */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-4 border-b border-slate-100">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">Chế độ nền</div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Chọn &apos;Hệ thống&apos; để tự đổi sáng/tối theo cài đặt của máy.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Chế độ nền"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {THEME_MODE_OPTIONS.map((mode) => {
                  const Icon = mode.icon;
                  const isActive = config.themeMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`theme-mode-${mode.id}`}
                      onClick={() => handleSelectThemeMode(mode.id)}
                      className={choiceCardClass(isActive)}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#14539E]' : 'text-slate-500'
                          }`}
                        />
                        <span
                          className={`text-xs font-bold truncate ${
                            isActive ? 'text-[#14539E]' : 'text-slate-800'
                          }`}
                        >
                          {mode.label}
                        </span>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hàng 3: Mật độ dữ liệu */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Mật độ dữ liệu
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Điều chỉnh độ thoáng của bảng biểu và khoảng cách dòng.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Mật độ dữ liệu"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {DENSITY_OPTIONS.map((opt) => {
                  const isActive = config.density === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`density-option-${opt.id}`}
                      onClick={() => updateConfig({ density: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-bold ${
                            isActive ? 'text-[#14539E]' : 'text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {opt.subtitle}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Thẻ 2: CHỮ */}
        <section
          ref={(el) => {
            sectionRefs.current.typography = el;
          }}
          id="appearance-section-typography"
          aria-label="Chữ"
          data-testid="appearance-card-typography"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs scroll-mt-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#14539E] pb-3 border-b border-slate-100">
            <Type className="w-4 h-4 shrink-0" />
            <span>CHỮ</span>
          </div>

          {/* Hàng 1: Phông chữ */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-4 border-b border-slate-100">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">Phông chữ</div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Áp dụng cho toàn bộ giao diện ứng dụng.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Phông chữ"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {FONT_FAMILY_OPTIONS.map((opt) => {
                  const isActive = config.fontFamily === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`font-family-${opt.id}`}
                      onClick={() => updateConfig({ fontFamily: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-bold ${
                            isActive ? 'text-[#14539E]' : 'text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {opt.subtitle}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hàng 2: Độ đậm tiêu đề */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Độ đậm tiêu đề
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Độ nổi bật của tiêu đề cột và tên mục.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Độ đậm tiêu đề"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {HEADING_WEIGHT_OPTIONS.map((opt) => {
                  const isActive = config.headingWeight === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`heading-weight-${opt.id}`}
                      onClick={() => updateConfig({ headingWeight: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <span
                        className={`text-xs font-bold ${
                          isActive ? 'text-[#14539E]' : 'text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </span>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Thẻ 3: NGÀY GIỜ */}
        <section
          ref={(el) => {
            sectionRefs.current.datetime = el;
          }}
          id="appearance-section-datetime"
          aria-label="Ngày giờ"
          data-testid="appearance-card-datetime"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs scroll-mt-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#14539E] pb-3 border-b border-slate-100">
            <CalendarClock className="w-4 h-4 shrink-0" />
            <span>NGÀY GIỜ</span>
          </div>

          {/* Hàng 1: Định dạng ngày */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-4 border-b border-slate-100">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Định dạng ngày
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Cách hiển thị ngày tháng trên bảng và phiếu in.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Định dạng ngày"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {DATE_FORMAT_OPTIONS.map((opt) => {
                  const isActive = config.dateFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`date-format-${opt.id}`}
                      onClick={() => updateConfig({ dateFormat: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-bold tabular-nums ${
                            isActive ? 'text-[#14539E]' : 'text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {opt.subtitle}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hàng 2: Định dạng giờ & Top Bar */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Định dạng giờ &amp; Top Bar
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Kiểu đồng hồ và hiển thị thứ trong tuần trên thanh tiêu đề.
              </p>
            </div>
            <div className="md:col-span-8 space-y-3">
              <div
                role="radiogroup"
                aria-label="Định dạng giờ"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {TIME_FORMAT_OPTIONS.map((opt) => {
                  const isActive = config.timeFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`time-format-${opt.id}`}
                      onClick={() => updateConfig({ timeFormat: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-bold ${
                            isActive ? 'text-[#14539E]' : 'text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {opt.example}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-slate-800">
                  Hiển thị thứ trong tuần trên thanh tiêu đề
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.showWeekdayOnTopBar}
                  aria-label="Hiển thị thứ trong tuần trên thanh tiêu đề"
                  data-testid="show-weekday-toggle"
                  onClick={() =>
                    updateConfig({
                      showWeekdayOnTopBar: !config.showWeekdayOnTopBar,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14539E]/40 ${
                    config.showWeekdayOnTopBar ? 'bg-[#14539E]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      config.showWeekdayOnTopBar
                        ? 'translate-x-4.5'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Thẻ 4: SỐ & TIỀN TỆ */}
        <section
          ref={(el) => {
            sectionRefs.current.numbers = el;
          }}
          id="appearance-section-numbers"
          aria-label="Số và Tiền tệ"
          data-testid="appearance-card-numbers"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs scroll-mt-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#14539E] pb-3 border-b border-slate-100">
            <DollarSign className="w-4 h-4 shrink-0" />
            <span>SỐ &amp; TIỀN TỆ</span>
          </div>

          {/* Hàng 1: Dấu ngăn cách hàng nghìn */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-4 border-b border-slate-100">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Dấu ngăn cách hàng nghìn
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Định dạng hiển thị số lượng và giá trị trên bảng dữ liệu.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Dấu ngăn cách hàng nghìn"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {NUMBER_LOCALE_OPTIONS.map((opt) => {
                  const isActive = config.numberLocale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`number-locale-${opt.id}`}
                      onClick={() => updateConfig({ numberLocale: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-bold tabular-nums ${
                            isActive ? 'text-[#14539E]' : 'text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {opt.subtitle}
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hàng 2: Số chữ số thập phân & Đơn vị tiền tệ */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Số chữ số thập phân &amp; Tiền tệ
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Độ chính xác làm tròn số lẻ và đơn vị tiền tệ mặc định.
              </p>
            </div>
            <div className="md:col-span-8 space-y-2.5">
              <div
                role="radiogroup"
                aria-label="Số chữ số thập phân"
                className="grid grid-cols-3 gap-2.5"
              >
                {DECIMAL_OPTIONS.map((dec) => {
                  const isActive = config.decimalPlaces === dec;
                  return (
                    <button
                      key={dec}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`decimal-places-${dec}`}
                      onClick={() => updateConfig({ decimalPlaces: dec })}
                      className={choiceCardClass(isActive)}
                    >
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          isActive ? 'text-[#14539E]' : 'text-slate-900'
                        }`}
                      >
                        {dec} số
                      </span>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div
                role="radiogroup"
                aria-label="Đơn vị tiền tệ"
                className="grid grid-cols-2 gap-2.5"
              >
                {CURRENCY_OPTIONS.map((cur) => {
                  const isActive = config.currency === cur.id;
                  return (
                    <button
                      key={cur.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`currency-unit-${cur.id}`}
                      onClick={() => updateConfig({ currency: cur.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <span
                        className={`text-xs font-bold ${
                          isActive ? 'text-[#14539E]' : 'text-slate-900'
                        }`}
                      >
                        {cur.label}
                      </span>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Thẻ 5: DANH SÁCH & BẢNG */}
        <section
          ref={(el) => {
            sectionRefs.current.tables = el;
          }}
          id="appearance-section-tables"
          aria-label="Danh sách và Bảng"
          data-testid="appearance-card-tables"
          className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs scroll-mt-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#14539E] pb-3 border-b border-slate-100">
            <Table2 className="w-4 h-4 shrink-0" />
            <span>DANH SÁCH &amp; BẢNG</span>
          </div>

          {/* Hàng 1: Số dòng mặc định mỗi trang */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 py-4 border-b border-slate-100">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Số dòng mặc định mỗi trang
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Áp dụng cho phân trang mặc định tại các bảng danh sách.
              </p>
            </div>
            <div className="md:col-span-8">
              <div
                role="radiogroup"
                aria-label="Số dòng mặc định mỗi trang"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
              >
                {PAGE_SIZE_OPTIONS.map((size) => {
                  const isActive = config.defaultPageSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`table-page-size-${size}`}
                      onClick={() => updateConfig({ defaultPageSize: size })}
                      className={choiceCardClass(isActive)}
                    >
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          isActive ? 'text-[#14539E]' : 'text-slate-900'
                        }`}
                      >
                        {size} dòng
                      </span>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hàng 2: Kiểu đường kẻ & Cuộn bảng */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-4">
            <div className="md:col-span-4">
              <div className="text-xs font-bold text-slate-900">
                Kiểu đường kẻ &amp; Cuộn bảng
              </div>
              <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                Tùy chỉnh đường viền ô và ghim tiêu đề cột khi cuộn dọc.
              </p>
            </div>
            <div className="md:col-span-8 space-y-3">
              <div
                role="radiogroup"
                aria-label="Kiểu đường kẻ bảng"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                {TABLE_BORDER_OPTIONS.map((opt) => {
                  const isActive = config.tableBorderStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isActive}
                      data-testid={`table-border-${opt.id}`}
                      onClick={() => updateConfig({ tableBorderStyle: opt.id })}
                      className={choiceCardClass(isActive)}
                    >
                      <span
                        className={`text-xs font-bold ${
                          isActive ? 'text-[#14539E]' : 'text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </span>
                      {isActive && (
                        <Check className="w-4 h-4 text-[#14539E] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-slate-800">
                  Ghim cố định tiêu đề cột khi cuộn
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.stickyTableHeader}
                  aria-label="Ghim cố định tiêu đề cột khi cuộn"
                  data-testid="sticky-table-header-toggle"
                  onClick={() =>
                    updateConfig({
                      stickyTableHeader: !config.stickyTableHeader,
                    })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#14539E]/40 ${
                    config.stickyTableHeader ? 'bg-[#14539E]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      config.stickyTableHeader
                        ? 'translate-x-4.5'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
