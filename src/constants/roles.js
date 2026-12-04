/**
 * Canonical RBAC Roles for Akilesiya Multi-Tenant Platform
 */
const ROLES = Object.freeze({
  USER: 'user',
  SYSTEM_ADMIN: 'system_admin',
  SUPERIOR_ADMIN: 'superior_admin',
  MANAGER: 'manager',
  PLAN_ADMIN: 'plan_admin',
  DEVELOPMENT_ADMIN: 'development_admin',
  GRADE_ADMIN: 'grade_admin',
  ATTENDANCE_ADMIN: 'attendance_admin',
  LIBRARIAN: 'librarian',
  LIBRARY_ADMIN: 'library_admin',
  LEARNING_ADMIN: 'learning_admin',
});

module.exports = { ROLES };
