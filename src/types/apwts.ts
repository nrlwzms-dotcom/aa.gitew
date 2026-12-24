export type RoleCode = 'admin' | 'assistant' | 'reviewer' | 'partner';

export type EngagementStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Under Review'
  | 'Pending Client Response'
  | 'Completed';

export type StageStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Pending / On Hold'
  | 'Query Raised';

export interface UserAccount {
  id: number;
  staff_id: string;
  full_name: string;
  email: string;
  contact_number: string;
  position: string;
  role_code: RoleCode;
  role_name: string;
  account_status: 'Active' | 'Inactive';
  must_change_password?: boolean;
  created_at: string;
}

export interface StaffWorkload extends UserAccount {
  total_assignments: number;
  completed_assignments: number;
  ongoing_assignments: number;
  overdue_assignments: number;
  completion_rate: number;
}

export interface Company {
  id: number;
  company_code: string;
  company_name: string;
  registration_number: string;
  address: string;
  contact_person: string;
  contact_designation: string;
  contact_number: string;
  fax_number: string;
  email: string;
  secretary_name: string;
  secretary_firm: string;
  secretary_contact: string;
  sst_number: string;
  tin_number: string;
  status: 'Active' | 'Inactive';
  general_remarks: string;
  is_sample: number;
  created_at: string;
  engagement_count?: number;
}

export interface AssignedAssistant {
  user_id: number;
  staff_id: string;
  full_name: string;
  email: string;
  assignment_role: 'Lead Assistant' | 'Assistant';
}

export interface AuditEngagement {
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
  trainee_name?: string;
  current_stage_number: number;
  current_stage_title: string;
  status: EngagementStatus;
  effective_status: EngagementStatus | 'Overdue';
  reviewer_id: number | null;
  reviewer_name: string | null;
  assistants: AssignedAssistant[];
  assistant_names: string;
  completed_stages: number;
  total_stages: number;
  progress_percentage: number;
  open_issues_count: number;
  is_overdue: boolean;
  days_overdue: number;
  days_remaining: number;
  months_overdue: number;
  is_carry_forward?: boolean;
  is_priority: boolean;
  remarks: string;
  is_sample: number;
  completed_confirmed_by_name?: string | null;
  completed_confirmed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StageChecklistItem {
  id: number;
  stage_progress_id: number;
  procedure_text: string;
  is_completed: number;
  completed_by: number | null;
  completed_by_name: string | null;
  completed_at: string | null;
}

export interface EngagementStageProgress {
  id: number;
  engagement_id: number;
  stage_number: number;
  stage_title: string;
  stage_description: string;
  status: StageStatus;
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  completion_date: string | null;
  remarks: string;
  updated_at: string;
  checklists: StageChecklistItem[];
}

export interface AuditRemark {
  id: number;
  engagement_id: number;
  stage_number: number | null;
  user_id: number;
  user_name: string;
  role_name: string;
  remark_text: string;
  remark_type: 'General' | 'Review Comment' | 'Client Query' | 'Resolution';
  created_at: string;
}

export interface AuditIssue {
  id: number;
  engagement_id: number;
  stage_number: number;
  stage_title?: string;
  raised_by: number;
  raised_by_name: string;
  title: string;
  description: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Open' | 'Amendment Required' | 'Resolved';
  resolution_notes: string;
  resolved_by_name: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface AuditAttachment {
  id: number;
  engagement_id: number;
  stage_number: number;
  uploaded_by: number;
  uploaded_by_name: string;
  original_name: string;
  stored_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export interface ActivityLogItem {
  id: number;
  engagement_id: number | null;
  company_id: number | null;
  company_name: string | null;
  financial_year_ended: string | null;
  user_id: number;
  user_name: string;
  role_name: string;
  action_type: string;
  previous_stage: number | null;
  new_stage: number | null;
  description: string;
  remarks: string;
  created_at: string;
}

export interface DashboardData {
  reference_date: string;
  period: {
    year: number;
    start_month: number;
    end_month: number;
    quarter: number;
    months: string[];
  };
  quarterly_planning: AuditEngagement[];
  kpis: {
    total_companies: number;
    total_active_engagements: number;
    completed_engagements: number;
    pending_engagements: number;
    overdue_engagements: number;
    total_estimated_fees: number;
  };
  status_distribution: Record<string, number>;
  stage_distribution: Array<{
    stage_number: number;
    title: string;
    count: number;
  }>;
  assistant_workload: StaffWorkload[];
  priority_jobs: AuditEngagement[];
  recent_activities: ActivityLogItem[];
  monthly_overview: AuditEngagement[];
}

export interface ExcelImportLog {
  id: number;
  uploaded_by_name: string;
  filename: string;
  total_rows: number;
  imported_count: number;
  updated_count: number;
  duplicate_count: number;
  failed_count: number;
  mode: string;
  created_at: string;
}

export interface DeadlineNotificationItem {
  id: number;
  engagement_code: string;
  company_name: string;
  financial_year_ended: string;
  planned_start_date: string;
  planned_end_date: string;
  days_remaining: number;
  days_overdue: number;
  current_stage_number: number;
  current_stage_title: string;
  status: EngagementStatus;
  assistant_names: string;
  reviewer_name: string | null;
  message: string;
}

export interface NotificationsResponse {
  reference_date: string;
  due_soon: DeadlineNotificationItem[];
  overdue: DeadlineNotificationItem[];
  due_soon_count: number;
  overdue_count: number;
}

export interface ReportSummary {
  remaining_tasks: number;
  total_tasks: number;
  completed_tasks: number;
  remaining_engagements: number;
  total_engagements: number;
  completed_engagements: number;
}
