import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface CollapsibleSectionProps {
  id: string;
  kicker: string;
  title: string;
  icon: React.ReactNode;
  summaryText: string;
  isOpen: boolean;
  onToggle: () => void;
  printVisible?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  id,
  kicker,
  title,
  icon,
  summaryText,
  isOpen,
  onToggle,
  printVisible = true,
  headerRight,
  children,
}) => {
  return (
    <section
      id={id}
      className={`${
        printVisible ? '' : 'no-print'
      } scroll-mt-20 rounded-xl border border-slate-200 bg-white p-4 sm:p-6`}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="group flex min-h-[48px] flex-1 items-start justify-between gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d97706] focus-visible:ring-offset-2 rounded-lg"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-500">{kicker}</p>
            <h2 className="mt-0.5 flex items-center gap-2 text-lg sm:text-xl font-bold tracking-tight text-[#0f172a]">
              {icon}
              <span className="truncate">{title}</span>
            </h2>
            <p className="mt-1 text-xs text-slate-600 tabular-nums">{summaryText}</p>
          </div>

          <span className="no-print mt-1 inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition-colors group-hover:border-slate-300 group-hover:bg-slate-100">
            {isOpen ? (
              <>
                <ChevronDown className="h-4 w-4 text-[#d97706]" />
                <span className="hidden sm:inline">Gizle</span>
              </>
            ) : (
              <>
                <ChevronRight className="h-4 w-4 text-slate-500" />
                <span className="hidden sm:inline">Aç</span>
              </>
            )}
          </span>
        </button>

        {headerRight && (
          <div className="no-print flex shrink-0 flex-wrap items-center gap-2">
            {headerRight}
          </div>
        )}
      </div>

      <div
        className={
          isOpen
            ? 'mt-4 border-t border-slate-200 pt-4'
            : printVisible
            ? 'hidden print:block print:mt-4 print:border-t print:border-slate-200 print:pt-4'
            : 'hidden'
        }
      >
        {children}
      </div>
    </section>
  );
};
