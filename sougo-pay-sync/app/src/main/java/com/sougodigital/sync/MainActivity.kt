package com.sougodigital.sync

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("sougo_sync", MODE_PRIVATE) }
    private lateinit var url: EditText
    private lateinit var token: EditText
    private lateinit var status: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(28, 36, 28, 28)
            gravity = Gravity.TOP
        }
        fun label(value: String) = TextView(this).apply {
            text = value
            textSize = 15f
            setPadding(0, 18, 0, 8)
        }
        root.addView(TextView(this).apply {
            text = "SouGo Pay Sync"
            textSize = 26f
            setPadding(0, 0, 0, 8)
        })
        root.addView(TextView(this).apply {
            text = "Only PhonePe notifications containing an exact SouGo payment reference, amount and UTR are forwarded. Other notifications stay on this phone."
            textSize = 14f
        })
        root.addView(label("SouGo Pay Sync Worker URL"))
        url = EditText(this).apply {
            hint = "https://sougo-pay-sync.your-subdomain.workers.dev"
            setSingleLine(true)
            setText(prefs.getString("worker_url", "https://sougo-pay-sync.avgovardhanreddy2002.workers.dev"))
        }
        root.addView(url, ViewGroup.LayoutParams(-1, -2))
        root.addView(label("Sync token"))
        token = EditText(this).apply {
            hint = "Paste the SYNC_TOKEN configured in Cloudflare"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setSingleLine(true)
            setText(SecureTokenStore.read(this@MainActivity) ?: "")
        }
        root.addView(token, ViewGroup.LayoutParams(-1, -2))
        root.addView(Button(this).apply {
            text = "Save connection"
            setOnClickListener {
                val cleanUrl = url.text.toString().trim().trimEnd('/')
                val secret = token.text.toString().trim()
                if (!cleanUrl.startsWith("https://") || secret.length < 32) {
                    status.text = "Enter an HTTPS Worker URL and a valid Cloudflare sync token."
                } else {
                    prefs.edit().putString("worker_url", cleanUrl).apply()
                    SecureTokenStore.save(this@MainActivity, secret)
                    status.text = "Connection settings saved securely on this phone."
                }
            }
        })
        root.addView(Button(this).apply {
            text = "Enable notification access"
            setOnClickListener { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        })
        status = TextView(this).apply {
            textSize = 14f
            setPadding(0, 18, 0, 0)
            text = "Enable notification access for SouGo Pay Sync in Android Settings. Keep PhonePe notifications enabled."
        }
        root.addView(status)
        setContentView(root)
    }
}
