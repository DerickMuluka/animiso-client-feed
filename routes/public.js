const express = require('express');
const db = require('../config/db');
const { publicLimiter } = require('../middleware/rateLimit');
const { renderMarkdown } = require('../utils/markdown');

const router = express.Router();
router.use(publicLimiter);

router.get('/feed/:token', async (req, res) => {
  try {
    const { token } = req.params;
    const [cRows] = await db.query(
      `SELECT c.id, c.name, c.company, c.access_token, c.verify_email, c.email,
              f.business_name, f.name AS freelancer_name
       FROM clients c JOIN freelancers f ON f.id=c.freelancer_id
       WHERE c.access_token=? AND c.deleted_at IS NULL`,
      [token]
    );
    if (!cRows.length) return res.status(404).json({ error: 'Feed not found' });
    const client = cRows[0];

    // Email verification gate
    if (client.verify_email) {
      const provided = (req.query.email || '').toLowerCase().trim();
      if (!provided || !client.email || provided !== client.email.toLowerCase()) {
        return res.status(403).json({
          error: 'email_required',
          message: 'This feed requires email verification.',
          requires_email: true,
          hint: client.email ? 'Check your email for the link.' : ''
        });
      }
    }

    await db.query('INSERT INTO feed_views (client_id) VALUES (?)', [client.id]);

    const [projects] = await db.query(
      `SELECT id,title,description,status,progress,created_at,updated_at
       FROM projects WHERE client_id=? AND deleted_at IS NULL ORDER BY updated_at DESC`,
      [client.id]
    );
    const projectIds = projects.map(p => p.id);
    let updates = [];
    if (projectIds.length) {
      [updates] = await db.query(
        `SELECT u.*, 
          (SELECT JSON_ARRAYAGG(JSON_OBJECT('filename',a.filename,'original_name',a.original_name,'mime',a.mime,'size',a.size))
           FROM attachments a WHERE a.update_id=u.id) AS attachments
         FROM updates u
         WHERE u.project_id IN (${projectIds.map(() => '?').join(',')})
         ORDER BY u.created_at DESC LIMIT 300`,
        projectIds
      );
    }
    updates.forEach(u => {
      if (typeof u.attachments === 'string') {
        try { u.attachments = JSON.parse(u.attachments); } catch { u.attachments = []; }
      }
      if (!u.attachments) u.attachments = [];
      u.body_html = renderMarkdown(u.body);
    });

    const updateIds = updates.map(u => u.id);
    let reactions = [], comments = [];
    if (updateIds.length) {
      [reactions] = await db.query(
        `SELECT update_id, emoji, COUNT(*) AS count FROM reactions
         WHERE update_id IN (${updateIds.map(() => '?').join(',')})
         GROUP BY update_id, emoji`, updateIds);
      [comments] = await db.query(
        `SELECT * FROM comments WHERE update_id IN (${updateIds.map(() => '?').join(',')})
         ORDER BY created_at ASC`, updateIds);
    }

    const rMap = {}, cMap = {};
    reactions.forEach(r => (rMap[r.update_id] ||= []).push({ emoji: r.emoji, count: r.count }));
    comments.forEach(c => (cMap[c.update_id] ||= []).push(c));

    updates = updates.map(u => ({
      ...u,
      reactions: rMap[u.id] || [],
      comments: cMap[u.id] || []
    }));

    // Strip sensitive fields before sending
    delete client.email;

    res.json({ client, projects, updates });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.post('/feed/:token/react', async (req, res) => {
  try {
    const { update_id, emoji } = req.body;
    if (!update_id || !emoji) return res.status(400).json({ error: 'Missing fields' });
    const [check] = await db.query(
      `SELECT u.id FROM updates u JOIN projects p ON p.id=u.project_id
       JOIN clients c ON c.id=p.client_id
       WHERE u.id=? AND c.access_token=?`,
      [update_id, req.params.token]
    );
    if (!check.length) return res.status(403).json({ error: 'Not allowed' });
    await db.query('INSERT INTO reactions (update_id,emoji) VALUES (?,?)', [update_id, emoji]);
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.post('/feed/:token/comment', async (req, res) => {
  try {
    const { update_id, author_name, body } = req.body;
    if (!update_id || !author_name || !body)
      return res.status(400).json({ error: 'Missing fields' });
    const [check] = await db.query(
      `SELECT u.id FROM updates u JOIN projects p ON p.id=u.project_id
       JOIN clients c ON c.id=p.client_id
       WHERE u.id=? AND c.access_token=?`,
      [update_id, req.params.token]
    );
    if (!check.length) return res.status(403).json({ error: 'Not allowed' });
    const [r] = await db.query(
      'INSERT INTO comments (update_id,author_name,body) VALUES (?,?,?)',
      [update_id, String(author_name).slice(0, 120), String(body).slice(0, 2000)]
    );
    res.json({ ok: true, comment: { id: r.insertId, author_name, body } });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

module.exports = router;