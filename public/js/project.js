const projectId = location.pathname.split('/').pop();
const DRAFT_KEY = `animiso_draft_${projectId}`;
let project = null;

async function init() {
  document.getElementById('themeBtn').onclick = toggleTheme;
  try { await api('/api/auth/me'); } catch { location.href = '/login'; return; }
  await load();

  // Restore draft
  const draft = localStorage.getItem(DRAFT_KEY);
  if (draft) {
    document.getElementById('updateBody').value = draft;
    toast('Draft restored');
  }
  document.getElementById('updateBody').addEventListener('input', e => {
    localStorage.setItem(DRAFT_KEY, e.target.value);
  });

  // Invoice modal
  const invModal = document.getElementById('invoiceModal');
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => invModal.classList.add('hidden'));
  invModal.addEventListener('click', e => { if (e.target === invModal) invModal.classList.add('hidden'); });
}

async function load() {
  const data = await api(`/api/projects/${projectId}`);
  project = data.project;
  const feedLink = `${location.origin}/feed/${project.client_token}`;

  document.getElementById('projTitle').textContent = project.title;
  const spent = Number(project.total_hours || 0) * Number(project.hourly_rate || 0);
  const budgetTxt = project.budget != null
    ? ` · Budget ${formatMoney(project.budget)} · Spent ${formatMoney(spent)}`
    : (project.hourly_rate ? ` · Rate ${formatMoney(project.hourly_rate)}/h` : '');
  document.getElementById('projMeta').innerHTML =
    `Client: <strong>${esc(project.client_name)}</strong> · ${esc(project.status)} · ${project.progress}% · ${project.total_hours ? Number(project.total_hours)+'h' : '0h'}${budgetTxt}`;

  document.getElementById('projActions').innerHTML = `
    <a href="${esc(feedLink)}" target="_blank" class="btn-ghost">Open feed ↗</a>
    <button class="btn-ghost" id="copyFeedBtn">Copy link</button>
    <button class="btn-ghost" id="invoiceBtn">Invoice</button>
    <button class="btn-ghost" id="editProjBtn">Edit</button>
  `;
  document.getElementById('copyFeedBtn').onclick = async () => {
    try { await navigator.clipboard.writeText(feedLink); toast('Feed link copied ✓'); }
    catch { toast('Copy failed', 'error'); }
  };
  document.getElementById('editProjBtn').onclick = async () => {
    const status = prompt('Status (active/paused/completed/archived)', project.status);
    if (!status) return;
    const progress = prompt('Progress (0-100)', project.progress);
    await api(`/api/projects/${projectId}`, { method: 'PUT', body: {
      status, progress: progress != null ? Number(progress) : project.progress
    }});
    load();
  };
  document.getElementById('invoiceBtn').onclick = openInvoice;

  renderMilestones(data.milestones);
  renderUpdates(data.updates);

  const sel = document.getElementById('milestoneSelect');
  sel.innerHTML = '<option value="">— none —</option>' +
    data.milestones.map(m => `<option value="${m.id}">${esc(m.title)}</option>`).join('');
}

