import { createContext, useContext } from 'react'
import type { DailyStepRecord, EnableTrackingResult, StepSensorDiagnostics, StepTrackingState } from './step-sensor'

export type StepTrackingContextValue = {
  isAndroid: boolean
  loading: boolean
  diagnostics: StepSensorDiagnostics | null
  state: StepTrackingState | null
  error: string | null
  refresh: () => Promise<void>
  enable: (dailyGoal: number | null) => Promise<EnableTrackingResult>
  stop: () => Promise<void>
  setGoal: (dailyGoal: number | null) => Promise<void>
  clearHistory: () => Promise<void>
}

export const StepTrackingContext = createContext<StepTrackingContextValue | null>(null)

export function useStepTracking() {
  const context = useContext(StepTrackingContext)
  if (!context) throw new Error('useStepTracking must be used inside StepTrackingProvider')
  return context
}

export function latestStepRecord(state: StepTrackingState | null): DailyStepRecord | null {
  return state?.today ?? null
}
