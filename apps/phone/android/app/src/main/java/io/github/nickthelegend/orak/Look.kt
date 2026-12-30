// Orak's look for the few screens that are Android's own: the words, their check, bringing them back, and the scanner. The colours, faces and
// sizes are those of the website (apps/web/src/styles.css). Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity

object Look {
    val DECK = Color.parseColor("#0a1c17")
    val KEY = Color.parseColor("#111a17")
    val TITLE = Color.parseColor("#f1f6f2")
    val TEXT = Color.parseColor("#e3ece6")
    val SOFT = Color.parseColor("#a9bcb1")
    val COPPER = Color.parseColor("#a4532a")
    val COPPER_HI = Color.parseColor("#e39a68")
    val BAD = Color.parseColor("#ff8f85")
    val LINE = Color.parseColor("#29e3ece6")

    private val faces = HashMap<String, Typeface>()
    private fun face(ctx: Context, name: String, weight: Int) = faces.getOrPut("$name$weight") { Typeface.Builder(ctx.assets, "fonts/$name.ttf").setFontVariationSettings("'wght' $weight").setWeight(weight).build() ?: Typeface.DEFAULT }
    fun display(ctx: Context, weight: Int = 480) = face(ctx, "tektur", weight)
    fun sans(ctx: Context, weight: Int = 500) = face(ctx, "fustat", weight)

    fun plate(ctx: Context, fill: Int, line: Int = Color.TRANSPARENT, round: Float = 16f) = RippleDrawable(ColorStateList.valueOf(Color.parseColor("#33e3ece6")), GradientDrawable().apply {
        setColor(fill)
        cornerRadius = ctx.dp(round).toFloat()
        if (line != Color.TRANSPARENT) setStroke(ctx.dp(1f), line)
    }, null)
}

fun Context.dp(v: Float) = (v * resources.displayMetrics.density + 0.5f).toInt()
fun View.dp(v: Int) = context.dp(v.toFloat())

/** Text as large as the person has set it; a heading grows less, or a screen would hold two words. */
fun Context.text(s: String, size: Float, color: Int = Look.TEXT, face: Typeface = Look.sans(this), most: Float = 2f) = TextView(this).apply {
    text = s
    setTextColor(color)
    typeface = face
    includeFontPadding = false
    val scale = resources.configuration.fontScale
    if (scale > most) setTextSize(TypedValue.COMPLEX_UNIT_DIP, size * most) else setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
}
fun Context.title(s: String, size: Float = 36f) = text(s, size, Look.TITLE, Look.display(this), 1.25f).apply {
    letterSpacing = -0.035f
    setLineSpacing(0f, 0.98f)
    if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
}
fun Context.button(s: String, main: Boolean = true, press: () -> Unit) = text(s, 18f, if (main) Color.WHITE else Look.TEXT, Look.sans(this, 600), 1.4f).apply {
    gravity = Gravity.CENTER
    minHeight = dp(58)
    setPadding(dp(24), dp(10), dp(24), dp(10))
    background = Look.plate(context, if (main) Look.COPPER else Look.KEY, if (main) Color.TRANSPARENT else Look.LINE, 29f)
    pressed(press)
}
/** A button to fingers and to a screen reader; two quick presses count once. */
fun TextView.pressed(press: () -> Unit) {
    isClickable = true
    isFocusable = true
    var last = 0L
    setOnClickListener { val now = System.currentTimeMillis(); if (now - last > 250) { last = now; press() } }
    accessibilityDelegate = object : View.AccessibilityDelegate() {
        override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) { super.onInitializeAccessibilityNodeInfo(host, info); info.className = "android.widget.Button" }
    }
}
fun View.say(s: String) { @Suppress("DEPRECATION") announceForAccessibility(s) }

/** One of the app's own pages: what it is about at the top, what to press at the bottom, always in sight. What is above it scrolls if there isn't room. */
abstract class Page(protected val at: ComponentActivity, /** no picture of it, and nothing of it in the list of recent apps */ val secret: Boolean) : FrameLayout(at) {
    protected val upper = column()
    protected val foot = column()
    init {
        setBackgroundColor(Look.DECK)
        isClickable = true // nothing under it can be pressed
        if (Build.VERSION.SDK_INT >= 30 && secret) importantForContentCapture = IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS
        if (Build.VERSION.SDK_INT >= 34 && secret) setAccessibilityDataSensitive(ACCESSIBILITY_DATA_SENSITIVE_YES)
        importantForAutofill = IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        val scroll = ScrollView(at).apply {
            isFillViewport = true
            overScrollMode = OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isVerticalFadingEdgeEnabled = true // there is more below
            setFadingEdgeLength(dp(36))
            addView(upper, ViewGroup.LayoutParams(-1, -2))
        }
        addView(column().apply {
            addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
            addView(foot, LinearLayout.LayoutParams(-1, -2))
        }, LayoutParams(-1, -1))
    }
    protected fun column() = LinearLayout(at).apply { orientation = LinearLayout.VERTICAL }
    protected fun row() = LinearLayout(at).apply { orientation = LinearLayout.HORIZONTAL }
    protected fun LinearLayout.put(v: View, above: Int = 0, height: Int = -2, width: Int = -1) = v.also { addView(it, LinearLayout.LayoutParams(width, height).apply { topMargin = dp(above) }) }
    protected fun LinearLayout.share(v: View, left: Int = 0, height: Int = -1) = v.also { addView(it, LinearLayout.LayoutParams(0, height, 1f).apply { leftMargin = dp(left) }) }
    fun safe(l: Int, t: Int, r: Int, b: Int) = setPadding(l + dp(20), t + dp(16), r + dp(20), b + dp(16))
    /** false: the page is left. */
    open fun back() = false
    open fun leaves() {}
    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_FOCUSED)
    }
}
