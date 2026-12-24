import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
} from 'lucide-react';
import { apiFetch, formatCurrency } from '../lib/api';
import type {
  DashboardData,
  StaffWorkload,
  UserAccount,
} from '../types/apwts';
import {
  CompanyNameDisplay,
  EngagementStatusBadge,
} from '../components/StatusBadge';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const YEARS = [2025, 2026, 2027, 2028];

const QUARTER_PRESETS = [
  { label: 'Jan – Mar', startMonth: 1, endMonth: 3 },
  { label: 'Apr – Jun', startMonth: 4, endMonth: 6 },
  { label: 'Jul – Sep', startMonth: 7, endMonth: 9 },
  { label: 'Oct – Dec', startMonth: 10, endMonth: 12 },
];

function buildMonthRange(
  sy: number,
  sm: number,
  ey: number,
  em: number
): string[] {
  const result: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    result.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return result;
}

function formatSelectedMonthsLabel(selected: string[]): string {
  if (selected.length === 0) return 'No Months Selected';
  const sorted = [...selected].sort();
  if (sorted.length === 1) {
    const [y, m] = sorted[0].split('-').map(Number);
    return `${FULL_MONTH_NAMES[m - 1]} ${y}`;
  }

  // Check if contiguous
  let isContiguous = true;
  for (let i = 1; i < sorted.length; i++) {
    const [py, pm] = sorted[i - 1].split('-').map(Number);
    const [cy, cm] = sorted[i].split('-').map(Number);
    const expectedY = pm === 12 ? py + 1 : py;
    const expectedM = pm === 12 ? 1 : pm + 1;
    if (cy !== expectedY || cm !== expectedM) {
      isContiguous = false;
      break;
    }
  }

  if (isContiguous) {
    const [sy, sm] = sorted[0].split('-').map(Number);
    const [ey, em] = sorted[sorted.length - 1].split('-').map(Number);
    if (sy === ey) {
      return `${MONTH_NAMES[sm - 1]} – ${MONTH_NAMES[em - 1]} ${sy} (${sorted.length} months)`;
    }
    return `${MONTH_NAMES[sm - 1]} ${sy} – ${MONTH_NAMES[em - 1]} ${ey} (${sorted.length} months)`;
  }

  return (
    sorted
      .map((ym) => {
        const [y, m] = ym.split('-').map(Number);
        return `${MONTH_NAMES[m - 1]} ${y}`;
      })
      .join(', ') + ` (${sorted.length} months)`
  );
}

