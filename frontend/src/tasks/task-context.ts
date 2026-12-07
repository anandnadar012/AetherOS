import { createContext, useContext } from 'react'
import type { OneTimeTask, RecurringTaskInput, RecurringTaskOccurrence, Task, TaskInput } from './task-service'

export interface TaskListState {
  tasks: Task[]
  loading: boolean
  error: string | null
  loaded: boolean
}

export interface TaskContextValue {
  userId: string | null
  stateForDate: (date: string) => TaskListState
  loadDate: (date: string, force?: boolean) => Promise<void>
  loadRange: (from: string, to: string, force?: boolean) => Promise<void>
  createOneTime: (date: string, input: TaskInput) => Promise<void>
  createRecurring: (date: string, input: RecurringTaskInput) => Promise<void>
  updateOneTime: (date: string, task: OneTimeTask, input: TaskInput) => Promise<void>
  updateRecurring: (date: string, task: RecurringTaskOccurrence, input: RecurringTaskInput) => Promise<void>
  removeOneTime: (task: OneTimeTask) => Promise<void>
  removeRecurring: (date: string, task: RecurringTaskOccurrence) => Promise<void>
  skipRecurring: (date: string, task: RecurringTaskOccurrence) => Promise<void>
  restoreRecurring: (date: string, task: RecurringTaskOccurrence) => Promise<void>
  stopRecurring: (date: string, task: RecurringTaskOccurrence, endDate: string) => Promise<void>
  setCompleted: (task: Task, completed: boolean) => Promise<void>
  reorder: (date: string, tasks: Task[]) => Promise<void>
}

export const TaskContext = createContext<TaskContextValue | null>(null)

export function useTaskData() {
  const context = useContext(TaskContext)
  if (!context) throw new Error('useTaskData must be used inside TaskProvider')
  return context
}
