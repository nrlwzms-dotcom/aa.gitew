import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  MinusCircle,
  PlayCircle,
  HelpCircle,
} from 'lucide-react';
import type { AuditEngagement, StageStatus } from '../types/apwts';

export function EngagementStatusBadge({
  status,
  isOverdue,
  monthsOverdue,
}: {
  status: string;
  isOverdue?: boolean;
  monthsOverdue?: number;
}) {
  if (isOverdue) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded border border-red-300 bg-red-50 text-red-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Overdue{monthsOverdue && monthsOverdue > 0 ? ` (${monthsOverdue}m)` : ''}
      </span>
    );
  }

  switch (status) {
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded border border-emerald-200 bg-emerald-50 text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Completed
        </span>
      );
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded border border-blue-200 bg-blue-50 text-blue-700 whitespace-nowrap">
          <PlayCircle className="w-3.5 h-3.5 shrink-0" />
          In Progress
        </span>
      );
    case 'Under Review':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded border border-amber-200 bg-amber-50 text-amber-800 whitespace-nowrap">
          <Eye className="w-3.5 h-3.5 shrink-0" />
          Under Review
        </span>
      );
    case 'Pending Client Response':
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded border border-amber-200 bg-amber-50 text-amber-800 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pending Client
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border border-slate-200 bg-slate-100 text-slate-600 whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" />
          Not Started
        </span>
      );
  }
}

export function StageStatusBadge({ status }: { status: StageStatus }) {
  switch (status) {
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border border-emerald-200 bg-emerald-50 text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Completed
        </span>
      );
    case 'In Progress':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border border-blue-200 bg-blue-50 text-blue-700 whitespace-nowrap">
          <PlayCircle className="w-3.5 h-3.5 shrink-0" />
          In Progress
        </span>
      );
    case 'Pending / On Hold':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border border-amber-200 bg-amber-50 text-amber-800 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pending
        </span>
      );
    case 'Query Raised':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded border border-red-300 bg-red-50 text-red-700 whitespace-nowrap">
          <HelpCircle className="w-3.5 h-3.5 shrink-0" />
          Query Raised
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border border-slate-200 bg-slate-100 text-slate-600 whitespace-nowrap">
          <MinusCircle className="w-3.5 h-3.5 shrink-0" />
          Not Started
        </span>
      );
  }
}

export function CompanyNameDisplay({
  engagement,
  onClick,
}: {
  engagement: AuditEngagement;
  onClick?: () => void;
}) {
  const isCompleted = engagement.status === 'Completed';
  const isPriority = engagement.is_overdue || engagement.is_carry_forward;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-2 flex-wrap">
        {isPriority && !isCompleted && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold tracking-wide rounded bg-red-600 text-white whitespace-nowrap shrink-0">
            <AlertTriangle className="w-3 h-3" />
            PRIORITY
          </span>
        )}
        <button
          type="button"
          onClick={onClick}
          className={`text-left font-medium transition-colors cursor-pointer ${
            isCompleted
              ? 'text-slate-400 line-through hover:text-slate-600'
              : isPriority
              ? 'text-red-800 hover:text-red-950 font-semibold'
              : 'text-slate-900 hover:text-blue-700'
          }`}
        >
          {engagement.company_name}
        </button>
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
        <span>{engagement.engagement_code}</span>
        <span aria-hidden="true">·</span>
        <span>{engagement.registration_number}</span>
        {engagement.is_carry_forward && !isCompleted && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-red-700 font-sans font-medium">
              Carried forward ({engagement.months_overdue} mo overdue)
            </span>
          </>
        )}
      </div>
    </div>
  );
}
