-- ============================================================================
-- Migration: Wusite Denib Custom Governance, Approvals, Soft-Delete Trash,
-- Type-Based Attendance, Mezmur Exam Grades & Notifications/FCM
-- ============================================================================

CREATE TABLE IF NOT EXISTS org_departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  code VARCHAR(64) NOT NULL,
  name_am VARCHAR(160) NOT NULL,
  article_ref VARCHAR(64) NULL,
  default_modules_json TEXT NULL,
  is_oversight TINYINT(1) DEFAULT 0,
  sort_order INT DEFAULT 0,
  deleted_at DATETIME NULL,
  deleted_by VARCHAR(64) NULL,
  delete_reason TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_org_dept_tenant_code (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS org_sub_departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  department_id INT NOT NULL,
  code VARCHAR(64) NOT NULL,
  name_am VARCHAR(180) NOT NULL,
  sort_order INT DEFAULT 0,
  deleted_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_org_sub_dept (tenant_id, department_id)
);

CREATE TABLE IF NOT EXISTS member_org_assignments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  office_role VARCHAR(64) NOT NULL,
  department_id INT NULL,
  sub_department_id INT NULL,
  assigned_stage_group VARCHAR(64) NULL,
  granted_modules_json TEXT NULL,
  assigned_by VARCHAR(64) NULL,
  is_active TINYINT(1) DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_moa_tenant_user (tenant_id, user_id),
  INDEX idx_moa_tenant_role (tenant_id, office_role)
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  request_type VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  target_entity_type VARCHAR(64) NULL,
  target_entity_id VARCHAR(128) NULL,
  payload_json LONGTEXT NULL,
  initiated_by VARCHAR(64) NOT NULL,
  approval_mode VARCHAR(32) NOT NULL DEFAULT 'SINGLE',
  current_step INT DEFAULT 1,
  total_steps INT DEFAULT 1,
  required_approvers_json TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  expires_at DATETIME NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ar_tenant_status (tenant_id, status),
  INDEX idx_ar_type (tenant_id, request_type)
);

CREATE TABLE IF NOT EXISTS approval_votes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  voter_user_id VARCHAR(64) NOT NULL,
  voter_role_label VARCHAR(120) NULL,
  step_number INT DEFAULT 1,
  decision VARCHAR(24) NOT NULL,
  comment TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_vote_req_voter_step (request_id, voter_user_id, step_number)
);

CREATE TABLE IF NOT EXISTS acting_chair_delegations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  delegate_user_id VARCHAR(64) NOT NULL,
  approval_request_id INT NULL,
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NOT NULL,
  reason TEXT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_acd_tenant_status (tenant_id, status, ends_at)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL DEFAULT 'GENERAL',
  title VARCHAR(255) NOT NULL,
  body TEXT NULL,
  data_json TEXT NULL,
  is_read TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user_read (user_id, is_read, created_at)
);

CREATE TABLE IF NOT EXISTS device_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  tenant_id VARCHAR(64) NULL,
  fcm_token VARCHAR(512) NOT NULL,
  platform VARCHAR(32) DEFAULT 'unknown',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_device_token (user_id, fcm_token(191))
);
