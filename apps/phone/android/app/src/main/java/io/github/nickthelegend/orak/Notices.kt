// What Orak says when the app isn't on the screen: that it is on the line, and that a laptop asks. What is asked stands in neither: it is
// read in full in the app, or not at all. Copyright (c) 2026 Nivesh Gajengi. MIT License.
package io.github.nickthelegend.orak

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import org.json.JSONObject

class Notices(private val app: OrakApp) {
    private val m = app.getSystemService(NotificationManager::class.java)

    val allowed get() = m.areNotificationsEnabled() && m.getNotificationChannel(ASKS)?.importance != NotificationManager.IMPORTANCE_NONE &&
        (Build.VERSION.SDK_INT < 33 || app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

    fun channels() {
        m.createNotificationChannel(NotificationChannel(LINE, "On the line", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        m.createNotificationChannel(NotificationChannel(ASKS, "A laptop asks", NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(Uri.parse("${ContentResolver.SCHEME_ANDROID_RESOURCE}://${app.packageName}/raw/ring"), Bell.TONE)
            enableVibration(true)
            vibrationPattern = Bell.BUZZ
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC // it says nothing about what is asked
        })
        m.createNotificationChannel(NotificationChannel(STILL, "Still waiting, or refused", NotificationManager.IMPORTANCE_LOW))
    }
    private fun open(): PendingIntent = PendingIntent.getActivity(app, 0, Intent(app, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
    private fun press(what: String, id: String = "") = PendingIntent.getBroadcast(app, 0, Intent(app, Presses::class.java).setAction(what).setData(Uri.fromParts("orak", id.ifEmpty { "-" }, null)), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun notice(channel: String, title: String, text: String) = Notification.Builder(app, channel).setSmallIcon(R.drawable.icon_one).setColor(app.getColor(R.color.copper))
        .setContentTitle(title).setContentText(text).setContentIntent(open()).setVisibility(Notification.VISIBILITY_PUBLIC)
    private fun action(text: String, p: PendingIntent) = Notification.Action.Builder(null as Icon?, text, p).build()

    /** The lasting one of the service. */
    fun line(): Notification {
        val until = app.orak.ring?.pass?.until ?: 0
        return notice(LINE, when (app.orak.line) { RingState.OFFLINE -> "No connection"; RingState.AWAY -> "The laptop is gone"; else -> "Waiting for your laptop" }, "Orak rings when it asks.")
            .setOngoing(true).setCategory(Notification.CATEGORY_SERVICE).addAction(action("Hang up", press(HANG_UP)))
            .apply { if (until > System.currentTimeMillis()) setWhen(until).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true) else setShowWhen(false) }
            .apply { if (Build.VERSION.SDK_INT >= 31) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE) }
            .build()
    }

    /** `loud`: it rings until somebody answers, and lights the screen of a phone that lies there locked. */
    fun ask(ask: JSONObject, loud: Boolean) {
        val id = ask.getString("id")
        val pick = PendingIntent.getActivity(app, 0, Intent(app, MainActivity::class.java).setAction(PICK_UP)
            .setData(Uri.fromParts("orak", id, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)
        val n = notice(if (loud) ASKS else STILL, "A laptop asks", "Open Orak to read it.").setCategory(Notification.CATEGORY_CALL).setOngoing(true).setWhen(app.bell.since)
            .setContentIntent(pick).addAction(action("Reject", press(REJECT, id))).addAction(action("Pick up", pick))
        if (loud) {
            n.setFullScreenIntent(open(), true)
            app.main.removeCallbacks(app.later)
            app.main.postDelayed(app.later, Bell.LONG_MS)
        }
        m.notify(ASK, n.build().apply { if (loud) flags = flags or Notification.FLAG_INSISTENT })
    }
    fun quiet() {
        app.main.removeCallbacks(app.later)
        m.cancel(ASK)
    }
    fun refused(ask: JSONObject) = m.notify(NO, notice(STILL, "Not signed", if (ask.optString("refused").contains("testnet")) "A laptop asked for real money." else "Orak can’t read what was asked.").setAutoCancel(true).build())

    companion object {
        const val LINE = "line"
        const val ASKS = "asks"
        const val STILL = "still"
        const val ON_THE_LINE = 1
        private const val ASK = 2
        private const val NO = 3
        const val PICK_UP = "pick up"
        const val REJECT = "reject"
        const val HANG_UP = "hang up"
    }
}

/** The two keys on the notices. */
class Presses : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val orak = OrakApp.of(ctx).orak
        when (intent.action) {
            Notices.REJECT -> if (orak.reject(intent.data?.schemeSpecificPart ?: return)) orak.dismiss()
            Notices.HANG_UP -> orak.hangUp()
        }
    }
}
