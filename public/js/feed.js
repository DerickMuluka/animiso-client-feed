const TOKEN = window.__TOKEN;
let state = { client: null, projects: [], updates: [] };
let providedEmail = sessionStorage.getItem('feed_email_' + TOKEN) || '';

document.getElementById('themeBtn').onclick = toggleTheme;

async function api2(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

function buildUrl() {
  let u = `/api/public/feed/${TOKEN}`;
  if (providedEmail) u += `?email=${encodeURIComponent(providedEmail)}`;
  return u;
}

async function load() {
  try {
    state = await api2(buildUrl());
    render();
  } catch (err) {
    if (err.status === 403 && err.data && err.data.requires_email) {
      renderEmailGate();
      return;
    }
    document.getElementById('feedMain').innerHTML = `
      <div class="feed-empty">
        <h2>Feed not found</h2>
        <p>This link may be invalid or has been regenerated. Ask your freelancer for the latest link.</p>
      </div>`;
  }
}

function renderEmailGate() {
  document.getElementById('feedMain').innerHTML = `
    <div class="email-gate">
      <h2>🔒 Private feed</h2>
      <p>This feed is protected. Please enter the email your freelancer used to reach you.</p>
      <form id="emailGateForm">
        <input type="email" name="email" placeholder="you@example.com" required autocomplete="email">
        <button type="submit" class="btn-primary">Unlock</button>
      </form>
      <p class="muted" style="margin-top:14px;font-size:12px">Your email is only used to verify access — it isn't stored.</p>
    </div>
  `;
  document.getElementById('emailGateForm').addEventListener('submit', e => {
    e.preventDefault();
    const email = new FormData(e.target).get('email').trim();
    providedEmail = email;
    sessionStorage.setItem('feed_email_' + TOKEN, email);
    load();
  });
}

function render() {
  const { client, projects, updates } = state;
  document.title = `Updates · ${client.business_name || client.freelancer_name}`;
  document.getElementById('feedFrom').textContent = client.business_name || client.freelancer_name;
  document.getElementById('feedFor').textContent = `Updates for ${client.name}${client.company ? ' · ' + client.company : ''}`;
  document.getElementById('feedUpdated').textContent = `Updated ${timeAgo(new Date())}`;

  const main = document.getElementById('feedMain');
  if (!projects.length) {
    main.innerHTML = `<div class="feed-empty"><h2>No projects yet</h2><p>Your freelancer hasn't added a project for you yet.</p></div>`;
    return;
  }

  const byProject = {};
  updates.forEach(u => (byProject[u.project_id] ||= []).push(u));

  main.innerHTML = projects.map(p => {
    const pu = byProject[p.id] || [];
    return `
      <section class="project-group">
        <div class="project-header">
          <div class="project-header-top">
            <h2>${esc(p.title)}</h2>
            <span class="status-pill status-${p.status}">${p.status}</span>
          </div>
          ${p.description ? `<div class="pdesc">${esc(p.description)}</div>` : ''}
          <div class="progress-meta"><span>Progress</span><strong>${p.progress}%</strong></div>
          <div class="progress-bar"><div style="width:${Math.min(100, Math.max(0, p.progress))}%"></div></div>
        </div>
        ${pu.length ? pu.map(renderUpdate).join('') : `<div class="feed-empty" style="padding:32px"><p>No updates yet.</p></div>`}
      </section>`;
  }).join('');

  bindInteractions();
}

function renderUpdate(u) {
  const reactionsHtml = u.reactions.length
    ? u.reactions.map(r => `<button class="reaction-btn" data-emoji="${esc(r.emoji)}" data-update="${u.id}"><span>${esc(r.emoji)}</span><span class="count">${r.count}</span></button>`).join('')
    : '';
  const commentsHtml = u.comments.length
    ? u.comments.map(c => `
      <div class="comment-item">
        <div class="cmeta"><strong>${esc(c.author_name)}</strong><span>${timeAgo(c.created_at)}</span></div>
        <div class="cbody">${esc(c.body)}</div>
      </div>`).join('')
    : '';
  const attsHtml = (u.attachments || []).map(a => {
    const url = `/uploads/${a.filename}`;
    if (a.mime && a.mime.startsWith('image/'))
      return `<a href="${url}" target="_blank" class="att att-img"><img src="${url}" alt="${esc(a.original_name)}" loading="lazy"></a>`;
    return `<a href="${url}" target="_blank" class="att">📎 ${esc(a.original_name)} <small>${fileSize(a.size)}</small></a>`;
  }).join('');

  return `
    <div class="update-card ${u.milestone ? 'milestone' : ''}" data-update="${u.id}">
      <h3>${esc(u.title)} ${u.milestone ? '<span class="ms-badge">★ Milestone</span>' : ''}</h3>
      <div class="umeta">
        <span>${fmtDateTime(u.created_at)}</span>
        ${u.progress != null ? `<span>· ${u.progress}%</span>` : ''}
      </div>
      <div class="ubody">${u.body_html || esc(u.body)}</div>
      ${attsHtml ? `<div class="atts">${attsHtml}</div>` : ''}
      <div class="reactions">
        ${reactionsHtml}
        ${['👍','❤️','🎉','👀'].map(e => `<button class="reaction-btn add" data-emoji="${e}" data-update="${u.id}">${e}</button>`).join('')}
      </div>
      <div class="comments">
        ${commentsHtml}
        <form class="comment-form" data-update="${u.id}">
          <input type="text" name="author_name" placeholder="Your name" required maxlength="60">
          <input type="text" name="body" placeholder="Leave a comment…" required maxlength="1000">
          <button type="submit">Send</button>
        </form>
      </div>
    </div>`;
}

function bindInteractions() {
  document.querySelectorAll('.reaction-btn').forEach(btn => {
    btn.onclick = async () => {
      try {
        await api2(`/api/public/feed/${TOKEN}/react`, { method: 'POST', body: {
          update_id: Number(btn.dataset.update), emoji: btn.dataset.emoji
        }});
        await load();
      } catch (e) { toast(e.message, 'error'); }
    };
  });
  document.querySelectorAll('.comment-form').forEach(form => {
    form.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(form);
      try {
        await api2(`/api/public/feed/${TOKEN}/comment`, { method: 'POST', body: {
          update_id: Number(form.dataset.update),
          author_name: fd.get('author_name'), body: fd.get('body')
        }});
        await load();
      } catch (e) { toast(e.message, 'error'); }
    };
  });
}

load();