import { supabase } from '../lib/supabase'
import { isValidDateKey } from '../tasks/task-date'
import { targetValueProgress, weeklyHabitProgress } from './habit-progress'

export type HabitCadence = 'daily' | 'weekly' | 'custom'

export interface Habit {
  id: string
  user_id: string
  name: string
  description: string | null
  cadence: HabitCadence
  target: number | null
  target_unit: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface HabitLog {
  id: string
  user_id: string
  habit_id: string
  log_date: string
  completed: boolean
  value: number | null
  note: string | null
  created_at: string
}

export interface HabitInput {
  name: string
  description: string | null
  cadence: HabitCadence
  target: number | null
  target_unit: string | null
}

export interface HabitLogInput {
  completed?: boolean
  value?: number | null
  note?: string | null
}

export class HabitServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HabitServiceError'
  }
}

function client() {
  if (!supabase) throw new HabitServiceError('Habit tracking is not configured. Check your Supabase setup.')
  return supabase
}

async function currentUserId(expectedUserId?: string) {
  const api = client()
  const { data, error } = await api.auth.getUser()
  if (error || !data.user) throw new HabitServiceError('Your session could not be verified. Please sign in again.')
  if (expectedUserId && data.user.id !== expectedUserId) throw new HabitServiceError('Your account changed. Please retry this habit action.')
  return data.user.id
}

function validRange(from: string, to: string) {
  if (!isValidDateKey(from) || !isValidDateKey(to) || from > to) throw new HabitServiceError('Choose a valid date range.')
}

function cleanHabitInput(input: HabitInput) {
  const name = input.name.trim()
  const description = input.description?.trim() || null
  const targetUnit = input.target_unit?.trim() || null
  if (!name || name.length > 100 || (description?.length ?? 0) > 1000 || (targetUnit?.length ?? 0) > 32) {
    throw new HabitServiceError('Add a habit name up to 100 characters and keep its description and unit within their limits.')
  }
  if (input.target !== null && (!Number.isFinite(input.target) || input.target <= 0)) {
    throw new HabitServiceError('Enter a target greater than zero, or leave the target blank.')
  }
  return { name, description, cadence: input.cadence, target: input.target, target_unit: targetUnit }
}

function cleanLogInput(input: HabitLogInput) {
  const value = input.value === undefined ? undefined : input.value
  if (value !== undefined && value !== null && (!Number.isFinite(value) || value < 0)) {
    throw new HabitServiceError('Progress must be a number at or above zero.')
  }
  const note = input.note === undefined ? undefined : input.note?.trim() || null
  if (note && note.length > 2000) throw new HabitServiceError('Keep the note under 2,000 characters.')
  return { completed: input.completed, value, note }
}

export async function fetchHabits(includeArchived = false, expectedUserId?: string): Promise<Habit[]> {
  const api = client()
  const userId = await currentUserId(expectedUserId)
  let query = api.from('habits').select('id,user_id,name,description,cadence,target,target_unit,is_active,created_at,updated_at').eq('user_id', userId)
  if (!includeArchived) query = query.eq('is_active', true)
  const { data, error } = await query.order('is_active', { ascending: false }).order('created_at', { ascending: true })
  if (error) throw new HabitServiceError('We could not load your habits. Please try again.')
  return (data ?? []) as Habit[]
}

export async function fetchActiveHabits(expectedUserId?: string) {
  return fetchHabits(false, expectedUserId)
}

export async function fetchHabitLogs(from: string, to: string, expectedUserId?: string): Promise<HabitLog[]> {
  validRange(from, to)
  const api = client()
  const userId = await currentUserId(expectedUserId)
  const { data, error } = await api.from('habit_logs')
    .select('id,user_id,habit_id,log_date,completed,value,note,created_at')
    .eq('user_id', userId).gte('log_date', from).lte('log_date', to)
    .order('log_date', { ascending: false }).order('created_at', { ascending: false })
  if (error) throw new HabitServiceError('We could not load your habit history. Please try again.')
  return (data ?? []) as HabitLog[]
}

export async function createHabit(input: HabitInput, expectedUserId?: string) {
  if (input.cadence === 'custom') throw new HabitServiceError('Choose a daily or weekly cadence for a new habit.')
  const api = client()
  const userId = await currentUserId(expectedUserId)
  const { error } = await api.from('habits').insert({ ...cleanHabitInput(input), user_id: userId })
  if (error) throw new HabitServiceError('We could not add that habit. Please try again.')
}

