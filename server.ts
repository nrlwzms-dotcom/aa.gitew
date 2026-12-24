import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import db, {
  UPLOADS_DIR,
  createDefaultStageRecordsForEngagement,
  getReferenceDateISO,
  initDatabase,
} from './server/db.ts';
import {
  type AuthenticatedRequest,
  getUserById,
  requireAuth,
  requireRole,
  signToken,
} from './server/auth.ts';
import {
  computeDeadlineNotifications,
  computeStaffWorkloads,
  fetchEnrichedEngagements,
  logActivity,
} from './server/queries.ts';
import {
  buildPlanningTemplateBuffer,
  buildReportWorkbookBuffer,
  executeValidatedImport,
  parseSpreadsheetBuffer,
  validateMappedRows,
} from './server/excel.ts';
import { AUDIT_STAGES } from './server/stages.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '15mb' }));
app.use(cookieParser());

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const diskUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${safeName}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
});

// ==================== AUTHENTICATION ====================

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const userRow = db
    .prepare(
      `
      SELECT u.*, r.code as role_code, r.name as role_name
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE LOWER(u.email) = LOWER(?)
    `
    )
    .get(String(email).trim()) as
    | {
        id: number;
        staff_id: string;
        full_name: string;
        email: string;
        password_hash: string;
        position: string;
      role_code: string;
      role_name: string;
      account_status: string;
      must_change_password: number;
    }
    | undefined;

  if (!userRow || !bcrypt.compareSync(String(password), userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }

  if (userRow.account_status !== 'Active') {
    res.status(403).json({ error: 'This staff account has been deactivated. Contact Admin.' });
    return;
  }

  const token = signToken(userRow.id);
  res.cookie('apwts_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  if (!userRow.must_change_password) {
    logActivity({
      userId: userRow.id,
      actionType: 'User Login',
      description: `${userRow.full_name} signed into APWTS`,
    });
  }

  res.json({
    token,
    user: {
      id: userRow.id,
      staff_id: userRow.staff_id,
      full_name: userRow.full_name,
      email: userRow.email,
      position: userRow.position,
      role_code: userRow.role_code,
      role_name: userRow.role_name,
      account_status: userRow.account_status,
      must_change_password: Boolean(userRow.must_change_password),
    },
  });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const { current_password, new_password, confirm_password } = req.body || {};
  if (!current_password || !new_password) {
    res.status(400).json({ error: 'Current password and new password are required.' });
    return;
  }

  const newPassStr = String(new_password);
  if (newPassStr.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    return;
  }

  if (confirm_password !== undefined && newPassStr !== String(confirm_password)) {
    res.status(400).json({ error: 'New password and confirmation do not match.' });
    return;
  }

  if (newPassStr === 'aa1234') {
    res.status(400).json({ error: 'You cannot reuse the default password (aa1234).' });
    return;
  }

  const row = db
    .prepare('SELECT id, full_name, password_hash FROM users WHERE id = ?')
    .get(req.user!.id) as { id: number; full_name: string; password_hash: string } | undefined;

  if (!row || !bcrypt.compareSync(String(current_password), row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  if (bcrypt.compareSync(newPassStr, row.password_hash)) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const newHash = bcrypt.hashSync(newPassStr, 10);
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(
    newHash,
    row.id
  );

  logActivity({
    userId: row.id,
    actionType: 'Password Changed',
    description: `${row.full_name} updated initial password and entered APWTS`,
  });

  res.json({ user: getUserById(row.id) });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('apwts_token');
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

// ==================== STAGES & DASHBOARD ====================

app.get('/api/stages', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (_req, res) => {
  res.json({ stages: AUDIT_STAGES });
});

app.get('/api/notifications', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const notifications = computeDeadlineNotifications(req.user!.id, req.user!.role_code);
  res.json(notifications);
});

app.get('/api/dashboard', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const refDate = getReferenceDateISO();
  const [refY, refM] = refDate.split('-').map(Number);
  const year = req.query.year ? Number(req.query.year) : refY;
  const defaultQuarter = Math.floor((refM - 1) / 3) + 1;
  const quarter = req.query.quarter ? Math.min(4, Math.max(1, Number(req.query.quarter))) : defaultQuarter;
  const startMonth = req.query.startMonth ? Number(req.query.startMonth) : (quarter - 1) * 3 + 1;
  const endMonth = req.query.endMonth ? Number(req.query.endMonth) : startMonth + 2;
  const startYear = req.query.startYear ? Number(req.query.startYear) : year;
  const endYear = req.query.endYear ? Number(req.query.endYear) : year;
  const month = req.query.month ? Number(req.query.month) : refM;
  const search = req.query.search ? String(req.query.search) : '';
  const assistantId = req.query.assistantId ? Number(req.query.assistantId) : null;
  const stage = req.query.stage ? Number(req.query.stage) : null;
  const status = req.query.status ? String(req.query.status) : null;
  const sortBy = req.query.sortBy ? String(req.query.sortBy) : 'priority';
  const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

  const rawMonths = req.query.months ? String(req.query.months) : '';
  const parsedMonths = rawMonths
    ? rawMonths
        .split(',')
        .map((m) => m.trim())
        .filter((m) => /^\d{4}-\d{2}$/.test(m))
    : [];

  const isAssistant = req.user?.role_code === 'assistant';
  const allEngagements = fetchEnrichedEngagements(
    isAssistant ? { onlyAssignedToUserId: req.user!.id } : undefined
  );
  const firmEngagements = fetchEnrichedEngagements();

  const totalCompaniesRow = db
    .prepare("SELECT COUNT(*) as cnt FROM companies WHERE status = 'Active'")
    .get() as { cnt: number };

  const activeCount = allEngagements.filter((e) => e.status !== 'Completed').length;
  const completedCount = allEngagements.filter((e) => e.status === 'Completed').length;
  const pendingCount = allEngagements.filter((e) =>
    ['Not Started', 'Pending Client Response', 'Under Review'].includes(e.status)
  ).length;
  const overdueCount = allEngagements.filter((e) => e.is_overdue).length;
  const totalFees = allEngagements.reduce((sum, e) => sum + (e.estimated_audit_fees || 0), 0);

  const statusDistribution: Record<string, number> = {
    'Not Started': 0,
    'In Progress': 0,
    'Under Review': 0,
    'Pending Client Response': 0,
    Completed: 0,
    Overdue: 0,
  };
  for (const e of allEngagements) {
    if (e.is_overdue) {
      statusDistribution.Overdue++;
    } else if (statusDistribution[e.status] !== undefined) {
      statusDistribution[e.status]++;
    }
  }

  const stageDistribution = AUDIT_STAGES.map((st) => ({
    stage_number: st.stage_number,
    title: st.title,
    count: allEngagements.filter(
      (e) => e.current_stage_number === st.stage_number && e.status !== 'Completed'
    ).length,
  }));

  const assistantWorkload = computeStaffWorkloads(firmEngagements).filter(
    (s) => s.role_code === 'assistant'
  );

  const priorityJobs = allEngagements
    .filter((e) => e.is_overdue)
    .sort((a, b) => b.days_overdue - a.days_overdue);

  const monthlyOverview = fetchEnrichedEngagements({
    month,
    year,
    onlyAssignedToUserId: isAssistant ? req.user!.id : null,
    sortBy: 'priority',
  });

  const quarterlyPlanning = fetchEnrichedEngagements(
    parsedMonths.length > 0
      ? {
          months: parsedMonths,
          search,
          assistantId,
          stage,
          status,
          onlyAssignedToUserId: isAssistant ? req.user!.id : null,
          sortBy,
          sortDir,
        }
      : {
          startYear,
          endYear,
          startMonth,
          endMonth,
          year,
          search,
          assistantId,
          stage,
          status,
          onlyAssignedToUserId: isAssistant ? req.user!.id : null,
          sortBy,
          sortDir,
        }
  );

  const recentActivities = db
    .prepare(
      `
      SELECT al.id, al.engagement_id, al.company_id, c.company_name,
             ae.financial_year_ended, al.user_id, u.full_name as user_name,
             r.name as role_name, al.action_type, al.previous_stage,
             al.new_stage, al.description, al.remarks, al.created_at
      FROM activity_logs al
      JOIN users u ON u.id = al.user_id
      JOIN roles r ON r.id = u.role_id
      LEFT JOIN companies c ON c.id = al.company_id
      LEFT JOIN audit_engagements ae ON ae.id = al.engagement_id
      ORDER BY al.id DESC
      LIMIT 15
    `
    )
    .all();

  res.json({
    reference_date: refDate,
    period: {
      year,
      start_month: startMonth,
      end_month: endMonth,
      quarter,
      months: parsedMonths,
    },
    quarterly_planning: quarterlyPlanning,
    kpis: {
      total_companies: totalCompaniesRow.cnt,
      total_active_engagements: activeCount,
      completed_engagements: completedCount,
      pending_engagements: pendingCount,
      overdue_engagements: overdueCount,
      total_estimated_fees: totalFees,
    },
    status_distribution: statusDistribution,
    stage_distribution: stageDistribution,
    assistant_workload: assistantWorkload,
    priority_jobs: priorityJobs,
    recent_activities: recentActivities,
    monthly_overview: monthlyOverview,
  });
});

// ==================== AUDIT PLANNING & ENGAGEMENTS ====================

app.get('/api/engagements', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const month = req.query.month ? Number(req.query.month) : null;
  const year = req.query.year ? Number(req.query.year) : null;
  const assistantId = req.query.assistantId ? Number(req.query.assistantId) : null;
  const companyId = req.query.companyId ? Number(req.query.companyId) : null;
  const stage = req.query.stage ? Number(req.query.stage) : null;
  const status = req.query.status ? String(req.query.status) : null;
  const search = req.query.search ? String(req.query.search) : '';
  const sortBy = req.query.sortBy ? String(req.query.sortBy) : 'priority';
  const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';
  const scopeMine = req.query.mine === 'true' || req.user?.role_code === 'assistant';

  const list = fetchEnrichedEngagements({
    month,
    year,
    assistantId,
    companyId,
    stage,
    status,
    search,
    sortBy,
    sortDir,
    onlyAssignedToUserId: scopeMine && req.user?.role_code === 'assistant' ? req.user.id : null,
  });

  res.json({
    reference_date: getReferenceDateISO(),
    engagements: list,
  });
});

