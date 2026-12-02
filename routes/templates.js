const express = require('express');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  res.json({
    templates: [
      { key: 'website', label: 'Website Design', milestones: ['Discovery & wireframes', 'UI design', 'Development', 'Content & SEO', 'Launch'] },
      { key: 'mobile', label: 'Mobile App', milestones: ['Requirements', 'Wireframes', 'Design', 'Development', 'Beta test', 'Release'] },
      { key: 'branding', label: 'Brand Identity', milestones: ['Discovery', 'Moodboard', 'Logo concepts', 'Brand kit', 'Delivery'] },
      { key: 'marketing', label: 'Marketing Campaign', milestones: ['Audit', 'Strategy', 'Content calendar', 'Execution', 'Report'] }
    ]
  });
});

module.exports = router;