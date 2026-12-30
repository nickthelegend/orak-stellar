// The Orak itself: the firmware's own C, unchanged, for this phone (../cpp/phone.h). It reads what a laptop asks, says what it read,
// and signs with both keys. Between two signatures it holds no secret. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import org.json.JSONObject

object Core {
    const val WORDS = 24
    private const val HOME = 1
    const val REVIEW = 2
    const val SIGNED = 4
    const val REJECTED = 5
    const val REFUSED = 6

    init {
        // the unit tests run the same C on a computer, and say where it is
        System.getProperty("orak.core")?.let { System.load(it) } ?: System.loadLibrary("orak")
        start()
    }

    private external fun start(): ByteArray
    private external fun know(ed: ByteArray, pq: ByteArray): ByteArray
    private external fun forget(): ByteArray
    private external fun line(line: ByteArray): ByteArray
    private external fun holding(on: Boolean): ByteArray
    private external fun sign(id: ByteArray, ent: ByteArray, rc: IntArray): ByteArray
    private external fun reject(id: ByteArray): ByteArray
    private external fun dismiss(): ByteArray
    private external fun screen(): Int
    private external fun ask(): ByteArray
    private external fun publicOf(ent: ByteArray, ed: ByteArray, pq: ByteArray): Boolean
    private external fun wordsOf(ent: ByteArray, words: ShortArray): Boolean
    private external fun entropyOf(words: ShortArray, ent: ByteArray): Boolean
    private external fun wordList(): ByteArray

    private fun lines(b: ByteArray) = String(b, Charsets.UTF_8).split('\n').filter { it.isNotEmpty() }

    /** An Orak that knows these public keys, or none. */
    @Synchronized fun begin(keys: PublicKeys?) {
        forget()
        if (keys != null) know(keys.ed, keys.pq)
    }
    @Synchronized fun keysAre(keys: PublicKeys) = lines(know(keys.ed, keys.pq))
    @Synchronized fun keysGone() = lines(forget())

    /** What it answers to one line from the laptop. */
    @Synchronized fun hear(line: String) = lines(line(line.toByteArray()))
    @Synchronized fun held(on: Boolean) = lines(holding(on))
    @Synchronized fun no(id: String) = lines(reject(id.toByteArray()))
    @Synchronized fun done() = lines(dismiss())
    @get:Synchronized val at: Int get() = screen()
    val resting get() = at == HOME

    class Signature(val ok: Boolean, val lines: List<String>)
    /** Signs the request on its screen, if that is `id`. `seed` is wiped, whatever happens. */
    @Synchronized fun approve(id: String, seed: ByteArray): Signature {
        try {
            val rc = IntArray(1)
            val said = lines(sign(id.toByteArray(), seed, rc))
            return Signature(rc[0] == 0, said)
        } finally {
            seed.fill(0)
        }
    }

    /** What it read in the bytes, or why it won't sign them. */
    @Synchronized fun asked() = JSONObject(String(ask(), Charsets.UTF_8))

    // ---- making keys
    fun publicKeys(seed: ByteArray): PublicKeys {
        val k = PublicKeys(ByteArray(32), ByteArray(1952))
        check(publicOf(seed, k.ed, k.pq)) { "The keys didn’t come up." }
        return k
    }
    fun words(seed: ByteArray) = ShortArray(WORDS).also { check(wordsOf(seed, it)) }
    /** The seed these words stand for, or null: one of them is wrong. */
    fun seed(words: ShortArray): ByteArray? = ByteArray(32).takeIf { entropyOf(words, it) }
    /** BIP39's 2,048 words, in their order. */
    val list: List<String> by lazy { lines(wordList()) }
}

/** The halves of the two keys that anybody may know: ed25519, and ML-DSA-65. */
class PublicKeys(val ed: ByteArray, val pq: ByteArray) {
    val address by lazy { strKey(ed) }
    /** The first bytes of the ML-DSA key's hash, as every Orak shows them. */
    val mark by lazy { "#" + java.security.MessageDigest.getInstance("SHA-256").digest(pq).take(4).joinToString("") { "%02x".format(it) } }

    private companion object {
        /** SEP-23: version, key, CRC-16, in base 32. */
        fun strKey(ed: ByteArray): String {
            val b = byteArrayOf(48) + ed // "G"
            var crc = 0
            for (x in b) {
                crc = crc xor ((x.toInt() and 255) shl 8)
                repeat(8) { crc = if (crc and 0x8000 != 0) (crc shl 1) xor 0x1021 else crc shl 1 }
            }
            val all = b + byteArrayOf(crc.toByte(), (crc shr 8).toByte())
            return all.joinToString("") { (it.toInt() and 255).toString(2).padStart(8, '0') }.chunked(5).joinToString("") { "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[it.toInt(2)].toString() }
        }
    }
}
