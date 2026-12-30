// The phone's side of the sealed channel to a laptop. What it says and hears is packages/sdk/src/ring.ts, byte for byte: the web page's
// Orak and this one can't be told apart by a laptop. ring.ts explains why it is built like this; test/laptop.ts holds the two against
// each other. A session's keys and counters live in this process's memory only, and every start begins with a new handshake.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.AlgorithmParameters
import java.security.GeneralSecurityException
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.ProviderException
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

private const val V = "orak-ring/v1 "
private val dice = SecureRandom()
internal fun random(n: Int) = ByteArray(n).also { dice.nextBytes(it) }
internal fun ByteArray.b64Url(): String = Base64.getUrlEncoder().withoutPadding().encodeToString(this)

private fun hmac(key: ByteArray, vararg parts: ByteArray): ByteArray = Mac.getInstance("HmacSHA256").run {
    init(SecretKeySpec(if (key.isEmpty()) ByteArray(32) else key, "HmacSHA256"))
    parts.forEach(::update)
    doFinal()
}
/** HKDF-SHA256 (RFC 5869), as WebCrypto does it. */
internal fun hkdf(secret: ByteArray, salt: ByteArray, info: ByteArray, n: Int): ByteArray {
    val prk = hmac(salt, secret)
    var out = ByteArray(0)
    var t = ByteArray(0)
    var i = 1
    while (out.size < n) {
        t = hmac(prk, t, info, byteArrayOf(i++.toByte()))
        out += t
    }
    return out.copyOf(n)
}

/** P-256 with its public key as 65 bytes. */
internal object P256 {
    val params: ECParameterSpec = AlgorithmParameters.getInstance("EC").run { init(ECGenParameterSpec("secp256r1")); getParameterSpec(ECParameterSpec::class.java) }
    private val p = (params.curve.field as java.security.spec.ECFieldFp).p
    private fun side(x: BigInteger) = x.toByteArray().let { b -> ByteArray(32).also { b.copyInto(it, maxOf(0, 32 - b.size), maxOf(0, b.size - 32)) } }
    fun pair(): Pair<PrivateKey, ByteArray> = KeyPairGenerator.getInstance("EC").run { initialize(ECGenParameterSpec("secp256r1"), dice); generateKeyPair() }.let {
        val w = (it.public as ECPublicKey).w
        it.private to byteArrayOf(4) + side(w.affineX) + side(w.affineY)
    }
    fun shared(mine: PrivateKey, theirs: ByteArray): ByteArray {
        if (theirs.size != 65 || theirs[0] != 4.toByte()) throw GeneralSecurityException("not a key")
        val x = BigInteger(1, theirs.copyOfRange(1, 33))
        val y = BigInteger(1, theirs.copyOfRange(33, 65))
        // a point beside the curve could draw bits out of our key: checked here, whatever the provider does
        if (x >= p || y >= p || y.modPow(BigInteger.valueOf(2), p) != (x.modPow(BigInteger.valueOf(3), p) + params.curve.a * x + params.curve.b).mod(p)) throw GeneralSecurityException("not on the curve")
        return KeyAgreement.getInstance("ECDH").run {
            init(mine)
            doPhase(KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params)), true)
            generateSecret()
        }
    }
    fun open(pkcs8: ByteArray): PrivateKey = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(pkcs8))
}

/** Who this phone is for one laptop, for as long as the room lives. No key and no counter of a session is in here. */
class RingPass(val code: ByteArray, val seat: String, val key: PrivateKey, val pub: ByteArray, @Volatile var other: String? = null, @Volatile var until: Long = 0) {
    val room = hkdf(code, ByteArray(0), (V + "room").toByteArray(), 16).b64Url()

    /** To be kept, sealed (Vault.kt). */
    fun pack(): ByteArray = listOf(code, seat.toByteArray(), key.encoded, pub, (other ?: "").toByteArray(), until.toString().toByteArray()).fold(ByteArray(0)) { a, b -> a + byteArrayOf((b.size shr 8).toByte(), b.size.toByte()) + b }

    companion object {
        fun isCode(s: String) = Regex("[A-Za-z0-9_-]{43}").matches(s)
        fun of(code: String): RingPass {
            require(isCode(code)) { "That isn’t an Orak code." }
            val (key, pub) = P256.pair()
            return RingPass(Base64.getUrlDecoder().decode(code), random(16).b64Url(), key, pub)
        }
        fun unpack(b: ByteArray): RingPass {
            val r = ByteBuffer.wrap(b)
            fun next() = ByteArray(r.short.toInt() and 0xffff).also { r.get(it) }
            return RingPass(next(), String(next()), P256.open(next()), next(), String(next()).ifEmpty { null }, String(next()).toLong())
        }
    }
}

