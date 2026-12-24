import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  History,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, formatCurrency, formatMonthYear } from '../lib/api';
import type {
  AuditEngagement,
  Company,
  ExcelImportLog,
  StaffWorkload,
  UserAccount,
} from '../types/apwts';
import {
  CompanyNameDisplay,
  EngagementStatusBadge,
} from '../components/StatusBadge';
import ExcelImportModal from '../components/ExcelImportModal';
import EngagementFormModal from '../components/EngagementFormModal';

const PAGE_SIZE = 10;

export default function AuditPlanningPage({
  user,
  onOpenEngagement,
  initialSearch = '',
}: {
  user: UserAccount;
  onOpenEngagement: (id: number) => void;
  initialSearch?: string;
}) {
  const canManagePlanning = user.role_code === 'partner';

  const [viewMode, setViewMode] = useState<'monthly' | 'all'>('monthly');
  const [month, setMonth] = useState<number>(11);
  const [year, setYear] = useState<number>(2026);
  const [search, setSearch] = useState(initialSearch);

  useEffect(() => {
    if (initialSearch) {
      setSearch(initialSearch);
      setViewMode('all');
    }
  }, [initialSearch]);
  const [assistantId, setAssistantId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('priority');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [engagements, setEngagements] = useState<AuditEngagement[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [staff, setStaff] = useState<StaffWorkload[]>([]);
  const [stages, setStages] = useState<Array<{ stage_number: number; title: string }>>([]);
  const [importLogs, setImportLogs] = useState<ExcelImportLog[]>([]);
  const [showImportLogs, setShowImportLogs] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingEngagement, setEditingEngagement] = useState<AuditEngagement | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AuditEngagement | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    Promise.all([
      apiFetch<{ companies: Company[] }>('/api/companies'),
      user.role_code !== 'assistant'
        ? apiFetch<{ staff: StaffWorkload[] }>('/api/staff')
        : Promise.resolve({ staff: [] as StaffWorkload[] }),
      apiFetch<{ stages: Array<{ stage_number: number; title: string }> }>('/api/stages'),
    ])
      .then(([cRes, sRes, stRes]) => {
        setCompanies(cRes.companies);
        setStaff(sRes.staff);
        setStages(stRes.stages);
      })
      .catch(() => {});
  }, [refreshTick, user.role_code]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (viewMode === 'monthly') {
      params.set('month', String(month));
      params.set('year', String(year));
    } else if (year && statusFilter !== 'All') {
      // Optional year in all view only if chosen explicitly
    }
    if (search) params.set('search', search);
    if (assistantId) params.set('assistantId', assistantId);
    if (companyId) params.set('companyId', companyId);
    if (stageFilter) params.set('stage', stageFilter);
    if (statusFilter && statusFilter !== 'All') params.set('status', statusFilter);
    params.set('sortBy', sortBy);
    params.set('sortDir', sortDir);

    apiFetch<{ engagements: AuditEngagement[] }>(`/api/engagements?${params.toString()}`)
      .then((res) => {
        if (active) {
          setEngagements(res.engagements);
          setPage(1);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    viewMode,
    month,
    year,
    search,
    assistantId,
    companyId,
    stageFilter,
    statusFilter,
    sortBy,
    sortDir,
    refreshTick,
  ]);

  useEffect(() => {
    if (showImportLogs) {
      apiFetch<{ logs: ExcelImportLog[] }>('/api/planning/import-logs')
        .then((res) => setImportLogs(res.logs))
        .catch(() => {});
    }
  }, [showImportLogs, refreshTick]);

  function shiftMonth(delta: number) {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth() + 1);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/engagements/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
      setDeleteTarget(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(engagements.length / PAGE_SIZE));
  const pagedRows = useMemo(
    () => engagements.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [engagements, page]
  );

  const assistantsList = staff.filter(
    (s) => s.role_code === 'assistant' || s.role_code === 'reviewer'
  );

  return (
    <div className="space-y-5">
      {/* Top Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly Planning View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Audit Assignments
            </button>
          </div>

          {viewMode === 'monthly' && (
            <div className="flex items-center gap-1.5 ml-2 flex-wrap">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-700" />
                {formatMonthYear(year, month)}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="hidden xl:flex items-center gap-1 ml-2">
                {[
                  { y: 2026, m: 11, label: 'Nov 2026' },
                  { y: 2026, m: 12, label: 'Dec 2026' },
                  { y: 2027, m: 1, label: 'Jan 2027' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setYear(preset.y);
                      setMonth(preset.m);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                      year === preset.y && month === preset.m
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowImportLogs((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
          >
            <History className="w-3.5 h-3.5" />
            Import History
          </button>
          {canManagePlanning && (
            <>
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-blue-700 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Excel
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New Assignment
              </button>
            </>
          )}
        </div>
      </div>

      {/* Import History Panel */}
      {showImportLogs && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <FileSpreadsheet className="w-4 h-4 text-blue-700" />
              Excel Import Audit Log
            </div>
            <button
              type="button"
              onClick={() => setShowImportLogs(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Hide
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2 px-4">Timestamp</th>
                  <th className="py-2 px-3">Uploaded By</th>
                  <th className="py-2 px-3">Filename</th>
                  <th className="py-2 px-3 text-right">Rows</th>
                  <th className="py-2 px-3 text-right">Imported</th>
                  <th className="py-2 px-3 text-right">Updated</th>
                  <th className="py-2 px-3 text-right">Duplicates</th>
                  <th className="py-2 px-4 text-right">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {importLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-5 text-center text-slate-500">
                      No Excel spreadsheets imported yet.
                    </td>
                  </tr>
                ) : (
                  importLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 px-4 font-mono text-slate-500">{l.created_at}</td>
                      <td className="py-2 px-3 text-slate-800">{l.uploaded_by_name}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">{l.filename}</td>
                      <td className="py-2 px-3 text-right font-mono">{l.total_rows}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-700">{l.imported_count}</td>
                      <td className="py-2 px-3 text-right font-mono text-blue-700">{l.updated_count}</td>
                      <td className="py-2 px-3 text-right font-mono text-amber-700">{l.duplicate_count}</td>
                      <td className="py-2 px-4 text-right font-mono text-red-700">{l.failed_count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Search & Multi-Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company, reg no, FYE, assistant..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded bg-white text-slate-900"
          />
        </div>

        {user.role_code !== 'assistant' && (
          <select
            value={assistantId}
            onChange={(e) => setAssistantId(e.target.value)}
            className="px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-800"
          >
            <option value="">All PICs / Assistants</option>
            {assistantsList.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name} ({a.role_name})
              </option>
            ))}
          </select>
        )}

        <select
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-800"
        >
          <option value="">All Companies</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company_name}
            </option>
          ))}
        </select>

        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-800"
        >
          <option value="">All 7 Stages</option>
          {stages.map((s) => (
            <option key={s.stage_number} value={s.stage_number}>
              Stage {s.stage_number}: {s.title}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-800"
          >
            <option value="All">All Statuses</option>
            <option value="Overdue">Overdue</option>
            <option value="Not Started">Not Started</option>
            <option value="In Progress">In Progress</option>
            <option value="Under Review">Under Review</option>
            <option value="Pending Client Response">Pending Client Response</option>
            <option value="Completed">Completed</option>
          </select>

          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(':');
              setSortBy(sb);
              setSortDir(sd as 'asc' | 'desc');
            }}
            className="px-2.5 py-2 border border-slate-300 rounded bg-white text-slate-800"
            title="Sort assignments"
          >
            <option value="priority:asc">Priority First</option>
            <option value="company_name:asc">Company A–Z</option>
            <option value="company_name:desc">Company Z–A</option>
            <option value="planned_end_date:asc">Planned End ↑</option>
            <option value="planned_end_date:desc">Planned End ↓</option>
            <option value="planned_start_date:asc">Planned Start ↑</option>
            <option value="financial_year_ended:desc">FYE ↓</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded border border-red-200 bg-red-50 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* Main Planning Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-3">No.</th>
                <th className="py-2.5 px-3 min-w-[230px]">Company Name</th>
                <th className="py-2.5 px-3">FYE</th>
                <th className="py-2.5 px-3 min-w-[140px]">PIC</th>
                <th className="py-2.5 px-3 text-right">Est. Fees</th>
                <th className="py-2.5 px-3">Planned Start</th>
                <th className="py-2.5 px-3">Planned End</th>
                <th className="py-2.5 px-3">Actual Start</th>
                <th className="py-2.5 px-3">Actual End</th>
                <th className="py-2.5 px-3 min-w-[160px]">Current Stage</th>
                <th className="py-2.5 px-3">Audit Status</th>
                <th className="py-2.5 px-3 min-w-[180px]">Remarks</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-slate-500">
                    Loading audit planning schedule...
                  </td>
                </tr>
              ) : pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-slate-500">
                    No audit assignments match the current filters.
                  </td>
                </tr>
              ) : (
                pagedRows.map((eng, idx) => {
                  const rowNum = (page - 1) * PAGE_SIZE + idx + 1;
                  const isPriorityRow =
                    (eng.is_overdue || eng.is_carry_forward) && eng.status !== 'Completed';
                  return (
                    <tr
                      key={eng.id}
                      className={`transition-colors ${
                        isPriorityRow
                          ? 'bg-red-50/50 hover:bg-red-50/80'
                          : eng.status === 'Completed'
                          ? 'bg-slate-50/40 hover:bg-slate-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                        {rowNum}
                      </td>
                      <td className="py-2.5 px-3">
                        <CompanyNameDisplay
                          engagement={eng}
                          onClick={() => onOpenEngagement(eng.id)}
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {eng.financial_year_ended}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {eng.assistant_names}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatCurrency(eng.estimated_audit_fees)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {eng.planned_start_date}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono tabular-nums whitespace-nowrap ${
                          isPriorityRow ? 'text-red-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {eng.planned_end_date}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {eng.actual_start_date || '-'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {eng.actual_end_date || '-'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">
                          Stage {eng.current_stage_number}: {eng.current_stage_title}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {eng.completed_stages}/{eng.total_stages || 7} ({eng.progress_percentage}%)
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <EngagementStatusBadge
                          status={eng.status}
                          isOverdue={eng.is_overdue}
                          monthsOverdue={eng.months_overdue}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-[200px]">
                        <span className="line-clamp-2">{eng.remarks || '-'}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenEngagement(eng.id)}
                            className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 cursor-pointer"
                          >
                            Tracker
                          </button>
                          {canManagePlanning && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingEngagement(eng)}
                                className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                                title="Edit assignment"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {eng.status !== 'Completed' && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(eng)}
                                  className="p-1.5 rounded border border-red-200 bg-white hover:bg-red-50 text-red-600 cursor-pointer"
                                  title="Delete assignment"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <div>
            Showing{' '}
            <span className="font-mono font-semibold text-slate-900">
              {engagements.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, engagements.length)}
            </span>{' '}
            of{' '}
            <span className="font-mono font-semibold text-slate-900">
              {engagements.length}
            </span>{' '}
            assignments
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <span className="font-mono px-2">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Modals */}
      {showImportModal && (
        <ExcelImportModal
          onClose={() => setShowImportModal(false)}
          onImportComplete={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {(showCreateModal || editingEngagement) && (
        <EngagementFormModal
          engagement={editingEngagement}
          companies={companies}
          staff={staff}
          stages={stages}
          onClose={() => {
            setShowCreateModal(false);
            setEditingEngagement(null);
          }}
          onSaved={() => {
            setShowCreateModal(false);
            setEditingEngagement(null);
            setRefreshTick((t) => t + 1);
          }}
        />
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              Confirm Delete Audit Assignment
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to delete{' '}
              <strong className="text-slate-900">
                {deleteTarget.company_name} (FYE {deleteTarget.financial_year_ended})
              </strong>
              ? This will remove its 7-stage work tracker records.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-3.5 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                Delete Assignment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
