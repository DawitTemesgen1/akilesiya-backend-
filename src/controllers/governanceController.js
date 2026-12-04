const pool = require('../config/db');
const {
  STAGE_GROUPS,
  SPIRITUAL_CLASSES,
  ATTENDANCE_TYPES_BY_DEPT,
} = require('../constants/wusiteDenibPreset');
const { seedWusiteDenibPresetForTenant } = require('../config/autoMigrate');
const { notifyUsers } = require('../services/notificationService');

/**
 * Computes a user's live governance capabilities (including any active time-bound Acting Chair delegation).
 */
async function getUserGovernanceContext(tenantId, userId, legacyRole = '') {
  const [assignments] = await pool.query(
    `SELECT moa.*, d.code AS dept_code, d.name_am AS dept_name_am, d.is_oversight,
            sd.code AS sub_dept_code, sd.name_am AS sub_dept_name_am
     FROM member_org_assignments moa
     LEFT JOIN org_departments d ON moa.department_id = d.id
     LEFT JOIN org_sub_departments sd ON moa.sub_department_id = sd.id
     WHERE moa.tenant_id = ? AND moa.user_id = ? AND moa.is_active = 1`,
    [tenantId, userId]
  );

  // Check active time-bound Acting Chair delegation
  const [activeDelegations] = await pool.query(
    `SELECT * FROM acting_chair_delegations
     WHERE tenant_id = ? AND delegate_user_id = ? AND status = 'ACTIVE'
       AND NOW() BETWEEN starts_at AND ends_at
     ORDER BY ends_at DESC LIMIT 1`,
    [tenantId, userId]
  );

  // Auto-expire any stale delegations
  await pool.query(
    `UPDATE acting_chair_delegations
     SET status = 'EXPIRED'
     WHERE tenant_id = ? AND status = 'ACTIVE' AND ends_at < NOW()`,
    [tenantId]
  );

  const officeRoles = assignments.map((a) => a.office_role);
  const isSystemAdmin = (legacyRole || '').includes('system_admin');
  const isLegacySuperior = (legacyRole || '').includes('superior_admin');

  const isSebsabi = officeRoles.includes('sebsabi');
  const isActingSebsabi = activeDelegations.length > 0;
  const isEffectiveSebsabi = isSebsabi || isActingSebsabi || (isLegacySuperior && assignments.length === 0);
  const isMikitilSebsabi = officeRoles.includes('mikitil_sebsabi');
  const isWanaTsehafi = officeRoles.includes('wana_tsehafi');
  const isKutitir =
    officeRoles.includes('kutitir_head') ||
    officeRoles.includes('kutitir_member') ||
    assignments.some((a) => a.dept_code === 'kutitir');

  const headDeptIds = assignments
    .filter((a) => a.office_role === 'dept_head' || a.office_role === 'kutitir_head')
    .map((a) => a.department_id)
    .filter(Boolean);

  const headDeptCodes = assignments
    .filter((a) => a.office_role === 'dept_head' || a.office_role === 'kutitir_head')
    .map((a) => a.dept_code)
    .filter(Boolean);

  const astegniAssignment = assignments.find((a) => a.office_role === 'astegni');

  return {
    assignments,
    officeRoles,
    isSystemAdmin,
    isSebsabi,
    isActingSebsabi,
    activeDelegation: activeDelegations[0] || null,
    isEffectiveSebsabi,
    isMikitilSebsabi,
    isWanaTsehafi,
    isKutitir,
    headDeptIds,
    headDeptCodes,
    astegniStageGroup: astegniAssignment?.assigned_stage_group || null,
    canRestoreTrash: isKutitir || isEffectiveSebsabi || isWanaTsehafi || isSystemAdmin,
  };
}

/**
 * Syncs a user's legacy `users.role` comma-separated string from their active org assignments
 * so all existing middleware and Flutter screens stay 100% backwards-compatible.
 */