app.post(
  '/api/engagements',
  requireAuth,
  requireRole(['partner']),
  (req: AuthenticatedRequest, res) => {
    const {
      company_id,
      financial_year_ended,
      estimated_audit_fees,
      planned_start_date,
      planned_end_date,
      actual_start_date,
      actual_end_date,
      document_received_date,
      trainee_name,
      current_stage_number,
      status,
      reviewer_id,
      assistant_ids,
      remarks,
    } = req.body || {};

    if (!company_id || !financial_year_ended || !planned_start_date || !planned_end_date) {
      res.status(400).json({
        error: 'Company, Financial Year Ended, Planned Start Date, and Planned End Date are required.',
      });
      return;
    }

    if (planned_end_date < planned_start_date) {
      res.status(400).json({ error: 'Planned End Date cannot be earlier than Planned Start Date.' });
      return;
    }

    const dup = db
      .prepare('SELECT id FROM audit_engagements WHERE company_id = ? AND financial_year_ended = ?')
      .get(Number(company_id), String(financial_year_ended));
    if (dup) {
      res.status(409).json({
        error: 'An audit engagement already exists for this Company and Financial Year Ended.',
      });
      return;
    }

    const stageNum = Math.min(AUDIT_STAGES.length, Math.max(1, Number(current_stage_number || 1)));
    const engStatus = status || 'Not Started';
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM audit_engagements').get() as { cnt: number };
    const code = `ENG-${String(planned_start_date).slice(0, 4)}-${String(countRow.cnt + 101).padStart(3, '0')}`;
    const assistants: number[] = Array.isArray(assistant_ids)
      ? assistant_ids.map(Number).filter((n) => Number.isFinite(n))
      : [];

    let newId = 0;
    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `
          INSERT INTO audit_engagements (
            engagement_code, company_id, financial_year_ended, estimated_audit_fees,
            planned_start_date, planned_end_date, actual_start_date, actual_end_date,
            document_received_date, trainee_name,
            current_stage_number, status, reviewer_id, remarks, is_sample, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        `
        )
        .run(
          code,
          Number(company_id),
          String(financial_year_ended),
          Number(estimated_audit_fees || 0),
          String(planned_start_date),
          String(planned_end_date),
          actual_start_date || null,
          actual_end_date || null,
          document_received_date || null,
          trainee_name !== undefined ? String(trainee_name).trim() : 'trainee',
          stageNum,
          engStatus,
          reviewer_id ? Number(reviewer_id) : null,
          String(remarks || ''),
          req.user!.id
        );
      newId = Number(info.lastInsertRowid);

      const insAssign = db.prepare(
        'INSERT OR IGNORE INTO audit_assignments (engagement_id, user_id, assignment_role) VALUES (?, ?, ?)'
      );
      assistants.forEach((uid, idx) => {
        insAssign.run(newId, uid, idx === 0 ? 'Lead Assistant' : 'Assistant');
      });

      createDefaultStageRecordsForEngagement(
        newId,
        stageNum,
        engStatus,
        assistants[0] || null,
        reviewer_id ? Number(reviewer_id) : null,
        actual_end_date || null,
        req.user!.id
      );

      logActivity({
        engagementId: newId,
        companyId: Number(company_id),
        userId: req.user!.id,
        actionType: 'Engagement Created',
        newStage: stageNum,
        description: `Created audit engagement ${code} (FYE ${financial_year_ended})`,
        remarks: String(remarks || ''),
      });
    });

    tx();
    const created = fetchEnrichedEngagements().find((e) => e.id === newId);
    res.status(201).json({ engagement: created });
  }
);

