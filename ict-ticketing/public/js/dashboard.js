const token = localStorage.getItem('token');
const user = localStorage.getItem('user') ? JSON.parse(localStorage.getItem('user')) : null;
if (!token) { window.location.href = '/login.html'; }
document.getElementById('hdrUser').textContent = user ? user.name + ' (' + user.role + ')' : '';

document.getElementById('btnLogout').addEventListener('click', ()=>{ localStorage.removeItem('token'); localStorage.removeItem('user'); window.location.href='/login.html'; });

// navigation
const pages = ['dashboard','request','myrequests','approvals','inventory','reports','feedback'];
function showPage(page){
  pages.forEach(p=>{ const el = document.getElementById('page-'+p); if (el) el.style.display = 'none'; const nav = document.getElementById('nav-'+p); if (nav) nav.classList.remove('active'); });
  const pageEl = document.getElementById('page-'+page);
  if (pageEl) pageEl.style.display = '';
  const navEl = document.getElementById('nav-'+page);
  if (navEl) navEl.classList.add('active');
}
document.getElementById('nav-dashboard').addEventListener('click',()=>showPage('dashboard'));
document.getElementById('nav-request').addEventListener('click',()=>showPage('request'));
document.getElementById('nav-myrequests').addEventListener('click',()=>showPage('myrequests'));
document.getElementById('nav-approvals').addEventListener('click',()=>showPage('approvals'));
document.getElementById('nav-inventory').addEventListener('click',()=>showPage('inventory'));
document.getElementById('nav-reports').addEventListener('click',()=>showPage('reports'));
document.getElementById('nav-feedback').addEventListener('click',()=>showPage('feedback'));

// load initial
showPage('dashboard');

function authFetch(path, opts={}){
  opts.headers = { ...(opts.headers||{}), 'Authorization': 'Bearer ' + token, 'Content-Type':'application/json' };
  return fetch(path, opts).then(async res=>{ if (!res.ok) throw new Error(await res.text()); return res.json(); });
}

// render functions
async function loadStatsAndCharts(){
  const reqs = await authFetch('/api/requests', {});
  const inv = await authFetch('/api/inventory', {});
  const pending = reqs.filter(r=>r.status==='pending').length;
  const approved = reqs.filter(r=>r.status==='approved').length;
  const issued = reqs.filter(r=>r.status==='issued').length;
  const available = inv.filter(i=>i.status==='Available').length;
  document.getElementById('stat-pending').textContent = pending;
  document.getElementById('stat-approved').textContent = approved;
  document.getElementById('stat-issued').textContent = issued;
  document.getElementById('stat-available').textContent = available;

  const ctx = document.getElementById('chart-status').getContext('2d');
  if (window._chart) window._chart.destroy();
  window._chart = new Chart(ctx, {
    type: 'pie',
    data: { labels:['Pending','Approved','Issued','Rejected'], datasets:[{ data:[pending,approved,issued, reqs.filter(r=>r.status==='rejected').length ] }] }
  });
}

async function renderMyRequests(){ const reqs = await authFetch('/api/requests', {}); const mine = reqs.filter(r=> r.requester === user.username); const tbody = document.getElementById('tblMyRequests'); tbody.innerHTML = ''; mine.forEach(r=>{ const tr = document.createElement('tr'); tr.innerHTML = `<td>${r.req_code}</td><td>${r.device_type}</td><td>${r.quantity}</td><td>${r.purpose}</td><td>${r.status}</td>`; tbody.appendChild(tr); }); }

async function renderApprovals(){ const reqs = await authFetch('/api/requests', {}); const pending = reqs.filter(r=> r.status === 'pending'); const tbody = document.getElementById('tblApprovals'); tbody.innerHTML = ''; pending.forEach(r=>{ const tr = document.createElement('tr'); tr.innerHTML = `<td>${r.req_code}</td><td>${r.requester}</td><td>${r.device_type}</td><td>${r.quantity}</td><td><button class='btn btn-sm btn-success' onclick="decide(${r.id},'approved')">Approve</button> <button class='btn btn-sm btn-danger' onclick="decide(${r.id},'rejected')">Reject</button></td>`; tbody.appendChild(tr); }); }

