import db, { diffDays, diffMonths, getReferenceDateISO } from './db.ts';
import { AUDIT_STAGES } from './stages.ts';
import type {
  AssignedAssistant,
  AuditEngagement,
  DeadlineNotificationItem,
  EngagementStatus,
  NotificationsResponse,
  RoleCode,
  StaffWorkload,
} from '../src/types/apwts.ts';

interface RawEngagementRow {
  id: number;
  engagement_code: string;
  company_id: number;
  company_code: string;
  company_name: string;
  registration_number: string;
  financial_year_ended: string;
  estimated_audit_fees: number;
  planned_start_date: string;
  planned_end_date: string;
  actual_start_date: string | null;
  actual_end_date: string | null;
  document_received_date: string | null;
  trainee_name: string;
  current_stage_number: number;
  current_stage_title: string;
  status: EngagementStatus;
  reviewer_id: number | null;
  reviewer_name: string | null;
  remarks: string;
  is_sample: number;
  completed_confirmed_by_name: string | null;
  completed_confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  completed_stages: number;
  open_issues_count: number;
}

export function fetchEnrichedEngagements(options?: {
  search?: string;
  month?: number | null;
  startMonth?: number | null;
  endMonth?: number | null;
  startYear?: number | null;
  endYear?: number | null;
  months?: string[] | null;
  year?: number | null;
  assistantId?: number | null;
  companyId?: number | null;
  stage?: number | null;
  status?: string | null;
  onlyAssignedToUserId?: number | null;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}): AuditEngagement[] {
  const refDate = getReferenceDateISO();
  const totalStagesCount = AUDIT_STAGES.length;

  const rows = db
    .prepare(
      `
      SELECT e.id, e.engagement_code, e.company_id, c.company_code, c.company_name,
             c.registration_number, e.financial_year_ended, e.estimated_audit_fees,
             e.planned_start_date, e.planned_end_date, e.actual_start_date, e.actual_end_date,
             e.document_received_date, e.trainee_name,
             e.current_stage_number, st.title as current_stage_title, e.status,
             e.reviewer_id, rev.full_name as reviewer_name, e.remarks, e.is_sample,
             conf.full_name as completed_confirmed_by_name, e.completed_confirmed_at,
             e.created_at, e.updated_at,
             (SELECT COUNT(*) FROM engagement_stage_progress esp
              WHERE esp.engagement_id = e.id AND esp.status = 'Completed') as completed_stages,
             (SELECT COUNT(*) FROM audit_issues ai
              WHERE ai.engagement_id = e.id AND ai.status != 'Resolved') as open_issues_count
      FROM audit_engagements e
      JOIN companies c ON c.id = e.company_id
      JOIN audit_stages st ON st.stage_number = e.current_stage_number
      LEFT JOIN users rev ON rev.id = e.reviewer_id
      LEFT JOIN users conf ON conf.id = e.completed_confirmed_by
    `
    )
    .all() as RawEngagementRow[];

  const assignmentRows = db
    .prepare(
      `
      SELECT aa.engagement_id, aa.user_id, aa.assignment_role,
             u.staff_id, u.full_name, u.email
      FROM audit_assignments aa
      JOIN users u ON u.id = aa.user_id
      ORDER BY CASE WHEN aa.assignment_role = 'Lead Assistant' THEN 0 ELSE 1 END, u.full_name
    `
    )
    .all() as Array<{
    engagement_id: number;
    user_id: number;
    assignment_role: 'Lead Assistant' | 'Assistant';
    staff_id: string;
    full_name: string;
    email: string;
  }>;

  const assignmentsByEng = new Map<number, AssignedAssistant[]>();
  for (const a of assignmentRows) {
    const arr = assignmentsByEng.get(a.engagement_id) || [];
    arr.push({
      user_id: a.user_id,
      staff_id: a.staff_id,
      full_name: a.full_name,
      email: a.email,
      assignment_role: a.assignment_role,
    });
    assignmentsByEng.set(a.engagement_id, arr);
  }

  let viewMonthStart: string | null = null;
  let viewMonthEnd: string | null = null;
  const selectedMonthRanges: Array<{ start: string; end: string }> = [];

  if (options?.months && options.months.length > 0) {
    const sorted = [...new Set(options.months)]
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
      .sort();
    for (const ym of sorted) {
      const [yy, mm] = ym.split('-').map(Number);
      const lastDay = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      selectedMonthRanges.push({
        start: `${yy}-${String(mm).padStart(2, '0')}-01`,
        end: `${yy}-${String(mm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
      });
    }
    if (selectedMonthRanges.length > 0) {
      viewMonthStart = selectedMonthRanges[0].start;
      viewMonthEnd = selectedMonthRanges[selectedMonthRanges.length - 1].end;
    }
  } else if (
    (options?.startYear || options?.year) &&
    options?.startMonth &&
    options?.endMonth
  ) {
    const sy = options.startYear || options.year!;
    const ey = options.endYear || options.year!;
    const sm = options.startMonth;
    const em = options.endMonth;
    const lastDay = new Date(Date.UTC(ey, em, 0)).getUTCDate();
    viewMonthStart = `${sy}-${String(sm).padStart(2, '0')}-01`;
    viewMonthEnd = `${ey}-${String(em).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  } else if (options?.year && options?.month) {
    const y = options.year;
    const m = options.month;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    viewMonthStart = `${y}-${String(m).padStart(2, '0')}-01`;
    viewMonthEnd = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  } else if (options?.year && !options?.month) {
    viewMonthStart = `${options.year}-01-01`;
    viewMonthEnd = `${options.year}-12-31`;
  }

  let enriched: AuditEngagement[] = rows.map((r) => {
    const assistants = assignmentsByEng.get(r.id) || [];
    const trainee = (r.trainee_name ?? 'trainee').trim();
    const baseNames = assistants.map((a) => a.full_name).join(', ');
    const assistantNames = baseNames
      ? trainee
        ? `${baseNames}, ${trainee}`
        : baseNames
      : 'Unassigned';
    const isCompleted = r.status === 'Completed';
    const isOverdue = !isCompleted && r.planned_end_date < refDate;
    const daysOverdue = isOverdue ? Math.max(1, diffDays(r.planned_end_date, refDate)) : 0;
    const daysRemaining = isCompleted ? 0 : diffDays(refDate, r.planned_end_date);

    let isCarryForward = false;
    let monthsOverdue = isOverdue ? Math.max(1, diffMonths(r.planned_end_date, refDate)) : 0;

    if (
      viewMonthStart &&
      (selectedMonthRanges.length > 0 || options?.month || options?.startMonth)
    ) {
      if (!isCompleted && r.planned_end_date < viewMonthStart) {
        isCarryForward = true;
        monthsOverdue = Math.max(1, diffMonths(r.planned_end_date, viewMonthStart));
      }
    }

    const effectiveStatus = isOverdue ? 'Overdue' : r.status;
    const progressPct = Math.round((r.completed_stages / totalStagesCount) * 100);

    return {
      ...r,
      assistants,
      assistant_names: assistantNames,
      total_stages: totalStagesCount,
      effective_status: effectiveStatus,
      progress_percentage: progressPct,
      is_overdue: isOverdue,
      days_overdue: daysOverdue,
      days_remaining: daysRemaining,
      months_overdue: monthsOverdue,
      is_carry_forward: isCarryForward,
      is_priority: isOverdue || isCarryForward,
    };
  });

  if (options?.onlyAssignedToUserId) {
    const uid = options.onlyAssignedToUserId;
    enriched = enriched.filter((e) =>
      e.assistants.some((a) => a.user_id === uid)
    );
  }

  if (selectedMonthRanges.length > 0 && viewMonthStart) {
    enriched = enriched.filter((e) => {
      const overlapsAnySelected = selectedMonthRanges.some(
        (r) => e.planned_start_date <= r.end && e.planned_end_date >= r.start
      );
      const carryForward =
        e.status !== 'Completed' && e.planned_end_date < viewMonthStart!;
      return overlapsAnySelected || carryForward;
    });
  } else if (viewMonthStart && viewMonthEnd) {
    if (options?.month || (options?.startMonth && options?.endMonth)) {
      enriched = enriched.filter((e) => {
        const plannedInWindow =
          e.planned_start_date <= viewMonthEnd! && e.planned_end_date >= viewMonthStart!;
        const carryForward =
          e.status !== 'Completed' && e.planned_end_date < viewMonthStart!;
        return plannedInWindow || carryForward;
      });
    } else {
      enriched = enriched.filter((e) => {
        const inYear =
          e.planned_start_date <= viewMonthEnd! && e.planned_end_date >= viewMonthStart!;
        const carryForward =
          e.status !== 'Completed' && e.planned_end_date < viewMonthStart!;
        return inYear || carryForward;
      });
    }
  }

  if (options?.assistantId) {
    enriched = enriched.filter(
      (e) =>
        e.assistants.some((a) => a.user_id === options.assistantId) ||
        e.reviewer_id === options.assistantId
    );
  }

  if (options?.companyId) {
    enriched = enriched.filter((e) => e.company_id === options.companyId);
  }

  if (options?.stage) {
    enriched = enriched.filter((e) => e.current_stage_number === options.stage);
  }

  if (options?.status && options.status !== 'All') {
    if (options.status === 'Overdue') {
      enriched = enriched.filter((e) => e.is_overdue);
    } else {
      enriched = enriched.filter((e) => e.status === options.status);
    }
  }

  if (options?.search && options.search.trim() !== '') {
    const q = options.search.trim().toLowerCase();
    enriched = enriched.filter(
      (e) =>
        e.company_name.toLowerCase().includes(q) ||
        e.registration_number.toLowerCase().includes(q) ||
        e.engagement_code.toLowerCase().includes(q) ||
        e.financial_year_ended.toLowerCase().includes(q) ||
        e.assistant_names.toLowerCase().includes(q) ||
        e.current_stage_title.toLowerCase().includes(q) ||
        e.effective_status.toLowerCase().includes(q)
    );
  }

  const sortBy = options?.sortBy || 'priority';
  const sortDir = options?.sortDir === 'desc' ? -1 : 1;

  enriched.sort((a, b) => {
    if (sortBy === 'priority') {
      const tierA = a.is_priority ? 0 : a.status === 'Completed' ? 2 : 1;
      const tierB = b.is_priority ? 0 : b.status === 'Completed' ? 2 : 1;
      if (tierA !== tierB) return tierA - tierB;
      if (a.is_priority && b.is_priority) {
        if (b.days_overdue !== a.days_overdue) return b.days_overdue - a.days_overdue;
        if (b.months_overdue !== a.months_overdue) return b.months_overdue - a.months_overdue;
      }
      return a.planned_end_date.localeCompare(b.planned_end_date);
    }
    if (sortBy === 'company_name') {
      return a.company_name.localeCompare(b.company_name) * sortDir;
    }
    if (sortBy === 'planned_start_date') {
      return a.planned_start_date.localeCompare(b.planned_start_date) * sortDir;
    }
    if (sortBy === 'planned_end_date') {
      return a.planned_end_date.localeCompare(b.planned_end_date) * sortDir;
    }
    if (sortBy === 'financial_year_ended') {
      return a.financial_year_ended.localeCompare(b.financial_year_ended) * sortDir;
    }
    if (sortBy === 'estimated_audit_fees') {
      return (a.estimated_audit_fees - b.estimated_audit_fees) * sortDir;
    }
    return a.id - b.id;
  });

  return enriched;
}

export function computeDeadlineNotifications(
  userId: number,
  roleCode: RoleCode
): NotificationsResponse {
  const refDate = getReferenceDateISO();
  const all = fetchEnrichedEngagements({ sortBy: 'planned_end_date', sortDir: 'asc' });

  const scoped = all.filter((e) => {
    if (e.status === 'Completed') return false;
    if (roleCode === 'assistant') {
      return e.assistants.some((a) => a.user_id === userId);
    }
    if (roleCode === 'reviewer') {
      return (
        e.reviewer_id === userId ||
        e.assistants.some((a) => a.user_id === userId) ||
        e.reviewer_id === null
      );
    }
    return true;
  });

  const toItem = (e: AuditEngagement): DeadlineNotificationItem => ({
    id: e.id,
    engagement_code: e.engagement_code,
    company_name: e.company_name,
    financial_year_ended: e.financial_year_ended,
    planned_start_date: e.planned_start_date,
    planned_end_date: e.planned_end_date,
    days_remaining: e.days_remaining,
    days_overdue: e.days_overdue,
    current_stage_number: e.current_stage_number,
    current_stage_title: e.current_stage_title,
    status: e.status,
    assistant_names: e.assistant_names,
    reviewer_name: e.reviewer_name,
    message:
      e.days_remaining < 0
        ? `Overdue by ${e.days_overdue} day(s) (Planned end: ${e.planned_end_date})`
        : e.days_remaining === 0
        ? `Due today (${e.planned_end_date})`
        : `${e.days_remaining} day(s) left before planned end date (${e.planned_end_date})`,
  });

  const dueSoon = scoped
    .filter((e) => e.days_remaining >= 0 && e.days_remaining <= 3)
    .sort((a, b) => a.days_remaining - b.days_remaining)
    .map(toItem);

  const overdue = scoped
    .filter((e) => e.days_remaining < 0)
    .sort((a, b) => b.days_overdue - a.days_overdue)
    .map(toItem);

  return {
    reference_date: refDate,
    due_soon: dueSoon,
    overdue,
    due_soon_count: dueSoon.length,
    overdue_count: overdue.length,
  };
}

export function computeStaffWorkloads(
  engagements?: AuditEngagement[]
): StaffWorkload[] {
  const allEng = engagements || fetchEnrichedEngagements();
  const staffRows = db
    .prepare(
      `
      SELECT u.id, u.staff_id, u.full_name, u.email, u.contact_number,
             u.position, r.code as role_code, r.name as role_name,
             u.account_status, u.created_at
      FROM users u
      JOIN roles r ON r.id = u.role_id
      ORDER BY r.id, u.full_name
    `
    )
    .all() as Array<Omit<StaffWorkload, 'total_assignments' | 'completed_assignments' | 'ongoing_assignments' | 'overdue_assignments' | 'completion_rate'>>;

  return staffRows.map((u) => {
    const assigned = allEng.filter(
      (e) =>
        e.assistants.some((a) => a.user_id === u.id) ||
        (u.role_code === 'reviewer' && e.reviewer_id === u.id)
    );
    const total = assigned.length;
    const completed = assigned.filter((e) => e.status === 'Completed').length;
    const overdue = assigned.filter((e) => e.is_overdue).length;
    const ongoing = assigned.filter((e) => e.status !== 'Completed').length;
    const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      ...u,
      total_assignments: total,
      completed_assignments: completed,
      ongoing_assignments: ongoing,
      overdue_assignments: overdue,
      completion_rate: completionRate,
    };
  });
}

export function logActivity(params: {
  engagementId?: number | null;
  companyId?: number | null;
  userId: number;
  actionType: string;
  previousStage?: number | null;
  newStage?: number | null;
  description: string;
  remarks?: string;
}): void {
  db.prepare(
    `
    INSERT INTO activity_logs (
      engagement_id, company_id, user_id, action_type,
      previous_stage, new_stage, description, remarks
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `
  ).run(
    params.engagementId ?? null,
    params.companyId ?? null,
    params.userId,
    params.actionType,
    params.previousStage ?? null,
    params.newStage ?? null,
    params.description,
    params.remarks ?? ''
  );
}
