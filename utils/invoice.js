const db = require('../config/db');

async function buildInvoice(projectId, freelancerId) {
  const [pRows] = await db.query(
    `SELECT p.*, c.name AS client_name, c.email AS client_email, c.company AS client_company,
            f.name AS freelancer_name, f.business_name, f.email AS freelancer_email
     FROM projects p
     JOIN clients c ON c.id = p.client_id
     JOIN freelancers f ON f.id = p.freelancer_id
     WHERE p.id=? AND p.freelancer_id=? AND p.deleted_at IS NULL`,
    [projectId, freelancerId]
  );
  if (!pRows.length) return null;
  const p = pRows[0];

  const [updates] = await db.query(
    `SELECT id, title, hours, created_at FROM updates
     WHERE project_id=? AND hours IS NOT NULL AND hours > 0
     ORDER BY created_at ASC`,
    [projectId]
  );

  const rate = Number(p.hourly_rate || 0);
  const lines = updates.map(u => ({
    description: u.title,
    date: u.created_at,
    hours: Number(u.hours),
    rate,
    amount: Number((Number(u.hours) * rate).toFixed(2))
  }));
  const subtotal = Number(lines.reduce((s, l) => s + l.amount, 0).toFixed(2));
  const totalHours = Number(lines.reduce((s, l) => s + l.hours, 0).toFixed(2));
  const budget = p.budget != null ? Number(p.budget) : null;
  const remaining = budget != null ? Number((budget - subtotal).toFixed(2)) : null;

  return {
    project: {
      id: p.id, title: p.title, status: p.status,
      progress: p.progress, budget, hourly_rate: p.hourly_rate,
      created_at: p.created_at
    },
    client: { name: p.client_name, email: p.client_email, company: p.client_company },
    freelancer: {
      name: p.freelancer_name,
      business: p.business_name,
      email: p.freelancer_email
    },
    lines, subtotal, totalHours, remaining,
    invoice_number: `INV-${String(p.id).padStart(5, '0')}-${new Date().getFullYear()}`,
    generated_at: new Date().toISOString()
  };
}

module.exports = { buildInvoice };