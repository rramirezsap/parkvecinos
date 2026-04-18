const router = require('express').Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { get, run, all } = require('../db');
const { JWT_SECRET } = require('../auth');

// Departamentos sin vecino registrado (para el dropdown de registro)
router.get('/available-depts', async (req, res) => {
  try {
    const taken = await all(`SELECT dept FROM users WHERE role = 'vecino'`);
    const takenSet = new Set(taken.map(u => u.dept));
    const spots = await all(`SELECT id, tower, floor FROM spots ORDER BY tower, floor, id`);
    const available = spots.filter(s => !takenSet.has(s.id));
    res.json(available);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/register', async (req, res) => {
  try {
    const { name, email, phone, password, dept } = req.body;
    if (!name || !email || !password || !dept)
      return res.status(400).json({ error: 'Nombre, correo, departamento y contraseña son requeridos' });

    const deptUpper = dept.toUpperCase().trim();
    const spotExists = await get('SELECT id FROM spots WHERE id = ?', [deptUpper]);
    if (!spotExists)
      return res.status(400).json({ error: 'Número de departamento no válido' });

    const existing = await get('SELECT id FROM users WHERE dept = ? AND role = ?', [deptUpper, 'vecino']);
    if (existing)
      return res.status(400).json({ error: 'Ya existe un vecino registrado para ese departamento' });

    const emailExists = await get('SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    if (emailExists)
      return res.status(400).json({ error: 'El correo ya está registrado' });

    const hash = await bcrypt.hash(password, 10);
    await run(
      `INSERT INTO users (name, email, phone, password_hash, dept, role, approved) VALUES (?, ?, ?, ?, ?, 'vecino', 1)`,
      [name, email.toLowerCase(), phone || null, hash, deptUpper]
    );
    res.status(201).json({ ok: true, message: '¡Cuenta creada! Ya puedes ingresar.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { dept, password } = req.body;
    if (!dept || !password)
      return res.status(400).json({ error: 'Departamento y contraseña requeridos' });

    const user = await get('SELECT * FROM users WHERE dept = ?', [dept.toUpperCase().trim()]);
    if (!user) return res.status(401).json({ error: 'Departamento o contraseña incorrectos' });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Departamento o contraseña incorrectos' });

    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role, dept: user.dept },
      JWT_SECRET,
      { expiresIn: '30d' }
    );
    res.json({ token, role: user.role, name: user.name, dept: user.dept });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
