// One phone, one Orak: its keys, the laptop it is on the line with, and what that laptop asks right now. Nothing in here knows of Android:
// the app draws it, rings for it and keeps its keys. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import org.json.JSONObject

class Orak(private val relay: Relay, private val on: Listener, private val waitMs: Int = 20_000) {
    interface Listener {
        /** something to draw anew */
        fun changed()
        /** A laptop asks, and the Orak could read it. */
        fun asks(ask: JSONObject)
        /** A laptop asked for something this Orak doesn't sign. */
        fun refused(ask: JSONObject)
        /** The pass of the laptop it is on the line with, whenever there is something new to keep. null: that is over. */
        fun keep(pass: RingPass?)
    }

    enum class End { SIGNED, REJECTED, REFUSED }

    @Volatile var keys: PublicKeys? = null
        private set
    @Volatile var ring: Ring? = null
        private set
    /** how the line to the laptop stands. OVER and TAKEN stay until it is paired again, or until the person has seen it */
    @Volatile var line: RingState? = null
        private set
    /** what is on its screen: a request, or how the last one ended */
    @Volatile var ask: JSONObject? = null
        private set
    @Volatile var end: End? = null
        private set
    private var door: Door? = null
    private val lock = Any()

    /** What the page and a tap on it must agree on. */
    class Review(val ask: JSONObject?, val end: End?, val restoring: Boolean) {
        val waiting = ask?.optString("id")?.takeIf { end == null }
    }
    val review get() = synchronized(lock) {
        Review(ask, end, ring != null && door?.restoring == true && line != RingState.AWAY && line != RingState.OVER && line != RingState.TAKEN)
    }

    fun begin(keys: PublicKeys?) {
        this.keys = keys
        Core.begin(keys)
    }
    fun keysAre(k: PublicKeys) = synchronized(lock) { keys = k; tell(Core.keysAre(k)) }.also { on.changed() }
    fun keysGone() {
        hangUp()
        synchronized(lock) { keys = null; Core.keysGone(); look() }
        on.changed()
    }

    // ------------------------------------------------------------------ the line
    private val ears = object : Ring.Listener {
        override fun line(ring: Ring, line: String) {
            var news: JSONObject? = null
            val restored: Boolean
            synchronized(lock) {
                if (ring !== this@Orak.ring) return
                val early = door?.restoring == true
                val before = ask?.optString("id") to end
                door?.hear(line)?.forEach(ring::say)
                look()
                restored = early && door?.restoring == false
                if ((ask?.optString("id") to end) != before) news = ask
            }
            if (restored || news != null) on.changed()
            news?.let { if (end == End.REFUSED) on.refused(it) else on.asks(it) }
        }
        override fun fresh(ring: Ring) { if (ring === this@Orak.ring) on.keep(ring.pass) }
        override fun state(ring: Ring, state: RingState) {
            val over = state == RingState.OVER || state == RingState.TAKEN
            synchronized(lock) {
                if (ring !== this@Orak.ring) return
                line = state
                if (over && ask != null && end == null) putDown()
            }
            if (over) on.keep(null)
            on.changed()
        }
    }

    /** On the line with the laptop that showed this code. The one before is told goodbye. */
    fun pair(pass: RingPass, restoring: Boolean = false) {
        val old: Ring?
        val new = Ring(pass, relay, ears, waitMs)
        synchronized(lock) {
            old = ring
            putDown()
            ring = new
            line = RingState.NONE
            door = Door(Core::hear, restoring)
        }
        old?.stop(bye = true)
        on.keep(pass)
        new.begin()
        on.changed()
    }
    fun hangUp() {
        val old: Ring?
        synchronized(lock) { old = ring; putDown(); ring = null; door = null; line = null }
        old?.stop(bye = true)
        if (old != null) on.keep(null)
        on.changed()
    }
    /** What an earlier laptop left on the screen isn't the next one's: it is rejected, and nobody hears it. */
    private fun putDown() {
        ask?.takeIf { end == null }?.let { Core.no(it.optString("id")) }
        Core.done()
        look()
    }

    // ------------------------------------------------------------------ what the person does
    private fun tell(lines: List<String>) { door?.says(lines)?.forEach { ring?.say(it) } }
    private fun look() {
        val at = Core.at
        end = when (at) { Core.SIGNED -> End.SIGNED; Core.REJECTED -> End.REJECTED; Core.REFUSED -> End.REFUSED; else -> null }
        ask = if (at == Core.REVIEW || end != null) Core.asked() else null
    }
    private fun waits(id: String) = end == null && ask?.optString("id") == id

    fun holding(on: Boolean) = synchronized(lock) { tell(Core.held(on)) }
    /** `seed` comes from the phone's Keystore, for this one request, and is wiped in here. false: it was not signed. */
    fun approve(id: String, seed: ByteArray): Boolean {
        val ok = synchronized(lock) {
            if (!waits(id)) { seed.fill(0); return false }
            val s = Core.approve(id, seed)
            tell(s.lines)
            look()
            s.ok
        }
        on.changed()
        return ok
    }
    fun reject(id: String): Boolean {
        synchronized(lock) {
            if (!waits(id)) return false
            tell(Core.no(id))
            look()
        }
        on.changed()
        return true
    }
    /** Seen: the last answer goes from the screen. */
    fun dismiss() {
        synchronized(lock) { if (end == null) return; tell(Core.done()); look() }
        on.changed()
    }
    /** "This code is over" was read. */
    fun forgetLine() {
        synchronized(lock) { if (line != RingState.OVER && line != RingState.TAKEN) return; ring = null; door = null; line = null }
        on.changed()
    }
}
