package com.aetheros.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "StepSensor",
    permissions = [
        Permission(strings = [Manifest.permission.ACTIVITY_RECOGNITION], alias = "activityRecognition"),
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications"),
    ],
)
class StepSensorPlugin : Plugin() {
    private val store by lazy { StepTrackingStore(context.applicationContext) }

    @PluginMethod
    fun getDiagnostics(call: PluginCall) {
        val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val stepCounter = sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        val result = JSObject()
        result.put("isAndroid", true)
        result.put("manufacturer", Build.MANUFACTURER.orEmpty())
        result.put("model", Build.MODEL.orEmpty())
        result.put("androidVersion", Build.VERSION.RELEASE.orEmpty())
        result.put("apiLevel", Build.VERSION.SDK_INT)
        result.put("activityRecognitionGranted", hasActivityPermission())
        result.put("notificationsAllowed", notificationsAllowed())
        result.put("stepCounter", sensorInfo(stepCounter))
        call.resolve(result)
    }

    @PluginMethod
    fun getState(call: PluginCall) {
        val ownerId = call.getString("ownerId")?.takeIf(String::isNotBlank)
        val timezone = call.getString("timezone")?.takeIf(String::isNotBlank)
        if (ownerId == null || timezone == null) {
            call.reject("A signed-in user and profile timezone are required.")
            return
        }
        val zone = try { StepCounterAccumulator.validateTimezone(timezone) } catch (_: Exception) {
            call.reject("The profile timezone is invalid.")
            return
        }

        val currentOwner = StepTrackingService.activeOwnerId
        if (currentOwner != null && currentOwner != ownerId) {
            store.setEnabled(currentOwner, false, reason = "account-switched")
            context.stopService(Intent(context, StepTrackingService::class.java))
        }

        val existing = store.getConfig(ownerId)
        store.configure(ownerId, zone, existing?.dailyGoal)
        val config = store.getConfig(ownerId)
        call.resolve(stateJson(ownerId, config, zone))
    }

    @PluginMethod
    fun enableTracking(call: PluginCall) {
        val ownerId = call.getString("ownerId")?.takeIf(String::isNotBlank)
        val timezone = call.getString("timezone")?.takeIf(String::isNotBlank)
        val rawGoal = call.getLong("dailyGoal") ?: -1L
        val goal = rawGoal.takeIf { it > 0 }
        if (ownerId == null || timezone == null) {
            call.reject("A signed-in user and profile timezone are required.")
            return
        }
        val zone = try { StepCounterAccumulator.validateTimezone(timezone) } catch (_: Exception) {
            call.reject("The profile timezone is invalid.")
            return
        }
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        if (sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) == null) {
            call.resolve(JSObject().put("started", false).put("reason", "sensor-unavailable"))
            return
        }

        val prior = store.getConfig(ownerId)
        val previousOwner = StepTrackingService.activeOwnerId
        if (previousOwner != null && previousOwner != ownerId) {
            store.setEnabled(previousOwner, false, reason = "account-switched")
            context.stopService(Intent(context, StepTrackingService::class.java))
        }
        store.configure(
            ownerId, zone, goal,
            enabled = true,
            requiresBaseline = true,
            reason = if (prior?.counterState?.lastCounter == null) "tracking-started" else "tracking-resumed",
        )
        call.data.put("aetherosOwnerId", ownerId)
        call.data.put("aetherosTimezone", zone)

