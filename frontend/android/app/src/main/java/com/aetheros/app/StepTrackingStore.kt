package com.aetheros.app

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class TrackerConfig(
    val ownerId: String,
    val timezone: String,
    val enabled: Boolean,
    val needsResume: Boolean,
    val dailyGoal: Long?,
    val counterState: CounterState,
)

data class DailySteps(
    val date: String,
    val steps: Long,
    val timezone: String,
    val coverageStartAt: Long,
    val partial: Boolean,
    val partialReason: String?,
    val updatedAt: Long,
)

class StepTrackingStore(context: Context) : SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("""
            CREATE TABLE tracker_config (
              owner_id TEXT PRIMARY KEY NOT NULL,
              timezone TEXT NOT NULL,
              enabled INTEGER NOT NULL DEFAULT 0,
              needs_resume INTEGER NOT NULL DEFAULT 0,
              daily_goal INTEGER,
              last_counter INTEGER,
              last_observed_at INTEGER,
              boot_count INTEGER,
              counter_timezone TEXT,
              local_date TEXT,
              requires_baseline INTEGER NOT NULL DEFAULT 1,
              partial_reason TEXT
            )
        """.trimIndent())
        db.execSQL("""
            CREATE TABLE daily_steps (
              owner_id TEXT NOT NULL,
              local_date TEXT NOT NULL,
              steps INTEGER NOT NULL DEFAULT 0 CHECK(steps >= 0),
              timezone TEXT NOT NULL,
              coverage_start_at INTEGER NOT NULL,
              partial INTEGER NOT NULL DEFAULT 1,
              partial_reason TEXT,
              updated_at INTEGER NOT NULL,
              PRIMARY KEY(owner_id, local_date)
            )
        """.trimIndent())
        db.execSQL("CREATE INDEX daily_steps_owner_date_idx ON daily_steps(owner_id, local_date DESC)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    @Synchronized
    fun configure(ownerId: String, timezone: String, dailyGoal: Long?, enabled: Boolean? = null, requiresBaseline: Boolean? = null, reason: String? = null) {
        val existing = getConfig(ownerId)
        val zoneChanged = existing != null && existing.timezone != timezone
        val values = ContentValues().apply {
            put("owner_id", ownerId)
            put("timezone", timezone)
            put("enabled", (enabled ?: existing?.enabled ?: false).asInt())
            put("needs_resume", (existing?.needsResume ?: false).asInt())
            if (dailyGoal != null) put("daily_goal", dailyGoal) else if (existing?.dailyGoal == null) putNull("daily_goal")
            putNullableLong("last_counter", if (zoneChanged || requiresBaseline == true) null else existing?.counterState?.lastCounter)
            putNullableLong("last_observed_at", if (zoneChanged || requiresBaseline == true) null else existing?.counterState?.lastObservedAt)
            putNullableInt("boot_count", if (zoneChanged || requiresBaseline == true) null else existing?.counterState?.bootCount)
            put("counter_timezone", if (zoneChanged || requiresBaseline == true) null else existing?.counterState?.timezone)
            put("local_date", if (zoneChanged || requiresBaseline == true) null else existing?.counterState?.localDate)
            put("requires_baseline", (requiresBaseline ?: (zoneChanged || (existing?.counterState?.requiresBaseline ?: true))).asInt())
            put("partial_reason", reason ?: if (zoneChanged) "timezone-changed" else existing?.counterState?.partialReason)
        }
        writableDatabase.insertWithOnConflict("tracker_config", null, values, SQLiteDatabase.CONFLICT_REPLACE)
        if (zoneChanged || requiresBaseline == true) {
            markPartial(ownerId, existing?.counterState?.localDate, reason ?: if (zoneChanged) "timezone-changed" else "tracking-resumed")
        }
    }

    @Synchronized
    fun getConfig(ownerId: String): TrackerConfig? = readableDatabase.rawQuery(
        "SELECT owner_id, timezone, enabled, needs_resume, daily_goal, last_counter, last_observed_at, boot_count, counter_timezone, local_date, requires_baseline, partial_reason FROM tracker_config WHERE owner_id = ?",
        arrayOf(ownerId),
    ).use { cursor ->
        if (!cursor.moveToFirst()) return@use null
        TrackerConfig(
            ownerId = cursor.getString(0), timezone = cursor.getString(1), enabled = cursor.getInt(2) != 0,
            needsResume = cursor.getInt(3) != 0, dailyGoal = cursor.nullableLong(4),
            counterState = CounterState(
                lastCounter = cursor.nullableLong(5), lastObservedAt = cursor.nullableLong(6), bootCount = cursor.nullableInt(7),
                timezone = cursor.getStringOrNull(8), localDate = cursor.getStringOrNull(9), requiresBaseline = cursor.getInt(10) != 0,
                partialReason = cursor.getStringOrNull(11),
            ),
        )
    }

    @Synchronized
    fun recordReading(ownerId: String, counter: Long, timestampMillis: Long, bootCount: Int?, forceBaseline: Boolean = false, forcedReason: String? = null): DailySteps? {
        val config = getConfig(ownerId) ?: return null
        val sample = StepCounterAccumulator.accept(config.counterState, counter, timestampMillis, config.timezone, bootCount, forceBaseline, forcedReason)
        val db = writableDatabase
        db.beginTransaction()
        try {
            val prior = getDay(ownerId, sample.date)
            val newRow = DailySteps(
                date = sample.date,
                steps = (prior?.steps ?: 0L) + sample.delta,
                timezone = config.timezone,
                coverageStartAt = if (prior != null && prior.coverageStartAt <= sample.coverageStartAt) prior.coverageStartAt else sample.coverageStartAt,
                partial = (prior?.partial ?: false) || sample.partial,
                partialReason = sample.partialReason ?: prior?.partialReason,
                updatedAt = timestampMillis,
            )
            saveDay(ownerId, newRow)
            saveCounterState(ownerId, sample.state, needsResume = false)
            db.setTransactionSuccessful()
            return newRow
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun getDay(ownerId: String, date: String): DailySteps? = readableDatabase.rawQuery(
        "SELECT local_date, steps, timezone, coverage_start_at, partial, partial_reason, updated_at FROM daily_steps WHERE owner_id = ? AND local_date = ?",
        arrayOf(ownerId, date),
    ).use { cursor -> if (cursor.moveToFirst()) cursor.toDailySteps() else null }

    @Synchronized
    fun recentDays(ownerId: String, fromDate: String, toDate: String): List<DailySteps> = readableDatabase.rawQuery(
        "SELECT local_date, steps, timezone, coverage_start_at, partial, partial_reason, updated_at FROM daily_steps WHERE owner_id = ? AND local_date BETWEEN ? AND ? ORDER BY local_date DESC",
        arrayOf(ownerId, fromDate, toDate),
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.toDailySteps()) } }

    @Synchronized
    fun setEnabled(ownerId: String, enabled: Boolean, needsResume: Boolean = false, reason: String? = null) {
        val previousDate = getConfig(ownerId)?.counterState?.localDate
        val values = ContentValues().apply {
            put("enabled", enabled.asInt())
            put("needs_resume", needsResume.asInt())
            if (reason != null) put("partial_reason", reason)
            if (enabled && needsResume) put("requires_baseline", 1)
        }
        writableDatabase.update("tracker_config", values, "owner_id = ?", arrayOf(ownerId))
        if (needsResume || !enabled) markPartial(ownerId, previousDate, reason ?: "tracking-interrupted")
    }

    @Synchronized
    fun setGoal(ownerId: String, dailyGoal: Long?) {
        val values = ContentValues().apply { if (dailyGoal == null) putNull("daily_goal") else put("daily_goal", dailyGoal) }
        writableDatabase.update("tracker_config", values, "owner_id = ?", arrayOf(ownerId))
    }

    @Synchronized
    fun markForResume(ownerId: String, reason: String) = setEnabled(ownerId, true, true, reason)

    @Synchronized
    fun markPartial(ownerId: String, date: String?, reason: String) {
        if (date == null) return
        val values = ContentValues().apply { put("partial", 1); put("partial_reason", reason) }
        writableDatabase.update("daily_steps", values, "owner_id = ? AND local_date = ?", arrayOf(ownerId, date))
    }

    @Synchronized
    fun ensureDay(ownerId: String, date: String, timezone: String, startAt: Long, partial: Boolean = false, reason: String? = null) {
        if (getDay(ownerId, date) != null) return
        saveDay(ownerId, DailySteps(date, 0, timezone, startAt, partial, reason, startAt))
    }

    @Synchronized
    fun clearHistory(ownerId: String) {
        writableDatabase.delete("daily_steps", "owner_id = ?", arrayOf(ownerId))
        writableDatabase.delete("tracker_config", "owner_id = ?", arrayOf(ownerId))
    }

    @Synchronized
    fun allOwnerIds(): List<String> = readableDatabase.rawQuery("SELECT owner_id FROM tracker_config WHERE enabled = 1", null).use { cursor ->
        buildList { while (cursor.moveToNext()) add(cursor.getString(0)) }
    }

    private fun saveDay(ownerId: String, day: DailySteps) {
        val values = ContentValues().apply {
            put("owner_id", ownerId); put("local_date", day.date); put("steps", day.steps); put("timezone", day.timezone)
            put("coverage_start_at", day.coverageStartAt); put("partial", day.partial.asInt()); put("partial_reason", day.partialReason); put("updated_at", day.updatedAt)
        }
        writableDatabase.insertWithOnConflict("daily_steps", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun saveCounterState(ownerId: String, state: CounterState, needsResume: Boolean) {
        val values = ContentValues().apply {
            putNullableLong("last_counter", state.lastCounter); putNullableLong("last_observed_at", state.lastObservedAt)
            putNullableInt("boot_count", state.bootCount); put("counter_timezone", state.timezone); put("local_date", state.localDate)
            put("requires_baseline", state.requiresBaseline.asInt()); put("partial_reason", state.partialReason); put("needs_resume", needsResume.asInt())
        }
        writableDatabase.update("tracker_config", values, "owner_id = ?", arrayOf(ownerId))
    }

    companion object {
        private const val DB_NAME = "aetheros_step_tracking.db"
        private const val DB_VERSION = 1
    }
}

private fun Boolean.asInt() = if (this) 1 else 0
private fun android.database.Cursor.nullableLong(index: Int): Long? = if (isNull(index)) null else getLong(index)
private fun android.database.Cursor.nullableInt(index: Int): Int? = if (isNull(index)) null else getInt(index)
private fun android.database.Cursor.getStringOrNull(index: Int): String? = if (isNull(index)) null else getString(index)
private fun android.database.Cursor.toDailySteps() = DailySteps(
    date = getString(0), steps = getLong(1), timezone = getString(2), coverageStartAt = getLong(3),
    partial = getInt(4) != 0, partialReason = getStringOrNull(5), updatedAt = getLong(6),
)

private fun ContentValues.putNullableLong(key: String, value: Long?) { if (value == null) putNull(key) else put(key, value) }
private fun ContentValues.putNullableInt(key: String, value: Int?) { if (value == null) putNull(key) else put(key, value) }
