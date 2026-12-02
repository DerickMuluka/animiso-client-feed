const db = require('../config/db');

async function logActivity(freelancerId, type, message, refId = null) {
  try {
    await db.query(
      'INSERT INTO activity_log (freelancer_id, type, message, ref_id) VALUES (?,?,?,?)',
      [freelancerId, type, message, refId]
    );
  } catch (e) {
    console.error('activity log error:', e.message);
  }
}

module.exports = { logActivity };