        val aliases = mutableListOf<String>()
        if (!hasActivityPermission()) aliases.add("activityRecognition")
        if (Build.VERSION.SDK_INT >= 33 && !hasNotificationPermission()) aliases.add("notifications")
        if (aliases.isNotEmpty()) {
            val preferences = context.getSharedPreferences(StepTrackingService.PREFERENCES, Context.MODE_PRIVATE)
            preferences.edit()
                .putBoolean(StepTrackingService.KEY_PERMISSION_REQUESTED, true)
                .putBoolean(StepTrackingService.KEY_NOTIFICATION_REQUESTED, Build.VERSION.SDK_INT >= 33)
                .apply()
            requestPermissionForAliases(aliases.toTypedArray(), call, "trackingPermissionsResult")
            return
        }
        beginService(call, ownerId, zone)
    }

    @PermissionCallback
    private fun trackingPermissionsResult(call: PluginCall) {
        val ownerId = call.getString("aetherosOwnerId")
        val timezone = call.getString("aetherosTimezone")
        if (ownerId == null || timezone == null) {
            call.reject("The tracking request could not be restored.")
            return
        }
        if (!hasActivityPermission() || !hasNotificationPermission()) {
            store.setEnabled(ownerId, false, reason = if (!hasActivityPermission()) "permission-denied" else "notifications-denied")
            call.resolve(JSObject().apply {
                put("started", false)
                put("permissionDenied", !hasActivityPermission())
                put("notificationPermissionDenied", !hasNotificationPermission())
            })
            return
        }
        beginService(call, ownerId, timezone)
    }

    private fun beginService(call: PluginCall, ownerId: String, timezone: String) {
        if (!notificationsAllowed()) {
            store.setEnabled(ownerId, false, reason = "notifications-disabled")
            call.resolve(JSObject().put("started", false).put("notificationPermissionDenied", true))
            return
        }
        val config = store.getConfig(ownerId)
        val intent = Intent(context, StepTrackingService::class.java)
            .setAction(StepTrackingService.ACTION_START)
            .putExtra(StepTrackingService.EXTRA_OWNER_ID, ownerId)
            .putExtra(StepTrackingService.EXTRA_TIMEZONE, timezone)
            .putExtra(StepTrackingService.EXTRA_GOAL, config?.dailyGoal ?: -1L)
        try {
            ContextCompat.startForegroundService(context, intent)
            call.resolve(JSObject().apply { put("started", true); put("enabled", true) })
        } catch (_: SecurityException) {
            store.markForResume(ownerId, "foreground-permission-required")
            call.resolve(JSObject().put("started", false).put("reason", "foreground-permission-required"))
        } catch (_: RuntimeException) {
            store.markForResume(ownerId, "foreground-service-unavailable")
            call.resolve(JSObject().put("started", false).put("reason", "foreground-service-unavailable"))
        }
    }

    @PluginMethod
    fun stopTracking(call: PluginCall) {
        val ownerId = call.getString("ownerId")?.takeIf(String::isNotBlank)
        if (ownerId == null) {
            call.reject("A signed-in user is required.")
            return
        }
        store.setEnabled(ownerId, false, reason = "tracking-stopped")
        if (StepTrackingService.activeOwnerId == ownerId) context.stopService(Intent(context, StepTrackingService::class.java))
        call.resolve(stateJson(ownerId, store.getConfig(ownerId), store.getConfig(ownerId)?.timezone ?: "UTC"))
    }

    @PluginMethod
    fun stopForLogout(call: PluginCall) {
        StepTrackingService.activeOwnerId?.let { owner ->
            store.setEnabled(owner, false, reason = "signed-out")
            context.stopService(Intent(context, StepTrackingService::class.java))
        }
        call.resolve()
    }

    @PluginMethod
    fun setDailyGoal(call: PluginCall) {
        val ownerId = call.getString("ownerId")?.takeIf(String::isNotBlank)
        if (ownerId == null) {
            call.reject("A signed-in user is required.")
            return
        }
        val raw = call.getLong("dailyGoal") ?: -1L
        if (raw == 0L || raw < -1L) {
            call.reject("Daily step goal must be a positive whole number.")
            return
        }
        store.setGoal(ownerId, raw.takeIf { it > 0 })
        call.resolve(stateJson(ownerId, store.getConfig(ownerId), store.getConfig(ownerId)?.timezone ?: "UTC"))
    }

    @PluginMethod
    fun clearHistory(call: PluginCall) {
        val ownerId = call.getString("ownerId")?.takeIf(String::isNotBlank)
        if (ownerId == null) {
            call.reject("A signed-in user is required.")
            return
        }
        if (StepTrackingService.activeOwnerId == ownerId) context.stopService(Intent(context, StepTrackingService::class.java))
        store.clearHistory(ownerId)
        call.resolve(JSObject().put("cleared", true))
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", context.packageName, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        activity.startActivity(intent)
        call.resolve()
    }

    private fun stateJson(ownerId: String, config: TrackerConfig?, timezone: String): JSObject {
        val zone = StepCounterAccumulator.validateTimezone(timezone)
        val today = StepCounterAccumulator.localDateKey(System.currentTimeMillis(), zone)
        val fromDate = StepCounterAccumulator.addDateDays(today, -6)
        val todayRecord = store.getDay(ownerId, today)
        val history = store.recentDays(ownerId, fromDate, today)
        val result = JSObject().apply {
            put("isAndroid", true)
            put("ownerId", ownerId)
            put("timezone", zone)
            put("todayDate", today)
            put("trackingEnabled", config?.enabled ?: false)
            put("trackingRunning", StepTrackingService.isRunning && StepTrackingService.activeOwnerId == ownerId)
            put("needsResume", config?.needsResume ?: false)
            if (config?.dailyGoal == null) put("dailyGoal", null) else put("dailyGoal", config.dailyGoal)
            put("activityRecognitionGranted", hasActivityPermission())
            put("notificationsAllowed", notificationsAllowed())
            if (todayRecord == null) put("today", null) else put("today", dayJson(todayRecord))
            put("history", com.getcapacitor.JSArray().apply { history.forEach { put(dayJson(it)) } })
        }
        return result
    }

    private fun dayJson(day: DailySteps) = JSObject().apply {
        put("date", day.date); put("steps", day.steps); put("timezone", day.timezone)
        put("coverageStartAt", day.coverageStartAt); put("partial", day.partial)
        put("partialReason", day.partialReason); put("updatedAt", day.updatedAt)
    }

    private fun sensorInfo(sensor: Sensor?): JSObject = JSObject().apply {
        put("available", sensor != null)
        if (sensor != null) { put("name", sensor.name); put("vendor", sensor.vendor); put("version", sensor.version) }
    }

    private fun hasActivityPermission(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
        context.checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

    private fun hasNotificationPermission(): Boolean = Build.VERSION.SDK_INT < 33 ||
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun notificationsAllowed(): Boolean = hasNotificationPermission() &&
        NotificationManagerCompat.from(context).areNotificationsEnabled()
}
