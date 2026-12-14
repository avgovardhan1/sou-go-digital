package com.sougodigital.sync

import android.animation.AnimatorSet
import android.animation.ObjectAnimator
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
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

class MainActivity : Activity() {
    private val prefs by lazy { getSharedPreferences("sougo_sync", MODE_PRIVATE) }
    private val purple = Color.rgb(60, 52, 137)       // SouGo Digital brand purple
    private val deep = Color.rgb(25, 22, 65)
    private val ink = Color.rgb(28, 26, 57)
    private val coral = Color.rgb(240, 153, 123)      // SouGo brand accent
    private val lavender = Color.rgb(241, 239, 251)
    private val canvas = Color.rgb(248, 248, 252)
    private val muted = Color.rgb(124, 122, 148)
    private val white = Color.WHITE

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = deep
        window.navigationBarColor = deep
        window.decorView.systemUiVisibility = 0
        showOpening()
    }

    private fun showOpening() {
        val stage = FrameLayout(this).apply {
            setBackgroundColor(deep)
        }
        val glow = View(this).apply {
            background = GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                intArrayOf(Color.rgb(76, 65, 164), deep, deep)
            )
        }
        stage.addView(glow, FrameLayout.LayoutParams(-1, -1))
        val center = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }
        val mark = logoMark(82)
        center.addView(mark, LinearLayout.LayoutParams(dp(82), dp(82)))
        center.addView(label("SouGo Digital", 25f, white, false).apply {
            gravity = Gravity.CENTER
            setPadding(0, dp(19), 0, dp(3))
            letterSpacing = -.025f
        })
        center.addView(label("VAULT", 10f, coral, true).apply {
            gravity = Gravity.CENTER
            letterSpacing = .34f
        })
        center.addView(label("PAYMENTS, IN CONTROL.", 9f, Color.rgb(177, 174, 211), true).apply {
            gravity = Gravity.CENTER
            letterSpacing = .18f
            setPadding(0, dp(42), 0, 0)
        })
        stage.addView(center, FrameLayout.LayoutParams(-1, -1))
        setContentView(stage)

        center.alpha = 0f
        center.scaleX = .82f
        center.scaleY = .82f
        val appear = AnimatorSet().apply {
            playTogether(
                ObjectAnimator.ofFloat(center, View.ALPHA, 0f, 1f),
                ObjectAnimator.ofFloat(center, View.SCALE_X, .82f, 1f),
                ObjectAnimator.ofFloat(center, View.SCALE_Y, .82f, 1f)
            )
            duration = 850
            interpolator = AccelerateDecelerateInterpolator()
        }
        appear.start()
        center.postDelayed({
            val exit = AnimatorSet().apply {
                playTogether(
                    ObjectAnimator.ofFloat(stage, View.ALPHA, 1f, 0f),
                    ObjectAnimator.ofFloat(center, View.TRANSLATION_Y, 0f, -dp(18).toFloat())
                )
                duration = 360
                interpolator = AccelerateDecelerateInterpolator()
            }
            exit.start()
            stage.postDelayed({ renderDashboard() }, 340)
        }, 1250)
    }

    private fun renderDashboard() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(canvas)
            alpha = 0f
        }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(18), dp(14), dp(18), dp(22))
        }

        page.addView(topBar())
        page.addView(hero())
        page.addView(sectionHeading("YOUR OVERVIEW", "Live payment position"))
        page.addView(metricGrid())
        page.addView(bankConnection())
        page.addView(reconciliation())
        page.addView(activityCard())
        page.addView(toolRow())
        page.addView(label("SOUGO DIGITAL  •  PRIVATE PAYMENT VAULT", 9f, muted, true).apply {
            gravity = Gravity.CENTER
            letterSpacing = .12f
            setPadding(0, dp(22), 0, dp(6))
        })

        scroll.addView(page)
        root.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        root.addView(bottomNav())
        setContentView(root)
        root.animate().alpha(1f).setDuration(420).start()
    }

    private fun topBar() = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(2), dp(7), dp(2), dp(15))
        addView(logoMark(39), LinearLayout.LayoutParams(dp(39), dp(39)))
        val name = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), 0, 0, 0)
            addView(label("SouGo Digital", 16f, ink, true))
            addView(label("VAULT  /  PAYMENT MANAGEMENT", 8f, muted, true).apply {
                letterSpacing = .08f
                setPadding(0, dp(2), 0, 0)
            })
        }
        addView(name, LinearLayout.LayoutParams(0, -2, 1f))
        val shield = label("◆  PRIVATE", 9f, purple, true).apply {
            setPadding(dp(11), dp(8), dp(11), dp(8))
            background = rounded(lavender, 30)
        }
        addView(shield)
    }

    private fun hero() = FrameLayout(this).apply {
        background = GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            intArrayOf(Color.rgb(74, 63, 157), Color.rgb(42, 35, 105), deep)
        ).apply { cornerRadius = dp(25).toFloat() }
        setPadding(dp(21), dp(21), dp(21), dp(20))
        val glow = View(this@MainActivity).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.argb(32, 240, 153, 123))
            }
        }
        addView(glow, FrameLayout.LayoutParams(dp(150), dp(150), Gravity.RIGHT or Gravity.TOP).apply {
            rightMargin = -dp(43); topMargin = -dp(52)
        })
        val stack = LinearLayout(this@MainActivity).apply { orientation = LinearLayout.VERTICAL }
        val top = LinearLayout(this@MainActivity).apply { gravity = Gravity.CENTER_VERTICAL }
        top.addView(label("PAYMENT COMMAND CENTRE", 9f, Color.rgb(216, 210, 255), true).apply {
            letterSpacing = .13f
        }, LinearLayout.LayoutParams(0, -2, 1f))
        top.addView(label("●  SECURE SPACE", 8f, Color.rgb(255, 205, 184), true).apply {
            setPadding(dp(9), dp(6), dp(9), dp(6))
            background = rounded(Color.argb(38, 255, 255, 255), 30)
        })
        stack.addView(top)
        stack.addView(label("Your money.\nYour clarity.", 29f, white, true).apply {
            setPadding(0, dp(22), 0, dp(8))
            letterSpacing = -.035f
        })
        stack.addView(label("One calm place to monitor collections, match payments and manage every SouGo transaction.", 12f, Color.rgb(219, 216, 242), false))
        val line = View(this@MainActivity).apply { setBackgroundColor(Color.argb(60, 255, 255, 255)) }
        stack.addView(line, LinearLayout.LayoutParams(-1, dp(1)).apply { topMargin = dp(19); bottomMargin = dp(13) })
        stack.addView(label("AUTOMATION STATUS     Waiting for verified transaction feed", 9f, Color.rgb(255, 210, 191), true))
        addView(stack, FrameLayout.LayoutParams(-1, -2))
    }.apply { setMargins(bottom = 8) }

    private fun metricGrid() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        addView(metricCard("TODAY'S COLLECTION", "—", "Verified credits only", "↗"), LinearLayout.LayoutParams(0, -2, 1f).apply { marginEnd = dp(6) })
        addView(metricCard("NEEDS MATCHING", "—", "Awaiting bank feed", "⇄"), LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(6) })
    }.apply { setMargins(bottom = 8) }

    private fun metricCard(title: String, value: String, note: String, symbol: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(14), dp(15), dp(12), dp(15))
        background = rounded(white, 18, Color.rgb(235, 233, 245))
        elevation = dp(2).toFloat()
        addView(LinearLayout(this@MainActivity).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(label(title, 8f, muted, true), LinearLayout.LayoutParams(0, -2, 1f))
            addView(label(symbol, 16f, purple, true))
        })
        addView(label(value, 29f, ink, true).apply { setPadding(0, dp(9), 0, dp(2)) })
        addView(label(note, 9f, muted, false))
    }

    private fun bankConnection() = card().apply {
        addView(LinearLayout(this@MainActivity).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(iconTile("₹"), LinearLayout.LayoutParams(dp(43), dp(43)))
            val text = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(dp(11), 0, 0, 0)
                addView(label("BANK CONNECTION", 8f, muted, true))
                addView(label("SBI transaction feed", 15f, ink, true).apply { setPadding(0, dp(3), 0, 0) })
            }
            addView(text, LinearLayout.LayoutParams(0, -2, 1f))
            addView(label("NOT LINKED", 8f, Color.rgb(159, 94, 49), true).apply {
                setPadding(dp(9), dp(7), dp(9), dp(7))
                background = rounded(Color.rgb(255, 243, 233), 25)
            })
        })
        addView(label("Import real bank credits through an authorised provider. No bank password, PIN or OTP is collected by SouGo Vault.", 11f, muted, false).apply {
            setPadding(0, dp(13), 0, dp(13))
        })
        addView(primaryButton("Explore secure bank connection") {
            AlertDialog.Builder(this@MainActivity)
                .setTitle("Secure bank connection")
                .setMessage("Live SBI transaction access requires an eligible authorised Account Aggregator or bank-data partner and your explicit consent. This integration is not configured yet. SouGo Vault does not collect your bank password, PIN or OTP.")
                .setPositiveButton("Understood", null).show()
        }, LinearLayout.LayoutParams(-1, dp(47)))
    }.apply { setMargins(bottom = 9) }

    private fun reconciliation() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(17), dp(17), dp(17), dp(17))
        background = rounded(deep, 19)
        addView(label("SMART RECONCILIATION", 8f, coral, true).apply { letterSpacing = .13f })
        addView(label("Right payment.\nRight order. Every time.", 20f, white, true).apply {
            setPadding(0, dp(8), 0, dp(7))
        })
        addView(label("Match verified bank credits to pending SouGo orders using exact amount, UTR and transaction reference.", 11f, Color.rgb(202, 199, 225), false))
        val status = LinearLayout(this@MainActivity).apply {
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(10), dp(9), dp(10), dp(9))
            background = rounded(Color.rgb(49, 43, 91), 12)
            addView(View(this@MainActivity).apply {
                background = rounded(coral, 10)
            }, LinearLayout.LayoutParams(dp(7), dp(7)))
            addView(label("  Waiting for authorised bank feed", 9f, Color.rgb(255, 218, 202), true))
        }
        addView(status, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(14) })
    }.apply { setMargins(top = 8, bottom = 9) }

    private fun activityCard() = card().apply {
        addView(LinearLayout(this@MainActivity).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(label("RECENT ACTIVITY", 9f, muted, true), LinearLayout.LayoutParams(0, -2, 1f))
            addView(label("VIEW ALL  ›", 8f, purple, true))
        })
        val empty = LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(0, dp(21), 0, dp(8))
            addView(label("↗", 25f, purple, true).apply {
                gravity = Gravity.CENTER
                background = rounded(lavender, 18)
                setPadding(dp(13), dp(8), dp(13), dp(8))
            })
            addView(label("Your activity will appear here", 13f, ink, true).apply {
                gravity = Gravity.CENTER
                setPadding(0, dp(11), 0, dp(4))
            })
            addView(label("No imported transactions yet. Connect a verified feed to get started.", 10f, muted, false).apply {
                gravity = Gravity.CENTER
            })
        }
        addView(empty)
    }.apply { setMargins(bottom = 9) }

    private fun toolRow() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(sectionHeading("QUICK ACCESS", "Manage your vault"))
        addView(secondaryButton("Payment sync settings", "⚙") { showConnectionSettings() })
        addView(secondaryButton("Notification access", "⌁") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }.apply { setMargins(top = 8) })
    }

    private fun bottomNav() = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER
        setPadding(dp(10), dp(8), dp(10), dp(8))
        background = rounded(white, 18)
        elevation = dp(12).toFloat()
        listOf(Triple("⌂", "Home", true), Triple("⇄", "Payments", false), Triple("⚙", "Settings", false)).forEach { item ->
            addView(LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                addView(label(item.first, 19f, if (item.third) purple else muted, true))
                addView(label(item.second, 9f, if (item.third) purple else muted, item.third))
                setOnClickListener {
                    when (item.second) {
                        "Settings" -> showConnectionSettings()
                        "Payments" -> AlertDialog.Builder(this@MainActivity)
                            .setTitle("Payments")
                            .setMessage("Payment history will be populated from verified transaction records. No sample transactions are displayed.")
                            .setPositiveButton("OK", null).show()
                        else -> Toast.makeText(this@MainActivity, "Vault overview", Toast.LENGTH_SHORT).show()
                    }
                }
            }, LinearLayout.LayoutParams(0, dp(48), 1f))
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

    private fun logoMark(size: Int) = FrameLayout(this).apply {
        background = rounded(purple, 15)
        val sg = label("SG", size * .39f, white, true).apply { gravity = Gravity.CENTER }
        addView(sg, FrameLayout.LayoutParams(-1, -1))
        val accent = View(this@MainActivity).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(coral)
            }
        }
        addView(accent, FrameLayout.LayoutParams(dp((size * .19f).toInt()), dp((size * .19f).toInt()), Gravity.RIGHT or Gravity.TOP).apply {
            rightMargin = -dp(2); topMargin = -dp(2)
        })
        addView(label("↗", size * .12f, deep, true).apply { gravity = Gravity.CENTER })
    }

    private fun iconTile(symbol: String) = label(symbol, 20f, white, true).apply {
        gravity = Gravity.CENTER
        background = rounded(purple, 14)
    }

    private fun card() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = rounded(white, 19, Color.rgb(235, 233, 245))
        elevation = dp(2).toFloat()
    }

    private fun sectionHeading(kicker: String, title: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(2), dp(13), 0, dp(9))
        addView(label(kicker, 8f, purple, true).apply { letterSpacing = .14f })
        addView(label(title, 16f, ink, true).apply { setPadding(0, dp(3), 0, 0) })
    }

    private fun primaryButton(text: String, action: () -> Unit) = Button(this).apply {
        this.text = text
        isAllCaps = false
        textSize = 12f
        typeface = Typeface.DEFAULT_BOLD
        setTextColor(white)
        background = rounded(purple, 13)
        setOnClickListener { action() }
    }

    private fun secondaryButton(text: String, symbol: String, action: () -> Unit) = LinearLayout(this).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(14), dp(12), dp(14), dp(12))
        background = rounded(white, 14, Color.rgb(235, 233, 245))
        addView(label(symbol, 18f, purple, true))
        addView(label(text, 12f, ink, true).apply { setPadding(dp(12), 0, 0, 0) }, LinearLayout.LayoutParams(0, -2, 1f))
        addView(label("›", 19f, muted, false))
        setOnClickListener { action() }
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

    private fun FrameLayout.setMargins(top: Int = 0, bottom: Int = 0) {\n        val p = layoutParams as? FrameLayout.LayoutParams ?: FrameLayout.LayoutParams(-1, -2)\n        p.topMargin = dp(top)\n        p.bottomMargin = dp(bottom)\n        layoutParams = p\n    }\n\n    private fun LinearLayout.setMargins(top: Int = 0, bottom: Int = 0) {
        val p = layoutParams as? LinearLayout.LayoutParams ?: LinearLayout.LayoutParams(-1, -2)
        p.topMargin = dp(top)
        p.bottomMargin = dp(bottom)
        layoutParams = p
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()
}
