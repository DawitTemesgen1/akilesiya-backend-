const pool = require('../config/db');
const { getUserGovernanceContext, syncLegacyRolesForUser } = require('./governanceController');
const { notifyUsers, notifyGovernanceRoles } = require('../services/notificationService');

async function getSraAsifetsamiUserIds(tenantId) {
  const [rows] = await pool.query(
    `SELECT DISTINCT user_id FROM member_org_assignments
     WHERE tenant_id = ? AND is_active = 1
       AND office_role IN ('sebsabi', 'mikitil_sebsabi', 'wana_tsehafi', 'dept_head', 'kutitir_head')`,
    [tenantId]
  );
  return rows.map((r) => String(r.user_id));
}

/**
 * Executes the approved payload once an approval_request reaches APPROVED status.
 */
async function executeApprovedRequest(request, approverUserId) {
  const tenantId = request.tenant_id;
  let payload = {};
  try {
    payload = request.payload_json ? JSON.parse(request.payload_json) : {};
  } catch (_) {}

  switch (request.request_type) {
    case 'NEW_MEMBER': {
      if (request.target_entity_id) {
        await pool.query(
          "UPDATE users SET approval_status = 'APPROVED', is_active = 1 WHERE id = ? AND tenant_id = ?",
          [request.target_entity_id, tenantId]
        );
        await notifyUsers({
          tenantId,
          userIds: [request.initiated_by],
          type: 'APPROVAL_RESOLVED',
          title: 'አዲስ አባል ጸድቋል',
          body: `${request.title} በዋና ጸሐፊ ጸድቆ አገልግሎት ጀምሯል።`,
          data: { request_id: request.id },
        });
      }
      break;
    }

    case 'ACTING_CHAIR': {
      const { delegate_user_id, starts_at, ends_at, reason } = payload;
      await pool.query(
        `INSERT INTO acting_chair_delegations
          (tenant_id, delegate_user_id, approval_request_id, starts_at, ends_at, reason, status)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`,
        [tenantId, delegate_user_id, request.id, starts_at, ends_at, reason || null]
      );
      const sraIds = await getSraAsifetsamiUserIds(tenantId);
      await notifyUsers({
        tenantId,
        userIds: [...new Set([...sraIds, String(delegate_user_id)])],
        type: 'ACTING_CHAIR_ACTIVE',
        title: 'ጊዜያዊ የሰብሳቢ ውክልና ጸድቋል',
        body: `${request.title} (${starts_at} እስከ ${ends_at}) ጸድቆ ተግባራዊ ሆኗል።`,
        data: { request_id: request.id, delegate_user_id },
      });
      break;
    }

    case 'PROMOTE_SEBSABI': {
      const targetUserId = payload.user_id || request.target_entity_id;
      await pool.query(
        "UPDATE member_org_assignments SET is_active = 0 WHERE tenant_id = ? AND office_role = 'sebsabi'",
        [tenantId]
      );
      await pool.query(
        `INSERT INTO member_org_assignments (tenant_id, user_id, office_role, assigned_by, is_active)
         VALUES (?, ?, 'sebsabi', ?, 1)`,
        [tenantId, targetUserId, approverUserId]
      );
      await syncLegacyRolesForUser(tenantId, targetUserId);
      const sraIds = await getSraAsifetsamiUserIds(tenantId);
      await notifyUsers({
        tenantId,
        userIds: [...new Set([...sraIds, String(targetUserId)])],
        type: 'SEBSABI_CHANGED',
        title: 'አዲስ ሰብሳቢ ተሾሟል',
        body: `${request.title} ከ50% በላይ በሥራ አስፈጻሚ ድምፅ ጸድቋል።`,
        data: { request_id: request.id },
      });
      break;
    }

    case 'REVOKE_SEBSABI': {
      const targetUserId = payload.user_id || request.target_entity_id;
      await pool.query(
        "UPDATE member_org_assignments SET is_active = 0 WHERE tenant_id = ? AND user_id = ? AND office_role = 'sebsabi'",
        [tenantId, targetUserId]
      );
      await syncLegacyRolesForUser(tenantId, targetUserId);
      break;
    }

    case 'REVOKE_KUTITIR': {
      const targetUserId = payload.user_id || request.target_entity_id;
      await pool.query(
        "UPDATE member_org_assignments SET is_active = 0 WHERE tenant_id = ? AND user_id = ? AND office_role IN ('kutitir_head', 'kutitir_member')",
        [tenantId, targetUserId]
      );
      await syncLegacyRolesForUser(tenantId, targetUserId);
      break;
    }

    case 'ASTEGNI_SERVICE_STATUS': {
      const { user_id, service_status, is_banned } = payload;
      if (user_id) {
        if (service_status) {
          await pool.query('UPDATE profiles SET service_status = ? WHERE user_id = ?', [
            service_status,
            user_id,
          ]);
        }
        if (typeof is_banned === 'boolean') {
          await pool.query('UPDATE users SET is_active = ? WHERE id = ? AND tenant_id = ?', [
            is_banned ? 0 : 1,
            user_id,
            tenantId,
          ]);
        }
      }
      break;
    }

    case 'GRADE_BATCH': {
      const { spiritual_class, year, exam_type = 'academic' } = payload;
      await pool.query(
        `UPDATE student_scores ss
         JOIN courses c ON ss.course_id = c.id
         SET ss.approval_status = 'PUBLISHED'
         WHERE c.tenant_id = ? AND c.spiritual_class = ? AND ss.academic_year = ? AND c.exam_type = ?`,
        [tenantId, spiritual_class, year, exam_type]
      );
      break;
    }

    case 'RISKY_SEBSABI_ACTION': {
      if (payload.action === 'SOFT_DELETE_MEMBER' && payload.user_id) {
        await pool.query(
          'UPDATE users SET deleted_at = NOW(), deleted_by = ?, delete_reason = ?, is_active = 0 WHERE id = ? AND tenant_id = ?',
          [request.initiated_by, payload.reason || 'በሰብሳቢ እና ቁጥጥር ክፍል ጸድቆ ወደ መጣያ ተዛውሯል', payload.user_id, tenantId]
        );
      }
      break;
    }

    default:
      break;
  }

  await pool.query(
    `INSERT INTO audit_logs (tenant_id, admin_user_id, affected_user_id, action_type, action_description, new_value)
     VALUES (?, ?, ?, 'APPROVAL_EXECUTED', ?, ?)`,
    [tenantId, approverUserId, request.target_entity_id || null, `${request.request_type}: ${request.title}`, request.payload_json]
  );
}

