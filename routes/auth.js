const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimit');
const { generateToken } = require('../utils/token');

const router = express.Router();

function setCookie(res, token, remember) {
  const maxAge = remember ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge
  });
}

function pwStrength(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4);
}

// Register — does NOT log in. Returns success so client redirects to /login.
router.post('/register', authLimiter, async (req, res) => {
  try {
    const { name, email, password, business_name } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: 'All required fields must be filled' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return res.status(400).json({ error: 'Invalid email format' });
    if (password.length < 8)
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (pwStrength(password) < 2)
      return res.status(400).json({ error: 'Password too weak — mix upper/lowercase, numbers or symbols' });

    const [exists] = await db.query('SELECT id FROM freelancers WHERE email=?', [email]);
    if (exists.length) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, 10);
    await db.query(
      'INSERT INTO freelancers (name,email,password_hash,business_name) VALUES (?,?,?,?)',
      [name, email, hash, business_name || null]
    );

    res.json({ ok: true, message: 'Account created — please sign in.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  try {
    const { email, password, remember } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Missing credentials' });

    // Lockout: 5 failed in 10 min
    const [recentFails] = await db.query(
      `SELECT COUNT(*) AS c FROM login_attempts
       WHERE email=? AND success=0 AND created_at > NOW() - INTERVAL 10 MINUTE`,
      [email]
    );
    if (recentFails[0].c >= 5) {
      return res.status(429).json({
        error: 'Too many failed attempts. Try again in a few minutes.'
      });
    }

    const [rows] = await db.query('SELECT * FROM freelancers WHERE email=?', [email]);
    if (!rows.length) {
      await db.query('INSERT INTO login_attempts (email,success) VALUES (?,0)', [email]);
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const u = rows[0];
    const ok = await bcrypt.compare(password, u.password_hash);
    if (!ok) {
      await db.query('INSERT INTO login_attempts (email,success) VALUES (?,0)', [email]);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    await db.query('INSERT INTO login_attempts (email,success) VALUES (?,1)', [email]);

    const token = jwt.sign(
      { id: u.id, name: u.name, email: u.email },
      process.env.JWT_SECRET,
      { expiresIn: remember ? '30d' : '7d' }
    );
    setCookie(res, token, remember);
    res.json({ ok: true, user: { id: u.id, name: u.name, email: u.email, business_name: u.business_name } });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const [rows] = await db.query(
    'SELECT id,name,email,business_name FROM freelancers WHERE id=?',
    [req.freelancer.id]
  );
  if (!rows.length) return res.status(404).json({ error: 'Not found' });
  res.json({ user: rows[0] });
});

router.put('/profile', requireAuth, async (req, res) => {
  const { name, business_name } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  await db.query('UPDATE freelancers SET name=?, business_name=? WHERE id=?',
    [name, business_name || null, req.freelancer.id]);
  res.json({ ok: true });
});

router.put('/password', requireAuth, async (req, res) => {
  const { current, next } = req.body;
  if (!current || !next) return res.status(400).json({ error: 'Both passwords required' });
  if (next.length < 8) return res.status(400).json({ error: 'New password must be at least 8 chars' });
  if (pwStrength(next) < 2) return res.status(400).json({ error: 'New password too weak' });

  const [rows] = await db.query('SELECT password_hash FROM freelancers WHERE id=?', [req.freelancer.id]);
  const ok = await bcrypt.compare(current, rows[0].password_hash);
  if (!ok) return res.status(401).json({ error: 'Current password is wrong' });

  const hash = await bcrypt.hash(next, 10);
  await db.query('UPDATE freelancers SET password_hash=? WHERE id=?', [hash, req.freelancer.id]);
  res.json({ ok: true });
});

// Forgot password — dev shows token, prod would email
router.post('/forgot', authLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });

  const [rows] = await db.query('SELECT id FROM freelancers WHERE email=?', [email]);
  // Always return success to avoid enumeration
  if (!rows.length) {
    return res.json({
      ok: true,
      message: 'If that email exists, a reset link was generated.',
      token: process.env.NODE_ENV !== 'production' ? 'not-issued' : undefined
    });
  }

  const token = generateToken(48);
  await db.query(
    `INSERT INTO password_resets (freelancer_id, token, expires_at)
     VALUES (?, ?, NOW() + INTERVAL 30 MINUTE)`,
    [rows[0].id, token]
  );

  const devToken = process.env.NODE_ENV !== 'production' ? token : undefined;
  res.json({
    ok: true,
    message: 'Reset token generated. In production this is emailed.',
    token: devToken,
    reset_url: devToken ? `/login?reset=${devToken}` : undefined
  });
});

router.post('/reset', authLimiter, async (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) return res.status(400).json({ error: 'Missing fields' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 chars' });
  if (pwStrength(password) < 2) return res.status(400).json({ error: 'Password too weak' });

  const [rows] = await db.query(
    `SELECT * FROM password_resets
     WHERE token=? AND used=0 AND expires_at > NOW()`,
    [token]
  );
  if (!rows.length) return res.status(400).json({ error: 'Invalid or expired reset token' });

  const hash = await bcrypt.hash(password, 10);
  await db.query('UPDATE freelancers SET password_hash=? WHERE id=?', [hash, rows[0].freelancer_id]);
  await db.query('UPDATE password_resets SET used=1 WHERE id=?', [rows[0].id]);
  res.json({ ok: true, message: 'Password reset. Please sign in.' });
});

module.exports = router;