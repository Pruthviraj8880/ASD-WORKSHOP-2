const form = document.querySelector('#payment-form');
const amountInput = document.querySelector('#amount');
const button = document.querySelector('#pay-button');
const status = document.querySelector('#status');

function showStatus(message, kind = 'pending') {
  status.textContent = message;
  status.className = `status ${kind}`;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const amount = Number(amountInput.value);
  if (!Number.isFinite(amount) || amount <= 0) return showStatus('Enter a valid amount greater than zero.', 'error');
  if (!window.Razorpay) return showStatus('Razorpay Checkout could not load. Check your internet connection.', 'error');

  button.disabled = true;
  showStatus('Creating your secure order…');
  try {
    const response = await fetch('/api/payment/create-order', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount })
    });
    const order = await response.json();
    if (!response.ok) throw new Error(order.error || 'Could not create payment order.');

    const checkout = new window.Razorpay({
      key: order.keyId, amount: order.amount, currency: order.currency,
      name: 'ASD Workshop 2', description: 'Test mode payment', order_id: order.orderId,
      handler: async (result) => {
        try {
          const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = result || {};
          if (![razorpay_payment_id, razorpay_order_id, razorpay_signature].every((value) => typeof value === 'string' && value.length > 0)) {
            throw new Error('Checkout did not return all required payment verification fields.');
          }
          showStatus('Verifying payment signature…');
          const verification = await fetch('/api/payment/verify', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ razorpay_payment_id, razorpay_order_id, razorpay_signature })
          });
          const outcome = await verification.json();
          if (!verification.ok || !outcome.verified) throw new Error(outcome.error || 'Payment verification failed.');
          showStatus('Payment verified successfully. Payment ID: ' + outcome.paymentId, 'success');
        } catch (error) { showStatus(error.message, 'error'); }
        finally { button.disabled = false; }
      },
      modal: { ondismiss: () => { showStatus('Checkout closed. You can try again.', 'pending'); button.disabled = false; } },
      theme: { color: '#16764e' }
    });
    checkout.on('payment.failed', (failure) => {
      showStatus(`Payment failed: ${failure.error?.description || 'Please retry.'}`, 'error');
      button.disabled = false;
    });
    checkout.open();
  } catch (error) {
    showStatus(error.message, 'error');
    button.disabled = false;
  }
});
