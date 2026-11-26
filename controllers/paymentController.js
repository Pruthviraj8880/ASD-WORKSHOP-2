const crypto = require('node:crypto');
const { getRazorpayClient } = require('../config/razorpay');

// Deliberately in-memory for this assignment: restart clears pending orders.
const orders = new Map();

function safeEqualHex(expectedHex, suppliedHex) {
  if (typeof expectedHex !== 'string' || typeof suppliedHex !== 'string' || !/^[a-f\d]+$/i.test(suppliedHex)) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const supplied = Buffer.from(suppliedHex, 'hex');
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function paymentSignature(orderId, paymentId, secret = process.env.RAZORPAY_KEY_SECRET) {
  if (!secret) throw new Error('Razorpay API secret is not configured.');
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function webhookSignature(rawBody, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  if (!secret) throw new Error('Razorpay webhook secret is not configured.');
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

async function createOrder(req, res) {
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) < 1 || Math.round(amount * 100) > 100000000) {
    return res.status(400).json({ error: 'Amount must be a positive rupee amount with at most two decimal places (maximum ₹1,000,000).' });
  }
  if (Math.round(amount * 100) !== amount * 100) return res.status(400).json({ error: 'Amount can have at most two decimal places.' });

  try {
    const order = await getRazorpayClient().orders.create({ amount: Math.round(amount * 100), currency: 'INR', receipt: `receipt_${Date.now()}` });
    orders.set(order.id, { amount: order.amount, currency: order.currency, status: 'created' });
    return res.status(201).json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.RAZORPAY_KEY_ID });
  } catch (error) {
    console.error('Razorpay order creation failed:', error.message);
    return res.status(502).json({ error: 'Could not create a Razorpay order. Check server credentials and try again.' });
  }
}

function verifyPayment(req, res) {
  const { razorpay_payment_id: paymentId, razorpay_order_id: orderId, razorpay_signature: signature } = req.body || {};
  if (![paymentId, orderId, signature].every((value) => typeof value === 'string' && value.length > 0)) {
    return res.status(400).json({ verified: false, error: 'razorpay_payment_id, razorpay_order_id and razorpay_signature are required.' });
  }
  if (!orders.has(orderId)) {
    console.warn('Payment verification rejected: order not tracked by this server', { orderId, paymentId });
    return res.status(400).json({ verified: false, error: 'Order was not created by this server or is no longer available.' });
  }
  try {
    if (!safeEqualHex(paymentSignature(orderId, paymentId), signature)) {
      console.warn('Payment verification rejected: invalid signature', { orderId, paymentId });
      return res.status(400).json({ verified: false, error: 'Payment signature is invalid.' });
    }
    orders.get(orderId).status = 'verified';
    // Avoid logging the signature or secret; IDs are enough to correlate server events.
    console.info('Payment signature verified', { orderId, paymentId });
    return res.json({ verified: true, message: 'Payment signature verified successfully.', orderId, paymentId });
  } catch (error) {
    console.error('Payment verification failed:', error.message);
    return res.status(500).json({ verified: false, error: 'Payment verification is unavailable.' });
  }
}

function verifyWebhook(req, res) {
  const signature = req.get('X-Razorpay-Signature');
  if (!signature || !Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Webhook signature or raw request body is missing.' });
  try {
    if (!safeEqualHex(webhookSignature(req.body), signature)) return res.status(400).json({ error: 'Invalid webhook signature.' });
    // Acknowledge the authenticated event. Business event handling can be added here.
    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('Webhook verification failed:', error.message);
    return res.status(500).json({ error: 'Webhook verification is unavailable.' });
  }
}

module.exports = { createOrder, verifyPayment, verifyWebhook, paymentSignature, webhookSignature, safeEqualHex, orders };
