export interface HabitLogForProgress {
  habit_id: string
  completed: boolean
}

export function targetValueProgress(value: number | null | undefined, target: number | null | undefined) {
  const parsedTarget = target === null || target === undefined ? Number.NaN : Number(target)
  const parsedValue = value === null || value === undefined ? 0 : Number(value)
  const numericTarget = Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : null
  const numericValue = Number.isFinite(parsedValue) && parsedValue >= 0 ? parsedValue : 0
  const percentage = numericTarget ? Math.min(100, Math.max(0, Math.round(numericValue / numericTarget * 100))) : 0
  const remaining = numericTarget ? Math.max(0, Math.round((numericTarget - numericValue) * 100) / 100) : 0
  return { value: numericValue, target: numericTarget, percentage, remaining, reached: numericTarget !== null && numericValue >= numericTarget }
}

export function formatHabitNumber(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
}

export function weeklyHabitProgress(habit: { id: string; cadence: string; target: number | null }, logs: HabitLogForProgress[]) {
  const completed = logs.filter(log => log.habit_id === habit.id && log.completed).length
  const target = habit.cadence === 'weekly' ? habit.target ?? 0 : habit.cadence === 'daily' ? 7 : 0
  return { completed, target, percentage: target > 0 ? Math.min(100, Math.round(completed / target * 100)) : null, remaining: target > 0 ? Math.max(0, target - completed) : null, met: target > 0 && completed >= target }
}
