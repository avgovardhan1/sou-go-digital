const API = 'https://sougo-payment-system.avgovardhanreddy2002.workers.dev';
const $ = (selector) => document.querySelector(selector);
let csrfToken = '';
let payments = [];
let activeTab = 'created';
let loading = false;
let paymentBaselineReady = false;
let knownPendingIds = new Set();
let refreshTimer = null;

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

function filteredPayments() {
  const search = $('#paymentSearch').value.trim().toLowerCase();
  const from = $('#dateFrom')?.value ? new Date($('#dateFrom').value + 'T00:00:00').getTime() / 1000 : 0;
  const to = $('#dateTo')?.value ? new Date($('#dateTo').value + 'T23:59:59').getTime() / 1000 : Infinity;
  return payments.filter(p => {
    if (bucket(p) !== activeTab) return false;
    const created = Number(p.created_at || 0);
    if (created < from || created > to) return false;
    if (!search) return true;
    return [p.payment_id, p.customer_name, p.phone, p.email, p.description].some(v => String(v || '').toLowerCase().includes(search));
  });
}

function notifyNewPending() {
  const pending = payments.filter(p => p.status === 'pending_verification');
  const currentIds = new Set(pending.map(p => p.payment_id));
  if (paymentBaselineReady && 'Notification' in window && Notification.permission === 'granted') {
    pending.filter(p => !knownPendingIds.has(p.payment_id)).forEach(p => {
      new Notification('SouGo Pay · Payment needs review', {
        body: `${p.customer_name} submitted ${money(p.amount_paise)} for verification. Check your bank credit before approving.`,
        tag: `sougo-${p.payment_id}`
      });
    });
  }
  knownPendingIds = currentIds;
  paymentBaselineReady = true;
}

