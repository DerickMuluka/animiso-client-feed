const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const { status, q } = req.query;
  let sql = `
    SELECT p.*, c.name AS client_name, c.access_token AS client_token,
      (SELECT COUNT(*) FROM updates u WHERE u.project_id=p.id) AS update_count,
      (SELECT COALESCE(SUM(u.hours),0) FROM updates u WHERE u.project_id=p.id) AS total_hours,
      (SELECT COUNT(*) FROM milestones m WHERE m.project_id=p.id) AS milestone_count,
      (SELECT COUNT(*) FROM milestones m WHERE m.project_id=p.id AND m.completed=1) AS milestone_done,
      (SELECT COUNT(*) FROM comments cm
       JOIN updates u ON u.id=cm.update_id
       WHERE u.project_id=p.id AND cm.read_by_freelancer=0) AS unread_comments
    FROM projects p JOIN clients c ON c.id=p.client_id
    WHERE p.freelancer_id=? AND p.deleted_at IS NULL`;
  const params = [req.freelancer.id];
  if (status) { sql += ' AND p.status=?'; params.push(status); }
  if (q) {
    sql += ' AND (p.title LIKE ? OR c.name LIKE ? OR p.description LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY p.updated_at DESC';

  const [rows] = await db.query(sql, params);
  res.json({ projects: rows });
});

router.get('/:id', async (req, res) => {
  const [pRows] = await db.query(
    `SELECT p.*, c.name AS client_name, c.access_token AS client_token, c.email AS client_email
     FROM projects p JOIN clients c ON c.id=p.client_id
     WHERE p.id=? AND p.freelancer_id=? AND p.deleted_at IS NULL`,
    [req.params.id, req.freelancer.id]
  );
  if (!pRows.length) return res.status(404).json({ error: 'Project not found' });

  const [updates] = await db.query(
    `SELECT u.*, 
      (SELECT JSON_ARRAYAGG(JSON_OBJECT('filename',a.filename,'original_name',a.original_name,'mime',a.mime,'size',a.size))
       FROM attachments a WHERE a.update_id=u.id) AS attachments
     FROM updates u WHERE u.project_id=? ORDER BY u.created_at DESC`,
    [req.params.id]
  );
  updates.forEach(u => {
    if (typeof u.attachments === 'string') {
      try { u.attachments = JSON.parse(u.attachments); } catch { u.attachments = []; }
    }
    if (!u.attachments) u.attachments = [];
  });

  const [milestones] = await db.query(
    'SELECT * FROM milestones WHERE project_id=? ORDER BY due_date IS NULL, due_date ASC',
    [req.params.id]
  );

  await db.query(
    `UPDATE comments cm JOIN updates u ON u.id=cm.update_id
     SET cm.read_by_freelancer=1
     WHERE u.project_id=? AND cm.read_by_freelancer=0`,
    [req.params.id]
  );

  res.json({ project: pRows[0], updates, milestones });
});

router.post('/', async (req, res) => {
  try {
    const { client_id, title, description, hourly_rate, budget, template } = req.body;
    if (!client_id || !title) return res.status(400).json({ error: 'client_id and title required' });

    const [c] = await db.query(
      'SELECT id FROM clients WHERE id=? AND freelancer_id=? AND deleted_at IS NULL',
      [client_id, req.freelancer.id]);
    if (!c.length) return res.status(403).json({ error: 'Invalid client' });

    const [r] = await db.query(
      `INSERT INTO projects (freelancer_id,client_id,title,description,hourly_rate,budget)
       VALUES (?,?,?,?,?,?)`,
      [req.freelancer.id, client_id, title, description || null,
       hourly_rate || null, budget || null]
    );
    const projectId = r.insertId;

    const templates = {
      website: ['Discovery & wireframes', 'UI design', 'Development', 'Content & SEO', 'Launch'],
      mobile: ['Requirements', 'Wireframes', 'Design', 'Development', 'Beta test', 'Release'],
      branding: ['Discovery', 'Moodboard', 'Logo concepts', 'Brand kit', 'Delivery'],
      marketing: ['Audit', 'Strategy', 'Content calendar', 'Execution', 'Report']
    };
    if (template && templates[template]) {
      for (const t of templates[template]) {
        await db.query('INSERT INTO milestones (project_id,title) VALUES (?,?)', [projectId, t]);
      }
    }

    await logActivity(req.freelancer.id, 'project', `Created project "${title}"`, projectId);
    res.json({ ok: true, project: { id: projectId, title } });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.put('/:id', async (req, res) => {
  const { title, description, status, progress, hourly_rate, budget } = req.body;
  await db.query(
    `UPDATE projects SET title=COALESCE(?,title), description=COALESCE(?,description),
      status=COALESCE(?,status), progress=COALESCE(?,progress),
      hourly_rate=COALESCE(?,hourly_rate), budget=COALESCE(?,budget)
     WHERE id=? AND freelancer_id=?`,
    [title, description, status, progress, hourly_rate, budget,
     req.params.id, req.freelancer.id]
  );
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  await db.query('UPDATE projects SET deleted_at=NOW() WHERE id=? AND freelancer_id=?',
    [req.params.id, req.freelancer.id]);
  res.json({ ok: true });
});

router.post('/:id/milestones', async (req, res) => {
  const { title, due_date } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  const [p] = await db.query('SELECT id FROM projects WHERE id=? AND freelancer_id=?',
    [req.params.id, req.freelancer.id]);
  if (!p.length) return res.status(403).json({ error: 'Not allowed' });
  const [r] = await db.query('INSERT INTO milestones (project_id,title,due_date) VALUES (?,?,?)',
    [req.params.id, title, due_date || null]);
  res.json({ ok: true, milestone: { id: r.insertId, title, due_date, completed: 0 } });
});

router.put('/milestones/:mid', async (req, res) => {
  const { completed, title, due_date } = req.body;
  const [rows] = await db.query(
    `SELECT m.id FROM milestones m JOIN projects p ON p.id=m.project_id
     WHERE m.id=? AND p.freelancer_id=?`,
    [req.params.mid, req.freelancer.id]
  );
  if (!rows.length) return res.status(403).json({ error: 'Not allowed' });
  await db.query(
    `UPDATE milestones SET 
      completed=COALESCE(?,completed),
      completed_at = CASE WHEN ?=1 THEN NOW() ELSE NULL END,
      title=COALESCE(?,title),
      due_date=COALESCE(?,due_date)
     WHERE id=?`,
    [completed, completed, title, due_date, req.params.mid]
  );
  res.json({ ok: true });
});

router.delete('/milestones/:mid', async (req, res) => {
  const [rows] = await db.query(
    `SELECT m.id FROM milestones m JOIN projects p ON p.id=m.project_id
     WHERE m.id=? AND p.freelancer_id=?`,
    [req.params.mid, req.freelancer.id]
  );
  if (!rows.length) return res.status(403).json({ error: 'Not allowed' });
  await db.query('DELETE FROM milestones WHERE id=?', [req.params.mid]);
  res.json({ ok: true });
});

module.exports = router;