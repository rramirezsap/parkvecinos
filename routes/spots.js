const router = require('express').Router();
const { all, get, run } = require('../db');
const { requireAuth, requireRole } = require('../auth');

router.get('/', requireAuth, async (req, res) => {
  try {
    const { role } = req.user;
    let spots;
    if (role === 'superadmin') {
      spots = await all(`SELECT s.*, u.name as owner_name, u.dept as owner_dept
        FROM spots s LEFT JOIN users u ON s.owner_id = u.id`);
    } else if (role === 'security') {
      spots = await all(`SELECT * FROM spots WHERE status = 'no_entregado'`);
    } else {
      spots = await all(`SELECT * FROM spots WHERE status = 'reclamado'`);
    }
    res.json(spots);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/:id/claim', requireAuth, requireRole('vecino'), async (req, res) => {
  try {
    const spotId = req.params.id.toUpperCase();
    const { id: userId, dept } = req.user;

    if (spotId !== dept)
      return res.status(403).json({ error: 'Solo puedes reclamar el cajón de tu departamento' });

    const spot = await get('SELECT * FROM spots WHERE id = ?', [spotId]);
    if (!spot) return res.status(404).json({ error: 'Cajón no encontrado' });
    if (spot.status === 'reclamado') return res.status(400).json({ error: 'Este cajón ya fue reclamado' });
    if (spot.status === 'pendiente') return res.status(400).json({ error: 'Ya hay una solicitud pendiente' });

    const existing = await get('SELECT id FROM claim_requests WHERE user_id = ?', [userId]);
    if (existing) return res.status(400).json({ error: 'Ya tienes un reclamo pendiente' });

    await run('UPDATE spots SET status = ? WHERE id = ?', ['pendiente', spotId]);
    await run('INSERT INTO claim_requests (user_id, spot_id) VALUES (?, ?)', [userId, spotId]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/:id/availability', requireAuth, requireRole('vecino'), async (req, res) => {
  try {
    const spotId = req.params.id.toUpperCase();
    const { available, price_per_hr, notes } = req.body;
    const spot = await get('SELECT * FROM spots WHERE id = ? AND owner_id = ?', [spotId, req.user.id]);
    if (!spot) return res.status(403).json({ error: 'No eres dueño de este cajón' });
    if (spot.status !== 'reclamado') return res.status(400).json({ error: 'Cajón no activo' });
    await run(`UPDATE spots SET available = ?, price_per_hr = ?, notes = ? WHERE id = ?`,
      [available ? 1 : 0, price_per_hr ?? null, notes ?? null, spotId]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
