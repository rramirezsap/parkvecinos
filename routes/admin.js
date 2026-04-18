const router = require('express').Router();
const { all, get, run } = require('../db');
const { requireAuth, requireRole } = require('../auth');

router.get('/users/pending', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const users = await all(`SELECT id, name, email, dept, created_at FROM users WHERE approved = 0 AND role = 'vecino'`);
    res.json(users);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/users/:id/approve', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const { approve } = req.body;
    if (approve) await run('UPDATE users SET approved = 1 WHERE id = ?', [req.params.id]);
    else await run(`DELETE FROM users WHERE id = ? AND role = 'vecino'`, [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/claims/pending', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const claims = await all(`
      SELECT cr.id, cr.created_at, cr.spot_id,
             u.id as user_id, u.name, u.email, u.dept
      FROM claim_requests cr
      JOIN users u ON cr.user_id = u.id
      JOIN spots s ON cr.spot_id = s.id
      WHERE s.status = 'pendiente'`);
    res.json(claims);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/claims/:id/approve', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const { approve } = req.body;
    const claim = await get('SELECT * FROM claim_requests WHERE id = ?', [req.params.id]);
    if (!claim) return res.status(404).json({ error: 'Solicitud no encontrada' });
    if (approve) {
      await run('UPDATE spots SET status = ?, owner_id = ? WHERE id = ?', ['reclamado', claim.user_id, claim.spot_id]);
    } else {
      await run('UPDATE spots SET status = ? WHERE id = ?', ['no_entregado', claim.spot_id]);
    }
    await run('DELETE FROM claim_requests WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/users/:id', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const u = await get(`SELECT * FROM users WHERE id = ? AND role = 'vecino'`, [req.params.id]);
    if (!u) return res.status(404).json({ error: 'Vecino no encontrado' });
    await run('DELETE FROM claim_requests WHERE user_id = ?', [req.params.id]);
    await run(`UPDATE spots SET status='no_entregado', owner_id=NULL, available=0, price_per_hr=NULL, notes=NULL WHERE owner_id=?`, [req.params.id]);
    await run('DELETE FROM users WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/users/active', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const users = await all(`SELECT id, name, email, dept, created_at FROM users WHERE approved = 1 AND role = 'vecino' ORDER BY dept`);
    res.json(users);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/users/:id/act-as', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const u = await get('SELECT * FROM users WHERE id = ?', [req.params.id]);
    if (!u) return res.status(404).json({ error: 'Usuario no encontrado' });
    const jwt = require('jsonwebtoken');
    const { JWT_SECRET } = require('../auth');
    const token = jwt.sign(
      { id: u.id, name: u.name, email: u.email, role: u.role, dept: u.dept },
      JWT_SECRET,
      { expiresIn: '2h' }
    );
    res.json({ token, role: u.role, name: u.name, dept: u.dept });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/spots/undelivered', requireAuth, requireRole('superadmin', 'security'), async (req, res) => {
  try {
    const spots = await all(`SELECT * FROM spots WHERE status = 'no_entregado' ORDER BY tower, floor, id`);
    res.json(spots);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/spots/:id/assign', requireAuth, requireRole('superadmin', 'security'), async (req, res) => {
  try {
    const spotId = req.params.id.toUpperCase();
    const spot = await get(`SELECT * FROM spots WHERE id = ? AND status = 'no_entregado'`, [spotId]);
    if (!spot) return res.status(400).json({ error: 'Cajón no disponible para asignar' });
    await run(`UPDATE spots SET status = 'entregado' WHERE id = ?`, [spotId]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/users/security', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const bcrypt = require('bcrypt');
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Datos incompletos' });
    const hash = await bcrypt.hash(password, 10);
    await run(`INSERT INTO users (name, email, password_hash, dept, role, approved) VALUES (?, ?, ?, 'SEGURIDAD', 'security', 1)`,
      [name, email.toLowerCase(), hash]);
    res.status(201).json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/stats', requireAuth, requireRole('superadmin'), async (req, res) => {
  try {
    const [t, rc, pe, ne, di, ve, pa] = await Promise.all([
      get('SELECT COUNT(*) as n FROM spots'),
      get(`SELECT COUNT(*) as n FROM spots WHERE status = 'reclamado'`),
      get(`SELECT COUNT(*) as n FROM spots WHERE status = 'pendiente'`),
      get(`SELECT COUNT(*) as n FROM spots WHERE status = 'no_entregado'`),
      get(`SELECT COUNT(*) as n FROM spots WHERE status = 'reclamado' AND available = 1`),
      get(`SELECT COUNT(*) as n FROM users WHERE role = 'vecino' AND approved = 1`),
      get(`SELECT COUNT(*) as n FROM users WHERE approved = 0`),
    ]);
    res.json({ total: t.n, reclamados: rc.n, pendientes: pe.n, no_entregados: ne.n,
      disponibles: di.n, vecinos: ve.n, pendientes_aprobacion: pa.n });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
