const pool = require('../config/db');
const https = require('https');

/**
 * Sends FCM push notifications to registered device tokens if FCM_SERVER_KEY is configured.
 * Fails gracefully so in-app notifications always succeed even without FCM credentials.
 */
async function sendFcmPush(tokens, { title, body, data = {} }) {
  const serverKey = process.env.FCM_SERVER_KEY;
  if (!serverKey || !Array.isArray(tokens) || tokens.length === 0) {
    return;
  }

  const payload = JSON.stringify({
    registration_ids: tokens,
    notification: { title, body, sound: 'default' },
    data: { ...data, click_action: 'FLUTTER_NOTIFICATION_CLICK' },
  });

  return new Promise((resolve) => {
    const req = https.request(
      {
        hostname: 'fcm.googleapis.com',
        path: '/fcm/send',
        method: 'POST',
        headers: {
          Authorization: `key=${serverKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
        timeout: 5000,
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => resolve());
      }
    );
    req.on('error', () => resolve());
    req.on('timeout', () => {
      req.destroy();
      resolve();
    });
    req.write(payload);
    req.end();
  });
}

/**
 * Inserts in-app notifications and dispatches FCM push notifications to a list of user IDs.
 */
async function notifyUsers({ tenantId, userIds, type = 'GENERAL', title, body, data = {} }) {
  const uniqueIds = [...new Set((userIds || []).map((id) => String(id)).filter(Boolean))];
  if (uniqueIds.length === 0) return;

  const dataJson = JSON.stringify(data || {});
  const values = uniqueIds.map((uid) => [tenantId, uid, type, title, body || '', dataJson]);

  try {
    await pool.query(
      'INSERT INTO notifications (tenant_id, user_id, type, title, body, data_json) VALUES ?',
      [values]
    );
  } catch (err) {
    console.error('[NotificationService] Insert error:', err.message);
  }

  try {
    const [tokenRows] = await pool.query(
      'SELECT fcm_token FROM device_tokens WHERE user_id IN (?)',
      [uniqueIds]
    );
    const tokens = tokenRows.map((r) => r.fcm_token).filter(Boolean);
    if (tokens.length > 0) {
      await sendFcmPush(tokens, { title, body: body || '', data: { type, ...data } });
    }
  } catch (err) {
    console.warn('[NotificationService] FCM dispatch skipped:', err.message);
  }
}

/**
 * Finds all users holding specific governance roles (or department heads) in a tenant and notifies them.
 */
async function notifyGovernanceRoles({ tenantId, officeRoles = [], departmentCodes = [], type, title, body, data = {} }) {
  const targetIds = new Set();

  if (officeRoles.length > 0) {
    const [rows] = await pool.query(
      `SELECT DISTINCT user_id FROM member_org_assignments
       WHERE tenant_id = ? AND is_active = 1 AND office_role IN (?)`,
      [tenantId, officeRoles]
    );
    rows.forEach((r) => targetIds.add(String(r.user_id)));
  }

  if (departmentCodes.length > 0) {
    const [rows] = await pool.query(
      `SELECT DISTINCT moa.user_id
       FROM member_org_assignments moa
       JOIN org_departments d ON moa.department_id = d.id
       WHERE moa.tenant_id = ? AND moa.is_active = 1
         AND moa.office_role IN ('dept_head', 'kutitir_head')
         AND d.code IN (?)`,
      [tenantId, departmentCodes]
    );
    rows.forEach((r) => targetIds.add(String(r.user_id)));
  }

  // Fallback: if no formal org assignments exist yet, notify superior_admin users
  if (targetIds.size === 0) {
    const [fallback] = await pool.query(
      `SELECT id FROM users
       WHERE tenant_id = ? AND deleted_at IS NULL AND role LIKE '%superior_admin%'`,
      [tenantId]
    );
    fallback.forEach((r) => targetIds.add(String(r.id)));
  }

  await notifyUsers({
    tenantId,
    userIds: [...targetIds],
    type,
    title,
    body,
    data,
  });
}

module.exports = { notifyUsers, notifyGovernanceRoles, sendFcmPush };
