-- APWTS Relational Database Schema (MySQL 8+ / MariaDB Compatible)
CREATE DATABASE IF NOT EXISTS apwts_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE apwts_db;

CREATE TABLE roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255)
);

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  staff_id VARCHAR(30) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  contact_number VARCHAR(40),
  position VARCHAR(100),
  role_id INT NOT NULL,
  account_status ENUM('Active', 'Inactive') DEFAULT 'Active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (role_id) REFERENCES roles(id)
);

CREATE TABLE companies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_code VARCHAR(30) NOT NULL UNIQUE,
  company_name VARCHAR(200) NOT NULL,
  registration_number VARCHAR(80) NOT NULL UNIQUE,
  address TEXT,
  contact_person VARCHAR(120),
  contact_designation VARCHAR(100),
  contact_number VARCHAR(40),
  fax_number VARCHAR(40),
  email VARCHAR(150),
  secretary_name VARCHAR(120),
  secretary_firm VARCHAR(150),
  secretary_contact VARCHAR(40),
  sst_number VARCHAR(60),
  tin_number VARCHAR(60),
  status ENUM('Active', 'Inactive') DEFAULT 'Active',
  general_remarks TEXT,
  is_sample TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_stages (
  stage_number INT PRIMARY KEY,
  title VARCHAR(150) NOT NULL,
  description TEXT,
  default_procedures JSON NOT NULL
);

CREATE TABLE audit_engagements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_code VARCHAR(40) NOT NULL UNIQUE,
  company_id INT NOT NULL,
  financial_year_ended DATE NOT NULL,
  estimated_audit_fees DECIMAL(12,2) DEFAULT 0.00,
  planned_start_date DATE NOT NULL,
  planned_end_date DATE NOT NULL,
  actual_start_date DATE NULL,
  actual_end_date DATE NULL,
  current_stage_number INT DEFAULT 1,
  status ENUM('Not Started', 'In Progress', 'Under Review', 'Pending Client Response', 'Completed') DEFAULT 'Not Started',
  reviewer_id INT NULL,
  remarks TEXT,
  is_sample TINYINT(1) DEFAULT 0,
  completed_confirmed_by INT NULL,
  completed_confirmed_at DATETIME NULL,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_company_fy (company_id, financial_year_ended),
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE RESTRICT,
  FOREIGN KEY (current_stage_number) REFERENCES audit_stages(stage_number),
  FOREIGN KEY (reviewer_id) REFERENCES users(id),
  FOREIGN KEY (completed_confirmed_by) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE audit_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NOT NULL,
  user_id INT NOT NULL,
  assignment_role ENUM('Lead Assistant', 'Assistant') DEFAULT 'Assistant',
  UNIQUE KEY uq_engagement_user (engagement_id, user_id),
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE engagement_stage_progress (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NOT NULL,
  stage_number INT NOT NULL,
  status ENUM('Not Started', 'In Progress', 'Completed', 'Pending / On Hold', 'Query Raised') DEFAULT 'Not Started',
  assigned_user_id INT NULL,
  completion_date DATE NULL,
  remarks TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_engagement_stage (engagement_id, stage_number),
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
  FOREIGN KEY (stage_number) REFERENCES audit_stages(stage_number),
  FOREIGN KEY (assigned_user_id) REFERENCES users(id)
);

CREATE TABLE stage_checklists (
  id INT AUTO_INCREMENT PRIMARY KEY,
  stage_progress_id INT NOT NULL,
  procedure_text VARCHAR(255) NOT NULL,
  is_completed TINYINT(1) DEFAULT 0,
  completed_by INT NULL,
  completed_at DATETIME NULL,
  FOREIGN KEY (stage_progress_id) REFERENCES engagement_stage_progress(id) ON DELETE CASCADE,
  FOREIGN KEY (completed_by) REFERENCES users(id)
);

CREATE TABLE audit_remarks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NOT NULL,
  stage_number INT NULL,
  user_id INT NOT NULL,
  remark_text TEXT NOT NULL,
  remark_type ENUM('General', 'Review Comment', 'Client Query', 'Resolution') DEFAULT 'General',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE audit_issues (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NOT NULL,
  stage_number INT NOT NULL,
  raised_by INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  severity ENUM('Low', 'Medium', 'High', 'Critical') DEFAULT 'Medium',
  status ENUM('Open', 'Amendment Required', 'Resolved') DEFAULT 'Open',
  resolution_notes TEXT,
  resolved_by INT NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
  FOREIGN KEY (raised_by) REFERENCES users(id),
  FOREIGN KEY (resolved_by) REFERENCES users(id)
);

CREATE TABLE audit_attachments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NOT NULL,
  stage_number INT NOT NULL,
  uploaded_by INT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120),
  file_size INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE,
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE TABLE activity_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NULL,
  company_id INT NULL,
  user_id INT NOT NULL,
  action_type VARCHAR(60) NOT NULL,
  previous_stage INT NULL,
  new_stage INT NULL,
  description VARCHAR(255) NOT NULL,
  remarks TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE SET NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE excel_import_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  uploaded_by INT NOT NULL,
  filename VARCHAR(255) NOT NULL,
  total_rows INT DEFAULT 0,
  imported_count INT DEFAULT 0,
  updated_count INT DEFAULT 0,
  duplicate_count INT DEFAULT 0,
  failed_count INT DEFAULT 0,
  mode VARCHAR(40) NOT NULL,
  summary_json JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE TABLE monthly_planning_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  engagement_id INT NOT NULL,
  planning_month INT NOT NULL,
  planning_year INT NOT NULL,
  status_snapshot VARCHAR(50) NOT NULL,
  was_carry_forward TINYINT(1) DEFAULT 0,
  months_overdue INT DEFAULT 0,
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_eng_month_year (engagement_id, planning_month, planning_year),
  FOREIGN KEY (engagement_id) REFERENCES audit_engagements(id) ON DELETE CASCADE
);
