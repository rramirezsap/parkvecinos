// ── ACT AS ──
let adminSession = null;

async function actAs(userId, name) {
  try {
    const data = await api('POST', `/admin/users/${userId}/act-as`);
    adminSession = { token, user };
    token = data.token;
    user  = { name: data.name, role: data.role, dept: data.dept };
    showActAsBanner(name);
    goTo('map');
  } catch (err) { showToast(err.message, 'error'); }
}

function showActAsBanner(name) {
  let banner = document.getElementById('act-as-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'act-as-banner';
    banner.style.cssText = `position:fixed;top:0;left:0;right:0;z-index:500;
      background:var(--accent2);color:#fff;font-size:.82rem;font-weight:700;
      padding:10px 16px;display:flex;justify-content:space-between;align-items:center;`;
    document.body.appendChild(banner);
  }
  banner.innerHTML = `<span>👁 Viendo como: ${name}</span>
    <button onclick="exitActAs()" style="background:rgba(0,0,0,.3);border:none;color:#fff;
      padding:4px 12px;border-radius:100px;cursor:pointer;font-family:inherit;font-size:.8rem;">
      Volver a Admin
    </button>`;
}

function exitActAs() {
  if (!adminSession) return;
  token = adminSession.token;
  user  = adminSession.user;
  adminSession = null;
  document.getElementById('act-as-banner')?.remove();
  initApp();
}

// ── STATE ──
let token = localStorage.getItem('pv_token');
let user  = JSON.parse(localStorage.getItem('pv_user') || 'null');
let currentView = 'map';

// ── API ──
async function api(method, path, body) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Error desconocido');
  return data;
}

// ── AUTH ──
async function handleLogin(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  btn.disabled = true;
  document.getElementById('login-error').textContent = '';
  try {
    const data = await api('POST', '/auth/login', {
      dept:     document.getElementById('login-dept').value,
      password: document.getElementById('login-pass').value
    });
    token = data.token;
    user  = { name: data.name, role: data.role, dept: data.dept };
    localStorage.setItem('pv_token', token);
    localStorage.setItem('pv_user', JSON.stringify(user));
    initApp();
  } catch (err) {
    document.getElementById('login-error').textContent = err.message;
  } finally { btn.disabled = false; }
}

async function handleRegister(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  btn.disabled = true;
  document.getElementById('reg-error').textContent = '';
  document.getElementById('reg-success').textContent = '';
  try {
    await api('POST', '/auth/register', {
      name:     document.getElementById('reg-name').value,
      dept:     document.getElementById('reg-dept').value,
      phone:    document.getElementById('reg-phone').value,
      email:    document.getElementById('reg-email').value,
      password: document.getElementById('reg-pass').value
    });
    document.getElementById('reg-success').textContent = '¡Cuenta creada! Ya puedes ingresar.';
    showTab('login');
    loadDeptDropdown(); // refrescar dropdown
  } catch (err) {
    document.getElementById('reg-error').textContent = err.message;
  } finally { btn.disabled = false; }
}

function logout() {
  localStorage.removeItem('pv_token');
  localStorage.removeItem('pv_user');
  token = null; user = null;
  document.getElementById('view-app').classList.add('hidden');
  document.getElementById('view-auth').classList.remove('hidden');
}

async function showTab(tab) {
  document.querySelectorAll('.tab-btn').forEach((b, i) => b.classList.toggle('active', (i===0) === (tab==='login')));
  document.getElementById('form-login').classList.toggle('hidden', tab !== 'login');
  document.getElementById('form-register').classList.toggle('hidden', tab !== 'register');
  if (tab === 'register') loadDeptDropdown();
}

async function loadDeptDropdown() {
  const sel = document.getElementById('reg-dept');
  if (sel.options.length > 1) return; // ya cargado
  sel.innerHTML = '<option value="">Cargando...</option>';
  try {
    const depts = await api('GET', '/auth/available-depts');
    sel.innerHTML = '<option value="">Selecciona tu departamento</option>';
    let lastTower = null;
    depts.forEach(d => {
      if (d.tower !== lastTower) {
        const group = document.createElement('optgroup');
        group.label = `Torre ${d.tower === 'N' ? 'Norte' : 'Sur'}`;
        sel.appendChild(group);
        lastTower = d.tower;
      }
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.id;
      sel.lastChild.appendChild(opt);
    });
  } catch {
    sel.innerHTML = '<option value="">Error al cargar</option>';
  }
}

