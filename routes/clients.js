const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { generateToken } = require('../utils/token');
const { logActivity } = require('../utils/activity');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const [rows] = await db.query(
    `SELECT c.*,
      (SELECT COUNT(*) FROM projects p WHERE p.client_id=c.id AND p.deleted_at IS NULL) AS project_count,
      (SELECT COUNT(*) FROM feed_views f WHERE f.client_id=c.id) AS views,
      (SELECT MAX(viewed_at) FROM feed_views f WHERE f.client_id=c.id) AS last_view
     FROM clients c
     WHERE c.freelancer_id=? AND c.deleted_at IS NULL
     ORDER BY c.created_at DESC`,
    [req.freelancer.id]
  );
  res.json({ clients: rows });
});

router.get('/export.csv', async (req, res) => {
  const [rows] = await db.query(
    `SELECT name, email, company, access_token, created_at
     FROM clients WHERE freelancer_id=? AND deleted_at IS NULL
     ORDER BY name ASC`,
    [req.freelancer.id]
  );
  const header = 'Name,Email,Company,Feed Token,Created\n';
  const body = rows.map(r =>
    [r.name, r.email || '', r.company || '', r.access_token, r.created_at]
      .map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
  ).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="clients.csv"');
  res.send(header + body);
});

router.post('/', async (req, res) => {
  try {
    const { name, email, company, verify_email } = req.body;
    if (!name) return res.status(400).json({ error: 'Client name required' });

    const token = generateToken(24);
    const [r] = await db.query(
      'INSERT INTO clients (freelancer_id,name,email,company,access_token,verify_email) VALUES (?,?,?,?,?,?)',
      [req.freelancer.id, name, email || null, company || null, token, verify_email ? 1 : 0]
    );
    await logActivity(req.freelancer.id, 'client', `Added client "${name}"`, r.insertId);
    res.json({ ok: true, client: { id: r.insertId, name, email, company, access_token: token } });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.put('/:id', async (req, res) => {
  const { name, email, company, verify_email } = req.body;
  await db.query(
    'UPDATE clients SET name=?, email=?, company=?, verify_email=? WHERE id=? AND freelancer_id=?',
    [name, email || null, company || null, verify_email ? 1 : 0, req.params.id, req.freelancer.id]
  );
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  await db.query('UPDATE clients SET deleted_at=NOW() WHERE id=? AND freelancer_id=?',
    [req.params.id, req.freelancer.id]);
  res.json({ ok: true });
});

router.post('/:id/regenerate', async (req, res) => {
  const token = generateToken(24);
  await db.query('UPDATE clients SET access_token=? WHERE id=? AND freelancer_id=?',
    [token, req.params.id, req.freelancer.id]);
  res.json({ ok: true, access_token: token });
});

module.exports = router;