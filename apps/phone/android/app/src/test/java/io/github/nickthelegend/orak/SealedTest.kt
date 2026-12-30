package io.github.nickthelegend.orak

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.GeneralSecurityException

class SealedTest {
    private fun hex(s: String) = s.chunked(2).map { it.toInt(16).toByte() }.toByteArray()

    @Test fun `HKDF is RFC 5869's`() {
        assertEquals("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865",
            hkdf(ByteArray(22) { 0x0b }, hex("000102030405060708090a0b0c"), hex("f0f1f2f3f4f5f6f7f8f9"), 42).joinToString("") { "%02x".format(it) })
        assertEquals("8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8",
            hkdf(ByteArray(22) { 0x0b }, ByteArray(0), ByteArray(0), 42).joinToString("") { "%02x".format(it) })
    }
    @Test fun `a point beside the curve is no key`() {
        val (mine, pub) = P256.pair()
        assertEquals(65, pub.size)
        for (bad in listOf(ByteArray(65), ByteArray(64) + 4, pub.copyOf().also { it[64] = (it[64] + 1).toByte() }, pub.copyOf().also { it[0] = 2 }, byteArrayOf(4) + ByteArray(64) { -1 }, pub.copyOf(33)))
            assertThrows(GeneralSecurityException::class.java) { P256.shared(mine, bad) }
    }
    @Test fun `two phones agree on the same secret`() {
        repeat(20) {
            val a = P256.pair()
            val b = P256.pair()
            assertTrue(P256.shared(a.first, b.second).contentEquals(P256.shared(b.first, a.second)))
        }
    }
    @Test fun `only a code is one`() {
        assertTrue(RingPass.isCode(random(32).b64Url()))
        for (s in listOf("", "abc", random(32).b64Url() + "A", random(32).b64Url().drop(1) + "/", random(32).b64Url() + "\n")) assertFalse(s, RingPass.isCode(s))
    }
    @Test fun `what is kept comes back the same, and nothing of a session is in it`() {
        val p = RingPass.of(random(32).b64Url()).apply { other = "abc="; until = 1234567890123 }
        val q = RingPass.unpack(p.pack())
        assertEquals(listOf(p.room, p.seat, p.other, p.until), listOf(q.room, q.seat, q.other, q.until))
        assertTrue(p.pub.contentEquals(q.pub) && p.key.encoded.contentEquals(q.key.encoded))
        assertNull(RingPass.unpack(p.apply { other = null }.pack()).other)
    }
    @Test fun `it says nothing before somebody is there, and hears no noise`() {
        val s = Sealed(RingPass.of(random(32).b64Url()))
        s.greet()
        assertFalse(s.ready)
        assertThrows(IllegalStateException::class.java) { s.seal("x") }
        for (n in listOf(0, 1, 13, 25, 26, 28, 29, 45, 200)) for (kind in 0..4) {
            val o = s.open(ByteArray(n) { kind.toByte() })
            assertTrue(o.answer == null && !o.fresh && o.said == null)
        }
    }
}
