const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function isValidDate(date: Date): boolean {
  return date instanceof Date && Number.isFinite(date.getTime())
}

function parseDateKey(dateKey: unknown): Date | null {
  if (typeof dateKey !== 'string') return null
  const match = DATE_KEY_PATTERN.exec(dateKey)
  if (!match) return null
  const [, yearText, monthText, dayText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const date = new Date(Date.UTC(year, month - 1, day, 12))
  if (!isValidDate(date)) return null
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date
}

export function isValidDateKey(dateKey: string): boolean {
  return parseDateKey(dateKey) !== null
}

export type RecurrenceRule = {
  recurrence_type: 'daily' | 'weekly'
  weekdays: number[]
  start_date: string
  end_date: string | null
}

export function recurringTaskOccursOnDate(task: RecurrenceRule, dateKey: string): boolean {
  if (!isValidDateKey(dateKey) || !isValidDateKey(task.start_date)) return false
  if (dateKey < task.start_date || (task.end_date !== null && (!isValidDateKey(task.end_date) || dateKey > task.end_date))) return false
  if (task.recurrence_type === 'daily') return true
  if (task.recurrence_type !== 'weekly') return false
  const date = parseDateKey(dateKey)
  if (!date) return false
  const jsDay = date.getUTCDay()
  const isoDay = jsDay === 0 ? 7 : jsDay
  return task.weekdays.includes(isoDay)
}

export function recurrenceDescription(type: 'daily' | 'weekly', weekdays: number[]): string {
  if (type === 'daily') return 'Daily'
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  return [...new Set(weekdays)].sort((a, b) => a - b).map(day => labels[day - 1]).filter(Boolean).join(', ')
}

export function resolveTimezone(timeZone?: string | null): string {
  const candidates = [timeZone?.trim(), browserTimezone(), 'UTC']
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate })
      return candidate
    } catch {
      // Try the browser timezone, then the stable UTC fallback.
    }
  }
  return 'UTC'
}

export function getLocalDateKey(date: Date, timeZone?: string | null): string {
  if (!isValidDate(date)) return ''
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimezone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  if (!values.year || !values.month || !values.day) return ''
  return `${values.year}-${values.month}-${values.day}`
}

export function shiftDateKey(dateKey: string, amount: number): string {
  const parsed = parseDateKey(dateKey)
  if (!parsed || !Number.isSafeInteger(amount)) return ''
  const shifted = new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate() + amount, 12))
  if (!isValidDate(shifted)) return ''
  return `${String(shifted.getUTCFullYear()).padStart(4, '0')}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`
}

export function formatDateKey(dateKey: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }): string {
  const date = parseDateKey(dateKey)
  if (!date) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(date)
}

export function browserTimezone(): string {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (timezone) {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone })
      return timezone
    }
  } catch {
    // Use UTC if the browser does not provide a valid IANA timezone.
  }
  return 'UTC'
}

export function formatTaskTime(value: string | null): string {
  if (!value) return 'Any time'
  const match = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value)
  if (!match) return 'Time unavailable'
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return 'Time unavailable'
  const date = new Date(Date.UTC(2020, 0, 1, hours, minutes))
  if (!isValidDate(date)) return 'Time unavailable'
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(date)
}
