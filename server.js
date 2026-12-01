require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'finsight-local-development-secret-change-before-deploy-2026');
if (SECRET.length < 32) {
  console.error('JWT_SECRET wajib diisi minimal 32 karakter untuk mode production.');
  process.exit(1);
}
const dbPath = path.resolve(process.env.DB_PATH || './data/finsight.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 business_name TEXT NOT NULL DEFAULT '',
 business_type TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS financial_records (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 period TEXT NOT NULL,
 revenue REAL NOT NULL DEFAULT 0,
 cogs REAL NOT NULL DEFAULT 0,
 expenses REAL NOT NULL DEFAULT 0,
 assets REAL NOT NULL DEFAULT 0,
 liabilities REAL NOT NULL DEFAULT 0,
 equity REAL NOT NULL DEFAULT 0,
 cash REAL NOT NULL DEFAULT 0,
 current_assets REAL NOT NULL DEFAULT 0,
 current_liabilities REAL NOT NULL DEFAULT 0,
 cash_in REAL NOT NULL DEFAULT 0,
 cash_out REAL NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(user_id, period)
);
CREATE INDEX IF NOT EXISTS idx_records_user_period ON financial_records(user_id, period);
`);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/' };
function auth(req, res, next) {
  try {
    const token = req.cookies.finsight_session;
    if (!token) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' });
    const payload = jwt.verify(token, SECRET);
    const user = db.prepare('SELECT id,name,email,business_name,business_type FROM users WHERE id=?').get(payload.id);
    if (!user) return res.status(401).json({ error: 'Sesi tidak valid.' });
    req.user = user; next();
  } catch { return res.status(401).json({ error: 'Sesi berakhir. Silakan login kembali.' }); }
}
function number(v) { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; }
const fields = ['revenue','cogs','expenses','assets','liabilities','equity','cash','current_assets','current_liabilities','cash_in','cash_out'];
function validateRecord(body) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(body.period || ''))) return 'Periode harus berformat YYYY-MM.';
  const out = { period: body.period };
  for (const f of fields) { const n = number(body[f] ?? 0); if (n === null) return `Nilai ${f} harus berupa angka nol atau lebih.`; out[f] = n; }
  return out;
}
app.post('/api/register', (req,res) => {
  const { name, email, password, businessName = '', businessType = '' } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return res.status(400).json({error:'Nama, email, dan kata sandi wajib diisi.'});
  if (password.length < 8) return res.status(400).json({error:'Kata sandi minimal 8 karakter.'});
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({error:'Format email tidak valid.'});
  try {
    const hash = bcrypt.hashSync(password, 12);
    const info = db.prepare('INSERT INTO users(name,email,password_hash,business_name,business_type) VALUES(?,?,?,?,?)').run(name.trim(),email.trim().toLowerCase(),hash,businessName.trim(),businessType.trim());
    const token = jwt.sign({id:info.lastInsertRowid}, SECRET, {expiresIn:'7d'});
    res.cookie('finsight_session',token,cookieOptions).json({ok:true});
  } catch(e) { if (String(e).includes('UNIQUE')) return res.status(409).json({error:'Email sudah terdaftar.'}); res.status(500).json({error:'Pendaftaran gagal.'}); }
});
app.post('/api/login', (req,res) => {
  const {email,password} = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(String(email||'').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) return res.status(401).json({error:'Email atau kata sandi salah.'});
  const token = jwt.sign({id:user.id}, SECRET, {expiresIn:'7d'});
  res.cookie('finsight_session',token,cookieOptions).json({ok:true});
});
app.post('/api/logout', (req,res) => { res.clearCookie('finsight_session',{...cookieOptions,maxAge:undefined}); res.json({ok:true}); });
app.get('/api/me', auth, (req,res) => res.json({user:req.user}));
app.put('/api/profile', auth, (req,res) => {
  const {name,business_name,business_type}=req.body||{};
  if (!name?.trim()) return res.status(400).json({error:'Nama pengguna wajib diisi.'});
  db.prepare('UPDATE users SET name=?,business_name=?,business_type=? WHERE id=?').run(name.trim(),String(business_name||'').trim(),String(business_type||'').trim(),req.user.id);
  res.json({ok:true});
});
app.get('/api/records', auth, (req,res) => res.json(db.prepare('SELECT id,period,revenue,cogs,expenses,assets,liabilities,equity,cash,current_assets,current_liabilities,cash_in,cash_out FROM financial_records WHERE user_id=? ORDER BY period DESC').all(req.user.id)));
app.post('/api/records', auth, (req,res) => {
  const r=validateRecord(req.body||{}); if(typeof r==='string') return res.status(400).json({error:r});
  const cols=['user_id','period',...fields]; const vals=[req.user.id,r.period,...fields.map(f=>r[f])];
  db.prepare(`INSERT INTO financial_records(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')}) ON CONFLICT(user_id,period) DO UPDATE SET ${fields.map(f=>`${f}=excluded.${f}`).join(',')}`).run(...vals);
  res.json({ok:true});
});
app.delete('/api/records/:id', auth, (req,res) => {
  const result=db.prepare('DELETE FROM financial_records WHERE id=? AND user_id=?').run(Number(req.params.id),req.user.id);
  if(!result.changes) return res.status(404).json({error:'Data tidak ditemukan.'}); res.json({ok:true});
});
app.post('/api/import', auth, (req,res) => {
  const rows=req.body?.rows; if(!Array.isArray(rows)||rows.length>5000) return res.status(400).json({error:'Format impor tidak valid atau terlalu banyak baris (maksimal 5.000).'});
  const insert=db.prepare(`INSERT INTO financial_records(user_id,${['period',...fields].join(',')}) VALUES(${Array(13).fill('?').join(',')}) ON CONFLICT(user_id,period) DO UPDATE SET ${fields.map(f=>`${f}=excluded.${f}`).join(',')}`);
  let count=0; const tx=db.transaction(items=>{for(const row of items){const r=validateRecord(row);if(typeof r==='string') continue;insert.run(req.user.id,r.period,...fields.map(f=>r[f]));count++;}}); tx(rows); res.json({ok:true,count});
});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`FINSIGHT berjalan di http://localhost:${PORT}`));
