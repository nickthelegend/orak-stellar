// Everything but the words and the camera is drawn by the website's own table, in a WebView that shows the files packed into this app and
// nothing else: no address leads out of it, it can't use the network, and what it may ask of the app is the short list in `Phone`.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.annotation.SuppressLint
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException

@SuppressLint("SetJavaScriptEnabled", "ViewConstructor", "AddJavascriptInterface")
class Screens(private val at: MainActivity) : WebView(at) {
    var ready = false
        private set
    private var last = ""

    init {
        setBackgroundColor(Look.DECK)
        overScrollMode = OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        isLongClickable = false
        setOnLongClickListener { true }
        filterTouchesWhenObscured = true
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // whether its small sounds are on
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = true
            setGeolocationEnabled(false)
            setSupportZoom(false)
            cacheMode = WebSettings.LOAD_NO_CACHE
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = true
            textZoom = 100 // the page scales its text itself, by the size the person has set
        }
        addJavascriptInterface(Phone(), "Phone")
        setWebContentsDebuggingEnabled(BuildConfig.DEBUG) // for the tests on older phones; the signed app has no such door
        webChromeClient = object : WebChromeClient() { override fun onConsoleMessage(m: ConsoleMessage) = !BuildConfig.DEBUG } // nothing of it in the phone's log
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true // it is one page
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = file(r)
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { at.screensAreGone(); return true }
        }
        loadUrl("https://$HOST/index.html")
    }

    private fun file(r: WebResourceRequest): WebResourceResponse {
        val path = r.url.path?.removePrefix("/") ?: ""
        if (r.url.scheme == "https" && r.url.host == HOST && r.method == "GET" && Regex("(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-][A-Za-z0-9._-]*").matches(path)) try {
            return WebResourceResponse(TYPES[path.substringAfterLast('.')] ?: "application/octet-stream", if (path.endsWith("html")) "utf-8" else null, 200, "OK", mapOf("Content-Security-Policy" to CSP, "X-Content-Type-Options" to "nosniff"), at.assets.open(path))
        } catch (_: IOException) { }
        return WebResourceResponse("text/plain", "utf-8", 404, "Not here", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    }

    /** What is so now. The page draws it. */
    fun show(state: JSONObject) {
        val s = state.toString()
        if (!ready || s == last) return
        last = s
        evaluateJavascript("onPhone($s)", null)
    }
    fun back() = evaluateJavascript("onBack()", null)

    /** What the page may ask of the app. It gets no key, no word and no secret; and its "sign" is only a wish: the app reads the request out of
     *  the Orak again, says it in Android's own window, and that window wants a finger. */
    private inner class Phone {
        private fun on(what: () -> Unit) { post(what) }
        @JavascriptInterface fun ready() = on { ready = true; last = ""; at.show() }
        @JavascriptInterface fun make() = on(at::make)
        @JavascriptInterface fun restore() = on(at::restore)
        @JavascriptInterface fun lockSettings() = on(at::lockSettings)
        @JavascriptInterface fun scan() = on(at::scan)
        @JavascriptInterface fun answer(yes: Boolean) = on { at.answer(yes) }
        @JavascriptInterface fun hangUp() = on { at.app.orak.hangUp() }
        @JavascriptInterface fun seen() = on { at.app.orak.forgetLine() }
        @JavascriptInterface fun pickUp(id: String) { at.app.main.post { at.pickUp(id) } }
        @JavascriptInterface fun fold(id: String) = on { at.fold(id) }
        @JavascriptInterface fun lid(id: String, open: Boolean) = on { if (isAttachedToWindow) at.lid(id, open) }
        @JavascriptInterface fun hold(id: String, yes: Boolean) = on { at.hold(id, yes) }
        @JavascriptInterface fun sign(id: String) = on { at.sign(id) }
        @JavascriptInterface fun reject(id: String) = on { at.app.orak.reject(id) }
        @JavascriptInterface fun dismiss() = on { at.app.orak.dismiss() }
        @JavascriptInterface fun tick(ms: Int) = on { at.app.bell.tick(ms.toLong()) }
        @JavascriptInterface fun copyAddress() = on(at::copyAddress)
        @JavascriptInterface fun notices() = on(at::noticeSettings)
        @JavascriptInterface fun erase() = on(at::erase)
        @JavascriptInterface fun heard() = on(at::heard)
        /** Back does something on the page now, or it leaves the app. */
        @JavascriptInterface fun backs(yes: Boolean) = on { at.backs(yes) }
    }

    companion object {
        /** Android's own name for "a file of this app": nobody can own it. */
        private const val HOST = "appassets.androidplatform.net"
        private const val CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        private val TYPES = mapOf("html" to "text/html", "js" to "text/javascript", "css" to "text/css", "webp" to "image/webp", "woff2" to "font/woff2", "svg" to "image/svg+xml", "json" to "application/json")
        /** The WebView is a part of Android that is updated on its own. One from before 2021 can't draw the page. */
        fun tooOld(): Boolean = (getCurrentWebViewPackage()?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0) < 90
    }
}
