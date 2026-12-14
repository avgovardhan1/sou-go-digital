package com.sougodigital.sync

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("sougo_sync", MODE_PRIVATE) }
    private val navy = Color.rgb(10, 18, 36)
    private val panel = Color.rgb(20, 31, 54)
    private val teal = Color.rgb(35, 211, 181)
    private val ink = Color.rgb(24, 35, 55)
    private val muted = Color.rgb(119, 133, 153)
    private val pageBg = Color.rgb(244, 247, 251)
    private lateinit var root: LinearLayout
    private lateinit var content: LinearLayout
    private lateinit var connectionStatus: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = navy
        window.navigationBarColor = navy
        render()
    }

    private fun render() {
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(pageBg)
        }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(18), dp(18), dp(28))
        }

        content.addView(header())
        content.addView(sectionLabel("PAYMENT OVERVIEW"))
        content.addView(metrics())
        content.addView(bankCard())
        content.addView(reconciliationCard())
        content.addView(recentCard())
        content.addView(quickActions())
        content.addView(footer())

        scroll.addView(content)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(bottomBar())
        setContentView(root)
    }

    private fun header() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(20), dp(22), dp(20), dp(22))
        background = rounded(navy, 24)
        val top = LinearLayout(this@MainActivity).apply { gravity = Gravity.CENTER_VERTICAL }
        val logo = TextView(this@MainActivity).apply {
            text = "S"; textSize = 22f; typeface = Typeface.DEFAULT_BOLD
            setTextColor(navy); gravity = Gravity.CENTER
            background = rounded(teal, 15)
        }
        top.addView(logo, LinearLayout.LayoutParams(dp(44), dp(44)))
        val brand = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(11), 0, 0, 0)
        }
        brand.addView(label("SOUGO DIGITAL", 10f, teal, true))
        brand.addView(label("Vault", 23f, Color.WHITE, true))
        top.addView(brand, LinearLayout.LayoutParams(0, -2, 1f))
        val state = TextView(this@MainActivity).apply {
            text = "PRIVATE"; textSize = 9f; letterSpacing = 1.2f
            setTextColor(teal); setPadding(dp(10), dp(7), dp(10), dp(7))
            background = rounded(Color.rgb(30, 65, 73), 20)
        }
        top.addView(state)
        addView(top)
        addView(label("Your payment command centre", 22f, Color.WHITE, true).apply {
            setPadding(0, dp(22), 0, dp(5))
        })
        addView(label("Track collections, reconcile orders and keep every payment accounted for.", 13f, Color.rgb(190, 202, 220), false))
    }

    private fun metrics() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        val items = listOf(
            Triple("COLLECTED TODAY", "—", "Awaiting bank feed"),
            Triple("TO RECONCILE", "—", "Pending feed")
        )
        items.forEachIndexed { index, item ->
            val box = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(14), dp(15), dp(12), dp(15))
                background = rounded(Color.WHITE, 18)
                elevation = dp(1).toFloat()
                addView(label(item.first, 9f, muted, true))
                addView(label(item.second, 27f, ink, true).apply { setPadding(0, dp(8), 0, dp(3)) })
                addView(label(item.third, 10f, muted, false))
            }
            val lp = LinearLayout.LayoutParams(0, -2, 1f)
            if (index == 0) lp.marginEnd = dp(8) else lp.marginStart = dp(8)
            addView(box, lp)
        }
    }.also { it.setPadding(0, dp(10), 0, dp(5)) }

    private fun bankCard() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(17), dp(17), dp(17), dp(17))
        background = rounded(Color.WHITE, 19)
        elevation = dp(1).toFloat()
        val row = LinearLayout(this@MainActivity).apply { gravity = Gravity.CENTER_VERTICAL }
        val icon = label("₹", 21f, teal, true).apply {
            gravity = Gravity.CENTER; background = rounded(navy, 13)
        }
        row.addView(icon, LinearLayout.LayoutParams(dp(44), dp(44)))
        val titles = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL; setPadding(dp(12), 0, 0, 0)
        }
        titles.addView(label("BANK CONNECTION", 9f, muted, true))
        titles.addView(label("SBI account", 17f, ink, true).apply { setPadding(0, dp(3), 0, 0) })
        row.addView(titles, LinearLayout.LayoutParams(0, -2, 1f))
        val badge = label("NOT LINKED", 9f, Color.rgb(174, 111, 34), true).apply {
            setPadding(dp(9), dp(7), dp(9), dp(7)); background = rounded(Color.rgb(255, 245, 226), 18)
        }
        row.addView(badge)
        addView(row)
        addView(label("Connect an authorised transaction feed to import real bank credits. SouGo Vault never asks for your SBI password, PIN or OTP.", 12f, muted, false).apply {
            setPadding(0, dp(14), 0, dp(14))
        })
        val connect = actionButton("Explore secure bank connection", navy, Color.WHITE) {
            AlertDialog.Builder(this@MainActivity)
                .setTitle("Secure bank connection")
                .setMessage("Direct SBI transaction access is not a public app API. SouGo Vault needs an eligible, authorised Account Aggregator / bank-data partner and your explicit consent. No bank credentials are collected here.\n\nUntil that integration is approved and configured, bank balances and credits remain unavailable.")
                .setPositiveButton("Got it", null)
                .show()
        }
        addView(connect, LinearLayout.LayoutParams(-1, dp(48)))
    }.apply { setMargins(top = 8, bottom = 8) }

    private fun reconciliationCard() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(17), dp(17), dp(17), dp(17))
        background = rounded(panel, 19)
        addView(label("AUTOMATIC RECONCILIATION", 9f, teal, true))
        addView(label("Every credit. The right order.", 19f, Color.WHITE, true).apply { setPadding(0, dp(8), 0, dp(5)) })
        addView(label("SouGo will compare verified bank credits against pending orders using exact amount, UTR and transaction time.", 12f, Color.rgb(188, 199, 216), false))
        val line = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL
            setPadding(0, dp(16), 0, 0)
        }
        val dot = TextView(this@MainActivity).apply {
            text = " "; background = rounded(Color.rgb(232, 166, 67), 20)
        }
        line.addView(dot, LinearLayout.LayoutParams(dp(8), dp(8)))
        line.addView(label("  Waiting for authorised bank feed", 11f, Color.rgb(226, 211, 180), true))
        addView(line)
    }.apply { setMargins(top = 8, bottom = 8) }

    private fun recentCard() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(17), dp(17), dp(17), dp(17))
        background = rounded(Color.WHITE, 19)
        addView(label("RECENT ACTIVITY", 10f, muted, true))
        addView(label("Nothing imported yet", 16f, ink, true).apply { setPadding(0, dp(13), 0, dp(4)) })
        addView(label("Once a verified bank feed is connected, incoming credits and their SouGo order matches will appear here.", 12f, muted, false))
    }.apply { setMargins(top = 8, bottom = 8) }

    private fun quickActions() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(sectionLabel("TOOLS"))
        addView(actionButton("Payment settings", Color.WHITE, ink) { showConnectionSettings() })
        addView(actionButton("Notification access", Color.WHITE, ink) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }.apply { setMargins(top = 8) })
    }

    private fun footer() = label("SouGo Vault  •  Private payment management", 10f, muted, false).apply {
        gravity = Gravity.CENTER
        setPadding(0, dp(22), 0, 0)
    }

    private fun bottomBar() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        setPadding(dp(10), dp(10), dp(10), dp(10))
        setBackgroundColor(Color.WHITE)
        addView(navItem("⌂", "Overview", true), LinearLayout.LayoutParams(0, dp(48), 1f))
        addView(navItem("⇄", "Payments", false), LinearLayout.LayoutParams(0, dp(48), 1f))
        addView(navItem("⚙", "Settings", false), LinearLayout.LayoutParams(0, dp(48), 1f))
    }

    private fun navItem(symbol: String, name: String, active: Boolean) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
        addView(label(symbol, 19f, if (active) Color.rgb(15, 153, 132) else muted, true))
        addView(label(name, 9f, if (active) Color.rgb(15, 153, 132) else muted, active))
        setOnClickListener {
            when (name) {
                "Settings" -> showConnectionSettings()
                "Payments" -> AlertDialog.Builder(this@MainActivity)
                    .setTitle("Payments")
                    .setMessage("Payment history will appear here after a verified bank transaction feed is connected. No sample or fabricated transactions are shown.")
                    .setPositiveButton("OK", null).show()
                else -> Toast.makeText(this@MainActivity, "Overview", Toast.LENGTH_SHORT).show()
            }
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
            .setTitle("Payment connection")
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
                }
            }.show()
    }

    private fun sectionLabel(value: String) = label(value, 10f, muted, true).apply {
        setPadding(dp(2), dp(18), 0, dp(8)); letterSpacing = 1.1f
    }

    private fun actionButton(text: String, bg: Int, fg: Int, action: () -> Unit) = Button(this).apply {
        this.text = text; isAllCaps = false; textSize = 13f
        setTextColor(fg); background = rounded(bg, 13)
        setOnClickListener { action() }
    }

    private fun label(value: String, size: Float, color: Int, bold: Boolean) = TextView(this).apply {
        text = value; textSize = size; setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply {
        setColor(color); cornerRadius = dp(radius).toFloat()
    }

    private fun LinearLayout.setMargins(top: Int = 0, bottom: Int = 0) {
        val p = layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(-1, -2)
        p.topMargin = dp(top); p.bottomMargin = dp(bottom); layoutParams = p
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
