import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { apiFetch, downloadProtectedFile } from '../lib/api';
import type { Company, ReportSummary, StaffWorkload, UserAccount } from '../types/apwts';

type ReportType =
  | 'monthly-planning'
  | 'work-progress'
  | 'overdue'
  | 'assistant-performance'
  | 'company-history';

const REPORT_TABS: Array<{ id: ReportType; label: string; assistantLabel?: string }> = [
  { id: 'monthly-planning', label: 'Monthly Audit Planning', assistantLabel: 'My Monthly Audit Planning' },
  { id: 'work-progress', label: 'Audit Work Progress', assistantLabel: 'My Work Progress' },
  { id: 'overdue', label: 'Overdue Audit Report', assistantLabel: 'My Overdue Audits' },
  { id: 'assistant-performance', label: 'Assistant Performance' },
  { id: 'company-history', label: 'Company Audit History', assistantLabel: 'My Company History' },
];

export default function ReportsPage({ user }: { user: UserAccount }) {
  const isAssistant = user.role_code === 'assistant';
  const visibleTabs = isAssistant
    ? REPORT_TABS.filter((t) => t.id !== 'assistant-performance')
    : REPORT_TABS;

  const [reportType, setReportType] = useState<ReportType>(
    isAssistant ? 'work-progress' : 'monthly-planning'
  );
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [assistantId, setAssistantId] = useState('');
  const [stage, setStage] = useState('');
  const [status, setStatus] = useState('All');

  const [companies, setCompanies] = useState<Company[]>([]);
  const [staff, setStaff] = useState<StaffWorkload[]>([]);
  const [stages, setStages] = useState<Array<{ stage_number: number; title: string }>>([]);

  const [reportTitle, setReportTitle] = useState('');
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<Record<string, string | number>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<{ companies: Company[] }>('/api/companies'),
      !isAssistant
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
  }, [isAssistant]);

  function buildQueryString() {
    const params = new URLSearchParams();
    params.set('type', reportType);
    if (month) params.set('month', month);
    if (year) params.set('year', year);
    if (companyId) params.set('companyId', companyId);
    if (assistantId) params.set('assistantId', assistantId);
    if (stage) params.set('stage', stage);
    if (status && status !== 'All') params.set('status', status);
    return params.toString();
  }

  useEffect(() => {
    setLoading(true);
    apiFetch<{
      title: string;
      summary: ReportSummary;
      columns: string[];
      rows: Array<Record<string, string | number>>;
    }>(`/api/reports/data?${buildQueryString()}`)
      .then((res) => {
        setReportTitle(res.title);
        setSummary(res.summary || null);
        setColumns(res.columns);
        setRows(res.rows);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [reportType, month, year, companyId, assistantId, stage, status]);

  function handleDownloadCSV() {
    const escapeCell = (val: string | number | undefined) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const header = columns.map(escapeCell).join(',');
    const body = rows.map((r) => columns.map((c) => escapeCell(r[c])).join(',')).join('\n');
    const csvContent = `${header}\n${body}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `APWTS_${reportType}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleDownloadPDF() {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text(reportTitle || 'APWTS Management Report', 40, 38);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Generated on ${new Date().toISOString().slice(0, 10)} · AA ASSOCIATES`,
      40,
      54
    );

    const tableBody = rows.map((r) => columns.map((c) => String(r[c] ?? '')));
    autoTable(doc, {
      head: [columns],
      body: tableBody,
      startY: 68,
      styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    doc.save(`APWTS_${reportType}_${new Date().toISOString().slice(0, 10)}.pdf`);
  }

  const assistants = staff.filter(
    (s) => s.role_code === 'assistant' || s.role_code === 'reviewer'
  );

  return (
    <div className="space-y-5">
      {/* Report Type Selector & Export Actions */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex flex-wrap gap-1.5">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors cursor-pointer whitespace-nowrap ${
                reportType === tab.id
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isAssistant && tab.assistantLabel ? tab.assistantLabel : tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-800 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() =>
              downloadProtectedFile(
                `/api/reports/export-xlsx?${buildQueryString()}`,
                `APWTS_${reportType}.xlsx`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Download Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleDownloadCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-md p-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs no-print">
        <select
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="">All Months</option>
          {Array.from({ length: 12 }).map((_, i) => (
            <option key={i + 1} value={i + 1}>
              {new Date(Date.UTC(2026, i, 1)).toLocaleDateString('en-US', {
                month: 'long',
                timeZone: 'UTC',
              })}
            </option>
          ))}
        </select>

        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white font-mono"
        >
          <option value="">All Years</option>
          {[2025, 2026, 2027, 2028].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          value={companyId}
          onChange={(e) => setCompanyId(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="">All Companies</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company_name}
            </option>
          ))}
        </select>

        {!isAssistant && (
          <select
            value={assistantId}
            onChange={(e) => setAssistantId(e.target.value)}
            className="px-2.5 py-2 border border-slate-300 rounded bg-white"
          >
            <option value="">All PICs / Assistants</option>
            {assistants.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name} ({a.role_name})
              </option>
            ))}
          </select>
        )}

        <select
          value={stage}
          onChange={(e) => setStage(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="">All 7 Stages</option>
          {stages.map((s) => (
            <option key={s.stage_number} value={s.stage_number}>
              Stage {s.stage_number}: {s.title}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-2.5 py-2 border border-slate-300 rounded bg-white"
        >
          <option value="All">All Statuses</option>
          <option value="Overdue">Overdue</option>
          <option value="Not Started">Not Started</option>
          <option value="In Progress">In Progress</option>
          <option value="Under Review">Under Review</option>
          <option value="Pending Client Response">Pending Client Response</option>
          <option value="Completed">Completed</option>
        </select>
      </div>

      {/* Report Preview Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{reportTitle}</h2>
            <p className="text-xs text-slate-500 font-mono">
              {rows.length} record(s) matched
              {isAssistant ? ` · Personal Progress Scope (${user.full_name})` : ''}
            </p>
          </div>
          {summary && (
            <div className="px-3.5 py-2 rounded border border-slate-200 bg-slate-50 flex items-baseline gap-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Remaining Tasks
              </span>
              <span className="font-mono tabular-nums text-lg font-bold text-slate-900">
                {summary.remaining_tasks}/{summary.total_tasks}
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                ({summary.completed_tasks} done · {summary.total_engagements} audits)
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                {columns.map((col) => (
                  <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="py-8 text-center text-slate-500">
                    Generating report...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="py-8 text-center text-slate-500">
                    No records matched the selected report filters.
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    {columns.map((col) => (
                      <td key={col} className="py-2.5 px-3 text-slate-800 whitespace-nowrap">
                        {String(r[col] ?? '-')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
