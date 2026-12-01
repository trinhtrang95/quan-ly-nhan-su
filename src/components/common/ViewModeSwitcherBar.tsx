import React from 'react';

export interface ViewModeSwitcherItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  count?: number;
  testId?: string;
  disabled?: boolean;
  title?: string;
  dividerBefore?: boolean;
}

export interface ViewModeSwitcherBarProps<T extends string = string> {
  items: ViewModeSwitcherItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
  rightSlot?: React.ReactNode;
  className?: string;
  dataTestId?: string;
}

export function ViewModeSwitcherBar<T extends string = string>({
  items,
  activeId,
  onChange,
  ariaLabel = 'Chuyển chế độ xem',
  rightSlot,
  className = '',
  dataTestId,
}: ViewModeSwitcherBarProps<T>) {
  const pillGroup = (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-testid={rightSlot ? undefined : dataTestId}
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200 shadow-2xs max-w-full overflow-x-auto ${
        rightSlot ? '' : `mb-2.5 shrink-0 self-start ${className}`
      }`}
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <React.Fragment key={item.id}>
            {item.dividerBefore && (
              <span
                aria-hidden="true"
                className="w-px h-4 bg-slate-200 mx-0.5 shrink-0"
              />
            )}
            <button
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={item.disabled}
              title={item.title || item.label}
              data-testid={item.testId}
              onClick={() => onChange(item.id)}
              className={`h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                isActive
                  ? 'bg-[#14539E] text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {item.icon && (
                <span className="inline-flex items-center shrink-0">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isActive ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  ({item.count})
                </span>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );

  if (!rightSlot) {
    return pillGroup;
  }

  return (
    <div
      data-testid={dataTestId}
      className={`flex flex-wrap items-center justify-between gap-2 mb-2.5 shrink-0 ${className}`}
    >
      {pillGroup}
      <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>
    </div>
  );
}
