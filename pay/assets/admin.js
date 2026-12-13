const API = 'https://sougo-payment-system.avgovardhanreddy2002.workers.dev';
const $ = (selector) => document.querySelector(selector);
let csrfToken = '';
let payments = [];
let activeTab = 'created';
let loading = false;

$('#year').textContent = new Date().getFullYear();

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(API + path, { ...options, headers, credentials: 'include' });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok || data.ok === false) throw new Error(data.error || 'Request failed');
  return data;
}

function isExpired(payment) {
  return payment.status === 'created' && Number(payment.expires_at || 0) > 0 && Number(payment.expires_at) <= Math.floor(Date.now() / 1000);
}

function bucket(payment) {
  if (payment.status === 'approved') return 'approved';
  if (payment.status === 'pending_verification') return 'pending_verification';
  if (payment.status === 'rejected' || isExpired(payment)) return 'closed';
  return 'created';
}

function money(paise) {
  return '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dateLabel(seconds) {
  return seconds ? new Date(Number(seconds) * 1000).toLocaleString('en-IN') : '—';
}

function render() {
  const search = $('#paymentSearch').value.trim().toLowerCase();
  const buckets = { created: 0, pending_verification: 0, approved: 0, closed: 0 };
  payments.forEach(p => buckets[bucket(p)]++);
  Object.entries(buckets).forEach(([key, count]) => { $(`#count-${key}`).textContent = count; });

  const visible = payments.filter(p => {
    if (bucket(p) !== activeTab) return false;
    if (!search) return true;
    return [p.payment_id, p.customer_name, p.phone, p.email, p.description].some(v => String(v || '').toLowerCase().includes(search));
  });

  const captions = {
    created: 'Payment requests created by customers. These have not yet been submitted for verification.',
    pending_verification: 'Customers have confirmed that they attempted payment. Check your SBI account before taking action.',
    approved: 'Only payments you have manually approved after confirming the bank credit appear here.',
    closed: 'Rejected requests and requests whose payment window has expired.'
  };
  $('#tabCaption').textContent = captions[activeTab];

  if (!visible.length) {
    $('#paymentsBody').innerHTML = `<tr><td colspan="5" class="empty-cell">${search ? 'No matching payments.' : 'No payments in this section yet.'}</td></tr>`;
    return;
  }

  $('#paymentsBody').innerHTML = visible.map(p => {
    const state = isExpired(p) ? 'expired' : p.status.replaceAll('_', ' ');
    let action = '';
    if (p.status === 'pending_verification') {
      action = `<button class="approve" data-action="approve" data-id="${esc(p.payment_id)}">Approve</button> <button class="reject" data-action="reject" data-id="${esc(p.payment_id)}">Reject</button>`;
    } else if (p.status === 'created' && !isExpired(p)) {
      action = '<span class="action-muted">Awaiting customer</span>';
    }
    action = `<div class="action-group">${action}<button class="delete-payment" data-action="delete" data-id="${esc(p.payment_id)}" title="Permanently delete this payment">Delete</button></div>`;
    return `<tr>
      <td><b>${esc(p.payment_id)}</b><small>${esc(dateLabel(p.created_at))}</small></td>
      <td><b>${esc(p.customer_name)}</b><small>${esc(p.phone)}${p.email ? ' · ' + esc(p.email) : ''}</small></td>
      <td><b>${money(p.amount_paise)}</b><small>${esc(p.description || 'Payment')}</small></td>
      <td><span class="status status-${esc(bucket(p))}">${esc(state)}</span>${p.receipt_number ? `<small>Receipt: ${esc(p.receipt_number)}</small>` : ''}</td>
      <td>${action}</td>
    </tr>`;
  }).join('');
}

async function loadPayments() {
  if (loading) return;
  loading = true;
  $('#paymentsBody').innerHTML = '<tr><td colspan="5">Loading payment records…</td></tr>';
  try {
    const data = await api('/api/admin/payments?limit=200&offset=0');
    payments = Array.isArray(data.payments) ? data.payments : [];
    render();
    if (data.hasMore) $('#dashMessage').textContent = 'Showing the latest 200 records. Older records are not included in this view yet.';
    else $('#dashMessage').textContent = '';
  } catch (error) {
    $('#paymentsBody').innerHTML = `<tr><td colspan="5">${esc(error.message)}</td></tr>`;
  } finally {
    loading = false;
  }
}

function setTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.payment-tab').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-selected', String(selected));
  });
  render();
}

document.querySelectorAll('.payment-tab').forEach(button => button.addEventListener('click', () => setTab(button.dataset.tab)));
$('#paymentSearch').addEventListener('input', render);
$('#refreshBtn').addEventListener('click', loadPayments);
$('#exportBtn').addEventListener('click', () => {
  const rows = [['Payment ID', 'Customer', 'Phone', 'Email', 'Amount INR', 'Status', 'Created At']];
  payments.forEach(p => rows.push([p.payment_id, p.customer_name, p.phone, p.email || '', (Number(p.amount_paise || 0) / 100).toFixed(2), isExpired(p) ? 'expired' : p.status, dateLabel(p.created_at)]));
  const csv = rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'sougo-payment-report.csv'; link.click(); URL.revokeObjectURL(url);
});

$('#paymentsBody').addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  let note = '';
  if (action === 'approve') {
    if (!confirm('Have you checked your SBI account and confirmed the actual credit for this exact payment? Only approve if the amount and credit are visible in your account.')) return;
    note = 'Bank credit manually confirmed by administrator';
  } else if (action === 'reject') {
    note = prompt('Reason for rejection (optional):');
    if (note === null) return;
  } else if (action === 'delete') {
    if (!confirm(`Permanently delete payment record ${id}? This cannot be undone.`)) return;
  } else return;
  button.disabled = true;
  try {
    if (action === 'delete') {
      await api(`/api/admin/payments/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast(`Payment record ${id} deleted`);
    } else {
      const result = await api(`/api/admin/payments/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: JSON.stringify({ note }) });
      toast(action === 'approve' ? `Payment approved · Receipt ${result.receiptNumber || ''}` : 'Payment rejected');
    }
    await loadPayments();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
});

$('#loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('#loginBtn');
  const password = new FormData(event.currentTarget).get('password');
  button.disabled = true;
  $('#loginMessage').textContent = '';
  try {
    const data = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
    csrfToken = data.csrfToken;
    $('#loginView').hidden = true;
    $('#dashboardView').hidden = false;
    await loadPayments();
  } catch (error) {
    $('#loginMessage').textContent = error.message;
  } finally {
    button.disabled = false;
    button.innerHTML = 'Sign in securely <span>↗</span>';
    event.currentTarget.reset();
  }
});

$('#logoutBtn').addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); } catch {}
  csrfToken = '';
  payments = [];
  $('#dashboardView').hidden = true;
  $('#loginView').hidden = false;
  toast('Signed out');
});

(async () => {
  try {
    const data = await api('/api/admin/me');
    csrfToken = data.csrfToken || '';
    $('#loginView').hidden = true;
    $('#dashboardView').hidden = false;
    await loadPayments();
  } catch {}
})();
