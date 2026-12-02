const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const forgotForm = document.getElementById('forgotForm');
const resetForm = document.getElementById('resetForm');
const tabs = document.querySelectorAll('.auth-tab');
const errorBox = document.getElementById('authError');
const successBox = document.getElementById('authSuccess');
const banner = document.getElementById('banner');

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove('hidden');
  successBox.classList.add('hidden');
}
function showSuccess(msg) {
  successBox.textContent = msg;
  successBox.classList.remove('hidden');
  errorBox.classList.add('hidden');
}
function clearMessages() {
  errorBox.classList.add('hidden');
  successBox.classList.add('hidden');
}
function showOnly(form) {
  [loginForm, registerForm, forgotForm, resetForm].forEach(f => f.classList.add('hidden'));
  form.classList.remove('hidden');
}
function setTabActive(name) {
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === name));
}

tabs.forEach(t => t.addEventListener('click', () => {
  clearMessages();
  setTabActive(t.dataset.tab);
  if (t.dataset.tab === 'login') showOnly(loginForm);
  else showOnly(registerForm);
}));

// Banner (after register or other messages)
const params = new URLSearchParams(location.search);
if (params.get('registered') === '1') {
  banner.textContent = '✓ Account created successfully. Please sign in below to continue.';
  banner.className = 'banner banner-success';
  const email = params.get('email');
  if (email) loginForm.email.value = email;
}
if (params.get('reset')) {
  clearMessages();
  showOnly(resetForm);
  resetForm.dataset.token = params.get('reset');
}

if (location.hash === '#register') {
  setTabActive('register');
  showOnly(registerForm);
}

// LOGIN
loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearMessages();
  const fd = new FormData(loginForm);
  try {
    await api('/api/auth/login', {
      method: 'POST',
      body: {
        email: fd.get('email'),
        password: fd.get('password'),
        remember: fd.get('remember') === 'on'
      }
    });
    location.href = '/dashboard';
  } catch (err) { showError(err.message); }
});

// REGISTER → redirect to /login?registered=1
registerForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearMessages();
  const fd = new FormData(registerForm);
  try {
    await api('/api/auth/register', {
      method: 'POST',
      body: {
        name: fd.get('name'),
        email: fd.get('email'),
        password: fd.get('password'),
        business_name: fd.get('business_name') || null
      }
    });
    const email = fd.get('email');
    location.href = `/login?registered=1&email=${encodeURIComponent(email)}`;
  } catch (err) { showError(err.message); }
});

// FORGOT
document.getElementById('forgotLink').addEventListener('click', e => {
  e.preventDefault();
  clearMessages();
  showOnly(forgotForm);
});
document.getElementById('backToLogin').addEventListener('click', e => {
  e.preventDefault();
  clearMessages();
  setTabActive('login');
  showOnly(loginForm);
});

forgotForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearMessages();
  const fd = new FormData(forgotForm);
  try {
    const res = await api('/api/auth/forgot', { method: 'POST', body: { email: fd.get('email') } });
    if (res.token && res.token !== 'not-issued' && res.reset_url) {
      showSuccess(`Dev mode — reset link: ${location.origin}${res.reset_url}`);
    } else {
      showSuccess(res.message || 'If the email exists, a reset link was generated.');
    }
  } catch (err) { showError(err.message); }
});

// RESET
resetForm.addEventListener('submit', async e => {
  e.preventDefault();
  clearMessages();
  const fd = new FormData(resetForm);
  try {
    await api('/api/auth/reset', {
      method: 'POST',
      body: { token: resetForm.dataset.token, password: fd.get('password') }
    });
    showSuccess('Password reset. Redirecting to sign in…');
    setTimeout(() => location.href = '/login?registered=1', 1200);
  } catch (err) { showError(err.message); }
});