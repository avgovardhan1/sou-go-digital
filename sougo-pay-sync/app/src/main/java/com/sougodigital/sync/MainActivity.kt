package com.sougodigital.sync

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("sougo_sync", MODE_PRIVATE) }
    private lateinit var url: EditText
    private lateinit var token: EditText
    private lateinit var status: TextView

    private val navy = Color.rgb(13, 24, 48)
    private val ink = Color.rgb(23, 35, 57)
    private val muted = Color.rgb(105, 119, 140)
    private val teal = Color.rgb(23, 190, 164)
    private val pale = Color.rgb(239, 247, 248)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = navy
        window.navigationBarColor = navy
        window.decorView.systemUiVisibility = 0

        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(246, 248, 251))
        }
        val hero = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(28), dp(24), dp(30))
            background = rounded(navy, 0, 0, 28, 28)
        }
        val brandRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val mark = TextView(this).apply {
            text = "S"
            textSize = 25f
            setTextColor(navy)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            background = rounded(teal, 18, 18, 18, 18)
        }
        brandRow.addView(mark, LinearLayout.LayoutParams(dp(52), dp(52)))
        val brandText = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(13), 0, 0, 0)
        }
        brandText.addView(text("SOUGO DIGITAL", 11f, teal, true))
        brandText.addView(text("Pay Sync", 22f, Color.WHITE, true))
        brandRow.addView(brandText)
        hero.addView(brandRow)
        hero.addView(text("Payment alerts.\nMatched securely.", 27f, Color.WHITE, true).apply {
            setPadding(0, dp(27), 0, dp(8))
        })
        hero.addView(text("Automatically match eligible PhonePe payment notifications with your SouGo orders.", 14f, Color.rgb(197, 209, 224), false))
        page.addView(hero)

        val scroll = ScrollView(this).apply { isFillViewport = true }
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(20), dp(20), dp(28))
        }
        content.addView(sectionTitle("Connection"))
        val connection = card()
        connection.addView(fieldLabel("Worker endpoint"))
        url = EditText(this).apply {
            hint = "https://your-worker.workers.dev"
            textSize = 14f
            setSingleLine(true)
            setText(prefs.getString("worker_url", "https://sougo-pay-sync.avgovardhanreddy2002.workers.dev"))
            setTextColor(ink)
            setHintTextColor(muted)
            background = rounded(Color.rgb(247, 249, 252), 12, 12, 12, 12)
            setPadding(dp(13), dp(13), dp(13), dp(13))
        }
        connection.addView(url, matchWrap())
        connection.addView(fieldLabel("Private sync token").apply { setPadding(0, dp(16), 0, dp(7)) })
        token = EditText(this).apply {
            hint = "Paste your Cloudflare SYNC_TOKEN"
            textSize = 14f
            setSingleLine(true)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setText(SecureTokenStore.read(this@MainActivity) ?: "")
            setTextColor(ink)
            setHintTextColor(muted)
            background = rounded(Color.rgb(247, 249, 252), 12, 12, 12, 12)
            setPadding(dp(13), dp(13), dp(13), dp(13))
        }
        connection.addView(token, matchWrap())
        val save = Button(this).apply {
            text = "Save secure connection"
            isAllCaps = false
            textSize = 15f
            setTextColor(Color.WHITE)
            background = rounded(navy, 14, 14, 14, 14)
            setOnClickListener {
                val cleanUrl = url.text.toString().trim().trimEnd('/')
                val secret = token.text.toString().trim()
                if (!cleanUrl.startsWith("https://") || secret.length < 32) {
                    status.text = "Check the HTTPS endpoint and token. The token must be at least 32 characters."
                    status.setTextColor(Color.rgb(184, 75, 65))
                } else {
                    prefs.edit().putString("worker_url", cleanUrl).apply()
                    SecureTokenStore.save(this@MainActivity, secret)
                    token.setText("")
                    status.text = "Connection settings saved. Your token is encrypted on this device."
                    status.setTextColor(Color.rgb(24, 135, 111))
                }
            }
        }
        val saveLp = LinearLayout.LayoutParams(-1, dp(52)).apply { topMargin = dp(18) }
        connection.addView(save, saveLp)
        status = text("Your sync token is protected with Android Keystore encryption.", 13f, muted, false).apply {
            setPadding(0, dp(12), 0, 0)
        }
        connection.addView(status)
        content.addView(connection)

        content.addView(sectionTitle("Phone permissions"))
        val access = card()
        access.addView(text("Notification access", 17f, ink, true))
        access.addView(text("Allow SouGo Pay Sync to inspect PhonePe notifications for an exact order reference, amount and UTR.", 13f, muted, false).apply {
            setPadding(0, dp(7), 0, dp(14))
        })
        val permissionButton = Button(this).apply {
            text = "Open notification settings"
            isAllCaps = false
            setTextColor(navy)
            background = rounded(pale, 14, 14, 14, 14)
            setOnClickListener { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        }
        access.addView(permissionButton, LinearLayout.LayoutParams(-1, dp(50)))
        content.addView(access)

        content.addView(sectionTitle("Privacy & protection"))
        val privacy = card()
        privacy.addView(text("✓  PhonePe notifications only", 14f, ink, true))
        privacy.addView(text("✓  Exact order ID + amount + UTR required", 14f, ink, true).apply { setPadding(0, dp(10), 0, 0) })
        privacy.addView(text("✓  HTTPS connection and encrypted token storage", 14f, ink, true).apply { setPadding(0, dp(10), 0, 0) })
        privacy.addView(text("Raw notification text, names and phone numbers are not sent to the Worker. A notification without all required payment fields is ignored.", 12f, muted, false).apply {
            setPadding(0, dp(14), 0, 0)
        })
        content.addView(privacy)
        content.addView(text("SouGo Pay Sync  •  Private payment matching", 11f, muted, false).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(22), 0, 0)
        })

        scroll.addView(content)
        page.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(page)
    }

    private fun sectionTitle(value: String) = text(value, 16f, ink, true).apply {
        setPadding(dp(2), dp(22), 0, dp(10))
    }

    private fun fieldLabel(value: String) = text(value, 13f, muted, true).apply {
        setPadding(0, 0, 0, dp(7))
    }

    private fun text(value: String, size: Float, color: Int, bold: Boolean) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(17), dp(17), dp(17), dp(17))
        background = rounded(Color.WHITE, 18, 18, 18, 18)
        elevation = dp(2).toFloat()
        val lp = LinearLayout.LayoutParams(-1, -2)
        lp.bottomMargin = dp(2)
    }

    private fun rounded(color: Int, tl: Int, tr: Int, br: Int, bl: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadii = floatArrayOf(dp(tl).toFloat(), dp(tl).toFloat(), dp(tr).toFloat(), dp(tr).toFloat(),
            dp(br).toFloat(), dp(br).toFloat(), dp(bl).toFloat(), dp(bl).toFloat())
    }

    private fun matchWrap() = LinearLayout.LayoutParams(-1, -2)
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
