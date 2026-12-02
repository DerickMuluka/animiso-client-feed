let allClients = [];
let allProjects = [];
let currentUser = null;

async function init() {
  document.getElementById('themeBtn').onclick = toggleTheme;
  try {
    const { user } = await api('/api/auth/me');
    currentUser = user;
    document.getElementById('navUser').textContent = user.business_name || user.name;
    await Promise.all([refreshAll(), loadTemplates()]);
  } catch { location.href = '/login'; }
}

async function refreshAll() {
  await Promise.all([loadStats(), loadActivity(), loadClients(), loadProjects()]);
}

async function loadStats() {
  const { stats } = await api('/api/activity/stats');
  document.getElementById('statClients').textContent = stats.clients;
  document.getElementById('statActive').textContent = stats.active;
  document.getElementById('statUpdates').textContent = stats.updates;
  document.getElementById('statUnread').textContent = stats.unreadComments;
  document.getElementById('statHours').textContent = stats.totalHours;
}

async function loadActivity() {
  const { activity } = await api('/api/activity');
  const el = document.getElementById('activityList');
  if (!activity.length) {
    el.innerHTML = '<div class="muted" style="padding:20px;text-align:center">No activity yet.</div>';
    return;
  }
  el.innerHTML = activity.map(a => `
    <div class="activity-item">
      <span class="activity-dot"></span>
      <div>
        <div class="activity-msg">${esc(a.message)}</div>
        <div class="activity-time">${timeAgo(a.created_at)}</div>
      </div>
    </div>
  `).join('');
}

async function loadClients() {
  const { clients } = await api('/api/clients');
  allClients = clients;
  renderClients();
}

async function loadProjects() {
  const q = document.getElementById('projectSearch').value.trim();
  const status = document.getElementById('statusFilter').value;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  const { projects } = await api('/api/projects?' + params.toString());
  allProjects = projects;
  renderProjects();
}

function renderProjects() {
  const wrap = document.getElementById('projectsList');
  if (!allProjects.length) {
    wrap.innerHTML = `<div class="empty-state">No projects match. Create one with “+ Project”.</div>`;
    return;
  }
  wrap.innerHTML = allProjects.map(p => {
    const rate = Number(p.hourly_rate || 0);
    const spent = Number(p.total_hours || 0) * rate;
    const budget = p.budget != null ? Number(p.budget) : null;
    const budgetTxt = budget
      ? `${formatMoney(spent)} of ${formatMoney(budget)}`
      : (rate ? formatMoney(spent) : '—');
    return `
      <div class="project-card" data-id="${p.id}">
        <div class="card-top">
          <h3>${esc(p.title)}</h3>
          ${Number(p.unread_comments) > 0 ? `<span class="badge-notify">${p.unread_comments} new</span>` : ''}
        </div>
        <div class="card-client">${esc(p.client_name)}</div>
        <span class="status-pill status-${p.status}">${p.status}</span>
        <div class="progress-bar"><div style="width:${Math.min(100, Math.max(0, p.progress))}%"></div></div>
        <div class="card-foot">
          <span>${p.update_count} update${p.update_count == 1 ? '' : 's'}</span>
          <span>${p.milestone_done}/${p.milestone_count} ms</span>
          <span>${Number(p.total_hours)}h</span>
        </div>
        <div class="card-foot"><span>${budgetTxt}</span></div>
      </div>`;
  }).join('');

  wrap.querySelectorAll('.project-card').forEach(card => {
    card.addEventListener('click', () => location.href = `/project/${card.dataset.id}`);
  });
}