async function syncLegacyRolesForUser(tenantId, userId) {
  const [assignments] = await pool.query(
    `SELECT moa.office_role, moa.granted_modules_json, d.code AS dept_code
     FROM member_org_assignments moa
     LEFT JOIN org_departments d ON moa.department_id = d.id
     WHERE moa.tenant_id = ? AND moa.user_id = ? AND moa.is_active = 1`,
    [tenantId, userId]
  );

  const [[userRow]] = await pool.query('SELECT role FROM users WHERE id = ?', [userId]);
  const existing = (userRow?.role || '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  const roleSet = new Set();
  if (existing.includes('system_admin')) roleSet.add('system_admin');

  for (const a of assignments) {
    if (['sebsabi', 'mikitil_sebsabi', 'wana_tsehafi', 'kutitir_head'].includes(a.office_role)) {
      roleSet.add('superior_admin');
    }
    let mods = [];
    try {
      mods = a.granted_modules_json ? JSON.parse(a.granted_modules_json) : [];
    } catch (_) {}

    if (mods.includes('ATTENDANCE_MEZMUR') || mods.includes('ATTENDANCE_ABALAT') || mods.includes('ATTENDANCE_TMHRT') || a.office_role === 'astegni') {
      roleSet.add('attendance_admin');
    }
    if (mods.includes('GRADES_ACADEMIC') || mods.includes('GRADES_MEZMUR') || a.office_role === 'astegni') {
      roleSet.add('grade_admin');
    }
    if (mods.includes('LIBRARY')) roleSet.add('library_admin');
    if (mods.includes('PLANS')) roleSet.add('plan_admin');
    if (mods.includes('DEVELOPMENT')) roleSet.add('development_admin');
    if (mods.includes('LEARNING_CONTENT')) roleSet.add('learning_admin');
    if (mods.includes('POSTS')) roleSet.add('post_admin');
  }

  if (roleSet.size === 0) roleSet.add('user');
  await pool.query('UPDATE users SET role = ? WHERE id = ?', [[...roleSet].join(','), userId]);
}

// GET /api/governance/structure
const getStructure = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const myContext = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);

    const [departments] = await pool.query(
      `SELECT * FROM org_departments
       WHERE tenant_id = ? AND deleted_at IS NULL
       ORDER BY sort_order ASC, id ASC`,
      [tenantId]
    );

    const [subDepartments] = await pool.query(
      `SELECT * FROM org_sub_departments
       WHERE tenant_id = ? AND deleted_at IS NULL
       ORDER BY sort_order ASC, id ASC`,
      [tenantId]
    );

    const [assignments] = await pool.query(
      `SELECT moa.*, p.full_name, u.member_id, u.email,
              d.code AS dept_code, d.name_am AS dept_name_am,
              sd.code AS sub_dept_code, sd.name_am AS sub_dept_name_am
       FROM member_org_assignments moa
       JOIN users u ON moa.user_id = u.id
       LEFT JOIN profiles p ON u.id = p.user_id
       LEFT JOIN org_departments d ON moa.department_id = d.id
       LEFT JOIN org_sub_departments sd ON moa.sub_department_id = sd.id
       WHERE moa.tenant_id = ? AND moa.is_active = 1 AND u.deleted_at IS NULL
       ORDER BY moa.created_at DESC`,
      [tenantId]
    );

    const [activeDelegations] = await pool.query(
      `SELECT acd.*, p.full_name AS delegate_name
       FROM acting_chair_delegations acd
       LEFT JOIN profiles p ON acd.delegate_user_id = p.user_id
       WHERE acd.tenant_id = ? AND acd.status = 'ACTIVE' AND acd.ends_at >= NOW()
       ORDER BY acd.created_at DESC`,
      [tenantId]
    );

    const deptWithSubs = departments.map((d) => ({
      ...d,
      default_modules: d.default_modules_json ? JSON.parse(d.default_modules_json) : [],
      sub_departments: subDepartments.filter((sd) => sd.department_id === d.id),
    }));

    res.status(200).json({
      success: true,
      data: {
        departments: deptWithSubs,
        stage_groups: STAGE_GROUPS,
        spiritual_classes: SPIRITUAL_CLASSES,
        attendance_types_by_dept: ATTENDANCE_TYPES_BY_DEPT,
        assignments: assignments.map((a) => ({
          ...a,
          granted_modules: a.granted_modules_json ? JSON.parse(a.granted_modules_json) : [],
        })),
        active_delegations: activeDelegations,
        my_context: myContext,
      },
    });
  } catch (error) {
    console.error('[Governance.getStructure] Error:', error);
    res.status(500).json({ success: false, message: 'የመዋቅር መረጃ መጫን አልተሳካም።' });
  }
};

