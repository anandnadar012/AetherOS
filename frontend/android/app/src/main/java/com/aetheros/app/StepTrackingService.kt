package com.aetheros.app

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import android.content.pm.ServiceInfo
import java.util.Calendar
import java.util.TimeZone

class StepTrackingService : Service(), SensorEventListener {
    private lateinit var store: StepTrackingStore
    private lateinit var sensorManager: SensorManager
    private var ownerId: String? = null
    private var lastNotificationAt = 0L
    private val handler = Handler(Looper.getMainLooper())

    private val permissionCheck = object : Runnable {
        override fun run() {
            val owner = ownerId ?: return
            if (!hasActivityPermission() || !notificationsAllowed()) {
                store.markForResume(owner, if (!hasActivityPermission()) "permission-revoked" else "notifications-disabled")
                stopSelf()
                return
            }
            handler.postDelayed(this, PERMISSION_CHECK_INTERVAL)
        }
    }

    private val midnightRefresh = object : Runnable {
        override fun run() {
            val owner = ownerId ?: return
            val config = store.getConfig(owner) ?: return
            val now = System.currentTimeMillis()
            val date = StepCounterAccumulator.localDateKey(now, config.timezone)
            val start = StepCounterAccumulator.startOfDateMillis(date, config.timezone)
            store.ensureDay(owner, date, config.timezone, start)
            sensorManager.unregisterListener(this@StepTrackingService)
            stepCounter()?.let { sensorManager.registerListener(this@StepTrackingService, it, SensorManager.SENSOR_DELAY_NORMAL) }
            updateNotification()
            scheduleMidnight(config.timezone)
        }
    }