// GET /api/approvals
const listApprovals = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const { status, request_type } = req.query;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);

    let sql = `
      SELECT ar.*, p.full_name AS initiator_name
      FROM approval_requests ar
      LEFT JOIN profiles p ON ar.initiated_by = p.user_id
      WHERE ar.tenant_id = ?
    `;
    const params = [tenantId];
    if (status) {
      sql += ' AND ar.status = ?';
      params.push(status);
    }
    if (request_type) {
      sql += ' AND ar.request_type = ?';
      params.push(request_type);
    }
    sql += ' ORDER BY ar.created_at DESC LIMIT 100';

    const [requests] = await pool.query(sql, params);
    const reqIds = requests.map((r) => r.id);
    let votes = [];
    if (reqIds.length > 0) {
      const [voteRows] = await pool.query(
        `SELECT av.*, p.full_name AS voter_name
         FROM approval_votes av
         LEFT JOIN profiles p ON av.voter_user_id = p.user_id
         WHERE av.request_id IN (?)
         ORDER BY av.created_at ASC`,
        [reqIds]
      );
      votes = voteRows;
    }

    const sraIds = await getSraAsifetsamiUserIds(tenantId);
    const totalSra = Math.max(sraIds.length, 1);

    const enriched = requests.map((r) => {
      const rVotes = votes.filter((v) => v.request_id === r.id);
      const approveCount = rVotes.filter((v) => v.decision === 'APPROVE' && v.step_number === r.current_step).length;
      const alreadyVoted = rVotes.some(
        (v) => String(v.voter_user_id) === String(req.user.id) && v.step_number === r.current_step
      );
      let requiredApprovers = [];
      try {
        requiredApprovers = r.required_approvers_json ? JSON.parse(r.required_approvers_json) : [];
      } catch (_) {}

      return {
        ...r,
        payload: r.payload_json ? JSON.parse(r.payload_json) : {},
        required_approvers: requiredApprovers,
        votes: rVotes,
        approve_count: approveCount,
        total_sra_asifetsami: totalSra,
        required_majority: Math.floor(totalSra / 2) + 1,
        already_voted: alreadyVoted,
      };
    });

    res.status(200).json({ success: true, data: enriched, my_context: ctx });
  } catch (error) {
    console.error('[Approvals.list] Error:', error);
    res.status(500).json({ success: false, message: 'የማጽደቂያ ጥያቄዎችን መጫን አልተሳካም።' });
  }
};

