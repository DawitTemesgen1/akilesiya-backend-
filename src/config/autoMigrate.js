const pool = require('./db');
const { WUSITE_DENIB_DEPARTMENTS } = require('../constants/wusiteDenibPreset');

const MIGRATION_STATEMENTS = [
  'ALTER TABLE tenants ADD COLUMN id_prefix VARCHAR(16) NULL AFTER name',
  "UPDATE tenants SET id_prefix = 'AMDE' WHERE (LOWER(name) LIKE '%amde%' OR name LIKE '%ዓምደ%') AND (id_prefix IS NULL OR id_prefix = '')",
  'ALTER TABLE users ADD COLUMN member_id VARCHAR(64) NULL UNIQUE AFTER id',
  'ALTER TABLE profiles ADD COLUMN title_maereg VARCHAR(100) NULL AFTER user_id',
  'ALTER TABLE profiles ADD COLUMN nationality VARCHAR(100) NULL AFTER gender',
  'ALTER TABLE profiles ADD COLUMN membership_type VARCHAR(100) NULL AFTER nationality',
  'ALTER TABLE profiles ADD COLUMN phone_number_2 VARCHAR(50) NULL AFTER phone_number',
  'ALTER TABLE profiles ADD COLUMN residential_address VARCHAR(255) NULL AFTER phone_number_2',
  'ALTER TABLE profiles ADD COLUMN address_ketema VARCHAR(120) NULL AFTER residential_address',
  'ALTER TABLE profiles ADD COLUMN address_sefer VARCHAR(120) NULL AFTER address_ketema',
  'ALTER TABLE profiles ADD COLUMN address_yebet_kutir VARCHAR(60) NULL AFTER address_sefer',
  'ALTER TABLE profiles ADD COLUMN telegram_username VARCHAR(100) NULL AFTER address_yebet_kutir',
  'ALTER TABLE profiles ADD COLUMN tiwlid VARCHAR(150) NULL AFTER telegram_username',
  'ALTER TABLE profiles ADD COLUMN confession_father_phone VARCHAR(50) NULL AFTER confession_father_name',
  'ALTER TABLE profiles ADD COLUMN confession_father_debir VARCHAR(255) NULL AFTER confession_father_phone',
  'ALTER TABLE profiles ADD COLUMN spiritual_education_level VARCHAR(255) NULL AFTER academic_level',
  'ALTER TABLE profiles ADD COLUMN abinet_education VARCHAR(255) NULL AFTER spiritual_education_level',
  'ALTER TABLE profiles ADD COLUMN sunday_school_start_year VARCHAR(50) NULL AFTER abinet_education',
  'ALTER TABLE profiles ADD COLUMN sub_department VARCHAR(255) NULL AFTER kifil',
  'ALTER TABLE profiles ADD COLUMN desired_service_department VARCHAR(255) NULL AFTER sub_department',
  'ALTER TABLE profiles ADD COLUMN future_goal TEXT NULL AFTER desired_service_department',
  'ALTER TABLE profiles ADD COLUMN talent TEXT NULL AFTER future_goal',
  'ALTER TABLE profiles ADD COLUMN emergency_contact_name VARCHAR(255) NULL AFTER parent_phone_number',
  'ALTER TABLE profiles ADD COLUMN emergency_contact_phone VARCHAR(50) NULL AFTER emergency_contact_name',
  'ALTER TABLE profiles ADD COLUMN emergency_contact_relation VARCHAR(100) NULL AFTER emergency_contact_phone',

  // --- Wusite Denib Governance, Soft-Delete Trash, Attendance Types & Mezmur Exam ---
  "ALTER TABLE profiles ADD COLUMN stage_group VARCHAR(64) NULL AFTER spiritual_class",
  "ALTER TABLE users ADD COLUMN approval_status VARCHAR(32) NOT NULL DEFAULT 'APPROVED'",
  'ALTER TABLE users ADD COLUMN deleted_at DATETIME NULL',
  'ALTER TABLE users ADD COLUMN deleted_by VARCHAR(64) NULL',
  'ALTER TABLE users ADD COLUMN delete_reason TEXT NULL',
  'ALTER TABLE private_posts ADD COLUMN deleted_at DATETIME NULL',
  'ALTER TABLE private_posts ADD COLUMN deleted_by VARCHAR(64) NULL',
  'ALTER TABLE private_posts ADD COLUMN delete_reason TEXT NULL',
  'ALTER TABLE family_links ADD COLUMN deleted_at DATETIME NULL',
  'ALTER TABLE family_links ADD COLUMN deleted_by VARCHAR(64) NULL',
  'ALTER TABLE family_links ADD COLUMN delete_reason TEXT NULL',
  'ALTER TABLE courses ADD COLUMN deleted_at DATETIME NULL',
  'ALTER TABLE courses ADD COLUMN deleted_by VARCHAR(64) NULL',
  'ALTER TABLE courses ADD COLUMN delete_reason TEXT NULL',
  "ALTER TABLE courses ADD COLUMN exam_type VARCHAR(32) NOT NULL DEFAULT 'academic'",
  "ALTER TABLE student_scores ADD COLUMN exam_type VARCHAR(32) NOT NULL DEFAULT 'academic'",
  "ALTER TABLE student_scores ADD COLUMN approval_status VARCHAR(32) NOT NULL DEFAULT 'PUBLISHED'",
  'ALTER TABLE attendance ADD COLUMN department_code VARCHAR(64) NULL',
  'ALTER TABLE attendance ADD COLUMN custom_title VARCHAR(255) NULL',
  'ALTER TABLE plans ADD COLUMN deleted_at DATETIME NULL',
  'ALTER TABLE plans ADD COLUMN deleted_by VARCHAR(64) NULL',
  'ALTER TABLE plans ADD COLUMN delete_reason TEXT NULL',
  'ALTER TABLE plan_departments ADD COLUMN deleted_at DATETIME NULL',
  'ALTER TABLE plan_departments ADD COLUMN deleted_by VARCHAR(64) NULL',
  'ALTER TABLE plan_departments ADD COLUMN delete_reason TEXT NULL',

  // --- New Governance, Approvals, Delegations & Notifications Tables ---
  `CREATE TABLE IF NOT EXISTS org_departments (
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
  )`,
  `CREATE TABLE IF NOT EXISTS org_sub_departments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(64) NOT NULL,
    department_id INT NOT NULL,
    code VARCHAR(64) NOT NULL,
    name_am VARCHAR(180) NOT NULL,
    sort_order INT DEFAULT 0,
    deleted_at DATETIME NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_org_sub_dept (tenant_id, department_id)
  )`,
  `CREATE TABLE IF NOT EXISTS member_org_assignments (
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
  )`,
  `CREATE TABLE IF NOT EXISTS approval_requests (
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
  )`,
  `CREATE TABLE IF NOT EXISTS approval_votes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    request_id INT NOT NULL,
    voter_user_id VARCHAR(64) NOT NULL,
    voter_role_label VARCHAR(120) NULL,
    step_number INT DEFAULT 1,
    decision VARCHAR(24) NOT NULL,
    comment TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_vote_req_voter_step (request_id, voter_user_id, step_number)
  )`,
  `CREATE TABLE IF NOT EXISTS acting_chair_delegations (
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
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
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
  )`,
  `CREATE TABLE IF NOT EXISTS device_tokens (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    tenant_id VARCHAR(64) NULL,
    fcm_token VARCHAR(512) NOT NULL,
    platform VARCHAR(32) DEFAULT 'unknown',
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_device_token (user_id, fcm_token(191))
  )`,
];

