import { useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, downloadProtectedFile } from '../lib/api';

interface ValidatedRow {
  rowIndex: number;
  company_name: string;
  financial_year_ended: string;
  assistant_names_matched: string[];
  estimated_audit_fees: number;
  planned_start_date: string;
  planned_end_date: string;
  current_stage_number: number;
  status: string;
  validation_status: 'valid_new' | 'duplicate_existing' | 'duplicate_in_file' | 'invalid';
  errors: string[];
  warnings: string[];
}

interface ImportSummary {
  total_rows: number;
  imported_count: number;
  updated_count: number;
  duplicate_count: number;
  failed_count: number;
  details: Array<{ rowIndex: number; company_name: string; result: string; message: string }>;
}

const MAPPING_FIELDS = [
  { key: 'no', label: 'No.', required: false },
  { key: 'company_name', label: 'Company Name', required: true },
  { key: 'financial_year_ended', label: 'Financial Year Ended', required: true },
  { key: 'audit_assistant', label: 'Audit Assistant', required: false },
  { key: 'estimated_audit_fees', label: 'Estimated Audit Fees', required: false },
  { key: 'planned_start_date', label: 'Planned Start Date', required: true },
  { key: 'planned_end_date', label: 'Planned End Date', required: true },
  { key: 'actual_start_date', label: 'Actual Start Date', required: false },
  { key: 'actual_end_date', label: 'Actual End Date', required: false },
  { key: 'current_stage', label: 'Current Audit Stage', required: false },
  { key: 'audit_status', label: 'Audit Status', required: false },
  { key: 'remarks', label: 'Remarks', required: false },
];