app.get('/api/engagements/:id', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const all = fetchEnrichedEngagements();
  const engagement = all.find((e) => e.id === id);
  if (!engagement) {
    res.status(404).json({ error: 'Audit engagement not found.' });
    return;
  }

  if (
    req.user?.role_code === 'assistant' &&
    !engagement.assistants.some((a) => a.user_id === req.user!.id)
  ) {
    res.status(403).json({
      error: 'Access denied. Audit Assistants can only inspect their own assigned engagements.',
    });
    return;
  }

  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(engagement.company_id);

  const stageRows = db
    .prepare(
      `
      SELECT esp.*, ast.title as stage_title, ast.description as stage_description,
             u.full_name as assigned_user_name
      FROM engagement_stage_progress esp
      JOIN audit_stages ast ON ast.stage_number = esp.stage_number
      LEFT JOIN users u ON u.id = esp.assigned_user_id
      WHERE esp.engagement_id = ?
      ORDER BY esp.stage_number ASC
    `
    )
    .all(id) as Array<Record<string, unknown>>;

  const checklistRows = db
    .prepare(
      `
      SELECT sc.*, u.full_name as completed_by_name
      FROM stage_checklists sc
      JOIN engagement_stage_progress esp ON esp.id = sc.stage_progress_id
      LEFT JOIN users u ON u.id = sc.completed_by
      WHERE esp.engagement_id = ?
      ORDER BY sc.id ASC
    `
    )
    .all(id) as Array<Record<string, unknown>>;

  const checklistsByStageId = new Map<number, Array<Record<string, unknown>>>();
  for (const c of checklistRows) {
    const spId = Number(c.stage_progress_id);
    const arr = checklistsByStageId.get(spId) || [];
    arr.push(c);
    checklistsByStageId.set(spId, arr);
  }

  const stages = stageRows.map((sr) => ({
    ...sr,
    checklists: checklistsByStageId.get(Number(sr.id)) || [],
  }));

  const remarks = db
    .prepare(
      `
      SELECT ar.*, u.full_name as user_name, r.name as role_name
      FROM audit_remarks ar
      JOIN users u ON u.id = ar.user_id
      JOIN roles r ON r.id = u.role_id
      WHERE ar.engagement_id = ?
      ORDER BY ar.id DESC
    `
    )
    .all(id);

  const issues = db
    .prepare(
      `
      SELECT ai.*, ast.title as stage_title,
             rb.full_name as raised_by_name, resu.full_name as resolved_by_name
      FROM audit_issues ai
      JOIN audit_stages ast ON ast.stage_number = ai.stage_number
      JOIN users rb ON rb.id = ai.raised_by
      LEFT JOIN users resu ON resu.id = ai.resolved_by
      WHERE ai.engagement_id = ?
      ORDER BY ai.id DESC
    `
    )
    .all(id);

  const attachments = db
    .prepare(
      `
      SELECT aa.*, u.full_name as uploaded_by_name
      FROM audit_attachments aa
      JOIN users u ON u.id = aa.uploaded_by
      WHERE aa.engagement_id = ?
      ORDER BY aa.id DESC
    `
    )
    .all(id);

  const timeline = db
    .prepare(
      `
      SELECT al.*, u.full_name as user_name, r.name as role_name
      FROM activity_logs al
      JOIN users u ON u.id = al.user_id
      JOIN roles r ON r.id = u.role_id
      WHERE al.engagement_id = ?
      ORDER BY al.id DESC
    `
    )
    .all(id);

  res.json({
    engagement,
    company,
    stages,
    remarks,
    issues,
    attachments,
    timeline,
  });
});

app.put('/api/engagements/:id', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM audit_engagements WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Engagement not found.' });
    return;
  }

  const role = req.user!.role_code;
  const body = req.body || {};
  const isManager = role === 'partner';

  if (isManager && body.planned_start_date && body.planned_end_date && body.planned_end_date < body.planned_start_date) {
    res.status(400).json({ error: 'Planned End Date cannot be earlier than Planned Start Date.' });
    return;
  }

  const nextPlannedStart = isManager && body.planned_start_date ? String(body.planned_start_date) : String(existing.planned_start_date);
  const nextPlannedEnd = isManager && body.planned_end_date ? String(body.planned_end_date) : String(existing.planned_end_date);
  const nextFees = isManager && body.estimated_audit_fees !== undefined ? Number(body.estimated_audit_fees) : Number(existing.estimated_audit_fees);
  const nextActualStart = body.actual_start_date !== undefined ? (body.actual_start_date || null) : existing.actual_start_date;
  const nextActualEnd = body.actual_end_date !== undefined ? (body.actual_end_date || null) : existing.actual_end_date;
  const nextDocReceived = body.document_received_date !== undefined ? (body.document_received_date || null) : existing.document_received_date;
  const nextTrainee = isManager && body.trainee_name !== undefined ? String(body.trainee_name).trim() : String(existing.trainee_name ?? 'trainee');
  const nextStatus = body.status ? String(body.status) : String(existing.status);
  const nextStage = body.current_stage_number ? Math.min(AUDIT_STAGES.length, Math.max(1, Number(body.current_stage_number))) : Number(existing.current_stage_number);
  const nextReviewer = isManager && body.reviewer_id !== undefined ? (body.reviewer_id ? Number(body.reviewer_id) : null) : existing.reviewer_id;
  const nextRemarks = body.remarks !== undefined ? String(body.remarks) : String(existing.remarks || '');

  const tx = db.transaction(() => {
    db.prepare(
      `
      UPDATE audit_engagements
      SET planned_start_date = ?,
          planned_end_date = ?,
          estimated_audit_fees = ?,
          actual_start_date = ?,
          actual_end_date = ?,
          document_received_date = ?,
          trainee_name = ?,
          status = ?,
          current_stage_number = ?,
          reviewer_id = ?,
          remarks = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `
    ).run(
      nextPlannedStart,
      nextPlannedEnd,
      nextFees,
      nextActualStart,
      nextActualEnd,
      nextDocReceived,
      nextTrainee,
      nextStatus,
      nextStage,
      nextReviewer,
      nextRemarks,
      id
    );

    if (isManager && Array.isArray(body.assistant_ids)) {
      db.prepare('DELETE FROM audit_assignments WHERE engagement_id = ?').run(id);
      const ins = db.prepare(
        'INSERT OR IGNORE INTO audit_assignments (engagement_id, user_id, assignment_role) VALUES (?, ?, ?)'
      );
      body.assistant_ids.map(Number).filter(Number.isFinite).forEach((uid: number, idx: number) => {
        ins.run(id, uid, idx === 0 ? 'Lead Assistant' : 'Assistant');
      });
    }

    logActivity({
      engagementId: id,
      companyId: Number(existing.company_id),
      userId: req.user!.id,
      actionType: 'Planning Update',
      previousStage: Number(existing.current_stage_number),
      newStage: nextStage,
      description: `Updated engagement details (Status: ${nextStatus})`,
      remarks: nextRemarks,
    });
  });

  tx();
  const updated = fetchEnrichedEngagements().find((e) => e.id === id);
  res.json({ engagement: updated });
});

