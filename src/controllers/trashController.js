const pool = require('../config/db');
const { getUserGovernanceContext } = require('./governanceController');

const TRASH_TABLES = {
  users: {
    label_am: 'አባላት',
    selectSql: `
      SELECT u.id, COALESCE(p.full_name, u.email, u.member_id) AS title,
             u.member_id AS subtitle, u.deleted_at, u.deleted_by, u.delete_reason,
             dp.full_name AS deleted_by_name
      FROM users u
      LEFT JOIN profiles p ON u.id = p.user_id
      LEFT JOIN profiles dp ON u.deleted_by = dp.user_id
      WHERE u.tenant_id = ? AND u.deleted_at IS NOT NULL
      ORDER BY u.deleted_at DESC
    `,
    restoreSql: 'UPDATE users SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL, is_active = 1 WHERE id = ? AND tenant_id = ?',
  },
  private_posts: {
    label_am: 'ጽሑፎች',
    selectSql: `
      SELECT pp.id, pp.title, pp.type AS subtitle, pp.deleted_at, pp.deleted_by, pp.delete_reason,
             dp.full_name AS deleted_by_name
      FROM private_posts pp
      LEFT JOIN profiles dp ON pp.deleted_by = dp.user_id
      WHERE pp.tenant_id = ? AND pp.deleted_at IS NOT NULL
      ORDER BY pp.deleted_at DESC
    `,
    restoreSql: 'UPDATE private_posts SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE id = ? AND tenant_id = ?',
  },
  family_links: {
    label_am: 'የቤተሰብ ትስስሮች',
    selectSql: `
      SELECT fl.id,
             CONCAT(COALESCE(pp.full_name, 'ወላጅ'), ' → ', COALESCE(sp.full_name, 'ተማሪ')) AS title,
             'የቤተሰብ ትስስር' AS subtitle, fl.deleted_at, fl.deleted_by, fl.delete_reason,
             dp.full_name AS deleted_by_name
      FROM family_links fl
      JOIN users u ON fl.student_user_id = u.id
      LEFT JOIN profiles pp ON fl.parent_user_id = pp.user_id
      LEFT JOIN profiles sp ON fl.student_user_id = sp.user_id
      LEFT JOIN profiles dp ON fl.deleted_by = dp.user_id
      WHERE u.tenant_id = ? AND fl.deleted_at IS NOT NULL
      ORDER BY fl.deleted_at DESC
    `,
    restoreSql: 'UPDATE family_links SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE id = ?',
  },
  courses: {
    label_am: 'ትምህርቶች',
    selectSql: `
      SELECT c.id, c.course_name AS title, c.spiritual_class AS subtitle,
             c.deleted_at, c.deleted_by, c.delete_reason,
             dp.full_name AS deleted_by_name
      FROM courses c
      LEFT JOIN profiles dp ON c.deleted_by = dp.user_id
      WHERE c.tenant_id = ? AND c.deleted_at IS NOT NULL
      ORDER BY c.deleted_at DESC
    `,
    restoreSql: 'UPDATE courses SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE id = ? AND tenant_id = ?',
  },
  plans: {
    label_am: 'እቅዶች',
    selectSql: `
      SELECT pl.id, pl.title, CAST(pl.academic_year AS CHAR) AS subtitle,
             pl.deleted_at, pl.deleted_by, pl.delete_reason,
             dp.full_name AS deleted_by_name
      FROM plans pl
      WHERE pl.tenant_id = ? AND pl.deleted_at IS NOT NULL
      ORDER BY pl.deleted_at DESC
    `,
    restoreSql: 'UPDATE plans SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE id = ? AND tenant_id = ?',
  },
};

// GET /api/trash
const listTrash = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    if (!ctx.canRestoreTrash) {
      return res.status(403).json({
        success: false,
        message: 'መጣያን ማየት የሚችሉት ቁጥጥር ክፍል፣ ሰብሳቢ እና ዋና ጸሐፊ ብቻ ናቸው።',
      });
    }

    const items = [];
    for (const [entityType, cfg] of Object.entries(TRASH_TABLES)) {
      try {
        const [rows] = await pool.query(cfg.selectSql, [tenantId]);
        for (const r of rows) {
          items.push({
            entity_type: entityType,
            entity_label: cfg.label_am,
            id: String(r.id),
            title: r.title || 'ያልታወቀ',
            subtitle: r.subtitle || '',
            deleted_at: r.deleted_at,
            deleted_by: r.deleted_by,
            deleted_by_name: r.deleted_by_name || 'አስተዳዳሪ',
            delete_reason: r.delete_reason || '',
          });
        }
      } catch (err) {
        // Gracefully skip if a table schema differs
        console.warn(`[Trash.list] Skipped ${entityType}: ${err.message}`);
      }
    }

    items.sort((a, b) => new Date(b.deleted_at) - new Date(a.deleted_at));
    res.status(200).json({ success: true, data: items });
  } catch (error) {
    console.error('[Trash.list] Error:', error);
    res.status(500).json({ success: false, message: 'መጣያን መጫን አልተሳካም።' });
  }
};

// POST /api/trash/restore
const restoreTrashItem = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    if (!ctx.canRestoreTrash) {
      return res.status(403).json({
        success: false,
        message: 'ከመጣያ መመለስ የሚችሉት ቁጥጥር ክፍል፣ ሰብሳቢ እና ዋና ጸሐፊ ብቻ ናቸው።',
      });
    }

    const { entity_type, id } = req.body;
    const cfg = TRASH_TABLES[entity_type];
    if (!cfg || !id) {
      return res.status(400).json({ success: false, message: 'የሚመለሰው መረጃ አልተገኘም።' });
    }

    const params = entity_type === 'family_links' ? [id] : [id, tenantId];
    await pool.query(cfg.restoreSql, params);

    await pool.query(
      `INSERT INTO audit_logs (tenant_id, admin_user_id, action_type, action_description, new_value)
       VALUES (?, ?, 'TRASH_RESTORE', ?, ?)`,
      [tenantId, req.user.id, `ከመጣያ ተመልሷል (${cfg.label_am})`, JSON.stringify({ entity_type, id })]
    );

    res.status(200).json({ success: true, message: 'መረጃው ከመጣያ በተሳካ ሁኔታ ተመልሷል።' });
  } catch (error) {
    console.error('[Trash.restore] Error:', error);
    res.status(500).json({ success: false, message: 'መረጃውን መመለስ አልተሳካም።' });
  }
};

module.exports = { listTrash, restoreTrashItem };
