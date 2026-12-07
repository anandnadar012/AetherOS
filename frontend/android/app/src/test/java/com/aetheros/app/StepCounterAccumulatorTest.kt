package com.aetheros.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class StepCounterAccumulatorTest {
    @Test
    fun incrementsAreAddedOnceAndCounterSensorIsTheOnlySource() {
        val first = sample(CounterState(), 100, "2026-11-19T10:00:00Z")
        assertEquals(0L, first.delta)
        assertTrue(first.partial)

        val next = sample(first.state, 110, "2026-11-19T10:01:00Z")
        assertEquals(10L, next.delta)
        val duplicate = sample(next.state, 110, "2026-11-19T10:01:10Z")
        assertEquals(0L, duplicate.delta)
    }

    @Test
    fun midnightUsesProfileTimezoneDateKey() {
        val before = sample(CounterState(), 200, "2026-11-19T18:29:00Z", zone = "Asia/Kolkata")
        val after = sample(before.state, 205, "2026-11-19T18:31:00Z", zone = "Asia/Kolkata")
        assertEquals("2026-11-19", before.date)
        assertEquals("2026-11-20", after.date)
        assertEquals(5L, after.delta)
        assertEquals("2026-11-20", StepCounterAccumulator.localDateKey(Instant.parse("2026-11-19T18:31:00Z").toEpochMilli(), "Asia/Kolkata"))
    }

    @Test
    fun rebootAndCounterResetStartNewPartialBaselinesWithoutNegativeDeltas() {
        val started = sample(CounterState(), 500, "2026-11-19T08:00:00Z", boot = 7)
        val rebooted = sample(started.state, 4, "2026-11-19T09:00:00Z", boot = 8)
        assertEquals(0L, rebooted.delta)
        assertEquals("device-restarted", rebooted.partialReason)
        val reset = sample(rebooted.state, 1, "2026-11-19T09:01:00Z", boot = 8)
        assertEquals(0L, reset.delta)
        assertEquals("counter-reset", reset.partialReason)
    }

    @Test
    fun firstActivationIsMarkedPartial() {
        val reading = sample(CounterState(), 82, "2026-11-19T13:47:00Z")
        assertTrue(reading.partial)
        assertEquals("tracking-started", reading.partialReason)
        assertEquals(0L, reading.delta)
    }

    @Test
    fun timezoneChangeResetsBaselineAndMarksCoveragePartial() {
        val first = sample(CounterState(), 80, "2026-11-19T23:50:00Z", zone = "UTC")
        val moved = sample(first.state, 90, "2026-11-20T00:10:00Z", zone = "America/Los_Angeles")
        assertEquals("2026-11-19", moved.date)
        assertEquals(0L, moved.delta)
        assertTrue(moved.partial)
        assertEquals("timezone-changed", moved.partialReason)
    }

    @Test
    fun interruptionResumeDoesNotBackfillAnUnobservedGap() {
        val first = sample(CounterState(), 120, "2026-11-19T08:00:00Z")
        val paused = StepCounterAccumulator.pause(first.state, "tracking-interrupted")
        val resumed = sample(paused, 240, "2026-11-19T11:00:00Z")
        assertEquals(0L, resumed.delta)
        assertEquals("tracking-interrupted", resumed.partialReason)
        val next = sample(resumed.state, 243, "2026-11-19T11:01:00Z")
        assertEquals(3L, next.delta)
    }

    @Test
    fun permissionRevocationRequiresANewBaselineOnResume() {
        val active = sample(CounterState(), 400, "2026-11-19T08:00:00Z")
        val revoked = StepCounterAccumulator.pause(active.state, "permission-revoked")
        val regranted = sample(revoked, 415, "2026-11-19T09:00:00Z")
        assertEquals(0L, regranted.delta)
        assertEquals("permission-revoked", regranted.partialReason)
    }

    @Test
    fun daylightSavingDateBoundaryUsesTheNamedZone() {
        assertEquals("2026-03-08", StepCounterAccumulator.localDateKey(Instant.parse("2026-03-08T08:30:00Z").toEpochMilli(), "America/Los_Angeles"))
        assertFalse(StepCounterAccumulator.startOfDateMillis("2026-03-08", "America/Los_Angeles") == StepCounterAccumulator.startOfDateMillis("2026-03-09", "America/Los_Angeles") - 86_400_000L)
    }

    private fun sample(state: CounterState, value: Long, at: String, zone: String = "UTC", boot: Int? = 1): CounterSample =
        StepCounterAccumulator.accept(state, value, Instant.parse(at).toEpochMilli(), zone, boot)
}