app.delete(
  '/api/engagements/:id',
  requireAuth,
  requireRole(['partner']),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, engagement_code, company_id, status FROM audit_engagements WHERE id = ?').get(id) as
      | { id: number; engagement_code: string; company_id: number; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Engagement not found.' });
      return;
    }
    if (existing.status === 'Completed') {
      res.status(403).json({
        error: 'Completed audit records are locked and cannot be permanently deleted.',
      });
      return;
    }

    db.prepare('DELETE FROM audit_engagements WHERE id = ?').run(id);
    logActivity({
      companyId: existing.company_id,
      userId: req.user!.id,
      actionType: 'Engagement Deleted',
      description: `Deleted draft/active engagement ${existing.engagement_code}`,
    });
    res.json({ ok: true });
  }
);

// ==================== 7-STAGE WORK TRACKER ====================

app.put('/api/engagements/:id/stages/:stageNumber', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const engagementId = Number(req.params.id);
  const stageNumber = Number(req.params.stageNumber);
  const { status, completion_date, assigned_user_id, remarks, document_received_date } = req.body || {};

  const eng = db.prepare('SELECT * FROM audit_engagements WHERE id = ?').get(engagementId) as
    | { id: number; company_id: number; current_stage_number: number; status: string; actual_start_date: string | null; document_received_date: string | null }
    | undefined;
  if (!eng) {
    res.status(404).json({ error: 'Engagement not found.' });
    return;
  }

  const stageRow = db
    .prepare('SELECT * FROM engagement_stage_progress WHERE engagement_id = ? AND stage_number = ?')
    .get(engagementId, stageNumber) as { id: number; status: string } | undefined;
  if (!stageRow) {
    res.status(404).json({ error: 'Stage record not found.' });
    return;
  }

  const nextStageStatus = status || stageRow.status;
  const effectiveCompletionDate =
    nextStageStatus === 'Completed'
      ? completion_date || getReferenceDateISO()
      : null;

  const tx = db.transaction(() => {
    db.prepare(
      `
      UPDATE engagement_stage_progress
      SET status = ?,
          completion_date = ?,
          assigned_user_id = ?,
          remarks = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `
    ).run(
      nextStageStatus,
      effectiveCompletionDate,
      assigned_user_id ? Number(assigned_user_id) : null,
      String(remarks ?? ''),
      stageRow.id
    );

    if (stageNumber === 1 && document_received_date !== undefined) {
      db.prepare('UPDATE audit_engagements SET document_received_date = ? WHERE id = ?').run(
        document_received_date || null,
        engagementId
      );
    }

    // Recalculate current stage and engagement status
    const allStages = db
      .prepare('SELECT stage_number, status FROM engagement_stage_progress WHERE engagement_id = ? ORDER BY stage_number ASC')
      .all(engagementId) as Array<{ stage_number: number; status: string }>;

    const firstIncomplete = allStages.find((s) => s.status !== 'Completed');
    const nextCurrentStage = firstIncomplete ? firstIncomplete.stage_number : AUDIT_STAGES.length;

    let nextEngStatus = eng.status;
    if (eng.status !== 'Completed') {
      const anyQuery = allStages.some((s) => s.status === 'Query Raised');
      const anyPending = allStages.some((s) => s.status === 'Pending / On Hold');
      const anyStarted = allStages.some((s) => s.status !== 'Not Started');

      if (anyQuery) {
        nextEngStatus = 'Under Review';
      } else if (anyPending) {
        nextEngStatus = 'Pending Client Response';
      } else if (anyStarted) {
        nextEngStatus = [3, 4, 5, 6].includes(nextCurrentStage) ? 'Under Review' : 'In Progress';
      } else {
        nextEngStatus = 'Not Started';
      }
    }

    const actualStart = eng.actual_start_date || (nextEngStatus !== 'Not Started' ? getReferenceDateISO() : null);

    db.prepare(
      `
      UPDATE audit_engagements
      SET current_stage_number = ?,
          status = ?,
          actual_start_date = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `
    ).run(nextCurrentStage, nextEngStatus, actualStart, engagementId);

    logActivity({
      engagementId,
      companyId: eng.company_id,
      userId: req.user!.id,
      actionType: 'Stage Update',
      previousStage: eng.current_stage_number,
      newStage: stageNumber,
      description: `Stage ${stageNumber} updated to "${nextStageStatus}"${
        stageNumber === 1 && document_received_date ? ` (Doc Received: ${document_received_date})` : ''
      }`,
      remarks: String(remarks ?? ''),
    });
  });

  tx();
  res.json({ ok: true });
});

app.put('/api/engagements/:id/checklists/:checklistId', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const engagementId = Number(req.params.id);
  const checklistId = Number(req.params.checklistId);
  const { is_completed } = req.body || {};

  const item = db
    .prepare(
      `
      SELECT sc.id, esp.engagement_id, esp.stage_number
      FROM stage_checklists sc
      JOIN engagement_stage_progress esp ON esp.id = sc.stage_progress_id
      WHERE sc.id = ? AND esp.engagement_id = ?
    `
    )
    .get(checklistId, engagementId) as { id: number; engagement_id: number; stage_number: number } | undefined;

  if (!item) {
    res.status(404).json({ error: 'Checklist procedure not found.' });
    return;
  }

  const completedFlag = is_completed === 2 ? 2 : is_completed ? 1 : 0;
  db.prepare(
    `
    UPDATE stage_checklists
    SET is_completed = ?,
        completed_by = ?,
        completed_at = ?
    WHERE id = ?
  `
  ).run(
    completedFlag,
    completedFlag > 0 ? req.user!.id : null,
    completedFlag > 0 ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
    checklistId
  );

  res.json({ ok: true });
});

