require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const bodyParser = require('body-parser');
const sqlite3 = require('sqlite3').verbose();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const cors = require('cors');
const { Parser } = require('json2csv');
const PDFDocument = require('pdfkit');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = process.env.DATABASE_FILE || './ict.sqlite';
const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new sqlite3.Database(DB_FILE);

function runAsync(sql, params=[]) {
  return new Promise((resolve, reject) => db.run(sql, params, function(err){ if (err) reject(err); else resolve(this); }));
}
function allAsync(sql, params=[]) {
  return new Promise((resolve, reject) => db.all(sql, params, (err, rows)=> err?reject(err):resolve(rows)));
}
function getAsync(sql, params=[]) {
  return new Promise((resolve, reject) => db.get(sql, params, (err, row)=> err?reject(err):resolve(row)));
}

async function initDb() {
  const initSql = fs.readFileSync(path.join(__dirname,'db','init.sql'),'utf8');
  await new Promise((res,rej)=> db.exec(initSql, err => err?rej(err):res()));
  // ensure demo users with hashed passwords
  const demoUsers = [
    {username:'admin', password:'admin123', name:'ICT Admin', email:'admin@company.co.ke', role:'admin'},
    {username:'approver', password:'approver123', name:'Jane Approver', email:'approver@company.co.ke', role:'approver'},
    {username:'johndoe', password:'password123', name:'John Doe', email:'johndoe@company.co.ke', role:'user'}
  ];
  for (const u of demoUsers) {
    const hashed = await bcrypt.hash(u.password, 10);
    const exists = await getAsync('SELECT id FROM users WHERE username = ?', [u.username]);
    if (exists) {
      await runAsync('UPDATE users SET password = ?, name=?, email=?, role=? WHERE username=?', [hashed,u.name,u.email,u.role,u.username]);
    } else {
      await runAsync('INSERT INTO users(username,password,name,email,role) VALUES(?,?,?,?,?)', [u.username,hashed,u.name,u.email,u.role]);
    }
  }
  console.log('DB initialized');
}

// optional CLI init
if (process.argv.includes('--init-db')) {
  initDb().then(()=>{ console.log('Init complete'); process.exit(0); }).catch(err=>{ console.error(err); process.exit(1); });
}

// --- Auth ---
function authMiddleware(req,res,next){
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({error:'Missing token'});
  const token = auth.split(' ')[1];
  try { const payload = jwt.verify(token, JWT_SECRET); req.user = payload; next(); } catch(e){ return res.status(401).json({error:'Invalid token'}); }
}

app.post('/api/auth/register', async (req,res)=>{
  try{
    const {username,password,name,email,role} = req.body;
    if (!username||!password||!role) return res.status(400).json({error:'username,password,role required'});
    const exists = await getAsync('SELECT id FROM users WHERE username = ?', [username]);
    if (exists) return res.status(409).json({error:'user exists'});
    const hashed = await bcrypt.hash(password, 10);
    await runAsync('INSERT INTO users(username,password,name,email,role) VALUES(?,?,?,?,?)', [username,hashed,name||'',email||'',role]);
    return res.json({ok:true});
  }catch(err){ console.error(err); res.status(500).json({error:'server error'}); }
});

