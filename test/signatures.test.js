const test = require('node:test');
const assert = require('node:assert/strict');
const { paymentSignature, webhookSignature, safeEqualHex, verifyPayment, verifyWebhook, orders } = require('../controllers/paymentController');

function mockResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

test('payment signature uses order_id|payment_id HMAC SHA256', () => {
  const signature = paymentSignature('order_123', 'pay_456', 'test_secret');
  assert.equal(signature, '6c343620f1910da483982cf25b9dc33d709afdd25930f08964ef60b65aefa831');
});

test('signature comparison rejects unequal lengths and malformed values', () => {
  assert.equal(safeEqualHex('aabb', 'aabb'), true);
  assert.equal(safeEqualHex('aabb', 'aa'), false);
  assert.equal(safeEqualHex('aabb', 'zzzz'), false);
});

test('payment verification accepts only a valid HMAC for an order tracked by this server', (t) => {
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_SECRET = 'test_secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
    orders.delete('order_test');
  });

  orders.set('order_test', { amount: 100, currency: 'INR', status: 'created' });
  const signature = paymentSignature('order_test', 'pay_test', 'test_secret');
  const validResponse = mockResponse();
  verifyPayment({ body: {
    razorpay_order_id: 'order_test', razorpay_payment_id: 'pay_test', razorpay_signature: signature
  } }, validResponse);
  assert.equal(validResponse.statusCode, 200);
  assert.equal(validResponse.body.verified, true);
  assert.equal(orders.get('order_test').status, 'verified');

  const invalidResponse = mockResponse();
  verifyPayment({ body: {
    razorpay_order_id: 'order_test', razorpay_payment_id: 'pay_test', razorpay_signature: '00'.repeat(32)
  } }, invalidResponse);
  assert.equal(invalidResponse.statusCode, 400);
  assert.equal(invalidResponse.body.verified, false);

  const unknownOrderResponse = mockResponse();
  verifyPayment({ body: {
    razorpay_order_id: 'order_not_tracked', razorpay_payment_id: 'pay_test', razorpay_signature: signature
  } }, unknownOrderResponse);
  assert.equal(unknownOrderResponse.statusCode, 400);
});

test('webhook signature uses the exact raw body', () => {
  const signature = webhookSignature(Buffer.from('{ "ok": true }'), 'webhook_secret');
  assert.equal(signature, 'de9d6f64a7d3046552ff8035c66590c4e22826b5b12672424c401f996b739e71');
});

test('webhook handler validates the supplied signature against raw bytes', (t) => {
  const previousSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_secret';
  t.after(() => {
    if (previousSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previousSecret;
  });

  const rawBody = Buffer.from('{ "event": "payment.captured" }');
  const makeRequest = (signature) => ({ body: rawBody, get: () => signature });
  const validResponse = mockResponse();
  verifyWebhook(makeRequest(webhookSignature(rawBody, 'webhook_secret')), validResponse);
  assert.equal(validResponse.statusCode, 200);
  assert.equal(validResponse.body.received, true);

  const invalidResponse = mockResponse();
  verifyWebhook(makeRequest('00'.repeat(32)), invalidResponse);
  assert.equal(invalidResponse.statusCode, 400);
});