app.post(
  '/api/engagements/:id/complete',
  requireAuth,
  requireRole(['partner', 'reviewer']),
  (req: AuthenticatedRequest, res) => {
    const engagementId = Number(req.params.id);
    const { actual_end_date, remarks } = req.body || {};

    const eng = db.prepare('SELECT * FROM audit_engagements WHERE id = ?').get(engagementId) as
      | { id: number; company_id: number; current_stage_number: number }
      | undefined;
    if (!eng) {
      res.status(404).json({ error: 'Engagement not found.' });
      return;
    }

    const stages = db
      .prepare('SELECT stage_number, status FROM engagement_stage_progress WHERE engagement_id = ?')
      .all(engagementId) as Array<{ stage_number: number; status: string }>;

    const incomplete = stages.filter((s) => s.status !== 'Completed');
    if (incomplete.length > 0) {
      res.status(400).json({
        error: `Cannot confirm final completion. ${incomplete.length} stage(s) are not yet marked Completed (starting at Stage ${incomplete[0].stage_number}).`,
      });
      return;
    }

    const completionDate = actual_end_date || getReferenceDateISO();
    const totalStages = AUDIT_STAGES.length;
    db.prepare(
      `
      UPDATE audit_engagements
      SET status = 'Completed',
          current_stage_number = ?,
          actual_end_date = ?,
          completed_confirmed_by = ?,
          completed_confirmed_at = datetime('now'),
          updated_at = datetime('now')
      WHERE id = ?
    `
    ).run(totalStages, completionDate, req.user!.id, engagementId);

    logActivity({
      engagementId,
      companyId: eng.company_id,
      userId: req.user!.id,
      actionType: 'Audit Completed',
      previousStage: eng.current_stage_number,
      newStage: totalStages,
      description: `Confirmed final audit completion (Actual End Date: ${completionDate})`,
      remarks: String(remarks || `All ${totalStages} stages verified and closed.`),
    });

    res.json({ ok: true });
  }
);

app.post('/api/engagements/:id/remarks', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const engagementId = Number(req.params.id);
  const { stage_number, remark_text, remark_type } = req.body || {};
  if (!remark_text || !String(remark_text).trim()) {
    res.status(400).json({ error: 'Remark text is required.' });
    return;
  }

  const eng = db.prepare('SELECT id, company_id FROM audit_engagements WHERE id = ?').get(engagementId) as
    | { id: number; company_id: number }
    | undefined;
  if (!eng) {
    res.status(404).json({ error: 'Engagement not found.' });
    return;
  }

  db.prepare(
    `
    INSERT INTO audit_remarks (engagement_id, stage_number, user_id, remark_text, remark_type)
    VALUES (?, ?, ?, ?, ?)
  `
  ).run(
    engagementId,
    stage_number ? Number(stage_number) : null,
    req.user!.id,
    String(remark_text).trim(),
    remark_type || 'General'
  );

  logActivity({
    engagementId,
    companyId: eng.company_id,
    userId: req.user!.id,
    actionType: remark_type || 'Remark Added',
    newStage: stage_number ? Number(stage_number) : null,
    description: `${remark_type || 'General'} remark added${stage_number ? ` on Stage ${stage_number}` : ''}`,
    remarks: String(remark_text).trim(),
  });

  res.status(201).json({ ok: true });
});

app.post('/api/engagements/:id/issues', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const engagementId = Number(req.params.id);
  const { stage_number, title, description, severity, status } = req.body || {};
  if (!title || !stage_number) {
    res.status(400).json({ error: 'Stage number and issue title are required.' });
    return;
  }
  const eng = db.prepare('SELECT id, company_id FROM audit_engagements WHERE id = ?').get(engagementId) as
    | { id: number; company_id: number }
    | undefined;
  if (!eng) {
    res.status(404).json({ error: 'Engagement not found.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO audit_issues (engagement_id, stage_number, raised_by, title, description, severity, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      engagementId,
      Number(stage_number),
      req.user!.id,
      String(title).trim(),
      String(description || '').trim(),
      severity || 'Medium',
      status || 'Open'
    );

    db.prepare(
      `
      UPDATE engagement_stage_progress
      SET status = 'Query Raised', updated_at = datetime('now')
      WHERE engagement_id = ? AND stage_number = ? AND status != 'Completed'
    `
    ).run(engagementId, Number(stage_number));

    logActivity({
      engagementId,
      companyId: eng.company_id,
      userId: req.user!.id,
      actionType: 'Issue Raised',
      newStage: Number(stage_number),
      description: `Raised ${severity || 'Medium'} issue on Stage ${stage_number}: ${title}`,
      remarks: String(description || ''),
    });
  });

  tx();
  res.status(201).json({ ok: true });
});

app.put('/api/engagements/:id/issues/:issueId', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const engagementId = Number(req.params.id);
  const issueId = Number(req.params.issueId);
  const { status, resolution_notes } = req.body || {};

  const issue = db
    .prepare('SELECT * FROM audit_issues WHERE id = ? AND engagement_id = ?')
    .get(issueId, engagementId) as { id: number; stage_number: number; title: string } | undefined;
  if (!issue) {
    res.status(404).json({ error: 'Issue record not found.' });
    return;
  }

  const eng = db.prepare('SELECT company_id FROM audit_engagements WHERE id = ?').get(engagementId) as { company_id: number };
  const isResolved = status === 'Resolved';

  db.prepare(
    `
    UPDATE audit_issues
    SET status = ?,
        resolution_notes = ?,
        resolved_by = ?,
        resolved_at = ?
    WHERE id = ?
  `
  ).run(
    status || 'Resolved',
    String(resolution_notes || ''),
    isResolved ? req.user!.id : null,
    isResolved ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
    issueId
  );

  logActivity({
    engagementId,
    companyId: eng.company_id,
    userId: req.user!.id,
    actionType: isResolved ? 'Issue Resolved' : 'Issue Updated',
    newStage: issue.stage_number,
    description: `${isResolved ? 'Resolved' : 'Updated'} issue on Stage ${issue.stage_number}: ${issue.title}`,
    remarks: String(resolution_notes || ''),
  });

  res.json({ ok: true });
});

