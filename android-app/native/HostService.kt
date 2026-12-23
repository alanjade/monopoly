package com.jaladedev.lagostycoon

// Not yet tried on a device. Foreground service: Android stops background apps, which would end the room.
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.Process
import android.os.PowerManager
import androidx.core.app.NotificationCompat

class HostService : Service() {
  private var wake: PowerManager.WakeLock? = null
  private var wifi: WifiManager.WifiLock? = null

  override fun onCreate() {
    super.onCreate()
    // Channels arrived in Android 8; the app still installs on Android 7.
    if (Build.VERSION.SDK_INT >= 26) {
      val nm = getSystemService(NotificationManager::class.java)
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Hosting a game", NotificationManager.IMPORTANCE_LOW))
    }
    val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    val stop = PendingIntent.getService(this, 1, Intent(this, HostService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
    val note: Notification = NotificationCompat.Builder(this, CHANNEL)
      .setContentTitle("Lagos Tycoon")
      .setContentText("Hosting a game. Close the app to end it.")
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentIntent(open)
      .setOngoing(true)
      .addAction(0, "End game", stop)
      .build()
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(1, note)

    wake = (getSystemService(Context.POWER_SERVICE) as PowerManager)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lagos:host").apply { acquire() }
    wifi = (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
      .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "lagos:host").apply { acquire() }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) endGame()
    return START_NOT_STICKY
  }

  /** The app was swiped away from the recent apps list: end the room, as the notification says. */
  override fun onTaskRemoved(rootIntent: Intent?) { endGame() }

  /** Stop hosting. The Node server lives in this process, so ending the process ends the room. */
  private fun endGame() {
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
    Process.killProcess(Process.myPid())
  }

  override fun onDestroy() {
    wake?.release(); wifi?.release()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  companion object { const val CHANNEL = "host"; const val ACTION_STOP = "com.jaladedev.lagostycoon.STOP" }
}