function renderClients() {
  const wrap = document.getElementById('clientsList');
  if (!allClients.length) {
    wrap.innerHTML = `<div class="empty-state">No clients yet. Click “+ Client”.</div>`;
    return;
  }
  wrap.innerHTML = allClients.map(c => {
    const link = `${location.origin}/feed/${c.access_token}`;
    const lastView = c.last_view ? `Last opened ${timeAgo(c.last_view)}` : 'Never opened';
    return `
      <div class="client-card" data-id="${c.id}">
        <h3>${esc(c.name)}${c.verify_email ? ' <span class="status-pill status-active" style="font-size:9px">locked</span>' : ''}</h3>
        <div class="card-client">${esc(c.company || c.email || '—')}</div>
        <div class="client-meta">
          <span>${c.project_count} project${c.project_count == 1 ? '' : 's'}</span>
          <span>${c.views} view${c.views == 1 ? '' : 's'}</span>
          <span>${lastView}</span>
        </div>
        <div class="client-link-row">
          <code title="${esc(link)}">${esc(link)}</code>
          <button class="copy-btn" data-link="${esc(link)}">Copy</button>
          ${c.email ? `<button class="copy-btn" data-email="${esc(c.email)}" data-name="${esc(c.name)}" data-link="${esc(link)}">Email</button>` : ''}
        </div>
        <div class="client-actions">
          <button data-action="edit">Edit</button>
          <button data-action="regenerate">New link</button>
          <button data-action="delete" class="danger">Delete</button>
        </div>
      </div>`;
  }).join('');

  wrap.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.dataset.email) {
        const subject = encodeURIComponent(`Update from ${currentUser.business_name || currentUser.name}`);
        const body = encodeURIComponent(`Hi ${btn.dataset.name},\n\nHere's your private project feed link:\n${btn.dataset.link}\n\nYou'll always see the latest updates there — no login required.\n\nBest`);
        location.href = `mailto:${btn.dataset.email}?subject=${subject}&body=${body}`;
        return;
      }
      try {
        await navigator.clipboard.writeText(btn.dataset.link);
        btn.textContent = 'Copied ✓'; btn.classList.add('copied');
        setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 1500);
      } catch { toast('Could not copy', 'error'); }
    });
  });

  wrap.querySelectorAll('.client-actions button').forEach(btn => {
    btn.addEventListener('click', async () => {
      const card = btn.closest('.client-card');
      const id = card.dataset.id;
      if (btn.dataset.action === 'delete') {
        if (!confirm('Delete this client and all their projects?')) return;
        await api(`/api/clients/${id}`, { method: 'DELETE' });
        toast('Client deleted'); refreshAll();
      } else if (btn.dataset.action === 'regenerate') {
        await api(`/api/clients/${id}/regenerate`, { method: 'POST' });
        toast('New link generated'); loadClients();
      } else if (btn.dataset.action === 'edit') {
        const c = allClients.find(x => x.id == id);
        const name = prompt('Client name', c.name); if (name === null) return;
        const email = prompt('Email', c.email || '') || null;
        const company = prompt('Company', c.company || '') || null;
        const verify = confirm('Require client to verify email on feed? (OK = yes, Cancel = no)');
        await api(`/api/clients/${id}`, { method: 'PUT', body: { name, email, company, verify_email: verify } });
        toast('Updated'); loadClients();
      }
    });
  });
}

async function loadTemplates() {
  const { templates } = await api('/api/templates');
  const sel = document.getElementById('templateSelect');
  templates.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.key; opt.textContent = t.label;
    sel.appendChild(opt);
  });
}

// Modals
const clientModal = document.getElementById('clientModal');
const projectModal = document.getElementById('projectModal');
const profileModal = document.getElementById('profileModal');
const passwordModal = document.getElementById('passwordModal');
const allModals = [clientModal, projectModal, profileModal, passwordModal];

document.getElementById('newClientBtn').onclick = () => clientModal.classList.remove('hidden');
document.getElementById('newProjectBtn').onclick = () => {
  if (!allClients.length) return toast('Add a client first', 'error');
  document.getElementById('clientSelect').innerHTML =
    allClients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  projectModal.classList.remove('hidden');
};
document.getElementById('profileBtn').onclick = () => {
  document.getElementById('profileForm').name.value = currentUser.name;
  document.getElementById('profileForm').business_name.value = currentUser.business_name || '';
  profileModal.classList.remove('hidden');
};
document.getElementById('passwordBtn').onclick = () => passwordModal.classList.remove('hidden');
document.getElementById('exportClientsBtn').onclick = () => {
  location.href = '/api/clients/export.csv';
};

document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => {
  allModals.forEach(m => m.classList.add('hidden'));
});
allModals.forEach(m => m.addEventListener('click', e => {
  if (e.target === m) m.classList.add('hidden');
}));

document.getElementById('clientForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/clients', { method: 'POST', body: {
      name: fd.get('name'), email: fd.get('email') || null,
      company: fd.get('company') || null,
      verify_email: fd.get('verify_email') === 'on'
    }});
    clientModal.classList.add('hidden'); e.target.reset();
    toast('Client created ✓'); refreshAll();
  } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('projectForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const { project } = await api('/api/projects', { method: 'POST', body: {
      client_id: Number(fd.get('client_id')), title: fd.get('title'),
      description: fd.get('description') || null,
      hourly_rate: fd.get('hourly_rate') ? Number(fd.get('hourly_rate')) : null,
      budget: fd.get('budget') ? Number(fd.get('budget')) : null,
      template: fd.get('template') || null
    }});
    projectModal.classList.add('hidden'); e.target.reset();
    location.href = `/project/${project.id}`;
  } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('profileForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/auth/profile', { method: 'PUT', body: {
      name: fd.get('name'), business_name: fd.get('business_name') || null
    }});
    currentUser.name = fd.get('name');
    currentUser.business_name = fd.get('business_name');
    document.getElementById('navUser').textContent = currentUser.business_name || currentUser.name;
    profileModal.classList.add('hidden');
    toast('Profile updated ✓');
  } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('passwordForm').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/auth/password', { method: 'PUT', body: {
      current: fd.get('current'), next: fd.get('next')
    }});
    passwordModal.classList.add('hidden'); e.target.reset();
    toast('Password updated ✓');
  } catch (err) { toast(err.message, 'error'); }
});

document.getElementById('logoutBtn').onclick = async () => {
  await api('/api/auth/logout', { method: 'POST' });
  location.href = '/';
};

document.getElementById('projectSearch').addEventListener('input', debounce(loadProjects, 250));
document.getElementById('statusFilter').addEventListener('change', loadProjects);

// ⌘/Ctrl + K → focus search
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    document.getElementById('projectSearch').focus();
  }
});

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

init();                      