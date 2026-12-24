import * as XLSX from 'xlsx';
import db, { createDefaultStageRecordsForEngagement } from './db.ts';
import { logActivity } from './queries.ts';
import { AUDIT_STAGES } from './stages.ts';

export interface ColumnMapping {
  no?: string;
  company_name: string;
  financial_year_ended: string;
  audit_assistant?: string;
  estimated_audit_fees?: string;
  planned_start_date: string;
  planned_end_date: string;
  actual_start_date?: string;
  actual_end_date?: string;
  current_stage?: string;
  audit_status?: string;
  remarks?: string;
}

export interface ValidatedImportRow {
  rowIndex: number;
  raw: Record<string, unknown>;
  company_name: string;
  matched_company_id: number | null;
  financial_year_ended: string;
  assistant_ids: number[];
  assistant_names_matched: string[];
  unmatched_assistants: string[];
  trainee_name: string;
  estimated_audit_fees: number;
  planned_start_date: string;
  planned_end_date: string;
  actual_start_date: string | null;
  actual_end_date: string | null;
  current_stage_number: number;
  status: string;
  remarks: string;
  existing_engagement_id: number | null;
  validation_status: 'valid_new' | 'duplicate_existing' | 'duplicate_in_file' | 'invalid';
  errors: string[];
  warnings: string[];
}

const VALID_STATUSES = [
  'Not Started',
  'In Progress',
  'Under Review',
  'Pending Client Response',
  'Completed',
];

export function normalizeDateValue(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;

  if (typeof val === 'number' && val > 20000 && val < 90000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }

  const s = String(val).trim();
  if (!s) return null;

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // YYYY/MM/DD
  const ymdSlash = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return null;
}

export function normalizeStageNumber(val: unknown): number {
  if (val === null || val === undefined || val === '') return 1;
  const s = String(val).trim();
  const numMatch = s.match(/\b([1-7])\b/);
  if (numMatch) return Number(numMatch[1]);
  const lower = s.toLowerCase();
  const found = AUDIT_STAGES.find(
    (st) =>
      st.title.toLowerCase() === lower ||
      st.title.toLowerCase().includes(lower) ||
      lower.includes(st.title.toLowerCase())
  );
  return found ? found.stage_number : 1;
}

export function normalizeStatusValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return 'Not Started';
  const s = String(val).trim().toLowerCase();
  const exact = VALID_STATUSES.find((st) => st.toLowerCase() === s);
  if (exact) return exact;
  if (s.includes('complete') || s.includes('done') || s.includes('closed')) return 'Completed';
  if (s.includes('review')) return 'Under Review';
  if (s.includes('pending') || s.includes('client') || s.includes('hold')) return 'Pending Client Response';
  if (s.includes('progress') || s.includes('active') || s.includes('ongoing') || s.includes('overdue')) return 'In Progress';
  return 'Not Started';
}

