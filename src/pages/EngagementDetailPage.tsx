import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  HelpCircle,
  MessageSquare,
  MinusCircle,
  PlayCircle,
  Plus,
  Save,
  Upload,
} from 'lucide-react';
import {
  apiFetch,
  downloadProtectedFile,
  formatCurrency,
} from '../lib/api';
import type {
  ActivityLogItem,
  AuditAttachment,
  AuditEngagement,
  AuditIssue,
  AuditRemark,
  Company,
  EngagementStageProgress,
  StaffWorkload,
  StageStatus,
  UserAccount,
} from '../types/apwts';
import {
  EngagementStatusBadge,
  StageStatusBadge,
} from '../components/StatusBadge';

interface EngagementDetailResponse {
  engagement: AuditEngagement;
  company: Company;
  stages: EngagementStageProgress[];
  remarks: AuditRemark[];
  issues: AuditIssue[];
  attachments: AuditAttachment[];
  timeline: ActivityLogItem[];
}

export default function EngagementDetailPage({
  engagementId,
  user,
  onBack,
}: {
  engagementId: number;
  user: UserAccount;
  onBack: () => void;
}) {
  const [data, setData] = useState<EngagementDetailResponse | null>(null);
  const [staff, setStaff] = useState<StaffWorkload[]>([]);
  const [selectedStageNum, setSelectedStageNum] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  // Stage editor state
  const [stageStatus, setStageStatus] = useState<StageStatus>('Not Started');
  const [stageCompletionDate, setStageCompletionDate] = useState('');
  const [stageAssignedUser, setStageAssignedUser] = useState('');
  const [stageRemarks, setStageRemarks] = useState('');
  const [docReceivedDate, setDocReceivedDate] = useState('');
  const [savingStage, setSavingStage] = useState(false);

  // Engagement actual dates edit
  const [actualStart, setActualStart] = useState('');
  const [actualEnd, setActualEnd] = useState('');
  const [engStatus, setEngStatus] = useState('');
  const [engRemarks, setEngRemarks] = useState('');
  const [savingDates, setSavingDates] = useState(false);

  // Remark form
  const [newRemarkText, setNewRemarkText] = useState('');
  const [newRemarkType, setNewRemarkType] = useState<
    'General' | 'Review Comment' | 'Client Query' | 'Resolution'
  >(user.role_code === 'reviewer' ? 'Review Comment' : 'General');

  // Issue form
  const [showIssueForm, setShowIssueForm] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueDesc, setIssueDesc] = useState('');
  const [issueSeverity, setIssueSeverity] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('Medium');

  // Final closure confirmation modal
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [finalCompletionDate, setFinalCompletionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [finalClosureNotes, setFinalClosureNotes] = useState('');

  useEffect(() => {
    if (user.role_code === 'assistant') {
      setStaff([]);
      return;
    }
    apiFetch<{ staff: StaffWorkload[] }>('/api/staff')
      .then((res) => setStaff(res.staff))
      .catch(() => {});
  }, [user.role_code]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<EngagementDetailResponse>(`/api/engagements/${engagementId}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setActualStart(res.engagement.actual_start_date || '');
        setActualEnd(res.engagement.actual_end_date || '');
        setDocReceivedDate(res.engagement.document_received_date || '');
        setEngStatus(res.engagement.status);
        setEngRemarks(res.engagement.remarks || '');
        setSelectedStageNum((prev) =>
          refreshTick === 0 ? res.engagement.current_stage_number : prev
        );
        setError('');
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
  }, [engagementId, refreshTick]);

  // Sync stage editor fields when selected stage or data changes
  useEffect(() => {
    if (!data) return;
    const st = data.stages.find((s) => s.stage_number === selectedStageNum);
    if (st) {
      setStageStatus(st.status);
      setStageCompletionDate(st.completion_date || '');
      setStageAssignedUser(st.assigned_user_id ? String(st.assigned_user_id) : '');
      setStageRemarks(st.remarks || '');
    }
  }, [data, selectedStageNum]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  async function handleSaveDates(e: FormEvent) {
    e.preventDefault();
    setSavingDates(true);
    try {
      await apiFetch(`/api/engagements/${engagementId}`, {
        method: 'PUT',
        body: JSON.stringify({
          actual_start_date: actualStart || null,
          actual_end_date: actualEnd || null,
          status: engStatus,
          remarks: engRemarks,
        }),
      });
      notify('Engagement dates and status updated.');
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingDates(false);
    }
  }

  async function handleSaveStage(e: FormEvent) {
    e.preventDefault();
    setSavingStage(true);
    try {
      await apiFetch(
        `/api/engagements/${engagementId}/stages/${selectedStageNum}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            status: stageStatus,
            completion_date: stageCompletionDate || null,
            assigned_user_id: stageAssignedUser ? Number(stageAssignedUser) : null,
            remarks: stageRemarks,
            ...(selectedStageNum === 1
              ? { document_received_date: docReceivedDate || null }
              : {}),
          }),
        }
      );
      notify(`Stage ${selectedStageNum} updated.`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingStage(false);
    }
  }

  async function handleQuickCompleteStage() {
    setSavingStage(true);
    const todayISO = new Date().toISOString().slice(0, 10);
    try {
      await apiFetch(
        `/api/engagements/${engagementId}/stages/${selectedStageNum}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            status: 'Completed',
            completion_date: stageCompletionDate || todayISO,
            assigned_user_id: stageAssignedUser ? Number(stageAssignedUser) : user.id,
            remarks: stageRemarks,
            ...(selectedStageNum === 1
              ? { document_received_date: docReceivedDate || todayISO }
              : {}),
          }),
        }
      );
      notify(`Stage ${selectedStageNum} marked Completed.`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingStage(false);
    }
  }

  async function handleSetChecklistState(checklistId: number, nextState: 0 | 1 | 2) {
    try {
      await apiFetch(
        `/api/engagements/${engagementId}/checklists/${checklistId}`,
        {
          method: 'PUT',
          body: JSON.stringify({ is_completed: nextState }),
        }
      );
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleAddRemark(e: FormEvent) {
    e.preventDefault();
    if (!newRemarkText.trim()) return;
    try {
      await apiFetch(`/api/engagements/${engagementId}/remarks`, {
        method: 'POST',
        body: JSON.stringify({
          stage_number: selectedStageNum,
          remark_text: newRemarkText,
          remark_type: newRemarkType,
        }),
      });
      setNewRemarkText('');
      notify('Remark recorded in activity log.');
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleRaiseIssue(e: FormEvent) {
    e.preventDefault();
    if (!issueTitle.trim()) return;
    try {
      await apiFetch(`/api/engagements/${engagementId}/issues`, {
        method: 'POST',
        body: JSON.stringify({
          stage_number: selectedStageNum,
          title: issueTitle,
          description: issueDesc,
          severity: issueSeverity,
          status: user.role_code === 'reviewer' ? 'Amendment Required' : 'Open',
        }),
      });
      setIssueTitle('');
      setIssueDesc('');
      setShowIssueForm(false);
      notify(`Issue raised on Stage ${selectedStageNum}.`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleResolveIssue(issueId: number) {
    try {
      await apiFetch(`/api/engagements/${engagementId}/issues/${issueId}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: 'Resolved',
          resolution_notes: `Resolved by ${user.full_name}`,
        }),
      });
      notify('Issue marked as resolved.');
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('stage_number', String(selectedStageNum));
      await apiFetch(`/api/engagements/${engagementId}/attachments`, {
        method: 'POST',
        body: fd,
      });
      notify(`Uploaded "${file.name}" to Stage ${selectedStageNum}.`);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleConfirmCompletion() {
    try {
      await apiFetch(`/api/engagements/${engagementId}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          actual_end_date: finalCompletionDate,
          remarks: finalClosureNotes,
        }),
      });
      setShowCompleteModal(false);
      notify('Audit engagement marked Completed. Overdue & carry-forward flags cleared.');
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError((err as Error).message);
      setShowCompleteModal(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="bg-white border border-slate-200 rounded-md p-8 text-center text-xs text-slate-500">
        Loading 7-stage engagement workspace...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-red-200 rounded-md p-6 text-xs text-red-700">
        {error || 'Engagement not found.'}
      </div>
    );
  }

  const { engagement, company, stages, remarks, issues, attachments, timeline } = data;
  const totalStagesCount = stages.length || 7;
  const activeStage = stages.find((s) => s.stage_number === selectedStageNum) || stages[0];
  const stageIssues = issues.filter((i) => i.stage_number === selectedStageNum);
  const stageAttachments = attachments.filter((a) => a.stage_number === selectedStageNum);
  const allStagesCompleted =
    stages.length > 0 && stages.every((s) => s.status === 'Completed');
  const canConfirmClosure = ['partner', 'reviewer'].includes(user.role_code);
  const isCompleted = engagement.status === 'Completed';

  function getStageTimelineIcon(st: EngagementStageProgress) {
    if (st.status === 'Completed') {
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    }
    if (st.status === 'Query Raised') {
      return <HelpCircle className="w-4 h-4 text-red-600 shrink-0" />;
    }
    if (st.status === 'Pending / On Hold') {
      return <Clock className="w-4 h-4 text-amber-600 shrink-0" />;
    }
    if (st.status === 'In Progress' || st.stage_number === engagement.current_stage_number) {
      return <PlayCircle className="w-4 h-4 text-blue-600 shrink-0" />;
    }
    return <MinusCircle className="w-4 h-4 text-slate-400 shrink-0" />;
  }

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to List
        </button>

        <div className="flex items-center gap-2">
          {toast && (
            <span className="px-3 py-1.5 rounded bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              {toast}
            </span>
          )}
          {!isCompleted && canConfirmClosure && (
            <button
              type="button"
              disabled={!allStagesCompleted}
              onClick={() => setShowCompleteModal(true)}
              title={
                allStagesCompleted
                  ? 'Confirm final closure of this audit engagement'
                  : `Complete all ${totalStagesCount} stages before final closure`
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              Confirm Final Audit Completion
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded border border-red-200 bg-red-50 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Engagement Information & Progress Header */}
      <section
        className={`bg-white border rounded-md p-5 space-y-5 ${
          engagement.is_overdue && !isCompleted ? 'border-red-300' : 'border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              {engagement.is_overdue && !isCompleted && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-bold rounded bg-red-600 text-white">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  OVERDUE ({engagement.days_overdue} days)
                </span>
              )}
              <h1
                className={`font-display text-xl font-bold ${
                  isCompleted ? 'text-slate-400 line-through' : 'text-slate-900'
                }`}
              >
                {engagement.company_name}
              </h1>
              <EngagementStatusBadge
                status={engagement.status}
                isOverdue={engagement.is_overdue}
                monthsOverdue={engagement.months_overdue}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono mt-1">
              <span>{engagement.engagement_code}</span>
              <span aria-hidden="true">·</span>
              <span>SSM: {company.registration_number}</span>
              <span aria-hidden="true">·</span>
              <span>FYE: {engagement.financial_year_ended}</span>
              <span aria-hidden="true">·</span>
              <span>Fees: {formatCurrency(engagement.estimated_audit_fees)}</span>
              {engagement.document_received_date && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Doc Received: {engagement.document_received_date}</span>
                </>
              )}
            </div>
          </div>

          {/* Progress Summary Box */}
          <div className="w-full sm:w-72 bg-slate-50 border border-slate-200 rounded p-3.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-700">
                Overall {totalStagesCount}-Stage Progress
              </span>
              <span className="font-mono tabular-nums font-bold text-slate-900">
                {engagement.progress_percentage}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full ${
                  isCompleted ? 'bg-emerald-600' : engagement.is_overdue ? 'bg-red-600' : 'bg-blue-600'
                }`}
                style={{ width: `${engagement.progress_percentage}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 mt-2">
              <span>
                Completed: {engagement.completed_stages}/{totalStagesCount}
              </span>
              <span>
                Remaining: {Math.max(0, totalStagesCount - engagement.completed_stages)}
              </span>
            </div>
          </div>
        </div>

        {/* Inline Dates & Status Quick Update */}
        <form
          onSubmit={handleSaveDates}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-4 border-t border-slate-200 text-xs"
        >
          <div>
            <span className="block text-[11px] font-semibold text-slate-500 mb-1">
              PIC
            </span>
            <div className="py-1.5 font-medium text-slate-800">
              {engagement.assistant_names}
            </div>
          </div>
          <div>
            <span className="block text-[11px] font-semibold text-slate-500 mb-1">
              Reviewer
            </span>
            <div className="py-1.5 font-medium text-slate-800">
              {engagement.reviewer_name || 'Unassigned'}
            </div>
          </div>
          <div>
            <span className="block text-[11px] font-semibold text-slate-500 mb-1">
              Planned Window
            </span>
            <div className="py-1.5 font-mono text-slate-700">
              {engagement.planned_start_date} → {engagement.planned_end_date}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Actual Start Date
            </label>
            <input
              type="date"
              value={actualStart}
              onChange={(e) => setActualStart(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Actual End Date
            </label>
            <input
              type="date"
              value={actualEnd}
              onChange={(e) => setActualEnd(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={savingDates}
              className="w-full py-1.5 px-3 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingDates ? 'Saving...' : 'Update Dates'}
            </button>
          </div>
        </form>
      </section>

      {/* Main 7-Stage Pipeline Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: 7-Stage Vertical Timeline */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-bold text-slate-900">
              {totalStagesCount}-Stage Audit Workflow Pipeline
            </h2>
            <p className="text-xs text-slate-500">
              Click any stage to inspect checklist procedures and update progress
            </p>
          </div>

          <div className="divide-y divide-slate-200 max-h-[760px] overflow-y-auto">
            {stages.map((st) => {
              const isSelected = st.stage_number === selectedStageNum;
              const isCurrent = st.stage_number === engagement.current_stage_number && !isCompleted;
              const doneChecklist = st.checklists.filter((c) => c.is_completed > 0).length;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStageNum(st.stage_number)}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/80'
                      : isCurrent
                      ? 'bg-slate-50'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="mt-0.5">{getStageTimelineIcon(st)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold truncate ${
                          isSelected ? 'text-blue-900' : 'text-slate-900'
                        }`}
                      >
                        {st.stage_number}. {st.stage_title}
                      </span>
                      <StageStatusBadge status={st.status} />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                      <span>
                        Checklist: {doneChecklist}/{st.checklists.length}
                      </span>
                      <span>
                        {st.completion_date ? `Done ${st.completion_date}` : isCurrent ? 'Current Stage' : ''}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active Stage Inspector */}
        <div className="lg:col-span-7 space-y-5">
          {activeStage && (
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-mono font-semibold text-blue-700">
                    STAGE {activeStage.stage_number} OF {totalStagesCount}
                  </div>
                  <h2 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                    {activeStage.stage_title}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    {activeStage.stage_description}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StageStatusBadge status={activeStage.status} />
                  {activeStage.status !== 'Completed' && (
                    <button
                      type="button"
                      disabled={savingStage}
                      onClick={handleQuickCompleteStage}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Stage Complete
                    </button>
                  )}
                </div>
              </div>

              {/* Stage Update Controls */}
              <form onSubmit={handleSaveStage} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {activeStage.stage_number === 1 && (
                  <div className="sm:col-span-3 p-3 rounded border border-blue-200 bg-blue-50/50 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-slate-900">
                        Document Received Date
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Record the date client audit documents were received for this engagement.
                      </div>
                    </div>
                    <input
                      type="date"
                      value={docReceivedDate}
                      onChange={(e) => setDocReceivedDate(e.target.value)}
                      aria-label="Document Received Date"
                      className="px-3 py-1.5 border border-slate-300 rounded font-mono bg-white text-slate-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Stage Status
                  </label>
                  <select
                    value={stageStatus}
                    onChange={(e) => setStageStatus(e.target.value as StageStatus)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Pending / On Hold">Pending / On Hold</option>
                    <option value="Query Raised">Query Raised</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Assigned Person
                  </label>
                  <select
                    value={stageAssignedUser}
                    onChange={(e) => setStageAssignedUser(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded bg-white"
                  >
                    <option value="">-- Unassigned --</option>
                    {staff.length > 0 ? (
                      staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.full_name} ({s.role_name})
                        </option>
                      ))
                    ) : (
                      <>
                        <option value={user.id}>
                          {user.full_name} ({user.role_name})
                        </option>
                        {activeStage.assigned_user_id &&
                          activeStage.assigned_user_id !== user.id && (
                            <option value={activeStage.assigned_user_id}>
                              {activeStage.assigned_user_name || `User #${activeStage.assigned_user_id}`}
                            </option>
                          )}
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Completion Date
                  </label>
                  <input
                    type="date"
                    value={stageCompletionDate}
                    onChange={(e) => setStageCompletionDate(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded font-mono bg-white"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Stage Working Remarks
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={stageRemarks}
                      onChange={(e) => setStageRemarks(e.target.value)}
                      placeholder="Add stage progress notes, voucher references, or review sign-off..."
                      className="flex-1 px-3 py-2 border border-slate-300 rounded bg-white"
                    />
                    <button
                      type="submit"
                      disabled={savingStage}
                      className="px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {savingStage ? 'Saving...' : 'Save Stage'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Procedural Checklist */}
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-xs font-bold text-slate-900 mb-2.5">
                  Procedural Checklist (
                  {activeStage.checklists.filter((c) => c.is_completed > 0).length}/
                  {activeStage.checklists.length} completed)
                </h3>
                <div className="space-y-2">
                  {activeStage.checklists.map((item) => {
                    const isOptionalAbot =
                      activeStage.stage_number === 7 &&
                      item.procedure_text.toLowerCase().includes('abot');
                    const isDone = item.is_completed === 1;
                    const isNA = item.is_completed === 2;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-3 p-2.5 rounded border text-xs transition-colors ${
                          isDone
                            ? 'bg-emerald-50/40 border-emerald-200 text-slate-600'
                            : isNA
                            ? 'bg-slate-100 border-slate-300 text-slate-500'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <label className="flex items-start gap-2.5 flex-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isDone}
                            disabled={isNA}
                            onChange={() =>
                              handleSetChecklistState(item.id, isDone ? 0 : 1)
                            }
                            className="mt-0.5"
                          />
                          <span
                            className={
                              isDone || isNA ? 'line-through text-slate-500' : 'font-medium'
                            }
                          >
                            {item.procedure_text}
                          </span>
                        </label>

                        <div className="flex items-center gap-2 shrink-0">
                          {isNA && (
                            <span className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[11px] font-mono font-semibold text-slate-600">
                              N/A
                            </span>
                          )}
                          {item.completed_by_name && (isDone || isNA) && (
                            <span className="text-[11px] font-mono text-emerald-700">
                              ✓ {item.completed_by_name}
                            </span>
                          )}
                          {isOptionalAbot && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSetChecklistState(item.id, isNA ? 0 : 2)
                              }
                              className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                                isNA
                                  ? 'border-blue-300 bg-white text-blue-700 hover:bg-blue-50'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {isNA ? 'Set Applicable' : 'Mark N/A'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Issues / Queries Raised on Stage */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-bold text-slate-900">
                    Stage Queries &amp; Issues ({stageIssues.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowIssueForm((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Raise Query / Flag Delay
                  </button>
                </div>

                {showIssueForm && (
                  <form
                    onSubmit={handleRaiseIssue}
                    className="mb-3 p-3.5 rounded border border-red-200 bg-red-50/40 space-y-2.5 text-xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={issueTitle}
                        onChange={(e) => setIssueTitle(e.target.value)}
                        placeholder="Query or issue title..."
                        className="sm:col-span-2 px-3 py-1.5 border border-slate-300 rounded bg-white"
                      />
                      <select
                        value={issueSeverity}
                        onChange={(e) =>
                          setIssueSeverity(
                            e.target.value as 'Low' | 'Medium' | 'High' | 'Critical'
                          )
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="Low">Low Severity</option>
                        <option value="Medium">Medium Severity</option>
                        <option value="High">High Severity</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={issueDesc}
                      onChange={(e) => setIssueDesc(e.target.value)}
                      placeholder="Describe missing documents, unexplained variances, or client delay..."
                      className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowIssueForm(false)}
                        className="px-3 py-1 rounded border border-slate-300 bg-white font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1 rounded bg-red-700 text-white font-semibold cursor-pointer"
                      >
                        Submit Issue
                      </button>
                    </div>
                  </form>
                )}

                {stageIssues.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No queries or issues flagged for Stage {activeStage.stage_number}.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {stageIssues.map((iss) => (
                      <div
                        key={iss.id}
                        className={`p-3 rounded border text-xs ${
                          iss.status === 'Resolved'
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-red-50/40 border-red-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900">
                              [{iss.severity}] {iss.title}
                            </div>
                            <div className="text-slate-600 mt-0.5">{iss.description}</div>
                            <div className="text-[11px] font-mono text-slate-500 mt-1">
                              Raised by {iss.raised_by_name} · {iss.created_at} · Status: {iss.status}
                            </div>
                          </div>
                          {iss.status !== 'Resolved' && (
                            <button
                              type="button"
                              onClick={() => handleResolveIssue(iss.id)}
                              className="px-2.5 py-1 rounded border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-700 font-semibold cursor-pointer shrink-0"
                            >
                              Mark Resolved
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Supporting Document Attachments */}
              <div className="pt-4 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2.5">
                  <h3 className="text-xs font-bold text-slate-900">
                    Supporting Working Papers &amp; Attachments ({stageAttachments.length})
                  </h3>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Document
                    <input type="file" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>

                {stageAttachments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No supporting files uploaded for this stage yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded">
                    {stageAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                          <div className="truncate">
                            <div className="font-medium text-slate-900 truncate">
                              {att.original_name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {(att.file_size / 1024).toFixed(1)} KB · {att.uploaded_by_name}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            downloadProtectedFile(
                              `/api/attachments/${att.id}/download`,
                              att.original_name
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Bottom: Remarks & Chronological Engagement Timeline */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Engagement Remarks &amp; Review Comments
            </h2>
          </div>

          <form onSubmit={handleAddRemark} className="space-y-2.5 text-xs">
            <div className="flex gap-2">
              <select
                value={newRemarkType}
                onChange={(e) =>
                  setNewRemarkType(
                    e.target.value as
                      | 'General'
                      | 'Review Comment'
                      | 'Client Query'
                      | 'Resolution'
                  )
                }
                className="px-2.5 py-2 border border-slate-300 rounded bg-white"
              >
                <option value="General">General Remark</option>
                <option value="Review Comment">Review Comment</option>
                <option value="Client Query">Client Query</option>
                <option value="Resolution">Resolution Note</option>
              </select>
              <input
                type="text"
                value={newRemarkText}
                onChange={(e) => setNewRemarkText(e.target.value)}
                placeholder={`Add note for Stage ${selectedStageNum}...`}
                className="flex-1 px-3 py-2 border border-slate-300 rounded bg-white"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
              >
                Post
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-200 max-h-64 overflow-y-auto">
            {remarks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No remarks added yet.</p>
            ) : (
              remarks.map((r) => (
                <div key={r.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {r.user_name}{' '}
                      <span className="font-normal text-slate-500">
                        ({r.remark_type}{r.stage_number ? ` · Stage ${r.stage_number}` : ''})
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{r.created_at}</span>
                  </div>
                  <p className="text-slate-700 mt-1">{r.remark_text}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-md p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            Chronological Audit Trail &amp; Activity Timeline
          </h2>
          <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
            {timeline.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No activity history recorded.</p>
            ) : (
              timeline.map((log) => (
                <div key={log.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {log.action_type}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {log.created_at}
                    </span>
                  </div>
                  <div className="text-slate-700 mt-0.5">
                    <span className="font-medium text-blue-800">{log.user_name}</span> —{' '}
                    {log.description}
                  </div>
                  {log.remarks && (
                    <p className="text-[11px] text-slate-500 mt-0.5">{log.remarks}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Final Closure Confirmation Modal */}
      {showCompleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Confirm Final Audit Completion
            </h3>
            <p className="text-slate-600 leading-relaxed">
              All {totalStagesCount} audit stages for <strong>{engagement.company_name}</strong> are completed. Confirming closure will mark the engagement as <strong>Completed</strong>, remove all overdue/carry-forward flags, and lock the historical record.
            </p>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Actual Completion Date
              </label>
              <input
                type="date"
                value={finalCompletionDate}
                onChange={(e) => setFinalCompletionDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Partner / Closure Sign-Off Notes
              </label>
              <textarea
                rows={2}
                value={finalClosureNotes}
                onChange={(e) => setFinalClosureNotes(e.target.value)}
                placeholder="Final statutory lodgment & XBRL delivery verified..."
                className="w-full px-3 py-2 border border-slate-300 rounded"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCompleteModal(false)}
                className="px-3.5 py-1.5 rounded border border-slate-300 bg-white font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmCompletion}
                className="px-4 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
              >
                Confirm &amp; Close Audit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
