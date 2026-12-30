package io.github.nickthelegend.orak

import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/** The real other side: ../../../../../../../../../test/laptop.ts in Node, with the relay and the website's own RingLink. */
class Laptop : Closeable {
    private val phone = File(System.getProperty("orak.phone")!!)
    private val node = ProcessBuilder(phone.resolve("node_modules/.bin/tsx").path, "test/laptop.ts").directory(phone).redirectError(ProcessBuilder.Redirect.INHERIT).start()
    private val asked = ConcurrentHashMap<Int, CompletableFuture<JSONObject>>()
    private val n = AtomicInteger()
    val url: String

    init {
        val out = node.inputStream.bufferedReader()
        url = JSONObject(out.readLine() ?: error("test/laptop.ts didn't start")).getString("url")
        thread(isDaemon = true) { out.forEachLine { l -> JSONObject(l).let { asked.remove(it.getInt("n"))?.complete(it) } } }
    }
    fun later(what: String, vararg q: Pair<String, Any>): CompletableFuture<JSONObject> {
        val i = n.incrementAndGet()
        val f = CompletableFuture<JSONObject>()
        asked[i] = f
        val o = JSONObject().put("n", i).put("do", what)
        q.forEach { (k, v) -> o.put(k, v) }
        synchronized(this) { node.outputStream.run { write("$o\n".toByteArray()); flush() } }
        return f
    }
    operator fun invoke(what: String, vararg q: Pair<String, Any>): JSONObject = later(what, *q).get(40, TimeUnit.SECONDS).also { if (it.has("error")) error(it.getString("error")) }
    override fun close() {
        node.outputStream.close()
        if (!node.waitFor(3, TimeUnit.SECONDS)) node.destroy()
    }
}

fun until(what: String, ms: Long = 10_000, ok: () -> Boolean) {
    val t0 = System.currentTimeMillis()
    while (!ok()) {
        if (System.currentTimeMillis() - t0 > ms) throw AssertionError("it never happened: $what")
        Thread.sleep(5)
    }
}