export function parseSpreadsheetBuffer(buffer: Buffer): {
  sheetName: string;
  headers: string[];
  rows: Record<string, unknown>[];
  suggestedMapping: Partial<ColumnMapping>;
} {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Uploaded workbook contains no sheets.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (rawMatrix.length === 0) {
    throw new Error('Uploaded sheet is empty.');
  }

  // Locate header row (first row with >= 2 non-empty cells)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(10, rawMatrix.length); i++) {
    const nonEmpty = (rawMatrix[i] || []).filter((c) => String(c).trim() !== '').length;
    if (nonEmpty >= 2) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = (rawMatrix[headerRowIdx] || [])
    .map((h, idx) => {
      const t = String(h).trim();
      return t || `Column_${idx + 1}`;
    });

  const rows: Record<string, unknown>[] = [];
  for (let r = headerRowIdx + 1; r < rawMatrix.length; r++) {
    const rowArr = rawMatrix[r] || [];
    const hasValue = rowArr.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasValue) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, cIdx) => {
      obj[h] = rowArr[cIdx] ?? '';
    });
    rows.push(obj);
  }

  const findHeader = (patterns: RegExp[]): string | undefined => {
    for (const pat of patterns) {
      const match = headers.find((h) => pat.test(h.toLowerCase()));
      if (match) return match;
    }
    return undefined;
  };

  const suggestedMapping: Partial<ColumnMapping> = {
    no: findHeader([/^no\.?$/, /^#$/, /bil/, /serial/]),
    company_name: findHeader([/company\s*name/, /^company$/, /client/]),
    financial_year_ended: findHeader([/financial\s*year/, /fye/, /year\s*end/]),
    audit_assistant: findHeader([/audit\s*assistant/, /assistant/, /staff/, /assignee/]),
    estimated_audit_fees: findHeader([/estimated\s*audit\s*fees?/, /audit\s*fees?/, /fees?/]),
    planned_start_date: findHeader([/planned\s*start/, /plan\s*start/, /start\s*date/]),
    planned_end_date: findHeader([/planned\s*end/, /plan\s*end/, /due\s*date/, /end\s*date/]),
    actual_start_date: findHeader([/actual\s*start/]),
    actual_end_date: findHeader([/actual\s*end/, /completion\s*date/]),
    current_stage: findHeader([/current\s*(audit\s*)?stage/, /^stage$/]),
    audit_status: findHeader([/audit\s*status/, /^status$/]),
    remarks: findHeader([/remark/, /notes?/, /comment/]),
  };

  return { sheetName, headers, rows, suggestedMapping };
}

export function validateMappedRows(
  rows: Record<string, unknown>[],
  mapping: ColumnMapping
): ValidatedImportRow[] {
  const companies = db
    .prepare('SELECT id, company_name FROM companies')
    .all() as Array<{ id: number; company_name: string }>;
  const companyMap = new Map<string, number>();
  for (const c of companies) {
    companyMap.set(c.company_name.trim().toLowerCase(), c.id);
  }

  const staff = db
    .prepare(
      `
      SELECT u.id, u.staff_id, u.full_name, u.email, r.code as role_code
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.account_status = 'Active'
    `
    )
    .all() as Array<{
    id: number;
    staff_id: string;
    full_name: string;
    email: string;
    role_code: string;
  }>;

  const existingEngagements = db
    .prepare('SELECT id, company_id, financial_year_ended FROM audit_engagements')
    .all() as Array<{ id: number; company_id: number; financial_year_ended: string }>;
  const engKeyMap = new Map<string, number>();
  for (const e of existingEngagements) {
    engKeyMap.set(`${e.company_id}::${e.financial_year_ended}`, e.id);
  }

  const seenInFile = new Set<string>();

  return rows.map((raw, idx) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const companyName = String(raw[mapping.company_name] ?? '').trim();
    if (!companyName) {
      errors.push('Missing Company Name.');
    }

    const fye = normalizeDateValue(raw[mapping.financial_year_ended]);
    if (!fye) {
      errors.push('Missing or invalid Financial Year Ended date.');
    }

    const pStart = normalizeDateValue(raw[mapping.planned_start_date]);
    if (!pStart) {
      errors.push('Missing or invalid Planned Start Date.');
    }

    const pEnd = normalizeDateValue(raw[mapping.planned_end_date]);
    if (!pEnd) {
      errors.push('Missing or invalid Planned End Date.');
    }

    if (pStart && pEnd && pEnd < pStart) {
      errors.push('Planned End Date cannot be earlier than Planned Start Date.');
    }

    const aStart = mapping.actual_start_date
      ? normalizeDateValue(raw[mapping.actual_start_date])
      : null;
    const aEnd = mapping.actual_end_date
      ? normalizeDateValue(raw[mapping.actual_end_date])
      : null;

    const rawFees = mapping.estimated_audit_fees ? raw[mapping.estimated_audit_fees] : 0;
    const cleanedFeeStr = String(rawFees ?? '0').replace(/[^0-9.-]/g, '');
    const fees = cleanedFeeStr ? Number(cleanedFeeStr) : 0;
    const validFees = Number.isFinite(fees) && fees >= 0 ? fees : 0;
    if (mapping.estimated_audit_fees && cleanedFeeStr && !Number.isFinite(fees)) {
      warnings.push('Invalid fee format; defaulted to 0.');
    }

    const stageNum = mapping.current_stage
      ? normalizeStageNumber(raw[mapping.current_stage])
      : 1;
    let status = mapping.audit_status
      ? normalizeStatusValue(raw[mapping.audit_status])
      : 'Not Started';

    if (aEnd && status !== 'Completed') {
      status = 'Completed';
    }

    const remarks = mapping.remarks ? String(raw[mapping.remarks] ?? '').trim() : '';

    // Match assistants (comma or semicolon separated)
    const assistantRaw = mapping.audit_assistant
      ? String(raw[mapping.audit_assistant] ?? '').trim()
      : '';
    const assistantIds: number[] = [];
    const assistantMatched: string[] = [];
    const unmatchedAssistants: string[] = [];

    let traineeName = 'trainee';

    if (assistantRaw) {
      const tokens = assistantRaw
        .split(/[,;/]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      for (const tok of tokens) {
        const low = tok.toLowerCase();
        if (low === 'trainee' || low.endsWith('(trainee)')) {
          traineeName = tok;
          continue;
        }
        const found = staff.find(
          (u) =>
            u.full_name.toLowerCase() === low ||
            u.email.toLowerCase() === low ||
            u.staff_id.toLowerCase() === low ||
            u.full_name.toLowerCase().includes(low)
        );
        if (found) {
          if (!assistantIds.includes(found.id)) {
            assistantIds.push(found.id);
            assistantMatched.push(found.full_name);
          }
        } else {
          unmatchedAssistants.push(tok);
        }
      }
      if (unmatchedAssistants.length > 0) {
        warnings.push(`Unmatched assistant(s): ${unmatchedAssistants.join(', ')}`);
      }
    } else {
      warnings.push('No Audit Assistant specified; will remain unassigned.');
    }

    const matchedCompanyId = companyName
      ? companyMap.get(companyName.toLowerCase()) ?? null
      : null;
    if (companyName && !matchedCompanyId) {
      warnings.push('New company will be registered in Company Directory.');
    }

    let existingEngId: number | null = null;
    if (matchedCompanyId && fye) {
      existingEngId = engKeyMap.get(`${matchedCompanyId}::${fye}`) ?? null;
    }

    const fileKey = `${companyName.toLowerCase()}::${fye || ''}`;
    let validationStatus: ValidatedImportRow['validation_status'] = 'valid_new';
    if (errors.length > 0) {
      validationStatus = 'invalid';
    } else if (seenInFile.has(fileKey)) {
      validationStatus = 'duplicate_in_file';
      errors.push('Duplicate row within uploaded spreadsheet for same Company & Financial Year Ended.');
    } else if (existingEngId) {
      validationStatus = 'duplicate_existing';
      warnings.push('Matching audit engagement already exists for this Company and Financial Year Ended.');
    }

    if (companyName && fye) {
      seenInFile.add(fileKey);
    }

    return {
      rowIndex: idx + 1,
      raw,
      company_name: companyName,
      matched_company_id: matchedCompanyId,
      financial_year_ended: fye || '',
      assistant_ids: assistantIds,
      assistant_names_matched: assistantMatched,
      unmatched_assistants: unmatchedAssistants,
      trainee_name: traineeName,
      estimated_audit_fees: validFees,
      planned_start_date: pStart || '',
      planned_end_date: pEnd || '',
      actual_start_date: aStart,
      actual_end_date: aEnd,
      current_stage_number: stageNum,
      status,
      remarks,
      existing_engagement_id: existingEngId,
      validation_status: validationStatus,
      errors,
      warnings,
    };
  });
}

export function executeValidatedImport(params: {
  rows: ValidatedImportRow[];
  mode: 'skip' | 'update';
  filename: string;
  userId: number;
}): {
  total_rows: number;
  imported_count: number;
  updated_count: number;
  duplicate_count: number;
  failed_count: number;
  details: Array<{ rowIndex: number; company_name: string; result: string; message: string }>;
} {
  let importedCount = 0;
  let updatedCount = 0;
  let duplicateCount = 0;
  let failedCount = 0;
  const details: Array<{ rowIndex: number; company_name: string; result: string; message: string }> = [];

  const defaultReviewer = db
    .prepare(
      `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'reviewer' AND u.account_status = 'Active' LIMIT 1`
    )
    .get() as { id: number } | undefined;

  const insertCompany = db.prepare(`
    INSERT INTO companies (company_code, company_name, registration_number, status, general_remarks, is_sample)
    VALUES (?, ?, ?, 'Active', 'Auto-registered via Excel Audit Planning import.', 0)
  `);

  const insertEng = db.prepare(`
    INSERT INTO audit_engagements (
      engagement_code, company_id, financial_year_ended, estimated_audit_fees,
      planned_start_date, planned_end_date, actual_start_date, actual_end_date,
      trainee_name, current_stage_number, status, reviewer_id, remarks, is_sample, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  const updateEng = db.prepare(`
    UPDATE audit_engagements
    SET estimated_audit_fees = ?,
        planned_start_date = ?,
        planned_end_date = ?,
        actual_start_date = COALESCE(?, actual_start_date),
        actual_end_date = COALESCE(?, actual_end_date),
        trainee_name = ?,
        current_stage_number = ?,
        status = ?,
        remarks = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `);

  const deleteAssigns = db.prepare('DELETE FROM audit_assignments WHERE engagement_id = ?');
  const insertAssign = db.prepare(
    'INSERT OR IGNORE INTO audit_assignments (engagement_id, user_id, assignment_role) VALUES (?, ?, ?)'
  );

  const tx = db.transaction(() => {
    for (const row of params.rows) {
      if (row.validation_status === 'invalid') {
        failedCount++;
        details.push({
          rowIndex: row.rowIndex,
          company_name: row.company_name || '(Empty)',
          result: 'Failed',
          message: row.errors.join(' '),
        });
        continue;
      }

      if (row.validation_status === 'duplicate_in_file') {
        duplicateCount++;
        details.push({
          rowIndex: row.rowIndex,
          company_name: row.company_name,
          result: 'Duplicate (In File)',
          message: 'Skipped intra-file duplicate for same Company & FYE.',
        });
        continue;
      }

      // Find or create company without duplicating
      let companyId = row.matched_company_id;
      if (!companyId) {
        const existingComp = db
          .prepare('SELECT id FROM companies WHERE LOWER(TRIM(company_name)) = LOWER(TRIM(?))')
          .get(row.company_name) as { id: number } | undefined;
        if (existingComp) {
          companyId = existingComp.id;
        } else {
          const countRow = db.prepare('SELECT COUNT(*) as cnt FROM companies').get() as { cnt: number };
          const code = `CMP-${String(countRow.cnt + 101).padStart(3, '0')}`;
          const tempReg = `PENDING-REG-${Date.now().toString().slice(-5)}-${row.rowIndex}`;
          companyId = Number(insertCompany.run(code, row.company_name, tempReg).lastInsertRowid);
        }
      }

      const existingEng = db
        .prepare('SELECT id FROM audit_engagements WHERE company_id = ? AND financial_year_ended = ?')
        .get(companyId, row.financial_year_ended) as { id: number } | undefined;

      if (existingEng) {
        if (params.mode === 'skip') {
          duplicateCount++;
          details.push({
            rowIndex: row.rowIndex,
            company_name: row.company_name,
            result: 'Duplicate (Skipped)',
            message: 'Existing assignment preserved.',
          });
          continue;
        } else {
          // Update existing assignment
          updateEng.run(
            row.estimated_audit_fees,
            row.planned_start_date,
            row.planned_end_date,
            row.actual_start_date,
            row.actual_end_date,
            row.trainee_name || 'trainee',
            row.current_stage_number,
            row.status,
            row.remarks,
            existingEng.id
          );
          if (row.assistant_ids.length > 0) {
            deleteAssigns.run(existingEng.id);
            row.assistant_ids.forEach((uid, i) => {
              insertAssign.run(existingEng.id, uid, i === 0 ? 'Lead Assistant' : 'Assistant');
            });
          }
          logActivity({
            engagementId: existingEng.id,
            companyId,
            userId: params.userId,
            actionType: 'Excel Import Update',
            newStage: row.current_stage_number,
            description: `Updated engagement via Excel import (${params.filename})`,
            remarks: row.remarks,
          });
          updatedCount++;
          details.push({
            rowIndex: row.rowIndex,
            company_name: row.company_name,
            result: 'Updated',
            message: 'Existing assignment updated from spreadsheet.',
          });
          continue;
        }
      }

      // Insert new engagement
      const engCount = db.prepare('SELECT COUNT(*) as cnt FROM audit_engagements').get() as { cnt: number };
      const engCode = `ENG-${row.planned_start_date.slice(0, 4)}-${String(engCount.cnt + 101).padStart(3, '0')}`;
      const engId = Number(
        insertEng.run(
          engCode,
          companyId,
          row.financial_year_ended,
          row.estimated_audit_fees,
          row.planned_start_date,
          row.planned_end_date,
          row.actual_start_date,
          row.actual_end_date,
          row.trainee_name || 'trainee',
          row.current_stage_number,
          row.status,
          defaultReviewer?.id || null,
          row.remarks,
          params.userId
        ).lastInsertRowid
      );

      row.assistant_ids.forEach((uid, i) => {
        insertAssign.run(engId, uid, i === 0 ? 'Lead Assistant' : 'Assistant');
      });

      createDefaultStageRecordsForEngagement(
        engId,
        row.current_stage_number,
        row.status,
        row.assistant_ids[0] || null,
        defaultReviewer?.id || null,
        row.actual_end_date,
        params.userId
      );

      logActivity({
        engagementId: engId,
        companyId,
        userId: params.userId,
        actionType: 'Excel Import',
        newStage: row.current_stage_number,
        description: `Imported new audit engagement from ${params.filename}`,
        remarks: row.remarks,
      });

      importedCount++;
      details.push({
        rowIndex: row.rowIndex,
        company_name: row.company_name,
        result: 'Imported',
        message: `Created ${engCode} with 7-stage tracker.`,
      });
    }

    db.prepare(
      `
      INSERT INTO excel_import_logs (
        uploaded_by, filename, total_rows, imported_count, updated_count,
        duplicate_count, failed_count, mode, summary_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).run(
      params.userId,
      params.filename,
      params.rows.length,
      importedCount,
      updatedCount,
      duplicateCount,
      failedCount,
      params.mode,
      JSON.stringify(details)
    );
  });

  tx();

  return {
    total_rows: params.rows.length,
    imported_count: importedCount,
    updated_count: updatedCount,
    duplicate_count: duplicateCount,
    failed_count: failedCount,
    details,
  };
}

