// The one Orak of this phone, for as long as the process lives: the screens, the service and the notices all look at this.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Handler
import android.os.Looper
import org.json.JSONObject

/** The website's own way to the relay, and the relay itself. A code never brings an address along: the app talks to these two only. */
private val RELAYS = listOf("https://orak-stellar.vercel.app/relay", "https://orak-relay.201-18-198-162.sslip.io/relay")

class OrakApp : Application(), Orak.Listener {
    lateinit var vault: Vault private set
    lateinit var orak: Orak private set
    lateinit var bell: Bell private set
    val main = Handler(Looper.getMainLooper())
    /** The app is on the screen. */
    var front: MainActivity? = null
        set(value) {
            field = value
            ring()
        }
    /** Somebody has seen the request that waits: it doesn't ring any more. */
    val pickup = PickUp()
    /** Android wouldn't let it stay on the line without the app: said on the screen */
    @Volatile var onlyOpen = false

    override fun onCreate() {
        super.onCreate()
        vault = Vault(this)
        bell = Bell(this)
        Notices(this).channels()
        orak = Orak(Relay(RELAYS), this)
        orak.begin(vault.publicKeys())
        if (orak.keys != null) vault.pass()?.let { orak.pair(it, restoring = true) }
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { orak.ring?.wake() }
        })
    }

    /** the request nobody has looked at yet */
    val rings: JSONObject? get() = orak.review.run { ask?.takeIf { waiting != null && waiting != pickup.seen } }

    // ------------------------------------------------------------------ what the Orak says, from any thread
    override fun changed() { main.post {
        val waiting = orak.review.waiting
        pickup.changed(waiting)
        front?.show()
        RingService.tell(this)
        if (waiting == null) ring()
    } }
    override fun asks(ask: JSONObject) { main.post {
        if (orak.review.waiting != ask.optString("id")) return@post
        bell.since = System.currentTimeMillis()
        ring()
        front?.show()
    } }
    override fun refused(ask: JSONObject) { main.post { front?.show() ?: Notices(this).refused(ask) } }
    override fun keep(pass: RingPass?) {
        try { vault.keepPass(pass) } catch (_: Exception) { /* it rings all the same; only a restart of the phone forgets the laptop */ }
        main.post { RingService.tell(this) }
    }

    /** It has rung for long enough: the notice stays, and is quiet. */
    val later = Runnable { ring() }

    /** Rings here and now, or in the notices, or not. */
    fun ring() {
        val ask = rings
        bell.ring(ask != null && front != null)
        if (ask != null && front == null) Notices(this).ask(ask, loud = bell.fresh) else Notices(this).quiet()
    }

    companion object { fun of(ctx: Context) = ctx.applicationContext as OrakApp }
}
