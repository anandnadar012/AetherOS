import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isNativeAndroid, StepSensor } from './step-sensor'
import { StepTrackingContext, type StepTrackingContextValue } from './step-tracking-context'
import type { StepSensorDiagnostics, StepTrackingState } from './step-sensor'

export function StepTrackingProvider({ ownerId, timezone, children }: { ownerId: string; timezone: string; children: ReactNode }) {
  const native = isNativeAndroid()
  const [diagnostics, setDiagnostics] = useState<StepSensorDiagnostics | null>(null)
  const [state, setState] = useState<StepTrackingState | null>(null)
  const [loading, setLoading] = useState(native)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    if (!native) return
    const request = ++requestId.current
    try {
      const results = await Promise.allSettled([
        StepSensor.getDiagnostics(),
        StepSensor.getState({ ownerId, timezone }),
      ])
      if (request !== requestId.current) return
      const [diagnosticResult, stateResult] = results
      if (diagnosticResult.status === 'fulfilled') setDiagnostics(diagnosticResult.value)
      if (stateResult.status === 'fulfilled') setState(stateResult.value)
      else setError('Step tracking information is unavailable. Try refreshing this page.')
      if (diagnosticResult.status === 'fulfilled' || stateResult.status === 'fulfilled') setError(null)
      if (diagnosticResult.status === 'rejected' && stateResult.status === 'rejected') {
        setError('Android step tracking is unavailable. Close and reopen AetherOS, then try again.')
      }
    } finally {
      if (request === requestId.current) setLoading(false)
    }
  }, [native, ownerId, timezone])

  useEffect(() => {
    if (!native) return
    void refresh()
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 15_000)
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      requestId.current += 1
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [native, refresh])

  const enable = useCallback(async (dailyGoal: number | null) => {
    if (!native) return { started: false, reason: 'android-only' }
    const result = await StepSensor.enableTracking({ ownerId, timezone, dailyGoal })
    if (result.started) {
      setState(current => current ? { ...current, trackingEnabled: true, trackingRunning: false, needsResume: false, dailyGoal } : current)
      window.setTimeout(() => { void refresh() }, 750)
    } else {
      await refresh()
    }
    return result
  }, [native, ownerId, refresh, timezone])

  const stop = useCallback(async () => {
    await StepSensor.stopTracking({ ownerId })
    await refresh()
  }, [ownerId, refresh])

  const setGoal = useCallback(async (dailyGoal: number | null) => {
    await StepSensor.setDailyGoal({ ownerId, dailyGoal })
    await refresh()
  }, [ownerId, refresh])

  const clearHistory = useCallback(async () => {
    await StepSensor.clearHistory({ ownerId })
    setState(current => current ? { ...current, trackingEnabled: false, trackingRunning: false, needsResume: false, today: null, history: [], dailyGoal: null } : current)
    await refresh()
  }, [ownerId, refresh])

  const stateMatchesOwner = state?.ownerId === ownerId
  const scopedState = stateMatchesOwner ? state : null
  const scopedLoading = loading || (native && !stateMatchesOwner)
  const value = useMemo<StepTrackingContextValue>(() => ({
    isAndroid: native, loading: scopedLoading, diagnostics, state: scopedState, error, refresh, enable, stop, setGoal, clearHistory,
  }), [native, scopedLoading, diagnostics, scopedState, error, refresh, enable, stop, setGoal, clearHistory])

  return <StepTrackingContext.Provider value={value}>{children}</StepTrackingContext.Provider>
}

