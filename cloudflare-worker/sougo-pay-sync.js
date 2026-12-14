const PHONEPE_PACKAGE = "com.phonepe.app";
const MAX_BODY_BYTES = 4096;
const MAX_NOTIFICATION_AGE_SECONDS = 15 * 60;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

function equalSecret(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x[i] || 0) ^ (y[i] || 0);
  }
  return diff === 0;
}

function clean(value, max = 100) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function makeReceipt() {
  return "SGR-" + Date.now().toString(36).toUpperCase() + "-" +
    Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map(value => value.toString(16).padStart(2, "0"))
      .join("").toUpperCase();
}

async function handleNotification(request, env) {
  if (!env.SYNC_TOKEN || env.SYNC_TOKEN.length < 32) {
    return json({ ok: false, error: "Sync service is not configured." }, 503);
  }

  const authorization = request.headers.get("Authorization") || "";
  if (!equalSecret(authorization, "Bearer " + env.SYNC_TOKEN)) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }

  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return json({ ok: false, error: "Request too large." }, 413);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON." }, 400);
  }

  const paymentId = clean(body.paymentId, 80).toUpperCase();
  const utr = clean(body.utr, 40).toUpperCase();
  const sourcePackage = clean(body.sourcePackage, 100);
  const amountPaise = Number(body.amountPaise);
  const receivedAt = Number(body.receivedAt);
  const now = Math.floor(Date.now() / 1000);

  if (!/^SG[A-Z0-9]{18,40}$/.test(paymentId)) {
    return json({ ok: false, error: "Invalid SouGo payment reference." }, 400);
  }
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100 || amountPaise > 50000000) {
    return json({ ok: false, error: "Invalid payment amount." }, 400);
  }
  if (!/^[A-Z0-9]{8,24}$/.test(utr)) {
    return json({ ok: false, error: "A valid UTR is required." }, 400);
  }
  if (sourcePackage !== PHONEPE_PACKAGE) {
    return json({ ok: false, error: "Unrecognized payment notification source." }, 403);
  }
  if (!Number.isSafeInteger(receivedAt) || receivedAt > now + 60 || receivedAt < now - MAX_NOTIFICATION_AGE_SECONDS) {
    return json({ ok: false, error: "Notification is outside the verification window." }, 400);
  }

  const payment = await env.DB.prepare(`
    SELECT payment_id, amount_paise, status, expires_at
    FROM payments
    WHERE payment_id = ?
    LIMIT 1
  `).bind(paymentId).first();

  if (!payment) {
    return json({ ok: false, error: "No SouGo order matches this reference." }, 404);
  }
  if (Number(payment.amount_paise) !== amountPaise) {
    return json({ ok: false, error: "Incoming amount does not match the SouGo order." }, 409);
  }
  if (!["pending", "created", "pending_verification"].includes(payment.status)) {
    const prior = await env.DB.prepare(
      "SELECT utr_reference FROM payment_sync_events WHERE payment_id = ?"
    ).bind(paymentId).first();
    if (payment.status === "approved" && prior?.utr_reference === utr) {
      return json({ ok: true, duplicate: true, paymentId, status: "approved" });
    }
    return json({ ok: false, error: "SouGo order is not awaiting payment verification." }, 409);
  }
  if (payment.expires_at && Number(payment.expires_at) < now - MAX_NOTIFICATION_AGE_SECONDS) {
    return json({ ok: false, error: "SouGo payment request is too old for automatic approval." }, 410);
  }

  const duplicate = await env.DB.prepare(`
    SELECT payment_id, utr_reference
    FROM payment_sync_events
    WHERE utr_reference = ? OR payment_id = ?
    LIMIT 1
  `).bind(utr, paymentId).first();

  if (duplicate) {
    if (duplicate.payment_id === paymentId && duplicate.utr_reference === utr) {
      return json({ ok: true, duplicate: true, paymentId, status: "approved" });
    }
    return json({ ok: false, error: "This UTR or SouGo order has already been used." }, 409);
  }

  const receipt = makeReceipt();
  const insert = env.DB.prepare(`
    INSERT INTO payment_sync_events
      (utr_reference, payment_id, amount_paise, paid_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(utr, paymentId, amountPaise, receivedAt, now);

  const update = env.DB.prepare(`
    UPDATE payments
    SET status = 'approved',
        utr = ?,
        receipt_number = ?,
        admin_note = 'Automatically matched by SouGo Pay Sync using PhonePe notification reference and UTR.',
        verified_at = ?,
        updated_at = ?
    WHERE payment_id = ?
      AND amount_paise = ?
      AND status IN ('pending', 'created', 'pending_verification')
  `).bind(utr, receipt, now, now, paymentId, amountPaise);

  let results;
  try {
    results = await env.DB.batch([insert, update]);
  } catch (error) {
    const raced = await env.DB.prepare(
      "SELECT payment_id, utr_reference FROM payment_sync_events WHERE utr_reference = ? OR payment_id = ? LIMIT 1"
    ).bind(utr, paymentId).first();
    if (raced?.payment_id === paymentId && raced?.utr_reference === utr) {
      return json({ ok: true, duplicate: true, paymentId, status: "approved" });
    }
    return json({ ok: false, error: "Transaction was already processed or could not be recorded." }, 409);
  }

  if (!results?.[1]?.meta?.changes) {
    await env.DB.prepare(
      "DELETE FROM payment_sync_events WHERE utr_reference = ? AND payment_id = ?"
    ).bind(utr, paymentId).run();
    return json({ ok: false, error: "SouGo order changed before approval. No automatic confirmation was issued." }, 409);
  }

  await env.DB.prepare(`
    INSERT INTO payment_audit_logs (payment_id, action, actor, details, created_at)
    VALUES (?, 'payment_auto_approved', 'sougo_pay_sync', ?, ?)
  `).bind(paymentId, "PhonePe notification matched exact SouGo reference, amount and UTR.", now).run();

  return json({ ok: true, paymentId, status: "approved", receiptNumber: receipt });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/api/health") {
      return json({ ok: true, service: "SouGo Pay Sync", status: "online" });
    }
    if (request.method === "POST" && url.pathname === "/api/sync/notification") {
      try {
        return await handleNotification(request, env);
      } catch (error) {
        console.error("SouGo Pay Sync error:", error?.message || "Unknown error");
        return json({ ok: false, error: "Internal sync error." }, 500);
      }
    }
    return json({ ok: false, error: "Not found." }, 404);
  }
};