class Sealed(val pass: RingPass) {
    class Opened(val answer: ByteArray? = null, val fresh: Boolean = false, val said: String? = null)

    private val helloMine = hello("phone")
    private val helloTheirs = hello("laptop")
    private var salt: ByteArray? = null
    private var out: SecretKeySpec? = null
    private var `in`: SecretKeySpec? = null
    private var sent = 0L
    private var got = 0L

    @get:Synchronized val ready get() = out != null

    private fun hello(of: String) = SecretKeySpec(hkdf(pass.code, ByteArray(0), (V + "hello " + of).toByteArray(), 32), "AES")
    private fun gcm(mode: Int, key: SecretKeySpec, nonce: ByteArray, head: ByteArray, what: ByteArray): ByteArray =
        try { Cipher.getInstance("AES/GCM/NoPadding").run { init(mode, key, GCMParameterSpec(128, nonce)); updateAAD(head); doFinal(what) } } catch (e: ProviderException) { throw GeneralSecurityException(e) } // what a relay sends may be anything
    private fun nonce(n: Long): ByteArray = ByteBuffer.allocate(12).putInt(0).putLong(n).array()

    /** The phone introduces itself: its public key and 16 fresh bytes. */
    @Synchronized fun greet(): ByteArray {
        out = null
        `in` = null
        val s = random(16)
        salt = s
        val nonce = random(12)
        val head = byteArrayOf(HELLO)
        return head + nonce + gcm(Cipher.ENCRYPT_MODE, helloMine, nonce, head, pass.pub + s)
    }

    private fun agree(pub: ByteArray, mine: ByteArray, theirs: ByteArray) {
        val both = mine + theirs
        val mix = hkdf(pass.code, both, (V + "mix").toByteArray(), 32) + P256.shared(pass.key, pub)
        fun way(to: String) = SecretKeySpec(hkdf(mix, both, "${V}session ${pass.room}".toByteArray() + pass.pub + pub + " to $to".toByteArray(), 32), "AES")
        out = way("laptop")
        `in` = way("phone")
        sent = 0
        got = 0 // never without new keys: this is the only place where it starts anew
        pass.other = Base64.getEncoder().encodeToString(pub)
    }

    @Synchronized fun seal(what: String): ByteArray {
        val key = checkNotNull(out) { "nobody is there yet" }
        val plain = what.toByteArray()
        val size = SIZES.firstOrNull { it >= plain.size + 2 } ?: throw IllegalArgumentException("too long for one message")
        val full = ByteBuffer.allocate(size).putShort(plain.size.toShort()).put(plain).array()
        val nonce = nonce(sent++)
        val head = byteArrayOf(SAID) + nonce.copyOfRange(4, 12)
        return head + gcm(Cipher.ENCRYPT_MODE, key, nonce, head, full)
    }

    /** `answer`: to be sent back. `fresh`: a new session has begun. `said`: a message. Nothing at all: it wasn't from the other side of this
     *  code, or it came twice. One that is missing can't be asked for: the session begins again. */
    @Synchronized fun open(b: ByteArray): Opened {
        if (b.size < 29) return Opened()
        when (b[0]) {
            HELLO, ASK -> {
                val p = try { gcm(Cipher.DECRYPT_MODE, helloTheirs, b.copyOfRange(1, 13), b.copyOf(1), b.copyOfRange(13, b.size)) } catch (_: GeneralSecurityException) { return Opened() }
                if (b[0] == ASK) return Opened(answer = greet())
                val mine = salt
                if (mine == null || p.size != 97 || !p.copyOfRange(81, 97).contentEquals(mine)) return Opened() // an answer to an older hello
                val pub = p.copyOf(65)
                if (pass.other != null && pass.other != Base64.getEncoder().encodeToString(pub)) return Opened() // somebody else with the same code
                try { agree(pub, mine, p.copyOfRange(65, 81)) } catch (_: GeneralSecurityException) { return Opened() }
                salt = null // each hello is answered once
                return Opened(fresh = true)
            }
            SAID -> {
                val key = `in` ?: return Opened()
                val n = ByteBuffer.wrap(b, 1, 8).long
                if (n < got) return Opened()
                val plain = try { gcm(Cipher.DECRYPT_MODE, key, nonce(n), b.copyOf(9), b.copyOfRange(9, b.size)) } catch (_: GeneralSecurityException) { return Opened() }
                if (n > got) return Opened(answer = greet())
                got++
                val size = ByteBuffer.wrap(plain).short.toInt() and 0xffff
                return if (size + 2 > plain.size) Opened() else Opened(said = String(plain, 2, size))
            }
            else -> return Opened()
        }
    }

    private companion object {
        const val HELLO: Byte = 1
        const val SAID: Byte = 2
        const val ASK: Byte = 3
        val SIZES = intArrayOf(256, 1024, 4096, 8448)
    }
}
