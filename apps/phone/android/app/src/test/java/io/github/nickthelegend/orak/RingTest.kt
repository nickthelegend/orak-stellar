package io.github.nickthelegend.orak

import org.json.JSONObject
import org.junit.After
import org.junit.AfterClass
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Collections

/** The app's Orak on the line with a laptop as our website has it, over the real relay. Both signatures are checked by @noble. */
class RingTest {
    companion object {
        private val laptop = Laptop()
        @AfterClass @JvmStatic fun away() = laptop.close()
        private const val TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H"
    }

    private val seed = random(32)
    private val asks = Collections.synchronizedList(ArrayList<JSONObject>())
    private val refusals = Collections.synchronizedList(ArrayList<JSONObject>())
    @Volatile private var kept: ByteArray? = null
    private fun phone(url: String = laptop.url) = Orak(Relay(listOf(url)), object : Orak.Listener {
        override fun changed() {}
        override fun asks(ask: JSONObject) { asks += ask }
        override fun refused(ask: JSONObject) { refusals += ask }
        override fun keep(pass: RingPass?) { kept = pass?.pack() }
    }, waitMs = 500)
    private var orak = phone().apply { begin(Core.publicKeys(seed)) }
    private lateinit var code: String

    private fun pair(): JSONObject {
        code = laptop("open").getString("code")
        orak.pair(RingPass.of(code))
        return laptop("met", "code" to code)
    }
    @After fun hang() = orak.hangUp()

