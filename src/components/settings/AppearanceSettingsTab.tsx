import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  DollarSign,
  Palette,
  RotateCcw,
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
  ThemeConfig,
  ThemePresetId,
  TimeFormatMode,
} from '../../utils/themeManager';

export interface AppearanceSettingsTabProps {
  onShowToast?: (message: string) => void;
}

const DENSITY_OPTIONS: ReadonlyArray<{ id: DisplayDensityMode; label: string }> = [
  { id: 'large', label: 'Rộng rãi 14px' },
  { id: 'standard', label: 'Tiêu chuẩn 12px' },
  { id: 'small', label: 'Thu gọn 10px' },
];

const DATE_FORMAT_OPTIONS: ReadonlyArray<{ id: DateFormatMode; label: string }> = [
  { id: 'DD/MM/YYYY', label: 'DD/MM/YYYY' },
  { id: 'YYYY-MM-DD', label: 'YYYY-MM-DD' },
];

const TIME_FORMAT_OPTIONS: ReadonlyArray<{ id: TimeFormatMode; label: string }> = [
  { id: '24h', label: '24 giờ' },
  { id: '12h', label: '12 giờ' },
];

const FONT_FAMILY_OPTIONS: ReadonlyArray<{ id: FontFamilyMode; label: string }> = [
  { id: 'inter', label: 'Inter / Sans-serif' },
  { id: 'roboto', label: 'Roboto' },
  { id: 'system', label: 'Hệ thống mặc định' },
];

const HEADING_WEIGHT_OPTIONS: ReadonlyArray<{ id: HeadingWeightMode; label: string }> = [
  { id: 'medium', label: 'Trung bình' },
  { id: 'semibold', label: 'Đậm vừa' },
  { id: 'bold', label: 'Đậm' },
];

const NUMBER_LOCALE_OPTIONS: ReadonlyArray<{ id: NumberLocaleMode; label: string }> = [
  { id: 'vi-VN', label: '1.000,00 (Kiểu Việt Nam)' },
  { id: 'en-US', label: '1,000.00 (Quốc tế)' },
];

