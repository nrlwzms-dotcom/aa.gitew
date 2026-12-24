import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  AuditEngagement,
  Company,
  EngagementStatus,
  StaffWorkload,
} from '../types/apwts';

export default function EngagementFormModal({
  engagement,
  companies,
  staff,
  stages,
  onClose,
  onSaved,
}: {
  engagement: AuditEngagement | null;
  companies: Company[];
  staff: StaffWorkload[];
  stages: Array<{ stage_number: number; title: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(engagement);
  const assistants = staff.filter(
    (s) =>
      (s.role_code === 'assistant' || s.role_code === 'reviewer') &&
      s.account_status === 'Active'
  );
  const reviewers = staff.filter(
    (s) =>
      (s.role_code === 'reviewer' || s.role_code === 'partner') &&
      s.account_status === 'Active'
  );

  const [companyId, setCompanyId] = useState<number>(
    engagement?.company_id || (companies[0]?.id ?? 0)
  );
  const [fye, setFye] = useState(engagement?.financial_year_ended || '2026-12-31');
  const [fees, setFees] = useState(String(engagement?.estimated_audit_fees ?? 15000));
  const [plannedStart, setPlannedStart] = useState(
    engagement?.planned_start_date || '2026-11-25'
  );
  const [plannedEnd, setPlannedEnd] = useState(
    engagement?.planned_end_date || '2026-12-20'
  );
  const [actualStart, setActualStart] = useState(engagement?.actual_start_date || '');
  const [actualEnd, setActualEnd] = useState(engagement?.actual_end_date || '');
  const [docReceivedDate, setDocReceivedDate] = useState(
    engagement?.document_received_date || ''
  );
  const [currentStage, setCurrentStage] = useState(
    engagement?.current_stage_number || 1
  );
  const [status, setStatus] = useState(engagement?.status || 'Not Started');
  const [reviewerId, setReviewerId] = useState<string>(
    engagement?.reviewer_id ? String(engagement.reviewer_id) : String(reviewers[0]?.id || '')
  );
  const [selectedAssistants, setSelectedAssistants] = useState<number[]>(
    engagement ? engagement.assistants.map((a) => a.user_id) : []
  );
  const [traineeName, setTraineeName] = useState(engagement?.trainee_name || 'trainee');
  const [remarks, setRemarks] = useState(engagement?.remarks || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function toggleAssistant(uid: number) {
    setSelectedAssistants((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload = {
        company_id: companyId,
        financial_year_ended: fye,
        estimated_audit_fees: Number(fees || 0),
        planned_start_date: plannedStart,
        planned_end_date: plannedEnd,
        actual_start_date: actualStart || null,
        actual_end_date: actualEnd || null,
        document_received_date: docReceivedDate || null,
        current_stage_number: currentStage,
        status,
        reviewer_id: reviewerId ? Number(reviewerId) : null,
        assistant_ids: selectedAssistants,
        trainee_name: traineeName.trim() || 'trainee',
        remarks,
      };
      if (isEdit && engagement) {
        await apiFetch(`/api/engagements/${engagement.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/engagements', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit
              ? `Edit Audit Assignment — ${engagement?.company_name}`
              : 'Create Audit Assignment'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="px-3.5 py-2.5 rounded border border-red-200 bg-red-50 text-red-700 font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Audit Client Company *
              </label>
              <select
                disabled={isEdit}
                value={companyId}
                onChange={(e) => setCompanyId(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white text-slate-900 disabled:bg-slate-100"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name} ({c.registration_number})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Financial Year Ended *
              </label>
              <input
                type="date"
                required
                disabled={isEdit}
                value={fye}
                onChange={(e) => setFye(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Estimated Audit Fees (RM)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={fees}
                onChange={(e) => setFees(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Planned Start Date *
              </label>
              <input
                type="date"
                required
                value={plannedStart}
                onChange={(e) => setPlannedStart(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Planned End Date *
              </label>
              <input
                type="date"
                required
                value={plannedEnd}
                onChange={(e) => setPlannedEnd(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Actual Start Date
              </label>
              <input
                type="date"
                value={actualStart}
                onChange={(e) => setActualStart(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Actual End Date
              </label>
              <input
                type="date"
                value={actualEnd}
                onChange={(e) => setActualEnd(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Document Received Date
              </label>
              <input
                type="date"
                value={docReceivedDate}
                onChange={(e) => setDocReceivedDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Current Audit Stage
              </label>
              <select
                value={currentStage}
                onChange={(e) => setCurrentStage(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                {stages.map((s) => (
                  <option key={s.stage_number} value={s.stage_number}>
                    Stage {s.stage_number}: {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Audit Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EngagementStatus)}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Under Review">Under Review</option>
                <option value="Pending Client Response">Pending Client Response</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Assigned Reviewer / Partner
              </label>
              <select
                value={reviewerId}
                onChange={(e) => setReviewerId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="">-- Unassigned --</option>
                {reviewers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} ({r.role_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1.5">
                Assigned PIC (Audit Assistant / Senior Audit)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 border border-slate-200 rounded bg-slate-50">
                {assistants.map((a) => (
                  <label key={a.id} className="inline-flex items-center gap-2 cursor-pointer text-slate-800">
                    <input
                      type="checkbox"
                      checked={selectedAssistants.includes(a.id)}
                      onChange={() => toggleAssistant(a.id)}
                    />
                    <span>
                      {a.full_name}{' '}
                      <span className="text-[11px] text-slate-500">({a.role_name})</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Trainee Label (appended to PIC, e.g. Hairiel, trainee)
              </label>
              <input
                type="text"
                value={traineeName}
                onChange={(e) => setTraineeName(e.target.value)}
                placeholder="trainee"
                className="w-full px-3 py-2 border border-slate-300 rounded bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Planning Remarks
              </label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded"
                placeholder="Notes on planning dates, special audit risks, or client schedules..."
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Assignment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
