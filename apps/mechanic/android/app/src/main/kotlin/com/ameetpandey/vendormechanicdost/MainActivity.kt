package com.ameetpandey.vendormechanicdost

import android.app.NotificationChannel
import android.app.NotificationManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("updates", getString(R.string.channel_updates), NotificationManager.IMPORTANCE_HIGH))
        // Loud and long, like a phone call: a truck is waiting on the road.
        val sound = Uri.parse("android.resource://$packageName/${R.raw.alert}")
        manager.createNotificationChannel(NotificationChannel("job_alerts", getString(R.string.channel_jobs), NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(sound, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build())
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
        })
    }
}
