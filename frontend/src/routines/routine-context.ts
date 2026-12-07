import { createContext, useContext } from 'react'
import type { RoutineHistoryItem, RoutineInput, RoutineOccurrence, RoutineStepInput } from './routine-service'

export interface RoutineDateState { routines: RoutineOccurrence[]; loading: boolean; loaded: boolean; error: string | null }
export interface RoutineHistoryState { items: RoutineHistoryItem[]; loading: boolean; loaded: boolean; error: string | null }
export interface RoutineContextValue {
  userId: string | null
  stateForDate: (date: string) => RoutineDateState
  loadDate: (date: string, force?: boolean) => Promise<void>
  loadRange: (from: string, to: string, force?: boolean) => Promise<void>
  historyForRange: (from: string, to: string) => RoutineHistoryState
  loadHistory: (from: string, to: string, force?: boolean) => Promise<void>
  create: (input: RoutineInput, steps: RoutineStepInput[]) => Promise<void>
  update: (routineId: string, input: RoutineInput, steps: RoutineStepInput[]) => Promise<void>
  archive: (routineId: string, archived: boolean) => Promise<void>
  reorder: (routines: RoutineOccurrence[]) => Promise<void>
  remove: (routineId: string) => Promise<void>
  setStepCompleted: (routineId: string, stepId: string, date: string, completed: boolean) => Promise<void>
}
export const RoutineContext = createContext<RoutineContextValue | null>(null)
export function useRoutineData() {
  const value = useContext(RoutineContext)
  if (!value) throw new Error('useRoutineData must be used inside RoutineProvider')
  return value
}
