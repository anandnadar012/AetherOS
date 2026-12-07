import type { RoutineOccurrence } from '../routines/routine-service'
import type { Task } from '../tasks/task-service'
import { shiftDateKey } from '../tasks/task-date.ts'

export type PlannerMode = 'day' | 'week' | 'month'
export type PlannerFilter = 'all' | 'tasks' | 'habits' | 'routines'
export type PlannerTimelineItem =
  | { id: string; kind: 'task' | 'recurring_task'; title: string; time: string | null; completed: boolean; task: Task }
  | { id: string; kind: 'routine'; title: string; time: string | null; completed: false; routine: RoutineOccurrence }
  | { id: string; kind: 'routine_step'; title: string; time: string | null; completed: boolean; routine: RoutineOccurrence; stepId: string }

export function weekStartKey(date: string) {
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay() || 7
  return shiftDateKey(date, 1 - weekday)
}
export function plannerWeekRange(date: string) {
  const from = weekStartKey(date)
  return { from, to: shiftDateKey(from, 6) }
}
export function plannerMonthRange(date: string) {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const first = String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-01'
  const lastDay = new Date(Date.UTC(year, month, 0, 12)).getUTCDate()
  const last = first.slice(0, 8) + String(lastDay).padStart(2, '0')
  const weekday = new Date(last + 'T12:00:00Z').getUTCDay() || 7
  return { from: weekStartKey(first), to: shiftDateKey(last, 7 - weekday), month: first.slice(0, 7) }
}
export function shiftMonthKey(date: string, offset: number) {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const shifted = new Date(Date.UTC(year, month - 1 + offset, 1, 12))
  return String(shifted.getUTCFullYear()).padStart(4, '0') + '-' + String(shifted.getUTCMonth() + 1).padStart(2, '0') + '-01'
}
export function datesInRange(from: string, to: string) {
  const dates: string[] = []
  for (let date = from; date && date <= to; date = shiftDateKey(date, 1)) dates.push(date)
  return dates
}
export function composeDayTimeline(tasks: Task[], routines: RoutineOccurrence[]): PlannerTimelineItem[] {
  const items: PlannerTimelineItem[] = []
  for (const task of tasks) items.push({
    id: task.taskType + ':' + task.id + ':' + (task.taskType === 'recurring' ? task.occurrence_date : task.task_date),
    kind: task.taskType === 'recurring' ? 'recurring_task' : 'task',
    title: task.title, time: task.scheduled_time, completed: task.completed, task,
  })
  for (const routine of routines.filter(item => item.scheduled)) {
    for (const step of routine.steps) items.push({
      id: 'routine_step:' + step.id + ':' + routine.occurrence_date,
      kind: 'routine_step', title: step.title, time: step.scheduled_time,
      completed: step.completed, routine, stepId: step.id,
    })
  }
  return items.sort((a, b) => (a.time?.slice(0, 5) ?? '99:99').localeCompare(b.time?.slice(0, 5) ?? '99:99') || a.id.localeCompare(b.id))
}