// ── INIT ──
function initApp() {
  document.getElementById('view-auth').classList.add('hidden');
  document.getElementById('view-app').classList.remove('hidden');
  document.getElementById('user-dept').textContent = user.dept;

  // Mostrar botones de nav según rol
  document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', user.role !== 'superadmin'));
  document.querySelectorAll('.security-only').forEach(el => el.classList.toggle('hidden', user.role !== 'security'));

  // Vista inicial por rol
  initPush();
  updateNavBadge();
  if (user.role === 'superadmin') goTo('admin');
  else if (user.role === 'security') goTo('security');
  else goTo('map');
}

// ── NAVIGATION ──
function goTo(view) {
  currentView = view;
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  const main = document.getElementById('main-content');
  if (view === 'map')      renderMap(main);
  else if (view === 'myspot')   renderMySpot(main);
  else if (view === 'admin')    renderAdmin(main);
  else if (view === 'security') renderSecurity(main);
}

async function respondRequest(id, approve) {
  try {
    await api('POST', `/reservations/${id}/respond`, { approve });
    showToast(approve ? 'Solicitud aprobada ✅' : 'Solicitud rechazada', approve ? 'success' : '');
    goTo('myspot');
    updateNavBadge();
  } catch (err) { showToast(err.message, 'error'); }
}

async function updateNavBadge() {
  try {
    const { count } = await api('GET', '/my-requests/count');
    const btn = document.querySelector('[data-view="myspot"]');
    if (!btn) return;
    const existing = btn.querySelector('.badge-dot');
    if (count > 0 && !existing) {
      const dot = document.createElement('span');
      dot.className = 'badge-dot';
      dot.style.cssText = 'width:8px;height:8px;background:var(--accent2);border-radius:50%;position:absolute;top:6px;right:20px;';
      btn.style.position = 'relative';
      btn.appendChild(dot);
    } else if (count === 0 && existing) {
      existing.remove();
    }
  } catch {}
}