const DECIMAL_OPTIONS: ReadonlyArray<DecimalPlacesMode> = [0, 1, 2];
const CURRENCY_OPTIONS: ReadonlyArray<CurrencyUnitMode> = ['VND', 'USD'];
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

  const handleResetDefaults = () => {
    setConfig(DEFAULT_THEME_CONFIG);
    saveThemeConfig(DEFAULT_THEME_CONFIG);
    applyThemeToDocument(DEFAULT_THEME_CONFIG);
    onShowToast?.('Đã khôi phục cấu hình Giao diện & Hiển thị mặc định.');
  };

  const segmentedBtnClass = (active: boolean) =>
    `px-3.5 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
      active
        ? 'bg-[#14539E] text-white border-[#14539E] shadow-xs'
        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
    }`;

  return (
    <div
      data-testid="appearance-settings-tab"
      className="space-y-4 pb-4"
    >
      {/* Header action bar */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#14539E] flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Giao diện &amp; Hiển thị toàn hệ thống
            </h2>
            <p className="text-xs text-slate-500">
              Mọi thay đổi được lưu tự động và áp dụng ngay cho toàn bộ ứng dụng
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetDefaults}
          data-testid="appearance-reset-btn"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Khôi phục mặc định</span>
        </button>
      </div>

      {/* 1. Mật độ dữ liệu & Màu sắc */}
      <section
        aria-label="Mật độ dữ liệu và Màu sắc"
        data-testid="appearance-card-density-color"
        className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Palette className="w-4 h-4 text-[#14539E]" />
            <h3 className="text-sm font-bold text-slate-900">
              Mật độ dữ liệu &amp; Màu sắc
            </h3>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="appearance-auto-dark-toggle"
              checked={config.autoDark}
              onChange={(e) =>
                updateConfig({ autoDark: e.target.checked })
              }
              className="w-4 h-4 rounded accent-[#14539E] cursor-pointer"
            />
            <span>Tự động chuyển nền tối theo máy</span>
          </label>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Mật độ hiển thị
            </span>
            <div
              role="radiogroup"
              aria-label="Mật độ hiển thị"
              className="flex flex-wrap items-center gap-2"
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
                    className={segmentedBtnClass(isActive)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700">
              Màu giao diện chủ đạo
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {THEME_PRESETS.map((preset) => {
                const isSelected = config.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`theme-preset-${preset.id}`}
                    onClick={() =>
                      updateConfig({ preset: preset.id as ThemePresetId })
                    }
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 border-2 border-[#14539E] text-[#14539E] shadow-xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: preset.swatchColor }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{preset.label}</span>
                    </div>
                    {isSelected && (
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: preset.primary }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Grid for the remaining 4 clean cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 2. Ngày giờ */}
        <section
          aria-label="Ngày giờ"
          data-testid="appearance-card-datetime"
          className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <CalendarClock className="w-4 h-4 text-[#14539E]" />
            <h3 className="text-sm font-bold text-slate-900">Ngày giờ</h3>
          </div>

          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Định dạng ngày
              </span>
              <div className="flex items-center gap-2">
                {DATE_FORMAT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`date-format-${opt.id}`}
                    onClick={() => updateConfig({ dateFormat: opt.id })}
                    className={segmentedBtnClass(config.dateFormat === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Định dạng giờ
              </span>
              <div className="flex items-center gap-2">
                {TIME_FORMAT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`time-format-${opt.id}`}
                    onClick={() => updateConfig({ timeFormat: opt.id })}
                    className={segmentedBtnClass(config.timeFormat === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs font-semibold text-slate-700">
                Hiển thị thứ trong tuần trên thanh tiêu đề
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="show-weekday-toggle"
                  checked={config.showWeekdayOnTopBar}
                  onChange={(e) =>
                    updateConfig({ showWeekdayOnTopBar: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-[#14539E] cursor-pointer"
                />
                <span className="text-xs text-slate-600">
                  {config.showWeekdayOnTopBar ? 'Đang bật' : 'Đang tắt'}
                </span>
              </label>
            </div>
          </div>
        </section>

        {/* 3. Chữ */}
        <section
          aria-label="Chữ"
          data-testid="appearance-card-typography"
          className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <Type className="w-4 h-4 text-[#14539E]" />
            <h3 className="text-sm font-bold text-slate-900">Chữ</h3>
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Font chữ hệ thống
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {FONT_FAMILY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`font-family-${opt.id}`}
                    onClick={() => updateConfig({ fontFamily: opt.id })}
                    className={segmentedBtnClass(config.fontFamily === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Độ đậm tiêu đề
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {HEADING_WEIGHT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`heading-weight-${opt.id}`}
                    onClick={() => updateConfig({ headingWeight: opt.id })}
                    className={segmentedBtnClass(
                      config.headingWeight === opt.id
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Số & Tiền tệ */}
        <section
          aria-label="Số và Tiền tệ"
          data-testid="appearance-card-numbers"
          className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <DollarSign className="w-4 h-4 text-[#14539E]" />
            <h3 className="text-sm font-bold text-slate-900">
              Số &amp; Tiền tệ
            </h3>
          </div>

          <div className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Dấu ngăn cách hàng nghìn
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {NUMBER_LOCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`number-locale-${opt.id}`}
                    onClick={() => updateConfig({ numberLocale: opt.id })}
                    className={segmentedBtnClass(config.numberLocale === opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Số chữ số thập phân
              </span>
              <div className="flex items-center gap-2">
                {DECIMAL_OPTIONS.map((dec) => (
                  <button
                    key={dec}
                    type="button"
                    data-testid={`decimal-places-${dec}`}
                    onClick={() => updateConfig({ decimalPlaces: dec })}
                    className={segmentedBtnClass(config.decimalPlaces === dec)}
                  >
                    {dec} số
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Đơn vị tiền tệ mặc định
              </span>
              <div className="flex items-center gap-2">
                {CURRENCY_OPTIONS.map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    data-testid={`currency-unit-${cur}`}
                    onClick={() => updateConfig({ currency: cur })}
                    className={segmentedBtnClass(config.currency === cur)}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Bảng */}
        <section
          aria-label="Bảng"
          data-testid="appearance-card-tables"
          className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <Table2 className="w-4 h-4 text-[#14539E]" />
            <h3 className="text-sm font-bold text-slate-900">Bảng</h3>
          </div>

          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Số dòng mặc định mỗi trang
              </span>
              <div className="flex items-center gap-2">
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <button
                    key={size}
                    type="button"
                    data-testid={`table-page-size-${size}`}
                    onClick={() => updateConfig({ defaultPageSize: size })}
                    className={segmentedBtnClass(
                      config.defaultPageSize === size
                    )}
                  >
                    {size} dòng
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-700">
                Kiểu đường kẻ bảng
              </span>
              <div className="flex items-center gap-2">
                {TABLE_BORDER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`table-border-${opt.id}`}
                    onClick={() => updateConfig({ tableBorderStyle: opt.id })}
                    className={segmentedBtnClass(
                      config.tableBorderStyle === opt.id
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-xs font-semibold text-slate-700">
                Ghim cố định tiêu đề cột khi cuộn
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-testid="sticky-table-header-toggle"
                  checked={config.stickyTableHeader}
                  onChange={(e) =>
                    updateConfig({ stickyTableHeader: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-[#14539E] cursor-pointer"
                />
                <span className="text-xs text-slate-600">
                  {config.stickyTableHeader ? 'Đang bật' : 'Đang tắt'}
                </span>
              </label>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
