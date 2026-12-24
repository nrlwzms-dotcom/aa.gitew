import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuditEngagement, UserAccount } from '../types/apwts';
import {
  CompanyNameDisplay,
  EngagementStatusBadge,
} from '../components/StatusBadge';

export default function WorkTrackerIndexPage({
  user,
  onOpenEngagement,
}: {
  user: UserAccount;
  onOpenEngagement: (id: number) => void;
}) {
  const [engagements, setEngagements] = useState<AuditEngagement[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (user.role_code === 'assistant') params.set('mine', 'true');

    apiFetch<{ engagements: AuditEngagement[] }>(`/api/engagements?${params.toString()}`)
      .then((res) => setEngagements(res.engagements))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [search, statusFilter, user.role_code]);

  const totalStagesAcrossScope = engagements.reduce(
    (sum, eng) => sum + (eng.total_stages || 7),
    0
  );
  const completedStagesAcrossScope = engagements.reduce(
    (sum, eng) => sum + eng.completed_stages,
    0
  );
  const remainingStagesAcrossScope = Math.max(
    0,
    totalStagesAcrossScope - completedStagesAcrossScope
  );

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              7-Stage Audit Work Tracker
            </h2>
            <p className="text-xs text-slate-500">
              {user.role_code === 'assistant'
                ? 'Your assigned audit engagements and 7-stage procedural progress'
                : 'Select any audit engagement to inspect checklists, stage timelines, queries, and attachments'}
            </p>
          </div>

          <div className="px-3.5 py-2 rounded border border-slate-200 bg-slate-50 flex items-baseline gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Remaining Tasks
            </span>
            <span className="font-mono tabular-nums text-lg font-bold text-slate-900">
              {remainingStagesAcrossScope}/{totalStagesAcrossScope}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company or stage..."
              className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 w-60"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-800"
          >
            <option value="All">All Statuses</option>
            <option value="Overdue">Overdue Only</option>
            <option value="In Progress">In Progress</option>
            <option value="Under Review">Under Review</option>
            <option value="Pending Client Response">Pending Client Response</option>
            <option value="Not Started">Not Started</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-500">
          Loading audit engagements...
        </div>
      ) : engagements.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-500">
          No audit engagements matched your selection.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {engagements.map((eng) => {
            const isComp = eng.status === 'Completed';
            return (
              <div
                key={eng.id}
                className={`bg-white border rounded-md p-4 flex flex-col justify-between transition-colors ${
                  eng.is_overdue && !isComp
                    ? 'border-red-300 bg-red-50/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <CompanyNameDisplay
                      engagement={eng}
                      onClick={() => onOpenEngagement(eng.id)}
                    />
                    <EngagementStatusBadge
                      status={eng.status}
                      isOverdue={eng.is_overdue}
                      monthsOverdue={eng.months_overdue}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-[11px] text-slate-500 block">FYE</span>
                      <span className="font-mono font-medium text-slate-800">
                        {eng.financial_year_ended}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Planned End</span>
                      <span
                        className={`font-mono font-medium ${
                          eng.is_overdue ? 'text-red-700 font-semibold' : 'text-slate-800'
                        }`}
                      >
                        {eng.planned_end_date}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[11px] text-slate-500 block">Assigned Team</span>
                      <span className="text-slate-800">{eng.assistant_names}</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-slate-700 truncate max-w-[75%]">
                        Stage {eng.current_stage_number}: {eng.current_stage_title}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {eng.progress_percentage}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          isComp
                            ? 'bg-emerald-600'
                            : eng.is_overdue
                            ? 'bg-red-600'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${eng.progress_percentage}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
                      <span className="font-mono tabular-nums">
                        {eng.completed_stages} / {eng.total_stages || 7} stages completed
                      </span>
                      {eng.open_issues_count > 0 ? (
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {eng.open_issues_count} open query
                        </span>
                      ) : isComp ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          Closed
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenEngagement(eng.id)}
                  className="mt-4 w-full py-2 px-3 rounded border border-slate-300 bg-slate-50 hover:bg-slate-900 hover:text-white hover:border-slate-900 text-xs font-semibold text-slate-800 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  Open 7-Stage Pipeline
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
