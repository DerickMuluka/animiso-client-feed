const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { buildInvoice } = require('../utils/invoice');

const router = express.Router();
router.use(requireAuth);

router.get('/:projectId', async (req, res) => {
  const inv = await buildInvoice(Number(req.params.projectId), req.freelancer.id);
  if (!inv) return res.status(404).json({ error: 'Project not found' });
  res.json({ invoice: inv });
});

module.exports = router;