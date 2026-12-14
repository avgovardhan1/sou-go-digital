package com.sougodigital.sync

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class PhonePeNotificationListener : NotificationListenerService() {
    private val executor = Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("sougo_sync", MODE_PRIVATE) }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName != PHONEPE_PACKAGE) return

        val extras = sbn.notification.extras
        val parts = mutableListOf<String>()
        listOf(
            Notification.EXTRA_TITLE,
            Notification.EXTRA_TEXT,
            Notification.EXTRA_BIG_TEXT,
            Notification.EXTRA_SUB_TEXT
        ).forEach { key -> extras.getCharSequence(key)?.toString()?.let(parts::add) }
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach { parts.add(it.toString()) }
        val text = parts.joinToString(" ").replace(Regex("\\s+"), " ").trim()
        if (text.isBlank() || !INCOMING.containsMatchIn(text)) return

        val paymentId = PAYMENT_ID.find(text)?.value?.uppercase() ?: return
        val amountText = AMOUNT.find(text)?.groupValues?.getOrNull(1) ?: return
        val utr = UTR.find(text)?.groupValues?.getOrNull(1)?.uppercase() ?: return
        val amountPaise = amountText.replace(",", "").toBigDecimalOrNull()
            ?.longValueExactOrNull() ?: return
        if (amountPaise <= 0) return

        val workerUrl = prefs.getString("worker_url", "")?.trimEnd('/') ?: return
        val syncToken = SecureTokenStore.read(this) ?: return
        if (!workerUrl.startsWith("https://")) return

        val body = JSONObject().apply {
            put("paymentId", paymentId)
            put("amountPaise", amountPaise)
            put("utr", utr)
            put("sourcePackage", PHONEPE_PACKAGE)
            put("receivedAt", System.currentTimeMillis() / 1000)
        }.toString()

        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$workerUrl/api/sync/notification").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10000
                    readTimeout = 10000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $syncToken")
                }
                connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
                stream?.use { it.readBytes() }
            } catch (_: Exception) {
                // Fail closed. The notification is not treated as a successful payment.
            } finally {
                connection?.disconnect()
            }
        }
    }

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }

    private fun java.math.BigDecimal.longValueExactOrNull(): Long? =
        try { movePointRight(2).longValueExact() } catch (_: ArithmeticException) { null }

    companion object {
        private const val PHONEPE_PACKAGE = "com.phonepe.app"
        private val INCOMING = Regex("(?i)\\b(received|credited|received from|money received)\\b")
        private val PAYMENT_ID = Regex("(?i)\\bSG[A-Z0-9]{18,40}\\b")
        private val AMOUNT = Regex("(?:₹\\s*|INR\\s*|Rs\\.?\\s*)([0-9,]+(?:\\.[0-9]{1,2})?)", RegexOption.IGNORE_CASE)
        private val UTR = Regex("(?i)(?:UTR(?:\\s*(?:no\\.?|number))?|UPI\\s*(?:ref(?:erence)?(?:\\s*no\\.?)?|txn)|transaction\\s*(?:id|ref(?:erence)?))\\s*[:#-]?\\s*([A-Z0-9]{8,24})")
    }
}
