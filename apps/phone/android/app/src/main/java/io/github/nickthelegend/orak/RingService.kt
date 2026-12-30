// Keeps the line open while the app isn't on the screen, with the notice Android asks for, and only while there is a laptop: an hour at
// most. No push service has a part in this, so nobody but the relay knows that the phone waits, and the relay knows it by a number.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.PowerManager

class RingService : Service() {
    private var awake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?) = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(Notices.ON_THE_LINE, Notices(OrakApp.of(this)).line(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        runs = true
        if (!OrakApp.of(this).waits) stopSelf()
        else if (awake == null) awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "orak:line").apply { setReferenceCounted(false); acquire(HOUR_MS) }
        return START_STICKY // Android ended it for want of memory: it comes back, and the pass brings it to the same laptop
    }
    override fun onDestroy() {
        runs = false
        awake?.takeIf { it.isHeld }?.release()
        super.onDestroy()
    }

    companion object {
        private const val HOUR_MS = 62 * 60_000L
        @Volatile private var runs = false
        private val OrakApp.waits get() = orak.ring != null && orak.line != RingState.OVER && orak.line != RingState.TAKEN

        /** Starts it, ends it, or has its notice say what is so now. */
        fun tell(app: OrakApp) {
            val service = Intent(app, RingService::class.java)
            when {
                !app.waits -> { if (runs) app.stopService(service); app.onlyOpen = false }
                runs -> app.getSystemService(NotificationManager::class.java).notify(Notices.ON_THE_LINE, Notices(app).line())
                else -> try { app.startForegroundService(service); app.onlyOpen = false } catch (_: IllegalStateException) { app.onlyOpen = true } catch (_: SecurityException) { app.onlyOpen = true }
            }
        }
    }
}

/** The phone was restarted and unlocked, or the app was updated: if the laptop's code still counts, it is on the line again. */
class Restarted : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) RingService.tell(OrakApp.of(ctx))
    }
}