function render() {
  const search = $('#paymentSearch').value.trim().toLowerCase();
  const buckets = { created: 0, pending_verification: 0, approved: 0, closed: 0 };
  payments.forEach(p => buckets[bucket(p)]++);
  Object.entries(buckets).forEach(([key, count]) => { $(`#count-${key}`).textContent = count; });

  const visible = filteredPayments();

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
    action = `<div class="action-group"><button data-action="view" data-id="${esc(p.payment_id)}">View</button>${p.status === 'approved' ? `<button data-action="receipt" data-id="${esc(p.payment_id)}">Receipt PDF</button>` : ''}${action}<button class="delete-payment" data-action="delete" data-id="${esc(p.payment_id)}" title="Permanently delete this payment">Delete</button></div>`;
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
    notifyNewPending();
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
$('#dateFrom').addEventListener('change',render);$('#dateTo').addEventListener('change',render);

$('#enableAlertsBtn').addEventListener('click', async () => {
  if (!('Notification' in window)) {
    toast('This browser does not support notifications.');
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    $('#enableAlertsBtn').textContent = 'Payment alerts enabled';
    toast('Browser alerts enabled while this admin dashboard is available.');
  } else {
    toast('Notification permission was not granted.');
  }
});

$('#refreshBtn').addEventListener('click', loadPayments);
$('#exportExcelBtn').addEventListener('click',()=>{
  const rows=[['Payment ID','Customer','Phone','Email','Amount INR','Status','Created At','Receipt']];
  filteredPayments().forEach(p=>rows.push([p.payment_id,p.customer_name,p.phone,p.email||'',(Number(p.amount_paise||0)/100).toFixed(2),isExpired(p)?'expired':p.status,dateLabel(p.created_at),p.receipt_number||'']));
  const table='<table>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</table>';
  const blob=new Blob(['\ufeff<html><head><meta charset="utf-8"></head><body>'+table+'</body></html>'],{type:'application/vnd.ms-excel'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='sougo-payment-report.xls';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('#exportBtn').addEventListener('click', () => {
  const rows = [['Payment ID', 'Customer', 'Phone', 'Email', 'Amount INR', 'Status', 'Created At']];
  filteredPayments().forEach(p => rows.push([p.payment_id, p.customer_name, p.phone, p.email || '', (Number(p.amount_paise || 0) / 100).toFixed(2), isExpired(p) ? 'expired' : p.status, dateLabel(p.created_at)]));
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
  if (action === 'view' || action === 'receipt') {
    const payment = payments.find(p => p.payment_id === id);
    if (payment) action === 'receipt' ? printReceipt(payment) : viewPayment(payment);
    return;
  } else if (action === 'approve') {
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
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => { if (!document.hidden) loadPayments(); }, 20000);
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
});


function safeDate(value){const n=Number(value);return n?new Date(n*1000).toLocaleString('en-IN'):'—';}
function viewPayment(p){
  const details=[['Payment ID',p.payment_id],['Customer',p.customer_name],['Phone',p.phone],['Email',p.email||'—'],['Description',p.description||'Payment'],['Amount',money(p.amount_paise)],['Status',p.status],['Created',dateLabel(p.created_at)],['Receipt',p.receipt_number||'—'],['Admin note',p.admin_note||'—']];
  const win=window.open('','_blank','width=720,height=760');
  if(!win){toast('Allow pop-ups to view payment details');return;}
  win.document.write('<!doctype html><html><head><title>Payment details</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:15px Arial;padding:32px;color:#20203b}h1{font-size:24px}table{width:100%;border-collapse:collapse}td{padding:12px;border-bottom:1px solid #eee}td:first-child{color:#777;width:35%}</style></head><body><h1>Payment details</h1><table>'+details.map(([k,v])=>'<tr><td>'+esc(k)+'</td><td>'+esc(v)+'</td></tr>').join('')+'</table></body></html>');
  win.document.close();
}
function printReceipt(p){
  if(p.status!=='approved'||!p.receipt_number){toast('A receipt is available only after admin approval');return;}
  const win=window.open('','_blank','width=820,height=900');
  if(!win){toast('Allow pop-ups to download the receipt PDF');return;}
  const issued=safeDate(p.updated_at||p.created_at);
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${esc(p.receipt_number)}</title><style>body{font:15px Arial;color:#20203b;margin:0;background:#f4f3fa}.receipt{max-width:700px;margin:40px auto;background:#fff;padding:44px;border-radius:18px}.top{display:flex;justify-content:space-between;border-bottom:2px solid #eee;padding-bottom:20px}.brand{font-size:24px;font-weight:800;color:#342c86}.success{color:#13865f;font-weight:bold}.amount{font-size:34px;font-weight:800;margin:28px 0}.row{display:flex;justify-content:space-between;gap:20px;padding:13px 0;border-bottom:1px solid #eee}.muted{color:#777}.foot{margin-top:28px;color:#777;font-size:12px}@media print{body{background:#fff}.receipt{margin:0 auto;box-shadow:none}}</style></head><body><main class="receipt"><div class="top"><div><div class="brand">SouGo Digital</div><p class="muted">Payment receipt</p></div><div class="success">PAYMENT APPROVED</div></div><div class="amount">${money(p.amount_paise)}</div><div class="row"><b>Receipt number</b><span>${esc(p.receipt_number)}</span></div><div class="row"><b>Payment reference</b><span>${esc(p.payment_id)}</span></div><div class="row"><b>Customer</b><span>${esc(p.customer_name)}</span></div><div class="row"><b>Phone</b><span>${esc(p.phone)}</span></div><div class="row"><b>Description</b><span>${esc(p.description||'Payment')}</span></div><div class="row"><b>Verified on</b><span>${esc(issued)}</span></div><p class="foot">This receipt confirms that SouGo Digital manually verified and approved the payment. Keep this receipt for your records.</p><button onclick="window.print()" style="margin-top:22px;padding:12px 22px;border:0;border-radius:9px;background:#4035a0;color:#fff;font-weight:bold;cursor:pointer">Print / Save as PDF</button></main></body></html>`);
  win.document.close();
}
function renderAnalytics(data){
  const t=data.totals||{},today=data.today||{};
  const cards=[['Total payment requests',Number(t.total_payments||0).toLocaleString('en-IN')],['Total approved collection',money(t.approved_amount)],['Pending verification',money(t.pending_amount)],['Approved today',money(today.amount)]];
  $('#analyticsCards').innerHTML=cards.map(([label,value])=>`<div class="analytics-card"><small>${esc(label)}</small><b>${esc(value)}</b></div>`).join('');
  const chart=(rows,target)=>{const list=Array.isArray(rows)?rows:[],max=Math.max(1,...list.map(x=>Number(x.amount||0)));$(target).innerHTML=list.length?list.map(x=>`<div class="chart-col"><span class="chart-bar" style="height:${Math.max(3,Math.round(Number(x.amount||0)/max*92))}px" title="${money(x.amount)}"></span><span>${esc(String(x.day||'').slice(5))}</span></div>`).join(''):'<p class="muted">No approved collections in this period.</p>';};
  chart(data.last7Days,'#last7Chart');chart(data.last30Days,'#last30Chart');
}
async function loadAnalytics(){try{const d=await api('/api/admin/analytics');renderAnalytics(d)}catch(e){$('#analyticsCards').textContent=e.message}}
async function loadRefunds(){
  try{const d=await api('/api/admin/refunds');const rows=d.refunds||[];$('#refundsBody').innerHTML=rows.length?rows.map(r=>`<tr><td><b>${esc(r.refund_id)}</b><small>${esc(safeDate(r.created_at))}</small></td><td>${esc(r.payment_id)}</td><td>${money(r.amount_paise)}</td><td>${esc(r.status)}</td><td><div class="action-group">${r.status!=='processed'&&r.status!=='rejected'?'<button data-refund-action="processed" data-id="'+esc(r.refund_id)+'">Mark processed</button><button data-refund-action="rejected" data-id="'+esc(r.refund_id)+'">Reject</button>':''}</div>${r.reference_number?'<small>Ref: '+esc(r.reference_number)+'</small>':''}</td></tr>`).join(''):'<tr><td colspan="5">No refund records yet.</td></tr>'}catch(e){$('#refundsBody').innerHTML='<tr><td colspan="5">'+esc(e.message)+'</td></tr>'}
}
async function loadAudit(){
  try{const d=await api('/api/admin/audit-logs?limit=200');const rows=d.logs||[];$('#auditBody').innerHTML=rows.length?rows.map(x=>`<tr><td>${esc(safeDate(x.created_at))}</td><td>${esc(x.payment_id||'—')}</td><td>${esc(x.action)}</td><td>${esc(x.details||'')}</td></tr>`).join(''):'<tr><td colspan="4">No audit activity yet.</td></tr>'}catch(e){$('#auditBody').innerHTML='<tr><td colspan="4">'+esc(e.message)+'</td></tr>'}
}
async function loadNotifications(){
  try{const d=await api('/api/admin/notifications');const rows=d.notifications||[];$('#notificationsBody').innerHTML=rows.length?rows.map(x=>`<tr><td>${esc(safeDate(x.created_at))}</td><td>${esc(x.payment_id)}</td><td>${esc(x.channel)} / ${esc(x.event)}</td><td>${esc(x.recipient||'—')}</td><td>${esc(x.status)}${x.error_message?'<small>'+esc(x.error_message)+'</small>':''}</td></tr>`).join(''):'<tr><td colspan="5">No notification records yet.</td></tr>'}catch(e){$('#notificationsBody').innerHTML='<tr><td colspan="5">'+esc(e.message)+'</td></tr>'}
}
document.querySelectorAll('.admin-feature-nav button').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('.admin-feature-nav button').forEach(b=>b.classList.toggle('active',b===button));
  document.querySelectorAll('.admin-feature').forEach(section=>section.hidden=section.id!==button.dataset.section);
  if(button.dataset.section==='analyticsSection')loadAnalytics();
  if(button.dataset.section==='refundsSection')loadRefunds();
  if(button.dataset.section==='auditSection')loadAudit();
  if(button.dataset.section==='notificationsSection')loadNotifications();
}));
$('#analyticsRefresh').addEventListener('click',loadAnalytics);
$('#refundRefresh').addEventListener('click',loadRefunds);
$('#auditRefresh').addEventListener('click',loadAudit);
$('#notificationRefresh').addEventListener('click',loadNotifications);
$('#refundCreateForm').addEventListener('submit',async event=>{
  event.preventDefault();const form=new FormData(event.currentTarget);const amount=Number(form.get('amount'));
  if(!Number.isFinite(amount)||amount<=0||Math.round(amount*100)!==amount*100){toast('Enter a valid refund amount');return;}
  try{const d=await api('/api/admin/refunds',{method:'POST',body:JSON.stringify({paymentId:form.get('paymentId'),amountPaise:Math.round(amount*100),reason:form.get('reason')})});toast('Refund record created: '+d.refundId);event.currentTarget.reset();loadRefunds();}catch(e){toast(e.message)}
});
$('#refundsBody').addEventListener('click',async event=>{
  const button=event.target.closest('button[data-refund-action]');if(!button)return;
  const status=button.dataset.refundAction;let referenceNumber='';
  if(status==='processed'){referenceNumber=prompt('Enter the bank refund reference number. Only mark processed after the refund has actually been sent.');if(!referenceNumber)return;}
  else if(!confirm('Reject this refund record?'))return;
  const note=prompt('Admin note (optional):')||'';
  button.disabled=true;
  try{await api('/api/admin/refunds/'+encodeURIComponent(button.dataset.id),{method:'POST',body:JSON.stringify({status,referenceNumber,note})});toast('Refund status updated');loadRefunds();loadAudit();}catch(e){toast(e.message);button.disabled=false;}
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
  paymentBaselineReady = false;
  knownPendingIds = new Set();
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = null;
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
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => { if (!document.hidden) loadPayments(); }, 20000);
  } catch {}
})();
