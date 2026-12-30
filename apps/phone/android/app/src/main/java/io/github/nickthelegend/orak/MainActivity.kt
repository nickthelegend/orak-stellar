// The app's one window: the table with the Orak on it, and over it the few pages that are Android's own.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.Manifest
import android.app.Activity
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import java.security.GeneralSecurityException
import java.security.ProviderException
import javax.crypto.Cipher
import kotlin.concurrent.thread

class MainActivity : ComponentActivity() {
    val app get() = OrakApp.of(this)
    private lateinit var root: FrameLayout
    private var screens: Screens? = null
    private var page: Page? = null
    private var room = intArrayOf(0, 0, 0, 0)
    /** the 32 bytes of keys that are being made: here until they are sealed, or the app is left for good */
    private var seed: ByteArray? = null
    /** a laptop's code out of a link: nobody is answered before the person said so */
    private var wants: String? = null
    private var resumed = false
    private val key = SignKey()
    private var busy = false
    private var fault = ""
    private var gone = false
    private var made = ""

    private val back = object : OnBackPressedCallback(false) { override fun handleOnBackPressed() { page?.let { if (!it.back()) leave() } ?: screens?.back() } }
    private var pageBacks = false

    override fun onCreate(savedInstanceState: Bundle?) {
        overTheLock()
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 31) window.setHideOverlayWindows(true)
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        root = FrameLayout(this).apply { setBackgroundColor(Look.DECK) }
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, i ->
            val b = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            room = intArrayOf(b.left, b.top, b.right, b.bottom)
            page?.safe(b.left, b.top, b.right, b.bottom)
            show()
            i
        }
        onBackPressedDispatcher.addCallback(this, back)
        if (Screens.tooOld()) root.addView(OldPage(this), ViewGroup.LayoutParams(-1, -1)) else screensAreGone()
        if (savedInstanceState == null) follow(intent)
        else savedInstanceState.getString(Notices.PICK_UP)?.let(app.pickup::restore)
    }
    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(Notices.PICK_UP, app.pickup.pending)
    }
    fun screensAreGone() {
        shut()
        screens?.let { root.removeView(it); it.destroy() }
        screens = Screens(this).also { root.addView(it, 0, ViewGroup.LayoutParams(-1, -1)) }
        behind(page != null)
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        overTheLock()
        follow(intent)
    }
    override fun onStart() {
        super.onStart()
        app.front = this
        RingService.tell(app)
        if (!gone && app.orak.keys != null) thread { if (areGone()) runOnUiThread(::lost) }
        show()
    }
    override fun onResume() {
        super.onResume()
        resumed = true
        show()
    }
    override fun onPause() {
        resumed = false
        super.onPause()
    }
    override fun onStop() {
        app.front = null
        super.onStop()
    }
    override fun onDestroy() {
        shut()
        page?.leaves()
        forget()
        screens?.destroy()
        super.onDestroy()
    }
    override fun onWindowFocusChanged(hasFocus: Boolean) { super.onWindowFocusChanged(hasFocus); if (hasFocus) show() } // the lock was set, a notice was allowed

    /** A phone that lies there locked lights up and says that a laptop asks; what is asked is behind the lock. */
    private fun overTheLock() {
        val on = app.orak.ask != null && app.orak.end == null
        setShowWhenLocked(on)
        setTurnScreenOn(on)
    }

    // ------------------------------------------------------------------ what the page draws
    fun show() {
        if (!::root.isInitialized) return
        overTheLock()
        val o = app.orak
        val lock = getSystemService(KeyguardManager::class.java)
        val behind = lock.isKeyguardLocked
        val review = o.review
        val pickup = app.pickup
        when (pickup.next(review.waiting, review.restoring, resumed && screens?.ready == true, behind)) {
            PickUp.Next.UNLOCK -> {
                val id = checkNotNull(pickup.pending)
                lock.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
                    override fun onDismissSucceeded() { app.front?.show() }
                    override fun onDismissCancelled() {
                        if (!isDestroyed && app.orak.review.waiting == id) pickup.cancel(id)
                    }
                    override fun onDismissError() {
                        if (isDestroyed || pickup.pending != id || app.orak.review.waiting != id) return
                        pickup.cancel(id)
                        say("The phone didn’t unlock.")
                    }
                })
            }
            PickUp.Next.OPEN -> { fault = ""; app.ring() }
            PickUp.Next.GONE -> fault = "That request is gone."
            PickUp.Next.WAIT -> Unit
        }
        val picked = !behind && review.waiting != null && review.waiting == pickup.picked
        if (!picked) shut()
        val d = resources.displayMetrics.density
        screens?.show(JSONObject().apply {
            put("room", JSONObject().put("top", room[1] / d).put("bottom", room[3] / d))
            put("text", resources.configuration.fontScale.toDouble())
            put("lock", app.vault.locked)
            o.keys?.let { put("keys", JSONObject().put("address", it.address).put("mark", it.mark).put("held", held)) }
            put("line", o.line?.name?.lowercase() ?: "")
            put("until", o.ring?.pass?.until ?: 0)
            val ask = review.ask
            if (ask != null) put("ask", if (behind) JSONObject().put("id", ask.optString("id")) else ask)
            put("end", review.end?.name?.lowercase() ?: "")
            put("picked", picked)
            put("busy", busy)
            put("fault", fault)
            put("gone", gone)
            put("made", made)
            put("wants", wants != null && o.keys != null)
            put("notices", Notices(app).allowed)
            put("onlyOpen", app.onlyOpen)
            put("quiet", app.bell.quiet)
            put("version", BuildConfig.VERSION_NAME)
        })
        if (stale()) prompt?.cancel() // the laptop hung up, or it was rejected from the notice
    }
    /** Android's window is about a request that isn't there any more. */
    private fun stale() = signs != null && app.orak.let { it.ask == null || it.end != null || it.ask?.optString("id") != signs }
    private val held by lazy { app.vault.heldBy() }
    fun backs(yes: Boolean) { pageBacks = yes; back.isEnabled = yes || page != null }
    /** The page has said it, and the person has seen it. */
    fun heard() { fault = ""; made = ""; show() }
    private fun say(what: String) { fault = what; show() }

    // ------------------------------------------------------------------ Android's own pages
    /** A screen reader reads what is in front, and nothing of what lies under it. */
    private fun behind(yes: Boolean) { screens?.importantForAccessibility = if (yes) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO }
    private fun open(p: Page) {
        behind(true)
        page?.let { it.leaves(); root.removeView(it) }
        page = p
        if (p.secret) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        p.safe(room[0], room[1], room[2], room[3])
        root.addView(p, ViewGroup.LayoutParams(-1, -1))
        p.alpha = 0f
        p.animate().alpha(1f).setDuration(180)
        back.isEnabled = true
    }
    private fun leave() {
        val p = page ?: return
        page = null
        behind(false)
        p.leaves()
        back.isEnabled = pageBacks
        p.animate().alpha(0f).setDuration(160).withEndAction {
            root.removeView(p)
            root.postDelayed({ if (page?.secret != true) window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }, 400) // when it is off the screen for certain
        }
        show()
    }
    private fun forget() { seed?.fill(0); seed = null }

    // ------------------------------------------------------------------ the keys
    fun make() {
        if (app.orak.keys != null || busy) return
        if (!app.vault.locked) return show()
        fault = ""
        forget()
        val s = random(32).also { seed = it }
        words(s)
    }
    private fun words(s: ByteArray) {
        val ids = Core.words(s)
        val list = ids.map { Core.list[it.toInt()] }
        ids.fill(0)
        open(WordsPage(this, list) { open(CheckPage(this, list, good = { seal(s, "Keys made.") }, again = { words(s) })) })
    }
    fun restore() {
        if (app.orak.keys != null || busy) return
        if (!app.vault.locked) return show()
        fault = ""
        open(RestorePage(this, done = { ids -> Core.seed(ids)?.let { forget(); seed = it; seal(it, "They are back."); true } ?: false }, leave = ::leave))
    }
    private fun seal(s: ByteArray, said: String) {
        fun now() = unlock("Lock your keys in", "Your finger, or this phone’s lock", { app.vault.sealing() }) { c ->
            val keys = Core.publicKeys(s)
            app.vault.keep(c, s, keys)
            s.fill(0)
            runOnUiThread {
                seed = null
                gone = false
                made = said
                app.orak.keysAre(keys)
                leave()
            }
        }
        open(SealPage(this, ::now))
        now()
    }
    private fun areGone() = try { app.vault.opening(); false } catch (_: KeysAreGone) { true } catch (_: Exception) { false } // Android 10 opens it only after a finger
    private fun lost() {
        app.vault.erase()
        app.orak.keysGone()
        gone = true
        show()
    }
    fun erase() {
        if (app.orak.keys == null) return
        unlock("Erase your keys?", "Your 24 words bring them back", null) {
            runOnUiThread { app.orak.keysGone(); app.vault.erase(); gone = false; made = "Erased."; show() }
        }
    }

    // ------------------------------------------------------------------ the finger
    private var prompt: CancellationSignal? = null
    /** the request that Android's window is about */
    private var signs: String? = null
    private var after: ((Boolean) -> Unit)? = null
    private val old = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> after?.also { after = null }?.invoke(r.resultCode == Activity.RESULT_OK) }

    /** Android's own window says `title` and `more`, and wants a finger, a face or the phone's lock. `cipher` works after that, once.
     *  `then` runs beside the screen's thread. */
    private fun unlock(title: String, more: String, cipher: (() -> Cipher)?, then: (Cipher) -> Unit) {
        if (busy) return
        busy = true
        fault = ""
        show()
        fun ends(why: String = "") = runOnUiThread { busy = false; prompt = null; signs = null; fault = why; show() }
        fun work(c: () -> Cipher) = thread {
            try {
                then(c())
                ends()
            } catch (_: KeysAreGone) { runOnUiThread { busy = false; signs = null; lost() }
            } catch (e: GeneralSecurityException) { ends("The phone didn’t open your keys.")
            } catch (e: ProviderException) { ends("The phone didn’t open your keys.")
            } catch (e: java.io.IOException) { ends("The phone’s storage said no.") }
        }
        thread {
            // from Android 11 on the finger opens this one use of the key; on Android 10 it opens the key for ten seconds
            val c = try { if (Vault.EACH_TIME) cipher?.invoke() else null } catch (_: KeysAreGone) { runOnUiThread { busy = false; signs = null; lost() }; return@thread } catch (e: Exception) { ends("This phone can’t lock keys in."); return@thread }
            runOnUiThread {
                if (stale()) return@runOnUiThread ends()
                if (Build.VERSION.SDK_INT >= 30) {
                    val stop = CancellationSignal().also { prompt = it }
                    val b = BiometricPrompt.Builder(this).setTitle(title).setSubtitle(more).setConfirmationRequired(true)
                        .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL).build()
                    val ear = object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) { work { r.cryptoObject?.cipher ?: Cipher.getInstance("AES/GCM/NoPadding") } }
                        override fun onAuthenticationError(code: Int, s: CharSequence) = ends(if (code == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT || code == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT) "Too many tries. Wait a little." else "")
                    }
                    if (c != null) b.authenticate(BiometricPrompt.CryptoObject(c), stop, mainExecutor, ear) else b.authenticate(stop, mainExecutor, ear)
                } else {
                    @Suppress("DEPRECATION") val i = getSystemService(KeyguardManager::class.java).createConfirmDeviceCredentialIntent(title, more)
                    after = { ok -> if (ok) work { cipher?.invoke() ?: Cipher.getInstance("AES/GCM/NoPadding") } else ends() }
                    if (i == null) ends("Set a screen lock.") else old.launch(i)
                }
            }
        }
    }

    private fun shut() { if (key.lid(null)) app.orak.holding(false) }
    fun lid(id: String, open: Boolean) {
        if (!open) return shut()
        if (app.pickup.picked != id || app.orak.review.waiting != id) return
        app.pickup.opened(id)
        key.lid(id)
    }
    fun hold(id: String, yes: Boolean) {
        if (yes && (busy || app.pickup.picked != id || app.orak.review.waiting != id)) return
        if (key.hold(id, yes)) app.orak.holding(yes)
    }

    /** The key was held to its end. What Android's window says is read out of the Orak here, not taken from the page. */
    fun sign(id: String) {
        if (!key.take(id)) return
        app.orak.holding(false)
        val review = app.orak.review
        val ask = review.ask ?: return
        if (!resumed || getSystemService(KeyguardManager::class.java).isKeyguardLocked) return
        if (review.waiting != id || ask.optBoolean("mismatch") || app.pickup.picked != id) return
        val to = ask.optString("to").let { if (it.length > 12) "${it.take(4)}…${it.takeLast(4)}" else it }
        val (title, more) = when (ask.optString("does")) {
            "send" -> "Send ${ask.optString("amount")} ${ask.optString("asset")}?" to "To $to"
            "swap" -> "Swap ${ask.optString("amount")} ${ask.optString("asset")}?" to "For at least ${ask.optString("get")} ${ask.optString("get_asset")}"
            "allow" -> "Let an agent pay?" to "Up to ${ask.optString("day")} ${ask.optString("asset")} a day, to $to"
            else -> ask.optString("title") to ask.optString("detail")
        }
        if (busy) return
        signs = id
        unlock(title, more.ifEmpty { "On the testnet" }, { app.vault.opening() }) { c ->
            if (!app.orak.approve(id, app.vault.open(c))) runOnUiThread { say("It was not signed.") }
        }
    }
    fun pickUp(id: String) {
        if (getSystemService(KeyguardManager::class.java).isKeyguardLocked) app.pickup.fold(id)
        app.pickup.press(id)
        show()
    }
    fun fold(id: String) {
        app.pickup.fold(id)
        show()
    }

    // ------------------------------------------------------------------ the laptop
    private fun follow(i: Intent?) {
        if (i?.action == Notices.PICK_UP) {
            setIntent(Intent(Intent.ACTION_MAIN))
            return pickUp(i.data?.schemeSpecificPart ?: return)
        }
        val text = i?.takeIf { it.action == Intent.ACTION_VIEW }?.dataString ?: return
        setIntent(Intent(Intent.ACTION_MAIN)) // once
        when (val l = Link.of(text)) {
            is Link.Laptop -> { wants = l.code; show() }
            is Link.Friend -> elsewhere(l.url)
            null -> say("That isn’t a laptop’s code.")
        }
    }
    private fun elsewhere(url: String) = try {
        // whoever opens links for this address, and not this app again
        startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER).setData(Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) { say("This phone has no browser.") }

    /** What is on the camera or the clipboard. true: it was a laptop's code. */
    private fun take(text: String): Boolean {
        when (val l = Link.of(text)) {
            is Link.Laptop -> { leave(); pair(l.code) }
            is Link.Friend -> { leave(); elsewhere(l.url) }
            null -> return false
        }
        return true
    }
    fun answer(yes: Boolean) {
        val code = wants
        wants = null
        if (yes && code != null) pair(code) else show()
    }
    private fun pair(code: String) {
        if (app.orak.keys == null) { wants = code; return show() }
        fault = ""
        app.orak.pair(RingPass.of(code))
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) mayTell.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    private val mayTell = registerForActivityResult(ActivityResultContracts.RequestPermission()) { RingService.tell(app); show() }
    private val maySee = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) scan()
        else if (shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) say("Without the camera, open the link.")
        else { say("The camera is off for Orak."); startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))) }
    }
    fun scan() {
        if (page != null) return
        fault = ""
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return maySee.launch(Manifest.permission.CAMERA)
        open(ScanPage(this, ::take) {
            val text = getSystemService(ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this)?.toString() ?: ""
            if (!take(text)) (page as? ScanPage)?.tell("You haven’t copied a code.")
        })
    }

    // ------------------------------------------------------------------ the rest
    fun copyAddress() {
        val a = app.orak.keys?.address ?: return
        getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Orak address", a)) // anybody may know it
    }
    fun lockSettings() = try { startActivity(Intent(android.app.admin.DevicePolicyManager.ACTION_SET_NEW_PASSWORD)) } catch (_: ActivityNotFoundException) { startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS)) }
    fun noticeSettings() = startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
}

/** This phone's WebView can't draw the app. */
private class OldPage(at: ComponentActivity) : Page(at, false) {
    init {
        safe(0, dp(32), 0, dp(24))
        upper.gravity = android.view.Gravity.BOTTOM
        upper.put(at.title("One part is too old.", 44f))
        upper.put(at.text("Update “Android System WebView”.\nThen open Orak again.", 19f, Look.SOFT), 14)
        foot.put(at.button("Update it") {
            for (u in listOf("market://details?id=com.google.android.webview", "https://play.google.com/store/apps/details?id=com.google.android.webview")) try { at.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(u))); break } catch (_: ActivityNotFoundException) { }
        }, 28)
    }
}
