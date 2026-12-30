// The pages that no picture can be taken of, for the eye that checks how they look: in the debug build only, with the same word 24 times
// instead of anybody's. It makes no keys and keeps none.
//   adb shell am start -n io.github.nickthelegend.orak.stellar/io.github.nickthelegend.orak.PreviewActivity -e page words|check|seal|restore|scan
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
            "scan" -> ScanPage(this, { false }, {})
            else -> WordsPage(this, words) {}
        }
        setContentView(page)
        ViewCompat.setOnApplyWindowInsetsListener(page) { _, i -> i.getInsets(WindowInsetsCompat.Type.systemBars()).let { page.safe(it.left, it.top, it.right, it.bottom) }; i }
    }
}