// POST /api/governance/preset/apply
const applyWusiteDenibPreset = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    if (!ctx.isEffectiveSebsabi && !ctx.isSystemAdmin) {
      return res.status(403).json({ success: false, message: 'ይህን ተግባር ለመፈጸም የሰብሳቢ ፈቃድ ያስፈልጋል።' });
    }
    const seeded = await seedWusiteDenibPresetForTenant(tenantId);
    res.status(200).json({
      success: true,
      message: seeded
        ? 'የዓምደ ሃይማኖት ውስጠ ደንብ 11 ክፍሎች በተሳካ ሁኔታ ተዘጋጅተዋል።'
        : 'የክፍሎች መዋቅር ቀድሞውኑ ተዘጋጅቷል።',
    });
  } catch (error) {
    console.error('[Governance.applyPreset] Error:', error);
    res.status(500).json({ success: false, message: 'መዋቅሩን ማዘጋጀት አልተሳካም።' });
  }
};

// POST /api/governance/departments
const createDepartment = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    if (!ctx.isEffectiveSebsabi && !ctx.isSystemAdmin) {
      return res.status(403).json({ success: false, message: 'አዲስ ክፍል መፍጠር የሚችለው ሰብሳቢ ብቻ ነው።' });
    }
    const { name_am, code, article_ref, default_modules } = req.body;
    if (!name_am || !name_am.trim()) {
      return res.status(400).json({ success: false, message: 'የክፍሉ ስም ያስፈልጋል።' });
    }
    const safeCode =
      (code && code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')) ||
      `dept_${Date.now()}`;
    const [result] = await pool.query(
      `INSERT INTO org_departments (tenant_id, code, name_am, article_ref, default_modules_json)
       VALUES (?, ?, ?, ?, ?)`,
      [tenantId, safeCode, name_am.trim(), article_ref || null, JSON.stringify(default_modules || ['PLANS'])]
    );
    res.status(201).json({
      success: true,
      message: 'አዲስ የአገልግሎት ክፍል ተፈጥሯል።',
      data: { id: result.insertId, code: safeCode, name_am: name_am.trim() },
    });
  } catch (error) {
    console.error('[Governance.createDepartment] Error:', error);
    res.status(500).json({ success: false, message: 'ክፍሉን መፍጠር አልተሳካም።' });
  }
};

// POST /api/governance/departments/:id/sub-departments
const createSubDepartment = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const departmentId = Number(req.params.id);
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);

    if (!ctx.isEffectiveSebsabi && !ctx.isSystemAdmin && !ctx.headDeptIds.includes(departmentId)) {
      return res.status(403).json({ success: false, message: 'ንዑስ ክፍል መፍጠር የሚችለው የክፍሉ ሰብሳቢ ብቻ ነው።' });
    }
    const { name_am, code } = req.body;
    if (!name_am || !name_am.trim()) {
      return res.status(400).json({ success: false, message: 'የንዑስ ክፍሉ ስም ያስፈልጋል።' });
    }
    const safeCode =
      (code && code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')) ||
      `sub_${Date.now()}`;
    const [result] = await pool.query(
      `INSERT INTO org_sub_departments (tenant_id, department_id, code, name_am)
       VALUES (?, ?, ?, ?)`,
      [tenantId, departmentId, safeCode, name_am.trim()]
    );
    res.status(201).json({
      success: true,
      message: 'ንዑስ ክፍል ተፈጥሯል።',
      data: { id: result.insertId, department_id: departmentId, code: safeCode, name_am: name_am.trim() },
    });
  } catch (error) {
    console.error('[Governance.createSubDepartment] Error:', error);
    res.status(500).json({ success: false, message: 'ንዑስ ክፍል መፍጠር አልተሳካም።' });
  }
};