// POST /api/approvals
const createApprovalRequest = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    const {
      request_type,
      title,
      description,
      target_entity_type,
      target_entity_id,
      payload = {},
    } = req.body;

    if (!request_type || !title) {
      return res.status(400).json({ success: false, message: 'የጥያቄ ዓይነት እና ርዕስ ያስፈልጋሉ።' });
    }

    let approval_mode = 'SINGLE';
    let total_steps = 1;
    let required_approvers = [];
    let notifyRoles = [];
    let notifyDepts = [];

    switch (request_type) {
      case 'NEW_MEMBER':
        approval_mode = 'SINGLE';
        required_approvers = ['wana_tsehafi'];
        notifyRoles = ['wana_tsehafi'];
        break;
      case 'ACTING_CHAIR':
        approval_mode = 'QUORUM_2_OF_3';
        required_approvers = ['sebsabi', 'kutitir_head', 'wana_tsehafi'];
        notifyRoles = ['sebsabi', 'kutitir_head', 'wana_tsehafi'];
        break;
      case 'PROMOTE_SEBSABI':
      case 'REVOKE_SEBSABI':
        if (!ctx.isKutitir && !ctx.isSystemAdmin) {
          return res.status(403).json({
            success: false,
            message: 'ሰብሳቢን ለመሾም ወይም ለማንሳት ጥያቄ ማቅረብ የሚችለው የቁጥጥር ክፍል ብቻ ነው።',
          });
        }
        approval_mode = 'MAJORITY_GT_50';
        required_approvers = ['sra_asifetsami'];
        notifyRoles = ['sebsabi', 'mikitil_sebsabi', 'wana_tsehafi', 'dept_head', 'kutitir_head'];
        break;
      case 'REVOKE_KUTITIR':
        approval_mode = 'MAJORITY_GT_50';
        required_approvers = ['sra_asifetsami'];
        notifyRoles = ['sebsabi', 'mikitil_sebsabi', 'wana_tsehafi', 'dept_head', 'kutitir_head'];
        break;
      case 'RISKY_SEBSABI_ACTION':
        approval_mode = 'SINGLE';
        required_approvers = ['kutitir_head'];
        notifyRoles = ['kutitir_head'];
        break;
      case 'ASTEGNI_SERVICE_STATUS':
        approval_mode = 'ALL_REQUIRED';
        required_approvers = ['mezmur_head', 'abalat_guday_head', 'kutitir_head'];
        notifyDepts = ['mezmur', 'abalat_guday', 'kutitir'];
        break;
      case 'GRADE_BATCH': {
        const isJunior = ['dekikan', 'hitsanat', 'ደቂቃን', 'ሕፃናት'].includes(
          String(payload.stage_group || '').toLowerCase()
        );
        const step1 = payload.exam_type === 'mezmur' ? 'mezmur_head' : 'tmhrt_head';
        const step2 = isJunior ? 'mikitil_sebsabi' : 'sebsabi';
        approval_mode = 'SEQUENTIAL';
        total_steps = 3;
        required_approvers = [step1, step2, 'kutitir_head'];
        notifyDepts = [payload.exam_type === 'mezmur' ? 'mezmur' : 'tmhrt'];
        break;
      }
      default:
        approval_mode = 'SINGLE';
        required_approvers = ['sebsabi'];
        notifyRoles = ['sebsabi'];
        break;
    }

    const [result] = await pool.query(
      `INSERT INTO approval_requests
        (tenant_id, request_type, title, description, target_entity_type, target_entity_id, payload_json, initiated_by, approval_mode, current_step, total_steps, required_approvers_json, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'PENDING')`,
      [
        tenantId,
        request_type,
        title,
        description || null,
        target_entity_type || null,
        target_entity_id ? String(target_entity_id) : null,
        JSON.stringify(payload),
        req.user.id,
        approval_mode,
        total_steps,
        JSON.stringify(required_approvers),
      ]
    );

    await notifyGovernanceRoles({
      tenantId,
      officeRoles: notifyRoles,
      departmentCodes: notifyDepts,
      type: 'APPROVAL_PENDING',
      title: `አዲስ የማጽደቂያ ጥያቄ፦ ${title}`,
      body: description || 'እባክዎ የማጽደቂያ ማዕከሉን ከፍተው ይመልከቱ።',
      data: { request_id: result.insertId, request_type },
    });

    res.status(201).json({
      success: true,
      message: 'የማጽደቂያ ጥያቄው ተልኳል።',
      data: { id: result.insertId },
    });
  } catch (error) {
    console.error('[Approvals.create] Error:', error);
    res.status(500).json({ success: false, message: 'የማጽደቂያ ጥያቄ መፍጠር አልተሳካም።' });
  }
};