async function openInvoice() {
  try {
    const { invoice } = await api(`/api/invoice/${projectId}`);
    const el = document.getElementById('invoiceContent');
    document.getElementById('invNumber').textContent = invoice.invoice_number;
    el.innerHTML = `
      <div class="invoice">
        <div class="inv-head">
          <div>
            <strong>${esc(invoice.freelancer.business || invoice.freelancer.name)}</strong><br>
            <small>${esc(invoice.freelancer.email)}</small>
          </div>
          <div style="text-align:right">
            <small>Issued to</small><br>
            <strong>${esc(invoice.client.name)}</strong><br>
            <small>${esc(invoice.client.company || invoice.client.email || '')}</small>
          </div>
        </div>
        <table class="inv-table">
          <thead><tr><th>Date</th><th>Description</th><th>Hours</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>
            ${invoice.lines.map(l => `
              <tr>
                <td>${fmtDate(l.date)}</td>
                <td>${esc(l.description)}</td>
                <td>${l.hours}</td>
                <td>${formatMoney(l.rate)}</td>
                <td>${formatMoney(l.amount)}</td>
              </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--muted)">No billable hours logged.</td></tr>'}
          </tbody>
          <tfoot>
            <tr><td colspan="2"><strong>Total</strong></td><td><strong>${invoice.totalHours}</strong></td><td></td><td><strong>${formatMoney(invoice.subtotal)}</strong></td></tr>
          </tfoot>
        </table>
        ${invoice.project.budget != null ? `<div class="inv-rem">Budget: ${formatMoney(invoice.project.budget)} · Remaining: ${formatMoney(invoice.remaining)}</div>` : ''}
        <div class="inv-generated">Generated ${fmtDateTime(invoice.generated_at)}</div>
      </div>
    `;
    document.getElementById('invoiceModal').classList.remove('hidden');

    document.getElementById('printInvoiceBtn').onclick = () => window.print();
    document.getElementById('copyInvoiceBtn').onclick = () => {
      const text = [
        `Invoice ${invoice.invoice_number}`,
        `From: ${invoice.freelancer.business || invoice.freelancer.name}`,
        `To: ${invoice.client.name}`,
        '',
        ...invoice.lines.map(l => `${fmtDate(l.date)} · ${l.description} · ${l.hours}h × ${formatMoney(l.rate)} = ${formatMoney(l.amount)}`),
        '',
        `Total hours: ${invoice.totalHours}`,
        `Subtotal: ${formatMoney(invoice.subtotal)}`,
        invoice.project.budget != null ? `Remaining: ${formatMoney(invoice.remaining)}` : ''
      ].filter(Boolean).join('\n');
      navigator.clipboard.writeText(text)
        .then(() => toast('Invoice copied ✓'))
        .catch(() => toast('Copy failed', 'error'));
    };
  } catch (err) { toast(err.message, 'error'); }
}

function renderMilestones(milestones) {
  const wrap = document.getElementById('milestonesList');
  if (!milestones.length) {
    wrap.innerHTML = '<div class="muted" style="padding:12px">No milestones yet.</div>';
    return;
  }
  wrap.innerHTML = milestones.map(m => `
    <div class="milestone-row ${m.completed ? 'done' : ''}" data-id="${m.id}">
      <label class="check">
        <input type="checkbox" ${m.completed ? 'checked' : ''} data-mid="${m.id}">
        <span>${esc(m.title)}</span>
      </label>
      <span class="ms-due">${m.due_date ? 'Due ' + fmtDate(m.due_date) : ''}</span>
      <button class="icon-btn del-ms" data-mid="${m.id}" title="Delete">✕</button>
    </div>
  `).join('');

  wrap.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', async () => {
      await api(`/api/projects/milestones/${cb.dataset.mid}`, { method: 'PUT', body: { completed: cb.checked } });
      load();
    });
  });
  wrap.querySelectorAll('.del-ms').forEach(b => {
    b.onclick = async () => {
      if (!confirm('Delete milestone?')) return;
      await api(`/api/projects/milestones/${b.dataset.mid}`, { method: 'DELETE' });
      load();
    };
  });
}

function renderUpdates(updates) {
  const wrap = document.getElementById('updatesList');
  if (!updates.length) {
    wrap.innerHTML = '<div class="empty-state">No updates yet. Post the first one above.</div>';
    return;
  }
  wrap.innerHTML = updates.map(u => {
    const atts = (u.attachments || []).map(a => {
      const url = `/uploads/${a.filename}`;
      if (a.mime && a.mime.startsWith('image/'))
        return `<a href="${url}" target="_blank" class="att att-img"><img src="${url}" alt="${esc(a.original_name)}"></a>`;
      return `<a href="${url}" target="_blank" class="att">📎 ${esc(a.original_name)} <small>${fileSize(a.size)}</small></a>`;
    }).join('');
    return `
      <div class="timeline-item ${u.milestone ? 'milestone' : ''}" data-id="${u.id}">
        <button class="delete-update" title="Delete">✕</button>
        <h3>${esc(u.title)} ${u.milestone ? '<span class="badge">★ Milestone</span>' : ''}</h3>
        <div class="tmeta">
          <span>${fmtDateTime(u.created_at)}</span>
          ${u.progress != null ? `<span>${u.progress}% progress</span>` : ''}
          ${u.hours != null ? `<span>${u.hours}h</span>` : ''}
        </div>
        <div class="ubody">${renderMarkdownClient(u.body)}</div>
        ${atts ? `<div class="atts">${atts}</div>` : ''}
      </div>
    `;
  }).join('');

  wrap.querySelectorAll('.delete-update').forEach(btn => {
    btn.onclick = async () => {
      if (!confirm('Delete this update?')) return;
      const id = btn.closest('.timeline-item').dataset.id;
      await api(`/api/updates/${id}`, { method: 'DELETE' });
      toast('Deleted'); load();
    };
  });
}

document.getElementById('updateForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const files = form.querySelector('input[type="file"]').files;
  const progress = fd.get('progress');
  const hours = fd.get('hours');

  try {
    const { update } = await api('/api/updates', { method: 'POST', body: {
      project_id: Number(projectId),
      milestone_id: fd.get('milestone_id') ? Number(fd.get('milestone_id')) : null,
      title: fd.get('title'),
      body: fd.get('body'),
      progress: progress === '' ? null : Number(progress),
      hours: hours === '' ? null : Number(hours),
      milestone: fd.get('milestone') === 'on'
    }});

    if (files.length) {
      const formData = new FormData();
      for (const f of files) formData.append('files', f);
      await fetch(`/api/uploads/${update.id}`, {
        method: 'POST', body: formData, credentials: 'include'
      });
    }
    form.reset();
    localStorage.removeItem(DRAFT_KEY);
    toast('Update published ✓');
    load();
  } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('milestoneForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api(`/api/projects/${projectId}/milestones`, { method: 'POST', body: {
      title: fd.get('title'), due_date: fd.get('due_date') || null
    }});
    e.target.reset();
    load();
  } catch (err) { toast(err.message, 'error'); }
});

init();