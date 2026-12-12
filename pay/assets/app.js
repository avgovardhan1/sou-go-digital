
const API = 'https://sougo-payment-system.avgovardhanreddy2002.workers.dev';

const $ = selector => document.querySelector(selector);

let currentPayment = null;
let countdownTimer = null;
let statusTimer = null;

const form = $('#paymentForm');
const amountInput = $('#amountInput');

$('#year').textContent = new Date().getFullYear();

function toast(message) {
  const element = $('#toast');
  if (!element) return;

  element.textContent = message;
  element.classList.add('show');

  setTimeout(() => element.classList.remove('show'), 2800);
}

function showMessage(message) {
  $('#formMessage').textContent = message;
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }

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

function formatAmount(amount) {
  return '₹' + Number(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/* CREATE PAYMENT */

form.addEventListener('submit', async event => {
  event.preventDefault();

  const formData = new FormData(form);
  const button = $('#createBtn');

  const amount = Number(formData.get('amount'));

  if (
    !Number.isFinite(amount) ||
    amount < 1 ||
    amount > 500000 ||
    Math.round(amount * 100) !== amount * 100
  ) {
    showMessage('Enter a valid amount between ₹1 and ₹5,00,000, with up to two decimal places.');
    return;
  }

  const customerName = String(formData.get('customerName') || '').trim();
  const phone = String(formData.get('phone') || '').trim();
  const email = String(formData.get('email') || '').trim();
  const description = String(formData.get('description') || '').trim();

  if (customerName.length < 2) {
    showMessage('Please enter your full name.');
    return;
  }

  if (!/^[0-9+\s()-]{7,20}$/.test(phone)) {
    showMessage('Please enter a valid mobile number.');
    return;
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showMessage('Please enter a valid email address.');
    return;
  }

  button.disabled = true;
  button.textContent = 'Creating payment…';
  showMessage('');

  try {
    const data = await api('/api/payments', {
      method: 'POST',
      body: JSON.stringify({
        customerName,
        phone,
        email,
        description: description || 'Payment',
        amountPaise: Math.round(amount * 100)
      })
    });

    if (!data.paymentId || !data.upiLink || !data.expiresAt) {
      throw new Error('The server did not return complete payment details.');
    }

    currentPayment = data;
    showPayment(data);

  } catch (error) {
    showMessage(error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = 'Continue to secure payment <span>↗</span>';
  }
});

/* DISPLAY PAYMENT */

function showPayment(data) {
  stopTimers();

  $('#expiredState').hidden = true;
  $('#submittedState').hidden = true;
  $('#utrForm').hidden = false;
  $('#paymentCountdown').hidden = false;

  $('#emptyState').hidden = true;
  $('#paymentState').hidden = false;

  $('#upiPay').classList.remove('disabled');
  $('#upiPay').href = data.upiLink;

  $('#displayAmount').textContent = formatAmount(data.amount);
  $('#upiText').textContent = data.upiId;
  $('#paymentId').textContent = data.paymentId;

  $('#liveStatus').textContent = 'Payment request active';

  $('#utrForm').reset();

  renderQRCode(data.upiLink);
  startCountdown(Number(data.expiresAt));

  $('#payPanel').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

/* QR CODE */

function renderQRCode(value) {
  const container = $('#qrcode');

  container.innerHTML = '';

  if (!window.QRCode) {
    container.textContent =
      'QR library unavailable. Please use the Open UPI app button.';
    return;
  }

  new QRCode(container, {
    text: value,
    width: 166,
    height: 166,
    colorDark: '#101a2c',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
}

/* PAYMENT EXPIRY COUNTDOWN */

function startCountdown(expiresAt) {
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) {
    $('#paymentCountdown').hidden = true;
    return;
  }

  function updateCountdown() {
    const remaining = Math.max(
      0,
      expiresAt - Math.floor(Date.now() / 1000)
    );

    const minutes = String(Math.floor(remaining / 60)).padStart(2, '0');
    const seconds = String(remaining % 60).padStart(2, '0');

    $('#countdownValue').textContent = `${minutes}:${seconds}`;

    if (remaining <= 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      expirePayment();
    }
  }

  updateCountdown();
  countdownTimer = setInterval(updateCountdown, 1000);
}

function expirePayment() {
  if (!currentPayment) return;

  $('#paymentCountdown').hidden = true;
  $('#utrForm').hidden = true;
  $('#qrcode').innerHTML = '';

  $('#upiPay').removeAttribute('href');
  $('#upiPay').classList.add('disabled');

  $('#expiredState').hidden = false;
  $('#liveStatus').textContent = 'Payment request expired';

  toast('Payment request expired.');
}

/* CREATE ANOTHER PAYMENT */

$('#newPayment').addEventListener('click', () => {
  stopTimers();

  currentPayment = null;

  form.reset();

  $('#paymentState').hidden = true;
  $('#emptyState').hidden = false;

  $('#expiredState').hidden = true;
  $('#submittedState').hidden = true;

  $('#formMessage').textContent = '';

  $('#upiPay').classList.remove('disabled');

  document.querySelectorAll('[data-amount]').forEach(button => {
    button.classList.remove('active');
  });

  form.scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
});

/* COPY UPI ID */

$('#copyUpi').addEventListener('click', async () => {
  const value = $('#upiText').textContent;

  try {
    await navigator.clipboard.writeText(value);
    toast('UPI ID copied.');
  } catch {
    toast('Please copy the UPI ID manually.');
  }
});

/* SUBMIT UTR */

$('#utrForm').addEventListener('submit', async event => {
  event.preventDefault();

  if (!currentPayment) return;

  const button = $('#utrBtn');
  const utr = String(
    new FormData(event.currentTarget).get('utr') || ''
  ).trim();

  if (!/^[A-Za-z0-9-]{6,40}$/.test(utr)) {
    toast('Enter a valid UTR or transaction reference.');
    return;
  }

  if (Number(currentPayment.expiresAt) <= Math.floor(Date.now() / 1000)) {
    expirePayment();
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

    $('#utrForm').hidden = true;
    $('#submittedState').hidden = false;

    $('#liveStatus').textContent = 'Awaiting manual verification';

    toast('Reference submitted successfully.');

    checkPaymentStatus();

  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = 'Submit payment reference <span>→</span>';
  }
});

/* CHECK PAYMENT STATUS */

async function checkPaymentStatus() {
  if (!currentPayment) return;

  try {
    const data = await api(
      `/api/payments/${encodeURIComponent(currentPayment.paymentId)}`
    );

    const payment = data.payment;

    if (!payment) {
      throw new Error('Payment record was not found.');
    }

    const status = payment.status;

    const labels = {
      created: 'Payment created — awaiting UTR submission',
      pending_verification: 'Pending manual verification',
      approved: 'Payment approved',
      rejected: 'Payment rejected'
    };

    $('#liveStatus').textContent =
      labels[status] || status;

    if (
      status === 'created' &&
      payment.expires_at &&
      Number(payment.expires_at) <= Math.floor(Date.now() / 1000)
    ) {
      expirePayment();
      return;
    }

    if (status === 'approved') {
      stopTimers();

      $('#utrForm').hidden = true;
      $('#paymentCountdown').hidden = true;
      $('#submittedState').hidden = false;

      const receipt = payment.receipt_number || 'Not available';

      $('#submittedState').innerHTML = `
        <b>Payment approved successfully</b>
        <span>
          Receipt number: ${escapeHTML(receipt)}.
          Your payment has been verified by SouGo Digital.
        </span>
        <button type="button" class="secondary-btn" id="printReceipt">
          Print payment receipt
        </button>
      `;

      toast('Payment approved.');

      return;
    }

    if (status === 'rejected') {
      stopTimers();

      $('#utrForm').hidden = true;
      $('#submittedState').hidden = false;

      $('#submittedState').innerHTML = `
        <b>Payment reference rejected</b>
        <span>
          Please contact SouGo Digital for assistance.
          Reference: ${escapeHTML(currentPayment.paymentId)}
        </span>
      `;

      toast('Payment reference rejected.');
      return;
    }

    if (status === 'pending_verification') {
      $('#submittedState').hidden = false;
      $('#submittedState').innerHTML = `
        <b>Reference submitted successfully</b>
        <span>
          Your payment is awaiting manual verification.
          Payment reference: ${escapeHTML(currentPayment.paymentId)}
        </span>
      `;
    }

  } catch (error) {
    toast(error.message);
  }
}

$('#checkStatus').addEventListener('click', checkPaymentStatus);

/* PRINT RECEIPT */

document.addEventListener('click', event => {
  if (event.target.id === 'printReceipt') {
    window.print();
  }
});

/* AUTOMATIC STATUS CHECK AFTER UTR SUBMISSION */

function startStatusChecking() {
  if (statusTimer) clearInterval(statusTimer);

  statusTimer = setInterval(() => {
    if (!currentPayment) return;

    checkPaymentStatus();
  }, 30000);
}

/* QUICK AMOUNTS */

document.querySelectorAll('[data-amount]').forEach(button => {
  button.addEventListener('click', () => {
    amountInput.value = button.dataset.amount;

    document.querySelectorAll('[data-amount]').forEach(item => {
      item.classList.toggle('active', item === button);
    });

    amountInput.focus();
  });
});

amountInput.addEventListener('input', () => {
  document.querySelectorAll('[data-amount]').forEach(button => {
    button.classList.toggle(
      'active',
      Number(button.dataset.amount) === Number(amountInput.value)
    );
  });
});

/* DOWNLOAD QR CODE */

$('#downloadQr').addEventListener('click', () => {
  if (!currentPayment) {
    toast('Create a payment first.');
    return;
  }

  const canvas = $('#qrcode canvas');
  const image = $('#qrcode img');

  const imageData = canvas
    ? canvas.toDataURL('image/png')
    : image?.src;

  if (!imageData) {
    toast('QR code is not ready yet.');
    return;
  }

  const link = document.createElement('a');

  link.href = imageData;
  link.download =
    `SouGo-payment-${currentPayment.paymentId}.png`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  toast('QR code downloaded.');
});

/* COPY PAYMENT REFERENCE */

$('#copyPaymentId').addEventListener('click', async () => {
  const value = $('#paymentId').textContent;

  try {
    await navigator.clipboard.writeText(value);
    toast('Payment reference copied.');
  } catch {
    toast('Please copy the reference manually.');
  }
});

/* START STATUS CHECKING AFTER UTR SUBMISSION */

const originalSubmitHandler = $('#utrForm');

originalSubmitHandler.addEventListener('submit', () => {
  setTimeout(() => {
    if ($('#utrForm').hidden && currentPayment) {
      startStatusChecking();
    }
  }, 500);
});
