import React from 'react';
import {
  StandardTableFooter,
  StandardTableFooterProps,
} from './StandardTableFooter';

export const ICON_ACTION_BTN_CLASS =
  'w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';

export const PRIMARY_ADD_BTN_CLASS =
  'h-8 px-3 rounded-lg bg-[#14539E] hover:bg-[#0F3E77] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed';

export interface DataTableCardShellProps {
  leftControls?: React.ReactNode;
  rightActions?: React.ReactNode;
  subHeader?: React.ReactNode;
  preFooter?: React.ReactNode;
  footer?: React.ReactNode;
  footerProps?: StandardTableFooterProps;
  children: React.ReactNode;
  bodyRef?: React.Ref<HTMLDivElement>;
  bodyClassName?: string;
  cardClassName?: string;
  toolbarClassName?: string;
  leftControlsClassName?: string;
  rightActionsClassName?: string;
  toolbarTestId?: string;
  bodyTestId?: string;
  dataTestId?: string;
}

export const DataTableCardShell: React.FC<DataTableCardShellProps> = ({
  leftControls,
  rightActions,
  subHeader,
  preFooter,
  footer,
  footerProps,
  children,
  bodyRef,
  bodyClassName = 'flex-1 min-h-0 overflow-auto',
  cardClassName = '',
  toolbarClassName = '',
  leftControlsClassName,
  rightActionsClassName,
  toolbarTestId,
  bodyTestId,
  dataTestId,
}) => {
  const hasToolbar = Boolean(leftControls || rightActions);

  return (
    <div
      data-testid={dataTestId}
      className={`bg-white border border-slate-200 rounded-xl flex-1 min-h-0 flex flex-col overflow-hidden shadow-2xs ${cardClassName}`}
    >
      {hasToolbar && (
        <div
          data-testid={toolbarTestId}
          className={`px-3 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 ${toolbarClassName}`}
        >
          {leftControls ? (
            <div
              className={
                leftControlsClassName ||
                'flex items-center gap-2 flex-wrap min-w-0 flex-1 basis-full sm:basis-auto'
              }
            >
              {leftControls}
            </div>
          ) : (
            <div className="flex-1 min-w-0" />
          )}

          {rightActions && (
            <div
              className={
                rightActionsClassName ||
                'flex items-center flex-wrap gap-1.5 shrink-0 max-w-full'
              }
            >
              {rightActions}
            </div>
          )}
        </div>
      )}

      {subHeader && (
        <div className="shrink-0 border-b border-slate-200 bg-white">
          {subHeader}
        </div>
      )}

      <div ref={bodyRef} data-testid={bodyTestId} className={bodyClassName}>
        {children}
      </div>

      {preFooter && <div className="shrink-0">{preFooter}</div>}

      {footer ? (
        <div className="shrink-0">{footer}</div>
      ) : footerProps ? (
        <StandardTableFooter {...footerProps} />
      ) : null}
    </div>
  );
};