export default function ExcelImportModal({
  onClose,
  onImportComplete,
}: {
  onClose: () => void;
  onImportComplete: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [filename, setFilename] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const data = await apiFetch<{
        filename: string;
        sheetName: string;
        headers: string[];
        rows: Record<string, unknown>[];
        suggestedMapping: Record<string, string>;
      }>('/api/planning/import-preview', {
        method: 'POST',
        body: formData,
      });
      setFilename(data.filename);
      setSheetName(data.sheetName);
      setHeaders(data.headers);
      setRawRows(data.rows);
      setMapping(data.suggestedMapping || {});
      setStep(2);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleValidate() {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ validated: ValidatedRow[] }>(
        '/api/planning/import-validate',
        {
          method: 'POST',
          body: JSON.stringify({ rows: rawRows, mapping }),
        }
      );
      setValidatedRows(res.validated);
      setStep(3);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmImport() {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ summary: ImportSummary }>(
        '/api/planning/import-confirm',
        {
          method: 'POST',
          body: JSON.stringify({
            validatedRows,
            mode: duplicateMode,
            filename,
          }),
        }
      );
      setSummary(res.summary);
      setStep(4);
      onImportComplete();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const validNewCount = validatedRows.filter((r) => r.validation_status === 'valid_new').length;
  const dupExistingCount = validatedRows.filter((r) => r.validation_status === 'duplicate_existing').length;
  const dupFileCount = validatedRows.filter((r) => r.validation_status === 'duplicate_in_file').length;
  const invalidCount = validatedRows.filter((r) => r.validation_status === 'invalid').length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Import Audit Planning Spreadsheet
              </h2>
              <p className="text-xs text-slate-500">
                Step {step} of 4 —{' '}
                {step === 1
                  ? 'Upload Excel (.xlsx / .xls)'
                  : step === 2
                  ? 'Map Columns & Preview'
                  : step === 3
                  ? 'Validation & Duplicate Check'
                  : 'Import Summary'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {error && (
            <div className="px-4 py-3 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center bg-slate-50">
                <Upload className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-800">
                  Select an Excel Audit Planning File (.xlsx or .xls)
                </p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Expected columns: No., Company Name, Financial Year Ended, Audit Assistant, Estimated Audit Fees, Planned Start Date, Planned End Date, Actual Start/End Dates, Current Audit Stage, Audit Status, Remarks.
                </p>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {loading ? 'Reading Workbook...' : 'Choose Excel File'}
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    onChange={handleFileSelect}
                    disabled={loading}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-md">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Need the standard Excel format?
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Download the pre-formatted APWTS planning template with sample rows.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadProtectedFile(
                      '/api/planning/template',
                      'APWTS_Audit_Planning_Template.xlsx'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Template (.xlsx)
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-4 py-2.5 rounded border border-slate-200">
                <span>
                  File: <strong className="text-slate-900">{filename}</strong> · Sheet:{' '}
                  <strong className="text-slate-900">{sheetName}</strong>
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {rawRows.length} rows detected
                </span>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-800 mb-3">
                  Map Spreadsheet Columns to APWTS Fields
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {MAPPING_FIELDS.map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        {field.label}{' '}
                        {field.required && <span className="text-red-600">*</span>}
                      </label>
                      <select
                        value={mapping[field.key] || ''}
                        onChange={(e) =>
                          setMapping((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-800"
                      >
                        <option value="">-- Not Mapped (Default) --</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-800 mb-2">
                  Raw Spreadsheet Preview (First 5 Rows)
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        {headers.map((h) => (
                          <th key={h} className="py-2 px-3 font-semibold text-slate-600 whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {rawRows.slice(0, 5).map((r, i) => (
                        <tr key={i}>
                          {headers.map((h) => (
                            <td key={h} className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
                              {String(r[h] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded border border-emerald-200 bg-emerald-50">
                  <div className="text-[11px] font-semibold text-emerald-700">Valid New</div>
                  <div className="font-mono text-lg font-bold text-emerald-900">{validNewCount}</div>
                </div>
                <div className="p-3 rounded border border-amber-200 bg-amber-50">
                  <div className="text-[11px] font-semibold text-amber-800">Existing Duplicates</div>
                  <div className="font-mono text-lg font-bold text-amber-900">{dupExistingCount}</div>
                </div>
                <div className="p-3 rounded border border-slate-200 bg-slate-50">
                  <div className="text-[11px] font-semibold text-slate-600">In-File Duplicates</div>
                  <div className="font-mono text-lg font-bold text-slate-900">{dupFileCount}</div>
                </div>
                <div className="p-3 rounded border border-red-200 bg-red-50">
                  <div className="text-[11px] font-semibold text-red-700">Invalid Rows</div>
                  <div className="font-mono text-lg font-bold text-red-900">{invalidCount}</div>
                </div>
              </div>

              {dupExistingCount > 0 && (
                <div className="p-4 rounded border border-amber-200 bg-amber-50/70 space-y-2">
                  <div className="text-xs font-bold text-amber-900">
                    Duplicate Assignment Handling ({dupExistingCount} matching Company + FYE found)
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-800">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="dupMode"
                        checked={duplicateMode === 'skip'}
                        onChange={() => setDuplicateMode('skip')}
                      />
                      Create new assignments only (skip existing duplicates)
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="dupMode"
                        checked={duplicateMode === 'update'}
                        onChange={() => setDuplicateMode('update')}
                      />
                      Create new &amp; update matching existing assignments
                    </label>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded max-h-72">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Company Name</th>
                      <th className="py-2 px-3">FYE</th>
                      <th className="py-2 px-3">Assistant(s)</th>
                      <th className="py-2 px-3">Planned Window</th>
                      <th className="py-2 px-3">Validation Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {validatedRows.map((row) => (
                      <tr
                        key={row.rowIndex}
                        className={
                          row.validation_status === 'invalid'
                            ? 'bg-red-50/50'
                            : row.validation_status === 'duplicate_existing'
                            ? 'bg-amber-50/40'
                            : ''
                        }
                      >
                        <td className="py-2 px-3 font-mono">{row.rowIndex}</td>
                        <td className="py-2 px-3 font-medium text-slate-900">
                          {row.company_name || '(Missing)'}
                        </td>
                        <td className="py-2 px-3 font-mono">{row.financial_year_ended || '-'}</td>
                        <td className="py-2 px-3">
                          {row.assistant_names_matched.join(', ') || 'Unassigned'}
                        </td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">
                          {row.planned_start_date} → {row.planned_end_date}
                        </td>
                        <td className="py-2 px-3">
                          {row.validation_status === 'valid_new' && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Ready to Import
                            </span>
                          )}
                          {row.validation_status === 'duplicate_existing' && (
                            <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" /> Existing Duplicate
                            </span>
                          )}
                          {(row.validation_status === 'invalid' ||
                            row.validation_status === 'duplicate_in_file') && (
                            <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                              <XCircle className="w-3.5 h-3.5" /> {row.errors.join(' ')}
                            </span>
                          )}
                          {row.warnings.length > 0 && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {row.warnings.join(' · ')}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {step === 4 && summary && (
            <div className="space-y-5">
              <div className="p-4 rounded border border-emerald-200 bg-emerald-50 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-emerald-900">
                    Excel Import Completed
                  </h3>
                  <p className="text-xs text-emerald-800">
                    Audit assignments, companies, and 7-stage progress trackers have been saved to the database.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 rounded border border-slate-200 bg-white">
                  <div className="text-[11px] text-slate-500">Total Rows</div>
                  <div className="font-mono text-lg font-bold text-slate-900">{summary.total_rows}</div>
                </div>
                <div className="p-3 rounded border border-emerald-200 bg-emerald-50">
                  <div className="text-[11px] text-emerald-700">Imported</div>
                  <div className="font-mono text-lg font-bold text-emerald-900">{summary.imported_count}</div>
                </div>
                <div className="p-3 rounded border border-blue-200 bg-blue-50">
                  <div className="text-[11px] text-blue-700">Updated</div>
                  <div className="font-mono text-lg font-bold text-blue-900">{summary.updated_count}</div>
                </div>
                <div className="p-3 rounded border border-amber-200 bg-amber-50">
                  <div className="text-[11px] text-amber-800">Duplicates</div>
                  <div className="font-mono text-lg font-bold text-amber-900">{summary.duplicate_count}</div>
                </div>
                <div className="p-3 rounded border border-red-200 bg-red-50">
                  <div className="text-[11px] text-red-700">Failed</div>
                  <div className="font-mono text-lg font-bold text-red-900">{summary.failed_count}</div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded max-h-60">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Company</th>
                      <th className="py-2 px-3">Outcome</th>
                      <th className="py-2 px-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {summary.details.map((d) => (
                      <tr key={d.rowIndex}>
                        <td className="py-2 px-3 font-mono">{d.rowIndex}</td>
                        <td className="py-2 px-3 font-medium">{d.company_name}</td>
                        <td className="py-2 px-3 font-semibold">{d.result}</td>
                        <td className="py-2 px-3 text-slate-600">{d.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div>
            {step > 1 && step < 4 && (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                className="px-4 py-2 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Back
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {step === 4 ? 'Close' : 'Cancel'}
            </button>
            {step === 2 && (
              <button
                type="button"
                onClick={handleValidate}
                disabled={loading}
                className="px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Validating...' : 'Validate & Check Duplicates'}
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={loading}
                className="px-4 py-2 rounded bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Importing...' : 'Confirm & Save to Database'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