app.post(
  '/api/engagements/:id/attachments',
  requireAuth,
  requireRole(['partner', 'reviewer', 'assistant']),
  diskUpload.single('file'),
  (req: AuthenticatedRequest, res) => {
    const engagementId = Number(req.params.id);
    const stageNumber = Number(req.body?.stage_number || 1);
    if (!req.file) {
      res.status(400).json({ error: 'Please select a file to upload.' });
      return;
    }

    const eng = db.prepare('SELECT id, company_id FROM audit_engagements WHERE id = ?').get(engagementId) as
      | { id: number; company_id: number }
      | undefined;
    if (!eng) {
      res.status(404).json({ error: 'Engagement not found.' });
      return;
    }

    db.prepare(
      `
      INSERT INTO audit_attachments (engagement_id, stage_number, uploaded_by, original_name, stored_name, mime_type, file_size)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      engagementId,
      stageNumber,
      req.user!.id,
      req.file.originalname,
      req.file.filename,
      req.file.mimetype || 'application/octet-stream',
      req.file.size
    );

    logActivity({
      engagementId,
      companyId: eng.company_id,
      userId: req.user!.id,
      actionType: 'Document Uploaded',
      newStage: stageNumber,
      description: `Uploaded supporting document "${req.file.originalname}" on Stage ${stageNumber}`,
    });

    res.status(201).json({ ok: true });
  }
);

app.get('/api/attachments/:attachmentId/download', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req, res) => {
  const id = Number(req.params.attachmentId);
  const att = db.prepare('SELECT * FROM audit_attachments WHERE id = ?').get(id) as
    | { original_name: string; stored_name: string }
    | undefined;
  if (!att) {
    res.status(404).json({ error: 'Attachment not found.' });
    return;
  }
  const fullPath = path.join(UPLOADS_DIR, att.stored_name);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File missing on disk.' });
    return;
  }
  res.download(fullPath, att.original_name);
});

// ==================== EXCEL IMPORT MODULE ====================

app.get('/api/planning/template', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (_req, res) => {
  const buf = buildPlanningTemplateBuffer();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="APWTS_Audit_Planning_Template.xlsx"');
  res.send(buf);
});

app.get('/api/planning/import-logs', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (_req, res) => {
  const logs = db
    .prepare(
      `
      SELECT l.id, u.full_name as uploaded_by_name, l.filename, l.total_rows,
             l.imported_count, l.updated_count, l.duplicate_count, l.failed_count,
             l.mode, l.created_at
      FROM excel_import_logs l
      JOIN users u ON u.id = l.uploaded_by
      ORDER BY l.id DESC
      LIMIT 20
    `
    )
    .all();
  res.json({ logs });
});

app.post(
  '/api/planning/import-preview',
  requireAuth,
  requireRole(['partner']),
  memoryUpload.single('file'),
  (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Please upload an .xlsx or .xls spreadsheet file.' });
      return;
    }
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!['.xlsx', '.xls'].includes(ext)) {
      res.status(400).json({ error: 'Invalid file format. Only .xlsx and .xls files are supported.' });
      return;
    }
    try {
      const parsed = parseSpreadsheetBuffer(req.file.buffer);
      res.json({
        filename: req.file.originalname,
        ...parsed,
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message || 'Failed to parse Excel workbook.' });
    }
  }
);

app.post(
  '/api/planning/import-validate',
  requireAuth,
  requireRole(['partner']),
  (req, res) => {
    const { rows, mapping } = req.body || {};
    if (!Array.isArray(rows) || !mapping) {
      res.status(400).json({ error: 'Rows and column mapping are required.' });
      return;
    }
    if (!mapping.company_name || !mapping.financial_year_ended || !mapping.planned_start_date || !mapping.planned_end_date) {
      res.status(400).json({
        error: 'Please map Company Name, Financial Year Ended, Planned Start Date, and Planned End Date.',
      });
      return;
    }
    const validated = validateMappedRows(rows, mapping);
    res.json({ validated });
  }
);

app.post(
  '/api/planning/import-confirm',
  requireAuth,
  requireRole(['partner']),
  (req: AuthenticatedRequest, res) => {
    const { validatedRows, mode, filename } = req.body || {};
    if (!Array.isArray(validatedRows)) {
      res.status(400).json({ error: 'Validated rows payload is required.' });
      return;
    }
    const summary = executeValidatedImport({
      rows: validatedRows,
      mode: mode === 'update' ? 'update' : 'skip',
      filename: String(filename || 'Audit_Planning.xlsx'),
      userId: req.user!.id,
    });
    res.json({ summary });
  }
);

// ==================== COMPANY DIRECTORY ====================

app.get('/api/companies', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req, res) => {
  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';
  const status = req.query.status ? String(req.query.status) : '';

  const rows = db
    .prepare(
      `
      SELECT c.*,
             (SELECT COUNT(*) FROM audit_engagements ae WHERE ae.company_id = c.id) as engagement_count
      FROM companies c
      ORDER BY c.company_name ASC
    `
    )
    .all() as Array<Record<string, unknown>>;

  const filtered = rows.filter((c) => {
    if (status && status !== 'All' && c.status !== status) return false;
    if (search) {
      const hay = `${c.company_code} ${c.company_name} ${c.registration_number} ${c.contact_person} ${c.secretary_name}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  res.json({ companies: filtered });
});

app.post(
  '/api/companies',
  requireAuth,
  requireRole(['partner']),
  (req: AuthenticatedRequest, res) => {
    const b = req.body || {};
    if (!b.company_name || !b.registration_number) {
      res.status(400).json({ error: 'Company Name and Registration Number are required.' });
      return;
    }
    const dup = db
      .prepare('SELECT id FROM companies WHERE LOWER(registration_number) = LOWER(?)')
      .get(String(b.registration_number).trim());
    if (dup) {
      res.status(409).json({ error: 'A company with this Registration Number already exists.' });
      return;
    }

    const cnt = db.prepare('SELECT COUNT(*) as cnt FROM companies').get() as { cnt: number };
    const code = `CMP-${String(cnt.cnt + 1).padStart(3, '0')}`;

    const info = db
      .prepare(
        `
        INSERT INTO companies (
          company_code, company_name, registration_number, address,
          contact_person, contact_designation, contact_number, fax_number, email,
          secretary_name, secretary_firm, secretary_contact, sst_number, tin_number,
          status, general_remarks, is_sample
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `
      )
      .run(
        code,
        String(b.company_name).trim(),
        String(b.registration_number).trim(),
        String(b.address || ''),
        String(b.contact_person || ''),
        String(b.contact_designation || ''),
        String(b.contact_number || ''),
        String(b.fax_number || ''),
        String(b.email || ''),
        String(b.secretary_name || ''),
        String(b.secretary_firm || ''),
        String(b.secretary_contact || ''),
        String(b.sst_number || ''),
        String(b.tin_number || ''),
        b.status === 'Inactive' ? 'Inactive' : 'Active',
        String(b.general_remarks || '')
      );

    const companyId = Number(info.lastInsertRowid);
    logActivity({
      companyId,
      userId: req.user!.id,
      actionType: 'Company Registered',
      description: `Registered company ${b.company_name} (${code})`,
    });

    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
    res.status(201).json({ company });
  }
);

app.get('/api/companies/:id', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(id);
  if (!company) {
    res.status(404).json({ error: 'Company not found.' });
    return;
  }
  const engagements = fetchEnrichedEngagements({
    companyId: id,
    onlyAssignedToUserId: req.user?.role_code === 'assistant' ? req.user.id : null,
    sortBy: 'financial_year_ended',
    sortDir: 'desc',
  });
  res.json({ company, engagements });
});

app.put(
  '/api/companies/:id',
  requireAuth,
  requireRole(['partner']),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM companies WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Company not found.' });
      return;
    }
    const b = req.body || {};
    db.prepare(
      `
      UPDATE companies
      SET company_name = ?,
          registration_number = ?,
          address = ?,
          contact_person = ?,
          contact_designation = ?,
          contact_number = ?,
          fax_number = ?,
          email = ?,
          secretary_name = ?,
          secretary_firm = ?,
          secretary_contact = ?,
          sst_number = ?,
          tin_number = ?,
          status = ?,
          general_remarks = ?
      WHERE id = ?
    `
    ).run(
      String(b.company_name || ''),
      String(b.registration_number || ''),
      String(b.address || ''),
      String(b.contact_person || ''),
      String(b.contact_designation || ''),
      String(b.contact_number || ''),
      String(b.fax_number || ''),
      String(b.email || ''),
      String(b.secretary_name || ''),
      String(b.secretary_firm || ''),
      String(b.secretary_contact || ''),
      String(b.sst_number || ''),
      String(b.tin_number || ''),
      b.status === 'Inactive' ? 'Inactive' : 'Active',
      String(b.general_remarks || ''),
      id
    );

    logActivity({
      companyId: id,
      userId: req.user!.id,
      actionType: 'Company Updated',
      description: `Updated company profile for ${b.company_name}`,
    });

    const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(id);
    res.json({ company });
  }
);

