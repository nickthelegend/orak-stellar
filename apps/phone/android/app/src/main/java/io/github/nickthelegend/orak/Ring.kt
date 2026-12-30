// This phone on the line to a laptop, over the relay (packages/relay): it listens for as long as the room lives, whether the app is on the
// screen or not. The rules are those of the class Ring in packages/sdk/src/ring.ts. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64
import java.util.concurrent.LinkedBlockingDeque
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import kotlin.math.min

/** One request to the relay. The page's address is asked first, then the relay's own: both lead to the same rooms. */
class Relay(private val urls: List<String>) {
    @Volatile private var at = 0
    class Reply(val status: Int, val json: JSONObject)

    /** An answer that isn't the relay's own (a page, a gateway's error) counts as none. When there was no answer at all, the next question
     *  goes the other way. */
    @Throws(IOException::class)
    fun ask(q: JSONObject, timeoutMs: Int, hold: (HttpURLConnection?) -> Unit = {}): Reply {
        var why: IOException? = null
        repeat(urls.size) {
            val from = at
            try { return post(urls[from], q, timeoutMs, hold) } catch (e: NotTheRelay) { why = e } catch (e: IOException) { at = (from + 1) % urls.size; throw e }
            at = (from + 1) % urls.size
        }
        throw why!!
    }
    private class NotTheRelay(m: String) : IOException(m)

    private fun post(url: String, q: JSONObject, timeoutMs: Int, hold: (HttpURLConnection?) -> Unit): Reply {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            hold(c)
            c.connectTimeout = 8_000
            c.readTimeout = timeoutMs
            c.requestMethod = "POST"
            c.doOutput = true
            c.instanceFollowRedirects = false
            c.setRequestProperty("content-type", "application/json")
            val body = q.toString().toByteArray()
            c.setFixedLengthStreamingMode(body.size)
            c.outputStream.use { it.write(body) }
            val status = c.responseCode
            val text = (if (status < 400) c.inputStream else c.errorStream)?.use { s ->
                val b = ByteArrayOutputStream()
                val part = ByteArray(8192)
                while (true) {
                    val n = s.read(part)
                    if (n < 0) break
                    b.write(part, 0, n)
                    if (b.size() > MAX) throw NotTheRelay("too long")
                }
                String(b.toByteArray())
            } ?: ""
            val json = try { JSONObject(text) } catch (_: JSONException) { throw NotTheRelay("the relay said $status") }
            if (!json.has("m") && json.opt("error") !is String) throw NotTheRelay("the relay said $status")
            return Reply(status, json)
        } finally {
            hold(null)
            c.disconnect()
        }
    }
    private companion object { const val MAX = 128 * 1024 }
}

/** none: nobody was there yet. here / away: the laptop, by the relay. offline: this phone can't reach the relay. over: the hour is up. */
enum class RingState { NONE, HERE, AWAY, OFFLINE, OVER, TAKEN }

class Ring(val pass: RingPass, private val relay: Relay, private val on: Listener, private val waitMs: Int = 20_000) {
    interface Listener {
        fun line(ring: Ring, line: String)
        /** a session began, or began again */
        fun fresh(ring: Ring)
        fun state(ring: Ring, state: RingState)
    }

    val sealed = Sealed(pass)
    @Volatile var state = RingState.NONE
        private set
    private var last = 0L
    private var early = 6
    private val queue = LinkedBlockingDeque<ByteArray>()
    private val stopped = AtomicBoolean()
    private val inbox = Any()
    @Volatile private var hearing: HttpURLConnection? = null
    private val nap = Object()

    fun begin() {
        queue.add(sealed.greet())
        thread(name = "orak-hears", isDaemon = true) { hear() }
        thread(name = "orak-says", isDaemon = true) { speak() }
    }

    fun say(line: String) {
        if (stopped.get()) return
        synchronized(sealed) { if (sealed.ready) queue.add(sealed.seal(line)) } // nobody to hear it: the laptop asks again
    }
    /** Something changed (the network is back): no need to wait any longer. */
    fun wake() = synchronized(nap) { nap.notifyAll() }

    /** Says and hears nothing more. */
    fun stop(bye: Boolean = false) {
        if (stopped.getAndSet(true)) return
        val open = hearing
        thread(name = "orak-goes", isDaemon = true) { // never on the screen's own thread: it touches the network
            try { open?.disconnect() } catch (_: RuntimeException) { }
            if (bye) try { relay.ask(question().put("bye", true), 4_000) } catch (_: IOException) { }
        }
        queue.add(ByteArray(0))
        wake()
    }

