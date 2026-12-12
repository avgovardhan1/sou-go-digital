
const API = 'https://sougo-payment-system.avgovardhanreddy2002.workers.dev';

const $ = s => document.querySelector(s);

let currentPayment = null;
let countdownTimer = null;
let statusTimer = null;
let checkingStatus = false;

$('#year').textContent = new Date().getFullYear();

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  let data = {};
  try {
    data = await response.json();
  } catch {}

  if (!response.ok || data.ok === false) {
    throw new Error(data.error || 'Request failed. Please try again.');
  }

  return data;
}

function stopTimers() {
  if (countdownTimer) clearInterval(countdownTimer);
  if (statusTimer) clearInterval(statusTimer);
  countdownTimer = null;
  statusTimer = null;
}

function hideQr() {
  $('#qrcode').innerHTML = '';
  $('#paymentCountdown').hidden = true;
  $('#qr-stage')?.setAttribute('hidden', '');
  $('#upiPay').removeAttribute('href');
  $('#upiPay').classList.add('disabled');
  $('#downloadQr').disabled = true;
}

function showFinalState(type, receipt = '') {
  stopTimers();
  hideQr();

  $('#utrForm').hidden = true;
  $('#submittedState').hidden = true;
  $('#expiredState').hidden = true;

  const success = type === 'approved';

  $('#finalPaymentState').hidden = false;
  $('#finalPaymentState').className =
    success ? 'notice payment-success' : 'notice expired-notice payment-failed';

  $('#finalPaymentState').innerHTML = success
    ? `<div style="font-size:34px;margin-bottom:10px">✓</div>
       <h3>Payment Successful</h3>
       <p>Your payment has been verified and approved successfully.</p>
       ${receipt ? `<p><b>Receipt number:</b> ${escapeHtml(receipt)}</p>` : ''}
       <p>Thank you for choosing SouGo Digital.</p>`
    : `<div style="font-size:34px;margin-bottom:10px">✕</div>
       <h3>Payment Failed</h3>
       <p>Your payment was not approved by SouGo Digital.</p>
       <p>Please contact us if you believe this is incorrect.</p>`;

  $('#liveStatus').textContent = success
    ? 'Payment successful'
    : 'Payment failed';

  toast(success ? 'Payment successful!' : 'Payment failed');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

$('#paymentForm').addEventListener('submit', async event => {
  event.preventDefault();

  const form = new FormData(event.currentTarget);
  const button = $('#createBtn');

  button.disabled = true;
  button.textContent = 'Creating payment…';
  $('#formMessage').textContent = '';

  try {
    const amount = Number(form.get('amount'));

    if (
      !Number.isFinite(amount) ||
      amount < 1 ||
      amount > 500000 ||
      Math.round(amount * 100) !== amount * 100
    ) {
      throw new Error('Enter a valid amount (₹1 to ₹5,00,000, up to 2 decimals).');
    }

    stopTimers();
    currentPayment = null;

    const data = await api('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        customerName: form.get('customerName'),
        phone: form.get('phone'),
        email: form.get('email'),
        description: form.get('description') || 'Payment',
        amountPaise: Math.round(amount * 100)
      })
    });

    currentPayment = data;
    showPayment(data);

  } catch (error) {
    $('#formMessage').textContent = error.message;
  } finally {
    button.disabled = false;
    button.innerHTML = 'Continue to payment <span>→</span>';
  }
});

function showPayment(data) {
  stopTimers();

  $('#expiredState').hidden = true;
  $('#submittedState').hidden = true;
  $('#finalPaymentState').hidden = true;
  $('#utrForm').hidden = false;
  $('#paymentCountdown').hidden = false;
  $('#emptyState').hidden = true;
  $('#paymentState').hidden = false;

  $('#liveStatus').textContent = 'Payment request active';

  $('#displayAmount').textContent =
    '₹' + Number(data.amount).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  $('#upiText').textContent = data.upiId;
  $('#paymentId').textContent = data.paymentId;
  $('#upiPay').href = data.upiLink;
  $('#upiPay').classList.remove('disabled');
  $('#downloadQr').disabled = false;

  $('#qrcode').innerHTML = '';

  if (window.QRCode) {
    new QRCode($('#qrcode'), {
      text: data.upiLink,
      width: 166,
      height: 166,
      colorDark: '#101a2c',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M
    });
  } else {
    $('#qrcode').textContent = 'QR library could not load. Use Open UPI app.';
  }

  startCountdown(Number(data.expiresAt));
  startStatusPolling();

  $('#payPanel').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

function startCountdown(expiresAt) {
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    $('#paymentCountdown').hidden = true;
    return;
  }

  const tick = () => {
    const left = Math.max(
      0,
      expiresAt - Math.floor(Date.now() / 1000)
    );

    const minutes = String(Math.floor(left / 60)).padStart(2, '0');
    const seconds = String(left % 60).padStart(2, '0');

    $('#countdownValue').textContent = `${minutes}:${seconds}`;

    if (left <= 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      expirePayment();
    }
  };

  tick();
  countdownTimer = setInterval(tick, 1000);
}