// ==================== STAFF MANAGEMENT ====================

app.get('/api/staff', requireAuth, requireRole(['admin', 'partner', 'reviewer']), (_req, res) => {
  const workloads = computeStaffWorkloads();
  const roles = db.prepare('SELECT id, code, name, description FROM roles ORDER BY id').all();
  res.json({ staff: workloads, roles });
});

app.post(
  '/api/staff',
  requireAuth,
  requireRole(['admin']),
  (req: AuthenticatedRequest, res) => {
    const { full_name, email, password, contact_number, position, role_code } = req.body || {};
    if (!full_name || !email || !password || !role_code) {
      res.status(400).json({ error: 'Full Name, Email, Password, and Role are required.' });
      return;
    }

    const dup = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(String(email).trim());
    if (dup) {
      res.status(409).json({ error: 'A staff account with this email already exists.' });
      return;
    }

    const roleRow = db.prepare('SELECT id FROM roles WHERE code = ?').get(String(role_code)) as { id: number } | undefined;
    if (!roleRow) {
      res.status(400).json({ error: 'Invalid role selected.' });
      return;
    }

    const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM users').get() as { maxId: number };
    let nextNum = maxRow.maxId + 1;
    let staffId = `STF-${String(nextNum).padStart(3, '0')}`;
    while (db.prepare('SELECT id FROM users WHERE staff_id = ?').get(staffId)) {
      nextNum++;
      staffId = `STF-${String(nextNum).padStart(3, '0')}`;
    }
    const hash = bcrypt.hashSync(String(password), 10);

    const info = db
      .prepare(
        `
        INSERT INTO users (staff_id, full_name, email, password_hash, contact_number, position, role_id, account_status, must_change_password)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 1)
      `
      )
      .run(
        staffId,
        String(full_name).trim(),
        String(email).trim().toLowerCase(),
        hash,
        String(contact_number || ''),
        String(position || ''),
        roleRow.id
      );

    logActivity({
      userId: req.user!.id,
      actionType: 'Staff Registered',
      description: `Registered staff account ${full_name} (${staffId})`,
    });

    res.status(201).json({ user: getUserById(Number(info.lastInsertRowid)) });
  }
);

app.patch(
  '/api/staff/:id/status',
  requireAuth,
  requireRole(['admin']),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const { account_status } = req.body || {};
    const existing = db
      .prepare('SELECT id, full_name, staff_id, account_status FROM users WHERE id = ?')
      .get(id) as
      | { id: number; full_name: string; staff_id: string; account_status: string }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }

    if (id === req.user!.id) {
      res.status(400).json({ error: 'You cannot deactivate your own active Admin account.' });
      return;
    }

    const nextStatus =
      account_status === 'Active' || account_status === 'Inactive'
        ? account_status
        : existing.account_status === 'Active'
        ? 'Inactive'
        : 'Active';

    db.prepare('UPDATE users SET account_status = ? WHERE id = ?').run(nextStatus, id);

    logActivity({
      userId: req.user!.id,
      actionType: nextStatus === 'Active' ? 'Staff Activated' : 'Staff Deactivated',
      description: `${nextStatus === 'Active' ? 'Activated' : 'Deactivated'} staff account ${existing.full_name} (${existing.staff_id})`,
    });

    res.json({ user: getUserById(id) });
  }
);

app.delete(
  '/api/staff/:id',
  requireAuth,
  requireRole(['admin']),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db
      .prepare('SELECT id, full_name, staff_id FROM users WHERE id = ?')
      .get(id) as { id: number; full_name: string; staff_id: string } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Staff account not found.' });
      return;
    }

    if (id === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own currently signed-in Admin account.' });
      return;
    }

    const actingUserId = req.user!.id;

    const tx = db.transaction(() => {
      db.prepare('UPDATE audit_engagements SET reviewer_id = NULL WHERE reviewer_id = ?').run(id);
      db.prepare('UPDATE audit_engagements SET completed_confirmed_by = NULL WHERE completed_confirmed_by = ?').run(id);
      db.prepare('UPDATE audit_engagements SET created_by = NULL WHERE created_by = ?').run(id);
      db.prepare('DELETE FROM audit_assignments WHERE user_id = ?').run(id);
      db.prepare('UPDATE engagement_stage_progress SET assigned_user_id = NULL WHERE assigned_user_id = ?').run(id);
      db.prepare('UPDATE stage_checklists SET completed_by = NULL WHERE completed_by = ?').run(id);
      db.prepare('UPDATE audit_remarks SET user_id = ? WHERE user_id = ?').run(actingUserId, id);
      db.prepare('UPDATE audit_issues SET raised_by = ? WHERE raised_by = ?').run(actingUserId, id);
      db.prepare('UPDATE audit_issues SET resolved_by = NULL WHERE resolved_by = ?').run(id);
      db.prepare('UPDATE audit_attachments SET uploaded_by = ? WHERE uploaded_by = ?').run(actingUserId, id);
      db.prepare("DELETE FROM activity_logs WHERE user_id = ? AND action_type = 'User Login'").run(id);
      db.prepare('UPDATE activity_logs SET user_id = ? WHERE user_id = ?').run(actingUserId, id);
      db.prepare('UPDATE excel_import_logs SET uploaded_by = ? WHERE uploaded_by = ?').run(actingUserId, id);
      db.prepare('DELETE FROM users WHERE id = ?').run(id);

      logActivity({
        userId: actingUserId,
        actionType: 'Staff Deleted',
        description: `Deleted staff account ${existing.full_name} (${existing.staff_id})`,
      });
    });

    tx();
    res.json({ ok: true });
  }
);

// ==================== REPORTING MODULE ====================

