const express = require('express');
const { createOrder, verifyPayment, verifyWebhook } = require('../controllers/paymentController');

const router = express.Router();
router.post('/create-order', createOrder);
router.post('/verify', verifyPayment);
// The app mounts express.raw for this path before its JSON parser.
router.post('/webhook', verifyWebhook);

module.exports = router;
