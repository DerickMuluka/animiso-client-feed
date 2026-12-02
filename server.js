require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');
const db = require('./config/db');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, process.env.UPLOAD_DIR || 'uploads')));

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ ok: true, db: 'up', time: new Date().toISOString() });
  } catch {
    res.status(500).json({ ok: false, db: 'down' });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/clients', require('./routes/clients'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/updates', require('./routes/updates'));
app.use('/api/uploads', require('./routes/uploads'));
app.use('/api/activity', require('./routes/activity'));
app.use('/api/templates', require('./routes/templates'));
app.use('/api/invoice', require('./routes/invoice'));
app.use('/api/public', require('./routes/public'));

// API 404
app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found' }));

// Page routes
app.get('/feed/:token', (req, res) => res.sendFile(path.join(__dirname, 'public', 'feed.html')));
app.get('/dashboard', (req, res) => res.sendFile(path.join(__dirname, 'public', 'dashboard.html')));
app.get('/project/:id', (req, res) => res.sendFile(path.join(__dirname, 'public', 'project.html')));
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));

// Global error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Something broke' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`\n  ⚡ Animiso v3 →  http://localhost:${PORT}\n`));