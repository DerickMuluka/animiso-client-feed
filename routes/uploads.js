const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

router.post('/:updateId', requireAuth, upload.array('files', 8), async (req, res) => {
  try {
    const updateId = Number(req.params.updateId);
    const [own] = await db.query(
      `SELECT u.id FROM updates u JOIN projects p ON p.id=u.project_id
       WHERE u.id=? AND p.freelancer_id=?`,
      [updateId, req.freelancer.id]
    );
    if (!own.length) return res.status(403).json({ error: 'Not allowed' });

    const files = req.files || [];
    const rows = [];
    for (const f of files) {
      const [r] = await db.query(
        'INSERT INTO attachments (update_id,filename,original_name,mime,size) VALUES (?,?,?,?,?)',
        [updateId, f.filename, f.originalname, f.mimetype, f.size]
      );
      rows.push({ id: r.insertId, filename: f.filename, original_name: f.originalname, mime: f.mimetype, size: f.size });
    }
    res.json({ ok: true, attachments: rows });
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message || 'Upload failed' });
  }
});

module.exports = router;