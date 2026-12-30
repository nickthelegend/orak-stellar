package io.github.nickthelegend.orak

import org.junit.AfterClass
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The Orak in the app, without a wire. The words are SEP-0005's own published test phrase; the keys they stand for come from other code. */
class CoreTest {
    companion object {
        private val laptop = Laptop()
        private val vector = laptop("vector")
        private val index = vector.getString("words").split(" ").map { Core.list.indexOf(it).toShort() }.toShortArray()
        @AfterClass @JvmStatic fun away() = laptop.close()
        private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }
    }

    @Test fun `the word list is BIP39's`() {
        assertEquals(2048, Core.list.size)
        assertEquals(listOf("abandon", "ability", "zoo"), listOf(Core.list[0], Core.list[1], Core.list[2047]))
    }
    @Test fun `known words give the known keys, both of them`() {
        val keys = Core.publicKeys(Core.seed(index)!!)
        assertEquals("GC3MMSXBWHL6CPOAVERSJITX7BH76YU252WGLUOM5CJX3E7UCYZBTPJQ", keys.address)
        assertEquals(vector.getString("address"), keys.address)
        assertEquals(vector.getString("pq"), hex(keys.pq))
    }
    @Test fun `words and seed stand for each other`() {
        repeat(50) {
            val seed = random(32)
            assertArrayEquals(seed, Core.seed(Core.words(seed)))
        }
    }
    @Test fun `words that don't belong together are none`() {
        for (at in 0 until 24) {
            val wrong = index.copyOf()
            wrong[at] = ((wrong[at] + 1) % 2048).toShort()
            // one in 256 other words fits by chance: none of these does
            assertNull("word $at", Core.seed(wrong))
        }
        assertNull(Core.seed(ShortArray(24) { 2048 }))
        assertNull(Core.seed(ShortArray(24) { -1 }))
        assertNull(Core.seed(ShortArray(12)))
    }
    @Test fun `what isn't a request says nothing or that it was damaged`() {
        Core.begin(Core.publicKeys(random(32)))
        for (t in listOf("touch", "restore", "words", "lock", "pin", "erase", "wipe", "new_keys", "toString")) assertEquals(t, emptyList<String>(), Core.hear(Lines.write("t" to t)))
        assertTrue(Core.hear("""{"t":"hello","crc":"00000000"}""").single().contains("damaged"))
        assertTrue(Core.resting)
        assertFalse(Core.approve("r1", random(32)).ok)
    }
    @Test fun `it says what it is`() {
        val keys = Core.publicKeys(random(32))
        Core.begin(keys)
        val hello = Lines.read(Core.hear(Lines.write("t" to "hello")).single())!!
        assertEquals("software", hello.getString("signer"))
        assertEquals("Android app (software, on your phone)", hello.getString("board"))
        assertEquals(keys.address, hello.getString("address"))
        assertEquals(keys.mark, hello.getString("pq_fp"))
        Core.keysGone()
        assertFalse(Lines.read(Core.hear(Lines.write("t" to "hello")).single())!!.getBoolean("has_keys"))
    }
}
