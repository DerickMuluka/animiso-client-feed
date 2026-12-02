const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

router.post('/', async (req, res) => {
  try {
    const { project_id, milestone_id, title, body, progress, milestone, hours } = req.body;
    if (!project_id || !title || !body)
      return res.status(400).json({ error: 'project_id, title, body required' });

    const [p] = await db.query(
      'SELECT id,title FROM projects WHERE id=? AND freelancer_id=? AND deleted_at IS NULL',
      [project_id, req.freelancer.id]);
    if (!p.length) return res.status(403).json({ error: 'Not your project' });

    const [r] = await db.query(
      `INSERT INTO updates (project_id,milestone_id,title,body,progress,milestone,hours)
       VALUES (?,?,?,?,?,?,?)`,
      [project_id, milestone_id || null, title, body,
       progress ?? null, milestone ? 1 : 0, hours || null]
    );

    if (typeof progress === 'number' && progress >= 0 && progress <= 100) {
      await db.query('UPDATE projects SET progress=? WHERE id=?', [progress, project_id]);
    }

    await logActivity(req.freelancer.id, 'update',
      `Posted update "${title}" on "${p[0].title}"`, r.insertId);

    res.json({ ok: true, update: { id: r.insertId } });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.delete('/:id', async (req, res) => {
  const [u] = await db.query(
    `SELECT u.id FROM updates u JOIN projects p ON p.id=u.project_id
     WHERE u.id=? AND p.freelancer_id=?`,
    [req.params.id, req.freelancer.id]
  );
  if (!u.length) return res.status(403).json({ error: 'Not allowed' });
  await db.query('DELETE FROM updates WHERE id=?', [req.params.id]);
  res.json({ ok: true });
});

module.exports = router;