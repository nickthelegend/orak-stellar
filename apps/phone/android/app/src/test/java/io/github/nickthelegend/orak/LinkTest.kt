package io.github.nickthelegend.orak

import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LinkTest {
    private val code = random(32).b64Url()

    @Test fun `a laptop's code, and nothing that looks like one`() {
        assertEquals(code, (Link.of(" https://orak-stellar.vercel.app/ring#$code\n") as Link.Laptop).code)
        for (no in listOf(
            code, "", "http://orak-stellar.vercel.app/ring#$code", "https://orak-stellar.vercel.app.evil.example/ring#$code", "https://evil.example/ring#$code", "https://orak-stellar.vercel.app@evil.example/ring#$code",
            "https://a@orak-stellar.vercel.app/ring#$code", "https://orak-stellar.vercel.app:444/ring#$code", "https://orak-stellar.vercel.app/ring?x=1#$code", "https://orak-stellar.vercel.app/ring#${code}A", "https://orak-stellar.vercel.app/ring",
            "https://orak-stellar.vercel.app/ring/#$code", "javascript:alert(1)", "orak:$code", "https://orak-stellar.vercel.app/ring# $code",
        )) assertNull(no, Link.of(no))
    }
    @Test fun `a friend's link is known, and keeps to our site`() {
        assertEquals("https://orak-stellar.vercel.app/friend#lock=1", (Link.of("https://orak-stellar.vercel.app/friend#lock=1") as Link.Friend).url)
        assertNull(Link.of("https://orak-stellar.vercel.app/friendly#1"))
        assertNull(Link.of("https://evil.example/friend#1"))
    }
    @Test fun `the camera's picture of a code is read, dark on light and light on dark`() {
        val text = "https://orak-stellar.vercel.app/ring#$code"
        val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 300, 300)
        for (inverted in listOf(false, true)) {
            val w = 640
            val h = 480
            val stride = 704 // a camera's rows are often longer than its picture
            val y = ByteArray(stride * h) { i ->
                val c = i % stride - 170
                val r = i / stride - 90
                val on = c in 0 until 300 && r in 0 until 300 && m[c, r]
                (if (on != inverted) 40 else 210).toByte()
            }
            assertEquals(text, readCode(y, stride, w, h))
        }
        assertNull(readCode(ByteArray(640 * 480) { (it * 31).toByte() }, 640, 640, 480))
        assertTrue(Link.of(text) is Link.Laptop)
    }
}
