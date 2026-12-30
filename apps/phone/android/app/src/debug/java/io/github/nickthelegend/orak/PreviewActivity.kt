// The pages that no picture can be taken of, for the eye that checks how they look: in the debug build only, with the same word 24 times
// instead of anybody's. It makes no keys and keeps none.
//   adb shell am start -n io.github.nickthelegend.orak.stellar/io.github.nickthelegend.orak.PreviewActivity -e page words|check|seal|restore|review|scan
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class PreviewActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        super.onCreate(savedInstanceState)
        val words = List(24) { "mushroom" } // the longest there is has eight letters
        val page = when (intent.getStringExtra("page")) {
            "check" -> CheckPage(this, words, {}, {})
            "seal" -> SealPage(this) {}
            "restore" -> RestorePage(this, { false }, ::finish)
            "review" -> RestorePage(this, { false }, ::finish).also { p -> // all 24 filled in, as if typed
                fun its(name: String) = RestorePage::class.java.getDeclaredField(name).apply { isAccessible = true }
                @Suppress("UNCHECKED_CAST") (its("words").get(p) as MutableList<String?>).let { all -> words.forEachIndexed { i, w -> all[i] = w } }
                its("n").setInt(p, 24)
                RestorePage::class.java.getDeclaredMethod("draw").apply { isAccessible = true }.invoke(p)
            }
            "scan" -> ScanPage(this, { false }, {})
            else -> WordsPage(this, words) {}
        }
        setContentView(page)
        ViewCompat.setOnApplyWindowInsetsListener(page) { _, i -> i.getInsets(WindowInsetsCompat.Type.systemBars()).let { page.safe(it.left, it.top, it.right, it.bottom) }; i }
    }
}
