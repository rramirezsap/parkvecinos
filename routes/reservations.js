const router = require('express').Router();
const webpush = require('web-push');
const { all, get, run } = require('../db');
const { requireAuth } = require('../auth');

function initVapid() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(
    'mailto:' + (process.env.VAPID_EMAIL || 'admin@parkvecinos.com'),
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  return true;
}

async function pushToUser(userId, title, body) {
  if (!initVapid()) return;
  const subs = await all('SELECT * FROM push_subscriptions WHERE user_id = ?', [userId]);
  const payload = JSON.stringify({ title, body });
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { auth: s.auth, p256dh: s.p256dh } },
        payload
      );
    } catch {
      await run('DELETE FROM push_subscriptions WHERE id = ?', [s.id]);
    }
  }
}

// VAPID public key
router.get('/vapid-key', (req, res) => {
  const key = process.env.VAPID_PUBLIC_KEY;
  if (!key) return res.json({ key: null });
  res.json({ key });
});

// Guardar suscripción push
router.post('/subscribe', requireAuth, async (req, res) => {
  const { endpoint, keys } = req.body;
  if (!endpoint || !keys) return res.status(400).json({ error: 'Datos inválidos' });
  await run(`INSERT OR REPLACE INTO push_subscriptions (user_id, endpoint, auth, p256dh)
    VALUES (?, ?, ?, ?)`, [req.user.id, endpoint, keys.auth, keys.p256dh]);
  res.json({ ok: true });
});

// Solicitar un cajón
router.post('/spots/:id/request', requireAuth, async (req, res) => {
  try {
    const spotId = req.params.id.toUpperCase();
    const { date, start_time, end_time, message } = req.body;
    if (!date || !start_time || !end_time)
      return res.status(400).json({ error: 'Fecha y horario requeridos' });

    const spot = await get(`SELECT * FROM spots WHERE id = ? AND status = 'reclamado' AND available = 1`, [spotId]);
    if (!spot) return res.status(400).json({ error: 'Cajón no disponible' });
    if (spot.owner_id === req.user.id)
      return res.status(400).json({ error: 'No puedes solicitar tu propio cajón' });

    const existing = await get(`SELECT id FROM reservations WHERE spot_id = ? AND requester_id = ? AND status = 'pending'`,
      [spotId, req.user.id]);
    if (existing) return res.status(400).json({ error: 'Ya tienes una solicitud pendiente para este cajón' });

    await run(`INSERT INTO reservations (spot_id, requester_id, owner_id, date, start_time, end_time, message)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [spotId, req.user.id, spot.owner_id, date, start_time, end_time, message || null]);

    const requester = await get('SELECT name, dept FROM users WHERE id = ?', [req.user.id]);
    await pushToUser(spot.owner_id, '🅿️ Nueva solicitud de cajón',
      `${requester.name} (${requester.dept}) quiere tu cajón ${spotId} el ${date} de ${start_time} a ${end_time}`);

    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Solicitudes pendientes para el dueño del cajón
router.get('/my-requests', requireAuth, async (req, res) => {
  try {
    const spot = await get('SELECT id FROM spots WHERE owner_id = ?', [req.user.id]);
    if (!spot) return res.json([]);
    const requests = await all(`
      SELECT r.*, u.name as requester_name, u.dept as requester_dept, u.phone as requester_phone
      FROM reservations r JOIN users u ON r.requester_id = u.id
      WHERE r.spot_id = ? AND r.status = 'pending' ORDER BY r.created_at DESC`, [spot.id]);
    res.json(requests);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Contar solicitudes pendientes (para badge)
router.get('/my-requests/count', requireAuth, async (req, res) => {
  try {
    const spot = await get('SELECT id FROM spots WHERE owner_id = ?', [req.user.id]);
    if (!spot) return res.json({ count: 0 });
    const { n } = await get(`SELECT COUNT(*) as n FROM reservations WHERE spot_id = ? AND status = 'pending'`, [spot.id]);
    res.json({ count: n });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Responder solicitud (dueño aprueba o rechaza)
router.post('/reservations/:id/respond', requireAuth, async (req, res) => {
  try {
    const { approve } = req.body;
    const reservation = await get(`SELECT r.*, s.id as spot_id FROM reservations r
      JOIN spots s ON r.spot_id = s.id WHERE r.id = ? AND r.owner_id = ?`,
      [req.params.id, req.user.id]);
    if (!reservation) return res.status(404).json({ error: 'Solicitud no encontrada' });

    const status = approve ? 'approved' : 'rejected';
    await run('UPDATE reservations SET status = ? WHERE id = ?', [status, req.params.id]);

    if (approve) {
      // Marcar cajón como no disponible
      await run('UPDATE spots SET available = 0 WHERE id = ?', [reservation.spot_id]);
      // Cancelar otras solicitudes pendientes del mismo cajón
      await run(`UPDATE reservations SET status = 'rejected' WHERE spot_id = ? AND id != ? AND status = 'pending'`,
        [reservation.spot_id, req.params.id]);
    }

    const owner = await get('SELECT name FROM users WHERE id = ?', [req.user.id]);
    const msg = approve
      ? `${owner.name} aprobó tu solicitud para el cajón ${reservation.spot_id} el ${reservation.date} de ${reservation.start_time} a ${reservation.end_time} ✅`
      : `${owner.name} rechazó tu solicitud para el cajón ${reservation.spot_id} ❌`;
    await pushToUser(reservation.requester_id, approve ? '✅ Cajón confirmado' : '❌ Solicitud rechazada', msg);

    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = { router, pushToUser };