function buildFilteredReportRows(query: Record<string, unknown>, userId: number, roleCode: string) {
  const reportType = String(query.type || 'monthly-planning');
  const month = query.month ? Number(query.month) : null;
  const year = query.year ? Number(query.year) : null;
  const isAssistant = roleCode === 'assistant';
  const assistantId = isAssistant
    ? userId
    : query.assistantId
    ? Number(query.assistantId)
    : null;
  const companyId = query.companyId ? Number(query.companyId) : null;
  const stage = query.stage ? Number(query.stage) : null;
  const status = query.status ? String(query.status) : null;

  const engagements = fetchEnrichedEngagements({
    month,
    year,
    assistantId: isAssistant ? null : assistantId,
    companyId,
    stage,
    status,
    onlyAssignedToUserId: isAssistant ? userId : null,
    sortBy: 'priority',
  });

  const totalStages = AUDIT_STAGES.length;
  const totalTasks = engagements.length * totalStages;
  const completedTasks = engagements.reduce((sum, e) => sum + e.completed_stages, 0);
  const remainingTasks = Math.max(0, totalTasks - completedTasks);
  const completedEngagements = engagements.filter((e) => e.status === 'Completed').length;
  const summary = {
    remaining_tasks: remainingTasks,
    total_tasks: totalTasks,
    completed_tasks: completedTasks,
    remaining_engagements: engagements.length - completedEngagements,
    total_engagements: engagements.length,
    completed_engagements: completedEngagements,
  };

  if (reportType === 'monthly-planning') {
    return {
      title: isAssistant ? 'My Monthly Audit Planning Report' : 'Monthly Audit Planning Report',
      summary,
      columns: [
        'Company Name',
        'Financial Year Ended',
        'Audit Assistant',
        'Estimated Audit Fees',
        'Planned Start Date',
        'Planned End Date',
        'Doc Received Date',
        'Actual Start Date',
        'Actual End Date',
        'Current Stage',
        'Audit Status',
        'Remarks',
      ],
      rows: engagements.map((e) => ({
        'Company Name': e.company_name,
        'Financial Year Ended': e.financial_year_ended,
        'Audit Assistant': e.assistant_names,
        'Estimated Audit Fees': e.estimated_audit_fees,
        'Planned Start Date': e.planned_start_date,
        'Planned End Date': e.planned_end_date,
        'Doc Received Date': e.document_received_date || '-',
        'Actual Start Date': e.actual_start_date || '-',
        'Actual End Date': e.actual_end_date || '-',
        'Current Stage': `Stage ${e.current_stage_number}: ${e.current_stage_title}`,
        'Audit Status': e.is_overdue ? `OVERDUE (${e.months_overdue}m)` : e.status,
        Remarks: e.remarks || '-',
      })),
    };
  }

  if (reportType === 'work-progress') {
    return {
      title: isAssistant ? 'My Audit Work Progress Report' : 'Audit Work Progress Report',
      summary,
      columns: [
        'Company Name',
        'Financial Year Ended',
        'Assigned Audit Assistant',
        'Current Audit Stage',
        'Completed Stages',
        'Progress Percentage',
        'Audit Status',
        'Planned End Date',
        'Actual Completion Date',
        'Outstanding Issues',
      ],
      rows: engagements.map((e) => ({
        'Company Name': e.company_name,
        'Financial Year Ended': e.financial_year_ended,
        'Assigned Audit Assistant': e.assistant_names,
        'Current Audit Stage': `Stage ${e.current_stage_number}: ${e.current_stage_title}`,
        'Completed Stages': `${e.completed_stages} / ${totalStages}`,
        'Progress Percentage': `${e.progress_percentage}%`,
        'Audit Status': e.effective_status,
        'Planned End Date': e.planned_end_date,
        'Actual Completion Date': e.actual_end_date || '-',
        'Outstanding Issues': e.open_issues_count,
      })),
    };
  }

  if (reportType === 'overdue') {
    const overdueOnly = engagements.filter((e) => e.is_overdue);
    return {
      title: isAssistant ? 'My Overdue Audit Report' : 'Overdue Audit Report',
      summary,
      columns: [
        'Company Name',
        'Audit Assistant',
        'Original Planned End Date',
        'Number of Days Overdue',
        'Current Audit Stage',
        'Outstanding Matters',
        'Priority Status',
      ],
      rows: overdueOnly.map((e) => ({
        'Company Name': e.company_name,
        'Audit Assistant': e.assistant_names,
        'Original Planned End Date': e.planned_end_date,
        'Number of Days Overdue': e.days_overdue,
        'Current Audit Stage': `Stage ${e.current_stage_number}: ${e.current_stage_title}`,
        'Outstanding Matters': e.open_issues_count > 0 ? `${e.open_issues_count} open issue(s) — ${e.remarks}` : e.remarks || 'Pending stage completion',
        'Priority Status': `PRIORITY (${e.months_overdue} month(s) overdue)`,
      })),
    };
  }

  if (reportType === 'assistant-performance') {
    const workloads = computeStaffWorkloads(engagements).filter((s) => {
      if (s.role_code !== 'assistant') return false;
      if (isAssistant) return s.id === userId;
      return !assistantId || s.id === assistantId;
    });
    return {
      title: isAssistant ? 'My Audit Performance Report' : 'Audit Assistant Performance Report',
      summary,
      columns: [
        'Audit Assistant',
        'Total Assigned Companies',
        'Completed Jobs',
        'Ongoing Jobs',
        'Overdue Jobs',
        'Completion Rate',
      ],
      rows: workloads.map((w) => ({
        'Audit Assistant': w.full_name,
        'Total Assigned Companies': w.total_assignments,
        'Completed Jobs': w.completed_assignments,
        'Ongoing Jobs': w.ongoing_assignments,
        'Overdue Jobs': w.overdue_assignments,
        'Completion Rate': `${w.completion_rate}%`,
      })),
    };
  }

  // company-history
  return {
    title: isAssistant ? 'My Company Audit History Report' : 'Company Audit History Report',
    summary,
    columns: [
      'Company Name',
      'Registration No.',
      'Financial Year Ended',
      'Audit Assistant',
      'Estimated Audit Fees',
      'Planned End Date',
      'Actual Completion Date',
      'Current Stage',
      'Audit Status',
    ],
    rows: engagements.map((e) => ({
      'Company Name': e.company_name,
      'Registration No.': e.registration_number,
      'Financial Year Ended': e.financial_year_ended,
      'Audit Assistant': e.assistant_names,
      'Estimated Audit Fees': e.estimated_audit_fees,
      'Planned End Date': e.planned_end_date,
      'Actual Completion Date': e.actual_end_date || '-',
      'Current Stage': `Stage ${e.current_stage_number}: ${e.current_stage_title}`,
      'Audit Status': e.effective_status,
    })),
  };
}

app.get('/api/reports/data', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const report = buildFilteredReportRows(
    req.query as Record<string, unknown>,
    req.user!.id,
    req.user!.role_code
  );
  res.json(report);
});

app.get('/api/reports/export-xlsx', requireAuth, requireRole(['partner', 'reviewer', 'assistant']), (req: AuthenticatedRequest, res) => {
  const report = buildFilteredReportRows(
    req.query as Record<string, unknown>,
    req.user!.id,
    req.user!.role_code
  );
  const buf = buildReportWorkbookBuffer(report.title, report.rows);
  const safeFile = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.xlsx"`);
  res.send(buf);
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ==================== VITE / STATIC SERVING ====================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`APWTS server listening on http://localhost:${PORT}`);
  });
}

startServer();