// ── MAP VIEW ──
async function renderMap(container) {
  container.innerHTML = '<div class="empty"><div class="empty-icon">🔄</div><p>Cargando...</p></div>';
  try {
    const spots = await api('GET', '/spots');
    const available = spots.filter(s => s.available);
    let html = `<div class="section-title">Cajones disponibles para préstamo (${available.length})</div>`;

    for (const tower of ['N', 'S']) {
      const towerSpots = spots.filter(s => s.tower === tower);
      if (!towerSpots.length) continue;
      html += `<div class="tower-label">🏢 Torre ${tower === 'N' ? 'Norte' : 'Sur'}</div>`;
      html += '<div class="spots-grid">';
      towerSpots.forEach(s => {
        let cls = 'reclamado-ocupado', icon = '🚗', label = s.id;
        if (s.id === user?.dept) { cls = 'mio'; icon = '🔑'; }
        else if (s.available) { cls = 'reclamado-libre'; icon = '🅿️'; }
        html += `<div class="spot-cell ${cls}" onclick="showSpotDetail('${s.id}')">
          <span>${icon}</span><span>${label}</span>
        </div>`;
      });
      html += '</div>';
    }

    if (!spots.length) html = `<div class="empty"><div class="empty-icon">🅿️</div><p>No hay cajones disponibles aún.</p></div>`;
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><p>${err.message}</p></div>`;
  }
}

async function showSpotDetail(spotId) {
  try {
    const spots = await api('GET', '/spots');
    const s = spots.find(x => x.id === spotId);
    if (!s) return;
    const isMine = s.id === user?.dept;
    const today = new Date().toISOString().split('T')[0];
    openModal(`
      <div class="modal-handle"></div>
      <div class="modal-title">Cajón ${s.id}</div>
      <div class="modal-sub">${s.owner_name ? 'Vecino: ' + s.owner_name : ''}</div>
      ${s.available && !isMine ? `
        <div class="field"><label>Fecha</label>
          <input type="date" id="req-date" value="${today}" min="${today}"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div class="field"><label>Desde</label><input type="time" id="req-start" value="09:00"></div>
          <div class="field"><label>Hasta</label><input type="time" id="req-end" value="18:00"></div>
        </div>
        <div class="field"><label>Mensaje (opcional)</label>
          <textarea id="req-msg" rows="2" placeholder="Ej: Necesito el cajón para recibir una mudanza"></textarea>
        </div>
        <p style="font-size:.8rem;color:var(--muted);margin-bottom:14px;">
          ${s.price_per_hr ? '💰 $' + s.price_per_hr + '/hr' : '🤝 Gratis'}
          ${s.notes ? ' · ' + s.notes : ''}
        </p>
        <button class="btn-primary full" onclick="requestSpot('${s.id}')">Solicitar cajón</button>
      ` : isMine ? `
        <p style="font-size:.82rem;color:var(--muted);text-align:center;margin-top:8px;">Este es tu cajón. Adminístralo en "Mi cajón".</p>
      ` : `<span class="badge badge-gray">No disponible</span>`}
    `);
  } catch {}
}

async function requestSpot(spotId) {
  const date  = document.getElementById('req-date')?.value;
  const start = document.getElementById('req-start')?.value;
  const end   = document.getElementById('req-end')?.value;
  const msg   = document.getElementById('req-msg')?.value;
  if (!date || !start || !end) return showToast('Completa fecha y horario', 'error');
  try {
    await api('POST', `/spots/${spotId}/request`, { date, start_time: start, end_time: end, message: msg });
    closeModal();
    showToast('Solicitud enviada. El vecino será notificado 🔔', 'success');
  } catch (err) { showToast(err.message, 'error'); }
}

// ── MY SPOT VIEW ──
async function renderMySpot(container) {
  container.innerHTML = '<div class="empty"><div class="empty-icon">🔄</div><p>Cargando...</p></div>';
  try {
    const [spots, requests] = await Promise.all([
      api('GET', '/spots'),
      api('GET', '/my-requests').catch(() => [])
    ]);
    const mine = spots.find(s => s.id === user?.dept);

    if (!mine && user.role === 'vecino') {
      // Verificar si ya hay solicitud pendiente
      container.innerHTML = `
        <div class="section-title">Mi cajón</div>
        <div class="card">
          <div class="card-body">
            <div class="card-title">Cajón no reclamado</div>
            <div class="card-meta">Tu cajón aún no está registrado en la app.</div>
            <p style="font-size:.85rem;color:var(--muted);line-height:1.6;">
              Si ya te fue entregado tu cajón (${user.dept}), puedes reclamarlo aquí.
              El administrador lo aprobará.
            </p>
            <div class="card-actions">
              <button class="btn-primary" onclick="claimSpot('${user.dept}')">Reclamar cajón ${user.dept}</button>
            </div>
          </div>
        </div>`;
      return;
    }

    if (mine?.status === 'pendiente') {
      container.innerHTML = `
        <div class="section-title">Mi cajón</div>
        <div class="card">
          <div class="card-body">
            <span class="badge badge-yellow">Pendiente de aprobación</span>
            <div class="card-title" style="margin-top:10px;">Cajón ${user.dept}</div>
            <p style="font-size:.85rem;color:var(--muted);margin-top:6px;">
              Tu solicitud está siendo revisada por el administrador.
            </p>
          </div>
        </div>`;
      return;
    }

    if (mine) {
      let html = `
        <div class="section-title">Mi cajón</div>
        <div class="card">
          <div class="card-body">
            <span class="badge ${mine.available ? 'badge-green' : 'badge-gray'}">${mine.available ? 'Disponible para préstamo' : 'No disponible'}</span>
            <div class="card-title" style="margin-top:10px;">Cajón ${mine.id}</div>
            <div class="card-meta">Torre ${mine.tower === 'N' ? 'Norte' : 'Sur'} · Piso ${mine.floor}</div>
          </div>
          <div class="toggle-row">
            <div>
              <div class="toggle-label">Disponible para vecinos</div>
              <div class="toggle-desc">Aparecerás en el mapa</div>
            </div>
            <button class="toggle ${mine.available ? 'on' : ''}" id="toggle-avail"
              onclick="toggleAvailability('${mine.id}', ${!mine.available})"></button>
          </div>
          ${mine.available ? `
          <div class="card-body" style="border-top:1px solid var(--border);">
            <div class="field">
              <label>Precio por hora (MXN) — dejar vacío para gratis</label>
              <input type="number" id="spot-price" value="${mine.price_per_hr || ''}" placeholder="Gratis">
            </div>
            <div class="field" style="margin-top:10px;">
              <label>Nota para el vecino</label>
              <textarea id="spot-notes" rows="2" placeholder="Ej: No bloquear la puerta...">${mine.notes || ''}</textarea>
            </div>
            <div class="card-actions">
              <button class="btn-primary" onclick="saveSpotDetails('${mine.id}')">Guardar</button>
            </div>
          </div>` : ''}
        </div>`;

      if (requests.length) {
        html += `<div class="section-title">Solicitudes pendientes (${requests.length})</div>`;
        requests.forEach(r => {
          html += `<div class="pending-item">
            <h4>${r.requester_name} · Depto ${r.requester_dept}</h4>
            <p>📅 ${r.date} · ⏰ ${r.start_time} – ${r.end_time}</p>
            ${r.requester_phone ? `<p>📱 ${r.requester_phone}</p>` : ''}
            ${r.message ? `<p style="font-style:italic;">"${r.message}"</p>` : ''}
            <div class="pending-actions">
              <button class="btn-approve" onclick="respondRequest(${r.id}, true)">✓ Aprobar</button>
              <button class="btn-reject" onclick="respondRequest(${r.id}, false)">✗ Rechazar</button>
            </div>
          </div>`;
        });
      }

      container.innerHTML = html;
      return;
    }
  } catch (err) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><p>${err.message}</p></div>`;
  }
}

