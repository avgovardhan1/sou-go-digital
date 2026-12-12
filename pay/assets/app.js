const API='https://sougo-payment-system.avgovardhanreddy2002.workers.dev';
const $=s=>document.querySelector(s);let currentPayment=null,countdownTimer=null;
$('#year').textContent=new Date().getFullYear();
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),2600)}
async function api(path,options={}){const r=await fetch(API+path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})}});let d={};try{d=await r.json()}catch{}if(!r.ok||d.ok===false)throw new Error(d.error||'Request failed. Please try again.');return d}
$('#paymentForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget),btn=$('#createBtn');btn.disabled=true;btn.textContent='Creating payment…';$('#formMessage').textContent='';try{const amount=Number(f.get('amount'));if(!Number.isFinite(amount)||amount<1||amount>500000||Math.round(amount*100)!==amount*100)throw new Error('Enter a valid amount (₹1 to ₹5,00,000, up to 2 decimals).');const d=await api('/api/payments',{method:'POST',body:JSON.stringify({customerName:f.get('customerName'),phone:f.get('phone'),email:f.get('email'),description:f.get('description')||'Payment',amountPaise:Math.round(amount*100)})});currentPayment=d;showPayment(d)}catch(err){$('#formMessage').textContent=err.message}finally{btn.disabled=false;btn.innerHTML='Continue to payment <span>→</span>'}});
function showPayment(d){if(countdownTimer)clearInterval(countdownTimer);$('#expiredState').hidden=true;$('#submittedState').hidden=true;$('#utrForm').hidden=false;$('#paymentCountdown').hidden=false;$('#emptyState').hidden=true;$('#paymentState').hidden=false;$('#displayAmount').textContent='₹'+Number(d.amount).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});$('#upiText').textContent=d.upiId;$('#paymentId').textContent=d.paymentId;$('#upiPay').href=d.upiLink;startCountdown(Number(d.expiresAt));$('#qrcode').innerHTML='';if(window.QRCode)new QRCode($('#qrcode'),{text:d.upiLink,width:166,height:166,colorDark:'#101a2c',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});else $('#qrcode').textContent='QR library could not load. Use Open UPI app.';$('#payPanel').scrollIntoView({behavior:'smooth',block:'start'})}
function startCountdown(expiresAt){
  if(!Number.isFinite(expiresAt)||expiresAt<=0){$('#paymentCountdown').hidden=true;return;}
  const tick=()=>{const left=Math.max(0,expiresAt-Math.floor(Date.now()/1000));const m=String(Math.floor(left/60)).padStart(2,'0');const sec=String(left%60).padStart(2,'0');$('#countdownValue').textContent=`${m}:${sec}`;if(left<=0){clearInterval(countdownTimer);expirePayment();}};
  tick();countdownTimer=setInterval(tick,1000);
}
function expirePayment(){if(!currentPayment)return;$('#paymentCountdown').hidden=true;$('#utrForm').hidden=true;$('#qrcode').innerHTML='';$('#upiPay').removeAttribute('href');$('#upiPay').classList.add('disabled');$('#expiredState').hidden=false;toast('Payment request expired');}
$('#newPayment').addEventListener('click',()=>{if(countdownTimer)clearInterval(countdownTimer);currentPayment=null;$('#paymentForm').reset();$('#paymentState').hidden=true;$('#emptyState').hidden=false;$('#expiredState').hidden=true;$('#submittedState').hidden=true;$('#formMessage').textContent='';$('#upiPay').classList.remove('disabled');$('#paymentForm').scrollIntoView({behavior:'smooth',block:'start'});});
$('#copyUpi').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('#upiText').textContent);toast('UPI ID copied')}catch{toast('Please copy the UPI ID manually')}});
$('#utrForm').addEventListener('submit',async e=>{e.preventDefault();if(!currentPayment)return;if(Number(currentPayment.expiresAt)<=Math.floor(Date.now()/1000)){expirePayment();return;}const btn=$('#utrBtn'),utr=new FormData(e.currentTarget).get('utr').trim();btn.disabled=true;btn.textContent='Submitting…';try{await api(`/api/payments/${encodeURIComponent(currentPayment.paymentId)}/utr`,{method:'POST',body:JSON.stringify({utr})});$('#utrForm').hidden=true;$('#submittedState').hidden=false;toast('Reference submitted for verification')}catch(err){toast(err.message)}finally{btn.disabled=false;btn.textContent='Submit payment reference'}});
$('#checkStatus').addEventListener('click',async()=>{if(!currentPayment)return;try{const d=await api(`/api/payments/${encodeURIComponent(currentPayment.paymentId)}`);const p=d.payment;if(p.status==='created'&&p.expires_at&&Number(p.expires_at)<=Math.floor(Date.now()/1000)){expirePayment();return;}const labels={created:'Payment created — awaiting UTR submission',pending_verification:'Pending manual verification',approved:'Payment approved',rejected:'Payment rejected'};toast(labels[p.status]||p.status);if(p.status==='approved'&&p.receipt_number){$('#submittedState').innerHTML=`<b>Payment approved</b><span>Receipt: ${p.receipt_number}. You may print this page as your payment record.</span>`;$('#submittedState').hidden=false;}}catch(err){toast(err.message)}});

// SouGo checkout enhancements: quick amounts, QR download and reference copying.
const amountInput=$('#amountInput');
document.querySelectorAll('[data-amount]').forEach(button=>button.addEventListener('click',()=>{
  amountInput.value=button.dataset.amount;
  document.querySelectorAll('[data-amount]').forEach(item=>item.classList.toggle('active',item===button));
  amountInput.focus();
}));
amountInput.addEventListener('input',()=>document.querySelectorAll('[data-amount]').forEach(item=>item.classList.toggle('active',Number(item.dataset.amount)===Number(amountInput.value))));
$('#downloadQr').addEventListener('click',()=>{
  const canvas=$('#qrcode canvas');
  const image=$('#qrcode img');
  const data=canvas?canvas.toDataURL('image/png'):image?.src;
  if(!data){toast('QR code is not ready yet');return;}
  const link=document.createElement('a');link.href=data;link.download=`SouGo-payment-${currentPayment?.paymentId||'QR'}.png`;
  document.body.appendChild(link);link.click();link.remove();toast('QR code downloaded');
});
$('#copyPaymentId').addEventListener('click',async()=>{
  const value=$('#paymentId').textContent;
  try{await navigator.clipboard.writeText(value);toast('Payment reference copied');}
  catch{toast('Please copy the reference manually');}
});