export function buildPlanningTemplateBuffer(): Buffer {
  const sampleRows = [
    {
      'No.': 1,
      'Company Name': 'Vista Maritime Shipping Sdn. Bhd.',
      'Financial Year Ended': '2026-08-31',
      'Audit Assistant': 'Harith Amsyar, trainee',
      'Estimated Audit Fees': 21000,
      'Planned Start Date': '2026-12-01',
      'Planned End Date': '2026-12-29',
      'Actual Start Date': '',
      'Actual End Date': '',
      'Current Audit Stage': 'Stage 1: Receive Document',
      'Audit Status': 'Not Started',
      Remarks: 'New client planning schedule for Dec 2026.',
    },
    {
      'No.': 2,
      'Company Name': 'Puncak Niaga Packaging Sdn. Bhd.',
      'Financial Year Ended': '2026-07-31',
      'Audit Assistant': 'Hairiel, trainee',
      'Estimated Audit Fees': 17500,
      'Planned Start Date': '2026-11-15',
      'Planned End Date': '2026-12-22',
      'Actual Start Date': '2026-11-16',
      'Actual End Date': '',
      'Current Audit Stage': 'Stage 2: Start Working',
      'Audit Status': 'In Progress',
      Remarks: 'Two assistants assigned for inventory sampling.',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Audit Planning');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildReportWorkbookBuffer(
  sheetTitle: string,
  rows: Array<Record<string, string | number>>
): Buffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Message: 'No records matched selected filters.' }]);
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle.slice(0, 31));
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