function expirePayment() {
  if (!currentPayment) return;

  stopTimers();
  hideQr();

  $('#utrForm').hidden = true;
  $('#submittedState').hidden = true;
  $('#finalPaymentState').hidden = true;
  $('#expiredState').hidden = false;
  $('#liveStatus').textContent = 'Payment request expired';

  toast('Payment request expired');
}

async function checkPaymentStatus() {
  if (!currentPayment || checkingStatus) return;

  checkingStatus = true;

  try {
    const data = await api(
      `/api/payments/${encodeURIComponent(currentPayment.paymentId)}`
    );

    const payment = data.payment;

    if (payment.status === 'approved') {
      showFinalState('approved', payment.receipt_number || '');
      return;
    }

    if (payment.status === 'rejected') {
      showFinalState('rejected');
      return;
    }

    if (
      payment.status === 'created' &&
      payment.expires_at &&
      Number(payment.expires_at) <= Math.floor(Date.now() / 1000)
    ) {
      expirePayment();
      return;
    }

    if (payment.status === 'pending_verification') {
      stopCountdownOnly();

      $('#liveStatus').textContent = 'Payment under verification';
      $('#paymentCountdown').hidden = true;
      $('#utrForm').hidden = true;
      $('#submittedState').hidden = false;

      hideQr();
    }

  } catch (error) {
    console.error('Payment status check failed:', error);
  } finally {
    checkingStatus = false;
  }
}

function stopCountdownOnly() {
  if (countdownTimer) clearInterval(countdownTimer);
  countdownTimer = null;
}

function startStatusPolling() {
  if (statusTimer) clearInterval(statusTimer);

  checkPaymentStatus();
  statusTimer = setInterval(checkPaymentStatus, 5000);
}

$('#utrForm').addEventListener('submit', async event => {
  event.preventDefault();

  if (!currentPayment) return;

  const button = $('#utrBtn');
  const utr = new FormData(event.currentTarget).get('utr').trim();

  if (!utr) {
    toast('Please enter your UTR number');
    return;
  }

  button.disabled = true;
  button.textContent = 'Submitting…';

  try {
    await api(
      `/api/payments/${encodeURIComponent(currentPayment.paymentId)}/utr`,
      {
        method: 'POST',
        body: JSON.stringify({ utr })
      }
    );

    stopCountdownOnly();
    hideQr();

    $('#utrForm').hidden = true;
    $('#submittedState').hidden = false;
    $('#liveStatus').textContent = 'Payment under verification';

    $('#submittedState').innerHTML =
      '<b>Payment under verification</b>' +
      '<span>Your payment reference has been received. We will update the status after verification.</span>';

    toast('Reference submitted successfully');

    startStatusPolling();

  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = 'Submit payment reference <span>→</span>';
  }
});

$('#checkStatus').addEventListener('click', async () => {
  await checkPaymentStatus();
});

$('#newPayment').addEventListener('click', () => {
  stopTimers();

  currentPayment = null;

  $('#paymentForm').reset();
  $('#paymentState').hidden = true;
  $('#emptyState').hidden = false;
  $('#expiredState').hidden = true;
  $('#submittedState').hidden = true;
  $('#finalPaymentState').hidden = true;
  $('#formMessage').textContent = '';

  $('#upiPay').classList.remove('disabled');
  $('#downloadQr').disabled = false;

  $('#paymentForm').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
});

$('#copyUpi').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#upiText').textContent);
    toast('UPI ID copied');
  } catch {
    toast('Please copy the UPI ID manually');
  }
});

document.querySelectorAll('[data-amount]').forEach(button => {
  button.addEventListener('click', () => {
    $('#amountInput').value = button.dataset.amount;

    document.querySelectorAll('[data-amount]').forEach(item => {
      item.classList.toggle('active', item === button);
    });

    $('#amountInput').focus();
  });
});

$('#amountInput').addEventListener('input', () => {
  document.querySelectorAll('[data-amount]').forEach(item => {
    item.classList.toggle(
      'active',
      Number(item.dataset.amount) === Number($('#amountInput').value)
    );
  });
});

$('#downloadQr').addEventListener('click', () => {
  const canvas = $('#qrcode canvas');
  const image = $('#qrcode img');

  const data = canvas
    ? canvas.toDataURL('image/png')
    : image?.src;

  if (!data) {
    toast('QR code is not ready yet');
    return;
  }

  const link = document.createElement('a');
  link.href = data;
  link.download = `SouGo-payment-${currentPayment?.paymentId || 'QR'}.png`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  toast('QR code downloaded');
});

$('#copyPaymentId').addEventListener('click', async () => {
  const value = $('#paymentId').textContent;

  try {
    await navigator.clipboard.writeText(value);
    toast('Payment reference copied');
  } catch {
    toast('Please copy the reference manually');
  }
});
