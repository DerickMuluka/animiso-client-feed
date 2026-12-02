const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const [rows] = await db.query(
    'SELECT * FROM activity_log WHERE freelancer_id=? ORDER BY created_at DESC LIMIT 60',
    [req.freelancer.id]
  );
  res.json({ activity: rows });
});

router.get('/stats', async (req, res) => {
  const fid = req.freelancer.id;
  const [[{ cCount }]] = await db.query(
    'SELECT COUNT(*) AS cCount FROM clients WHERE freelancer_id=? AND deleted_at IS NULL', [fid]);
  const [[{ pCount }]] = await db.query(
    'SELECT COUNT(*) AS pCount FROM projects WHERE freelancer_id=? AND deleted_at IS NULL', [fid]);
  const [[{ pActive }]] = await db.query(
    `SELECT COUNT(*) AS pActive FROM projects WHERE freelancer_id=? AND deleted_at IS NULL AND status='active'`, [fid]);
  const [[{ uCount }]] = await db.query(
    `SELECT COUNT(*) AS uCount FROM updates u JOIN projects p ON p.id=u.project_id
     WHERE p.freelancer_id=?`, [fid]);
  const [[{ unread }]] = await db.query(
    `SELECT COUNT(*) AS unread FROM comments c
     JOIN updates u ON u.id=c.update_id
     JOIN projects p ON p.id=u.project_id
     WHERE p.freelancer_id=? AND c.read_by_freelancer=0`, [fid]);
  const [[{ hours }]] = await db.query(
    `SELECT COALESCE(SUM(u.hours),0) AS hours FROM updates u
     JOIN projects p ON p.id=u.project_id WHERE p.freelancer_id=?`, [fid]);

  res.json({
    stats: {
      clients: cCount, projects: pCount, active: pActive,
      updates: uCount, unreadComments: unread, totalHours: Number(hours)
    }
  });
});

module.exports = router;