async function claimSpot(spotId) {
  try {
    await api('POST', `/spots/${spotId}/claim`);
    showToast('Solicitud enviada. Espera aprobación. 🕐', 'success');
    goTo('myspot');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleAvailability(spotId, newState) {
  try {
    await api('PATCH', `/spots/${spotId}/availability`, { available: newState });
    goTo('myspot');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function saveSpotDetails(spotId) {
  const price = parseFloat(document.getElementById('spot-price')?.value) || null;
  const notes = document.getElementById('spot-notes')?.value || null;
  try {
    await api('PATCH', `/spots/${spotId}/availability`, { available: true, price_per_hr: price, notes });
    showToast('Guardado ✓', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ── ADMIN VIEW ──
async function renderAdmin(container) {
  try {
    const [stats, pendingClaims, activeUsers] = await Promise.all([
      api('GET', '/admin/stats'),
      api('GET', '/admin/claims/pending'),
      api('GET', '/admin/users/active')
    ]);

    let html = `
      <div class="section-title">Resumen</div>
      <div class="stat-row">
        <div class="stat-box"><div class="stat-num">${stats.vecinos}</div><div class="stat-label">Vecinos activos</div></div>
        <div class="stat-box"><div class="stat-num">${stats.reclamados}</div><div class="stat-label">Cajones reclamados</div></div>
        <div class="stat-box"><div class="stat-num">${stats.disponibles}</div><div class="stat-label">Disponibles hoy</div></div>
        <div class="stat-box"><div class="stat-num">${stats.no_entregados}</div><div class="stat-label">No entregados</div></div>
      </div>`;

    html += `<div class="section-title">Reclamos de cajones pendientes (${pendingClaims.length})</div>`;
    if (!pendingClaims.length) {
      html += '<div class="empty" style="padding:24px"><p>Sin reclamos pendientes ✓</p></div>';
    } else {
      pendingClaims.forEach(c => {
        html += `<div class="pending-item">
          <h4>${c.name} → Cajón ${c.spot_id}</h4>
          <p>${c.email} · Depto ${c.dept}</p>
          <div class="pending-actions">
            <button class="btn-approve" onclick="approveClaim(${c.id}, true)">✓ Aprobar</button>
            <button class="btn-reject" onclick="approveClaim(${c.id}, false)">✗ Rechazar</button>
          </div>
        </div>`;
      });
    }

    html += `<div class="section-title">Vecinos registrados (${activeUsers.length})</div>`;
    if (!activeUsers.length) {
      html += '<div class="empty" style="padding:24px"><p>Sin vecinos activos aún.</p></div>';
    } else {
      activeUsers.forEach(u => {
        html += `<div class="pending-item">
          <h4>${u.name} · Depto ${u.dept}</h4>
          <p>${u.email}</p>
          <div class="pending-actions">
            <button class="btn-approve" onclick="actAs(${u.id}, '${u.name}')">👁 Ver como</button>
            <button class="btn-reject" onclick="deleteUser(${u.id}, '${u.name}')">🗑 Eliminar</button>
          </div>
        </div>`;
      });
    }

    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><p>${err.message}</p></div>`;
  }
}

async function deleteUser(id, name) {
  openModal(`
    <div class="modal-handle"></div>
    <div class="modal-title">Eliminar vecino</div>
    <div class="modal-sub">¿Seguro que quieres eliminar a <strong>${name}</strong>? Su cajón quedará libre.</div>
    <div style="display:flex;gap:10px;margin-top:8px;">
      <button class="btn-ghost" style="flex:1" onclick="closeModal()">Cancelar</button>
      <button class="btn-danger" style="flex:1" onclick="confirmDeleteUser(${id})">Eliminar</button>
    </div>
  `);
}

async function confirmDeleteUser(id) {
  try {
    closeModal();
    await api('DELETE', `/admin/users/${id}`);
    showToast('Vecino eliminado', '');
    goTo('admin');
  } catch (err) { showToast(err.message, 'error'); }
}

async function approveUser(id, approve) {
  try {
    await api('POST', `/admin/users/${id}/approve`, { approve });
    showToast(approve ? 'Vecino aprobado ✓' : 'Registro rechazado', approve ? 'success' : '');
    goTo('admin');
  } catch (err) { showToast(err.message, 'error'); }
}

async function approveClaim(id, approve) {
  try {
    await api('POST', `/admin/claims/${id}/approve`, { approve });
    showToast(approve ? 'Reclamo aprobado ✓' : 'Reclamo rechazado', approve ? 'success' : '');
    goTo('admin');
  } catch (err) { showToast(err.message, 'error'); }
}

// ── SECURITY VIEW ──
async function renderSecurity(container) {
  try {
    const spots = await api('GET', '/admin/spots/undelivered');
    let html = `<div class="section-title">Cajones no entregados (${spots.length})</div>`;

    if (!spots.length) {
      html += '<div class="empty"><div class="empty-icon">✅</div><p>Todos los cajones han sido entregados.</p></div>';
    } else {
      ['N', 'S'].forEach(tower => {
        const ts = spots.filter(s => s.tower === tower);
        if (!ts.length) return;
        html += `<div class="tower-label">Torre ${tower === 'N' ? 'Norte' : 'Sur'}</div>`;
        ts.forEach(s => {
          html += `<div class="pending-item">
            <h4>Cajón ${s.id}</h4>
            <p>Torre ${s.tower === 'N' ? 'Norte' : 'Sur'} · Piso ${s.floor}</p>
            <div class="pending-actions">
              <button class="btn-approve" onclick="assignSpot('${s.id}')">Marcar como entregado</button>
            </div>
          </div>`;
        });
      });
    }
    container.innerHTML = html;
  } catch (err) {
    container.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><p>${err.message}</p></div>`;
  }
}

async function assignSpot(spotId) {
  try {
    await api('POST', `/admin/spots/${spotId}/assign`);
    showToast(`Cajón ${spotId} marcado como entregado ✓`, 'success');
    goTo('security');
  } catch (err) { showToast(err.message, 'error'); }
}

// ── MODAL ──
function openModal(html) {
  document.getElementById('modal-box').innerHTML = html;
  document.getElementById('modal-overlay').classList.add('open');
}
function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
}

// ── TOAST ──
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + type;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

// ── SERVICE WORKER & PUSH ──
let swReg = null;

function urlBase64ToUint8Array(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

async function initPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  swReg = await navigator.serviceWorker.register('/sw.js');
  const existing = await swReg.pushManager.getSubscription();
  if (existing) return; // ya suscrito
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return;
  const { key } = await api('GET', '/vapid-key');
  if (!key) return;
  const sub = await swReg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(key)
  });
  await api('POST', '/subscribe', {
    endpoint: sub.endpoint,
    keys: { auth: btoa(String.fromCharCode(...new Uint8Array(sub.getKey('auth')))),
            p256dh: btoa(String.fromCharCode(...new Uint8Array(sub.getKey('p256dh')))) }
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}

// ── BOOT ──
if (token && user) initApp();