async function renderInventory(){ const inv = await authFetch('/api/inventory', {}); const tbody = document.getElementById('tblInventory'); tbody.innerHTML = ''; inv.forEach(i=>{ const tr = document.createElement('tr'); tr.innerHTML = `<td>${i.device_id}</td><td>${i.type}</td><td>${i.model||''}</td><td>${i.quantity}</td><td>${i.status}</td><td>${user.role==='admin'?`<button class='btn btn-sm btn-outline-danger' onclick="deleteInv(${i.id})">Delete</button>`:''}</td>`; tbody.appendChild(tr); }); }

window.decide = async function(id, decision){ const reason = decision==='rejected'? prompt('Reason for rejection (optional)') : null; await authFetch('/api/requests/'+id+'/decide', { method:'POST', body: JSON.stringify({ decision, reason }) }); await loadStatsAndCharts(); renderApprovals(); renderMyRequests(); alert('Decision saved'); }

window.deleteInv = async function(id){ if (!confirm('Delete device?')) return; await authFetch('/api/inventory/'+id, { method:'DELETE' }); renderInventory(); await loadStatsAndCharts(); }

// forms
document.getElementById('form-request').addEventListener('submit', async (e)=>{ e.preventDefault(); const device_type = document.getElementById('req-device-type').value; const quantity = parseInt(document.getElementById('req-quantity').value)||1; const duration = document.getElementById('req-duration').value; const purpose = document.getElementById('req-purpose').value; await authFetch('/api/requests', { method:'POST', body: JSON.stringify({ device_type, quantity, duration, purpose }) }); alert('Request submitted'); renderMyRequests(); loadStatsAndCharts(); showPage('myrequests'); });

document.getElementById('btnSubmitReq').addEventListener('click', ()=>{});

// feedback
document.getElementById('formFeedback').addEventListener('submit', async (e)=>{ e.preventDefault(); const subject = document.getElementById('fb-subject').value; const message = document.getElementById('fb-message').value; await authFetch('/api/feedback', { method:'POST', body: JSON.stringify({ subject, message }) }); alert('Feedback sent'); document.getElementById('fb-subject').value=''; document.getElementById('fb-message').value=''; });

// inventory add (open prompt)
document.getElementById('btnAddDevice').addEventListener('click', async ()=>{
  const device_id = prompt('Device ID (e.g. D-1001)'); if (!device_id) return;
  const type = prompt('Type (Laptop/Phone/Projector)'); if (!type) return;
  const model = prompt('Model'); const quantity = parseInt(prompt('Quantity')||'1')||1;
  await authFetch('/api/inventory', { method:'POST', body: JSON.stringify({ device_id, type, model, quantity, status:'Available' }) });
  renderInventory(); loadStatsAndCharts();
});

document.getElementById('btnExportCSV').addEventListener('click', ()=>{ window.location = '/api/reports/export/csv'; });
document.getElementById('exportCSVReports').addEventListener('click', ()=>{ window.location = '/api/reports/export/csv'; });
document.getElementById('exportPDFReports').addEventListener('click', ()=>{ window.location = '/api/reports/export/pdf'; });

// stock in/out toggles (simple flows)
document.getElementById('stockInBtn').addEventListener('click', ()=>{ alert('Use Add to increase stock; edit in-place available in admin UI'); });
document.getElementById('stockOutBtn').addEventListener('click', ()=>{ alert('Stock out: use Edit on item (admin) to reduce qty or mark Issued.'); });

// initial load
loadStatsAndCharts();
renderMyRequests();
renderApprovals();
renderInventory();