// POST /api/approvals/:id/vote
const voteOnApproval = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const requestId = Number(req.params.id);
    const { decision, comment } = req.body; // APPROVE, REJECT, RETURN
    if (!['APPROVE', 'REJECT', 'RETURN'].includes(decision)) {
      return res.status(400).json({ success: false, message: 'ትክክለኛ ውሳኔ (APPROVE / REJECT / RETURN) ይምረጡ።' });
    }

    const [[request]] = await pool.query(
      "SELECT * FROM approval_requests WHERE id = ? AND tenant_id = ? AND status = 'PENDING'",
      [requestId, tenantId]
    );
    if (!request) {
      return res.status(404).json({ success: false, message: 'በመጠባበቅ ላይ ያለ ጥያቄ አልተገኘም።' });
    }

    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    const voterLabel = ctx.officeRoles.join(', ') || req.user.role || 'admin';

    await pool.query(
      `INSERT INTO approval_votes (request_id, voter_user_id, voter_role_label, step_number, decision, comment)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE decision = VALUES(decision), comment = VALUES(comment), created_at = NOW()`,
      [requestId, req.user.id, voterLabel, request.current_step, decision, comment || null]
    );

    // Handle REJECT or RETURN immediately
    if (decision === 'REJECT' || decision === 'RETURN') {
      const nextStatus = decision === 'RETURN' ? 'RETURNED' : 'REJECTED';
      await pool.query(
        'UPDATE approval_requests SET status = ?, resolved_at = NOW() WHERE id = ?',
        [nextStatus, requestId]
      );
      await notifyUsers({
        tenantId,
        userIds: [request.initiated_by],
        type: 'APPROVAL_RESOLVED',
        title: decision === 'RETURN' ? 'ጥያቄው እንዲስተካከል ተመልሷል' : 'ጥያቄው ውድቅ ተደርጓል',
        body: `${request.title}${comment ? ` — ምክንያት፦ ${comment}` : ''}`,
        data: { request_id: requestId, status: nextStatus },
      });
      return res.status(200).json({
        success: true,
        message: decision === 'RETURN' ? 'ጥያቄው እንዲስተካከል ተመልሷል።' : 'ጥያቄው ውድቅ ተደርጓል።',
      });
    }

    // Evaluate APPROVE threshold based on approval_mode
    const [allVotes] = await pool.query(
      "SELECT * FROM approval_votes WHERE request_id = ? AND step_number = ? AND decision = 'APPROVE'",
      [requestId, request.current_step]
    );

    let isFullyApproved = false;

    if (request.approval_mode === 'SINGLE') {
      isFullyApproved = allVotes.length >= 1;
    } else if (request.approval_mode === 'QUORUM_2_OF_3') {
      isFullyApproved = allVotes.length >= 2;
    } else if (request.approval_mode === 'MAJORITY_GT_50') {
      const sraIds = await getSraAsifetsamiUserIds(tenantId);
      const required = Math.floor(Math.max(sraIds.length, 1) / 2) + 1;
      isFullyApproved = allVotes.length >= required;
    } else if (request.approval_mode === 'ALL_REQUIRED') {
      let requiredArr = [];
      try {
        requiredArr = JSON.parse(request.required_approvers_json || '[]');
      } catch (_) {}
      isFullyApproved = allVotes.length >= Math.max(requiredArr.length, 1);
    } else if (request.approval_mode === 'SEQUENTIAL') {
      if (request.current_step < request.total_steps) {
        const nextStep = request.current_step + 1;
        await pool.query('UPDATE approval_requests SET current_step = ? WHERE id = ?', [
          nextStep,
          requestId,
        ]);
        let steps = [];
        try {
          steps = JSON.parse(request.required_approvers_json || '[]');
        } catch (_) {}
        const nextRole = steps[nextStep - 1];
        if (nextRole) {
          await notifyGovernanceRoles({
            tenantId,
            officeRoles: [nextRole],
            type: 'APPROVAL_PENDING',
            title: `ደረጃ ${nextStep}/${request.total_steps} ማጽደቂያ፦ ${request.title}`,
            body: 'ቀዳሚው ደረጃ ጸድቋል። እባክዎ የእርስዎን ማጽደቂያ ይስጡ።',
            data: { request_id: requestId, step: nextStep },
          });
        }
        return res.status(200).json({
          success: true,
          message: `ደረጃ ${request.current_step} ጸድቆ ወደ ደረጃ ${nextStep} ተላልፏል።`,
        });
      } else {
        isFullyApproved = true;
      }
    }

    if (isFullyApproved) {
      await pool.query(
        "UPDATE approval_requests SET status = 'APPROVED', resolved_at = NOW() WHERE id = ?",
        [requestId]
      );
      await executeApprovedRequest(request, req.user.id);
      return res.status(200).json({
        success: true,
        message: 'ጥያቄው ሙሉ በሙሉ ጸድቆ ተግባራዊ ሆኗል።',
      });
    }

    res.status(200).json({
      success: true,
      message: 'ድምፅዎ ተመዝግቧል። የተቀሩት አጽዳቂዎች በመጠባበቅ ላይ ናቸው።',
    });
  } catch (error) {
    console.error('[Approvals.vote] Error:', error);
    res.status(500).json({ success: false, message: 'ድምፅ መመዝገብ አልተሳካም።' });
  }
};

// POST /api/approvals/delegations/:id/cancel
const cancelDelegation = async (req, res) => {
  try {
    const tenantId = req.user.tenant_id;
    const delegationId = Number(req.params.id);
    const ctx = await getUserGovernanceContext(tenantId, req.user.id, req.user.role);
    if (!ctx.isSebsabi && !ctx.isKutitir && !ctx.isSystemAdmin) {
      return res.status(403).json({ success: false, message: 'ውክልናውን መሰረዝ የሚችለው ሰብሳቢ ወይም ቁጥጥር ክፍል ነው።' });
    }
    await pool.query(
      "UPDATE acting_chair_delegations SET status = 'REVOKED' WHERE id = ? AND tenant_id = ?",
      [delegationId, tenantId]
    );
    res.status(200).json({ success: true, message: 'ጊዜያዊ ውክልናው ተቋርጧል።' });
  } catch (error) {
    console.error('[Approvals.cancelDelegation] Error:', error);
    res.status(500).json({ success: false, message: 'ውክልናውን ማቋረጥ አልተሳካም።' });
  }
};

module.exports = {
  listApprovals,
  createApprovalRequest,
  voteOnApproval,
  cancelDelegation,
};
