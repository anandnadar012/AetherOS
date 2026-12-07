import { createContext, useContext } from 'react'
import type { Habit, HabitInput, HabitLog, HabitLogInput } from './habit-service'

export interface HabitContextValue {
  userId: string | null
  habits: Habit[]
  habitsLoading: boolean
  habitsLoaded: boolean
  habitsError: string | null
  refreshHabits: (expectedUserId?: string) => Promise<Habit[]>
  logsForRange: (from: string, to: string) => HabitLog[]
  loadLogs: (from: string, to: string, force?: boolean) => Promise<void>
  logsLoadingForRange: (from: string, to: string) => boolean
  logsLoadedForRange: (from: string, to: string) => boolean
  logsErrorForRange: (from: string, to: string) => string | null
  createHabit: (input: HabitInput) => Promise<void>
  updateHabit: (habitId: string, input: HabitInput) => Promise<void>
  archiveHabit: (habitId: string, archived: boolean) => Promise<void>
  saveLog: (habitId: string, date: string, input: HabitLogInput) => Promise<void>
  undoLog: (habitId: string, date: string) => Promise<void>
}

export const HabitContext = createContext<HabitContextValue | null>(null)

export function useHabitData() {
  const context = useContext(HabitContext)
  if (!context) throw new Error('useHabitData must be used inside HabitProvider')
  return context
}