app.post('/api/auth/login', async (req,res)=>{
  try{
    const {username,password} = req.body;
    const user = await getAsync('SELECT * FROM users WHERE username = ?', [username]);
    if (!user) return res.status(401).json({error:'invalid'});
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({error:'invalid'});
    const token = jwt.sign({ id:user.id, username:user.username, role:user.role, name:user.name }, JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
    res.json({ token, user:{ id:user.id, username:user.username, role:user.role, name:user.name, email:user.email } });
  }catch(err){ console.error(err); res.status(500).json({error:'server error'}); }
});

// --- Requests ---
app.post('/api/requests', authMiddleware, async (req,res)=>{
  try{
    const {device_type,quantity,duration,purpose,needed_by} = req.body;
    const reqCode = 'REQ-'+Math.floor(1000+Math.random()*9000);
    await runAsync('INSERT INTO requests(req_code,device_type,quantity,duration,purpose,requester_id,needed_by) VALUES(?,?,?,?,?,?,?)', [reqCode,device_type,quantity,duration,purpose,req.user.id, needed_by||null]);
    return res.json({ ok:true, req_code:reqCode });
  }catch(err){ console.error(err); res.status(500).json({error:'server error'}); }
});

app.get('/api/requests', authMiddleware, async (req,res)=>{
  try{
    let rows;
    if (req.user.role === 'admin' || req.user.role === 'approver') rows = await allAsync('SELECT r.*, u.username as requester FROM requests r LEFT JOIN users u ON u.id=r.requester_id ORDER BY created_at DESC');
    else rows = await allAsync('SELECT r.*, u.username as requester FROM requests r LEFT JOIN users u ON u.id=r.requester_id WHERE r.requester_id = ? ORDER BY created_at DESC',[req.user.id]);
    res.json(rows);
  }catch(err){ console.error(err); res.status(500).json({error:'server error'}); }
});

app.post('/api/requests/:id/decide', authMiddleware, async (req,res)=>{
  try{
    const id = req.params.id; const { decision, reason } = req.body;
    if (!(req.user.role==='admin' || req.user.role==='approver')) return res.status(403).json({error:'forbidden'});
    if (!['approved','rejected'].includes(decision)) return res.status(400).json({error:'bad decision'});
    await runAsync('UPDATE requests SET status=?, reject_reason=? WHERE id=?', [decision, reason||null, id]);
    res.json({ok:true});
  }catch(err){ console.error(err); res.status(500).json({error:'server error'}); }
});

// --- Inventory ---
app.post('/api/inventory', authMiddleware, async (req,res)=>{
  try{
    if (req.user.role !== 'admin') return res.status(403).json({error:'forbidden'});
    const { device_id, type, model, quantity, status } = req.body;
    await runAsync('INSERT INTO inventory(device_id,type,model,quantity,status) VALUES(?,?,?,?,?)', [device_id,type,model,quantity||1,status||'Available']);
    res.json({ok:true});
  }catch(err){ console.error(err); res.status(500).json({error:'server error'}); }
});

app.get('/api/inventory', authMiddleware, async (req,res)=>{
  try{ const rows = await allAsync('SELECT * FROM inventory ORDER BY id DESC'); res.json(rows);}catch(err){console.error(err);res.status(500).json({error:'server error'});} 
});

app.put('/api/inventory/:id', authMiddleware, async (req,res)=>{
  try{ if (req.user.role !== 'admin') return res.status(403).json({error:'forbidden'});
    const id = req.params.id; const { model, quantity, status } = req.body; await runAsync('UPDATE inventory SET model=?,quantity=?,status=? WHERE id=?', [model,quantity,status,id]); res.json({ok:true});
  }catch(err){console.error(err);res.status(500).json({error:'server error'});} 
});

app.delete('/api/inventory/:id', authMiddleware, async (req,res)=>{
  try{ if (req.user.role !== 'admin') return res.status(403).json({error:'forbidden'});
    const id = req.params.id; await runAsync('DELETE FROM inventory WHERE id=?',[id]); res.json({ok:true});
  }catch(err){console.error(err);res.status(500).json({error:'server error'});} 
});

// --- Feedback ---
app.post('/api/feedback', authMiddleware, async (req,res)=>{
  try{ const { subject, message } = req.body; await runAsync('INSERT INTO feedback(user_id,subject,message) VALUES(?,?,?)', [req.user.id,subject,message]); res.json({ok:true}); }catch(err){console.error(err);res.status(500).json({error:'server error'});} });

// --- Reports: export CSV & PDF ---
app.get('/api/reports/export/csv', authMiddleware, async (req,res)=>{
  try{
    if (req.user.role !== 'admin') return res.status(403).json({error:'forbidden'});
    const rows = await allAsync('SELECT r.req_code, r.device_type, r.quantity, r.duration, r.purpose, u.username as requester, r.status, r.created_at FROM requests r LEFT JOIN users u ON u.id=r.requester_id ORDER BY r.created_at DESC');
    const parser = new Parser(); const csv = parser.parse(rows);
    res.setHeader('Content-disposition','attachment; filename=report_requests.csv'); res.set('Content-Type','text/csv'); res.send(csv);
  }catch(err){console.error(err);res.status(500).json({error:'server error'});} 
});

app.get('/api/reports/export/pdf', authMiddleware, async (req,res)=>{
  try{
    if (req.user.role !== 'admin') return res.status(403).json({error:'forbidden'});
    const rows = await allAsync('SELECT r.req_code, r.device_type, r.quantity, r.duration, r.purpose, u.username as requester, r.status, r.created_at FROM requests r LEFT JOIN users u ON u.id=r.requester_id ORDER BY r.created_at DESC');
    const doc = new PDFDocument();
    res.setHeader('Content-disposition','attachment; filename=requests_report.pdf');
    res.setHeader('Content-type','application/pdf');
    doc.pipe(res);
    doc.fontSize(18).text('Requests Report', {align:'center'}).moveDown();
    rows.forEach(r=>{
      doc.fontSize(10).text(`${r.req_code} | ${r.requester} | ${r.device_type} | qty:${r.quantity} | ${r.status} | ${new Date(r.created_at*1000).toLocaleString()}`);
      doc.fontSize(9).text(`Purpose: ${r.purpose}`).moveDown();
    });
    doc.end();
  }catch(err){console.error(err);res.status(500).json({error:'server error'});} 
});

// --- simple status check ---
app.get('/api/ping', (req,res)=> res.json({ok:true, time:Date.now()}));

app.listen(PORT, ()=> console.log(`Server listening on ${PORT}`));
