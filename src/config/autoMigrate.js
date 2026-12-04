const pool = require('./db');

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
];

/**
 * Safely ensures all required Member Portal & 21-field ledger columns exist in MySQL.
 * Completely idempotent: skips existing columns without error.
 */
async function runAutoMigrations() {
  let applied = 0;
  for (const sql of MIGRATION_STATEMENTS) {
    try {
      await pool.query(sql);
      applied += 1;
    } catch (err) {
      if (err.code === 'ER_DUP_FIELDNAME' || err.code === 'ER_DUP_KEYNAME') {
        continue;
      }
      console.warn(`⚠️ [AutoMigrate] Skipped statement (${err.code || err.message})`);
    }
  }
  if (applied > 0) {
    console.log(`✅ [AutoMigrate] Schema synced (${applied} update(s) applied).`);
  }
}

module.exports = { runAutoMigrations };
