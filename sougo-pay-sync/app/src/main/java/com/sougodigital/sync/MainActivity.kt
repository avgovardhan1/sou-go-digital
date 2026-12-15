package com.sougodigital.sync

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import com.google.zxing.integration.android.IntentIntegrator

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("sougo_sync", MODE_PRIVATE) }
    private val purple = Color.rgb(60, 52, 137)
    private val deep = Color.rgb(25, 22, 65)
    private val ink = Color.rgb(28, 26, 57)
    private val coral = Color.rgb(240, 153, 123)
    private val lavender = Color.rgb(241, 239, 251)
    private val canvas = Color.rgb(247, 247, 251)
    private val muted = Color.rgb(124, 122, 148)
    private val white = Color.WHITE
    private var currentTab = "Home"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = canvas
        window.navigationBarColor = white
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        renderScreen("Home")
    }

    override fun onResume() {
        super.onResume()
        // Refresh the current screen when the user returns from Android settings.
        if (prefs.getBoolean("refresh_on_resume", false)) {
            prefs.edit().putBoolean("refresh_on_resume", false).apply()
            renderScreen(currentTab)
        }
    }

    private fun renderScreen(tab: String) {
        currentTab = tab
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(canvas)
        }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(14), dp(20), dp(24))
        }
        page.addView(topBar())
        when (tab) {
            "Home" -> buildHome(page)
            "Payments" -> buildPayments(page)
            "Reconcile" -> buildReconcile(page)
            "Reports" -> buildReports(page)
            "Settings" -> buildSettings(page)
        }
        scroll.addView(page)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(bottomNav(tab))
        setContentView(root)
    }

    private fun topBar() = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        setPadding(0, dp(5), 0, dp(22))
        addView(logoMark(42), LinearLayout.LayoutParams(dp(42), dp(42)))
        val titles = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(11), 0, 0, 0)
            addView(label("SouGo Vault", 18f, ink, true))
            addView(label("PAYMENT MANAGEMENT", 8f, muted, true).apply {
                letterSpacing = .13f
                setPadding(0, dp(3), 0, 0)
            })
        }
        addView(titles, LinearLayout.LayoutParams(0, -2, 1f))
        addView(label("●  PRIVATE", 9f, purple, true).apply {
            background = rounded(lavender, 30)
            setPadding(dp(11), dp(8), dp(11), dp(8))
        })
    }

    private fun buildHome(page: LinearLayout) {
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = gradientCard()
            setPadding(dp(20), dp(21), dp(20), dp(20))
            addView(label("YOUR PAYMENT SPACE", 9f, Color.rgb(219, 213, 255), true).apply { letterSpacing = .15f })
            addView(label("Payments,\nunder control.", 29f, white, true).apply {
                setPadding(0, dp(13), 0, dp(8))
            })
            addView(label("Monitor collections, scan UPI QR codes and reconcile verified SouGo orders.", 12f, Color.rgb(224, 221, 245), false))
            addView(primaryButton("Scan & Pay  〈QR〉") { startQrScanner() }, LinearLayout.LayoutParams(-1, dp(49)).apply { topMargin = dp(19) })
        })
        page.addView(sectionHeading("OVERVIEW", "Your payment position"))
        val metrics = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        metrics.addView(metricCard("COLLECTIONS TODAY", "—", "Verified records only"), LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(6) })
        metrics.addView(metricCard("NEEDS MATCHING", "—", "Awaiting verified feed"), LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(6) })
        page.addView(metrics)
        page.addView(sectionHeading("AUTOMATION", "Connection health"))
        page.addView(infoCard(
            "PHONEPE NOTIFICATION ACCESS",
            if (notificationAccessEnabled()) "Enabled on this device" else "Permission not enabled",
            if (notificationAccessEnabled()) "Android allows SouGo Vault to receive supported PhonePe notifications." else "Enable access in Android settings to let the app receive supported PhonePe notifications.",
            if (notificationAccessEnabled()) "OPEN SETTINGS" else "ENABLE ACCESS"
        ) { openNotificationSettings() })
        page.addView(infoCard(
            "PAYMENT SYNC SERVICE",
            "Configuration required",
            "Connect the secure SouGo sync endpoint and token in Settings. A successful permission grant alone does not confirm payment sync.",
            "CONFIGURE"
        ) { renderScreen("Settings") })
        page.addView(sectionHeading("SHORTCUTS", "Move faster"))
        page.addView(actionRow("Scan a UPI QR code", "Scan") { startQrScanner() })
        page.addView(actionRow("Review payment records", "Payments") { renderScreen("Payments") })
        page.addView(actionRow("Open reconciliation", "Reconcile") { renderScreen("Reconcile") })
        page.addView(footer())
    }

    private fun buildPayments(page: LinearLayout) {
        page.addView(screenTitle("Payments", "Your transaction workspace"))
        page.addView(primaryButton("Scan a UPI QR code") { startQrScanner() }, LinearLayout.LayoutParams(-1, dp(50)))
        page.addView(sectionHeading("TRANSACTION HISTORY", "Recent payments"))
        page.addView(emptyState("No verified transactions yet", "Verified payment records will appear here when the SouGo sync service receives and confirms them."))
        page.addView(noteCard("Payment safety", "A UPI app's success screen or return result is not proof of settlement. Payment status must be confirmed by a trusted bank or payment record before marking an order paid."))
    }

    private fun buildReconcile(page: LinearLayout) {
        page.addView(screenTitle("Reconcile", "Match credits to SouGo orders"))
        page.addView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(deep, 20)
            setPadding(dp(18), dp(18), dp(18), dp(18))
            addView(label("SMART MATCHING", 9f, coral, true).apply { letterSpacing = .15f })
            addView(label("Exact match.\nClear records.", 23f, white, true).apply { setPadding(0, dp(9), 0, dp(7)) })
            addView(label("Reconciliation requires a trusted transaction record with a matching UTR, amount and SouGo order reference.", 11f, Color.rgb(218, 215, 239), false))
        })
        page.addView(sectionHeading("QUEUE", "Items to review"))
        page.addView(emptyState("Nothing to reconcile", "Unmatched transactions and exceptions will be listed here after a supported transaction feed is connected."))
        page.addView(noteCard("Automatic approval safeguards", "The app must never approve a payment from amount and time alone. Exact order reference, amount, UTR, expiry and duplicate checks are required."))
    }

    private fun buildReports(page: LinearLayout) {
        page.addView(screenTitle("Reports", "Understand your collections"))
        page.addView(sectionHeading("ANALYTICS", "Collection insights"))
        page.addView(emptyState("Reports are not available yet", "Daily, weekly and monthly totals will be calculated from verified payment records. No sample figures are shown."))
        page.addView(actionRow("View payment history", "Payments") { renderScreen("Payments") })
        page.addView(noteCard("Coming next", "Verified collection trends, reconciliation success rate, pending exceptions and downloadable CSV reports."))
    }

    private fun buildSettings(page: LinearLayout) {
        page.addView(screenTitle("Settings", "Connections and security"))
        page.addView(infoCard(
            "NOTIFICATION ACCESS",
            if (notificationAccessEnabled()) "Enabled" else "Not enabled",
            "Permission status is read from Android. SouGo Vault cannot enable this permission automatically.",
            if (notificationAccessEnabled()) "MANAGE" else "ENABLE"
        ) { openNotificationSettings() })
        page.addView(infoCard(
            "SOU GO PAY SYNC",
            if (prefs.getString("worker_url", "").orEmpty().startsWith("https://") && SecureTokenStore.read(this) != null) "Connection details saved" else "Needs configuration",
            "The private token is stored using the app's encrypted token store.",
            "CONFIGURE"
        ) { showConnectionSettings() })
        page.addView(infoCard(
            "APP SECURITY",
            "Device-protected storage",
            "Sensitive sync credentials are stored encrypted. UPI PINs and bank passwords are never requested by this app.",
            "ABOUT"
        ) { noteDialog("Security", "SouGo Vault hands UPI payments to an installed UPI app. Your UPI PIN stays inside that authorised app.") })
        page.addView(sectionHeading("PREFERENCES", "App controls"))
        page.addView(actionRow("Notification listener settings", "Android") { openNotificationSettings() })
        page.addView(actionRow("Payment sync configuration", "Secure") { showConnectionSettings() })
    }

    private fun screenTitle(title: String, subtitle: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, dp(5), 0, dp(17))
        addView(label(title, 27f, ink, true))
        addView(label(subtitle, 12f, muted, false).apply { setPadding(0, dp(5), 0, 0) })
    }

    private fun sectionHeading(kicker: String, title: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, dp(22), 0, dp(11))
        addView(label(kicker, 8f, purple, true).apply { letterSpacing = .14f })
        addView(label(title, 17f, ink, true).apply { setPadding(0, dp(4), 0, 0) })
    }

    private fun metricCard(title: String, value: String, note: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(white, 18, Color.rgb(233, 231, 243))
        setPadding(dp(14), dp(15), dp(12), dp(15))
        addView(label(title, 8f, muted, true))
        addView(label(value, 29f, ink, true).apply { setPadding(0, dp(9), 0, dp(2)) })
        addView(label(note, 9f, muted, false))
    }

    private fun infoCard(title: String, status: String, description: String, action: String, click: () -> Unit) =
        LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = rounded(white, 18, Color.rgb(233, 231, 243))
            setPadding(dp(16), dp(16), dp(16), dp(15))
            addView(label(title, 8f, muted, true).apply { letterSpacing = .1f })
            addView(label(status, 16f, ink, true).apply { setPadding(0, dp(6), 0, dp(5)) })
            addView(label(description, 11f, muted, false))
            addView(TextView(this@MainActivity).apply {
                text = action + "   ›"
                textSize = 10f
                typeface = Typeface.DEFAULT_BOLD
                setTextColor(purple)
                setPadding(0, dp(13), 0, 0)
                setOnClickListener { click() }
            })
        }.apply { setMargins(bottom = 10) }

    private fun emptyState(title: String, description: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        background = rounded(white, 18, Color.rgb(233, 231, 243))
        setPadding(dp(20), dp(26), dp(20), dp(26))
        addView(label("◈", 27f, purple, true).apply { gravity = Gravity.CENTER })
        addView(label(title, 15f, ink, true).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(10), 0, dp(5))
        })
        addView(label(description, 11f, muted, false).apply { gravity = Gravity.CENTER })
    }.apply { setMargins(bottom = 12) }

    private fun noteCard(title: String, body: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(lavender, 16)
        setPadding(dp(16), dp(15), dp(16), dp(15))
        addView(label(title, 12f, purple, true))
        addView(label(body, 11f, ink, false).apply { setPadding(0, dp(6), 0, 0) })
    }.apply { setMargins(top = 10) }

    private fun actionRow(title: String, tag: String, click: () -> Unit) = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        background = rounded(white, 15, Color.rgb(233, 231, 243))
        setPadding(dp(15), dp(15), dp(15), dp(15))
        addView(label(title, 12f, ink, true), LinearLayout.LayoutParams(0, -2, 1f))
        addView(label(tag + "  ›", 10f, purple, true))
        setOnClickListener { click() }
    }.apply { setMargins(bottom = 8) }

    private fun bottomNav(selected: String) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        setBackgroundColor(white)
        elevation = dp(12).toFloat()
        setPadding(dp(3), dp(7), dp(3), dp(8))
        val items = listOf(
            Triple("⌂", "Home", "Home"),
            Triple("▤", "Payments", "Payments"),
            Triple("⇄", "Reconcile", "Reconcile"),
            Triple("▥", "Reports", "Reports"),
            Triple("⚙", "Settings", "Settings")
        )
        items.forEach { item ->
            val active = item.second == selected
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                setPadding(0, dp(3), 0, dp(3))
                addView(label(item.first, 18f, if (active) purple else muted, true).apply { gravity = Gravity.CENTER })
                addView(label(item.second, 8f, if (active) purple else muted, active).apply { gravity = Gravity.CENTER })
                setOnClickListener { renderScreen(item.second) }
            }, LinearLayout.LayoutParams(0, dp(49), 1f))
        }
    }

    private fun startQrScanner() {
        try {
            IntentIntegrator(this)
                .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
                .setPrompt("Scan a UPI payment QR code")
                .setBeepEnabled(false)
                .setOrientationLocked(false)
                .initiateScan()
        } catch (_: Exception) {
            Toast.makeText(this, "QR scanner could not be opened. Check camera availability.", Toast.LENGTH_LONG).show()
        }
    }

    @Deprecated("Deprecated in Android API; retained for ZXing scanner result compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        val result = IntentIntegrator.parseActivityResult(requestCode, resultCode, data) ?: return
        val contents = result.contents ?: return
        handleScannedQr(contents)
    }

    private fun handleScannedQr(contents: String) {
        val uri = try { Uri.parse(contents) } catch (_: Exception) { null }
        if (uri == null || !uri.scheme.equals("upi", true) || !uri.host.equals("pay", true)) {
            noteDialog("Unsupported QR code", "This scanner currently accepts UPI payment QR codes only. No payment has been initiated.")
            return
        }
        val payee = uri.getQueryParameter("pa")?.trim().orEmpty()
        val name = uri.getQueryParameter("pn")?.trim().orEmpty().ifBlank { "UPI recipient" }
        val amount = uri.getQueryParameter("am")?.trim().orEmpty()
        val currency = uri.getQueryParameter("cu")?.trim().orEmpty().ifBlank { "INR" }
        if (payee.isBlank() || !payee.contains("@") || currency != "INR") {
            noteDialog("Invalid UPI QR", "The QR code is missing a valid UPI ID or uses an unsupported currency.")
            return
        }
        val amountValue = amount.toBigDecimalOrNull()
        if (amount.isNotBlank() && (amountValue == null || amountValue <= java.math.BigDecimal.ZERO)) {
            noteDialog("Invalid amount", "The QR code contains an invalid amount.")
            return
        }
        val details = buildString {
            append("Payee: ").append(name).append("\nUPI ID: ").append(payee)
            if (amount.isNotBlank()) append("\nAmount: ₹").append(amount)
            else append("\nAmount: Entered in your UPI app")
            append("\n\nSouGo Vault will open your UPI app. Review the details and authorise payment there.")
        }
        AlertDialog.Builder(this)
            .setTitle("Review UPI payment")
            .setMessage(details)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Continue to UPI app") { _, _ -> launchUpi(uri) }
            .show()
    }

    private fun launchUpi(uri: Uri) {
        val intent = Intent(Intent.ACTION_VIEW, uri)
        try {
            startActivity(Intent.createChooser(intent, "Pay securely with"))
        } catch (_: Exception) {
            noteDialog("No UPI app found", "Install or enable a UPI app such as PhonePe, then scan the QR code again.")
        }
    }

    private fun notificationAccessEnabled(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        return enabled.split(":").any { it.equals(componentName.flattenToString(), true) }
    }

    private fun openNotificationSettings() {
        prefs.edit().putBoolean("refresh_on_resume", true).apply()
        try {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        } catch (_: Exception) {
            startActivity(Intent(Settings.ACTION_SETTINGS))
        }
    }

    private fun showConnectionSettings() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
        }
        val endpoint = EditText(this).apply {
            hint = "https://your-worker.workers.dev"
            setSingleLine(true)
            setText(prefs.getString("worker_url", "https://sougo-pay-sync.avgovardhanreddy2002.workers.dev"))
        }
        val secret = EditText(this).apply {
            hint = "Private sync token"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setSingleLine(true)
        }
        box.addView(label("SouGo sync endpoint", 12f, muted, true))
        box.addView(endpoint)
        box.addView(label("Private token", 12f, muted, true))
        box.addView(secret)
        AlertDialog.Builder(this)
            .setTitle("Payment sync connection")
            .setView(box)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save securely") { _, _ ->
                val url = endpoint.text.toString().trim().trimEnd('/')
                val token = secret.text.toString().trim()
                if (!url.startsWith("https://") || token.length < 32) {
                    Toast.makeText(this, "Check the HTTPS URL and private token.", Toast.LENGTH_LONG).show()
                } else {
                    prefs.edit().putString("worker_url", url).apply()
                    SecureTokenStore.save(this, token)
                    Toast.makeText(this, "Connection saved securely on this device.", Toast.LENGTH_LONG).show()
                    renderScreen("Settings")
                }
            }.show()
    }

    private fun noteDialog(title: String, body: String) {
        AlertDialog.Builder(this).setTitle(title).setMessage(body).setPositiveButton("OK", null).show()
    }

    private fun primaryButton(text: String, action: () -> Unit) = Button(this).apply {
        this.text = text
        isAllCaps = false
        textSize = 13f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(white)
        background = rounded(coral, 14)
        setOnClickListener { action() }
    }

    private fun footer() = label("SOUGO DIGITAL  •  PRIVATE PAYMENT VAULT", 8f, muted, true).apply {
        gravity = Gravity.CENTER
        letterSpacing = .1f
        setPadding(0, dp(24), 0, dp(8))
    }

    private fun gradientCard() = GradientDrawable(
        GradientDrawable.Orientation.TL_BR,
        intArrayOf(Color.rgb(78, 66, 165), Color.rgb(42, 35, 105), deep)
    ).apply { cornerRadius = dp(23).toFloat() }

    private fun logoMark(size: Int) = FrameLayout(this).apply {
        background = rounded(purple, 14)
        addView(label("SG", size * .39f, white, true).apply { gravity = Gravity.CENTER },
            FrameLayout.LayoutParams(-1, -1))
        addView(View(this@MainActivity).apply { background = rounded(coral, 8) },
            FrameLayout.LayoutParams(dp(8), dp(8), Gravity.RIGHT or Gravity.TOP).apply {
                rightMargin = dp(3); topMargin = dp(3)
            })
    }

    private fun label(value: String, size: Float, color: Int, bold: Boolean) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun rounded(color: Int, radius: Int, stroke: Int? = null) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(radius).toFloat()
        if (stroke != null) setStroke(dp(1), stroke)
    }

    private fun LinearLayout.setMargins(top: Int = 0, bottom: Int = 0) {
        val p = layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(-1, -2)
        p.topMargin = dp(top)
        p.bottomMargin = dp(bottom)
        layoutParams = p
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
