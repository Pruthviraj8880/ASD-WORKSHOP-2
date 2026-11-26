require('dotenv').config();
const express = require('express');
const path = require('node:path');
const paymentRoutes = require('./routes/paymentRoutes');

const app = express();
// Capture webhook bytes before JSON parsing; checkout endpoints need parsed JSON.
app.use('/api/payment/webhook', express.raw({ type: 'application/json', limit: '1mb' }));
app.use(express.json({ limit: '10kb' }));
app.use('/api/payment', paymentRoutes);
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use((err, _req, res, _next) => {
  console.error('Request error:', err.message);
  res.status(err.status || 400).json({ error: 'Invalid request.' });
});

const port = Number(process.env.PORT) || 5000;
if (require.main === module) app.listen(port, '127.0.0.1', () => console.log(`Razorpay demo running at http://localhost:${port}`));
module.exports = app;
