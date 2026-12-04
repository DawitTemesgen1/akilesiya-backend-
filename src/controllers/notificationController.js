const pool = require('../config/db');

// GET /api/notifications
const getMyNotifications = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 60`,
      [req.user.id]
    );
    const unreadCount = rows.filter((r) => !r.is_read).length;
    res.status(200).json({
      success: true,
      unread_count: unreadCount,
      data: rows.map((r) => ({
        ...r,
        data: r.data_json ? JSON.parse(r.data_json) : {},
      })),
    });
  } catch (error) {
    console.error('[Notifications.list] Error:', error);
    res.status(500).json({ success: false, message: 'ማሳወቂያዎችን መጫን አልተሳካም።' });
  }
};

// PUT /api/notifications/:id/read
const markAsRead = async (req, res) => {
  try {
    await pool.query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: 'ማዘመን አልተሳካም።' });
  }
};

// PUT /api/notifications/read-all
const markAllAsRead = async (req, res) => {
  try {
    await pool.query('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: 'ማዘመን አልተሳካም።' });
  }
};

// POST /api/notifications/device-token
const registerDeviceToken = async (req, res) => {
  try {
    const { fcm_token, platform = 'android' } = req.body;
    if (!fcm_token || !fcm_token.trim()) {
      return res.status(400).json({ success: false, message: 'FCM token required.' });
    }
    await pool.query(
      `INSERT INTO device_tokens (user_id, tenant_id, fcm_token, platform)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE platform = VALUES(platform), updated_at = NOW()`,
      [req.user.id, req.user.tenant_id || null, fcm_token.trim(), platform]
    );
    res.status(200).json({ success: true, message: 'Device token registered.' });
  } catch (error) {
    console.error('[Notifications.registerDeviceToken] Error:', error);
    res.status(500).json({ success: false, message: 'Token registration failed.' });
  }
};

module.exports = {
  getMyNotifications,
  markAsRead,
  markAllAsRead,
  registerDeviceToken,
};