// POST /api/governance/promote
// Enforces strict 2-Level Delegated Chain:
// - System Admin: initial sebsabi & kutitir_head
// - Sebsabi: top-level sra asifetsami (dept_head, mikitil_sebsabi, wana_tsehafi) ONLY
// - Dept Head: own dept_secretary, sub_dept_lead, astegni ONLY
const promoteMember = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    const {
      user_id,
      office_role,
      department_id,
      sub_department_id,
      assigned_stage_group,
      granted_modules,
    } = req.body;

    if (!user_id || !office_role) {
      return res.status(400).json({ success: false, message: 'አባል እና የኃላፊነት ሚና መመረጥ አለባቸው።' });
    }

    const topLevelExecutiveRoles = ['dept_head', 'mikitil_sebsabi', 'wana_tsehafi'];
    const bootstrapRoles = ['sebsabi', 'kutitir_head'];
    const deptDelegatedRoles = ['dept_secretary', 'sub_dept_lead', 'astegni', 'kutitir_member'];

    if (bootstrapRoles.includes(office_role)) {
      if (!ctx.isSystemAdmin) {
        return res.status(403).json({
          success: false,
          message: 'ሰብሳቢ ወይም የቁጥጥር ክፍል ሰብሳቢ መሾም የሚቻለው በሲስተም አስተዳዳሪ (መጀመሪያ) ወይም ከ50% በላይ በሥራ አስፈጻሚ ድምፅ ብቻ ነው።',
        });
      }
    } else if (topLevelExecutiveRoles.includes(office_role)) {
      if (!ctx.isEffectiveSebsabi && !ctx.isSystemAdmin) {
        return res.status(403).json({
          success: false,
          message: 'ዋና የክፍል ሰብሳቢዎችን (ሥራ አስፈጻሚ) መሾም የሚችለው ሰብሳቢ ብቻ ነው።',
        });
      }
    } else if (deptDelegatedRoles.includes(office_role)) {
      const deptIdNum = Number(department_id);
      if (!ctx.headDeptIds.includes(deptIdNum) && !ctx.isSystemAdmin) {
        return res.status(403).json({
          success: false,
          message: 'የክፍሉን ፀሐፊ እና ንዑሳን ክፍላት ተጠሪዎች መሾም የሚችለው የዚያ ክፍል ዋና ሰብሳቢ ብቻ ነው።',
        });
      }
    } else {
      return res.status(400).json({ success: false, message: 'ያልታወቀ የኃላፊነት ዓይነት።' });
    }

    // Resolve default modules if not explicitly provided
    let modulesToGrant = Array.isArray(granted_modules) ? granted_modules : null;
    if (!modulesToGrant && department_id) {
      const [[dept]] = await pool.query(
        'SELECT default_modules_json FROM org_departments WHERE id = ? AND tenant_id = ?',
        [department_id, tenantId]
      );
      modulesToGrant = dept?.default_modules_json ? JSON.parse(dept.default_modules_json) : [];
    }

    await pool.query(
      `INSERT INTO member_org_assignments
        (tenant_id, user_id, office_role, department_id, sub_department_id, assigned_stage_group, granted_modules_json, assigned_by, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        tenantId,
        user_id,
        office_role,
        department_id || null,
        sub_department_id || null,
        assigned_stage_group || null,
        JSON.stringify(modulesToGrant || []),
        req.user.id,
      ]
    );

    await syncLegacyRolesForUser(tenantId, user_id);

    await pool.query(
      `INSERT INTO audit_logs (tenant_id, admin_user_id, affected_user_id, action_type, action_description, new_value)
       VALUES (?, ?, ?, 'ROLE_CHANGE', ?, ?)`,
      [
        tenantId,
        req.user.id,
        user_id,
        `የኃላፊነት ሹመት፦ ${office_role}`,
        JSON.stringify({ office_role, department_id, sub_department_id, assigned_stage_group }),
      ]
    );

    await notifyUsers({
      tenantId,
      userIds: [user_id],
      type: 'ROLE_PROMOTED',
      title: 'አዲስ የአገልግሎት ኃላፊነት ተሰጥቶዎታል',
      body: `በሰንበት ት/ቤቱ ውስጥ አዲስ ኃላፊነት (${office_role}) ተመድበዋል።`,
      data: { office_role, department_id },
    });

    res.status(201).json({ success: true, message: 'ኃላፊነቱ በተሳካ ሁኔታ ተሰጥቷል።' });
  } catch (error) {
    console.error('[Governance.promoteMember] Error:', error);
    res.status(500).json({ success: false, message: 'ኃላፊነት መስጠት አልተሳካም።' });
  }
};

// DELETE /api/governance/assignments/:id (Soft deactivate; protects sebsabi & kutitir_head)
const revokeAssignment = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const assignmentId = Number(req.params.id);
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);

    const [[assignment]] = await pool.query(
      'SELECT * FROM member_org_assignments WHERE id = ? AND tenant_id = ? AND is_active = 1',
      [assignmentId, tenantId]
    );
    if (!assignment) {
      return res.status(404).json({ success: false, message: 'ምደባው አልተገኘም።' });
    }

    if (['sebsabi', 'kutitir_head'].includes(assignment.office_role) && !ctx.isSystemAdmin) {
      return res.status(403).json({
        success: false,
        message: 'ሰብሳቢን ወይም የቁጥጥር ክፍልን ለማንሳት ከ50% በላይ የሥራ አስፈጻሚ ድምፅ (የማጽደቂያ ጥያቄ) ያስፈልጋል።',
      });
    }

    const isDeptDelegated = ['dept_secretary', 'sub_dept_lead', 'astegni', 'kutitir_member'].includes(
      assignment.office_role
    );
    const canRevoke =
      ctx.isSystemAdmin ||
      (!isDeptDelegated && ctx.isEffectiveSebsabi) ||
      (isDeptDelegated && ctx.headDeptIds.includes(assignment.department_id));

    if (!canRevoke) {
      return res.status(403).json({ success: false, message: 'ይህን ኃላፊነት የማንሳት ፈቃድ የለዎትም።' });
    }

    await pool.query('UPDATE member_org_assignments SET is_active = 0 WHERE id = ?', [assignmentId]);
    await syncLegacyRolesForUser(tenantId, assignment.user_id);

    await pool.query(
      `INSERT INTO audit_logs (tenant_id, admin_user_id, affected_user_id, action_type, action_description, previous_value)
       VALUES (?, ?, ?, 'ROLE_CHANGE', ?, ?)`,
      [tenantId, req.user.id, assignment.user_id, `ኃላፊነት ተነስቷል፦ ${assignment.office_role}`, JSON.stringify(assignment)]
    );

    res.status(200).json({ success: true, message: 'ኃላፊነቱ በተሳካ ሁኔታ ተነስቷል።' });
  } catch (error) {
    console.error('[Governance.revokeAssignment] Error:', error);
    res.status(500).json({ success: false, message: 'ኃላፊነቱን ማንሳት አልተሳካም።' });
  }
};

module.exports = {
  getUserGovernanceContext,
  syncLegacyRolesForUser,
  getStructure,
  applyWusiteDenibPreset,
  createDepartment,
  createSubDepartment,
  promoteMember,
  revokeAssignment,
};