    override fun onCreate() {
        super.onCreate()
        store = StepTrackingStore(applicationContext)
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as SensorManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        if (action == ACTION_STOP) {
            ownerId?.let { store.setEnabled(it, false, reason = "tracking-stopped") }
            stopSelf()
            return START_NOT_STICKY
        }

        val requestedOwner = intent?.getStringExtra(EXTRA_OWNER_ID)
        val config = requestedOwner?.let(store::getConfig)
            ?: store.allOwnerIds().firstOrNull()?.let(store::getConfig)
        if (config == null || !config.enabled) {
            stopSelf()
            return START_NOT_STICKY
        }
        ownerId = config.ownerId
        activeOwnerId = config.ownerId

        if (!hasActivityPermission() || !notificationsAllowed() || stepCounter() == null) {
            store.markForResume(config.ownerId, when {
                !hasActivityPermission() -> "permission-revoked"
                !notificationsAllowed() -> "notifications-disabled"
                else -> "sensor-unavailable"
            })
            stopSelf()
            return START_NOT_STICKY
        }

        try {
            startAsForeground()
        } catch (_: SecurityException) {
            store.markForResume(config.ownerId, "foreground-permission-required")
            stopSelf()
            return START_NOT_STICKY
        } catch (_: RuntimeException) {
            store.markForResume(config.ownerId, "foreground-service-unavailable")
            stopSelf()
            return START_NOT_STICKY
        }

        if (action == ACTION_BOOT_RESUME || intent == null) {
            store.markForResume(config.ownerId, if (action == ACTION_BOOT_RESUME) "device-restarted" else "tracking-interrupted")
        }
        val latestConfig = store.getConfig(config.ownerId) ?: config
        if (latestConfig.counterState.requiresBaseline.not() && action == ACTION_START) {
            store.markForResume(config.ownerId, "tracking-resumed")
        }
        val registered = stepCounter()?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL) } ?: false
        if (!registered) {
            store.markForResume(config.ownerId, "sensor-unavailable")
            stopSelf()
            return START_NOT_STICKY
        }

        store.setEnabled(config.ownerId, true)
        handler.removeCallbacks(permissionCheck)
        handler.postDelayed(permissionCheck, PERMISSION_CHECK_INTERVAL)
        handler.removeCallbacks(midnightRefresh)
        scheduleMidnight(latestConfig.timezone)
        isRunning = true
        updateNotification()
        return START_STICKY
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (event.sensor.type != Sensor.TYPE_STEP_COUNTER) return
        val owner = ownerId ?: return
        val value = event.values.firstOrNull()?.toDouble() ?: return
        if (!value.isFinite() || value < 0) return
        try {
            store.recordReading(owner, value.toLong(), System.currentTimeMillis(), currentBootCount())
            val now = System.currentTimeMillis()
            if (now - lastNotificationAt >= NOTIFICATION_UPDATE_INTERVAL) {
                updateNotification()
                lastNotificationAt = now
            }
        } catch (_: SecurityException) {
            store.markForResume(owner, "permission-revoked")
            stopSelf()
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Keep the opt-in foreground service running when the app's recent-task card is dismissed.
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        handler.removeCallbacks(permissionCheck)
        handler.removeCallbacks(midnightRefresh)
        if (::sensorManager.isInitialized) sensorManager.unregisterListener(this)
        ownerId?.let { owner -> store.getConfig(owner)?.takeIf { it.enabled }?.let { store.markForResume(owner, "tracking-interrupted") } }
        activeOwnerId = null
        isRunning = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startAsForeground() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(): Notification {
        val owner = ownerId
        val config = owner?.let(store::getConfig)
        val date = config?.let { StepCounterAccumulator.localDateKey(System.currentTimeMillis(), it.timezone) }
        val steps = if (owner != null && date != null) store.getDay(owner, date)?.steps else null
        val openIntent = PendingIntent.getActivity(
            this, OPEN_REQUEST, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val stopIntent = PendingIntent.getBroadcast(
            this, STOP_REQUEST, Intent(this, StopStepTrackingReceiver::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val message = steps?.let { "$it steps recorded today" } ?: "Recording steps on this device"
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("AetherOS step tracking is on")
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$message. Activity is stored only on this device. Tap Stop tracking to turn it off."))
            .setContentIntent(openIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .addAction(android.R.drawable.ic_media_pause, "Stop tracking", stopIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun updateNotification() {
        if (!notificationsAllowed()) return
        try { NotificationManagerCompat.from(this).notify(NOTIFICATION_ID, buildNotification()) } catch (_: SecurityException) { }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Step tracking", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Ongoing notice while AetherOS records steps on this device"
            setShowBadge(false)
        })
    }

    private fun scheduleMidnight(timezone: String) {
        val zone = try { TimeZone.getTimeZone(StepCounterAccumulator.validateTimezone(timezone)) } catch (_: Exception) { TimeZone.getDefault() }
        val next = Calendar.getInstance(zone).apply {
            set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            add(Calendar.DAY_OF_MONTH, 1)
        }
        val delay = (next.timeInMillis - System.currentTimeMillis()).coerceAtLeast(1_000L)
        handler.postDelayed(midnightRefresh, delay)
    }

    private fun stepCounter(): Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)

    private fun hasActivityPermission(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
        checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

    private fun notificationsAllowed(): Boolean =
        (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(this).areNotificationsEnabled()

    private fun currentBootCount(): Int? = try {
        Settings.Global.getInt(contentResolver, Settings.Global.BOOT_COUNT, -1).takeIf { it >= 0 }
    } catch (_: Exception) { null }

    companion object {
        const val ACTION_START = "com.aetheros.app.action.START_STEP_TRACKING"
        const val ACTION_BOOT_RESUME = "com.aetheros.app.action.BOOT_RESUME_STEP_TRACKING"
        const val ACTION_STOP = "com.aetheros.app.action.STOP_STEP_TRACKING"
        const val EXTRA_OWNER_ID = "owner_id"
        const val EXTRA_TIMEZONE = "timezone"
        const val EXTRA_GOAL = "daily_goal"
        const val CHANNEL_ID = "aetheros-step-tracking"
        const val NOTIFICATION_ID = 4812
        const val PREFERENCES = "step_sensor_diagnostic"
        const val KEY_PERMISSION_REQUESTED = "activity_recognition_requested"
        const val KEY_NOTIFICATION_REQUESTED = "notification_permission_requested"
        private const val OPEN_REQUEST = 4813
        private const val STOP_REQUEST = 4814
        private const val PERMISSION_CHECK_INTERVAL = 60_000L
        private const val NOTIFICATION_UPDATE_INTERVAL = 15_000L

        @Volatile var isRunning: Boolean = false
            private set
        @Volatile var activeOwnerId: String? = null
            private set
    }
}

class StopStepTrackingReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val store = StepTrackingStore(context.applicationContext)
        store.allOwnerIds().forEach { store.setEnabled(it, false, reason = "tracking-stopped") }
        context.stopService(Intent(context, StepTrackingService::class.java))
    }
}

class StepTrackingBootReceiver : android.content.BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
        val store = StepTrackingStore(context.applicationContext)
        val owner = store.allOwnerIds().firstOrNull() ?: return
        val config = store.getConfig(owner) ?: return
        if (!config.enabled) return
        val hasActivity = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || context.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
        val hasNotifications = (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) && NotificationManagerCompat.from(context).areNotificationsEnabled()
        if (!hasActivity || !hasNotifications) {
            store.markForResume(owner, if (!hasActivity) "permission-revoked" else "notifications-disabled")
            return
        }
        store.markForResume(owner, "device-restarted")
        val serviceIntent = Intent(context, StepTrackingService::class.java)
            .setAction(StepTrackingService.ACTION_BOOT_RESUME)
            .putExtra(StepTrackingService.EXTRA_OWNER_ID, owner)
            .putExtra(StepTrackingService.EXTRA_TIMEZONE, config.timezone)
            .putExtra(StepTrackingService.EXTRA_GOAL, config.dailyGoal ?: -1L)
        try {
            androidx.core.content.ContextCompat.startForegroundService(context, serviceIntent)
        } catch (_: SecurityException) {
            store.markForResume(owner, "foreground-permission-required")
        } catch (_: RuntimeException) {
            store.markForResume(owner, "tracking-resume-required")
        }
    }
}