export async function updateHabit(habitId: string, input: HabitInput, expectedUserId?: string) {
  const api = client()
  const userId = await currentUserId(expectedUserId)
  const { error } = await api.from('habits').update(cleanHabitInput(input)).eq('id', habitId).eq('user_id', userId)
  if (error) throw new HabitServiceError('We could not save that habit. Please try again.')
  const numericTarget = input.target === null ? null : Number(input.target)
  if (input.cadence === 'daily' && numericTarget !== null && Number.isFinite(numericTarget) && numericTarget > 0) {
    const updates = await Promise.all([
      api.from('habit_logs').update({ completed: true }).eq('user_id', userId).eq('habit_id', habitId).gte('value', numericTarget),
      api.from('habit_logs').update({ completed: false }).eq('user_id', userId).eq('habit_id', habitId).lt('value', numericTarget),
      api.from('habit_logs').update({ completed: false }).eq('user_id', userId).eq('habit_id', habitId).is('value', null),
    ])
    if (updates.some(result => result.error)) throw new HabitServiceError('The habit was saved, but we could not refresh its target completion history. Please try again.')
  }
}

export async function setHabitArchived(habitId: string, archived: boolean, expectedUserId?: string) {
  const api = client()
  const userId = await currentUserId(expectedUserId)
  const { error } = await api.from('habits').update({ is_active: !archived }).eq('id', habitId).eq('user_id', userId)
  if (error) throw new HabitServiceError(archived ? 'We could not archive that habit. Please try again.' : 'We could not restore that habit. Please try again.')
}

export async function saveHabitLog(habitId: string, date: string, input: HabitLogInput, expectedUserId?: string) {
  if (!isValidDateKey(date)) throw new HabitServiceError('Choose a valid calendar date.')
  const api = client()
  const userId = await currentUserId(expectedUserId)
  const values = cleanLogInput(input)
  const existing = await api.from('habit_logs').select('completed,value,note').eq('user_id', userId).eq('habit_id', habitId).eq('log_date', date).maybeSingle()
  if (existing.error) throw new HabitServiceError('We could not load that day’s habit entry. Please try again.')
  const habitResult = await api.from('habits').select('cadence,target').eq('id', habitId).eq('user_id', userId).maybeSingle()
  if (habitResult.error || !habitResult.data) throw new HabitServiceError('We could not find that habit. Please refresh and try again.')
  const nextValue = values.value === undefined ? existing.data?.value ?? null : values.value
  const habitTarget = habitResult.data.target === null ? null : Number(habitResult.data.target)
  const targetBasedDaily = habitResult.data.cadence === 'daily' && habitTarget !== null && Number.isFinite(habitTarget) && habitTarget > 0
  const completed = targetBasedDaily
    ? targetValueProgress(nextValue, habitTarget).reached
    : values.completed ?? existing.data?.completed ?? false
  const editable = {
    completed,
    value: nextValue,
    note: values.note === undefined ? existing.data?.note ?? null : values.note,
  }
  const { error } = existing.data
    ? await api.from('habit_logs').update(editable).eq('user_id', userId).eq('habit_id', habitId).eq('log_date', date)
    : await api.from('habit_logs').insert({ ...editable, user_id: userId, habit_id: habitId, log_date: date })
  if (error) throw new HabitServiceError('We could not update today’s habit progress. Please try again.')
}

export async function recordHabitCompletion(habitId: string, date: string, expectedUserId?: string) {
  await saveHabitLog(habitId, date, { completed: true }, expectedUserId)
}

export async function updateHabitProgress(habitId: string, date: string, value: number | null, expectedUserId?: string) {
  await saveHabitLog(habitId, date, { value }, expectedUserId)
}

export async function undoHabitCompletion(habitId: string, date: string, expectedUserId?: string) {
  if (!isValidDateKey(date)) throw new HabitServiceError('Choose a valid calendar date.')
  const api = client()
  const userId = await currentUserId(expectedUserId)
  const { error } = await api.from('habit_logs').delete().eq('user_id', userId).eq('habit_id', habitId).eq('log_date', date)
  if (error) throw new HabitServiceError('We could not undo that habit entry. Please try again.')
}

export async function fetchWeeklyCompletionSummaries(from: string, to: string, expectedUserId?: string) {
  const [habits, logs] = await Promise.all([fetchActiveHabits(expectedUserId), fetchHabitLogs(from, to, expectedUserId)])
  return habits.map(habit => {
    const progress = weeklyHabitProgress(habit, logs)
    return { habit, completed: progress.completed, target: progress.target, progress: progress.percentage, met: progress.met }
  })
}

export async function fetchHistoricalProgress(from: string, to: string, expectedUserId?: string) {
  const [habits, logs] = await Promise.all([fetchHabits(true, expectedUserId), fetchHabitLogs(from, to, expectedUserId)])
  const byHabit = new Map(habits.map(habit => [habit.id, habit]))
  return logs.map(log => ({ ...log, habit: byHabit.get(log.habit_id) ?? null }))
}
