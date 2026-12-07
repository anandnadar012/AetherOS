const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/

export class RoutineSessionScope {
  private currentId: string | null = null
  private revision = 0
  get userId() { return this.currentId }
  get generation() { return this.revision }
  switchUser(userId: string | null) { if (this.currentId === userId) return false; this.currentId = userId; this.revision++; return true }
  isCurrent(userId: string, generation: number) { return this.currentId === userId && this.revision === generation }
  invalidate() { this.revision++ }
  key(userId: string, date: string) { return userId + ':' + date }
}

export function isRoutineDateKey(value: string) {
  const match = DATE_KEY.exec(value)
  if (!match) return false
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day, 12))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function routineOccursOnDate(weekdays: number[], date: string) {
  if (!isRoutineDateKey(date)) return false
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay() || 7
  return weekdays.includes(weekday)
}

export function routineProgress(steps: { completed: boolean }[]) {
  const completed = steps.filter(step => step.completed).length
  const total = steps.length
  return { completed, total, percentage: total ? Math.round(completed / total * 100) : 0, isComplete: total > 0 && completed === total }
}