async function seedWusiteDenibPresetForTenant(tenantId) {
  const [[existing]] = await pool.query(
    'SELECT COUNT(*) AS cnt FROM org_departments WHERE tenant_id = ? AND deleted_at IS NULL',
    [tenantId]
  );
  if (existing && existing.cnt > 0) return false;

  for (const dept of WUSITE_DENIB_DEPARTMENTS) {
    const [res] = await pool.query(
      `INSERT IGNORE INTO org_departments
        (tenant_id, code, name_am, article_ref, default_modules_json, is_oversight, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        tenantId,
        dept.code,
        dept.name_am,
        dept.article_ref,
        JSON.stringify(dept.default_modules),
        dept.is_oversight,
        dept.sort_order,
      ]
    );
    let deptId = res.insertId;
    if (!deptId) {
      const [[row]] = await pool.query(
        'SELECT id FROM org_departments WHERE tenant_id = ? AND code = ?',
        [tenantId, dept.code]
      );
      deptId = row?.id;
    }
    if (deptId && Array.isArray(dept.sub_departments)) {
      let subOrder = 1;
      for (const sub of dept.sub_departments) {
        await pool.query(
          `INSERT INTO org_sub_departments (tenant_id, department_id, code, name_am, sort_order)
           SELECT ?, ?, ?, ?, ? FROM DUAL
           WHERE NOT EXISTS (
             SELECT 1 FROM org_sub_departments WHERE tenant_id = ? AND department_id = ? AND code = ?
           )`,
          [tenantId, deptId, sub.code, sub.name_am, subOrder++, tenantId, deptId, sub.code]
        );
      }
    }
  }
  return true;
}

/**
 * Safely ensures all required Member Portal, Wusite Denib Governance,
 * Approval Engine, Soft-Delete Trash & Notification tables/columns exist in MySQL.
 */
async function runAutoMigrations() {
  let applied = 0;
  for (const sql of MIGRATION_STATEMENTS) {
    try {
      await pool.query(sql);
      applied += 1;
    } catch (err) {
      if (
        err.code === 'ER_DUP_FIELDNAME' ||
        err.code === 'ER_DUP_KEYNAME' ||
        err.code === 'ER_TABLE_EXISTS_ERROR'
      ) {
        continue;
      }
      console.warn(`⚠️ [AutoMigrate] Skipped statement (${err.code || err.message})`);
    }
  }

  // Auto-seed Amdehaymanot Sunday School with the 11-department Wusite Denib preset if empty
  try {
    const [amdeTenants] = await pool.query(
      "SELECT id FROM tenants WHERE LOWER(name) LIKE '%amde%' OR name LIKE '%ዓምደ%'"
    );
    for (const t of amdeTenants) {
      await seedWusiteDenibPresetForTenant(t.id);
    }
  } catch (err) {
    console.warn(`⚠️ [AutoMigrate] Preset seed skipped: ${err.message}`);
  }

  if (applied > 0) {
    console.log(`✅ [AutoMigrate] Schema synced (${applied} update(s) applied).`);
  }
}

module.exports = { runAutoMigrations, seedWusiteDenibPresetForTenant };
