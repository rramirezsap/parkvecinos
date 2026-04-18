require('dotenv').config();
const express = require('express');
const path = require('path');
const { init } = require('./db');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth',  require('./routes/auth'));
app.use('/api/spots', require('./routes/spots'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api',       require('./routes/reservations').router);

app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;

init().then(() => {
  app.listen(PORT, () => console.log(`ParkVecinos en http://localhost:${PORT}`));
}).catch(err => { console.error('DB init failed:', err); process.exit(1); });
