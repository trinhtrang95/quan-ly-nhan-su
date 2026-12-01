import React from 'react';

export interface StandardPageToolbarProps {
  leftControls?: React.ReactNode;
  rightActions?: React.ReactNode;
  extraRow?: React.ReactNode;
  className?: string;
  dataTestId?: string;
}

export const StandardPageToolbar: React.FC<StandardPageToolbarProps> = ({
  leftControls,
  rightActions,
  extraRow,
  className = '',
  dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId}
      className={`bg-white rounded-xl border border-slate-200/80 shadow-xs px-3 py-1.5 min-h-[40px] mb-2.5 shrink-0 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-[32px]">
        {leftControls ? (
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
            {leftControls}
          </div>
        ) : (
          <div className="flex-1 min-w-0" />
        )}

        {rightActions && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {rightActions}
          </div>
        )}
      </div>

      {extraRow && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-100">{extraRow}</div>
      )}
    </div>
  );
};
