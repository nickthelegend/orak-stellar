// The bell while the app is on the screen. (When it isn't, the notice rings: Notices.kt.) It is a ringtone to Android, so a phone that is
// silent stays silent. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

class Bell(private val app: OrakApp) {
    private val audio = app.getSystemService(AudioManager::class.java)
    private val buzzer: Vibrator = if (Build.VERSION.SDK_INT >= 31) app.getSystemService(VibratorManager::class.java).defaultVibrator else @Suppress("DEPRECATION") (app.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
    private var player: MediaPlayer? = null
    private val enough = Runnable { ring(false) }
    /** when the request came that it rings for */
    var since = 0L
    private val left get() = since + LONG_MS - System.currentTimeMillis()
    /** It hasn't rung for long enough yet. */
    val fresh get() = left > 0
    /** The phone is set to be quiet: then the app's small sounds are off too. */
    val quiet get() = audio.ringerMode != AudioManager.RINGER_MODE_NORMAL

    fun ring(on: Boolean) {
        app.main.removeCallbacks(enough)
        if (!on || !fresh) {
            player?.release()?.also { buzzer.cancel() }
            player = null
            return
        }
        app.main.postDelayed(enough, left)
        if (player != null) return
        player = MediaPlayer.create(app, R.raw.ring, TONE, audio.generateAudioSessionId())?.apply { isLooping = true; start() }
        if (audio.ringerMode != AudioManager.RINGER_MODE_SILENT) buzz(VibrationEffect.createWaveform(BUZZ, 0))
    }
    /** a key that fills, a yes, a no */
    fun tick(ms: Long) { if (audio.ringerMode != AudioManager.RINGER_MODE_SILENT) buzz(VibrationEffect.createOneShot(ms.coerceIn(5, 200), 90)) }
    private fun buzz(e: VibrationEffect) {
        if (Build.VERSION.SDK_INT >= 33) buzzer.vibrate(e, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_RINGTONE)) else @Suppress("DEPRECATION") buzzer.vibrate(e, TONE)
    }

    companion object {
        const val LONG_MS = 45_000L
        val TONE: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        /** two bursts and a pause, as long as the sound: 2.1 s */
        val BUZZ = longArrayOf(50, 360, 110, 360, 1220)
    }
}