    private fun turn(to: RingState) {
        synchronized(inbox) {
            if (stopped.get() || state == to || state == RingState.OVER || state == RingState.TAKEN) return
            state = to
        }
        on.state(this, to)
        if (to == RingState.OVER || to == RingState.TAKEN) stop()
    }
    private fun question() = JSONObject().put("r", pass.room).put("s", pass.seat).put("a", synchronized(inbox) { last }).put("open", false)

    /** false: there was no answer that counts, try again. */
    private fun post(q: JSONObject, timeoutMs: Int, hold: (HttpURLConnection?) -> Unit = {}): Boolean {
        val r = relay.ask(q, timeoutMs, hold)
        val error = r.json.optString("error")
        if (r.status == 404 && pass.other == null && early-- > 0) return false // a relay that was full may just have made room: the laptop opens it again
        if (r.status == 404) return true.also { turn(RingState.OVER) }
        if (r.status == 409 && error == "taken") return true.also { turn(RingState.TAKEN) }
        if (r.status != 200) throw IOException("the relay said ${r.status}")
        pass.until = System.currentTimeMillis() + r.json.optLong("t") * 1000
        take(r.json.getJSONArray("m"))
        turn(when (r.json.optString("p")) { "here" -> RingState.HERE; "gone" -> RingState.AWAY; else -> RingState.NONE })
        return true
    }

    private fun take(m: JSONArray) = synchronized(inbox) {
        for (i in 0 until m.length()) {
            val (n, b) = m.getJSONArray(i).let { it.getLong(0) to it.getString(1) }
            if (n <= last) continue // the relay repeats what wasn't confirmed yet
            last = n
            val x = sealed.open(try { Base64.getDecoder().decode(b) } catch (_: IllegalArgumentException) { continue })
            x.answer?.let { queue.add(it) }
            if (x.fresh) on.fresh(this)
            x.said?.let { on.line(this, it) }
        }
    }

    private fun rest(ms: Long) = synchronized(nap) { if (!stopped.get()) nap.wait(ms) }

    private fun hear() {
        var slow = 0
        while (!stopped.get()) {
            val ok = try {
                post(question().put("w", waitMs), waitMs + 6_000) { hearing = it }.also { if (it) slow = 0 }
            } catch (_: IOException) {
                if (++slow > 1) turn(RingState.OFFLINE)
                false
            } catch (_: JSONException) {
                slow++
                false
            }
            // three seconds at most while it may come back any moment; a phone that is out of reach for long is woken by its network
            if (!ok) rest(if (slow > 40) 20_000 else min(3_000L, 300L shl min(slow, 4)))
        }
    }
    private fun speak() {
        var tries = 0
        while (!stopped.get()) {
            val m = arrayListOf(queue.take())
            queue.drainTo(m, 3)
            if (stopped.get()) return
            val q = JSONArray(m.map { Base64.getEncoder().encodeToString(it) })
            while (!stopped.get()) {
                try {
                    if (post(question().put("m", q), 12_000)) { tries = 0; break }
                } catch (_: IOException) { } catch (_: JSONException) { }
                rest(min(3_000L, 250L shl min(tries++, 4))) // said twice does no harm: it is counted
            }
        }
    }
}

/** Lets a laptop talk to the Orak behind `orak`. What it signed or refused goes to the laptop that asked and to no other. */
class Door(private val orak: (String) -> List<String>, restoring: Boolean = false) {
    @Volatile var restoring = restoring
        private set
    private var again = false
    private val its = HashSet<String>()

    /** What goes back for one line that came in. */
    @Synchronized fun hear(line: String): List<String> {
        val (ok, m) = Lines.letIn(line) ?: return emptyList()
        when (m["t"]) {
            // On a restart RingLink.meet says "again" before "hello" only if it has a request to send again.
            "again" -> { again = true; if (its.isEmpty()) return emptyList() }
            "hello" -> { if (!again) restoring = false; again = false }
            "new_keys" -> return listOf(Lines.write("t" to "error", "error" to "this Orak has keys already")) // they are made in the app, before anybody can ask
            "sign" -> { restoring = false; its += m["id"] ?: "sign" }
        }
        return says(orak(ok))
    }
    /** Of what the Orak says, what this laptop may hear. */
    @Synchronized fun says(lines: List<String>) = lines.filter { l -> (Lines.read(l)?.opt("id") as? String).let { it.isNullOrEmpty() || it in its } }
}
