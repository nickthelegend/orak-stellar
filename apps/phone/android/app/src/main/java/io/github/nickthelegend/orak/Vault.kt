// Where the keys lie: 32 secret bytes, sealed with AES-256-GCM by a key that Android's Keystore made and never gives away. That key opens
// for one use, after a finger, a face or the phone's own lock. The file is worth nothing on another phone, or after the lock was removed.
// What the relay needs to know this phone by (at most an hour long) is sealed too, with a key that asks nobody: it has to ring by itself.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.app.KeyguardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import java.io.File
import java.io.FileOutputStream
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.ProviderException
import java.security.UnrecoverableKeyException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec

/** Android threw the Keystore's key away, because the phone's lock was removed. What it sealed can't be opened by anybody. */
class KeysAreGone : Exception()

class Vault(private val ctx: Context) {
    private val dir = ctx.noBackupFilesDir
    private val seal = File(dir, "orak.seal")
    private val open = File(dir, "orak.pub")
    private val pass = File(dir, "orak.pass")
    private val store = KeyStore.getInstance(STORE).apply { load(null) }

    /** Does this phone have a lock at all? Without one there is nothing to seal the keys with. */
    val locked get() = ctx.getSystemService(KeyguardManager::class.java).isDeviceSecure

    fun publicKeys(): PublicKeys? = try {
        val b = open.takeIf { it.exists() && seal.exists() }?.readBytes()
        if (b?.size == 32 + 1952) PublicKeys(b.copyOf(32), b.copyOfRange(32, b.size)) else null
    } catch (_: java.io.IOException) { null }

    // ------------------------------------------------------------------ the keys
    /** Makes a new sealing key; the old one, and all it sealed, is gone with that. The cipher works once the phone has seen its owner. */
    fun sealing(): Cipher {
        make()
        return cipher(Cipher.ENCRYPT_MODE, null)
    }
    fun keep(c: Cipher, seed: ByteArray, keys: PublicKeys) {
        val pub = keys.ed + keys.pq
        c.updateAAD(pub) // the seal holds for these public keys and no others
        val body = c.doFinal(seed)
        seal.delete()
        write(open, pub)
        write(seal, byteArrayOf(c.iv.size.toByte()) + c.iv + body) // last: with this file there are keys
    }
    fun opening(): Cipher = try {
        val b = seal.readBytes()
        cipher(Cipher.DECRYPT_MODE, b.copyOfRange(1, 1 + b[0]))
    } catch (_: KeyPermanentlyInvalidatedException) { throw KeysAreGone() } catch (_: UnrecoverableKeyException) { throw KeysAreGone() }
    /** The seed. Whoever asks for it wipes it. */
    fun open(c: Cipher): ByteArray {
        val b = seal.readBytes()
        c.updateAAD(open.readBytes())
        return c.doFinal(b, 1 + b[0], b.size - 1 - b[0])
    }
    fun erase() {
        for (f in listOf(seal, open, pass)) if (f.exists() && !f.delete()) f.writeBytes(ByteArray(0))
        for (k in listOf(KEY, PASS)) if (store.containsAlias(k)) store.deleteEntry(k)
    }

    private fun cipher(mode: Int, iv: ByteArray?) = Cipher.getInstance("AES/GCM/NoPadding").apply {
        val key = store.getKey(KEY, null) as SecretKey? ?: throw KeysAreGone()
        if (iv == null) init(mode, key) else init(mode, key, GCMParameterSpec(128, iv))
    }
    private fun make() {
        if (store.containsAlias(KEY)) store.deleteEntry(KEY)
        // a security chip of its own, where the phone has one that does this; else the processor's secure side
        if (ctx.packageManager.hasSystemFeature(PackageManager.FEATURE_STRONGBOX_KEYSTORE)) try { return generate(true) } catch (_: ProviderException) { } catch (_: GeneralSecurityException) { }
        generate(false)
    }
    private fun generate(chip: Boolean) {
        val spec = KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256)
            .setUserAuthenticationRequired(true).setIsStrongBoxBacked(chip)
        if (EACH_TIME) spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
        else @Suppress("DEPRECATION") spec.setUserAuthenticationValidityDurationSeconds(SECONDS)
        KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).run { init(spec.build()); generateKey() }
    }

    /** What holds the sealing key on this phone, as Android itself says it: "chip", "secure" or "software". */
    fun heldBy(): String = try {
        val key = store.getKey(KEY, null) as SecretKey
        val info = SecretKeyFactory.getInstance(key.algorithm, STORE).getKeySpec(key, KeyInfo::class.java) as KeyInfo
        if (Build.VERSION.SDK_INT >= 31) when (info.securityLevel) {
            KeyProperties.SECURITY_LEVEL_STRONGBOX -> "chip"
            KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT, KeyProperties.SECURITY_LEVEL_UNKNOWN_SECURE -> "secure"
            else -> "software"
        } else @Suppress("DEPRECATION") if (info.isInsideSecureHardware) "secure" else "software"
    } catch (_: Exception) { "software" }

    // ------------------------------------------------------------------ the laptop it is on the line with
    fun keepPass(p: RingPass?) {
        if (p == null) { pass.delete(); return }
        val key = store.getKey(PASS, null) as SecretKey? ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).run {
            init(KeyGenParameterSpec.Builder(PASS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
            generateKey()
        }
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key) }
        write(pass, byteArrayOf(c.iv.size.toByte()) + c.iv + c.doFinal(p.pack()))
    }
    /** The laptop from before this start, while its code still counts. */
    fun pass(): RingPass? = try {
        val b = pass.readBytes()
        val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, store.getKey(PASS, null), GCMParameterSpec(128, b, 1, b[0].toInt())) }
        RingPass.unpack(c.doFinal(b, 1 + b[0], b.size - 1 - b[0])).takeIf { it.until > System.currentTimeMillis() }
    } catch (_: Exception) { null }

    private fun write(f: File, b: ByteArray) {
        val t = File(dir, f.name + ".new")
        FileOutputStream(t).use { it.write(b); it.fd.sync() }
        if (!t.renameTo(f)) throw java.io.IOException("The phone’s storage said no.")
    }

    companion object {
        private const val STORE = "AndroidKeyStore"
        private const val KEY = "orak"
        private const val PASS = "orak.pass"
        /** From Android 11 on a key can ask for a finger or the phone's lock for each single use. On Android 10 it opens for ten seconds after it. */
        val EACH_TIME = Build.VERSION.SDK_INT >= 30
        const val SECONDS = 10
    }
}
