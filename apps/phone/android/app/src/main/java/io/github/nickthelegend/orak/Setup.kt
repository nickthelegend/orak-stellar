// The 24 words: shown once, asked for again, or typed in. These screens are Android's own and not the WebView's, so no word is ever in a
// page; no picture can be taken of them, and nothing here reaches the clipboard or somebody's keyboard: the letters are the app's own.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.annotation.SuppressLint
import android.graphics.Color
import android.view.Gravity
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity

/** Shown once, to be written on paper. */
@SuppressLint("ViewConstructor", "SetTextI18n")
class WordsPage(at: ComponentActivity, words: List<String>, wrote: () -> Unit) : Page(at, true) {
    init {
        upper.put(at.title("Write these down."))
        upper.put(at.text("On paper. They are shown once.", 17f, Look.SOFT), 10)
        upper.put(wordsIn(this, words), 22)
        foot.put(at.button("I wrote them", press = wrote), 22)
    }
    // leaving would throw keys away that somebody may have half written down: only the button goes on
    override fun back() = true
}

/** Two columns, read downwards. */
@SuppressLint("SetTextI18n")
private fun wordsIn(p: Page, words: List<String>, press: ((Int) -> Unit)? = null) = LinearLayout(p.context).apply {
    val half = words.size / 2
    for (side in 0..1) addView(LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        for (i in side * half until (side + 1) * half) addView(LinearLayout(context).apply {
            gravity = Gravity.CENTER_VERTICAL
            if (i % half > 0) background = object : android.graphics.drawable.ColorDrawable(Color.TRANSPARENT) {
                val line = android.graphics.Paint().apply { color = Look.LINE }
                override fun draw(c: android.graphics.Canvas) = c.drawRect(0f, 0f, bounds.width().toFloat(), 1f, line)
            }
            addView(context.text("${i + 1}", 15f, Look.SOFT, most = 1.15f), LinearLayout.LayoutParams(dp(30), -2))
            addView(context.text(words[i], 19f, Look.TITLE, Look.sans(context, 600), 1.15f).apply { maxLines = 1 }, LinearLayout.LayoutParams(-2, -2))
            minimumHeight = dp(if (press == null) 34 else 48)
            contentDescription = "${i + 1}, ${words[i]}"
            press?.let { f -> isClickable = true; isFocusable = true; setOnClickListener { f(i) } }
        }, LinearLayout.LayoutParams(-1, -2))
    }, LinearLayout.LayoutParams(0, -2, 1f).apply { if (side == 1) leftMargin = dp(20) })
}

/** Three of them, asked for on their own. */
@SuppressLint("ViewConstructor", "SetTextI18n")
class CheckPage(at: ComponentActivity, private val words: List<String>, private val good: () -> Unit, private val again: () -> Unit) : Page(at, true) {
    private val ask = (0 until 24).shuffled(java.security.SecureRandom()).take(3).sorted()
    private var step = 0
    private val head = at.title("", 44f)
    private val note = at.text("", 17f, Look.SOFT)
    private val keys = column()

    init {
        upper.put(head)
        upper.put(note, 12)
        upper.put(keys, 28)
        foot.put(at.button("Show the words again", false, again), 22)
        next()
    }
    private fun next() {
        val i = ask[step]
        head.text = "Word ${i + 1}?"
        note.text = "Look at your paper."
        note.setTextColor(Look.SOFT)
        val offer = (words.filter { it != words[i] }.distinct().shuffled().take(3) + Core.list.filter { it !in words }.shuffled().take(2) + words[i]).shuffled()
        keys.removeAllViews()
        for (pair in offer.chunked(2)) keys.put(row().apply { pair.forEachIndexed { n, w -> share(choice(w, w == words[i]), if (n == 0) 0 else 10, -2) } }, 10)
        head.say("${head.text} ${note.text}")
    }
    private fun choice(word: String, right: Boolean): TextView = at.text(word, 19f, Look.TITLE, Look.sans(at, 600), 1.3f).apply {
        gravity = Gravity.CENTER
        minHeight = dp(64)
        maxLines = 1
        background = Look.plate(context, Look.KEY, Look.LINE)
        pressed {
            if (right) { if (++step == ask.size) good() else next() }
            else {
                note.text = "That is another word."
                note.setTextColor(Look.BAD)
                note.say(note.text.toString())
                background = Look.plate(context, Look.KEY, Look.BAD)
            }
        }
    }
    override fun back(): Boolean { again(); return true }
}

/** The seal: a finger or the phone's lock, once now and once for each signature. */
@SuppressLint("ViewConstructor")
class SealPage(at: ComponentActivity, seal: () -> Unit) : Page(at, true) {
    init {
        upper.gravity = Gravity.BOTTOM
        upper.put(at.title("Lock them in.", 44f))
        upper.put(at.text("Your finger or your phone’s lock.\nAsked again for every signature.", 19f, Look.SOFT), 14)
        foot.put(at.button("Lock them in", press = seal), 28)
    }
    override fun back() = true
}