export default function DashboardPage({
  user,
  onOpenEngagement,
  onNavigate,
}: {
  user: UserAccount;
  onOpenEngagement: (engagementId: number) => void;
  onNavigate: (tab: string) => void;
}) {
  // Default to current 3 months: Oct, Nov, Dec 2026
  const [gridYear, setGridYear] = useState(2026);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([
    '2026-10',
    '2026-11',
    '2026-12',
  ]);

  const [fromYear, setFromYear] = useState(2026);
  const [fromMonth, setFromMonth] = useState(10);
  const [toYear, setToYear] = useState(2026);
  const [toMonth, setToMonth] = useState(12);

  const [search, setSearch] = useState('');
  const [assistantId, setAssistantId] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('priority');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [staff, setStaff] = useState<StaffWorkload[]>([]);
  const [stages, setStages] = useState<Array<{ stage_number: number; title: string }>>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const reqs: [Promise<{ stages: Array<{ stage_number: number; title: string }> }>, Promise<{ staff: StaffWorkload[] } | null>] = [
      apiFetch<{ stages: Array<{ stage_number: number; title: string }> }>('/api/stages'),
      user.role_code !== 'assistant'
        ? apiFetch<{ staff: StaffWorkload[] }>('/api/staff')
        : Promise.resolve(null),
    ];
    Promise.all(reqs)
      .then(([stRes, sRes]) => {
        setStages(stRes.stages);
        if (sRes) setStaff(sRes.staff);
      })
      .catch(() => {});
  }, [user.role_code]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      months: selectedMonths.join(','),
      sortBy,
      sortDir,
    });
    if (search.trim()) params.set('search', search.trim());
    if (assistantId) params.set('assistantId', assistantId);
    if (stageFilter) params.set('stage', stageFilter);
    if (statusFilter && statusFilter !== 'All') params.set('status', statusFilter);

    apiFetch<DashboardData>(`/api/dashboard?${params.toString()}`)
      .then((res) => {
        if (active) {
          setData(res);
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
  }, [selectedMonths, search, assistantId, stageFilter, statusFilter, sortBy, sortDir]);

  function applyRange(sy: number, sm: number, ey: number, em: number) {
    // Clamp so end >= start
    let adjEy = ey;
    let adjEm = em;
    if (adjEy < sy || (adjEy === sy && adjEm < sm)) {
      adjEy = sy;
      adjEm = sm;
    }
    setFromYear(sy);
    setFromMonth(sm);
    setToYear(adjEy);
    setToMonth(adjEm);
    setGridYear(sy);
    setSelectedMonths(buildMonthRange(sy, sm, adjEy, adjEm));
  }

  function toggleSingleMonth(y: number, m: number) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    setSelectedMonths((prev) => {
      const exists = prev.includes(key);
      let next: string[];
      if (exists) {
        if (prev.length === 1) return prev; // keep at least 1 month active
        next = prev.filter((item) => item !== key);
      } else {
        next = [...prev, key].sort();
      }
      if (next.length > 0) {
        const [sy, sm] = next[0].split('-').map(Number);
        const [ey, em] = next[next.length - 1].split('-').map(Number);
        setFromYear(sy);
        setFromMonth(sm);
        setToYear(ey);
        setToMonth(em);
      }
      return next;
    });
  }

  function applyQuarterPreset(startM: number, endM: number) {
    applyRange(gridYear, startM, gridYear, endM);
  }

  function applyRolling90Days() {
    // Rolling 3 months starting from current Dec 2026 -> Dec 2026 to Feb 2027
    applyRange(2026, 12, 2027, 2);
  }

  function resetAllFilters() {
    applyRange(2026, 10, 2026, 12);
    setSearch('');
    setAssistantId('');
    setStageFilter('');
    setStatusFilter('All');
    setSortBy('priority');
    setSortDir('asc');
  }

  const periodSummary = useMemo(
    () => formatSelectedMonthsLabel(selectedMonths),
    [selectedMonths]
  );

  const rows = data?.quarterly_planning || [];
  const totalFees = rows.reduce(
    (sum, item) => sum + (item.estimated_audit_fees || 0),
    0
  );
  const picOptions = staff.filter(
    (s) => s.role_code === 'assistant' || s.role_code === 'reviewer'
  );

  return (
    <div className="space-y-4">
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <CalendarRange className="w-5 h-5 text-blue-700 shrink-0" />
            <div>
              <h1 className="font-display text-base font-bold text-slate-900">
                Audit Planning Schedule — {periodSummary}
              </h1>
              <p className="text-xs text-slate-500">
                Select any individual months or custom month range to view planned engagements and incomplete carry-forwards
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => onNavigate('planning')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Manage Full Planning
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Custom Month Selection Panel */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 space-y-3.5">
          {/* Top row: Custom From -> To Range + Quick Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700">Custom Range:</span>
              <div className="flex items-center gap-1">
                <select
                  value={fromMonth}
                  onChange={(e) =>
                    applyRange(fromYear, Number(e.target.value), toYear, toMonth)
                  }
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 font-medium"
                  aria-label="Start month"
                >
                  {FULL_MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  value={fromYear}
                  onChange={(e) =>
                    applyRange(Number(e.target.value), fromMonth, toYear, toMonth)
                  }
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 font-mono"
                  aria-label="Start year"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <span className="text-slate-500 font-medium">to</span>

              <div className="flex items-center gap-1">
                <select
                  value={toMonth}
                  onChange={(e) =>
                    applyRange(fromYear, fromMonth, toYear, Number(e.target.value))
                  }
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 font-medium"
                  aria-label="End month"
                >
                  {FULL_MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  value={toYear}
                  onChange={(e) =>
                    applyRange(fromYear, fromMonth, Number(e.target.value), toMonth)
                  }
                  className="px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 font-mono"
                  aria-label="End year"
                >
                  {YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick 90-Day Presets */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-medium mr-1">Quick 90-Day:</span>
              {QUARTER_PRESETS.map((q) => {
                const expected = buildMonthRange(
                  gridYear,
                  q.startMonth,
                  gridYear,
                  q.endMonth
                );
                const isActive =
                  selectedMonths.length === expected.length &&
                  expected.every((m) => selectedMonths.includes(m));
                return (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => applyQuarterPreset(q.startMonth, q.endMonth)}
                    className={`px-2.5 py-1 rounded border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {q.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={applyRolling90Days}
                className={`px-2.5 py-1 rounded border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMonths.join(',') === '2026-12,2027-01,2027-02'
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                Dec 2026 – Feb 2027
              </button>
            </div>
          </div>

          {/* Interactive 12-Month Individual Picker */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => setGridYear((y) => Math.max(2025, y - 1))}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                aria-label="Previous year"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono text-xs font-bold text-slate-900">
                {gridYear}
              </span>
              <button
                type="button"
                onClick={() => setGridYear((y) => Math.min(2028, y + 1))}
                className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                aria-label="Next year"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              {MONTH_NAMES.map((mName, idx) => {
                const mNum = idx + 1;
                const key = `${gridYear}-${String(mNum).padStart(2, '0')}`;
                const isSelected = selectedMonths.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleSingleMonth(gridYear, mNum)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {mName}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => applyRange(gridYear, 1, gridYear, 12)}
              className="px-2.5 py-1.5 text-xs font-semibold rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer whitespace-nowrap"
            >
              Full {gridYear}
            </button>
          </div>

          {/* Search & Secondary Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-slate-200 text-xs">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company name, FYE, PIC, or stage..."
                className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded bg-white text-slate-900"
              />
            </div>

            {user.role_code !== 'assistant' && (
              <select
                value={assistantId}
                onChange={(e) => setAssistantId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
              >
                <option value="">All PICs</option>
                {picOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.full_name} ({a.role_name})
                  </option>
                ))}
              </select>
            )}

            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
            >
              <option value="">All 7 Stages</option>
              {stages.map((s) => (
                <option key={s.stage_number} value={s.stage_number}>
                  Stage {s.stage_number}: {s.title}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
            >
              <option value="All">All Statuses</option>
              <option value="Overdue">Overdue</option>
              <option value="In Progress">In Progress</option>
              <option value="Under Review">Under Review</option>
              <option value="Pending Client Response">Pending Client Response</option>
              <option value="Not Started">Not Started</option>
              <option value="Completed">Completed</option>
            </select>

            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [sb, sd] = e.target.value.split(':');
                setSortBy(sb);
                setSortDir(sd as 'asc' | 'desc');
              }}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
            >
              <option value="priority:asc">Sort: Priority First</option>
              <option value="company_name:asc">Sort: Company A–Z</option>
              <option value="planned_start_date:asc">Sort: Planned Start ↑</option>
              <option value="planned_end_date:asc">Sort: Planned End ↑</option>
              <option value="estimated_audit_fees:desc">Sort: Audit Fee ↓</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="m-4 px-4 py-3 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700">
            Unable to load planning listing: {error}
          </div>
        )}

        {/* Planning Listing Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-5">Company Name</th>
                <th className="py-2.5 px-3">FYE</th>
                <th className="py-2.5 px-3">PIC</th>
                <th className="py-2.5 px-3">Planned Date (Start &amp; End Date)</th>
                <th className="py-2.5 px-3">Current Stage</th>
                <th className="py-2.5 px-5 text-right">Audit Fee</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading && !data ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="py-3.5 px-5">
                      <div className="h-4 bg-slate-100 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    No audit engagements scheduled or carried forward for{' '}
                    {periodSummary}.
                  </td>
                </tr>
              ) : (
                rows.map((eng) => {
                  const isPriorityRow =
                    (eng.is_overdue || eng.is_carry_forward) &&
                    eng.status !== 'Completed';
                  return (
                    <tr
                      key={eng.id}
                      className={`transition-colors ${
                        isPriorityRow
                          ? 'bg-red-50/40 hover:bg-red-50/70'
                          : eng.status === 'Completed'
                          ? 'bg-slate-50/40 hover:bg-slate-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-5">
                        <CompanyNameDisplay
                          engagement={eng}
                          onClick={() => onOpenEngagement(eng.id)}
                        />
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {eng.financial_year_ended}
                      </td>
                      <td className="py-3 px-3 text-slate-800 font-medium">
                        {eng.assistant_names}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            isPriorityRow
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-700'
                          }
                        >
                          {eng.planned_start_date} → {eng.planned_end_date}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-slate-900">
                            Stage {eng.current_stage_number}: {eng.current_stage_title}
                          </span>
                          <EngagementStatusBadge
                            status={eng.status}
                            isOverdue={eng.is_overdue}
                            monthsOverdue={eng.months_overdue}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(eng.estimated_audit_fees)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50 text-xs font-bold text-slate-900">
                  <td colSpan={4} className="py-3 px-5 text-slate-600 font-medium">
                    Showing <span className="font-mono font-bold text-slate-900">{rows.length}</span> audit engagement(s)
                  </td>
                  <td className="py-3 px-3 text-right">
                    Total Audit Fees
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums">
                    {formatCurrency(totalFees)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}
