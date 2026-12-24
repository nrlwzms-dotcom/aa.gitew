import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { AUDIT_STAGES } from './stages.ts';

const dataDir = path.resolve(process.cwd(), 'data');
const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

export const DB_PATH = path.join(dataDir, 'apwts.db');
export const UPLOADS_DIR = uploadsDir;

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_id TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      contact_number TEXT DEFAULT '',
      position TEXT DEFAULT '',
      role_id INTEGER NOT NULL,
      account_status TEXT NOT NULL DEFAULT 'Active',
      must_change_password INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (role_id) REFERENCES roles(id)
    );

    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_code TEXT NOT NULL UNIQUE,
      company_name TEXT NOT NULL,
      registration_number TEXT NOT NULL UNIQUE,
      address TEXT DEFAULT '',
      contact_person TEXT DEFAULT '',
      contact_designation TEXT DEFAULT '',
      contact_number TEXT DEFAULT '',
      fax_number TEXT DEFAULT '',
      email TEXT DEFAULT '',
      secretary_name TEXT DEFAULT '',
      secretary_firm TEXT DEFAULT '',
      secretary_contact TEXT DEFAULT '',
      sst_number TEXT DEFAULT '',
      tin_number TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      general_remarks TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_stages (
      stage_number INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      default_procedures TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_engagements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_code TEXT NOT NULL UNIQUE,
      company_id INTEGER NOT NULL,
      financial_year_ended TEXT NOT NULL,
      estimated_audit_fees REAL NOT NULL DEFAULT 0,
      planned_start_date TEXT NOT NULL,
      planned_end_date TEXT NOT NULL,
      actual_start_date TEXT,
      actual_end_date TEXT,
      document_received_date TEXT,
      trainee_name TEXT NOT NULL DEFAULT 'trainee',
      current_stage_number INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Not Started',
      reviewer_id INTEGER,
      remarks TEXT DEFAULT '',
      is_sample INTEGER NOT NULL DEFAULT 0,
      completed_confirmed_by INTEGER,
      completed_confirmed_at TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (company_id, financial_year_ended),
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT,
      FOREIGN KEY (current_stage_number) REFERENCES audit_stages(stage_number),
      FOREIGN KEY (reviewer_id) REFERENCES users(id),
      FOREIGN KEY (completed_confirmed_by) REFERENCES users(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      assignment_role TEXT NOT NULL DEFAULT 'Assistant',
      UNIQUE (engagement_id, user_id),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS engagement_stage_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER NOT NULL,
      stage_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Not Started',
      assigned_user_id INTEGER,
      completion_date TEXT,
      remarks TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (engagement_id, stage_number),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
      FOREIGN KEY (stage_number) REFERENCES audit_stages(stage_number),
      FOREIGN KEY (assigned_user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS stage_checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stage_progress_id INTEGER NOT NULL,
      procedure_text TEXT NOT NULL,
      is_completed INTEGER NOT NULL DEFAULT 0,
      completed_by INTEGER,
      completed_at TEXT,
      FOREIGN KEY (stage_progress_id) REFERENCES engagement_stage_progress(id) ON DELETE CASCADE,
      FOREIGN KEY (completed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_remarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER NOT NULL,
      stage_number INTEGER,
      user_id INTEGER NOT NULL,
      remark_text TEXT NOT NULL,
      remark_type TEXT NOT NULL DEFAULT 'General',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER NOT NULL,
      stage_number INTEGER NOT NULL,
      raised_by INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      severity TEXT NOT NULL DEFAULT 'Medium',
      status TEXT NOT NULL DEFAULT 'Open',
      resolution_notes TEXT DEFAULT '',
      resolved_by INTEGER,
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
      FOREIGN KEY (raised_by) REFERENCES users(id),
      FOREIGN KEY (resolved_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS audit_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER NOT NULL,
      stage_number INTEGER NOT NULL,
      uploaded_by INTEGER NOT NULL,
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
      FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER,
      company_id INTEGER,
      user_id INTEGER NOT NULL,
      action_type TEXT NOT NULL,
      previous_stage INTEGER,
      new_stage INTEGER,
      description TEXT NOT NULL,
      remarks TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE SET NULL,
      FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS excel_import_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uploaded_by INTEGER NOT NULL,
      filename TEXT NOT NULL,
      total_rows INTEGER NOT NULL DEFAULT 0,
      imported_count INTEGER NOT NULL DEFAULT 0,
      updated_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      mode TEXT NOT NULL,
      summary_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS monthly_planning_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      engagement_id INTEGER NOT NULL,
      planning_month INTEGER NOT NULL,
      planning_year INTEGER NOT NULL,
      status_snapshot TEXT NOT NULL,
      was_carry_forward INTEGER NOT NULL DEFAULT 0,
      months_overdue INTEGER NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (engagement_id, planning_month, planning_year),
      FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      firm_name TEXT NOT NULL DEFAULT 'AA ASSOCIATES',
      firm_registration TEXT NOT NULL DEFAULT 'AF 002418',
      default_currency TEXT NOT NULL DEFAULT 'RM',
      date_format TEXT NOT NULL DEFAULT 'YYYY-MM-DD',
      reference_date TEXT NOT NULL DEFAULT '',
      auto_carry_forward INTEGER NOT NULL DEFAULT 1,
      allow_duplicate_override INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Ensure document_received_date, trainee_name, and must_change_password columns exist on pre-existing DBs
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'must_change_password')) {
    db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 1');
  }
  const engCols = db.prepare('PRAGMA table_info(audit_engagements)').all() as Array<{ name: string }>;
  if (!engCols.some((c) => c.name === 'document_received_date')) {
    db.exec('ALTER TABLE audit_engagements ADD COLUMN document_received_date TEXT');
  }
  if (!engCols.some((c) => c.name === 'trainee_name')) {
    db.exec("ALTER TABLE audit_engagements ADD COLUMN trainee_name TEXT NOT NULL DEFAULT 'trainee'");
  }

  // Ensure system settings row exists
  db.prepare(`
    INSERT OR IGNORE INTO system_settings (id, firm_name, firm_registration, default_currency, date_format, reference_date, auto_carry_forward, allow_duplicate_override)
    VALUES (1, 'AA ASSOCIATES', 'AF 002418', 'RM', 'YYYY-MM-DD', '', 1, 0)
  `).run();

  // Seed roles and users if empty, else migrate existing DB to AA ASSOCIATES & 7-stage workflow
  const roleCount = db.prepare('SELECT COUNT(*) as cnt FROM roles').get() as { cnt: number };
  if (roleCount.cnt === 0) {
    upsertCanonicalStages();
    seedInitialData();
  } else {
    migrateExistingDatabase();
  }
}

function upsertCanonicalStages(): void {
  const upsertStage = db.prepare(`
    INSERT INTO audit_stages (stage_number, title, description, default_procedures)
    VALUES (@stage_number, @title, @description, @default_procedures)
    ON CONFLICT(stage_number) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      default_procedures = excluded.default_procedures
  `);
  for (const s of AUDIT_STAGES) {
    upsertStage.run({
      stage_number: s.stage_number,
      title: s.title,
      description: s.description,
      default_procedures: JSON.stringify(s.procedures),
    });
  }
}

function mapLegacyStageToSeven(oldStage: number, status: string): number {
  if (status === 'Completed') return 7;
  if (oldStage >= 12) return 7;
  if (oldStage >= 7) return 6;
  if (oldStage === 6) return 5;
  if (oldStage === 5) return 4;
  if (oldStage === 4) return 3;
  if (oldStage === 2 || oldStage === 3) return 2;
  return 1;
}

function migrateExistingDatabase(): void {
  const stageOne = db
    .prepare('SELECT title FROM audit_stages WHERE stage_number = 1')
    .get() as { title?: string } | undefined;
  const maxStageRow = db
    .prepare('SELECT COALESCE(MAX(stage_number), 0) as maxStage FROM audit_stages')
    .get() as { maxStage: number };

  const needsStageMigration =
    maxStageRow.maxStage > AUDIT_STAGES.length || stageOne?.title !== 'Receive Document';

  const tx = db.transaction(() => {
    // 1. Update firm name to AA ASSOCIATES and default trainee PIC tag
    db.prepare("UPDATE system_settings SET firm_name = 'AA ASSOCIATES' WHERE id = 1").run();
    db.prepare("UPDATE audit_engagements SET trainee_name = 'trainee' WHERE trainee_name IS NULL OR TRIM(trainee_name) = ''").run();

    // 2. Update role names
    db.prepare("UPDATE roles SET name = 'Admin' WHERE code = 'admin'").run();
    db.prepare("UPDATE roles SET name = 'Audit Assistant' WHERE code = 'assistant'").run();
    db.prepare("UPDATE roles SET name = 'Senior Audit' WHERE code = 'reviewer'").run();
    db.prepare("UPDATE roles SET name = 'Manager' WHERE code = 'partner'").run();

    // 3. Migrate old demo staff accounts to @aa.associates with initial password aa1234
    const initialAaHash = bcrypt.hashSync('aa1234', 10);
    db.prepare("UPDATE users SET full_name = 'System Admin', email = 'admin@aa.associates', position = 'System Administrator', password_hash = ?, must_change_password = 1 WHERE LOWER(email) = 'admin@apwts.my'").run(initialAaHash);
    db.prepare("UPDATE users SET full_name = 'Harith Amsyar', email = 'amsyar@aa.associates', position = 'Audit Assistant', password_hash = ?, must_change_password = 1 WHERE LOWER(email) IN ('amirul@apwts.my', 'harith@apwts.my')").run(initialAaHash);
    db.prepare("UPDATE users SET full_name = 'Hairiel', email = 'hairiel@aa.associates', position = 'Audit Assistant', password_hash = ?, must_change_password = 1 WHERE LOWER(email) IN ('weilin@apwts.my', 'hairiel@apwts.my')").run(initialAaHash);
    db.prepare("UPDATE users SET full_name = 'Syukran', email = 'syukran@aa.associates', position = 'Audit Assistant', password_hash = ?, must_change_password = 1 WHERE LOWER(email) IN ('priya@apwts.my', 'syukran@apwts.my')").run(initialAaHash);
    db.prepare("UPDATE users SET full_name = 'Liyana Haron', email = 'liyana@aa.associates', position = 'Senior Audit', password_hash = ?, must_change_password = 1 WHERE LOWER(email) IN ('reviewer@apwts.my', 'liyana@apwts.my')").run(initialAaHash);
    db.prepare("UPDATE users SET full_name = 'Dyla', email = 'dyla@aa.associates', position = 'Manager', password_hash = ?, must_change_password = 1 WHERE LOWER(email) IN ('partner@apwts.my', 'dyla@apwts.my')").run(initialAaHash);
    db.prepare("UPDATE users SET full_name = 'Harizah Bahari', email = 'harizah@aa.associates', position = 'Manager', password_hash = ?, must_change_password = 1 WHERE LOWER(email) = 'harizah@apwts.my'").run(initialAaHash);

    // Ensure Harizah Bahari exists
    const harizahExists = db.prepare("SELECT id FROM users WHERE LOWER(email) = 'harizah@aa.associates'").get();
    const partnerRole = db.prepare("SELECT id FROM roles WHERE code = 'partner'").get() as { id: number } | undefined;
    if (!harizahExists && partnerRole) {
      const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) as maxId FROM users').get() as { maxId: number };
      let nextNum = maxRow.maxId + 1;
      let staffId = `STF-${String(nextNum).padStart(3, '0')}`;
      while (db.prepare('SELECT id FROM users WHERE staff_id = ?').get(staffId)) {
        nextNum++;
        staffId = `STF-${String(nextNum).padStart(3, '0')}`;
      }
      db.prepare(`
        INSERT INTO users (staff_id, full_name, email, password_hash, contact_number, position, role_id, account_status, must_change_password)
        VALUES (?, 'Harizah Bahari', 'harizah@aa.associates', ?, '+60 12-455 8820', 'Manager', ?, 'Active', 1)
      `).run(staffId, initialAaHash, partnerRole.id);
    }

    // 4. Migrate 15-stage workflow -> 7-stage workflow if needed
    if (needsStageMigration) {
      const engagements = db
        .prepare('SELECT id, current_stage_number, status, actual_start_date, actual_end_date, reviewer_id FROM audit_engagements')
        .all() as Array<{
        id: number;
        current_stage_number: number;
        status: string;
        actual_start_date: string | null;
        actual_end_date: string | null;
        reviewer_id: number | null;
      }>;

      const engMap = new Map<number, number>();
      for (const e of engagements) {
        const mapped = mapLegacyStageToSeven(e.current_stage_number, e.status);
        engMap.set(e.id, mapped);
      }

      // Clamp foreign keys to 1..7 before deleting stages > 7
      for (const e of engagements) {
        const mapped = engMap.get(e.id) || 1;
        db.prepare('UPDATE audit_engagements SET current_stage_number = ?, document_received_date = COALESCE(document_received_date, ?) WHERE id = ?')
          .run(mapped, e.actual_start_date || null, e.id);
      }
      db.prepare('UPDATE audit_issues SET stage_number = 7 WHERE stage_number > 7').run();
      db.prepare('UPDATE audit_remarks SET stage_number = 7 WHERE stage_number > 7').run();
      db.prepare('UPDATE audit_attachments SET stage_number = 7 WHERE stage_number > 7').run();
      db.prepare('UPDATE activity_logs SET previous_stage = 7 WHERE previous_stage > 7').run();
      db.prepare('UPDATE activity_logs SET new_stage = 7 WHERE new_stage > 7').run();

      // Remove old stage progress and update canonical 7 stages
      db.prepare('DELETE FROM engagement_stage_progress').run();
      db.prepare('DELETE FROM audit_stages WHERE stage_number > 7').run();
      upsertCanonicalStages();

      const adminUser = db.prepare("SELECT id FROM users WHERE email IN ('admin@aa.associates', 'admin@apwts.my') LIMIT 1").get() as { id: number } | undefined;
      for (const e of engagements) {
        const leadRow = db
          .prepare("SELECT user_id FROM audit_assignments WHERE engagement_id = ? ORDER BY CASE WHEN assignment_role = 'Lead Assistant' THEN 0 ELSE 1 END LIMIT 1")
          .get(e.id) as { user_id: number } | undefined;

        createDefaultStageRecordsForEngagement(
          e.id,
          engMap.get(e.id) || 1,
          e.status,
          leadRow?.user_id || null,
          e.reviewer_id,
          e.actual_end_date,
          leadRow?.user_id || adminUser?.id || null
        );
      }

      // Refresh sample deadline dates relative to today so 3-day deadline notifications show immediately
      const todayISO = new Date().toISOString().slice(0, 10);
      db.prepare("UPDATE audit_engagements SET planned_end_date = ? WHERE engagement_code = 'ENG-2026-005' AND is_sample = 1").run(addDaysISO(todayISO, 1));
      db.prepare("UPDATE audit_engagements SET planned_end_date = ? WHERE engagement_code = 'ENG-2026-006' AND is_sample = 1").run(addDaysISO(todayISO, 2));
      db.prepare("UPDATE audit_engagements SET planned_end_date = ? WHERE engagement_code = 'ENG-2026-007' AND is_sample = 1").run(addDaysISO(todayISO, 3));
    } else {
      upsertCanonicalStages();
    }
  });

  tx();
}

export function createDefaultStageRecordsForEngagement(
  engagementId: number,
  currentStageNumber: number,
  engagementStatus: string,
  leadAssistantId: number | null,
  reviewerId: number | null,
  completedDateFallback: string | null = null,
  completedByUserId: number | null = null
): void {
  const insertStage = db.prepare(`
    INSERT INTO engagement_stage_progress (engagement_id, stage_number, status, assigned_user_id, completion_date, remarks)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertChecklist = db.prepare(`
    INSERT INTO stage_checklists (stage_progress_id, procedure_text, is_completed, completed_by, completed_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const todayISO = new Date().toISOString().slice(0, 10);

  for (const stage of AUDIT_STAGES) {
    let stageStatus = 'Not Started';
    let stageCompletedDate: string | null = null;
    let stageRemarks = '';
    const assignedUser = [3, 4, 5, 6].includes(stage.stage_number)
      ? reviewerId || leadAssistantId
      : leadAssistantId;

    if (engagementStatus === 'Completed') {
      stageStatus = 'Completed';
      stageCompletedDate = completedDateFallback || todayISO;
      stageRemarks = 'Completed and verified.';
    } else if (stage.stage_number < currentStageNumber) {
      stageStatus = 'Completed';
      stageCompletedDate = todayISO;
      stageRemarks = 'Stage completed.';
    } else if (stage.stage_number === currentStageNumber) {
      if (engagementStatus === 'Not Started') {
        stageStatus = 'Not Started';
      } else if (engagementStatus === 'Pending Client Response') {
        stageStatus = 'Pending / On Hold';
        stageRemarks = 'Awaiting client response and supporting records.';
      } else if (engagementStatus === 'Under Review') {
        stageStatus = [3, 4, 5, 6].includes(stage.stage_number) ? 'Query Raised' : 'In Progress';
        stageRemarks = 'Under quality review.';
      } else {
        stageStatus = 'In Progress';
      }
    }

    const res = insertStage.run(
      engagementId,
      stage.stage_number,
      stageStatus,
      assignedUser,
      stageCompletedDate,
      stageRemarks
    );
    const stageProgressId = Number(res.lastInsertRowid);

    stage.procedures.forEach((proc, idx) => {
      const done =
        stageStatus === 'Completed' ||
        (stageStatus === 'In Progress' && idx === 0)
          ? 1
          : 0;
      insertChecklist.run(
        stageProgressId,
        proc,
        done,
        done ? completedByUserId || assignedUser : null,
        done ? `${stageCompletedDate || todayISO} 14:30:00` : null
      );
    });
  }
}

function seedInitialData(): void {
  const todayISO = new Date().toISOString().slice(0, 10);

  const tx = db.transaction(() => {
    const insertRole = db.prepare('INSERT INTO roles (code, name, description) VALUES (?, ?, ?)');
    const adminRoleId = Number(insertRole.run('admin', 'Admin', 'Staff account administration: add, delete, activate, and deactivate staff.').lastInsertRowid);
    const assistantRoleId = Number(insertRole.run('assistant', 'Audit Assistant', 'Assigned engagement fieldwork, 7-stage checklists, dates, and personal progress reports.').lastInsertRowid);
    const reviewerRoleId = Number(insertRole.run('reviewer', 'Senior Audit', 'Senior audit review, query clearance, and stage sign-off.').lastInsertRowid);
    const partnerRoleId = Number(insertRole.run('partner', 'Manager', 'Practice oversight, audit planning, Excel import, companies, and reports.').lastInsertRowid);

    const insertUser = db.prepare(`
      INSERT INTO users (staff_id, full_name, email, password_hash, contact_number, position, role_id, account_status, must_change_password)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const defaultInitialHash = bcrypt.hashSync('aa1234', 10);

    const adminId = Number(insertUser.run('STF-001', 'System Admin', 'admin@aa.associates', defaultInitialHash, '+60 12-310 4412', 'System Administrator', adminRoleId, 'Active').lastInsertRowid);
    const harithId = Number(insertUser.run('STF-002', 'Harith Amsyar', 'amsyar@aa.associates', defaultInitialHash, '+60 13-482 1190', 'Audit Assistant', assistantRoleId, 'Active').lastInsertRowid);
    const hairielId = Number(insertUser.run('STF-003', 'Hairiel', 'hairiel@aa.associates', defaultInitialHash, '+60 16-774 2831', 'Audit Assistant', assistantRoleId, 'Active').lastInsertRowid);
    const syukranId = Number(insertUser.run('STF-004', 'Syukran', 'syukran@aa.associates', defaultInitialHash, '+60 19-550 8723', 'Audit Assistant', assistantRoleId, 'Active').lastInsertRowid);
    const liyanaId = Number(insertUser.run('STF-005', 'Liyana Haron', 'liyana@aa.associates', defaultInitialHash, '+60 12-889 3014', 'Senior Audit', reviewerRoleId, 'Active').lastInsertRowid);
    const dylaId = Number(insertUser.run('STF-006', 'Dyla', 'dyla@aa.associates', defaultInitialHash, '+60 12-200 9901', 'Manager', partnerRoleId, 'Active').lastInsertRowid);
    Number(insertUser.run('STF-007', 'Harizah Bahari', 'harizah@aa.associates', defaultInitialHash, '+60 12-455 8820', 'Manager', partnerRoleId, 'Active').lastInsertRowid);

    const sampleCompanies = [
      {
        code: 'CMP-001',
        name: 'Meridian Precision Engineering Sdn. Bhd.',
        reg: '201401028391 (1104477-K)',
        addr: 'Lot 18, Jalan Teknologi 3/4, Taman Sains Selangor, 47810 Petaling Jaya, Selangor',
        cp: 'Encik Hafizuddin Omar',
        desig: 'Finance Controller',
        phone: '+60 3-6142 8810',
        fax: '+60 3-6142 8811',
        email: 'finance@meridianprecision.com.my',
        sec: 'Wong Siew Mei',
        secFirm: 'Apex Corporate Secretarial Sdn. Bhd.',
        secPhone: '+60 3-2161 4400',
        sst: 'B16-1808-32001421',
        tin: 'C 24189021090',
        remarks: 'Manufacturing client; inventory count attended in Oct.',
      },
      {
        code: 'CMP-002',
        name: 'Harbourline Logistics & Forwarding Sdn. Bhd.',
        reg: '201101019284 (947420-M)',
        addr: 'No. 42, Persiaran Raja Muda Musa, 42000 Port Klang, Selangor',
        cp: 'Ms. Evelyn Chong',
        desig: 'Accounts Manager',
        phone: '+60 3-3168 5520',
        fax: '+60 3-3168 5529',
        email: 'accounts@harbourlinelogistics.my',
        sec: 'Siti Aminah Yusof',
        secFirm: 'Klang Valley Secretarial Services',
        secPhone: '+60 3-3341 9012',
        sst: 'B16-1904-21008834',
        tin: 'C 19834011020',
        remarks: 'Multiple bonded warehouse leases under MFRS 16.',
      },
      {
        code: 'CMP-003',
        name: 'Cahaya Solar Ventures Sdn. Bhd.',
        reg: '201901034112 (1343442-P)',
        addr: 'Level 14, Menara Sentral Vista, 50470 Kuala Lumpur',
        cp: 'Mr. Jason Lee Kah Wai',
        desig: 'Head of Finance',
        phone: '+60 3-2276 4100',
        fax: '+60 3-2276 4109',
        email: 'jason.lee@cahayasolar.my',
        sec: 'Nurul Izzah Ahmad',
        secFirm: 'Bintang Advisory & Co.',
        secPhone: '+60 3-2145 7711',
        sst: 'W10-2001-31004492',
        tin: 'C 28901233010',
        remarks: 'EPCC solar contracts; revenue recognition over time.',
      },
      {
        code: 'CMP-004',
        name: 'Kencana Agro Plantation Sdn. Bhd.',
        reg: '200801007419 (808703-T)',
        addr: 'No. 88, Jalan Tun Razak, 25000 Kuantan, Pahang',
        cp: 'Puan Rohani Salleh',
        desig: 'Senior Accountant',
        phone: '+60 9-514 7820',
        fax: '+60 9-514 7825',
        email: 'rohani@kencanaagro.com.my',
        sec: 'Lim Chin Huat',
        secFirm: 'Pahang Corporate Services Sdn. Bhd.',
        secPhone: '+60 9-513 2200',
        sst: 'N/A',
        tin: 'C 14209877040',
        remarks: 'Biological assets valuation required each FYE.',
      },
      {
        code: 'CMP-005',
        name: 'NovaMed Diagnostics Centre Sdn. Bhd.',
        reg: '201701012890 (1227055-D)',
        addr: 'Suite 6-02, Gleneagles Medical Wing, Jalan Ampang, 50450 Kuala Lumpur',
        cp: 'Dr. Kavitha Subramaniam',
        desig: 'Managing Director',
        phone: '+60 3-4257 9300',
        fax: '+60 3-4257 9305',
        email: 'admin@novamed.com.my',
        sec: 'Farah Nadia Kamal',
        secFirm: 'Ampang Governance Partners',
        secPhone: '+60 3-2164 8122',
        sst: 'W10-1811-22009182',
        tin: 'C 26551908050',
        remarks: 'Medical equipment hire-purchase schedules.',
      },
      {
        code: 'CMP-006',
        name: 'Bumi Steel & Fabrication Sdn. Bhd.',
        reg: '200501031902 (714042-A)',
        addr: 'PLO 212, Kawasan Perindustrian Pasir Gudang, 81700 Johor',
        cp: 'Mr. Ong Beng Soon',
        desig: 'Financial Controller',
        phone: '+60 7-251 6400',
        fax: '+60 7-251 6408',
        email: 'ongbs@bumisteel.com.my',
        sec: 'Tan Mei Fong',
        secFirm: 'Southern Secretarial Associates',
        secPhone: '+60 7-223 1188',
        sst: 'J31-1809-31002290',
        tin: 'C 11904432080',
        remarks: 'High-volume trade receivables and bank facilities.',
      },
      {
        code: 'CMP-007',
        name: 'Awan Biru Cloud Technologies Sdn. Bhd.',
        reg: '202001018432 (1374752-X)',
        addr: 'Unit 11-03, Vertical Corporate Tower B, Bangsar South, 59200 Kuala Lumpur',
        cp: 'Encik Syafiq Iskandar',
        desig: 'VP Finance',
        phone: '+60 3-2788 3310',
        fax: '+60 3-2788 3311',
        email: 'syafiq@awanbiru.io',
        sec: 'Cheryl Yap',
        secFirm: 'Bangsar Corporate Advisory',
        secPhone: '+60 3-2242 5090',
        sst: 'W10-2103-32007714',
        tin: 'C 30918442010',
        remarks: 'SaaS deferred revenue & R&D capitalisation.',
      },
      {
        code: 'CMP-008',
        name: 'Seri Mutiara Hospitality Group Sdn. Bhd.',
        reg: '201301040215 (1070038-V)',
        addr: '198, Jalan Burma, 10050 George Town, Pulau Pinang',
        cp: 'Ms. Valerie Khor',
        desig: 'Group Accountant',
        phone: '+60 4-228 9940',
        fax: '+60 4-228 9945',
        email: 'valerie@serimutiara.com.my',
        sec: 'Goh Boon Seng',
        secFirm: 'Penang Boardroom Services',
        secPhone: '+60 4-262 7788',
        sst: 'P11-1808-21006651',
        tin: 'C 22419800030',
        remarks: 'Hotel occupancy tax and service charge reconciliations.',
      },
      {
        code: 'CMP-009',
        name: 'Teras Bina Infrastructure Sdn. Bhd.',
        reg: '201001025611 (909381-W)',
        addr: 'No. 15, Jalan Dagang SB 4/1, 43300 Seri Kembangan, Selangor',
        cp: 'Ir. Mohd Firdaus',
        desig: 'Project Director',
        phone: '+60 3-8941 2210',
        fax: '+60 3-8941 2219',
        email: 'firdaus@terasbina.com.my',
        sec: 'Zainab Mansor',
        secFirm: 'Seri Corporate Governance Sdn. Bhd.',
        secPhone: '+60 3-8945 1002',
        sst: 'B16-1901-32005510',
        tin: 'C 18772310090',
        remarks: 'Construction progress billings and retention sums.',
      },
      {
        code: 'CMP-010',
        name: 'Daya Maju Retail Mart Sdn. Bhd.',
        reg: '201601009812 (1180741-H)',
        addr: 'No. 7, Jalan Perniagaan Setia 2, 81100 Johor Bahru, Johor',
        cp: 'Mr. Kenneth Ng',
        desig: 'Accounts Executive',
        phone: '+60 7-355 4490',
        fax: '+60 7-355 4491',
        email: 'kenneth@dayamajumart.my',
        sec: 'Tan Mei Fong',
        secFirm: 'Southern Secretarial Associates',
        secPhone: '+60 7-223 1188',
        sst: 'J31-1907-21004412',
        tin: 'C 25110922040',
        remarks: 'Retail POS cut-off and shrinkage provision.',
      },
    ];

    const insertCompany = db.prepare(`
      INSERT INTO companies (
        company_code, company_name, registration_number, address,
        contact_person, contact_designation, contact_number, fax_number, email,
        secretary_name, secretary_firm, secretary_contact, sst_number, tin_number,
        status, general_remarks, is_sample
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, 1)
    `);

    const companyIds: Record<string, number> = {};
    for (const c of sampleCompanies) {
      const res = insertCompany.run(
        c.code, c.name, c.reg, c.addr,
        c.cp, c.desig, c.phone, c.fax, c.email,
        c.sec, c.secFirm, c.secPhone, c.sst, c.tin,
        c.remarks
      );
      companyIds[c.code] = Number(res.lastInsertRowid);
    }

    const sampleEngagements = [
      {
        code: 'ENG-2026-001',
        companyCode: 'CMP-001',
        fye: '2026-06-30',
        fees: 18500,
        pStart: '2026-09-10',
        pEnd: '2026-10-15',
        aStart: '2026-09-14',
        aEnd: null,
        docReceived: '2026-09-12',
        stage: 3,
        status: 'Under Review',
        assistants: [harithId, hairielId],
        remarks: 'Carried forward — awaiting missing supplier invoices on First Senior Review.',
      },
      {
        code: 'ENG-2026-002',
        companyCode: 'CMP-002',
        fye: '2026-06-30',
        fees: 22000,
        pStart: '2026-10-01',
        pEnd: '2026-10-31',
        aStart: '2026-10-05',
        aEnd: null,
        docReceived: '2026-10-02',
        stage: 5,
        status: 'Pending Client Response',
        assistants: [hairielId],
        remarks: 'Engagement Partner Review notes sent for client lease schedule confirmation.',
      },
      {
        code: 'ENG-2026-003',
        companyCode: 'CMP-003',
        fye: '2026-07-31',
        fees: 16000,
        pStart: '2026-10-20',
        pEnd: '2026-11-18',
        aStart: '2026-10-22',
        aEnd: null,
        docReceived: '2026-10-20',
        stage: 4,
        status: 'In Progress',
        assistants: [syukranId],
        remarks: 'Second Senior Review in progress; EPCC percentage-of-completion tie-out.',
      },
      {
        code: 'ENG-2026-004',
        companyCode: 'CMP-004',
        fye: '2026-06-30',
        fees: 26500,
        pStart: '2026-09-01',
        pEnd: '2026-10-10',
        aStart: '2026-09-03',
        aEnd: '2026-10-18',
        docReceived: '2026-09-01',
        stage: 7,
        status: 'Completed',
        assistants: [harithId],
        remarks: 'Signing pages & XBRL transmitted to Company Secretary.',
      },
      {
        code: 'ENG-2026-005',
        companyCode: 'CMP-005',
        fye: '2026-07-31',
        fees: 14200,
        pStart: addDaysISO(todayISO, -20),
        pEnd: addDaysISO(todayISO, 1),
        aStart: addDaysISO(todayISO, -18),
        aEnd: null,
        docReceived: addDaysISO(todayISO, -19),
        stage: 6,
        status: 'Under Review',
        assistants: [hairielId],
        remarks: 'Submitted for Partner Review; due in 1 day.',
      },
      {
        code: 'ENG-2026-006',
        companyCode: 'CMP-006',
        fye: '2026-08-31',
        fees: 31000,
        pStart: addDaysISO(todayISO, -22),
        pEnd: addDaysISO(todayISO, 2),
        aStart: addDaysISO(todayISO, -20),
        aEnd: null,
        docReceived: addDaysISO(todayISO, -21),
        stage: 2,
        status: 'In Progress',
        assistants: [harithId, syukranId],
        remarks: 'Fieldwork vouching and bank confirmation follow-up underway; due in 2 days.',
      },
      {
        code: 'ENG-2026-007',
        companyCode: 'CMP-007',
        fye: '2026-08-31',
        fees: 19800,
        pStart: addDaysISO(todayISO, -15),
        pEnd: addDaysISO(todayISO, 3),
        aStart: addDaysISO(todayISO, -14),
        aEnd: null,
        docReceived: addDaysISO(todayISO, -15),
        stage: 2,
        status: 'In Progress',
        assistants: [syukranId],
        remarks: 'SaaS revenue recognition working papers in progress; due in 3 days.',
      },
      {
        code: 'ENG-2026-008',
        companyCode: 'CMP-008',
        fye: '2026-06-30',
        fees: 24500,
        pStart: '2026-09-15',
        pEnd: '2026-10-25',
        aStart: '2026-09-16',
        aEnd: '2026-10-24',
        docReceived: '2026-09-15',
        stage: 7,
        status: 'Completed',
        assistants: [liyanaId],
        remarks: 'All 7 audit stages completed within planned timeline.',
      },
      {
        code: 'ENG-2026-009',
        companyCode: 'CMP-009',
        fye: '2026-09-30',
        fees: 28000,
        pStart: '2026-12-01',
        pEnd: '2026-12-28',
        aStart: null,
        aEnd: null,
        docReceived: null,
        stage: 1,
        status: 'Not Started',
        assistants: [harithId],
        remarks: 'Scheduled for December 2026 planning cycle; awaiting document receipt.',
      },
      {
        code: 'ENG-2026-010',
        companyCode: 'CMP-010',
        fye: '2026-09-30',
        fees: 13500,
        pStart: '2026-12-05',
        pEnd: '2026-12-30',
        aStart: '2026-12-06',
        aEnd: null,
        docReceived: '2026-12-05',
        stage: 1,
        status: 'In Progress',
        assistants: [syukranId],
        remarks: 'Initial client records received; verifying bank statements.',
      },
      {
        code: 'ENG-2026-011',
        companyCode: 'CMP-001',
        fye: '2025-06-30',
        fees: 17500,
        pStart: '2025-09-15',
        pEnd: '2025-10-20',
        aStart: '2025-09-15',
        aEnd: '2025-10-19',
        docReceived: '2025-09-14',
        stage: 7,
        status: 'Completed',
        assistants: [harithId],
        remarks: 'Prior year statutory audit completed and lodged.',
      },
      {
        code: 'ENG-2027-001',
        companyCode: 'CMP-004',
        fye: '2026-10-31',
        fees: 27000,
        pStart: '2027-01-04',
        pEnd: '2027-01-29',
        aStart: null,
        aEnd: null,
        docReceived: null,
        stage: 1,
        status: 'Not Started',
        assistants: [hairielId, syukranId],
        remarks: 'January 2027 planning schedule; interim planning meeting set.',
      },
    ];

    const insertEngagement = db.prepare(`
      INSERT INTO audit_engagements (
        engagement_code, company_id, financial_year_ended, estimated_audit_fees,
        planned_start_date, planned_end_date, actual_start_date, actual_end_date,
        document_received_date, current_stage_number, status, reviewer_id, remarks, is_sample,
        completed_confirmed_by, completed_confirmed_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);

    const insertAssign = db.prepare(`
      INSERT INTO audit_assignments (engagement_id, user_id, assignment_role)
      VALUES (?, ?, ?)
    `);

    const insertRemark = db.prepare(`
      INSERT INTO audit_remarks (engagement_id, stage_number, user_id, remark_text, remark_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const insertIssue = db.prepare(`
      INSERT INTO audit_issues (engagement_id, stage_number, raised_by, title, description, severity, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertLog = db.prepare(`
      INSERT INTO activity_logs (engagement_id, company_id, user_id, action_type, previous_stage, new_stage, description, remarks, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    sampleEngagements.forEach((e, idx) => {
      const companyId = companyIds[e.companyCode];
      const isComp = e.status === 'Completed';
      const res = insertEngagement.run(
        e.code,
        companyId,
        e.fye,
        e.fees,
        e.pStart,
        e.pEnd,
        e.aStart,
        e.aEnd,
        e.docReceived,
        e.stage,
        e.status,
        liyanaId,
        e.remarks,
        isComp ? dylaId : null,
        isComp ? `${e.aEnd} 17:00:00` : null,
        dylaId
      );
      const engId = Number(res.lastInsertRowid);

      e.assistants.forEach((uid, aIdx) => {
        insertAssign.run(engId, uid, aIdx === 0 ? 'Lead Assistant' : 'Assistant');
      });

      createDefaultStageRecordsForEngagement(
        engId,
        e.stage,
        e.status,
        e.assistants[0] || null,
        liyanaId,
        e.aEnd,
        e.assistants[0] || adminId
      );

      if (idx === 0) {
        insertIssue.run(
          engId,
          3,
          liyanaId,
          'Missing 4 supplier invoices for Q4 raw materials',
          'Sample items #14, #19, #22 and #31 lack signed delivery orders and vendor tax invoices.',
          'High',
          'Amendment Required',
          `${todayISO} 11:20:00`
        );
        insertRemark.run(
          engId,
          3,
          liyanaId,
          'Please follow up with Encik Hafizuddin for missing vouchers before advancing to Second Senior Review.',
          'Review Comment',
          `${todayISO} 11:25:00`
        );
      }

      if (idx === 1) {
        insertIssue.run(
          engId,
          5,
          liyanaId,
          'Deferred tax schedule discrepancy on warehouse ROU assets',
          'Tax base adjustment for Port Klang warehouse lease differs by RM 14,200 from trial balance.',
          'Medium',
          'Open',
          `${todayISO} 15:10:00`
        );
      }

      if (idx < 7) {
        insertLog.run(
          engId,
          companyId,
          e.assistants[0] || adminId,
          'Stage Update',
          Math.max(1, e.stage - 1),
          e.stage,
          `Updated stage to Stage ${e.stage}`,
          e.remarks,
          `${todayISO} 10:${String(10 + idx * 5).padStart(2, '0')}:00`
        );
      }
    });
  });

  tx();
}

export function getReferenceDateISO(): string {
  const row = db.prepare('SELECT reference_date FROM system_settings WHERE id = 1').get() as { reference_date?: string } | undefined;
  if (row && row.reference_date && /^\d{4}-\d{2}-\d{2}$/.test(row.reference_date)) {
    return row.reference_date;
  }
  return new Date().toISOString().slice(0, 10);
}

export function diffDays(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO}T00:00:00Z`).getTime();
  const b = new Date(`${toISO}T00:00:00Z`).getTime();
  return Math.floor((b - a) / (1000 * 60 * 60 * 24));
}

export function diffMonths(fromISO: string, toISO: string): number {
  const [fy, fm] = fromISO.slice(0, 7).split('-').map(Number);
  const [ty, tm] = toISO.slice(0, 7).split('-').map(Number);
  return Math.max(0, (ty - fy) * 12 + (tm - fm));
}

export default db;