/** 24 words from paper, letter by letter: after three or four letters it can only be one word. */
@SuppressLint("ViewConstructor", "SetTextI18n")
class RestorePage(at: ComponentActivity, private val done: (ShortArray) -> Boolean, private val leave: () -> Unit) : Page(at, true) {
    private val list = Core.list
    private val words = ArrayList<String?>().apply { repeat(24) { add(null) } }
    private var n = 0
    private var typed = ""
    private var wrong = false

    /** The letters stay where they are while the words change above them: a quick finger is already on the next one. */
    private val letters = LinkedHashMap<String, TextView>()
    private var board = false

    init { draw() }

    private fun draw() {
        upper.removeAllViews()
        if (n == 24) { foot.removeAllViews(); board = false; review() } else typing()
    }
    private fun fit() = if (typed.isEmpty()) emptyList() else list.filter { it.startsWith(typed) }

    private fun typing() {
        val fit = fit()
        upper.put(at.title("Word ${n + 1}.", 44f))
        upper.put(at.text(if (typed.isEmpty()) words[n]?.let { "It was $it." } ?: "Type its first letters." else typed, if (typed.isEmpty()) 17f else 30f, if (typed.isEmpty()) Look.SOFT else Look.TITLE, if (typed.isEmpty()) Look.sans(at) else Look.display(at), 1.3f), 12)
        if (fit.size in 1..6) for ((r, pair) in fit.chunked(2).withIndex()) upper.put(row().apply {
            pair.forEachIndexed { i, w -> share(at.text(w, 19f, Color.WHITE, Look.sans(at, 600), 1.2f).apply { gravity = Gravity.CENTER; minHeight = dp(52); maxLines = 1; background = Look.plate(context, Look.COPPER); pressed { take(w) } }, if (i == 0) 0 else 8, -2) }
            if (pair.size == 1 && fit.size > 1) share(android.view.View(at), 8)
        }, if (r == 0) 16 else 8)
        val can = list.filter { it.startsWith(typed) }.mapNotNull { it.getOrNull(typed.length)?.toString() }.toSet()
        if (!board) letters()
        for ((k, v) in letters) light(v, k == BACK || k in can)
    }
    private fun letters() {
        board = true
        foot.removeAllViews()
        for (line in ('a'..'z').map { it.toString() }.plus(BACK).chunked(6)) foot.put(row().apply {
            line.forEachIndexed { i, k -> share(letters.getOrPut(k) { letter(k) }.also { (it.parent as? android.view.ViewGroup)?.removeView(it) }, if (i == 0) 0 else 4) }
            repeat(6 - line.size) { share(android.view.View(at), 4) }
        }, 4, dp(50))
    }
    private fun letter(k: String) = at.text(k, 21f, Look.TITLE, Look.sans(at, 600), 1.2f).apply {
        gravity = Gravity.CENTER
        contentDescription = if (k == BACK) "Delete" else k
        setOnClickListener { if (k == BACK) delete() else if (n < 24 && fit().let { f -> typed.isEmpty() || f.any { it.startsWith(typed + k) } }) { typed += k; draw() } }
        tag = false
        setTextColor(OFF)
        // never switched off as a view: a press that comes a moment before its letter lights up counts as well
        accessibilityDelegate = object : android.view.View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(v: android.view.View, i: android.view.accessibility.AccessibilityNodeInfo) { super.onInitializeAccessibilityNodeInfo(v, i); i.isEnabled = v.tag == true }
        }
    }
    private fun light(v: TextView, on: Boolean) {
        if (v.tag == on) return
        v.tag = on
        v.setTextColor(if (on) Look.TITLE else OFF)
        v.background = if (on) Look.plate(context, Look.KEY, Look.LINE, 12f) else null
    }
    private fun delete() {
        if (typed.isNotEmpty()) typed = typed.dropLast(1) else if (n > 0) n-- else { leave(); return }
        draw()
    }
    private fun take(w: String) {
        words[n] = w
        typed = ""
        wrong = false
        n = words.indexOf(null).let { if (it < 0) 24 else it }
        say("$w. ${if (n < 24) "Word ${n + 1}" else "All 24"}")
        draw()
    }
    private fun review() {
        upper.put(at.title(if (wrong) "One word is wrong." else "Are they right?"))
        upper.put(at.text(if (wrong) "Compare them with your paper." else "Press a word to change it.", 17f, if (wrong) Look.BAD else Look.SOFT), 10)
        upper.put(wordsIn(this, words.map { it!! }) { n = it; draw() }, 14)
        foot.put(at.button("Use these") {
            val ids = ShortArray(24) { list.indexOf(words[it]).toShort() }
            if (!done(ids)) { wrong = true; draw(); say("One word is wrong.") }
            ids.fill(0)
        }, 18)
    }
    override fun back(): Boolean {
        if (n == 24) leave() else delete()
        return true
    }
    override fun leaves() { words.clear(); typed = "" }

    private companion object {
        const val BACK = "⌫"
        val OFF = Color.parseColor("#4a5a53")
    }
}
