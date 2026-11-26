# Razorpay Payment Gateway Integration Using Node.js and Express

A minimal Razorpay Standard Checkout demo for ASD Workshop 2. The browser requests an order from the Express server, opens Razorpay Checkout with that server-created order, then sends the Checkout response to the server for HMAC signature verification. The project also exposes a separate webhook endpoint that validates Razorpay's signature against the exact raw request body.

## Features

- Razorpay official Node.js SDK and server-side INR order creation (rupees converted to paise).
- Minimal responsive checkout page with success, failure and retry feedback.
- Checkout payment signature verification using HMAC SHA256 and constant-time comparison.
- Webhook signature verification using the raw request bytes and a distinct webhook secret.
- Server-side in-memory tracking of orders created by this server, without a database.
- Automated tests for payment and webhook signature generation and safe comparison.

## Technologies

Node.js, Express, Razorpay Node.js SDK, dotenv, Node.js `crypto`, HTML, CSS and vanilla JavaScript.

## Install and configure

Use Node.js 18 or newer. From the project directory:

```sh
npm install
cp .env.example .env
```

Open `.env` and enter your Razorpay **Test Mode** API key ID and key secret from the Razorpay Dashboard. Set `RAZORPAY_WEBHOOK_SECRET` to the webhook secret configured for your webhook in the Dashboard; it is independent of the API key secret. Keep `.env` private; it is ignored by Git.

```dotenv
PORT=5000
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_test_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

Never put the key secret or webhook secret in browser code. Only the public Test Mode key ID is returned for Checkout.

## Run

```sh
npm start
```

Open [http://localhost:5000](http://localhost:5000). For automatic restarts while developing, use `npm run dev`. The server can start without credentials, but order creation and verification need credentials. Check `http://localhost:5000/health` for a basic server status.

Run the local signature tests with `npm test`. These exercise HMAC generation, server-side order tracking, acceptance and rejection in the payment verification controller, and raw-body webhook signature acceptance/rejection. They do not make a real Razorpay transaction.

## API endpoints

### `POST /api/payment/create-order`

Creates a Razorpay order with INR amount converted from rupees to paise. The amount must be positive and have at most two decimal places.

Request:

```json
{ "amount": 499.5 }
```

Successful response (`201`; order ID shown as an example):

```json
{ "orderId": "order_example", "amount": 49950, "currency": "INR", "keyId": "rzp_test_example" }
```

Returns `400` for invalid amounts, or `502` if the Razorpay order could not be created.

### `POST /api/payment/verify`

Called by the Checkout success handler with the fields returned by Razorpay:

```json
{
  "razorpay_payment_id": "pay_example",
  "razorpay_order_id": "order_example",
  "razorpay_signature": "<signature from Checkout>"
}
```

Successful response (`200`):

```json
{ "verified": true, "message": "Payment signature verified successfully.", "orderId": "order_example", "paymentId": "pay_example" }
```

Returns `400` if fields are missing, the server has not created the supplied order in this process, or the signature is invalid. A server restart clears the in-memory order list. For a production system, persist orders and payment state in a database.

### `POST /api/payment/webhook`

Configure this URL in Razorpay Dashboard webhooks and subscribe to the desired events. Send `X-Razorpay-Signature` as Razorpay does. The server calculates HMAC SHA256 over the exact raw body bytes with `RAZORPAY_WEBHOOK_SECRET`; it does not parse/re-serialize JSON before checking the signature. Valid requests receive `200 { "received": true }`; invalid signatures receive HTTP `400`. Add application-specific event processing after verification before relying on webhook notifications for fulfillment.

### `GET /health`

Returns `{ "status": "ok" }` when the app is running.

## Test a payment in Razorpay Test Mode

1. Add Test Mode API credentials to `.env`, then restart the server.
2. Open the local checkout page, enter an amount and choose **Pay now**.
3. Complete the Checkout modal with a Razorpay test payment method shown in the Dashboard's test instructions. Test payments do not transfer real money.
4. The Checkout handler submits the payment ID, server-created order ID and Checkout signature to `/api/payment/verify`. The page reports success only after the server accepts the signature. Use an unsuccessful test method or close the modal to demonstrate failure/retry UI.
5. To test webhooks, expose the local server through a development tunnel, configure that URL in the Razorpay Dashboard, set the configured webhook secret in `.env`, and trigger a test event. Do not treat a manually fabricated signature as a Razorpay delivery test.

This workspace has not been tested against live or Test Mode Razorpay credentials. Local automated tests cover deterministic signature generation/comparison only.

## How signature verification works

For Checkout, the expected signature is HMAC SHA256 of `order_id|payment_id` with `RAZORPAY_KEY_SECRET`. The server first checks that the order ID exists in its in-memory set of orders it created; it then compares decoded signature bytes with `crypto.timingSafeEqual` after confirming equal lengths. This binds the submitted payment to a server-created order. The Checkout signature demonstrates response authenticity; for fulfillment-sensitive production use, also verify payment status/capture with Razorpay and persist idempotent state.

When verification succeeds, the server logs `Payment signature verified` with the order ID and payment ID. Rejections log the reason and those IDs; signatures and secrets are never logged. The successful browser message is shown only after the verification endpoint returns HTTP success and `{ "verified": true }`.

Webhook signatures are separate: HMAC SHA256 of the unmodified raw webhook request body with `RAZORPAY_WEBHOOK_SECRET`, provided in `X-Razorpay-Signature`. A valid webhook signature authenticates the payload; event handling should be idempotent.

## Screenshots

Add screenshots of the checkout page, successful Test Mode checkout, and webhook configuration/delivery here.

## Reference

[Official Razorpay Node.js integration steps](https://razorpay.com/docs/payments/server-integration/nodejs/integration-steps#integrate-with-razorpay-payment-gateway)
