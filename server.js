// server.js (sqlite3 version)
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bodyParser = require('body-parser');
const validator = require('validator');
const path = require('path');
const cors = require('cors');

const DB_PATH = path.join(__dirname, 'tinylink.db');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

const CODE_REGEX = /^[A-Za-z0-9]{6,8}$/;
function nowISO(){ return new Date().toISOString(); }

// open DB
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Failed to open DB:', err);
    process.exit(1);
  }
});

// Promise wrappers
const run = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    if (err) reject(err);
    else resolve(this);
  });
});
const get = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});
const all = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
});

// Health
app.get('/healthz', (req, res) => {
  res.status(200).json({ ok: true, uptime_seconds: Math.floor(process.uptime()) });
});

// Create link
app.post('/api/links', async (req, res) => {
  try {
    const { url, code } = req.body || {};
    if (!url || typeof url !== 'string' || !validator.isURL(url, { require_protocol: true })) {
      return res.status(400).json({ error: 'Invalid URL. Include protocol (https://).' });
    }

    let shortCode = code ? String(code).trim() : null;
    if (shortCode) {
      if (!CODE_REGEX.test(shortCode)) {
        return res.status(400).json({ error: 'Code must match [A-Za-z0-9]{6,8}.' });
      }
      const exists = await get('SELECT code FROM links WHERE code = ?', [shortCode]);
      if (exists) return res.status(409).json({ error: 'Code already exists.' });
    } else {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
      for (let attempt=0; attempt<8; attempt++){
        shortCode = Array.from({length:6}, ()=>chars[Math.floor(Math.random()*chars.length)]).join('');
        const row = await get('SELECT code FROM links WHERE code = ?', [shortCode]);
        if (!row) break;
        shortCode = null;
      }
      if (!shortCode) return res.status(500).json({ error: 'Could not generate code, try again.' });
    }

    await run('INSERT INTO links (code, url, clicks, created_at) VALUES (?, ?, 0, ?)', [shortCode, url, nowISO()]);
    return res.status(201).json({ code: shortCode, url, shortUrl: `${req.protocol}://${req.get('host')}/${shortCode}` });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'DB error' });
  }
});

// List links
app.get('/api/links', async (req, res) => {
  try {
    const rows = await all('SELECT code, url, clicks, created_at, last_clicked FROM links ORDER BY created_at DESC', []);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

// Get stats for one code
app.get('/api/links/:code', async (req, res) => {
  try {
    const { code } = req.params;
    const row = await get('SELECT code, url, clicks, created_at, last_clicked FROM links WHERE code = ?', [code]);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'DB error' });
  }
});

// Delete link
app.delete('/api/links/:code', async (req, res) => {
  try {
    const { code } = req.params;
    const info = await run('DELETE FROM links WHERE code = ?', [code]);
    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'DB error' });
  }
});

// Redirect handler
app.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    if (!CODE_REGEX.test(code)) return next();

    const row = await get('SELECT code, url FROM links WHERE code = ?', [code]);
    if (!row) return res.status(404).send('Not found');

    await run('UPDATE links SET clicks = clicks + 1, last_clicked = ? WHERE code = ?', [nowISO(), code]);
    return res.redirect(302, row.url);
  } catch (err) {
    console.error(err);
    return res.status(500).send('Server error');
  }
});

// fallback 404
app.use((req, res) => res.status(404).send('Not found'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`TinyLink running on http://localhost:${PORT}`));
