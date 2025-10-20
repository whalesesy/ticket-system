async function api(path, opts={}){
  opts.headers = { 'Content-Type':'application/json', ...(opts.headers||{}) };
  const res = await fetch(path, opts);
  if (!res.ok) {
    const txt = await res.text().catch(()=>null);
    throw new Error(txt || 'Request failed');
  }
  return res.json();
}

// login page behavior
const loginForm = document.getElementById('loginForm');
if (loginForm) loginForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  try{
    const data = await api('/api/auth/login', { method:'POST', body: JSON.stringify({ username, password }) });
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    window.location.href = '/dashboard.html';
  } catch(err){ alert('Login failed: ' + err.message); }
});

// register page
const regForm = document.getElementById('registerForm');
if (regForm) regForm.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const username = document.getElementById('r_username').value.trim();
  const password = document.getElementById('r_password').value;
  const name = document.getElementById('r_name').value.trim();
  const email = document.getElementById('r_email').value.trim();
  const role = document.getElementById('r_role').value;
  try{
    await api('/api/auth/register', { method:'POST', body: JSON.stringify({ username, password, name, email, role }) });
    alert('Account created — please login.');
    window.location.href = '/login.html';
  }catch(err){ alert('Register failed: ' + err.message); }
});
