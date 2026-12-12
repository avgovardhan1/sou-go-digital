
const API = 'https://sougo-payment-system.avgovardhanreddy2002.workers.dev';

const $ = selector => document.querySelector(selector);

let csrfToken = '';
let loadedPayments = [];

const money = paise =>
  '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function toast(message) {
  const element = $('#toast');
  if (!element) return;

  element.textContent = message;
  element.classList.add('show');

  setTimeout(() => element.classList.remove('show'), 2800);
}

function showMessage(selector, message) {
  const element = $(selector);
  if (element) element.textContent = message;
}

function setDashboardVisible(visible) {
  if ($('#loginView')) $('#loginView').hidden = visible;
  if ($('#dashboardView')) $('#dashboardView').hidden = !visible;
}

async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const response = await fetch(API + path, {
    ...options,
    headers,
    credentials: 'include'
  });

  let data = {};

  try {
    data = await response.json();
  } catch {
    throw new Error('The server returned an invalid response.');
  }

  if (!response.ok || data.ok === false) {
    throw new Error(data.error || 'Request failed.');
  }

  return data;
}

function formatDate(value) {
  if (value === null || value === undefined || value === '') return '—';

  let date;

  if (typeof value === 'number' || /^\d+$/.test(String(value))) {
    let timestamp = Number(value);

    if (timestamp < 100000000000) {
      timestamp *= 1000;
    }

    date = new Date(timestamp);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-IN');
}

function renderPayments() {
  const body = $('#paymentsBody');
  if (!body) return;

  const query = ($('#paymentSearch')?.value || '')
    .trim()
    .toLowerCase();

  const rows = loadedPayments.filter(payment => {
    const searchable = [
      payment.payment_id,
      payment.customer_name,
      payment.phone,
      payment.email,
      payment.utr,
      payment.description,
      payment.receipt_number
    ];

    return searchable.some(value =>
      String(value || '').toLowerCase().includes(query)
    );
  });

  if (!rows.length) {
    body.innerHTML =
      '<tr><td colspan="6">No matching payments found.</td></tr>';
    return;
  }

  body.innerHTML = rows.map(payment => {
    const status = String(payment.status || 'unknown');
    const statusLabel = status.replaceAll('_', ' ');

    const actions = status === 'pending_verification'
      ? `
        <div class="action-group">
          <button
            class="approve"
            type="button"
            data-action="approve"
            data-id="${esc(payment.payment_id)}"
          >Approve</button>

          <button
            class="reject"
            type="button"
            data-action="reject"
            data-id="${esc(payment.payment_id)}"
          >Reject</button>
        </div>
      `
      : '—';

    return `
      <tr>
        <td>
          <b>${esc(payment.payment_id)}</b>
          <small>${esc(formatDate(payment.created_at))}</small>
        </td>

        <td>
          <b>${esc(payment.customer_name)}</b>
          <small>
            ${esc(payment.phone)}
            ${payment.email ? ' · ' + esc(payment.email) : ''}
          </small>
        </td>

        <td>
          <b>${money(payment.amount_paise)}</b>
          <small>${esc(payment.description || '')}</small>
        </td>

        <td>${payment.utr ? `<b>${esc(payment.utr)}</b>` : '—'}</td>

        <td>
          <span class="status ${esc(status)}">
            ${esc(statusLabel)}
          </span>
          ${payment.receipt_number
            ? `<small>${esc(payment.receipt_number)}</small>`
            : ''}
        </td>

        <td>${actions}</td>
      </tr>
    `;
  }).join('');
}

async function loadPayments() {
  const body = $('#paymentsBody');

  if (body) {
    body.innerHTML =
      '<tr><td colspan="6">Loading payments…</td></tr>';
  }

  try {
    const status = $('#statusFilter')?.value || '';
    const query = status
      ? '?status=' + encodeURIComponent(status)
      : '';

    const data = await api('/api/admin/payments' + query);

    loadedPayments = Array.isArray(data.payments)
      ? data.payments
      : [];

    renderPayments();
    renderCustomerSummary();
    renderLoadedRecordSummary();

    showMessage('#dashMessage', '');
  } catch (error) {
    if (body) {
      body.innerHTML =
        `<tr><td colspan="6">${esc(error.message)}</td></tr>`;
    }

    showMessage('#dashMessage', error.message);
  }
}

/*
 * Customer summary is calculated from the payment records
 * currently loaded by the API. It is not a complete customer
 * database or a full-history report.
 */
function renderCustomerSummary() {
  const body = $('#customersBody');
  if (!body) return;

  const customers = new Map();

  loadedPayments.forEach(payment => {
    const key = String(
      payment.phone || payment.email || payment.customer_name || 'Unknown'
    ).toLowerCase();

    if (!customers.has(key)) {
      customers.set(key, {
        name: payment.customer_name || 'Unknown',
        phone: payment.phone || '—',
        email: payment.email || '—',
        count: 0,
        total: 0
      });
    }

    const customer = customers.get(key);
    customer.count += 1;

    if (payment.status === 'approved') {
      customer.total += Number(payment.amount_paise || 0);
    }
  });

  if (!customers.size) {
    body.innerHTML =
      '<tr><td colspan="5">No customer records found.</td></tr>';
    return;
  }

  body.innerHTML = [...customers.values()].map(customer => `
    <tr>
      <td><b>${esc(customer.name)}</b></td>
      <td>${esc(customer.phone)}</td>
      <td>${esc(customer.email)}</td>
      <td>${customer.count}</td>
      <td><b>${money(customer.total)}</b></td>
    </tr>
  `).join('');
}

/*
 * These figures describe only the currently loaded records.
 * They must not be treated as full-business analytics.
 */
function renderLoadedRecordSummary() {
  const approved = loadedPayments.filter(
    payment => payment.status === 'approved'
  );

  const total = approved.reduce(
    (sum, payment) => sum + Number(payment.amount_paise || 0),
    0
  );

  const totalElement = $('#totalRevenue');

  if (totalElement) {
    totalElement.textContent = money(total);
  }

  const message = $('#analyticsMessage');

  if (message) {
    message.textContent =
      'Revenue shown here is based only on the records currently loaded. Full daily, weekly and monthly analytics require a dedicated analytics API.';
  }
}

function downloadCSV() {
  if (!loadedPayments.length) {
    toast('No payment records to export.');
    return;
  }

  const columns = [
    'payment_id',
    'created_at',
    'customer_name',
    'phone',
    'email',
    'amount_paise',
    'description',
    'utr',
    'status',
    'receipt_number'
  ];

  const quote = value => {
    let text = String(value ?? '');

    // Reduce spreadsheet formula injection risk.
    if (/^[=+\-@\t\r]/.test(text)) {
      text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
  };

  const csv = [
    columns.join(','),
    ...loadedPayments.map(payment =>
      columns.map(column => quote(payment[column])).join(',')
    )
  ].join('\r\n');

  const blob = new Blob([csv], {
    type: 'text/csv;charset=utf-8;'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'sougo-payment-records.csv';

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);

  toast('CSV report downloaded.');
}

async function handlePaymentAction(event) {
  const button = event.target.closest('button[data-action]');

  if (!button) return;

  const action = button.dataset.action;
  const paymentId = button.dataset.id;

  if (!paymentId || !['approve', 'reject'].includes(action)) {
    return;
  }

  let note = '';

  if (action === 'approve') {
    const confirmed = confirm(
      'Have you verified this UTR against the actual bank credit? Only approve after confirming the money has arrived.'
    );

    if (!confirmed) return;

    note = 'Verified against bank statement';
  } else {
    const reason = prompt('Enter the rejection reason:');

    if (reason === null) return;

    note = reason.trim();
  }

  button.disabled = true;

  try {
    const data = await api(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/${action}`,
      {
        method: 'POST',
        body: JSON.stringify({ note })
      }
    );

    if (action === 'approve') {
      toast(
        'Payment approved. Receipt: ' +
        (data.receiptNumber || 'Generated')
      );
    } else {
      toast('Payment rejected.');
    }

    await loadPayments();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

async function login(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const button = $('#loginBtn');
  const password = new FormData(form).get('password');

  if (button) button.disabled = true;

  showMessage('#loginMessage', '');

  try {
    const data = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password })
    });

    csrfToken = data.csrfToken || '';

    if (!csrfToken) {
      throw new Error(
        'The server did not return a security token. Check the Worker login response.'
      );
    }

    setDashboardVisible(true);
    await loadPayments();
  } catch (error) {
    showMessage('#loginMessage', error.message);
  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = 'Sign in securely <span>↗</span>';
    }

    form.reset();
  }
}

async function restoreSession() {
  try {
    const data = await api('/api/admin/me');

    csrfToken = data.csrfToken || '';

    if (!csrfToken) {
      setDashboardVisible(false);
      return;
    }

    setDashboardVisible(true);
    await loadPayments();
  } catch {
    csrfToken = '';
    setDashboardVisible(false);
  }
}

async function logout() {
  try {
    await api('/api/admin/logout', {
      method: 'POST',
      body: '{}'
    });

    toast('Signed out successfully.');
  } catch (error) {
    toast(error.message);
  } finally {
    csrfToken = '';
    loadedPayments = [];
    setDashboardVisible(false);
  }
}

function initialise() {
  if ($('#year')) {
    $('#year').textContent = new Date().getFullYear();
  }

  $('#loginForm')?.addEventListener('submit', login);

  $('#paymentsBody')?.addEventListener(
    'click',
    handlePaymentAction
  );

  $('#refreshBtn')?.addEventListener('click', loadPayments);
  $('#refreshAnalyticsBtn')?.addEventListener('click', loadPayments);

  $('#statusFilter')?.addEventListener('change', loadPayments);
  $('#paymentSearch')?.addEventListener('input', renderPayments);

  $('#exportBtn')?.addEventListener('click', downloadCSV);
  $('#exportAllBtn')?.addEventListener('click', downloadCSV);

  $('#logoutBtn')?.addEventListener('click', logout);

  restoreSession();
}

document.addEventListener('DOMContentLoaded', initialise);
