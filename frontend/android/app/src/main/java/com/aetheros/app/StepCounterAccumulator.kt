package com.aetheros.app

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

data class CounterState(
    val lastCounter: Long? = null,
    val lastObservedAt: Long? = null,
    val bootCount: Int? = null,
    val timezone: String? = null,
    val localDate: String? = null,
    val requiresBaseline: Boolean = true,
    val partialReason: String? = "tracking-started",
)

data class CounterSample(
    val state: CounterState,
    val date: String,
    val delta: Long,
    val coverageStartAt: Long,
    val partial: Boolean,
    val partialReason: String?,
)

/** Converts a reboot-relative sensor value into non-negative, dated deltas. */
object StepCounterAccumulator {
    fun validateTimezone(timezone: String): String {
        require(timezone == "UTC" || TimeZone.getAvailableIDs().contains(timezone)) { "Timezone must be a recognized IANA ID" }
        return timezone
    }

    fun localDateKey(timestampMillis: Long, timezone: String): String = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply {
        this.timeZone = TimeZone.getTimeZone(validateTimezone(timezone))
    }.format(timestampMillis)

    fun startOfDateMillis(date: String, timezone: String): Long {
        val formatter = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).apply {
            isLenient = false
            this.timeZone = TimeZone.getTimeZone(validateTimezone(timezone))
        }
        return requireNotNull(formatter.parse(date)).time
    }

    fun addDateDays(date: String, amount: Int): String {
        val calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.ROOT)
        calendar.timeInMillis = startOfDateMillis(date, "UTC")
        calendar.add(Calendar.DAY_OF_MONTH, amount)
        return localDateKey(calendar.timeInMillis, "UTC")
    }

    fun accept(
        previous: CounterState,
        counter: Long,
        timestampMillis: Long,
        timezone: String,
        bootCount: Int?,
        forceBaseline: Boolean = false,
        forcedReason: String? = null,
    ): CounterSample {
        require(counter >= 0) { "Counter readings cannot be negative" }
        val zone = validateTimezone(timezone)
        val date = localDateKey(timestampMillis, zone)
        val reason = when {
            forceBaseline -> forcedReason ?: "tracking-resumed"
            previous.timezone != null && previous.timezone != timezone -> "timezone-changed"
            previous.bootCount != null && bootCount != null && previous.bootCount != bootCount -> "device-restarted"
            previous.lastCounter != null && counter < previous.lastCounter -> "counter-reset"
            previous.requiresBaseline -> previous.partialReason ?: "tracking-resumed"
            previous.lastCounter == null -> previous.partialReason ?: "tracking-started"
            else -> null
        }
        val baselineNeeded = reason != null
        val delta = if (baselineNeeded) 0L else (counter - (previous.lastCounter ?: counter)).coerceAtLeast(0L)
        val dateChanged = previous.localDate != null && previous.localDate != date
        val coverageStart = when {
            baselineNeeded -> timestampMillis
            dateChanged -> startOfDateMillis(date, zone)
            previous.localDate == date && previous.lastObservedAt != null -> previous.lastObservedAt
            else -> timestampMillis
        }
        val partial = baselineNeeded || (previous.localDate == null && reason != null)
        val state = CounterState(
            lastCounter = counter,
            lastObservedAt = timestampMillis,
            bootCount = bootCount,
            timezone = zone,
            localDate = date,
            requiresBaseline = false,
            partialReason = if (partial) reason else null,
        )
        return CounterSample(state, date, delta, coverageStart, partial, reason)
    }

    fun pause(previous: CounterState, reason: String): CounterState = previous.copy(
        requiresBaseline = true,
        partialReason = reason,
    )
}