    @Test fun `a payment is read, approved and signed with both keys`() {
        val met = pair()
        assertEquals("software", met.getJSONObject("hello").getString("signer"))
        assertEquals(orak.keys!!.address, met.getString("address"))
        assertEquals(orak.keys!!.mark, met.getString("mark"))
        val r = laptop("ask", "code" to code, "claim" to JSONObject().put("to", TO).put("amount", "10").put("label", "Alice")).getJSONObject("review")
        assertEquals(listOf(TO, "10", false), listOf(r.getString("to"), r.getString("amount"), r.getBoolean("mismatch")))
        until("it asks") { asks.isNotEmpty() }
        val a = orak.ask!!
        assertEquals(listOf("send", "10", "XLM", TO, "Alice", "Testnet", false), listOf("does", "amount", "asset", "to", "name", "network", "mismatch").map(a::get))
        val out = laptop.later("outcome", "code" to code, "id" to a.getString("id"))
        val s = seed.copyOf()
        assertTrue(orak.approve(a.getString("id"), s))
        assertArrayEquals("the seed is wiped", ByteArray(32), s)
        val o = out.get()
        assertTrue(o.toString(), o.getBoolean("ed") && o.getBoolean("pq"))
        assertEquals(Orak.End.SIGNED, orak.end)
        assertFalse("one yes, one signature", orak.approve(a.getString("id"), seed.copyOf()))
        orak.dismiss()
        assertNull(orak.ask)
    }
    @Test fun `no is no`() {
        pair()
        val id = laptop("ask", "code" to code).getString("id")
        val out = laptop.later("outcome", "code" to code, "id" to id)
        until("it asks") { orak.ask != null }
        assertTrue(orak.reject(id))
        assertTrue(out.get().getString("failed").contains("reject", true))
        assertEquals(Orak.End.REJECTED, orak.end)
        assertFalse(orak.approve(id, seed.copyOf()))
    }
    @Test fun `other keys than the ones on the phone sign nothing`() {
        pair()
        val id = laptop("ask", "code" to code).getString("id")
        until("it asks") { orak.ask != null }
        val other = random(32)
        assertFalse(orak.approve(id, other))
        assertArrayEquals(ByteArray(32), other)
        assertFalse("another request's yes", orak.approve("r999", seed.copyOf()))
        assertNull(orak.end)
    }
    @Test fun `what can't be read, real money and noise are refused before anybody is asked`() {
        pair()
        for ((what, why) in listOf("harvest" to "", "mainnet" to "testnet", "noise" to "")) {
            val r = laptop("ask", "code" to code, "what" to what).getString("refused")
            assertTrue(r, r.contains("won't sign") && r.contains(why))
            until("$what is shown as refused") { orak.end == Orak.End.REFUSED }
            assertFalse(orak.approve(orak.ask!!.getString("id"), seed.copyOf()))
            orak.dismiss()
        }
        assertEquals(3, refusals.size)
        assertTrue(refusals[1].getString("refused"), refusals[1].getString("refused").contains("testnet"))
        assertTrue(asks.isEmpty())
    }
    @Test fun `new friends for an account are shown whole, or refused by a firmware that doesn't know them`() {
        pair()
        val r = laptop("ask", "code" to code, "what" to "friends")
        if (r.has("refused")) {
            until("it is shown as refused") { orak.end == Orak.End.REFUSED }
            assertFalse(orak.approve(orak.ask!!.getString("id"), seed.copyOf()))
            return assertTrue(asks.isEmpty())
        }
        until("it asks") { orak.ask != null }
        val a = orak.ask!!
        assertEquals("friends", a.getString("does"))
        assertEquals(listOf(TO, "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"), a.getString("friends").split(" "))
        assertTrue(a.getString("title"), a.getString("title").contains("2"))
    }
    @Test fun `a laptop that says another amount than its bytes gets no signature`() {
        pair()
        val r = laptop("ask", "code" to code, "claim" to JSONObject().put("to", TO).put("amount", "1"))
        assertTrue(r.toString(), r.getJSONObject("review").getBoolean("mismatch"))
        until("it asks") { orak.ask != null }
        assertTrue(orak.ask!!.getBoolean("mismatch"))
        assertFalse(orak.approve(r.getString("id"), seed.copyOf()))
        assertTrue(orak.reject(r.getString("id")))
    }
    @Test fun `the laptop can't press, type, lock, or make keys`() {
        pair()
        val id = laptop("ask", "code" to code).getString("id")
        until("it asks") { orak.ask != null }
        for (l in listOf("""{"t":"touch","x":212,"y":437,"ms":1600}!""", """{"t":"restore","words":"abandon"}!""", """{"t":"lock"}!""", """{"t":"words"}!""")) assertEquals(0, laptop("raw", "code" to code, "line" to l, "ms" to 200).getJSONArray("heard").length())
        assertTrue(laptop("raw", "code" to code, "line" to """{"t":"new_keys"}!""").getJSONArray("heard").getString(0).contains("has keys already"))
        assertNull(orak.end)
        assertEquals(id, orak.ask!!.getString("id"))
    }
    @Test fun `it says that somebody holds the key`() {
        pair()
        laptop("ask", "code" to code)
        until("it asks") { orak.ask != null }
        val heard = laptop.later("raw", "code" to code, "line" to """{"t":"screen"}!""")
        orak.holding(true)
        Thread.sleep(100)
        orak.holding(false)
        assertTrue(heard.get().getJSONArray("heard").toString(), heard.get().getJSONArray("heard").toString().contains("hold"))
    }
    @Test fun `the app starts again in the middle of a payment, with what it kept, and signs it`() {
        pair()
        val id = laptop("ask", "code" to code).getString("id")
        val out = laptop.later("outcome", "code" to code, "id" to id)
        until("it asks") { orak.ask != null }
        val pass = RingPass.unpack(kept!!)
        assertNotNull(pass.other)
        orak.ring!!.stop() // the process is gone, and said nothing
        orak = phone().apply { begin(Core.publicKeys(seed)); assertNull(ask); pair(pass) }
        until("it is asked again") { orak.ask?.optString("id") == id }
        assertTrue(orak.approve(id, seed.copyOf()))
        assertTrue(out.get().toString(), out.get().optBoolean("pq"))
    }
    @Test fun `the laptop's page starts again, and the line stays`() {
        pair()
        laptop("reload", "code" to code)
        laptop("met", "code" to code)
        val id = laptop("ask", "code" to code, "stroops" to "50000000").getString("id")
        until("it asks") { orak.ask != null }
        assertEquals("5", orak.ask!!.getString("amount"))
        val out = laptop.later("outcome", "code" to code, "id" to id)
        assertTrue(orak.approve(id, seed.copyOf()))
        assertTrue(out.get().optBoolean("ed"))
    }
    @Test fun `no network for a while, and it comes back by itself`() {
        pair()
        laptop("cut", "ms" to 3000)
        until("it notices") { orak.line == RingState.OFFLINE }
        until("it is back", 15_000) { orak.line == RingState.HERE }
        val id = laptop("ask", "code" to code).getString("id")
        until("it asks") { orak.ask?.optString("id") == id }
    }
    @Test fun `each side sees the other go`() {
        pair()
        laptop("leave", "code" to code)
        until("the laptop is away") { orak.line == RingState.AWAY }
        val one = code
        pair() // another laptop: the one before is told
        assertTrue(one != code)
        orak.hangUp()
        assertEquals("away", laptop("state", "code" to code, "is" to "away").getString("state"))
        assertNull(kept)
    }
    @Test fun `what one laptop asked, the next one never hears of`() {
        pair()
        val id = laptop("ask", "code" to code).getString("id")
        until("it asks") { orak.ask != null }
        pair()
        assertNull("it left the screen", orak.ask)
        assertFalse(orak.approve(id, seed.copyOf()))
        assertEquals(0, laptop("raw", "code" to code, "line" to """{"t":"again"}!""").getJSONArray("heard").length())
    }
    @Test fun `a code that nobody opened is over`() {
        orak.pair(RingPass.of(random(32).b64Url()))
        until("over", 20_000) { orak.line == RingState.OVER }
        assertNull(kept)
        orak.forgetLine()
        assertNull(orak.line)
    }
    @Test fun `a third one with the same code is told that the seat is taken`() {
        pair()
        val other = phone()
        other.pair(RingPass.of(code))
        until("taken") { other.line == RingState.TAKEN }
        assertEquals(RingState.HERE, orak.line)
    }
    @Test fun `an address that isn't the relay is passed over for the next one`() {
        // what a site without a relay answers: a page
        val page = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress("127.0.0.1", 0), 0).apply { createContext("/") { it.sendResponseHeaders(405, 0); it.responseBody.use { b -> b.write("<html>no</html>".toByteArray()) } }; start() }
        try {
            val both = Relay(listOf("http://127.0.0.1:${page.address.port}/relay", laptop.url))
            assertEquals(404, both.ask(JSONObject().put("r", random(16).b64Url()).put("s", random(16).b64Url()).put("a", 0).put("open", false), 5000).status)
        } finally { page.stop(0) }
    }
}
